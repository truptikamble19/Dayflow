const mongoose = require("mongoose");

const NOTIFICATION_LOG_RETENTION_SECONDS = 90 * 24 * 60 * 60;

const notificationLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dedupeKey: { type: String, required: true, unique: true },
    type: {
      type: String,
      enum: ["scheduled-task", "estimated-time", "routine"],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
    status: {
      type: String,
      enum: ["processing", "sent"],
      default: "processing",
    },
    // Starts at one for the initial delivery; incremented on each lease reclaim.
    attemptCount: { type: Number, default: 1, min: 1 },
    lockedUntil: { type: Date, default: null },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Keep only a bounded history of sent reminder deduplication records.
notificationLogSchema.index(
  { sentAt: 1 },
  { expireAfterSeconds: NOTIFICATION_LOG_RETENTION_SECONDS }
);

// Abandoned processing reservations are safe to remove after their lease
// expires. Successful records clear lockedUntil and follow the 90-day sentAt
// retention policy above.
notificationLogSchema.index(
  { lockedUntil: 1 },
  { expireAfterSeconds: 0 }
);

module.exports = mongoose.model("NotificationLog", notificationLogSchema);
