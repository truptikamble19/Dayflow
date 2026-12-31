const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const origin = "http://127.0.0.1:4180";
let server;
let browser;
let page;

before(async () => {
  server = spawn(process.execPath, [
    path.join(root, "node_modules", "vite", "bin", "vite.js"),
    "--host", "127.0.0.1",
    "--port", "4180",
    "--strictPort",
  ], { cwd: root, stdio: "ignore" });
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(7000);
  await page.addInitScript(() => localStorage.setItem("dayflow_token", "student-assistant-ui-test-token"));
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await page.goto(`${origin}/tests/student-assistant-ui-harness.html`, { waitUntil: "domcontentloaded", timeout: 1500 });
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  assert.equal(ready, true, "Vite Student Assistant harness should become available");
});

after(async () => {
  await browser?.close();
  server?.kill();
});

test("Student Assistant profile, persistent chat, quiz and mock interview workflows work end to end", async () => {
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Science & Research",
    specialization: "Biology",
    skills: ["Research"],
    learningGoals: ["Prepare for exams"],
    targetRole: "Research assistant",
    preferredLearningStyle: "balanced",
    preferredCategories: ["Industry News"],
    preferredRegion: "India",
  };
  const conversations = [];
  let conversationSequence = 0;
  let savedProfile = null;
  let sentMessage = "";
  let submittedAnswers = null;
  let quizCreated = false;
  let quizCompleted = false;
  let quizSavedAnswers = [];
  let interviewCreated = false;
  let interviewAnswered = false;
  let interviewResponseAttempts = 0;
  const interviewRequestIds = [];
  const interviewAnswers = [];
  let delayedConversationId = "";

  await page.route("**/test-api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const pathName = url.pathname.replace("/test-api", "");
    const body = request.postDataJSON?.() || {};
    let status = 200;
    let payload = {};

    if (method === "GET" && pathName === "/auth/education-profile") {
      payload = { success: true, educationProfile: savedProfile || profile };
    } else if (method === "PUT" && pathName === "/auth/education-profile") {
      savedProfile = { ...profile, ...body };
      payload = { success: true, educationProfile: savedProfile };
    } else if (method === "GET" && pathName === "/assistant/conversations") {
      payload = { conversations };
    } else if (method === "POST" && pathName === "/assistant/conversations") {
      const item = {
        id: `conversation-${++conversationSequence}`,
        title: "New conversation",
        mode: body.mode || "general",
        messages: [],
      };
      conversations.unshift(item);
      if (body.mode === "interview" && !conversations.some((entry) => entry.id === "saved-interview-workspace")) {
        conversations.push({
          id: "saved-interview-workspace",
          title: "Saved interview workspace",
          mode: "interview",
          messages: [],
        });
      }
      payload = { conversation: item };
      status = 201;
    } else if (method === "GET" && /^\/assistant\/conversations\/[^/]+$/.test(pathName)) {
      const id = pathName.split("/").pop();
      const item = conversations.find((entry) => entry.id === id);
      if (id === delayedConversationId) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
      if (!item) {
        status = 404;
        payload = { message: "Conversation not found." };
      } else {
        payload = { conversation: item };
      }
    } else if (method === "DELETE" && /^\/assistant\/conversations\/[^/]+$/.test(pathName)) {
      const id = pathName.split("/").pop();
      const index = conversations.findIndex((entry) => entry.id === id);
      if (index < 0) {
        status = 404;
        payload = { message: "Conversation not found." };
      } else {
        conversations.splice(index, 1);
        payload = { success: true };
      }
    } else if (method === "POST" && /^\/assistant\/conversations\/[^/]+\/messages$/.test(pathName)) {
      sentMessage = body.message;
      const id = pathName.split("/")[3];
      const item = conversations.find((entry) => entry.id === id);
      if (item) {
        item.messages.push({ id: "user-1", role: "user", text: body.message });
        item.messages.push({ id: "assistant-1", role: "assistant", text: "A cell is the basic unit of life." });
        item.title = body.message.slice(0, 72);
      }
      payload = { reply: "A cell is the basic unit of life." };
    } else if (method === "GET" && pathName === "/assistant/assessments/progress") {
      payload = {
        progress: {
          completedQuizzes: quizCompleted ? 1 : 0,
          averageScore: quizCompleted ? 80 : null,
          weakAreas: [],
          recentAttempts: [],
          inProgressAttempts: quizCreated && !quizCompleted ? [{ _id: "quiz-1", topic: "Cell biology", difficulty: "easy", createdAt: new Date().toISOString() }] : [],
        },
      };
    } else if (method === "POST" && pathName === "/assistant/assessments/quizzes") {
      quizCreated = true;
      payload = {
        quiz: {
          id: "quiz-1",
          topic: body.topic,
          difficulty: "easy",
          status: "in-progress",
          questions: Array.from({ length: 5 }, (_, index) => ({
            prompt: `Biology question ${index + 1}?`,
            options: ["Option A", "Option B", "Option C", "Option D"],
          })),
        },
      };
      status = 201;
    } else if (method === "PUT" && pathName === "/assistant/assessments/quizzes/quiz-1/answers") {
      quizSavedAnswers = body.answers
        .map((selectedOption, questionIndex) => selectedOption === null ? null : ({ questionIndex, selectedOption }))
        .filter(Boolean);
      await page.evaluate((answers) => { window.__quizSavedAnswers = answers; }, quizSavedAnswers);
      payload = { success: true, savedAnswers: quizSavedAnswers };
    } else if (method === "GET" && pathName === "/assistant/assessments/quizzes/quiz-1") {
      payload = {
        quiz: {
          id: "quiz-1",
          topic: "Cell biology",
          difficulty: "easy",
          status: quizCompleted ? "completed" : "in-progress",
          questions: Array.from({ length: 5 }, (_, index) => ({
            prompt: `Biology question ${index + 1}?`,
            options: ["Option A", "Option B", "Option C", "Option D"],
          })),
          savedAnswers: quizSavedAnswers,
        },
      };
    } else if (method === "POST" && pathName === "/assistant/assessments/quizzes/quiz-1/submit") {
      submittedAnswers = body.answers;
      quizCompleted = true;
      payload = {
        result: {
          score: 80,
          correct: 4,
          total: 5,
          review: Array.from({ length: 5 }, (_, index) => ({
            prompt: `Biology question ${index + 1}?`,
            options: ["Option A", "Option B", "Option C", "Option D"],
            selectedOption: body.answers[index],
            correctAnswer: 0,
            isCorrect: index < 4,
            explanation: "This explanation teaches the underlying concept.",
          })),
        },
      };
    } else if (method === "GET" && pathName === "/assistant/interviews") {
      payload = { interviews: interviewCreated ? [{
        id: "interview-1",
        role: "Research assistant",
        stream: "Science & Research",
        status: interviewAnswered ? "completed" : "in-progress",
        answeredCount: interviewAnswered ? 1 : 0,
        questionCount: 5,
        overallScore: interviewAnswered ? 84 : null,
      }] : [] };
    } else if (method === "GET" && pathName === "/assistant/interviews/interview-1") {
      payload = {
        interview: {
          id: "interview-1",
          role: "Research assistant",
          stream: "Science & Research",
          status: interviewAnswered ? "completed" : "in-progress",
          questionCount: 5,
          answeredCount: interviewAnswered ? 1 : 0,
          currentQuestion: null,
          overallScore: interviewAnswered ? 84 : null,
          responses: interviewAnswered ? [{
            question: "How would you investigate a research question?",
            answer: "I would define the question, review evidence, choose a method, document results and explain limitations.",
            score: 84,
            clarity: 4,
            structure: 4,
            domainKnowledge: 4,
            communication: 5,
            strengths: ["Clear research approach."],
            improvements: ["Add a measurable example."],
            feedback: "A clear and well-structured answer.",
          }] : [],
          summary: interviewAnswered ? { overallScore: 84, answeredCount: 1 } : null,
        },
      };
    } else if (method === "GET" && pathName === "/assistant/interviews/progress") {
      payload = { progress: { completedInterviews: interviewAnswered ? 1 : 0, averageScore: interviewAnswered ? 84 : null, focusAreas: [] } };
    } else if (method === "POST" && pathName === "/assistant/interviews") {
      interviewCreated = true;
      payload = {
        interview: {
          id: "interview-1",
          role: body.role,
          stream: "Science & Research",
          status: "in-progress",
          questionCount: 5,
          answeredCount: 0,
          currentQuestion: { question: "How would you investigate a research question?", competency: "Research methods", difficulty: "introductory" },
        },
      };
      status = 201;
    } else if (method === "POST" && pathName === "/assistant/interviews/interview-1/respond") {
      interviewRequestIds.push(body.requestId);
      interviewAnswers.push(body.answer);
      interviewResponseAttempts += 1;
      // Simulate a transient provider failure before the answer is saved.
      // After the learner edits the answer, the new submission must use a
      // fresh idempotency key rather than reusing the failed attempt's key.
      if (interviewResponseAttempts === 1) {
        status = 503;
        payload = { message: "Gemini is temporarily unavailable. Please try again shortly." };
      } else {
        // The server has advanced in another request before this response
        // arrives. The UI should reload the saved interview instead of asking
        // the learner to refresh the whole page.
        interviewAnswered = true;
        status = 409;
        payload = { message: "This interview changed while your answer was being evaluated. Reload it before continuing." };
      }
    } else {
      status = 404;
      payload = { message: `Unexpected test request: ${method} ${pathName}` };
    }

    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });

  await page.goto(`${origin}/tests/student-assistant-ui-harness.html`);
  await page.getByRole("heading", { name: "Student Assistant" }).waitFor();
  await page.getByRole("textbox", { name: "Message the Student Assistant" }).waitFor();

  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.getByLabel("Stream").selectOption("Arts & Humanities");
  await page.getByLabel("Subject / specialization").fill("Psychology");
  await page.getByLabel("Skills (comma separated)").fill("Research, Writing");
  await page.getByLabel("Learning goals (comma separated)").fill("Prepare for finals");
  await page.getByLabel("Career / target role").fill("Psychologist");
  await page.getByLabel("Learning preference").selectOption("examples-first");
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.getByText("Your learning profile has been saved.").waitFor();
  assert.equal(savedProfile.stream, "Arts & Humanities");
  assert.equal(savedProfile.preferredLearningStyle, "examples-first");
  assert.deepEqual(savedProfile.skills, ["Research", "Writing"]);

  const composer = page.getByRole("textbox", { name: "Message the Student Assistant" });
  await composer.fill("Explain cells in simple terms.");
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByText("A cell is the basic unit of life.").waitFor();
  assert.equal(sentMessage, "Explain cells in simple terms.");

  await page.getByRole("button", { name: /Adaptive quiz/ }).click();
  await page.getByRole("textbox", { name: "Quiz topic" }).fill("Cell biology");
  await page.getByRole("button", { name: "Create quiz" }).click();
  await page.getByText("Biology question 1?").waitFor();
  assert.equal(await page.locator(".df-assistant-quiz-question").count(), 5);
  await page.locator(".df-assistant-quiz-question").nth(0).locator('input[type="radio"]').nth(0).check();
  await page.locator(".df-assistant-quiz-question").nth(1).locator('input[type="radio"]').nth(1).check();
  await page.waitForFunction(() => window.__quizSavedAnswers?.length === 2);
  await page.getByRole("button", { name: /Mock interview/ }).click();
  await page.getByLabel("Target role or discipline").waitFor();
  await page.getByRole("button", { name: /Adaptive quiz/ }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByText("Biology question 1?").waitFor();
  assert.equal(await page.locator(".df-assistant-quiz-question").nth(0).locator('input[type="radio"]').nth(0).isChecked(), true);
  assert.equal(await page.locator(".df-assistant-quiz-question").nth(1).locator('input[type="radio"]').nth(1).isChecked(), true);
  for (let index = 2; index < 5; index += 1) {
    await page.locator(".df-assistant-quiz-question").nth(index).locator('input[type="radio"]').first().check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await page.getByText("80%", { exact: true }).waitFor();
  assert.deepEqual(submittedAnswers, [0, 1, 0, 0, 0]);

  await page.getByRole("button", { name: /Mock interview/ }).click();
  await page.getByLabel("Target role or discipline").fill("Research assistant");
  await page.getByRole("button", { name: "Start mock interview" }).click();
  await page.getByText("How would you investigate a research question?").waitFor();
  const interviewAnswerField = page.getByLabel("Your mock interview answer");
  await interviewAnswerField.fill("I would define the question, review existing evidence, choose a method and document the results.");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Gemini is temporarily unavailable. Please try again shortly.").waitFor();
  await interviewAnswerField.fill("I would define the question, review evidence, choose a method, document results and explain limitations.");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Interview complete · 84/100").waitFor();
  await page.getByText("Your interview had already advanced. The latest saved progress has been restored.").waitFor();
  assert.equal(interviewRequestIds.length, 2);
  assert.notEqual(interviewRequestIds[0], interviewRequestIds[1]);
  assert.notEqual(interviewAnswers[0], interviewAnswers[1]);
  await page.getByText("A clear and well-structured answer.").waitFor();
  assert.equal(interviewAnswered, true);

  // Opening another saved conversation in the same mode must not display the
  // completed interview from the previously selected conversation.
  await page.locator(".df-assistant-conversation-open").filter({ hasText: "Saved interview workspace" }).click();
  await page.getByLabel("Target role or discipline").waitFor();
  assert.equal(await page.getByText("Interview complete · 84/100").count(), 0);

  // Moving between activities must clear stale in-memory results without a
  // browser reload; completed interviews remain available in saved history.
  await page.getByRole("button", { name: /Adaptive quiz/ }).click();
  await page.getByRole("textbox", { name: "Quiz topic" }).waitFor();
  assert.equal(await page.getByText("Interview complete · 84/100").count(), 0);
  await page.getByRole("button", { name: /Mock interview/ }).click();
  await page.getByLabel("Target role or discipline").waitFor();
  assert.equal(await page.getByText("Interview complete · 84/100").count(), 0);

  // Changing conversations must lock the composer until the new history loads
  // and must also present a clean interview workspace without a page refresh.
  await page.getByRole("button", { name: "New conversation", exact: true }).click();
  await page.getByLabel("Target role or discipline").waitFor();
  assert.equal(await page.getByText("Interview complete · 84/100").count(), 0);
  await page.waitForFunction(() => {
    const composer = document.querySelector('textarea[aria-label="Message the Student Assistant"]');
    return composer && !composer.disabled;
  });
  delayedConversationId = "conversation-1";
  await page.locator(".df-assistant-conversation-open").filter({ hasText: "Explain cells in simple terms." }).click();
  assert.equal(await composer.isDisabled(), true);
  await page.waitForFunction(() => {
    const composer = document.querySelector('textarea[aria-label="Message the Student Assistant"]');
    return composer && !composer.disabled;
  });
  assert.equal(await page.getByText("A cell is the basic unit of life.").count(), 1);

  // Deleting the active conversation must also lock the composer until the
  // replacement conversation's messages have loaded.
  delayedConversationId = "conversation-2";
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete conversation: Explain cells in simple terms." }).click();
  assert.equal(await composer.isDisabled(), true);
  await page.waitForFunction(() => {
    const activeComposer = document.querySelector('textarea[aria-label="Message the Student Assistant"]');
    return activeComposer && !activeComposer.disabled;
  });
  assert.equal(await page.getByText("A cell is the basic unit of life.").count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("dayflow_token")), "student-assistant-ui-test-token");
});
