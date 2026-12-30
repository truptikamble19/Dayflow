const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
  normalizeGeminiError,
  generateGeminiContent,
  isTransientProviderError,
} = require("./ai");

test("uses the current Flash-Lite model by default for new free-tier projects", () => {
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.equal(getGeminiModel({}), "gemini-3.5-flash-lite");
  assert.equal(getGeminiModel({ GEMINI_MODEL: "   " }), "gemini-3.5-flash-lite");
});

test("allows an explicit server-side model override", () => {
  assert.equal(getGeminiModel({ GEMINI_MODEL: "gemini-3.8-flash" }), "gemini-3.8-flash");
  assert.equal(getGeminiModel({ GEMINI_MODEL: "  gemini-custom-model  " }), "gemini-custom-model");
});

test("turns free-tier quota errors into safe, actionable responses", () => {
  const error = normalizeGeminiError({ status: 429, message: "quota exceeded" });
  assert.equal(error.status, 429);
  assert.match(error.message, /wait for the quota to reset/);
  assert.match(error.message, /will not enable billing automatically/);
});

test("explains when a project is not eligible for Gemini free-tier access", () => {
  const error = normalizeGeminiError({ status: 403, message: "PERMISSION_DENIED" });
  assert.equal(error.status, 503);
  assert.match(error.message, /free-tier eligibility/);
  assert.match(error.message, /will not enable billing automatically/);
});

test("normalizes temporary Gemini capacity errors and retains provider diagnostics", () => {
  const original = { status: 503, code: "UNAVAILABLE", message: "backend overloaded" };
  const error = normalizeGeminiError(original);
  assert.equal(error.status, 503);
  assert.match(error.message, /temporarily unavailable/);
  assert.equal(error.cause, original);
  assert.equal(error.providerStatus, 503);
  assert.equal(error.providerCode, "UNAVAILABLE");
});

test("passes through unrelated provider errors unchanged", () => {
  const original = new Error("Unexpected provider failure");
  assert.equal(normalizeGeminiError(original), original);
});

test("retries transient provider capacity failures and succeeds", async () => {
  let attempts = 0;
  const result = await generateGeminiContent({
    models: { generateContent: async () => {
      attempts += 1;
      if (attempts < 3) throw { status: 503, code: "UNAVAILABLE", message: "overloaded" };
      return { text: "recovered" };
    } },
  }, { model: DEFAULT_GEMINI_MODEL });
  assert.equal(result.text, "recovered");
  assert.equal(attempts, 3);
});

test("does not retry quota errors", async () => {
  let attempts = 0;
  await assert.rejects(generateGeminiContent({
    models: { generateContent: async () => {
      attempts += 1;
      throw { status: 429, message: "quota exceeded" };
    } },
  }, { model: DEFAULT_GEMINI_MODEL }), (error) => error.status === 429);
  assert.equal(attempts, 1);
});

test("classifies transient provider failures without retrying quota or access errors", () => {
  assert.equal(isTransientProviderError({ status: 503 }), true);
  assert.equal(isTransientProviderError({ status: 429, message: "quota exceeded" }), false);
  assert.equal(isTransientProviderError({ status: 403 }), false);
});
