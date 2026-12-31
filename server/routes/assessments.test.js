const test = require("node:test");
const assert = require("node:assert/strict");
const { validateQuizQuestions, calculateQuizScore, publicQuiz, summarizeQuizProgress, savedQuizResult, createStudentAssistantAssessmentRouter } = require("./assessments");
const express = require("express");

const questions = Array.from({ length: 5 }, (_, index) => ({
  prompt: `Question ${index + 1}`,
  options: ["One", "Two", "Three", "Four"],
  correctAnswer: index % 4,
  explanation: "A clear explanation.",
}));

test("quiz generator validation rejects malformed or incomplete questions", () => {
  assert.equal(validateQuizQuestions(questions), true);
  assert.equal(validateQuizQuestions(questions.slice(0, 4)), false);
  assert.equal(validateQuizQuestions(questions.map((item) => ({ ...item, options: ["Same", "Same", "Third", "Fourth"] }))), false);
  assert.equal(validateQuizQuestions(questions.map((item) => ({ ...item, prompt: "Duplicate prompt" }))), false);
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

async function withAssessmentRouter(router, callback) {
  const app = express();
  app.use(express.json());
  app.use("/assessments", router);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  try {
    return await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const testAuth = (req, res, next) => { req.userId = "student-1"; next(); };
const noRateLimit = (req, res, next) => next();
const generatedQuestions = Array.from({ length: 5 }, (_, index) => ({
  prompt: `Question ${index + 1}`,
  options: ["A", "B", "C", "D"],
  correctAnswer: index % 4,
  explanation: "Concept explanation.",
}));

test("quiz creation API stores answer keys but never returns them before submission", async () => {
  let created;
  const router = createStudentAssistantAssessmentRouter({
    getApiKey: () => "server-key",
    authenticate: testAuth,
    rateLimit: noRateLimit,
    findUser: async () => ({ educationProfile: { stream: "Business & Commerce", specialization: "Accounting" } }),
    createClient: () => ({
      models: { generateContent: async () => ({ text: JSON.stringify({ questions: generatedQuestions }) }) },
    }),
    Attempt: {
      find: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }),
      create: async (data) => {
        created = data;
        return { ...data, _id: "quiz-1", createdAt: new Date(0) };
      },
    },
  });
  await withAssessmentRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/assessments/quizzes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Balance sheets" }),
    });
    const data = await response.json();
    assert.equal(response.status, 201);
    assert.equal(data.quiz.questions.length, 5);
    assert.equal("correctAnswer" in data.quiz.questions[0], false);
    assert.equal("explanation" in data.quiz.questions[0], false);
    assert.equal(created.stream, "Business & Commerce");
    assert.equal(created.difficulty, "easy");
    assert.equal(created.questions[0].correctAnswer, 0);
  });
});

test("quiz submission API scores answers and returns explanations only after submission", async () => {
  let query;
  let update;
  const attempt = {
    _id: "quiz-1",
    user: "student-1",
    topic: "Algebra",
    stream: "Science & Research",
    difficulty: "medium",
    status: "in-progress",
    questions: generatedQuestions,
    responses: [],
  };
  const router = createStudentAssistantAssessmentRouter({
    authenticate: testAuth,
    Attempt: {
      findOne: async (filter) => { query = filter; return attempt; },
      findOneAndUpdate: async (filter, updateDoc) => { update = { filter, updateDoc }; return { ...attempt, status: "completed" }; },
    },
  });
  await withAssessmentRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/assessments/quizzes/quiz-1/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: [0, 1, 2, 3, 0] }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.result.score, 100);
    assert.equal(data.result.correct, 5);
    assert.equal(data.result.review[0].explanation, "Concept explanation.");
    assert.equal(query.user, "student-1");
    assert.equal(update.filter.status, "in-progress");
    assert.equal(update.updateDoc.$set.status, "completed");
  });
});

test("quiz draft API saves partial answers without exposing answer keys", async () => {
  const attempt = {
    _id: "quiz-draft",
    user: "student-1",
    topic: "Biology",
    stream: "Science & Research",
    difficulty: "easy",
    status: "in-progress",
    questions: generatedQuestions,
    responses: [],
  };
  let savedUpdate;
  const router = createStudentAssistantAssessmentRouter({
    authenticate: testAuth,
    Attempt: {
      findOne: async (filter) => {
        assert.deepEqual(filter, { _id: "quiz-draft", user: "student-1" });
        return attempt;
      },
      findOneAndUpdate: async (filter, updateDoc) => {
        savedUpdate = { filter, updateDoc };
        return { ...attempt, responses: updateDoc.$set.responses };
      },
    },
  });
  await withAssessmentRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/assessments/quizzes/quiz-draft/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: [2, null, 1, null, null] }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.savedAnswers, [
      { questionIndex: 0, selectedOption: 2 },
      { questionIndex: 2, selectedOption: 1 },
    ]);
    assert.equal(savedUpdate.filter.status, "in-progress");
    assert.deepEqual(savedUpdate.updateDoc.$set.responses.map((item) => item.questionIndex), [0, 2]);
    assert.equal(savedUpdate.updateDoc.$set.responses[0].isCorrect, false);
  });
});

test("quiz draft API rejects malformed answer slots and completed attempts", async () => {
  const attempt = { _id: "quiz-draft", questions: generatedQuestions, status: "in-progress" };
  const router = createStudentAssistantAssessmentRouter({
    authenticate: testAuth,
    Attempt: {
      findOne: async () => attempt,
      findOneAndUpdate: async () => ({ ...attempt }),
    },
  });
  await withAssessmentRouter(router, async (baseUrl) => {
    const invalid = await fetch(`${baseUrl}/assessments/quizzes/quiz-draft/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: [0, 1] }),
    });
    assert.equal(invalid.status, 400);
    attempt.status = "completed";
    const completed = await fetch(`${baseUrl}/assessments/quizzes/quiz-draft/answers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: [0, null, null, null, null] }),
    });
    assert.equal(completed.status, 409);
  });
});

test("saved quiz result reconstructs the same review after a retry", () => {
  const result = savedQuizResult({
    score: 60,
    difficulty: "medium",
    questions,
    responses: [
      { questionIndex: 0, selectedOption: 0, isCorrect: true },
      { questionIndex: 1, selectedOption: 1, isCorrect: true },
      { questionIndex: 2, selectedOption: 3, isCorrect: false },
      { questionIndex: 3, selectedOption: 0, isCorrect: false },
      { questionIndex: 4, selectedOption: 1, isCorrect: false },
    ],
  });
  assert.equal(result.score, 60);
  assert.equal(result.correct, 2);
  assert.equal(result.total, 5);
  assert.equal(result.review[2].selectedOption, 3);
  assert.equal(result.review[2].correctAnswer, 2);
  assert.equal(result.review[2].isCorrect, false);
});

test("repeated quiz submission returns the saved result instead of a conflict", async () => {
  const completedAttempt = {
    _id: "quiz-complete",
    user: "student-1",
    topic: "Biology",
    stream: "Science & Research",
    difficulty: "easy",
    status: "completed",
    score: 80,
    questions,
    responses: questions.map((question, index) => ({
      questionIndex: index,
      selectedOption: question.correctAnswer,
      isCorrect: index < 4,
    })),
  };
  let updateCalled = false;
  const router = createStudentAssistantAssessmentRouter({
    authenticate: testAuth,
    Attempt: {
      findOne: async () => completedAttempt,
      findOneAndUpdate: async () => { updateCalled = true; return null; },
    },
  });
  await withAssessmentRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/assessments/quizzes/quiz-complete/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: [0, 1, 2, 3, 0] }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.result.score, 80);
    assert.equal(data.result.correct, 4);
    assert.equal(updateCalled, false);
  });
});
