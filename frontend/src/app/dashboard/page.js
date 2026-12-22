"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Icon from "../../components/Icon";
import { apiRequest, clearToken, getToken } from "../../lib/api";

function getInitials(name = "A") { return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "A"; }

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tab, setTab] = useState("Overview");
  const [loading, setLoading] = useState(true);
  const [githubNotice, setGithubNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [u, p] = await Promise.all([apiRequest("/auth/me"), apiRequest("/projects")]);
      setUser(u.data); setProjects(p.data);
    } catch { clearToken(); router.replace("/login"); }
    finally { setLoading(false); }
  }, [router]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    const frame = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("github")) {
        setGithubNotice(params.get("github") === "expired"
          ? "GitHub session expired. Open your project and connect again."
          : "GitHub connection could not be completed. Open your project and try again.");
        params.delete("github");
        window.history.replaceState(null, "", window.location.pathname + (params.size ? "?" + params : ""));
      }
      void load();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load, router]);

  async function logout() { try { await apiRequest("/auth/logout", { method: "POST" }); } finally { clearToken(); router.replace("/login"); } }
  if (loading) return <main className="page-center"><div className="loading-card"><span className="loading-dot" />Getting your workspace ready…</div></main>;

  const active = projects.filter(({ project }) => project.status !== "draft");
  const drafts = projects.filter(({ project }) => project.status === "draft");
  const visible = projects;
  return <main className="app-layout">
    <aside className="app-sidebar"><Link className="brand" href="/dashboard"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link><div className="sidebar-caption">WORKSPACE</div><nav className="sidebar-nav" aria-label="Workspace navigation"><button className={`sidebar-link ${tab === "Overview" ? "active" : ""}`} onClick={() => setTab("Overview")}><Icon name="spark" size={17} />Overview</button><button className={`sidebar-link ${tab === "Projects" ? "active" : ""}`} onClick={() => setTab("Projects")}><Icon name="folder" size={17} />Projects<span className="sidebar-count">{active.length}</span></button><Link className="sidebar-link" href="/projects/new"><Icon name="plus" size={17} />New project</Link></nav><div className="sidebar-bottom"><div className="sidebar-account"><span className="user-avatar">{getInitials(user?.name)}</span><span><b>{user?.name || "Your account"}</b><small>Workspace member</small></span></div><button className="sidebar-link sidebar-logout" onClick={logout}><Icon name="logout" size={17} />Log out</button></div></aside>
    <div className="app-main"><header className="app-topbar"><div><span className="eyebrow">AETHER WORKSPACE</span><span className="breadcrumb">{tab}</span></div><div className="user-menu"><span className="user-name">{user?.name || "Your account"}</span><span className="user-avatar">{getInitials(user?.name)}</span><Link className="button-teal" href="/projects/new"><Icon name="plus" size={16} /> New project</Link></div></header>
    <section className="dashboard-content dashboard-home" id="overview">{githubNotice && <p className="form-error" role="alert">{githubNotice}</p>}<div className="dashboard-heading"><div><p className="eyebrow">{tab === "Overview" ? "YOUR WORKSPACE" : "PROJECT LIBRARY"}</p><h1>{tab === "Overview" ? `Welcome back${user?.name ? `, ${user.name.split(" ")[0]}` : ""}.` : "Your projects"}</h1><p>{tab === "Overview" ? "Pick up a project or start shaping a new idea." : "Open a project to see its documents and requirements."}</p></div></div>
    {tab === "Overview" && <div className="dashboard-stats"><article><span className="feature-icon"><Icon name="folder" /></span><div><strong>{active.length}</strong><small>Active projects</small></div></article><article><span className="feature-icon"><Icon name="clock" /></span><div><strong>{drafts.length}</strong><small>Setups in progress</small></div></article><article><span className="feature-icon"><Icon name="spark" /></span><div><strong>{projects.length}</strong><small>Total workspaces</small></div></article></div>}
    {tab === "Projects" && <section className="project-section" id="projects"><div className="section-heading"><div><p className="eyebrow">PROJECT LIBRARY</p><h2>Projects</h2><p>Your project details, files, and requirement review in one place.</p></div><span className="section-count">{visible.length} {visible.length === 1 ? "project" : "projects"}</span></div>{visible.length === 0 ? <div className="empty-state"><span className="feature-icon"><Icon name="folder" /></span><h3>No projects here yet</h3><p>Create a project space to bring its documents and requirements together.</p><Link className="button-teal" href="/projects/new"><Icon name="plus" size={16} /> Create a project</Link></div> : <div className="project-grid">{visible.map(({ project, role }) => <Link className={`project-tile ${project.status === "draft" ? "draft-tile" : ""}`} href={project.status === "draft" ? `/projects/${project._id}/setup` : `/projects/${project._id}`} key={project._id}><span className="project-glyph"><Icon name={project.status === "draft" ? "clock" : "folder"} /></span><span className="role-pill">{project.status === "draft" ? "Draft" : role}</span><h3>{project.name}</h3><p>{project.description || (project.status === "draft" ? "Continue project setup." : "Aether project workspace")}</p><span className="project-tile-meta"><Icon name="clock" size={13} /> Updated {project.updatedAt || project.createdAt ? new Date(project.updatedAt || project.createdAt).toLocaleDateString() : "Recently"}</span><span className="project-tile-link">{project.status === "draft" ? "Continue setup" : "Open project"} <Icon name="arrow" size={14} /></span></Link>)}</div>}</section>}</section></div></main>;
}
