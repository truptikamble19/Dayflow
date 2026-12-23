const test = require("node:test");
const assert = require("node:assert/strict");
const {
  extractApplicationDeadline,
  getEducationLevelMatch,
  getOpportunityMetadata
} = require("../utils/pulseOpportunityUtils");

test("extracts an explicit day-first application deadline", () => {
  assert.equal(
    extractApplicationDeadline("Applications close on 15 January 2027."),
    "2027-01-15"
  );
});

test("extracts an ISO deadline and rejects impossible dates", () => {
  assert.equal(extractApplicationDeadline("Apply by: 2027-02-28"), "2027-02-28");
  assert.equal(extractApplicationDeadline("Apply by 31 February 2027"), null);
});

test("does not invent a deadline when an article has no deadline marker", () => {
  assert.equal(extractApplicationDeadline("The internship begins in March 2027."), null);
});

test("marks an explicit open application as open", () => {
  const result = getOpportunityMetadata(
    { title: "Summer internship applications are open", description: "Apply now." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Open");
});

test("marks explicitly closed or expired opportunities as closed", () => {
  const closed = getOpportunityMetadata(
    { title: "Scholarship applications are closed", description: "" },
    "Undergraduate"
  );
  const expired = getOpportunityMetadata(
    { title: "Scholarship", description: "Apply by 01 January 2026." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(closed.applicationStatus, "Closed");
  assert.equal(expired.applicationStatus, "Closed");
});

test("keeps vague opportunity announcements unverified", () => {
  const result = getOpportunityMetadata(
    { title: "Research internship announced", description: "Details will follow." },
    "Undergraduate"
  );
  assert.equal(result.applicationStatus, "Check source");
});

test("only reports an education-level match when the article states a level", () => {
  assert.equal(getEducationLevelMatch("Open to undergraduate and postgraduate students", "Undergraduate"), "Potential match");
  assert.equal(getEducationLevelMatch("For doctoral candidates only", "Undergraduate"), "May not match");
  assert.equal(getEducationLevelMatch("Students may apply", "Undergraduate"), "Not specified");
});
