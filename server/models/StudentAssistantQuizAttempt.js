const mongoose = require("mongoose");

const quizQuestionSchema = new mongoose.Schema({
  prompt: { type: String, required: true, trim: true, maxlength: 1000 },
  options: {
    type: [{ type: String, trim: true, maxlength: 300 }],
    validate: {
      validator: (items) => items.length === 4,
      message: "Each quiz question must have exactly four options.",
    },
  },
  correctAnswer: { type: Number, required: true, min: 0, max: 3 },
  explanation: { type: String, required: true, trim: true, maxlength: 1500 },
}, { _id: false });

const responseSchema = new mongoose.Schema({
  questionIndex: { type: Number, required: true, min: 0 },
  selectedOption: { type: Number, required: true, min: 0, max: 3 },
  isCorrect: { type: Boolean, required: true },
}, { _id: false });

const quizAttemptSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  topic: { type: String, required: true, trim: true, maxlength: 120 },
  stream: { type: String, required: true, trim: true, maxlength: 80 },
  difficulty: { type: String, enum: ["easy", "medium", "hard"], required: true },
  questions: {
    type: [quizQuestionSchema],
    validate: {
      validator: (items) => items.length >= 5 && items.length <= 10,
      message: "A quiz must contain between five and ten questions.",
    },
  },
  responses: { type: [responseSchema], default: [] },
  score: { type: Number, min: 0, max: 100, default: null },
  status: { type: String, enum: ["in-progress", "completed"], default: "in-progress" },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

quizAttemptSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("StudentAssistantQuizAttempt", quizAttemptSchema);
