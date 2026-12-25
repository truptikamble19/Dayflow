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

function getGoogleNewsLocale(region = "India") {
  const normalizedRegion = String(region || "India").trim().toLowerCase();

  const editions = [
    { matches: /\\b(india|in)\\b/, hl: "en-IN", gl: "IN", ceid: "IN:en" },
    { matches: /\\b(united states|usa|us)\\b/, hl: "en-US", gl: "US", ceid: "US:en" },
    { matches: /\\b(united kingdom|uk|britain)\\b/, hl: "en-GB", gl: "GB", ceid: "GB:en" },
    { matches: /\\b(canada)\\b/, hl: "en-CA", gl: "CA", ceid: "CA:en" },
    { matches: /\\b(australia)\\b/, hl: "en-AU", gl: "AU", ceid: "AU:en" },
    { matches: /\\b(germany|deutschland)\\b/, hl: "en-GB", gl: "DE", ceid: "DE:en" },
    { matches: /\\b(france)\\b/, hl: "en-GB", gl: "FR", ceid: "FR:en" },
    { matches: /\\b(singapore)\\b/, hl: "en-SG", gl: "SG", ceid: "SG:en" },
    { matches: /\\b(global|worldwide|international)\\b/, hl: "en-US", gl: "US", ceid: "US:en" },
    { matches: /\\b(japan|jp)\\b/, hl: "en-US", gl: "JP", ceid: "JP:en" },
    { matches: /\\b(new zealand|nz)\\b/, hl: "en-NZ", gl: "NZ", ceid: "NZ:en" },
    { matches: /\\b(south africa)\\b/, hl: "en-ZA", gl: "ZA", ceid: "ZA:en" },
    { matches: /\\b(ireland)\\b/, hl: "en-IE", gl: "IE", ceid: "IE:en" },
    { matches: /\\b(netherlands|holland)\\b/, hl: "en-GB", gl: "NL", ceid: "NL:en" },
    { matches: /\\b(spain)\\b/, hl: "en-GB", gl: "ES", ceid: "ES:en" },
    { matches: /\\b(italy)\\b/, hl: "en-GB", gl: "IT", ceid: "IT:en" },
    { matches: /\\b(united arab emirates|uae)\\b/, hl: "en-US", gl: "AE", ceid: "AE:en" },
    { matches: /\\b(south korea|republic of korea)\\b/, hl: "en-US", gl: "KR", ceid: "KR:en" },
    { matches: /\\b(malaysia)\\b/, hl: "en-US", gl: "MY", ceid: "MY:en" },
    { matches: /\\b(indonesia)\\b/, hl: "en-US", gl: "ID", ceid: "ID:en" },
    { matches: /\\b(philippines)\\b/, hl: "en-US", gl: "PH", ceid: "PH:en" },
    { matches: /\\b(pakistan)\\b/, hl: "en-US", gl: "PK", ceid: "PK:en" },
    { matches: /\\b(bangladesh)\\b/, hl: "en-US", gl: "BD", ceid: "BD:en" },
    { matches: /\\b(nigeria)\\b/, hl: "en-US", gl: "NG", ceid: "NG:en" },
    { matches: /\\b(kenya)\\b/, hl: "en-US", gl: "KE", ceid: "KE:en" },
    { matches: /\\b(egypt)\\b/, hl: "en-US", gl: "EG", ceid: "EG:en" },
    { matches: /\\b(sweden)\\b/, hl: "en-GB", gl: "SE", ceid: "SE:en" },
    { matches: /\\b(norway)\\b/, hl: "en-GB", gl: "NO", ceid: "NO:en" },
    { matches: /\\b(denmark)\\b/, hl: "en-GB", gl: "DK", ceid: "DK:en" },
    { matches: /\\b(switzerland)\\b/, hl: "en-GB", gl: "CH", ceid: "CH:en" },
    { matches: /\\b(belgium)\\b/, hl: "en-GB", gl: "BE", ceid: "BE:en" },
    { matches: /\\b(poland)\\b/, hl: "en-GB", gl: "PL", ceid: "PL:en" },
    { matches: /\\b(portugal)\\b/, hl: "en-GB", gl: "PT", ceid: "PT:en" },
    { matches: /\\b(greece)\\b/, hl: "en-GB", gl: "GR", ceid: "GR:en" },
    { matches: /\\b(thailand)\\b/, hl: "en-US", gl: "TH", ceid: "TH:en" },
    { matches: /\\b(vietnam)\\b/, hl: "en-US", gl: "VN", ceid: "VN:en" },
    { matches: /\\b(taiwan)\\b/, hl: "en-US", gl: "TW", ceid: "TW:en" },
    { matches: /\\b(hong kong)\\b/, hl: "en-US", gl: "HK", ceid: "HK:en" }
  ];

  const edition = editions.find((candidate) => candidate.matches.test(normalizedRegion));
  // Unknown free-text regions should use a neutral global edition, not silently
  // receive India-specific results.
  return edition
    ? { hl: edition.hl, gl: edition.gl, ceid: edition.ceid }
    : { hl: "en-US", gl: "US", ceid: "US:en" };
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
  getGoogleNewsLocale,
  createConcurrencyLimiter,
  getPulseRetryAfterMs,
  getPulseRetryDelay,
  getEmptyFeedCategories
};
