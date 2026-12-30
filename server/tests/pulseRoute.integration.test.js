const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const pulseRoutes = require("../routes/pulse");

const JWT_SECRET = "pulse-route-integration-test-secret";

async function withPulseServer(run) {
  const app = express();
  app.use("/api/pulse", pulseRoutes);
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}/api/pulse/opportunities`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function tokenFor(userId = "pulse-integration-user") {
  return jwt.sign({ id: userId }, JWT_SECRET);
}

function mockUserLookup(user) {
  const originalFindById = User.findById;
  User.findById = () => ({
    select: async () => user
  });

  return () => {
    User.findById = originalFindById;
  };
}

test("Pulse opportunities rejects requests without a bearer token", async () => {
  process.env.JWT_SECRET = JWT_SECRET;

  await withPulseServer(async (url) => {
    const response = await fetch(url);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.message, "Not authorized. Please log in.");
  });
});

test("Pulse opportunities returns 404 when the authenticated user no longer exists", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const restoreUserLookup = mockUserLookup(null);

  try {
    await withPulseServer(async (url) => {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const body = await response.json();

      assert.equal(response.status, 404);
      assert.equal(body.success, false);
      assert.equal(body.message, "User not found.");
    });
  } finally {
    restoreUserLookup();
  }
});

test("Pulse opportunities uses the authenticated user's saved profile and reports empty successful feeds", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Integration Test Specialization",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  const requestedUrls = [];

  global.fetch = async (url) => {
    requestedUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      text: async () => "<rss version=\"2.0\"><channel><title>Test feed</title></channel></rss>"
    };
  };

  try {
    await withPulseServer(async (url) => {
      const response = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.deepEqual(body.profile, {
        educationLevel: "Undergraduate",
        stream: "Engineering & Technology",
        specialization: "Pulse Integration Test Specialization",
        preferredRegion: "India",
        preferredCategories: ["Industry News"]
      });
      assert.deepEqual(body.opportunities, []);
      assert.deepEqual(body.news, []);
      assert.equal(body.feedStatus.requestedCategories, 1);
      assert.equal(body.feedStatus.successfulCategories, 1);
      assert.deepEqual(body.feedStatus.failedCategories, []);
      assert.deepEqual(body.feedStatus.emptyCategories, ["Industry News"]);
      assert.equal(body.total.opportunities, 0);
      assert.equal(body.total.news, 0);
      assert.equal(requestedUrls.length, 1);

      const requestedUrl = new URL(requestedUrls[0]);
      assert.equal(requestedUrl.origin, "https://news.google.com");
      assert.match(requestedUrl.searchParams.get("q"), /Pulse Integration Test Specialization/);
      assert.match(requestedUrl.searchParams.get("q"), /India/);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});

test("Pulse uses default categories when a saved profile has none selected", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Empty Category Recovery Test",
    preferredCategories: [],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  const requestedUrls = [];

  global.fetch = async (url) => {
    requestedUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      text: async () => "<rss version=\"2.0\"><channel></channel></rss>"
    };
  };

  try {
    await withPulseServer(async (url) => {
      const response = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.deepEqual(body.profile.preferredCategories, [
        "Industry News",
        "Student Opportunities"
      ]);
      assert.equal(body.feedStatus.requestedCategories, 2);
      assert.equal(requestedUrls.length, 2);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});

test("Pulse opportunities rejects an invalid bearer token", async () => {
  process.env.JWT_SECRET = JWT_SECRET;

  await withPulseServer(async (url) => {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer definitely-not-a-valid-jwt" }
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.message, "Invalid or expired token. Please log in again.");
  });
});

test("Pulse opportunities reports exhausted upstream retries without calling the feed empty", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Upstream Failure Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  let upstreamCalls = 0;

  global.fetch = async () => {
    upstreamCalls += 1;
    return { ok: false, status: 503 };
  };

  try {
    await withPulseServer(async (url) => {
      const response = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(upstreamCalls, 3);
      assert.equal(body.feedStatus.requestedCategories, 1);
      assert.equal(body.feedStatus.successfulCategories, 0);
      assert.deepEqual(body.feedStatus.emptyCategories, []);
      assert.equal(body.feedStatus.failedCategories.length, 1);
      assert.equal(body.feedStatus.failedCategories[0].category, "Industry News");
      assert.equal(body.feedStatus.failedCategories[0].status, 503);
      assert.deepEqual(body.opportunities, []);
      assert.deepEqual(body.news, []);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});

test("Pulse stops retrying when Google News requests a cooldown beyond the retry budget", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Retry-After Cooldown Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  let upstreamCalls = 0;

  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: false,
      status: 429,
      headers: { get: (name) => name.toLowerCase() === "retry-after" ? "60" : null }
    };
  };

  try {
    await withPulseServer(async (url) => {
      const response = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(upstreamCalls, 1);
      assert.equal(body.feedStatus.successfulCategories, 0);
      assert.equal(body.feedStatus.failedCategories.length, 1);
      assert.equal(body.feedStatus.failedCategories[0].status, 429);
      assert.deepEqual(body.feedStatus.emptyCategories, []);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});

test("Pulse exposes stale cached articles and the upstream failure after a refresh fails", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Stale Cache Route Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  const originalNow = Date.now;
  let fakeNow = originalNow();
  let upstreamCalls = 0;
  const publishedAt = new Date().toUTCString();

  Date.now = () => fakeNow;
  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => `<rss version="2.0"><channel><item>
        <title>Campus technology research update</title>
        <link>https://example.org/pulse-stale-cache</link>
        <description>A recent campus technology update.</description>
        <pubDate>${publishedAt}</pubDate>
      </item></channel></rss>`
    };
  };

  try {
    await withPulseServer(async (url) => {
      const firstResponse = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const firstBody = await firstResponse.json();

      assert.equal(firstResponse.status, 200);
      assert.equal(firstBody.news.length, 1);
      assert.deepEqual(firstBody.feedStatus.staleCategories, []);

      fakeNow += 10 * 60 * 1000 + 1;
      global.fetch = async () => {
        upstreamCalls += 1;
        return {
          ok: false,
          status: 503,
          headers: { get: (name) => name.toLowerCase() === "retry-after" ? "60" : null }
        };
      };

      const secondResponse = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const secondBody = await secondResponse.json();

      assert.equal(secondResponse.status, 200);
      assert.equal(upstreamCalls, 2);
      assert.equal(secondBody.news.length, 1);
      assert.equal(secondBody.news[0].link, "https://example.org/pulse-stale-cache");
      assert.equal(secondBody.feedStatus.successfulCategories, 0);
      assert.equal(secondBody.feedStatus.failedCategories[0].status, 503);
      assert.deepEqual(secondBody.feedStatus.staleCategories, ["Industry News"]);
      assert.deepEqual(secondBody.feedStatus.emptyCategories, []);
    });
  } finally {
    Date.now = originalNow;
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});


test("Pulse cache honours an upstream Retry-After longer than its default cooldown", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Long Retry-After Cache Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  const originalNow = Date.now;
  let fakeNow = originalNow();
  let upstreamCalls = 0;

  Date.now = () => fakeNow;
  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: false,
      status: 429,
      headers: {
        get: (name) => name.toLowerCase() === "retry-after" ? "120" : null
      }
    };
  };

  try {
    await withPulseServer(async (url) => {
      const firstResponse = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const firstBody = await firstResponse.json();

      assert.equal(firstResponse.status, 200);
      assert.equal(firstBody.feedStatus.failedCategories[0].status, 429);
      assert.equal(upstreamCalls, 1);

      // Move beyond the cache's default 60-second cooldown but remain inside
      // Google's requested 120-second Retry-After window.
      fakeNow += 61 * 1000;

      const secondResponse = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });
      const secondBody = await secondResponse.json();

      assert.equal(secondResponse.status, 200);
      assert.equal(secondBody.feedStatus.failedCategories[0].status, 429);
      assert.equal(upstreamCalls, 1);
    });
  } finally {
    Date.now = originalNow;
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});


test("Pulse manual refresh bypasses the successful feed cache", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Manual Refresh Cache Integration Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  let upstreamCalls = 0;
  const publishedAt = new Date().toUTCString();

  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => `<rss version="2.0"><channel><item>
        <title>Campus engineering news update ${upstreamCalls}</title>
        <link>https://example.org/pulse-manual-refresh-${upstreamCalls}</link>
        <description>A recent engineering update.</description>
        <pubDate>${publishedAt}</pubDate>
      </item></channel></rss>`
    };
  };

  try {
    await withPulseServer(async (url) => {
      const headers = { Authorization: `Bearer ${tokenFor()}` };
      const firstResponse = await originalFetch(url, { headers });
      const firstBody = await firstResponse.json();

      assert.equal(firstResponse.status, 200);
      assert.equal(firstBody.news[0].title, "Campus engineering news update 1");
      assert.equal(upstreamCalls, 1);

      const refreshedResponse = await originalFetch(`${url}?refresh=true`, { headers });
      const refreshedBody = await refreshedResponse.json();

      assert.equal(refreshedResponse.status, 200);
      assert.equal(refreshedBody.news[0].title, "Campus engineering news update 2");
      assert.equal(upstreamCalls, 2);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});

test("Pulse cache keys keep delimiter-containing profile fields isolated", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  let activeProfile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Computer|Science",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const originalFindById = User.findById;
  User.findById = () => ({
    select: async () => ({ educationProfile: activeProfile })
  });
  const originalFetch = global.fetch;
  let upstreamCalls = 0;
  const publishedAt = new Date().toUTCString();

  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => `<rss version="2.0"><channel><item>
        <title>Profile-specific feed update ${upstreamCalls}</title>
        <link>https://example.org/pulse-profile-cache-${upstreamCalls}</link>
        <description>A recent profile-specific update.</description>
        <pubDate>${publishedAt}</pubDate>
      </item></channel></rss>`
    };
  };

  try {
    await withPulseServer(async (url) => {
      const headers = { Authorization: `Bearer ${tokenFor()}` };
      const firstResponse = await originalFetch(url, { headers });
      const firstBody = await firstResponse.json();

      assert.equal(firstResponse.status, 200);
      assert.equal(firstBody.news[0].title, "Profile-specific feed update 1");
      assert.equal(upstreamCalls, 1);

      // These two profiles previously produced the same delimiter-joined key:
      // "Industry News|Engineering & Technology|Computer|Science|India".
      activeProfile = {
        ...activeProfile,
        specialization: "Computer",
        preferredRegion: "Science|India"
      };

      const secondResponse = await originalFetch(url, { headers });
      const secondBody = await secondResponse.json();

      assert.equal(secondResponse.status, 200);
      assert.equal(secondBody.news[0].title, "Profile-specific feed update 2");
      assert.equal(upstreamCalls, 2);
    });
  } finally {
    global.fetch = originalFetch;
    User.findById = originalFindById;
  }
});

test("Pulse requests the Google News edition for the saved preferred region", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Region Edition Integration Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "United States"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  let requestedUrl = "";

  global.fetch = async (url) => {
    requestedUrl = String(url);
    return {
      ok: true,
      status: 200,
      text: async () => '<rss version="2.0"><channel></channel></rss>'
    };
  };

  try {
    await withPulseServer(async (url) => {
      const response = await originalFetch(url, {
        headers: { Authorization: `Bearer ${tokenFor()}` }
      });

      assert.equal(response.status, 200);
      const feedUrl = new URL(requestedUrl);
      assert.equal(feedUrl.searchParams.get("hl"), "en-US");
      assert.equal(feedUrl.searchParams.get("gl"), "US");
      assert.equal(feedUrl.searchParams.get("ceid"), "US:en");
      assert.match(feedUrl.searchParams.get("q"), /United States/);
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});


test("Pulse manual refresh is limited per account without restricting normal cached reads", async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  const profile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    specialization: "Pulse Refresh Rate Limit Test",
    preferredCategories: ["Industry News"],
    preferredRegion: "India"
  };
  const restoreUserLookup = mockUserLookup({ educationProfile: profile });
  const originalFetch = global.fetch;
  let upstreamCalls = 0;

  global.fetch = async () => {
    upstreamCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => '<rss version="2.0"><channel></channel></rss>'
    };
  };

  try {
    await withPulseServer(async (url) => {
      const headers = {
        Authorization: `Bearer ${tokenFor("pulse-refresh-limit-user")}`
      };

      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const response = await originalFetch(`${url}?refresh=true`, { headers });
        assert.equal(response.status, 200, `manual refresh ${attempt}`);
        assert.equal(response.headers.get("ratelimit-limit"), "3");
        assert.equal(response.headers.get("ratelimit-remaining"), String(3 - attempt));
      }

      const blocked = await originalFetch(`${url}?refresh=true`, { headers });
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      assert.deepEqual(await blocked.json(), {
        message: "Too many Pulse refresh requests. Please try again later.",
      });
      assert.equal(upstreamCalls, 3, "blocked refreshes must not call Google News");

      const ordinaryRead = await originalFetch(url, { headers });
      assert.equal(ordinaryRead.status, 200);
      assert.equal(upstreamCalls, 3, "ordinary reads should use the existing cache");
    });
  } finally {
    global.fetch = originalFetch;
    restoreUserLookup();
  }
});
