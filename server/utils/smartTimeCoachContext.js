const MAX_SMART_COACH_TASKS = 50;
const MAX_TASK_DESCRIPTION_LENGTH = 500;

const buildSmartTimeCoachContext = (tasks) => {
  if (!Array.isArray(tasks)) return [];

  return tasks
    .filter((task) => task && typeof task === "object" && task.completed !== true)
    .slice(0, MAX_SMART_COACH_TASKS)
    .map((task) => ({
      title: task.title,
      description: typeof task.description === "string"
        ? task.description.slice(0, MAX_TASK_DESCRIPTION_LENGTH)
        : "",
      category: task.category,
      dueDate: task.dueDate,
      time: task.time,
      priority: task.priority,
      estimatedDuration: task.estimatedDuration,
      totalTimeSpentSeconds: task.totalTimeSpentSeconds
    }));
};

module.exports = buildSmartTimeCoachContext;
module.exports.MAX_SMART_COACH_TASKS = MAX_SMART_COACH_TASKS;
module.exports.MAX_TASK_DESCRIPTION_LENGTH = MAX_TASK_DESCRIPTION_LENGTH;
