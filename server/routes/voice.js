const express = require("express");
const { GoogleGenAI } = require("@google/genai");
const User = require("../models/User");
const StudentAssistantConversation = require("../models/StudentAssistantConversation");
const protect = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimiter");

const LANGUAGES = new Set(["en-IN", "en-US", "hi-IN", "mr-IN"]);
const MODES = new Set(["learn", "exam", "quiz", "interview", "general"]);

function buildVoiceInstruction(user, mode) {
  const profile = user?.educationProfile || {};
  const modeGuidance = {
    learn: "Teach conversationally. Explain one idea at a time, use discipline-relevant examples, and check understanding naturally.",
    exam: "Act as a supportive exam coach. Ask about syllabus and timeline when needed, then practise recall and clarify misconceptions.",
    quiz: "Run an oral quiz one question at a time. Wait for the learner's answer, assess it, explain briefly, then adapt difficulty.",
    interview: "Act as a realistic professional interviewer for the learner's target role or discipline. Ask one question at a time, listen fully, ask relevant follow-ups, and give specific feedback.",
    general: "Help with learning, academic decisions, communication skills and career preparation.",
  };
  return [
    "You are Dayflow's natural, warm, voice-first Student Assistant. Speak like a patient human conversation partner, not like a scripted IVR.",
    "Keep spoken replies concise and clear. Use natural turn-taking, ask one question at a time, pause for the learner, and allow them to interrupt you.",
    "Never assume the learner studies engineering. Adapt examples and terminology to their stream and level.",
    `Learner name: ${user?.name || "Student"}.`,
    `Education level: ${profile.educationLevel || "not specified"}.`,
    `Stream: ${profile.stream || "not specified"}.`,
    `Specialization: ${profile.specialization || "not specified"}.`,
    `Skills: ${Array.isArray(profile.skills) ? profile.skills.join(", ") : "not specified"}.`,
    `Learning goals: ${Array.isArray(profile.learningGoals) ? profile.learningGoals.join(", ") : "not specified"}.`,
    `Target role: ${profile.targetRole || "not specified"}.`,
    modeGuidance[mode] || modeGuidance.general,
    "Be honest about uncertainty. Do not invent exam rules, qualifications or career guarantees. Do not claim to be human.",
  ].join("\n");
}

function normalizeVoiceTranscript(incoming) {
  if (!Array.isArray(incoming) || incoming.length < 1 || incoming.length > 40) return null;
  const messages = [];
  for (const item of incoming) {
    const clientMessageId = typeof item?.clientMessageId === "string" ? item.clientMessageId.trim() : "";
    if (
      !item ||
      !["user", "model"].includes(item.role) ||
      typeof item.text !== "string" ||
      !item.text.trim() ||
      item.text.trim().length > 3000 ||
      clientMessageId.length < 8 ||
      clientMessageId.length > 100 ||
      !/^[a-zA-Z0-9._:-]+$/.test(clientMessageId)
    ) return null;
    messages.push({ clientMessageId, role: item.role, text: item.text.trim() });
  }
  if (new Set(messages.map((item) => item.clientMessageId)).size !== messages.length) return null;
  return messages;
}

function createStudentAssistantVoiceRouter({
  getApiKey = () => process.env.GEMINI_API_KEY,
  createClient = (apiKey) => new GoogleGenAI({ apiKey, apiVersion: "v1beta" }),
  authenticate = protect,
  rateLimit = createRateLimiter({
    limit: 5,
    windowMs: 10 * 60 * 1000,
    getClientKey: (req) => req.userId || "unknown",
    message: "You're starting voice sessions too quickly. Please wait a moment.",
  }),
  transcriptRateLimit = createRateLimiter({
    limit: 20,
    windowMs: 10 * 60 * 1000,
    getClientKey: (req) => req.userId || "unknown",
    message: "You're saving voice transcripts too quickly. Please wait a moment.",
  }),
  findUser = (userId) => User.findById(userId).select("name educationProfile"),
  Conversation = StudentAssistantConversation,
} = {}) {
  const router = express.Router();

  router.post("/:conversationId/transcript", authenticate, transcriptRateLimit, async (req, res) => {
    const messages = normalizeVoiceTranscript(req.body?.messages);
    if (!messages) {
      return res.status(400).json({ message: "The voice transcript must contain 1–40 unique, valid messages with client IDs, each up to 3000 characters." });
    }
    try {
      const conversationFilter = { _id: req.params.conversationId, user: req.userId };
      const conversation = await Conversation.findOne(conversationFilter).select("title messages");
      if (!conversation) return res.status(404).json({ message: "Conversation not found." });

      const existingIds = new Set((conversation.messages || []).map((item) => item.clientMessageId).filter(Boolean));
      const missing = messages.filter((item) => !existingIds.has(item.clientMessageId));
      if (!missing.length) {
        const existingById = new Map((conversation.messages || []).map((item) => [item.clientMessageId, item]));
        return res.json({
          saved: true,
          duplicate: true,
          messages: messages.map((item) => {
            const savedMessage = existingById.get(item.clientMessageId);
            return { id: savedMessage._id, clientMessageId: item.clientMessageId, role: item.role === "model" ? "assistant" : "user", text: item.text };
          }),
        });
      }

      const lastMessageAt = new Date();
      const update = {
        $push: { messages: { $each: missing } },
        $set: { lastMessageAt },
      };
      if (conversation.title === "New conversation") {
        const firstUserMessage = messages.find((item) => item.role === "user");
        if (firstUserMessage) update.$set.title = firstUserMessage.text.replace(/\s+/g, " ").slice(0, 72);
      }
      const saved = await Conversation.findOneAndUpdate(
        {
          ...conversationFilter,
          [`messages.${200 - missing.length}`]: { $exists: false },
          $nor: [{ messages: { $elemMatch: { clientMessageId: { $in: missing.map((item) => item.clientMessageId) } } } }],
        },
        update,
        { new: true, runValidators: true }
      );
      if (!saved) {
        const latest = await Conversation.findOne(conversationFilter).select("messages");
        const latestById = new Map((latest?.messages || []).map((item) => [item.clientMessageId, item]));
        if (messages.every((item) => latestById.has(item.clientMessageId))) {
          return res.json({
            saved: true,
            duplicate: true,
            messages: messages.map((item) => {
              const savedMessage = latestById.get(item.clientMessageId);
              return { id: savedMessage._id, clientMessageId: item.clientMessageId, role: item.role === "model" ? "assistant" : "user", text: item.text };
            }),
          });
        }
        return res.status(409).json({ message: "This conversation changed or reached its message limit. Reload it before saving more voice messages." });
      }
      const savedById = new Map(saved.messages.map((item) => [item.clientMessageId, item]));
      return res.json({
        saved: true,
        messages: messages.map((item) => {
          const savedMessage = savedById.get(item.clientMessageId);
          return { id: savedMessage._id, clientMessageId: item.clientMessageId, role: item.role === "model" ? "assistant" : "user", text: item.text };
        }),
      });
    } catch (error) {
      if (error.name === "CastError") return res.status(400).json({ message: "Invalid conversation ID." });
      console.error("Student Assistant voice transcript save failed:", error.message);
      return res.status(500).json({ message: "Unable to save the voice transcript." });
    }
  });

  router.post("/session", authenticate, rateLimit, async (req, res) => {
    const language = LANGUAGES.has(req.body?.language) ? req.body.language : "en-IN";
    const mode = MODES.has(req.body?.mode) ? req.body.mode : "general";
    try {
      const apiKey = getApiKey();
      if (!apiKey) {
        return res.status(503).json({
          message: "Real-time voice is not configured. Add GEMINI_API_KEY to the server environment.",
        });
      }
      const user = await findUser(req.userId);
      if (!user) return res.status(404).json({ message: "Student account not found." });

      const ai = createClient(apiKey);
      const interaction = await ai.interactions.create({
        model: "gemini-live-1",
        store: false,
        system_instruction: buildVoiceInstruction(user, mode),
        generation_config: {
          thinking_level: "low",
          speech_config: [{ voice: "Fola", language }],
        },
        api_version: "v1beta",
      });
      if (!interaction?.id) {
        return res.status(502).json({ message: "The voice provider did not create a live session. Please try again." });
      }
      const tokenResponse = await ai.interactions.authTokens.create(
        interaction.id,
        { api_version: "v1beta" }
      );
      if (!tokenResponse?.auth_token) {
        return res.status(502).json({ message: "Unable to secure the voice session. Please try again." });
      }
      return res.status(201).json({
        interactionId: interaction.id,
        authToken: tokenResponse.auth_token,
        expiresAt: tokenResponse.expires_at || null,
        model: "gemini-live-1",
      });
    } catch (error) {
      const providerStatus = Number(error.status || error.statusCode);
      if (providerStatus === 403 || providerStatus === 401 || /permission denied|paid.?tier|billing required/i.test(error.message || "")) {
        return res.status(503).json({
          code: "VOICE_PAID_TIER_REQUIRED",
          message: "Your Gemini API key does not have access to real-time voice. Gemini Live requires a paid-tier API key. Text chat and quizzes remain available.",
        });
      }
      console.error("Student Assistant voice session failed:", error.message);
      return res.status(502).json({
        message: "Unable to start a voice session right now. Check your server configuration and try again.",
      });
    }
  });

  return router;
}

module.exports = createStudentAssistantVoiceRouter();
module.exports.createStudentAssistantVoiceRouter = createStudentAssistantVoiceRouter;
module.exports.buildVoiceInstruction = buildVoiceInstruction;
module.exports.normalizeVoiceTranscript = normalizeVoiceTranscript;
module.exports.LANGUAGES = LANGUAGES;
