function dedupeByLink(items = []) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.link || seen.has(item.link)) return false;
    seen.add(item.link);
    return true;
  });
}

module.exports = { dedupeByLink };
