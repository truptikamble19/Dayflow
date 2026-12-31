require("dotenv").config();

const { GoogleGenAI } = require("@google/genai");
const { getGeminiModel, generateGeminiContent } = require("../config/ai");

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Gemini check failed: GEMINI_API_KEY is not configured in server/.env.");
    process.exitCode = 1;
    return;
  }

  const model = getGeminiModel();
  try {
    const client = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const response = await generateGeminiContent(client, {
      model,
      contents: [{ role: "user", parts: [{ text: "Reply with the single word OK." }] }],
      config: { maxOutputTokens: 8, temperature: 0 },
    });
    const reply = typeof response?.text === "string" ? response.text.trim() : "";
    if (!reply) throw new Error("The provider returned an empty response.");
    console.log("Gemini connection successful.");
    console.log(`Model: ${model}`);
    console.log(`Test response: ${reply.slice(0, 80)}`);
  } catch (error) {
    console.error("Gemini connection check failed.");
    console.error(`Model: ${model}`);
    console.error(`HTTP status: ${error.status || error.providerStatus || "unknown"}`);
    console.error(error.message || "The provider returned an unknown error.");
    process.exitCode = 1;
  }
}

main();
