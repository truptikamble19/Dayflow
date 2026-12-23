const test = require("node:test");
const assert = require("node:assert/strict");
const { createFeedCache } = require("../utils/pulseFeedCache");

test("reuses successful category results within the cache lifetime", async () => {
  let calls = 0;
  const cache = createFeedCache({ ttlMs: 1000, clock: () => 100 });
  const fetcher = async () => {
    calls += 1;
    return { items: [{ title: "Internship" }], error: null };
  };

  const first = await cache.get("student-opportunities", fetcher);
  const second = await cache.get("student-opportunities", fetcher);

  assert.equal(calls, 1);
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(second.items.length, 1);
});

test("deduplicates simultaneous requests for the same category query", async () => {
  let calls = 0;
  const cache = createFeedCache();
  let resolveFetch;
  const fetcher = () => {
    calls += 1;
    return new Promise((resolve) => {
      resolveFetch = resolve;
    });
  };

  const first = cache.get("industry-news", fetcher);
  const second = cache.get("industry-news", fetcher);
  await Promise.resolve();
  resolveFetch({ items: [{ title: "AI update" }], error: null });

  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(a.items[0].title, "AI update");
  assert.equal(b.items[0].title, "AI update");
});

test("serves the last successful results when a refresh fails", async () => {
  let now = 0;
  const cache = createFeedCache({ ttlMs: 10, clock: () => now });
  await cache.get("research", async () => ({
    items: [{ title: "Research fellowship" }],
    error: null
  }));

  now = 20;
  const refreshed = await cache.get("research", async () => ({
    items: [],
    error: { category: "Research & Innovation", message: "HTTP 429" }
  }));

  assert.equal(refreshed.stale, true);
  assert.equal(refreshed.items[0].title, "Research fellowship");
  assert.equal(refreshed.error.message, "HTTP 429");
});

test("evicts the least recently used entry when the cache is full", async () => {
  const cache = createFeedCache({ maxEntries: 2 });
  const ok = async (title) => ({ items: [{ title }], error: null });

  await cache.get("one", () => ok("one"));
  await cache.get("two", () => ok("two"));
  await cache.get("one", () => ok("one"));
  await cache.get("three", () => ok("three"));

  assert.equal(cache.size(), 2);
});
