const test = require("node:test");
const assert = require("node:assert/strict");
const { getTrustedProxyHops, MAX_TRUSTED_PROXY_HOPS } = require("../utils/trustedProxyConfig");

test("trusted proxy hops default to zero when no proxy is configured", () => {
  assert.equal(getTrustedProxyHops(undefined), 0);
  assert.equal(getTrustedProxyHops(""), 0);
  assert.equal(getTrustedProxyHops("0"), 0);
});

test("trusted proxy hops accept bounded whole-number configuration", () => {
  assert.equal(getTrustedProxyHops("1"), 1);
  assert.equal(getTrustedProxyHops(String(MAX_TRUSTED_PROXY_HOPS)), MAX_TRUSTED_PROXY_HOPS);
});

test("trusted proxy hops reject malformed or excessive configuration", () => {
  for (const value of ["true", "false", "-1", "1.5", "1e2", "11", "999999999999999999999"]) {
    assert.throws(() => getTrustedProxyHops(value), /TRUST_PROXY_HOPS/);
  }
});
