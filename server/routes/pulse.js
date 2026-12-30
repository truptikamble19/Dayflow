
const express = require("express");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimiter");

const router = express.Router();

// Manual refresh bypasses the shared feed cache and contacts Google News.
// Bound it per authenticated account while leaving ordinary cached reads alone.
const limitManualRefresh = createRateLimiter({
  limit: 3,
  windowMs: 5 * 60 * 1000,
  getClientKey: (req) => req.userId || "unknown",
  message: "Too many Pulse refresh requests. Please try again later.",
});

const isManualRefreshRequested = (req) => {
  const queryString = String(req.originalUrl || "").split("?")[1] || "";
  return new URLSearchParams(queryString).get("refresh") === "true";
};

const refreshRateLimit = (req, res, next) => {
  if (!isManualRefreshRequested(req)) return next();
  return limitManualRefresh(req, res, next);
};

const { createFeedCache } = require("../utils/pulseFeedCache");
const { parseRSS } = require("../utils/pulseRSSParser");
const {
  dedupeByLink,
  buildPulseSearchQuery,
  getGoogleNewsLocale,
  createConcurrencyLimiter,
  getPulseRetryAfterMs,
  getPulseRetryDelay,
  getEmptyFeedCategories
} = require("../utils/pulseFeedUtils");
const limitFeedFetch = createConcurrencyLimiter(2);
const categoryFeedCache = createFeedCache({ ttlMs: 10 * 60 * 1000, maxEntries: 100 });

// Search topics based on the student's interests.
const CATEGORY_TOPICS = {
  "Industry News":
    "(technology OR software OR engineering OR artificial intelligence)",

  "Research & Innovation":
    "(research OR innovation OR scientific discovery)",

  "Student Opportunities":
    "(internship OR scholarship OR fellowship OR hackathon OR competition OR apprenticeship)",

  "Education Updates":
    "(university OR college OR education OR admissions OR examinations)",

  "Career Radar":
    "(graduate jobs OR hiring OR careers OR recruitment)"
};

// Add stream-specific search terms.
const STREAM_TOPICS = {
  "Engineering & Technology": "engineering OR technology OR software OR computer science",
  "Medical & Healthcare": "medical OR healthcare OR life sciences",
  "Business & Commerce": "business OR finance OR commerce OR economics",
  "Law & Political Science": "law OR legal OR policy OR political science",
  "Science & Research": "science OR research OR laboratory",
  "Arts & Humanities": "arts OR humanities OR literature OR history",
  "Education": "education OR teaching OR learning",
  "Other": "student OR opportunities"
};

// Retrieve one category with bounded retries for temporary RSS throttling/outages.
async function fetchCategoryNews(category, profile) {
  const categoryTopic = CATEGORY_TOPICS[category];
  if (!categoryTopic) return { items: [], error: null };

  const streamTopic = STREAM_TOPICS[profile.stream] || "student OR opportunities";
  const specialization = profile.specialization || "";
  const region = profile.preferredRegion || "India";
  const query = buildPulseSearchQuery({
    categoryTopic,
    streamTopic,
    specialization,
    region
  });
  const newsLocale = getGoogleNewsLocale(region);
  const rssURL =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(query) +
    `&hl=${encodeURIComponent(newsLocale.hl)}&gl=${encodeURIComponent(newsLocale.gl)}&ceid=${encodeURIComponent(newsLocale.ceid)}`;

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
        error.retryAfter = response.headers?.get?.("retry-after") || null;
        error.retryAfterMs = getPulseRetryAfterMs(error.retryAfter);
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
      const retryDelay = getPulseRetryDelay(lastError?.retryAfter, attempt);
      if (retryDelay === null) break;
      if (retryDelay > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelay));
      }
    }
  }

  console.error(`[PULSE] Unable to load ${category} after retries:`, lastError?.message);
  return {
    items: [],
    error: {
      category,
      status: lastError?.status || null,
      message: lastError?.message || "Feed request failed",
      retryAfterMs: lastError?.retryAfterMs ?? null
    }
  };
}

// Get personalized opportunities and updates.
router.get("/opportunities", protect, refreshRateLimit, async (req, res) => {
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

    const categories = Array.isArray(profile.preferredCategories) &&
      profile.preferredCategories.length > 0
      ? profile.preferredCategories
      : ["Industry News", "Student Opportunities"];

    const feedResults = await Promise.all(
      categories.map((category) => {
        const cacheKey = JSON.stringify([
          category,
          profile.stream || "Other",
          profile.specialization || "",
          profile.preferredRegion || "India"
        ]);

        return categoryFeedCache.get(
          cacheKey,
          () => limitFeedFetch(() => fetchCategoryNews(category, profile)),
          { forceRefresh: isManualRefreshRequested(req) }
        );
      })
    );
    const failedCategories = feedResults
      .filter((result) => result.error)
      .map((result) => result.error);
    const staleCategories = feedResults
      .filter((result) => result.stale)
      .map((result) => result.error?.category)
      .filter(Boolean);
    const emptyCategories = getEmptyFeedCategories(categories, feedResults);
    const opportunities = dedupeByLink(feedResults
      .flatMap((result) => result.items))
      .sort((a, b) => {
        const dateA = new Date(a.publishedAt || 0).getTime();
        const dateB = new Date(b.publishedAt || 0).getTime();

        return dateB - dateA;
      });

      
// Classify opportunity leads without claiming that every announcement is open.
const {
  getOpportunityMetadata,
  dedupeSimilarOpportunities,
  isCurrentOpportunity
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


const classifiedItems = opportunities.map((item) => ({
  ...item,
  opportunityMeta: getOpportunityMetadata(item, profile.educationLevel, now, profile.preferredRegion || "India")
}));

const opportunityItems = dedupeSimilarOpportunities(classifiedItems
  .filter((item) =>
    item.opportunityMeta.isOpportunity &&
    isRecentArticle(item, 45) &&
    isCurrentOpportunity(item, currentYear)
  )
  .map((item) => ({
    ...item,
    type: "opportunity-lead",
    applicationStatus: item.opportunityMeta.applicationStatus,
    deadline: item.opportunityMeta.deadline,
    eligibilityStatus: item.opportunityMeta.eligibilityStatus,
    freshness: (() => {
      const ageDays = Math.max(0, Math.floor((now.getTime() - new Date(item.publishedAt).getTime()) / (24 * 60 * 60 * 1000)));
      return ageDays === 0 ? "Published today" : ageDays === 1 ? "Published 1 day ago" : `Published ${ageDays} days ago`;
    })(),
    opportunityMeta: undefined
  })));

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
    failedCategories,
    staleCategories,
    emptyCategories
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
