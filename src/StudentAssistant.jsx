import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  Bot,
  GraduationCap,
  Mic,
  MessageCircle,
  Sparkles,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import "./StudentAssistant.css";

const STREAMS = [
  "Engineering & Technology",
  "Medical & Healthcare",
  "Business & Commerce",
  "Law & Political Science",
  "Science & Research",
  "Arts & Humanities",
  "Education",
  "Other",
];

const LEVELS = ["School", "Undergraduate", "Postgraduate", "Doctoral", "Other"];

const STARTERS = [
  { icon: BookOpen, title: "Teach me a topic", prompt: "Teach me a topic from the basics. First ask what subject and topic I want to learn." },
  { icon: GraduationCap, title: "Prepare for an exam", prompt: "Help me prepare for an upcoming exam. Ask me the subject, topics and exam date, then make a focused revision plan." },
  { icon: MessageCircle, title: "Practise an interview", prompt: "Conduct a realistic mock interview for my field. Ask one question at a time and give me constructive feedback." },
  { icon: Sparkles, title: "Test my knowledge", prompt: "Create a short adaptive quiz based on my education level and subject. Ask one question at a time." },
];

const createMessageId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function StudentAssistant({ API }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [voiceNotice, setVoiceNotice] = useState("Live voice calling is being built as the next part of the Student Assistant.");
  const [profileDraft, setProfileDraft] = useState({
    educationLevel: "Undergraduate",
    stream: "Other",
    specialization: "",
  });
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const token = () => localStorage.getItem("dayflow_token");

  useEffect(() => {
    let cancelled = false;
    async function loadProfile() {
      setProfileLoading(true);
      try {
        const response = await fetch(`${API}/auth/education-profile`, {
          headers: { Authorization: `Bearer ${token() || ""}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load your student profile.");
        if (cancelled) return;
        const nextProfile = data.educationProfile || {};
        setProfile(nextProfile);
        setProfileDraft({
          educationLevel: nextProfile.educationLevel || "Undergraduate",
          stream: nextProfile.stream || "Other",
          specialization: nextProfile.specialization || "",
        });
      } catch (loadError) {
        if (!cancelled) setProfileMessage(loadError.message);
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    }
    loadProfile();
    return () => { cancelled = true; };
  }, [API]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, sending]);

  async function sendMessage(text = draft) {
    const cleanText = text.trim();
    if (!cleanText || sending) return;

    const priorMessages = messages.slice(-16).map(({ role, text: content }) => ({
      role: role === "assistant" ? "model" : "user",
      text: content,
    }));
    const userMessage = { id: createMessageId(), role: "user", text: cleanText };
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setError("");
    setSending(true);

    try {
      const response = await fetch(`${API}/assistant/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token() || ""}`,
        },
        body: JSON.stringify({ message: cleanText, history: priorMessages }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to send your message.");
      setMessages((current) => [...current, {
        id: createMessageId(),
        role: "assistant",
        text: data.reply,
      }]);
    } catch (sendError) {
      setError(sendError.message);
      setMessages((current) => current.filter((message) => message.id !== userMessage.id));
      setDraft(cleanText);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileSaving(true);
    setProfileMessage("");
    try {
      const response = await fetch(`${API}/auth/education-profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token() || ""}`,
        },
        body: JSON.stringify({
          ...profileDraft,
          specialization: profileDraft.specialization.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save your profile.");
      setProfile(data.educationProfile || profileDraft);
      setProfileOpen(false);
      setProfileMessage("Your student profile has been saved.");
    } catch (saveError) {
      setProfileMessage(saveError.message);
    } finally {
      setProfileSaving(false);
    }
  }

  function startNewChat() {
    setMessages([]);
    setError("");
    setDraft("");
    inputRef.current?.focus();
  }

  return (
    <section className="df-student-assistant">
      <div className="df-assistant-heading">
        <div>
          <span className="df-assistant-eyebrow"><Sparkles size={14} /> YOUR LEARNING COMPANION</span>
          <h1>Student Assistant</h1>
          <p>Learn, practise and prepare with an assistant that adapts to your field.</p>
        </div>
        <button className="df-assistant-new-chat" type="button" onClick={startNewChat}>
          <MessageCircle size={16} /> New conversation
        </button>
      </div>

      <div className="df-assistant-profile-strip">
        <div className="df-assistant-profile-icon"><GraduationCap size={19} /></div>
        <div className="df-assistant-profile-copy">
          <strong>{profileLoading ? "Loading student profile…" : profile?.specialization || profile?.stream || "Personalize your assistant"}</strong>
          <span>{profile?.educationLevel ? `${profile.educationLevel} · ${profile.stream || "Choose your stream"}` : "Add your level and stream for more relevant help."}</span>
        </div>
        <button type="button" onClick={() => setProfileOpen((open) => !open)}>
          {profileOpen ? "Close" : "Edit profile"}
        </button>
      </div>

      {profileOpen && (
        <form className="df-assistant-profile-editor" onSubmit={saveProfile}>
          <label>
            Education level
            <select value={profileDraft.educationLevel} onChange={(event) => setProfileDraft((current) => ({ ...current, educationLevel: event.target.value }))}>
              {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label>
            Stream
            <select value={profileDraft.stream} onChange={(event) => setProfileDraft((current) => ({ ...current, stream: event.target.value }))}>
              {STREAMS.map((stream) => <option key={stream} value={stream}>{stream}</option>)}
            </select>
          </label>
          <label className="df-assistant-specialization">
            Subject / specialization
            <input maxLength={120} value={profileDraft.specialization} onChange={(event) => setProfileDraft((current) => ({ ...current, specialization: event.target.value }))} placeholder="e.g. Psychology, Accounting, Biology, Graphic Design" />
          </label>
          <div className="df-assistant-profile-actions">
            <button type="button" className="df-assistant-text-button" onClick={() => setProfileOpen(false)}>Cancel</button>
            <button type="submit" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save profile"}</button>
          </div>
        </form>
      )}

      {profileMessage && <p className="df-assistant-status" role="status">{profileMessage}</p>}

      <div className="df-assistant-workspace">
        <aside className="df-assistant-tools">
          <div className="df-assistant-tools-title">WHAT CAN WE DO?</div>
          {STARTERS.map(({ icon: Icon, title, prompt }) => (
            <button key={title} type="button" className="df-assistant-tool" onClick={() => sendMessage(prompt)} disabled={sending}>
              <span><Icon size={17} /></span>
              <strong>{title}</strong>
            </button>
          ))}
          <div className="df-assistant-voice-card">
            <div className="df-assistant-voice-icon"><Volume2 size={19} /></div>
            <strong>Talk naturally</strong>
            <p>Two-way, real-time voice conversations are the next build milestone.</p>
            <button type="button" onClick={() => setVoiceNotice("Voice calling needs microphone permission and a secure, short-lived live-session token. The real-time voice connection is not enabled yet.")}>
              <Mic size={15} /> Voice preview
            </button>
            <span className="df-assistant-voice-note">{voiceNotice}</span>
          </div>
        </aside>

        <div className="df-assistant-chat">
          <div className="df-assistant-chat-top">
            <div className="df-assistant-online"><span /> DAYFLOW AI</div>
            <span>Personalized learning space</span>
          </div>

          <div className="df-assistant-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="df-assistant-welcome">
                <div className="df-assistant-welcome-mark"><Bot size={27} /></div>
                <span className="df-assistant-eyebrow">A BETTER WAY TO LEARN</span>
                <h2>What would you like to work on?</h2>
                <p>Ask a question, explore a difficult concept, prepare for an exam or practise for your next interview.</p>
                <div className="df-assistant-suggestion-row">
                  <button type="button" onClick={() => sendMessage("Explain a difficult concept to me in simple steps.")}>Explain a concept</button>
                  <button type="button" onClick={() => sendMessage("Quiz me on a subject I am studying.")}>Quiz me</button>
                </div>
              </div>
            ) : messages.map((message) => (
              <article key={message.id} className={`df-assistant-message ${message.role === "user" ? "is-user" : "is-assistant"}`}>
                <div className="df-assistant-message-avatar">{message.role === "user" ? <UserRound size={16} /> : <Bot size={16} />}</div>
                <div className="df-assistant-message-content">
                  <span>{message.role === "user" ? "YOU" : "DAYFLOW AI"}</span>
                  <p>{message.text}</p>
                </div>
              </article>
            ))}
            {sending && <div className="df-assistant-thinking"><span /><span /><span /> Thinking through your question…</div>}
          </div>

          {error && <p className="df-assistant-error" role="alert">{error}</p>}

          <form className="df-assistant-composer" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder="Ask anything about your studies, skills or career…"
              aria-label="Message the Student Assistant"
            />
            <span className="df-assistant-composer-hint">Enter to send · Shift + Enter for a new line</span>
            <button type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><ArrowUp size={19} /></button>
          </form>
          <p className="df-assistant-privacy-note">Your conversation stays in this browser session for now. AI responses can make mistakes—verify important academic information.</p>
        </div>
      </div>
    </section>
  );
}

export default StudentAssistant;
