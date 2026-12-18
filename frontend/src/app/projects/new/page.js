"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "../../../components/Icon";
import { apiRequest, clearToken, getToken } from "../../../lib/api";

export default function NewProjectPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!getToken()) router.replace("/login"); }, [router]);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest("/projects", { method: "POST", body: JSON.stringify({ name, description, status: "draft" }) });
      router.push(`/projects/${result.data.project._id}/setup`);
    } catch (requestError) {
      setError(requestError.message);
      if (/token|authentication/i.test(requestError.message)) { clearToken(); router.replace("/login"); }
    } finally { setSaving(false); }
  }

  return <main className="wizard-shell"><header className="topbar"><Link className="brand" href="/dashboard"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link><Link className="topbar-link" href="/dashboard">Back to dashboard</Link><span /></header><section className="wizard-content"><Link className="back-link" href="/dashboard">← Dashboard</Link><div className="wizard-progress"><span className="current">01</span><i /><span>02</span><i /><span>03</span></div><p className="eyebrow">NEW PROJECT · STEP 1 OF 3</p><h1>Name your project</h1><p className="wizard-intro">Start with a name and a short description. You can update these later.</p><form className="wizard-form" onSubmit={submit}><label>Project name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="For example, Customer Portal" maxLength={100} required /></label><label>What are you building? <span className="muted">Optional</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A short overview helps Aether ask more relevant follow-up questions." maxLength={1000} rows={4} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button-teal" disabled={saving}>{saving ? "Creating…" : "Continue to documents"}<Icon name="arrow" size={16} /></button></form></section></main>;
}
