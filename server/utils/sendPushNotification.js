
const webpush = require("web-push");
const PushSubscription = require("../models/PushSubscription");

async function sendPushNotification(userId, payload) {
  try {
    const subscriptions = await PushSubscription.find({ userId });

    if (subscriptions.length === 0) {
      console.log("No push subscriptions found for user:", userId);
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
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title: payload.title || "Dayflow",
            body: payload.body || "You have a reminder.",
            url: payload.url || "/",
          })
        );

        sent++;
      } catch (error) {
        failed++;

       console.error("PUSH ERROR DETAILS:", {
  statusCode: error.statusCode,
  message: error.message,
  body: error.body,
  headers: error.headers,
});
        // Remove subscriptions that are no longer valid.
        if (error.statusCode === 404 || error.statusCode === 410) {
          await PushSubscription.deleteOne({
            _id: savedSubscription._id,
          });
        }
      }
    }

    return { sent, failed };
  } catch (error) {
    console.error("Push notification error:", error);
    throw error;
  }
}

module.exports = sendPushNotification;
