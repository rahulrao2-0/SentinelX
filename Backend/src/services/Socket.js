import { verifyToken } from "../utils/jwt.js";

const getCookieValue = (cookieHeader = "", name) => {
  const match = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
};

/**
 * Configure JWT handshake authentication and tenant-isolated Socket.IO rooms.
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

  io.on("connection", (socket) => {
    const room = `live_logs_${socket.user.projectId}`;
    socket.join(room);
    console.log(`[Socket.io] Client ${socket.id} joined room '${room}'`);

    socket.on("disconnect", () => {
      console.log(`[Socket.io] Client disconnected: ${socket.id}`);
    });
  });
};
