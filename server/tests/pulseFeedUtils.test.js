const test = require("node:test");
const assert = require("node:assert/strict");
const {
  dedupeByLink,
  buildPulseSearchQuery,
  getGoogleNewsLocale,
  createConcurrencyLimiter,
  getPulseRetryAfterMs,
  getPulseRetryDelay,
  getEmptyFeedCategories
} = require("../utils/pulseFeedUtils");

test("keeps the first item for each unique article link", () => {
  const items = [
    { title: "Original title", link: "https://example.org/article" },
    { title: "Duplicate title", link: "https://example.org/article" },
    { title: "Another article", link: "https://example.org/another" }
  ];

  assert.deepEqual(dedupeByLink(items), [items[0], items[2]]);
});

test("drops entries without a usable link and handles an empty feed", () => {
  assert.deepEqual(
    dedupeByLink([
      { title: "No link" },
      null,
      { title: "Blank link", link: "" },
      { title: "Valid", link: "https://example.org/valid" }
    ]),
    [{ title: "Valid", link: "https://example.org/valid" }]
  );
  assert.deepEqual(dedupeByLink(), []);
});

test("uses OR groups for stream and specialization to avoid over-restricting Pulse searches", () => {
  const query = buildPulseSearchQuery({
    categoryTopic: "(internship OR scholarship OR fellowship)",
    streamTopic: "engineering OR technology OR software",
    specialization: "Computer Science Engineering",
    region: "India"
  });

  assert.equal(query, '(internship OR scholarship OR fellowship) (engineering OR technology OR software OR "Computer Science Engineering") India');
});

test("keeps a valid category and region query when specialization is blank", () => {
  const query = buildPulseSearchQuery({
    categoryTopic: "(research OR innovation)",
    streamTopic: "science OR laboratory",
    specialization: "  ",
    region: "Global"
  });

  assert.equal(query, "(research OR innovation) (science OR laboratory) Global");
});

test("limits simultaneous upstream requests and continues queued work", async () => {
  const runWithLimit = createConcurrencyLimiter(2);
  let active = 0;
  let peakActive = 0;

  const task = () => runWithLimit(async () => {
    active += 1;
    peakActive = Math.max(peakActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
  });

  await Promise.all([task(), task(), task(), task(), task()]);
  assert.equal(peakActive, 2);
  assert.equal(active, 0);
});


test("reports empty successful feeds by their original category while excluding failures", () => {
  const feedResults = [
    { items: [], error: null },
    { items: [], error: { category: "Research & Innovation", status: 503 } },
    { items: [{ title: "One result" }], error: null },
    { items: [], error: null }
  ];
  const categories = [
    "Student Opportunities",
    "Research & Innovation",
    "Industry News",
    "Education Updates"
  ];

  assert.deepEqual(getEmptyFeedCategories(categories, feedResults), [
    "Student Opportunities",
    "Education Updates"
  ]);
});

test("does not report a failed category as an empty successful feed", () => {
  assert.deepEqual(
    getEmptyFeedCategories(
      ["Student Opportunities"],
      [{ items: [], error: { category: "Student Opportunities", status: 503 } }]
    ),
    []
  );
});

test("uses the upstream Retry-After delay when it is within the retry budget", () => {
  assert.equal(getPulseRetryDelay("2", 0, 0), 2000);
  assert.equal(getPulseRetryDelay(new Date(3000).toUTCString(), 0, 0), 3000);
});

test("does not retry before a long upstream Retry-After instruction", () => {
  assert.equal(getPulseRetryDelay("60", 0, 0), null);
});

test("uses bounded backoff when Retry-After is missing or invalid", () => {
  assert.equal(getPulseRetryDelay(null, 0, 0), 500);
  assert.equal(getPulseRetryDelay(null, 1, 0), 1000);
  assert.equal(getPulseRetryDelay("not-a-date", 1, 0), 1000);
});


test("parses long Retry-After values for cache cooldowns", () => {
  assert.equal(getPulseRetryAfterMs("120", 0), 120000);
  assert.equal(getPulseRetryAfterMs(new Date(3000).toUTCString(), 0), 3000);
  assert.equal(getPulseRetryAfterMs("not-a-date", 0), null);
});

test("selects the Google News edition that matches the preferred region", () => {
  assert.deepEqual(getGoogleNewsLocale("India"), {
    hl: "en-IN",
    gl: "IN",
    ceid: "IN:en"
  });
  assert.deepEqual(getGoogleNewsLocale("United States"), {
    hl: "en-US",
    gl: "US",
    ceid: "US:en"
  });
  assert.deepEqual(getGoogleNewsLocale("London, United Kingdom"), {
    hl: "en-GB",
    gl: "GB",
    ceid: "GB:en"
  });
  assert.deepEqual(getGoogleNewsLocale("Toronto, Canada"), {
    hl: "en-CA",
    gl: "CA",
    ceid: "CA:en"
  });
  assert.deepEqual(getGoogleNewsLocale("Global"), {
    hl: "en-US",
    gl: "US",
    ceid: "US:en"
  });
  assert.deepEqual(getGoogleNewsLocale("Tokyo, Japan"), {
    hl: "en-US",
    gl: "JP",
    ceid: "JP:en"
  });
  assert.deepEqual(getGoogleNewsLocale("New Zealand"), {
    hl: "en-NZ",
    gl: "NZ",
    ceid: "NZ:en"
  });
  assert.deepEqual(getGoogleNewsLocale("Dubai, United Arab Emirates"), {
    hl: "en-US",
    gl: "AE",
    ceid: "AE:en"
  });
});

test("uses a neutral global edition for an unrecognized preferred region", () => {
  assert.deepEqual(getGoogleNewsLocale("Somewhere"), {
    hl: "en-US",
    gl: "US",
    ceid: "US:en"
  });
});
