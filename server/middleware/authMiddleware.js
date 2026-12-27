const jwt = require("jsonwebtoken");

const protect = (req, res, next) => {
  const authorization = req.headers.authorization || "";
  const bearerMatch = authorization.match(/^Bearer\\s+(\\S+)$/i);
  const token = bearerMatch?.[1];

  if (!token) {
    return res.status(401).json({
      message: "Not authorized. Please log in."
    });
  }

  try {
    // The application signs sessions with HS256 and limits them to seven days.
    // Enforce both rules during verification, including for tokens missing exp.
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      maxAge: "7d"
    });

    // Only tokens carrying a non-empty string user ID can establish a session.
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
