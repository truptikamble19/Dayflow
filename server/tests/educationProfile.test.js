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
    const token = jwt.sign({ id: "student-1" }, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    await run(`http://127.0.0.1:${address.port}/api/auth`, token);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("education profile updates preserve existing Pulse preferences", async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  const existingProfile = {
    educationLevel: "Undergraduate",
    stream: "Engineering & Technology",
    preferredCategories: ["Research & Innovation", "Career Radar"],
    preferredRegion: "India",
    skills: ["C"],
    learningGoals: ["Build projects"],
  };
  let capturedUpdate;
  let capturedOptions;
  process.env.JWT_SECRET = JWT_SECRET;
  User.findByIdAndUpdate = (userId, update, options) => {
    assert.equal(userId, "student-1");
    capturedUpdate = update;
    capturedOptions = options;
    const nextProfile = { ...existingProfile };
    for (const [key, value] of Object.entries(update.$set)) {
      const field = key.replace("educationProfile.", "");
      nextProfile[field] = value;
    }
    return { select: async () => ({ educationProfile: nextProfile }) };
  };

  try {
    await withAuthServer(async (baseUrl, token) => {
      const response = await fetch(`${baseUrl}/education-profile`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          educationLevel: "Undergraduate",
          stream: "Engineering & Technology",
          specialization: "Computer Science",
          skills: ["Java", "Problem solving"],
          learningGoals: ["Prepare for internships"],
          targetRole: "Software Engineer",
          preferredLearningStyle: "examples-first",
        }),
      });
      const data = await response.json();
      assert.equal(response.status, 200);
      assert.equal(data.educationProfile.specialization, "Computer Science");
      assert.deepEqual(data.educationProfile.preferredCategories, ["Research & Innovation", "Career Radar"]);
      assert.equal(data.educationProfile.preferredRegion, "India");
      assert.deepEqual(capturedUpdate.$set["educationProfile.skills"], ["Java", "Problem solving"]);
      assert.deepEqual(capturedUpdate.$set["educationProfile.learningGoals"], ["Prepare for internships"]);
      assert.equal(capturedUpdate.$set["educationProfile.targetRole"], "Software Engineer");
      assert.equal(Object.hasOwn(capturedUpdate.$set, "educationProfile"), false);
      assert.deepEqual(capturedOptions, { new: true, runValidators: true });
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("education profile rejects invalid learning fields before writing", async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;
  process.env.JWT_SECRET = JWT_SECRET;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Invalid profile must not reach the database");
  };

  try {
    await withAuthServer(async (baseUrl, token) => {
      const invalidBodies = [
        { skills: ["Java", "java"] },
        { skills: [""] },
        { learningGoals: Array.from({ length: 11 }, (_, index) => `Goal ${index}`) },
        { targetRole: "x".repeat(121) },
        { preferredLearningStyle: "unstructured" },
      ];
      for (const body of invalidBodies) {
        const response = await fetch(`${baseUrl}/education-profile`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        assert.equal(response.status, 400);
      }
      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test("education profile endpoints require an authenticated account", async () => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updateCalls = 0;
  User.findByIdAndUpdate = () => {
    updateCalls += 1;
    throw new Error("Unauthenticated request must not update a profile");
  };
  try {
    await withAuthServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/education-profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRole: "Software Engineer" }),
      });
      assert.equal(response.status, 401);
      assert.equal(updateCalls, 0);
    });
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});
