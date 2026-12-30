const DEFAULT_LOGIN_LIMIT = 20;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 10_000;

// A small per-process limiter for the public login endpoint. The map is capped
// and expired entries are pruned so unique client addresses cannot grow it
// without bound.
function createRateLimiter({
  limit = DEFAULT_LOGIN_LIMIT,
  windowMs = DEFAULT_WINDOW_MS,
  maxTrackedClients = MAX_TRACKED_CLIENTS,
  now = () => Date.now(),
  getClientKey = (req) => req.ip || req.socket?.remoteAddress || "unknown",
  message = "Too many login attempts. Please try again later.",
} = {}) {
  const clients = new Map();

  return function rateLimit(req, res, next) {
    const clientKey = getClientKey(req);
    const currentTime = now();
    let entry = clients.get(clientKey);

    if (!entry || entry.expiresAt <= currentTime) {
      if (clients.size >= maxTrackedClients) {
        for (const [key, value] of clients) {
          if (value.expiresAt <= currentTime) clients.delete(key);
        }
      }

      if (clients.size >= maxTrackedClients) {
        const oldestKey = clients.keys().next().value;
        if (oldestKey !== undefined) clients.delete(oldestKey);
      }

      entry = { count: 0, expiresAt: currentTime + windowMs };
      clients.set(clientKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, limit - entry.count);
    const resetSeconds = Math.max(0, Math.ceil((entry.expiresAt - currentTime) / 1000));

    res.setHeader("RateLimit-Limit", String(limit));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (entry.count > limit) {
      res.setHeader("Retry-After", String(resetSeconds));
      return res.status(429).json({
        message,
      });
    }

    return next();
  };
}

module.exports = {
  createRateLimiter,
  DEFAULT_LOGIN_LIMIT,
  DEFAULT_WINDOW_MS,
  MAX_TRACKED_CLIENTS,
};
