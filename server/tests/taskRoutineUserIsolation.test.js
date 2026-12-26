const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const Routine = require("../models/Routine");
const taskRoutes = require("../routes/tasks");
const routineRoutes = require("../routes/routines");

const JWT_SECRET = "task-routine-isolation-test-secret";
const USER_ID = "64b000000000000000000001";
const RESOURCE_ID = "64b000000000000000000002";

async function withApiServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRoutes);
  app.use("/api/routines", routineRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${address.port}/api`, token);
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

async function send(url, token, method, body) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("task update and delete queries are scoped to the authenticated user", async () => {
  const originalFindOne = Task.findOne;
  const originalFindOneAndDelete = Task.findOneAndDelete;
  const queries = [];

  Task.findOne = async (query) => {
    queries.push(query);
    return null;
  };
  Task.findOneAndDelete = async (query) => {
    queries.push(query);
    return null;
  };

  try {
    await withApiServer(async (baseUrl, token) => {
      const update = await send(
        `${baseUrl}/tasks/${RESOURCE_ID}`,
        token,
        "PUT",
        { title: "Attempted update" }
      );
      const remove = await send(
        `${baseUrl}/tasks/${RESOURCE_ID}`,
        token,
        "DELETE"
      );

      assert.equal(update.status, 404);
      assert.equal(remove.status, 404);
      assert.equal(queries.length, 2);
      for (const query of queries) {
        assert.equal(String(query._id), RESOURCE_ID);
        assert.equal(String(query.user), USER_ID);
      }
    });
  } finally {
    Task.findOne = originalFindOne;
    Task.findOneAndDelete = originalFindOneAndDelete;
  }
});

test("routine update and delete queries are scoped to the authenticated user", async () => {
  const originalFindOne = Routine.findOne;
  const originalFindOneAndUpdate = Routine.findOneAndUpdate;
  const originalFindOneAndDelete = Routine.findOneAndDelete;
  const queries = [];

  Routine.findOne = async (query) => {
    queries.push(query);
    return null;
  };
  Routine.findOneAndUpdate = async (query) => {
    queries.push(query);
    return null;
  };
  Routine.findOneAndDelete = async (query) => {
    queries.push(query);
    return null;
  };

  try {
    await withApiServer(async (baseUrl, token) => {
      const update = await send(
        `${baseUrl}/routines/${RESOURCE_ID}`,
        token,
        "PUT",
        { title: "Attempted update" }
      );
      const remove = await send(
        `${baseUrl}/routines/${RESOURCE_ID}`,
        token,
        "DELETE"
      );

      assert.equal(update.status, 404);
      assert.equal(remove.status, 404);
      assert.equal(queries.length, 2);
      for (const query of queries) {
        assert.equal(String(query._id), RESOURCE_ID);
        assert.equal(String(query.user), USER_ID);
      }
    });
  } finally {
    Routine.findOne = originalFindOne;
    Routine.findOneAndUpdate = originalFindOneAndUpdate;
    Routine.findOneAndDelete = originalFindOneAndDelete;
  }
});
