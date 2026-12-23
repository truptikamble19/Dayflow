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
