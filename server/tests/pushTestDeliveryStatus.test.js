const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const { createPushRouter } = require("../routes/push");

const JWT_SECRET = "push-test-delivery-status-secret";
const USER_ID = "507f1f77bcf86cd799439011";

async function withPushTestServer(sendPushNotification, run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.use(express.json());
  app.use("/api/push", createPushRouter({ sendPushNotification }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${address.port}/api/push/test`, token);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });

    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

test("push test reports when the account has no browser subscriptions", async () => {
  let requestedUserId;
  await withPushTestServer(async (userId) => {
    requestedUserId = userId;
    return { sent: 0, failed: 0 };
  }, async (url, token) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();

    assert.equal(response.status, 409);
    assert.equal(data.success, false);
    assert.match(data.message, /No browser subscriptions found/);
    assert.deepEqual(data.result, { sent: 0, failed: 0 });
  });
  assert.equal(requestedUserId, USER_ID);
});

test("push test reports delivery failure when every subscription fails", async () => {
  await withPushTestServer(async () => ({ sent: 0, failed: 2 }), async (url, token) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();

    assert.equal(response.status, 502);
    assert.equal(data.success, false);
    assert.match(data.message, /could be delivered/);
    assert.deepEqual(data.result, { sent: 0, failed: 2 });
  });
});

test("push test reports partial delivery without claiming every device succeeded", async () => {
  await withPushTestServer(async () => ({ sent: 1, failed: 1 }), async (url, token) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.success, true);
    assert.match(data.message, /some of your devices/);
    assert.deepEqual(data.result, { sent: 1, failed: 1 });
  });
});
