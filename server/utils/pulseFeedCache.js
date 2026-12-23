function createFeedCache({ ttlMs = 10 * 60 * 1000, maxEntries = 100, clock = () => Date.now() } = {}) {
  const entries = new Map();
  const inFlight = new Map();

  async function get(key, fetcher) {
    const now = clock();
    const cached = entries.get(key);

    if (cached && cached.expiresAt > now) {
      // Refresh insertion order so recently used entries survive eviction.
      entries.delete(key);
      entries.set(key, cached);
      return { ...cached.result, cached: true };
    }

    if (inFlight.has(key)) return inFlight.get(key);

    const request = Promise.resolve()
      .then(fetcher)
      .then((result) => {
        if (!result.error) {
          const entry = {
            result,
            expiresAt: clock() + ttlMs
          };
          entries.delete(key);
          entries.set(key, entry);

          while (entries.size > maxEntries) {
            entries.delete(entries.keys().next().value);
          }
          return { ...result, cached: false };
        }

        // If a refresh fails, keep previously successful data visible.
        if (cached) {
          return {
            ...result,
            items: cached.result.items,
            stale: true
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
    },
    size() {
      return entries.size;
    }
  };
}

module.exports = { createFeedCache };
