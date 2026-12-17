import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export function ReadingView({ id, title, html, onClose, onOpen }: {
  id: string; title: string; html: string; onClose: () => void; onOpen: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [settings] = useState(() => {
    try { return JSON.parse(localStorage.getItem("luma.reading.settings") || "{}"); }
    catch { return {}; }
  });
  const [theme, setTheme] = useState(["light", "sepia", "dark"].includes(settings.theme) ? settings.theme : "sepia");
  const [size, setSize] = useState([18, 20, 22, 24, 28].includes(settings.size) ? settings.size : 20);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { if (scroll.current) scroll.current.scrollTop = Number(localStorage.getItem(`luma.reading.position.${id}`)) || 0; } catch { /* Optional position. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [id]);
  function preferences(nextTheme: string, nextSize: number) {
    setTheme(nextTheme); setSize(nextSize);
    try { localStorage.setItem("luma.reading.settings", JSON.stringify({ theme: nextTheme, size: nextSize })); } catch { /* Optional preferences. */ }
  }
  return <dialog ref={dialog} className="reading-view" data-theme={theme} aria-label="Reading mode"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="reading-controls">
      <span>Reading mode</span>
      <label>Size <select aria-label="Reading font size" value={size} onChange={e => preferences(theme, Number(e.target.value))}>
        {[18, 20, 22, 24, 28].map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <label>Theme <select aria-label="Reading theme" value={theme} onChange={e => preferences(e.target.value, size)}>
        <option value="light">Light</option><option value="sepia">Sepia</option><option value="dark">Dark</option>
      </select></label>
      <button aria-label="Exit reading mode" title="Exit reading mode (Esc)" onClick={onClose}><X size={20} /></button>
    </header>
    <div className="reading-scroll" ref={scroll} onScroll={() => {
      try { localStorage.setItem(`luma.reading.position.${id}`, String(scroll.current?.scrollTop || 0)); } catch { /* Optional position. */ }
    }}>
      <article className="reading-page" style={{ fontSize: size }}>
        <h1>{title}</h1>
        <div className="tiptap reading-content" onClick={event => {
          const anchor = (event.target as HTMLElement).closest("a");
          if (anchor?.getAttribute("href")?.startsWith("#note/")) {
            event.preventDefault(); onClose(); onOpen(anchor.getAttribute("href")!.slice(6));
          }
          if ((event.target as HTMLElement).closest("input")) event.preventDefault();
        }} dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    </div>
  </dialog>;
}
