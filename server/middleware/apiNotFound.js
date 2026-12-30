// Keep unknown API routes consistent with the JSON response contract.
const apiNotFound = (req, res) => {
  return res.status(404).json({
    success: false,
    message: "API route not found.",
  });
};

module.exports = apiNotFound;
