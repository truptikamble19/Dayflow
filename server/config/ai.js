const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function getGeminiModel(env = process.env) {
  const configuredModel = typeof env.GEMINI_MODEL === "string"
    ? env.GEMINI_MODEL.trim()
    : "";
  return configuredModel || DEFAULT_GEMINI_MODEL;
}

function normalizeGeminiError(error) {
  const status = Number(error?.status || error?.statusCode || error?.code);
  const detail = `${error?.message || ""} ${error?.code || ""}`;

  if (status === 429 || /RESOURCE_EXHAUSTED|quota exceeded|rate limit/i.test(detail)) {
    const normalized = new Error("The free Gemini API usage limit has been reached for now. Please wait for the quota to reset or check your project's AI Studio rate limits. Dayflow will not enable billing automatically.");
    normalized.status = 429;
    return normalized;
  }

  if (status === 403 || /PERMISSION_DENIED|free tier.*not available|project.*denied/i.test(detail)) {
    const normalized = new Error("This Google AI Studio project does not currently have access to the selected Gemini API model or free tier. Check model availability and free-tier eligibility in AI Studio. Dayflow will not enable billing automatically.");
    normalized.status = 503;
    return normalized;
  }

  if (status === 503 || /UNAVAILABLE|overloaded|temporarily unavailable/i.test(detail)) {
    const normalized = new Error("Gemini is temporarily unavailable. Please try again shortly.");
    normalized.status = 503;
    return normalized;
  }

  return error;
}

async function generateGeminiContent(client, request) {
  try {
    return await client.models.generateContent(request);
  } catch (error) {
    throw normalizeGeminiError(error);
  }
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
  normalizeGeminiError,
  generateGeminiContent,
};
