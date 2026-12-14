import { v4 as uuidv4 } from "uuid";
import { pool } from "../config/db.js";
import { esClient, LOGS_INDEX } from "../config/elasticsearch.js";
import { getTraceById } from "./elasticApi.js";
import { callLLM, hasLLMConfigured } from "./llmClient.js";

const VALID_CONFIDENCE = new Set(["high", "medium", "low"]);

/**
 * Normalize raw LLM JSON output into a safe, serialized root-cause analysis string.
 */
export const normalizeAIAnalysis = (raw = {}) => {
  const rootCause =
    typeof raw.rootCause === "string" && raw.rootCause.trim()
      ? raw.rootCause.trim().slice(0, 600)
      : "Unable to determine root cause from available logs.";
  const suggestedFix =
    typeof raw.suggestedFix === "string" && raw.suggestedFix.trim()
      ? raw.suggestedFix.trim().slice(0, 600)
      : "Inspect failing service logs and downstream dependency health.";
  const rawConfidence =
    typeof raw.confidence === "string" ? raw.confidence.trim().toLowerCase() : "medium";
  const confidence = VALID_CONFIDENCE.has(rawConfidence) ? rawConfidence : "medium";

  return JSON.stringify({
    rootCause,
    suggestedFix,
    confidence,
    generatedAt: new Date().toISOString(),
  });
};

/**
 * Build compact LLM user prompt from recent Elasticsearch errors and distributed trace steps.
 */
export const buildIncidentAnalysisPrompt = ({
  incident,
  triggerLog = null,
  recentErrors = [],
  traceChain = null,
}) => {
  const compactLog = (entry) => ({
    service: entry.service || "unknown-service",
    level: entry.level || "error",
    message: String(entry.message || "").slice(0, 240),
    traceId: entry.traceId || null,
    timestamp: entry.timestamp || entry.receivedAt || null,
    metadata: entry.metadata
      ? JSON.stringify(entry.metadata).slice(0, 260)
      : null,
  });

  const payload = {
    incident: {
      id: incident.id,
      ruleName: incident.rule_name,
      ruleType: incident.rule_type || "threshold",
      targetService: incident.target_service || "all-services",
      triggerMessage: incident.trigger_message || triggerLog?.message || null,
    },
    triggerLog: triggerLog ? compactLog(triggerLog) : null,
    recentErrorLogs: recentErrors.slice(0, 5).map(compactLog),
    traceChain: traceChain
      ? {
          traceId: traceChain.traceId,
          durationMs: traceChain.durationMs,
          steps: (traceChain.steps || []).slice(0, 8).map(compactLog),
        }
      : null,
  };

  return JSON.stringify(payload);
};

const fetchIncidentEvidence = async ({ projectId, targetService, triggerLog }) => {
  let recentErrors = [];
  try {
    const filter = [{ term: { projectId } }, { term: { level: "error" } }];
    if (targetService) {
      filter.push({ term: { service: targetService } });
    }

    const res = await esClient.search({
      index: LOGS_INDEX,
      size: 5,
      sort: [{ receivedAt: "desc" }],
      query: { bool: { filter } },
    });
    recentErrors = (res.hits?.hits || []).map((hit) => hit._source);
  } catch (err) {
    console.warn("⚠️ AI evidence ES query skipped:", err.message);
  }

  const traceId =
    triggerLog?.traceId || recentErrors.find((log) => log.traceId)?.traceId || null;

  let traceChain = null;
  if (traceId) {
    try {
      traceChain = await getTraceById({ projectId, traceId });
    } catch (err) {
      console.warn("⚠️ AI evidence trace lookup skipped:", err.message);
    }
  }

  return { recentErrors, traceChain };
};

const ANALYSIS_SYSTEM_PROMPT = `You are a senior SRE diagnosing a microservice production incident from logs and trace chains.
Return ONLY valid JSON with exact keys:
{
  "rootCause": "1-2 concise plain-English sentences identifying the failing component and why",
  "suggestedFix": "1-2 concise actionable remediation steps for the engineer",
  "confidence": "high" | "medium" | "low"
}
Base every claim strictly on the provided logs and trace steps. Never invent services or metrics.`;

/**
 * Query recent error logs + trace chain, ask LLM once for root cause & fix,
 * save to MySQL incidents.ai_analysis, and push live Socket.IO update.
 */
export const analyzeAndPersistIncident = async ({
  incident,
  triggerLog = null,
  io = null,
}) => {
  if (!hasLLMConfigured() || !incident?.id || !incident?.project_id) {
    return null;
  }

  try {
    const { recentErrors, traceChain } = await fetchIncidentEvidence({
      projectId: incident.project_id,
      targetService: incident.target_service || null,
      triggerLog,
    });

    const userPrompt = buildIncidentAnalysisPrompt({
      incident,
      triggerLog,
      recentErrors,
      traceChain,
    });

    const rawContent = await callLLM({
      systemPrompt: ANALYSIS_SYSTEM_PROMPT,
      userPrompt,
      jsonMode: true,
      timeoutMs: 10000,
      temperature: 0,
    });

    if (!rawContent) return null;
    const serialized = normalizeAIAnalysis(JSON.parse(rawContent));

    await pool.execute(
      `UPDATE incidents
       SET ai_analysis = ?
       WHERE id = ? AND project_id = ?`,
      [serialized, incident.id, incident.project_id]
    );

    if (io) {
      io.to(`live_logs_${incident.project_id}`).emit("incident_updated", {
        id: incident.id,
        ai_analysis: serialized,
      });
    }

    console.log(`🤖 AI diagnosis saved for incident ${incident.id}`);
    return serialized;
  } catch (err) {
    console.warn(`⚠️ AI incident analysis skipped (${incident.id}):`, err.message);
    return null;
  }
};

/**
 * Send non-blocking alert notification to Discord or Slack webhook if configured.
 */
export const sendWebhookNotification = async (webhookUrl, incident) => {
  if (!webhookUrl) return;

  const target = incident.target_service || "All Services";
  const summaryText =
    `🚨 **SentinelX Alert Triggered** (${incident.id})\n` +
    `• **Rule:** ${incident.rule_name}\n` +
    `• **Service:** ${target} (${incident.log_level})\n` +
    `• **Threshold:** ${incident.triggered_count}/${incident.threshold_count} in ${incident.time_window_minutes}m\n` +
    `• **Details:** \`${incident.trigger_message || incident.trigger_log?.message || "N/A"}\``;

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
 * Create an active incident in MySQL (skipping if one is already open for the rule),
 * emit live Socket.IO alert, trigger webhook, and run async AI root-cause analysis once.
 */
export const createAndNotifyIncident = async ({
  projectId,
  ruleId,
  ruleName,
  ruleType = "threshold",
  targetService = null,
  logLevel = "error",
  thresholdCount = 0,
  timeWindowMinutes = 1,
  triggeredCount = 0,
  triggerLog = null,
  triggerMessage = null,
  webhookUrl = null,
  io,
}) => {
  const [openIncidents] = await pool.execute(
    `SELECT id FROM incidents
     WHERE project_id = ? AND rule_id = ? AND status = 'active'
     LIMIT 1`,
    [projectId, ruleId]
  );
  if (openIncidents.length > 0) return null;

  const incidentId = `inc_${uuidv4().slice(0, 8)}`;
  const persistedMessage = (triggerMessage || triggerLog?.message || "").slice(0, 500) || null;

  await pool.execute(
    `INSERT INTO incidents (id, project_id, rule_id, status, trigger_message)
     VALUES (?, ?, ?, 'active', ?)`,
    [incidentId, projectId, ruleId, persistedMessage]
  );

  const [createdRows] = await pool.execute(
    "SELECT triggered_at FROM incidents WHERE id = ?",
    [incidentId]
  );

  const incidentPayload = {
    id: incidentId,
    project_id: projectId,
    rule_id: ruleId,
    rule_name: ruleName,
    rule_type: ruleType,
    target_service: targetService,
    log_level: logLevel,
    threshold_count: thresholdCount,
    time_window_minutes: timeWindowMinutes,
    triggered_count: triggeredCount,
    trigger_message: persistedMessage,
    trigger_log: triggerLog,
    ai_analysis: null,
    status: "active",
    triggered_at: createdRows[0]?.triggered_at || new Date().toISOString(),
    resolved_at: null,
    postmortem_notes: null,
  };

  if (io) {
    io.to(`live_logs_${projectId}`).emit("new_alert", incidentPayload);
  }
  console.log(`🚨 Alert triggered [${incidentId}] for ${projectId}: ${ruleName}`);

  const resolvedWebhook = webhookUrl || process.env.ALERT_WEBHOOK_URL?.trim();
  if (resolvedWebhook) {
    sendWebhookNotification(resolvedWebhook, incidentPayload);
  }

  // Run LLM root-cause analysis in the background so alert delivery stays instant
  analyzeAndPersistIncident({ incident: incidentPayload, triggerLog, io });

  return incidentPayload;
};
