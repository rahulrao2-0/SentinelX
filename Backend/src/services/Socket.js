import { v4 as uuidv4 } from "uuid";
import { verifyToken } from "../utils/jwt.js";
import { redis } from "../config/redis.js";

const CHAT_LIMIT = 50;
const PINS_LIMIT = 20;
const DEBUG_TTL_SECONDS = 86_400;

const getCookieValue = (cookieHeader = "", name) => {
  const match = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
};

const loadList = async (key, limit) => {
  try {
    const items = await redis.lrange(key, 0, limit - 1);
    return items.map((raw) => JSON.parse(raw));
  } catch {
    return [];
  }
};

const pushListItem = async (key, item, limit) => {
  try {
    await redis.lpush(key, JSON.stringify(item));
    await redis.ltrim(key, 0, limit - 1);
    await redis.expire(key, DEBUG_TTL_SECONDS);
  } catch (err) {
    console.warn("⚠️ Debug room Redis write skipped:", err.message);
  }
};

/**
 * Configure JWT handshake auth, tenant Socket.IO rooms, and Debug Room chat/pins.
 */
export const initSocket = (io) => {
  io.use((socket, next) => {
    const token =
      getCookieValue(socket.handshake.headers.cookie, "accessToken") ||
      socket.handshake.auth?.token;

    if (!token) {
      return next(new Error("Access token required"));
    }

    const user = verifyToken(token);
    if (!user?.projectId) {
      return next(new Error("Invalid or expired token"));
    }

    socket.user = user;
    next();
  });

  io.on("connection", async (socket) => {
    const projectId = socket.user.projectId;
    const room = `live_logs_${projectId}`;
    const chatKey = `debug:chat:${projectId}`;
    const pinsKey = `debug:pins:${projectId}`;

    socket.join(room);
    console.log(`[Socket.io] Client ${socket.id} joined room '${room}'`);

    const sendHistory = async () => {
      const [messages, pins] = await Promise.all([
        loadList(chatKey, CHAT_LIMIT),
        loadList(pinsKey, PINS_LIMIT),
      ]);
      socket.emit("debug_history", {
        messages: messages.reverse(),
        pins,
      });
    };

    await sendHistory();
    socket.on("debug:request_history", sendHistory);

    socket.on("debug:send_message", async (payload = {}) => {
      const text = typeof payload.text === "string" ? payload.text.trim() : "";
      if (!text || text.length > 1000) return;

      const msg = {
        id: uuidv4().slice(0, 8),
        user: socket.user.name || socket.user.email || "Engineer",
        role: socket.user.role || "engineer",
        message: text,
        createdAt: new Date().toISOString(),
      };

      await pushListItem(chatKey, msg, CHAT_LIMIT);
      io.to(room).emit("debug_message", msg);
    });

    socket.on("debug:pin_log", async (payload = {}) => {
      const text = typeof payload.text === "string" ? payload.text.trim() : "";
      if (!text) return;

      const pin = {
        id: uuidv4().slice(0, 8),
        service: payload.service || "unknown-service",
        level: payload.level || "error",
        message: text.slice(0, 500),
        traceId: payload.traceId || null,
        pinnedBy: socket.user.name || socket.user.email || "Engineer",
        pinnedAt: new Date().toISOString(),
      };

      await pushListItem(pinsKey, pin, PINS_LIMIT);
      io.to(room).emit("debug_pinned", pin);
    });

    socket.on("debug:unpin_log", async ({ id } = {}) => {
      if (!id) return;
      try {
        const pins = await loadList(pinsKey, PINS_LIMIT);
        const remaining = pins.filter((p) => p.id !== id);
        await redis.del(pinsKey);
        for (const item of remaining.reverse()) {
          await redis.lpush(pinsKey, JSON.stringify(item));
        }
        if (remaining.length > 0) {
          await redis.expire(pinsKey, DEBUG_TTL_SECONDS);
        }
      } catch (err) {
        console.warn("⚠️ Debug room unpin failed:", err.message);
      }
      io.to(room).emit("debug_unpinned", { id });
    });

    socket.on("disconnect", () => {
      console.log(`[Socket.io] Client disconnected: ${socket.id}`);
    });
  });
};
