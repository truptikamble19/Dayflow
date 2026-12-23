const { parseRSS } = require("../utils/pulseRSSParser");

const query = "(internship OR scholarship OR fellowship OR hackathon) India when:3m";
const feedUrl = new URL("https://news.google.com/rss/search");
feedUrl.searchParams.set("q", query);
feedUrl.searchParams.set("hl", "en-IN");
feedUrl.searchParams.set("gl", "IN");
feedUrl.searchParams.set("ceid", "IN:en");

async function main() {
  const response = await fetch(feedUrl, {
    signal: AbortSignal.timeout(15000),
    headers: { "User-Agent": "Dayflow-Pulse-Live-Smoke/1.0" }
  });

  if (!response.ok) {
    throw new Error(`Google News RSS returned HTTP ${response.status}`);
  }

  const xml = await response.text();
  if (!/<(?:rss|feed)\b/i.test(xml)) {
    const contentType = response.headers.get("content-type") || "unknown content type";
    const preview = xml.slice(0, 600).replace(/\s+/g, " ").trim();
    throw new Error(`Google News returned HTTP ${response.status} with ${contentType}, not RSS/Atom. Response preview: ${preview}`);
  }

  const items = parseRSS(xml, "Student Opportunities");
  if (items.length === 0) {
    const itemTags = [...xml.matchAll(/<item\b/gi)].length;
    console.error(`Parser returned zero items; raw RSS item tags: ${itemTags}. Feed excerpt:`);
    console.error(xml.slice(0, 5000));
    throw new Error("Google News returned a feed document, but Dayflow's parser found no usable linked articles.");
  }

  console.log(`Google News RSS smoke test passed: HTTP ${response.status}; parsed ${items.length} linked articles.`);
  console.log("Sample article titles:");
  for (const item of items.slice(0, 5)) {
    console.log(`- ${item.title}`);
  }
}

main().catch((error) => {
  console.error("Pulse live RSS smoke test failed:", error.message);
  process.exitCode = 1;
});
