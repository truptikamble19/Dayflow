const OPPORTUNITY_KEYWORDS =
  /\binternships?\b|\bscholarships?\b|\bfellowships?\b|\bgrants?\b|\bcompetitions?\b|\bhackathons?\b|\btraineeships?\b|\bapprenticeships?\b|\bcall for applications\b/i;

const CLOSED_SIGNALS =
  /\b(?:applications? (?:are )?closed|no longer accepting applications|application period (?:has )?ended|registration (?:is )?closed|closed for applications|position (?:has been )?filled|(?:application|registration|opportunity|deadline) (?:has )?expired|expired (?:application|registration|opportunity|deadline))\b/i;

const OPEN_SIGNALS =
  /\b(?:apply now|applications? (?:are )?(?:now )?open|(?:now )?open for applications|now accepting applications|register now|registration (?:is )?(?:now )?open)\b/i;

// A future scheduled opening is not evidence that applications are open today.
const FUTURE_OPENING_SIGNALS =
  /\b(?:applications?|registration)\s+(?:(?:are|will)\s+)?(?:now\s+)?open\s+(?:on|from|in|starting|beginning|soon|shortly|next)\b|\b(?:applications?|registration)\s+(?:(?:are|will)\s+)?(?:now\s+)?open\s+(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}(?:st|nd|rd|th)?[\s/-]+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:[\s,/-]+\d{4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}[/. -]\d{1,2}[/. -]\d{4})\b|\b(?:applications?|registration)\s+will\s+open\b|\bwill\s+(?:soon\s+)?open\s+for\s+applications\b|\bwill\s+be\s+open\s+for\s+applications\b/i;

const ACTIONABLE_OPPORTUNITY_SIGNALS =
  /\b(?:apply now|applications? (?:are )?(?:now )?open|(?:now )?open for applications|now accepting applications|register now|registration (?:is )?(?:now )?open|apply by|application deadline|last date to apply|invites? applications?|applications? invited|call for applications)\b/i;

const NON_OPPORTUNITY_NEWS_CONTEXT =
  /\b(?:report|study|survey|analysis|trends?|statistics|fraud|scam|budget|spending|policy|market|history|research finds|roundup|list of scholarships|top \d+ .*scholarships?|records? \d|internship placement|placement rate|how .{0,80}(?:landed|secured|got) .{0,50}internship|profile of .{0,50}intern)\b/i;

const GENERAL_FUNDING_NEWS_CONTEXT =
  /\b(?:grants? to strengthen .{0,80}(?:ties|cooperation|collaboration)|funding awarded to .{0,80}(?:institutions?|universities?|research centres?)|awards? .*research ties)\b/i;

// Coverage of a completed event is not an application opportunity unless the
// same item also contains an explicit application/registration action.
const EVENT_COVERAGE_CONTEXT =
  /\b(?:hackathon|competition|contest)\b.{0,100}\b(?:winners? (?:to visit|will visit|announced|selected)|receives? over? \d+ entries|receives? \d+ entries|concludes?|concluded|wraps? up|wrapped up)\b|\b(?:winners? (?:to visit|will visit|announced|selected)|student wins?|wins? (?:an? )?(?:award|honou?r)|receives? (?:an? )?(?:award|honou?r))\b/i;

// Retrospective coverage of completed programmes or announced recipients is
// not an actionable opening unless the same item contains an application action.
const COMPLETED_OPPORTUNITY_CONTEXT =
  /\b(?:internship|apprenticeship|fellowship|scholarship|grant|hackathon|competition)\b.{0,100}\b(?:completed|concluded|wrapped up|came to an end|ended|graduated)\b|\b(?:students?|interns?)\b.{0,100}\b(?:complete|completed|conclude|concluded|graduate|graduated|selected|announced|named|awarded)\b.{0,80}\b(?:internship|fellowship|programme|program)\b|\b(?:scholarship )?(?:recipients|awardees)\b.{0,80}\b(?:announced|selected|named)\b/i;

const DUPLICATE_TITLE_STOP_WORDS = new Set([
  "a", "an", "and", "are", "for", "from", "in", "is", "of", "on", "the",
  "to", "with", "how", "here", "what", "who", "when", "where", "why",
  "opens", "open", "offers", "offer", "announces", "announced", "invites",
  "invite", "applications", "application", "apply", "students", "student",
  "paid", "latest", "news", "update", "updates", "heres"
]);

function getOpportunityTitleFingerprint(item = {}) {
  const title = String(item.title || "")
    .split(/\s+[-|–—]\s+/)[0]
    .toLowerCase()
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[^a-z0-9]+/g, " ");
  const tokens = title.split(/\s+/)
    .filter((token) => token.length > 1 && !DUPLICATE_TITLE_STOP_WORDS.has(token))
    .map((token) => token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token);
  return {
    tokens: new Set(tokens),
    numbers: new Set(tokens.filter((token) => /^\d+$/.test(token) && Number(token) >= 40 && Number(token) < 1900)),
    years: new Set(tokens.filter((token) => /^\d{4}$/.test(token) && Number(token) >= 1900 && Number(token) <= 2199))
  };
}

/**
 * Removes likely cross-publisher copies while retaining distinct listings.
 * A match requires substantial title-token overlap and matching numeric
 * identifiers whenever either headline contains a number.
 */
function dedupeSimilarOpportunities(items = []) {
  const kept = [];
  const fingerprints = [];

  for (const item of items) {
    const candidate = getOpportunityTitleFingerprint(item);
    const isDuplicate = fingerprints.some((existing) => {
      if (candidate.numbers.size || existing.numbers.size) {
        if (
          candidate.numbers.size !== existing.numbers.size ||
          [...candidate.numbers].some((number) => !existing.numbers.has(number))
        ) return false;
      }

      // If both headlines identify an edition year, different years mean
      // different opportunities. A missing year alone must not block a
      // match when the other numeric identifiers still agree.
      if (
        candidate.years.size &&
        existing.years.size &&
        (
          candidate.years.size !== existing.years.size ||
          [...candidate.years].some((year) => !existing.years.has(year))
        )
      ) return false;

      let shared = 0;
      for (const token of candidate.tokens) {
        if (existing.tokens.has(token)) shared += 1;
      }

      const smallerSize = Math.min(candidate.tokens.size, existing.tokens.size);
      return smallerSize >= 4 && shared >= 4 && shared / smallerSize >= 0.4;
    });

    if (!isDuplicate) {
      kept.push(item);
      fingerprints.push(candidate);
    }
  }

  return kept;
}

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

function parseDateCandidate(candidate, now = new Date(), preferredRegion = "India") {
  const value = candidate.trim().replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, "$1").replace(/[,\.]/g, " ").replace(/\s+/g, " ");

  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return validUTCDate(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  match = value.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const isUSRegion = /\b(?:united states|usa|us)\b/i.test(String(preferredRegion));
    const monthFirst = first <= 12 && (isUSRegion || second > 12);
    const month = monthFirst ? first : second;
    const day = monthFirst ? second : first;
    return validUTCDate(Number(match[3]), month - 1, day);
  }

  match = value.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i);
  if (match && MONTHS[match[2].toLowerCase()] !== undefined) {
    return validUTCDate(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1]));
  }

  match = value.match(/^([a-z]+)\s+(\d{1,2})\s+(\d{4})$/i);
  if (match && MONTHS[match[1].toLowerCase()] !== undefined) {
    return validUTCDate(Number(match[3]), MONTHS[match[1].toLowerCase()], Number(match[2]));
  }

  // Headlines often omit the year ("Apply by December 11"). Use the current
  // year unless that date is more than six months in the past, in which case
  // it most likely refers to the next application cycle.
  match = value.match(/^(\d{1,2})\s+([a-z]+)$/i);
  if (match && MONTHS[match[2].toLowerCase()] !== undefined) {
    const month = MONTHS[match[2].toLowerCase()];
    const day = Number(match[1]);
    let year = now.getUTCFullYear();
    let date = validUTCDate(year, month, day);
    if (!date) return null;
    if (date.getTime() < now.getTime() - 183 * 24 * 60 * 60 * 1000) {
      year += 1;
      date = validUTCDate(year, month, day);
    }
    return date;
  }

  match = value.match(/^([a-z]+)\s+(\d{1,2})$/i);
  if (match && MONTHS[match[1].toLowerCase()] !== undefined) {
    const month = MONTHS[match[1].toLowerCase()];
    const day = Number(match[2]);
    let year = now.getUTCFullYear();
    let date = validUTCDate(year, month, day);
    if (!date) return null;
    if (date.getTime() < now.getTime() - 183 * 24 * 60 * 60 * 1000) {
      year += 1;
      date = validUTCDate(year, month, day);
    }
    return date;
  }

  return null;
}

function extractApplicationDeadline(text = "", now = new Date(), preferredRegion = "India") {
  const marker = /\b(?:apply by|application deadline|applications?\s+clos(?:e|es)(?:\s+on)?|registration\s+clos(?:e|es)(?:\s+on)?|application period ends?(?:\s+on)?|applications? closing date|last date to apply|closing date|deadline)\b\s*(?:(?:is)\s+|[:：-]?\s*)/i;
  const match = marker.exec(text);
  if (!match) return null;

  const remainder = text.slice(match.index + match[0].length);
  const datePattern = /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*\d{4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?)\b/i;
  const dateMatch = remainder.match(datePattern);
  if (!dateMatch) return null;

  const parsed = parseDateCandidate(dateMatch[0], now, preferredRegion);
  return parsed ? parsed.toISOString().slice(0, 10) : null;
}

function getEducationLevelMatch(text = "", educationLevel = "") {
  const normalized = text.toLowerCase();
  const levelSignals = {
    School: /\b(?:open to|for|eligible for|available to|only for|inviting)\s+(?:high school|secondary school|school) students?\b|\bclass (?:10|11|12) students?\b|\bschool students? (?:are )?(?:eligible|can apply|may apply)\b|\b(?:school )?students?\s+(?:of|from)\s+classes?\s+(?:vi|vii|viii|6|7|8)(?:\s*[-–to]+\s*(?:vi|vii|viii|6|7|8))?\b/i,
    Undergraduate: /\b(?:open to|for|eligible for|available to|only for)\s+(?:undergraduate|undergrad|ug|bachelor'?s?|b\.?tech|b\.?e\.?|b\.?sc\.?|b\.?com|b\.?a\.?)(?: students?| candidates?| applicants?)?\b|\b(?:undergraduate|undergrad|ug|bachelor'?s?|b\.?tech|b\.?e\.?|b\.?sc\.?|b\.?com|b\.?a\.?)(?: students?| candidates?| applicants?)\s+(?:are )?(?:eligible|can apply|may apply)\b|\b(?:students?|candidates?|applicants?)\s+(?:currently\s+)?(?:pursuing|enrolled\s+in)\s+(?:a\s+)?(?:undergraduate|undergrad|ug|bachelor'?s?|b\.?tech|b\.?e\.?|b\.?sc\.?|b\.?com|b\.?a\.?)\b/i,
    Postgraduate: /\b(?:open to|for|eligible for|available to|only for)\s+(?:postgraduate|postgrad|pg|master'?s?|m\.?tech|m\.?sc\.?|m\.?ba|m\.?com)(?: students?| candidates?| applicants?)?\b|\b(?:postgraduate|postgrad|pg|master'?s?|m\.?tech|m\.?sc\.?|m\.?ba|m\.?com)(?: students?| candidates?| applicants?)\s+(?:are )?(?:eligible|can apply|may apply)\b|\b(?:students?|candidates?|applicants?)\s+(?:currently\s+)?(?:pursuing|enrolled\s+in)\s+(?:a\s+)?(?:postgraduate|postgrad|pg|master'?s?|m\.?tech|m\.?sc\.?|m\.?ba|m\.?com)\b/i,
    Doctoral: /\b(?:open to|for|eligible for|available to|only for)\s+(?:doctoral|ph\.?d\.?|doctorate|research scholar)(?: students?| candidates?| applicants?)?\b|\b(?:doctoral|ph\.?d\.?|doctorate|research scholar)(?: students?| candidates?| applicants?)\s+(?:are )?(?:eligible|can apply|may apply)\b|\b(?:students?|candidates?|applicants?)\s+(?:currently\s+)?(?:pursuing|enrolled\s+in)\s+(?:a\s+)?(?:doctoral|ph\.?d\.?|doctorate|research scholar)\b/i
  };

  // A level mentioned in an exclusion clause must not be treated as eligible.
  // Keep this conservative: when an article explicitly says a level is not
  // eligible, that negative evidence takes precedence over a generic mention.
  const excludedLevelSignals = {
    School: /\b(?:not eligible for|ineligible for|not open to|closed to|excluding|except)\b[^.!?;]{0,80}\b(?:high school|secondary school|school) students?\b|\b(?:high school|secondary school|school) students?\b[^.!?;]{0,50}\b(?:are )?(?:not eligible|cannot apply|may not apply|excluded)\b/i,
    Undergraduate: /\b(?:not eligible for|ineligible for|not open to|closed to|excluding|except)\b[^.!?;]{0,80}\b(?:undergraduate|undergrad|ug|bachelor'?s?|b\.?tech|b\.?e\.?|b\.?sc\.?|b\.?com|b\.?a\.?)\b|\b(?:undergraduate|undergrad|ug|bachelor'?s?|b\.?tech|b\.?e\.?|b\.?sc\.?|b\.?com|b\.?a\.?)\b[^.!?;]{0,50}\b(?:(?:students?|candidates?|applicants?) )?(?:are )?(?:not eligible|cannot apply|may not apply|excluded)\b/i,
    Postgraduate: /\b(?:not eligible for|ineligible for|not open to|closed to|excluding|except)\b[^.!?;]{0,80}\b(?:postgraduate|postgrad|pg|master'?s?|m\.?tech|m\.?sc\.?|m\.?ba|m\.?com)\b|\b(?:postgraduate|postgrad|pg|master'?s?|m\.?tech|m\.?sc\.?|m\.?ba|m\.?com)\b[^.!?;]{0,50}\b(?:(?:students?|candidates?|applicants?) )?(?:are )?(?:not eligible|cannot apply|may not apply|excluded)\b/i,
    Doctoral: /\b(?:not eligible for|ineligible for|not open to|closed to|excluding|except)\b[^.!?;]{0,80}\b(?:doctoral|ph\.?d\.?|doctorate|research scholar)\b|\b(?:doctoral|ph\.?d\.?|doctorate|research scholar)\b[^.!?;]{0,50}\b(?:(?:students?|candidates?|applicants?) )?(?:are )?(?:not eligible|cannot apply|may not apply|excluded)\b/i
  };

  const explicitlyExcluded = Object.entries(excludedLevelSignals)
    .filter(([, pattern]) => pattern.test(normalized))
    .map(([level]) => level);

  const mentioned = Object.entries(levelSignals)
    .filter(([level, pattern]) => pattern.test(normalized) && !explicitlyExcluded.includes(level))
    .map(([level]) => level);

  if (explicitlyExcluded.includes(educationLevel)) return "May not match";
  if (mentioned.length === 0) return "Not specified";
  if (!levelSignals[educationLevel]) return "Check eligibility";
  return mentioned.includes(educationLevel) ? "Potential match" : "May not match";
}

function getOpportunityMetadata(item, educationLevel = "Other", now = new Date(), preferredRegion = "India") {
  const text = String(item.title || "") + " " + String(item.description || "");
  const mentionsOpportunity = OPPORTUNITY_KEYWORDS.test(text);
  const isNonOpportunityNews = NON_OPPORTUNITY_NEWS_CONTEXT.test(text) ||
    GENERAL_FUNDING_NEWS_CONTEXT.test(text);
  const hasActionableSignal = ACTIONABLE_OPPORTUNITY_SIGNALS.test(text);
  const isEventCoverage = EVENT_COVERAGE_CONTEXT.test(text);
  const isCompletedOpportunityCoverage = COMPLETED_OPPORTUNITY_CONTEXT.test(text);
  const isOpportunity = mentionsOpportunity &&
    (!isNonOpportunityNews || hasActionableSignal) &&
    (!isEventCoverage || hasActionableSignal) &&
    (!isCompletedOpportunityCoverage || hasActionableSignal);
  const deadline = extractApplicationDeadline(text, now, preferredRegion);
  const deadlineDate = deadline ? new Date(deadline + "T23:59:59.999Z") : null;
  const deadlinePassed = deadlineDate && deadlineDate < now;
  const closed = CLOSED_SIGNALS.test(text) || Boolean(deadlinePassed);
  const explicitlyOpen =
    OPEN_SIGNALS.test(text) &&
    !FUTURE_OPENING_SIGNALS.test(text) &&
    !closed;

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
  dedupeSimilarOpportunities,
  isCurrentOpportunity
};

/**
 * Excludes announcements that refer only to a previous calendar year.
 * A current-year mention keeps an item eligible for further review.
 */
function isCurrentOpportunity(item, currentYear = new Date().getFullYear()) {
  const text = `${item.title || ""} ${item.description || ""}`;
  const years = text.match(/\b20\d{2}\b/g) || [];
  const refersOnlyToPreviousYears =
    years.length > 0 && years.every((year) => Number(year) < currentYear);
  return !refersOnlyToPreviousYears;
}
