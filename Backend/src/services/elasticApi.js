import { esClient, LOGS_INDEX } from "../config/elasticsearch.js";
import { redis } from "../config/redis.js";

const VALID_LEVELS = new Set(["error", "warn", "info"]);

const STOP_WORDS = new Set([
  "show",
  "me",
  "find",
  "get",
  "give",
  "list",
  "all",
  "logs",
  "log",
  "from",
  "the",
  "in",
  "on",
  "at",
  "for",
  "of",
  "with",
  "during",
  "service",
]);

/**
 * Cache-Aside helper: checks Redis first, falls back cleanly if Redis is down.
 */
const withRedisCache = async (cacheKey, ttlSeconds, fetcher) => {
  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      return { ...JSON.parse(cached), cached: true };
    }
  } catch (err) {
    console.warn("⚠️ Redis read skipped:", err.message);
  }

  const freshData = await fetcher();

  try {
    await redis.set(cacheKey, JSON.stringify(freshData), "EX", ttlSeconds);
  } catch (err) {
    console.warn("⚠️ Redis write skipped:", err.message);
  }

  return { ...freshData, cached: false };
};

/**
 * Discover distinct service names belonging to a specific tenant project (60s Redis cache).
 */
export const getProjectServices = async (projectId) => {
  const { services } = await withRedisCache(`services:${projectId}`, 60, async () => {
    const res = await esClient.search({
      index: LOGS_INDEX,
      size: 0,
      query: { bool: { filter: [{ term: { projectId } }] } },
      aggs: { unique_services: { terms: { field: "service", size: 50 } } },
    });
    return {
      services: res.aggregations.unique_services.buckets.map((b) => b.key),
    };
  });

  return services || [];
};

const buildSystemPrompt = (projectServices) => `You convert plain-English log search queries into strict JSON.
Return ONLY valid JSON with these exact keys (no markdown, no explanation):
{
  "level": "error" | "warn" | "info" | null,
  "service": string | null,
  "minutesAgo": number | null,
  "textQuery": string,
  "excludeText": string | null
}
Rules:
- Available services for this project: ${projectServices.length ? projectServices.join(", ") : "none detected yet"}.
- Only set "service" if the query clearly refers to one of the available services above; otherwise set "service": null and keep the word in "textQuery".
- "last hour" -> minutesAgo: 60, "last 24 hours" / "today" -> 1440, "last 15 mins" -> 15.
- Put remaining search keywords in textQuery, and negated words ("excluding timeout", "without redis") in excludeText.`;

/**
 * Validate parsed intent strictly before building any Elasticsearch query.
 */
const sanitizeIntent = (raw = {}, projectServices = []) => {
  const level = VALID_LEVELS.has(raw.level) ? raw.level : null;

  let service =
    typeof raw.service === "string" ? raw.service.trim().toLowerCase() : null;
  if (service) {
    const exactMatch = projectServices.find((s) => s.toLowerCase() === service);
    if (exactMatch) {
      service = exactMatch;
    } else if (!/^[a-z0-9._-]+$/.test(service)) {
      service = null;
    }
  }

  const rawMinutes = Number(raw.minutesAgo);
  const minutesAgo =
    Number.isFinite(rawMinutes) && rawMinutes > 0 && rawMinutes <= 43200
      ? rawMinutes
      : null;

  const textQuery = typeof raw.textQuery === "string" ? raw.textQuery.trim() : "";
  const excludeText =
    typeof raw.excludeText === "string" && raw.excludeText.trim()
      ? raw.excludeText.trim()
      : null;

  return { level, service, minutesAgo, textQuery, excludeText };
};

/**
 * Deterministic fallback parser matching dynamically against this project's real services.
 */
const parseWithRules = (rawQuery = "", projectServices = []) => {
  let remaining = rawQuery.trim().toLowerCase();
  let level = null;
  let service = null;
  let minutesAgo = null;

  const timeMatch = remaining.match(
    /\b(?:last|past)\s+(\d+)?\s*(minute|minutes|min|mins|hour|hours|hr|hrs|day|days)\b/
  );
  if (timeMatch) {
    const amount = Number(timeMatch[1] || 1);
    const unit = timeMatch[2];
    const mult = unit.startsWith("min") ? 1 : unit.startsWith("h") ? 60 : 1440;
    minutesAgo = amount * mult;
    remaining = remaining.replace(timeMatch[0], " ");
  } else if (/\btoday\b/.test(remaining)) {
    minutesAgo = 1440;
    remaining = remaining.replace(/\btoday\b/, " ");
  }

  if (/\b(errors?|failed|failures?)\b/.test(remaining)) {
    level = "error";
    remaining = remaining.replace(/\b(errors?|failed|failures?)\b/g, " ");
  } else if (/\b(warns?|warnings?)\b/.test(remaining)) {
    level = "warn";
    remaining = remaining.replace(/\b(warns?|warnings?)\b/g, " ");
  } else if (/\binfo\b/.test(remaining)) {
    level = "info";
    remaining = remaining.replace(/\binfo\b/g, " ");
  }

  for (const svc of projectServices) {
    const escaped = svc.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const exactRegex = new RegExp(`\\b${escaped}\\b`);
    if (exactRegex.test(remaining)) {
      service = svc;
      remaining = remaining.replace(exactRegex, " ");
      break;
    }
  }

  if (!service && projectServices.length > 0) {
    const tokens = remaining.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      if (STOP_WORDS.has(token) || token.length < 3) continue;
      const matches = projectServices.filter((svc) =>
        svc.toLowerCase().split(/[-_]/).includes(token)
      );
      if (matches.length === 1) {
        service = matches[0];
        remaining = remaining.replace(new RegExp(`\\b${token}\\b`), " ");
        break;
      }
    }
  }

  const keywords = remaining
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w && !STOP_WORDS.has(w));

  return sanitizeIntent(
    {
      level,
      service,
      minutesAgo,
      textQuery: keywords.join(" "),
      excludeText: null,
    },
    projectServices
  );
};

/**
 * Optional LLM intent extractor (supports GROQ_API_KEY or GEMINI_API_KEY with 2.5s timeout).
 */
const extractIntentWithLLM = async (rawQuery, projectServices) => {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!groqKey && !geminiKey) return null;

  const systemPrompt = buildSystemPrompt(projectServices);
  let content = null;

  if (groqKey) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqKey}`,
      },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: rawQuery },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);
    const data = await res.json();
    content = data.choices?.[0]?.message?.content;
  } else if (geminiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
        contents: [{ parts: [{ text: `${systemPrompt}\n\nQuery: "${rawQuery}"` }] }],
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  }

  if (!content) return null;
  return sanitizeIntent(JSON.parse(content), projectServices);
};

const resolveSearchIntent = async (rawQuery = "", projectId) => {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      intent: {
        level: null,
        service: null,
        minutesAgo: null,
        textQuery: "",
        excludeText: null,
      },
      parser: "none",
    };
  }

  const projectServices = await getProjectServices(projectId);

  try {
    const llmIntent = await extractIntentWithLLM(trimmed, projectServices);
    if (llmIntent) return { intent: llmIntent, parser: "llm" };
  } catch (err) {
    console.warn("⚠️ LLM query parser fallback triggered:", err.message);
  }

  return { intent: parseWithRules(trimmed, projectServices), parser: "rule-based" };
};

/**
 * Search tenant logs with hybrid NL intent extraction, ES fuzziness, and Redis cache (30s TTL).
 */
export const searchLogs = async ({
  projectId,
  q = "",
  level = null,
  service = null,
  size = 50,
}) => {
  const safeSize = Math.min(Math.max(Number(size) || 50, 1), 200);
  const normalizedQ = q.trim().toLowerCase();
  const cacheKey = `search:${projectId}:${normalizedQ}:${level || ""}:${service || ""}:${safeSize}`;

  return withRedisCache(cacheKey, 30, async () => {
    const { intent, parser } = await resolveSearchIntent(q, projectId);

    const effectiveLevel = VALID_LEVELS.has(level) ? level : intent.level;
    const effectiveService = service?.trim() || intent.service;
    const fromIso = intent.minutesAgo
      ? new Date(Date.now() - intent.minutesAgo * 60_000).toISOString()
      : null;

    // Hardcoded multi-tenant boundary (never read from user input or LLM)
    const filterClauses = [{ term: { projectId } }];
    if (effectiveLevel) filterClauses.push({ term: { level: effectiveLevel } });
    if (effectiveService) filterClauses.push({ term: { service: effectiveService } });
    if (fromIso) filterClauses.push({ range: { receivedAt: { gte: fromIso } } });

    const mustClauses = intent.textQuery
      ? [
          {
            multi_match: {
              query: intent.textQuery,
              fields: ["message^2", "service", "traceId", "metadata"],
              fuzziness: "AUTO",
            },
          },
        ]
      : [];

    const mustNotClauses = intent.excludeText
      ? [
          {
            multi_match: {
              query: intent.excludeText,
              fields: ["message", "metadata"],
            },
          },
        ]
      : [];

    const response = await esClient.search({
      index: LOGS_INDEX,
      size: safeSize,
      sort: [{ receivedAt: "desc" }],
      query: {
        bool: {
          filter: filterClauses,
          must: mustClauses,
          must_not: mustNotClauses,
        },
      },
    });

    const total = response.hits.total?.value ?? 0;
    const logs = response.hits.hits.map((hit) => ({
      id: hit._id,
      ...hit._source,
    }));

    const parts = [];
    if (effectiveLevel) parts.push(`level=${effectiveLevel}`);
    if (effectiveService) parts.push(`service=${effectiveService}`);
    if (intent.minutesAgo) parts.push(`window=${intent.minutesAgo}m`);
    if (intent.textQuery) parts.push(`text="${intent.textQuery}"`);
    if (intent.excludeText) parts.push(`exclude="${intent.excludeText}"`);

    const summary =
      parts.length > 0
        ? `Matched ${total} log(s) [${parts.join(", ")}]`
        : `Showing ${logs.length} of ${total} recent log(s)`;

    return {
      total,
      logs,
      summary,
      parser,
      appliedFilters: {
        level: effectiveLevel,
        service: effectiveService,
        from: fromIso,
        textQuery: intent.textQuery,
        excludeText: intent.excludeText,
      },
    };
  });
};

/**
 * Reconstruct a chronological request timeline across services by traceId (60s Redis cache).
 */
export const getTraceById = async ({ projectId, traceId }) => {
  const cleanTraceId = traceId?.trim();
  if (!cleanTraceId || cleanTraceId === "null" || cleanTraceId === "undefined") {
    return null;
  }

  const cacheKey = `trace:${projectId}:${cleanTraceId}`;

  return withRedisCache(cacheKey, 60, async () => {
    const response = await esClient.search({
      index: LOGS_INDEX,
      size: 200,
      sort: [{ timestamp: "asc" }, { receivedAt: "asc" }],
      query: {
        bool: {
          filter: [{ term: { projectId } }, { term: { traceId: cleanTraceId } }],
        },
      },
    });

    const steps = response.hits.hits.map((hit) => ({
      id: hit._id,
      ...hit._source,
    }));

    const rootCause = steps.find((step) => step.level === "error") || null;
    const durationMs =
      steps.length >= 2
        ? Math.max(
            0,
            new Date(steps[steps.length - 1].timestamp).getTime() -
              new Date(steps[0].timestamp).getTime()
          )
        : 0;

    return {
      traceId: cleanTraceId,
      stepCount: steps.length,
      errorCount: steps.filter((s) => s.level === "error").length,
      durationMs,
      rootCause,
      steps,
    };
  });
};

/**
 * Compute 24-hour dashboard telemetry via Elasticsearch aggregations (15s Redis cache).
 */
export const getLogStats = async (projectId) => {
  const cacheKey = `stats:${projectId}:24h`;

  return withRedisCache(cacheKey, 15, async () => {
    const response = await esClient.search({
      index: LOGS_INDEX,
      size: 0,
      query: {
        bool: {
          filter: [
            { term: { projectId } },
            { range: { receivedAt: { gte: "now-24h" } } },
          ],
        },
      },
      aggs: {
        by_level: { terms: { field: "level" } },
        by_service: { terms: { field: "service", size: 10 } },
        errors_only: {
          filter: { term: { level: "error" } },
          aggs: {
            top_messages: { terms: { field: "message.keyword", size: 5 } },
          },
        },
        timeline: {
          date_histogram: {
            field: "receivedAt",
            fixed_interval: "1h",
            min_doc_count: 0,
            extended_bounds: { min: "now-24h/h", max: "now/h" },
          },
        },
      },
    });

    const totalLogs24h = response.hits.total?.value ?? 0;

    const byLevel = {};
    for (const bucket of response.aggregations.by_level.buckets) {
      byLevel[bucket.key] = bucket.doc_count;
    }

    const errorCount24h = byLevel.error || 0;
    const errorRate =
      totalLogs24h > 0
        ? ((errorCount24h / totalLogs24h) * 100).toFixed(2)
        : "0.00";

    const byService = response.aggregations.by_service.buckets.map((b) => ({
      service: b.key,
      count: b.doc_count,
    }));

    const topErrors = response.aggregations.errors_only.top_messages.buckets.map(
      (b) => ({
        message: b.key,
        count: b.doc_count,
      })
    );

    const timeline = response.aggregations.timeline.buckets.map((b) => ({
      time: b.key_as_string,
      count: b.doc_count,
    }));

    return {
      totalLogs24h,
      errorCount24h,
      errorRate: `${errorRate}%`,
      byLevel,
      byService,
      topErrors,
      timeline,
    };
  });
};
