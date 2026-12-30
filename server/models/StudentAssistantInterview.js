const mongoose = require("mongoose");

const interviewQuestionSchema = new mongoose.Schema({
  question: { type: String, required: true, trim: true, maxlength: 1200 },
  competency: { type: String, required: true, trim: true, maxlength: 120 },
  difficulty: { type: String, enum: ["introductory", "intermediate", "advanced"], default: "intermediate" },
}, { _id: false });

const interviewResponseSchema = new mongoose.Schema({
  requestId: { type: String, default: null, trim: true, maxlength: 100 },
  question: { type: String, required: true, maxlength: 1200 },
  answer: { type: String, required: true, maxlength: 3000 },
  score: { type: Number, required: true, min: 0, max: 100 },
  clarity: { type: Number, required: true, min: 1, max: 5 },
  structure: { type: Number, required: true, min: 1, max: 5 },
  domainKnowledge: { type: Number, required: true, min: 1, max: 5 },
  communication: { type: Number, required: true, min: 1, max: 5 },
  strengths: { type: [{ type: String, maxlength: 300 }], default: [] },
  improvements: { type: [{ type: String, maxlength: 300 }], default: [] },
  feedback: { type: String, required: true, maxlength: 2000 },
}, { timestamps: true, _id: false });

const interviewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  role: { type: String, required: true, trim: true, maxlength: 120 },
  stream: { type: String, required: true, trim: true, maxlength: 80 },
  questions: {
    type: [interviewQuestionSchema],
    validate: {
      validator: (items) => items.length >= 5 && items.length <= 8,
      message: "An interview must contain between five and eight questions.",
    },
  },
  currentQuestionIndex: { type: Number, min: 0, default: 0 },
  responses: { type: [interviewResponseSchema], default: [] },
  overallScore: { type: Number, min: 0, max: 100, default: null },
  status: { type: String, enum: ["in-progress", "completed"], default: "in-progress" },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

interviewSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("StudentAssistantInterview", interviewSchema);
