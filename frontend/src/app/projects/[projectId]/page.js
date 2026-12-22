"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Icon from "../../../components/Icon";
import CodebaseIntegration from "../../../components/CodebaseIntegration";
import { apiRequest, clearToken, getToken } from "../../../lib/api";

function initials(name = "A") {
  return name.split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") || "A";
}

export default function ProjectPage() {
  const { projectId } = useParams();
  const router = useRouter();
  const [project, setProject] = useState(null);
  const [user, setUser] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [requirements, setRequirements] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [file, setFile] = useState(null);
  const [question, setQuestion] = useState("");
  const [ragResult, setRagResult] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadProjectData = useCallback(async () => {
    const [projectResult, documentResult, requirementResult] = await Promise.all([
      apiRequest(`/projects/${projectId}`),
      apiRequest(`/projects/${projectId}/documents`),
      apiRequest(`/projects/${projectId}/requirements`)
    ]);
    setProject(projectResult.data);
    setDocuments(documentResult.data);
    setRequirements(requirementResult.data);
  }, [projectId]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    const frame = window.requestAnimationFrame(() => {
      Promise.all([apiRequest("/auth/me"), loadProjectData()])
        .then(([userResult]) => setUser(userResult.data))
        .catch((error) => {
          if (error.message.toLowerCase().includes("token") || error.message.includes("Authentication")) {
            clearToken(); router.replace("/login");
          } else setMessage(error.message);
        })
        .finally(() => setLoading(false));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loadProjectData, router]);

  async function uploadDocument(event) {
    event.preventDefault();
    if (!file) return;
    const formElement = event.currentTarget;
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    setMessage("");
    try {
      const uploaded = await apiRequest(`/projects/${projectId}/documents`, { method: "POST", body: form });
      setFile(null);
      formElement.reset();
      setMessage("Document uploaded. Preparing it for search…");
      try {
        const indexed = await apiRequest(`/projects/${projectId}/documents/${uploaded.data._id}/index`, { method: "POST" });
        setMessage(`Document uploaded and indexed (${indexed.data.totalChunks} searchable sections).`);
      } catch (indexError) {
        setMessage(`Document saved, but indexing failed: ${indexError.message}`);
      }
      await loadProjectData();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function extractRequirements() {
    setBusy(true);
    setMessage("Analyzing selected documents. This can take a few minutes.");
    try {
      const result = await apiRequest(`/projects/${projectId}/requirements/extract`, {
        method: "POST", body: JSON.stringify({ documentIds: selectedIds })
      });
      setMessage(`Done. ${result.data.requirements.length} requirements are waiting for your review.`);
      setSelectedIds([]);
      await loadProjectData();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function reviewRequirement(requirementId, status) {
    setBusy(true);
    setMessage("");
    try {
      await apiRequest(`/projects/${projectId}/requirements/${requirementId}`, {
        method: "PATCH", body: JSON.stringify({ status })
      });
      setMessage(status === "accepted" ? "Requirement accepted." : "Requirement rejected.");
      await loadProjectData();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function indexDocument(documentId) {
    setBusy(true);
    setMessage("Preparing document chunks and embeddings…");
    try {
      const result = await apiRequest(`/projects/${projectId}/documents/${documentId}/index`, { method: "POST" });
      setMessage(`Document indexed with ${result.data.totalChunks} searchable sections.`);
      await loadProjectData();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function askQuestion(event) {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setMessage("");
    setRagResult(null);
    try {
      const result = await apiRequest(`/projects/${projectId}/rag/ask`, {
        method: "POST", body: JSON.stringify({ question })
      });
      setRagResult(result.data);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function logout() {
    try { await apiRequest("/auth/logout", { method: "POST" }); }
    finally { clearToken(); router.replace("/login"); }
  }

  function toggleDocument(id) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  if (loading) return <main className="page-center"><div className="loading-card"><span className="loading-dot" />Opening your project…</div></main>;

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link>
        <nav className="topbar-center"><Link className="topbar-link" href="/dashboard">Projects</Link><a className="topbar-link active" href="#project-info">Overview</a><a className="topbar-link" href="#documents">Documents</a><Link className="topbar-link" href={`/projects/${projectId}/requirements`}>Requirements</Link></nav>
        <div className="user-menu"><span className="user-name">{user?.name || "Your account"}</span><span className="user-avatar">{initials(user?.name)}</span><button className="button-secondary icon-button" onClick={logout} aria-label="Log out"><Icon name="logout" size={16} /><span className="user-name">Log out</span></button></div>
      </header>

      <section className="dashboard-content">
        <section className="project-overview-grid" id="project-info">
          <article className="workspace-card project-info-card"><p className="eyebrow">PROJECT OVERVIEW</p><h1>{project?.name || "Project"}</h1><p>{project?.description || "No project description added yet."}</p><div className="project-info-meta"><span className="status-pill">{project?.status || "active"}</span><span>Created {project?.createdAt ? new Date(project.createdAt).toLocaleDateString() : "Recently"}</span></div>{project?.clarifications?.length > 0 && <details className="clarification-summary"><summary>Project context answers</summary>{project.clarifications.map((item) => <p key={item.question}><strong>{item.question}</strong><br />{item.answer}</p>)}</details>}</article>
          <article className="workspace-card graph-placeholder"><p className="eyebrow">REQUIREMENT WORKSPACE</p><span className="graph-orbit"><Icon name="spark" size={28} /></span><h2>Requirement graph</h2><p>Review requirements, map dependencies, and explore approved relationships.</p><Link className="button-teal" href={`/projects/${projectId}/requirements`}>Open workspace</Link></article>
        </section>
        <CodebaseIntegration projectId={projectId} />
        <section className="project-section workspace-columns" id="documents">
          <article className="workspace-card">
            <div className="card-heading"><div><h2>Add documents</h2><p>PDF, DOCX, TXT, or Markdown up to 10 MB</p></div><span className="feature-icon"><Icon name="upload" size={19} /></span></div>
            <form onSubmit={uploadDocument}>
              <input className="file-input" type="file" accept=".pdf,.docx,.txt,.md" onChange={(event) => setFile(event.target.files?.[0] || null)} required />
              {file && <p className="file-hint">Selected: {file.name}</p>}
              <button className="button-teal" disabled={busy || !file}><Icon name="upload" size={15} />{busy ? "Working…" : "Upload document"}</button>
            </form>
            <div className="card-heading" style={{ marginTop: 25 }}><div><h2>Project documents</h2><p>Select one or more files to analyze.</p></div><span className="section-count">{documents.length}</span></div>
            {documents.length === 0 ? <div className="empty-state"><span className="feature-icon"><Icon name="file" /></span><h3>No files yet</h3><p>Upload a project document to see it here.</p></div> : <div className="document-list">
              {documents.map((document) => <div className="document-entry" key={document._id}>
                <label className={`document-row ${selectedIds.includes(document._id) ? "selected" : ""}`}>
                  <input type="checkbox" checked={selectedIds.includes(document._id)} onChange={() => toggleDocument(document._id)} />
                  <span className="feature-icon"><Icon name="doc" size={17} /></span>
                  <span className="document-row-copy"><strong>{document.originalName}</strong><small>{document.fileType.toUpperCase()} · {Math.max(1, Math.ceil(document.fileSize / 1024))} KB</small></span>
                  {document.activeChunkGeneration ? <span className="indexed-label">Indexed</span> : <button type="button" className="index-button" disabled={busy} onClick={() => indexDocument(document._id)}>Index</button>}
                </label>
              </div>)}
            </div>}
            <button className="button-teal button-full" disabled={busy || selectedIds.length === 0} onClick={extractRequirements}><Icon name="spark" size={16} />{busy ? "Please wait…" : `Extract requirements${selectedIds.length ? ` · ${selectedIds.length} selected` : ""}`}</button>
          </article>

          <article className="workspace-card" id="requirements">
            <div className="card-heading"><div><h2>Requirement review</h2><p>AI suggestions stay pending until your team reviews them.</p></div><span className="feature-icon"><Icon name="check" size={19} /></span></div>
            <div className="notice"><Icon name="shield" size={16} />Each result includes its source text so your team can verify it.</div><Link className="text-link" href={`/projects/${projectId}/requirements`}>Open full review workspace</Link>
            {requirements.length === 0 ? <div className="empty-state" style={{ marginTop: 13 }}><span className="feature-icon"><Icon name="spark" /></span><h3>No extracted requirements</h3><p>Select documents and run extraction. Results will appear here for human review.</p></div> : <div className="requirement-list" style={{ marginTop: 13 }}>
              {requirements.map((item) => <article className="requirement-card" key={item._id}>
                <div className="requirement-heading"><span className="requirement-id">{item.requirementId}</span><span className="status-pill">{item.status.replaceAll("_", " ")}</span></div>
                <h3>{item.description}</h3>
                <div className="requirement-meta"><span className="meta-tag">{item.primaryCategory}</span><span className="meta-tag">{item.priority}</span><span className="meta-tag">{item.source.documentName}{item.source.page ? ` · p. ${item.source.page}` : ""}</span></div>
                <details><summary>Evidence and quality</summary><blockquote>{item.supportingText}</blockquote><pre>{JSON.stringify({ quality: item.quality, issues: item.issues, suggestions: item.suggestions }, null, 2)}</pre></details>
                {item.status === "pending_review" && <div className="review-actions"><button className="button-review-accept" disabled={busy} onClick={() => reviewRequirement(item._id, "accepted")}>Accept</button><button className="button-review-reject" disabled={busy} onClick={() => reviewRequirement(item._id, "rejected")}>Reject</button></div>}
              </article>)}
            </div>}
          </article>
        </section>

        <section className="project-section" id="rag">
          <article className="workspace-card rag-panel">
            <div className="card-heading"><div><h2>Ask your project documents</h2><p>Answers use the indexed passages below and include their source references.</p></div><span className="feature-icon"><Icon name="search" size={19} /></span></div>
            <form className="rag-form" onSubmit={askQuestion}>
              <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about these documents…" maxLength={4000} aria-label="Question about project documents" required />
              <button className="button-teal" disabled={busy || !documents.some((document) => document.activeChunkGeneration)}><Icon name="arrow" size={15} />{busy ? "Thinking…" : "Ask"}</button>
            </form>
            {!documents.some((document) => document.activeChunkGeneration) && <p className="file-hint">Index a document above before asking a question.</p>}
            {ragResult && <div className="rag-answer" aria-live="polite"><p className="eyebrow">ANSWER</p><p className="rag-answer-text">{ragResult.answer}</p>{ragResult.sources?.length > 0 && <div className="rag-sources"><strong>Sources</strong>{ragResult.sources.map((source) => {
              const sourceDocument = documents.find((document) => document._id === source.documentId);
              return <details className="rag-source" key={`${source.documentId}-${source.chunkIndex}`}><summary>Source {source.sourceNumber} · {sourceDocument?.originalName || "Project document"} · section {source.chunkIndex + 1}</summary><p>{source.text}</p></details>;
            })}</div>}</div>}
          </article>
        </section>
        {message && <p className="status-message" role="status">{message}</p>}
      </section>
    </main>
  );
}
