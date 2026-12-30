import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import StudentAssistantVoice from "../src/StudentAssistantVoice";

function Harness() {
  const [conversationId, setConversationId] = useState("conversation-one");
  window.__voiceSavedTurns = window.__voiceSavedTurns || [];
  return (
    <main>
      <button type="button" onClick={() => setConversationId("conversation-two")}>
        Switch test conversation
      </button>
      <StudentAssistantVoice
        API="/test-api"
        conversationId={conversationId}
        onTranscriptSaved={(id, messages) => {
          window.__voiceSavedTurns.push({ conversationId: id, messages });
        }}
      />
    </main>
  );
}

createRoot(document.getElementById("root")).render(<Harness />);
