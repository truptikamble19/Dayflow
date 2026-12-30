import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import StudentAssistantVoice from "../src/StudentAssistantVoice";
import "../src/StudentAssistant.css";

const TEST_REPLY = "I heard you clearly. This is a test reply from Dayflow's local voice check. Your browser's microphone input and spoken audio output are working.";

function ManualVoiceCheck() {
  const [turns, setTurns] = useState([]);
  const [networkStatus, setNetworkStatus] = useState("Preparing local test response…");

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.startsWith("/test-api/assistant/conversations/")) {
        let message = "";
        try { message = JSON.parse(init?.body || "{}").message || ""; } catch { /* Show an empty test response. */ }
        setNetworkStatus("Local mock reply ready (no Gemini request or account data used).");
        return {
          ok: true,
          status: 200,
          json: async () => ({ reply: message ? TEST_REPLY : "Please say something to test the microphone." }),
        };
      }
      return originalFetch(input, init);
    };
    window.localStorage.setItem("dayflow_token", "local-voice-device-check");
    return () => { window.fetch = originalFetch; };
  }, []);

  return (
    <main style={{ maxWidth: 760, margin: "32px auto", padding: 24, fontFamily: "system-ui, sans-serif", color: "#24352c" }}>
      <h1>Dayflow voice device check</h1>
      <p>This private local test checks your real browser microphone and speaker. It uses a fixed sample reply instead of Gemini, does not sign in, and does not send your speech to the Dayflow server.</p>
      <p><strong>Before starting:</strong> open this page in the latest Chrome or Edge, allow microphone access, and make sure your speakers or headphones are on.</p>
      <StudentAssistantVoice
        API="/test-api"
        conversationId="local-device-check"
        onTranscriptSaved={(conversationId, messages) => {
          setTurns((current) => [...current, ...messages.map((item) => ({ ...item, conversationId }))]);
        }}
      />
      <section style={{ marginTop: 24, padding: 16, border: "1px solid #d7dfd8", borderRadius: 12 }}>
        <h2 style={{ fontSize: 18 }}>Device check transcript</h2>
        <p role="status">{networkStatus}</p>
        {turns.length === 0 ? <p>Your recognized words and the test reply will appear here.</p> : turns.map((turn, index) => (
          <p key={`${turn.id}-${index}`}><strong>{turn.role === "user" ? "You said" : "Test reply"}:</strong> {turn.text}</p>
        ))}
      </section>
      <p style={{ marginTop: 18, fontSize: 13, color: "#5b6b60" }}>This page is a diagnostic only. It does not save test turns to your account and does not verify Gemini API access. Close the tab to end the test.</p>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<ManualVoiceCheck />);
