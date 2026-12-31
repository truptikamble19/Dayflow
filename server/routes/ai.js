
const express = require("express");
const { GoogleGenAI } = require("@google/genai");
const { getGeminiModel, generateGeminiContent } = require("../config/ai");
const Task = require("../models/Task");
const protect = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimiter");
const normalizeAiSuggestions = require("../utils/normalizeAiSuggestions");
const buildSmartTimeCoachContext = require("../utils/smartTimeCoachContext");
const { MAX_SMART_COACH_TASKS } = buildSmartTimeCoachContext;

const createAiRouter = ({
  getApiKey = () => process.env.GEMINI_API_KEY,
  createClient = (apiKey) => new GoogleGenAI({ apiKey, apiVersion: "v1beta" }),
  authenticate = protect,
  rateLimit = createRateLimiter({
    limit: 10,
    windowMs: 5 * 60 * 1000,
    getClientKey: (req) => req.userId || "unknown",
    message: "Too many Smart Time Coach requests. Please try again later.",
  }),
} = {}) => {
  const router = express.Router();

  // Generate optional Smart Time Coach suggestions. The Gemini SDK client is
  // created only after a request confirms that the optional key is configured.
  router.post("/suggestions", authenticate, rateLimit, async (req, res) => {
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.status(503).json({
        message: "Gemini API key is not configured."
      });
    }

    const ai = createClient(apiKey);

    // Keep the AI prompt bounded and focused on unfinished work. Selecting only
    // the fields below also avoids loading unrelated task metadata into memory.
    const tasks = await Task.find({
      user: req.userId,
      completed: false
    })
      .select("title description category dueDate time priority estimatedDuration totalTimeSpentSeconds completed")
      .sort({ dueDate: 1, time: 1 })
      .limit(MAX_SMART_COACH_TASKS);

    if (tasks.length === 0) {
      return res.json({
        suggestions: [],
        message: "Add some active tasks to receive personalized suggestions."
      });
    }

    // Keep each description short so a large task list cannot create an
    // unexpectedly large prompt or expose fields the coach does not need.
    const taskData = buildSmartTimeCoachContext(tasks);

    const prompt = `
You are Dayflow's Smart Time Coach, a helpful productivity assistant.

Analyze the user's tasks and provide practical, personalized productivity suggestions.

USER TASKS:
${JSON.stringify(taskData, null, 2)}

RULES:
1. Give suggestions based only on the provided task information.
2. Identify useful improvements in scheduling, prioritization and time management.
3. Be realistic and supportive.
4. Never pressure, guilt or criticize the user.
5. Never assume missing information.
6. Do not modify or reschedule any task.
7. Suggestions are optional. The user has complete control.

Return ONLY valid JSON in this exact structure:

{
  "suggestions": [
    {
      "title": "Short suggestion title",
      "reason": "Why this suggestion may help",
      "action": "A practical action the user could consider",
      "type": "priority"
    }
  ]
}

Provide 3 to 5 useful suggestions when the task data supports them.
Use these types where appropriate: priority, scheduling, focus, balance.
If there is insufficient information, provide fewer suggestions.
`;

    const response = await generateGeminiContent(ai, {
      model: getGeminiModel(),
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });

    const result = JSON.parse(response.text);

    return res.json({
      suggestions: normalizeAiSuggestions(result.suggestions)
    });

  
} catch (error) {
  console.error("AI suggestion generation failed:", error.message);

  return res.status(500).json({
    message: "Unable to generate AI suggestions right now."
  });
}

  });

  return router;
};

module.exports = createAiRouter();
module.exports.createAiRouter = createAiRouter;
