const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const Routine = require("../models/Routine");
const taskRoutes = require("../routes/tasks");
const routineRoutes = require("../routes/routines");
const { parsePaginationQuery, buildPagination } = require("../utils/pagination");

const JWT_SECRET = "pagination-route-test-secret";
const USER_ID = "pagination-test-user";

function makeQuery(items, sortCalls) {
  let skip = 0;
  let limit = Infinity;
  const query = {
    sort(sortOptions) { sortCalls.push(sortOptions); return this; },
    skip(value) { skip = value; return this; },
    limit(value) { limit = value; return this; },
    then(resolve, reject) {
      return Promise.resolve(items.slice(skip, skip + limit)).then(resolve, reject);
    },
  };
  return query;
}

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
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${server.address().port}/api`, token);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

test("pagination parser defaults, bounds, and rejects malformed values", () => {
  assert.deepEqual(parsePaginationQuery({}), { enabled: false });
  assert.deepEqual(parsePaginationQuery({ page: "2" }), {
    enabled: true, page: 2, limit: 20, skip: 20,
  });
  assert.equal(parsePaginationQuery({ limit: "101" }).error, "Limit must be no greater than 100.");
  assert.ok(parsePaginationQuery({ page: "0" }).error);
  assert.ok(parsePaginationQuery({ page: "1.5" }).error);
  assert.ok(parsePaginationQuery({ limit: "1e2" }).error);
  assert.ok(parsePaginationQuery({ page: "10002", limit: "1" }).error);
});

test("pagination metadata describes empty, first, middle, and final pages", () => {
  assert.deepEqual(buildPagination(1, 20, 0), {
    page: 1, limit: 20, total: 0, pages: 0, hasNextPage: false, hasPreviousPage: false,
  });
  assert.deepEqual(buildPagination(1, 10, 25), {
    page: 1, limit: 10, total: 25, pages: 3, hasNextPage: true, hasPreviousPage: false,
  });
  assert.deepEqual(buildPagination(2, 10, 25), {
    page: 2, limit: 10, total: 25, pages: 3, hasNextPage: true, hasPreviousPage: true,
  });
  assert.deepEqual(buildPagination(3, 10, 25), {
    page: 3, limit: 10, total: 25, pages: 3, hasNextPage: false, hasPreviousPage: true,
  });
});

test("task and routine lists support opt-in pagination without changing default response shape", async () => {
  const originals = {
    taskFind: Task.find,
    taskCount: Task.countDocuments,
    routineFind: Routine.find,
    routineCount: Routine.countDocuments,
  };
  const taskItems = Array.from({ length: 25 }, (_, index) => ({ id: `task-${index + 1}` }));
  const routineItems = Array.from({ length: 25 }, (_, index) => ({ id: `routine-${index + 1}` }));
  let taskCountCalls = 0;
  let routineCountCalls = 0;
  const taskSortCalls = [];
  const routineSortCalls = [];

  Task.find = () => makeQuery(taskItems, taskSortCalls);
  Task.countDocuments = async () => { taskCountCalls += 1; return taskItems.length; };
  Routine.find = () => makeQuery(routineItems, routineSortCalls);
  Routine.countDocuments = async () => { routineCountCalls += 1; return routineItems.length; };

  try {
    await withApiServer(async (baseUrl, token) => {
      const headers = { Authorization: `Bearer ${token}` };

      const defaultTasks = await fetch(`${baseUrl}/tasks`, { headers });
      const defaultTaskBody = await defaultTasks.json();
      assert.equal(defaultTasks.status, 200);
      assert.equal(defaultTaskBody.tasks.length, 25);
      assert.equal("pagination" in defaultTaskBody, false);

      const taskPage = await fetch(`${baseUrl}/tasks?page=2&limit=10`, { headers });
      const taskBody = await taskPage.json();
      assert.equal(taskPage.status, 200);
      assert.deepEqual(taskBody.tasks.map((item) => item.id), taskItems.slice(10, 20).map((item) => item.id));
      assert.deepEqual(taskBody.pagination, {
        page: 2, limit: 10, total: 25, pages: 3, hasNextPage: true, hasPreviousPage: true,
      });

      const defaultRoutines = await fetch(`${baseUrl}/routines`, { headers });
      const defaultRoutineBody = await defaultRoutines.json();
      assert.equal(defaultRoutines.status, 200);
      assert.equal(defaultRoutineBody.routines.length, 25);
      assert.equal("pagination" in defaultRoutineBody, false);

      const routinePage = await fetch(`${baseUrl}/routines?limit=10`, { headers });
      const routineBody = await routinePage.json();
      assert.equal(routinePage.status, 200);
      assert.deepEqual(routineBody.routines.map((item) => item.id), routineItems.slice(0, 10).map((item) => item.id));
      assert.equal(routineBody.pagination.hasNextPage, true);

      for (const path of ["/tasks?page=0", "/routines?limit=101"]) {
        const response = await fetch(`${baseUrl}${path}`, { headers });
        assert.equal(response.status, 400, path);
      }

      assert.equal(taskCountCalls, 1, "count query runs only for paginated task requests");
      assert.equal(routineCountCalls, 1, "count query runs only for paginated routine requests");
      assert.ok(taskSortCalls.every((sort) => sort._id === 1), "task pagination uses a unique stable tie-breaker");
      assert.ok(routineSortCalls.every((sort) => sort._id === 1), "routine pagination uses a unique stable tie-breaker");
    });
  } finally {
    Task.find = originals.taskFind;
    Task.countDocuments = originals.taskCount;
    Routine.find = originals.routineFind;
    Routine.countDocuments = originals.routineCount;
  }
});
