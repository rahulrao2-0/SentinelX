import { kafka } from "./config.js";
import { esClient, LOGS_INDEX } from "../config/elasticsearch.js";

const consumer = kafka.consumer({ groupId: "es-writer-group" });

/**
 * Shape a raw Kafka log message into the sentinelx_logs Elasticsearch document format.
 */
const formatLogDoc = (logData) => {
  const now = new Date().toISOString();
  return {
    projectId: logData.projectId ?? null,
    service: logData.service || "unknown-service",
    level: (logData.level || "info").toLowerCase(),
    traceId: logData.traceId || null,
    message: logData.message || "",
    timestamp: logData.timestamp || logData.receivedAt || now,
    receivedAt: logData.receivedAt || now,
    metadata:
      logData.metadata && typeof logData.metadata === "object"
        ? logData.metadata
        : {},
  };
};

/**
 * Start the Kafka consumer group that bulk-indexes logs into Elasticsearch.
 */
export const startEsWriter = async () => {
  await consumer.connect();
  console.log("✅ Kafka ES Writer Consumer connected");

  await consumer.subscribe({ topic: "logs-raw", fromBeginning: false });

  await consumer.run({
    eachBatch: async ({ batch, isRunning, isStale, heartbeat }) => {
      if (!isRunning() || isStale()) return;

      const operations = [];

      for (const message of batch.messages) {
        if (!message.value) continue;

        try {
          const logData = JSON.parse(message.value.toString());
          operations.push({ index: { _index: LOGS_INDEX } });
          operations.push(formatLogDoc(logData));
        } catch (parseErr) {
          console.error("❌ ES Writer failed to parse Kafka message:", parseErr.message);
        }
      }

      if (operations.length === 0) return;

      try {
        const bulkResponse = await esClient.bulk({ operations });

        if (bulkResponse.errors) {
          const failedItems = bulkResponse.items.filter((item) => item.index?.error);
          console.error(
            `❌ ES Bulk partially failed (${failedItems.length} items):`,
            failedItems[0]?.index?.error
          );
        } else {
          console.log(`📥 ES Writer indexed ${operations.length / 2} logs`);
        }

        await heartbeat();
      } catch (err) {
        console.error("❌ ES Bulk request failed:", err.message);
        throw err;
      }
    },
  });
};
