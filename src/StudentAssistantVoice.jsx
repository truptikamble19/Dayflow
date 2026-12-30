import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";

const LANGUAGES = [
  { value: "en-IN", label: "English (India)" },
  { value: "hi-IN", label: "Hindi" },
  { value: "mr-IN", label: "Marathi" },
  { value: "en-US", label: "English (US)" },
];

const makeId = () => `browser-voice-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

function StudentAssistantVoice({ API, mode = "general", conversationId, onTranscriptSaved, authToken = "" }) {
  const [phase, setPhase] = useState("offline");
  const [muted, setMuted] = useState(false);
  const [language, setLanguage] = useState("en-IN");
  const [error, setError] = useState("");
  const [captions, setCaptions] = useState([]);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const recognitionRef = useRef(null);
  const utteranceRef = useRef(null);
  const recognitionActiveRef = useRef(false);
  const phaseRef = useRef("offline");
  const mutedRef = useRef(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const callConversationIdRef = useRef("");
  const voiceSessionIdRef = useRef(0);
  const restartTimerRef = useRef(null);
  const restartDelayRef = useRef(500);
  const captionsRef = useRef([]);
  const speechBufferRef = useRef("");
  const interimSpeechRef = useRef("");
  const silenceTimerRef = useRef(null);

  function changePhase(next) {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }

  function addCaption(role, text) {
    const item = { id: makeId(), role, text: text.trim() };
    captionsRef.current = [...captionsRef.current, item].slice(-40);
    if (mountedRef.current) setCaptions(captionsRef.current.slice(-24));
  }

  function stopRecognition() {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    speechBufferRef.current = "";
    interimSpeechRef.current = "";
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      try { recognition.stop(); } catch { /* The recognizer may already be stopped. */ }
    }
    recognitionActiveRef.current = false;
  }

  function startRecognition() {
    if (
      phaseRef.current !== "connected" ||
      mutedRef.current ||
      busyRef.current ||
      recognitionActiveRef.current
    ) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    let recognition;
    try {
      recognition = new SpeechRecognition();
    } catch {
      recognitionActiveRef.current = false;
      if (mountedRef.current) {
        setError("The browser could not start speech recognition. Check microphone access and try starting the call again.");
      }
      stopCallAfterRecognitionError();
      return;
    }
    recognition.lang = language;
    // Keep the recognizer open across normal pauses between words. We end a
    // spoken turn only after a longer quiet window, not after the first word.
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      if (recognitionRef.current === recognition && phaseRef.current === "connected") {
        recognitionActiveRef.current = true;
      }
    };
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition || phaseRef.current !== "connected") return;
      restartDelayRef.current = 500;
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript?.trim();
        if (!transcript) continue;
        if (result.isFinal) {
          speechBufferRef.current = `${speechBufferRef.current} ${transcript}`.trim();
          interimSpeechRef.current = "";
        } else {
          interimSpeechRef.current = transcript;
        }
      }
      // Reset the end-of-turn window whenever Chrome delivers more speech.
      // This gives the speaker time to pause between words and clauses.
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        if (phaseRef.current !== "connected" || mutedRef.current || busyRef.current) return;
        const phrase = `${speechBufferRef.current} ${interimSpeechRef.current}`.trim();
        if (phrase) {
          if (mountedRef.current) setError("");
          void sendSpokenMessage(phrase);
        }
      }, 2200);
    };
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition || phaseRef.current !== "connected") return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission or browser speech access was denied. Allow microphone access and start a new call.");
        stopCallAfterRecognitionError();
      } else if (event.error === "audio-capture") {
        setError("No working microphone was found. Connect or enable a microphone, then start a new call.");
        stopCallAfterRecognitionError();
      } else if (event.error === "language-not-supported") {
        setError("This browser does not support speech recognition for the selected language. Choose another language and try again.");
        stopCallAfterRecognitionError();
      } else if (event.error === "network") {
        restartDelayRef.current = Math.min(Math.max(restartDelayRef.current * 2, 1000), 8000);
        setError("The browser speech service is temporarily unavailable. Dayflow will retry automatically.");
      } else if (event.error === "no-speech") {
        restartDelayRef.current = 500;
      } else if (event.error !== "aborted") {
        setError("Speech recognition was interrupted. Try speaking again or use the text chat.");
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionActiveRef.current = false;
      recognitionRef.current = null;
      if (phaseRef.current !== "connected" || mutedRef.current || busyRef.current) return;
      const phrase = `${speechBufferRef.current} ${interimSpeechRef.current}`.trim();
      if (phrase) {
        // Chrome can end a continuous recognition service after a short pause.
        // Preserve the partial sentence and reopen recognition while the
        // silence window is still running, so the next word joins this turn.
        restartTimerRef.current = window.setTimeout(startRecognition, Math.max(350, restartDelayRef.current));
        return;
      }
      // No speech was recognized; reopen the microphone for the next turn.
      restartTimerRef.current = window.setTimeout(startRecognition, restartDelayRef.current);
    };
    recognitionActiveRef.current = true;
    try {
      recognition.start();
    } catch (startError) {
      recognitionActiveRef.current = false;
      recognitionRef.current = null;
      if (mountedRef.current) {
        setError(
          startError?.name === "NotAllowedError" || startError?.name === "SecurityError"
            ? "Microphone access is blocked. Allow microphone access for Dayflow in your browser settings, then start a new call."
            : "The browser could not start listening. Check that another app is not using the microphone, then try again."
        );
      }
      stopCallAfterRecognitionError();
    }
  }

  function stopCallAfterRecognitionError() {
    voiceSessionIdRef.current += 1;
    stopRecognition();
    utteranceRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    busyRef.current = false;
    if (mountedRef.current) {
      setSpeaking(false);
      setThinking(false);
    }
    callConversationIdRef.current = "";
    changePhase("offline");
  }

  function speakReply(text) {
    const sessionId = voiceSessionIdRef.current;
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      busyRef.current = false;
      setSpeaking(false);
      setThinking(false);
      startRecognition();
      return;
    }
    utteranceRef.current = null;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utteranceRef.current = utterance;
    utterance.lang = language;
    const voice = window.speechSynthesis.getVoices().find((item) =>
      item.lang?.toLowerCase() === language.toLowerCase()
    ) || window.speechSynthesis.getVoices().find((item) =>
      item.lang?.toLowerCase().startsWith(language.slice(0, 2).toLowerCase())
    );
    if (voice) utterance.voice = voice;
    utterance.onstart = () => {
      if (sessionId !== voiceSessionIdRef.current || phaseRef.current !== "connected" || utteranceRef.current !== utterance) return;
      if (mountedRef.current) {
        setSpeaking(true);
        setThinking(false);
      }
    };
    utterance.onend = () => {
      if (sessionId !== voiceSessionIdRef.current || phaseRef.current !== "connected" || utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      busyRef.current = false;
      if (mountedRef.current) {
        setSpeaking(false);
        setThinking(false);
      }
      startRecognition();
    };
    utterance.onerror = () => {
      if (sessionId !== voiceSessionIdRef.current || phaseRef.current !== "connected" || utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      busyRef.current = false;
      if (mountedRef.current) {
        setSpeaking(false);
        setThinking(false);
      }
      startRecognition();
    };
    window.speechSynthesis.speak(utterance);
  }

  async function sendSpokenMessage(text) {
    if (busyRef.current || phaseRef.current !== "connected") return;
    busyRef.current = true;
    if (mountedRef.current) setThinking(true);
    stopRecognition();
    addCaption("user", text);
    const targetConversationId = callConversationIdRef.current;
    const requestSessionId = voiceSessionIdRef.current;
    try {
      const token = authToken || localStorage.getItem("dayflow_token");
      if (!token) throw new Error("Please sign in again to continue.");
      const response = await fetch(`${API}/assistant/conversations/${targetConversationId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, language }),
      });
      const data = await response.json();
      if (!response.ok) {
        const requestError = new Error(data.message || "The Student Assistant could not reply.");
        requestError.status = response.status;
        throw requestError;
      }
      // The API has persisted this turn even if the user ended the call while
      // the request was in flight. Keep the visible conversation in sync.
      onTranscriptSaved?.(targetConversationId, [
        { id: makeId(), role: "user", text },
        { id: makeId(), role: "assistant", text: data.reply },
      ]);
      const callIsStillActive =
        requestSessionId === voiceSessionIdRef.current &&
        phaseRef.current === "connected" &&
        callConversationIdRef.current === targetConversationId;
      if (!callIsStillActive) return;
      addCaption("assistant", data.reply);
      speakReply(data.reply);
    } catch (requestError) {
      busyRef.current = false;
      if (requestSessionId === voiceSessionIdRef.current && phaseRef.current === "connected" && callConversationIdRef.current === targetConversationId) {
        if (mountedRef.current) {
          setThinking(false);
          setError(requestError.message || "Unable to send your spoken message.");
        }
        // Authentication, configuration, permission and quota failures need
        // user action; reopening the microphone would repeatedly submit turns
        // that cannot succeed and may consume additional API quota.
        if ([401, 403, 429, 503].includes(requestError.status)) {
          stopCallAfterRecognitionError();
        } else {
          startRecognition();
        }
      }
    }
  }

  function startCall() {
    if (phaseRef.current !== "offline" || !conversationId) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("This browser does not support speech recognition. Please use the latest Google Chrome or Microsoft Edge, or continue with text chat.");
      return;
    }
    if (!("speechSynthesis" in window)) {
      setError("This browser cannot speak replies aloud. Please use the latest Google Chrome or Microsoft Edge.");
      return;
    }
    voiceSessionIdRef.current += 1;
    setError("");
    setCaptions([]);
    captionsRef.current = [];
    speechBufferRef.current = "";
    interimSpeechRef.current = "";
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = null;
    busyRef.current = false;
    mutedRef.current = false;
    setMuted(false);
    callConversationIdRef.current = conversationId;
    changePhase("connected");
    startRecognition();
  }

  function interruptAndListen() {
    if (!speaking) return;
    utteranceRef.current = null;
    window.speechSynthesis.cancel();
    busyRef.current = false;
    setSpeaking(false);
    startRecognition();
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) stopRecognition();
    else startRecognition();
  }

  function endCall() {
    if (phaseRef.current === "offline") return;
    voiceSessionIdRef.current += 1;
    changePhase("saving");
    stopRecognition();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    busyRef.current = false;
    setSpeaking(false);
    setThinking(false);
    callConversationIdRef.current = "";
    changePhase("offline");
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      phaseRef.current = "offline";
      voiceSessionIdRef.current += 1;
      stopRecognition();
      utteranceRef.current = null;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if (phaseRef.current !== "offline" && callConversationIdRef.current !== conversationId) endCall();
  }, [conversationId]);

  const active = phase !== "offline";
  return (
    <div className="df-assistant-live-voice">
      <div className="df-assistant-live-voice-top">
        <div className="df-assistant-voice-icon"><Volume2 size={19} /></div>
        <div>
          <strong>Voice conversation</strong>
          <span>Speak naturally · hear replies · live captions</span>
        </div>
        <span className={`df-assistant-voice-status ${phase}`}>{active ? (muted ? "Muted" : speaking ? "Speaking" : thinking ? "Thinking" : "Listening") : "Ready"}</span>
      </div>
      {!active && (
        <label className="df-assistant-voice-language">Spoken language
          <select value={language} onChange={(event) => setLanguage(event.target.value)}>
            {LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      )}
      <div className="df-assistant-voice-controls">
        {!active ? (
          <button type="button" onClick={startCall} disabled={!conversationId}><Phone size={15} /> Start voice conversation</button>
        ) : (
          <>
            <button type="button" className="df-assistant-voice-mute" onClick={toggleMute}>{muted ? <MicOff size={16} /> : <Mic size={16} />}{muted ? "Unmute" : "Mute"}</button>
            {speaking && <button type="button" className="df-assistant-voice-mute" onClick={interruptAndListen}><Mic size={16} /> Interrupt</button>}
            <button type="button" className="df-assistant-voice-end" onClick={endCall}>{phase === "saving" ? <LoaderCircle size={16} /> : <PhoneOff size={16} />}End call</button>
          </>
        )}
      </div>
      {captions.length > 0 && (
        <div className="df-assistant-voice-captions" aria-live="polite">
          {captions.map((item) => <p key={item.id} className={item.role}><strong>{item.role === "user" ? "You" : "Dayflow"}:</strong> {item.text}</p>)}
        </div>
      )}
      {error && <p className="df-assistant-voice-error" role="alert">{error}</p>}
      <p className="df-assistant-voice-disclaimer">Voice uses turn-by-turn browser speech recognition and speech synthesis with Dayflow's configured AI text service; it is not a full-duplex live audio stream. Browser speech support and language availability vary. Audio recognition may be processed by your browser provider; Dayflow does not store raw audio recordings. Spoken messages and replies are saved in this conversation. AI text usage may have free-tier limits. End the call to stop microphone listening.</p>
    </div>
  );
}

export default StudentAssistantVoice;
