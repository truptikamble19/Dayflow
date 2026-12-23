const test = require("node:test");
const assert = require("node:assert/strict");
const { dedupeByLink, buildPulseSearchQuery } = require("../utils/pulseFeedUtils");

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
