
const jwt = require("jsonwebtoken");

const protect = (req, res, next) => {
  let token;

  // Check whether the request contains a Bearer token
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer ")
  ) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({
      message: "Not authorized. Please log in."
    });
  }

  try {
    // Verify the token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Attach authenticated user's ID to the request
    req.userId = decoded.id;

    next();
  } catch (error) {
    console.error("JWT Verification Error:", error.name, error.message);

    return res.status(401).json({
      message: "Invalid or expired token. Please log in again."
    });
}
};

module.exports = protect;
