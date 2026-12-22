"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import Icon from "./Icon";
import CodebaseIntelligence from "./CodebaseIntelligence";

const notices = {
  connected: "GitHub authorization completed. Select a repository to link it.",
  pending: "GitHub installation received. An Aether administrator must verify ownership before repositories become available.",
  failed: "GitHub connection failed. Check the App settings and try again.",
  cancelled: "GitHub authorization was cancelled.",
  expired: "The GitHub session expired. Start again.",
  invalid: "The GitHub installation could not be verified. Connect again.",
  permissions: "The GitHub App needs Contents read permission. Update the installation permissions and try again."
};

export default function CodebaseIntegration({ projectId }) {
  const [connection, setConnection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [repos, setRepos] = useState([]);
  const [repoPage, setRepoPage] = useState(1);
  const [moreRepos, setMoreRepos] = useState(false);
  const [pending, setPending] = useState(0);
  const [registering, setRegistering] = useState(false);
  const [installationId, setInstallationId] = useState("");
  const [selected, setSelected] = useState(null);
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState("");
  const [branchPage, setBranchPage] = useState(1);
  const [moreBranches, setMoreBranches] = useState(false);
  const [emptyBranches, setEmptyBranches] = useState(false);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadConnection = useCallback(async () => {
    const result = await apiRequest("/github/project/" + projectId);
    setConnection(result.data);
  }, [projectId]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("github");
    apiRequest("/github/project/" + projectId)
      .then(async (result) => {
        if (!active) return;
        setConnection(result.data);
        if (outcome) {
          setMessage(notices[outcome] || "GitHub connection could not be completed.");
          if (outcome === "connected" || outcome === "pending") {
            setSelecting(true);
            const reposResult = await apiRequest("/github/repositories");
            if (active) {
              setRepos(reposResult.data.repositories);
              setMoreRepos(reposResult.data.hasMore);
              setPending(reposResult.data.pending || 0);
            }
          }
          params.delete("github");
          window.history.replaceState(null, "", window.location.pathname + (params.size ? "?" + params : "") + window.location.hash);
        }
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId]);

  async function run(action) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  function authorize() {
    return run(async () => {
      const result = await apiRequest("/github/install", { method: "POST", credentials: "include", body: JSON.stringify({ projectId }) });
      window.location.assign(result.data.url);
    });
  }

  function registerExisting(event) {
    event.preventDefault();
    const id = Number(installationId);
    if (!Number.isSafeInteger(id) || id <= 0) { setError("Enter a valid installation ID."); return; }
    void run(async () => {
      const result = await apiRequest("/github/install/existing", {
        method: "POST", body: JSON.stringify({ projectId, installationId: id })
      });
      setRegistering(false);
      setInstallationId("");
      await fetchRepos(1, "");
      setMessage(result.data.status === "pending"
        ? "Installation registered for ownership verification."
        : "Installation is ready.");
    });
  }

  async function fetchRepos(page = 1, query = appliedSearch) {
    const result = await apiRequest("/github/repositories?page=" + page + "&q=" + encodeURIComponent(query));
    setRepos((current) => page === 1 ? result.data.repositories : [...current, ...result.data.repositories]);
    setRepoPage(page);
    setMoreRepos(result.data.hasMore);
    setPending(result.data.pending || 0);
    setAppliedSearch(query);
    if (!result.data.repositories.length && page === 1 && !result.data.pending) setMessage("No accessible repositories. Check the App installation and selected repository access.");
  }

  function openSelector() {
    setSelecting(true);
    setSelected(null);
    setSearch("");
    void run(() => fetchRepos(1, ""));
  }

  async function fetchBranches(repo, page = 1) {
    const path = "/github/repositories/" + encodeURIComponent(repo.owner) + "/" + encodeURIComponent(repo.name) + "/branches";
    const result = await apiRequest(path + "?installationId=" + repo.installationId + "&page=" + page);
    setBranches((current) => page === 1 ? result.data.branches : [...current, ...result.data.branches]);
    setBranchPage(page);
    setMoreBranches(result.data.hasMore);
    if (page === 1) {
      setBranch(result.data.defaultBranch);
      setEmptyBranches(result.data.branches.length === 0);
    }
  }

  function chooseRepo(repo) {
    setSelected(repo);
    setBranches([]);
    setBranch("");
    setEmptyBranches(false);
    void run(() => fetchBranches(repo));
  }

  function connect() {
    return run(async () => {
      await apiRequest("/github/connect", { method: "POST", body: JSON.stringify({
        projectId, installationId: selected.installationId, repositoryId: selected.repositoryId,
        owner: selected.owner, repoName: selected.name, selectedBranch: branch
      }) });
      await loadConnection();
      setSelecting(false);
      setSelected(null);
      setMessage("Repository connected.");
    });
  }

  function disconnect() {
    if (!window.confirm("Disconnect this repository from the Aether project?")) return;
    void run(async () => {
      await apiRequest("/github/project/" + projectId, { method: "DELETE" });
      await loadConnection();
      setSelecting(false);
      setMessage("Repository disconnected.");
    });
  }

  const filtered = repos;
  return <section className="project-section" id="codebase">
    <article className="workspace-card codebase-card">
      <div className="card-heading">
        <div><p className="eyebrow">CODEBASE INTEGRATION</p><h2><Icon name="github" size={21} />{connection ? connection.fullName : "Connect Your Codebase"}</h2>
          <p>Connect a GitHub repository to help Aether understand your implementation and build its Codebase Graph.</p>
        </div>
        <span className="status-pill">{connection ? "Connected" : "Not Connected"}</span>
      </div>
      {loading ? <p role="status">Loading connection…</p> : <>
        {connection && !selecting && <>
          <dl className="codebase-meta">
            <div><dt>Repository</dt><dd><a href={connection.htmlUrl} target="_blank" rel="noreferrer">{connection.fullName}</a></dd></div>
            <div><dt>Owner</dt><dd>{connection.owner}</dd></div>
            <div><dt>Branch</dt><dd>{connection.selectedBranch}</dd></div>
            <div><dt>Visibility</dt><dd>{connection.visibility}</dd></div>
            <div><dt>Connected</dt><dd>{new Date(connection.connectedAt).toLocaleString()}</dd></div>
            <div><dt>Last sync</dt><dd>{connection.lastSyncedAt ? new Date(connection.lastSyncedAt).toLocaleString() : "Not synced yet"}</dd></div>
          </dl>
          <div className="codebase-actions">
            <button className="button-secondary" disabled={busy} onClick={openSelector}>Change repository</button>
            <button className="button-secondary" disabled={busy} onClick={disconnect}>Disconnect repository</button>
          </div>
        </>}
        {!connection && !selecting && <div className="codebase-actions">
          <button className="button-teal" disabled={busy} onClick={() => authorize()}><Icon name="github" size={16} />Connect GitHub</button>
          <button className="button-secondary" disabled={busy} onClick={openSelector}>Select from connected GitHub</button>
        </div>}
        {selecting && <div className="repo-selector">
          <div className="codebase-actions">
            <button className="button-secondary" disabled={busy} onClick={() => authorize()}>Install GitHub App</button>
            <button className="button-secondary" disabled={busy} onClick={() => setRegistering(!registering)}>Register existing installation</button>
            <button className="button-secondary" disabled={busy} onClick={() => setSelecting(false)}>Cancel</button>
          </div>
          {registering && <form className="codebase-actions" onSubmit={registerExisting}>
            <input aria-label="GitHub installation ID" type="number" min="1" required placeholder="Installation ID" value={installationId} onChange={(event) => setInstallationId(event.target.value)} />
            <button className="button-secondary" disabled={busy}>Register</button>
          </form>}
          <h3>Select a repository</h3>
          {pending > 0 && <p role="status">Installation ownership verification is pending. Refresh after an administrator approves it.</p>}
          <form className="codebase-actions" onSubmit={(event) => { event.preventDefault(); setSelected(null); void run(() => fetchRepos(1, search.trim())); }}>
            <input aria-label="Search repositories" placeholder="Search repositories" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
            <button className="button-secondary" disabled={busy}>Search</button>
          </form>
          <button className="text-link" disabled={busy} onClick={() => { setSelected(null); setSearch(""); void run(() => fetchRepos(1, "")); }}>Refresh repositories</button>
          <div className="repo-list">
            {filtered.map((repo) => <button key={repo.installationId + ":" + repo.repositoryId} className={"repo-item" + (selected?.repositoryId === repo.repositoryId ? " chosen" : "")} disabled={busy} onClick={() => chooseRepo(repo)}>
              <strong>{repo.fullName}</strong><small>{repo.visibility} · Default: {repo.defaultBranch}</small>
            </button>)}
            {!filtered.length && !busy && <p>No matching repositories on the loaded pages.</p>}
          </div>
          {moreRepos && <button className="button-secondary" disabled={busy} onClick={() => run(() => fetchRepos(repoPage + 1))}>Load more repositories</button>}
          {selected && <div className="branch-picker">
            {emptyBranches && <p>This repository has no branches yet. Connect its default branch to check readiness.</p>}
            <label>Branch for {selected.fullName}
              <select value={branch} onChange={(event) => setBranch(event.target.value)} disabled={busy || !branches.length}>
                {branch && !branches.some((item) => item.name === branch) && <option value={branch}>{branch} (default)</option>}
                {branches.map((item) => <option key={item.name} value={item.name}>{item.name}{item.name === selected.defaultBranch ? " (default)" : ""}</option>)}
              </select>
            </label>
            {moreBranches && <button className="button-secondary" disabled={busy} onClick={() => run(() => fetchBranches(selected, branchPage + 1))}>Load more branches</button>}
            <button className="button-teal" disabled={busy || !branch || (!branches.length && !emptyBranches)} onClick={connect}>Confirm connection</button>
          </div>}
        </div>}
      </>}
      {busy && <p role="status">Working…</p>}
      {message && <p role="status" className="file-hint">{message}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </article>
    {connection && !selecting && <CodebaseIntelligence key={connection.repositoryId + ":" + connection.selectedBranch} projectId={projectId} />}
  </section>;
}

