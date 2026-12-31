const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const TRANSIENT_RETRY_DELAYS_MS = [400, 1200];

function getGeminiModel(env = process.env) {
  const configuredModel = typeof env.GEMINI_MODEL === "string" ? env.GEMINI_MODEL.trim() : "";
  return configuredModel || DEFAULT_GEMINI_MODEL;
}

function providerStatus(error) {
  const value = Number(error?.status || error?.statusCode || error?.response?.status);
  return Number.isFinite(value) ? value : 0;
}

function normalizeGeminiError(error) {
  const status = providerStatus(error);
  const detail = `${error?.message || ""} ${error?.code || ""}`;
  let normalized = error;

  if (status === 429 || /RESOURCE_EXHAUSTED|quota exceeded|rate limit/i.test(detail)) {
    normalized = new Error("The free Gemini API usage limit has been reached for now. Please wait for the quota to reset or check your project's AI Studio rate limits. Dayflow will not enable billing automatically.");
    normalized.status = 429;
  } else if (status === 403 || /PERMISSION_DENIED|free tier.*not available|project.*denied/i.test(detail)) {
    normalized = new Error("This Google AI Studio project does not currently have access to the selected Gemini API model or free tier. Check model availability and free-tier eligibility in AI Studio. Dayflow will not enable billing automatically.");
    normalized.status = 503;
  } else if (status === 503 || /UNAVAILABLE|overloaded|temporarily unavailable/i.test(detail)) {
    normalized = new Error("Gemini is temporarily unavailable. Please try again shortly.");
    normalized.status = 503;
  }

  if (normalized !== error) {
    normalized.cause = error;
    normalized.providerStatus = status || null;
    normalized.providerCode = error?.code || null;
  }
  return normalized;
}

function isTransientProviderError(error) {
  const status = providerStatus(error);
  const detail = `${error?.message || ""} ${error?.code || ""}`;
  return [500, 502, 503, 504].includes(status) || /\bUNAVAILABLE\b|overloaded|temporarily unavailable/i.test(detail);
}

async function generateGeminiContent(client, request) {
  let lastError;
  for (let attempt = 0; attempt <= TRANSIENT_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await client.models.generateContent(request);
    } catch (error) {
      lastError = error;
      if (!isTransientProviderError(error) || attempt === TRANSIENT_RETRY_DELAYS_MS.length) break;
      await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAYS_MS[attempt]));
    }
  }
  console.warn("Gemini content generation failed after retry policy.", {
    model: request?.model || DEFAULT_GEMINI_MODEL,
    providerStatus: providerStatus(lastError) || null,
    providerCode: lastError?.code || null,
    providerMessage: String(lastError?.message || "Unknown provider error").slice(0, 500),
  });
  throw normalizeGeminiError(lastError);
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
  normalizeGeminiError,
  generateGeminiContent,
  isTransientProviderError,
};
