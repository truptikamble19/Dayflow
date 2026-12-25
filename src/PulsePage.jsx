
import { useEffect, useState } from "react";
import {
  RadioTower,
  GraduationCap,
  BookOpen,
  MapPin,
  Save,
  CheckCircle2,
  LoaderCircle,
  BriefcaseBusiness,
  Newspaper,
  RefreshCw,
  ExternalLink,
} from "lucide-react";

import "./PulsePage.css";

const STREAMS = [
  "Engineering & Technology",
  "Medical & Healthcare",
  "Business & Commerce",
  "Law & Political Science",
  "Science & Research",
  "Arts & Humanities",
  "Education",
  "Other",
];

const LEVELS = [
  "School",
  "Undergraduate",
  "Postgraduate",
  "Doctoral",
  "Other",
];

const CATEGORIES = [
  "Industry News",
  "Research & Innovation",
  "Student Opportunities",
  "Education Updates",
  "Career Radar",
];

const DEFAULT_PROFILE = {
  educationLevel: "Undergraduate",
  stream: "Other",
  specialization: "",
  preferredCategories: [
    "Industry News",
    "Student Opportunities",
  ],
  preferredRegion: "India",
};

export default function PulsePage({ API }) {
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [opportunities, setOpportunities] = useState([]);
  const [news, setNews] = useState([]);
const [officialSources, setOfficialSources] = useState([]);
const [feedLoading, setFeedLoading] = useState(false);
const [feedError, setFeedError] = useState("");
const [feedWarning, setFeedWarning] = useState("");
const [activeCategory, setActiveCategory] = useState("All");
const [activeFeed, setActiveFeed] = useState("opportunities");
const [lastUpdated, setLastUpdated] = useState(null);

// Load personalized news and opportunities.
const loadOpportunities = async (forceRefresh = false) => {
  setFeedLoading(true);
  setFeedError("");

  try {
    const response = await fetch(
      `${API}/pulse/opportunities${forceRefresh ? "?refresh=true" : ""}`,
      {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("dayflow_token")}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(
        data.message || "Unable to load opportunities."
      );
    }

    setOpportunities(
      Array.isArray(data.opportunities)
        ? data.opportunities
        : []
    );

    setNews(
  Array.isArray(data.news)
    ? data.news
    : []
);

    setOfficialSources(
      Array.isArray(data.officialSources)
        ? data.officialSources
        : []
    );

    const failedCategories = data.feedStatus?.failedCategories || [];
    const staleCategories = data.feedStatus?.staleCategories || [];
    const emptyCategories = data.feedStatus?.emptyCategories || [];
    const warningParts = [];

    if (staleCategories.length) {
      warningParts.push(
        "Showing previously saved results because these feeds could not be refreshed: " +
          staleCategories.join(", ") + "."
      );
    }

    const staleSet = new Set(staleCategories);
    const unavailableCategories = failedCategories
      .map((item) => item.category)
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

    setFeedWarning(warningParts.join(" "));

    setLastUpdated(new Date());
  } catch (err) {
    setFeedWarning("");
    setFeedError(err.message);
  } finally {
    setFeedLoading(false);
  }
};

  // Load the student's saved education preferences.
  useEffect(() => {
    const loadProfile = async () => {
      try {
        const response = await fetch(
          `${API}/auth/education-profile`,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem("dayflow_token")}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Unable to load preferences."
          );
        }

        const savedProfile = {
  ...DEFAULT_PROFILE,
  ...(data.educationProfile || {}),
};

savedProfile.preferredCategories =
  Array.isArray(savedProfile.preferredCategories) &&
  savedProfile.preferredCategories.length > 0
    ? savedProfile.preferredCategories
    : DEFAULT_PROFILE.preferredCategories;

setProfile(savedProfile);

// Load the feed using the saved backend profile.
await loadOpportunities();
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [API]);

  const updateField = (field, value) => {
    setProfile((previous) => ({
      ...previous,
      [field]: value,
    }));

    setSuccess("");
  };

  const toggleCategory = (category) => {
    const selected = profile.preferredCategories || [];

    if (selected.includes(category) && selected.length === 1) {
      setError("Select at least one category to keep your Pulse feed active.");
      return;
    }

    setProfile((previous) => ({
      ...previous,
      preferredCategories: selected.includes(category)
        ? selected.filter((item) => item !== category)
        : [...selected, category],
    }));

    setError("");
    setSuccess("");
  };

  // Save preferences to MongoDB.
  const saveProfile = async (event) => {
    event.preventDefault();

    if (!profile.preferredCategories?.length) {
      setError("Select at least one category to keep your Pulse feed active.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `${API}/auth/education-profile`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("dayflow_token")}`,
          },
          body: JSON.stringify(profile),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to save preferences."
        );
      }

      setProfile({
        ...DEFAULT_PROFILE,
        ...(data.educationProfile || profile),
      });

      setSuccess("Your education preferences have been saved!");
      await loadOpportunities();
setActiveCategory("All");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="pulse-loading">
        <LoaderCircle className="pulse-spinner" size={25} />
        <p>Loading your preferences...</p>
      </div>
    );
  }

  return (
    <div className="pulse-page">

      <div className="pulse-header">
        <div>
          <div className="pulse-eyebrow">
            <RadioTower size={15} />
            YOUR PERSONALIZED KNOWLEDGE FEED
          </div>

          <h1>Dayflow Pulse</h1>

          <p>
            Stay informed about the developments that matter
            to your education and future.
          </p>
        </div>

        <div className="pulse-header-icon">
          <RadioTower size={29} />
        </div>
      </div>

      <form onSubmit={saveProfile}>

        <section className="pulse-card">
          <div className="pulse-section-heading">
            <div className="pulse-section-icon">
              <GraduationCap size={20} />
            </div>

            <div>
              <h2>Your education profile</h2>
              <p>
                Tell us what you're studying so we can
                personalize your daily updates.
              </p>
            </div>
          </div>

          <div className="pulse-form-grid">

            <label className="pulse-field">
              <span>Education level</span>

              <select
                value={profile.educationLevel}
                onChange={(event) =>
                  updateField("educationLevel", event.target.value)
                }
              >
                {LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>

            <label className="pulse-field">
              <span>Education stream</span>

              <select
                value={profile.stream}
                onChange={(event) =>
                  updateField("stream", event.target.value)
                }
              >
                {STREAMS.map((stream) => (
                  <option key={stream} value={stream}>
                    {stream}
                  </option>
                ))}
              </select>
            </label>

            <label className="pulse-field pulse-full-width">
              <span>Specialization / Course</span>

              <input
                type="text"
                placeholder="e.g. Computer Science Engineering"
                value={profile.specialization}
                onChange={(event) =>
                  updateField("specialization", event.target.value)
                }
              />

              <small>
                Enter your degree, branch or specific subject.
              </small>
            </label>

            <label className="pulse-field pulse-full-width">
              <span>
                <MapPin size={14} />
                Preferred region
              </span>

              <input
                type="text"
                placeholder="e.g. India, USA, Global"
                value={profile.preferredRegion}
                onChange={(event) =>
                  updateField("preferredRegion", event.target.value)
                }
              />
            </label>

          </div>
        </section>

        <section className="pulse-card">
          <div className="pulse-section-heading">
            <div className="pulse-section-icon">
              <BookOpen size={20} />
            </div>

            <div>
              <h2>Your daily interests</h2>
              <p>
                Select the types of updates you want to receive.
              </p>
            </div>
          </div>

          <div className="pulse-category-list">
            {CATEGORIES.map((category) => (
              <label
                className="pulse-category"
                key={category}
              >
                <input
                  type="checkbox"
                  checked={profile.preferredCategories.includes(category)}
                  onChange={() => toggleCategory(category)}
                />

                <span className="pulse-custom-checkbox">
                  {profile.preferredCategories.includes(category) && (
                    <CheckCircle2 size={16} />
                  )}
                </span>

                <span>{category}</span>
              </label>
            ))}
          </div>
        </section>

        {error && (
          <div className="pulse-message pulse-error">
            {error}
          </div>
        )}

        {success && (
          <div className="pulse-message pulse-success">
            <CheckCircle2 size={17} />
            {success}
          </div>
        )}

        <div className="pulse-save-area">
          <p>Your preferences can be changed anytime.</p>

          <button
            className="pulse-save-button"
            type="submit"
            disabled={saving}
          >
            {saving ? (
              <LoaderCircle className="pulse-spinner" size={17} />
            ) : (
              <Save size={17} />
            )}

            {saving ? "Saving..." : "Save preferences"}
          </button>
        </div>

      </form>

      {/* OPPORTUNITY FEED */}
<section className="pulse-feed">

  <div className="pulse-feed-header">
    <div>
      <div className="pulse-eyebrow">
        <RadioTower size={15} />
        YOUR PERSONALIZED FEED
      </div>

      <h2>Opportunities & Updates</h2>

      <p>
        Updates selected using your education profile and interests.
      </p>

      {lastUpdated && (
        <small>
          Last checked: {lastUpdated.toLocaleTimeString()}
        </small>
      )}
    </div>

    <button
      type="button"
      className="pulse-refresh-button"
      onClick={() => loadOpportunities(true)}
      disabled={feedLoading}
    >
      <RefreshCw
        size={16}
        className={feedLoading ? "pulse-spinner" : ""}
      />
      {feedLoading ? "Refreshing..." : "Refresh"}
    </button>
  </div>

  {/* FEED TYPE TABS */}
<div className="pulse-feed-tabs">

  <button
    type="button"
    className={
      activeFeed === "opportunities"
        ? "pulse-feed-tab active"
        : "pulse-feed-tab"
    }
    onClick={() => {
      setActiveFeed("opportunities");
      setActiveCategory("All");
    }}
  >
    <BriefcaseBusiness size={16} />
    Opportunities ({opportunities.length})
  </button>

  <button
    type="button"
    className={
      activeFeed === "news"
        ? "pulse-feed-tab active"
        : "pulse-feed-tab"
    }
    onClick={() => {
      setActiveFeed("news");
      setActiveCategory("All");
    }}
  >
    <Newspaper size={16} />
    General News ({news.length})
  </button>

</div>

  {/* CATEGORY FILTERS */}
  <div className="pulse-feed-filters">

    {["All", ...profile.preferredCategories].map((category) => (
      <button
        type="button"
        key={category}
        className={
          activeCategory === category
            ? "pulse-filter active"
            : "pulse-filter"
        }
        onClick={() => setActiveCategory(category)}
      >
        {category}
      </button>
    ))}

  </div>

  {/* LOADING */}
  {feedLoading && (
    <div className="pulse-feed-state">
      <LoaderCircle
        size={25}
        className="pulse-spinner"
      />
      <p>Finding relevant updates for you...</p>
    </div>
  )}

  {/* ERROR */}
  {!feedLoading && feedError && (
    <div className="pulse-message pulse-error">
      {feedError}
      <button
        type="button"
        onClick={loadOpportunities}
      >
        Try again
      </button>
    </div>
  )}

  
{feedWarning && !feedLoading && (
    <div className="pulse-message pulse-warning" role="status">
      {feedWarning}
    </div>
  )}

  {/* FEED CARDS */}
{!feedLoading && !feedError && (
  <>
    {(() => {
      const currentItems =
  activeFeed === "opportunities"
    ? opportunities
    : news;

const filtered = currentItems
  .filter((item, index, array) =>
    index === array.findIndex(
      (other) => other.link === item.link
    )
  )
  .filter((item) =>
    activeCategory === "All" ||
    item.category === activeCategory
  );

      if (filtered.length === 0) {
        return (
          <div className="pulse-feed-state">
            <Newspaper size={30} />

            <h3>
              {activeFeed === "opportunities"
                ? "No opportunities found"
                : "No news found"}
            </h3>

            <p>
              Try another category or refresh your feed.
            </p>
          </div>
        );
      }

      return (
        <div className="pulse-opportunity-grid">

          {filtered.map((item, index) => (
            <article
              className="pulse-opportunity-card"
              key={`${item.link}-${index}`}
            >

              <div className="pulse-opportunity-top">
                <span className="pulse-opportunity-category">
                  {item.category}
                </span>

                {activeFeed === "opportunities"
                  ? <BriefcaseBusiness size={18} />
                  : <Newspaper size={18} />}
              </div>

              <h3>{item.title}</h3>

              <p className="pulse-opportunity-description">
                {item.description ||
                  "Open the original article to explore this update."}
              </p>

              {activeFeed === "opportunities" && (
                <div className="pulse-opportunity-status" aria-label="Opportunity details">
                  <span className={`pulse-status-chip ${item.applicationStatus === "Open" ? "is-open" : item.applicationStatus === "Closed" ? "is-closed" : "needs-check"}`}>
                    {item.applicationStatus || "Check source"}
                  </span>
                  <span className="pulse-status-chip needs-check">
                    {item.eligibilityStatus === "Potential match"
                      ? "Potential level match"
                      : item.eligibilityStatus === "May not match"
                        ? "Check level eligibility"
                        : "Eligibility not specified"}
                  </span>
                  {item.deadline && (
                    <span className="pulse-deadline">
                      Apply by {new Date(`${item.deadline}T00:00:00`).toLocaleDateString()}
                    </span>
                  )}
                </div>
              )}

              <div className="pulse-opportunity-meta">
                <span>{item.source || "News source"}</span>

                <span>
                  {item.publishedAt &&
                  !Number.isNaN(
                    new Date(item.publishedAt).getTime()
                  )
                    ? new Date(
                        item.publishedAt
                      ).toLocaleDateString()
                    : "Date unavailable"}
                </span>
              </div>

              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="pulse-read-link"
              >
                Read full update
                <ExternalLink size={14} />
              </a>

            </article>
          ))}

        </div>
      );
    })()}
  </>
)}


  {/* OFFICIAL SOURCES */}
  {!feedLoading && officialSources.length > 0 && (
    <div className="pulse-official-section">

      <div className="pulse-section-heading">
        <div className="pulse-section-icon">
          <BriefcaseBusiness size={20} />
        </div>

        <div>
          <h2>Official opportunity portals</h2>
          <p>
            Explore opportunities directly from their official platforms.
          </p>
        </div>
      </div>

      {officialSources.map((source) => (
        <div
          className="pulse-official-card"
          key={source.link}
        >
          <div>
            <strong>{source.title}</strong>
            <p>{source.description}</p>
            <small>{source.source}</small>
          </div>

          <a
            href={source.link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Visit ${source.title}`}
          >
            <ExternalLink size={18} />
          </a>
        </div>
      ))}

    </div>
  )}

  <p className="pulse-feed-disclaimer">
    News articles are announcements, not necessarily active openings.
    Always check eligibility, deadlines and application details on
    the original source before applying.
  </p>

</section>

    </div>
  );
}
