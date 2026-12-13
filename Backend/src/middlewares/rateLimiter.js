import { redis } from "../config/redis.js";

const DEFAULT_LIMIT_PER_MINUTE = Number(process.env.INGEST_RATE_LIMIT_PER_MIN) || 120;

/**
 * Per-project Redis fixed-window rate limiter protecting /api/logs/ingest.
 */
export const ingestRateLimiter = async (req, res, next) => {
  const projectId = req.project?.id;
  if (!projectId) return next();

  const key = `ratelimit:ingest:${projectId}`;

  try {
    const current = await redis.incr(key);
    if (current === 1) {
      await redis.expire(key, 60);
    }

    res.setHeader("X-RateLimit-Limit", String(DEFAULT_LIMIT_PER_MINUTE));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(DEFAULT_LIMIT_PER_MINUTE - current, 0))
    );

    if (current > DEFAULT_LIMIT_PER_MINUTE) {
      const ttl = await redis.ttl(key);
      if (ttl > 0) res.setHeader("Retry-After", String(ttl));
      return res.status(429).json({
        success: false,
        message: "Rate limit exceeded for this project. Slow down log ingestion.",
      });
    }
  } catch (err) {
    // Fail open if Redis is temporarily down so ingestion stays available
    console.warn("⚠️ Rate limiter bypassed (Redis unavailable):", err.message);
  }

  next();
};
