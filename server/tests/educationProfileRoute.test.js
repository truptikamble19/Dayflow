const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const authRoutes = require("../routes/auth");

const JWT_SECRET = "education-profile-route-test-secret";

async function withAuthServer(run) {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}/api/auth/education-profile`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("education profile rejects an empty preferred category list", async () => {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;

  process.env.JWT_SECRET = JWT_SECRET;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Database update should not be called for invalid preferences");
  };

  try {
    await withAuthServer(async (url) => {
      const token = jwt.sign({ id: "education-profile-test-user" }, JWT_SECRET);
      const response = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          preferredCategories: []
        })
      });
      const body = await response.json();

      assert.equal(response.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.message, "Select at least one preferred category.");
      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
});


test("education profile rejects oversized specialization and preferred region", async () => {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;

  process.env.JWT_SECRET = JWT_SECRET;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Database update should not run for oversized text");
  };

  try {
    await withAuthServer(async (url) => {
      const token = jwt.sign({ id: "education-profile-test-user" }, JWT_SECRET);
      const invalidProfiles = [
        { specialization: "x".repeat(121) },
        { preferredRegion: "x".repeat(101) }
      ];

      for (const profile of invalidProfiles) {
        const response = await fetch(url, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(profile)
        });
        const body = await response.json();

        assert.equal(response.status, 400);
        assert.equal(body.success, false);
      }

      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("education profile schema enforces text length limits", () => {
  assert.equal(User.schema.path("educationProfile").schema.path("specialization").options.maxlength, 120);
  assert.equal(User.schema.path("educationProfile").schema.path("preferredRegion").options.maxlength, 100);
});


test("education profile rejects duplicate or excessive preferred categories", async () => {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;

  process.env.JWT_SECRET = JWT_SECRET;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Database update should not run for invalid categories");
  };

  try {
    await withAuthServer(async (url) => {
      const token = jwt.sign({ id: "education-profile-test-user" }, JWT_SECRET);
      const invalidProfiles = [
        { preferredCategories: ["Industry News", "Industry News"] },
        {
          preferredCategories: [
            "Industry News",
            "Research & Innovation",
            "Student Opportunities",
            "Education Updates",
            "Career Radar",
            "Industry News"
          ]
        }
      ];

      for (const profile of invalidProfiles) {
        const response = await fetch(url, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(profile)
        });
        const body = await response.json();

        assert.equal(response.status, 400);
        assert.equal(body.success, false);
      }

      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("education profile schema validates unique category arrays of at most five items", () => {
  const categoryPath = User.schema.path("educationProfile").schema.path("preferredCategories");
  const validator = categoryPath.validators.find((entry) => entry.type === "user defined");

  assert.ok(validator);
  assert.equal(validator.validator(["Industry News", "Career Radar"]), true);
  assert.equal(validator.validator(["Industry News", "Industry News"]), false);
  assert.equal(validator.validator([
    "Industry News",
    "Research & Innovation",
    "Student Opportunities",
    "Education Updates",
    "Career Radar",
    "Industry News"
  ]), false);
});
