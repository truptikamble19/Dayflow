const test = require("node:test");
const assert = require("node:assert/strict");
const { validateQuizQuestions, calculateQuizScore, publicQuiz } = require("./assessments");

const questions = Array.from({ length: 5 }, (_, index) => ({
  prompt: `Question ${index + 1}`,
  options: ["One", "Two", "Three", "Four"],
  correctAnswer: index % 4,
  explanation: "A clear explanation.",
}));

test("quiz generator validation rejects malformed or incomplete questions", () => {
  assert.equal(validateQuizQuestions(questions), true);
  assert.equal(validateQuizQuestions(questions.slice(0, 4)), false);
  assert.equal(validateQuizQuestions(questions.map((item, index) => index ? item : { ...item, options: ["Only one"] })), false);
  assert.equal(validateQuizQuestions(questions.map((item, index) => index ? item : { ...item, correctAnswer: 4 })), false);
  assert.equal(validateQuizQuestions(questions.map((item, index) => index ? item : { ...item, explanation: "" })), false);
});

test("quiz scoring is performed server-side and returns a percentage", () => {
  const result = calculateQuizScore(questions, [0, 1, 2, 3, 0]);
  assert.equal(result.correct, 2);
  assert.equal(result.total, 5);
  assert.equal(result.score, 40);
  assert.deepEqual(result.responses.map((item) => item.isCorrect), [true, true, true, true, true].map((_, index) => [true, true, true, true, true][index] && index < 4));
});

test("quiz scoring rejects missing, extra and invalid answers", () => {
  assert.throws(() => calculateQuizScore(questions, [0]), /one answer for every question/);
  assert.throws(() => calculateQuizScore(questions, [0, 1, 2, 3, 4]), /option from 1 to 4/);
  assert.throws(() => calculateQuizScore(questions, [0, 1, 2, 3, null]), /option from 1 to 4/);
});

test("public quiz payload never exposes answer keys before submission", () => {
  const quiz = publicQuiz({ _id: "quiz-1", topic: "Biology", stream: "Science & Research", difficulty: "easy", status: "in-progress", questions, createdAt: new Date(0) });
  assert.equal(quiz.questions.length, 5);
  assert.equal("correctAnswer" in quiz.questions[0], false);
  assert.equal("explanation" in quiz.questions[0], false);
});
