import "dotenv/config";
import path from "path";
import http from "http";
import express from "express";
import mongoose from "mongoose";
import mongoSanitize from "express-mongo-sanitize";
import xss from "xss-clean";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";

import connectDB from "./config/db.js";
import routes from "./routes/index.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { originGuard } from "./middleware/originGuard.js";
import { protect } from "./middleware/auth.js";
import { onlyOwnSchoolFiles } from "./middleware/uploadAccess.js";
import { requireActiveSubscription } from "./middleware/subscription.js";
import { ensureDefaultPlans } from "./services/subscriptionService.js";
import { fixGradeIndexes } from "./utils/fixIndexes.js";
import Grade from "./models/Grade.js";
import { initSocket, closeSocket } from "./utils/socket.js";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// In production a weak or missing JWT secret would let anyone forge a login
// token (for any school), so refuse to start.
if (process.env.NODE_ENV === "production") {
  const secret = process.env.JWT_SECRET || "";
  if (secret.length < 32 || secret.startsWith("replace_with")) {
    console.error("JWT_SECRET must be a random string of at least 32 characters in production.");
    process.exit(1);
  }
}

// Connect once, then make sure the three launch plans exist. This only INSERTS
// missing plans (never overwrites edited ones), so it is safe on every start.
connectDB()
  .then(() => (process.env.AUTO_FIX_INDEXES === "false" ? null : fixGradeIndexes(Grade)))
  .then(() => (process.env.SEED_PLANS_ON_BOOT === "false" ? null : ensureDefaultPlans()))
  .catch((err) => console.error("Plan initialisation failed:", err.message));

const app = express();
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

// Behind a reverse proxy / load balancer set TRUST_PROXY (e.g. 1) so rate limiting and audit
// logs see the real client IP instead of the proxy's. Leave unset when clients connect directly.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isInteger(hops) ? hops : process.env.TRUST_PROXY);
}

// --- Security & parsing middleware ---
// crossOriginResourcePolicy defaults to "same-origin", which would block
// the client (a different origin in dev — different port) from loading
// uploaded attachments served below. Everything else stays at helmet's
// secure defaults.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);
// The raw body is kept for the payment webhook, whose HMAC signature is
// computed over the exact bytes the provider sent.
app.use(
  express.json({
    limit: "50kb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "50kb" }));
app.use(cookieParser());
app.use(mongoSanitize()); // strips $ and . operators from req.body/query/params
app.use(xss()); // sanitizes user input against basic XSS

if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}

// Uploaded assignment/submission files — served outside /api since they're
// static assets, not JSON API responses. Frontend builds URLs as
// `${SERVER_ORIGIN}${attachment.url}` (see client/src/services/api.js).
// Files are private: you must be logged in AND the file must be inside your
// own school's folder (/uploads/<schoolId>/...).
app.use(
  "/uploads",
  protect,
  onlyOwnSchoolFiles,
  requireActiveSubscription,
  express.static(path.join(__dirname, "uploads"), {
    dotfiles: "deny",
    // Only images and PDFs may open inside the browser; everything else downloads, never renders.
    setHeaders: (res, filePath) => {
      if (!/\.(png|jpe?g|gif|pdf)$/i.test(filePath)) res.setHeader("Content-Disposition", "attachment");
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  })
);

app.use("/api", apiLimiter);
// CSRF defence for cookie sessions: state-changing browser requests must come from our own frontend.
app.use("/api", originGuard([CLIENT_URL]));

// Liveness: the process is up (never touches the database).
app.get("/api/health/live", (req, res) => res.status(200).json({ success: true, message: "alive" }));

// Readiness (used by Docker / load balancers): only "healthy" while MongoDB is connected, so the API
// never reports ready before, or after losing, its database.
app.get("/api/health", (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ success: false, message: "Database not ready" });
  }
  res.status(200).json({ success: true, message: "API is healthy" });
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);

// Wrap in a plain http.Server so Socket.IO can share the same port as the
// REST API — real-time messaging/notifications (Phase 8) run over this.
const server = http.createServer(app);
initSocket(server, CLIENT_URL);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || "development"} mode on port ${PORT}`);
});

// Graceful shutdown (docker stop / deploys): stop taking new connections, close sockets and the
// database, then exit. A hard exit follows after 10 s if something hangs.
if (process.env.NODE_ENV !== "test") {
  const shutdown = (signal) => {
    console.log(`${signal} received: shutting down`);
    const force = setTimeout(() => process.exit(1), 10000);
    force.unref();
    closeSocket();
    server.close(async () => {
      try { await mongoose.connection.close(); } catch { /* already closed */ }
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

export default app;
