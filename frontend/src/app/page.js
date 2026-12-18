import Link from "next/link";
import Icon from "../components/Icon";

export default function HomePage() {
  return (
    <main className="public-home">
      <header className="topbar public-topbar">
        <Link className="brand" href="/"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link>
        <nav className="public-nav" aria-label="Main navigation">
          <a href="#about">About</a><a href="#features">Features</a><a href="#how-it-works">How to use</a><a href="#contact">Contact</a>
        </nav>
        <div className="public-actions"><Link className="public-signin" href="/login">Sign in</Link><Link className="button-teal" href="/register">Get started <Icon name="arrow" size={15} /></Link></div>
      </header>

      <section className="public-hero" id="about">
        <div className="public-hero-copy">
          <p className="eyebrow eyebrow-light"><span className="live-dot" />PROJECT CLARITY, FROM DAY ONE</p>
          <h1>Great software starts with <span>clear intent.</span></h1>
          <p className="public-lead">Bring your project documents together. Aether helps turn them into requirements your team can understand, edit, and build from.</p>
          <div className="hero-actions"><Link className="button-primary" href="/register">Create a project <Icon name="arrow" size={16} /></Link><a className="button-glass" href="#how-it-works"><Icon name="play" size={15} /> See how it works</a></div>
          <div className="public-trust"><span><Icon name="shield" size={15} /> Your team stays in control</span><span><Icon name="check" size={15} /> Source-linked suggestions</span></div>
        </div>
        <div className="public-hero-visual" aria-label="Aether project workflow illustration">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="public-document-card"><div className="public-card-label"><Icon name="file" size={14} /> PROJECT BRIEF</div><h3>Customer portal</h3><p>Turn your project knowledge into a clear starting point.</p><div className="public-file-row"><span className="public-file-icon"><Icon name="doc" size={16} /></span><span><b>Product requirements</b><small>PDF · Source document</small></span><Icon name="check" size={16} className="public-check" /></div><div className="public-file-row"><span className="public-file-icon"><Icon name="doc" size={16} /></span><span><b>Technical notes</b><small>DOCX · Source document</small></span><Icon name="check" size={16} className="public-check" /></div><div className="public-progress"><span /></div><div className="public-progress-label"><span>Project setup</span><b>Ready to review</b></div></div>
          <div className="public-float-card"><span className="feature-icon"><Icon name="spark" /></span><span><b>Requirements, together</b><small>Review before they become decisions</small></span></div>
          <div className="public-number-card"><strong>01</strong><span>Start with the intent</span></div>
        </div>
      </section>

      <section className="public-feature-band" id="features">
        <div className="public-section-title"><p className="eyebrow">A BETTER PROJECT START</p><h2>From scattered documents<br />to a shared understanding.</h2><p>A simple place to collect, clarify, and review what your project needs.</p></div>
        <div className="public-feature-grid">
          <article className="public-feature"><span className="feature-icon"><Icon name="folder" /></span><h3>One space per project</h3><p>Keep project details, source files, and requirements together.</p></article>
          <article className="public-feature"><span className="feature-icon"><Icon name="file" /></span><h3>Documents stay connected</h3><p>Upload PRDs, SRSs, and technical documents as your source of truth.</p></article>
          <article className="public-feature"><span className="feature-icon"><Icon name="spark" /></span><h3>AI helps, you decide</h3><p>Review and edit extracted requirements. Add your own whenever needed.</p></article>
        </div>
      </section>

      <section className="public-how" id="how-it-works">
        <div className="how-intro"><p className="eyebrow">HOW TO USE AETHER</p><h2>A thoughtful start,<br />step by step.</h2><p>Create your workspace, bring in your source material, and answer only the questions that still need context.</p><Link className="text-link" href="/register">Start your project <Icon name="arrow" size={15} /></Link></div>
        <div className="how-steps">
          <article className="how-step"><span className="step-number">01</span><div><h3>Create a project</h3><p>Add a name and a short description so the workspace has a clear purpose.</p></div><Icon name="chevron" size={18} /></article>
          <article className="how-step"><span className="step-number">02</span><div><h3>Add project documents</h3><p>Upload PRD, SRS, or technical files. Aether prepares them for search and extraction.</p></div><Icon name="chevron" size={18} /></article>
          <article className="how-step"><span className="step-number">03</span><div><h3>Review and shape requirements</h3><p>Edit AI suggestions, add requirements manually, then answer any useful follow-up questions.</p></div><Icon name="chevron" size={18} /></article>
          <article className="how-step"><span className="step-number">04</span><div><h3>Open your project overview</h3><p>See your initial project information and reviewed requirements in one place.</p></div><Icon name="chevron" size={18} /></article>
        </div>
      </section>

      <section className="public-cta" id="contact"><div><p className="eyebrow eyebrow-light">A CLEARER WAY TO BEGIN</p><h2>Start with what your team already knows.</h2><p>Bring your project intent into one calm, reviewable workspace.</p></div><Link className="button-primary" href="/register">Build your project space <Icon name="arrow" size={16} /></Link></section>
      <footer className="public-footer"><Link className="brand" href="/"><span className="brand-mark"><Icon name="spark" /></span>Aether</Link><span>Make project intent easier to see, share, and build from.</span><div><a href="#about">About</a><a href="#features">Features</a><Link href="/login">Sign in</Link></div><small>© {new Date().getFullYear()} Aether</small></footer>
    </main>
  );
}
