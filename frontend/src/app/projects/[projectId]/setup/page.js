"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const [activity, setActivity] = useState("");
  const [indexing, setIndexing] = useState(0);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [ollama, setOllama] = useState({ status: "checking", model: "" });
  const [retryIds, setRetryIds] = useState([]);
  const questionsRequest = useRef(null);
  const fileInput = useRef(null);

  const refreshOllama = useCallback(async () => {
    setOllama((current) => ({ ...current, status: "checking" }));
    try {
      const result = await apiRequest("/health/ollama");
      setOllama(result.data);
      return result.data;
    } catch {
      const status = { status: "unavailable", model: "Configured model" };
      setOllama(status);
      return status;
    }
  }, []);

  const load = useCallback(async () => {
    const [p, d, r] = await Promise.all([apiRequest(`/projects/${projectId}`), apiRequest(`/projects/${projectId}/documents`), apiRequest(`/projects/${projectId}/requirements`)]);
    setProject(p.data); setDocuments(d.data); setRequirements(r.data);
    if (p.data.status === "active") router.replace(`/projects/${projectId}`);
  }, [projectId, router]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    const frame = window.requestAnimationFrame(() => {
      void refreshOllama();
      load().catch((e) => { setError(e.message); if (/token|authentication/i.test(e.message)) { clearToken(); router.replace("/login"); } }).finally(() => setLoading(false));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load, refreshOllama, router]);

  async function run(action, success) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); if (success) setMessage(success); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function upload(event) {
    event.preventDefault(); if (!file) return;
    setBusy(true); setActivity("Uploading document…"); setError(""); setMessage("");
    try {
      await saveSelectedFile(file);
    } catch (e) {
      setError(uploadError(e));
    } finally { setBusy(false); setActivity(""); }
  }

  function uploadError(error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return "Upload timed out. Refresh the document list before retrying; the server may have saved the file.";
    }
    if (error instanceof TypeError) return "Cannot reach the backend. Check that it is running on port 5000, then retry.";
    return error.message;
  }

  async function saveSelectedFile(selectedFile) {
    const form = new FormData(); form.append("file", selectedFile);
    const result = await apiRequest(`/projects/${projectId}/documents`, {
      method: "POST", body: form, signal: AbortSignal.timeout(60000)
    });
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setDocuments((current) => [result.data, ...current.filter((doc) => doc._id !== result.data._id)]);
    setMessage("Document uploaded. Search indexing is running in the background.");
    setIndexing((count) => count + 1);
    void indexInBackground(result.data._id);
    return result.data._id;
  }

  async function indexInBackground(documentId) {
    try {
      const indexed = await apiRequest(`/projects/${projectId}/documents/${documentId}/index`, { method: "POST" });
      setMessage(`Search indexing complete (${indexed.data.totalChunks} sections).`);
      await load();
    } catch (e) {
      setMessage(`Document saved. Search indexing failed: ${e.message}`);
    } finally {
      setIndexing((count) => Math.max(0, count - 1));
    }
  }

  async function refreshDocuments() {
    setError("");
    try {
      const result = await apiRequest(`/projects/${projectId}/documents`, { signal: AbortSignal.timeout(15000) });
      setDocuments(result.data);
    } catch {
      setError("Could not refresh documents. Check that the backend is running and try again.");
    }
  }

  async function extract(ids) {
    if (!ids.length) return;
    setBusy(true); setError(""); setMessage(""); setRetryIds([]);
    setActivity("Extracting requirements. This may take a few minutes.");
    try {
      const result = await apiRequest(`/projects/${projectId}/requirements/extract`, { method: "POST", body: JSON.stringify({ documentIds: ids }) });
      setRequirements((current) => [
        ...result.data.requirements,
        ...current.filter((item) => !result.data.requirements.some((added) => added.requirementId === item.requirementId && added.extractionId === item.extractionId))
      ]);
      setMessage(`${result.data.requirements.length} requirements added for your review.`); setSelectedIds([]);
    } catch (e) {
      setError(e.message); setRetryIds(ids);
    } finally { setBusy(false); setActivity(""); }
  }

  async function startExtraction() {
    if (!file && !documents.length) {
      setError("Choose a file to extract.");
      fileInput.current?.click();
      return;
    }
    if (!file && !selectedIds.length && documents.length > 1) {
      setError("Select a document using its checkbox before extracting.");
      document.getElementById("first-document-checkbox")?.focus();
      return;
    }
    if (selectedIds.length + (file ? 1 : 0) > 10) {
      setError("Select up to 10 documents per extraction.");
      return;
    }
    setError(""); setMessage(""); setBusy(true);
    try {
      const modelStatus = await refreshOllama();
      if (modelStatus.status !== "ready") {
        setError(modelStatus.status === "model_missing"
          ? "Ollama is running, but its configured model is missing."
          : "Ollama is unavailable. Start Ollama and retry.");
        return;
      }
      const ids = [...selectedIds];
      if (!file && !ids.length && documents.length === 1) ids.push(documents[0]._id);
      if (file) {
        setActivity("Uploading document…");
        ids.push(await saveSelectedFile(file));
      }
      setStep(2);
      await extract(ids);
    } catch (e) {
      setError(uploadError(e));
    } finally { setBusy(false); setActivity(""); }
  }

  async function saveEdit(id) {
    await run(async () => { await apiRequest(`/projects/${projectId}/requirements/${id}`, { method: "PATCH", body: JSON.stringify({ description: editText }) }); setEditingId(null); }, "Requirement updated.");
  }

  async function addManual(event) {
    event.preventDefault();
    await run(async () => { await apiRequest(`/projects/${projectId}/requirements/manual`, { method: "POST", body: JSON.stringify(manual) }); setManual(blankManual); }, "Manual requirement added for review.");
  }

  async function getQuestions() {
    const controller = new AbortController();
    questionsRequest.current = controller;
    setQuestionLoading(true);
    setBusy(true); setActivity("Preparing optional project questions…"); setError(""); setMessage("");
    try {
      const result = await apiRequest(`/projects/${projectId}/requirements/clarify`, { method: "POST", signal: controller.signal });
      setQuestions(result.data); setAnswers((current) => Object.fromEntries(result.data.map((item) => [item.question, current[item.question] || ""]))); setStep(3);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (questionsRequest.current === controller) {
        questionsRequest.current = null; setQuestionLoading(false); setBusy(false); setActivity("");
      }
    }
  }

  function skipQuestions() {
    questionsRequest.current?.abort();
    questionsRequest.current = null;
    setQuestionLoading(false); setBusy(false); setActivity(""); setError(""); setQuestions([]); setAnswers({}); setStep(3);
  }

  async function finish() {
    setBusy(true); setError("");
    try {
      const clarifications = questions.map(({ key, question }) => ({ key, question, answer: (answers[question] || "").trim() })).filter((item) => item.answer);
      await apiRequest(`/projects/${projectId}/complete-setup`, { method: "POST", body: JSON.stringify({ clarifications }) });
      router.push(`/projects/${projectId}`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="page-center"><div className="loading-card"><span className="loading-dot" />Loading project setup…</div></main>;
  return <main className="wizard-shell"><header className="topbar"><Link className="brand" href="/dashboard"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link><Link className="topbar-link" href="/dashboard">Save and exit</Link><span /></header><section className="wizard-content wizard-wide"><Link className="back-link" href="/dashboard">← Dashboard</Link><div className="wizard-progress"><span className={step >= 1 ? "current" : ""}>01</span><i /><span className={step >= 2 ? "current" : ""}>02</span><i /><span className={step >= 3 ? "current" : ""}>03</span></div><p className="eyebrow">PROJECT SETUP · {project?.name}</p><h1>{["", "Add source documents", "Review requirements", "Project context"][step]}</h1><p className="wizard-intro">{step === 1 ? "Upload your PRD, SRS, or technical documents. Aether keeps each requirement linked to its source." : step === 2 ? "Review and edit extracted requirements, or add your own. AI suggestions stay pending until you review them." : "A few optional questions may help fill gaps left by the source documents."}</p>
    <div className={"ollama-status ollama-" + ollama.status} role="status">
      <span>{ollama.status === "checking" ? "Checking local AI…" :
        ollama.status === "ready" ? "Local AI ready" :
        ollama.status === "model_missing" ? "Ollama model missing" : "Local AI unavailable"}</span>
      {ollama.model && <small>{ollama.model}</small>}
      <button type="button" className="text-link" disabled={ollama.status === "checking"} onClick={() => void refreshOllama()}>
        {ollama.status === "checking" ? "Checking…" : "Check"}
      </button>
    </div>
    {activity && <p className="status-message" role="status">{activity}</p>}
    {indexing > 0 && <p className="status-message" role="status">Search indexing is running. You can continue reviewing.</p>}
    {message && <p className="status-message" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {retryIds.length > 0 && <button type="button" className="button-secondary" disabled={busy}
      onClick={() => { void extract(retryIds); }}>Retry extraction</button>}
    {step === 1 && <><form className="upload-drop wizard-upload" onSubmit={upload}><label className="feature-icon"><Icon name="upload" /></label><h2>Choose a project document</h2><p>PDF, DOCX, TXT, or Markdown</p><input ref={fileInput} aria-label="Choose a project document" type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] || null)} required /><button className="button-teal" type={file ? "submit" : "button"} disabled={busy} onClick={() => { if (!file) fileInput.current?.click(); }}>{busy ? "Uploading…" : "Upload document"}</button>{<p className="file-hint">{file ? `Selected: ${file.name}` : "Click Upload document to choose a file."}</p>}</form>{documents.length > 0 && <div className="wizard-doc-list">{documents.map((doc, index) => <label className="document-row" key={doc._id}><input id={index === 0 ? "first-document-checkbox" : undefined} type="checkbox" checked={selectedIds.includes(doc._id)} onChange={() => setSelectedIds((s) => s.includes(doc._id) ? s.filter((id) => id !== doc._id) : [...s, doc._id])} /><span className="feature-icon"><Icon name="doc" /></span><span className="document-row-copy"><strong>{doc.originalName}</strong><small>{doc.fileType.toUpperCase()} · {doc.activeChunkGeneration ? "Search indexed" : "Uploaded"}</small></span><Icon name="check" size={16} /></label>)}</div>}<button type="button" className="text-link wizard-skip" onClick={refreshDocuments}>Refresh document list</button><div className="wizard-footer"><span>{documents.length} document{documents.length === 1 ? "" : "s"} added</span><button className="button-teal" disabled={busy} onClick={startExtraction}>Extract selected requirements <Icon name="arrow" size={16} /></button></div><button type="button" className="text-link wizard-skip" onClick={() => setStep(2)}>Continue without extracting yet <Icon name="arrow" size={14} /></button></>}
    {step === 2 && <><div className="requirement-list setup-requirements">{requirements.map((item) => <article className="requirement-card" key={item._id}><div className="requirement-heading"><span className="requirement-id">{item.requirementId}</span><span className="status-pill">{item.status.replaceAll("_", " ")}</span></div>{editingId === item._id ? <><textarea className="requirement-edit" value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} /><div className="review-actions"><button className="button-teal" disabled={busy} onClick={() => saveEdit(item._id)}>Save edit</button><button className="button-secondary" onClick={() => setEditingId(null)}>Cancel</button></div></> : <><h3>{item.description}</h3><div className="requirement-meta"><span className="meta-tag">{item.primaryCategory}</span><span className="meta-tag">{item.priority}</span><span className="meta-tag">{item.source.documentName}{item.source.page ? ` · p. ${item.source.page}` : ""}</span></div><details><summary>Supporting source text</summary><blockquote>{item.supportingText}</blockquote></details><button className="text-link" onClick={() => { setEditingId(item._id); setEditText(item.description); }}><Icon name="edit" size={15} /> Edit requirement</button></>}</article>)}</div><form className="manual-form" onSubmit={addManual}><h3><Icon name="plus" size={17} /> Add a requirement manually</h3><label>Description<textarea value={manual.description} onChange={(e) => setManual({ ...manual, description: e.target.value })} maxLength={2000} rows={3} required placeholder="Describe one requirement" /></label><div className="manual-fields"><label>Category<select value={manual.primaryCategory} onChange={(e) => setManual({ ...manual, primaryCategory: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label><label>Priority<select value={manual.priority} onChange={(e) => setManual({ ...manual, priority: e.target.value })}>{["Unknown", "Critical", "High", "Medium", "Low"].map((p) => <option key={p}>{p}</option>)}</select></label></div><button className="button-secondary" disabled={busy}>Add requirement</button></form><div className="wizard-footer"><button className="button-secondary" onClick={() => setStep(1)}>Back</button><button className="button-teal" disabled={busy} onClick={getQuestions}>Continue to project questions <Icon name="arrow" size={16} /></button></div><button type="button" className="text-link wizard-skip" disabled={busy && !questionLoading} onClick={skipQuestions}>Skip optional questions</button></>}
    {step === 3 && <div className="clarification-card">{questions.length ? <>{questions.map(({ question, rationale }) => <label key={question}>{question}{rationale && <small className="clarification-rationale">{rationale}</small>}<textarea rows={3} value={answers[question] || ""} onChange={(e) => setAnswers({ ...answers, [question]: e.target.value })} placeholder="Your answer (optional)" /></label>)}<p className="file-hint">Leave any answer blank if you do not have that information yet.</p></> : <div className="empty-state"><span className="feature-icon"><Icon name="check" /></span><h3>No additional questions found</h3><p>The current checks found no further relevant questions. You can continue setup.</p></div>}<div className="wizard-footer"><button className="button-secondary" onClick={() => setStep(2)}>Back to requirements</button><button className="button-teal" disabled={busy} onClick={finish}>{busy ? "Finishing…" : "Finish and open project"}<Icon name="arrow" size={16} /></button></div></div>}
    </section></main>;
}
