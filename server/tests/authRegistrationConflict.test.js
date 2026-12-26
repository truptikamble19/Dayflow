const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");

test("registration returns 409 when the unique email index rejects a concurrent duplicate", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "registration-conflict-test-secret";

  // Simulate the race: the initial lookup sees no account, but another
  // request inserts the same normalized email before this insert completes.
  User.findOne = async () => null;
  User.create = async () => {
    const error = new Error("E11000 duplicate key error");
    error.code = 11000;
    error.keyPattern = { email: 1 };
    error.keyValue = { email: "person@example.com" };
    throw error;
  };

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/auth/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Person",
          email: "Person@Example.com",
          password: "password123"
        })
      }
    );

    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {
      message: "An account with this email already exists."
    });
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve())
      );
    }
    User.findOne = originalFindOne;
    User.create = originalCreate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
