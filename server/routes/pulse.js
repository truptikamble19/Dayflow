
const express = require("express");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");

const router = express.Router();

const { createFeedCache } = require("../utils/pulseFeedCache");
const categoryFeedCache = createFeedCache({ ttlMs: 10 * 60 * 1000, maxEntries: 100 });

// Search topics based on the student's interests.
const CATEGORY_TOPICS = {
  "Industry News":
    "(technology OR software OR engineering OR artificial intelligence)",

  "Research & Innovation":
    "(research OR innovation OR scientific discovery)",

  "Student Opportunities":
  "internship scholarship fellowship hackathon competition",

  "Education Updates":
    "(university OR college OR education OR admissions OR examinations)",

  "Career Radar":
    "(graduate jobs OR hiring OR careers OR recruitment)"
};

// Add stream-specific search terms.
const STREAM_TOPICS = {
  "Engineering & Technology": "engineering technology",
  "Medical & Healthcare": "medical healthcare life sciences",
  "Business & Commerce": "business finance commerce economics",
  "Law & Political Science": "law legal policy political science",
  "Science & Research": "science research laboratory",
  "Arts & Humanities": "arts humanities literature history",
  "Education": "education teaching learning",
  "Other": "student opportunities"
};

// Decode named, decimal and hexadecimal XML entities.
function decodeXML(value = "") {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function stripMarkup(value = "") {
  return decodeXML(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Supports both RSS <item> records and Atom <entry> records.
function parseRSS(xml, category) {
  const records = [
    ...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)
  ];

  const readTag = (record, names) => {
    for (const name of names) {
      const match = record.match(
        new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?" + name + "\\s*>", "i")
      );
      if (match) return match[1].trim();
    }
    return "";
  };

  return records.map(([, recordType, record]) => {
    const title = stripMarkup(readTag(record, ["title"]));
    const atomLink = record.match(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/i);
    const href = atomLink?.[1]?.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const rel = atomLink?.[1]?.match(/\brel=["']([^"']+)["']/i)?.[1];
    const rssLink = readTag(record, ["link"]);
    const link = href && (!rel || rel === "alternate")
      ? decodeXML(href)
      : stripMarkup(rssLink);
    const description = stripMarkup(
      readTag(record, ["description", "summary", "content:encoded", "content"])
    );
    const publishedAt = stripMarkup(
      readTag(record, ["pubDate", "published", "updated", "date", "dc:date"])
    );
    const source = stripMarkup(readTag(record, ["source", "author", "name"]));

    if (!title || !link) return null;
    return {
      title,
      link,
      description: description.slice(0, 300),
      publishedAt: publishedAt || null,
      source: source || (recordType.toLowerCase() === "entry" ? "News source" : "Google News"),
      category
    };
  }).filter(Boolean);
}

// Retrieve one category with bounded retries for temporary RSS throttling/outages.
async function fetchCategoryNews(category, profile) {
  const categoryTopic = CATEGORY_TOPICS[category];
  if (!categoryTopic) return { items: [], error: null };

  const streamTopic = STREAM_TOPICS[profile.stream] || "student opportunities";
  const specialization = profile.specialization || "";
  const region = profile.preferredRegion || "India";
  const query = [categoryTopic, streamTopic, specialization, region, "when:3m"]
    .filter(Boolean)
    .join(" ");
  const rssURL =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(query) +
    "&hl=en-IN&gl=IN&ceid=IN:en";

  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(rssURL, {
        signal: AbortSignal.timeout(10000),
        headers: { "User-Agent": "Dayflow/1.0" }
      });

      if (!response.ok) {
        const error = new Error(`RSS request failed with status ${response.status}`);
        error.status = response.status;
        if (response.status !== 429 && response.status < 500) throw error;
        lastError = error;
      } else {
        const xml = await response.text();
        const items = parseRSS(xml, category);
        if (items.length === 0) {
          console.warn(`[PULSE] ${category}: feed returned no parseable articles.`);
        }
        return { items, error: null };
      }
    } catch (error) {
      lastError = error;
      if (error.status && error.status !== 429 && error.status < 500) break;
    }

    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }

  console.error(`[PULSE] Unable to load ${category} after retries:`, lastError?.message);
  return {
    items: [],
    error: {
      category,
      status: lastError?.status || null,
      message: lastError?.message || "Feed request failed"
    }
  };
}

// Get personalized opportunities and updates.
router.get("/opportunities", protect, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select(
      "educationProfile"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    const profile = user.educationProfile || {};

    const categories = Array.isArray(profile.preferredCategories)
      ? profile.preferredCategories
      : ["Student Opportunities"];

    const feedResults = await Promise.all(
      categories.map((category) => {
        const cacheKey = [
          category,
          profile.stream || "Other",
          profile.specialization || "",
          profile.preferredRegion || "India"
        ].join("|");

        return categoryFeedCache.get(
          cacheKey,
          () => fetchCategoryNews(category, profile)
        );
      })
    );
    const failedCategories = feedResults
      .filter((result) => result.error)
      .map((result) => result.error);
    const opportunities = feedResults
      .flatMap((result) => result.items)
      .filter((item, index, array) =>
        index === array.findIndex((other) => other.link === item.link)
      )
      .sort((a, b) => {
        const dateA = new Date(a.publishedAt || 0).getTime();
        const dateB = new Date(b.publishedAt || 0).getTime();

        return dateB - dateA;
      });

      
// Classify opportunity leads without claiming that every announcement is open.
const {
  getOpportunityMetadata
} = require("../utils/pulseOpportunityUtils");

const now = new Date();
const currentYear = now.getFullYear();
const cutoffDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

// Shared freshness check for both feeds.
function isRecentArticle(item, maxAgeDays = 90) {
  const publishedDate = new Date(item.publishedAt);
  if (Number.isNaN(publishedDate.getTime())) return false;

  const cutoff = new Date(now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000);
  return publishedDate >= cutoff &&
    publishedDate <= new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

// Reject announcements explicitly referring only to previous years.
function isCurrentOpportunity(item) {
  const text = `${item.title} ${item.description}`;
  const years = text.match(/\\b20\\d{2}\\b/g) || [];
  const hasOldYearWithoutCurrentYear = years.some(
    (year) => Number(year) < currentYear
  ) && !years.includes(String(currentYear));
  return !hasOldYearWithoutCurrentYear;
}

console.log("[PULSE DEBUG] Before freshness filter:", {
  totalArticles: opportunities.length,
  cutoffDate: cutoffDate.toISOString(),
  currentDate: now.toISOString()
});

const classifiedItems = opportunities.map((item) => ({
  ...item,
  opportunityMeta: getOpportunityMetadata(item, profile.educationLevel, now)
}));

const opportunityItems = classifiedItems
  .filter((item) =>
    item.opportunityMeta.isOpportunity &&
    isRecentArticle(item) &&
    isCurrentOpportunity(item)
  )
  .map((item) => ({
    ...item,
    type: "opportunity-lead",
    applicationStatus: item.opportunityMeta.applicationStatus,
    deadline: item.opportunityMeta.deadline,
    eligibilityStatus: item.opportunityMeta.eligibilityStatus,
    freshness: "Recently published",
    opportunityMeta: undefined
  }));

const newsItems = classifiedItems
  .filter((item) =>
    !item.opportunityMeta.isOpportunity &&
    isRecentArticle(item, 180)
  )
  .map((item) => ({
    ...item,
    type: "news",
    opportunityMeta: undefined
  }));

console.log("[PULSE DEBUG] After classification:", {
  fetchedCount: opportunities.length,
  opportunityCount: opportunityItems.length,
  newsCount: newsItems.length
});

// Official opportunity portals.
const officialSources = [];

const region = String(
  profile.preferredRegion || "India"
).toLowerCase();

const isIndia = /india/.test(region);
const isGlobal = /global|worldwide|international/.test(region);

const selectedCategories = categories;

const wantsOpportunities =
  selectedCategories.includes("Student Opportunities") ||
  selectedCategories.includes("Career Radar");

const wantsResearch =
  selectedCategories.includes("Research & Innovation");

// AICTE: Indian internships across educational streams.
if (isIndia && wantsOpportunities) {
  officialSources.push({
    title: "AICTE National Internship Portal",
    description:
      "Explore internships from verified organisations, government bodies and companies across India.",
    category: "Internship",
    source: "AICTE · Ministry of Education",
    link: "https://internship.aicte-india.org/internships",
    type: "official-source"
  });
}

// National Scholarship Portal.
if (
  isIndia &&
  (
    wantsOpportunities ||
    selectedCategories.includes("Education Updates")
  )
) {
  officialSources.push({
    title: "National Scholarship Portal",
    description:
      "Explore central and state government scholarship schemes, eligibility requirements and application announcements.",
    category: "Scholarship",
    source: "Government of India",
    link: "https://scholarships.gov.in/",
    type: "official-source"
  });
}

// INSPIRE: relevant science and research pathways.
const scienceStreams = [
  "Science & Research",
  "Engineering & Technology",
  "Medical & Healthcare"
];

if (
  isIndia &&
  (
    scienceStreams.includes(profile.stream) ||
    wantsResearch
  )
) {
  officialSources.push({
    title: "INSPIRE Programme",
    description:
      "Explore science scholarships, research pathways and internship announcements from the Department of Science and Technology.",
    category: "Research & Scholarship",
    source: "Department of Science & Technology",
    link: "https://online-inspire.gov.in/",
    type: "official-source"
  });
}

// UNICEF: international internship programme.
if (isGlobal && wantsOpportunities) {
  officialSources.push({
    title: "UNICEF Internship Programme",
    description:
      "Explore international internships for eligible undergraduate, graduate and PhD students from diverse academic backgrounds.",
    category: "International Internship",
    source: "UNICEF",
    link: "https://www.unicef.org/careers/internships",
    type: "official-source"
  });
}


    return res.json({
  success: true,

  profile: {
    educationLevel: profile.educationLevel,
    stream: profile.stream,
    specialization: profile.specialization,
    preferredRegion: profile.preferredRegion,
    preferredCategories: categories
  },

  opportunities: opportunityItems,
  news: newsItems,

  officialSources,

  feedStatus: {
    requestedCategories: categories.length,
    successfulCategories: categories.length - failedCategories.length,
    failedCategories
  },

  total: {
    opportunities: opportunityItems.length,
    news: newsItems.length
  }
});

  } catch (error) {
    console.error("Pulse API error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load Dayflow Pulse updates."
    });
  }
});

module.exports = router;
