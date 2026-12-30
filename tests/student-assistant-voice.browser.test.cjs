const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const origin = "http://127.0.0.1:4179";
let server;
let browser;
let page;

before(async () => {
  server = spawn(process.execPath, [
    path.join(root, "node_modules", "vite", "bin", "vite.js"),
    "--host", "127.0.0.1",
    "--port", "4179",
    "--strictPort",
  ], { cwd: root, stdio: "ignore" });

  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(5000);
  await page.addInitScript(() => {
    window.__recognizers = [];
    window.__utterances = [];
    window.__voiceSavedTurns = [];
    window.__lastVoiceRequest = null;
    window.__holdVoiceRequests = false;
    window.__resolveVoiceRequest = null;
    class MockSpeechRecognition {
      constructor() {
        this.started = false;
        this.stopped = false;
        window.__recognizers.push(this);
      }
      start() {
        this.started = true;
        this.onstart?.();
      }
      stop() {
        this.stopped = true;
        this.onend?.();
      }
      emitResult(transcript, isFinal = false) {
        const alternative = { transcript };
        const result = [alternative];
        result.isFinal = isFinal;
        this.onresult?.({ resultIndex: 0, results: [result] });
      }
      emitFinal(transcript) {
        this.emitResult(transcript, true);
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: MockSpeechRecognition });
    Object.defineProperty(window, "webkitSpeechRecognition", { configurable: true, value: MockSpeechRecognition });
    const mockSpeechSynthesis = {
      current: null,
      cancelCount: 0,
      cancel() {
        this.cancelCount += 1;
        const previous = this.current;
        this.current = null;
        if (previous?.onerror) queueMicrotask(() => previous.onerror({ error: "canceled" }));
      },
      getVoices() { return []; },
      speak(utterance) {
        this.current = utterance;
        window.__utterances.push(utterance);
      },
    };
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: mockSpeechSynthesis });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class { constructor(text) { this.text = text; } },
    });
    window.localStorage.setItem("dayflow_token", "browser-test-token");
    window.fetch = async (url, options) => {
      window.__lastVoiceRequest = { url, options };
      const response = {
        ok: true,
        status: 200,
        json: async () => ({ reply: "Hello from the Student Assistant." }),
      };
      if (window.__holdVoiceRequests) {
        return new Promise((resolve) => { window.__resolveVoiceRequest = () => resolve(response); });
      }
      return response;
    };
  });

  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await page.goto(`${origin}/tests/student-assistant-voice-harness.html`, { waitUntil: "domcontentloaded", timeout: 1500 });
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  assert.equal(ready, true, "Vite test harness should become available");
  await page.getByRole("button", { name: "Start voice conversation" }).waitFor({ timeout: 5000 });
});

beforeEach(async () => {
  await page.goto(`${origin}/tests/student-assistant-voice-harness.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start voice conversation" }).waitFor({ timeout: 5000 });
});

after(async () => {
  await browser?.close();
  server?.kill();
});

test("voice waits through pauses between words and ends a turn only after sustained silence", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => window.__recognizers[0].continuous), true);
  await page.evaluate(() => window.__recognizers[0].emitResult("Hello", false));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(await page.evaluate(() => Boolean(window.__lastVoiceRequest)), false,
    "a normal pause after the first word must not submit the turn");
  await page.evaluate(() => window.__recognizers[0].emitResult("Hello, can you explain", false));
  await page.evaluate(() => window.__recognizers[0].emitFinal("Hello, can you explain photosynthesis."));
  await page.waitForFunction(() => Boolean(window.__lastVoiceRequest), null, { timeout: 5000 });
  const requestBody = await page.evaluate(() => JSON.parse(window.__lastVoiceRequest.options.body));
  assert.equal(requestBody.message, "Hello, can you explain photosynthesis.");
  await page.waitForFunction(() => window.__utterances.length === 1, null, { timeout: 5000 });
  await page.getByRole("button", { name: "End call" }).click();
});

test("voice sends recognized speech, saves both turns, speaks the reply and resumes listening", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  await page.evaluate(() => window.__recognizers[0].emitFinal("Explain photosynthesis."));
  await page.waitForFunction(() => window.__voiceSavedTurns.length === 1 && window.__utterances.length === 1, null, { timeout: 5000 });

  const result = await page.evaluate(() => ({
    requestUrl: window.__lastVoiceRequest.url,
    requestBody: JSON.parse(window.__lastVoiceRequest.options.body),
    saved: window.__voiceSavedTurns[0],
    spokenReply: window.__utterances[0].text,
    captions: document.querySelector(".df-assistant-voice-captions")?.innerText || "",
  }));
  assert.match(result.requestUrl, /conversation-one\/messages$/);
  assert.deepEqual(result.requestBody, { message: "Explain photosynthesis.", language: "en-IN" });
  assert.deepEqual(result.saved.messages.map((item) => item.role), ["user", "assistant"]);
  assert.equal(result.saved.conversationId, "conversation-one");
  assert.equal(result.spokenReply, "Hello from the Student Assistant.");
  assert.match(result.captions, /Explain photosynthesis/);
  assert.match(result.captions, /Hello from the Student Assistant/);

  await page.evaluate(() => window.__utterances[0].onend());
  await page.waitForFunction(() => window.__recognizers.length >= 3, null, { timeout: 5000 });
  await page.getByRole("button", { name: "End call" }).click();
});

test("mute, unmute, interrupt and end call control recognition and speech", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Give me a quick example."), recognizerIndex);
  await page.waitForFunction(() => window.__utterances.length === 1, null, { timeout: 5000 });
  await page.evaluate(() => window.__utterances[0].onstart());
  await page.getByRole("button", { name: "Interrupt" }).click();
  await page.waitForFunction(() => window.__recognizers.length >= 3, null, { timeout: 5000 });

  await page.getByRole("button", { name: "Mute" }).click();
  await page.getByText("Muted", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Unmute" }).click();
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("Ready", { exact: true }).waitFor();
});

test("stale speech events from an ended call cannot affect a restarted call", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Summarize gravity."), recognizerIndex);
  await page.waitForFunction(() => window.__utterances.length === 1, null, { timeout: 5000 });
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length >= 3, null, { timeout: 5000 });
  await page.evaluate(() => window.__utterances[0].onerror({ error: "canceled" }));
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
});


test("a late reply from an ended call cannot speak into a restarted call", async () => {
  await page.evaluate(() => { window.__holdVoiceRequests = true; });
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  await page.evaluate(() => window.__recognizers[0].emitFinal("Explain gravity."));
  await page.waitForFunction(() => typeof window.__resolveVoiceRequest === "function", null, { timeout: 6000 });

  await page.getByRole("button", { name: "End call" }).click();
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length >= 3, null, { timeout: 5000 });
  await page.evaluate(() => window.__resolveVoiceRequest());
  await page.waitForFunction(() => window.__voiceSavedTurns.length === 1, null, { timeout: 5000 });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.__utterances.length), 0,
    "a reply from the previous call must not start speech in the new call");
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
});


test("speech-service network errors back off before restarting a partial utterance", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  await page.evaluate(() => {
    const recognizer = window.__recognizers[0];
    recognizer.emitResult("I wanted to ask", false);
    recognizer.onerror?.({ error: "network" });
    recognizer.onend?.();
  });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__recognizers.length), 1,
    "network retries should not restart immediately while a partial phrase is buffered");
  await page.waitForFunction(() => window.__recognizers.length === 2, null, { timeout: 2000 });
  await page.getByRole("button", { name: "End call" }).click();
});

test("switching conversations ends the old voice call", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  await page.getByRole("button", { name: "Switch test conversation" }).click();
  await page.getByText("Ready", { exact: true }).waitFor();
});

test("manual device-check page renders and uses its local sample reply", async () => {
  await page.goto(`${origin}/tests/student-assistant-voice-manual.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Dayflow voice device check" }).waitFor();
  assert.equal(await page.evaluate(() => window.localStorage.getItem("dayflow_token")), "browser-test-token");
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction(() => window.__recognizers.length === 1, null, { timeout: 5000 });
  await page.evaluate(() => window.__recognizers[0].emitFinal("Can you hear me?"));
  await page.getByText(/I heard you clearly/, { exact: false }).last().waitFor();
  await page.getByText(/Local mock reply ready/, { exact: false }).waitFor();
  await page.getByText(/You said:/, { exact: false }).waitFor();
  await page.getByText(/Test reply:/, { exact: false }).waitFor();
  const result = await page.evaluate(() => ({
    token: window.localStorage.getItem("dayflow_token"),
    requestUrl: window.__lastVoiceRequest?.url || "",
    spoken: window.__utterances.map((utterance) => utterance.text),
  }));
  assert.equal(result.token, "browser-test-token");
  assert.equal(result.requestUrl, "");
  assert.match(result.spoken[0], /I heard you clearly/);
  await page.getByRole("button", { name: "End call" }).click();
});
