import express from "express";
import { sendLogToKafka } from "../kafka/producer.js";
import { apiKeyMiddleware } from "../middlewares/apiKeyMiddleware.js";

const router = express.Router();

// POST /api/logs/ingest
router.post("/ingest", apiKeyMiddleware, async (req, res) => {
  const { logs } = req.body || {};

  if (!Array.isArray(logs) || logs.length === 0) {
    return res
      .status(400)
      .json({ success: false, message: "Logs must be a non-empty array" });
  }

  const receivedAt = new Date().toISOString();
  const processedLogs = logs.map((log) => ({
    ...log,
    level: (log?.level || "info").toLowerCase(),
    service:
      log?.service ||
      log?.serviceName ||
      req.headers["x-service-name"] ||
      "unknown-service",
    projectId: req.project.id,
    receivedAt,
  }));

  try {
    await sendLogToKafka(processedLogs);
    return res
      .status(200)
      .json({ success: true, message: "Logs buffered to Kafka" });
  } catch (err) {
    return res
      .status(503)
      .json({ success: false, message: "Failed to buffer logs to Kafka" });
  }
});

export default router;
