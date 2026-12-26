const DEFAULT_TIME_ZONE = "Asia/Kolkata";

function getCurrentDateInTimeZone(timeZone, date = new Date()) {
  let resolvedTimeZone = timeZone || DEFAULT_TIME_ZONE;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: resolvedTimeZone });
  } catch {
    resolvedTimeZone = DEFAULT_TIME_ZONE;
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolvedTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = {};
  for (const part of parts) values[part.type] = part.value;

  return `${values.year}-${values.month}-${values.day}`;
}

module.exports = getCurrentDateInTimeZone;
