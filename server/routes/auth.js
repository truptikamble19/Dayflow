
const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimiter");

const registrationRateLimiter = createRateLimiter({
  limit: 10,
  message: "Too many registration attempts. Please try again later.",
});
const loginRateLimiter = createRateLimiter();

const router = express.Router();

const isValidEmail = (email) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const MAX_ACCOUNT_NAME_LENGTH = 80;
const MAX_TIME_ZONE_LENGTH = 100;

const EDUCATION_PROFILE_TEXT_LIMITS = {
  specialization: 120,
  preferredRegion: 100,
};

// Generate authentication token
const generateToken = (userId) => {
  return jwt.sign(
    { id: userId },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
};

// REGISTER
router.post("/register", registrationRateLimiter, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const { name, email, password } = body;

    if (
      typeof name !== "string" || !name.trim() ||
      typeof email !== "string" || !email.trim() ||
      typeof password !== "string" || !password
    ) {
      return res.status(400).json({
        message: "Please fill in all fields.",
      });
    }

    if (name.trim().length > MAX_ACCOUNT_NAME_LENGTH) {
      return res.status(400).json({
        message: `Name must be ${MAX_ACCOUNT_NAME_LENGTH} characters or fewer.`,
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must contain at least 8 characters.",
      });
    }

    // bcrypt only incorporates the first 72 UTF-8 bytes. Reject longer new
    // passwords so distinct passwords cannot silently hash to the same value.
    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        message: "Password must be no more than 72 UTF-8 bytes.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
    });

    const token = generateToken(user._id);

    res.status(201).json({
      message: "Account created successfully!",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    // The unique email index is the final guard against simultaneous
    // registrations. Translate its duplicate-key error into the same
    // conflict response as the pre-insert lookup above.
    if (
      error.code === 11000 &&
      (error.keyPattern?.email || error.keyValue?.email)
    ) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Registration failed.",
    });
  }
});

// LOGIN

// Limit repeated public login attempts per client address.
router.post("/login", loginRateLimiter, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const { email, password } = body;

    if (
      typeof email !== "string" || !email.trim() ||
      typeof password !== "string" || !password
    ) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    const user = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const token = generateToken(user._id);

    return res.json({
      message: "Login successful!",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });

  } catch (error) {
    console.error("LOGIN ERROR DETAILS:", error.stack || error);

    return res.status(500).json({
      message: "Login failed.",
    });
  }
});


// VERIFY EXISTING LOGIN SESSION
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found.",
      });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Session verification error:", error);

    res.status(500).json({
      message: "Unable to verify session.",
    });
  }
});


// UPDATE THE ACCOUNT'S REMINDER TIME ZONE
router.put("/timezone", authMiddleware, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const { timeZone } = body;

    if (typeof timeZone !== "string" || !timeZone.trim()) {
      return res.status(400).json({
        success: false,
        message: "A valid time zone is required.",
      });
    }

    const normalizedTimeZone = timeZone.trim();
    if (normalizedTimeZone.length > MAX_TIME_ZONE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Time zone must be ${MAX_TIME_ZONE_LENGTH} characters or fewer.`,
      });
    }

    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: normalizedTimeZone,
      }).format();
    } catch {
      return res.status(400).json({
        success: false,
        message: "Unsupported time zone.",
      });
    }

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $set: { timeZone: normalizedTimeZone } },
      { new: true, runValidators: true }
    ).select("timeZone");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.json({
      success: true,
      timeZone: user.timeZone,
    });
  } catch (error) {
    console.error("Time zone update error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update time zone.",
    });
  }
});


// GET ACCOUNT NOTIFICATION PREFERENCES
router.get("/notification-preferences", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("notificationPreferences");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    return res.json({
      success: true,
      notificationPreferences: user.notificationPreferences || {},
    });
  } catch (error) {
    console.error("Notification preferences fetch error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch notification preferences.",
    });
  }
});

// UPDATE ACCOUNT NOTIFICATION PREFERENCES
router.put("/notification-preferences", authMiddleware, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const allowedBooleanFields = [
      "taskReminders",
      "routineReminders",
      "estimatedTimeAlerts",
      "nextTaskAlerts",
      "reminderSound",
    ];
    const allowedFields = new Set([...allowedBooleanFields, "snoozeDuration"]);

    for (const key of Object.keys(body)) {
      if (!allowedFields.has(key)) {
        return res.status(400).json({
          success: false,
          message: `Unsupported notification preference: ${key}.`,
        });
      }
      if (allowedBooleanFields.includes(key) && typeof body[key] !== "boolean") {
        return res.status(400).json({
          success: false,
          message: `${key} must be a boolean.`,
        });
      }
      if (key === "snoozeDuration" && !["5", "10", "15", "30"].includes(String(body[key]))) {
        return res.status(400).json({
          success: false,
          message: "Snooze duration must be 5, 10, 15, or 30 minutes.",
        });
      }
    }

    if (Object.keys(body).length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one notification preference is required.",
      });
    }

    const updates = {};
    for (const [key, value] of Object.entries(body)) {
      updates[`notificationPreferences.${key}`] = key === "snoozeDuration"
        ? String(value)
        : value;
    }

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("notificationPreferences");

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    return res.json({
      success: true,
      notificationPreferences: user.notificationPreferences || {},
    });
  } catch (error) {
    console.error("Notification preferences update error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update notification preferences.",
    });
  }
});

// GET EDUCATION PROFILE
router.get("/education-profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select(
      "educationProfile"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.json({
      success: true,
      educationProfile: user.educationProfile,
    });
  } catch (error) {
    console.error("Education profile fetch error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to fetch education profile.",
    });
  }
});


// UPDATE EDUCATION PROFILE
router.put("/education-profile", authMiddleware, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const {
      educationLevel,
      stream,
      specialization,
      preferredCategories,
      preferredRegion,
      skills,
      learningGoals,
      targetRole,
      preferredLearningStyle,
    } = body;

    const allowedLevels = [
      "School",
      "Undergraduate",
      "Postgraduate",
      "Doctoral",
      "Other",
    ];

    const allowedStreams = [
      "Engineering & Technology",
      "Medical & Healthcare",
      "Business & Commerce",
      "Law & Political Science",
      "Science & Research",
      "Arts & Humanities",
      "Education",
      "Other",
    ];

    const allowedCategories = [
      "Industry News",
      "Research & Innovation",
      "Student Opportunities",
      "Education Updates",
      "Career Radar",
    ];
    const allowedLearningStyles = ["step-by-step", "examples-first", "practice-first", "balanced"];

    if (
      educationLevel !== undefined &&
      !allowedLevels.includes(educationLevel)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid education level.",
      });
    }

    if (
      stream !== undefined &&
      !allowedStreams.includes(stream)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid education stream.",
      });
    }

    if (
      specialization !== undefined &&
      typeof specialization !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid specialization.",
      });
    }

    if (
      preferredRegion !== undefined &&
      typeof preferredRegion !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid preferred region.",
      });
    }

    if (
      preferredCategories !== undefined &&
      (
        !Array.isArray(preferredCategories) ||
        !preferredCategories.every((category) =>
          allowedCategories.includes(category)
        )
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid preferred categories.",
      });
    }

    if (
      specialization !== undefined &&
      specialization.trim().length > EDUCATION_PROFILE_TEXT_LIMITS.specialization
    ) {
      return res.status(400).json({
        success: false,
        message: `Specialization must be ${EDUCATION_PROFILE_TEXT_LIMITS.specialization} characters or fewer.`,
      });
    }

    if (
      preferredRegion !== undefined &&
      preferredRegion.trim().length > EDUCATION_PROFILE_TEXT_LIMITS.preferredRegion
    ) {
      return res.status(400).json({
        success: false,
        message: `Preferred region must be ${EDUCATION_PROFILE_TEXT_LIMITS.preferredRegion} characters or fewer.`,
      });
    }

    if (
      preferredCategories !== undefined &&
      preferredCategories.length > allowedCategories.length
    ) {
      return res.status(400).json({
        success: false,
        message: `Select no more than ${allowedCategories.length} preferred categories.`,
      });
    }

    if (
      preferredCategories !== undefined &&
      new Set(preferredCategories).size !== preferredCategories.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Preferred categories must not contain duplicates.",
      });
    }

    if (
      preferredCategories !== undefined &&
      preferredCategories.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Select at least one preferred category.",
      });
    }

    if (skills !== undefined && (!Array.isArray(skills) || skills.length > 20 || !skills.every((item) => typeof item === "string" && item.trim().length > 0 && item.trim().length <= 80) || new Set(skills.map((item) => item.trim().toLowerCase())).size !== skills.length)) {
      return res.status(400).json({ success: false, message: "Enter up to 20 unique skills, each 1–80 characters." });
    }

    if (learningGoals !== undefined && (!Array.isArray(learningGoals) || learningGoals.length > 10 || !learningGoals.every((item) => typeof item === "string" && item.trim().length > 0 && item.trim().length <= 120) || new Set(learningGoals.map((item) => item.trim().toLowerCase())).size !== learningGoals.length)) {
      return res.status(400).json({ success: false, message: "Enter up to 10 unique learning goals, each 1–120 characters." });
    }

    if (targetRole !== undefined && (typeof targetRole !== "string" || targetRole.trim().length > 120)) {
      return res.status(400).json({ success: false, message: "Target role must be 120 characters or fewer." });
    }

    if (preferredLearningStyle !== undefined && !allowedLearningStyles.includes(preferredLearningStyle)) {
      return res.status(400).json({ success: false, message: "Invalid preferred learning style." });
    }

    const updates = {};

    if (educationLevel !== undefined) {
      updates["educationProfile.educationLevel"] = educationLevel;
    }

    if (stream !== undefined) {
      updates["educationProfile.stream"] = stream;
    }

    if (specialization !== undefined) {
      updates["educationProfile.specialization"] =
        specialization.trim();
    }

    if (preferredCategories !== undefined) {
      updates["educationProfile.preferredCategories"] =
        preferredCategories;
    }

    if (preferredRegion !== undefined) {
      updates["educationProfile.preferredRegion"] =
        preferredRegion.trim();
    }
    if (skills !== undefined) {
      updates["educationProfile.skills"] = skills.map((item) => item.trim());
    }
    if (learningGoals !== undefined) {
      updates["educationProfile.learningGoals"] = learningGoals.map((item) => item.trim());
    }
    if (targetRole !== undefined) {
      updates["educationProfile.targetRole"] = targetRole.trim();
    }
    if (preferredLearningStyle !== undefined) {
      updates["educationProfile.preferredLearningStyle"] = preferredLearningStyle;
    }

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $set: updates },
      {
        new: true,
        runValidators: true,
      }
    ).select("educationProfile");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.json({
      success: true,
      message: "Education profile updated successfully.",
      educationProfile: user.educationProfile,
    });
  } catch (error) {
    console.error("Education profile update error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to update education profile.",
    });
  }
});


module.exports = router;
