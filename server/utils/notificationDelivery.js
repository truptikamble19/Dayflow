const DEFAULT_LEASE_MS = 2 * 60 * 1000;

async function releaseReservation(NotificationLog, reservation, lockedUntil, dedupeKey) {
  try {
    await NotificationLog.deleteOne({
      _id: reservation._id,
      status: "processing",
      lockedUntil,
    });
  } catch (error) {
    // The lease remains in place and will become reclaimable after it expires.
    // Cleanup failure must not abort the scheduler's remaining reminders.
    console.error(
      "Unable to release notification reservation:",
      dedupeKey,
      error
    );
  }
}

// Create a deduplicated sender with a recoverable lease. A process crash leaves
// a "processing" record only until its lease expires; a later scheduler pass
// can then claim it and retry delivery.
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

      // A previous process may have stopped after reserving the reminder.
      // Atomically reclaim only expired processing leases. Sent records and
      // reminders currently owned by another process remain untouched.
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
      });
    } catch (error) {
      await releaseReservation(NotificationLog, reservation, lockedUntil, dedupeKey);
      console.error("Notification delivery failed:", error);
      return;
    }

    if (!result || result.sent === 0) {
      await releaseReservation(NotificationLog, reservation, lockedUntil, dedupeKey);
      console.log("Notification not delivered; reservation released:", dedupeKey);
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
      // of deleting the reservation and immediately allowing a duplicate.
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
