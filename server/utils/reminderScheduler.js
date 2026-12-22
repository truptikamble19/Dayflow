
const Task = require("../models/Task");
const Routine = require("../models/Routine");
const NotificationLog = require("../models/NotificationLog");
const sendPushNotification = require("./sendPushNotification");

const TIME_ZONE = "Asia/Kolkata";
const CHECK_INTERVAL = 10 * 1000;

let schedulerInterval = null;
let isChecking = false;

// Get the current date and time in Asia/Kolkata.
const getIndiaDateTime = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  };
};

// Send a notification only once for its unique reminder key.
const sendOnce = async ({
  userId,
  dedupeKey,
  type,
  title,
  body,
}) => {
  let reservation;

  try {
    // Reserve the unique reminder before sending it.
    reservation = await NotificationLog.create({
      userId,
      dedupeKey,
      type,
      title,
      body,
      status: "sent",
    });
  } catch (error) {
    // Duplicate key means this reminder was already processed.
    if (error.code === 11000) {
      return;
    }

    console.error("Notification reservation failed:", error);
    return;
  }

  try {
    const result = await sendPushNotification(userId, {
      title,
      body,
      url: "/",
    });

    if (!result || result.sent === 0) {
      await NotificationLog.deleteOne({
        _id: reservation._id,
      });

      console.log("Notification not delivered; reservation released:", dedupeKey);
      return;
    }

    console.log("Push notification sent:", {
      type,
      title,
      sent: result.sent,
      failed: result.failed,
    });
  } catch (error) {
    await NotificationLog.deleteOne({
      _id: reservation._id,
    });

    console.error("Notification delivery failed:", error);
  }
};

// 1. Scheduled task reminders.
const checkScheduledTasks = async (date, time) => {
  const tasks = await Task.find({
    dueDate: date,
    time: { $lte: time, $ne: "" },
    completed: false,
  });

  for (const task of tasks) {
    const dedupeKey =
      `task-scheduled:${task._id}:${task.dueDate}:${task.time}`;

    await sendOnce({
      userId: task.user,
      dedupeKey,
      type: "scheduled-task",
      title: "Task Reminder",
      body: `It's time to work on "${task.title}".`,
    });
  }
};

// 2. Estimated-time alerts.
const checkEstimatedTime = async () => {
  const tasks = await Task.find({
    completed: false,
    timerStatus: "running",
    estimatedDuration: { $gt: 0 },
    lastTimerStartedAt: { $ne: null },
  });

  const now = Date.now();

  for (const task of tasks) {
    const startedAt = new Date(task.lastTimerStartedAt).getTime();

    if (!Number.isFinite(startedAt)) continue;

    const currentSessionSeconds = Math.max(
      0,
      Math.floor((now - startedAt) / 1000)
    );

    const totalSeconds =
      (task.totalTimeSpentSeconds || 0) + currentSessionSeconds;

    const estimatedSeconds = task.estimatedDuration * 60;

    if (totalSeconds < estimatedSeconds) continue;

    const dedupeKey =
      `task-estimate:${task._id}:${task.estimatedDuration}`;

    await sendOnce({
      userId: task.user,
      dedupeKey,
      type: "estimated-time",
      title: "Estimated Time Is Up",
      body: `Your estimated time for "${task.title}" has ended.`,
    });
  }
};

// 3. Daily routine reminders.
const checkRoutineReminders = async (date, time) => {
  const routines = await Routine.find({
    time: { $lte: time, $ne: "" },
    completedDates: { $ne: date },
  });

  for (const routine of routines) {
    const dedupeKey =
      `routine:${routine._id}:${date}:${routine.time}`;

    await sendOnce({
      userId: routine.user,
      dedupeKey,
      type: "routine",
      title: "Daily Routine Reminder",
      body: `It's time for "${routine.title}".`,
    });
  }
};

// Run all reminder checks.
const checkAllReminders = async () => {
  if (isChecking) return;

  isChecking = true;

  try {
    const { date, time } = getIndiaDateTime();

    await checkScheduledTasks(date, time);
    await checkEstimatedTime();
    await checkRoutineReminders(date, time);
  } catch (error) {
    console.error("Reminder scheduler error:", error);
  } finally {
    isChecking = false;
  }
};

// Start the background scheduler.
const startReminderScheduler = () => {
  if (schedulerInterval) {
    console.log("Reminder scheduler is already running.");
    return;
  }

  console.log("Dayflow reminder scheduler started.");
  console.log("Reminder timezone:", TIME_ZONE);

  checkAllReminders();

  schedulerInterval = setInterval(
    checkAllReminders,
    CHECK_INTERVAL
  );
};

module.exports = startReminderScheduler;
