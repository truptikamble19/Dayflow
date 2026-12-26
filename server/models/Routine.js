
const mongoose = require("mongoose");

const routineSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    time: {
      type: String,
      default: "",
    },

    completedDates: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

routineSchema.index({ user: 1, createdAt: 1 });

module.exports = mongoose.model("Routine", routineSchema);
