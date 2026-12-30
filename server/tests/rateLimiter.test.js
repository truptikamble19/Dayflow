const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const {
  createRateLimiter,
  DEFAULT_LOGIN_LIMIT,
  DEFAULT_WINDOW_MS,
  MAX_TRACKED_CLIENTS,
} = require("../middleware/rateLimiter");

async function withServer(rateLimiter, run) {
  const app = express();
  app.post("/login", rateLimiter, (_req, res) => {
    res.json({ success: true });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    await run(`http://127.0.0.1:${server.address().port}/login`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("login rate limiter allows the configured number of requests and rejects the next", async () => {
  const rateLimiter = createRateLimiter({ limit: 2, windowMs: 60_000 });

  await withServer(rateLimiter, async (url) => {
    const first = await fetch(url, { method: "POST" });
    const second = await fetch(url, { method: "POST" });
    const third = await fetch(url, { method: "POST" });

    assert.equal(first.status, 200);
    assert.equal(first.headers.get("ratelimit-limit"), "2");
    assert.equal(first.headers.get("ratelimit-remaining"), "1");
    assert.equal(second.status, 200);
    assert.equal(second.headers.get("ratelimit-remaining"), "0");
    assert.equal(third.status, 429);
    assert.equal(third.headers.get("retry-after"), "60");
    assert.deepEqual(await third.json(), {
      message: "Too many login attempts. Please try again later.",
    });
  });
});

test("rate limits are isolated by client address", async () => {
  const rateLimiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    getClientKey: (req) => req.headers["x-test-client"] || "client-a",
  });

  await withServer(rateLimiter, async (url) => {
    const firstClient = await fetch(url, {
      method: "POST",
      headers: { "x-test-client": "client-a" },
    });
    const secondClient = await fetch(url, {
      method: "POST",
      headers: { "x-test-client": "client-b" },
    });
    const firstClientAgain = await fetch(url, {
      method: "POST",
      headers: { "x-test-client": "client-a" },
    });

    assert.equal(firstClient.status, 200);
    assert.equal(secondClient.status, 200);
    assert.equal(firstClientAgain.status, 429);
  });
});

test("rate limit window resets after expiry", async () => {
  let currentTime = 10_000;
  const rateLimiter = createRateLimiter({
    limit: 1,
    windowMs: 1_000,
    now: () => currentTime,
  });

  await withServer(rateLimiter, async (url) => {
    assert.equal((await fetch(url, { method: "POST" })).status, 200);
    assert.equal((await fetch(url, { method: "POST" })).status, 429);

    currentTime += 1_000;
    const afterReset = await fetch(url, { method: "POST" });
    assert.equal(afterReset.status, 200);
    assert.equal(afterReset.headers.get("ratelimit-remaining"), "0");
  });
});

test("client tracking is capped to prevent unbounded memory growth", async () => {
  let currentTime = 50_000;
  const rateLimiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    maxTrackedClients: 2,
    now: () => currentTime,
    getClientKey: (req) => req.headers["x-test-client"] || "client-a",
  });

  await withServer(rateLimiter, async (url) => {
    for (const client of ["client-a", "client-b", "client-c", "client-d"]) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "x-test-client": client },
      });
      assert.equal(response.status, 200);
    }

    // The oldest key (client-a) should have been evicted at the two-entry cap.
    const evictedClient = await fetch(url, {
      method: "POST",
      headers: { "x-test-client": "client-a" },
    });
    assert.equal(evictedClient.status, 200);
  });

  assert.equal(DEFAULT_LOGIN_LIMIT, 20);
  assert.equal(DEFAULT_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(MAX_TRACKED_CLIENTS, 10_000);
});
