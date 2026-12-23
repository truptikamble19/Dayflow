# Dayflow repository instructions

## Product and architecture
- Dayflow is a full-stack daily planning application.
- Frontend: React + Vite in `src/`.
- Backend: Node.js + Express in `server/`, CommonJS modules.
- MongoDB is used for persistence; JWT protects authenticated API routes.
- Pulse retrieves student and industry updates from Google News RSS/Atom feeds.
- Preserve the existing architecture and working behavior. Do not rebuild the app from scratch.

## Non-negotiable product constraints
- Do not change or redesign the login page unless the repository owner explicitly requests it.
- Do not merge changes into `main`; open or update a pull request for review.
- Never commit secrets, tokens, API keys, private keys, or real environment files.
- Keep `.env.example` files free of real credentials.
- Do not silently change task dates, schedules, priorities, durations, or create tasks through AI suggestions. Smart Time Coach is advisory and requires explicit user acceptance.
- Past calendar dates are view-only; do not allow scheduling tasks in the past.
- Browser push notifications must degrade gracefully when VAPID configuration is absent.
- Pulse must not invent application status, eligibility, deadlines, or official-source validation. If the source does not explicitly establish a fact, label it unknown or ask the user to verify it.

## Working method
1. Inspect the current branch and relevant files before editing.
2. Make the smallest coherent change that solves the issue.
3. Add or update automated tests for behavior changes and bug fixes.
4. Run the relevant checks before opening or updating a pull request.
5. Explain any checks that could not be run; never claim a test passed unless it did.
6. Preserve backward compatibility for existing API response fields unless a migration is explicitly included.
7. Do not remove user-facing functionality to make tests pass.
8. Do not create empty commits or cosmetic commits just to make repository activity look higher.

## Validation commands
- Frontend install: `npm ci`
- Frontend lint: `npm run lint`
- Frontend production build: `npm run build`
- Backend install: `npm ci --prefix server`
- Backend syntax checks: `find server -path server/node_modules -prune -o -type f -name '*.js' -print0 | xargs -0 -n1 node --check`
- Backend tests: `npm test --prefix server`

## Pulse-specific guidance
- Treat RSS and Atom as separate input formats and test both.
- Handle malformed XML, missing dates, missing links, CDATA, and entity decoding safely.
- Rate limits and upstream failures must be visible in feed status; do not turn failures into misleading empty-success responses.
- Cache only successful responses, use a bounded TTL and size, and preserve last-known-good data only with an explicit stale indicator.
- Opportunity classification is a lead-finding aid, not proof that an application is open.
- Only display a deadline when it is explicitly extracted from source text and parsed as a valid date.
- Eligibility is a potential match only when the source explicitly mentions the relevant education level; otherwise show that it is unspecified.
- Avoid keyword rules that classify unrelated general news as an opportunity. Add regression tests for false positives and false negatives.
- Keep feed requests bounded and resilient to Google News 429/5xx responses.

## Pull request expectations
- Work on a dedicated feature branch.
- Use descriptive commit messages.
- PR descriptions must include summary, tests run, known limitations, and manual verification still required.
- Do not merge without explicit repository-owner approval.
