import { AccountProvider, AccountButton, useWorkspace, workspaceGuard } from "./Account";
import {ExportDialog} from "./ExportDialog";
import {buildExport,type ExportScope} from "./export";
import { HomePage } from "./HomePage";
import { ReadingView } from "./ReadingView";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  useEditor,
  useEditorState,
  getMarkRange,
  EditorContent,
} from "@tiptap/react";
import Link from "@tiptap/extension-link";
import {
  CharacterSize,
  TextColor,
  SoftHighlight,
  InlineHeading,
  selectedFontSize,
  toggleInlineHeading,
} from "./editor-formatting";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import {
  ArrowUpRight,
  ExternalLink,
  ListIndentDecrease,
  ArrowLeft,
  Plus,
  Search,
  PanelLeft,
  Expand,
  Minimize2,
  MoreHorizontal,
  Pin,
  PinOff,
  Archive,
  Trash2,
  Settings,
  Command,
  Link2,
  Sparkles,
  Check,
  ChevronRight,
  X,
  FileText,
  ArrowRight,
  Download,
  Upload,
  Sun,
  Moon,
  Monitor,
  CheckSquare,
  Bold,
  Highlighter,
  Baseline,
  Italic,
  Heading2,
  List,
  Quote,
  Code2,
  Undo2,
  Redo2,
  Lightbulb,
  GitBranch,
  Feather,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import {
  KEY,
  FONT_SIZES,
  blank,
  empty,
  label,
  textOf,
  makeNote,
  templateDoc,
  templates,
  templateOf,
  promptHints,
  parseWorkspace,
  mergeImport,
  links,
  download,
  safeHref,
  type Workspace,
  type Note,
  type Template,
  type Doc,
} from "./store";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/400-italic.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/600-italic.css";
import "@fontsource/source-sans-3/700.css";
import "@fontsource/source-sans-3/700-italic.css";
import { LibraryPanel, FolderPicker } from "./LibraryPanel";
import { ImportDialog } from "./ImportDialog";
import { DialogFrame } from "./DialogFrame";
import { importSelection } from "./importing";
import { searchNotes, words } from "./library";
import {
  LoadFailure,
  StorageConflict,
  reconcile,
} from "./repository";
import { moveNotes, removeFolder, type Folder as FolderType } from "./store";
import "./style.css";
const TitledLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      title: {
        default: null,
        renderHTML: (attrs) => ({ title: attrs.href || "" }),
      },
    };
  },
});
type Loaded = {initial:Workspace; initialLoaded:boolean; corrupt:string|null; storageUnavailable:boolean};
function WorkspaceEditor(){
  const {storage}=useWorkspace();
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  useEffect(()=>{
    let active=true;
    storage.repository.load().then(w=>{
      if(active)setLoaded({initial:w??empty(),initialLoaded:!!w,corrupt:null,storageUnavailable:false});
    }).catch(error=>{
      if(active)setLoaded({initial:empty(),initialLoaded:false,corrupt:error instanceof LoadFailure?error.raw:null,storageUnavailable:!(error instanceof LoadFailure)});
    });
    return ()=>{active=false};
  },[storage]);
  return loaded?<App {...loaded}/>:null;
}
function App({initial,initialLoaded,corrupt,storageUnavailable}:Loaded) {
  const {storage,status:driveStatus}=useWorkspace();
  const repository=storage.repository;
  const [ws, setWs] = useState(initial);
  const ref = useRef(ws);
  const dirty = useRef(false);
  const baseline = useRef<Workspace | null>(initialLoaded ? initial : null);
  const saving = useRef(false);
  const blocked = useRef(corrupt !== null || storageUnavailable);
  const [active, setActive] = useState(
    location.hash.startsWith("#note/")
      ? location.hash.slice(6)
      : ws.preferences.lastNote,
  );
  const [view, setView] = useState("all");
  const viewRef = useRef(view);
  viewRef.current = view;
  const [folderAction, setFolderAction] = useState<{
    kind: "create" | "rename" | "delete";
    folder?: FolderType;
  }>({ kind: "create" });
  const [folderName, setFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [moveDestination, setMoveDestination] = useState("inbox");
  const [importFiles, setImportFiles] = useState<File[] | undefined>();
  const [query, setQuery] = useState("");
  const [sidebar, setSidebar] = useState(true);
  const [mobileLibrary, setMobileLibrary] = useState(false);
  const [connectionTrail, setConnectionTrail] = useState<
    { id: string; scrollTop: number }[]
  >([]);
  const [focus, setFocus] = useState(false);
  const [panel, setPanel] = useState<"templates" | "links" | null>(null);
  const [modal, setModal] = useState<
    | "settings"
    | "command"
    | "link"
    | "external"
    | "folder"
    | "move"
    | "import"
    | "library"
    | null
  >(null);
  const [exportJob,setExportJob] = useState<{workspace:Workspace;scope:ExportScope}|null>(null);
  function startExport(scope: ExportScope) {
    setMenu(false);
    if (scope.kind === "note") {
      try {
        const [file] = buildExport(ref.current, scope).files;
        download(file.path, file.content, "text/markdown;charset=utf-8");
        setNotice("Markdown download started.");
      } catch {
        setNotice("Couldn’t download this note. Try exporting again.");
      }
      return;
    }
    setExportJob({workspace:ref.current,scope});
  }
  const [reading, setReading] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [shape, setShape] = useState(false);
  const [status, setStatus] = useState(
    corrupt !== null || storageUnavailable ? "Couldn’t load workspace" : "Saved on this device",
  );
  const [notice, setNotice] = useState("");
  const [undoDelete, setUndoDelete] = useState<string | null>(null);
  const [hint, setHint] = useState(!ws.notes.length);
  const [conflict, setConflict] = useState<Workspace | null>(null);
  const [recovery, setRecovery] = useState(corrupt !== null || storageUnavailable);
  const [selection, setSelection] = useState(false);
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [highlightColor, setHighlightColor] = useState("red");
  const [textColorOpen, setTextColorOpen] = useState(false);
  const [textColor, setTextColor] = useState("blue");
  const textColorRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");
  const linkSelection = useRef<{ from: number; to: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const note = ws.notes.find((n) => n.id === active);
  const currentTemplate = templateOf(note);
  const activeRef = useRef(active);
  activeRef.current = active;
  function update(fn: (w: Workspace) => Workspace) {
    const next = fn(ref.current);
    ref.current = next;
    dirty.current = true;
    setWs(next);
    setStatus(blocked.current ? "Saving paused" : "Saving");
  }
  async function save() {
    if (!dirty.current || blocked.current || saving.current) return;
    const snapshot = ref.current;
    const next = { ...snapshot, revision: crypto.randomUUID() };
    saving.current = true;
    let succeeded = false;
    try {
      await repository.save(next, baseline.current?.revision || null);
      baseline.current = next;
      if (ref.current === snapshot) {
        ref.current = next;
        dirty.current = false;
        setStatus("Saved on this device");
      }
      succeeded = true;
    } catch (error) {
      if (error instanceof StorageConflict) {
        blocked.current = true;
        setConflict(error.incoming);
        setStatus("Saving paused");
      } else setStatus("Couldn’t save");
    } finally {
      saving.current = false;
      if (succeeded && dirty.current && !blocked.current) void save();
    }
  }
  useEffect(()=>{
    workspaceGuard.flush=async()=>{
      while(saving.current)await new Promise(resolve=>setTimeout(resolve,10));
      await save();
      return !dirty.current;
    };
    return ()=>{delete workspaceGuard.flush};
  },[]);
  function changeNote(patch: Partial<Note>) {
    const id = activeRef.current;
    if (!id) {
      const n = makeNote(patch.title || "", patch.doc || blank());
      n.folderId = viewRef.current.startsWith("folder:")
        ? viewRef.current.slice(7)
        : null;
      n.lastOpenedAt = Date.now();
      activeRef.current = n.id;
      setActive(n.id);
      history.replaceState(null, "", "#note/" + n.id);
      update((w) => ({
        ...w,
        notes: [n, ...w.notes],
        preferences: { ...w.preferences, lastNote: n.id },
      }));
    } else
      update((w) => ({
        ...w,
        notes: w.notes.map((n) =>
          n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n,
        ),
      }));
  }
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      CharacterSize,
      TextColor,
      SoftHighlight,
      InlineHeading,
      TitledLink.configure({
        openOnClick: false,
        isAllowedUri: (url) => safeHref(url),
        HTMLAttributes: {
          target: "_blank",
          rel: "noopener noreferrer",
          tabindex: "0",
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        showOnlyCurrent: false,
        placeholder: ({ node, pos, editor: currentEditor }) => {
          if (node.type.name !== "paragraph") return "";
          const activeDocument =
            ref.current.notes.find((n) => n.id === activeRef.current)?.doc ||
            blank();
          const document = currentEditor.schema.nodeFromJSON(activeDocument);
          const previous =
            pos <= document.content.size
              ? document.resolve(pos).nodeBefore
              : null;
          return previous?.type.name === "heading"
            ? promptHints[previous.textContent] || "Add your thoughts…"
            : "What’s on your mind?";
        },
      }),
    ],
    content: note?.doc || blank(),
    editorProps: {
      attributes: {
        "aria-label": "Note content",
        role: "textbox",
        "aria-multiline": "true",
        spellcheck: "true",
      },
      handleKeyDown: (_view, event): boolean => {
        if (event.key !== "Tab" || !editor?.isActive("bulletList"))
          return false;
        const handled: boolean = event.shiftKey
          ? editor.commands.liftListItem("listItem")
          : editor.commands.sinkListItem("listItem");
        if (handled) event.preventDefault();
        return handled;
      },
      handleClick: (_view, _pos, event) => {
        const anchor = (event.target as HTMLElement).closest("a");
        if (anchor?.getAttribute("href")?.startsWith("#note/")) {
          event.preventDefault();
          openNote(anchor.getAttribute("href")!.slice(6), undefined, "follow");
          return true;
        }
        const href = anchor?.getAttribute("href");
        if (href && /^(https?:\/\/|mailto:)/i.test(href) && safeHref(href)) {
          event.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        copy: (view, event) => {
          const { from, to } = view.state.selection;
          if (from === to || !event.clipboardData) return false;
          let firstText = -1;
          view.state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.isText && firstText < 0) firstText = pos;
          });
          if (firstText < 0) return false;
          const range = getMarkRange(
            view.state.doc.resolve(firstText),
            view.state.schema.marks.link,
          );
          if (
            !range ||
            from > range.from ||
            to < range.to ||
            view.state.doc.textBetween(from, to, "\n").trim() !==
              view.state.doc.textBetween(range.from, range.to, "\n").trim()
          )
            return false;
          const mark = view.state.doc
            .nodeAt(range.from)
            ?.marks.find((m) => m.type.name === "link");
          const href = mark?.attrs.href;
          if (!href || !/^(https?:\/\/|mailto:)/i.test(href) || !safeHref(href))
            return false;
          const anchor = document.createElement("a");
          anchor.href = href;
          anchor.textContent = view.state.doc.textBetween(from, to);
          anchor.title = href;
          event.clipboardData.setData("text/plain", href);
          event.clipboardData.setData("text/html", anchor.outerHTML);
          event.preventDefault();
          return true;
        },
      },
    },
    onUpdate: ({ editor: e }) => changeNote({ doc: e.getJSON() as Doc }),
    onSelectionUpdate: ({ editor: e }) => {
      setSelection(!e.state.selection.empty);
      setShape(false);
    },
  });
  const formatting = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      textColor: e?.getAttributes("textColor").color || "default",
      bold: e?.isActive("bold") || false,
      italic: e?.isActive("italic") || false,
      highlight: e?.isActive("highlight") || false,
      highlightColor: e?.getAttributes("highlight").color,
      heading: e?.isActive("inlineHeading") || e?.isActive("heading") || false,
      fontSize: selectedFontSize(e, 18),
      bullet: e?.isActive("bulletList") || false,
      task: e?.isActive("taskList") || false,
      quote: e?.isActive("blockquote") || false,
      code: e?.isActive("codeBlock") || false,
      link: e?.isActive("link") || false,
    }),
  });
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);
  useEffect(() => {
    if (!highlightOpen) return;
    const close = (event: PointerEvent) => {
      if (!highlightRef.current?.contains(event.target as Node))
        setHighlightOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [highlightOpen]);
  useEffect(() => {
    if (!textColorOpen) return;
    const close = (event: PointerEvent) => {
      if (!textColorRef.current?.contains(event.target as Node)) setTextColorOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [textColorOpen]);
  function applyTextColor(color: string) {
    if (!editor) return;
    syncWritingSelection();
    if (color === "default") editor.chain().focus().unsetMark("textColor").run();
    else editor.chain().focus().setMark("textColor", { color }).run();
  }
  function applyHighlight(color: string, toggle = true) {
    if (!editor) return;
    syncWritingSelection();
    const { empty, to } = editor.state.selection;
    if (toggle && editor.isActive("highlight")) {
      editor.chain().focus().unsetMark("highlight").run();
    } else {
      editor.chain().focus().setMark("highlight", { color }).run();
    }
    if (!empty) editor.commands.setTextSelection(to);
  }
  function syncWritingSelection() {
    if (!editor) return;
    const selection = window.getSelection();
    if (
      !selection?.anchorNode ||
      !selection.focusNode ||
      !editor.view.dom.contains(selection.anchorNode) ||
      !editor.view.dom.contains(selection.focusNode)
    )
      return;
    const anchor = editor.view.posAtDOM(
      selection.anchorNode,
      selection.anchorOffset,
    );
    const head = editor.view.posAtDOM(
      selection.focusNode,
      selection.focusOffset,
    );
    const from = Math.min(anchor, head),
      to = Math.max(anchor, head);
    if (
      editor.state.selection.from !== from ||
      editor.state.selection.to !== to
    )
      editor.commands.setTextSelection({ from, to });
  }
  function bulletAction() {
    if (!editor) return;
    if (editor.isActive("bulletList")) {
      while (
        editor.isActive("bulletList") &&
        editor.commands.liftListItem("listItem")
      ) {
        // Lift through each nesting level until the selection is plain text.
      }
      editor.commands.focus();
    } else editor.chain().focus().toggleBulletList().run();
  }
  function openExternalLink() {
    if (!editor) return;
    const selection = editor.state.selection;
    const range = getMarkRange(selection.$from, editor.schema.marks.link);
    const href = editor.getAttributes("link").href as string | undefined;
    const external = href && /^(https?:\/\/|mailto:)/i.test(href);
    const chosen =
      external && range ? range : { from: selection.from, to: selection.to };
    linkSelection.current = chosen;
    setLinkTitle(editor.state.doc.textBetween(chosen.from, chosen.to, " "));
    setLinkUrl(external ? href : "");
    setLinkError("");
    setModal("external");
  }
  function normalizedLink() {
    const raw = linkUrl.trim();
    if (!raw) throw new Error("Enter a website URL.");
    const value = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : "https://" + raw;
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname)
      throw new Error("Use a valid http:// or https:// website address.");
    return url.href;
  }
  function submitExternalLink(event: React.FormEvent) {
    event.preventDefault();
    if (!editor || !linkSelection.current) return;
    try {
      const href = normalizedLink();
      editor
        .chain()
        .focus()
        .insertContentAt(linkSelection.current, {
          type: "text",
          text: linkTitle.trim() || href,
          marks: [
            {
              type: "link",
              attrs: { href, target: "_blank", rel: "noopener noreferrer" },
            },
          ],
        })
        .command(({ tr }) => {
          tr.removeStoredMark(editor.schema.marks.link);
          return true;
        })
        .run();
      setModal(null);
    } catch (error) {
      setLinkError(
        error instanceof Error
          ? error.message
          : "Enter a valid website address.",
      );
    }
  }
  async function copyExternalLink() {
    try {
      await navigator.clipboard.writeText(normalizedLink());
      setNotice("Link address copied.");
    } catch {
      setLinkError(
        "Could not copy. Select the URL field and copy it directly.",
      );
    }
  }
  const openNote = (
    id: string | null,
    searchQuery?: string,
    navigation?: "follow" | "back",
  ) => {
    if (
      navigation === "follow" &&
      id &&
      activeRef.current &&
      id !== activeRef.current
    ) {
      if (!ref.current.notes.some((n) => n.id === id && !n.trashed)) {
        setNotice("That connected note is unavailable.");
        return;
      }
      const scrollTop =
        document.querySelector(".writing-scroll")?.scrollTop || 0;
      const sourceId = activeRef.current;
      setConnectionTrail((trail) => [...trail, { id: sourceId, scrollTop }]);
    } else if (!navigation) setConnectionTrail([]);
    save();
    activeRef.current = id;
    setActive(id);
    setMobileLibrary(false);
    setMenu(false);
    setShape(false);
    requestAnimationFrame(() =>
      document.querySelector(".writing-scroll")?.scrollTo(0, 0),
    );
    editor?.commands.setContent(
      ref.current.notes.find((n) => n.id === id)?.doc || blank(),
      { emitUpdate: false },
    );
    history.replaceState(
      null,
      "",
      id ? "#note/" + id : location.pathname + location.search,
    );
    update((w) => ({
      ...w,
      notes: w.notes.map((n) =>
        n.id === id ? { ...n, lastOpenedAt: Date.now() } : n,
      ),
      preferences: { ...w.preferences, lastNote: id },
    }));
    if (searchQuery)
      requestAnimationFrame(() => {
        const terms = words(searchQuery);
        let match: { from: number; to: number } | undefined;
        editor?.state.doc.descendants((node, pos) => {
          if (match) return false;
          if (node.isTextblock) {
            const index = terms
              .map((t) => ({
                term: t,
                index: node.textContent.toLocaleLowerCase().indexOf(t),
              }))
              .filter((x) => x.index >= 0)
              .sort((a, b) => a.index - b.index)[0];
            if (index)
              match = {
                from: pos + 1 + index.index,
                to: pos + 1 + index.index + index.term.length,
              };
          }
          if (
            !match &&
            node.isText &&
            node.marks.some(
              (m) =>
                m.type.name === "link" &&
                terms.some((t) =>
                  (m.attrs.href || "").toLocaleLowerCase().includes(t),
                ),
            )
          )
            match = { from: pos, to: pos + node.nodeSize };
        });
        if (match && editor) {
          editor.commands.setTextSelection(match);
          const target = editor.view.domAtPos(match.from).node;
          const element =
            target instanceof HTMLElement ? target : target.parentElement;
          element?.scrollIntoView({ block: "center" });
          element?.classList.add("search-hit");
          setTimeout(() => element?.classList.remove("search-hit"), 2500);
        }
      });
  };
  function backToConnection() {
    const previous = connectionTrail[connectionTrail.length - 1];
    if (!previous) return;
    setConnectionTrail((trail) => trail.slice(0, -1));
    if (!ref.current.notes.some((n) => n.id === previous.id && !n.trashed)) {
      setNotice("The previous note is unavailable.");
      return;
    }
    openNote(previous.id, undefined, "back");
    requestAnimationFrame(() =>
      document
        .querySelector(".writing-scroll")
        ?.scrollTo(0, previous.scrollTop),
    );
  }
  function newNote(type?: Template) {
    const n = makeNote(
      type ? templates[type].name : "",
      type ? templateDoc(type) : blank(),
    );
    if (type) n.template = type;
    n.folderId = viewRef.current.startsWith("folder:")
      ? viewRef.current.slice(7)
      : null;
    update((w) => ({ ...w, notes: [n, ...w.notes] }));
    openNote(n.id);
    setView(n.folderId ? "folder:" + n.folderId : "inbox");
    setQuery("");
    setModal(null);
    setPanel(null);
    setTimeout(() => {
      editor?.commands.focus(
        type ? (editor.state.doc.firstChild?.nodeSize || 0) + 1 : "end",
        { scrollIntoView: false },
      );
      document.querySelector(".writing-scroll")?.scrollTo(0, 0);
    }, 0);
  }
  useEffect(() => {
    const id = activeRef.current;
    if (id && ref.current.notes.some((n) => n.id === id))
      update((w) => ({
        ...w,
        notes: w.notes.map((n) =>
          n.id === id ? { ...n, lastOpenedAt: Date.now() } : n,
        ),
      }));
  }, []);
  useEffect(() => {
    const timer = setTimeout(save, 400);
    return () => clearTimeout(timer);
  }, [ws]);
  useEffect(() => {
    const flush = () => save();
    const hash = () => {
      if (location.hash.startsWith("#note/"))
        openNote(location.hash.slice(6));
    };
    const stopObserving = repository.observe(
      (incoming) => {
        if (storageUnavailable || incoming.revision === baseline.current?.revision) return;
        if (dirty.current) {
          blocked.current = true;
          setConflict(incoming);
          setStatus("Saving paused");
        } else {
          baseline.current = incoming;
          ref.current = incoming;
          setWs(incoming);
          editor?.commands.setContent(
            incoming.notes.find((n) => n.id === activeRef.current)?.doc ||
              blank(),
            { emitUpdate: false },
          );
        }
      },
      () =>
        setNotice(
          "Another tab changed or removed unreadable data. Your current notes are still here.",
        ),
    );
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    window.addEventListener("hashchange", hash);

    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("hashchange", hash);
      stopObserving();
    };
  }, [editor]);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: light)");
    const theme = () => {
      const resolved =
        ws.preferences.theme === "system"
          ? media.matches
            ? "light"
            : "dark"
          : ws.preferences.theme;
      document.documentElement.dataset.theme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "light" ? "#faf8f5" : "#191a20");
    };
    theme();
    media.addEventListener("change", theme);
    return () => media.removeEventListener("change", theme);
  }, [ws.preferences.theme]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setModal((m) => (m === "command" ? null : "command"));
        setPalette("");
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setFocus((v) => !v);
      }
      if (e.key === "Escape") {
        setModal(null);
        setMenu(false);
        setShape(false);
        setPanel(null);
        setFocus(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => {
      const dialog = document.querySelector('[role="dialog"]');
      (
        (dialog?.querySelector('input:not([type="checkbox"])') ||
          dialog?.querySelector("button")) as HTMLElement
      )?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (previous?.isConnected) previous.focus();
    };
  }, [modal]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  function extract(decision = false) {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to, "\n");
    if (!selected.trim()) return;
    const n = makeNote(
      decision
        ? "Decision: " + selected.slice(0, 45)
        : selected.split("\n")[0].slice(0, 60),
      decision
        ? templateDoc("decision", selected)
        : {
            type: "doc",
            content: selected.split("\n").map((text) => ({
              type: "paragraph",
              content: [{ type: "text", text }],
            })),
          },
    );
    update((w) => ({ ...w, notes: [n, ...w.notes] }));
    editor
      .chain()
      .focus()
      .insertContentAt(to, [
        { type: "text", text: " → " },
        {
          type: "text",
          text: label(n),
          marks: [{ type: "link", attrs: { href: "#note/" + n.id } }],
        },
      ])
      .run();
    setShape(false);
    setNotice(
      "Linked note created. Undo removes the inserted link; the new note stays in your library.",
    );
  }
  function insertLink(n: Note) {
    editor
      ?.chain()
      .focus()
      .insertContent({
        type: "text",
        text: label(n),
        marks: [{ type: "link", attrs: { href: "#note/" + n.id } }],
      })
      .run();
    setModal(null);
  }
  function deleteNote(n: Note) {
    patch(n, { trashed: true });
    if (activeRef.current === n.id) {
      const next = ref.current.notes.find(
        (other) => other.id !== n.id && !other.trashed && !other.archived,
      );
      openNote(next?.id || null);
    }
    setUndoDelete(n.id);
    setNotice(`“${label(n)}” moved to Trash.`);
  }
  function restoreDeletedNote() {
    const deleted = ref.current.notes.find((n) => n.id === undoDelete);
    if (deleted) {
      patch(deleted, { trashed: false });
      openNote(deleted.id);
    }
    setUndoDelete(null);
    setNotice("Note restored.");
  }
  function patch(n: Note, p: Partial<Note>) {
    update((w) => ({
      ...w,
      notes: w.notes.map((x) => (x.id === n.id ? { ...x, ...p } : x)),
    }));
    setMenu(false);
  }
  async function exportAll() {
    download(
      "pagekind-backup-" + new Date().toISOString().slice(0, 10) + ".json",
      await repository.export(ref.current),
    );
    setNotice("Workspace backup downloaded.");
  }
  function importFile(file?: File) {
    if (!file) return;
    setImportFiles([file]);
    setModal("import");
    if (input.current) input.current.value = "";
  }
  function startImport() {
    setImportFiles(undefined);
    setModal("import");
  }
  function showFolder(
    kind: "create" | "rename" | "delete",
    folder?: FolderType,
  ) {
    setFolderAction({ kind, folder });
    setFolderName(folder?.name || "");
    setFolderError("");
    setModal("folder");
  }
  function commitFolder(event: React.FormEvent) {
    event.preventDefault();
    const { kind, folder } = folderAction;
    if (kind === "delete" && folder) {
      update((w) => removeFolder(w, folder.id));
      if (view === "folder:" + folder.id) setView("inbox");
      setModal(null);
      setNotice("Folder deleted. Its notes are in Inbox.");
      return;
    }
    const name = folderName.trim();
    if (!name) {
      setFolderError("Give this folder a name.");
      return;
    }
    if (
      ref.current.folders.some(
        (f) =>
          f.id !== folder?.id &&
          f.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      setFolderError("A folder with this name already exists.");
      return;
    }
    if (kind === "rename" && folder)
      update((w) => ({
        ...w,
        folders: w.folders.map((f) =>
          f.id === folder.id ? { ...f, name, updatedAt: Date.now() } : f,
        ),
      }));
    else {
      const created = {
        id: crypto.randomUUID(),
        name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      update((w) => ({ ...w, folders: [...w.folders, created] }));
      setView("folder:" + created.id);
      setQuery("");
    }
    setModal(null);
  }
  function move(ids: string[], folderId: string | null) {
    update((w) => moveNotes(w, ids, folderId));
    setNotice(
      `${ids.length === 1 ? "Note" : ids.length + " notes"} moved to ${ref.current.folders.find((f) => f.id === folderId)?.name || "Inbox"}.`,
    );
  }
  function showMove(ids: string[]) {
    setMoveIds(ids);
    setMoveDestination(
      ref.current.notes.find((n) => n.id === ids[0])?.folderId || "inbox",
    );
    setMenu(false);
    setModal("move");
  }
  const back = note
    ? ws.notes.filter(
        (n) => !n.trashed && n.id !== note.id && links(n.doc).includes(note.id),
      )
    : [];
  const outgoing = note ? [...new Set(links(note.doc))] : [];
  const wordCount = textOf(note?.doc || blank())
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const iconButton = (
    Icon: typeof Plus,
    name: string,
    action: () => void,
    extra = "",
    pressed?: boolean,
  ) => (
    <button
      className={"icon-button " + extra + (pressed ? " active" : "")}
      title={name}
      aria-label={name}
      aria-pressed={pressed}
      onClick={action}
    >
      <Icon size={18} />
    </button>
  );
  const libraryPanel = (
    <LibraryPanel
      workspace={ws}
      view={view}
      onView={setView}
      active={active}
      query={query}
      onQuery={setQuery}
      onOpen={(id, search) => {
        openNote(id, search);
        if (modal === "library") setModal(null);
      }}
      onPatch={patch}
      onDelete={deleteNote}
      onExport={startExport}
      onBulkDelete={(ids) => {
        const chosen = new Set(ids);
        update((w) => ({
          ...w,
          notes: w.notes.map((n) =>
            chosen.has(n.id) && !n.trashed
              ? { ...n, trashed: true, updatedAt: Date.now() }
              : n,
          ),
        }));
        if (activeRef.current && chosen.has(activeRef.current)) {
          const next = ref.current.notes.find(
            (n) => !n.trashed && !n.archived && !chosen.has(n.id),
          );
          openNote(next?.id || null);
        }
        setUndoDelete(null);
        setNotice(
          `${ids.length} ${ids.length === 1 ? "note" : "notes"} moved to Trash.`,
        );
      }}
      onMove={move}
      onFolder={showFolder}
      onImport={startImport}
      onExpand={modal === "library" ? undefined : () => setModal("library")}
    />
  );
  return (
    <div
      className={`app ${focus ? "is-focused" : ""} ${!sidebar ? "sidebar-hidden" : ""} ${mobileLibrary ? "mobile-library" : ""}`}
      style={
        {
          "--editor-font-size": "18px",
        } as React.CSSProperties
      }
    >
      {exportJob && <ExportDialog {...exportJob} close={(success) => {
        setExportJob(null);
        if (success) {
          setModal(null);
          setNotice("Markdown ZIP download started.");
        }
      }} />}
      {reading && note && editor && <ReadingView id={note.id} title={label(note)} html={editor.getHTML()}
        onClose={() => setReading(false)} onOpen={id => openNote(id, undefined, "follow")} />}
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => importFile(e.target.files?.[0])}
      />
      {!focus && sidebar && (
        <aside className="sidebar">
          <a className="brand" href="#" aria-label="Pagekind home" onClick={() => save()}>
            <span className="brand-mark">✳</span>
            <span>
              pagekind<span className="brand-dot">.</span>
            </span>
            <span className="edition">PERSONAL SPACE</span>
          </a>
          <button className="new-note" onClick={() => newNote()}>
            <Plus size={18} /> New thought <span>＋</span>
          </button>
          {modal !== "library" && libraryPanel}
          <button
            className="template-card"
            onClick={() => setPanel(panel === "templates" ? null : "templates")}
          >
            <span className="small-spark">
              <Sparkles size={18} />
            </span>
            <span>
              A place to begin<small>Try a thinking template</small>
            </span>
            <ArrowUpRight size={16} />
          </button>
          <div className="sidebar-footer">
            {iconButton(Settings, "Settings", () => setModal("settings"))}
          </div>
          <div className="local-indicator">
            <span /> {driveStatus.length > 32 ? "Review Drive sync in Account" : driveStatus || "Yours. On this device."}
          </div>
        </aside>
      )}
      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            {connectionTrail.length > 0 && (
              <button className="connection-back" onClick={backToConnection}>
                <ArrowLeft size={16} /> <span>Go back</span>
              </button>
            )}
            {iconButton(PanelLeft, "Toggle library", () => {
              if (innerWidth <= 760) {
                setSidebar(true);
                setMobileLibrary((v) => !v);
              } else setSidebar((v) => !v);
            })}
            <span className="desktop-only">My space</span>
            <ChevronRight size={13} />
            <span>
              {note?.archived
                ? "Archive"
                : note?.trashed
                  ? "Trash"
                  : "Thoughts"}
            </span>
          </div>
          <div className="top-actions">
            <span
              className={
                "save-state " + (status.includes("Couldn’t") ? "error" : "")
              }
            >
              <span />
              {status === "Saved on this device" && driveStatus
                ? driveStatus.length > 32 ? "Review Drive sync" : driveStatus
                : status}
            </span>
            <button
              className={"focus-button " + (focus ? "active" : "")}
              aria-label={focus ? "Exit focus" : "Focus"}
              onClick={() => setFocus((v) => !v)}
            >
              {focus ? <Minimize2 size={16} /> : <Expand size={16} />}
              <span>{focus ? "Exit focus" : "Focus"}</span>
            </button>
            <div className="menu-anchor" ref={menuRef}>
              {iconButton(MoreHorizontal, "Note actions", () =>
                setMenu((v) => !v),
              )}
              {menu && (
                <div className="dropdown note-menu">
                  {note ? (
                    <>
                      <button onClick={() => { setMenu(false); setReading(true); }}>
                        <FileText size={15} /> Read mode
                      </button>
                      <button onClick={() => showMove([note.id])}>
                        <ArrowRight size={15} />
                        Move to folder
                      </button>
                      <button
                        onClick={() => patch(note, { pinned: !note.pinned })}
                      >
                        <Pin size={15} />
                        {note.pinned ? "Unpin" : "Pin"} note
                      </button>
                      <button
                        onClick={() => {
                          const n = {
                            ...note,
                            id: crypto.randomUUID(),
                            title: label(note) + " (copy)",
                            createdAt: Date.now(),
                            updatedAt: Date.now(),
                            trashed: false,
                          };
                          update((w) => ({ ...w, notes: [n, ...w.notes] }));
                          openNote(n.id);
                        }}
                      >
                        <FileText size={15} />
                        Duplicate
                      </button>
                      <button
                        onClick={() =>
                          patch(note, { archived: !note.archived })
                        }
                      >
                        <Archive size={15} />
                        {note.archived ? "Unarchive" : "Archive"}
                      </button>
                      <button
                        onClick={() => startExport({kind:"note", id:note.id})}
                      >
                        <Download size={15} />
                        Export Markdown
                      </button>
                      <button
                        onClick={() =>
                          download(
                            label(note) + ".txt",
                            textOf(note.doc),
                            "text/plain",
                          )
                        }
                      >
                        <Download size={15} />
                        Export plain text
                      </button>
                      <button
                        onClick={() => patch(note, { trashed: !note.trashed })}
                      >
                        <Trash2 size={15} />
                        {note.trashed ? "Restore note" : "Move to trash"}
                      </button>
                      {note.trashed && (
                        <button
                          className="danger"
                          onClick={() => {
                            if (
                              confirm(
                                storage.workspaceId
                                  ? "Remove this note from Pagekind? Earlier synced versions will remain in Google Drive."
                                  : "Permanently delete this note? This cannot be undone.",
                              )
                            ) {
                              update((w) => ({
                                ...w,
                                notes: w.notes.filter((n) => n.id !== note.id),
                              }));
                              openNote(null);
                            }
                          }}
                        >
                          {storage.workspaceId ? "Remove from Pagekind" : "Delete permanently"}
                        </button>
                      )}
                    </>
                  ) : (
                    <button onClick={() => newNote()}>New thought</button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        {hint && !focus && (
          <div className="welcome-strip">
            <span>
              <span className="tiny-spark">✳</span> A little space for your next
              big thought.
            </span>
            <button
              onClick={() => {
                setHint(false);
                setModal("settings");
              }}
            >
              Saved on your device <ArrowUpRight size={13} />
            </button>
            {iconButton(X, "Dismiss welcome", () => setHint(false))}
          </div>
        )}
        {(recovery || conflict || status === "Couldn’t save") && (
          <div className="recovery" role="alert">
            {recovery && storageUnavailable ? (
              <>
                <span>Browser storage couldn’t open. Your saved notes haven’t been replaced. Download any new writing before reloading.</span>
                <button onClick={exportAll}>Download backup</button>
                <button onClick={() => location.reload()}>Reload</button>
              </>
            ) : recovery ? (
              <>
                <span>
                  Your saved workspace couldn’t be read. Download it before
                  starting fresh.
                </span>
                <button
                  onClick={() =>
                    download("pagekind-recovery.txt", corrupt ?? "", "text/plain")
                  }
                >
                  Download original
                </button>
                <button
                  onClick={async () => {
                    try {
                      await repository.reset();
                      blocked.current = false;
                      setRecovery(false);
                      baseline.current = null;
                      update(() => empty());
                      openNote(null);
                    } catch {
                      setNotice(
                        "Browser storage is unavailable. Download your current notes before closing.",
                      );
                    }
                  }}
                >
                  Start fresh
                </button>
              </>
            ) : conflict ? (
              <>
                <span>
                  Another tab changed this workspace. Saving is paused.
                </span>
                <button
                  onClick={() => {
                    const { workspace: preserved, copies } = reconcile(
                      baseline.current,
                      ref.current,
                      conflict,
                    );
                    baseline.current = conflict;
                    blocked.current = false;
                    setConflict(null);
                    update(() => preserved);
                    openNote(
                      copies.get(activeRef.current || "") || activeRef.current,
                    );
                    setNotice(
                      copies.size
                        ? `${copies.size} conflicting ${copies.size === 1 ? "note was" : "notes were"} kept as local copies.`
                        : "Changes from both tabs were combined.",
                    );
                  }}
                >
                  Keep local copies & merge
                </button>
                <button
                  onClick={() => {
                    blocked.current = false;
                    dirty.current = false;
                    ref.current = conflict;
                    baseline.current = conflict;
                    setWs(conflict);
                    editor?.commands.setContent(
                      conflict.notes.find((n) => n.id === active)?.doc ||
                        blank(),
                      { emitUpdate: false },
                    );
                    setConflict(null);
                    setStatus("Saved on this device");
                  }}
                >
                  Use other tab
                </button>
              </>
            ) : (
              <>
                <span>
                  Changes are in memory, but could not be saved to this browser.
                </span>
                <button onClick={exportAll}>Download backup</button>
                <button onClick={save}>Retry</button>
              </>
            )}
          </div>
        )}
        {active && !note ? (
          <div className="missing">
            <FileText size={32} />
            <h1>This thought isn’t on this device.</h1>
            <p>Notes stay in the browser where you created them.</p>
            <button className="primary" onClick={() => openNote(null)}>
              Back to writing
            </button>
          </div>
        ) : (
          <div className="workspace">
            <div className="writing-scroll">
              <article
                className={
                  "writing " + (currentTemplate ? "template-writing" : "")
                }
              >
                {note && (
                  <button
                    className="note-location"
                    onClick={() => showMove([note.id])}
                    title="Move this note to a folder"
                  >
                    {ws.folders.find((f) => f.id === note.folderId)?.name ||
                      "Inbox"}
                    <ChevronRight size={13} />
                  </button>
                )}
                <div className="eyebrow">
                  <span className="eyebrow-line" />
                  {currentTemplate
                    ? "A LITTLE STRUCTURE. A CLEARER MIND."
                    : note
                      ? "A THOUGHT IN PROGRESS"
                      : "MAKE ROOM FOR AN IDEA"}
                  {note?.pinned && <Pin size={12} />}
                </div>
                <input
                  ref={titleInput}
                  className="note-title"
                  aria-label="Note title"
                  placeholder="Add a title…"
                  value={note?.title || ""}
                  onChange={(e) => changeNote({ title: e.target.value })}
                />
                <div className="note-meta">
                  <span>
                    {new Date(note?.createdAt || Date.now()).toLocaleDateString(
                      undefined,
                      { month: "long", day: "numeric", year: "numeric" },
                    )}
                  </span>
                  <span className="meta-dot">·</span>
                  <span>
                    {note?.trashed
                      ? "In trash"
                      : note?.archived
                        ? "Archived"
                        : "Just you and your thoughts"}
                  </span>
                </div>
                {currentTemplate && (
                  <div className="template-intro">
                    <span className="template-badge">
                      <Sparkles size={13} /> THINKING TEMPLATE
                    </span>
                    <p>{templates[currentTemplate].description}</p>
                    <span>Take your time. Start anywhere.</span>
                  </div>
                )}
                <div
                  className="editor-toolbar"
                  role="toolbar"
                  aria-label="Formatting"
                  onMouseDown={(e) => {
                    if ((e.target as HTMLElement).closest("button"))
                      e.preventDefault();
                  }}
                >
                  {focus && iconButton(Minimize2, "Exit focus", () => setFocus(false))}
                  {iconButton(
                    Bold,
                    "Bold",
                    () => editor?.chain().focus().toggleBold().run(),
                    "",
                    formatting?.bold,
                  )}
                  {iconButton(
                    Italic,
                    "Italic",
                    () => editor?.chain().focus().toggleItalic().run(),
                    "",
                    formatting?.italic,
                  )}
                  <div className="highlight-control text-color-control" ref={textColorRef}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        setTextColorOpen(false);
                        event.stopPropagation();
                      }
                    }}>
                    <button className="icon-button" aria-label="Apply text color" title="Apply text color"
                      data-text-color={textColor} onClick={() => applyTextColor(textColor)}>
                      <Baseline size={18} />
                    </button>
                    <button className="highlight-menu-button" aria-label="Choose text color" title="Choose text color"
                      aria-expanded={textColorOpen} onClick={() => {
                        syncWritingSelection();
                        setTextColorOpen(v => !v);
                      }}>▾</button>
                    {textColorOpen && (
                      <div className="highlight-palette text-color-palette" role="group" aria-label="Text colors">
                        {[["default", "Default text color"], ["blue", "Ink blue"], ["green", "Forest green"],
                          ["red", "Muted red"], ["purple", "Plum"], ["brown", "Warm brown"]].map(([color, name]) => (
                          <button key={color} className="highlight-swatch text-color-swatch" data-text-color={color}
                            aria-label={name} title={name} aria-pressed={textColor === color}
                            onClick={() => {
                              setTextColor(color);
                              applyTextColor(color);
                              setTextColorOpen(false);
                            }} />
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    className="highlight-control"
                    ref={highlightRef}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        setHighlightOpen(false);
                        event.stopPropagation();
                      }
                    }}
                  >
                    <button
                      className="icon-button"
                      aria-label="Highlight text"
                      title="Highlight text"
                      data-color={highlightColor}
                      aria-pressed={formatting?.highlight}
                      onClick={() => applyHighlight(highlightColor)}
                    >
                      <Highlighter size={18} />
                    </button>
                    <button
                      className="highlight-menu-button"
                      aria-label="Choose highlight color"
                      title="Choose highlight color"
                      aria-expanded={highlightOpen}
                      onClick={() => {
                        syncWritingSelection();
                        setHighlightOpen((v) => !v);
                      }}
                    >
                      ▾
                    </button>
                    {highlightOpen && (
                      <div
                        className="highlight-palette"
                        role="group"
                        aria-label="Highlight colors"
                      >
                        {(
                          [
                            ["red", "Soft red"],
                            ["amber", "Soft amber"],
                            ["sage", "Sage"],
                            ["rose", "Dusty rose"],
                            ["lavender", "Lavender"],
                          ] as const
                        ).map(([color, name]) => (
                          <button
                            key={color}
                            className="highlight-swatch"
                            data-color={color}
                            aria-label={name}
                            title={name}
                            aria-pressed={highlightColor === color}
                            onClick={() => {
                              setHighlightColor(color);
                              if (editor && !editor.state.selection.empty)
                                applyHighlight(color, false);
                              setHighlightOpen(false);
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  {iconButton(
                    Heading2,
                    "Heading",
                    () => {
                      if (editor) toggleInlineHeading(editor);
                    },
                    "",
                    formatting?.heading,
                  )}
                  <span className="toolbar-divider" />
                  {iconButton(
                    List,
                    "Bullet list",
                    bulletAction,
                    "",
                    formatting?.bullet,
                  )}
                  {formatting?.bullet &&
                    iconButton(ListIndentDecrease, "Outdent bullet", () =>
                      editor?.chain().focus().liftListItem("listItem").run(),
                    )}
                  {iconButton(
                    CheckSquare,
                    "Task list",
                    () => editor?.chain().focus().toggleTaskList().run(),
                    "",
                    formatting?.task,
                  )}
                  {iconButton(
                    Quote,
                    "Quote",
                    () => {
                      if (!editor) return;
                      const { from, to } = editor.state.selection;
                      editor
                        .chain()
                        .focus()
                        .setTextSelection({ from, to })
                        .toggleBlockquote()
                        .run();
                    },
                    "",
                    formatting?.quote,
                  )}
                  {iconButton(
                    Code2,
                    "Code block",
                    () => editor?.chain().focus().toggleCodeBlock().run(),
                    "",
                    formatting?.code,
                  )}
                  {iconButton(
                    ExternalLink,
                    "Insert external link",
                    openExternalLink,
                    "",
                    formatting?.link,
                  )}
                  {iconButton(Link2, "Link a note", () => {
                    setPalette("");
                    setModal("link");
                  })}
                  {iconButton(Undo2, "Undo", () =>
                    editor?.chain().focus().undo().run(),
                  )}
                  {iconButton(Redo2, "Redo", () =>
                    editor?.chain().focus().redo().run(),
                  )}
                  <label className="font-size-control">
                    Size
                    <select
                      aria-label="Writing font size"
                      value={formatting?.fontSize ?? 18}
                      onPointerDown={syncWritingSelection}
                      onFocus={syncWritingSelection}
                      onChange={(e) => {
                        if (!editor) return;
                        syncWritingSelection();
                        editor.commands.setMark("fontSize", {
                          size: Number(e.target.value),
                        });
                        editor.view.focus();
                      }}
                    >
                      {formatting?.fontSize === "mixed" && (
                        <option value="mixed" disabled>
                          Mixed
                        </option>
                      )}
                      {FONT_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size} px
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="shape-anchor">
                    <button
                      className={
                        "shape-button " + (selection ? "available" : "")
                      }
                      disabled={!selection}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setShape((v) => !v)}
                    >
                      <Sparkles size={14} />
                      <span>Shape this thought</span>
                    </button>
                    {shape && (
                      <div className="dropdown shape-menu">
                        <div className="menu-label">GIVE IT A DIRECTION</div>
                        <button
                          onClick={() => {
                            editor?.chain().focus().toggleTaskList().run();
                            setShape(false);
                          }}
                        >
                          <CheckSquare size={16} />
                          <span>
                            Make a task
                            <small>Turn a thought into an action</small>
                          </span>
                        </button>
                        <button onClick={() => extract()}>
                          <Link2 size={16} />
                          <span>
                            Extract a linked note
                            <small>Give this idea its own space</small>
                          </span>
                        </button>
                        <button onClick={() => extract(true)}>
                          <GitBranch size={16} />
                          <span>
                            Explore a decision
                            <small>Look at the possibilities</small>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <EditorContent editor={editor} />
                {!note && !focus && (
                  <div className="starting-points">
                    <div className="starting-label">
                      A BLANK PAGE. ENDLESS POSSIBILITIES.
                    </div>
                    <div className="starter-options">
                      <button onClick={() => newNote("plan")}>
                        <Lightbulb size={18} />
                        <span>Grow an idea</span>
                        <ArrowUpRight size={14} />
                      </button>
                      <button onClick={() => newNote("decision")}>
                        <GitBranch size={18} />
                        <span>Think it through</span>
                        <ArrowUpRight size={14} />
                      </button>
                      <button onClick={() => newNote("unpack")}>
                        <Feather size={18} />
                        <span>Clear your mind</span>
                        <ArrowUpRight size={14} />
                      </button>
                    </div>
                    <button
                      className="example-link"
                      onClick={() => {
                        const n = makeNote(
                          "Small beginnings, big possibilities",
                          {
                            type: "doc",
                            content: [
                              {
                                type: "paragraph",
                                content: [
                                  {
                                    type: "text",
                                    text: "Every good idea starts somewhere. This is a place to catch yours before it disappears.",
                                  },
                                ],
                              },
                              {
                                type: "heading",
                                attrs: { level: 2 },
                                content: [
                                  { type: "text", text: "A little experiment" },
                                ],
                              },
                              {
                                type: "paragraph",
                                content: [
                                  {
                                    type: "text",
                                    text: "What if I made a little room each morning to write down one thing I want to explore?",
                                  },
                                ],
                              },
                              {
                                type: "paragraph",
                                content: [
                                  {
                                    type: "text",
                                    text: "Select this sentence, then try “Shape this thought” to give it a new direction.",
                                  },
                                ],
                              },
                              {
                                type: "taskList",
                                content: [
                                  {
                                    type: "taskItem",
                                    attrs: { checked: false },
                                    content: [
                                      {
                                        type: "paragraph",
                                        content: [
                                          {
                                            type: "text",
                                            text: "Make room for the first idea",
                                          },
                                        ],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        );
                        update((w) => ({ ...w, notes: [n, ...w.notes] }));
                        openNote(n.id);
                      }}
                    >
                      Or take a peek at an example <ArrowRight size={13} />
                    </button>
                  </div>
                )}
              </article>
            </div>
            {!focus && panel && (
              <aside className="context-panel">
                <div className="panel-title">
                  <span>
                    {panel === "templates"
                      ? "A place to begin"
                      : "Connected thoughts"}
                  </span>
                  {iconButton(X, "Close panel", () => setPanel(null))}
                </div>
                {panel === "templates" ? (
                  <>
                    <p className="panel-intro">
                      A little structure. A clearer perspective. Start with a
                      prompt and make it yours.
                    </p>
                    {Object.entries(templates).map(([key, t]) => (
                      <button
                        className="template-option"
                        key={key}
                        onClick={() => newNote(key as Template)}
                      >
                        <Sparkles size={18} />
                        <strong>{t.name}</strong>
                        <p>{t.description}</p>
                        <span>
                          Start writing <ArrowRight size={14} />
                        </span>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <button
                      className="link-note-button"
                      onClick={() => {
                        setModal("link");
                        setPalette("");
                      }}
                    >
                      <Plus size={16} />
                      Link a thought
                    </button>
                    <h4>LINKS FROM THIS NOTE</h4>
                    {outgoing.length ? (
                      outgoing.map((id) => {
                        const n = ws.notes.find((n) => n.id === id);
                        return (
                          <button
                            className="connected"
                            key={id}
                            onClick={() => openNote(id, undefined, "follow")}
                          >
                            <Link2 size={15} />
                            {n ? label(n) : "Missing note"}
                            <ArrowUpRight size={14} />
                          </button>
                        );
                      })
                    ) : (
                      <p className="panel-intro">
                        Ideas don’t have to stand alone. Link another thought to
                        make a connection.
                      </p>
                    )}
                    <h4>LINKS TO THIS NOTE</h4>
                    {back.length ? (
                      back.map((n) => (
                        <button
                          className="connected"
                          key={n.id}
                          onClick={() => openNote(n.id, undefined, "follow")}
                        >
                          {label(n)}
                          <ArrowUpRight size={14} />
                        </button>
                      ))
                    ) : (
                      <p className="panel-intro">
                        Notes that link here will appear here.
                      </p>
                    )}
                  </>
                )}
              </aside>
            )}
          </div>
        )}
        <footer className="bottom-bar">
          <div>
            <span className="status-orb" />
            {focus
              ? "A little less noise. A little more clarity."
              : "Room to think."}
          </div>
          <div>
            {ws.preferences.wordCount && <span>{wordCount} words</span>}
            <button
              onClick={() => setPanel(panel === "links" ? null : "links")}
            >
              <Link2 size={14} />
              {outgoing.length + back.length} connections
            </button>
            <button
              className="desktop-only"
              onClick={() => {
                setPalette("");
                setModal("command");
              }}
            >
              <Command size={13} />
              <span>K</span>
            </button>
          </div>
        </footer>
      </main>
      {!focus && (
        <button className="mobile-back" onClick={() => setMobileLibrary(false)}>
          <ArrowLeft size={18} />
          Back to writing
        </button>
      )}
      {notice && (
        <div role="status" className="toast">
          <Check size={16} />
          {notice}
          {undoDelete && notice.includes("moved to Trash") && (
            <button className="undo-delete" onClick={restoreDeletedNote}>
              Undo
            </button>
          )}
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal === "library" && (
        <DialogFrame onClose={() => setModal(null)}>
          <section
            className="modal library-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Browse library"
          >
            <div className="modal-header">
              <h2>Your library</h2>
              {iconButton(X, "Close library", () => setModal(null))}
            </div>
            <div className="library-dialog-content">{libraryPanel}</div>
          </section>
        </DialogFrame>
      )}
      {modal === "import" && (
        <DialogFrame onClose={() => setModal(null)}>
          <ImportDialog
            workspace={ws}
            initialFiles={importFiles}
            onClose={() => setModal(null)}
            onImport={(batch, selected, destination) => {
              update((w) => importSelection(w, batch, selected, destination));
              setModal(null);
              setView("all");
              setQuery("");
              setNotice(
                `Added ${selected.size} ${selected.size === 1 ? "note" : "notes"} to your library.`,
              );
            }}
          />
        </DialogFrame>
      )}
      {modal === "folder" && (
        <DialogFrame onClose={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              folderAction.kind === "create"
                ? "Create folder"
                : folderAction.kind === "rename"
                  ? "Rename folder"
                  : "Delete folder"
            }
          >
            <div className="modal-header">
              <h2>
                {folderAction.kind === "create"
                  ? "A home for your thoughts."
                  : folderAction.kind === "rename"
                    ? "Rename folder"
                    : "Delete this folder?"}
              </h2>
              {iconButton(X, "Close folder dialog", () => setModal(null))}
            </div>
            <form onSubmit={commitFolder}>
              {folderAction.kind === "delete" ? (
                <p className="muted">
                  All notes in “{folderAction.folder?.name}” will return to
                  Inbox. Archived and trashed notes keep their status. No notes
                  will be deleted.
                </p>
              ) : (
                <label className="import-field">
                  Folder name
                  <input
                    value={folderName}
                    onChange={(e) => {
                      setFolderName(e.target.value);
                      setFolderError("");
                    }}
                    maxLength={80}
                    placeholder="e.g. Work, Learning, Personal"
                  />
                </label>
              )}
              {folderError && (
                <p role="alert" className="link-error">
                  {folderError}
                </p>
              )}
              <div className="backup-actions">
                <button className="primary" type="submit">
                  {folderAction.kind === "create"
                    ? "Create folder"
                    : folderAction.kind === "rename"
                      ? "Save name"
                      : "Delete folder, keep notes"}
                </button>
                <button type="button" onClick={() => setModal(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </DialogFrame>
      )}
      {modal === "move" && (
        <DialogFrame onClose={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Move to folder"
          >
            <div className="modal-header">
              <h2>Where does this thought belong?</h2>
              {iconButton(X, "Close move dialog", () => setModal(null))}
            </div>
            <p className="muted">
              Move your note without changing its content or links.
            </p>
            <FolderPicker
              folders={ws.folders}
              value={moveDestination}
              onChange={setMoveDestination}
            />
            <div className="backup-actions">
              <button
                className="primary"
                onClick={() => {
                  move(
                    moveIds,
                    moveDestination === "inbox" ? null : moveDestination,
                  );
                  setModal(null);
                }}
              >
                Move note
              </button>
              <button onClick={() => setModal(null)}>Cancel</button>
            </div>
          </section>
        </DialogFrame>
      )}
      {modal && !["import", "folder", "move", "library"].includes(modal) && (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === "settings"
                ? "Settings"
                : modal === "external"
                  ? "Insert external link"
                  : modal === "link"
                    ? "Link a note"
                    : "Command palette"
            }
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                const items = e.currentTarget.querySelectorAll<HTMLElement>(
                  'button,input,select,textarea,[tabindex="0"]',
                );
                const first = items[0],
                  last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="modal-header">
              <h2>
                {modal === "settings"
                  ? "Make yourself at home."
                  : modal === "external"
                    ? "Give your link a title."
                    : modal === "link"
                      ? "Connect a thought"
                      : "Where would you like to go?"}
              </h2>
              {iconButton(X, "Close dialog", () => setModal(null))}
            </div>
            {modal === "external" ? (
              <form
                className="external-link-form"
                onSubmit={submitExternalLink}
              >
                <p className="muted">
                  Show a title in your note. Hover to see the address, or click
                  to open it in a new tab.
                </p>
                <label>
                  Link title
                  <input
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="e.g. Design inspiration"
                  />
                </label>
                <label>
                  Website URL
                  <input
                    value={linkUrl}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      setLinkError("");
                    }}
                    placeholder="https://example.com"
                    inputMode="url"
                    aria-invalid={!!linkError}
                    aria-describedby={linkError ? "link-error" : undefined}
                  />
                </label>
                {linkError && (
                  <p className="link-error" id="link-error" role="alert">
                    {linkError}
                  </p>
                )}
                <button className="export-library" onClick={()=>startExport({kind:"library"})}>
                  <Download size={16}/> Export library as Markdown
                </button>
                <div className="backup-actions">
                  <button type="submit" className="primary">
                    <ExternalLink size={15} />
                    Save link
                  </button>
                  <button type="button" onClick={copyExternalLink}>
                    Copy URL
                  </button>
                </div>
                <p className="fine-print">
                  Copying the whole linked title copies its URL as plain text.
                  Rich-text paste keeps the clickable title.
                </p>
              </form>
            ) : modal === "settings" ? (
              <>
                <p className="muted">Your space, your way.</p>
                <AccountButton />
                <h4>APPEARANCE</h4>
                <div className="theme-options">
                  {(
                    [
                      ["light", Sun, "Paper", "Warm & bright"],
                      ["dark", Moon, "Midnight", "Soft & focused"],
                      ["system", Monitor, "System", "Match your device"],
                    ] as const
                  ).map(([theme, Icon, name, description]) => (
                    <button
                      key={theme}
                      aria-pressed={ws.preferences.theme === theme}
                      className={
                        ws.preferences.theme === theme ? "selected" : ""
                      }
                      onClick={() =>
                        update((w) => ({
                          ...w,
                          preferences: { ...w.preferences, theme },
                        }))
                      }
                    >
                      <Icon size={20} />
                      {name}
                      <small>{description}</small>
                    </button>
                  ))}
                </div>
                <label className="setting-row">
                  Show word count
                  <input
                    type="checkbox"
                    checked={ws.preferences.wordCount}
                    onChange={(e) =>
                      update((w) => ({
                        ...w,
                        preferences: {
                          ...w.preferences,
                          wordCount: e.target.checked,
                        },
                      }))
                    }
                  />
                </label>
                <h4>YOUR NOTES BELONG TO YOU</h4>
                <p className="muted">
                  Clearing browser data removes local notes. Connect Drive to sync an account workspace, and keep a backup of what matters.
                </p>
                <button className="export-library" onClick={()=>startExport({kind:"library"})}>
                  <Download size={16}/> Export library as Markdown
                </button>
                <div className="backup-actions">
                  <button className="primary" onClick={exportAll}>
                    <Download size={16} />
                    Download backup
                  </button>
                  <button onClick={() => input.current?.click()}>
                    <Upload size={16} />
                    Import backup
                  </button>
                </div>
                <p className="fine-print">
                  Imports add copies without replacing existing notes. Backups
                  include your preferences; importing keeps this device’s
                  current appearance.
                </p>
                <div className="settings-brand">
                  <span className="brand-mark">✳</span> pagekind.{" "}
                  <span>Made for a clearer mind.</span>
                </div>
              </>
            ) : (
              <>
                <label className="palette-search">
                  <Search size={19} />
                  <input
                    placeholder={
                      modal === "link"
                        ? "Find a note to link…"
                        : "Search notes and actions…"
                    }
                    value={palette}
                    onChange={(e) => setPalette(e.target.value)}
                  />
                  <kbd>ESC</kbd>
                </label>
                <div className="palette-results">
                  {modal === "command" &&
                    [
                      { name: "New thought", fn: () => newNote(), icon: Plus },
                      {
                        name: "Focus mode",
                        fn: () => {
                          setFocus((v) => !v);
                          setModal(null);
                        },
                        icon: Expand,
                      },
                      {
                        name: "Thinking templates",
                        fn: () => {
                          setPanel("templates");
                          setModal(null);
                        },
                        icon: Sparkles,
                      },
                      {
                        name: "Settings & backup",
                        fn: () => setModal("settings"),
                        icon: Settings,
                      },
                    ]
                      .filter((a) =>
                        a.name.toLowerCase().includes(palette.toLowerCase()),
                      )
                      .map((a) => (
                        <button key={a.name} onClick={a.fn}>
                          <a.icon size={17} />
                          {a.name}
                          <ArrowRight size={14} />
                        </button>
                      ))}
                  {searchNotes(ws.notes, palette)
                    .filter((n) => modal !== "link" || n.id !== active)
                    .map((n) => (
                      <button
                        key={n.id}
                        onClick={() =>
                          modal === "link"
                            ? insertLink(n)
                            : (openNote(n.id, palette), setModal(null))
                        }
                      >
                        <FileText size={17} />
                        <span>{label(n)}</span>
                        <ArrowUpRight size={14} />
                      </button>
                    ))}
                  {modal === "link" &&
                    ws.notes.filter(
                      (n) =>
                        !n.trashed &&
                        n.id !== active &&
                        label(n).toLowerCase().includes(palette.toLowerCase()),
                    ).length === 0 && (
                      <p className="muted">
                        No notes to link yet. Create another thought first.
                      </p>
                    )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function Site() {
  const {storage}=useWorkspace();
  const isEditor = () => location.hash === "#editor" || location.hash.startsWith("#note/");
  const [editing, setEditing] = useState(isEditor);
  const [editorOpened, setEditorOpened] = useState(isEditor);
  useEffect(() => {
    const route = () => { const next = isEditor(); setEditing(next); if (next) setEditorOpened(true); };
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);
  return <>
    {editorOpened && <div style={{ display: editing ? "contents" : "none" }}><WorkspaceEditor key={storage.workspaceId??"guest"}/></div>}
    {!editing && <HomePage />}
  </>;
}
createRoot(document.getElementById("root")!).render(<AccountProvider><Site /></AccountProvider>);
