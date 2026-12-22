
const express = require("express");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");

const router = express.Router();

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

// Decode basic XML entities.
function decodeXML(value = "") {
  return value
    .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'");
}

// Read RSS items.
function parseRSS(xml, category) {
  const items = xml.match(/<item[\s\S]*?<\/item>/g) || [];

  return items.map((item) => {
    const getValue = (tag) => {
      const match = item.match(
        new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`)
      );

      return match ? decodeXML(match[1].trim()) : "";
    };

    const title = getValue("title");
    const link = getValue("link");
    const description = getValue("description");
    const pubDate = getValue("pubDate");
    const source = getValue("source");

    if (!title || !link) return null;

    return {
      title,
      link,
      description: description.replace(/<[^>]*>/g, "").slice(0, 300),
      publishedAt: pubDate || null,
      source: source || "Google News",
      category
    };
  }).filter(Boolean);
}

// Retrieve news for one category.
async function fetchCategoryNews(category, profile) {
  const categoryTopic = CATEGORY_TOPICS[category];

  if (!categoryTopic) return [];

  const streamTopic =
    STREAM_TOPICS[profile.stream] || "student opportunities";

  const specialization = profile.specialization || "";

  const region = profile.preferredRegion || "India";

  const query = [
  categoryTopic,
  streamTopic,
  specialization,
  region,
  "when:3m"
]
  .filter(Boolean)
  .join(" ");

  const rssURL =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(query) +
    "&hl=en-IN&gl=IN&ceid=IN:en";

  try {
    const response = await fetch(rssURL, {
      signal: AbortSignal.timeout(10000),
      headers: {
        "User-Agent": "Dayflow/1.0"
      }
    });

    if (!response.ok) {
      throw new Error(`RSS request failed: ${response.status}`);
    }

    const xml = await response.text();
    console.log(`[PULSE DEBUG] ${category} response:`, {
  status: response.status,
  contentType: response.headers.get("content-type"),
  responsePreview: xml.slice(0, 1000)
});

const parsedItems = parseRSS(xml, category);

console.log(
  `[PULSE DEBUG] ${category}:`,
  {
    rssLength: xml.length,
    parsedCount: parsedItems.length,
    sampleDates: parsedItems.slice(0, 5).map(
      item => ({
        title: item.title,
        publishedAt: item.publishedAt
      })
    )
  }
);

return parsedItems;
  } catch (error) {
    console.error(`Pulse feed error (${category}):`, error.message);
    return [];
  }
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

    const results = await Promise.all(
      categories.map((category) =>
        fetchCategoryNews(category, profile)
      )
    );

    const opportunities = results
      .flat()
      .filter((item, index, array) =>
        index === array.findIndex(
          (other) => other.link === item.link
        )
      )
      .sort((a, b) => {
        const dateA = new Date(a.publishedAt || 0).getTime();
        const dateB = new Date(b.publishedAt || 0).getTime();

        return dateB - dateA;
      });

      
// Separate potential opportunity announcements from general news.
const opportunityKeywords =
  /\binternship(s)?\b|\bscholarship(s)?\b|\bfellowship(s)?\b|\bgrant(s)?\b|\bcompetition(s)?\b|\bhackathon(s)?\b|\bapply now\b|\bapplications? open\b|\bcall for applications\b|\btraineeship(s)?\b|\bapprenticeship(s)?\b|\bresearch programme(s)?\b/i;

const now = new Date();
const currentYear = now.getFullYear();

const cutoffDate = new Date(
  now.getTime() - 90 * 24 * 60 * 60 * 1000
);

// Shared freshness check for both feeds.

function isRecentArticle(item, maxAgeDays = 90) {
  const publishedDate = new Date(item.publishedAt);

  if (Number.isNaN(publishedDate.getTime())) {
    return false;
  }

  const cutoff = new Date(
    now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000
  );

  if (
    publishedDate < cutoff ||
    publishedDate > new Date(now.getTime() + 24 * 60 * 60 * 1000)
  ) {
    return false;
  }

  return true;
}


// Reject announcements explicitly referring only to previous years.
function isCurrentOpportunity(item) {
  const text = `${item.title} ${item.description}`;
  const years = text.match(/\b20\d{2}\b/g) || [];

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

// Genuine potential opportunity leads.
const opportunityItems = opportunities
  .filter((item) => {
    const text = `${item.title} ${item.description}`;

    return (
      opportunityKeywords.test(text) &&
      isRecentArticle(item) &&
      isCurrentOpportunity(item)
    );
  })
  .map((item) => ({
    ...item,
    type: "opportunity-lead",
    freshness: "Recently published"
  }));

// General news: exclude opportunity announcements and outdated articles.
const newsItems = opportunities
  .filter((item) => {
    const text = `${item.title} ${item.description}`;

    return (
      !opportunityKeywords.test(text) &&
isRecentArticle(item, 180)
    );
  })
  .map((item) => ({
    ...item,
    type: "news"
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
