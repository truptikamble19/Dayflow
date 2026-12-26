const test = require("node:test");
const assert = require("node:assert/strict");
const isValidDateString = require("../utils/dateValidation");

test("date validation accepts real ISO calendar dates including leap days", () => {
  assert.equal(isValidDateString("2024-02-29"), true);
  assert.equal(isValidDateString("2026-12-26"), true);
});

test("date validation rejects impossible dates and non-ISO formats", () => {
  for (const value of [
    "2026-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "12/26/2026",
    "",
    null,
  ]) {
    assert.equal(isValidDateString(value), false, String(value));
  }
});
