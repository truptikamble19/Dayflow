function dedupeByLink(items = []) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.link || seen.has(item.link)) return false;
    seen.add(item.link);
    return true;
  });
}

function buildPulseSearchQuery({
  categoryTopic,
  streamTopic,
  specialization = "",
  region = "India"
}) {
  const specializationTerm = String(specialization)
    .trim()
    .replace(/["']/g, "")
    .replace(/\s+/g, " ");
  const audienceTerms = [
    String(streamTopic || "").trim(),
    specializationTerm ? `"${specializationTerm}"` : ""
  ].filter(Boolean);

  return [
    categoryTopic,
    audienceTerms.length ? `(${audienceTerms.join(" OR ")})` : "",
    String(region || "India").trim(),
  ].filter(Boolean).join(" ");
}

function getPulseRetryAfterMs(retryAfter, now = Date.now()) {
  const header = String(retryAfter || "").trim();
  if (!header) return null;

  const seconds = Number(header);
  const retryAt = Date.parse(header);
  const requestedDelay = Number.isFinite(seconds)
    ? seconds * 1000
    : Number.isFinite(retryAt)
      ? Math.max(0, retryAt - now)
      : null;

  return requestedDelay === null ? null : Math.max(0, requestedDelay);
}

function getPulseRetryDelay(retryAfter, attempt = 0, now = Date.now()) {
  const requestedDelay = getPulseRetryAfterMs(retryAfter, now);
  if (requestedDelay !== null) {
    // Do not retry before the upstream asks. Long waits are handled by cache cooldown.
    return requestedDelay > 5000 ? null : requestedDelay;
  }

  return Math.min(5000, 500 * (Math.max(0, attempt) + 1));
}

function getEmptyFeedCategories(categories = [], feedResults = []) {
  return feedResults.flatMap((result, index) =>
    !result?.error && Array.isArray(result?.items) && result.items.length === 0
      ? [categories[index]]
      : []
  );
}

function createConcurrencyLimiter(limit = 2) {
  const maxConcurrent = Math.max(1, Math.floor(Number(limit) || 1));
  const queue = [];
  let active = 0;

  function startNext() {
    if (active >= maxConcurrent || queue.length === 0) return;

    const { task, resolve, reject } = queue.shift();
    active += 1;

    Promise.resolve()
      .then(task)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        startNext();
      });
  }

  return function runWithLimit(task) {
    return new Promise((resolve, reject) => {
      queue.push({ task, resolve, reject });
      startNext();
    });
  };
}

module.exports = {
  dedupeByLink,
  buildPulseSearchQuery,
  createConcurrencyLimiter,
  getPulseRetryAfterMs,
  getPulseRetryDelay,
  getEmptyFeedCategories
};
