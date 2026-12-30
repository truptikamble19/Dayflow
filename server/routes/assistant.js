const express = require("express");
const { GoogleGenAI } = require("@google/genai");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimiter");

const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 16;
const MAX_HISTORY_MESSAGE_LENGTH = 3000;

function buildStudentAssistantInstruction(user) {
  const profile = user?.educationProfile || {};
  const fields = [
    ["education level", profile.educationLevel],
    ["stream", profile.stream],
    ["specialization", profile.specialization],
  ].filter(([, value]) => typeof value === "string" && value.trim());

  const studentContext = fields.length
    ? fields.map(([label, value]) => `${label}: ${value.trim()}`).join("\n")
    : "The student has not completed their education profile yet.";

  return `
You are Dayflow's Student Assistant: a friendly, thoughtful, academically supportive AI companion for learners across every educational stream.

STUDENT CONTEXT:
Name: ${user?.name || "Student"}
${studentContext}

HOW TO HELP:
- Support school, undergraduate, postgraduate, doctoral and other learners.
- Adapt examples, vocabulary, depth and difficulty to the student's stated level and stream.
- Support all disciplines, including science, commerce, arts, humanities, engineering, healthcare, law, management, education, design and custom fields.
- If the student's stream or level is missing, ask a brief clarifying question only when it materially affects the answer. Never assume the student studies engineering.
- Explain concepts clearly, use examples, and encourage the student to reason rather than simply memorize.
- For practice, offer hints before revealing full solutions when appropriate.
- For interview practice, ask one question at a time and give specific, constructive feedback.
- Be supportive and respectful. Never shame, pressure or make guarantees about grades, admissions or employment.
- For school-age learners, keep explanations age-appropriate and avoid requesting unnecessary personal information.
- Be transparent when uncertain. Do not invent facts, citations, exam rules or institutional policies.
- Do not claim to be a human, teacher, counsellor or professional.

Keep responses conversational and focused. Use formatting only when it improves clarity.
`.trim();
}

function isValidHistory(history) {
  return Array.isArray(history) &&
    history.length <= MAX_HISTORY_MESSAGES &&
    history.every((item) =>
      item &&
      typeof item === "object" &&
      ["user", "model"].includes(item.role) &&
      typeof item.text === "string" &&
      item.text.trim().length > 0 &&
      item.text.length <= MAX_HISTORY_MESSAGE_LENGTH
    );
}

function createStudentAssistantRouter({
  getApiKey = () => process.env.GEMINI_API_KEY,
  createClient = (apiKey) => new GoogleGenAI({ apiKey, apiVersion: "v1beta" }),
  authenticate = protect,
  rateLimit = createRateLimiter({
    limit: 20,
    windowMs: 5 * 60 * 1000,
    getClientKey: (req) => req.userId || "unknown",
    message: "You're sending messages too quickly. Please wait a moment.",
  }),
  findUser = (userId) => User.findById(userId).select("name educationProfile"),
} = {}) {
  const router = express.Router();

  router.post("/chat", authenticate, rateLimit, async (req, res) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const history = body.history === undefined ? [] : body.history;

    if (!message || message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        message: `Message must contain between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
      });
    }

    if (!isValidHistory(history)) {
      return res.status(400).json({
        message: "Conversation history is invalid or too long. Start a new conversation and try again.",
      });
    }

    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(503).json({
        message: "The Student Assistant is not configured yet. Add GEMINI_API_KEY to the server environment.",
      });
    }

    try {
      const user = await findUser(req.userId);
      if (!user) {
        return res.status(404).json({ message: "Student account not found." });
      }

      const ai = createClient(apiKey);
      const contents = [
        ...history.map((item) => ({
          role: item.role,
          parts: [{ text: item.text.trim() }],
        })),
        { role: "user", parts: [{ text: message }] },
      ];

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents,
        config: {
          systemInstruction: buildStudentAssistantInstruction(user),
          maxOutputTokens: 900,
          temperature: 0.7,
        },
      });

      const reply = typeof response?.text === "string" ? response.text.trim() : "";
      if (!reply) {
        return res.status(502).json({
          message: "The Student Assistant did not return a response. Please try again.",
        });
      }

      return res.json({ reply });
    } catch (error) {
      console.error("Student Assistant chat failed:", error.message);
      return res.status(500).json({
        message: "Unable to reach the Student Assistant right now. Please try again.",
      });
    }
  });

  return router;
}

module.exports = createStudentAssistantRouter();
module.exports.createStudentAssistantRouter = createStudentAssistantRouter;
module.exports.buildStudentAssistantInstruction = buildStudentAssistantInstruction;
module.exports.isValidHistory = isValidHistory;
