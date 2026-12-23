function dedupeByLink(items = []) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.link || seen.has(item.link)) return false;
    seen.add(item.link);
    return true;
  });
}

function buildPulseSearchQuery({
  categoryTopic,
  streamTopic,
  specialization = "",
  region = "India"
}) {
  const specializationTerm = String(specialization)
    .trim()
    .replace(/["']/g, "")
    .replace(/\s+/g, " ");
  const audienceTerms = [
    String(streamTopic || "").trim(),
    specializationTerm ? `"${specializationTerm}"` : ""
  ].filter(Boolean);

  return [
    categoryTopic,
    audienceTerms.length ? `(${audienceTerms.join(" OR ")})` : "",
    String(region || "India").trim(),
    "when:3m"
  ].filter(Boolean).join(" ");
}

module.exports = { dedupeByLink, buildPulseSearchQuery };
