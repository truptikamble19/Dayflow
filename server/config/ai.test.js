const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_GEMINI_MODEL, getGeminiModel } = require("./ai");

test("uses the current Flash-Lite model by default for new free-tier projects", () => {
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.equal(getGeminiModel({}), "gemini-3.5-flash-lite");
  assert.equal(getGeminiModel({ GEMINI_MODEL: "   " }), "gemini-3.5-flash-lite");
});

test("allows an explicit server-side model override", () => {
  assert.equal(getGeminiModel({ GEMINI_MODEL: "gemini-3.8-flash" }), "gemini-3.8-flash");
  assert.equal(getGeminiModel({ GEMINI_MODEL: "  gemini-custom-model  " }), "gemini-custom-model");
});
