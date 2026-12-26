const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");
const {
  getNotificationPreferencesByUserIds,
  isPreferenceEnabled,
} = require("../utils/reminderScheduler");

const JWT_SECRET = "notification-preferences-test-secret";

async function withAuthServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const token = jwt.sign({ id: "preferences-user" }, JWT_SECRET);
    await run(`http://127.0.0.1:${address.port}/api/auth`, token);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

async function sendJson(url, token, method, body) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("notification preference endpoint returns the signed-in user's settings", async () => {
  const originalFindById = User.findById;
  User.findById = () => ({
    select: async () => ({
      notificationPreferences: {
        taskReminders: false,
        routineReminders: false,
        estimatedTimeAlerts: true,
        snoozeDuration: "15",
      },
    }),
  });

  try {
    await withAuthServer(async (baseUrl, token) => {
      const response = await fetch(`${baseUrl}/notification-preferences`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.success, true);
      assert.equal(data.notificationPreferences.taskReminders, false);
      assert.equal(data.notificationPreferences.routineReminders, false);
      assert.equal(data.notificationPreferences.snoozeDuration, "15");
    });
  } finally {
    User.findById = originalFindById;
  }
});

test("notification preference endpoint stores only validated account settings", async () => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateArguments;
  User.findByIdAndUpdate = (userId, update, options) => {
    updateArguments = { userId, update, options };
    return {
      select: async () => ({
        notificationPreferences: {
          taskReminders: false,
          routineReminders: false,
          snoozeDuration: "30",
        },
      }),
    };
  };

  try {
    await withAuthServer(async (baseUrl, token) => {
      const response = await sendJson(
        `${baseUrl}/notification-preferences`,
        token,
        "PUT",
        { taskReminders: false, routineReminders: false, snoozeDuration: 30 }
      );
      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.notificationPreferences.taskReminders, false);
      assert.equal(updateArguments.userId, "preferences-user");
      assert.deepEqual(updateArguments.update, {
        $set: {
          "notificationPreferences.taskReminders": false,
          "notificationPreferences.routineReminders": false,
          "notificationPreferences.snoozeDuration": "30",
        },
      });
      assert.equal(updateArguments.options.runValidators, true);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test("notification preference endpoint rejects invalid fields and values", async () => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Invalid preferences must not be written");
  };

  try {
    await withAuthServer(async (baseUrl, token) => {
      const invalidBodies = [
        { taskReminders: "false" },
        { estimatedTimeAlerts: 1 },
        { snoozeDuration: "60" },
        { unknownPreference: true },
        {},
        null,
      ];

      for (const body of invalidBodies) {
        const response = await sendJson(
          `${baseUrl}/notification-preferences`,
          token,
          "PUT",
          body
        );
        assert.equal(response.status, 400);
      }

      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test("scheduler treats missing preferences as enabled and respects disabled reminders", () => {
  const preferences = new Map([
    ["user-1", { taskReminders: false, routineReminders: false, estimatedTimeAlerts: true }],
    ["user-2", { taskReminders: true, routineReminders: true, estimatedTimeAlerts: false }],
  ]);

  assert.equal(isPreferenceEnabled(preferences, "user-1", "taskReminders"), false);
  assert.equal(isPreferenceEnabled(preferences, "user-2", "taskReminders"), true);
  assert.equal(isPreferenceEnabled(preferences, "user-1", "routineReminders"), false);
  assert.equal(isPreferenceEnabled(preferences, "user-2", "routineReminders"), true);
  assert.equal(isPreferenceEnabled(preferences, "user-1", "estimatedTimeAlerts"), true);
  assert.equal(isPreferenceEnabled(preferences, "user-2", "estimatedTimeAlerts"), false);
  assert.equal(isPreferenceEnabled(new Map(), "legacy-user", "taskReminders"), true);
  assert.equal(isPreferenceEnabled(new Map(), "legacy-user", "routineReminders"), true);
});

test("scheduler loads preferences for the requested user IDs", async () => {
  const originalFind = User.find;
  let query;
  User.find = (filter) => {
    query = filter;
    return {
      select: async () => [
        { _id: "user-1", notificationPreferences: { taskReminders: false, routineReminders: false } },
        { _id: "user-2", notificationPreferences: { taskReminders: true, routineReminders: true } },
      ],
    };
  };

  try {
    const preferences = await getNotificationPreferencesByUserIds(["user-1", "user-2"]);
    assert.deepEqual(query, { _id: { $in: ["user-1", "user-2"] } });
    assert.equal(preferences.get("user-1").taskReminders, false);
    assert.equal(preferences.get("user-2").taskReminders, true);
    assert.equal(preferences.get("user-1").routineReminders, false);
    assert.equal(preferences.get("user-2").routineReminders, true);
  } finally {
    User.find = originalFind;
  }
});
