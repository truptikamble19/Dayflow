const { parseRSS } = require("../utils/pulseRSSParser");

const queries = [
  {
    label: "production-shaped student opportunity query",
    query: "(internship OR scholarship OR fellowship OR hackathon) (engineering OR technology OR software OR computer science) India when:3m"
  },
  {
    label: "same production-shaped query without time restriction",
    query: "(internship OR scholarship OR fellowship OR hackathon) (engineering OR technology OR software OR computer science) India"
  },
  {
    label: "category and region query without stream restriction",
    query: "(internship OR scholarship OR fellowship OR hackathon) India"
  },
  {
    label: "broad live-feed control query",
    query: "internship India"
  }
];

async function fetchAndParse(query) {
  const feedUrl = new URL("https://news.google.com/rss/search");
  feedUrl.searchParams.set("q", query);
  feedUrl.searchParams.set("hl", "en-IN");
  feedUrl.searchParams.set("gl", "IN");
  feedUrl.searchParams.set("ceid", "IN:en");

  const response = await fetch(feedUrl, {
    signal: AbortSignal.timeout(15000),
    headers: { "User-Agent": "Dayflow-Pulse-Live-Smoke/1.0" }
  });

  if (!response.ok) {
    throw new Error("Google News RSS returned HTTP " + response.status + " for query: " + query);
  }

  const xml = await response.text();
  if (!/<(?:rss|feed)\b/i.test(xml)) {
    const contentType = response.headers.get("content-type") || "unknown content type";
    const preview = xml.slice(0, 600).replace(/\s+/g, " ").trim();
    throw new Error("Google News returned HTTP " + response.status + " with " + contentType + ", not RSS/Atom. Response preview: " + preview);
  }

  return parseRSS(xml, "Student Opportunities");
}

async function main() {
  const results = [];

  for (const candidate of queries) {
    const items = await fetchAndParse(candidate.query);
    results.push({ ...candidate, items });
    console.log(candidate.label + ": " + items.length + " parsed articles.");
  }

  const control = results.find((result) => result.label === "broad live-feed control query");
  if (!control || control.items.length === 0) {
    throw new Error("Google News returned valid RSS XML, but even the broad control query produced no usable linked articles.");
  }

  const production = results.find((result) => result.label === "production-shaped student opportunity query");
  if (production.items.length === 0) {
    console.warn("The production-shaped query returned an empty feed while the broad control query returned articles; investigate query breadth.");
  }

  console.log("Live Google News RSS and Dayflow parser smoke test passed.");
  console.log("Sample articles from the broad control query:");
  for (const item of control.items.slice(0, 5)) {
    console.log("- " + item.title);
  }
}

main().catch((error) => {
  console.error("Pulse live RSS smoke test failed:", error.message);
  process.exitCode = 1;
});
