const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const User = require("../models/User");
const pulseRoutes = require("../routes/pulse");

const mongoUri = process.env.PULSE_TEST_MONGODB_URI;
const JWT_SECRET = "pulse-real-mongodb-integration-test-secret";

test("Pulse opportunities reads the authenticated profile from a real MongoDB instance", {
  skip: !mongoUri && "Set PULSE_TEST_MONGODB_URI to run the MongoDB integration test"
}, async () => {
  const previousJwtSecret = process.env.JWT_SECRET;
  const originalFetch = global.fetch;
  let server;
  let user;

  process.env.JWT_SECRET = JWT_SECRET;

  try {
    await mongoose.connect(mongoUri);

    const email = `pulse-mongo-integration-${process.pid}-${Date.now()}@dayflow.test`;
    user = await User.create({
      name: "Pulse MongoDB Integration Test",
      email,
      password: "integration-test-password",
      educationProfile: {
        educationLevel: "Undergraduate",
        stream: "Engineering & Technology",
        specialization: "MongoDB Integration Verification",
        preferredCategories: ["Industry News"],
        preferredRegion: "India"
      }
    });

    const app = express();
    app.use("/api/pulse", pulseRoutes);
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

    // Keep this test deterministic and independent of Google News availability.
    // The user lookup and profile read still use the real MongoDB connection.
    global.fetch = async () => ({
      ok: true,
      status: 200,
      text: async () => "<rss version=\"2.0\"><channel><title>Empty integration feed</title></channel></rss>"
    });

    const address = server.address();
    const token = jwt.sign({ id: user._id.toString() }, JWT_SECRET);
    const response = await originalFetch(
      `http://127.0.0.1:${address.port}/api/pulse/opportunities`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.profile, {
      educationLevel: "Undergraduate",
      stream: "Engineering & Technology",
      specialization: "MongoDB Integration Verification",
      preferredRegion: "India",
      preferredCategories: ["Industry News"]
    });
    assert.deepEqual(body.opportunities, []);
    assert.deepEqual(body.news, []);
    assert.equal(body.feedStatus.requestedCategories, 1);
    assert.equal(body.feedStatus.successfulCategories, 1);
    assert.deepEqual(body.feedStatus.failedCategories, []);
    assert.deepEqual(body.feedStatus.emptyCategories, ["Industry News"]);
  } finally {
    global.fetch = originalFetch;

    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }

    if (user && mongoose.connection.readyState === 1) {
      await User.deleteOne({ _id: user._id });
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    if (previousJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousJwtSecret;
    }
  }
});
