"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiRequest, clearToken, getToken } from "../../lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const [currentUser, projectList] = await Promise.all([
        apiRequest("/auth/me"),
        apiRequest("/projects")
      ]);
      setUser(currentUser.data);
      setProjects(projectList.data);
    } catch {
      clearToken();
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      void loadDashboard();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loadDashboard, router]);

  async function createProject(event) {
    event.preventDefault();
    setMessage("");
    try {
      await apiRequest("/projects", {
        method: "POST",
        body: JSON.stringify({ name, description })
      });
      setName("");
      setDescription("");
      setMessage("Project created.");
      await loadDashboard();
    } catch (requestError) {
      setMessage(requestError.message);
    }
  }

  async function logout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } finally {
      clearToken();
      router.replace("/login");
    }
  }

  if (loading) return <main className="page-center"><p>Loading your projects…</p></main>;

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <a className="brand" href="/dashboard">AETHER</a>
        <div className="user-menu"><span>{user?.name || "Account"}</span><button className="button-secondary" onClick={logout}>Log out</button></div>
      </header>
      <section className="dashboard-content">
        <div className="intro">
          <div><p className="eyebrow">WORKSPACE</p><h1>Your projects</h1><p className="muted">Create a project or open one you already belong to.</p></div>
        </div>
        <section className="card create-card">
          <h2>New project</h2>
          <form onSubmit={createProject} className="project-form">
            <label>Project name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} /></label>
            <label>Description <span className="muted">(optional)</span><input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} /></label>
            <button>Create project</button>
          </form>
          {message && <p className="status-message" role="status">{message}</p>}
        </section>
        <section className="project-section">
          <div className="section-heading"><h2>Projects</h2><span className="muted">{projects.length} total</span></div>
          {projects.length === 0 ? <div className="card empty-state"><p>No projects yet. Create one above to get started.</p></div> : (
            <div className="project-list">
              {projects.map(({ project, role }) => (
                <article className="card project-card" key={project._id}>
                  <div><h3>{project.name}</h3><p className="muted">{project.description || "No description"}</p></div>
                  <span className="role-pill">{role}</span>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
