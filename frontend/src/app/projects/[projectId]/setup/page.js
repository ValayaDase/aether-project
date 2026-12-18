"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Icon from "../../../../components/Icon";
import { apiRequest, clearToken, getToken } from "../../../../lib/api";

const categories = ["Functional Requirements", "Non-Functional Requirements", "Security Requirements", "Performance Requirements", "Scalability Requirements", "Reliability and Availability Requirements", "Usability and Accessibility Requirements", "Compatibility Requirements", "Data and Privacy Requirements", "Compliance Requirements", "Integration Requirements", "Business Requirements"];
const blankManual = { description: "", requirementType: "Functional", primaryCategory: "Functional Requirements", priority: "Unknown", tags: [] };

export default function ProjectSetupPage() {
  const { projectId } = useParams();
  const router = useRouter();
  const [project, setProject] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [requirements, setRequirements] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [manual, setManual] = useState(blankManual);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, d, r] = await Promise.all([apiRequest(`/projects/${projectId}`), apiRequest(`/projects/${projectId}/documents`), apiRequest(`/projects/${projectId}/requirements`)]);
    setProject(p.data); setDocuments(d.data); setRequirements(r.data);
    if (p.data.status === "active") router.replace(`/projects/${projectId}`);
  }, [projectId, router]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    const frame = window.requestAnimationFrame(() => load().catch((e) => { setError(e.message); if (/token|authentication/i.test(e.message)) { clearToken(); router.replace("/login"); } }).finally(() => setLoading(false)));
    return () => window.cancelAnimationFrame(frame);
  }, [load, router]);

  async function run(action, success) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); if (success) setMessage(success); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function upload(event) {
    event.preventDefault(); if (!file) return;
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(); form.append("file", file);
    try {
      const result = await apiRequest(`/projects/${projectId}/documents`, { method: "POST", body: form });
      setFile(null); event.currentTarget.reset();
      try {
        const indexed = await apiRequest(`/projects/${projectId}/documents/${result.data._id}/index`, { method: "POST" });
        setMessage(`Uploaded and indexed (${indexed.data.totalChunks} sections).`);
      } catch (indexError) { setMessage(`Uploaded. Search indexing needs attention: ${indexError.message}`); }
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function extract() {
    if (!selectedIds.length) return;
    await run(async () => {
      const result = await apiRequest(`/projects/${projectId}/requirements/extract`, { method: "POST", body: JSON.stringify({ documentIds: selectedIds }) });
      setMessage(`${result.data.requirements.length} requirements added for your review.`); setSelectedIds([]);
    });
  }

  async function saveEdit(id) {
    await run(async () => { await apiRequest(`/projects/${projectId}/requirements/${id}`, { method: "PATCH", body: JSON.stringify({ description: editText }) }); setEditingId(null); }, "Requirement updated.");
  }

  async function addManual(event) {
    event.preventDefault();
    await run(async () => { await apiRequest(`/projects/${projectId}/requirements/manual`, { method: "POST", body: JSON.stringify(manual) }); setManual(blankManual); }, "Manual requirement added for review.");
  }

  async function getQuestions() {
    setBusy(true); setError(""); setMessage("");
    try { const result = await apiRequest(`/projects/${projectId}/requirements/clarify`, { method: "POST" }); setQuestions(result.data); setAnswers(Object.fromEntries(result.data.map((item) => [item.question, ""]))); setStep(3); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function finish() {
    setBusy(true); setError("");
    try {
      const clarifications = questions.map(({ question }) => ({ question, answer: (answers[question] || "").trim() })).filter((item) => item.answer);
      await apiRequest(`/projects/${projectId}/complete-setup`, { method: "POST", body: JSON.stringify({ clarifications }) });
      router.push(`/projects/${projectId}`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="page-center"><div className="loading-card"><span className="loading-dot" />Loading project setup…</div></main>;
  return <main className="wizard-shell"><header className="topbar"><Link className="brand" href="/dashboard"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link><Link className="topbar-link" href="/dashboard">Save and exit</Link><span /></header><section className="wizard-content wizard-wide"><Link className="back-link" href="/dashboard">← Dashboard</Link><div className="wizard-progress"><span className={step >= 1 ? "current" : ""}>01</span><i /><span className={step >= 2 ? "current" : ""}>02</span><i /><span className={step >= 3 ? "current" : ""}>03</span></div><p className="eyebrow">PROJECT SETUP · {project?.name}</p><h1>{["", "Add source documents", "Review requirements", "Project context"][step]}</h1><p className="wizard-intro">{step === 1 ? "Upload your PRD, SRS, or technical documents. Aether keeps each requirement linked to its source." : step === 2 ? "Review and edit extracted requirements, or add your own. AI suggestions stay pending until you review them." : "A few optional questions may help fill gaps left by the source documents."}</p>
    {step === 1 && <><form className="upload-drop wizard-upload" onSubmit={upload}><label className="feature-icon"><Icon name="upload" /></label><h2>Choose a project document</h2><p>PDF, DOCX, TXT, or Markdown</p><input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] || null)} required /><button className="button-teal" disabled={!file || busy}>{busy ? "Uploading…" : "Upload document"}</button></form><div className="wizard-doc-list">{documents.map((doc) => <label className="document-row" key={doc._id}><input type="checkbox" checked={selectedIds.includes(doc._id)} onChange={() => setSelectedIds((s) => s.includes(doc._id) ? s.filter((id) => id !== doc._id) : [...s, doc._id])} /><span className="feature-icon"><Icon name="doc" /></span><span className="document-row-copy"><strong>{doc.originalName}</strong><small>{doc.fileType.toUpperCase()} · {doc.activeChunkGeneration ? "Search indexed" : "Uploaded"}</small></span><Icon name="check" size={16} /></label>)}</div><div className="wizard-footer"><span>{documents.length} document{documents.length === 1 ? "" : "s"} added</span><button className="button-teal" disabled={!selectedIds.length || busy} onClick={() => { setStep(2); void extract(); }}>Extract selected requirements <Icon name="arrow" size={16} /></button></div><button className="text-link wizard-skip" onClick={() => setStep(2)}>Continue without extracting yet <Icon name="arrow" size={14} /></button></>}
    {step === 2 && <><div className="requirement-list setup-requirements">{requirements.map((item) => <article className="requirement-card" key={item._id}><div className="requirement-heading"><span className="requirement-id">{item.requirementId}</span><span className="status-pill">{item.status.replaceAll("_", " ")}</span></div>{editingId === item._id ? <><textarea className="requirement-edit" value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} /><div className="review-actions"><button className="button-teal" disabled={busy} onClick={() => saveEdit(item._id)}>Save edit</button><button className="button-secondary" onClick={() => setEditingId(null)}>Cancel</button></div></> : <><h3>{item.description}</h3><div className="requirement-meta"><span className="meta-tag">{item.primaryCategory}</span><span className="meta-tag">{item.priority}</span><span className="meta-tag">{item.source.documentName}{item.source.page ? ` · p. ${item.source.page}` : ""}</span></div><details><summary>Supporting source text</summary><blockquote>{item.supportingText}</blockquote></details><button className="text-link" onClick={() => { setEditingId(item._id); setEditText(item.description); }}><Icon name="edit" size={15} /> Edit requirement</button></>}</article>)}</div><form className="manual-form" onSubmit={addManual}><h3><Icon name="plus" size={17} /> Add a requirement manually</h3><label>Description<textarea value={manual.description} onChange={(e) => setManual({ ...manual, description: e.target.value })} maxLength={2000} rows={3} required placeholder="Describe one requirement" /></label><div className="manual-fields"><label>Category<select value={manual.primaryCategory} onChange={(e) => setManual({ ...manual, primaryCategory: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label><label>Priority<select value={manual.priority} onChange={(e) => setManual({ ...manual, priority: e.target.value })}>{["Unknown", "Critical", "High", "Medium", "Low"].map((p) => <option key={p}>{p}</option>)}</select></label></div><button className="button-secondary" disabled={busy}>Add requirement</button></form><div className="wizard-footer"><button className="button-secondary" onClick={() => setStep(1)}>Back</button><button className="button-teal" disabled={busy} onClick={getQuestions}>Continue to project questions <Icon name="arrow" size={16} /></button></div></>}
    {step === 3 && <div className="clarification-card">{questions.length ? <>{questions.map(({ question, rationale }) => <label key={question}>{question}{rationale && <small className="clarification-rationale">{rationale}</small>}<textarea rows={3} value={answers[question] || ""} onChange={(e) => setAnswers({ ...answers, [question]: e.target.value })} placeholder="Your answer (optional)" /></label>)}<p className="file-hint">Leave any answer blank if you do not have that information yet.</p></> : <div className="empty-state"><span className="feature-icon"><Icon name="check" /></span><h3>No extra details needed</h3><p>Your documents and project description provide a useful starting point.</p></div>}<div className="wizard-footer"><button className="button-secondary" onClick={() => setStep(2)}>Back to requirements</button><button className="button-teal" disabled={busy} onClick={finish}>{busy ? "Finishing…" : "Finish and open project"}<Icon name="arrow" size={16} /></button></div></div>}
    {message && <p className="status-message" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}</section></main>;
}
