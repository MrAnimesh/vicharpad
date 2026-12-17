import { useEffect, useRef, useState } from "react";
import { Upload, X, FileText, ClipboardPaste, ArrowRight } from "lucide-react";
import { empty, label, makeNote, textOf, type Workspace } from "./store";
import {
  fingerprint,
  readImports,
  plainDocument,
  type ImportBatch,
} from "./importing";
type Props = {
  workspace: Workspace;
  initialFiles?: File[];
  onClose: () => void;
  onImport: (
    batch: Workspace,
    selected: Set<string>,
    destination: string,
  ) => void;
};
export function ImportDialog({
  workspace,
  initialFiles,
  onClose,
  onImport,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [batch, setBatch] = useState<ImportBatch | null>(null),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [destination, setDestination] = useState("inbox"),
    [text, setText] = useState(""),
    [title, setTitle] = useState("");
  const prepare = (next: ImportBatch) => {
    const seen = new Set(workspace.notes.map(fingerprint));
    const included = new Set<string>();
    for (const n of next.workspace.notes) {
      const key = fingerprint(n);
      if (!seen.has(key)) included.add(n.id);
      seen.add(key);
    }
    setSelected(included);
    setDestination(next.workspace.folders.length ? "keep" : "inbox");
    setBatch(next);
  };
  const read = async (files: File[]) => {
    setBusy(true);
    try {
      prepare(await readImports(files));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (initialFiles?.length) void read(initialFiles);
  }, []);
  const duplicateIds = new Set<string>();
  const seen = new Set(workspace.notes.map(fingerprint));
  for (const n of batch?.workspace.notes || []) {
    if (seen.has(fingerprint(n))) duplicateIds.add(n.id);
    seen.add(fingerprint(n));
  }
  return (
    <section
      className="modal import-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Bring your notes"
    >
      <div className="modal-header">
        <h2>{batch ? "Review your import" : "Bring your notes home."}</h2>
        <button
          className="icon-button"
          aria-label="Close import"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {!batch ? (
        <>
          <p className="muted">
            Gather scattered thoughts into one searchable library. Choose text,
            Markdown, or Pagekind backup files.
          </p>
          <input
            hidden
            multiple
            accept=".txt,.md,.json"
            type="file"
            ref={input}
            onChange={(e) => void read(Array.from(e.target.files || []))}
          />
          <button
            className="import-dropzone"
            disabled={busy}
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void read(Array.from(e.dataTransfer.files));
            }}
          >
            <Upload size={27} />
            <strong>
              {busy ? "Reading your notes…" : "Choose files or drop them here"}
            </strong>
            <span>.txt · .md · Pagekind .json</span>
          </button>
          <div className="import-divider">OR PASTE A THOUGHT</div>
          <label className="import-field">
            Title
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional title"
            />
          </label>
          <label className="import-field">
            Note text
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste something you want to keep…"
              rows={5}
            />
          </label>
          <button
            className="primary"
            disabled={!text.trim() || busy}
            onClick={() => {
              const w = empty();
              const n = makeNote(title, plainDocument(text));
              n.source = { filename: "Pasted text", importedAt: Date.now() };
              w.notes = [n];
              prepare({ workspace: w, errors: [] });
            }}
          >
            <ClipboardPaste size={16} />
            Preview pasted note
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            Nothing has been added yet. Choose what to keep and where it
            belongs.
          </p>
          {batch.errors.length > 0 && (
            <div className="import-errors" role="alert">
              {batch.errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}
          <label className="import-field">
            Destination
            <select
              aria-label="Import destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              {batch.workspace.folders.length > 0 && (
                <option value="keep">Keep backup folders</option>
              )}
              <option value="inbox">Inbox</option>
              {workspace.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <div className="import-preview">
            {batch.workspace.notes.map((n) => (
              <label key={n.id} className="import-preview-row">
                <input
                  type="checkbox"
                  aria-label={`Import ${label(n)}`}
                  checked={selected.has(n.id)}
                  onChange={(e) =>
                    setSelected((ids) => {
                      const next = new Set(ids);
                      e.target.checked ? next.add(n.id) : next.delete(n.id);
                      return next;
                    })
                  }
                />
                <FileText size={17} />
                <span>
                  <strong>{label(n)}</strong>
                  <small>
                    {n.source?.filename || "Pagekind backup"}
                    {duplicateIds.has(n.id)
                      ? " · Exact duplicate — select to keep another copy"
                      : ""}
                  </small>
                  <p>{textOf(n.doc).slice(0, 110) || "Empty note"}</p>
                </span>
              </label>
            ))}
          </div>
          <div className="import-footer">
            <button onClick={() => setBatch(null)}>
              Choose different notes
            </button>
            <button
              className="primary"
              disabled={!selected.size}
              onClick={() => onImport(batch.workspace, selected, destination)}
            >
              Import {selected.size} {selected.size === 1 ? "note" : "notes"}
              <ArrowRight size={15} />
            </button>
          </div>
          <p className="fine-print">
            Existing notes stay untouched. Exact duplicates are skipped unless
            you select them. Current appearance settings are kept.
          </p>
        </>
      )}
    </section>
  );
}
