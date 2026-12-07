import { kafka } from "./config.js";

const consumer = kafka.consumer({ groupId: "live-stream-group" });
const admin = kafka.admin();

export const startConsumer = async (io) => {
  // 1. Pre-create the topic using the Admin client to prevent crash
  await admin.connect();
  try {
    await admin.createTopics({
      topics: [{ topic: "logs-raw" }],
      waitForLeaders: true,
    });
    console.log('✅ Topic "logs-raw" ensured');
  } catch {
    // It's okay if it already exists
  } finally {
    await admin.disconnect();
  }

  // 2. Now start the consumer safely
  await consumer.connect();
  console.log("✅ Kafka Consumer connected");

  // Subscribe to the topic
  await consumer.subscribe({ topic: "logs-raw", fromBeginning: false });

  // Start processing messages
  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;
      const logString = message.value.toString();

      try {
        const logData = JSON.parse(logString);
        const projectId = logData.projectId;

        if (!projectId) {
          console.warn("[Kafka Consumer] Skipping log without projectId");
          return;
        }

        const room = `live_logs_${projectId}`;
        io.to(room).emit("new_log", logData);
        console.log(`[Socket.io] Emitted log to '${room}'`);
      } catch (err) {
        console.error("Failed to parse log message from Kafka", err);
      }
    },
  });
};
