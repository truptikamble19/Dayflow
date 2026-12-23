const test = require("node:test");
const assert = require("node:assert/strict");
const { dedupeByLink, buildPulseSearchQuery, createConcurrencyLimiter } = require("../utils/pulseFeedUtils");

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

  assert.equal(query, '(internship OR scholarship OR fellowship) (engineering OR technology OR software OR "Computer Science Engineering") India when:3m');
});

test("keeps a valid category and region query when specialization is blank", () => {
  const query = buildPulseSearchQuery({
    categoryTopic: "(research OR innovation)",
    streamTopic: "science OR laboratory",
    specialization: "  ",
    region: "Global"
  });

  assert.equal(query, "(research OR innovation) (science OR laboratory) Global when:3m");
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


test("reports an empty successful category separately from a failed request", () => {
  const feedResults = [
    { items: [], error: null },
    { items: [], error: { category: "Research & Innovation", status: 503 } },
    { items: [{ title: "One result" }], error: null }
  ];
  const categories = ["Student Opportunities", "Research & Innovation", "Industry News"];
  const emptyCategories = feedResults
    .filter((result) => !result.error && result.items.length === 0)
    .map((result, index) => categories[index]);

  assert.deepEqual(emptyCategories, ["Student Opportunities"]);
});
