// Convert JSON body-parser syntax failures into the API's normal JSON error shape.
function jsonErrorHandler(error, req, res, next) {
  if (error?.type === "entity.parse.failed" && error.status === 400) {
    return res.status(400).json({
      success: false,
      message: "Request body must contain valid JSON."
    });
  }

  return next(error);
}

module.exports = jsonErrorHandler;
