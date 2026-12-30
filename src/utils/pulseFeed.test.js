import test from "node:test";
import assert from "node:assert/strict";
import { filterPulseItems, getPulseFeedWarning } from "./pulseFeed.js";

test("filters Pulse items by category after removing duplicate article links", () => {
  const items = [
    { title: "First copy", link: "https://example.org/a", category: "Student Opportunities" },
    { title: "Duplicate copy", link: "https://example.org/a", category: "Industry News" },
    { title: "Different article", link: "https://example.org/b", category: "Industry News" }
  ];

  assert.deepEqual(
    filterPulseItems(items, "Industry News"),
    [items[2]]
  );
  assert.deepEqual(
    filterPulseItems(items),
    [items[0], items[2]]
  );
});

test("returns an empty list for malformed Pulse item collections", () => {
  assert.deepEqual(filterPulseItems(null), []);
  assert.deepEqual(filterPulseItems([{ title: "Missing link" }, null]), []);
});

test("describes stale, failed, and empty Pulse categories separately", () => {
  const warning = getPulseFeedWarning({
    staleCategories: ["Student Opportunities"],
    failedCategories: [
      { category: "Student Opportunities", status: 503 },
      { category: "Research & Innovation", status: 429 }
    ],
    emptyCategories: ["Industry News"]
  });

  assert.match(warning, /previously saved results.*Student Opportunities/);
  assert.match(warning, /No fresh or saved results.*Research & Innovation/);
  assert.match(warning, /loaded successfully but returned no matching articles.*Industry News/);
  assert.doesNotMatch(warning, /No fresh or saved results.*Student Opportunities/);
});

test("ignores malformed feed status fields without throwing", () => {
  assert.equal(getPulseFeedWarning({
    staleCategories: "not-an-array",
    failedCategories: null,
    emptyCategories: 42
  }), "");
});
