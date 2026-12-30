const Task = require("../models/Task");
const Routine = require("../models/Routine");
const User = require("../models/User");
const NotificationLog = require("../models/NotificationLog");
const sendPushNotification = require("./sendPushNotification");
const { createNotificationSender } = require("./notificationDelivery");

const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const CHECK_INTERVAL = 10 * 1000;

let schedulerInterval = null;
let activeCheckPromise = null;

const sendOnce = createNotificationSender({
  NotificationLog,
  sendPushNotification,
});

const getDateTimeForTimeZone = (timeZone, date = new Date()) => {
  let resolvedTimeZone = timeZone || DEFAULT_TIME_ZONE;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: resolvedTimeZone });
  } catch {
    resolvedTimeZone = DEFAULT_TIME_ZONE;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: resolvedTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = {};
  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  };
};

// Group account IDs by their saved IANA time zone. Older accounts without a
// preference continue using the app's original India time zone.
const getNotificationPreferencesByUserIds = async (userIds) => {
  if (!userIds.length) return new Map();

  const users = await User.find({ _id: { $in: userIds } })
    .select("_id notificationPreferences");

  return new Map(users.map((user) => [
    String(user._id),
    user.notificationPreferences || {},
  ]));
};

const isPreferenceEnabled = (preferencesByUserId, userId, preference) =>
  preferencesByUserId.get(String(userId))?.[preference] !== false;

const getUsersByTimeZone = async () => {
  const users = await User.find({}).select("_id timeZone");
  const groups = new Map();

  for (const user of users) {
    const timeZone = user.timeZone || DEFAULT_TIME_ZONE;
    if (!groups.has(timeZone)) groups.set(timeZone, []);
    groups.get(timeZone).push(user._id);
  }

  return groups;
};

// Process reminder records independently: one failed reservation must not
// prevent later tasks or routines from being considered.
const runReminderItems = async (items, processItem, checkName, logger = console) => {
  for (const item of items) {
    try {
      await processItem(item);
    } catch (error) {
      logger.error(`${checkName} failed for reminder ${item._id || "unknown"}:`, error);
    }
  }
};

// Run each time-zone group independently so one account region's database
// or delivery failure cannot suppress reminders for every other region.
const runTimeZoneChecks = async (
  usersByTimeZone,
  checkTimeZone,
  checkName,
  logger = console
) => {
  for (const [timeZone, userIds] of usersByTimeZone) {
    try {
      await checkTimeZone(timeZone, userIds);
    } catch (error) {
      logger.error(`${checkName} failed for time zone ${timeZone}:`, error);
    }
  }
};

// 1. Scheduled task reminders, evaluated against each owner's local date/time.
const checkScheduledTasks = async (usersByTimeZone) => {
  await runTimeZoneChecks(
    usersByTimeZone,
    async (timeZone, userIds) => {
      const { date, time } = getDateTimeForTimeZone(timeZone);

      const preferencesByUserId = await getNotificationPreferencesByUserIds(userIds);
      const tasks = await Task.find({
        user: { $in: userIds },
        dueDate: date,
        time: { $lte: time, $ne: "" },
        completed: false,
      });

      await runReminderItems(tasks, async (task) => {
        if (!isPreferenceEnabled(preferencesByUserId, task.user, "taskReminders")) return;
        const dedupeKey = `task-scheduled:${task._id}:${task.dueDate}:${task.time}`;
        await sendOnce({
          userId: task.user, dedupeKey, type: "scheduled-task",
          title: "Task Reminder", body: `It's time to work on "${task.title}".`,
        });
      }, "Scheduled task reminder");
    },
    "Scheduled task reminder check"
  );
};

// 2. Estimated-time alerts.
const checkEstimatedTime = async () => {
  const tasks = await Task.find({
    completed: false,
    timerStatus: "running",
    estimatedDuration: { $gt: 0 },
    lastTimerStartedAt: { $ne: null },
  });

  const preferencesByUserId = await getNotificationPreferencesByUserIds(
    [...new Set(tasks.map((task) => String(task.user))) ]
  );
  const now = Date.now();

  await runReminderItems(tasks, async (task) => {
    if (!isPreferenceEnabled(preferencesByUserId, task.user, "estimatedTimeAlerts")) return;
    const startedAt = new Date(task.lastTimerStartedAt).getTime();
    if (!Number.isFinite(startedAt)) return;
    const currentSessionSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
    const totalSeconds = (task.totalTimeSpentSeconds || 0) + currentSessionSeconds;
    if (totalSeconds < task.estimatedDuration * 60) return;
    const dedupeKey = `task-estimate:${task._id}:${task.estimatedDuration}`;
    await sendOnce({
      userId: task.user, dedupeKey, type: "estimated-time",
      title: "Estimated Time Is Up",
      body: `Your estimated time for "${task.title}" has ended.`,
    });
  }, "Estimated-time reminder");
};

// 3. Daily routine reminders, evaluated in each owner's local time zone.
const checkRoutineReminders = async (usersByTimeZone) => {
  await runTimeZoneChecks(
    usersByTimeZone,
    async (timeZone, userIds) => {
      const { date, time } = getDateTimeForTimeZone(timeZone);

      const preferencesByUserId = await getNotificationPreferencesByUserIds(userIds);
      const routines = await Routine.find({
        user: { $in: userIds },
        time: { $lte: time, $ne: "" },
        completedDates: { $ne: date },
      });

      await runReminderItems(routines, async (routine) => {
        if (!isPreferenceEnabled(preferencesByUserId, routine.user, "routineReminders")) return;
        const dedupeKey = `routine:${routine._id}:${date}:${routine.time}`;
        await sendOnce({
          userId: routine.user, dedupeKey, type: "routine",
          title: "Daily Routine Reminder", body: `It's time for "${routine.title}".`,
        });
      }, "Routine reminder");
    },
    "Routine reminder check"
  );
};

// Keep independent reminder categories running when another category or the
// account-time-zone lookup fails. The next scheduler tick retries failed work.
const runReminderChecks = async ({
  getUsersByTimeZone: loadUsersByTimeZone,
  checkScheduledTasks: runScheduledTasks,
  checkEstimatedTime: runEstimatedTime,
  checkRoutineReminders: runRoutineReminders,
  logger = console,
}) => {
  let usersByTimeZone = null;

  try {
    usersByTimeZone = await loadUsersByTimeZone();
  } catch (error) {
    logger.error("Unable to load reminder time zones:", error);
  }

  if (usersByTimeZone) {
    try {
      await runScheduledTasks(usersByTimeZone);
    } catch (error) {
      logger.error("Scheduled task reminder check failed:", error);
    }
  }

  try {
    await runEstimatedTime();
  } catch (error) {
    logger.error("Estimated-time reminder check failed:", error);
  }

  if (usersByTimeZone) {
    try {
      await runRoutineReminders(usersByTimeZone);
    } catch (error) {
      logger.error("Routine reminder check failed:", error);
    }
  }
};

// Run all reminder checks.
const checkAllReminders = () => {
  if (activeCheckPromise) return activeCheckPromise;

  activeCheckPromise = runReminderChecks({
    getUsersByTimeZone,
    checkScheduledTasks,
    checkEstimatedTime,
    checkRoutineReminders,
  }).finally(() => {
    activeCheckPromise = null;
  });

  return activeCheckPromise;
};


// Stop future ticks and wait for any in-flight reminder check before the
// database connection is closed during process shutdown.
const stopReminderScheduler = async () => {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }

  if (activeCheckPromise) {
    await activeCheckPromise;
  }
};

// Start the background scheduler.
const startReminderScheduler = () => {
  if (schedulerInterval) {
    console.log("Reminder scheduler is already running.");
    return;
  }

  console.log("Dayflow reminder scheduler started.");
  console.log("Reminder time zones are resolved per account.");

  checkAllReminders();

  schedulerInterval = setInterval(
    checkAllReminders,
    CHECK_INTERVAL
  );
};

module.exports = startReminderScheduler;
module.exports.stopReminderScheduler = stopReminderScheduler;
module.exports.getDateTimeForTimeZone = getDateTimeForTimeZone;
module.exports.runReminderChecks = runReminderChecks;
module.exports.runTimeZoneChecks = runTimeZoneChecks;
module.exports.runReminderItems = runReminderItems;
module.exports.getNotificationPreferencesByUserIds = getNotificationPreferencesByUserIds;
module.exports.isPreferenceEnabled = isPreferenceEnabled;
