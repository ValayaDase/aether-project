"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
      const result = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      saveToken(result.data.token);
      router.push("/dashboard");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-center">
      <section className="card auth-card">
        <p className="eyebrow">AETHER</p>
        <h1>Sign in</h1>
        <p className="muted">Use your account to open your projects.</p>
        <form onSubmit={handleSubmit} className="form-stack">
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="muted small-text">New to Aether? <Link href="/register">Create an account</Link></p>
      </section>
    </main>
  );
}
