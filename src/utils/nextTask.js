export function getNextScheduledTask(tasks, completedTaskId, now = new Date()) {
  const nowTimestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(nowTimestamp) || !Array.isArray(tasks)) return null;

  return tasks
    .filter((task) => {
      if (!task || task.id === completedTaskId || task.completed) return false;
      if (typeof task.dueDate !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(task.dueDate)) return false;
      if (typeof task.time !== "string" || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(task.time)) return false;

      const scheduledAt = new Date(`${task.dueDate}T${task.time}:00`).getTime();
      return Number.isFinite(scheduledAt) && scheduledAt >= nowTimestamp;
    })
    .sort((first, second) => {
      const firstTime = new Date(`${first.dueDate}T${first.time}:00`).getTime();
      const secondTime = new Date(`${second.dueDate}T${second.time}:00`).getTime();
      return firstTime - secondTime;
    })[0] || null;
}
