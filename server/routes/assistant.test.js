const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildStudentAssistantInstruction,
  isValidHistory,
} = require("./assistant");

test("student assistant adapts its instructions to a non-engineering learner", () => {
  const instruction = buildStudentAssistantInstruction({
    name: "A Student",
    educationProfile: {
      educationLevel: "Undergraduate",
      stream: "Arts & Humanities",
      specialization: "Psychology",
      targetRole: "Counselling psychologist",
      preferredLearningStyle: "examples-first",
      skills: ["Research", "Writing"],
      learningGoals: ["Prepare for semester exams"],
    },
  }, "learn");

  assert.match(instruction, /Arts & Humanities/);
  assert.match(instruction, /Psychology/);
  assert.match(instruction, /Counselling psychologist/);
  assert.match(instruction, /examples-first/);
  assert.match(instruction, /Research, Writing/);
  assert.match(instruction, /TEACHING MODE/);
  assert.match(instruction, /Never assume the student studies engineering/);
});

test("quiz and interview modes enforce one-question-at-a-time coaching", () => {
  const user = { educationProfile: { stream: "Business & Commerce" } };
  assert.match(buildStudentAssistantInstruction(user, "quiz"), /Ask exactly one question at a time/);
  assert.match(buildStudentAssistantInstruction(user, "interview"), /Ask one question at a time/);
});

test("conversation history accepts only bounded user and model messages", () => {
  assert.equal(isValidHistory([]), true);
  assert.equal(isValidHistory([{ role: "user", text: "Hello" }]), true);
  assert.equal(isValidHistory([{ role: "assistant", text: "Hello" }]), false);
  assert.equal(isValidHistory([{ role: "user", text: "   " }]), false);
  assert.equal(isValidHistory([{ role: "model", text: "x".repeat(3001) }]), false);
  assert.equal(isValidHistory(Array.from({ length: 17 }, () => ({ role: "user", text: "Hi" }))), false);
});
