const test = require("node:test");
const assert = require("node:assert/strict");

const normalizeAiSuggestions = require("../utils/normalizeAiSuggestions");

const validSuggestion = {
  title: "  Prioritize the nearest deadline  ",
  reason: "  One task is due sooner than the others.  ",
  action: "  Consider giving it your next focused session.  ",
  type: "priority"
};

test("normalizes valid Smart Time Coach suggestions", () => {
  assert.deepEqual(normalizeAiSuggestions([validSuggestion]), [{
    title: "Prioritize the nearest deadline",
    reason: "One task is due sooner than the others.",
    action: "Consider giving it your next focused session.",
    type: "priority"
  }]);
});

test("returns an empty list when the model does not return a suggestion array", () => {
  for (const value of [null, undefined, {}, "suggestion", 42]) {
    assert.deepEqual(normalizeAiSuggestions(value), []);
  }
});

test("drops malformed suggestions and fills unknown types with a safe default", () => {
  assert.deepEqual(normalizeAiSuggestions([
    null,
    [],
    { ...validSuggestion, title: {} },
    { ...validSuggestion, reason: "  " },
    { ...validSuggestion, action: null },
    { ...validSuggestion, type: "unexpected-css-class" }
  ]), [{
    title: "Prioritize the nearest deadline",
    reason: "One task is due sooner than the others.",
    action: "Consider giving it your next focused session.",
    type: "focus"
  }]);
});

test("limits the number and length of model-generated suggestions", () => {
  const longSuggestion = {
    title: "T".repeat(200),
    reason: "R".repeat(800),
    action: "A".repeat(800),
    type: "balance"
  };
  const result = normalizeAiSuggestions(Array.from({ length: 8 }, () => longSuggestion));

  assert.equal(result.length, 5);
  assert.equal(result[0].title.length, 120);
  assert.equal(result[0].reason.length, 600);
  assert.equal(result[0].action.length, 600);
});

test("preserves only the supported suggestion categories", () => {
  const types = ["priority", "scheduling", "focus", "balance"];
  const result = normalizeAiSuggestions(types.map((type) => ({ ...validSuggestion, type })));
  assert.deepEqual(result.map((item) => item.type), types);
});
