const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const express = require("express");

const User = require("../models/User");
const authRoutes = require("../routes/auth");
const { getDateTimeForTimeZone } = require("../utils/reminderScheduler");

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

async function putTimeZone(url, token, timeZone) {
  return fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ timeZone }),
  });
}

test("time zone endpoint rejects malformed and unsupported values", async () => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "timezone-test-secret";
  const token = jwt.sign({ id: "user-1" }, process.env.JWT_SECRET);
  const originalUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;
  User.findByIdAndUpdate = () => {
    updateCalls++;
    throw new Error("Invalid time zones must not update the user");
  };

  try {
    await withAuthServer(async (baseUrl) => {
      for (const timeZone of [null, "", "Not/A_Time_Zone", 42, "A".repeat(101)]) {
        const response = await putTimeZone(`${baseUrl}/timezone`, token, timeZone);
        assert.equal(response.status, 400);
      }
      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalUpdate;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("time zone endpoint stores a valid IANA time zone", async () => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "timezone-test-secret";
  const token = jwt.sign({ id: "user-1" }, process.env.JWT_SECRET);
  const originalUpdate = User.findByIdAndUpdate;
  let updateArguments;

  User.findByIdAndUpdate = (userId, update) => {
    updateArguments = { userId, update };
    return {
      select: async () => ({ timeZone: update.$set.timeZone }),
    };
  };

  try {
    await withAuthServer(async (baseUrl) => {
      const response = await putTimeZone(
        `${baseUrl}/timezone`,
        token,
        "America/New_York"
      );
      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.timeZone, "America/New_York");
      assert.equal(updateArguments.userId, "user-1");
      assert.equal(updateArguments.update.$set.timeZone, "America/New_York");
    });
  } finally {
    User.findByIdAndUpdate = originalUpdate;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("reminder clock resolves the correct local date and time per time zone", () => {
  const instant = new Date("2026-12-25T15:00:00.000Z");

  assert.deepEqual(
    getDateTimeForTimeZone("Asia/Kolkata", instant),
    { date: "2026-12-25", time: "20:30" }
  );
  assert.deepEqual(
    getDateTimeForTimeZone("America/New_York", instant),
    { date: "2026-12-25", time: "10:00" }
  );
});

test("reminder clock falls back safely for an unsupported time zone", () => {
  const instant = new Date("2026-12-25T15:00:00.000Z");

  assert.deepEqual(
    getDateTimeForTimeZone("Not/A_Time_Zone", instant),
    getDateTimeForTimeZone("Asia/Kolkata", instant)
  );
});


test("user schema limits stored time zones to 100 characters", () => {
  assert.equal(User.schema.path("timeZone").options.maxlength, 100);
});
