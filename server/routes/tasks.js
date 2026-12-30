
const express = require("express");
const mongoose = require("mongoose");
const Task = require("../models/Task");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");
const isValidDateString = require("../utils/dateValidation");
const isValidTimeString = require("../utils/timeValidation");
const getCurrentDateInTimeZone = require("../utils/currentDateInTimeZone");
const { parsePaginationQuery, buildPagination } = require("../utils/pagination");

const router = express.Router();

const TASK_TEXT_LIMITS = { title: 200, description: 5000, category: 80 };

// Helper: Find a task belonging to the logged-in user
async function getUserTask(taskId, userId) {
  if (!mongoose.Types.ObjectId.isValid(taskId)) {
    return null;
  }

  return Task.findOne({
    _id: taskId,
    user: userId
  });
}

// GET tasks for the logged-in user. Pagination is opt-in so existing clients
// continue receiving the original complete response by default.
router.get("/", protect, async (req, res) => {
  try {
    const pagination = parsePaginationQuery(req.query);
    if (pagination.error) {
      return res.status(400).json({ success: false, message: pagination.error });
    }

    let taskQuery = Task.find({ user: req.userId }).sort({ dueDate: 1, createdAt: -1, _id: 1 });
    if (pagination.enabled) {
      taskQuery = taskQuery.skip(pagination.skip).limit(pagination.limit);
      const [tasks, total] = await Promise.all([
        taskQuery,
        Task.countDocuments({ user: req.userId }),
      ]);
      return res.json({
        success: true,
        tasks,
        pagination: buildPagination(pagination.page, pagination.limit, total),
      });
    }

    const tasks = await taskQuery;
    return res.json({ success: true, tasks });
  } catch (error) {
    console.error("Fetch tasks error:", error);
    res.status(500).json({ message: "Failed to fetch tasks." });
  }
});

// CREATE a new task
router.post("/", protect, async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
    const {
      title,
      description,
      category,
      dueDate,
      time,
      priority,
      estimatedDuration
    } = body;

    if (typeof title !== "string" || !title.trim() || !isValidDateString(dueDate)) {
      return res.status(400).json({
        message: "Task title and a valid due date (YYYY-MM-DD) are required."
      });
    }

    const invalidStringField = ["description", "category", "time"].find(
      (field) => body[field] !== undefined && typeof body[field] !== "string"
    );
    if (invalidStringField) {
      return res.status(400).json({
        message: `Task ${invalidStringField} must be a string.`
      });
    }

    const oversizedCreateField = Object.entries(TASK_TEXT_LIMITS).find(
      ([field, limit]) => typeof body[field] === "string" && body[field].length > limit
    );
    if (oversizedCreateField) {
      return res.status(400).json({
        message: `Task ${oversizedCreateField[0]} must be no more than ${oversizedCreateField[1]} characters.`
      });
    }

    if (time !== undefined && time !== "" && !isValidTimeString(time)) {
      return res.status(400).json({ message: "Task time must use 24-hour HH:mm format." });
    }

    if (
      priority !== undefined &&
      !["Low", "Medium", "High"].includes(priority)
    ) {
      return res.status(400).json({
        message: "Priority must be Low, Medium, or High."
      });
    }

    if (
      estimatedDuration !== undefined &&
      estimatedDuration !== null &&
      ((typeof estimatedDuration !== "number" && typeof estimatedDuration !== "string") ||
        (typeof estimatedDuration === "string" && !estimatedDuration.trim()) ||
        !Number.isFinite(Number(estimatedDuration)) ||
        Number(estimatedDuration) < 1)
    ) {
      return res.status(400).json({
        message: "Estimated duration must be at least 1 minute."
      });
    }

    const currentUser = await User.findById(req.userId).select("timeZone");
    const today = getCurrentDateInTimeZone(currentUser?.timeZone);
    if (dueDate < today) {
      return res.status(400).json({
        message: "Tasks cannot be scheduled for a past date."
      });
    }

    const task = await Task.create({
      user: req.userId,
      title: title.trim(),
      description,
      category,
      dueDate,
      time,
      priority,
      estimatedDuration:
        estimatedDuration === undefined || estimatedDuration === null
          ? null
          : Number(estimatedDuration)
    });

    res.status(201).json({
      success: true,
      message: "Task created successfully.",
      task
    });
  } catch (error) {
    console.error("Create task error:", error);
    res.status(500).json({
      message: "Failed to create task."
    });
  }
});

// UPDATE a task
router.put("/:id", protect, async (req, res) => {
  try {
    const allowedFields = [
      "title",
      "description",
      "category",
      "dueDate",
      "time",
      "priority",
      "completed",
      "estimatedDuration"
    ];

    const updates = {};

    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates[field] = body[field];
      }
    }

    if (
      updates.title !== undefined &&
      (typeof updates.title !== "string" || !updates.title.trim())
    ) {
      return res.status(400).json({
        message: "Task title cannot be empty."
      });
    }

    const invalidStringField = ["description", "category", "dueDate", "time"].find(
      (field) => updates[field] !== undefined && typeof updates[field] !== "string"
    );
    if (invalidStringField) {
      return res.status(400).json({
        message: `Task ${invalidStringField} must be a string.`
      });
    }

    const oversizedUpdateField = Object.entries(TASK_TEXT_LIMITS).find(
      ([field, limit]) => typeof updates[field] === "string" && updates[field].length > limit
    );
    if (oversizedUpdateField) {
      return res.status(400).json({
        message: `Task ${oversizedUpdateField[0]} must be no more than ${oversizedUpdateField[1]} characters.`
      });
    }

    if (updates.dueDate !== undefined && !isValidDateString(updates.dueDate)) {
      return res.status(400).json({
        message: "Task due date must be a valid date in YYYY-MM-DD format."
      });
    }

    if (updates.dueDate !== undefined) {
      const currentUser = await User.findById(req.userId).select("timeZone");
      const today = getCurrentDateInTimeZone(currentUser?.timeZone);
      if (updates.dueDate < today) {
        return res.status(400).json({
          message: "Tasks cannot be scheduled for a past date."
        });
      }
    }

    if (updates.time !== undefined && updates.time !== "" && !isValidTimeString(updates.time)) {
      return res.status(400).json({ message: "Task time must use 24-hour HH:mm format." });
    }

    if (
      updates.priority !== undefined &&
      !["Low", "Medium", "High"].includes(updates.priority)
    ) {
      return res.status(400).json({
        message: "Priority must be Low, Medium, or High."
      });
    }

    if (
      updates.estimatedDuration !== undefined &&
      updates.estimatedDuration !== null
    ) {
      if (
        (typeof updates.estimatedDuration !== "number" &&
          typeof updates.estimatedDuration !== "string") ||
        (typeof updates.estimatedDuration === "string" &&
          !updates.estimatedDuration.trim()) ||
        !Number.isFinite(Number(updates.estimatedDuration)) ||
        Number(updates.estimatedDuration) < 1
      ) {
        return res.status(400).json({
          message: "Estimated duration must be at least 1 minute."
        });
      }

      updates.estimatedDuration = Number(updates.estimatedDuration);
    }

    if (updates.completed !== undefined &&
        typeof updates.completed !== "boolean") {
      return res.status(400).json({
        message: "Invalid completion status."
      });
    }

    const task = await getUserTask(req.params.id, req.userId);

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    if (updates.completed === true) {
      updates.completedAt = new Date();

      // Completion and timer start must compete on the same persisted state.
      // Whichever conditional update wins prevents the other transition.
      const completedTask = await Task.findOneAndUpdate(
        {
          _id: task._id,
          user: req.userId,
          timerStatus: "idle"
        },
        { $set: updates },
        { new: true, runValidators: true }
      );

      if (!completedTask) {
        const currentTask = await getUserTask(req.params.id, req.userId);
        if (!currentTask) {
          return res.status(404).json({ message: "Task not found." });
        }

        return res.status(409).json({
          message: currentTask.timerStatus !== "idle"
            ? "Stop the task timer before completing this task."
            : "Task changed before it could be completed. Refresh and try again."
        });
      }

      return res.json({
        success: true,
        message: "Task updated successfully.",
        task: completedTask
      });
    }

    if (updates.completed === false) {
      updates.completedAt = null;
    }

    Object.assign(task, updates);
    await task.save();

    res.json({
      success: true,
      message: "Task updated successfully.",
      task
    });
  } catch (error) {
    console.error("Update task error:", error);
    res.status(500).json({
      message: "Failed to update task."
    });
  }
});

// START TIMER
router.post("/:id/timer/start", protect, async (req, res) => {
  try {
    const task = await getUserTask(req.params.id, req.userId);

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    if (task.completed) {
      return res.status(400).json({
        message: "Cannot start a completed task."
      });
    }

    if (task.timerStatus !== "idle") {
      return res.status(400).json({
        message: "Timer is already started or paused. Use resume if paused."
      });
    }

    const now = new Date();
    const updatedTask = await Task.findOneAndUpdate(
      { _id: task._id, user: req.userId, completed: false, timerStatus: "idle" },
      {
        $push: { timeSessions: { startedAt: now, endedAt: null, durationSeconds: 0 } },
        $set: { timerStatus: "running", lastTimerStartedAt: now }
      },
      { new: true, runValidators: true }
    );

    if (!updatedTask) {
      return res.status(409).json({
        message: "Task timer changed before it could be started. Refresh and try again."
      });
    }

    res.json({ success: true, message: "Timer started successfully.", task: updatedTask });
  } catch (error) {
    console.error("Start timer error:", error);
    res.status(500).json({
      message: "Failed to start timer."
    });
  }
});

// PAUSE TIMER
router.post("/:id/timer/pause", protect, async (req, res) => {
  try {
    const task = await getUserTask(req.params.id, req.userId);

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    if (task.timerStatus !== "running") {
      return res.status(400).json({
        message: "Timer is not running."
      });
    }

    const session = task.timeSessions[task.timeSessions.length - 1];
    if (!session || session.endedAt || !task.lastTimerStartedAt) {
      return res.status(409).json({ message: "The active timer session is inconsistent. Refresh before continuing." });
    }

    const now = new Date();
    const elapsedSeconds = Math.max(0, Math.floor((now - session.startedAt) / 1000));
    const updatedTask = await Task.findOneAndUpdate(
      {
        _id: task._id,
        user: req.userId,
        timerStatus: "running",
        lastTimerStartedAt: task.lastTimerStartedAt,
        timeSessions: { $elemMatch: { startedAt: session.startedAt, endedAt: null } }
      },
      {
        $set: {
          "timeSessions.$.endedAt": now,
          "timeSessions.$.durationSeconds": elapsedSeconds,
          timerStatus: "paused",
          lastTimerStartedAt: null
        },
        $inc: { totalTimeSpentSeconds: elapsedSeconds }
      },
      { new: true, runValidators: true }
    );

    if (!updatedTask) {
      return res.status(409).json({ message: "Task timer changed before it could be paused. Refresh and try again." });
    }

    res.json({ success: true, message: "Timer paused successfully.", task: updatedTask });
  } catch (error) {
    console.error("Pause timer error:", error);
    res.status(500).json({
      message: "Failed to pause timer."
    });
  }
});

// RESUME TIMER
router.post("/:id/timer/resume", protect, async (req, res) => {
  try {
    const task = await getUserTask(req.params.id, req.userId);

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    if (task.completed) {
      return res.status(400).json({
        message: "Cannot resume a completed task."
      });
    }

    if (task.timerStatus !== "paused") {
      return res.status(400).json({
        message: "Only a paused timer can be resumed."
      });
    }

    const now = new Date();
    const updatedTask = await Task.findOneAndUpdate(
      { _id: task._id, user: req.userId, completed: false, timerStatus: "paused" },
      {
        $push: { timeSessions: { startedAt: now, endedAt: null, durationSeconds: 0 } },
        $set: { timerStatus: "running", lastTimerStartedAt: now }
      },
      { new: true, runValidators: true }
    );

    if (!updatedTask) {
      return res.status(409).json({ message: "Task timer changed before it could be resumed. Refresh and try again." });
    }

    res.json({ success: true, message: "Timer resumed successfully.", task: updatedTask });
  } catch (error) {
    console.error("Resume timer error:", error);
    res.status(500).json({
      message: "Failed to resume timer."
    });
  }
});

// STOP TIMER
router.post("/:id/timer/stop", protect, async (req, res) => {
  try {
    const task = await getUserTask(req.params.id, req.userId);

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    if (task.timerStatus === "idle") {
      return res.status(400).json({
        message: "Timer is already stopped."
      });
    }

    let updatedTask;

    if (task.timerStatus === "running") {
      const session = task.timeSessions[task.timeSessions.length - 1];
      if (!session || session.endedAt || !task.lastTimerStartedAt) {
        return res.status(409).json({ message: "The active timer session is inconsistent. Refresh before continuing." });
      }

      const now = new Date();
      const elapsedSeconds = Math.max(0, Math.floor((now - session.startedAt) / 1000));
      updatedTask = await Task.findOneAndUpdate(
        {
          _id: task._id,
          user: req.userId,
          timerStatus: "running",
          lastTimerStartedAt: task.lastTimerStartedAt,
          timeSessions: { $elemMatch: { startedAt: session.startedAt, endedAt: null } }
        },
        {
          $set: {
            "timeSessions.$.endedAt": now,
            "timeSessions.$.durationSeconds": elapsedSeconds,
            timerStatus: "idle",
            lastTimerStartedAt: null
          },
          $inc: { totalTimeSpentSeconds: elapsedSeconds }
        },
        { new: true, runValidators: true }
      );
    } else {
      updatedTask = await Task.findOneAndUpdate(
        { _id: task._id, user: req.userId, timerStatus: "paused" },
        { $set: { timerStatus: "idle", lastTimerStartedAt: null } },
        { new: true, runValidators: true }
      );
    }

    if (!updatedTask) {
      return res.status(409).json({ message: "Task timer changed before it could be stopped. Refresh and try again." });
    }

    res.json({ success: true, message: "Timer stopped successfully.", task: updatedTask });
  } catch (error) {
    console.error("Stop timer error:", error);
    res.status(500).json({
      message: "Failed to stop timer."
    });
  }
});

// DELETE a task
router.delete("/:id", protect, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    const task = await Task.findOneAndDelete({
      _id: req.params.id,
      user: req.userId
    });

    if (!task) {
      return res.status(404).json({
        message: "Task not found."
      });
    }

    res.json({
      success: true,
      message: "Task deleted successfully."
    });
  } catch (error) {
    console.error("Delete task error:", error);
    res.status(500).json({
      message: "Failed to delete task."
    });
  }
});

module.exports = router;
