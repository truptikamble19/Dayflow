
const mongoose = require("mongoose");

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
      enum: ["sent"],
      default: "sent",
    },

    sentAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "NotificationLog",
  notificationLogSchema
);
