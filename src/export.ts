import { label, markdown, markdownText, type Workspace } from "./store";

export type ExportScope =
  | { kind: "note" | "folder"; id: string }
  | { kind: "selected"; ids: string[] }
  | { kind: "library" };
export type ExportOptions = {
  preserveFolders: boolean;
  includeArchived: boolean;
  includeTrashed: boolean;
  includeMetadata: boolean;
};
export type ExportFile = { path: string; content: string };
export const defaults: ExportOptions = {
  preserveFolders: true,
  includeArchived: true,
  includeTrashed: false,
  includeMetadata: false,
};

function uniqueName(raw: string, used: Set<string>, extension = "") {
  const clean =
    raw
      .normalize("NFC")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
      .trim()
      .replace(/^\.+|[. ]+$/g, "") || "Untitled";
  const stem = Array.from(clean)
    .slice(0, 55)
    .join("")
    .trimEnd()
    .replace(/\.+$/, "")
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, "_$1");
  for (let i = 1; ; i++) {
    const name = stem + (i === 1 ? "" : " (" + i + ")") + extension;
    const key = name.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
  }
}
function relative(from: string, to: string) {
  const dirs = from.split("/").slice(0, -1),
    parts = to.split("/");
  while (dirs.length && dirs[0] === parts[0]) {
    dirs.shift();
    parts.shift();
  }
  return "../".repeat(dirs.length) + parts.map(encodeURIComponent).join("/");
}
const heading = (s: string) => markdownText(s.replace(/[\r\n]+/g, " "));

export function buildExport(
  w: Workspace,
  scope: ExportScope,
  options = defaults,
  progress?: (n: number) => void,
) {
  const selected = new Set(scope.kind === "selected" ? scope.ids : []);
  const notes = w.notes.filter((n) => {
    switch (scope.kind) {
      case "note":
        return n.id === scope.id;
      case "selected":
        return selected.has(n.id);
      case "folder":
        return n.folderId === scope.id && !n.trashed && !n.archived;
      case "library":
        return n.trashed
          ? options.includeTrashed
          : !n.archived || options.includeArchived;
    }
  });
  const single = scope.kind === "note";
  const reserved = new Set(["archive", "trash", "inbox", "index.md"]);
  const folders = new Map(
    w.folders.map((f) => [
      f.id,
      { name: f.name, path: uniqueName(f.name, reserved) },
    ]),
  );
  const paths = new Map<string, string>(),
    names = new Map<string, Set<string>>();
  const entries = notes.map((n) => {
    const folder = n.folderId ? folders.get(n.folderId) : undefined;
    const dir =
      single || !options.preserveFolders
        ? ""
        : (n.trashed ? "Trash/" : n.archived ? "Archive/" : "") +
          (folder?.path || "Inbox");
    const taken = names.get(dir) || new Set(single ? [] : ["index.md"]);
    names.set(dir, taken);
    const title = label(n);
    const path = (dir ? dir + "/" : "") + uniqueName(title, taken, ".md");
    paths.set(n.id, path);
    return { n, title, path, dir, folder };
  });
  const groups = new Map<string, string[]>(),
    pins: string[] = [];
  const files: ExportFile[] = entries.map(
    ({ n, title, path, dir, folder }, i) => {
      const metadata = options.includeMetadata
        ? "---\n" +
          Object.entries({
            title: n.title,
            created: new Date(n.createdAt).toISOString(),
            updated: new Date(n.updatedAt).toISOString(),
            folder: folder?.name ?? null,
            pinned: n.pinned,
            archived: n.archived,
            trashed: n.trashed,
          })
            .map(([k, v]) => k + ": " + JSON.stringify(v))
            .join("\n") +
          "\n---\n\n"
        : "";
      const body = markdown(n.doc, (id) => {
        const target = paths.get(id);
        return target ? relative(path, target) : undefined;
      });
      const link =
        "- [" +
        heading(title) +
        "](" +
        relative("", path).replaceAll("(", "%28").replaceAll(")", "%29") +
        ")";
      if (n.pinned) pins.push(link);
      const group = dir || "Notes";
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group)!.push(link);
      if (i % 50 === 0) progress?.(i + 1);
      return {
        path,
        content:
          metadata +
          (n.title.trim() ? "# " + heading(n.title.trim()) + "\n\n" : "") +
          (body.trimEnd() || (!n.title.trim() ? "# Untitled thought" : "")) +
          "\n",
      };
    },
  );
  const date = new Date().toISOString().slice(0, 10);
  if (!single && files.length) {
    const sections = [
      ...(pins.length ? [["Pinned", pins] as const] : []),
      ...groups,
    ];
    files.unshift({
      path: "Index.md",
      content:
        "# My Pagekind Library\n\nExported on " +
        date +
        "\n\n" +
        notes.length +
        " notes\n\n" +
        sections
          .map(
            ([name, links]) =>
              "## " + heading(name) + "\n\n" + links.join("\n"),
          )
          .join("\n\n") +
        "\n",
    });
  }
  return {
    files,
    count: notes.length,
    folders: new Set(entries.map((e) => e.dir).filter(Boolean)).size,
    filename: single ? files[0]?.path : "Pagekind-" + date + ".zip",
  };
}
