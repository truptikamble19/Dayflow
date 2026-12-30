const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const Task = require("../models/Task");

const previousApiKey = process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEY;
const aiRouteModule = require("../routes/ai");
if (previousApiKey !== undefined) process.env.GEMINI_API_KEY = previousApiKey;

const { createAiRouter } = aiRouteModule;

async function withServer(router, run) {
  const app = express();
  app.use("/api/ai", router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/ai`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test("AI route module loads when the optional Gemini key is absent", () => {
  assert.equal(typeof createAiRouter, "function");
});

test("missing Gemini key returns a clear unavailable response without constructing the client", async () => {
  const originalFind = Task.find;
  let clientCalls = 0;
  let taskFindCalls = 0;
  Task.find = () => {
    taskFindCalls += 1;
    throw new Error("task query should not run without an API key");
  };

  const router = createAiRouter({
    getApiKey: () => "",
    createClient: () => {
      clientCalls += 1;
      throw new Error("Gemini client should not be created without an API key");
    },
    authenticate: (req, res, next) => {
      req.userId = "test-user";
      next();
    },
  });

  try {
    await withServer(router, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/suggestions`, { method: "POST" });
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        message: "Gemini API key is not configured.",
      });
    });
    assert.equal(clientCalls, 0);
    assert.equal(taskFindCalls, 0);
  } finally {
    Task.find = originalFind;
  }
});

test("Smart Time Coach allows ten requests per user and blocks the eleventh", async () => {
  const originalFind = Task.find;
  let taskFindCalls = 0;
  let clientCalls = 0;
  Task.find = () => {
    taskFindCalls += 1;
    return {
      select() { return this; },
      sort() { return this; },
      limit: async () => [],
    };
  };

  const router = createAiRouter({
    getApiKey: () => "test-api-key",
    createClient: () => {
      clientCalls += 1;
      return { models: { generateContent: async () => ({ text: "{}" }) } };
    },
    authenticate: (req, res, next) => {
      req.userId = "same-user";
      next();
    },
  });

  try {
    await withServer(router, async (baseUrl) => {
      for (let attempt = 1; attempt <= 10; attempt += 1) {
        const response = await fetch(`${baseUrl}/suggestions`, { method: "POST" });
        assert.equal(response.status, 200, `request ${attempt}`);
        assert.equal(response.headers.get("ratelimit-limit"), "10");
        if (attempt === 10) {
          assert.equal(response.headers.get("ratelimit-remaining"), "0");
        }
      }

      const blocked = await fetch(`${baseUrl}/suggestions`, { method: "POST" });
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      assert.deepEqual(await blocked.json(), {
        message: "Too many Smart Time Coach requests. Please try again later.",
      });
    });

    assert.equal(taskFindCalls, 10, "blocked requests must not query tasks");
    assert.equal(clientCalls, 10, "blocked requests must not construct Gemini clients");
  } finally {
    Task.find = originalFind;
  }
});
