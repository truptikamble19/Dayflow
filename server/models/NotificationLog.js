const mongoose = require("mongoose");

const NOTIFICATION_LOG_RETENTION_SECONDS = 90 * 24 * 60 * 60;

const notificationLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    dedupeKey: {
      type: String,
      required: true,
      unique: true,
    },

    type: {
      type: String,
      enum: [
        "scheduled-task",
        "estimated-time",
        "routine",
      ],
      required: true,
    },

    title: {
      type: String,
      required: true,
    },

    body: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["processing", "sent"],
      default: "processing",
    },

    lockedUntil: {
      type: Date,
      default: null,
    },

    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Reminder deduplication only needs a bounded history. MongoDB's TTL monitor
// removes old sent logs automatically; processing reservations have no sentAt.
notificationLogSchema.index(
  { sentAt: 1 },
  { expireAfterSeconds: NOTIFICATION_LOG_RETENTION_SECONDS }
);

module.exports = mongoose.model(
  "NotificationLog",
  notificationLogSchema
);
