const test = require("node:test");
const assert = require("node:assert/strict");
const { validateInterviewQuestions, validateEvaluation, calculateInterviewScore, publicInterview, summarizeInterviewProgress } = require("./interviews");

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
