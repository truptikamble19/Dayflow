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

test("notification log timestamps support TTL expiration", () => {
  const sentAtPath = NotificationLog.schema.path("sentAt");

  assert.equal(sentAtPath.instance, "Date");
  assert.equal(typeof sentAtPath.defaultValue, "function");
});
