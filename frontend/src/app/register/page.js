"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Icon from "../../components/Icon";
import { apiRequest, saveToken } from "../../lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await apiRequest("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password }) });
      saveToken(result.data.token);
      router.push("/dashboard");
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }

  return (
    <main className="auth-shell">
      <section className="auth-visual">
        <Link className="brand" href="/"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link>
        <div className="auth-message"><p className="eyebrow eyebrow-light">MAKE SPACE FOR GOOD WORK</p><h1>Start with a little more clarity.</h1><p>Create a workspace for your project, add the source documents, and explore the requirements together.</p><div className="auth-mini-card"><Icon name="spark" size={20} /><span>Simple project tools. Thoughtful AI assistance.</span></div></div>
        <p className="auth-footer">AETHER · PROJECT WORKSPACE</p>
      </section>
      <section className="auth-form-side">
        <div className="auth-card"><p className="eyebrow">GET STARTED</p><h2>Create your account</h2><p>Set up your Aether workspace in a moment.</p>
          <form onSubmit={handleSubmit} className="form-stack">
            <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" placeholder="Your name" /></label>
            <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" placeholder="you@example.com" /></label>
            <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="button-teal" disabled={loading}>{loading ? "Creating account…" : "Create account"}<Icon name="arrow" size={16} /></button>
          </form>
          <p className="auth-switch">Already have an account? <Link href="/login">Sign in</Link></p>
        </div>
      </section>
    </main>
  );
}
