import { kafka } from "./config.js";

const producer = kafka.producer();

export const connectProducer = async () => {
  await producer.connect();
  console.log("✅ Kafka Producer connected");
};

/**
 * Publish one log or a batch of logs to the Kafka logs-raw topic.
 */
export const sendLogToKafka = async (logData) => {
  const items = Array.isArray(logData) ? logData : [logData];
  if (items.length === 0) return;

  try {
    await producer.send({
      topic: "logs-raw",
      messages: items.map((log) => ({
        key: log.projectId ? String(log.projectId) : undefined,
        value: JSON.stringify(log),
      })),
    });
  } catch (error) {
    console.error("❌ Error sending log batch to Kafka:", error);
    throw error;
  }
};
