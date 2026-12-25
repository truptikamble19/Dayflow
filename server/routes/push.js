
const express = require("express");
const PushSubscription = require("../models/PushSubscription");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

// SAVE OR UPDATE A USER'S PUSH SUBSCRIPTION
router.post("/subscribe", authMiddleware, async (req, res) => {
  try {
    const body = req.body;
    const endpoint = body && typeof body === "object" && !Array.isArray(body)
      ? body.endpoint
      : undefined;
    const keys = body && typeof body === "object" && !Array.isArray(body)
      ? body.keys
      : undefined;

    let parsedEndpoint;
    try {
      parsedEndpoint = typeof endpoint === "string" ? new URL(endpoint) : null;
    } catch {
      parsedEndpoint = null;
    }

    if (
      !parsedEndpoint ||
      parsedEndpoint.protocol !== "https:" ||
      !parsedEndpoint.hostname ||
      endpoint.length > 2048 ||
      !keys ||
      typeof keys !== "object" ||
      Array.isArray(keys) ||
      typeof keys.p256dh !== "string" ||
      !keys.p256dh.trim() ||
      typeof keys.auth !== "string" ||
      !keys.auth.trim()
    ) {
      return res.status(400).json({
        message: "Invalid push subscription.",
      });
    }

    await PushSubscription.findOneAndUpdate(
      { endpoint, userId: req.userId },
      {
        userId: req.userId,
        endpoint,
        keys: {
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      }
    );

    res.status(200).json({
      success: true,
      message: "Push subscription saved successfully!",
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This push subscription is already registered to another account.",
      });
    }

    console.error("Push subscription error:", error);

    res.status(500).json({
      message: "Unable to save push subscription.",
    });
  }
});

const sendPushNotification = require("../utils/sendPushNotification");

// TEST REAL PUSH NOTIFICATION
router.post("/test", authMiddleware, async (req, res) => {
  try {
    const result = await sendPushNotification(req.userId, {
      title: "Dayflow Test",
      body: "Your real push notifications are working!",
      url: "/",
    });

    res.status(200).json({
      success: true,
      message: "Push notification test completed.",
      result,
    });
  } catch (error) {
    console.error("Push test error:", error);

    res.status(500).json({
      success: false,
      message: "Push notification test failed.",
    });
  }
});
// CLEAR OLD PUSH SUBSCRIPTIONS FOR THE LOGGED-IN USER
router.delete("/clear", authMiddleware, async (req, res) => {
  try {
    const result = await PushSubscription.deleteMany({
      userId: req.userId,
    });

    res.status(200).json({
      success: true,
      message: "Old push subscriptions cleared.",
      deleted: result.deletedCount,
    });
  } catch (error) {
    console.error("Clear subscriptions error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to clear old subscriptions.",
    });
  }
});
module.exports = router;
