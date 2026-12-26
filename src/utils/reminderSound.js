let sharedAudioContext = null;
let sharedAudioContextConstructor = null;

function getAudioContext(AudioContextConstructor) {
  if (typeof AudioContextConstructor !== "function") return null;

  if (
    !sharedAudioContext ||
    sharedAudioContextConstructor !== AudioContextConstructor
  ) {
    sharedAudioContext = new AudioContextConstructor();
    sharedAudioContextConstructor = AudioContextConstructor;
  }

  return sharedAudioContext;
}

// Call this directly from the user's settings interaction so browsers can
// unlock audio playback before a reminder arrives asynchronously.
export function unlockReminderAudio(AudioContextConstructor) {
  try {
    const context = getAudioContext(AudioContextConstructor);
    if (!context) return false;

    if (context.state === "suspended" && typeof context.resume === "function") {
      void context.resume().catch(() => {});
    }

    return true;
  } catch {
    return false;
  }
}

export function playReminderTone(AudioContextConstructor) {
  let context;

  try {
    context = getAudioContext(AudioContextConstructor);
    if (!context) return false;

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = context.currentTime;

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(660, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.07, startAt + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.24);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.25);
    oscillator.onended = () => {
      if (sharedAudioContext === context) {
        sharedAudioContext = null;
        sharedAudioContextConstructor = null;
      }
      if (typeof context.close === "function") {
        void context.close().catch?.(() => {});
      }
    };

    if (context.state === "suspended" && typeof context.resume === "function") {
      void context.resume().catch(() => {});
    }

    return true;
  } catch {
    if (context && typeof context.close === "function") {
      void context.close().catch?.(() => {});
      if (sharedAudioContext === context) {
        sharedAudioContext = null;
        sharedAudioContextConstructor = null;
      }
    }
    return false;
  }
}
