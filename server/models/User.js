
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const educationProfileSchema = new mongoose.Schema(
  {
    educationLevel: {
      type: String,
      enum: [
        "School",
        "Undergraduate",
        "Postgraduate",
        "Doctoral",
        "Other",
      ],
      default: "Undergraduate",
    },

    stream: {
      type: String,
      enum: [
        "Engineering & Technology",
        "Medical & Healthcare",
        "Business & Commerce",
        "Law & Political Science",
        "Science & Research",
        "Arts & Humanities",
        "Education",
        "Other",
      ],
      default: "Other",
    },

    specialization: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },

    preferredCategories: {
      type: [String],
      default: ["Industry News", "Student Opportunities"],
      validate: {
        validator: (categories) =>
          categories.length <= 5 && new Set(categories).size === categories.length,
        message: "Preferred categories must contain up to five unique values.",
      },
    },

    preferredRegion: {
      type: String,
      maxlength: 100,
      default: "India",
      trim: true,
    },
  },
  {
    _id: false,
  }
);

const notificationPreferencesSchema = new mongoose.Schema(
  {
    taskReminders: { type: Boolean, default: true },
    routineReminders: { type: Boolean, default: true },
    estimatedTimeAlerts: { type: Boolean, default: true },
    nextTaskAlerts: { type: Boolean, default: true },
    reminderSound: { type: Boolean, default: false },
    snoozeDuration: {
      type: String,
      enum: ["5", "10", "15", "30"],
      default: "10",
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    timeZone: {
      type: String,
      maxlength: 100,
      default: "Asia/Kolkata",
      trim: true,
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false,
    },

    notificationPreferences: {
      type: notificationPreferencesSchema,
      default: () => ({}),
    },

    educationProfile: {
      type: educationProfileSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare entered password with hashed password
userSchema.methods.comparePassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model("User", userSchema);
