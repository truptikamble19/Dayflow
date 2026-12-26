const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const PushSubscription = require("../models/PushSubscription");
const pushRoutes = require("../routes/push");

const JWT_SECRET = "push-subscription-validation-test-secret";
const USER_ID = "507f1f77bcf86cd799439011";

async function withPushServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;

  const app = express();
  app.use(express.json());
  app.use("/api/push", pushRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    const token = jwt.sign({ id: USER_ID }, JWT_SECRET);
    await run(`http://127.0.0.1:${address.port}/api/push`, token);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });

    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
}

async function postJson(url, token, body) {
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

test("push subscription endpoint rejects malformed subscription data", async () => {
  const originalFindOneAndUpdate = PushSubscription.findOneAndUpdate;
  let databaseCalls = 0;
  PushSubscription.findOneAndUpdate = async () => {
    databaseCalls += 1;
    throw new Error("Database write must not run for invalid subscription data");
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      const invalidBodies = [
        null,
        {},
        { endpoint: "http://push.example/subscription", keys: { p256dh: "key", auth: "auth" } },
        { endpoint: "not-a-url", keys: { p256dh: "key", auth: "auth" } },
        { endpoint: "https://push.example/subscription", keys: { p256dh: {}, auth: "auth" } },
        { endpoint: "https://push.example/subscription", keys: { p256dh: "key", auth: 42 } },
        { endpoint: "https://push.example/subscription", keys: { p256dh: "p".repeat(257), auth: "auth" } },
        { endpoint: "https://push.example/subscription", keys: { p256dh: "key", auth: "a".repeat(129) } },
        { endpoint: "https://push.example/subscription", keys: [] }
      ];

      for (const body of invalidBodies) {
        const response = await postJson(`${baseUrl}/subscribe`, token, body);
        assert.equal(response.status, 400);
      }

      assert.equal(databaseCalls, 0);
    });
  } finally {
    PushSubscription.findOneAndUpdate = originalFindOneAndUpdate;
  }
});

test("push subscription updates are scoped to the authenticated owner", async () => {
  const originalFindOneAndUpdate = PushSubscription.findOneAndUpdate;
  let capturedQuery;
  let capturedUpdate;

  PushSubscription.findOneAndUpdate = async (query, update) => {
    capturedQuery = query;
    capturedUpdate = update;
    return { _id: "subscription-id" };
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      const subscription = {
        endpoint: "https://push.example/subscription",
        keys: { p256dh: "browser-public-key", auth: "browser-auth-secret" }
      };
      const response = await postJson(`${baseUrl}/subscribe`, token, subscription);

      assert.equal(response.status, 200);
      assert.equal(capturedQuery.endpoint, subscription.endpoint);
      assert.equal(String(capturedQuery.userId), USER_ID);
      assert.equal(String(capturedUpdate.userId), USER_ID);
      assert.equal(capturedUpdate.endpoint, subscription.endpoint);
    });
  } finally {
    PushSubscription.findOneAndUpdate = originalFindOneAndUpdate;
  }
});

test("concurrent duplicate push registration for the same account is idempotent", async () => {
  const originalFindOneAndUpdate = PushSubscription.findOneAndUpdate;
  const originalFindOne = PushSubscription.findOne;
  let capturedLookup;

  PushSubscription.findOneAndUpdate = async () => {
    const error = new Error("duplicate endpoint");
    error.code = 11000;
    error.keyPattern = { endpoint: 1 };
    throw error;
  };
  PushSubscription.findOne = async (query, projection) => {
    capturedLookup = { query, projection };
    return { userId: USER_ID };
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      const response = await postJson(`${baseUrl}/subscribe`, token, {
        endpoint: "https://push.example/subscription",
        keys: { p256dh: "browser-public-key", auth: "browser-auth-secret" }
      });

      const data = await response.json();
      assert.equal(response.status, 200);
      assert.equal(data.success, true);
      assert.deepEqual(capturedLookup.query, {
        endpoint: "https://push.example/subscription"
      });
      assert.deepEqual(capturedLookup.projection, { userId: 1 });
    });
  } finally {
    PushSubscription.findOneAndUpdate = originalFindOneAndUpdate;
    PushSubscription.findOne = originalFindOne;
  }
});

test("push subscription endpoint reports a conflict instead of transferring ownership", async () => {
  const originalFindOneAndUpdate = PushSubscription.findOneAndUpdate;
  const originalFindOne = PushSubscription.findOne;
  PushSubscription.findOneAndUpdate = async () => {
    const error = new Error("duplicate endpoint");
    error.code = 11000;
    error.keyPattern = { endpoint: 1 };
    throw error;
  };
  PushSubscription.findOne = async () => ({
    userId: "507f191e810c19729de860ea"
  });

  try {
    await withPushServer(async (baseUrl, token) => {
      const response = await postJson(`${baseUrl}/subscribe`, token, {
        endpoint: "https://push.example/subscription",
        keys: { p256dh: "browser-public-key", auth: "browser-auth-secret" }
      });

      assert.equal(response.status, 409);
    });
  } finally {
    PushSubscription.findOneAndUpdate = originalFindOneAndUpdate;
    PushSubscription.findOne = originalFindOne;
  }
});


test("push unsubscribe removes only the authenticated user's browser endpoint", async () => {
  const originalDeleteOne = PushSubscription.deleteOne;
  let capturedQuery;

  PushSubscription.deleteOne = async (query) => {
    capturedQuery = query;
    return { deletedCount: 1 };
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      const endpoint = "https://push.example/subscription";
      const response = await fetch(`${baseUrl}/unsubscribe`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ endpoint })
      });
      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.success, true);
      assert.equal(data.removed, true);
      assert.deepEqual(capturedQuery, { endpoint, userId: USER_ID });
    });
  } finally {
    PushSubscription.deleteOne = originalDeleteOne;
  }
});

test("push unsubscribe rejects malformed endpoints without touching the database", async () => {
  const originalDeleteOne = PushSubscription.deleteOne;
  let databaseCalls = 0;

  PushSubscription.deleteOne = async () => {
    databaseCalls += 1;
    throw new Error("Database deletion must not run for invalid endpoints");
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      for (const body of [null, {}, { endpoint: "http://push.example/subscription" }, { endpoint: "not-a-url" }]) {
        const response = await fetch(`${baseUrl}/unsubscribe`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(body)
        });
        assert.equal(response.status, 400);
      }
      assert.equal(databaseCalls, 0);
    });
  } finally {
    PushSubscription.deleteOne = originalDeleteOne;
  }
});


test("push subscription conflict lookup failures return a controlled server error", async () => {
  const originalFindOneAndUpdate = PushSubscription.findOneAndUpdate;
  const originalFindOne = PushSubscription.findOne;

  PushSubscription.findOneAndUpdate = async () => {
    const error = new Error("duplicate endpoint");
    error.code = 11000;
    throw error;
  };
  PushSubscription.findOne = async () => {
    throw new Error("database unavailable");
  };

  try {
    await withPushServer(async (baseUrl, token) => {
      const response = await postJson(`${baseUrl}/subscribe`, token, {
        endpoint: "https://push.example/subscription",
        keys: { p256dh: "browser-public-key", auth: "browser-auth-secret" }
      });

      assert.equal(response.status, 500);
      assert.ok((response.headers.get("content-type") || "").includes("application/json"));
      assert.deepEqual(await response.json(), {
        message: "Unable to verify push subscription ownership."
      });
    });
  } finally {
    PushSubscription.findOneAndUpdate = originalFindOneAndUpdate;
    PushSubscription.findOne = originalFindOne;
  }
});
