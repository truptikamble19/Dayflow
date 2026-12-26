
const express = require("express");
const { GoogleGenAI } = require("@google/genai");
const Task = require("../models/Task");
const protect = require("../middleware/authMiddleware");
const normalizeAiSuggestions = require("../utils/normalizeAiSuggestions");

const router = express.Router();

// Initialize Gemini using the backend API key

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta"
});


// Generate optional Smart Time Coach suggestions
router.post("/suggestions", protect, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        message: "Gemini API key is not configured."
      });
    }

    // Fetch only the logged-in user's tasks
    const tasks = await Task.find({
      user: req.userId
    }).sort({ dueDate: 1 });

    if (tasks.length === 0) {
      return res.json({
        suggestions: [],
        message: "Add some tasks to receive personalized suggestions."
      });
    }

    // Share only the task information needed by the AI
    const taskData = tasks.map((task) => ({
      title: task.title,
      description: task.description,
      category: task.category,
      dueDate: task.dueDate,
      time: task.time,
      priority: task.priority,
      estimatedDuration: task.estimatedDuration,
      totalTimeSpentSeconds: task.totalTimeSpentSeconds,
      completed: task.completed
    }));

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

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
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

module.exports = router;
