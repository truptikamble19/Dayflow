const test = require("node:test");
const assert = require("node:assert/strict");
const { createGracefulShutdown } = require("../utils/gracefulShutdown");

test("graceful shutdown closes HTTP, stops reminders, disconnects MongoDB, then exits", async () => {
  const events = [];
  const server = {
    listening: true,
    close(callback) {
      events.push("http");
      this.listening = false;
      setImmediate(() => callback());
    },
  };
  const shutdown = createGracefulShutdown({
    getServer: () => server,
    stopReminderScheduler: async () => { events.push("scheduler"); },
    disconnectDatabase: async () => { events.push("database"); },
    logger: { log: () => {}, error: () => {} },
    exit: (code) => events.push(`exit:${code}`),
  });

  const first = shutdown("SIGTERM");
  const second = shutdown("SIGINT");
  assert.equal(first, second, "repeated signals share one shutdown operation");
  await first;

  assert.deepEqual(events, ["http", "scheduler", "database", "exit:0"]);
});

test("graceful shutdown still releases later resources after a cleanup failure", async () => {
  const events = [];
  const errors = [];
  const shutdown = createGracefulShutdown({
    getServer: () => null,
    stopReminderScheduler: async () => {
      events.push("scheduler");
      throw new Error("scheduler failed");
    },
    disconnectDatabase: async () => { events.push("database"); },
    logger: { log: () => {}, error: (...args) => errors.push(args) },
    exit: (code) => events.push(`exit:${code}`),
  });

  await shutdown("SIGTERM");

  assert.deepEqual(events, ["scheduler", "database", "exit:1"]);
  assert.equal(errors.length, 1);
});
