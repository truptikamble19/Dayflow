const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");

test("registration route returns 429 after ten requests from the same client", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  let lookupCount = 0;
  User.findOne = async () => {
    lookupCount += 1;
    return null;
  };
  User.create = async () => {
    throw new Error("registration should not reach account creation in this test");
  };

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/auth/register`;
    const payload = {
      name: "Test User",
      email: "test@example.com",
      password: "valid-password-123",
    };

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      assert.equal(response.status, 500, `registration attempt ${attempt} reaches account creation`);
    }

    const blockedResponse = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    assert.equal(blockedResponse.status, 429);
    assert.equal(lookupCount, 10, "blocked requests must not query the user database");
    assert.match(blockedResponse.headers.get("retry-after"), /^\\d+$/);
    assert.deepEqual(await blockedResponse.json(), {
      message: "Too many registration attempts. Please try again later.",
    });
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
