const test = require("node:test");
const assert = require("node:assert/strict");
const { createFeedCache } = require("../utils/pulseFeedCache");

test("serves fresh cached data without calling the fetcher again", async () => {
  let now = 1_000;
  let calls = 0;
  const cache = createFeedCache({ ttlMs: 100, clock: () => now });

  const first = await cache.get("student-opportunities", async () => {
    calls += 1;
    return { items: [{ title: "Research internship" }], error: null };
  });
  const second = await cache.get("student-opportunities", async () => {
    calls += 1;
    return { items: [], error: null };
  });

  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.deepEqual(second.items, [{ title: "Research internship" }]);
  assert.equal(calls, 1);
});

test("serves stale successful data and preserves upstream failure details", async () => {
  let now = 1_000;
  const cache = createFeedCache({ ttlMs: 50, clock: () => now });
  const originalItems = [{ title: "Scholarship applications" }];

  await cache.get("education", async () => ({ items: originalItems, error: null }));
  now = 1_051;

  const refreshed = await cache.get("education", async () => ({
    items: [],
    error: { category: "Education Updates", status: 503, message: "HTTP 503" }
  }));

  assert.deepEqual(refreshed.items, originalItems);
  assert.equal(refreshed.stale, true);
  assert.equal(refreshed.error.category, "Education Updates");
  assert.equal(refreshed.error.status, 503);
});

test("does not label a first-time feed failure as stale", async () => {
  const cache = createFeedCache();
  const result = await cache.get("new-category", async () => ({
    items: [],
    error: { category: "Student Opportunities", status: 429 }
  }));

  assert.deepEqual(result.items, []);
  assert.equal(result.stale, undefined);
  assert.equal(result.cached, false);
});

test("deduplicates concurrent requests for the same cache key", async () => {
  const cache = createFeedCache();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fetcher = async () => {
    calls += 1;
    await gate;
    return { items: [{ title: "One result" }], error: null };
  };

  const first = cache.get("same-key", fetcher);
  const second = cache.get("same-key", fetcher);
  await Promise.resolve();
  release();

  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.deepEqual(a.items, b.items);
});

test("evicts the least recently used entry when the cache reaches its bound", async () => {
  const cache = createFeedCache({ maxEntries: 2 });
  const fetch = (title) => async () => ({ items: [{ title }], error: null });

  await cache.get("a", fetch("A"));
  await cache.get("b", fetch("B"));
  await cache.get("a", fetch("unused"));
  await cache.get("c", fetch("C"));

  assert.equal(cache.size(), 2);

  let callsForA = 0;
  await cache.get("a", async () => {
    callsForA += 1;
    return { items: [{ title: "A refreshed" }], error: null };
  });
  assert.equal(callsForA, 0);

  let callsForB = 0;
  await cache.get("b", async () => {
    callsForB += 1;
    return { items: [{ title: "B refreshed" }], error: null };
  });
  assert.equal(callsForB, 1);
});

test("serves stale results after a network-level fetch failure", async () => {
  let now = 0;
  const cache = createFeedCache({ ttlMs: 10, clock: () => now });
  await cache.get("network-feed", async () => ({
    items: [{ title: "Previously fetched opportunity" }],
    error: null
  }));

  now = 11;
  const result = await cache.get("network-feed", async () => ({
    items: [],
    error: {
      category: "Student Opportunities",
      status: null,
      message: "fetch failed"
    }
  }));

  assert.equal(result.stale, true);
  assert.equal(result.items[0].title, "Previously fetched opportunity");
  assert.equal(result.error.message, "fetch failed");
});


test("does not repeat an upstream request during the stale-data retry cooldown", async () => {
  let now = 0;
  let calls = 0;
  const cache = createFeedCache({
    ttlMs: 10,
    retryAfterMs: 100,
    clock: () => now
  });

  await cache.get("cooldown-feed", async () => ({
    items: [{ title: "Previously successful result" }],
    error: null
  }));

  now = 11;
  const failingFetcher = async () => {
    calls += 1;
    return {
      items: [],
      error: { category: "Student Opportunities", status: 429, message: "HTTP 429" }
    };
  };

  const firstFailure = await cache.get("cooldown-feed", failingFetcher);
  const duringCooldown = await cache.get("cooldown-feed", failingFetcher);

  assert.equal(calls, 1);
  assert.equal(firstFailure.stale, true);
  assert.equal(duringCooldown.stale, true);
  assert.equal(duringCooldown.cached, true);
  assert.equal(duringCooldown.error.status, 429);
  assert.deepEqual(duringCooldown.items, [{ title: "Previously successful result" }]);

  now = 112;
  await cache.get("cooldown-feed", failingFetcher);
  assert.equal(calls, 2);
});

test("briefly suppresses repeated first-time failures when no stale data exists", async () => {
  let now = 0;
  let calls = 0;
  const cache = createFeedCache({
    retryAfterMs: 50,
    clock: () => now
  });
  const failingFetcher = async () => {
    calls += 1;
    return {
      items: [],
      error: { category: "Industry News", status: 503, message: "HTTP 503" }
    };
  };

  const first = await cache.get("first-failure", failingFetcher);
  const second = await cache.get("first-failure", failingFetcher);

  assert.equal(calls, 1);
  assert.equal(first.cached, false);
  assert.equal(second.cached, false);
  assert.equal(second.stale, undefined);
  assert.equal(second.error.status, 503);

  now = 51;
  await cache.get("first-failure", failingFetcher);
  assert.equal(calls, 2);
});


test("honors an upstream Retry-After cooldown longer than the default failure cooldown", async () => {
  let now = 0;
  let calls = 0;
  const cache = createFeedCache({ retryAfterMs: 100, clock: () => now });
  const failingFetcher = async () => {
    calls += 1;
    return {
      items: [],
      error: {
        category: "Student Opportunities",
        status: 429,
        message: "HTTP 429",
        retryAfterMs: 1000
      }
    };
  };

  const first = await cache.get("long-upstream-cooldown", failingFetcher);
  now = 500;
  const duringCooldown = await cache.get("long-upstream-cooldown", failingFetcher);

  assert.equal(calls, 1);
  assert.equal(first.error.status, 429);
  assert.equal(duringCooldown.error.status, 429);

  now = 1001;
  await cache.get("long-upstream-cooldown", failingFetcher);
  assert.equal(calls, 2);
});


test("force refresh bypasses a fresh successful cache entry", async () => {
  let calls = 0;
  const cache = createFeedCache({ ttlMs: 60_000 });

  await cache.get("manual-refresh", async () => {
    calls += 1;
    return { items: [{ title: "Original result" }], error: null };
  });

  const refreshed = await cache.get("manual-refresh", async () => {
    calls += 1;
    return { items: [{ title: "New result" }], error: null };
  }, { forceRefresh: true });

  assert.equal(calls, 2);
  assert.equal(refreshed.cached, false);
  assert.deepEqual(refreshed.items, [{ title: "New result" }]);
});


test("force refresh bypasses an active failure cooldown", async () => {
  let now = 0;
  let calls = 0;
  const cache = createFeedCache({
    ttlMs: 10,
    retryAfterMs: 10_000,
    clock: () => now
  });

  await cache.get("manual-retry", async () => ({
    items: [{ title: "Previously successful result" }],
    error: null
  }));

  now = 11;
  const failedRefresh = await cache.get("manual-retry", async () => {
    calls += 1;
    return {
      items: [],
      error: { category: "Student Opportunities", status: 503, message: "HTTP 503" }
    };
  });

  assert.equal(failedRefresh.stale, true);
  assert.equal(calls, 1);

  const manualRefresh = await cache.get("manual-retry", async () => {
    calls += 1;
    return { items: [{ title: "Fresh manual result" }], error: null };
  }, { forceRefresh: true });

  assert.equal(calls, 2);
  assert.equal(manualRefresh.cached, false);
  assert.equal(manualRefresh.stale, undefined);
  assert.deepEqual(manualRefresh.items, [{ title: "Fresh manual result" }]);
});
