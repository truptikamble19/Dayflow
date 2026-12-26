export function playReminderTone(AudioContextConstructor) {
  if (typeof AudioContextConstructor !== "function") return false;

  let context;

  try {
    context = new AudioContextConstructor();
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
      if (typeof context.close === "function") {
        void context.close();
      }
    };

    if (context.state === "suspended" && typeof context.resume === "function") {
      void context.resume();
    }

    return true;
  } catch {
    if (context && typeof context.close === "function") {
      void context.close();
    }
    return false;
  }
}
