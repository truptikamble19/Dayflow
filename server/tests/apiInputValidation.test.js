const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const Routine = require("../models/Routine");
const taskRoutes = require("../routes/tasks");
const routineRoutes = require("../routes/routines");

const JWT_SECRET = "api-input-validation-test-secret";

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
    const token = jwt.sign({ id: "api-input-test-user" }, JWT_SECRET);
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

async function sendJson(url, token, method, body) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

test("task and routine endpoints reject malformed title and completion fields", async () => {
  const originalTaskCreate = Task.create;
  const originalRoutineCreate = Routine.create;
  const originalRoutineFindOne = Routine.findOne;
  let taskCreateCalls = 0;
  let routineCreateCalls = 0;
  let routineSaveCalls = 0;

  Task.create = async () => {
    taskCreateCalls += 1;
    throw new Error("Task.create must not run for invalid input");
  };
  Routine.create = async () => {
    routineCreateCalls += 1;
    throw new Error("Routine.create must not run for invalid input");
  };
  Routine.findOne = async () => ({
    title: "Morning walk",
    time: "07:00",
    completedDates: [],
    save: async () => {
      routineSaveCalls += 1;
    }
  });

  try {
    await withApiServer(async (baseUrl, token) => {
      const invalidRequests = [
        {
          name: "numeric task title",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: 42, dueDate: "2026-12-25" }
        },
        {
          name: "null task body",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: null
        },
        {
          name: "impossible task due date",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-02-30" }
        },
        {
          name: "non-ISO task due date",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "12/25/2026" }
        },
        {
          name: "impossible task update due date",
          url: `${baseUrl}/tasks/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { dueDate: "2026-13-01" }
        },
        {
          name: "impossible routine completion date",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { date: "2026-02-30", completed: true }
        },
        {
          name: "object task description",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", description: { text: "notes" } }
        },
        {
          name: "invalid task priority",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", priority: "Urgent" }
        },
        {
          name: "invalid task time without leading zero",
          url: `${baseUrl}/tasks`, method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", time: "9:00" }
        },
        {
          name: "invalid task hour",
          url: `${baseUrl}/tasks`, method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", time: "24:00" }
        },
        {
          name: "invalid task minute",
          url: `${baseUrl}/tasks`, method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", time: "09:60" }
        },
        {
          name: "invalid task update time",
          url: `${baseUrl}/tasks/507f1f77bcf86cd799439011`, method: "PUT",
          body: { time: "7 PM" }
        },
        {
          name: "invalid routine time",
          url: `${baseUrl}/routines`, method: "POST",
          body: { title: "Morning walk", time: "25:15" }
        },
        {
          name: "invalid routine update time",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`, method: "PUT",
          body: { time: "07:60" }
        },
        {
          name: "object task time",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", time: { hour: 8 } }
        },
        {
          name: "object routine title",
          url: `${baseUrl}/routines`,
          method: "POST",
          body: { title: { value: "Morning walk" } }
        },
        {
          name: "null routine body",
          url: `${baseUrl}/routines`,
          method: "POST",
          body: null
        },
        {
          name: "object routine time",
          url: `${baseUrl}/routines`,
          method: "POST",
          body: { title: "Morning walk", time: { hour: 7 } }
        },
        {
          name: "non-string routine update title",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { title: 123 }
        },
        {
          name: "non-string routine time",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { time: { hour: 7 } }
        },
        {
          name: "non-boolean routine completion",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { date: "2026-12-25", completed: "true" }
        },
        {
          name: "routine completion without date",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { completed: true }
        },
        {
          name: "oversized task title",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "T".repeat(201), dueDate: "2026-12-25" }
        },
        {
          name: "oversized task description",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", description: "D".repeat(5001) }
        },
        {
          name: "oversized task category",
          url: `${baseUrl}/tasks`,
          method: "POST",
          body: { title: "Study", dueDate: "2026-12-25", category: "C".repeat(81) }
        },
        {
          name: "oversized task update title",
          url: `${baseUrl}/tasks/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { title: "T".repeat(201) }
        },
        {
          name: "oversized routine title",
          url: `${baseUrl}/routines`,
          method: "POST",
          body: { title: "R".repeat(201) }
        },
        {
          name: "oversized routine update title",
          url: `${baseUrl}/routines/507f1f77bcf86cd799439011`,
          method: "PUT",
          body: { title: "R".repeat(201) }
        }
      ];

      for (const scenario of invalidRequests) {
        const response = await sendJson(
          scenario.url,
          token,
          scenario.method,
          scenario.body
        );
        assert.equal(response.status, 400, scenario.name);
      }

      assert.equal(taskCreateCalls, 0);
      assert.equal(routineCreateCalls, 0);
      assert.equal(routineSaveCalls, 0);
    });
  } finally {
    Task.create = originalTaskCreate;
    Routine.create = originalRoutineCreate;
    Routine.findOne = originalRoutineFindOne;
  }
});
