const test = require("node:test");
const assert = require("node:assert/strict");

test("selects the earliest upcoming scheduled task", async () => {
  const { getNextScheduledTask } = await import("../../src/utils/nextTask.js");
  const tasks = [
    { id: "later", title: "Study", dueDate: "2026-12-26", time: "18:00", completed: false },
    { id: "first", title: "Workout", dueDate: "2026-12-26", time: "15:00", completed: false },
    { id: "tomorrow", title: "Read", dueDate: "2026-12-27", time: "08:00", completed: false },
  ];

  assert.equal(
    getNextScheduledTask(tasks, "completed", new Date("2026-12-26T14:00:00")).id,
    "first"
  );
});

test("ignores the completed task, completed tasks, unscheduled tasks, and past tasks", async () => {
  const { getNextScheduledTask } = await import("../../src/utils/nextTask.js");
  const tasks = [
    { id: "just-completed", dueDate: "2026-12-26", time: "15:00", completed: false },
    { id: "done", dueDate: "2026-12-26", time: "15:10", completed: true },
    { id: "no-time", dueDate: "2026-12-26", time: "", completed: false },
    { id: "past", dueDate: "2026-12-26", time: "13:00", completed: false },
  ];

  assert.equal(
    getNextScheduledTask(tasks, "just-completed", new Date("2026-12-26T14:00:00")),
    null
  );
});

test("rejects impossible calendar dates and malformed times", async () => {
  const { getNextScheduledTask } = await import("../../src/utils/nextTask.js");
  const tasks = [
    { id: "february-31", dueDate: "2026-02-31", time: "15:00", completed: false },
    { id: "not-leap-day", dueDate: "2025-02-29", time: "15:00", completed: false },
    { id: "bad-hour", dueDate: "2026-12-27", time: "25:00", completed: false },
    { id: "bad-minute", dueDate: "2026-12-27", time: "15:60", completed: false },
  ];

  assert.equal(
    getNextScheduledTask(tasks, "completed", new Date("2026-01-01T00:00:00")),
    null
  );
});

test("accepts valid leap days and rejects invalid date formats", async () => {
  const { getNextScheduledTask } = await import("../../src/utils/nextTask.js");
  const tasks = [
    { id: "invalid-format", dueDate: "2026-2-03", time: "09:00", completed: false },
    { id: "leap-day", dueDate: "2028-02-29", time: "09:00", completed: false },
  ];

  assert.equal(
    getNextScheduledTask(tasks, "completed", new Date("2028-02-28T00:00:00")).id,
    "leap-day"
  );
});

test("returns null when there are no scheduled tasks", async () => {
  const { getNextScheduledTask } = await import("../../src/utils/nextTask.js");
  assert.equal(getNextScheduledTask([], "completed", new Date()), null);
});
