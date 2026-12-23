# Verify Dayflow Pulse against the local MongoDB-backed API

This checklist verifies the real local Express server, its MongoDB connection, the signed-in user's saved education profile, and the authenticated Pulse endpoint. It does not require deploying Dayflow or sharing a password, JWT, or database connection string.

## Before starting

- Make sure your backend `server/.env` contains a working `MONGODB_URI` and a non-empty `JWT_SECRET`.
- Keep the existing frontend and backend configuration. Do not put secrets in this document, browser console output, or Git.

## 1. Start the backend

Open PowerShell:

```powershell
cd C:\Projects\Calendar\server
npm run dev
```

Wait for both messages:

- `MongoDB connected successfully!`
- `Dayflow server running on port 5000`

If startup fails, stop here. The backend must connect to MongoDB before it starts listening. Resolve the exact MongoDB/startup error shown in this terminal before testing Pulse.

## 2. Check the API health endpoint

Open a second PowerShell window and run:

```powershell
Invoke-RestMethod -Uri "http://localhost:5000/api/health" -Method Get
```

Expected response:

```text
status  message
------  -------
success Dayflow API is running!
```

If this request cannot connect, confirm the backend terminal is still running on port 5000.

## 3. Start the frontend and sign in

In another PowerShell window:

```powershell
cd C:\Projects\Calendar
npm run dev
```

Open `http://localhost:5173`, sign in normally, and open the Pulse page. Do not paste your password or token into chat.

## 4. Test the authenticated Pulse endpoint using your browser session

While signed in to the local Dayflow site, open the browser Developer Tools (F12), select **Console**, and paste this snippet:

```javascript
(async () => {
  const token = localStorage.getItem("dayflow_token");

  if (!token) {
    console.error("No Dayflow session token found. Sign in to the local app first.");
    return;
  }

  const apiBase = "http://localhost:5000/api";

  try {
    const response = await fetch(`${apiBase}/pulse/opportunities`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const body = await response.json();

    console.log("HTTP status:", response.status);
    if (!response.ok) {
      console.error("Pulse API request failed:", body.message || "Unknown API error");
      return;
    }

    console.table({
      authenticatedRequest: body.success === true,
      requestedCategories: body.feedStatus?.requestedCategories ?? "not reported",
      successfulCategories: body.feedStatus?.successfulCategories ?? "not reported",
      failedCategories: body.feedStatus?.failedCategories?.length ?? "not reported",
      staleCategories: body.feedStatus?.staleCategories?.length ?? "not reported",
      emptyCategories: body.feedStatus?.emptyCategories?.length ?? "not reported",
      opportunities: body.total?.opportunities ?? "not reported",
      news: body.total?.news ?? "not reported"
    });

    console.log("Pulse local API verification finished. The session token was not printed.");
  } catch (error) {
    console.error("Could not reach the local Pulse API:", error.message);
  }
})();
```

The snippet reads the token locally from the browser session and sends it directly to your local API. It does not print or transmit the token anywhere except the request to your own local server. Do not copy the token into a message.

## 5. Interpret the result

- **HTTP 200 and `authenticatedRequest: true`:** the local API accepted the signed-in session and completed the Pulse request using the user's saved profile from MongoDB.
- **HTTP 401:** the browser session is missing, invalid, or expired. Sign out and sign in again, then retry.
- **HTTP 404 with “User not found”:** the token refers to a user ID that is not present in the MongoDB database currently connected to the backend.
- **HTTP 500:** inspect the backend terminal for the Pulse API error. Do not share secrets from `.env`.
- **HTTP 200 with failed categories:** authentication and the database-backed profile lookup succeeded, but one or more upstream Google News requests failed. Record the failed category and status.
- **HTTP 200 with empty categories:** the upstream request succeeded but returned no parseable matching articles. This is different from an upstream failure.
- **HTTP 200 with stale categories:** the API served cached results after a refresh failure; treat those results as stale, not live.

## 6. What to report

Share only the following safe output:

- Whether MongoDB connected and the API started.
- The health-check response.
- The HTTP status from the Pulse request.
- The counts for requested, successful, failed, stale, and empty categories, plus opportunity/news totals.
- Any non-secret error message.

Never share `.env` contents, MongoDB credentials, passwords, or the JWT token.

## Verification boundary

This local check verifies the actual local MongoDB-backed authenticated route and current upstream response. It does not prove production deployment behaviour, production CORS configuration, or production secrets. Those checks remain outstanding until the backend is deployed.
