const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function getGeminiModel(env = process.env) {
  const configuredModel = typeof env.GEMINI_MODEL === "string"
    ? env.GEMINI_MODEL.trim()
    : "";
  return configuredModel || DEFAULT_GEMINI_MODEL;
}

module.exports = { DEFAULT_GEMINI_MODEL, getGeminiModel };
