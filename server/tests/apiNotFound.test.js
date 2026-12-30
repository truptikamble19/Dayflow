const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const apiNotFound = require("../middleware/apiNotFound");

async function withServer(run) {
  const app = express();
  app.get("/api/known", (req, res) => res.json({ success: true }));
  app.use("/api", apiNotFound);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test("unknown API routes return a JSON 404 response", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await response.json(), {
      success: false,
      message: "API route not found.",
    });
  });
});

test("known API routes continue to reach their handlers", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/known`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
  });
});
