# Dayflow production deployment runbook

This guide prepares Dayflow for deployment without assuming a hosting provider or requiring credentials in the repository. The application is **not deployed by this document**. Complete the checklist in order and keep production secrets in the hosting provider's secret manager.

## Deployment shape

Dayflow is a two-part application:

- **Frontend:** React/Vite static site. Build with `npm ci` and `npm run build`; publish the generated `dist/` directory.
- **Backend:** Node.js/Express service in `server/`. Install with `npm ci` from the `server` directory and start with `npm start`.
- **Database:** MongoDB. Use a managed MongoDB deployment with authentication, TLS, network access restricted to the backend, and automated backups.

Use Node.js 22 LTS for both build and runtime to match CI. Use HTTPS for both public origins.

## 1. Prepare MongoDB

1. Create a production database and a dedicated application database user.
2. Use a strong, unique password and a MongoDB connection URI with TLS enabled.
3. Restrict network access to the backend hosting provider's outbound addresses where supported.
4. Enable automated backups and verify that a restore procedure exists.
5. Keep the URI only in the backend environment settings; never add it to frontend variables or commit it.

## 2. Deploy the backend

Set the backend service's working directory/root directory to `server` (or configure commands to run from that directory).

- Install command: `npm ci`
- Start command: `npm start`
- Runtime: Node.js 22 LTS
- Health/liveness path: `/api/health`
- Readiness path: `/api/health/ready`

Configure these backend environment variables:

| Variable | Required | Production guidance |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production`. |
| `PORT` | Usually injected | Use the port supplied by the hosting platform. |
| `MONGODB_URI` | Yes | Production MongoDB connection URI; keep private. |
| `JWT_SECRET` | Yes | Generate a unique cryptographically random secret of at least 32 bytes. Do not reuse development or test values. |
| `CLIENT_ORIGIN` | Yes | Exact frontend origin(s), comma-separated, including `https://`; do not include paths. |
| `TRUST_PROXY_HOPS` | If behind proxy | Set to the exact trusted proxy hop count. Keep `0` unless the hosting topology is known. |
| `GEMINI_API_KEY` | Optional | Needed for Smart Time Coach and Student Assistant text, quiz, and interview features. Without it, the core API runs and those endpoints return HTTP 503. Browser-based Student Assistant voice uses the same AI text endpoint and does not require Gemini Live paid-tier access. Free-tier eligibility and quotas are controlled by Google and are not guaranteed for every project. |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-3.5-flash-lite`, selected as the current low-cost/free-tier-oriented model for new projects. Override only with a model available to your Google AI Studio project; paid models may incur charges. |
| `VAPID_SUBJECT` | For push | A contact URI, usually `mailto:you@example.com`. |
| `VAPID_PUBLIC_KEY` | For push | Public half of the VAPID key pair. |
| `VAPID_PRIVATE_KEY` | For push | Private half of the same pair; secret. |

Web Push is optional, but all three backend VAPID values must be configured together. The frontend must receive the matching public key at build time. Generate a fresh production key pair from the backend project using `npx web-push generate-vapid-keys`; store the private key only in backend secrets. Do not reuse a development key pair.

### Important single-instance constraint

Run **one backend instance** initially. The current reminder scheduler, feed cache, and login/registration/AI/Pulse rate limits are process-local. Running multiple backend replicas can duplicate reminder scheduling, split rate-limit enforcement, and create separate caches. Before scaling horizontally, move rate limits and scheduling/locking to shared infrastructure and validate multi-instance delivery.

## 3. Deploy the frontend

Configure the frontend service to build from the repository root:

- Install command: `npm ci`
- Build command: `npm run build`
- Publish directory: `dist`
- Runtime/build Node.js: 22 LTS

Set these **build-time** variables:

| Variable | Required | Guidance |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | Full HTTPS backend API base URL, ending in `/api`, e.g. `https://api.example.com/api`. |
| `VITE_VAPID_PUBLIC_KEY` | For push | The public key matching the backend's `VAPID_PUBLIC_KEY`. Leave blank if push is not enabled. |

Vite variables are embedded in the built frontend. Never put MongoDB credentials, JWT signing secrets, Gemini private credentials, or the VAPID private key in any `VITE_*` variable.

Configure the static host to serve `index.html` for application routes (SPA fallback). Ensure the public site is served over HTTPS; browser push notifications require a secure context.

## 4. Configure CORS and proxy trust

- Set `CLIENT_ORIGIN` to the exact deployed frontend origin, for example `https://dayflow.example.com`. Include a second origin only if it is genuinely used (such as a separate `www` hostname).
- Do not use `*` for production origins.
- Set `TRUST_PROXY_HOPS` only after confirming the number of trusted reverse proxies between the client and Node.js. An incorrect value can make client IP-based rate limits unreliable.
- Confirm the hosting platform forwards the configured `PORT` and supports graceful SIGTERM shutdown.

## 5. Post-deployment verification

Run these checks after both services are live:

1. Open the frontend over HTTPS and verify the browser loads the site without mixed-content or CORS errors.
2. Request `https://YOUR_BACKEND_HOST/api/health`. Expect HTTP 200 and a success status.
3. Request `https://YOUR_BACKEND_HOST/api/health/ready`. Expect HTTP 200 only after MongoDB is connected. A 503 means the backend is not ready to receive application traffic.
4. Register a test account and sign in. Verify task creation, update, completion, routine check-ins, and calendar loading.
5. Open Dayflow Pulse. Verify the saved profile loads and the API returns feed status. Treat failed, empty, and stale categories as different outcomes.
6. If Gemini is configured, verify Smart Time Coach returns suggestions and remains advisory-only. If it is not configured, verify the feature displays its unavailable response without affecting core tasks.
7. If Web Push is configured, enable browser notifications, send a test notification, and verify delivery with the matching production VAPID pair.
8. Check hosting logs for startup errors, MongoDB disconnects, CORS denials, repeated upstream failures, and scheduler errors.
9. Confirm a MongoDB backup exists and document who can restore it.

Do not consider the deployment complete based only on the frontend build or liveness endpoint. The readiness check, authenticated flows, and browser-to-API CORS path must also pass.

## 6. Rollback and operations

- Keep the previous successful frontend and backend release available for rollback.
- Back up MongoDB before schema/data migrations or risky releases.
- Monitor `/api/health/ready`, backend logs, MongoDB availability, and Web Push delivery failures.
- Rotate `JWT_SECRET` only with an explicit session-impact plan; changing it invalidates existing signed sessions.
- Do not enable multiple backend instances until the single-instance constraints above have been addressed.
- Keep a record of the deployed commit SHA and environment configuration names (not secret values).

## Deployment status

This repository currently contains deployment guidance and health/readiness endpoints, but no production host, domain, database, or production secrets have been configured or verified. Actual deployment and end-to-end production verification remain pending the owner's hosting/account setup and explicit deployment authorization.
