const test = require("node:test");
const assert = require("node:assert/strict");
const {
  extractApplicationDeadline,
  getEducationLevelMatch,
  getOpportunityMetadata,
  dedupeSimilarOpportunities,
  isCurrentOpportunity
} = require("../utils/pulseOpportunityUtils");

test("interprets ambiguous numeric deadlines using the preferred region", () => {
  const now = new Date("2026-12-25T00:00:00Z");

  assert.equal(
    extractApplicationDeadline("Application deadline: 03/04/2027", now, "United States"),
    "2027-03-04"
  );
  assert.equal(
    extractApplicationDeadline("Application deadline: 03/04/2027", now, "India"),
    "2027-04-03"
  );
  assert.equal(
    extractApplicationDeadline("Application deadline: 15/01/2027", now, "United States"),
    "2027-01-15"
  );
});

test("recognizes unambiguous month-first numeric deadlines", () => {
  assert.equal(
    extractApplicationDeadline(
      "Apply by 01/15/2027",
      new Date("2026-12-25T00:00:00Z"),
      "India"
    ),
    "2027-01-15"
  );
});

test("passes the preferred region through opportunity metadata deadline extraction", () => {
  const result = getOpportunityMetadata(
    {
      title: "Research internship applications open",
      description: "Application deadline: 03/04/2027."
    },
    "Undergraduate",
    new Date("2026-12-25T00:00:00Z"),
    "United States"
  );

  assert.equal(result.deadline, "2027-03-04");
});

test("extracts an explicit day-first application deadline", () => {
  assert.equal(
    extractApplicationDeadline("Applications close on 15 January 2027."),
    "2027-01-15"
  );
});

test("extracts a deadline introduced with is as well as a colon", () => {
  assert.equal(extractApplicationDeadline("Scholarship deadline is 31 January 2027."), "2027-01-31");
  assert.equal(extractApplicationDeadline("Application deadline: 15 January 2027."), "2027-01-15");
});

test("extracts an ISO deadline and rejects impossible dates", () => {
  assert.equal(extractApplicationDeadline("Apply by: 2027-02-28"), "2027-02-28");
  assert.equal(extractApplicationDeadline("Apply by 31 February 2027"), null);
});

test("does not invent a deadline when an article has no deadline marker", () => {
  assert.equal(extractApplicationDeadline("The internship begins in March 2027."), null);
});

test("marks an explicit open application as open", () => {
  const result = getOpportunityMetadata(
    { title: "Summer internship applications are open", description: "Apply now." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Open");
});

test("marks explicitly closed or expired opportunities as closed", () => {
  const closed = getOpportunityMetadata(
    { title: "Scholarship applications are closed", description: "" },
    "Undergraduate"
  );
  const expired = getOpportunityMetadata(
    { title: "Scholarship", description: "Apply by 01 January 2026." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(closed.applicationStatus, "Closed");
  assert.equal(expired.applicationStatus, "Closed");
});

test("keeps vague opportunity announcements unverified", () => {
  const result = getOpportunityMetadata(
    { title: "Research internship announced", description: "Details will follow." },
    "Undergraduate"
  );
  assert.equal(result.applicationStatus, "Check source");
});

test("only reports an education-level match when the article states a level", () => {
  assert.equal(getEducationLevelMatch("Open to undergraduate and postgraduate students", "Undergraduate"), "Potential match");
  assert.equal(getEducationLevelMatch("For doctoral candidates only", "Undergraduate"), "May not match");
  assert.equal(getEducationLevelMatch("Students may apply", "Undergraduate"), "Not specified");
});


test("does not infer eligibility from explicitly excluded education levels", () => {
  assert.equal(
    getEducationLevelMatch("Open to undergraduate students; postgraduate students are not eligible.", "Postgraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("The programme is not open to undergraduate students.", "Undergraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("Doctoral students are not eligible; undergraduate students may apply.", "Doctoral"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("Open to undergraduate students; postgraduate students are not eligible.", "Undergraduate"),
    "Potential match"
  );
});


test("reports a mismatch when the user's education level is explicitly excluded", () => {
  assert.equal(
    getEducationLevelMatch("The programme is not open to undergraduate students.", "Undergraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("Postgraduate applicants are not eligible.", "Postgraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("Doctoral candidates cannot apply.", "Doctoral"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("The programme is not open to undergraduate students.", "Postgraduate"),
    "Not specified"
  );
});

test("recognizes UG and PG abbreviations in positive eligibility wording", () => {
  assert.equal(
    getEducationLevelMatch("Open to UG students.", "Undergraduate"),
    "Potential match"
  );
  assert.equal(
    getEducationLevelMatch("PG applicants are eligible.", "Postgraduate"),
    "Potential match"
  );
  assert.equal(
    getEducationLevelMatch("Open to PG students.", "Undergraduate"),
    "May not match"
  );
});

test("recognizes UG and PG abbreviations in explicit exclusion wording", () => {
  assert.equal(
    getEducationLevelMatch("UG students are not eligible.", "Undergraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("PG applicants are not eligible.", "Postgraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("PG candidates cannot apply.", "Postgraduate"),
    "May not match"
  );
  assert.equal(
    getEducationLevelMatch("UG students are not eligible.", "Postgraduate"),
    "Not specified"
  );
});

test("recognizes degree programmes stated as currently pursuing or enrolled", () => {
  assert.equal(
    getEducationLevelMatch("Candidates currently pursuing B.Tech may apply", "Undergraduate"),
    "Potential match"
  );
  assert.equal(
    getEducationLevelMatch("Students enrolled in M.Tech are eligible", "Postgraduate"),
    "Potential match"
  );
  assert.equal(
    getEducationLevelMatch("Applicants pursuing Ph.D. may apply", "Doctoral"),
    "Potential match"
  );
  assert.equal(
    getEducationLevelMatch("Candidates currently pursuing M.Tech may apply", "Undergraduate"),
    "May not match"
  );
});

test("rejects opportunity announcements that only mention a previous year", () => {
  assert.equal(
    isCurrentOpportunity({ title: "2025 internship applications", description: "" }, 2026),
    false
  );
});

test("keeps current-year opportunities and announcements without a year", () => {
  assert.equal(
    isCurrentOpportunity({ title: "2026 scholarship applications", description: "Apply now" }, 2026),
    true
  );
  assert.equal(
    isCurrentOpportunity({ title: "Summer research internship", description: "" }, 2026),
    true
  );
});

test("keeps an announcement mentioning both a previous and current year", () => {
  assert.equal(
    isCurrentOpportunity({ title: "2025 programme report: 2026 applications open", description: "" }, 2026),
    true
  );
});

test("keeps future-year applications even when the article also mentions an older programme year", () => {
  assert.equal(
    isCurrentOpportunity({
      title: "2025 programme report: 2027 applications are now open",
      description: "Apply for the 2027 intake."
    }, 2026),
    true
  );
});

test("does not label a deadline-only announcement as open", () => {
  const result = getOpportunityMetadata(
    { title: "Scholarship deadline: 31 January 2027", description: "Last date to apply." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Check source");
  assert.equal(result.deadline, "2027-01-31");
});

test("requires an explicit application or registration opening signal", () => {
  const result = getOpportunityMetadata(
    { title: "Research fellowship registration is open", description: "Deadline: 31 January 2027." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Open");
});

test("recognizes applications and registration phrased as now open", () => {
  const applications = getOpportunityMetadata(
    { title: "Summer internship applications are now open", description: "" },
    "Undergraduate"
  );
  const registration = getOpportunityMetadata(
    { title: "Research fellowship registration now open", description: "" },
    "Undergraduate"
  );
  assert.equal(applications.applicationStatus, "Open");
  assert.equal(registration.applicationStatus, "Open");
});

test("closed evidence overrides an otherwise explicit open signal", () => {
  const result = getOpportunityMetadata(
    { title: "Scholarship applications are open", description: "Registration is closed." },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Closed");
});

test("keeps general reports about internships out of opportunity leads", () => {
  const result = getOpportunityMetadata(
    { title: "Report finds internship hiring trends are changing", description: "A market analysis of student placements." },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});


test("does not treat a report about internship programmes as an actionable opportunity", () => {
  const result = getOpportunityMetadata(
    {
      title: "Report examines internship programme growth across India",
      description: "A market analysis of trends in student placements."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("keeps actionable scholarship announcements despite news context words", () => {
  const result = getOpportunityMetadata(
    { title: "Scholarship programme opens applications for students", description: "Apply now before the deadline." },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Open");
});

test("does not infer eligibility from a degree word in the headline alone", () => {
  assert.equal(
    getEducationLevelMatch("Undergraduate scholarship programme announced", "Undergraduate"),
    "Not specified"
  );
  assert.equal(
    getEducationLevelMatch("Open to undergraduate students", "Undergraduate"),
    "Potential match"
  );
});


test("explicit expiry overrides an otherwise open application signal", () => {
  const result = getOpportunityMetadata(
    {
      title: "Scholarship applications are open",
      description: "The application deadline has expired."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );

  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Closed");
});


test("filters event coverage about hackathon winners when no application action is present", () => {
  const result = getOpportunityMetadata(
    {
      title: "IIT Bombay hackathon winners to visit Russia's top engineering centres",
      description: "Winners will explore internships during the visit."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("filters completed competition coverage that reports entries rather than inviting them", () => {
  const result = getOpportunityMetadata(
    {
      title: "IIT Indore hosts sustainability hackathon, receives over 350 entries",
      description: "The event brought together student teams."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
});

test("keeps an event listing when it explicitly invites applications", () => {
  const result = getOpportunityMetadata(
    {
      title: "National student hackathon invites applications",
      description: "Register now before 31 January 2027."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Open");
});

test("deduplicates near-identical DRDO recruitment headlines across publishers", () => {
  const items = [
    { title: "DRDO opens 144 paid internship, apprenticeship positions for engineering students" },
    { title: "DRDO Recruitment 2027: 144 internship and apprenticeship positions, dates and application process" },
    { title: "DRDO opens 144 paid internships for engineering and ITI students" }
  ];
  assert.deepEqual(dedupeSimilarOpportunities(items), [items[0]]);
});

test("deduplicates the real DRDO 144-position headlines despite stipend and wording differences", () => {
  const items = [
    { title: "DRDO opens 144 paid internship, apprenticeship positions for engineering, science students - The Indian Express" },
    { title: "DRDO Recruitment 2027: 144 internship and apprenticeship vacancies announced, stipend up to Rs 30,000; Check eligibility, dates and application process - Education Times" },
    { title: "DRDO opens 144 paid internships for engineering, ITI students: Here's how to get in - India Today" }
  ];
  assert.deepEqual(dedupeSimilarOpportunities(items), [items[0]]);
});

test("does not merge distinct opportunities with different vacancy counts", () => {
  const items = [
    { title: "DRDO opens 144 paid internship and apprenticeship positions" },
    { title: "DRDO opens 45 paid internship positions for engineering students" }
  ];
  assert.equal(dedupeSimilarOpportunities(items).length, 2);
});

test("does not merge different opportunities that merely share broad keywords", () => {
  const items = [
    { title: "Amazon software engineering internship for 2027 graduates" },
    { title: "Army offers software developer internship with stipend" }
  ];
  assert.equal(dedupeSimilarOpportunities(items).length, 2);
});


test("does not mark an announcement with a future opening month as already open", () => {
  const result = getOpportunityMetadata(
    {
      title: "Summer internship applications open in March 2027",
      description: "The programme will accept applications from March."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Check source");
});

test("does not mark an explicitly scheduled future registration as open", () => {
  const result = getOpportunityMetadata(
    {
      title: "Research fellowship registration will open on 15 January 2027",
      description: ""
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Check source");
});


test("does not treat a future opening date as open after the phrase now open", () => {
  const result = getOpportunityMetadata(
    {
      title: "Summer internship applications are now open from March 2027",
      description: "The application window begins in March."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Check source");
});

test("keeps explicitly open applications for a future intake year marked Open", () => {
  const result = getOpportunityMetadata(
    {
      title: "2027 internship applications are now open",
      description: "Apply now for the 2027 cohort."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Open");
});

test("filters retrospective coverage of completed student internships", () => {
  const result = getOpportunityMetadata(
    {
      title: "Students complete summer internship programme at national laboratory",
      description: "The programme concluded with a closing ceremony."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("filters announcements naming scholarship recipients instead of open applications", () => {
  const result = getOpportunityMetadata(
    {
      title: "Scholarship recipients announced by the university",
      description: "The selected awardees were recognised at a ceremony."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("keeps a new actionable opening when the article also mentions a completed programme", () => {
  const result = getOpportunityMetadata(
    {
      title: "Students complete summer internship; applications are now open for 2027",
      description: "Apply now for the next cohort."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );
  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Open");
});


test("filters retrospective announcements naming selected interns", () => {
  const result = getOpportunityMetadata(
    {
      title: "Company announces interns selected for its summer internship programme",
      description: "The selected cohort will begin work next month."
    },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("keeps general university admissions out of student opportunity leads", () => {
  const result = getOpportunityMetadata(
    {
      title: "UWA Chennai campus announces 7 UG/PG programmes, applications open for 2027 intake",
      description: "Admissions are open for undergraduate and postgraduate programmes."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );

  assert.equal(result.isOpportunity, false);
  assert.equal(result.applicationStatus, null);
});

test("keeps explicit internship application openings as opportunities", () => {
  const result = getOpportunityMetadata(
    {
      title: "Applications are now open for summer engineering internships",
      description: "Undergraduate students may apply."
    },
    "Undergraduate",
    new Date("2026-12-23T00:00:00Z")
  );

  assert.equal(result.isOpportunity, true);
  assert.equal(result.applicationStatus, "Open");
});


test("parses a yearless deadline in the current year and marks it expired", () => {
  const result = getOpportunityMetadata(
    {
      title: "DRDO Paid Internship: 45 vacancies, apply by December 11",
      description: ""
    },
    "Undergraduate",
    new Date("2026-12-24T00:00:00Z")
  );
  assert.equal(result.deadline, "2026-12-11");
  assert.equal(result.applicationStatus, "Closed");
});

test("parses a yearless January deadline as the next year near year end", () => {
  const result = getOpportunityMetadata(
    {
      title: "Research internship, apply by January 15",
      description: "Applications invited."
    },
    "Undergraduate",
    new Date("2026-12-24T00:00:00Z")
  );
  assert.equal(result.deadline, "2027-01-15");
});

test("filters scholarship roundups instead of treating them as individual opportunities", () => {
  const result = getOpportunityMetadata(
    { title: "Top 12 BSc/MSc Scholarships in India", description: "A list of scholarship options." },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
});

test("filters internship placement reports and personal success stories", () => {
  const placement = getOpportunityMetadata(
    { title: "NST Pune Records 98.3% Internship Placement; Nearly One in Three Internships at AI & Data Companies", description: "" },
    "Undergraduate"
  );
  const successStory = getOpportunityMetadata(
    { title: "How IIT Madras learner landed a software engineering internship", description: "" },
    "Undergraduate"
  );
  assert.equal(placement.isOpportunity, false);
  assert.equal(successStory.isOpportunity, false);
});

test("filters institutional research funding news from student opportunity leads", () => {
  const result = getOpportunityMetadata(
    { title: "$97,700 in fellowship grants to strengthen science and research ties with India", description: "" },
    "Undergraduate"
  );
  assert.equal(result.isOpportunity, false);
});


test("recognizes school-only eligibility stated as Classes VI-VIII", () => {
  const result = getOpportunityMetadata(
    {
      title: "SCIENCE NEXT Kal Ke Sapne Aaj Ki Khoj Poster Competition",
      description: "A national poster-making competition inviting school students of Classes VI–VIII."
    },
    "Undergraduate",
    new Date("2026-12-24T00:00:00Z")
  );

  assert.equal(result.isOpportunity, true);
  assert.equal(result.eligibilityStatus, "May not match");
});

test("recognizes school-only eligibility stated with Arabic class numbers", () => {
  assert.equal(
    getEducationLevelMatch("Open to school students from Classes 6-8", "Undergraduate"),
    "May not match"
  );
});

test("extracts day-first and month-first deadlines with ordinal suffixes", () => {
  assert.equal(
    extractApplicationDeadline("Apply by 15th January 2027."),
    "2027-01-15"
  );
  assert.equal(
    extractApplicationDeadline("Application deadline: January 15th, 2027."),
    "2027-01-15"
  );
  assert.equal(
    extractApplicationDeadline("Last date to apply: 2nd February 2027."),
    "2027-02-02"
  );
});

test("keeps separate annual editions while deduplicating copies of the same edition", () => {
  const items = [
    { title: "Google 2027 Summer Internship Programme for Engineering Students" },
    { title: "Google 2028 Summer Internship Programme for Engineering Students" },
    { title: "Google Summer Internship Programme 2027 for Engineering Students - Careers News" }
  ];

  assert.deepEqual(dedupeSimilarOpportunities(items), [items[0], items[1]]);
});


test("keeps adjacent academic-year cycles separate during opportunity deduplication", () => {
  const items = [
    { title: "Global Research Fellowship 2026-2027 for Engineering Students" },
    { title: "Global Research Fellowship 2027-2028 for Engineering Students" },
    { title: "Global Research Fellowship for Engineering Students 2026-2027 - Apply now" }
  ];

  assert.deepEqual(dedupeSimilarOpportunities(items), [items[0], items[1]]);
});


test("recognizes the common open for applications announcement wording", () => {
  for (const title of [
    "Summer internship now open for applications",
    "Research fellowship open for applications"
  ]) {
    const result = getOpportunityMetadata(
      { title, description: "" },
      "Undergraduate",
      new Date("2026-12-24T00:00:00Z")
    );
    assert.equal(result.isOpportunity, true);
    assert.equal(result.applicationStatus, "Open");
  }
});

test("does not mark a future open for applications announcement as already open", () => {
  for (const title of [
    "Summer internship will open for applications in January 2027",
    "Research fellowship will be open for applications next month"
  ]) {
    const result = getOpportunityMetadata(
      { title, description: "" },
      "Undergraduate",
      new Date("2026-12-24T00:00:00Z")
    );
    assert.equal(result.isOpportunity, true);
    assert.equal(result.applicationStatus, "Check source");
  }
});


test("does not mark an opening date written directly after open as currently open", () => {
  const examples = [
    "Summer internship applications open January 15, 2027",
    "Research fellowship applications are open 15 January 2027",
    "Scholarship registration open 2027-02-01"
  ];

  for (const title of examples) {
    const result = getOpportunityMetadata(
      { title, description: "" },
      "Undergraduate",
      new Date("2026-12-30T00:00:00Z")
    );
    assert.equal(result.isOpportunity, true, title);
    assert.equal(result.applicationStatus, "Check source", title);
  }
});

test("does not downgrade an opening that is explicitly open without a future date", () => {
  const result = getOpportunityMetadata(
    { title: "Summer internship applications are open", description: "Apply now." },
    "Undergraduate",
    new Date("2026-12-30T00:00:00Z")
  );
  assert.equal(result.applicationStatus, "Open");
});


test("extracts deadlines from common applications-close and registration-closes wording", () => {
  assert.equal(
    extractApplicationDeadline("Applications close 15 January 2027."),
    "2027-01-15"
  );
  assert.equal(
    extractApplicationDeadline("Registration closes on February 2, 2027."),
    "2027-02-02"
  );
  assert.equal(
    extractApplicationDeadline("Application period ends 2027-03-10."),
    "2027-03-10"
  );
});

test("marks an opportunity closed when its applications-close date has passed", () => {
  const result = getOpportunityMetadata(
    {
      title: "Research fellowship applications close 15 December 2026",
      description: "Applications invited from undergraduate students."
    },
    "Undergraduate",
    new Date("2026-12-30T00:00:00Z")
  );

  assert.equal(result.deadline, "2026-12-15");
  assert.equal(result.applicationStatus, "Closed");
});

test("does not claim a future applications-close deadline is already closed", () => {
  const result = getOpportunityMetadata(
    {
      title: "Research fellowship applications close 15 January 2027",
      description: "Applications invited from undergraduate students."
    },
    "Undergraduate",
    new Date("2026-12-30T00:00:00Z")
  );

  assert.equal(result.deadline, "2027-01-15");
  assert.equal(result.applicationStatus, "Check source");
});
