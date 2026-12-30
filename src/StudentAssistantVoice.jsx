import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import { LoaderCircle, Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";

const LANGUAGES = [
  { value: "en-IN", label: "English (India)" },
  { value: "hi-IN", label: "Hindi" },
  { value: "mr-IN", label: "Marathi" },
  { value: "en-US", label: "English (US)" },
];

function StudentAssistantVoice({ API, mode = "general", conversationId, onTranscriptSaved }) {
  const [phase, setPhase] = useState("offline");
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [language, setLanguage] = useState("en-IN");
  const [error, setError] = useState("");
  const [captions, setCaptions] = useState([]);
  const audioRef = useRef(null);
  const sessionRef = useRef(null);
  const streamRef = useRef(null);
  const clientRef = useRef(null);
  const interactionIdRef = useRef("");
  const stopRequestedRef = useRef(false);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const activeCaptionsRef = useRef(new Map());
  const completedCaptionsRef = useRef([]);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const callConversationIdRef = useRef("");
  const transcriptSaveRef = useRef(null);

  function releaseMedia() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioRef.current) audioRef.current.srcObject = null;
  }

  async function connectTransport() {
    const transport = new InteractionWebRTCTransport({
      mediaStream: streamRef.current,
      audioElement: audioRef.current,
    });
    const session = await clientRef.current.interactions.connect(
      interactionIdRef.current,
      { transport, api_version: "v1beta" },
      { timeout_ms: 30000 },
    );
    if (mutedRef.current) session.transport.setAudioEnabled(false);
    sessionRef.current = session;
    return session;
  }

  function handleEvent(event) {
    const eventType = event?.event_type;
    const source = event?.source || "model";
    const transcriptId = `${source}:${event?.transcript_id || `fallback-${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    if (eventType === "output.transcript.start") {
      activeCaptionsRef.current.set(transcriptId, { id: transcriptId, clientMessageId: `voice-${interactionIdRef.current}-${transcriptId}`, role: event.source === "user" ? "user" : "assistant", text: "" });
    } else if (eventType === "output.transcript.delta" && event.transcription_type !== "interim") {
      const text = typeof event.text === "string" ? event.text : event.delta?.text;
      if (typeof text === "string" && text) {
        const current = activeCaptionsRef.current.get(transcriptId) || {
          id: transcriptId, clientMessageId: `voice-${transcriptId}`, role: event.source === "user" ? "user" : "assistant", text: "",
        };
        current.text += text;
        activeCaptionsRef.current.set(transcriptId, current);
        setCaptions([...completedCaptionsRef.current, ...activeCaptionsRef.current.values()].slice(-24));
      }
    } else if (eventType === "output.transcript.stop") {
      const current = activeCaptionsRef.current.get(transcriptId);
      if (current?.text.trim()) {
        completedCaptionsRef.current.push({ ...current, text: current.text.trim() });
        completedCaptionsRef.current = completedCaptionsRef.current.slice(-40);
      }
      activeCaptionsRef.current.delete(transcriptId);
      setCaptions([...completedCaptionsRef.current, ...activeCaptionsRef.current.values()].slice(-24));
    } else if (eventType === "output.interrupted") {
      setPhase("connected");
    }
  }

  async function receiveLoop(initialSession) {
    let session = initialSession;
    while (!stopRequestedRef.current && session) {
      let reconnect = false;
      try {
        for await (const event of session.receive()) {
          if (stopRequestedRef.current) break;
          if (event?.event_type === "interaction.requires_reconnection") {
            reconnect = true;
            break;
          }
          handleEvent(event);
          if (["interaction.completed", "interaction.cancelled", "interaction.canceled"].includes(event?.event_type)) {
            break;
          }
          if (event?.event_type === "error") {
            const message = event.error?.message || event.message || "The voice session returned an error.";
            setError(String(message));
          }
        }
      } catch (receiveError) {
        if (!stopRequestedRef.current) setError(receiveError.message || "The voice connection was interrupted.");
      }
      if (!reconnect || stopRequestedRef.current) break;
      try {
        setPhase("reconnecting");
        session.detach();
        session = await connectTransport();
        setPhase("connected");
      } catch (reconnectError) {
        setError(reconnectError.message || "Unable to reconnect. Please start a new call.");
        break;
      }
    }
    if (!stopRequestedRef.current) {
      setPhase("saving");
      await saveTranscript();
      releaseMedia();
      sessionRef.current = null;
      clientRef.current = null;
      interactionIdRef.current = "";
      mutedRef.current = false;
      setMuted(false);
      setPhase("offline");
    }
  }

  async function startCall() {
    if (phase !== "offline" || startingRef.current || !conversationIdRef.current) return;
    if (callConversationIdRef.current && (completedCaptionsRef.current.length || activeCaptionsRef.current.size)) {
      setError("A previous call still has an unsaved transcript. Retry saving it before starting another call.");
      return;
    }
    startingRef.current = true;
    setPhase("connecting");
    setError("");
    setCaptions([]);
    activeCaptionsRef.current.clear();
    completedCaptionsRef.current = [];
    stopRequestedRef.current = false;
    callConversationIdRef.current = conversationIdRef.current;
    try {
      const token = localStorage.getItem("dayflow_token");
      if (!token) throw new Error("Please sign in again to start a voice session.");
      const response = await fetch(`${API}/assistant/voice/session`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ language, mode }),
      });
      const data = await response.json();
      if (stopRequestedRef.current) return;
      if (!response.ok) throw new Error(data.message || "Unable to create a voice session.");

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone access requires a supported browser and a secure connection (HTTPS or localhost).");
      }
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (stopRequestedRef.current) { releaseMedia(); return; }
      interactionIdRef.current = data.interactionId;
      clientRef.current = new GoogleGenAI({ apiKey: data.authToken, apiVersion: "v1beta" });
      const session = await connectTransport();
      if (stopRequestedRef.current) {
        await session.complete().catch(() => {});
        releaseMedia();
        sessionRef.current = null;
        return;
      }
      setPhase("connected");
      void receiveLoop(session);
    } catch (startError) {
      releaseMedia();
      if (stopRequestedRef.current) return;
      sessionRef.current = null;
      setPhase("offline");
      setError(startError.name === "NotAllowedError"
        ? "Microphone permission was denied. Allow microphone access in your browser and try again."
        : startError.message || "Unable to start the voice call.");
    } finally {
      startingRef.current = false;
    }
  }

  async function saveTranscript(notify = true) {
    if (transcriptSaveRef.current) return transcriptSaveRef.current;
    const pendingCaptions = [
      ...completedCaptionsRef.current,
      ...activeCaptionsRef.current.values(),
    ].slice(-40);
    if (!pendingCaptions.length || !callConversationIdRef.current) return;
    const operation = (async () => {
      const savedMessages = [];
      try {
        const token = localStorage.getItem("dayflow_token");
        for (let offset = 0; offset < pendingCaptions.length; offset += 20) {
          const batch = pendingCaptions.slice(offset, offset + 20)
            .filter((item) => item.text.trim())
            .map((item) => ({ clientMessageId: item.clientMessageId || item.id, role: item.role === "assistant" ? "model" : "user", text: item.text.trim() }));
          if (!batch.length) continue;
          const response = await fetch(`${API}/assistant/voice/${callConversationIdRef.current}/transcript`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token || ""}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messages: batch }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message || "Unable to save the voice transcript.");
          savedMessages.push(...(data.messages || []));
          completedCaptionsRef.current = pendingCaptions.slice(offset + 20);
          activeCaptionsRef.current.clear();
        }
        if (notify && mountedRef.current && savedMessages.length) onTranscriptSaved?.(callConversationIdRef.current, savedMessages);
        completedCaptionsRef.current = [];
        activeCaptionsRef.current.clear();
        callConversationIdRef.current = "";
      } catch (saveError) {
        if (notify && mountedRef.current && savedMessages.length) onTranscriptSaved?.(callConversationIdRef.current, savedMessages);
        if (notify && mountedRef.current) setError(`Call ended, but part of its transcript could not be saved: ${saveError.message}`);
      }
    })();
    transcriptSaveRef.current = operation;
    try {
      await operation;
    } finally {
      transcriptSaveRef.current = null;
    }
  }

  async function endCall() {
    if (phase === "offline") return;
    stopRequestedRef.current = true;
    setPhase("saving");
    const activeSession = sessionRef.current;
    sessionRef.current = null;
    try {
      if (activeSession) await activeSession.complete();
    } catch {
      // Always release the microphone and persist any transcript already received.
    }
    releaseMedia();
    await saveTranscript();
    sessionRef.current = null;
    clientRef.current = null;
    interactionIdRef.current = "";
    mutedRef.current = false;
    setMuted(false);
    setPhase("offline");
  }

  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    sessionRef.current?.transport?.setAudioEnabled(!next);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRequestedRef.current = true;
      const activeSession = sessionRef.current;
      sessionRef.current = null;
      if (activeSession) {
        void activeSession.complete().catch(() => {}).finally(() => saveTranscript(false));
      } else {
        void saveTranscript(false);
      }
      releaseMedia();
    };
  }, []);

  const active = phase !== "offline";
  return (
    <div className="df-assistant-live-voice">
      <div className="df-assistant-live-voice-top">
        <div className="df-assistant-voice-icon"><Volume2 size={19} /></div>
        <div><strong>Talk naturally</strong><span>Two-way voice · live captions · interrupt any time</span></div>
        <span className={`df-assistant-voice-status ${phase}`}>{phase === "offline" ? "Ready" : phase === "connected" ? "Live" : phase === "saving" ? "Saving" : phase === "reconnecting" ? "Reconnecting" : "Connecting"}</span>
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
          <button type="button" onClick={startCall} disabled={!conversationId || phase !== "offline"}><Phone size={15} /> Start voice call</button>
        ) : (
          <>
            <button type="button" className="df-assistant-voice-mute" onClick={toggleMute} disabled={phase === "saving"}>{muted ? <MicOff size={16} /> : <Mic size={16} />}{muted ? "Unmute" : "Mute"}</button>
            <button type="button" className="df-assistant-voice-end" onClick={endCall} disabled={phase === "saving"}>{phase === "saving" ? <LoaderCircle size={16} className="df-assistant-spin" /> : <PhoneOff size={16} />}{phase === "saving" ? "Saving transcript…" : "End call"}</button>
          </>
        )}
      </div>
      {captions.length > 0 && (
        <div className="df-assistant-voice-captions" aria-live="polite">
          {captions.map((item, index) => <p key={index} className={item.role}><strong>{item.role === "user" ? "You" : "Dayflow"}:</strong> {item.text}</p>)}
        </div>
      )}
      {error && <div className="df-assistant-voice-error-wrap"><p className="df-assistant-voice-error" role="alert">{error}</p>{error.includes("transcript could not be saved") && <button type="button" className="df-assistant-voice-retry" onClick={() => saveTranscript()}>Retry saving transcript</button>}</div>}
      <p className="df-assistant-voice-disclaimer">Your audio is processed by Gemini, and the transcript is saved to this conversation when the call ends. Live voice requires a paid-tier Gemini API key and may incur provider charges. End the call to stop microphone capture.</p>
      <audio ref={audioRef} autoPlay playsInline />
    </div>
  );
}

export default StudentAssistantVoice;
