
const mongoose = require("mongoose");

// Individual work sessions for a task
const timeSessionSchema = new mongoose.Schema(
  {
    startedAt: {
      type: Date,
      required: true
    },

    endedAt: {
      type: Date,
      default: null
    },

    durationSeconds: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true
  }
);

const taskSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200
    },

    description: {
      type: String,
      default: "",
      maxlength: 5000
    },

    category: {
      type: String,
      default: "Personal",
      maxlength: 80
    },

    dueDate: {
      type: String,
      required: true
    },

    time: {
      type: String,
      default: ""
    },

    estimatedDuration: {
      type: Number,
      min: 1,
      default: null
    },

    // Actual total working time in seconds
    totalTimeSpentSeconds: {
      type: Number,
      default: 0,
      min: 0
    },

    // Individual timer sessions
    timeSessions: {
      type: [timeSessionSchema],
      default: []
    },

    // Current timer state
    timerStatus: {
      type: String,
      enum: ["idle", "running", "paused"],
      default: "idle"
    },

    // Used to calculate elapsed time
    lastTimerStartedAt: {
      type: Date,
      default: null
    },

    priority: {
      type: String,
      enum: ["Low", "Medium", "High"],
      default: "Medium"
    },

    completed: {
      type: Boolean,
      default: false
    },

    completedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Efficient task retrieval
taskSchema.index({ user: 1, dueDate: 1 });

// Efficient productivity history retrieval
taskSchema.index({ user: 1, completed: 1, updatedAt: -1 });

module.exports = mongoose.model("Task", taskSchema);
