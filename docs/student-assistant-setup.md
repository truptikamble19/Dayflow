# Student Assistant setup

The Student Assistant uses Google's Gemini Developer API for text replies, quiz generation, and mock-interview evaluation. Browser voice uses the browser's speech-recognition and speech-synthesis APIs; it sends recognized text to the same Gemini text endpoint and does not require Gemini Live.

## 1. Create a Gemini API key

1. Open [Google AI Studio](https://aistudio.google.com/).
2. Sign in with your Google account.
3. Open the API key section and create or select a key for a project that has Gemini Developer API access.
4. Check the model's availability and quota for that project in AI Studio before testing.

Free-tier access, regional availability, model eligibility, and quotas are controlled by Google. A ChatGPT subscription does not grant Gemini API access. Dayflow does not enable billing automatically.

## 2. Configure the backend

Open `server/.env` (create it by copying `server/.env.example` if needed) and set:

```dotenv
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Keep the key only in the backend environment. Never put it in a `VITE_*` variable, frontend source, browser storage, screenshots, or Git. Do not commit `server/.env`.

The default model is `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` only to a model that your own AI Studio project can use.

Restart the backend after changing environment variables. Before opening Dayflow, run the one-request provider diagnostic in a separate PowerShell terminal:

```powershell
cd C:\Projects\Calendar\server
npm run check:ai
```

The diagnostic uses the same configured model and retry policy as Dayflow, prints no API key, and makes a small Gemini request. A successful check confirms the backend can reach the configured model at that moment; it does not guarantee that later requests will avoid provider capacity or quota limits. Keep the backend running in its own terminal with `npm run dev`.

## 3. Verify each workflow

Use a signed-in Dayflow account and check:

1. **Chat:** Ask a short question from the learner's selected stream. Confirm the response appears and remains in saved conversation history after a page reload.
2. **Personalization:** Change stream, specialization, learning style, skills, and goals. Start a new chat and verify the teaching style and examples reflect the profile.
3. **Quiz:** Generate a five-question quiz, answer every question, submit it, and inspect the score, correct answers, explanations, and saved progress.
4. **Mock interview:** Start an interview for a target role, answer each question, and verify feedback, follow-up questions when relevant, final score, and resume/history behaviour.
5. **Voice:** In a supported browser, allow microphone access, speak a full sentence with natural pauses, hear the response, interrupt it, mute/unmute, and end the call. Confirm the spoken turns appear in the saved conversation.

## 4. Understand common API errors

- **503 / not configured:** The backend process does not have `GEMINI_API_KEY`. Check `server/.env` and restart the backend.
- **403 / permission denied:** The Google project or selected model may not have generation access. Check model availability and project eligibility in AI Studio. Creating a new key does not necessarily remove a project-level restriction.
- **429 / quota exhausted:** The project's current request or token quota has been reached. Wait for the applicable reset window and check AI Studio usage and rate limits.
- **503 / temporarily unavailable:** The provider may be overloaded. Retry later.

Dayflow never upgrades the Google project, attaches billing, or purchases credits automatically. Do not share your API key with anyone or paste it into support chats.

## 5. Voice limitations

Voice is turn-by-turn browser speech recognition and speech synthesis, not a full-duplex live audio stream. Speech recognition support and language quality vary by browser and operating system. The browser/provider may process microphone audio to produce text; Dayflow stores the resulting text turns, not raw audio recordings. If speech recognition is unavailable, use the text chat.
