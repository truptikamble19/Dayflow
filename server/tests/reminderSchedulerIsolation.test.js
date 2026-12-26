const test = require("node:test");
const assert = require("node:assert/strict");

const {
  runReminderChecks,
  runTimeZoneChecks,
  runReminderItems,
  getDateTimeForTimeZone,
} = require("../utils/reminderScheduler");

function createLogger() {
  const errors = [];
  return {
    errors,
    error: (...args) => errors.push(args),
  };
}

test("a scheduled-task query failure does not block estimated-time or routine reminders", async () => {
  const calls = [];
  const logger = createLogger();
  const usersByTimeZone = new Map([["Asia/Kolkata", ["user-1"]]]);

  await runReminderChecks({
    getUsersByTimeZone: async () => usersByTimeZone,
    checkScheduledTasks: async () => {
      calls.push("scheduled");
      throw new Error("task database unavailable");
    },
    checkEstimatedTime: async () => calls.push("estimated"),
    checkRoutineReminders: async (groups) => {
      assert.equal(groups, usersByTimeZone);
      calls.push("routine");
    },
    logger,
  });

  assert.deepEqual(calls, ["scheduled", "estimated", "routine"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Scheduled task reminder check failed/);
});

test("a time-zone lookup failure still allows estimated-time reminders to run", async () => {
  const calls = [];
  const logger = createLogger();

  await runReminderChecks({
    getUsersByTimeZone: async () => {
      throw new Error("user database unavailable");
    },
    checkScheduledTasks: async () => calls.push("scheduled"),
    checkEstimatedTime: async () => calls.push("estimated"),
    checkRoutineReminders: async () => calls.push("routine"),
    logger,
  });

  assert.deepEqual(calls, ["estimated"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Unable to load reminder time zones/);
});

test("an estimated-time check failure does not block scheduled or routine reminders", async () => {
  const calls = [];
  const usersByTimeZone = new Map([["Asia/Kolkata", ["user-1"]]]);
  const logger = createLogger();

  await runReminderChecks({
    getUsersByTimeZone: async () => usersByTimeZone,
    checkScheduledTasks: async () => calls.push("scheduled"),
    checkEstimatedTime: async () => {
      calls.push("estimated");
      throw new Error("timer query failed");
    },
    checkRoutineReminders: async () => calls.push("routine"),
    logger,
  });

  assert.deepEqual(calls, ["scheduled", "estimated", "routine"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Estimated-time reminder check failed/);
});


test("a scheduled reminder failure in one time zone does not block other time zones", async () => {
  const calls = [];
  const logger = createLogger();
  const groups = new Map([
    ["Asia/Kolkata", ["user-in"] ,],
    ["America/New_York", ["user-us"]],
  ]);

  await runTimeZoneChecks(
    groups,
    async (timeZone, userIds) => {
      calls.push(timeZone);
      assert.equal(userIds.length, 1);
      if (timeZone === "Asia/Kolkata") {
        throw new Error("regional task query failed");
      }
    },
    "Scheduled task reminder check",
    logger
  );

  assert.deepEqual(calls, ["Asia/Kolkata", "America/New_York"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Asia\/Kolkata/);
});

test("a routine reminder failure in one time zone does not block other time zones", async () => {
  const calls = [];
  const logger = createLogger();
  const groups = new Map([
    ["Europe/London", ["user-uk"]],
    ["Asia/Kolkata", ["user-in"]],
  ]);

  await runTimeZoneChecks(
    groups,
    async (timeZone) => {
      calls.push(timeZone);
      if (timeZone === "Europe/London") {
        throw new Error("regional routine query failed");
      }
    },
    "Routine reminder check",
    logger
  );

  assert.deepEqual(calls, ["Europe/London", "Asia/Kolkata"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Europe\/London/);
});


test("a failed individual reminder does not block later reminder records", async () => {
  const calls = [];
  const logger = createLogger();
  const items = [{ _id: "first" }, { _id: "second" }, { _id: "third" }];

  await runReminderItems(
    items,
    async (item) => {
      calls.push(item._id);
      if (item._id === "first") throw new Error("reservation write failed");
    },
    "Task reminder",
    logger
  );

  assert.deepEqual(calls, ["first", "second", "third"]);
  assert.equal(logger.errors.length, 1);
  assert.match(logger.errors[0][0], /Task reminder failed for reminder first/);
});

test("reminder item processing preserves order and does not log successful records", async () => {
  const calls = [];
  const logger = createLogger();

  await runReminderItems(
    [{ _id: "a" }, { _id: "b" }],
    async (item) => calls.push(item._id),
    "Routine reminder",
    logger
  );

  assert.deepEqual(calls, ["a", "b"]);
  assert.equal(logger.errors.length, 0);
});


test("reminder clock uses each account's local date and time near UTC midnight", () => {
  const instant = new Date("2026-12-26T00:30:00.000Z");

  assert.deepEqual(
    getDateTimeForTimeZone("Asia/Kolkata", instant),
    { date: "2026-12-26", time: "06:00" }
  );
  assert.deepEqual(
    getDateTimeForTimeZone("America/Los_Angeles", instant),
    { date: "2026-12-25", time: "16:30" }
  );
});

test("reminder clock handles daylight-saving transitions using the supplied time zone", () => {
  const instant = new Date("2026-03-08T07:30:00.000Z");

  assert.deepEqual(
    getDateTimeForTimeZone("America/New_York", instant),
    { date: "2026-03-08", time: "03:30" }
  );
});

test("reminder clock falls back to the default time zone for invalid account settings", () => {
  const instant = new Date("2026-12-26T00:30:00.000Z");

  assert.deepEqual(
    getDateTimeForTimeZone("Not/A_Time_Zone", instant),
    getDateTimeForTimeZone("Asia/Kolkata", instant)
  );
});
