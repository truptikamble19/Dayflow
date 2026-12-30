const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");

test("login route returns 429 after twenty requests from the same client", async () => {
  const originalFindOne = User.findOne;
  let lookupCount = 0;
  User.findOne = () => {
    lookupCount += 1;
    return { select: async () => null };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/auth/login`;

    for (let attempt = 1; attempt <= 20; attempt++) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "user@example.com",
          password: "wrong-password",
        }),
      });
      assert.equal(response.status, 401, `login attempt ${attempt}`);
    }

    const blockedResponse = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "user@example.com",
        password: "wrong-password",
      }),
    });

    assert.equal(blockedResponse.status, 429);
    assert.equal(lookupCount, 20, "blocked requests must not query the user database");
    assert.match(blockedResponse.headers.get("retry-after"), /^\d+$/);
    assert.deepEqual(await blockedResponse.json(), {
      message: "Too many login attempts. Please try again later.",
    });
  } finally {
    User.findOne = originalFindOne;
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
