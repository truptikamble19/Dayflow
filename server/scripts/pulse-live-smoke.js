const { parseRSS } = require("../utils/pulseRSSParser");
const {
  getGoogleNewsLocale,
  getPulseRetryAfterMs,
  getPulseRetryDelay
} = require("../utils/pulseFeedUtils");

const preferredRegion = process.env.PULSE_REGION || "India";
const newsLocale = getGoogleNewsLocale(preferredRegion);

const queries = [
  {
    label: "production-shaped student opportunity query",
    query: `(internship OR scholarship OR fellowship OR hackathon) (engineering OR technology OR software OR computer science) ${preferredRegion}`
  },
  {
    label: "category and region query without stream restriction",
    query: `(internship OR scholarship OR fellowship OR hackathon) ${preferredRegion}`
  },
  {
    label: "broad live-feed control query",
    query: `internship ${preferredRegion}`
  }
];

const MAX_ATTEMPTS = 3;

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function fetchAndParse(query) {
  const feedUrl = new URL("https://news.google.com/rss/search");
  feedUrl.searchParams.set("q", query);
  feedUrl.searchParams.set("hl", newsLocale.hl);
  feedUrl.searchParams.set("gl", newsLocale.gl);
  feedUrl.searchParams.set("ceid", newsLocale.ceid);

  let lastError;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(feedUrl, {
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "Dayflow-Pulse-Live-Smoke/1.0" }
      });

      if (!response.ok) {
        const error = new Error(
          "Google News RSS returned HTTP " + response.status + " for query: " + query
        );
        error.status = response.status;

        if (response.status !== 429 && response.status < 500) {
          throw error;
        }

        lastError = error;
        await response.body?.cancel().catch(() => {});
        if (attempt < MAX_ATTEMPTS - 1) {
          const retryAfter = response.headers.get("retry-after");
          const delay = getPulseRetryDelay(retryAfter, attempt);
          if (delay === null) {
            error.retryAfterMs = getPulseRetryAfterMs(retryAfter);
            error.deferRetry = true;
            throw error;
          }

          console.warn(
            "Google News returned HTTP " + response.status +
            "; retrying in " + delay + "ms (attempt " + (attempt + 2) +
            " of " + MAX_ATTEMPTS + ")."
          );
          await wait(delay);
          continue;
        }
        break;
      }

      const xml = await response.text();
      if (!/<(?:rss|feed)\b/i.test(xml)) {
        const contentType = response.headers.get("content-type") || "unknown content type";
        const preview = xml.slice(0, 600).replace(/\s+/g, " ").trim();
        throw new Error(
          "Google News returned HTTP " + response.status + " with " +
          contentType + ", not RSS/Atom. Response preview: " + preview
        );
      }

      return parseRSS(xml, "Student Opportunities");
    } catch (error) {
      lastError = error;
      const retryable = !error.status || error.status === 429 || error.status >= 500;
      if (error.deferRetry || !retryable || attempt === MAX_ATTEMPTS - 1) {
        throw error;
      }

      const delay = getPulseRetryDelay(null, attempt);
      console.warn(
        "Google News request failed: " + error.message +
        "; retrying in " + delay + "ms (attempt " + (attempt + 2) +
        " of " + MAX_ATTEMPTS + ")."
      );
      await wait(delay);
    }
  }

  throw lastError || new Error("Google News RSS request failed after retries.");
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

  console.log("Preferred region: " + preferredRegion);
  console.log("Google News edition: " + newsLocale.hl + "/" + newsLocale.gl + "/" + newsLocale.ceid);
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
