const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { createHealthRouter } = require("../routes/health");

async function withHealthServer(getDatabaseState, run) {
  const app = express();
  app.use("/api/health", createHealthRouter({ getDatabaseState }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/health`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test("liveness succeeds independently of database readiness", async () => {
  await withHealthServer(() => 0, async (baseUrl) => {
    const response = await fetch(baseUrl);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "success",
      message: "Dayflow API is running!",
    });
  });
});

test("readiness returns 503 until MongoDB is connected", async () => {
  let databaseState = 0;
  await withHealthServer(() => databaseState, async (baseUrl) => {
    const unavailable = await fetch(`${baseUrl}/ready`);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), {
      status: "error",
      message: "Dayflow API is not ready.",
    });

    databaseState = 1;
    const ready = await fetch(`${baseUrl}/ready`);
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), {
      status: "success",
      message: "Dayflow API is ready.",
    });
  });
});
