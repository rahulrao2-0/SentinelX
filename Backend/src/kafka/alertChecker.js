import { v4 as uuidv4 } from "uuid";
import { kafka } from "./config.js";
import { pool } from "../config/db.js";
import { redis } from "../config/redis.js";

const consumer = kafka.consumer({ groupId: "alert-checker-group" });

/**
 * Load active rules for a project from Redis cache (30s TTL) or MySQL.
 */
const getActiveRules = async (projectId) => {
  const cacheKey = `alert_rules:${projectId}`;

  try {
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    console.warn("⚠️ Redis rules cache read skipped:", err.message);
  }

  const [rows] = await pool.execute(
    `SELECT id, project_id, name, target_service, log_level,
            threshold_count, time_window_minutes, webhook_url
     FROM alert_rules
     WHERE project_id = ? AND is_active = 1`,
    [projectId]
  );

  try {
    await redis.set(cacheKey, JSON.stringify(rows), "EX", 30);
  } catch (err) {
    console.warn("⚠️ Redis rules cache write skipped:", err.message);
  }

  return rows;
};

const doesRuleMatch = (rule, logData) => {
  const logLevel = (logData.level || "info").toLowerCase();
  const logService = logData.service || "unknown-service";
  const ruleLevel = (rule.log_level || "error").toLowerCase();

  if (ruleLevel !== logLevel) return false;
  if (rule.target_service && rule.target_service !== logService) return false;

  return true;
};

/**
 * Send non-blocking midnight wake-up alert to Discord or Slack webhook if configured.
 */
const sendWebhookNotification = async (webhookUrl, incident) => {
  if (!webhookUrl) return;

  const target = incident.target_service || "All Services";
  const summaryText =
    `🚨 **SentinelX Alert Triggered** (${incident.id})\n` +
    `• **Rule:** ${incident.rule_name}\n` +
    `• **Service:** ${target} (${incident.log_level})\n` +
    `• **Threshold:** ${incident.triggered_count}/${incident.threshold_count} in ${incident.time_window_minutes}m\n` +
    `• **Sample Error:** \`${incident.trigger_log?.message || "N/A"}\``;

  const isDiscord =
    webhookUrl.includes("discord.com") || webhookUrl.includes("discordapp.com");
  const payload = isDiscord
    ? { content: summaryText }
    : { text: summaryText.replace(/\*\*/g, "*") };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      console.warn(`⚠️ Webhook returned status ${res.status}`);
    } else {
      console.log(`📣 Webhook alert sent for ${incident.id}`);
    }
  } catch (err) {
    console.warn("⚠️ Webhook notification failed:", err.message);
  }
};

/**
 * Evaluate a matching alert rule with Redis counter + SET NX EX distributed lock,
 * create an incident in MySQL, emit Socket.IO alert (Option A), and notify webhook.
 */
const evaluateRule = async (rule, logData, io) => {
  const windowSeconds = Math.max(Number(rule.time_window_minutes) || 1, 1) * 60;
  const counterKey = `alert_count:${rule.project_id}:${rule.id}`;

  const count = await redis.incr(counterKey);
  if (count === 1) {
    await redis.expire(counterKey, windowSeconds);
  }

  if (count < rule.threshold_count) return;

  // Atomic distributed lock prevents duplicate incidents during error bursts
  const lockKey = `lock:alert:${rule.project_id}:${rule.id}`;
  const acquired = await redis.set(lockKey, "1", "NX", "EX", windowSeconds);
  if (!acquired) return;

  // Skip if an unresolved active incident for this rule already exists
  const [openIncidents] = await pool.execute(
    `SELECT id FROM incidents
     WHERE project_id = ? AND rule_id = ? AND status = 'active'
     LIMIT 1`,
    [rule.project_id, rule.id]
  );
  if (openIncidents.length > 0) return;

  const incidentId = `inc_${uuidv4().slice(0, 8)}`;
  await pool.execute(
    `INSERT INTO incidents (id, project_id, rule_id, status)
     VALUES (?, ?, ?, 'active')`,
    [incidentId, rule.project_id, rule.id]
  );

  const [createdRows] = await pool.execute(
    "SELECT triggered_at FROM incidents WHERE id = ?",
    [incidentId]
  );

  const incidentPayload = {
    id: incidentId,
    project_id: rule.project_id,
    rule_id: rule.id,
    rule_name: rule.name,
    target_service: rule.target_service,
    log_level: rule.log_level,
    threshold_count: rule.threshold_count,
    time_window_minutes: rule.time_window_minutes,
    triggered_count: count,
    trigger_log: {
      service: logData.service,
      level: logData.level,
      message: logData.message,
      traceId: logData.traceId || null,
    },
    status: "active",
    triggered_at: createdRows[0]?.triggered_at || new Date().toISOString(),
    resolved_at: null,
    postmortem_notes: null,
  };

  // Option A (1-node): emit directly to tenant's authenticated Socket.IO room
  io.to(`live_logs_${rule.project_id}`).emit("new_alert", incidentPayload);
  console.log(
    `🚨 Alert triggered [${incidentId}] for ${rule.project_id}: ${rule.name}`
  );

  const webhookUrl = rule.webhook_url || process.env.ALERT_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    sendWebhookNotification(webhookUrl, incidentPayload);
  }
};

/**
 * Start the Kafka consumer group that detects rule breaches in real time.
 */
export const startAlertChecker = async (io) => {
  await consumer.connect();
  console.log("✅ Kafka Alert Checker Consumer connected");

  await consumer.subscribe({ topic: "logs-raw", fromBeginning: false });

  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;

      try {
        const logData = JSON.parse(message.value.toString());
        if (!logData.projectId) return;

        const activeRules = await getActiveRules(logData.projectId);
        if (activeRules.length === 0) return;

        const matchingRules = activeRules.filter((rule) =>
          doesRuleMatch(rule, logData)
        );

        for (const rule of matchingRules) {
          await evaluateRule(rule, logData, io);
        }
      } catch (err) {
        console.error("❌ Alert Checker error:", err.message);
      }
    },
  });
};
