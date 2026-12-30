const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEnvironment } = require("../utils/validateEnvironment");

test("requires the database URI and JWT signing secret", () => {
  assert.throws(
    () => validateEnvironment({}),
    /MONGODB_URI must be configured\. JWT_SECRET must be configured\./
  );
  assert.equal(
    validateEnvironment({ MONGODB_URI: "mongodb://localhost/dayflow", JWT_SECRET: "local-secret" }),
    true
  );
});

test("requires a strong JWT secret and HTTPS frontend origin in production", () => {
  assert.throws(
    () => validateEnvironment({
      NODE_ENV: "production",
      MONGODB_URI: "mongodb+srv://example.invalid/dayflow",
      JWT_SECRET: "short",
      CLIENT_ORIGIN: "http://dayflow.example.com"
    }),
    /JWT_SECRET must contain at least 32 characters.*CLIENT_ORIGIN/
  );
});

test("accepts valid production origins and a sufficiently long JWT secret", () => {
  assert.equal(
    validateEnvironment({
      NODE_ENV: "production",
      MONGODB_URI: "mongodb+srv://example.invalid/dayflow",
      JWT_SECRET: "a".repeat(48),
      CLIENT_ORIGIN: "https://dayflow.example.com,https://www.dayflow.example.com"
    }),
    true
  );
});

test("rejects malformed or non-HTTPS production origins", () => {
  for (const origin of [
    "http://dayflow.example.com",
    "https://dayflow.example.com/path",
    "not a URL"
  ]) {
    assert.throws(
      () => validateEnvironment({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb+srv://example.invalid/dayflow",
        JWT_SECRET: "a".repeat(48),
        CLIENT_ORIGIN: origin
      }),
      /CLIENT_ORIGIN/
    );
  }
});

test("requires the three VAPID settings to be configured together", () => {
  assert.throws(
    () => validateEnvironment({
      MONGODB_URI: "mongodb://localhost/dayflow",
      JWT_SECRET: "local-secret",
      VAPID_PUBLIC_KEY: "public"
    }),
    /VAPID_SUBJECT, VAPID_PUBLIC_KEY, and VAPID_PRIVATE_KEY must be configured together/
  );
});

test("allows Web Push to remain fully disabled", () => {
  assert.equal(
    validateEnvironment({
      MONGODB_URI: "mongodb://localhost/dayflow",
      JWT_SECRET: "local-secret",
      VAPID_SUBJECT: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: ""
    }),
    true
  );
});
