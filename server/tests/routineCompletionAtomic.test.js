const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Routine = require("../models/Routine");
const routineRoutes = require("../routes/routines");

const JWT_SECRET = "routine-completion-atomic-test-secret";
const ROUTINE_ID = "507f1f77bcf86cd799439011";
const USER_ID = "routine-test-user";

async function withRoutineApi(run) {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindOne = Routine.findOne;
  const originalFindOneAndUpdate = Routine.findOneAndUpdate;
  process.env.JWT_SECRET = JWT_SECRET;

  const state = {
    _id: ROUTINE_ID,
    user: USER_ID,
    title: "Morning routine",
    time: "08:00",
    completedDates: []
  };

  Routine.findOne = async (filter) =>
    filter._id === ROUTINE_ID && filter.user === USER_ID ? { ...state, completedDates: [...state.completedDates] } : null;

  Routine.findOneAndUpdate = async (filter, update) => {
    if (filter._id !== ROUTINE_ID || filter.user !== USER_ID) return null;

    if (update.$set) Object.assign(state, update.$set);
    if (update.$addToSet?.completedDates &&
        !state.completedDates.includes(update.$addToSet.completedDates)) {
      state.completedDates.push(update.$addToSet.completedDates);
    }
    if (update.$pull?.completedDates) {
      state.completedDates = state.completedDates.filter(
        (date) => date !== update.$pull.completedDates
      );
    }
    return { ...state, completedDates: [...state.completedDates] };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/routines", routineRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${server.address().port}/api/routines`, token, state);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
    Routine.findOne = originalFindOne;
    Routine.findOneAndUpdate = originalFindOneAndUpdate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

async function updateRoutine(url, token, body) {
  return fetch(`${url}/${ROUTINE_ID}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

test("concurrent routine check-ins add a date only once", async () => {
  await withRoutineApi(async (url, token, state) => {
    const responses = await Promise.all([
      updateRoutine(url, token, { date: "2026-12-26", completed: true }),
      updateRoutine(url, token, { date: "2026-12-26", completed: true })
    ]);

    assert.ok(responses.every((response) => response.status === 200));
    assert.deepEqual(state.completedDates, ["2026-12-26"]);
  });
});

test("concurrent routine check-ins preserve different dates", async () => {
  await withRoutineApi(async (url, token, state) => {
    const responses = await Promise.all([
      updateRoutine(url, token, { date: "2026-12-25", completed: true }),
      updateRoutine(url, token, { date: "2026-12-26", completed: true })
    ]);

    assert.ok(responses.every((response) => response.status === 200));
    assert.deepEqual(state.completedDates.sort(), ["2026-12-25", "2026-12-26"]);
  });
});

test("routine uncheck removes only the requested date", async () => {
  await withRoutineApi(async (url, token, state) => {
    state.completedDates = ["2026-12-25", "2026-12-26"];

    const response = await updateRoutine(url, token, {
      date: "2026-12-25",
      completed: false
    });

    assert.equal(response.status, 200);
    assert.deepEqual(state.completedDates, ["2026-12-26"]);
  });
});
