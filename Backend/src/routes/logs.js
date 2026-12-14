import express from "express";
import { sendLogToKafka } from "../kafka/producer.js";
import { apiKeyMiddleware } from "../middlewares/apiKeyMiddleware.js";
import { ingestRateLimiter } from "../middlewares/rateLimiter.js";
import { authenticateToken } from "../middlewares/authMiddleware.js";
import {
  searchLogs,
  getTraceById,
  getLogStats,
  getProjectServices,
} from "../services/elasticApi.js";

const router = express.Router();

// POST /api/logs/ingest
router.post("/ingest", apiKeyMiddleware, ingestRateLimiter, async (req, res) => {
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

// GET /api/logs/search?q=...&level=...&service=...&size=50&fresh=1
router.get("/search", authenticateToken, async (req, res) => {
  try {
    const freshParam = req.query.fresh;
    const result = await searchLogs({
      projectId: req.user.projectId,
      q: typeof req.query.q === "string" ? req.query.q : "",
      level: typeof req.query.level === "string" ? req.query.level : null,
      service: typeof req.query.service === "string" ? req.query.service : null,
      size: req.query.size,
      bypassCache: freshParam === "1" || freshParam === "true",
    });
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    console.error("Search logs error:", err);
    return res.status(500).json({ success: false, message: "Search failed" });
  }
});

// GET /api/logs/services
router.get("/services", authenticateToken, async (req, res) => {
  try {
    const services = await getProjectServices(req.user.projectId);
    return res.status(200).json({ success: true, services });
  } catch (err) {
    console.error("Project services error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch project services" });
  }
});

// GET /api/logs/stats
router.get("/stats", authenticateToken, async (req, res) => {
  try {
    const stats = await getLogStats(req.user.projectId);
    return res.status(200).json({ success: true, ...stats });
  } catch (err) {
    console.error("Log stats error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch stats" });
  }
});

// GET /api/logs/trace/:traceId
router.get("/trace/:traceId", authenticateToken, async (req, res) => {
  try {
    const trace = await getTraceById({
      projectId: req.user.projectId,
      traceId: req.params.traceId,
    });
    if (!trace) {
      return res
        .status(400)
        .json({ success: false, message: "Valid traceId is required" });
    }
    return res.status(200).json({ success: true, ...trace });
  } catch (err) {
    console.error("Trace lookup error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch trace" });
  }
});

export default router;
