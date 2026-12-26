const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_LEASE_MS,
  MAX_RETRY_LEASE_MS,
  getRetryLeaseMs,
} = require("../utils/notificationDelivery");

test("retry leases double after each failed attempt", () => {
  assert.equal(getRetryLeaseMs(1), DEFAULT_LEASE_MS);
  assert.equal(getRetryLeaseMs(2), DEFAULT_LEASE_MS * 2);
  assert.equal(getRetryLeaseMs(3), DEFAULT_LEASE_MS * 4);
  assert.equal(getRetryLeaseMs(4), DEFAULT_LEASE_MS * 8);
});

test("retry lease is capped at thirty minutes", () => {
  assert.equal(getRetryLeaseMs(20), MAX_RETRY_LEASE_MS);
});

test("invalid or missing attempt counts safely use the initial lease", () => {
  assert.equal(getRetryLeaseMs(undefined), DEFAULT_LEASE_MS);
  assert.equal(getRetryLeaseMs(0), DEFAULT_LEASE_MS);
  assert.equal(getRetryLeaseMs(-4), DEFAULT_LEASE_MS);
});

test("custom base lease is respected while retaining the global cap", () => {
  assert.equal(getRetryLeaseMs(2, 30_000), 60_000);
  assert.equal(getRetryLeaseMs(20, 30 * 60 * 1000), MAX_RETRY_LEASE_MS);
});
