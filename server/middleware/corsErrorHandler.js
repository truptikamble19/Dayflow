// Return a predictable JSON response when the CORS policy rejects an origin.
function corsErrorHandler(error, req, res, next) {
  if (error?.code === "CORS_ORIGIN_DENIED") {
    return res.status(403).json({
      success: false,
      message: "This request origin is not allowed."
    });
  }

  return next(error);
}

module.exports = corsErrorHandler;
