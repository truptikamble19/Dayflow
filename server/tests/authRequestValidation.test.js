const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");

async function withAuthServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}/api/auth`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function postJson(url, body) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

test("registration and login reject malformed payload types without querying users", async () => {
  const originalFindOne = User.findOne;
  let findOneCalls = 0;
  User.findOne = () => {
    findOneCalls += 1;
    throw new Error("User lookup must not run for invalid input");
  };

  try {
    await withAuthServer(async (baseUrl) => {
      const cases = [
        {
          name: "null registration body",
          url: `${baseUrl}/register`,
          body: null
        },
        {
          name: "numeric registration name",
          url: `${baseUrl}/register`,
          body: { name: 123, email: "user@example.com", password: "password123" }
        },
        {
          name: "object registration email",
          url: `${baseUrl}/register`,
          body: { name: "User", email: {}, password: "password123" }
        },
        {
          name: "numeric registration password",
          url: `${baseUrl}/register`,
          body: { name: "User", email: "user@example.com", password: 12345678 }
        },
        {
          name: "registration password exceeds bcrypt byte limit",
          url: `${baseUrl}/register`,
          body: { name: "User", email: "user@example.com", password: "a".repeat(73) }
        },
        {
          name: "registration password exceeds bcrypt byte limit with multibyte characters",
          url: `${baseUrl}/register`,
          body: { name: "User", email: "user@example.com", password: "界".repeat(25) }
        },
        {
          name: "registration email missing domain",
          url: `${baseUrl}/register`,
          body: { name: "User", email: "user@", password: "password123" }
        },
        {
          name: "registration email with whitespace",
          url: `${baseUrl}/register`,
          body: { name: "User", email: "user @example.com", password: "password123" }
        },
        {
          name: "blank registration name",
          url: `${baseUrl}/register`,
          body: { name: "   ", email: "user@example.com", password: "password123" }
        },
        {
          name: "oversized registration name",
          url: `${baseUrl}/register`,
          body: { name: "N".repeat(81), email: "user@example.com", password: "password123" }
        },
        {
          name: "null login body",
          url: `${baseUrl}/login`,
          body: null
        },
        {
          name: "object login email",
          url: `${baseUrl}/login`,
          body: { email: {}, password: "password123" }
        },
        {
          name: "numeric login password",
          url: `${baseUrl}/login`,
          body: { email: "user@example.com", password: 12345678 }
        },
        {
          name: "login email missing top-level domain",
          url: `${baseUrl}/login`,
          body: { email: "user@example", password: "password123" }
        }
      ];

      for (const scenario of cases) {
        const response = await postJson(scenario.url, scenario.body);
        assert.equal(response.status, 400, scenario.name);
      }

      assert.equal(findOneCalls, 0);
    });
  } finally {
    User.findOne = originalFindOne;
  }
});


test("registration accepts a password exactly 72 UTF-8 bytes long", async () => {
  const originalFindOne = User.findOne;
  User.findOne = async () => ({ _id: "existing-user" });

  try {
    await withAuthServer(async (baseUrl) => {
      const password = "界".repeat(24);
      assert.equal(Buffer.byteLength(password, "utf8"), 72);
      const response = await postJson(`${baseUrl}/register`, {
        name: "User",
        email: "user@example.com",
        password
      });

      assert.equal(response.status, 409, "the request should pass password validation and reach the duplicate-account check");
    });
  } finally {
    User.findOne = originalFindOne;
  }
});


test("user schema limits account names to 80 characters", () => {
  assert.equal(User.schema.path("name").options.maxlength, 80);
});
