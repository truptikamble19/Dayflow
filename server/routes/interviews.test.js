const test = require("node:test");
const assert = require("node:assert/strict");
const { validateInterviewQuestions, validateEvaluation, parseEvaluationResponse, calculateInterviewScore, publicInterview, summarizeInterviewProgress, createStudentAssistantInterviewRouter } = require("./interviews");
const express = require("express");

const questions = Array.from({ length: 5 }, (_, index) => ({
  question: `Interview question ${index + 1}`,
  competency: "Problem solving",
  difficulty: "intermediate",
}));

const evaluation = {
  score: 80,
  clarity: 4,
  structure: 4,
  domainKnowledge: 3,
  communication: 4,
  strengths: ["Explained the approach clearly."],
  improvements: ["Add a concrete example."],
  feedback: "A good answer with room for a specific example.",
  followUpQuestion: null,
};

test("mock interview question validation requires five to eight complete questions", () => {
  assert.equal(validateInterviewQuestions(questions), true);
  assert.equal(validateInterviewQuestions(questions.slice(0, 4)), false);
  assert.equal(validateInterviewQuestions(questions.map((item) => ({ ...item, question: "Duplicate question" }))), false);
  assert.equal(validateInterviewQuestions(questions.map((item, index) => index ? item : { ...item, competency: "" })), false);
  assert.equal(validateInterviewQuestions(questions.map((item, index) => index ? item : { ...item, difficulty: "expert" })), false);
});

test("interview evaluation validates scoring rubric and constructive feedback", () => {
  assert.equal(validateEvaluation(evaluation), true);
  assert.equal(validateEvaluation({ ...evaluation, score: 101 }), false);
  assert.equal(validateEvaluation({ ...evaluation, clarity: 6 }), false);
  assert.equal(validateEvaluation({ ...evaluation, strengths: ["x".repeat(301)] }), false);
  assert.equal(validateEvaluation({ ...evaluation, followUpQuestion: 42 }), false);
});

test("interview evaluation parser accepts fenced JSON and omitted nullable follow-up fields", () => {
  const responseText = [
    "```json",
    "{",
    '  "score": 84.4,',
    '  "clarity": "4",',
    '  "structure": 4,',
    '  "domainKnowledge": 5,',
    '  "communication": 4,',
    '  "strengths": ["Good example."],',
    '  "improvements": ["Explain the result."],',
    '  "feedback": "A clear, relevant answer."',
    "}",
    "```",
  ].join("\n");
  const parsed = parseEvaluationResponse(responseText);
  assert.deepEqual(parsed, {
    score: 84,
    clarity: 4,
    structure: 4,
    domainKnowledge: 5,
    communication: 4,
    strengths: ["Good example."],
    improvements: ["Explain the result."],
    feedback: "A clear, relevant answer.",
    followUpQuestion: null,
  });
  assert.equal(validateEvaluation(parsed), true);
  assert.equal(parseEvaluationResponse("not JSON"), null);
});

test("overall interview score is the average of completed answer scores", () => {
  assert.equal(calculateInterviewScore([{ score: 80 }, { score: 60 }, { score: 91 }]), 77);
  assert.equal(calculateInterviewScore([]), null);
});

test("public interview response does not expose future questions or evaluation answers", () => {
  const item = publicInterview({
    _id: "interview-1",
    role: "Teacher",
    stream: "Education",
    status: "in-progress",
    questions,
    currentQuestionIndex: 2,
    responses: [],
    createdAt: new Date(0),
  });
  assert.equal(item.currentQuestion.question, "Interview question 3");
  assert.equal("responses" in item, false);
  assert.equal("idealAnswer" in item.currentQuestion, false);
});

test("interview progress reports average scores and weakest competencies", () => {
  const progress = summarizeInterviewProgress([{
    status: "completed",
    overallScore: 76,
    responses: [
      { clarity: 4, structure: 2, domainKnowledge: 3, communication: 4 },
      { clarity: 3, structure: 3, domainKnowledge: 2, communication: 4 },
    ],
  }, {
    status: "completed",
    overallScore: 84,
    responses: [{ clarity: 5, structure: 3, domainKnowledge: 4, communication: 5 }],
  }, {
    status: "in-progress",
    overallScore: null,
    responses: [],
  }]);
  assert.equal(progress.completedInterviews, 2);
  assert.equal(progress.averageScore, 80);
  assert.equal(progress.bestScore, 84);
  assert.equal(progress.rubric[0].dimension, "structure");
  assert.equal(progress.rubric[0].average, 2.7);
  assert.equal(progress.focusAreas[0].dimension, "structure");
});

async function withInterviewRouter(router, callback) {
  const app = express();
  app.use(express.json());
  app.use("/interviews", router);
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
const generatedInterviewQuestions = Array.from({ length: 5 }, (_, index) => ({
  question: `Question ${index + 1}`,
  competency: "Role knowledge",
  difficulty: "intermediate",
}));
const generatedEvaluation = {
  score: 80,
  clarity: 4,
  structure: 4,
  domainKnowledge: 3,
  communication: 4,
  strengths: ["Relevant example."],
  improvements: ["Explain the result."],
  feedback: "Clear answer; add a measurable result.",
  followUpQuestion: "What would you do differently next time?",
};

test("mock interview creation API personalizes questions to the saved student profile", async () => {
  let created;
  const router = createStudentAssistantInterviewRouter({
    getApiKey: () => "server-key",
    authenticate: testAuth,
    rateLimit: noRateLimit,
    findUser: async () => ({ educationProfile: { stream: "Education", specialization: "Primary teaching" } }),
    createClient: () => ({
      models: { generateContent: async () => ({ text: JSON.stringify({ questions: generatedInterviewQuestions }) }) },
    }),
    Session: {
      create: async (data) => {
        created = data;
        return { ...data, _id: "interview-1", createdAt: new Date(0) };
      },
    },
  });
  await withInterviewRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/interviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Primary school teacher" }),
    });
    const data = await response.json();
    assert.equal(response.status, 201);
    assert.equal(data.interview.currentQuestion.question, "Question 1");
    assert.equal(created.stream, "Education");
    assert.equal(created.role, "Primary school teacher");
    assert.equal(data.interview.questionCount, 5);
  });
});

test("mock interview response API inserts a probing follow-up and uses an atomic question index", async () => {
  let query;
  let update;
  const interview = {
    _id: "interview-1",
    user: "student-1",
    role: "Primary school teacher",
    stream: "Education",
    status: "in-progress",
    currentQuestionIndex: 0,
    questions: generatedInterviewQuestions,
    responses: [],
  };
  const router = createStudentAssistantInterviewRouter({
    getApiKey: () => "server-key",
    authenticate: testAuth,
    createClient: () => ({
      models: { generateContent: async () => ({ text: JSON.stringify(generatedEvaluation) }) },
    }),
    Session: {
      findOne: async (filter) => { query = filter; return interview; },
      findOneAndUpdate: async (filter, updateDoc) => {
        update = { filter, updateDoc };
        return {
          ...interview,
          questions: [generatedInterviewQuestions[0], {
            question: generatedEvaluation.followUpQuestion,
            competency: "Follow-up: Role knowledge",
            difficulty: "intermediate",
          }, ...generatedInterviewQuestions.slice(1)],
          currentQuestionIndex: 1,
          responses: [updateDoc.$push.responses],
          status: "in-progress",
        };
      },
    },
  });
  await withInterviewRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/interviews/interview-1/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: "I would build trust with the learner and adapt the lesson.", requestId: "answer-req-001" }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.evaluation.score, 80);
    assert.equal(data.nextQuestion.question, generatedEvaluation.followUpQuestion);
    assert.equal(data.completed, false);
    assert.equal(query.user, "student-1");
    assert.equal(update.filter.currentQuestionIndex, 0);
    assert.equal(update.updateDoc.$push.questions.$position, 1);
    assert.equal(update.updateDoc.$push.responses.requestId, "answer-req-001");
  });
});

test("mock interview completion returns a saved overall score after the final answer", async () => {
  const interview = {
    _id: "interview-2",
    user: "student-1",
    role: "Research assistant",
    stream: "Science & Research",
    status: "in-progress",
    currentQuestionIndex: 4,
    questions: generatedInterviewQuestions,
    responses: Array.from({ length: 4 }, () => ({ score: 70 })),
  };
  const router = createStudentAssistantInterviewRouter({
    getApiKey: () => "server-key",
    authenticate: testAuth,
    createClient: () => ({
      models: { generateContent: async () => ({ text: JSON.stringify({ ...generatedEvaluation, followUpQuestion: null }) }) },
    }),
    Session: {
      findOne: async () => interview,
      findOneAndUpdate: async (filter, updateDoc) => ({
        ...interview,
        status: updateDoc.$set.status,
        overallScore: updateDoc.$set.overallScore,
        responses: [...interview.responses, updateDoc.$push.responses],
        currentQuestionIndex: updateDoc.$set.currentQuestionIndex,
      }),
    },
  });
  await withInterviewRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/interviews/interview-2/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: "I would collect evidence, document the methods and communicate limitations." }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.completed, true);
    assert.equal(data.overallScore, 72);
    assert.equal(data.nextQuestion, null);
  });
});

test("mock interview rejects reuse of an answer request ID with edited text", async () => {
  const interview = {
    _id: "interview-1",
    user: "student-1",
    role: "Teacher",
    stream: "Education",
    status: "in-progress",
    currentQuestionIndex: 1,
    questions: [{ question: "Question 1" }, { question: "Follow-up question" }],
    responses: [{
      requestId: "answer-req-001",
      question: "Question 1",
      answer: "I adapted the lesson.",
      score: 80,
      clarity: 4,
      structure: 4,
      domainKnowledge: 3,
      communication: 4,
      strengths: ["Relevant example."],
      improvements: ["Explain the result."],
      feedback: "Clear answer.",
    }],
  };
  let aiCalled = false;
  const router = createStudentAssistantInterviewRouter({
    authenticate: testAuth,
    createClient: () => { aiCalled = true; throw new Error("should not evaluate a conflicting request"); },
    Session: { findOne: async () => interview },
  });
  await withInterviewRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/interviews/interview-1/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: "I adapted the lesson and measured the results.", requestId: "answer-req-001" }),
    });
    const data = await response.json();
    assert.equal(response.status, 409);
    assert.match(data.message, /already used for a different answer/i);
    assert.equal(aiCalled, false);
  });
});

test("mock interview answer retries return the stored evaluation without advancing twice", async () => {
  const previous = {
    requestId: "answer-req-001",
    question: "Question 1",
    answer: "I adapted the lesson.",
    score: 80,
    clarity: 4,
    structure: 4,
    domainKnowledge: 3,
    communication: 4,
    strengths: ["Relevant example."],
    improvements: ["Explain the result."],
    feedback: "Clear answer.",
  };
  const interview = {
    _id: "interview-1",
    user: "student-1",
    role: "Teacher",
    stream: "Education",
    status: "in-progress",
    currentQuestionIndex: 1,
    questions: [{ question: "Question 1" }, { question: "Follow-up question" }],
    responses: [previous],
  };
  let aiCalled = false;
  let updateCalled = false;
  const router = createStudentAssistantInterviewRouter({
    authenticate: testAuth,
    createClient: () => { aiCalled = true; throw new Error("should not regenerate"); },
    Session: {
      findOne: async () => interview,
      findOneAndUpdate: async () => { updateCalled = true; return null; },
    },
  });
  await withInterviewRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/interviews/interview-1/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: "I adapted the lesson.", requestId: "answer-req-001" }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.evaluation.score, 80);
    assert.equal(data.nextQuestion.question, "Follow-up question");
    assert.equal(data.answeredCount, 1);
    assert.equal(aiCalled, false);
    assert.equal(updateCalled, false);
  });
});
