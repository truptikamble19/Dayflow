export function getPulseFeedWarning(feedStatus = {}) {
  const failedCategories = Array.isArray(feedStatus.failedCategories)
    ? feedStatus.failedCategories
    : [];
  const staleCategories = Array.isArray(feedStatus.staleCategories)
    ? feedStatus.staleCategories.filter((category) => typeof category === "string" && category)
    : [];
  const emptyCategories = Array.isArray(feedStatus.emptyCategories)
    ? feedStatus.emptyCategories.filter((category) => typeof category === "string" && category)
    : [];
  const warningParts = [];

  if (staleCategories.length) {
    warningParts.push(
      "Showing previously saved results because these feeds could not be refreshed: " +
        staleCategories.join(", ") + "."
    );
  }

  const staleSet = new Set(staleCategories);
  const unavailableCategories = failedCategories
    .map((item) => item && typeof item.category === "string" ? item.category : "")
    .filter((category) => category && !staleSet.has(category));

  if (unavailableCategories.length) {
    warningParts.push(
      "No fresh or saved results are available for: " +
        unavailableCategories.join(", ") + "."
    );
  }

  if (emptyCategories.length) {
    warningParts.push(
      "These feeds loaded successfully but returned no matching articles: " +
        emptyCategories.join(", ") + "."
    );
  }

  return warningParts.join(" ");
}

export function filterPulseItems(items, activeCategory = "All") {
  if (!Array.isArray(items)) return [];

  const seenLinks = new Set();
  return items.filter((item) => {
    if (!item || typeof item.link !== "string" || !item.link || seenLinks.has(item.link)) {
      return false;
    }
    seenLinks.add(item.link);
    return true;
  }).filter((item) => activeCategory === "All" || item.category === activeCategory);
}
