const test = require("node:test");
const assert = require("node:assert/strict");
const { dedupeByLink } = require("../utils/pulseFeedUtils");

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
