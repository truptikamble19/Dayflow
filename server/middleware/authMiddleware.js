const jwt = require("jsonwebtoken");

const protect = (req, res, next) => {
  const authorization = req.headers.authorization || "";
  const bearerMatch = authorization.match(/^Bearer\s+(\S+)$/i);
  const token = bearerMatch?.[1];

  if (!token) {
    return res.status(401).json({
      message: "Not authorized. Please log in."
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Only tokens carrying a non-empty string user ID can establish a session.
    // Reject malformed claims here instead of letting downstream database
    // queries fail with cast errors or operate on an unexpected identifier.
    if (
      !decoded ||
      typeof decoded !== "object" ||
      typeof decoded.id !== "string" ||
      !decoded.id.trim()
    ) {
      return res.status(401).json({
        message: "Invalid or expired token. Please log in again."
      });
    }

    req.userId = decoded.id;
    return next();
  } catch (error) {
    console.error("JWT Verification Error:", error.name, error.message);

    return res.status(401).json({
      message: "Invalid or expired token. Please log in again."
    });
  }
};

module.exports = protect;
