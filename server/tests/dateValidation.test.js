const test = require("node:test");
const assert = require("node:assert/strict");
const isValidDateString = require("../utils/dateValidation");
const isValidTimeString = require("../utils/timeValidation");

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


test("time validation accepts valid 24-hour clock values", () => {
  for (const value of ["00:00", "07:05", "12:30", "23:59"]) {
    assert.equal(isValidTimeString(value), true, value);
  }
});

test("time validation rejects malformed and out-of-range values", () => {
  for (const value of ["9:00", "24:00", "12:60", "7 PM", "07:5", null, 700]) {
    assert.equal(isValidTimeString(value), false, String(value));
  }
});
