import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { computeBaselineStats, detectSpike } from "../src/utils/anomalyMath.js";
import { parseWithRules, sanitizeIntent } from "../src/services/elasticApi.js";
import {
  buildIncidentAnalysisPrompt,
  normalizeAIAnalysis,
} from "../src/services/incidentNotifier.js";
import { pool } from "../src/config/db.js";
import { redis } from "../src/config/redis.js";

const require = createRequire(import.meta.url);

after(async () => {
  await pool.end();
  redis.disconnect();
});

test("computeBaselineStats computes mean and standard deviation accurately", () => {
  const empty = computeBaselineStats([]);
  assert.equal(empty.sampleCount, 0);
  assert.equal(empty.mean, 0);

  const stats = computeBaselineStats([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(stats.sampleCount, 8);
  assert.equal(stats.mean, 5);
  assert.equal(stats.stdDev, 2);
});

test("detectSpike ignores insufficient baseline or sub-floor error counts", () => {
  const tooFewSamples = detectSpike({
    currentCount: 25,
    baselineCounts: [1, 1],
  });
  assert.equal(tooFewSamples.isSpike, false);

  const belowFloor = detectSpike({
    currentCount: 4,
    baselineCounts: [0, 0, 0, 0, 0],
  });
  assert.equal(belowFloor.isSpike, false);
});

test("detectSpike triggers only when current volume clearly exceeds baseline spike threshold", () => {
  const normal = detectSpike({
    currentCount: 6,
    baselineCounts: [4, 5, 6, 5, 5],
  });
  assert.equal(normal.isSpike, false);

  const spike = detectSpike({
    currentCount: 15,
    baselineCounts: [1, 2, 1, 2, 1],
  });
  assert.equal(spike.isSpike, true);
  assert.ok(spike.zScore > 3);

  const notBlindedByPriorOutlier = detectSpike({
    currentCount: 8,
    baselineCounts: [7, 0, 15, 0, 0, 0, 0, 0, 0, 1],
  });
  assert.equal(notBlindedByPriorOutlier.isSpike, true);
});

test("parseWithRules extracts level, time window, dynamic service, and keywords", () => {
  const services = ["api-gateway", "order-service", "payment-service"];
  const intent = parseWithRules(
    "show me payment errors in the last 2 hours timeout",
    services
  );

  assert.equal(intent.level, "error");
  assert.equal(intent.service, "payment-service");
  assert.equal(intent.minutesAgo, 120);
  assert.equal(intent.textQuery, "timeout");
});

test("sanitizeIntent strips unsafe service strings and out-of-range windows", () => {
  const clean = sanitizeIntent(
    {
      level: "critical",
      service: "invalid; DROP TABLE",
      minutesAgo: 999999,
      textQuery: "  db timeout  ",
    },
    ["order-service"]
  );

  assert.equal(clean.level, null);
  assert.equal(clean.service, null);
  assert.equal(clean.minutesAgo, null);
  assert.equal(clean.textQuery, "db timeout");
});

test("SentinelX SDK buffers logs with null default traceId and restores buffer when unreachable", async () => {
  const sdk = require("../../SentinelX-sdk/index.js");
  sdk.init({
    apiKey: "sk_test_123",
    serverUrl: "http://127.0.0.1:59999",
    serviceName: "test-svc",
    flushIntervalMs: 60_000,
  });
  sdk.logBuffer = [];

  sdk.log("error", "Payment failed", { code: 500 });
  sdk.log("info", "Recovered", {}, "trace-abc-123");

  assert.equal(sdk.logBuffer.length, 2);
  assert.equal(sdk.logBuffer[0].service, "test-svc");
  assert.equal(sdk.logBuffer[0].traceId, null);
  assert.equal(sdk.logBuffer[1].traceId, "trace-abc-123");

  await sdk.flush();
  assert.equal(sdk.logBuffer.length, 2);
});

test("normalizeAIAnalysis and buildIncidentAnalysisPrompt sanitize fields cleanly", () => {
  const serialized = normalizeAIAnalysis({
    rootCause: "Payment service on port 3005 refused connections.",
    suggestedFix: "Start payment-service and verify healthcheck.",
    confidence: "HIGH",
  });
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.confidence, "high");
  assert.match(parsed.rootCause, /Payment service/);
  assert.match(parsed.suggestedFix, /Start payment-service/);

  const prompt = JSON.parse(
    buildIncidentAnalysisPrompt({
      incident: { id: "inc_1", rule_name: "High errors", rule_type: "threshold" },
      recentErrors: [{ service: "order-service", level: "error", message: "ECONNREFUSED" }],
      traceChain: { traceId: "trace-1", durationMs: 12, steps: [] },
    })
  );
  assert.equal(prompt.incident.id, "inc_1");
  assert.equal(prompt.recentErrorLogs.length, 1);
  assert.equal(prompt.traceChain.traceId, "trace-1");
});
