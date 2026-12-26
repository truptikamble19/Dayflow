function getScheduledTimestamp(task) {
  if (
    typeof task?.dueDate !== "string" ||
    typeof task?.time !== "string"
  ) {
    return null;
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(task.dueDate);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(task.time);
  if (!dateMatch || !timeMatch) return null;

  const [, year, month, day] = dateMatch.map(Number);
  const [, hour, minute] = timeMatch.map(Number);
  const scheduled = new Date(year, month - 1, day, hour, minute);

  // Reject dates JavaScript would otherwise normalize, such as February 31.
  if (
    scheduled.getFullYear() !== year ||
    scheduled.getMonth() !== month - 1 ||
    scheduled.getDate() !== day ||
    scheduled.getHours() !== hour ||
    scheduled.getMinutes() !== minute
  ) {
    return null;
  }

  return scheduled.getTime();
}

export function getNextScheduledTask(tasks, completedTaskId, now = new Date()) {
  const nowTimestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(nowTimestamp) || !Array.isArray(tasks)) return null;

  return tasks
    .filter((task) => {
      if (!task || task.id === completedTaskId || task.completed) return false;
      const scheduledAt = getScheduledTimestamp(task);
      return scheduledAt !== null && scheduledAt >= nowTimestamp;
    })
    .sort(
      (first, second) =>
        getScheduledTimestamp(first) - getScheduledTimestamp(second)
    )[0] || null;
}
