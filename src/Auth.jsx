
import { useState } from "react";
import {
  Leaf,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Clock3,
  Target,
  CalendarDays
} from "lucide-react";

const API_URL = `${(import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api").replace(/\\/+$/, "")}/auth`;

function Auth({ onAuthSuccess }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (mode === "register" && !name.trim()) {
      setError("Please enter your name.");
      return;
    }

    if (!email.trim() || !password) {
      setError("Please fill in all required fields.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/${mode === "login" ? "login" : "register"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Authentication failed.");
      }

      if (!data.token || !data.user) {
        throw new Error("The server returned an invalid response.");
      }

      onAuthSuccess(data);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to Dayflow server. Please try again."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setPassword("");
  }

  return (
    <div className="auth-page auth-modern">
      <div className="auth-layout">

        {/* LEFT VISUAL PANEL */}
        <section className="auth-visual">
          <div className="auth-visual-glow" />
          <div className="auth-visual-orbit" />

          <div className="auth-visual-brand">
            <div className="auth-brand-mark">
              <Leaf size={23} />
            </div>
            <span>dayflow<span className="brand-dot">.</span></span>
          </div>

          <div className="auth-visual-content">
            <div className="auth-visual-badge">
              <Sparkles size={14} />
              YOUR SPACE TO GROW
            </div>

            <h1>
              Make room
              <br />
              for what <span>matters.</span>
            </h1>

            <p>
              A calmer way to organize your tasks, build
              meaningful routines and make every day count.
            </p>

            <div className="auth-floating-card auth-floating-one">
              <div className="auth-floating-icon">
                <Target size={19} />
              </div>
              <div>
                <strong>Daily progress</strong>
                <span>Small steps. Big changes.</span>
              </div>
              <CheckCircle2 className="auth-floating-check" size={19} />
            </div>

            <div className="auth-floating-card auth-floating-two">
              <div className="auth-floating-icon sage">
                <Clock3 size={19} />
              </div>
              <div>
                <strong>Own your time</strong>
                <span>Make today meaningful.</span>
              </div>
            </div>

            <div className="auth-visual-bottom">
              <CalendarDays size={15} />
              <span>PLAN WITH PURPOSE. LIVE WITH INTENTION.</span>
            </div>
          </div>
        </section>

        {/* RIGHT LOGIN PANEL */}
        <section className="auth-form-panel">
          <div className="auth-form-inner">

            <div className="auth-mobile-brand">
              <div className="auth-brand-mark">
                <Leaf size={21} />
              </div>
              <span>dayflow<span className="brand-dot">.</span></span>
            </div>

            <div className="auth-heading">
              <div className="auth-eyebrow">
                {mode === "login" ? "WELCOME BACK" : "A FRESH BEGINNING"}
              </div>

              <h2>
                {mode === "login"
                  ? "Good to see you."
                  : "Let's get started."}
              </h2>

              <p>
                {mode === "login"
                  ? "Your next productive day starts here."
                  : "Create your account and build better days."}
              </p>
            </div>

            <div className="auth-tabs">
              <button
                type="button"
                className={mode === "login" ? "selected" : ""}
                onClick={() => changeMode("login")}
              >
                Sign in
              </button>

              <button
                type="button"
                className={mode === "register" ? "selected" : ""}
                onClick={() => changeMode("register")}
              >
                Create account
              </button>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              {mode === "register" && (
                <div className="auth-field">
                  <label htmlFor="auth-name">Full name</label>
                  <input
                    id="auth-name"
                    type="text"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              )}

              <div className="auth-field">
                <label htmlFor="auth-email">Email address</label>
                <input
                  id="auth-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="auth-password">Password</label>

                <div className="auth-password-wrapper">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={
                      mode === "login"
                        ? "current-password"
                        : "new-password"
                    }
                    required
                    minLength={8}
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword
                      ? <EyeOff size={18} />
                      : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="auth-error" role="alert">
                  {error}
                </div>
              )}

              <button
                className="auth-submit"
                type="submit"
                disabled={loading}
              >
                {loading
                  ? "Please wait..."
                  : mode === "login"
                    ? "Sign in to Dayflow"
                    : "Create my account"}

                {!loading && <ArrowRight size={17} />}
              </button>
            </form>

            <p className="auth-switch">
              {mode === "login"
                ? "New to Dayflow?"
                : "Already have an account?"}

              <button
                type="button"
                onClick={() =>
                  changeMode(mode === "login" ? "register" : "login")
                }
              >
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>

            <div className="auth-form-footer">
              Made for better days, one step at a time.
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

export default Auth;
