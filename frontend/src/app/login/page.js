"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Icon from "../../components/Icon";
import { apiRequest, saveToken } from "../../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      saveToken(result.data.token);
      router.push("/dashboard");
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }

  return (
    <main className="auth-shell">
      <section className="auth-visual">
        <Link className="brand" href="/"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link>
        <div className="auth-message"><p className="eyebrow eyebrow-light">A CLEARER START</p><h1>Your project, with room to think.</h1><p>Bring your project files together and turn them into a foundation your team can review and build on.</p><div className="auth-mini-card"><Icon name="shield" size={20} /><span>Private project spaces, with people in control.</span></div></div>
        <p className="auth-footer">AETHER · PROJECT WORKSPACE</p>
      </section>
      <section className="auth-form-side">
        <div className="auth-card"><p className="eyebrow">WELCOME BACK</p><h2>Sign in to Aether</h2><p>Open your workspace and keep moving.</p>
          <form onSubmit={handleSubmit} className="form-stack">
            <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" placeholder="you@example.com" /></label>
            <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" placeholder="Enter your password" /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="button-teal" disabled={loading}>{loading ? "Signing in…" : "Sign in"}<Icon name="arrow" size={16} /></button>
          </form>
          <p className="auth-switch">New to Aether? <Link href="/register">Create an account</Link></p>
        </div>
      </section>
    </main>
  );
}
