import "./src/config/env.js";

import { connectDB } from "./src/config/db.js";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { createServer } from "http";
import { Server } from "socket.io";
import authRoutes from "./src/routes/auth.js";
import logsRoutes from "./src/routes/logs.js";
import { connectProducer } from "./src/kafka/producer.js";
import { startConsumer } from "./src/kafka/consumer.js";
import { startEsWriter } from "./src/kafka/esWriter.js";
import { initSocket } from "./src/services/Socket.js";

import {initRedis} from "./src/config/redis.js";
import {initElasticsearch} from "./src/config/elasticsearch.js";

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Create HTTP server to attach Socket.io
const httpServer = createServer(app);
export const io = new Server(httpServer, {
  cors: {
    origin: true,
    credentials: true,
  },
});

initSocket(io);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: "50mb" })); // Increased limit to handle massive log batches

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/logs", logsRoutes);

// Start HTTP server immediately
httpServer.listen(PORT, () => {
  console.log(`🚀 SentinelX API Server is running on http://localhost:${PORT}`);
});

// Initialize database and Kafka services concurrently in the background
const initServices = async () => {
  try {
    await Promise.all([ connectDB(),initRedis(),initElasticsearch()]);

    // Connect Kafka Producer and Consumer concurrently without blocking server startup
    await Promise.all([connectProducer(), startConsumer(io), startEsWriter()]);
    console.log("✅ Kafka services initialized");
  } catch (err) {
    console.error("❌ Failed to initialize background services:", err);
  }
};

initServices();
