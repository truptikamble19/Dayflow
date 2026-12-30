
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const webpush = require("web-push");

const connectDB = require("./config/db");
const authRoutes = require("./routes/auth");
const taskRoutes = require("./routes/tasks");
const routineRoutes = require("./routes/routines");
const aiRoutes = require("./routes/ai");
const studentAssistantRoutes = require("./routes/assistant");
const studentAssistantAssessmentRoutes = require("./routes/assessments");
const studentAssistantVoiceRoutes = require("./routes/voice");
const studentAssistantInterviewRoutes = require("./routes/interviews");
const pulseRoutes = require("./routes/pulse");
const pushRoutes = require("./routes/push");
const healthRoutes = require("./routes/health");
const startReminderScheduler = require("./utils/reminderScheduler");
const jsonErrorHandler = require("./middleware/jsonErrorHandler");
const corsErrorHandler = require("./middleware/corsErrorHandler");
const apiNotFound = require("./middleware/apiNotFound");
const { getTrustedProxyHops } = require("./utils/trustedProxyConfig");
const { createGracefulShutdown } = require("./utils/gracefulShutdown");
const { validateEnvironment } = require("./utils/validateEnvironment");
const app = express();
let httpServer = null;

// Only trust the explicitly configured number of reverse-proxy hops. This
// keeps req.ip accurate for per-client rate limits without trusting arbitrary
// forwarded headers by default.
app.set("trust proxy", getTrustedProxyHops(process.env.TRUST_PROXY_HOPS));

// Middleware
app.use(express.json());

const configuredClientOrigins = (process.env.CLIENT_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://localhost:5174",
  ...configuredClientOrigins,
]);

app.use(cors({
  origin: (origin, callback) => {
    // Allow tools and same-origin requests that do not send an Origin header.
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }

    const error = new Error("CORS origin denied.");
    error.code = "CORS_ORIGIN_DENIED";
    return callback(error);
  },
}));

// Web Push is optional for local development and deployments that have not
// configured VAPID keys yet. The rest of the API can still start without it.
let vapidConfigured = Boolean(
  process.env.VAPID_SUBJECT &&
  process.env.VAPID_PUBLIC_KEY &&
  process.env.VAPID_PRIVATE_KEY
);

if (vapidConfigured) {
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT,
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
  } catch (error) {
    vapidConfigured = false;
    console.error("Web Push is disabled because the VAPID configuration is invalid:", error.message);
  }
} else {
  console.warn(
    "Web Push is disabled: configure VAPID_SUBJECT, VAPID_PUBLIC_KEY, and VAPID_PRIVATE_KEY."
  );
}

// Health and readiness checks
app.use("/api/health", healthRoutes);

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/routines", routineRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/assistant", studentAssistantRoutes);
app.use("/api/assistant/assessments", studentAssistantAssessmentRoutes);
app.use("/api/assistant/voice", studentAssistantVoiceRoutes);
app.use("/api/assistant/interviews", studentAssistantInterviewRoutes);
app.use("/api/pulse", pulseRoutes);
app.use("/api/push", pushRoutes);

// Return a JSON 404 for unknown API paths before handling parser/CORS errors.
app.use("/api", apiNotFound);

// Keep malformed JSON and rejected CORS responses consistent with the API.
app.use(jsonErrorHandler);
app.use(corsErrorHandler);

// Start Server
const shutdown = createGracefulShutdown({
  getServer: () => httpServer,
  stopReminderScheduler: startReminderScheduler.stopReminderScheduler,
  disconnectDatabase: () => mongoose.disconnect(),
});

const startServer = async () => {
  try {
    validateEnvironment(process.env);
    await connectDB();

// Run background reminders only when server-side Web Push is configured.
if (vapidConfigured) {
  startReminderScheduler();
} else {
  console.warn("Reminder scheduler was not started because Web Push is disabled.");
}

const PORT = process.env.PORT || 5000;

    httpServer = app.listen(PORT, () => {
      console.log(`Dayflow server running on port ${PORT}`);
    });

    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();
