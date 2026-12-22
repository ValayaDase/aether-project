"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ReactFlow, Background, Controls, MiniMap, MarkerType } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { apiRequest } from "../lib/api";

const colors = {
  Repository: "#d2ebd8", Directory: "#e6efdc", File: "#e3eff8", Module: "#d8e9f5",
  Class: "#e7ddfa", Function: "#d8f0e5", Method: "#dcf0ea", Component: "#f9e4ce",
  APIEndpoint: "#f9d9da", DatabaseModel: "#eee0f5", Dependency: "#f1e9d3"
};
const kinds = Object.keys(colors);
const links = ["CONTAINS", "DEFINES", "IMPORTS", "CALLS", "DEPENDS_ON", "USES", "EXPOSES", "ACCESSES", "RENDERS"];
const readiness = { empty: "Empty repository", insufficient: "Insufficient code", partial: "Partial analysis", ready: "Ready" };

export default function CodebaseIntelligence({ projectId }) {
  const base = "/github/codebase/" + projectId;
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [graph, setGraph] = useState(null);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [type, setType] = useState("");
  const [focus, setFocus] = useState("");
  const [graphLoading, setGraphLoading] = useState(false);
  const [showGraph, setShowGraph] = useState(false);
  const [tracing, setTracing] = useState(false);
  const [revision, setRevision] = useState(null);
  const [revisionError, setRevisionError] = useState("");
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(async () => {
    const result = await apiRequest(base + "/status");
    setStatus(result.data);
    return result.data;
  }, [base]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await apiRequest(base + "/status");
        if (active) setStatus(result.data);
      } catch (err) { if (active) setError(err.message); }
    }
    void load();
    apiRequest(base + "/revision").then((result) => {
      if (active) setRevision(result.data);
    }).catch((err) => { if (active) setRevisionError(err.message); });
    return () => { active = false; };
  }, [base]);

  useEffect(() => {
    if (status?.status !== "running") return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const result = await apiRequest(base + "/status");
        if (active) setStatus(result.data);
      } catch (err) { if (active) setError(err.message); }
    }, 2500);
    return () => { active = false; clearInterval(timer); };
  }, [base, status?.status]);

  useEffect(() => {
    if (!showGraph || status?.status !== "complete" || !status?.graphAvailable) return;
    let active = true;
    const timer = setTimeout(async () => {
      setGraphLoading(true);
      try {
        const query = new URLSearchParams({ search, kind, type, focus });
        const result = await apiRequest(base + "/graph?" + query);
        if (active) { setGraph(result.data); setSelected(null); }
      } catch (err) { if (active) { setError(err.message); setGraph(null); } }
      finally { if (active) setGraphLoading(false); }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [base, showGraph, status?.status, status?.graphAvailable, status?.commitSha, search, kind, type, focus]);

  async function analyze() {
    setBusy(true);
    setError("");
    setGraph(null);
    setShowGraph(false);
    try {
      await apiRequest(base + "/analyze", { method: "POST" });
      await refresh();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function checkRevision() {
    setChecking(true);
    setRevisionError("");
    try {
      const result = await apiRequest(base + "/revision");
      setRevision(result.data);
    } catch (err) { setRevisionError(err.message); }
    finally { setChecking(false); }
  }

  async function suggestTraces() {
    setTracing(true);
    setError("");
    try {
      await apiRequest(base + "/traces", { method: "POST" });
      await refresh();
    } catch (err) { setError(err.message); }
    finally { setTracing(false); }
  }

  const flowNodes = useMemo(() => (graph?.nodes || []).map((node, index) => ({
    id: node.id,
    position: { x: (index % 5) * 245, y: Math.floor(index / 5) * 115 },
    data: { label: <div className="graph-node-label"><strong>{node.name}</strong><small>{node.kind}</small></div> },
    style: { width: 205, border: "1px solid #829b96", borderRadius: 10, background: colors[node.kind], color: "#173c35" }
  })), [graph]);
  const flowEdges = useMemo(() => (graph?.edges || []).map((edge) => ({
    ...edge, label: edge.type, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: ["CALLS", "DEPENDS_ON", "IMPORTS"].includes(edge.type) ? "#0b7668" : "#849691" }
  })), [graph]);
  const summary = status?.summary;
  const running = status?.status === "running";

  function resetFilters() { setSearch(""); setKind(""); setType(""); setFocus(""); }

  return <article className="workspace-card codebase-intelligence">
    <p className="eyebrow">CODEBASE INTELLIGENCE</p>
    <h2>Codebase analysis</h2>
    <p>Inspect the selected branch and generate a graph from its source code.</p>
    <p>Branch {status?.branch || "…"} · Latest commit {revision ? revision.commitSha?.slice(0, 8) || "No commits" : "Not checked"}</p>
    {revisionError && <p role="alert" className="form-error">{revisionError}</p>}
    <div className="codebase-actions">
      <button className="button-secondary" disabled={checking || busy || running} onClick={checkRevision}>
        {checking ? "Checking…" : "Check latest commit"}
      </button>
      <button className="button-teal" disabled={busy || running || tracing} onClick={analyze}>
        {running ? "Analysing…" : status?.status === "complete" ? "Analyse again" : "Start Codebase Analysis"}
      </button>
      {status?.graphAvailable && <button className="button-secondary" onClick={() => setShowGraph(!showGraph)}>
        {showGraph ? "Close graph" : "Explore Codebase Graph"}
      </button>}
      {status?.graphAvailable && <button className="button-secondary" disabled={tracing || busy} onClick={suggestTraces}>
        {tracing ? "Matching requirements…" : "Suggest intent links"}
      </button>}
    </div>
    {running && <p role="status">{status.stage || "Analysing repository"}…</p>}
    {status?.message && <p role="status">{status.message}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {summary && <div className="codebase-summary">
      <h3>{readiness[summary.readiness] || summary.readiness}</h3>
      <p>Commit {status.commitSha?.slice(0, 8) || "None"} · {summary.languages?.join(", ") || "No source languages"}</p>
      <dl className="codebase-meta">
        {[
          ["Source files", summary.sourceFiles], ["Parsed", summary.parsedFiles],
          ["Symbols", summary.symbols], ["Modules", summary.modules],
          ["Nodes", summary.nodes], ["Relationships", summary.relationships],
          ["Unsupported", summary.unsupportedFiles], ["Skipped", summary.skippedFiles],
          ["Failed", summary.failedFiles], ["Reused", summary.reused],
          ["Added", summary.added], ["Modified", summary.modified], ["Deleted", summary.deleted]
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {summary.findings?.map((finding) => <p key={finding}>{finding}</p>)}
    </div>}
    {status?.traces?.length > 0 && <div className="codebase-summary">
      <h3>Suggested intent links</h3>
      <p>These links are inferred from keywords, structure and E5 similarity. Review the code before treating a requirement as implemented.</p>
      <ul>{status.traces.map((trace) => <li key={trace.requirementId + trace.nodeId}>
        {trace.requirementName} → {trace.nodeName} · {Math.round(trace.confidence * 100)}% · {trace.evidence.join(", ")}
      </li>)}</ul>
    </div>}
    {showGraph && status?.graphAvailable && <div className="codebase-explorer">
      <h3>Explore graph</h3>
      <div className="codebase-actions">
        <input aria-label="Search code graph" placeholder="Search name or path" value={search} maxLength={100}
          onChange={(event) => { setSearch(event.target.value); setFocus(""); }} />
        <select aria-label="Node type" value={kind} onChange={(event) => { setKind(event.target.value); setFocus(""); }}>
          <option value="">All node types</option>{kinds.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select aria-label="Relationship type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">All relationships</option>{links.map((item) => <option key={item}>{item}</option>)}
        </select>
        <button className="button-secondary" onClick={resetFilters}>Reset view</button>
      </div>
      {graphLoading && <p role="status">Loading graph…</p>}
      {graph && <p>{graph.nodes.length} of {graph.total} matching nodes{graph.limited ? ". Search or explore a node to narrow the view." : ""}</p>}
      {graph?.nodes.length > 0 && <div className="codebase-flow">
        <ReactFlow key={graph.nodes.map((node) => node.id).join(",")} nodes={flowNodes} edges={flowEdges}
          fitView nodesDraggable={false} nodesConnectable={false}
          onNodeClick={(_, node) => setSelected(graph.nodes.find((item) => item.id === node.id))}>
          <Background /><Controls /><MiniMap nodeColor={(node) => node.style?.background || "#d8e9f5"} />
        </ReactFlow>
      </div>}
      {graph && !graph.nodes.length && <p>No matching nodes.</p>}
      {selected && <div className="codebase-node-detail">
        <strong>{selected.name}</strong><p>{selected.kind} · {selected.language || "Repository"}</p>
        <p>{selected.path || "Repository root"}{selected.line ? " · Lines " + selected.line + "–" + selected.endLine : ""}</p>
        <p>{graph?.edges.filter((edge) => edge.source === selected.id || edge.target === selected.id).length || 0} visible connections</p>
        <button className="button-secondary" onClick={() => { setSearch(""); setKind(""); setFocus(selected.id); }}>Explore connections</button>
      </div>}
    </div>}
  </article>;
}
