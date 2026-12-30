const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const cors = require("cors");

const corsErrorHandler = require("../middleware/corsErrorHandler");

async function withServer(run) {
  const app = express();
  const allowedOrigins = new Set(["https://dayflow.example"]);

  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      const error = new Error("CORS origin denied.");
      error.code = "CORS_ORIGIN_DENIED";
      return callback(error);
    }
  }));

  app.get("/api/example", (req, res) => {
    res.json({ success: true });
  });
  app.use(corsErrorHandler);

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

test("returns a JSON 403 response when the CORS policy rejects an origin", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/example`, {
      headers: { Origin: "https://untrusted.example" }
    });

    assert.equal(response.status, 403);
    assert.match(response.headers.get("content-type"), /application\\/json/);
    assert.deepEqual(await response.json(), {
      success: false,
      message: "This request origin is not allowed."
    });
  });
});

test("allows requests without an Origin header", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/example`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
  });
});

test("allows configured origins and returns the matching CORS header", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/example`, {
      headers: { Origin: "https://dayflow.example" }
    });

    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      "https://dayflow.example"
    );
  });
});

test("forwards unrelated errors to the next error handler", () => {
  const error = new Error("database unavailable");
  let forwardedError;

  corsErrorHandler(error, {}, {}, (nextError) => {
    forwardedError = nextError;
  });

  assert.equal(forwardedError, error);
});
