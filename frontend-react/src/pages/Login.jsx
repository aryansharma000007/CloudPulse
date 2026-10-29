
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      await apiRequest("/api/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });

      navigate("/dashboard");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <Link to="/login" className="brand">☁ CloudPulse</Link>
        <p className="eyebrow">YOUR CLOUD. IN SYNC.</p>
        <h1>One secure space.<br />
          <span>Infinite possibilities.</span>
        </h1>
        <p className="muted">
          Manage your files, monitor resources, and explore your
          workspace through one unified experience.
        </p>
        <div className="feature-card">
          <span>◈</span>
          <div>
            <strong>One connected workspace</strong>
            <p>Files, monitoring, analytics and alerts.</p>
          </div>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-icon">♧</div>
        <h2>Welcome back.</h2>
        <p className="muted">Sign in to your CloudPulse workspace.</p>

        <p className="auth-switch">
          New to CloudPulse? <Link to="/register">Create an account</Link>
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="login-password">Password</label>
          <div className="password-field">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="button" className="show-password"
              onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? "HIDE" : "SHOW"}
            </button>
          </div>

          {message && <p className="form-message error" role="alert">{message}</p>}

          <button className="primary-button" disabled={loading}>
            {loading ? "Signing in..." : "Sign in to CloudPulse →"}
          </button>
        </form>

        <p className="auth-foot">Secure workspace access · CloudPulse</p>
      </section>
    </main>
  );
}
