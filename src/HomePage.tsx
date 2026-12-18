import { AccountButton } from "./Account";
import { ArrowUpRight, ArrowRight, Feather, Folder, Link2, BookOpen, Search, Sparkles, Check, ShieldCheck } from "lucide-react";
import "./home.css";

export function HomePage() {
  return <div className="home">
    <nav className="home-nav" aria-label="Main navigation">
      <a className="home-brand" href="#"><Feather size={25} /> pagekind<span>A SPACE TO THINK</span></a>
      <div><a className="home-nav-detail" href="#possibilities">Why Pagekind</a><a className="home-nav-detail" href="#features">What’s inside</a><AccountButton /><a className="home-nav-cta" href="#editor">Open editor <ArrowUpRight size={16} /></a></div>
    </nav>
    <main>
      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="home-kicker"><span /> YOUR MIND HAS ROOM HERE</span>
          <h1>Little thoughts.<br />Big possibilities.<br /><em>A space for both.</em></h1>
          <p>Catch the idea before it disappears. Give it a little structure. See where it takes you.</p>
          <a className="home-primary" href="#editor">Start writing <ArrowRight size={19} /></a>
          <span className="home-caption">No signup required. Just your next thought.</span>
          <div className="home-hero-foot"><span>01 / CAPTURE</span><span>02 / CONNECT</span><span>03 / CREATE</span></div>
        </div>
        <div className="home-preview" aria-label="Illustrative preview of a Pagekind note">
          <div className="home-preview-top"><Feather size={17} /><span>My little corner</span><span className="home-saved"><Check size={12} /> Saved locally</span></div>
          <div className="home-preview-body">
            <span className="home-preview-label">A THOUGHT IN PROGRESS</span>
            <h2>What if I made room<br />for something new?</h2>
            <div className="home-preview-meta">Personal projects · A little possibility</div>
            <div className="home-preview-tools" aria-hidden="true"><b>B</b><i>I</i><span>A̲</span><span>▰</span><span>H₂</span><span>☷</span><span>“</span><Link2 size={14} /><span>18 px</span></div>
            <p>Not every idea needs a perfect plan.<br />Sometimes it just needs a place to begin.</p>
            <p>I want to <mark>make something small that matters.</mark> A project that feels a little more like me.</p>
            <h3>A place to start</h3>
            <div className="home-preview-task"><span>✓</span> Write down the possibility</div>
            <div className="home-preview-task"><span /> Find one small next step</div>
            <div className="home-preview-link"><Link2 size={14} /> Things I want to explore <ArrowUpRight size={13} /></div>
          </div>
          <div className="home-preview-bottom">JUST YOU AND YOUR THOUGHTS <span>✳</span></div>
          <div className="home-margin-note">a little clarity,<br /><em>one thought at a time.</em></div>
        </div>
      </section>
      <section className="home-philosophy" id="possibilities">
        <span className="home-kicker">LESS SCATTER. MORE SPACE.</span>
        <h2>Your ideas deserve more<br />than another forgotten tab.</h2>
        <p>A note is often the start of something. Pagekind brings writing, organizing, and connecting into one quiet place—so you can spend more time with your ideas.</p>
        <div className="home-benefits">
          {[[Folder, "Find your way back.", "Give related thoughts a home with folders. Pin the important ones. Search when the right words come back to you."], [Link2, "Let one idea lead to another.", "Connect notes and explore a thought in its own space. Follow the connection, then return to where you started."], [BookOpen, "See your words differently.", "Settle into focus mode to write. Switch to reading mode to revisit your work with a fresh pair of eyes."]].map(([Icon, title, description]) => {
            const BenefitIcon = Icon as typeof Folder;
            return <article key={String(title)}><BenefitIcon size={23} /><h3>{String(title)}</h3><p>{String(description)}</p></article>;
          })}
        </div>
      </section>
      <section className="home-features" id="features">
        <div><span className="home-kicker">SMALL DETAILS. MORE POSSIBILITY.</span><h2>A simple surface.<br />A thoughtful toolkit.</h2><p>Everything here is available in our first public beta. Start with a blank page, or borrow a little structure.</p><a href="#editor">Find your flow <ArrowRight size={17} /></a></div>
        <div className="home-feature-grid">
          {[[Feather, "Write your way", "Headings, lists, quotes, text colors, and gentle highlights."], [Sparkles, "A helpful starting point", "Templates for growing ideas, planning, and thinking things through."], [Search, "Keep thoughts within reach", "Folders, pinned notes, and search with filters."], [BookOpen, "Space to read", "Book-like reading, adjustable text, and a remembered place."]].map(([Icon, title, description]) => {
            const FeatureIcon = Icon as typeof Feather;
            return <article key={String(title)}><FeatureIcon size={20} /><h3>{String(title)}</h3><p>{String(description)}</p></article>;
          })}
        </div>
      </section>
      <section className="home-storage"><ShieldCheck size={28} /><div><h3>Your notes stay in this browser.</h3><p>No account required. Guest notes stay local. Signed-in users can optionally sync their account workspace to Google Drive. Clearing browser data can erase them, so export a backup regularly. You can import it again whenever you need.</p></div><span>LOCAL FIRST<br />YOURS TO KEEP</span></section>
      <section className="home-final"><span className="home-kicker">A BLANK PAGE. A FRESH POSSIBILITY.</span><h2>Give your next thought<br /><em>a little room.</em></h2><a className="home-primary" href="#editor">Open the editor <ArrowRight size={18} /></a><p>Start small. See what grows.</p></section>
    </main>
    <footer className="home-footer"><span className="home-brand"><Feather size={19} /> pagekind</span><span>A little space for your next big thought.</span><span>PUBLIC BETA · MADE FOR THINKING</span></footer>
  </div>;
}
