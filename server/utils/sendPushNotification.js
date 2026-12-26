const webpush = require("web-push");
const PushSubscription = require("../models/PushSubscription");

const DEFAULT_DELIVERY_TIMEOUT_MS = 15 * 1000;

const hasVapidConfiguration = () =>
  Boolean(
    process.env.VAPID_SUBJECT &&
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY
  );

const sendWithTimeout = (send, timeoutMs) => {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const error = new Error(`Push delivery timed out after ${timeoutMs}ms`);
      error.code = "ETIMEDOUT";
      reject(error);
    }, timeoutMs);
  });

  return Promise.race([send, timeout]).finally(() => {
    clearTimeout(timeoutId);
  });
};

const createPushNotificationSender = ({
  pushClient,
  subscriptionStore,
  isConfigured = hasVapidConfiguration,
  deliveryTimeoutMs = DEFAULT_DELIVERY_TIMEOUT_MS,
}) => async function sendPushNotification(userId, payload) {
  if (!isConfigured()) {
    throw new Error(
      "Web Push is not configured. Set VAPID_SUBJECT, VAPID_PUBLIC_KEY, and VAPID_PRIVATE_KEY."
    );
  }

  try {
    const subscriptions = await subscriptionStore.find({ userId });

    if (subscriptions.length === 0) {
      return { sent: 0, failed: 0 };
    }

    let sent = 0;
    let failed = 0;

    for (const savedSubscription of subscriptions) {
      const subscription = {
        endpoint: savedSubscription.endpoint,
        keys: {
          p256dh: savedSubscription.keys.p256dh,
          auth: savedSubscription.keys.auth,
        },
      };

      try {
        await sendWithTimeout(
          pushClient.sendNotification(
            subscription,
            JSON.stringify({
              title: payload.title || "Dayflow",
              body: payload.body || "You have a reminder.",
              url: payload.url || "/",
              ...(typeof payload.tag === "string" && payload.tag
                ? { tag: payload.tag }
                : {}),
            })
          ),
          deliveryTimeoutMs
        );

        sent++;
      } catch (error) {
        failed++;

        console.error(
          "Push delivery failed with status:",
          error.statusCode || error.code || "unknown"
        );

        // A stale endpoint must not interrupt delivery to other devices.
        if (error.statusCode === 404 || error.statusCode === 410) {
          try {
            await subscriptionStore.deleteOne({
              _id: savedSubscription._id,
            });
          } catch (cleanupError) {
            console.error(
              "Unable to remove stale push subscription:",
              cleanupError.message
            );
          }
        }
      }
    }

    return { sent, failed };
  } catch (error) {
    console.error("Push notification error:", error.message);
    throw error;
  }
};

const sendPushNotification = createPushNotificationSender({
  pushClient: webpush,
  subscriptionStore: PushSubscription,
});

module.exports = sendPushNotification;
module.exports.createPushNotificationSender = createPushNotificationSender;
module.exports.DEFAULT_DELIVERY_TIMEOUT_MS = DEFAULT_DELIVERY_TIMEOUT_MS;
