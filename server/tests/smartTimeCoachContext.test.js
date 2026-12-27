const test = require("node:test");
const assert = require("node:assert/strict");

const buildSmartTimeCoachContext = require("../utils/smartTimeCoachContext");
const {
  MAX_SMART_COACH_TASKS,
  MAX_TASK_DESCRIPTION_LENGTH
} = buildSmartTimeCoachContext;

test("limits Smart Time Coach context to the nearest active tasks", () => {
  const tasks = Array.from({ length: MAX_SMART_COACH_TASKS + 10 }, (_, index) => ({
    title: `Task ${index + 1}`,
    description: "Useful task details",
    completed: false
  }));

  const result = buildSmartTimeCoachContext(tasks);

  assert.equal(result.length, MAX_SMART_COACH_TASKS);
  assert.equal(result[0].title, "Task 1");
  assert.equal(result.at(-1).title, `Task ${MAX_SMART_COACH_TASKS}`);
});

test("excludes completed tasks before applying the context limit", () => {
  const tasks = [
    { title: "Completed task", completed: true },
    ...Array.from({ length: MAX_SMART_COACH_TASKS }, (_, index) => ({
      title: `Active task ${index + 1}`,
      completed: false
    }))
  ];

  const result = buildSmartTimeCoachContext(tasks);

  assert.equal(result.length, MAX_SMART_COACH_TASKS);
  assert.equal(result[0].title, "Active task 1");
  assert.ok(result.every((task) => !task.title.startsWith("Completed")));
});

test("truncates long descriptions and includes only approved task fields", () => {
  const result = buildSmartTimeCoachContext([{
    title: "Prepare report",
    description: "D".repeat(MAX_TASK_DESCRIPTION_LENGTH + 100),
    category: "Work",
    dueDate: "2026-12-28",
    time: "09:00",
    priority: "High",
    estimatedDuration: 60,
    totalTimeSpentSeconds: 120,
    completed: false,
    user: "private-user-id",
    _id: "private-task-id",
    internalNotes: "must not be shared"
  }]);

  assert.equal(result[0].description.length, MAX_TASK_DESCRIPTION_LENGTH);
  assert.deepEqual(Object.keys(result[0]), [
    "title",
    "description",
    "category",
    "dueDate",
    "time",
    "priority",
    "estimatedDuration",
    "totalTimeSpentSeconds"
  ]);
  assert.equal("user" in result[0], false);
  assert.equal("internalNotes" in result[0], false);
});

test("returns an empty context for invalid input", () => {
  for (const value of [null, undefined, {}, "tasks"]) {
    assert.deepEqual(buildSmartTimeCoachContext(value), []);
  }
});
