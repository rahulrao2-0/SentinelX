import { v4 as uuidv4 } from "uuid";
import { pool } from "../config/db.js";
import { redis } from "../config/redis.js";
import { analyzeAndPersistIncident } from "../services/incidentNotifier.js";

const VALID_LEVELS = new Set(["error", "warn", "info"]);

const INCIDENT_SELECT_SQL = `
  SELECT
    i.id,
    i.project_id,
    i.rule_id,
    ar.name AS rule_name,
    COALESCE(ar.rule_type, 'threshold') AS rule_type,
    ar.target_service,
    ar.log_level,
    ar.threshold_count,
    ar.time_window_minutes,
    i.trigger_message,
    i.ai_analysis,
    i.status,
    i.triggered_at,
    i.resolved_at,
    i.postmortem_notes
  FROM incidents i
  JOIN alert_rules ar ON i.rule_id = ar.id
`;

const invalidateRulesCache = async (projectId) => {
  try {
    await redis.del(`alert_rules:${projectId}`);
  } catch (err) {
    console.warn("⚠️ Failed to invalidate rules cache:", err.message);
  }
};

const clearAlertRedisState = async (projectId, ruleId) => {
  try {
    await redis.del(
      `alert_count:${projectId}:${ruleId}`,
      `lock:alert:${projectId}:${ruleId}`
    );
  } catch (err) {
    console.warn("⚠️ Failed to clear alert Redis keys:", err.message);
  }
};

const isValidWebhookUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Ensure optional alert/incident columns exist without requiring manual SQL migrations.
 */
export const ensureAlertColumns = async () => {
  const ensureCol = async (table, column, ddl) => {
    const [cols] = await pool.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = ?
         AND COLUMN_NAME = ?`,
      [table, column]
    );
    if (cols.length === 0) {
      await pool.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      console.log(`✅ Added ${column} column to ${table}`);
    }
  };

  await ensureCol("alert_rules", "webhook_url", "VARCHAR(500) NULL");
  await ensureCol(
    "alert_rules",
    "rule_type",
    "VARCHAR(30) NOT NULL DEFAULT 'threshold'"
  );
  await ensureCol("incidents", "trigger_message", "VARCHAR(500) NULL");
  await ensureCol("incidents", "ai_analysis", "TEXT NULL");
};

export const getAlertRules = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, project_id, name, target_service, log_level, threshold_count,
              time_window_minutes, is_active, webhook_url, rule_type, created_at
       FROM alert_rules
       WHERE project_id = ?
         AND (rule_type IS NULL OR rule_type = 'threshold')
       ORDER BY created_at DESC`,
      [req.user.projectId]
    );

    const rules = rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) }));
    return res.status(200).json({ success: true, rules });
  } catch (err) {
    console.error("getAlertRules error:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch alert rules" });
  }
};

export const createAlertRule = async (req, res) => {
  const name = req.body?.name?.trim();
  const targetService = req.body?.target_service?.trim() || null;
  const logLevel = (req.body?.log_level || "error").trim().toLowerCase();
  const thresholdCount = Number(req.body?.threshold_count);
  const timeWindowMinutes = Number(req.body?.time_window_minutes);
  const webhookUrl = req.body?.webhook_url?.trim() || null;

  if (!name) {
    return res.status(400).json({ success: false, message: "Rule name is required" });
  }
  if (!VALID_LEVELS.has(logLevel)) {
    return res.status(400).json({ success: false, message: "Invalid log_level" });
  }
  if (!Number.isInteger(thresholdCount) || thresholdCount < 1) {
    return res
      .status(400)
      .json({ success: false, message: "threshold_count must be >= 1" });
  }
  if (!Number.isInteger(timeWindowMinutes) || timeWindowMinutes < 1) {
    return res
      .status(400)
      .json({ success: false, message: "time_window_minutes must be >= 1" });
  }
  if (webhookUrl && !isValidWebhookUrl(webhookUrl)) {
    return res
      .status(400)
      .json({ success: false, message: "webhook_url must be a valid http(s) URL" });
  }

  const ruleId = `rule_${uuidv4().slice(0, 8)}`;

  try {
    await pool.execute(
      `INSERT INTO alert_rules
         (id, project_id, name, target_service, log_level, threshold_count, time_window_minutes, is_active, webhook_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        ruleId,
        req.user.projectId,
        name,
        targetService,
        logLevel,
        thresholdCount,
        timeWindowMinutes,
        webhookUrl,
      ]
    );

    await invalidateRulesCache(req.user.projectId);

    const [rows] = await pool.execute(
      `SELECT id, project_id, name, target_service, log_level, threshold_count,
              time_window_minutes, is_active, webhook_url, created_at
       FROM alert_rules
       WHERE id = ?`,
      [ruleId]
    );

    const rule = { ...rows[0], is_active: Boolean(rows[0].is_active) };
    return res.status(201).json({ success: true, rule });
  } catch (err) {
    console.error("createAlertRule error:", err);
    return res.status(500).json({ success: false, message: "Failed to create alert rule" });
  }
};

export const toggleAlertRule = async (req, res) => {
  const { id } = req.params;
  const projectId = req.user.projectId;

  try {
    const [rows] = await pool.execute(
      "SELECT id, is_active FROM alert_rules WHERE id = ? AND project_id = ?",
      [id, projectId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Alert rule not found" });
    }

    const nextActive = rows[0].is_active ? 0 : 1;
    await pool.execute(
      "UPDATE alert_rules SET is_active = ? WHERE id = ? AND project_id = ?",
      [nextActive, id, projectId]
    );

    await invalidateRulesCache(projectId);
    if (!nextActive) {
      await clearAlertRedisState(projectId, id);
    }

    return res.status(200).json({
      success: true,
      id,
      is_active: Boolean(nextActive),
    });
  } catch (err) {
    console.error("toggleAlertRule error:", err);
    return res.status(500).json({ success: false, message: "Failed to toggle alert rule" });
  }
};

export const deleteAlertRule = async (req, res) => {
  const { id } = req.params;
  const projectId = req.user.projectId;

  try {
    const [result] = await pool.execute(
      "DELETE FROM alert_rules WHERE id = ? AND project_id = ?",
      [id, projectId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Alert rule not found" });
    }

    await invalidateRulesCache(projectId);
    await clearAlertRedisState(projectId, id);

    return res.status(200).json({ success: true, message: "Alert rule deleted" });
  } catch (err) {
    console.error("deleteAlertRule error:", err);
    return res.status(500).json({ success: false, message: "Failed to delete alert rule" });
  }
};

export const getIncidents = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `${INCIDENT_SELECT_SQL}
       WHERE i.project_id = ?
       ORDER BY i.triggered_at DESC
       LIMIT 100`,
      [req.user.projectId]
    );

    return res.status(200).json({ success: true, incidents: rows });
  } catch (err) {
    console.error("getIncidents error:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch incidents" });
  }
};

export const analyzeIncident = async (req, res) => {
  const { id } = req.params;
  const projectId = req.user.projectId;

  try {
    const [rows] = await pool.execute(
      `${INCIDENT_SELECT_SQL}
       WHERE i.id = ? AND i.project_id = ?`,
      [id, projectId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Incident not found" });
    }

    const analysis = await analyzeAndPersistIncident({
      incident: rows[0],
      io: req.app.get("io"),
    });

    if (!analysis) {
      return res.status(503).json({
        success: false,
        message: "AI analysis unavailable (check GROQ_API_KEY/GEMINI_API_KEY or logs)",
      });
    }

    return res.status(200).json({
      success: true,
      incident: { ...rows[0], ai_analysis: analysis },
    });
  } catch (err) {
    console.error("analyzeIncident error:", err);
    return res.status(500).json({ success: false, message: "Failed to analyze incident" });
  }
};

export const resolveIncident = async (req, res) => {
  const { id } = req.params;
  const projectId = req.user.projectId;
  const notes =
    req.body?.postmortem_notes?.trim() ||
    `Resolved by ${req.user.email || "Engineer"}`;

  try {
    const [rows] = await pool.execute(
      "SELECT id, rule_id, status FROM incidents WHERE id = ? AND project_id = ?",
      [id, projectId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Incident not found" });
    }

    await pool.execute(
      `UPDATE incidents
       SET status = 'resolved', resolved_at = NOW(), postmortem_notes = ?
       WHERE id = ? AND project_id = ?`,
      [notes, id, projectId]
    );

    await clearAlertRedisState(projectId, rows[0].rule_id);

    const [updated] = await pool.execute(
      `${INCIDENT_SELECT_SQL}
       WHERE i.id = ?`,
      [id]
    );

    return res.status(200).json({ success: true, incident: updated[0] });
  } catch (err) {
    console.error("resolveIncident error:", err);
    return res.status(500).json({ success: false, message: "Failed to resolve incident" });
  }
};
