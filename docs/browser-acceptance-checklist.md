# Dayflow browser acceptance checklist

Use this checklist after starting the local MongoDB-backed API and Vite frontend. It is a manual end-to-end acceptance pass through the actual browser UI; automated CI currently covers backend tests, frontend utility tests, lint, and production build.

## Test setup

1. Start MongoDB.
2. Start the backend from `C:\Projects\Calendar\server` with `npm run dev`.
3. Start the frontend from `C:\Projects\Calendar` with `npm run dev`.
4. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
5. Use a dedicated test account. Do not use another person's account or production data.
6. Open browser Developer Tools and keep the Console and Network tabs available. Never copy passwords, JWTs, cookies, or environment values into test reports.

## Authentication and session

- [ ] Existing login screen loads and remains visually/behaviourally unchanged.
- [ ] Valid test-account credentials sign in successfully.
- [ ] Invalid credentials show a clear error without exposing server details.
- [ ] Refreshing the page preserves a valid signed-in session.
- [ ] Signing out returns to the unauthenticated state and clears the local session.
- [ ] A protected page does not expose account data after signing out.

## Tasks and time tracking

- [ ] Create a task with a title, date, priority, and estimated duration.
- [ ] Edit the task and verify the updated values remain after a page refresh.
- [ ] Start, pause, resume, and stop its timer; verify elapsed time is consistent.
- [ ] Verify a task with an active timer cannot be completed until the timer is stopped.
- [ ] Complete an idle task and verify its completed state persists.
- [ ] Delete a dedicated test task and verify it disappears.
- [ ] Verify another account cannot view or modify this account's task data, using a second test account if available.

## Daily routines and calendar

- [ ] Create a routine and verify it appears in the daily routine view.
- [ ] Mark the routine complete for today and verify its check-in persists after refresh.
- [ ] Verify the routine can be unchecked/rechecked according to the current UI rules.
- [ ] Navigate between calendar months and verify monthly progress updates.
- [ ] Select a day and verify the selected-day panel shows the correct tasks and routines.
- [ ] Open a past date and verify it is view-only; do not allow scheduling new work in the past.
- [ ] Verify changing a task date updates the calendar view.

## Analytics and Smart Time Coach

- [ ] Open Analytics and verify it loads without console or API errors.
- [ ] Confirm analytics reflect the test tasks and completed routine check-ins.
- [ ] Open Smart Time Coach and request suggestions.
- [ ] Verify suggestions are advisory only: no task is created, rescheduled, reprioritized, or edited without an explicit user action.
- [ ] If Gemini is not configured, verify the feature reports that it is unavailable while the rest of Dayflow remains usable.

## Student Assistant

### Real microphone and speaker smoke test (no login or Gemini key required)

1. Start the Vite frontend with `npm run dev` from the repository root.
2. Open `http://localhost:5173/tests/student-assistant-voice-manual.html` in the latest Chrome or Edge (use the exact port printed by Vite if it differs).
3. Allow microphone access when prompted and confirm the correct microphone and speaker/headphones are selected in the operating system.
4. Press **Start voice conversation**, speak a short sentence, and verify your recognized words appear in the captions and transcript.
5. Verify the browser speaks the fixed sample reply. This confirms real microphone capture and speech output, but uses a local mock response; it does not call Gemini, sign in, or save anything to your Dayflow account.
6. Test mute, unmute, interruption, and End call. Confirm the microphone stops after ending the call.
7. Close the harness tab when finished. Then use the full authenticated checklist below to test the real Gemini-backed Student Assistant conversation.

The diagnostic page is deliberately isolated from account data and the Dayflow API. Do not use it as evidence that Gemini or authenticated conversation persistence has passed.

- [ ] Open Student Assistant and verify the saved education profile loads.
- [ ] Verify all configured streams can be selected, including non-engineering streams.
- [ ] Update specialization, skills, learning goals, and target role; save and reload.
- [ ] Create a conversation in learning mode, send a message, refresh, and verify the conversation and messages persist.
- [ ] Simulate a lost chat response and retry the same message; verify the saved reply is replayed and no duplicate turn is added.
- [ ] Switch between conversations while history is loading; verify the composer stays disabled until the selected conversation is ready.
- [ ] Delete the active conversation; verify the composer stays locked until a replacement conversation is selected or created.
- [ ] Open a saved conversation, delete a different test conversation, and verify account ownership.
- [ ] Create a quiz for a subject relevant to the selected stream; verify five questions and four options per question.
- [ ] Verify quiz answer keys and explanations are not visible before submission.
- [ ] Submit all answers; verify server-scored results and explanations appear.
- [ ] Create a second quiz on the same topic and verify its difficulty adapts to recent quiz scores.
- [ ] Select some quiz answers, switch to another Student Assistant activity, return to the quiz, and verify the in-progress attempt can be resumed with its answers restored.
- [ ] Reload the browser during an in-progress quiz, reopen Student Assistant, and verify the saved attempt and selected answers can be resumed.
- [ ] Open a recent quiz attempt and verify its saved review is accurate.
- [ ] Start a mock interview for a target role; answer each question and verify follow-up questions appear when appropriate.
- [ ] Complete an interview and verify rubric feedback, overall score, saved history, and focus areas persist after reload.
- [ ] Verify a user cannot load another account's conversations, quizzes, or interviews.
- [ ] In a supported browser (Chrome or Edge) on HTTPS or localhost, start a browser voice conversation and grant microphone permission.
- [ ] Verify the status changes between Listening, Thinking, Speaking, and Muted at the appropriate times.
- [ ] Speak a complete question; verify the recognized text is sent to the selected conversation and the assistant's reply is spoken aloud and displayed as captions.
- [ ] Verify the spoken user message and assistant reply persist after reloading the conversation.
- [ ] Test English (India), Hindi, and Marathi where the browser provides recognition and speech voices for those languages; confirm unsupported language/recognition states show a clear message.
- [ ] Mute and unmute the microphone, interrupt a spoken reply, and end the conversation; verify recognition and speech synthesis stop.
- [ ] Switch conversations during a call and verify the previous call stops rather than saving messages into the new conversation.
- [ ] End a call while the assistant is responding; verify any server-saved turn appears in the original conversation after reopening it, and no speech resumes.
- [ ] Quickly end and restart a call; verify delayed events from the previous recognizer do not restart listening or block the new call.
- [ ] End a call while a reply is being spoken, immediately start a new call, and verify delayed speech events from the previous call do not alter the new call's status or restart its microphone.
- [ ] Simulate a browser exception when starting recognition; verify the call returns to Ready with a recovery message rather than remaining stuck on Listening.
- [ ] Deny microphone permission and verify the call stops with a clear recovery message; allow permission and start a new call.
- [ ] Disconnect the microphone or simulate a temporary speech-service network failure; verify a clear message appears and retry behaviour does not create rapid repeated requests.
- [ ] Simulate Gemini configuration, access, or quota errors during voice; verify the call stops listening and explains the issue rather than repeatedly submitting speech.
- [ ] In a browser without SpeechRecognition support, verify the voice control explains the limitation and text chat remains usable.
- [ ] Verify the login screen, tasks, routines, and existing account data remain unchanged.

## Notifications

- [ ] Open Settings and enable browser notifications after granting browser permission.
- [ ] Subscribe to push notifications and use the app's test-notification action.
- [ ] Verify the browser/OS notification appears when push is configured with a matching VAPID pair.
- [ ] Verify notification preferences persist after reload.
- [ ] Verify a task/routine reminder opens or focuses the Dayflow tab as intended.
- [ ] If push is not configured, verify the rest of the app still works and the UI explains that notifications are unavailable.

## Dayflow Pulse

- [ ] Open Pulse and verify the saved education profile loads.
- [ ] Change education level, stream, specialization, region, and categories; save and reload to confirm persistence.
- [ ] Verify at least one category must remain selected.
- [ ] Verify opportunities and general news tabs show the correct feed type.
- [ ] Filter by category and verify unrelated articles are hidden.
- [ ] Verify duplicate article links appear only once.
- [ ] Verify opportunity cards distinguish **Open**, **Closed**, and **Check source**.
- [ ] Verify missing eligibility/deadline details remain unknown rather than being invented.
- [ ] Verify stale, failed, and empty feed warnings are worded differently.
- [ ] Verify article and official-source links open the original HTTPS/HTTP source in a new tab.
- [ ] Refresh once and verify the UI reports a rate-limit response clearly if the manual refresh limit is reached.

For an API-level Pulse check against the signed-in browser session, use [the local Pulse verification checklist](pulse-local-verification.md).

## Responsive and accessibility smoke checks

- [ ] Check the main navigation and key pages at desktop width.
- [ ] Check the same pages at a narrow mobile viewport; confirm content does not overflow horizontally.
- [ ] Navigate primary controls with the keyboard and verify visible focus.
- [ ] Confirm form labels and button text are understandable without relying only on icons.
- [ ] Check that loading, empty, success, and error states are distinguishable.

## Completion record

Record only non-sensitive information:

- Test date and browser/version.
- Git commit SHA being tested.
- Pass/fail for each section.
- Any failing page, visible message, and HTTP status.
- Whether the issue reproduces after a hard refresh.

Do not attach screenshots that expose personal data, tokens, passwords, or private account details.

## Current automation boundary

GitHub Actions runs backend unit and MongoDB integration tests, JavaScript syntax checks, frontend utility tests, Oxlint, the Vite production build, and Playwright Chromium tests for the Student Assistant. The browser suite exercises the profile editor, persistent chat, quiz creation/submission, mock interview completion, and voice recognition/speech lifecycle (including natural pauses, captions, saved turns, listening restart, mute/unmute, interruption, teardown, and conversation switching). Web Speech APIs and AI HTTP responses are mocked in CI; these tests validate application behaviour, not external providers.

Mocked browser tests do not validate a live Gemini API key/quota or provider-generated response quality. The physical microphone and speaker smoke test must be completed on a supported device; authenticated Gemini-backed chat, quiz and interview workflows must be checked with a working server-side API key. A successful CI run does not replace those external-service acceptance checks.
