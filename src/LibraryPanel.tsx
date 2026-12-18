import { useState, useEffect, useRef } from "react";
import {
  Download,
  Archive,
  FileText,
  Inbox,
  Clock3,
  Pin,
  PinOff,
  Plus,
  Folder,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Trash2,
  Undo2,
  Search,
  SlidersHorizontal,
  Upload,
  CheckSquare,
  Maximize2,
  X,
} from "lucide-react";
import {
  label,
  textOf,
  type Note,
  type Workspace,
  type Folder as FolderType,
} from "./store";
import {
  browseNotes,
  clearFilters,
  hasFilters,
  searchNotes,
  snippet,
  words,
  type SearchFilters,
} from "./library";
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = words(query).sort((a, b) => b.length - a.length);
  if (!terms.length) return <>{text}</>;
  const pattern = new RegExp(
    "(" +
      terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") +
      ")",
    "gi",
  );
  return (
    <>
      {text
        .split(pattern)
        .map((part, i) =>
          terms.includes(part.toLocaleLowerCase()) ? (
            <mark key={i}>{part}</mark>
          ) : (
            part
          ),
        )}
    </>
  );
}
export function FolderPicker({
  folders,
  value,
  onChange,
  label: accessible = "Destination folder",
  allowAll = false,
}: {
  folders: FolderType[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  allowAll?: boolean;
}) {
  return (
    <select
      aria-label={accessible}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {allowAll && <option value="all">All folders</option>}
      <option value="inbox">Inbox</option>
      {folders.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </select>
  );
}
type Props = {
  workspace: Workspace;
  view: string;
  onView: (view: string) => void;
  active: string | null;
  query: string;
  onQuery: (query: string) => void;
  onOpen: (id: string, query?: string) => void;
  onPatch: (note: Note, patch: Partial<Note>) => void;
  onDelete: (note: Note) => void;
  onExport: (scope: import("./export").ExportScope) => void;
  onBulkDelete: (ids: string[]) => void;
  onMove: (ids: string[], folderId: string | null) => void;
  onFolder: (kind: "create" | "rename" | "delete", folder?: FolderType) => void;
  onImport: () => void;
  onExpand?: () => void;
};
export function LibraryPanel({
  workspace: w,
  view,
  onView,
  active,
  query,
  onQuery,
  onOpen,
  onPatch,
  onDelete,
  onExport,
  onBulkDelete,
  onMove,
  onFolder,
  onImport,
  onExpand,
}: Props) {
  const [libraryExpanded, setLibraryExpanded] = useState(() => {
    try { return localStorage.getItem("luma.library.expanded") !== "false"; }
    catch { return true; }
  });
  const toggleLibrary = () => {
    const next = !libraryExpanded;
    setLibraryExpanded(next);
    try { localStorage.setItem("luma.library.expanded", String(next)); } catch { /* Keep navigation usable when storage is unavailable. */ }
  };
  const libraryViews = [
    ["all", "All notes", FileText], ["inbox", "Inbox", Inbox],
    ["continue", "Continue", Clock3], ["pinned", "Pinned", Pin],
    ["archive", "Archive", Archive], ["trash", "Trash", Trash2],
  ] as const;
  const [expanded, setExpanded] = useState(true),
    [filterOpen, setFilterOpen] = useState(false),
    [filters, setFilters] = useState(clearFilters),
    [folderMenu, setFolderMenu] = useState<string | null>(null),
    [selecting, setSelecting] = useState(false),
    [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const bulkRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bulkOpen) return;
    const close = (event: PointerEvent) => {
      if (!bulkRef.current?.contains(event.target as Node)) setBulkOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [bulkOpen]);
  useEffect(() => { setBulkOpen(false); }, [selecting, view]);
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    setFilters(clearFilters());
    setSelected([]);
    setSelecting(false);
    onQuery("");
  }, [view]);
  const searching = !!query.trim() || hasFilters(filters);
  const activeLibraryLabel = searching ? "Search" : libraryViews.find(([id]) => id === view)?.[1];
  const notes = searching
    ? searchNotes(w.notes, query, filters)
    : browseNotes(w, view);
  const visibleIds = notes.map(note => note.id);
  const visibleKey = JSON.stringify(visibleIds);
  const allSelected = notes.length > 0 && visibleIds.every(id => selected.includes(id));
  useEffect(() => {
    const visible = new Set<string>(JSON.parse(visibleKey));
    setSelected(ids => ids.every(id => visible.has(id)) ? ids : ids.filter(id => visible.has(id)));
  }, [visibleKey]);
  const changeView = (next: string) => {
    onView(next);
    onQuery("");
    setFilters(clearFilters());
    setSelected([]);
    setSelecting(false);
  };
  const move = (destination: string, ids = selected) => {
    if (ids.length) {
      onMove(ids, destination === "inbox" ? null : destination);
      setSelected([]);
      setSelecting(false);
    }
  };
  const drop = (event: React.DragEvent, destination: string) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-luma-note");
    if (w.notes.some((n) => n.id === id))
      move(destination, selected.includes(id) ? selected : [id]);
  };
  const setFilter = (patch: Partial<SearchFilters>) =>
    setFilters((f) => ({ ...f, ...patch }));
  const heading = searching
    ? "SEARCH ALL NOTES"
    : view === "all"
      ? "YOUR THOUGHTS"
      : view.startsWith("folder:")
        ? w.folders.find((f) => f.id === view.slice(7))?.name || "INBOX"
        : view === "continue"
          ? "CONTINUE WHERE YOU LEFT OFF"
          : view.toUpperCase();
  return (
    <>
      <div className="library-search">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search notes"
            placeholder="Find my thought…"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Clear search" onClick={() => onQuery("")}>
              <X size={13} />
            </button>
          )}
        </label>
        <button
          className={"icon-button " + (hasFilters(filters) ? "active" : "")}
          aria-label="Search filters"
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen((v) => !v)}
        >
          <SlidersHorizontal size={16} />
        </button>
      </div>
      {filterOpen && (
        <div className="search-filters">
          <div className="filter-heading">
            Find by what you remember
            <button
              onClick={() => {
                setFilters(clearFilters());
                onQuery("");
              }}
            >
              Clear all
            </button>
          </div>
          <FolderPicker
            folders={w.folders}
            value={filters.folder}
            onChange={(folder) => setFilter({ folder })}
            allowAll
            label="Search folder"
          />
          <label>
            Date refers to
            <select
              value={filters.dateField}
              onChange={(e) =>
                setFilter({
                  dateField: e.target.value as SearchFilters["dateField"],
                })
              }
            >
              <option value="updatedAt">Last edited</option>
              <option value="createdAt">Created</option>
            </select>
          </label>
          <div className="date-range">
            <label>
              From
              <input
                type="date"
                value={filters.from}
                onChange={(e) => setFilter({ from: e.target.value })}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={filters.to}
                onChange={(e) => setFilter({ to: e.target.value })}
              />
            </label>
          </div>
          {filters.from && filters.to && filters.from > filters.to && (
            <p role="alert">Choose an end date after the start date.</p>
          )}
          <label className="check-filter">
            <input
              type="checkbox"
              checked={filters.links}
              onChange={(e) => setFilter({ links: e.target.checked })}
            />
            Has website links
          </label>
          <label className="check-filter">
            <input
              type="checkbox"
              checked={filters.tasks}
              onChange={(e) => setFilter({ tasks: e.target.checked })}
            />
            Unfinished tasks
          </label>
          <label className="check-filter">
            <input
              type="checkbox"
              checked={filters.trash}
              onChange={(e) => setFilter({ trash: e.target.checked })}
            />
            Search Trash instead
          </label>
        </div>
      )}
      {searching && (
        <div className="search-scope">
          <span>
            {filters.trash
              ? "Searching Trash"
              : "All folders · includes Archive"}
          </span>
          <button
            onClick={() => {
              onQuery("");
              setFilters(clearFilters());
            }}
          >
            Clear
          </button>
          {hasFilters(filters) && (
            <small>
              {[
                filters.folder !== "all"
                  ? filters.folder === "inbox"
                    ? "Inbox"
                    : w.folders.find((f) => f.id === filters.folder)?.name
                  : "",
                filters.from || filters.to
                  ? `${filters.dateField === "createdAt" ? "Created" : "Edited"} ${filters.from || "any time"} → ${filters.to || "today"}`
                  : "",
                filters.links ? "Links" : "",
                filters.tasks ? "Open tasks" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
        </div>
      )}
      <div className="folders-heading library-section-heading">
        <button onClick={toggleLibrary} aria-expanded={libraryExpanded} aria-label="Toggle Library section">
          {libraryExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          LIBRARY{!libraryExpanded && activeLibraryLabel ? ` · ${activeLibraryLabel}` : ""}
        </button>
      </div>
      {libraryExpanded && <nav className="library-nav" aria-label="Library views">
        {libraryViews.map(([id, name, Icon]) => (
          <button
            key={id}
            aria-label={id === "trash" ? "Trash" : undefined}
            className={!searching && view === id ? "selected" : ""}
            onClick={() => changeView(id)}
            onDragOver={id === "inbox" ? (e) => e.preventDefault() : undefined}
            onDrop={id === "inbox" ? (e) => drop(e, "inbox") : undefined}
          >
            <Icon size={16} />
            {name}
            <span>{browseNotes(w, id).length}</span>
          </button>
        ))}
      </nav>}
      <div className="folders-heading">
        <button onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          FOLDERS
        </button>
        <button
          className="icon-button"
          aria-label="Create folder"
          onClick={() => onFolder("create")}
        >
          <Plus size={15} />
        </button>
      </div>
      {expanded && (
        <div className="folder-list">
          {w.folders.map((folder) => (
            <div
              className="folder-row"
              key={folder.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => drop(e, folder.id)}
            >
              <button
                className={
                  "folder-name " +
                  (!searching && view === "folder:" + folder.id
                    ? "selected"
                    : "")
                }
                onClick={() => changeView("folder:" + folder.id)}
              >
                <Folder size={16} />
                <span>{folder.name}</span>
                <small>{browseNotes(w, "folder:" + folder.id).length}</small>
              </button>
              <button
                className="icon-button"
                aria-label={`Actions for folder ${folder.name}`}
                aria-expanded={folderMenu === folder.id}
                onClick={() =>
                  setFolderMenu(folderMenu === folder.id ? null : folder.id)
                }
              >
                <MoreHorizontal size={15} />
              </button>
              {folderMenu === folder.id && (
                <div className="folder-actions">
                  <button onClick={() => {
                    setFolderMenu(null);
                    onExport({kind:"folder",id:folder.id});
                  }}>Export folder</button>
                  <button
                    onClick={() => {
                      onFolder("rename", folder);
                      setFolderMenu(null);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      onFolder("delete", folder);
                      setFolderMenu(null);
                    }}
                  >
                    Delete folder
                  </button>
                </div>
              )}
            </div>
          ))}
          {!w.folders.length && (
            <button
              className="create-first-folder"
              onClick={() => onFolder("create")}
            >
              A home for related thoughts <Plus size={12} />
            </button>
          )}
        </div>
      )}
      <div className="library-heading">
        <span>{heading}</span>
        {onExpand && (
          <button
            className="expand-library"
            title="Browse library"
            aria-label="Browse library"
            onClick={onExpand}
          >
            <Maximize2 size={15} />
          </button>
        )}
        <button
          title={selecting ? "Finish selecting" : "Select notes to move"}
          aria-label={
            selecting ? "Finish selecting notes" : "Select notes to move"
          }
          onClick={() => {
            setSelecting((v) => !v);
            setSelected([]);
          }}
        >
          <CheckSquare size={14} />
        </button>
      </div>
      {selecting && (
        <div className="bulk-move">
          <span>{selected.length} selected</span>
          <button className="bulk-select-all" disabled={!notes.length}
            onClick={() => setSelected(allSelected ? [] : visibleIds)}>
            {allSelected ? "Deselect all" : "Select all"}
          </button>
          <div className="menu-anchor" ref={bulkRef} onKeyDown={(event) => {
            if (event.key === "Escape") { setBulkOpen(false); event.stopPropagation(); }
          }}>
            <button aria-label="Selected note actions" title="Selected note actions"
              aria-expanded={bulkOpen} disabled={!selected.length}
              onClick={() => setBulkOpen(v => !v)}><MoreHorizontal size={18} /></button>
            {bulkOpen && selected.length > 0 && (
              <div className="dropdown bulk-actions">
                <button onClick={() => {
                  setBulkOpen(false);
                  onExport({kind:"selected",ids:selected});
                }}><Download size={15}/> Export selected</button>
                <span className="menu-label">Move to</span>
                <button onClick={() => move("inbox")}><Inbox size={15} /> Inbox</button>
                {w.folders.map(f => <button key={f.id} onClick={() => move(f.id)}><Folder size={15} /> {f.name}</button>)}
                {selected.some(id => w.notes.some(n => n.id === id && !n.trashed)) && (
                  <button className="bulk-delete" onClick={() => {
                    const ids = selected.filter(id => w.notes.some(n => n.id === id && !n.trashed));
                    if (window.confirm(`Move ${ids.length} selected ${ids.length === 1 ? "note" : "notes"} to Trash?`)) {
                      onBulkDelete(ids);
                      setSelected([]);
                      setSelecting(false);
                      setBulkOpen(false);
                    }
                  }}><Trash2 size={15} /> Delete selected notes</button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <div
        className={
          "note-list" +
          (!searching && view.startsWith("folder:") ? " folder-notes" : "")
        }
      >
        {notes.map((n) => (
          <div
            className={
              "note-card " +
              (active === n.id ? "active " : "") +
              (searching ? "search-result " : "") +
              (selecting ? "selectable" : "")
            }
            key={n.id}
            draggable={!selecting}
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-luma-note", n.id);
              e.dataTransfer.effectAllowed = "move";
            }}
          >
            {selecting && (
              <input
                className="note-select"
                type="checkbox"
                aria-label={`Select note: ${label(n)}`}
                checked={selected.includes(n.id)}
                onChange={(e) =>
                  setSelected((ids) =>
                    e.target.checked
                      ? [...ids, n.id]
                      : ids.filter((id) => id !== n.id),
                  )
                }
              />
            )}
            <button
              className="note-open"
              onClick={() => onOpen(n.id, searching ? query : undefined)}
            >
              <div>
                <span>
                  {searching ? (
                    <Highlight text={label(n)} query={query} />
                  ) : (
                    label(n)
                  )}
                </span>
              </div>
              <p>
                {searching ? (
                  <Highlight text={snippet(n, query)} query={query} />
                ) : (
                  textOf(n.doc).trim().slice(0, 100) ||
                  "A little room for something new."
                )}
              </p>
              {searching && (
                <small className="result-context">
                  {w.folders.find((f) => f.id === n.folderId)?.name || "Inbox"}
                  {n.archived ? " · Archived" : ""} ·{" "}
                  {filters.dateField === "createdAt" ? "Created" : "Edited"}{" "}
                  {new Date(n[filters.dateField]).toLocaleDateString(
                    undefined,
                    { month: "short", day: "numeric" },
                  )}
                </small>
              )}
            </button>
            {!n.trashed && !selecting && (
              <button
                className="note-pin"
                aria-label={`${n.pinned ? "Unpin" : "Pin"} note: ${label(n)}`}
                aria-pressed={n.pinned}
                title={n.pinned ? "Unpin note" : "Pin note"}
                onClick={() => onPatch(n, { pinned: !n.pinned })}
              >
                {n.pinned ? <PinOff size={14} /> : <Pin size={14} />}
              </button>
            )}
            {!selecting && (
              <button
                className="note-delete"
                aria-label={`${n.trashed ? "Restore" : "Delete"} note: ${label(n)}`}
                title={n.trashed ? "Restore note" : "Move to Trash"}
                onClick={() =>
                  n.trashed ? onPatch(n, { trashed: false }) : onDelete(n)
                }
              >
                {n.trashed ? <Undo2 size={15} /> : <Trash2 size={15} />}
              </button>
            )}
          </div>
        ))}
        {!notes.length && (
          <div className="empty-library">
            <FileText size={21} />
            <p>
              {searching
                ? "No matches. Try fewer words or clear a filter."
                : view === "continue"
                  ? "Notes you open will appear here."
                  : view === "inbox"
                    ? "A place to capture now and organize later."
                    : "Nothing here yet."}
            </p>
          </div>
        )}
      </div>
      <button className="bring-notes" onClick={onImport}>
        <Upload size={15} />
        Bring your notes
        <ChevronRight size={13} />
      </button>
    </>
  );
}
