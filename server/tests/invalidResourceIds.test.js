const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const Routine = require("../models/Routine");
const taskRoutes = require("../routes/tasks");
const routineRoutes = require("../routes/routines");

const JWT_SECRET = "invalid-resource-id-test-secret";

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
    const token = jwt.sign({ id: "64b000000000000000000001" }, JWT_SECRET);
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
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("malformed task and routine IDs return 404 without querying MongoDB", async () => {
  const originalTaskDelete = Task.findOneAndDelete;
  const originalRoutineFind = Routine.findOne;
  const originalRoutineDelete = Routine.findOneAndDelete;
  let databaseCalls = 0;

  Task.findOneAndDelete = async () => {
    databaseCalls++;
    throw new Error("Task query should not run for a malformed ID");
  };
  Routine.findOne = async () => {
    databaseCalls++;
    throw new Error("Routine query should not run for a malformed ID");
  };
  Routine.findOneAndDelete = async () => {
    databaseCalls++;
    throw new Error("Routine delete should not run for a malformed ID");
  };

  try {
    await withApiServer(async (baseUrl, token) => {
      const requests = [
        {
          name: "task delete",
          url: `${baseUrl}/tasks/not-an-object-id`,
          method: "DELETE",
        },
        {
          name: "routine update",
          url: `${baseUrl}/routines/not-an-object-id`,
          method: "PUT",
          body: { title: "Updated title" },
        },
        {
          name: "routine delete",
          url: `${baseUrl}/routines/not-an-object-id`,
          method: "DELETE",
        },
      ];

      for (const request of requests) {
        const response = await send(
          request.url,
          token,
          request.method,
          request.body
        );
        assert.equal(response.status, 404, request.name);
      }
    });

    assert.equal(databaseCalls, 0);
  } finally {
    Task.findOneAndDelete = originalTaskDelete;
    Routine.findOne = originalRoutineFind;
    Routine.findOneAndDelete = originalRoutineDelete;
  }
});
