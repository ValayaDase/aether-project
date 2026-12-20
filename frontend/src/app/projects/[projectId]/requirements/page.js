"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequirementGraph from "../../../../components/RequirementGraph";
import { apiRequest, clearToken, getToken } from "../../../../lib/api";

const categories = ["Functional Requirements", "Non-Functional Requirements", "Security Requirements", "Performance Requirements", "Scalability Requirements", "Reliability and Availability Requirements", "Usability and Accessibility Requirements", "Compatibility Requirements", "Data and Privacy Requirements", "Compliance Requirements", "Integration Requirements", "Business Requirements"];
const types = ["Functional", "Non-Functional", "Business"];
const priorities = ["Unknown", "Critical", "High", "Medium", "Low"];
const linkTypes = ["depends_on", "related_to", "conflicts_with"];
const blank = { description: "", requirementType: "Functional", primaryCategory: categories[0], priority: "Unknown", tags: [], links: [] };

function Select({ label, value, options, onChange }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
    {options.map((option) => <option key={option} value={option}>{option}</option>)}
  </select></label>;
}

function Editor({ item, items, suggestions = [], busy, onSave, onCancel }) {
  const [form, setForm] = useState(() => ({
    description: item.description, requirementType: item.requirementType, primaryCategory: item.primaryCategory,
    priority: item.priority, tags: item.tags || [],
    links: (item.links || []).map((link) => ({ targetId: String(link.targetId), type: link.type }))
  }));
  const [tags, setTags] = useState(form.tags.join(", "));
  const [target, setTarget] = useState("");
  const [type, setType] = useState("depends_on");
  function change(key, value) { setForm((old) => ({ ...old, [key]: value })); }
  function submit(event) {
    event.preventDefault();
    onSave({ ...form, tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) });
  }
  return <form className="phase-editor manual-form" onSubmit={submit}>
    <label>Description<textarea required maxLength={2000} rows={4} value={form.description} onChange={(e) => change("description", e.target.value)} /></label>
    <div className="manual-fields">
      <Select label="Type" value={form.requirementType} options={types} onChange={(v) => change("requirementType", v)} />
      <Select label="Category" value={form.primaryCategory} options={categories} onChange={(v) => change("primaryCategory", v)} />
      <Select label="Priority" value={form.priority} options={priorities} onChange={(v) => change("priority", v)} />
      <label>Tags, separated by commas<input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
    </div>
    {item._id && <fieldset><legend>Relationships</legend>
      {suggestions.filter((s) => !form.links.some((l) => l.targetId === s.targetId && l.type === s.type)).map((s) =>
        <div className="phase-link-row" key={`${s.type}-${s.targetId}`}>
          <span>Suggested {s.type} · {items.find((r) => r._id === s.targetId)?.requirementId}</span>
          <button type="button" className="button-secondary" onClick={() => change("links", [...form.links, s])}>Add suggestion</button>
        </div>)}
      {form.links.map((link, index) => <div className="phase-link-row" key={`${link.type}-${link.targetId}`}>
        <span>{link.type} · {items.find((r) => r._id === link.targetId)?.requirementId || link.targetId}</span>
        <button type="button" className="button-secondary" onClick={() => change("links", form.links.filter((_, i) => i !== index))}>Remove</button>
      </div>)}
      <div className="phase-link-row">
        <select aria-label="Relationship type" value={type} onChange={(e) => setType(e.target.value)}>
          {linkTypes.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Target requirement" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Select requirement</option>
          {items.filter((r) => r._id !== item._id && r.status !== "rejected").map((r) => <option key={r._id} value={r._id}>{r.requirementId} · {r.description.slice(0, 60)}</option>)}
        </select>
        <button type="button" className="button-secondary" disabled={!target || form.links.some((l) => l.targetId === target && l.type === type)}
          onClick={() => { change("links", [...form.links, { targetId: target, type }]); setTarget(""); }}>Add link</button>
      </div>
    </fieldset>}
    <div className="review-actions"><button className="button-teal" disabled={busy}>Save</button><button type="button" className="button-secondary" onClick={onCancel}>Cancel</button></div>
    {item._id && <p className="file-hint">Saving changes returns this requirement to pending review.</p>}
  </form>;
}

export default function RequirementsPage() {
  const { projectId } = useParams();
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [validation, setValidation] = useState({ requirements: [], areasToReview: [] });
  const [graph, setGraph] = useState({ nodes: [], edges: [] });
  const [tab, setTab] = useState("review");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const base = `/projects/${projectId}/requirements`;
  const load = useCallback(async () => {
    const [list, checks, network] = await Promise.all([
      apiRequest(base), apiRequest(`${base}/validation`), apiRequest(`${base}/graph`)
    ]);
    setItems(list.data); setValidation(checks.data); setGraph(network.data);
  }, [base]);
  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    const frame = window.requestAnimationFrame(() => {
      load().catch((e) => { setError(e.message); if (/token|authentication/i.test(e.message)) { clearToken(); router.replace("/login"); } })
        .finally(() => setLoading(false));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load, router]);

  async function run(action, success) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); await load(); setMessage(success); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function patch(id, data) {
    return apiRequest(`${base}/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }
  async function showHistory(id) {
    setError("");
    try { const result = await apiRequest(`${base}/${id}/history`); setHistory({ id, versions: result.data }); }
    catch (e) { setError(e.message); }
  }
  function selectNode(id) {
    setTab("review"); setFilter("all"); setSearch(""); setEditing(id);
    window.setTimeout(() => document.getElementById(`req-${id}`)?.scrollIntoView({ behavior: "smooth" }), 50);
  }
  const visible = items.filter((item) => (filter === "all" || item.status === filter) &&
    `${item.requirementId} ${item.description} ${item.primaryCategory}`.toLowerCase().includes(search.toLowerCase()));

  return <main className="dashboard-shell">
    <header className="topbar"><Link className="brand" href="/dashboard">Aether</Link><Link className="topbar-link" href={`/projects/${projectId}`}>Back to project</Link></header>
    <section className="dashboard-content phase-workspace">
      <p className="eyebrow">PROJECT REQUIREMENTS</p><h1>Requirement workspace</h1>
      <p>Review source requirements, map relationships, and inspect the approved graph.</p>
      <div className="phase-toolbar">
        <button className={tab === "review" ? "button-teal" : "button-secondary"} onClick={() => setTab("review")}>Review</button>
        <button className={tab === "graph" ? "button-teal" : "button-secondary"} onClick={() => setTab("graph")}>Approved graph</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="status-message" role="status">{message}</p>}
      {loading ? <p>Loading requirements…</p> : tab === "graph" ? <article className="workspace-card">
        <div className="card-heading"><div><h2>Approved requirement graph</h2><p>{graph.nodes.length} requirements · {graph.edges.length} relationships</p></div>
          <button className="button-secondary" disabled={busy} onClick={() => run(() => apiRequest(`${base}/graph/sync`, { method: "POST" }), "Graph copied to Neo4j.")}>Sync to Neo4j</button></div>
        <RequirementGraph graph={graph} onSelect={selectNode} />
      </article> : <>
        <div className="phase-toolbar">
          <input aria-label="Search requirements" placeholder="Search requirements" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All statuses</option>{["pending_review", "accepted", "rejected"].map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
          </select>
          <button className="button-secondary" onClick={() => setCreating(!creating)}>{creating ? "Close form" : "Add requirement"}</button>
        </div>
        {creating && <Editor item={blank} items={items} busy={busy} onCancel={() => setCreating(false)} onSave={(data) => run(async () => {
          const body = { description: data.description, requirementType: data.requirementType,
            primaryCategory: data.primaryCategory, priority: data.priority, tags: data.tags };
          await apiRequest(`${base}/manual`, { method: "POST", body: JSON.stringify(body) }); setCreating(false);
        }, "Requirement added for review.")} />}
        {validation.areasToReview.length > 0 && <details className="workspace-card"><summary>Potential gaps to review</summary>
          <p>Check whether these areas apply to your project.</p><ul>{validation.areasToReview.map((area) => <li key={area}>{area}</li>)}</ul>
        </details>}
        <div className="phase-list">{visible.map((item) => {
          const check = validation.requirements.find((v) => v.id === item._id);
          return <article className="requirement-card" id={`req-${item._id}`} key={item._id}>
            <div className="requirement-heading"><span className="requirement-id">{item.requirementId} · v{item.version || 1}</span><span className="status-pill">{item.status.replaceAll("_", " ")}</span></div>
            {editing === item._id ? <Editor key={`${item._id}-${item.version}`} item={item} items={items} suggestions={check?.suggestedLinks || []} busy={busy}
              onCancel={() => setEditing(null)} onSave={(data) => run(async () => { await patch(item._id, data); setEditing(null); }, "Changes saved for review.")} /> : <>
              <h3>{item.description}</h3>
              <div className="requirement-meta"><span className="meta-tag">{item.primaryCategory}</span><span className="meta-tag">{item.priority}</span><span className="meta-tag">{item.source?.documentName}</span></div>
              {check?.findings.map((finding) => <p className="phase-finding" key={finding}>{finding}</p>)}
              {check?.duplicates.length > 0 && <p className="phase-finding">Possible duplicate of {check.duplicates.map((id) => items.find((r) => r._id === id)?.requirementId || id).join(", ")}</p>}
              {(item.links || []).map((link) => <p className="file-hint" key={`${link.type}-${link.targetId}`}>{link.type} · {items.find((r) => r._id === link.targetId)?.requirementId || link.targetId}</p>)}
              <details><summary>Source evidence and extraction findings</summary><blockquote>{item.supportingText}</blockquote>
                {(item.issues || []).map((issue, index) => <p key={index}><strong>{issue.issueType}</strong> · {issue.details} {issue.suggestion}</p>)}
                {item.quality && <p className="file-hint">These findings describe the original extraction.</p>}
              </details>
              <div className="review-actions">
                <button className="button-secondary" onClick={() => setEditing(item._id)}>Edit and map links</button>
                <button className="button-secondary" onClick={() => showHistory(item._id)}>History</button>
                {item.status !== "accepted" && <button className="button-review-accept" disabled={busy} onClick={() => run(() => patch(item._id, { status: "accepted" }), "Requirement approved.")}>Approve</button>}
                {item.status !== "rejected" && <button className="button-review-reject" disabled={busy} onClick={() => run(() => patch(item._id, { status: "rejected" }), "Requirement rejected.")}>Reject</button>}
                {item.status === "accepted" && <button className="button-secondary" disabled={busy} onClick={() => run(() => patch(item._id, { status: "pending_review" }), "Returned to review.")}>Return to review</button>}
              </div>
            </>}
            {history?.id === item._id && <section className="phase-history"><h4>Version history</h4>
              {history.versions.map((v) => <details key={v.version}><summary>v{v.version} · {v.status} · {v.changedAt ? new Date(v.changedAt).toLocaleString() : ""}</summary>
                <p>{v.description}</p><p>{v.primaryCategory} · {v.priority}</p>
                {(v.links || []).map((l) => <p key={`${l.type}-${l.targetId}`}>{l.type} · {String(l.targetId)}</p>)}
              </details>)}
              <button className="button-secondary" onClick={() => setHistory(null)}>Close history</button>
            </section>}
          </article>;
        })}</div>
        {!visible.length && <div className="empty-state"><h3>No matching requirements</h3><p>Change the filters or add a requirement.</p></div>}
      </>}
    </section>
  </main>;
}
