const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const User = require("../models/User");
const taskRoutes = require("../routes/tasks");
const getCurrentDateInTimeZone = require("../utils/currentDateInTimeZone");

const JWT_SECRET = "task-date-validation-test-secret";
const USER_ID = "507f1f77bcf86cd799439011";

function getYesterday(timeZone) {
  const today = getCurrentDateInTimeZone(timeZone);
  const yesterday = new Date(`${today}T00:00:00.000Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return yesterday.toISOString().slice(0, 10);
}

async function withTaskServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${address.port}/api/tasks`, token);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

async function send(url, token, method, body) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("current date helper uses the account time zone and falls back for invalid zones", () => {
  const instant = new Date("2026-12-26T00:30:00.000Z");

  assert.equal(getCurrentDateInTimeZone("Asia/Kolkata", instant), "2026-12-26");
  assert.equal(getCurrentDateInTimeZone("America/Los_Angeles", instant), "2026-12-25");
  assert.equal(
    getCurrentDateInTimeZone("Not/A_Time_Zone", instant),
    getCurrentDateInTimeZone("Asia/Kolkata", instant)
  );
});

test("task creation rejects dates before the account's local today", async () => {
  const originalFindById = User.findById;
  const originalCreate = Task.create;
  let createCalls = 0;

  User.findById = () => ({
    select: async () => ({ timeZone: "Asia/Kolkata" }),
  });
  Task.create = async () => {
    createCalls++;
    throw new Error("Task.create must not run for a past due date");
  };

  try {
    await withTaskServer(async (baseUrl, token) => {
      const response = await send(baseUrl, token, "POST", {
        title: "Past task",
        dueDate: getYesterday("Asia/Kolkata"),
      });

      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        message: "Tasks cannot be scheduled for a past date.",
      });
      assert.equal(createCalls, 0);
    });
  } finally {
    User.findById = originalFindById;
    Task.create = originalCreate;
  }
});

test("task updates reject moving a task to a date before the account's local today", async () => {
  const originalFindById = User.findById;

  User.findById = () => ({
    select: async () => ({ timeZone: "America/Los_Angeles" }),
  });

  try {
    await withTaskServer(async (baseUrl, token) => {
      const response = await send(
        `${baseUrl}/507f1f77bcf86cd799439012`,
        token,
        "PUT",
        { dueDate: getYesterday("America/Los_Angeles") }
      );

      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        message: "Tasks cannot be scheduled for a past date.",
      });
    });
  } finally {
    User.findById = originalFindById;
  }
});
