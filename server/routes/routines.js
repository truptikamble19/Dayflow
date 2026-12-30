
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const MAX_ROUTINE_TITLE_LENGTH = 200;

const Routine = require("../models/Routine");
const authMiddleware = require("../middleware/authMiddleware");
const isValidDateString = require("../utils/dateValidation");
const isValidTimeString = require("../utils/timeValidation");
const { parsePaginationQuery, buildPagination } = require("../utils/pagination");

// GET routines for the logged-in user. Pagination is opt-in to preserve the
// existing response contract for current frontend clients.
router.get("/", authMiddleware, async (req, res) => {
  try {
    const pagination = parsePaginationQuery(req.query);
    if (pagination.error) {
      return res.status(400).json({ success: false, message: pagination.error });
    }

    let routineQuery = Routine.find({ user: req.userId }).sort({ createdAt: 1, _id: 1 });
    if (pagination.enabled) {
      routineQuery = routineQuery.skip(pagination.skip).limit(pagination.limit);
      const [routines, total] = await Promise.all([
        routineQuery,
        Routine.countDocuments({ user: req.userId }),
      ]);
      return res.json({
        success: true,
        routines,
        pagination: buildPagination(pagination.page, pagination.limit, total),
      });
    }

    const routines = await routineQuery;
    return res.json({ success: true, routines });
  } catch (error) {
    console.error("Fetch routines error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch routines." });
  }
});

// POST: Create a new routine activity
router.post("/", authMiddleware, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const { title, time } = body;

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Routine title is required.",
      });
    }
    if (title.length > MAX_ROUTINE_TITLE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Routine title must be no more than ${MAX_ROUTINE_TITLE_LENGTH} characters.`,
      });
    }

    if (time !== undefined && typeof time !== "string") {
      return res.status(400).json({
        success: false,
        message: "Routine time must be a string.",
      });
    }

    if (time !== undefined && time !== "" && !isValidTimeString(time)) {
      return res.status(400).json({ success: false, message: "Routine time must use 24-hour HH:mm format." });
    }

    const routine = await Routine.create({
      user: req.userId,
      title: title.trim(),
      time: time ?? "",
    });

    res.status(201).json({
      success: true,
      routine,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to create routine.",
    });
  }
});

// PUT: Update a routine or its completion for a particular date
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: "Routine not found.",
      });
    }

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const { title, time, date, completed } = body;
    const updates = {};
    const updateOperators = {};

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({
          success: false,
          message: "Routine title cannot be empty.",
        });
      }
      if (title.length > MAX_ROUTINE_TITLE_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `Routine title must be no more than ${MAX_ROUTINE_TITLE_LENGTH} characters.`,
        });
      }
      updates.title = title.trim();
    }

    if (time !== undefined) {
      if (typeof time !== "string") {
        return res.status(400).json({
          success: false,
          message: "Routine time must be a string.",
        });
      }
      if (time !== "" && !isValidTimeString(time)) {
        return res.status(400).json({ success: false, message: "Routine time must use 24-hour HH:mm format." });
      }
      updates.time = time;
    }

    if ((date !== undefined && completed === undefined) ||
        (date === undefined && completed !== undefined)) {
      return res.status(400).json({
        success: false,
        message: "A date and completion status are required together.",
      });
    }

    if (date !== undefined && completed !== undefined) {
      if (!isValidDateString(date)) {
        return res.status(400).json({
          success: false,
          message: "Invalid date format. Use YYYY-MM-DD.",
        });
      }

      if (typeof completed !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Invalid completion status.",
        });
      }

      updateOperators[completed ? "$addToSet" : "$pull"] = {
        completedDates: date,
      };
    }

    if (Object.keys(updates).length) {
      updateOperators.$set = updates;
    }

    if (!Object.keys(updateOperators).length) {
      const routine = await Routine.findOne({
        _id: req.params.id,
        user: req.userId,
      });
      if (!routine) {
        return res.status(404).json({
          success: false,
          message: "Routine not found.",
        });
      }
      return res.json({ success: true, routine });
    }

    // Use atomic array operators so simultaneous check-ins cannot add duplicate
    // dates or overwrite another request's completion for a different date.
    const routine = await Routine.findOneAndUpdate(
      {
        _id: req.params.id,
        user: req.userId,
      },
      updateOperators,
      { returnDocument: "after", runValidators: true }
    );

    if (!routine) {
      return res.status(404).json({
        success: false,
        message: "Routine not found.",
      });
    }

    res.json({
      success: true,
      routine,
    });
  } catch (error) {
    console.error("Update routine error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update routine.",
    });
  }
});

// DELETE: Remove a routine
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: "Routine not found.",
      });
    }

    const routine = await Routine.findOneAndDelete({
      _id: req.params.id,
      user: req.userId,
    });

    if (!routine) {
      return res.status(404).json({
        success: false,
        message: "Routine not found.",
      });
    }

    res.json({
      success: true,
      message: "Routine deleted successfully.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to delete routine.",
    });
  }
});

module.exports = router;
