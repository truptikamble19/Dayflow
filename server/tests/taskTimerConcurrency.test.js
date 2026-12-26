const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const Task = require("../models/Task");
const taskRoutes = require("../routes/tasks");

const JWT_SECRET = "task-timer-concurrency-test-secret";
const TASK_ID = "507f1f77bcf86cd799439011";
const USER_ID = "task-timer-test-user";

function cloneTask(task) {
  return {
    ...task,
    timeSessions: task.timeSessions.map((session) => ({ ...session }))
  };
}

async function withTaskApi(run) {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindOne = Task.findOne;
  const originalFindOneAndUpdate = Task.findOneAndUpdate;
  process.env.JWT_SECRET = JWT_SECRET;

  const state = {
    _id: TASK_ID,
    user: USER_ID,
    completed: false,
    timerStatus: "idle",
    timeSessions: [],
    totalTimeSpentSeconds: 0,
    lastTimerStartedAt: null
  };

  Task.findOne = async () => cloneTask(state);
  Task.findOneAndUpdate = async (filter, update) => {
    if (filter._id !== TASK_ID || filter.user !== USER_ID) {
      return null;
    }

    if (filter.timerStatus !== state.timerStatus) {
      return null;
    }

    if (filter.completed === false && state.completed) {
      return null;
    }

    if (
      filter.lastTimerStartedAt &&
      filter.lastTimerStartedAt.getTime() !== state.lastTimerStartedAt?.getTime()
    ) {
      return null;
    }

    if (filter.timeSessions?.$elemMatch) {
      const expected = filter.timeSessions.$elemMatch;
      const activeSession = state.timeSessions.find((session) =>
        session.startedAt.getTime() === expected.startedAt.getTime() &&
        session.endedAt === null
      );
      if (!activeSession) return null;
      for (const [path, value] of Object.entries(update.$set || {})) {
        if (path.startsWith("timeSessions.$.")) {
          activeSession[path.split(".").at(-1)] = value;
        } else {
          state[path] = value;
        }
      }
      state.totalTimeSpentSeconds += update.$inc?.totalTimeSpentSeconds || 0;
      return cloneTask(state);
    }

    if (update.$push?.timeSessions) {
      state.timeSessions.push({ ...update.$push.timeSessions });
    }
    Object.assign(state, update.$set || {});
    return cloneTask(state);
  };

  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${server.address().port}/api/tasks`, token, state);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
    Task.findOne = originalFindOne;
    Task.findOneAndUpdate = originalFindOneAndUpdate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

async function completeTask(url, token) {
  return fetch(`${url}/${TASK_ID}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ completed: true })
  });
}

async function startTimer(url, token) {
  return fetch(`${url}/${TASK_ID}/timer/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
}

async function pauseTimer(url, token) {
  return fetch(`${url}/${TASK_ID}/timer/pause`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
}

async function resumeTimer(url, token) {
  return fetch(url + "/" + TASK_ID + "/timer/resume", {
    method: "POST",
    headers: { Authorization: "Bearer " + token }
  });
}

async function stopTimer(url, token) {
  return fetch(url + "/" + TASK_ID + "/timer/stop", {
    method: "POST",
    headers: { Authorization: "Bearer " + token }
  });
}

test("concurrent timer starts and pauses only apply one atomic transition", async () => {
  await withTaskApi(async (baseUrl, token, state) => {
    const starts = await Promise.all([
      startTimer(baseUrl, token),
      startTimer(baseUrl, token)
    ]);

    assert.equal(starts.filter((response) => response.status === 200).length, 1);
    assert.ok(starts.every((response) => [200, 400, 409].includes(response.status)));
    assert.equal(state.timerStatus, "running");
    assert.equal(state.timeSessions.length, 1);

    const pauses = await Promise.all([
      pauseTimer(baseUrl, token),
      pauseTimer(baseUrl, token)
    ]);

    assert.equal(pauses.filter((response) => response.status === 200).length, 1);
    assert.ok(pauses.every((response) => [200, 400, 409].includes(response.status)));
    assert.equal(state.timerStatus, "paused");
    assert.equal(state.timeSessions.length, 1);
    assert.ok(state.timeSessions[0].endedAt instanceof Date);
    assert.ok(state.timeSessions[0].durationSeconds >= 0);
    assert.equal(
      state.totalTimeSpentSeconds,
      state.timeSessions[0].durationSeconds
    );

    const resumes = await Promise.all([
      resumeTimer(baseUrl, token),
      resumeTimer(baseUrl, token)
    ]);
    assert.equal(resumes.filter((response) => response.status === 200).length, 1);
    assert.ok(resumes.every((response) => [200, 400, 409].includes(response.status)));
    assert.equal(state.timerStatus, "running");
    assert.equal(state.timeSessions.length, 2);

    const stops = await Promise.all([
      stopTimer(baseUrl, token),
      stopTimer(baseUrl, token)
    ]);
    assert.equal(stops.filter((response) => response.status === 200).length, 1);
    assert.ok(stops.every((response) => [200, 400, 409].includes(response.status)));
    assert.equal(state.timerStatus, "idle");
    assert.equal(state.timeSessions.length, 2);
    assert.ok(state.timeSessions.every((session) => session.endedAt instanceof Date));
    assert.equal(
      state.totalTimeSpentSeconds,
      state.timeSessions.reduce((total, session) => total + session.durationSeconds, 0)
    );
  });
});

test("task completion and timer start cannot both win concurrently", async () => {
  await withTaskApi(async (baseUrl, token, state) => {
    const [completion, start] = await Promise.all([
      completeTask(baseUrl, token),
      startTimer(baseUrl, token)
    ]);

    const statuses = [completion.status, start.status].sort();
    assert.equal(statuses.filter((status) => status === 200).length, 1);
    assert.ok(statuses.every((status) => [200, 400, 409].includes(status)));

    if (completion.status === 200) {
      assert.equal(state.completed, true);
      assert.equal(state.timerStatus, "idle");
      assert.equal(state.timeSessions.length, 0);
    } else {
      assert.equal(start.status, 200);
      assert.equal(state.completed, false);
      assert.equal(state.timerStatus, "running");
      assert.equal(state.timeSessions.length, 1);
    }
  });
});
