const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const protect = require("../middleware/authMiddleware");

const JWT_SECRET = "auth-middleware-test-secret";

async function withProtectedServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.get("/protected", protect, (req, res) => {
    res.json({ userId: req.userId });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    await run(\`http://127.0.0.1:\${address.port}/protected\`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });

    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
}

test("auth middleware accepts a valid Bearer token and exposes its user id", async () => {
  await withProtectedServer(async (url) => {
    const token = jwt.sign({ id: "auth-test-user" }, JWT_SECRET, { expiresIn: "7d" });
    const response = await fetch(url, {
      headers: { Authorization: \`Bearer \${token}\` }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { userId: "auth-test-user" });
  });
});

test("auth middleware rejects missing, malformed, and expired Bearer tokens", async () => {
  await withProtectedServer(async (url) => {
    const expiredToken = jwt.sign(
      { id: "auth-test-user" },
      JWT_SECRET,
      { expiresIn: -1 }
    );

    const cases = [
      { name: "missing token", headers: {} },
      { name: "malformed token", headers: { Authorization: "Bearer not-a-jwt" } },
      { name: "expired token", headers: { Authorization: \`Bearer \${expiredToken}\` } },
      { name: "extra token segment", headers: { Authorization: \`Bearer \${jwt.sign({ id: "auth-test-user" }, JWT_SECRET)} extra\` } }
    ];

    for (const scenario of cases) {
      const response = await fetch(url, { headers: scenario.headers });
      const body = await response.json();

      assert.equal(response.status, 401, scenario.name);
      assert.match(body.message, /not authorized|invalid or expired token/i, scenario.name);
    }
  });
});

test("auth middleware rejects signed tokens without a valid string user id", async () => {
  await withProtectedServer(async (url) => {
    const invalidClaims = [
      { name: "missing user id", payload: { role: "user" } },
      { name: "numeric user id", payload: { id: 123 } },
      { name: "blank user id", payload: { id: "   " } },
      { name: "null user id", payload: { id: null } }
    ];

    for (const scenario of invalidClaims) {
      const token = jwt.sign(scenario.payload, JWT_SECRET, { expiresIn: "7d" });
      const response = await fetch(url, {
        headers: { Authorization: \`Bearer \${token}\` }
      });
      const body = await response.json();

      assert.equal(response.status, 401, scenario.name);
      assert.equal(body.message, "Invalid or expired token. Please log in again.");
    }
  });
});

test("auth middleware rejects tokens signed with an alternate HMAC algorithm", async () => {
  await withProtectedServer(async (url) => {
    const token = jwt.sign(
      { id: "auth-test-user" },
      JWT_SECRET,
      { algorithm: "HS512", expiresIn: "7d" }
    );
    const response = await fetch(url, {
      headers: { Authorization: \`Bearer \${token}\` }
    });

    assert.equal(response.status, 401);
    assert.equal(
      (await response.json()).message,
      "Invalid or expired token. Please log in again."
    );
  });
});

test("auth middleware rejects tokens older than seven days even without an exp claim", async () => {
  await withProtectedServer(async (url) => {
    const token = jwt.sign(
      {
        id: "auth-test-user",
        iat: Math.floor(Date.now() / 1000) - (8 * 24 * 60 * 60)
      },
      JWT_SECRET
    );
    const response = await fetch(url, {
      headers: { Authorization: \`Bearer \${token}\` }
    });

    assert.equal(response.status, 401);
    assert.equal(
      (await response.json()).message,
      "Invalid or expired token. Please log in again."
    );
  });
});

test("auth middleware enforces max age even when the token expiry is later", async () => {
  await withProtectedServer(async (url) => {
    const token = jwt.sign(
      {
        id: "auth-test-user",
        iat: Math.floor(Date.now() / 1000) - (8 * 24 * 60 * 60)
      },
      JWT_SECRET,
      { expiresIn: "30d" }
    );
    const response = await fetch(url, {
      headers: { Authorization: \`Bearer \${token}\` }
    });

    assert.equal(response.status, 401);
    assert.equal(
      (await response.json()).message,
      "Invalid or expired token. Please log in again."
    );
  });
});
