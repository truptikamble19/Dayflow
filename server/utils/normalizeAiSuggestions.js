const ALLOWED_TYPES = new Set(["priority", "scheduling", "focus", "balance"]);
const MAX_SUGGESTIONS = 5;
const FIELD_LIMITS = {
  title: 120,
  reason: 600,
  action: 600
};

function normalizeText(value, maxLength) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLength);
}

function normalizeAiSuggestions(value) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((suggestion) =>
      suggestion && typeof suggestion === "object" && !Array.isArray(suggestion)
    )
    .map((suggestion) => {
      const title = normalizeText(suggestion.title, FIELD_LIMITS.title);
      const reason = normalizeText(suggestion.reason, FIELD_LIMITS.reason);
      const action = normalizeText(suggestion.action, FIELD_LIMITS.action);

      if (!title || !reason || !action) return null;

      return {
        title,
        reason,
        action,
        type: ALLOWED_TYPES.has(suggestion.type) ? suggestion.type : "focus"
      };
    })
    .filter(Boolean)
    .slice(0, MAX_SUGGESTIONS);
}

module.exports = normalizeAiSuggestions;
