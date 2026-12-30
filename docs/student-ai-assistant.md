# Dayflow Student Assistant

## Product direction

The Student Assistant is a stream-independent learning and career companion for students. It is separate from Smart Time Coach:

- **Student Assistant:** learning, tutoring, practice, interviews, assessments and career preparation.
- **Smart Time Coach:** optional productivity suggestions based on Dayflow tasks. It remains advisory-only.

The student profile supports school, undergraduate, postgraduate, doctoral and other levels. Stream choices are broad starting points; the specialization field accepts custom subjects such as psychology, accounting, biology, graphic design or architecture.

## Rollout

### Milestone 1 — Text assistant foundation

- Authenticated chat endpoint using the existing server-side Gemini configuration.
- Education-profile-aware system instructions.
- Bounded conversation history and per-user rate limiting.
- Dedicated responsive Student Assistant workspace.
- Profile editing through the existing education-profile API.
- Conversation history is held in component memory only; it is not persisted to the database in this milestone.

### Milestone 2 — Real-time voice

The intended experience is a two-way, low-latency voice conversation with natural turn-taking and interruption (barge-in), not merely speech-to-text followed by text-to-speech.

Preferred technical direction: Gemini Live Interactions with native WebRTC and server-minted, short-lived session tokens. The long-lived Gemini API key must remain on the server. The browser must receive only an interaction-scoped ephemeral token after normal Dayflow authentication.

Before enabling voice in production:
- Confirm the Gemini project has the required paid-tier Live API access and billing limits.
- Request microphone permission only after the student explicitly starts a call.
- Show a clear active-microphone/call state and provide a visible hang-up control.
- Stop microphone tracks and complete the live interaction when the call ends or the page unmounts.
- Handle permission denial, unsupported browsers, connection loss, token expiry and usage limits.
- Explain voice processing and retention clearly; do not store raw audio by default.
- Test echo cancellation, noise suppression, interruption and multilingual performance on real devices.

### Milestone 3 — Learning activities

- Mock interviews with one question at a time and rubric-based feedback.
- Subject-specific quizzes with difficulty and topic selection.
- Learning roadmaps and progress summaries.
- Persist sessions and results only after retention and privacy behavior are defined.

## Safety and quality principles

- Never assume all students are engineering students.
- Adapt the depth and vocabulary to the stated education level and specialization.
- For school-age learners, use age-appropriate explanations and avoid unnecessary personal data collection.
- Do not present generated answers as guaranteed correct; encourage verification of high-stakes academic information.
- Keep the user in control. The assistant must not create, edit or reschedule Dayflow tasks.
- Keep the existing login page and Smart Time Coach behavior unchanged.

## Configuration

The text assistant uses the existing `GEMINI_API_KEY` server environment variable. If it is missing, the endpoint returns a clear 503 response without attempting to construct an AI client.

Real-time voice is not enabled by the text-chat milestone. It requires a Live API-capable paid-tier Gemini project, server-minted ephemeral tokens and a separate browser WebRTC client.
