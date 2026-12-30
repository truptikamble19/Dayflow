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
    window.__voiceResponse = null;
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
      const response = window.__voiceResponse || {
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
  const recognizerStart = await page.evaluate(() => window.__recognizers.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, recognizerStart, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  assert.equal(await page.evaluate((index) => window.__recognizers[index].continuous, recognizerIndex), true);
  await page.evaluate((index) => window.__recognizers[index].emitResult("Hello", false), recognizerIndex);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(await page.evaluate(() => Boolean(window.__lastVoiceRequest)), false,
    "a normal pause after the first word must not submit the turn");
  const utteranceStart = await page.evaluate(() => window.__utterances.length);
  await page.evaluate((index) => window.__recognizers[index].emitResult("Hello, can you explain", false), recognizerIndex);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Hello, can you explain photosynthesis."), recognizerIndex);
  await page.waitForFunction(() => Boolean(window.__lastVoiceRequest), null, { timeout: 5000 });
  const requestBody = await page.evaluate(() => JSON.parse(window.__lastVoiceRequest.options.body));
  assert.equal(requestBody.message, "Hello, can you explain photosynthesis.");
  await page.waitForFunction((count) => window.__utterances.length > count, utteranceStart, { timeout: 5000 });
  await page.getByRole("button", { name: "End call" }).click();
});

test("voice sends recognized speech, saves both turns, speaks the reply and resumes listening", async () => {
  const recognizerStart = await page.evaluate(() => window.__recognizers.length);
  const utteranceStart = await page.evaluate(() => window.__utterances.length);
  const savedStart = await page.evaluate(() => window.__voiceSavedTurns.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, recognizerStart, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Explain photosynthesis."), recognizerIndex);
  await page.waitForFunction(({saved, utterances}) => window.__voiceSavedTurns.length > saved && window.__utterances.length > utterances,
    {saved: savedStart, utterances: utteranceStart}, { timeout: 5000 });

  const result = await page.evaluate(({saved, utterance}) => ({
    requestUrl: window.__lastVoiceRequest.url,
    requestBody: JSON.parse(window.__lastVoiceRequest.options.body),
    saved: window.__voiceSavedTurns[saved],
    spokenReply: window.__utterances[utterance].text,
    captions: document.querySelector(".df-assistant-voice-captions")?.innerText || "",
  }), {saved: savedStart, utterance: utteranceStart});
  assert.match(result.requestUrl, /conversation-one\/messages$/);
  assert.deepEqual(result.requestBody, { message: "Explain photosynthesis.", language: "en-IN" });
  assert.deepEqual(result.saved.messages.map((item) => item.role), ["user", "assistant"]);
  assert.equal(result.saved.conversationId, "conversation-one");
  assert.equal(result.spokenReply, "Hello from the Student Assistant.");
  assert.match(result.captions, /Explain photosynthesis/);
  assert.match(result.captions, /Hello from the Student Assistant/);

  await page.evaluate((index) => window.__utterances[index].onend(), utteranceStart);
  await page.waitForFunction((count) => window.__recognizers.length > count + 1, recognizerStart, { timeout: 5000 });
  await page.getByRole("button", { name: "End call" }).click();
});

test("mute, unmute, interrupt and end call control recognition and speech", async () => {
  const recognizerStart = await page.evaluate(() => window.__recognizers.length);
  const utteranceStart = await page.evaluate(() => window.__utterances.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, recognizerStart, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Give me a quick example."), recognizerIndex);
  await page.waitForFunction((count) => window.__utterances.length > count, utteranceStart, { timeout: 5000 });
  const utteranceIndex = await page.evaluate(() => window.__utterances.length - 1);
  await page.evaluate((index) => window.__utterances[index].onstart(), utteranceIndex);
  await page.getByRole("button", { name: "Interrupt" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count + 1, recognizerStart, { timeout: 5000 });

  await page.getByRole("button", { name: "Mute" }).click();
  await page.getByText("Muted", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Unmute" }).click();
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
});

test("stale speech events from an ended call cannot affect a restarted call", async () => {
  const recognizerStart = await page.evaluate(() => window.__recognizers.length);
  const utteranceStart = await page.evaluate(() => window.__utterances.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, recognizerStart, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Summarize gravity."), recognizerIndex);
  await page.waitForFunction((count) => window.__utterances.length > count, utteranceStart, { timeout: 5000 });
  const utteranceIndex = await page.evaluate(() => window.__utterances.length - 1);
  await page.getByRole("button", { name: "End call" }).click();
  const restartedRecognizerStart = await page.evaluate(() => window.__recognizers.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, restartedRecognizerStart, { timeout: 5000 });
  await page.evaluate((index) => window.__utterances[index].onerror({ error: "canceled" }), utteranceIndex);
  await page.getByText("Listening", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
});

test("switching conversations ends the old voice call", async () => {
  await page.getByRole("button", { name: "Start voice conversation" }).click();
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


test("provider configuration and quota errors stop voice instead of reopening the microphone", async () => {
  await page.evaluate(() => {
    window.__voiceResponse = {
      ok: false,
      status: 503,
      json: async () => ({ message: "The Student Assistant is not configured yet." }),
    };
  });
  const recognizerStart = await page.evaluate(() => window.__recognizers.length);
  await page.getByRole("button", { name: "Start voice conversation" }).click();
  await page.waitForFunction((count) => window.__recognizers.length > count, recognizerStart, { timeout: 5000 });
  const recognizerIndex = await page.evaluate(() => window.__recognizers.length - 1);
  await page.evaluate((index) => window.__recognizers[index].emitFinal("Explain photosynthesis."), recognizerIndex);
  await page.getByText("The Student Assistant is not configured yet.").waitFor();
  await page.getByRole("button", { name: "Start voice conversation" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "End call" }).count(), 0);
  const recognizersAfterError = await page.evaluate(() => window.__recognizers.length);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(await page.evaluate(() => window.__recognizers.length), recognizersAfterError,
    "voice must not reopen the microphone after a non-retryable provider error");
});
