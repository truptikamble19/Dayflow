
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const webpush = require("web-push");

const connectDB = require("./config/db");
const authRoutes = require("./routes/auth");
const taskRoutes = require("./routes/tasks");
const routineRoutes = require("./routes/routines");
const aiRoutes = require("./routes/ai");
const pulseRoutes = require("./routes/pulse");
const pushRoutes = require("./routes/push");
const startReminderScheduler = require("./utils/reminderScheduler");
const app = express();

// Middleware
app.use(express.json());

app.use(cors({
  origin: [
    "http://localhost:5173",
    "http://localhost:5174"
  ]
}));

// Web Push Configuration
webpush.setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// Health Check
app.get("/api/health", (req, res) => {
  res.json({
    status: "success",
    message: "Dayflow API is running!"
  });
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/routines", routineRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/pulse", pulseRoutes);
app.use("/api/push", pushRoutes);

// Start Server
const startServer = async () => {
  try {
    await connectDB();

// Start automatic background reminders
startReminderScheduler();

const PORT = process.env.PORT || 5000;

    app.listen(PORT, () => {
      console.log(`Dayflow server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();
