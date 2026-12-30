const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const jsonErrorHandler = require("../middleware/jsonErrorHandler");

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.post("/api/example", (req, res) => {
    res.json({ success: true, body: req.body });
  });
  app.use(jsonErrorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("returns a consistent JSON 400 response for malformed JSON request bodies", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/example`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"title":'
    });

    assert.equal(response.status, 400);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await response.json(), {
      success: false,
      message: "Request body must contain valid JSON."
    });
  });
});

test("returns a consistent JSON 413 response for oversized JSON request bodies", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/example`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "x".repeat(110 * 1024) })
    });

    assert.equal(response.status, 413);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await response.json(), {
      success: false,
      message: "Request body is too large."
    });
  });
});

test("does not convert unrelated errors into request body errors", () => {
  const error = new Error("database unavailable");
  let forwardedError;

  jsonErrorHandler(error, {}, {}, (nextError) => {
    forwardedError = nextError;
  });

  assert.equal(forwardedError, error);
});
