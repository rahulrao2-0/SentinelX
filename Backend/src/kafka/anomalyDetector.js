import { v4 as uuidv4 } from "uuid";
import { kafka } from "./config.js";
import { pool } from "../config/db.js";
import { redis } from "../config/redis.js";
import { detectSpike } from "../utils/anomalyMath.js";
import { createAndNotifyIncident } from "../services/incidentNotifier.js";

const consumer = kafka.consumer({ groupId: "anomaly-detector-group" });
const MAX_BASELINE_MINUTES = 30;
const ANOMALY_COOLDOWN_SECONDS = 300;
const RULE_NAME = "Auto Anomaly Spike Detector";

/**
 * Ensure each (project, service) pair has its own internal anomaly rule row
 * so an active incident on one service never suppresses anomalies on another.
 */
const getOrCreateAnomalyRuleId = async (projectId, service) => {
  const cacheKey = `anomaly_rule_id:${projectId}:${service}`;
  try {
    const cached = await redis.get(cacheKey);
    if (cached) return cached;
  } catch {
    // ignore cache miss
  }

  const [existing] = await pool.execute(
    `SELECT id FROM alert_rules
     WHERE project_id = ? AND rule_type = 'anomaly' AND target_service = ?
     LIMIT 1`,
    [projectId, service]
  );

  let ruleId = existing[0]?.id;
  if (!ruleId) {
    ruleId = `anom_${uuidv4().slice(0, 8)}`;
    await pool.execute(
      `INSERT INTO alert_rules
         (id, project_id, name, target_service, log_level, threshold_count, time_window_minutes, is_active, rule_type)
       VALUES (?, ?, ?, ?, 'error', 5, 1, 0, 'anomaly')`,
      [ruleId, projectId, `${RULE_NAME}: ${service}`, service]
    );
  }

  try {
    await redis.set(cacheKey, ruleId, "EX", 300);
  } catch {
    // ignore cache write failure
  }

  return ruleId;
};

/**
 * Roll completed minute buckets into Redis baseline history and return [currentCount, baselineCounts].
 */
const recordErrorAndLoadBaseline = async (projectId, service) => {
  const currentBucket = Math.floor(Date.now() / 60_000);
  const lastBucketKey = `anom:last_bucket:${projectId}:${service}`;
  const historyKey = `anom:hist:${projectId}:${service}`;
  const currentKey = `anom:cur:${projectId}:${service}:${currentBucket}`;

  const prevBucketStr = await redis.get(lastBucketKey);
  const prevBucket = prevBucketStr ? Number(prevBucketStr) : null;

  if (prevBucket && prevBucket < currentBucket) {
    const prevKey = `anom:cur:${projectId}:${service}:${prevBucket}`;
    const prevCount = Number((await redis.get(prevKey)) || 0);
    await redis.lpush(historyKey, String(prevCount));

    // Backfill quiet gaps (up to 10 minutes) as zeros so idle periods lower the baseline accurately
    const gapZeros = Math.min(currentBucket - prevBucket - 1, 10);
    for (let i = 0; i < gapZeros; i += 1) {
      await redis.lpush(historyKey, "0");
    }
    await redis.ltrim(historyKey, 0, MAX_BASELINE_MINUTES - 1);
    await redis.expire(historyKey, 86_400);
  }

  await redis.set(lastBucketKey, String(currentBucket), "EX", 86_400);

  const currentCount = await redis.incr(currentKey);
  if (currentCount === 1) {
    await redis.expire(currentKey, 180);
  }

  const rawHistory = await redis.lrange(historyKey, 0, MAX_BASELINE_MINUTES - 1);
  return {
    currentCount,
    baselineCounts: rawHistory.map(Number),
  };
};

/**
 * Start Kafka Consumer 3: real-time rolling baseline anomaly detection for sudden error spikes.
 */
export const startAnomalyDetector = async (io) => {
  await consumer.connect();
  console.log("✅ Kafka Anomaly Detector Consumer connected");

  await consumer.subscribe({ topic: "logs-raw", fromBeginning: false });

  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;

      try {
        const logData = JSON.parse(message.value.toString());
        const projectId = logData.projectId;
        const level = (logData.level || "info").toLowerCase();
        if (!projectId || level !== "error") return;

        const service = logData.service || "unknown-service";
        const { currentCount, baselineCounts } = await recordErrorAndLoadBaseline(
          projectId,
          service
        );

        const analysis = detectSpike({ currentCount, baselineCounts });
        if (!analysis.isSpike) return;

        const lockKey = `lock:anom:${projectId}:${service}`;
        const acquired = await redis.set(
          lockKey,
          "1",
          "NX",
          "EX",
          ANOMALY_COOLDOWN_SECONDS
        );
        if (!acquired) return;

        const ruleId = await getOrCreateAnomalyRuleId(projectId, service);
        const summary = `Anomaly spike in ${service}: ${currentCount} errors/min vs ${analysis.median.toFixed(1)}/min median baseline (z=${analysis.zScore.toFixed(2)})`;

        await createAndNotifyIncident({
          projectId,
          ruleId,
          ruleName: `${RULE_NAME}: ${service}`,
          ruleType: "anomaly",
          targetService: service,
          logLevel: "error",
          thresholdCount: Math.ceil(analysis.threshold),
          timeWindowMinutes: 1,
          triggeredCount: currentCount,
          triggerLog: {
            service,
            level,
            message: logData.message,
            traceId: logData.traceId || null,
          },
          triggerMessage: `${summary}${logData.message ? ` — "${logData.message}"` : ""}`,
          webhookUrl: process.env.ALERT_WEBHOOK_URL?.trim() || null,
          io,
        });
      } catch (err) {
        console.error("❌ Anomaly Detector error:", err.message);
      }
    },
  });
};
