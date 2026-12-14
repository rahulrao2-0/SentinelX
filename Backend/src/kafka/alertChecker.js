import { kafka } from "./config.js";
import { pool } from "../config/db.js";
import { redis } from "../config/redis.js";
import { createAndNotifyIncident } from "../services/incidentNotifier.js";

const consumer = kafka.consumer({ groupId: "alert-checker-group" });

/**
 * Load active threshold rules for a project from Redis cache (30s TTL) or MySQL.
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
     WHERE project_id = ?
       AND is_active = 1
       AND (rule_type IS NULL OR rule_type = 'threshold')`,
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
 * Evaluate a matching alert rule with Redis counter + SET NX EX lock and notify if breached.
 */
const evaluateRule = async (rule, logData, io) => {
  const windowSeconds = Math.max(Number(rule.time_window_minutes) || 1, 1) * 60;
  const counterKey = `alert_count:${rule.project_id}:${rule.id}`;

  const count = await redis.incr(counterKey);
  if (count === 1) {
    await redis.expire(counterKey, windowSeconds);
  }

  if (count < rule.threshold_count) return;

  const lockKey = `lock:alert:${rule.project_id}:${rule.id}`;
  const acquired = await redis.set(lockKey, "1", "NX", "EX", windowSeconds);
  if (!acquired) return;

  await createAndNotifyIncident({
    projectId: rule.project_id,
    ruleId: rule.id,
    ruleName: rule.name,
    ruleType: "threshold",
    targetService: rule.target_service,
    logLevel: rule.log_level,
    thresholdCount: rule.threshold_count,
    timeWindowMinutes: rule.time_window_minutes,
    triggeredCount: count,
    triggerLog: {
      service: logData.service,
      level: logData.level,
      message: logData.message,
      traceId: logData.traceId || null,
    },
    triggerMessage: logData.message || null,
    webhookUrl: rule.webhook_url,
    io,
  });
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
