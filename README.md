# Dayflow

Dayflow is a full-stack productivity application for managing tasks, daily routines, calendars, time tracking, productivity insights, AI-assisted planning, and personalized student/career updates.

## Main features

- **Authentication:** account registration, login, and JWT-protected API routes.
- **Tasks:** create, update, complete, delete, prioritize, and schedule tasks.
- **Time tracking:** start, pause, resume, and stop task timers; retain time-session history.
- **Daily routines:** manage recurring activities and record completion by date.
- **Calendar and analytics:** review scheduled work and productivity activity.
- **Smart Time Coach:** optional Gemini-generated suggestions. Suggestions are advisory; the user remains in control of task changes.
- **Dayflow Pulse:** personalized news and opportunity feed based on the saved education profile.
- **Student Assistant:** account-owned conversations for every supported education stream, guided learning/exam modes, scored adaptive quizzes, structured mock interviews, competency progress, and browser-based spoken conversations with saved chat turns.
- **Push reminders:** Web Push notifications for supported browsers when service-worker and VAPID configuration are available.

The Student Assistant supports learners across education streams with personalized tutoring, exam preparation, adaptive quizzes with automatically saved/resumable answers, mock interviews, persistent conversations, and browser-based voice conversations. Gemini API access is configured on the backend only; see the [Student Assistant setup and live acceptance guide](docs/student-assistant-setup.md) before enabling AI features.

## Technology

- Frontend: React, Vite, JavaScript, and Lucide icons.
- Backend: Node.js, Express, and CommonJS.
- Database: MongoDB with Mongoose.
- Authentication: JSON Web Tokens and bcryptjs.
- AI: Google Gemini via `@google/genai`.
- Notifications: `web-push` and a browser service worker.

## Requirements

- Node.js (use a current LTS release).
- npm.
- A MongoDB connection string.
- Optional: Gemini API key for Smart Time Coach and Student Assistant text, quiz, and interview features. The default model is `gemini-3.5-flash-lite`; free-tier eligibility and quotas depend on Google's project/account availability.
- Student Assistant browser voice does not require paid-tier Gemini Live access; it uses browser speech APIs and the configured AI text endpoint. Browser support varies.
- Optional: VAPID key pair for server-originated push notifications.

## Local development

### 1. Clone the repository

```powershell
git clone https://github.com/truptikamble19/Dayflow.git
cd Dayflow
```

### 2. Install frontend dependencies

```powershell
npm install
```

### 3. Configure the frontend

Copy `.env.example` to `.env.local` in the repository root. Set the API URL and browser-facing VAPID public key:

```env
VITE_API_BASE_URL=http://localhost:5000/api
VITE_VAPID_PUBLIC_KEY=
```

The VAPID public key is only needed when enabling browser push notifications.

### 4. Configure the backend

Open the `server` folder and copy `server/.env.example` to `server/.env`. Fill in your own values:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/dayflow
JWT_SECRET=replace-with-a-long-random-secret
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
CLIENT_ORIGIN=http://localhost:5173
VAPID_SUBJECT=mailto:you@example.com
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
```

Never commit real `.env` files or credentials. The example files contain placeholders only. For production, set these values in the hosting provider's environment-variable settings.

#### Use Gemini's free API tier (no paid subscription)

1. Open [Google AI Studio](https://aistudio.google.com/) and create an API key for a project that is eligible for Gemini API free-tier access.
2. Check the project's available models and quotas in the AI Studio rate-limit dashboard before testing.
3. Put the key only in `server/.env` as `GEMINI_API_KEY=...`. Keep `GEMINI_MODEL=gemini-3.5-flash-lite` unless your project requires another available model.
4. Restart the backend after changing `server/.env`.
5. From the `server` directory, run `npm run check:ai` to make a small Gemini request and confirm that the configured model is reachable. The diagnostic never prints the API key.

Do not add billing or enable a paid tier just to follow these steps. Google controls free-tier eligibility and quotas, and not every project is guaranteed access. If Dayflow reports that the project is not eligible or the quota is exhausted, check AI Studio; do not enable billing unless you deliberately choose paid API usage. Without a working Gemini API key, AI chat, quizzes, interviews, and Smart Time Coach are unavailable, while the rest of Dayflow continues to work.

### 5. Start the backend

```powershell
cd server
npm install
npm run dev
```

The API listens on port 5000 by default. Wait for the MongoDB connection success message and the server listening message. Liveness and readiness checks are available at:

- `http://localhost:5000/api/health` — confirms the API process is responding.
- `http://localhost:5000/api/health/ready` — returns HTTP 200 only when MongoDB is connected; otherwise returns HTTP 503.

### 6. Start the frontend

In a second terminal, from the repository root:

```powershell
npm run dev
```

Vite normally serves the app at `http://localhost:5173`.

## Configuration notes

- `VITE_API_BASE_URL` must contain the full backend API base URL, including `/api`.
- `CLIENT_ORIGIN` is a comma-separated list of allowed frontend origins. Local Vite origins are allowed by default.
- `TRUST_PROXY_HOPS` defaults to `0` (do not trust forwarded IP headers). If the API is deployed behind a known reverse proxy, set it to the exact number of trusted proxy hops in front of Node.js (commonly `1` for a single proxy). Do not set this based on guesswork: an incorrect value can let clients spoof their IP and bypass per-IP rate limits.
- Login, registration, and Smart Time Coach rate limits are currently in-memory per server process. Use a shared rate-limit store before running multiple API instances so limits are enforced across the whole deployment. Manual Pulse refreshes are limited to three per account per five-minute window; ordinary cached feed reads are not subject to this refresh limit.
- Web Push is optional. If VAPID values are absent, the backend starts with push disabled; push delivery requires all three backend VAPID values and the matching public key in the frontend.
- Smart Time Coach and Student Assistant text, quiz, and interview features require `GEMINI_API_KEY`. If it is not configured, the core API still starts normally and the relevant endpoints respond with HTTP 503.
- Keep production secrets in the hosting provider's secret/environment settings, never in source code.

## Browser acceptance testing

Use the [browser acceptance checklist](docs/browser-acceptance-checklist.md) to verify authentication, tasks, routines, calendar, analytics, Smart Time Coach, notifications, Pulse, and responsive behaviour in a real browser.

For a microphone/speaker smoke test that does not require login or a Gemini API key, start Vite and open `http://localhost:5173/tests/student-assistant-voice-manual.html` in Chrome or Edge. It uses a fixed local reply and does not send speech to the Dayflow API. Use the full authenticated checklist separately to verify Gemini-backed conversations.

## Production deployment

See [the production deployment runbook](docs/deployment-readiness.md) for backend/frontend hosting commands, environment variables, CORS and proxy configuration, health checks, push setup, scaling constraints, and rollback guidance. Production deployment has not yet been performed or verified.

## Task and routine API pagination

The task and routine list endpoints support optional pagination:

- `GET /api/tasks?page=1&limit=20`
- `GET /api/routines?page=1&limit=20`

Pagination is opt-in. Existing requests without `page` or `limit` keep their original response shape and return the complete list. When pagination is requested, the response includes a `pagination` object with `page`, `limit`, `total`, `pages`, `hasNextPage`, and `hasPreviousPage`.

The page and limit must be positive whole numbers. The maximum page size is 100, and offsets are capped at 10,000 records to prevent excessively expensive queries. Invalid values return HTTP 400. Task and routine ordering includes a unique ID tie-breaker so records with equal dates/timestamps have deterministic page boundaries.

## Testing and verification

Run the automated backend tests:

```powershell
npm test --prefix server
```

Run the frontend checks:

```powershell
npm run lint
npm run build
```

The test suite covers Pulse RSS/Atom parsing, opportunity classification, cache behaviour, Student Assistant stream/mode personalization, quiz generation/scoring, mock interview evaluation, persistent conversation APIs, browser voice recovery, and Gemini free-tier configuration/error handling. GitHub Actions also runs Playwright Chromium tests for the Student Assistant profile editor, persistent chat, quiz and interview UI workflows, plus voice recognition/speech lifecycle behaviour with mocked Web Speech APIs. The authenticated Pulse integration test uses a real MongoDB service container; only the external Google News response is stubbed in that test. To verify the real local MongoDB-backed API using your own signed-in browser session, follow [the local Pulse verification checklist](docs/pulse-local-verification.md).

## Current verification boundaries

GitHub Actions runs backend unit tests, a MongoDB-backed authenticated Pulse integration test, frontend lint/build checks, and a live Google News RSS smoke test. The local checklist verifies the MongoDB instance and browser session configured on your machine. Production API, CORS, and deployment behaviour remain unverified until the backend is deployed and tested with production configuration.
