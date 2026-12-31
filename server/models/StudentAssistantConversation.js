const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "model"],
      required: true,
    },
    clientMessageId: { type: String, trim: true, maxlength: 100, default: null },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 12000,
    },
  },
  { timestamps: true }
);

const conversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "New conversation",
    },
    mode: {
      type: String,
      enum: ["learn", "exam", "quiz", "interview", "general"],
      default: "general",
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

conversationSchema.index({ user: 1, lastMessageAt: -1 });

module.exports = mongoose.model("StudentAssistantConversation", conversationSchema);
