import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import School from "../models/School.js";
import { extractToken, isCookieOnly, parseCookieHeader, tokenVersionMatches, isAllowedSocketOrigin } from "./sessionRules.js";

// Module-level singleton: server.js calls initSocket() once at boot;
// controllers elsewhere call getIO() to emit without needing the instance
// threaded through every function call.
let io = null;

// userId (string) -> Set of connected socket ids. A user can have more
// than one tab/device open, so "online" means the set is non-empty.
const onlineUsers = new Map();

// Checks the JWT the same way the protect middleware does: the user must
// exist and be active, and the school must exist and be active.
// Returns the user, or throws an Error if the socket must be refused.
const authenticateSocket = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  const user = await User.findById(decoded.id);
  if (!user || user.status !== "active") throw new Error("Authentication failed");
  if (!tokenVersionMatches(decoded, user)) throw new Error("Authentication failed"); // logged out elsewhere
  if (user.mustChangePassword) throw new Error("Authentication failed"); // temporary password not changed yet

  // Platform owners have no school and do not use real-time school features.
  if (!user.schoolId || !decoded.schoolId) throw new Error("Authentication failed");
  if (String(decoded.schoolId) !== String(user.schoolId)) throw new Error("Authentication failed");

  const school = await School.findById(user.schoolId);
  if (!school || school.status !== "active") throw new Error("School is not active");

  return user;
};

const initSocket = (httpServer, corsOrigin) => {
  const allowedOrigins = [].concat(corsOrigin).map((o) => {
    try { return new URL(o).origin; } catch { return o; }
  });
  io = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
    // WebSocket upgrades are not protected by CORS: refuse pages from other origins explicitly,
    // otherwise a malicious site could open a socket with the visitor's cookie.
    allowRequest: (req, callback) => callback(null, isAllowedSocketOrigin(req.headers.origin, allowedOrigins)),
  });

  // Every socket must authenticate with the same JWT used for API auth
  // (sent as `auth: { token }` on the client) — no anonymous sockets.
  io.use(async (socket, next) => {
    try {
      // Same sources as the HTTP API: the httpOnly cookie, or (unless AUTH_COOKIE_ONLY) an explicit token.
      const token = extractToken({
        cookies: parseCookieHeader(socket.handshake.headers?.cookie),
        authorization: socket.handshake.auth?.token ? `Bearer ${socket.handshake.auth.token}` : undefined,
        cookieOnly: isCookieOnly(),
      });
      if (!token) return next(new Error("Authentication required"));
      const user = await authenticateSocket(token);
      socket.userId = user._id.toString();
      socket.schoolId = user.schoolId.toString();
      next();
    } catch (err) {
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket) => {
    const uid = socket.userId;
    const schoolRoom = `school:${socket.schoolId}`;

    // Personal room so we can push events to "this user" (all their tabs)
    // without knowing which conversation/page they currently have open.
    socket.join(`user:${uid}`);
    // School room: used for presence, so it never leaves the school.
    socket.join(schoolRoom);

    if (!onlineUsers.has(uid)) onlineUsers.set(uid, new Set());
    const wasOffline = onlineUsers.get(uid).size === 0;
    onlineUsers.get(uid).add(socket.id);
    if (wasOffline) io.to(schoolRoom).emit("presence:update", { userId: uid, online: true });

    socket.on("disconnect", () => {
      const set = onlineUsers.get(uid);
      if (!set) return;
      set.delete(socket.id);
      if (set.size === 0) {
        onlineUsers.delete(uid);
        io.to(schoolRoom).emit("presence:update", { userId: uid, online: false });
      }
    });
  });

  return io;
};

const getIO = () => io;
const isOnline = (userId) => onlineUsers.has(userId.toString());
const getOnlineUserIds = () => [...onlineUsers.keys()];

// Used when a school is deactivated: kicks every connected user of that school.
const disconnectSchool = (schoolId) => {
  if (io) io.in(`school:${schoolId}`).disconnectSockets(true);
};

export { initSocket, getIO, isOnline, getOnlineUserIds, disconnectSchool, authenticateSocket };

// Drops every open socket of one user (used when the user logs out: their session was revoked).
export const disconnectUser = (userId) => {
  if (io) io.in(`user:${String(userId)}`).disconnectSockets(true);
};

// Closes every socket (graceful shutdown).
export const closeSocket = () => {
  if (io) io.close();
};
