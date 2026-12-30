const test = require("node:test");
const assert = require("node:assert/strict");

const NotificationLog = require("../models/NotificationLog");

const RETENTION_SECONDS = 90 * 24 * 60 * 60;

test("notification logs have a TTL index for 90-day retention", () => {
  const ttlIndex = NotificationLog.schema.indexes().find(
    ([keys, options]) =>
      keys.sentAt === 1 &&
      options.expireAfterSeconds === RETENTION_SECONDS
  );

  assert.ok(
    ttlIndex,
    "sentAt should have a MongoDB TTL index that expires logs after 90 days"
  );
});

test("expired processing leases have a TTL index", () => {
  const leaseIndex = NotificationLog.schema.indexes().find(
    ([keys, options]) =>
      keys.lockedUntil === 1 &&
      options.expireAfterSeconds === 0
  );

  assert.ok(
    leaseIndex,
    "lockedUntil should have a TTL index that removes abandoned reservations after lease expiry"
  );
});

test("notification sentAt remains empty until a delivery succeeds", () => {
  const sentAtPath = NotificationLog.schema.path("sentAt");

  assert.equal(sentAtPath.instance, "Date");
  assert.equal(sentAtPath.defaultValue, null);
});
