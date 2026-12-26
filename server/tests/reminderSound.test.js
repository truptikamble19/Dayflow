const test = require("node:test");
const assert = require("node:assert/strict");

function createAudioContext({ state = "running" } = {}) {
  const calls = [];
  const oscillator = {
    frequency: { setValueAtTime: (...args) => calls.push(["frequency", ...args]) },
    connect: (target) => calls.push(["oscillator-connect", target]),
    start: (time) => calls.push(["start", time]),
    stop: (time) => calls.push(["stop", time]),
    type: "",
    onended: null,
  };
  const gain = {
    gain: {
      setValueAtTime: (...args) => calls.push(["gain-set", ...args]),
      exponentialRampToValueAtTime: (...args) => calls.push(["gain-ramp", ...args]),
    },
    connect: (target) => calls.push(["gain-connect", target]),
  };
  const context = {
    currentTime: 10,
    destination: {},
    state,
    createOscillator: () => oscillator,
    createGain: () => gain,
    resume: async () => { calls.push(["resume"]); context.state = "running"; },
    close: async () => { calls.push(["close"]); },
  };
  class FakeAudioContext {
    constructor() {
      calls.push(["construct"]);
      return context;
    }
  }

  return { FakeAudioContext, context, oscillator, calls };
}

test("plays a short, quiet tone and closes the audio context", async () => {
  const { playReminderTone } = await import("../../src/utils/reminderSound.js");
  const { FakeAudioContext, oscillator, calls } = createAudioContext();

  assert.equal(playReminderTone(FakeAudioContext), true);
  assert.equal(oscillator.type, "sine");
  assert.ok(calls.some(([name]) => name === "start"));
  assert.ok(calls.some(([name]) => name === "stop"));
  assert.equal(typeof oscillator.onended, "function");
  oscillator.onended();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(calls.some(([name]) => name === "close"));
});

test("unlocks a suspended audio context from a user interaction", async () => {
  const { unlockReminderAudio, playReminderTone } = await import("../../src/utils/reminderSound.js");
  const { FakeAudioContext, calls } = createAudioContext({ state: "suspended" });

  assert.equal(unlockReminderAudio(FakeAudioContext), true);
  await Promise.resolve();
  assert.ok(calls.some(([name]) => name === "resume"));

  // The reminder uses the same context unlocked by the settings interaction.
  assert.equal(playReminderTone(FakeAudioContext), true);
  assert.equal(calls.filter(([name]) => name === "construct").length, 1);
});

test("returns false when audio is unavailable", async () => {
  const { playReminderTone, unlockReminderAudio } = await import("../../src/utils/reminderSound.js");
  assert.equal(playReminderTone(undefined), false);
  assert.equal(unlockReminderAudio(undefined), false);
});

test("returns false when the audio context cannot be created", async () => {
  const { playReminderTone, unlockReminderAudio } = await import("../../src/utils/reminderSound.js");
  class BrokenAudioContext {
    constructor() { throw new Error("Audio unavailable"); }
  }
  assert.equal(playReminderTone(BrokenAudioContext), false);
  assert.equal(unlockReminderAudio(BrokenAudioContext), false);
});
