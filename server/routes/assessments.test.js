const test = require("node:test");
const assert = require("node:assert/strict");
const { validateQuizQuestions, calculateQuizScore, publicQuiz, summarizeQuizProgress } = require("./assessments");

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
  const result = calculateQuizScore(questions, [0, 1, 2, 0, 3]);
  assert.equal(result.correct, 3);
  assert.equal(result.total, 5);
  assert.equal(result.score, 60);
  assert.deepEqual(result.responses.map((item) => item.isCorrect), [true, true, true, false, false]);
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

test("quiz progress highlights weak topics and improvement between attempts", () => {
  const progress = summarizeQuizProgress([
    { topic: "Algebra", score: 50 },
    { topic: "Biology", score: 90 },
    { topic: "Algebra", score: 70 },
    { topic: "Algebra", score: 80 },
  ]);
  const algebra = progress.topics.find((item) => item.topic === "Algebra");
  assert.equal(progress.completedQuizzes, 4);
  assert.equal(progress.averageScore, 73);
  assert.equal(algebra.latestScore, 50);
  assert.equal(algebra.previousScore, 70);
  assert.equal(algebra.improvement, -20);
  assert.equal(algebra.averageScore, 67);
  assert.equal(progress.weakAreas[0].topic, "Algebra");
});
