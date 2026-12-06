import {io} from "../app.js";
import { verifyToken } from "../utils/jwt.js";


const getCookieValue = (cookieHeader = "", name) => {
      const match = cookieHeader
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name}=`));
      return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
    };

io.use((socket,next)=>{
    const token = getCookieValue(socket.hanshake.headers.cookie,"accessToken")|| socket.hanshake.auth?.token;

    if(!token){
        return next(new Error("Access token required"));
    }

    const user = verifyToken(token);
    if(!user){
        return next(new Error("Invalid or expired token"));
    }

    socket.user = user;
    next();

});

// Socket.io Setup
io.on("connection", (socket) => {
  console.log(`[Socket.io] Client connected: ${socket.id}`);

  // Automatically join the single test room for testing
  socket.join("test-room");
  console.log(`[Socket.io] Client ${socket.id} joined 'test-room'`);

  socket.on("disconnect", () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});