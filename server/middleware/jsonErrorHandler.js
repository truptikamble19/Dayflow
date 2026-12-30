// Convert malformed and oversized JSON request bodies into the API's normal error shape.
function jsonErrorHandler(error, req, res, next) {
  if (error?.type === "entity.parse.failed" && error.status === 400) {
    return res.status(400).json({
      success: false,
      message: "Request body must contain valid JSON."
    });
  }

  if (error?.type === "entity.too.large" && error.status === 413) {
    return res.status(413).json({
      success: false,
      message: "Request body is too large."
    });
  }

  return next(error);
}

module.exports = jsonErrorHandler;
