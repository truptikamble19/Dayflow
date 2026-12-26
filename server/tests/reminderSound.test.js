const test = require("node:test");
const assert = require("node:assert/strict");

test("plays a short, quiet tone and closes the audio context", async () => {
  const { playReminderTone } = await import("../../src/utils/reminderSound.js");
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
    state: "running",
    createOscillator: () => oscillator,
    createGain: () => gain,
    close: () => { calls.push(["close"]); },
  };
  class FakeAudioContext {
    constructor() { return context; }
  }

  assert.equal(playReminderTone(FakeAudioContext), true);
  assert.equal(oscillator.type, "sine");
  assert.ok(calls.some(([name]) => name === "start"));
  assert.ok(calls.some(([name]) => name === "stop"));
  assert.equal(typeof oscillator.onended, "function");
  oscillator.onended();
  assert.ok(calls.some(([name]) => name === "close"));
});

test("returns false when audio is unavailable", async () => {
  const { playReminderTone } = await import("../../src/utils/reminderSound.js");
  assert.equal(playReminderTone(undefined), false);
});

test("returns false when the audio context cannot be created", async () => {
  const { playReminderTone } = await import("../../src/utils/reminderSound.js");
  class BrokenAudioContext {
    constructor() { throw new Error("Audio unavailable"); }
  }
  assert.equal(playReminderTone(BrokenAudioContext), false);
});
