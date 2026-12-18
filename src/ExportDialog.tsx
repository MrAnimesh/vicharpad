import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { defaults, type ExportScope, type ExportOptions } from "./export";
import { download, type Workspace } from "./store";

type Preview = {
  count: number;
  folders: number;
  bytes: number;
  filename: string;
};
export function ExportDialog({
  workspace,
  scope,
  close,
}: {
  workspace: Workspace;
  scope: ExportScope;
  close: (success?: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [options, setOptions] = useState(defaults);
  const [preview, setPreview] = useState<Preview>();
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const finish = useRef(close);
  finish.current = close;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    setProgress(0);
    setPreview(undefined);
    setFailed(false);
    const fail = () => {
      setBusy(false);
      setFailed(true);
    };
    try {
      const job = new Worker(new URL("./export.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = job;
      job.onerror = fail;
      job.onmessage = ({ data }) => {
        if (data.error) fail();
        else if (data.preview) setPreview(data.preview);
        else if (data.progress) setProgress(data.progress);
        else if (data.zip) {
          try {
            download(data.filename, data.zip, "application/zip");
            finish.current(true);
          } catch {
            fail();
          }
        }
      };
      job.postMessage({ workspace, scope, options });
      return () => job.terminate();
    } catch {
      fail();
    }
  }, [options, workspace, scope, attempt]);
  function option(key: keyof ExportOptions, label: string) {
    return (
      <label>
        <input
          type="checkbox"
          checked={options[key]}
          disabled={busy}
          onChange={() => {
            setPreview(undefined);
            setOptions({ ...options, [key]: !options[key] });
          }}
        />
        {label}
      </label>
    );
  }
  return (
    <dialog
      className="modal export-dialog"
      ref={dialog}
      aria-labelledby="export-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={() => close()}
    >
      <div className="modal-header">
        <h2 id="export-title">
          {scope.kind === "library"
            ? "Export your library"
            : scope.kind === "folder"
              ? "Export folder"
              : "Export selected notes"}
        </h2>
        <button
          className="icon-button"
          aria-label="Close export"
          onClick={() => close()}
        >
          <X size={18} />
        </button>
      </div>
      <p className="muted">Take your thoughts with you.</p>
      <div className="export-summary" role="status">
        {failed ? (
          "Couldn’t prepare the download. Try again."
        ) : busy ? (
          "Creating ZIP…"
        ) : !preview ? (
          progress ? (
            "Preparing note " + progress + "…"
          ) : (
            "Preparing preview…"
          )
        ) : !preview.count ? (
          "No notes to export with these options."
        ) : (
          <>
            {preview.count} {preview.count === 1 ? "note" : "notes"} ·{" "}
            {preview.folders} {preview.folders === 1 ? "folder" : "folders"} ·{" "}
            {(preview.bytes / 1024).toFixed(1)} KB before compression
          </>
        )}
      </div>
      {option("preserveFolders", "Preserve folder structure")}
      {scope.kind === "library" && (
        <>
          {option("includeArchived", "Include archived notes")}
          {option("includeTrashed", "Include trashed notes")}
        </>
      )}
      {option("includeMetadata", "Include note metadata")}
      <p className="fine-print">
        Includes a linked index and Markdown files. For exact formatting and
        colors, download a JSON backup.
      </p>
      <div className="export-actions">
        <button onClick={() => close()}>Cancel</button>
        {failed ? (
          <button className="primary" onClick={() => retry((v) => v + 1)}>
            Retry
          </button>
        ) : (
          <button
            className="primary"
            disabled={busy || !preview?.count}
            onClick={() => {
              setBusy(true);
              worker.current?.postMessage("download");
            }}
          >
            <Download size={16} />
            Download ZIP
          </button>
        )}
      </div>
    </dialog>
  );
}
