const express = require("express");
const PushSubscription = require("../models/PushSubscription");
const authMiddleware = require("../middleware/authMiddleware");

const createPushRouter = ({
  sendPushNotification = require("../utils/sendPushNotification"),
} = {}) => {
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
        keys.p256dh.length > 256 ||
        typeof keys.auth !== "string" ||
        !keys.auth.trim() ||
        keys.auth.length > 128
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
        // A concurrent upsert for the same account can win the unique endpoint
        // index after this request's upsert has already started. Treat that
        // duplicate as an idempotent success when the endpoint belongs here.
        const endpoint = req.body?.endpoint;
        let existingSubscription = null;

        try {
          existingSubscription = typeof endpoint === "string"
            ? await PushSubscription.findOne({ endpoint }, { userId: 1 })
            : null;
        } catch (lookupError) {
          console.error("Push subscription conflict lookup error:", lookupError);
          return res.status(500).json({
            message: "Unable to verify push subscription ownership.",
          });
        }

        if (
          existingSubscription &&
          String(existingSubscription.userId) === String(req.userId)
        ) {
          return res.status(200).json({
            success: true,
            message: "Push subscription saved successfully!",
          });
        }

        if (existingSubscription) {
          return res.status(409).json({
            message: "This push subscription is already registered to another account.",
          });
        }

        return res.status(409).json({
          message: "The push subscription changed during registration. Please try again.",
        });
      }

      console.error("Push subscription error:", error);

      res.status(500).json({
        message: "Unable to save push subscription.",
      });
    }
  });

  // TEST REAL PUSH NOTIFICATION
  router.post("/test", authMiddleware, async (req, res) => {
    try {
      const result = await sendPushNotification(req.userId, {
        title: "Dayflow Test",
        body: "Your real push notifications are working!",
        url: "/",
      });

      if (result.sent === 0) {
        const hasSubscriptions = result.failed > 0;
        return res.status(hasSubscriptions ? 502 : 409).json({
          success: false,
          message: hasSubscriptions
            ? "No test notification could be delivered. Check your browser subscription and try again."
            : "No browser subscriptions found. Enable browser notifications first.",
          result,
        });
      }

      return res.status(200).json({
        success: true,
        message: result.failed > 0
          ? "Test notification delivered to some of your devices."
          : "Test notification delivered successfully.",
        result,
      });
    } catch (error) {
      console.error("Push test error:", error);

      return res.status(500).json({
        success: false,
        message: "Push notification test failed.",
      });
    }
  });


  // REMOVE THIS BROWSER'S SUBSCRIPTION WHEN THE USER SIGNS OUT
  router.delete("/unsubscribe", authMiddleware, async (req, res) => {
    try {
      const body = req.body;
      const endpoint = body && typeof body === "object" && !Array.isArray(body)
        ? body.endpoint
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
        endpoint.length > 2048
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid push subscription endpoint.",
        });
      }

      const result = await PushSubscription.deleteOne({
        endpoint,
        userId: req.userId,
      });

      return res.status(200).json({
        success: true,
        removed: result.deletedCount > 0,
      });
    } catch (error) {
      console.error("Push unsubscribe error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to remove the push subscription.",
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

  return router;
};

module.exports = createPushRouter();
module.exports.createPushRouter = createPushRouter;
