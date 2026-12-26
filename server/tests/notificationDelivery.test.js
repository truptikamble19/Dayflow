const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createNotificationSender,
  DEFAULT_LEASE_MS,
  getRetryLeaseMs,
} = require("../utils/notificationDelivery");

function createFakeLog(initialRecord = null) {
  let record = initialRecord ? { ...initialRecord } : null;
  let nextId = 1;

  return {
    get record() {
      return record;
    },

    async create(document) {
      if (record) {
        const error = new Error("Duplicate deduplication key");
        error.code = 11000;
        throw error;
      }

      record = { ...document, _id: `notification-${nextId++}` };
      return { ...record };
    },

    async findOne(filter) {
      if (
        !record ||
        record.dedupeKey !== filter.dedupeKey ||
        record.status !== filter.status ||
        !(record.lockedUntil <= filter.lockedUntil.$lte)
      ) {
        return null;
      }
      return { ...record };
    },

    async findOneAndUpdate(filter, update) {
      const attemptMatches = filter.$or?.some((condition) =>
        condition.attemptCount?.$exists === false
          ? record && record.attemptCount === undefined
          : record && record.attemptCount === condition.attemptCount
      );
      if (
        !record ||
        record._id !== filter._id ||
        record.status !== filter.status ||
        record.lockedUntil.getTime() !== filter.lockedUntil.getTime() ||
        !attemptMatches
      ) {
        return null;
      }

      Object.assign(record, update.$set);
      return { ...record };
    },

    async updateOne(filter, update) {
      const matches = Boolean(
        record &&
        record._id === filter._id &&
        record.status === filter.status &&
        (!filter.lockedUntil ||
          record.lockedUntil.getTime() === filter.lockedUntil.getTime())
      );
      if (matches) Object.assign(record, update.$set);
      return { acknowledged: true, matchedCount: matches ? 1 : 0 };
    },

    async deleteOne(filter) {
      if (
        record &&
        record._id === filter._id &&
        record.status === filter.status &&
        (!filter.lockedUntil ||
          record.lockedUntil.getTime() === filter.lockedUntil.getTime())
      ) {
        record = null;
      }
      return { deletedCount: record ? 0 : 1 };
    },
  };
}

function reminder() {
  return {
    userId: "user-1",
    dedupeKey: "task-scheduled:task-1:2026-12-25:09:00",
    type: "scheduled-task",
    title: "Task Reminder",
    body: "It's time to work.",
  };
}

test("successful delivery marks the reservation sent and prevents duplicates", async () => {
  const NotificationLog = createFakeLog();
  let deliveries = 0;
  const sendOnce = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => {
      deliveries++;
      return { sent: 1, failed: 0 };
    },
  });

  await sendOnce(reminder());
  await sendOnce(reminder());

  assert.equal(deliveries, 1);
  assert.equal(NotificationLog.record.status, "sent");
  assert.ok(NotificationLog.record.sentAt instanceof Date);
  assert.equal(NotificationLog.record.lockedUntil, null);
});

test("an expired processing lease is reclaimed and delivered after an interruption", async () => {
  const now = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog({
    _id: "interrupted-reservation",
    ...reminder(),
    status: "processing",
    lockedUntil: new Date(now.getTime() - 1000),
    sentAt: null,
  });
  let deliveries = 0;

  const sendOnce = createNotificationSender({
    NotificationLog,
    now: () => now,
    sendPushNotification: async () => {
      deliveries++;
      return { sent: 1, failed: 0 };
    },
  });

  await sendOnce(reminder());

  assert.equal(deliveries, 1);
  assert.equal(NotificationLog.record.status, "sent");
  assert.equal(NotificationLog.record.sentAt, now);
});

test("an active processing lease is not taken over by another scheduler pass", async () => {
  const now = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog({
    _id: "active-reservation",
    ...reminder(),
    status: "processing",
    lockedUntil: new Date(now.getTime() + DEFAULT_LEASE_MS),
    sentAt: null,
  });
  let deliveries = 0;

  const sendOnce = createNotificationSender({
    NotificationLog,
    now: () => now,
    sendPushNotification: async () => {
      deliveries++;
      return { sent: 1, failed: 0 };
    },
  });

  await sendOnce(reminder());

  assert.equal(deliveries, 0);
  assert.equal(NotificationLog.record.status, "processing");
});

test("a reminder with no successful push delivery keeps a lease for a later retry", async () => {
  const NotificationLog = createFakeLog();
  const sendOnce = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => ({ sent: 0, failed: 0 }),
  });

  await sendOnce(reminder());

  assert.equal(NotificationLog.record.status, "processing");
  assert.ok(NotificationLog.record.lockedUntil instanceof Date);
});

test("a push delivery error keeps a lease for a later retry", async () => {
  const NotificationLog = createFakeLog();
  const sendOnce = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => {
      throw new Error("temporary push failure");
    },
  });

  await sendOnce(reminder());

  assert.equal(NotificationLog.record.status, "processing");
  assert.ok(NotificationLog.record.lockedUntil instanceof Date);
});

test("a failed delivery is retried only after its lease expires", async () => {
  let currentTime = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog();
  let deliveries = 0;
  const sendOnce = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: async () => {
      deliveries++;
      return deliveries === 1
        ? { sent: 0, failed: 0 }
        : { sent: 1, failed: 0 };
    },
  });

  await sendOnce(reminder());
  assert.equal(deliveries, 1);
  assert.equal(NotificationLog.record.status, "processing");

  await sendOnce(reminder());
  assert.equal(deliveries, 1, "active lease should suppress rapid retries");

  currentTime = new Date(NotificationLog.record.lockedUntil.getTime() + 1);
  await sendOnce(reminder());
  assert.equal(deliveries, 2);
  assert.equal(NotificationLog.record.status, "sent");
});

test("a partial delivery remains retryable and reuses the stable notification tag", async () => {
  let currentTime = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog();
  const payloads = [];
  let deliveries = 0;
  const sendOnce = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: async (_userId, payload) => {
      payloads.push(payload);
      deliveries++;
      return deliveries === 1
        ? { sent: 1, failed: 1 }
        : { sent: 2, failed: 0 };
    },
  });

  await sendOnce(reminder());
  assert.equal(NotificationLog.record.status, "processing");
  assert.equal(payloads[0].tag, reminder().dedupeKey);

  await sendOnce(reminder());
  assert.equal(deliveries, 1, "partial delivery should respect the retry lease");

  currentTime = new Date(NotificationLog.record.lockedUntil.getTime() + 1);
  await sendOnce(reminder());

  assert.equal(deliveries, 2);
  assert.equal(payloads[1].tag, payloads[0].tag);
  assert.equal(NotificationLog.record.status, "sent");
});

test("a status-write failure keeps the active lease instead of immediately releasing it", async () => {
  const NotificationLog = createFakeLog();
  const originalUpdateOne = NotificationLog.updateOne;
  NotificationLog.updateOne = async () => {
    throw new Error("temporary database write failure");
  };
  let deliveries = 0;
  const now = new Date("2026-12-25T10:00:00.000Z");
  const sendOnce = createNotificationSender({
    NotificationLog,
    now: () => now,
    sendPushNotification: async () => {
      deliveries++;
      return { sent: 1, failed: 0 };
    },
  });

  await sendOnce(reminder());

  assert.equal(NotificationLog.record.status, "processing");
  assert.equal(NotificationLog.record.lockedUntil.getTime(), now.getTime() + DEFAULT_LEASE_MS);

  NotificationLog.updateOne = originalUpdateOne;
  await sendOnce(reminder());

  assert.equal(deliveries, 1);
  assert.equal(NotificationLog.record.status, "processing");
});

test("an expired sender cannot release a lease reclaimed by a newer sender", async () => {
  let currentTime = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog();
  let rejectFirstDelivery;
  let resolveSecondDelivery;
  let secondDeliveryStarted;
  const secondStarted = new Promise((resolve) => {
    secondDeliveryStarted = resolve;
  });

  const firstSender = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: () =>
      new Promise((resolve, reject) => {
        rejectFirstDelivery = reject;
      }),
  });

  const firstAttempt = firstSender(reminder());
  await Promise.resolve();

  const firstLease = new Date(currentTime.getTime() + DEFAULT_LEASE_MS);
  currentTime = new Date(firstLease.getTime() + 1);

  const secondSender = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: () => {
      secondDeliveryStarted();
      return new Promise((resolve) => {
        resolveSecondDelivery = resolve;
      });
    },
  });

  const secondAttempt = secondSender(reminder());
  await secondStarted;

  const secondLease = new Date(currentTime.getTime() + getRetryLeaseMs(2));
  assert.equal(NotificationLog.record.lockedUntil.getTime(), secondLease.getTime());

  rejectFirstDelivery(new Error("late failure from expired sender"));
  await firstAttempt;

  assert.ok(NotificationLog.record);
  assert.equal(NotificationLog.record.status, "processing");
  assert.equal(NotificationLog.record.lockedUntil.getTime(), secondLease.getTime());

  // Finish the competing delivery so its heartbeat timer is cleaned up.
  resolveSecondDelivery({ sent: 1, failed: 0 });
  await secondAttempt;
  assert.equal(NotificationLog.record.status, "sent");
});

test("a push error does not reject the reminder check and retains its retry lease", async () => {
  const NotificationLog = createFakeLog();
  const sendOnce = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => {
      throw new Error("temporary push provider failure");
    },
  });

  await assert.doesNotReject(sendOnce(reminder()));
  assert.equal(NotificationLog.record.status, "processing");
  assert.ok(NotificationLog.record.lockedUntil instanceof Date);
});

test("zero delivery does not reject the reminder check and retains its retry lease", async () => {
  const NotificationLog = createFakeLog();
  const sendOnce = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => ({ sent: 0, failed: 0 }),
  });

  await assert.doesNotReject(sendOnce(reminder()));
  assert.equal(NotificationLog.record.status, "processing");
  assert.ok(NotificationLog.record.lockedUntil instanceof Date);
});

test("an expired sender cannot mark a reclaimed lease sent after a late success", async () => {
  let currentTime = new Date("2026-12-25T10:00:00.000Z");
  const NotificationLog = createFakeLog();
  let resolveFirstDelivery;
  let resolveSecondDelivery;
  let secondDeliveryStarted;
  const secondStarted = new Promise((resolve) => {
    secondDeliveryStarted = resolve;
  });

  const firstSender = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: () =>
      new Promise((resolve) => {
        resolveFirstDelivery = resolve;
      }),
  });

  const firstAttempt = firstSender(reminder());
  await Promise.resolve();

  const firstLease = new Date(currentTime.getTime() + DEFAULT_LEASE_MS);
  currentTime = new Date(firstLease.getTime() + 1);

  const secondSender = createNotificationSender({
    NotificationLog,
    now: () => currentTime,
    sendPushNotification: () => {
      secondDeliveryStarted();
      return new Promise((resolve) => {
        resolveSecondDelivery = resolve;
      });
    },
  });

  const secondAttempt = secondSender(reminder());
  await secondStarted;

  const reclaimedLease = NotificationLog.record.lockedUntil;
  resolveFirstDelivery({ sent: 1, failed: 0 });
  await firstAttempt;

  assert.equal(NotificationLog.record.status, "processing");
  assert.equal(
    NotificationLog.record.lockedUntil.getTime(),
    reclaimedLease.getTime(),
    "the expired sender must not complete the newer sender's reservation"
  );

  resolveSecondDelivery({ sent: 1, failed: 0 });
  await secondAttempt;
  assert.equal(NotificationLog.record.status, "sent");
});


test("an in-flight delivery renews its lease and blocks a competing scheduler pass", async () => {
  const NotificationLog = createFakeLog();
  let resolveDelivery;
  const sendOnce = createNotificationSender({
    NotificationLog,
    leaseMs: 300,
    heartbeatIntervalMs: 30,
    sendPushNotification: () => new Promise((resolve) => {
      resolveDelivery = resolve;
    }),
  });

  const firstAttempt = sendOnce(reminder());
  await new Promise((resolve) => setTimeout(resolve, 100));
  const renewedLease = NotificationLog.record.lockedUntil;
  assert.ok(renewedLease.getTime() > Date.now() + 150,
    "heartbeat should move the lease beyond its original expiry");

  let competingDeliveries = 0;
  const competingSender = createNotificationSender({
    NotificationLog,
    sendPushNotification: async () => {
      competingDeliveries++;
      return { sent: 1, failed: 0 };
    },
  });
  await competingSender(reminder());
  assert.equal(competingDeliveries, 0,
    "a second scheduler pass must not take over the renewed reservation");

  resolveDelivery({ sent: 1, failed: 0 });
  await firstAttempt;
  assert.equal(NotificationLog.record.status, "sent");
  assert.equal(NotificationLog.record.lockedUntil, null);
});


test("a sender that loses lease ownership during heartbeat cannot complete the reservation", async () => {
  const NotificationLog = createFakeLog();
  let resolveDelivery;
  let heartbeatAttempted;
  const heartbeatSeen = new Promise((resolve) => {
    heartbeatAttempted = resolve;
  });
  const originalUpdateOne = NotificationLog.updateOne;
  let updateCalls = 0;
  NotificationLog.updateOne = async (filter, update) => {
    updateCalls++;
    if (updateCalls === 1) {
      // Simulate another scheduler taking ownership before this heartbeat.
      NotificationLog.record.lockedUntil = new Date(Date.now() + 60_000);
      heartbeatAttempted();
      return { acknowledged: true, matchedCount: 0 };
    }
    return originalUpdateOne(filter, update);
  };

  const sendOnce = createNotificationSender({
    NotificationLog,
    leaseMs: 30,
    heartbeatIntervalMs: 5,
    sendPushNotification: () => new Promise((resolve) => {
      resolveDelivery = resolve;
    }),
  });

  const attempt = sendOnce(reminder());
  await heartbeatSeen;
  resolveDelivery({ sent: 1, failed: 0 });
  await attempt;

  assert.equal(updateCalls, 1,
    "a sender that lost its lease must not attempt to mark the reservation sent");
  assert.equal(NotificationLog.record.status, "processing");
});


test("a transient heartbeat database error is retried before delivery completes", async () => {
  const NotificationLog = createFakeLog();
  const originalUpdateOne = NotificationLog.updateOne;
  let updateCalls = 0;
  let resolveDelivery;
  let heartbeatRecovered;
  const recovered = new Promise((resolve) => {
    heartbeatRecovered = resolve;
  });

  NotificationLog.updateOne = async (filter, update) => {
    updateCalls++;
    if (updateCalls === 1) {
      throw new Error("temporary heartbeat database failure");
    }

    const result = await originalUpdateOne(filter, update);
    if (result.matchedCount === 1) heartbeatRecovered();
    return result;
  };

  const sendOnce = createNotificationSender({
    NotificationLog,
    leaseMs: 300,
    heartbeatIntervalMs: 10,
    sendPushNotification: () => new Promise((resolve) => {
      resolveDelivery = resolve;
    }),
  });

  const attempt = sendOnce(reminder());
  await recovered;
  resolveDelivery({ sent: 1, failed: 0 });
  await attempt;

  assert.ok(updateCalls >= 2, "heartbeat should retry after a transient database error");
  assert.equal(NotificationLog.record.status, "sent");
  assert.equal(NotificationLog.record.lockedUntil, null);
});
