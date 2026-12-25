function createFeedCache({
  ttlMs = 10 * 60 * 1000,
  maxEntries = 100,
  retryAfterMs = 60 * 1000,
  clock = () => Date.now()
} = {}) {
  const entries = new Map();
  const inFlight = new Map();
  const failures = new Map();

  async function get(key, fetcher, { forceRefresh = false } = {}) {
    const now = clock();
    const cached = entries.get(key);

    if (cached && cached.expiresAt > now && !forceRefresh) {
      // Refresh insertion order so recently used entries survive eviction.
      entries.delete(key);
      entries.set(key, cached);
      return { ...cached.result, cached: true };
    }

    const recentFailure = failures.get(key);
    if (recentFailure && recentFailure.retryAt > now && !forceRefresh) {
      // Avoid repeatedly hitting an unhealthy upstream while still serving
      // the last successful response, when one exists.
      return cached
        ? {
            ...recentFailure.result,
            items: cached.result.items,
            stale: true,
            cached: true
          }
        : { ...recentFailure.result, cached: false };
    }

    if (recentFailure) failures.delete(key);
    if (inFlight.has(key)) return inFlight.get(key);

    const request = Promise.resolve()
      .then(fetcher)
      .then((result) => {
        if (!result.error) {
          failures.delete(key);
          const entry = {
            result,
            expiresAt: clock() + ttlMs
          };
          entries.delete(key);
          entries.set(key, entry);

          while (entries.size > maxEntries) {
            const oldestKey = entries.keys().next().value;
            entries.delete(oldestKey);
            failures.delete(oldestKey);
          }
          return { ...result, cached: false };
        }

        failures.delete(key);
        const upstreamRetryAfterMs = Number(result.error?.retryAfterMs);
        const failureCooldownMs = Number.isFinite(upstreamRetryAfterMs) &&
          upstreamRetryAfterMs >= 0
          ? Math.max(retryAfterMs, upstreamRetryAfterMs)
          : retryAfterMs;
        failures.set(key, {
          retryAt: clock() + failureCooldownMs,
          result
        });
        while (failures.size > maxEntries) {
          failures.delete(failures.keys().next().value);
        }

        // If a refresh fails, keep previously successful data visible.
        if (cached) {
          return {
            ...result,
            items: cached.result.items,
            stale: true,
            cached: true
          };
        }
        return { ...result, cached: false };
      })
      .finally(() => {
        inFlight.delete(key);
      });

    inFlight.set(key, request);
    return request;
  }

  return {
    get,
    clear() {
      entries.clear();
      inFlight.clear();
      failures.clear();
    },
    size() {
      return entries.size;
    }
  };
}

module.exports = { createFeedCache };
