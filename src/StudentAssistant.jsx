import { useEffect, useRef, useState } from "react";
import {
  ArrowUp, BookOpen, Bot, GraduationCap, MessageCircle,
  Plus, Sparkles, Trash2, UserRound, Trophy, RotateCcw,
} from "lucide-react";
import "./StudentAssistant.css";
import StudentAssistantVoice from "./StudentAssistantVoice";

const STREAMS = [
  "Engineering & Technology", "Medical & Healthcare", "Business & Commerce",
  "Law & Political Science", "Science & Research", "Arts & Humanities",
  "Education", "Other",
];
const LEVELS = ["School", "Undergraduate", "Postgraduate", "Doctoral", "Other"];
const MODES = [
  { id: "learn", label: "Learn a topic", icon: BookOpen, description: "Understand concepts step by step." },
  { id: "exam", label: "Exam preparation", icon: GraduationCap, description: "Plan revision and practise your syllabus." },
  { id: "quiz", label: "Adaptive quiz", icon: Sparkles, description: "Take a subject-specific quiz and learn from every answer." },
  { id: "interview", label: "Mock interview", icon: MessageCircle, description: "Practise role-specific interview questions." },
  { id: "general", label: "Ask anything", icon: Bot, description: "Get help with learning and career questions." },
];
const emptyProfile = {
  educationLevel: "Undergraduate", stream: "Other", specialization: "",
  skills: [], learningGoals: [], targetRole: "", preferredLearningStyle: "balanced",
};
const splitList = (value) => {
  const unique = new Map();
  value.split(",").map((item) => item.trim()).filter(Boolean).forEach((item) => {
    const key = item.toLocaleLowerCase();
    if (!unique.has(key)) unique.set(key, item);
  });
  return [...unique.values()].slice(0, 20);
};
const createMessageId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function StudentAssistant({ API }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [profileDraft, setProfileDraft] = useState({
    ...emptyProfile,
    skills: "",
    learningGoals: "",
  });
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const activeConversationIdRef = useRef(conversationId);
  const [conversationLoading, setConversationLoading] = useState(true);
  const conversationRequestIdRef = useRef(0);
  const chatRequestIdRef = useRef(null);
  const [mode, setMode] = useState("general");
  const [quizTopic, setQuizTopic] = useState("");
  const [quiz, setQuiz] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const quizDraftSaveRef = useRef(Promise.resolve());
  const [learningProgress, setLearningProgress] = useState(null);
  const [interviewRole, setInterviewRole] = useState("");
  const [interview, setInterview] = useState(null);
  const [interviewAnswer, setInterviewAnswer] = useState("");
  const [interviewFeedback, setInterviewFeedback] = useState([]);
  const [interviewSummary, setInterviewSummary] = useState(null);
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [interviewProgress, setInterviewProgress] = useState(null);
  const [interviewBusy, setInterviewBusy] = useState(false);
  const interviewAnswerRequestIdRef = useRef("");
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const token = () => localStorage.getItem("dayflow_token");
  const headers = () => ({ Authorization: `Bearer ${token() || ""}`, "Content-Type": "application/json" });

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      setProfileLoading(true);
      setConversationLoading(true);
      try {
        const [profileResponse, listResponse] = await Promise.all([
          fetch(`${API}/auth/education-profile`, { headers: headers() }),
          fetch(`${API}/assistant/conversations`, { headers: headers() }),
        ]);
        const [profileData, listData] = await Promise.all([profileResponse.json(), listResponse.json()]);
        if (!profileResponse.ok) throw new Error(profileData.message || "Unable to load your student profile.");
        if (!listResponse.ok) throw new Error(listData.message || "Unable to load saved conversations.");
        if (cancelled) return;
        const nextProfile = { ...emptyProfile, ...(profileData.educationProfile || {}) };
        setProfile(nextProfile);
        setInterviewRole(nextProfile.targetRole || nextProfile.specialization || "");
        setProfileDraft({
          ...nextProfile,
          skills: Array.isArray(nextProfile.skills) ? nextProfile.skills.join(", ") : "",
          learningGoals: Array.isArray(nextProfile.learningGoals) ? nextProfile.learningGoals.join(", ") : "",
        });
        const items = listData.conversations || [];
        setConversations(items);
        if (items.length) await openConversation(items[0].id, () => cancelled);
        else await createConversation("general", () => cancelled);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message);
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
          setConversationLoading(false);
        }
      }
    }
    initialize();
    return () => { cancelled = true; };
  }, [API]);

  useEffect(() => {
    loadLearningProgress().catch(() => {});
    loadInterviewHistory().catch(() => {});
  }, [API]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, sending]);

  async function loadInterviewHistory() {
    const [historyResponse, progressResponse] = await Promise.all([
      fetch(`${API}/assistant/interviews`, { headers: headers() }),
      fetch(`${API}/assistant/interviews/progress`, { headers: headers() }),
    ]);
    const [historyData, progressData] = await Promise.all([historyResponse.json(), progressResponse.json()]);
    if (!historyResponse.ok) throw new Error(historyData.message || "Unable to load interview history.");
    if (!progressResponse.ok) throw new Error(progressData.message || "Unable to load interview progress.");
    setInterviewHistory(historyData.interviews || []);
    setInterviewProgress(progressData.progress);
  }

  async function createInterview(event) {
    event.preventDefault();
    if (!interviewRole.trim() || interviewBusy) return;
    setInterviewBusy(true);
    setError("");
    try {
      const response = await fetch(`${API}/assistant/interviews`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ role: interviewRole.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to start a mock interview.");
      setInterview(data.interview);
      interviewAnswerRequestIdRef.current = "";
      setInterviewFeedback([]);
      setInterviewSummary(null);
      setInterviewAnswer("");
      await loadInterviewHistory();
    } catch (interviewError) {
      setError(interviewError.message);
    } finally {
      setInterviewBusy(false);
    }
  }

  async function resumeInterview(id) {
    setInterviewBusy(true);
    setError("");
    try {
      const response = await fetch(`${API}/assistant/interviews/${id}`, { headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to resume this interview.");
      const item = data.interview;
      setInterview(item);
      interviewAnswerRequestIdRef.current = "";
      setInterviewFeedback(item.responses || []);
      setInterviewSummary(item.summary || null);
      setInterviewAnswer("");
    } catch (resumeError) {
      setError(resumeError.message);
    } finally {
      setInterviewBusy(false);
    }
  }

  async function submitInterviewAnswer(event) {
    event.preventDefault();
    if (!interview?.id || !interviewAnswer.trim() || interviewBusy) return;
    setInterviewBusy(true);
    setError("");
    const answerText = interviewAnswer.trim();
    // Keep retries idempotent for the same answer, but never reuse a request ID
    // after the learner edits the answer following a failed/uncertain response.
    if (!interviewAnswerRequestIdRef.current || interviewAnswerRequestIdRef.current.answer !== answerText) {
      interviewAnswerRequestIdRef.current = {
        answer: answerText,
        id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }
    try {
      const response = await fetch(`${API}/assistant/interviews/${interview.id}/respond`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ answer: answerText, requestId: interviewAnswerRequestIdRef.current.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        const requestError = new Error(data.message || "Unable to evaluate your answer.");
        requestError.status = response.status;
        throw requestError;
      }
      interviewAnswerRequestIdRef.current = "";
      setInterviewFeedback((current) => [...current, data.evaluation]);
      setInterview({
        ...interview,
        status: data.completed ? "completed" : "in-progress",
        currentQuestion: data.nextQuestion,
        answeredCount: data.answeredCount,
        questionCount: data.questionCount,
        overallScore: data.overallScore,
      });
      setInterviewAnswer("");
      if (data.completed) {
        setInterviewSummary({
          overallScore: data.overallScore,
          answeredCount: data.answeredCount,
        });
      }
      await loadInterviewHistory();
    } catch (answerError) {
      if (answerError.status === 409 && interview?.id) {
        // Another request or tab may have advanced this interview while the
        // current answer was being evaluated. Reconcile with the saved server
        // state so the learner can continue without a manual page reload.
        try {
          await resumeInterview(interview.id);
          setError("Your interview had already advanced. The latest saved progress has been restored.");
        } catch (resumeError) {
          setError(resumeError.message || answerError.message);
        }
      } else {
        setError(answerError.message);
      }
    } finally {
      setInterviewBusy(false);
    }
  }

  async function loadLearningProgress() {
    const response = await fetch(`${API}/assistant/assessments/progress`, { headers: headers() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to load learning progress.");
    setLearningProgress(data.progress);
  }

  async function openQuizReview(quizId) {
    setQuizBusy(true);
    setError("");
    try {
      await quizDraftSaveRef.current.catch(() => {});
      const response = await fetch(`${API}/assistant/assessments/quizzes/${quizId}`, { headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load this quiz review.");
      const item = data.quiz;
      if (item.status !== "completed" || !item.review) throw new Error("This quiz has not been submitted yet.");
      setQuiz(item);
      setQuizTopic(item.topic);
      setQuizAnswers({});
      setQuizResult({
        score: item.score,
        correct: item.review.filter((question) => question.isCorrect).length,
        total: item.review.length,
        review: item.review,
      });
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setQuizBusy(false);
    }
  }

  async function resumeQuiz(quizId) {
    setQuizBusy(true);
    setError("");
    try {
      await quizDraftSaveRef.current.catch(() => {});
      const response = await fetch(`${API}/assistant/assessments/quizzes/${quizId}`, { headers: headers() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to resume this quiz.");
      const item = data.quiz;
      if (item.status !== "in-progress") {
        await openQuizReview(quizId);
        return;
      }
      setQuiz(item);
      setQuizTopic(item.topic);
      setQuizResult(null);
      setQuizAnswers(Object.fromEntries((item.savedAnswers || []).map((answer) => [answer.questionIndex, answer.selectedOption])));
      quizDraftSaveRef.current = Promise.resolve();
    } catch (resumeError) {
      setError(resumeError.message);
    } finally {
      setQuizBusy(false);
    }
  }

  function updateQuizAnswer(questionIndex, selectedOption) {
    if (!quiz || quizBusy) return;
    const nextAnswers = { ...quizAnswers, [questionIndex]: selectedOption };
    setQuizAnswers(nextAnswers);
    setError("");
    const answers = quiz.questions.map((_, index) =>
      Number.isInteger(nextAnswers[index]) ? nextAnswers[index] : null
    );
    const quizId = quiz.id;
    // Serialize draft writes so a slower earlier request cannot overwrite a
    // newer answer selection when the learner answers quickly.
    quizDraftSaveRef.current = quizDraftSaveRef.current.catch(() => {}).then(async () => {
      const response = await fetch(`${API}/assistant/assessments/quizzes/${quizId}/answers`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ answers }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save your quiz progress.");
    });
    quizDraftSaveRef.current.catch((saveError) => {
      setError(saveError.message || "Your answer could not be saved. Please try again.");
    });
  }

  async function createQuiz(event) {
    event.preventDefault();
    if (!quizTopic.trim() || quizBusy) return;
    setQuizBusy(true);
    setError("");
    setQuiz(null);
    setQuizResult(null);
    setQuizAnswers({});
    try {
      const response = await fetch(`${API}/assistant/assessments/quizzes`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ topic: quizTopic.trim(), questionCount: 5 }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to create your quiz.");
      setQuiz(data.quiz);
      await loadLearningProgress();
    } catch (quizError) {
      setError(quizError.message);
    } finally {
      setQuizBusy(false);
    }
  }

  async function submitQuiz() {
    if (!quiz || quizBusy || Object.keys(quizAnswers).length !== quiz.questions.length) return;
    setQuizBusy(true);
    setError("");
    try {
      await quizDraftSaveRef.current;
      const answers = quiz.questions.map((_, index) => quizAnswers[index]);
      const response = await fetch(`${API}/assistant/assessments/quizzes/${quiz.id}/submit`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ answers }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit your quiz.");
      setQuizResult(data.result);
      await loadLearningProgress();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setQuizBusy(false);
    }
  }

  function handleVoiceTranscriptSaved(targetConversationId, savedMessages) {
    if (targetConversationId === activeConversationIdRef.current) {
      setMessages((current) => [
        ...current,
        ...savedMessages.map((message) => ({
          id: message.id || createMessageId(),
          role: message.role,
          text: message.text,
        })),
      ]);
    }
    refreshConversationList().catch(() => {
      setError("The voice transcript was saved, but the conversation list could not refresh.");
    });
  }

  async function refreshConversationList() {
    const response = await fetch(`${API}/assistant/conversations`, { headers: headers() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to refresh conversations.");
    setConversations(data.conversations || []);
  }

  async function openConversation(id, isCancelled = () => false) {
    const requestId = ++conversationRequestIdRef.current;
    const response = await fetch(`${API}/assistant/conversations/${id}`, { headers: headers() });
    const data = await response.json();
    if (isCancelled() || requestId !== conversationRequestIdRef.current) return;
    if (!response.ok) throw new Error(data.message || "Unable to open this conversation.");
    const item = data.conversation;
    activeConversationIdRef.current = item.id;
    setConversationId(item.id);
    setMode(item.mode || "general");
    // A saved chat is a separate workspace. Do not carry an in-memory quiz or
    // interview from the previously selected conversation into this one.
    setQuiz(null);
    setQuizResult(null);
    setQuizAnswers({});
    setInterview(null);
    setInterviewFeedback([]);
    setInterviewSummary(null);
    setInterviewAnswer("");
    interviewAnswerRequestIdRef.current = "";
    setMessages((item.messages || []).map((message) => ({
      id: message.id || createMessageId(),
      role: message.role,
      text: message.text,
    })));
    setError("");
  }

  async function createConversation(nextMode = "general", isCancelled = () => false) {
    const requestId = ++conversationRequestIdRef.current;
    const response = await fetch(`${API}/assistant/conversations`, {
      method: "POST", headers: headers(), body: JSON.stringify({ mode: nextMode }),
    });
    const data = await response.json();
    if (isCancelled() || requestId !== conversationRequestIdRef.current) return;
    if (!response.ok) throw new Error(data.message || "Unable to start a conversation.");
    const item = data.conversation;
    activeConversationIdRef.current = item.id;
    setConversationId(item.id);
    setMode(item.mode);
    // A new mode/conversation is a fresh activity workspace. The previous
    // quiz or interview remains saved on the server and can be resumed from
    // its history, but stale in-memory results must not leak into this view.
    setQuiz(null);
    setQuizResult(null);
    setQuizAnswers({});
    setInterview(null);
    setInterviewFeedback([]);
    setInterviewSummary(null);
    setInterviewAnswer("");
    interviewAnswerRequestIdRef.current = "";
    setMessages([]);
    setDraft("");
    setError("");
    await refreshConversationList();
    inputRef.current?.focus();
  }

  async function startNewChat(nextMode = mode) {
    if (sending || conversationLoading) return;
    setConversationLoading(true);
    setError("");
    try {
      await createConversation(nextMode);
    } catch (createError) {
      setError(createError.message);
    } finally {
      setConversationLoading(false);
    }
  }

  async function selectConversation(id) {
    if (sending || conversationLoading || id === conversationId) return;
    setConversationLoading(true);
    setError("");
    try {
      await openConversation(id);
    } catch (openError) {
      setError(openError.message);
    } finally {
      setConversationLoading(false);
    }
  }

  async function deleteConversation(event, id) {
    event.stopPropagation();
    if (sending || conversationLoading || !window.confirm("Delete this conversation permanently?")) return;
    const deletingActiveConversation = id === conversationId;
    if (deletingActiveConversation) setConversationLoading(true);
    setError("");
    try {
      const response = await fetch(`${API}/assistant/conversations/${id}`, {
        method: "DELETE", headers: headers(),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to delete this conversation.");
      const remaining = conversations.filter((item) => item.id !== id);
      setConversations(remaining);
      if (deletingActiveConversation) {
        if (remaining.length) await openConversation(remaining[0].id);
        else await createConversation("general");
      }
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      if (deletingActiveConversation) setConversationLoading(false);
    }
  }

  async function sendMessage(text = draft) {
    const cleanText = text.trim();
    if (!cleanText || sending || conversationLoading || !conversationId) return;
    if (!chatRequestIdRef.current || chatRequestIdRef.current.text !== cleanText) {
      chatRequestIdRef.current = {
        text: cleanText,
        id: globalThis.crypto?.randomUUID?.() || createMessageId(),
      };
    }
    const clientMessageId = chatRequestIdRef.current.id;
    const userMessage = { id: createMessageId(), role: "user", text: cleanText };
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setError("");
    setSending(true);
    try {
      const response = await fetch(`${API}/assistant/conversations/${conversationId}/messages`, {
        method: "POST", headers: headers(), body: JSON.stringify({ message: cleanText, clientMessageId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to send your message.");
      chatRequestIdRef.current = null;
      setMessages((current) => [...current, { id: createMessageId(), role: "assistant", text: data.reply }]);
      // The message is already persisted. A sidebar refresh failure must not
      // roll back the successful chat turn or make the user resend it.
      refreshConversationList().catch(() => {
        setError("Your reply was saved, but the conversation list could not refresh. Reload the page to sync it.");
      });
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
      const payload = {
        ...profileDraft,
        specialization: profileDraft.specialization.trim(),
        skills: splitList(profileDraft.skills || ""),
        learningGoals: splitList(profileDraft.learningGoals || "").slice(0, 10),
        targetRole: profileDraft.targetRole.trim(),
      };
      const response = await fetch(`${API}/auth/education-profile`, {
        method: "PUT", headers: headers(), body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save your profile.");
      const nextProfile = { ...emptyProfile, ...(data.educationProfile || {}) };
      setProfile(nextProfile);
      setInterviewRole(nextProfile.targetRole || nextProfile.specialization || "");
      setProfileDraft({
        ...nextProfile,
        skills: nextProfile.skills.join(", "),
        learningGoals: nextProfile.learningGoals.join(", "),
      });
      setProfileOpen(false);
      setProfileMessage("Your learning profile has been saved.");
    } catch (saveError) {
      setProfileMessage(saveError.message);
    } finally {
      setProfileSaving(false);
    }
  }

  const activityBusy = quizBusy || interviewBusy;
  const activeMode = MODES.find((item) => item.id === mode) || MODES[4];

  return (
    <section className="df-student-assistant">
      <div className="df-assistant-heading">
        <div>
          <span className="df-assistant-eyebrow"><Sparkles size={14} /> YOUR LEARNING COMPANION</span>
          <h1>Student Assistant</h1>
          <p>A personal study and career companion that adapts to your field.</p>
        </div>
        <button className="df-assistant-new-chat" type="button" onClick={() => startNewChat(mode)} disabled={sending || conversationLoading || activityBusy}><Plus size={16} /> New conversation</button>
      </div>

      <div className="df-assistant-profile-strip">
        <div className="df-assistant-profile-icon"><GraduationCap size={19} /></div>
        <div className="df-assistant-profile-copy">
          <strong>{profileLoading ? "Loading student profile…" : profile.specialization || profile.stream || "Personalize your assistant"}</strong>
          <span>{profile.educationLevel} · {profile.stream}{profile.targetRole ? ` · Goal: ${profile.targetRole}` : ""}</span>
        </div>
        <button type="button" onClick={() => setProfileOpen((open) => !open)}>{profileOpen ? "Close" : "Edit profile"}</button>
      </div>

      {profileOpen && (
        <form className="df-assistant-profile-editor" onSubmit={saveProfile}>
          <label>Education level<select value={profileDraft.educationLevel} onChange={(event) => setProfileDraft((current) => ({ ...current, educationLevel: event.target.value }))}>{LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
          <label>Stream<select value={profileDraft.stream} onChange={(event) => setProfileDraft((current) => ({ ...current, stream: event.target.value }))}>{STREAMS.map((stream) => <option key={stream}>{stream}</option>)}</select></label>
          <label>Subject / specialization<input maxLength={120} value={profileDraft.specialization} onChange={(event) => setProfileDraft((current) => ({ ...current, specialization: event.target.value }))} placeholder="e.g. Psychology, Accounting, Biology" /></label>
          <label>Skills (comma separated)<input value={profileDraft.skills} onChange={(event) => setProfileDraft((current) => ({ ...current, skills: event.target.value }))} placeholder="e.g. Writing, Python, Research" /></label>
          <label>Learning goals (comma separated)<input value={profileDraft.learningGoals} onChange={(event) => setProfileDraft((current) => ({ ...current, learningGoals: event.target.value }))} placeholder="e.g. Prepare for finals, improve speaking" /></label>
          <label>Career / target role<input maxLength={120} value={profileDraft.targetRole} onChange={(event) => setProfileDraft((current) => ({ ...current, targetRole: event.target.value }))} placeholder="e.g. Product designer, Doctor, Advocate" /></label>
          <label>Learning preference<select value={profileDraft.preferredLearningStyle} onChange={(event) => setProfileDraft((current) => ({ ...current, preferredLearningStyle: event.target.value }))}><option value="balanced">Balanced</option><option value="step-by-step">Step by step</option><option value="examples-first">Examples first</option><option value="practice-first">Practice first</option></select></label>
          <div className="df-assistant-profile-actions"><button type="button" className="df-assistant-text-button" onClick={() => setProfileOpen(false)}>Cancel</button><button type="submit" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save profile"}</button></div>
        </form>
      )}
      {profileMessage && <p className="df-assistant-status" role="status">{profileMessage}</p>}

      <div className="df-assistant-mode-row" aria-label="Choose assistant mode">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={mode === id ? "active" : ""} onClick={() => startNewChat(id)} disabled={sending || conversationLoading || activityBusy}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="df-assistant-workspace">
        <aside className="df-assistant-tools">
          <div className="df-assistant-tools-title">SAVED CONVERSATIONS</div>
          <button type="button" className="df-assistant-tool" onClick={() => startNewChat(mode)} disabled={sending || conversationLoading || activityBusy}><span><Plus size={16} /></span><strong>Start new chat</strong></button>
          <div className="df-assistant-conversation-list">
            {conversations.map((item) => (
              <div key={item.id} className={`df-assistant-conversation-item ${conversationId === item.id ? "active" : ""}`}>
                <button
                  type="button"
                  className="df-assistant-conversation-open"
                  onClick={() => selectConversation(item.id)}
                  disabled={sending || conversationLoading || activityBusy}
                  aria-current={conversationId === item.id ? "page" : undefined}
                  title={item.title}
                >
                  <span className="df-assistant-conversation-title">{item.title}</span>
                  <small>{item.messageCount || 0} messages</small>
                </button>
                <button
                  type="button"
                  className="df-assistant-delete"
                  aria-label={`Delete conversation: ${item.title}`}
                  title="Delete conversation"
                  onClick={(event) => deleteConversation(event, item.id)}
                  disabled={sending || conversationLoading || activityBusy}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {!conversations.length && <p className="df-assistant-empty-history">Your saved chats will appear here.</p>}
          </div>
          <StudentAssistantVoice
            API={API}
            conversationId={conversationId}
            onTranscriptSaved={handleVoiceTranscriptSaved}
          />
        </aside>

        <div className="df-assistant-chat">
          <div className="df-assistant-chat-top">
            <div className="df-assistant-online"><span /> DAYFLOW AI · {activeMode.label.toUpperCase()}</div>
            <span>{activeMode.description}</span>
          </div>
          <div className="df-assistant-messages" ref={listRef} aria-live="polite">
            {conversationLoading ? <div className="df-assistant-welcome"><h2>Loading your learning space…</h2></div> : messages.length === 0 ? (
              <div className="df-assistant-welcome">
                <div className="df-assistant-welcome-mark"><Bot size={27} /></div>
                <span className="df-assistant-eyebrow">A BETTER WAY TO LEARN</span>
                <h2>{mode === "quiz" ? "Ready to test your knowledge?" : mode === "interview" ? "Let's practise your interview." : mode === "exam" ? "Let's prepare with a plan." : "What would you like to work on?"}</h2>
                <p>{activeMode.description} Tell the assistant your subject, goal or question to get started.</p>
              </div>
            ) : messages.map((message) => (
              <article key={message.id} className={`df-assistant-message ${message.role === "user" ? "is-user" : "is-assistant"}`}>
                <div className="df-assistant-message-avatar">{message.role === "user" ? <UserRound size={16} /> : <Bot size={16} />}</div>
                <div className="df-assistant-message-content"><span>{message.role === "user" ? "YOU" : "DAYFLOW AI"}</span><p>{message.text}</p></div>
              </article>
            ))}
            {sending && <div className="df-assistant-thinking"><span /><span /><span /> Thinking through your question…</div>}
          </div>
          {mode === "quiz" && (
            <section className="df-assistant-quiz" aria-label="Adaptive quiz">
              {!quiz && (
                <form className="df-assistant-quiz-start" onSubmit={createQuiz}>
                  <div><strong>Build a quiz around your subject</strong><span>Five questions · Your field and past results shape the difficulty.</span></div>
                  <input value={quizTopic} onChange={(event) => setQuizTopic(event.target.value)} maxLength={120} placeholder="Enter a topic, e.g. Cell biology or Business law" aria-label="Quiz topic" />
                  <button type="submit" disabled={!quizTopic.trim() || quizBusy}>{quizBusy ? "Creating…" : "Create quiz"}</button>
                </form>
              )}
              {quiz && !quizResult && (
                <div className="df-assistant-quiz-body">
                  <div className="df-assistant-quiz-heading"><div><strong>{quiz.topic}</strong><span>{quiz.difficulty} level · {quiz.questions.length} questions</span></div><button type="button" className="df-assistant-text-button" onClick={() => { setQuiz(null); setQuizAnswers({}); }} disabled={quizBusy}>New topic</button></div>
                  {quiz.questions.map((question, index) => (
                    <fieldset className="df-assistant-quiz-question" key={index}>
                      <legend>{index + 1}. {question.prompt}</legend>
                      {question.options.map((option, optionIndex) => (
                        <label key={optionIndex} className={quizAnswers[index] === optionIndex ? "selected" : ""}>
                          <input type="radio" name={`quiz-${quiz.id}-${index}`} checked={quizAnswers[index] === optionIndex} onChange={() => updateQuizAnswer(index, optionIndex)} />
                          <span>{option}</span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  <div className="df-assistant-quiz-footer"><span>{Object.keys(quizAnswers).length} of {quiz.questions.length} answered · Answers save automatically</span><button type="button" onClick={submitQuiz} disabled={quizBusy || Object.keys(quizAnswers).length !== quiz.questions.length}>{quizBusy ? "Checking…" : "Submit answers"}</button></div>
                </div>
              )}
              {quizResult && (
                <div className="df-assistant-quiz-result">
                  <div className="df-assistant-quiz-score"><Trophy size={22} /><strong>{quizResult.score}%</strong><span>{quizResult.correct} of {quizResult.total} correct</span></div>
                  <h3>Here's what to learn from this attempt</h3>
                  {quizResult.review.map((item, index) => (
                    <article key={index} className={item.isCorrect ? "correct" : "incorrect"}>
                      <strong>{index + 1}. {item.prompt}</strong>
                      <span>{item.isCorrect ? "Correct" : `Your answer: ${item.options[item.selectedOption]} · Correct: ${item.options[item.correctAnswer]}`}</span>
                      <p>{item.explanation}</p>
                    </article>
                  ))}
                  <button type="button" onClick={() => { setQuiz(null); setQuizResult(null); setQuizAnswers({}); }} disabled={quizBusy}><RotateCcw size={15} /> Try another quiz</button>
                </div>
              )}
              {learningProgress && (
                <div className="df-assistant-progress"><strong>Learning progress</strong><span>{learningProgress.completedQuizzes} completed quizzes</span><span>{learningProgress.averageScore === null ? "No scores yet" : `Average score: ${learningProgress.averageScore}%`}</span>
                  {learningProgress.weakAreas?.length > 0 && <span>Focus: {learningProgress.weakAreas.map((item) => item.topic).join(", ")}</span>}
                  {learningProgress.inProgressAttempts?.length > 0 && <div className="df-assistant-quiz-history"><strong>Continue a quiz</strong>{learningProgress.inProgressAttempts.map((item) => <button type="button" key={item._id} onClick={() => resumeQuiz(item._id)} disabled={quizBusy}><span>{item.topic}<small>{item.difficulty} · Started {new Date(item.createdAt).toLocaleDateString()}</small></span><b>Continue</b></button>)}</div>}
                  {learningProgress.recentAttempts?.length > 0 && <div className="df-assistant-quiz-history"><strong>Recent attempts</strong>{learningProgress.recentAttempts.slice(0, 5).map((item) => <button type="button" key={item._id} onClick={() => openQuizReview(item._id)} disabled={quizBusy}><span>{item.topic}<small>{item.difficulty} · {new Date(item.createdAt).toLocaleDateString()}</small></span><b>{item.score}%</b></button>)}</div>}
                </div>
              )}
            </section>
          )}
          {mode === "interview" && (
            <section className="df-assistant-interview" aria-label="Mock interview">
              {!interview && (
                <form className="df-assistant-interview-start" onSubmit={createInterview}>
                  <div><strong>Practise a real interview</strong><span>Five role-specific questions · Follow-up questions · Personal feedback</span></div>
                  <label>Target role or discipline<input value={interviewRole} onChange={(event) => setInterviewRole(event.target.value)} maxLength={120} placeholder="e.g. Product designer, Teacher, Advocate, Data analyst" /></label>
                  <button type="submit" disabled={!interviewRole.trim() || interviewBusy}>{interviewBusy ? "Preparing…" : "Start mock interview"}</button>
                </form>
              )}
              {interview && (
                <div className="df-assistant-interview-body">
                  <div className="df-assistant-interview-heading"><div><strong>{interview.role}</strong><span>{interview.stream} · {interview.answeredCount || 0} answers evaluated</span></div><div className="df-assistant-interview-heading-actions"><span className={`df-assistant-interview-state ${interview.status}`}>{interview.status === "completed" ? "Completed" : "In progress"}</span><button type="button" className="df-assistant-interview-new" onClick={() => { interviewAnswerRequestIdRef.current = ""; setInterview(null); setInterviewFeedback([]); setInterviewSummary(null); setInterviewAnswer(""); }} disabled={interviewBusy}>New interview</button></div></div>
                  {interview.currentQuestion && (
                    <form className="df-assistant-interview-question" onSubmit={submitInterviewAnswer}>
                      <span>QUESTION {(interview.answeredCount || 0) + 1} · {interview.currentQuestion.competency}</span>
                      <h3>{interview.currentQuestion.question}</h3>
                      <textarea value={interviewAnswer} onChange={(event) => { interviewAnswerRequestIdRef.current = ""; setInterviewAnswer(event.target.value); }} maxLength={3000} rows={5} placeholder="Structure your answer and include a relevant example…" aria-label="Your mock interview answer" />
                      <button type="submit" disabled={!interviewAnswer.trim() || interviewBusy}>{interviewBusy ? "Evaluating…" : "Submit answer"}</button>
                    </form>
                  )}
                  {interviewFeedback.length > 0 && (
                    <div className="df-assistant-interview-feedback">
                      {interviewFeedback.map((item, index) => (
                        <article key={index}>
                          <div><strong>Answer {index + 1} feedback</strong><span>{item.score}/100</span></div>
                          <p>{item.feedback}</p>
                          {item.strengths?.length > 0 && <section><b>What worked</b><ul>{item.strengths.map((point, pointIndex) => <li key={pointIndex}>{point}</li>)}</ul></section>}
                          {item.improvements?.length > 0 && <section><b>Improve next time</b><ul>{item.improvements.map((point, pointIndex) => <li key={pointIndex}>{point}</li>)}</ul></section>}
                          <div className="df-assistant-interview-rubric"><span>Clarity {item.clarity}/5</span><span>Structure {item.structure}/5</span><span>Knowledge {item.domainKnowledge}/5</span><span>Communication {item.communication}/5</span></div>
                        </article>
                      ))}
                    </div>
                  )}
                  {interviewSummary && (
                    <div className="df-assistant-interview-summary"><Trophy size={22} /><div><strong>Interview complete · {interviewSummary.overallScore}/100</strong><span>{interviewSummary.answeredCount} answers reviewed. Your feedback is saved to your account.</span></div></div>
                  )}
                </div>
              )}
              {interviewProgress && (
                <div className="df-assistant-interview-progress">
                  <span>{interviewProgress.completedInterviews} completed</span>
                  <span>{interviewProgress.averageScore === null ? "No interview scores yet" : `Average: ${interviewProgress.averageScore}/100`}</span>
                  {interviewProgress.focusAreas?.length > 0 && <span>Practise: {interviewProgress.focusAreas.map((item) => item.dimension === "domainKnowledge" ? "domain knowledge" : item.dimension).join(", ")}</span>}
                </div>
              )}
              {interviewHistory.length > 0 && (
                <div className="df-assistant-interview-history"><strong>Saved mock interviews</strong>
                  {interviewHistory.slice(0, 5).map((item) => (
                    <button key={item.id} type="button" onClick={() => resumeInterview(item.id)} disabled={interviewBusy}>
                      <span>{item.role}<small>{item.answeredCount}/{item.questionCount} questions · {item.status}</small></span>
                      <b>{item.overallScore === null ? "Resume" : `${item.overallScore}/100`}</b>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {error && <p className="df-assistant-error" role="alert">{error}</p>}
          <form className="df-assistant-composer" onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
            <textarea ref={inputRef} disabled={conversationLoading || !conversationId} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} rows={1} maxLength={2000} placeholder="Ask about your studies, skills or career…" aria-label="Message the Student Assistant" />
            <span className="df-assistant-composer-hint">Enter to send · Shift + Enter for a new line</span>
            <button type="submit" disabled={!draft.trim() || sending || conversationLoading || !conversationId} aria-label="Send message"><ArrowUp size={19} /></button>
          </form>
          <p className="df-assistant-privacy-note">Conversations are saved to your Dayflow account. AI responses can make mistakes—verify important academic information.</p>
        </div>
      </div>
    </section>
  );
}

export default StudentAssistant;
