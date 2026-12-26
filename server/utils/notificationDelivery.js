const DEFAULT_LEASE_MS = 2 * 60 * 1000;
const MAX_RETRY_LEASE_MS = 30 * 60 * 1000;

const getRetryLeaseMs = (attemptCount, baseLeaseMs = DEFAULT_LEASE_MS) => {
  const attempts = Math.max(1, Number(attemptCount) || 1);
  return Math.min(
    baseLeaseMs * (2 ** Math.min(attempts - 1, 10)),
    MAX_RETRY_LEASE_MS
  );
};

// A failed delivery retains a recoverable lease. Retry delays grow
// exponentially, capped at 30 minutes, so prolonged provider outages do not
// cause every reminder to hit the push service at the same fixed interval.
function createNotificationSender({
  NotificationLog,
  sendPushNotification,
  now = () => new Date(),
  leaseMs = DEFAULT_LEASE_MS,
  heartbeatIntervalMs = Math.max(1, Math.floor(leaseMs / 3)),
}) {
  return async function sendOnce({ userId, dedupeKey, type, title, body }) {
    const reservedAt = now();
    let reservation;
    let lockedUntil;

    try {
      lockedUntil = new Date(reservedAt.getTime() + leaseMs);
      reservation = await NotificationLog.create({
        userId, dedupeKey, type, title, body,
        status: "processing",
        attemptCount: 1,
        lockedUntil,
        sentAt: null,
      });
    } catch (error) {
      if (error.code !== 11000) {
        console.error("Notification reservation failed:", error);
        return;
      }

      // Read the expired lease, then claim it conditionally. The $or also
      // supports processing records created before attemptCount was introduced.
      try {
        const expired = await NotificationLog.findOne({
          dedupeKey,
          status: "processing",
          lockedUntil: { $lte: reservedAt },
        });
        if (!expired) return;

        const nextAttempt = (expired.attemptCount || 1) + 1;
        lockedUntil = new Date(
          reservedAt.getTime() + getRetryLeaseMs(nextAttempt, leaseMs)
        );
        reservation = await NotificationLog.findOneAndUpdate(
          {
            _id: expired._id,
            status: "processing",
            lockedUntil: expired.lockedUntil,
            $or: [
              { attemptCount: expired.attemptCount || 1 },
              { attemptCount: { $exists: false } },
            ],
          },
          {
            $set: {
              userId, type, title, body, lockedUntil,
              attemptCount: nextAttempt,
            },
          },
          { new: true }
        );
      } catch (claimError) {
        console.error("Notification reservation recovery failed:", claimError);
        return;
      }

      if (!reservation) return;
    }

    // Renew the reservation while a potentially slow multi-device send is in
    // flight. Every renewal is conditional on the exact lease we currently own.
    let ownershipLost = false;
    let heartbeatStopped = false;
    let heartbeatTimer;
    let heartbeatInFlight = Promise.resolve();
    const scheduleHeartbeat = () => {
      if (heartbeatStopped || ownershipLost) return;
      heartbeatTimer = setTimeout(() => {
        heartbeatInFlight = (async () => {
          const previousLease = lockedUntil;
          const nextLease = new Date(now().getTime() + leaseMs);
          const update = await NotificationLog.updateOne(
            { _id: reservation._id, status: "processing", lockedUntil: previousLease },
            { $set: { lockedUntil: nextLease } }
          );
          if (update.matchedCount === 0) {
            ownershipLost = true;
            return;
          }
          lockedUntil = nextLease;
        })().catch((error) => {
          console.error("Notification lease renewal failed:", error);
        }).finally(() => {
          scheduleHeartbeat();
        });
      }, heartbeatIntervalMs);
    };
    const stopHeartbeat = async () => {
      heartbeatStopped = true;
      clearTimeout(heartbeatTimer);
      await heartbeatInFlight;
    };
    scheduleHeartbeat();

    let result;
    try {
      result = await sendPushNotification(userId, {
        title, body, url: "/", tag: dedupeKey,
      });
    } catch (error) {
      await stopHeartbeat();
      console.error("Notification delivery failed; retry deferred:", error);
      return;
    }
    await stopHeartbeat();
    if (ownershipLost) {
      console.warn("Notification delivery finished after its lease was reclaimed:", dedupeKey);
      return;
    }

    if (!result || result.sent === 0 || result.failed > 0) {
      console.log(
        "Notification not fully delivered; retry deferred until lease expiry:",
        { dedupeKey, sent: result?.sent || 0, failed: result?.failed || 0 }
      );
      return;
    }

    try {
      const completion = await NotificationLog.updateOne(
        { _id: reservation._id, status: "processing", lockedUntil },
        { $set: { status: "sent", sentAt: now(), lockedUntil: null } }
      );
      if (completion.matchedCount === 0) {
        console.warn("Notification completion skipped because lease ownership changed:", dedupeKey);
        return;
      }
    } catch (error) {
      console.error("Notification delivery status update failed:", error);
      return;
    }

    console.log("Push notification sent:", {
      type, title, sent: result.sent, failed: result.failed,
    });
  };
}

module.exports = {
  createNotificationSender,
  DEFAULT_LEASE_MS,
  MAX_RETRY_LEASE_MS,
  getRetryLeaseMs,
};
