import test from "node:test";
import assert from "node:assert/strict";
import { unlockReminderAudio, playReminderTone } from "./reminderSound.js";

function createAudioContext({ resume, close } = {}) {
  const context = {
    state: "suspended",
    currentTime: 1,
    destination: {},
    resume: resume || (() => Promise.resolve()),
    close: close || (() => Promise.resolve()),
    createOscillator() {
      return {
        frequency: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
        type: "",
        onended: null,
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
  };
  return context;
}

test("audio unlock tolerates resume methods that return undefined", () => {
  const context = createAudioContext({ resume: () => undefined });
  class AudioContextStub {
    constructor() {
      return context;
    }
  }

  assert.equal(unlockReminderAudio(AudioContextStub), true);
});

test("reminder playback tolerates undefined resume and close return values", () => {
  let context;
  let oscillator;

  class AudioContextStub {
    constructor() {
      context = createAudioContext({
        resume: () => undefined,
        close: () => undefined,
      });
      const createOscillator = context.createOscillator;
      context.createOscillator = () => {
        oscillator = createOscillator.call(context);
        return oscillator;
      };
      return context;
    }
  }

  assert.equal(playReminderTone(AudioContextStub), true);
  assert.equal(typeof oscillator.onended, "function");
  assert.doesNotThrow(() => oscillator.onended());
});

test("audio unlock handles rejected resume promises without throwing", () => {
  const context = createAudioContext({
    resume: () => Promise.reject(new Error("audio unavailable")),
  });
  class AudioContextStub {
    constructor() {
      return context;
    }
  }

  assert.equal(unlockReminderAudio(AudioContextStub), true);
});
