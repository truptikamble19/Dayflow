const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createPushNotificationSender,
} = require("../utils/sendPushNotification");

const subscriptions = [
  {
    _id: "stale-device",
    endpoint: "https://push.example/stale",
    keys: { p256dh: "key-1", auth: "auth-1" },
  },
  {
    _id: "working-device",
    endpoint: "https://push.example/working",
    keys: { p256dh: "key-2", auth: "auth-2" },
  },
];

test("stale subscription cleanup failure does not stop delivery to other devices", async () => {
  const deliveredEndpoints = [];
  const deletedIds = [];
  const sender = createPushNotificationSender({
    isConfigured: () => true,
    subscriptionStore: {
      find: async () => subscriptions,
      deleteOne: async ({ _id }) => {
        deletedIds.push(_id);
        throw new Error("temporary database cleanup failure");
      },
    },
    pushClient: {
      sendNotification: async (subscription) => {
        if (subscription.endpoint.endsWith("/stale")) {
          const error = new Error("subscription expired");
          error.statusCode = 410;
          throw error;
        }

        deliveredEndpoints.push(subscription.endpoint);
      },
    },
  });

  const result = await sender("user-1", {
    title: "Reminder",
    body: "Time to work",
  });

  assert.deepEqual(deletedIds, ["stale-device"]);
  assert.deepEqual(deliveredEndpoints, ["https://push.example/working"]);
  assert.deepEqual(result, { sent: 1, failed: 1 });
});

test("push sender includes a stable notification tag when provided", async () => {
  const payloads = [];
  const sender = createPushNotificationSender({
    isConfigured: () => true,
    subscriptionStore: {
      find: async () => [subscriptions[1]],
      deleteOne: async () => {},
    },
    pushClient: {
      sendNotification: async (_subscription, payload) => {
        payloads.push(JSON.parse(payload));
      },
    },
  });

  await sender("user-1", {
    title: "Reminder",
    body: "Time to work",
    tag: "task-scheduled:task-1:2026-12-25:09:00",
  });

  assert.equal(payloads[0].tag, "task-scheduled:task-1:2026-12-25:09:00");
});

test("push sender reports an empty result when a user has no subscriptions", async () => {
  const sender = createPushNotificationSender({
    isConfigured: () => true,
    subscriptionStore: {
      find: async () => [],
      deleteOne: async () => {},
    },
    pushClient: {
      sendNotification: async () => {
        assert.fail("No delivery should be attempted");
      },
    },
  });

  assert.deepEqual(await sender("user-1", {}), { sent: 0, failed: 0 });
});

test("push sender refuses to run without VAPID configuration", async () => {
  const sender = createPushNotificationSender({
    isConfigured: () => false,
    subscriptionStore: {
      find: async () => [],
      deleteOne: async () => {},
    },
    pushClient: {
      sendNotification: async () => {},
    },
  });

  await assert.rejects(
    sender("user-1", {}),
    /Web Push is not configured/
  );
});

 
test("a stalled device times out and does not block delivery to later devices", async () => {
  const deliveredEndpoints = [];
  const sender = createPushNotificationSender({
    isConfigured: () => true,
    deliveryTimeoutMs: 5,
    subscriptionStore: {
      find: async () => subscriptions,
      deleteOne: async () => {},
    },
    pushClient: {
      sendNotification: async (subscription) => {
        if (subscription.endpoint.endsWith("/stale")) {
          return new Promise(() => {});
        }
        deliveredEndpoints.push(subscription.endpoint);
      },
    },
  });

  const result = await sender("user-1", {
    title: "Reminder",
    body: "Time to work",
  });

  assert.deepEqual(deliveredEndpoints, ["https://push.example/working"]);
  assert.deepEqual(result, { sent: 1, failed: 1 });
});
