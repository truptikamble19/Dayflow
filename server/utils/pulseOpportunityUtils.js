const OPPORTUNITY_KEYWORDS =
  /\binternships?\b|\bscholarships?\b|\bfellowships?\b|\bgrants?\b|\bcompetitions?\b|\bhackathons?\b|\btraineeships?\b|\bapprenticeships?\b|\bcall for applications\b|\bapplications? open\b/i;

const CLOSED_SIGNALS =
  /\b(?:applications? (?:are )?closed|no longer accepting applications|application period (?:has )?ended|registration (?:is )?closed|closed for applications|position (?:has been )?filled)\b/i;

const OPEN_SIGNALS =
  /\b(?:apply now|applications? (?:are )?open|now accepting applications|register now|registration (?:is )?open)\b/i;

const ACTIONABLE_OPPORTUNITY_SIGNALS =
  /\b(?:apply now|applications? (?:are )?open|now accepting applications|register now|registration (?:is )?open|apply by|application deadline|last date to apply|invites? applications?|applications? invited|internship programme|scholarship programme|fellowship programme|internship opportunity|scholarship opportunity|fellowship opportunity|call for applications)\b/i;

const NON_OPPORTUNITY_NEWS_CONTEXT =
  /\b(?:report|study|survey|analysis|trends?|statistics|fraud|scam|budget|spending|policy|market|history|research finds)\b/i;

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
  apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
  aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
};

function validUTCDate(year, month, day) {
  const date = new Date(Date.UTC(year, month, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) return null;
  return date;
}

function parseDateCandidate(candidate) {
  const value = candidate.trim().replace(/[,\.]/g, " ").replace(/\s+/g, " ");

  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return validUTCDate(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  match = value.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (match) {
    // Day-first is intentional for Dayflow's default India audience.
    return validUTCDate(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  }

  match = value.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i);
  if (match && MONTHS[match[2].toLowerCase()] !== undefined) {
    return validUTCDate(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1]));
  }

  match = value.match(/^([a-z]+)\s+(\d{1,2})\s+(\d{4})$/i);
  if (match && MONTHS[match[1].toLowerCase()] !== undefined) {
    return validUTCDate(Number(match[3]), MONTHS[match[1].toLowerCase()], Number(match[2]));
  }

  return null;
}

function extractApplicationDeadline(text = "") {
  const marker = /\b(?:apply by|application deadline|applications? close on|applications? closing date|last date to apply|closing date|deadline)\b\s*[:：-]?\s*/i;
  const match = marker.exec(text);
  if (!match) return null;

  const remainder = text.slice(match.index + match[0].length);
  const datePattern = /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*,?\s*\d{4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4})\b/i;
  const dateMatch = remainder.match(datePattern);
  if (!dateMatch) return null;

  const parsed = parseDateCandidate(dateMatch[0]);
  return parsed ? parsed.toISOString().slice(0, 10) : null;
}

function getEducationLevelMatch(text = "", educationLevel = "") {
  const normalized = text.toLowerCase();
  const levelSignals = {
    School: /\\b(?:open to|for|eligible for|available to|only for)\\s+(?:high school|secondary school|school) students?\\b|\\bclass (?:10|11|12) students?\\b|\\bschool students? (?:are )?(?:eligible|can apply|may apply)\\b/i,
    Undergraduate: /\\b(?:open to|for|eligible for|available to|only for)\\s+(?:undergraduate|undergrad|bachelor'?s?|b\\.?tech|b\\.?e\\.?|b\\.?sc\\.?|b\\.?com|b\\.?a\\.?)(?: students?| candidates?| applicants?)?\\b|\\b(?:undergraduate|undergrad|bachelor'?s?|b\\.?tech|b\\.?e\\.?|b\\.?sc\\.?|b\\.?com|b\\.?a\\.?)(?: students?| candidates?| applicants?)\\s+(?:are )?(?:eligible|can apply|may apply)\\b/i,
    Postgraduate: /\\b(?:open to|for|eligible for|available to|only for)\\s+(?:postgraduate|postgrad|master'?s?|m\\.?tech|m\\.?sc\\.?|m\\.?ba|m\\.?com)(?: students?| candidates?| applicants?)?\\b|\\b(?:postgraduate|postgrad|master'?s?|m\\.?tech|m\\.?sc\\.?|m\\.?ba|m\\.?com)(?: students?| candidates?| applicants?)\\s+(?:are )?(?:eligible|can apply|may apply)\\b/i,
    Doctoral: /\\b(?:open to|for|eligible for|available to|only for)\\s+(?:doctoral|ph\\.?d\\.?|doctorate|research scholar)(?: students?| candidates?| applicants?)?\\b|\\b(?:doctoral|ph\\.?d\\.?|doctorate|research scholar)(?: students?| candidates?| applicants?)\\s+(?:are )?(?:eligible|can apply|may apply)\\b/i
  };

  const mentioned = Object.entries(levelSignals)
    .filter(([, pattern]) => pattern.test(normalized))
    .map(([level]) => level);

  if (mentioned.length === 0) return "Not specified";
  if (!levelSignals[educationLevel]) return "Check eligibility";
  return mentioned.includes(educationLevel) ? "Potential match" : "May not match";
}

function getOpportunityMetadata(item, educationLevel = "Other", now = new Date()) {
  const text = String(item.title || "") + " " + String(item.description || "");
  const mentionsOpportunity = OPPORTUNITY_KEYWORDS.test(text);
  const isNonOpportunityNews = NON_OPPORTUNITY_NEWS_CONTEXT.test(text);
  const hasActionableSignal = ACTIONABLE_OPPORTUNITY_SIGNALS.test(text);
  const isOpportunity = mentionsOpportunity && (!isNonOpportunityNews || hasActionableSignal);
  const deadline = extractApplicationDeadline(text);
  const deadlineDate = deadline ? new Date(deadline + "T23:59:59.999Z") : null;
  const deadlinePassed = deadlineDate && deadlineDate < now;
  const closed = CLOSED_SIGNALS.test(text) || Boolean(deadlinePassed);
  const explicitlyOpen = OPEN_SIGNALS.test(text) && !closed;

  return {
    isOpportunity,
    deadline,
    applicationStatus: !isOpportunity
      ? null
      : closed
        ? "Closed"
        : explicitlyOpen
          ? "Open"
          : "Check source",
    eligibilityStatus: isOpportunity
      ? getEducationLevelMatch(text, educationLevel)
      : null
  };
}

module.exports = {
  extractApplicationDeadline,
  getEducationLevelMatch,
  getOpportunityMetadata,
  isCurrentOpportunity
};

/**
 * Excludes announcements that refer only to a previous calendar year.
 * A current-year mention keeps an item eligible for further review.
 */
function isCurrentOpportunity(item, currentYear = new Date().getFullYear()) {
  const text = `${item.title || ""} ${item.description || ""}`;
  const years = text.match(/\b20\d{2}\b/g) || [];
  const hasOldYearWithoutCurrentYear = years.some(
    (year) => Number(year) < currentYear
  ) && !years.includes(String(currentYear));
  return !hasOldYearWithoutCurrentYear;
}
