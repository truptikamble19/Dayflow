const test = require("node:test");
const assert = require("node:assert/strict");
const { buildVoiceInstruction, LANGUAGES, normalizeVoiceTranscript, createStudentAssistantVoiceRouter } = require("./voice");
const express = require("express");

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
    { clientMessageId: "voice-user-001", role: "user", text: " Hello " },
    { clientMessageId: "voice-model-001", role: "model", text: " Hi there " },
  ]), [
    { clientMessageId: "voice-user-001", role: "user", text: "Hello" },
    { clientMessageId: "voice-model-001", role: "model", text: "Hi there" },
  ]);
  assert.equal(normalizeVoiceTranscript([]), null);
  assert.equal(normalizeVoiceTranscript([{ role: "user", text: "Missing client ID" }]), null);
  assert.equal(normalizeVoiceTranscript([
    { clientMessageId: "duplicate-id", role: "user", text: "One" },
    { clientMessageId: "duplicate-id", role: "model", text: "Two" },
  ]), null);
  assert.equal(normalizeVoiceTranscript([{ clientMessageId: "voice-system-001", role: "system", text: "hidden" }]), null);
  assert.equal(normalizeVoiceTranscript([{ clientMessageId: "voice-user-002", role: "user", text: " " }]), null);
  assert.equal(normalizeVoiceTranscript([{ clientMessageId: "voice-model-002", role: "model", text: "x".repeat(3001) }]), null);
  assert.equal(normalizeVoiceTranscript(Array.from({ length: 41 }, (_, index) => ({ clientMessageId: `voice-user-${index.toString().padStart(3, "0")}`, role: "user", text: "Hi" }))), null);
});

async function withRouter(router, callback) {
  const app = express();
  app.use(express.json());
  app.use("/voice", router);
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  try {
    return await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const authenticateTestUser = (req, res, next) => {
  req.userId = "student-1";
  next();
};
const allowTestRequest = (req, res, next) => next();

test("voice session endpoint mints an interaction-scoped token without exposing the API key", async () => {
  let createArgs;
  let tokenArgs;
  const router = createStudentAssistantVoiceRouter({
    getApiKey: () => "server-only-key",
    authenticate: authenticateTestUser,
    rateLimit: allowTestRequest,
    findUser: async () => ({
      name: "Student",
      educationProfile: { stream: "Law & Political Science", specialization: "Constitutional Law" },
    }),
    createClient: (apiKey) => {
      assert.equal(apiKey, "server-only-key");
      return {
        interactions: {
          create: async (args) => { createArgs = args; return { id: "interaction-1" }; },
          authTokens: {
            create: async (id, args) => { tokenArgs = { id, args }; return { auth_token: "short-lived-token", expires_at: "soon" }; },
          },
        },
      };
    },
  });
  await withRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/voice/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: "mr-IN", mode: "interview" }),
    });
    const data = await response.json();
    assert.equal(response.status, 201);
    assert.equal(data.authToken, "short-lived-token");
    assert.equal(data.interactionId, "interaction-1");
    assert.equal(JSON.stringify(data).includes("server-only-key"), false);
    assert.equal(createArgs.model, "gemini-live-1");
    assert.equal(createArgs.store, false);
    assert.equal(createArgs.api_version, "v1beta");
    assert.match(createArgs.system_instruction, /Law & Political Science/);
    assert.deepEqual(createArgs.generation_config.speech_config, [{ voice: "Fola", language: "mr-IN" }]);
    assert.deepEqual(tokenArgs, { id: "interaction-1", args: { api_version: "v1beta" } });
  });
});

test("voice session endpoint explains paid-tier access errors safely", async () => {
  const router = createStudentAssistantVoiceRouter({
    getApiKey: () => "server-only-key",
    authenticate: authenticateTestUser,
    rateLimit: allowTestRequest,
    findUser: async () => ({ name: "Student", educationProfile: {} }),
    createClient: () => ({
      interactions: {
        create: async () => { const error = new Error("forbidden"); error.status = 403; throw error; },
        authTokens: { create: async () => ({ auth_token: "unused" }) },
      },
    }),
  });
  await withRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/voice/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await response.json();
    assert.equal(response.status, 503);
    assert.equal(data.code, "VOICE_PAID_TIER_REQUIRED");
    assert.match(data.message, /paid-tier API key/);
  });
});

test("voice transcript endpoint persists only to the authenticated student's conversation", async () => {
  let updateArgs;
  const Conversation = {
    findOne: () => ({ select: async () => ({ title: "New conversation", messages: [] }) }),
    findOneAndUpdate: async (filter, update) => {
      updateArgs = { filter, update };
      return { messages: [{ _id: "saved-1", clientMessageId: "voice-user-001" }, { _id: "saved-2", clientMessageId: "voice-model-001" }] };
    },
  };
  const router = createStudentAssistantVoiceRouter({
    authenticate: authenticateTestUser,
    rateLimit: allowTestRequest,
    Conversation,
  });
  await withRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/voice/conversation-1/transcript`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [
        { clientMessageId: "voice-user-001", role: "user", text: "Hello" },
        { clientMessageId: "voice-model-001", role: "model", text: "Welcome" },
      ] }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.saved, true);
    assert.equal(data.messages[0].id, "saved-1");
    assert.equal(data.messages[1].role, "assistant");
    assert.equal(updateArgs.filter.user, "student-1");
    assert.equal(updateArgs.filter["messages.198"].$exists, false);
    assert.equal(updateArgs.filter.$nor[0].messages.$elemMatch.clientMessageId.$in.length, 2);
    assert.equal(updateArgs.update.$push.messages.$each.length, 2);
    assert.equal(data.messages[0].clientMessageId, "voice-user-001");
    assert.match(updateArgs.update.$set.title, /Hello/);
  });
});

test("repeated voice transcript batches return existing messages without appending duplicates", async () => {
  let updateCalled = false;
  const Conversation = {
    findOne: () => ({
      select: async () => ({
        title: "Existing conversation",
        messages: [
          { _id: "saved-1", clientMessageId: "voice-user-001" },
          { _id: "saved-2", clientMessageId: "voice-model-001" },
        ],
      }),
    }),
    findOneAndUpdate: async () => { updateCalled = true; return null; },
  };
  const router = createStudentAssistantVoiceRouter({
    authenticate: authenticateTestUser,
    rateLimit: allowTestRequest,
    Conversation,
  });
  await withRouter(router, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/voice/conversation-1/transcript`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [
        { clientMessageId: "voice-user-001", role: "user", text: "Hello" },
        { clientMessageId: "voice-model-001", role: "model", text: "Welcome" },
      ] }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.duplicate, true);
    assert.equal(data.messages.length, 2);
    assert.equal(updateCalled, false);
  });
});
