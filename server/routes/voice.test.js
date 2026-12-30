const test = require("node:test");
const assert = require("node:assert/strict");
const { buildVoiceInstruction, LANGUAGES, normalizeVoiceTranscript } = require("./voice");

test("voice instructions personalize natural tutoring across streams", () => {
  const instruction = buildVoiceInstruction({
    name: "Learner",
    educationProfile: {
      educationLevel: "Undergraduate",
      stream: "Medical & Healthcare",
      specialization: "Physiotherapy",
      targetRole: "Clinical physiotherapist",
      skills: ["Anatomy"],
      learningGoals: ["Prepare for practical exams"],
    },
  }, "learn");
  assert.match(instruction, /voice-first Student Assistant/);
  assert.match(instruction, /Medical & Healthcare/);
  assert.match(instruction, /Physiotherapy/);
  assert.match(instruction, /Clinical physiotherapist/);
  assert.match(instruction, /Teach conversationally/);
  assert.match(instruction, /Never assume the learner studies engineering/);
});

test("voice interview mode requires follow-up questions and specific feedback", () => {
  const instruction = buildVoiceInstruction({ educationProfile: { stream: "Arts & Humanities" } }, "interview");
  assert.match(instruction, /realistic professional interviewer/);
  assert.match(instruction, /relevant follow-ups/);
  assert.match(instruction, /specific feedback/);
});

test("voice language allowlist is intentionally limited to supported UI choices", () => {
  assert.equal(LANGUAGES.has("en-IN"), true);
  assert.equal(LANGUAGES.has("hi-IN"), true);
  assert.equal(LANGUAGES.has("mr-IN"), true);
  assert.equal(LANGUAGES.has("javascript"), false);
});

test("voice transcripts accept only bounded user and assistant messages", () => {
  assert.deepEqual(normalizeVoiceTranscript([
    { role: "user", text: " Hello " },
    { role: "model", text: " Hi there " },
  ]), [
    { role: "user", text: "Hello" },
    { role: "model", text: "Hi there" },
  ]);
  assert.equal(normalizeVoiceTranscript([]), null);
  assert.equal(normalizeVoiceTranscript([{ role: "system", text: "hidden" }]), null);
  assert.equal(normalizeVoiceTranscript([{ role: "user", text: " " }]), null);
  assert.equal(normalizeVoiceTranscript([{ role: "model", text: "x".repeat(3001) }]), null);
  assert.equal(normalizeVoiceTranscript(Array.from({ length: 41 }, () => ({ role: "user", text: "Hi" }))), null);
});
