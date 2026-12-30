const express = require("express");
const mongoose = require("mongoose");

const createHealthRouter = ({
  getDatabaseState = () => mongoose.connection.readyState,
} = {}) => {
  const router = express.Router();

  // Liveness: confirms the Node.js process can respond to HTTP requests.
  // This intentionally does not depend on MongoDB connectivity.
  router.get("/", (req, res) => {
    return res.status(200).json({
      status: "success",
      message: "Dayflow API is running!",
    });
  });

  // Readiness: only receive production traffic once the database connection
  // is established. Do not expose connection strings or internal DB details.
  router.get("/ready", (req, res) => {
    if (getDatabaseState() !== 1) {
      return res.status(503).json({
        status: "error",
        message: "Dayflow API is not ready.",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Dayflow API is ready.",
    });
  });

  return router;
};

module.exports = createHealthRouter();
module.exports.createHealthRouter = createHealthRouter;
