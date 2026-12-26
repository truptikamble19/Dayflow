const DEFAULT_LEASE_MS = 2 * 60 * 1000;

// Create a deduplicated sender with a recoverable lease. A process crash or a
// failed delivery leaves a "processing" record only until its lease expires;
// a later scheduler pass can then claim it and retry without hammering MongoDB
// or the push provider on every scheduler tick.
function createNotificationSender({
  NotificationLog,
  sendPushNotification,
  now = () => new Date(),
  leaseMs = DEFAULT_LEASE_MS,
}) {
  return async function sendOnce({
    userId,
    dedupeKey,
    type,
    title,
    body,
  }) {
    const reservedAt = now();
    const lockedUntil = new Date(reservedAt.getTime() + leaseMs);
    let reservation;

    try {
      reservation = await NotificationLog.create({
        userId,
        dedupeKey,
        type,
        title,
        body,
        status: "processing",
        lockedUntil,
        sentAt: null,
      });
    } catch (error) {
      if (error.code !== 11000) {
        console.error("Notification reservation failed:", error);
        return;
      }

      // Reclaim only expired processing leases. Sent records and reminders
      // currently owned by another process remain untouched.
      try {
        reservation = await NotificationLog.findOneAndUpdate(
          {
            dedupeKey,
            status: "processing",
            lockedUntil: { $lte: reservedAt },
          },
          {
            $set: {
              userId,
              type,
              title,
              body,
              lockedUntil,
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

    let result;
    try {
      result = await sendPushNotification(userId, {
        title,
        body,
        url: "/",
        tag: dedupeKey,
      });
    } catch (error) {
      // Keep the lease until it expires. The next scheduler pass after the
      // backoff window can retry; deleting here would retry every 10 seconds.
      console.error("Notification delivery failed; retry deferred:", error);
      return;
    }

    if (!result || result.sent === 0 || result.failed > 0) {
      // Retry partial delivery too. A stable Web Notification tag lets a
      // device that already received this reminder replace its existing
      // notification instead of accumulating duplicate entries.
      console.log(
        "Notification not fully delivered; retry deferred until lease expiry:",
        { dedupeKey, sent: result?.sent || 0, failed: result?.failed || 0 }
      );
      return;
    }

    try {
      await NotificationLog.updateOne(
        {
          _id: reservation._id,
          status: "processing",
          lockedUntil,
        },
        {
          $set: {
            status: "sent",
            sentAt: now(),
            lockedUntil: null,
          },
        }
      );
    } catch (error) {
      // Delivery already succeeded. Keep the lease until it expires instead
      // of immediately allowing a duplicate.
      console.error("Notification delivery status update failed:", error);
      return;
    }

    console.log("Push notification sent:", {
      type,
      title,
      sent: result.sent,
      failed: result.failed,
    });
  };
}

module.exports = {
  createNotificationSender,
  DEFAULT_LEASE_MS,
};
