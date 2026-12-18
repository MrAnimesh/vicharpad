export type Doc = {
  type: string;
  text?: string;
  attrs?: Record<string, any>;
  marks?: { type: string; attrs?: Record<string, any> }[];
  content?: Doc[];
};
export type Folder = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
};
export type Note = {
  id: string;
  title: string;
  doc: Doc;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  archived: boolean;
  trashed: boolean;
  template?: Template;
  folderId: string | null;
  lastOpenedAt?: number;
  source?: { filename: string; importedAt: number };
};
export type Workspace = {
  version: 2;
  folders: Folder[];
  notes: Note[];
  preferences: {
    theme: "dark" | "light" | "system";
    lastNote: string | null;
    wordCount: boolean;
    fontSize: number;
  };
  revision: string;
};
export const FONT_SIZES = [16, 18, 20, 22, 24] as const;
export const KEY = "luma.workspace.v1";
export const blank = (): Doc => ({
  type: "doc",
  content: [{ type: "paragraph" }],
});
export const empty = (): Workspace => ({
  version: 2,
  folders: [],
  notes: [],
  preferences: {
    theme: "light",
    lastNote: null,
    wordCount: false,
    fontSize: 18,
  },
  revision: crypto.randomUUID(),
});
export const textOf = (doc: Doc): string =>
  doc.text ??
  (doc.type === "hardBreak"
    ? "\n"
    : (doc.content || [])
        .map(textOf)
        .join(
          [
            "doc",
            "bulletList",
            "orderedList",
            "taskList",
            "listItem",
            "taskItem",
            "blockquote",
          ].includes(doc.type)
            ? "\n"
            : "",
        ));
export const label = (n: Note) =>
  n.title.trim() ||
  textOf(n.doc).trim().split("\n")[0]?.slice(0, 70) ||
  "Untitled thought";
export const paragraph = (text: string): Doc => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : undefined,
});
export const makeNote = (title = "", doc = blank()): Note => ({
  id: crypto.randomUUID(),
  title,
  doc,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  pinned: false,
  archived: false,
  trashed: false,
  folderId: null,
});
export const templates = {
  plan: {
    name: "Idea → plan",
    description: "Give a possibility a place to begin.",
    prompts: [
      "The idea",
      "What would success look like?",
      "Constraints",
      "Next three actions",
    ],
  },
  decision: {
    name: "Explore a decision",
    description: "Make room for both sides.",
    prompts: [
      "The question",
      "Options",
      "Tradeoffs",
      "My decision",
      "Next step",
    ],
  },
  unpack: {
    name: "Unpack a thought",
    description: "Separate what happened from what it means.",
    prompts: [
      "Observation",
      "My interpretation",
      "Open questions",
      "Next action",
    ],
  },
};
export type Template = keyof typeof templates;
export const promptHints: Record<string, string> = {
  "The idea": "What possibility would you like to explore?",
  "What would success look like?": "Imagine it worked. What is different?",
  Constraints: "What time, resources, or boundaries should you keep in mind?",
  "Next three actions": "Start small. What could you do first?",
  "The question": "What are you trying to decide?",
  Options: "Give each possibility a little room.",
  Tradeoffs: "What would you gain, and what would you give up?",
  "My decision": "What feels right, and why?",
  "Next step": "One small action to move this forward.",
  Observation: "Describe what happened, without judging it.",
  "My interpretation": "What meaning are you giving it?",
  "Open questions": "What are you curious to understand?",
  "Next action": "What is within your control right now?",
};
export function templateOf(note?: Note): Template | undefined {
  if (!note) return;
  if (note.template && note.template in templates) return note.template;
  const headings =
    note.doc.content?.filter((n) => n.type === "heading").map(textOf) || [];
  return (Object.keys(templates) as Template[]).find((key) =>
    templates[key].prompts.every((p) => headings.includes(p)),
  );
}

export function templateDoc(type: Template, seed = ""): Doc {
  return {
    type: "doc",
    content: [
      ...(seed ? [paragraph(seed)] : []),
      ...templates[type].prompts.flatMap((p) => [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: p }],
        },
        paragraph(""),
      ]),
    ],
  };
}
const nodes = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
]);
const marks = new Set([
  "bold",
  "italic",
  "strike",
  "code",
  "link",
  "underline",
  "fontSize",
  "inlineHeading",
  "highlight",
  "textColor",
]);
export function safeHref(href: unknown): boolean {
  return (
    typeof href === "string" && /^(https?:\/\/|mailto:|#note\/)/i.test(href)
  );
}
function validDoc(d: any, depth = 0): boolean {
  return (
    !!d &&
    depth < 60 &&
    nodes.has(d.type) &&
    (d.text === undefined || typeof d.text === "string") &&
    (!d.content ||
      (Array.isArray(d.content) &&
        d.content.every((c: any) => validDoc(c, depth + 1)))) &&
    (!d.marks ||
      (Array.isArray(d.marks) &&
        d.marks.every(
          (m: any) =>
            marks.has(m.type) &&
            (m.type !== "link" || safeHref(m.attrs?.href)) &&
            (m.type !== "fontSize" ||
              (FONT_SIZES as readonly number[]).includes(m.attrs?.size)) &&
            (m.type !== "textColor" ||
              ["blue", "green", "red", "purple", "brown"].includes(
                m.attrs?.color,
              )) &&
            (m.type !== "highlight" ||
              ["red", "amber", "sage", "rose", "lavender"].includes(
                m.attrs?.color,
              )) &&
            (m.type !== "inlineHeading" ||
              [1, 2, 3, 4, 5, 6].includes(m.attrs?.level)),
        )))
  );
}
export function parseWorkspace(raw: string): Workspace {
  const w = JSON.parse(raw);
  if (
    ![1, 2].includes(w.version) ||
    !Array.isArray(w.notes) ||
    typeof w.revision !== "string" ||
    !w.preferences ||
    !["dark", "light", "system"].includes(w.preferences.theme) ||
    typeof w.preferences.wordCount !== "boolean" ||
    !(
      w.preferences.lastNote === null ||
      typeof w.preferences.lastNote === "string"
    )
  )
    throw new Error("This is not a supported Pagekind backup.");
  if (w.preferences.fontSize === undefined) w.preferences.fontSize = 18;
  if (!(FONT_SIZES as readonly number[]).includes(w.preferences.fontSize))
    throw new Error("The backup contains an invalid font size.");
  if (w.version === 1) w.folders = [];
  if (!Array.isArray(w.folders))
    throw new Error("The backup contains invalid folders.");
  const folderIds = new Set<string>(),
    folderNames = new Set<string>();
  for (const f of w.folders) {
    if (
      !f ||
      typeof f.id !== "string" ||
      folderIds.has(f.id) ||
      typeof f.name !== "string" ||
      !f.name.trim() ||
      folderNames.has(f.name.trim().toLocaleLowerCase()) ||
      !Number.isFinite(f.createdAt) ||
      !Number.isFinite(f.updatedAt)
    )
      throw new Error("The backup contains an invalid folder.");
    f.name = f.name.trim();
    folderIds.add(f.id);
    folderNames.add(f.name.toLocaleLowerCase());
  }
  const ids = new Set();
  for (const n of w.notes) {
    if (
      typeof n.id !== "string" ||
      ids.has(n.id) ||
      typeof n.title !== "string" ||
      n.doc?.type !== "doc" ||
      !validDoc(n.doc) ||
      !Number.isFinite(n.createdAt) ||
      !Number.isFinite(n.updatedAt) ||
      ["pinned", "archived", "trashed"].some((k) => typeof n[k] !== "boolean")
    )
      throw new Error("The backup contains an invalid note.");
    if (n.lastOpenedAt !== undefined && !Number.isFinite(n.lastOpenedAt))
      throw new Error("Invalid note visit date.");
    if (
      n.source !== undefined &&
      (!n.source ||
        typeof n.source.filename !== "string" ||
        !Number.isFinite(n.source.importedAt))
    )
      throw new Error("Invalid import source.");
    n.folderId =
      typeof n.folderId === "string" && folderIds.has(n.folderId)
        ? n.folderId
        : null;
    ids.add(n.id);
  }
  w.version = 2;
  return w;
}
export function uniqueFolderName(name: string, folders: Folder[]): string {
  let candidate = name,
    i = 2;
  while (
    folders.some(
      (f) => f.name.toLocaleLowerCase() === candidate.toLocaleLowerCase(),
    )
  )
    candidate = `${name} (${i++})`;
  return candidate;
}
export function rewriteLinks(doc: Doc, ids: Map<string, string>): Doc {
  return {
    ...doc,
    marks: doc.marks?.map((m) =>
      m.type === "link" && m.attrs?.href?.startsWith("#note/")
        ? {
            ...m,
            attrs: {
              ...m.attrs,
              href:
                "#note/" +
                (ids.get(m.attrs.href.slice(6)) ?? m.attrs.href.slice(6)),
            },
          }
        : m,
    ),
    content: doc.content?.map((d) => rewriteLinks(d, ids)),
  };
}
export function mergeImport(
  current: Workspace,
  incoming: Workspace,
  skipped = new Map<string, string>(),
): Workspace {
  const ids = new Map<string, string>(
    incoming.notes
      .filter((n) => !skipped.has(n.id))
      .map((n) => [n.id, crypto.randomUUID()]),
  );
  for (const [id, target] of skipped) {
    let resolved = target;
    const visited = new Set([id]);
    while (skipped.has(resolved) && !visited.has(resolved)) {
      visited.add(resolved);
      resolved = skipped.get(resolved)!;
    }
    ids.set(id, ids.get(resolved) || resolved);
  }
  const folders = [...current.folders],
    folderIds = new Map<string, string>();
  const included = incoming.notes.filter((n) => !skipped.has(n.id));
  for (const folder of incoming.folders) {
    if (!included.some((n) => n.folderId === folder.id)) continue;
    const id = crypto.randomUUID();
    folderIds.set(folder.id, id);
    folders.push({
      ...folder,
      id,
      name: uniqueFolderName(folder.name, folders),
    });
  }
  return {
    ...current,
    folders,
    notes: [
      ...current.notes,
      ...included.map((n) => ({
        ...n,
        id: ids.get(n.id)!,
        folderId: n.folderId ? folderIds.get(n.folderId) || null : null,
        doc: rewriteLinks(n.doc, ids),
      })),
    ],
  };
}
export function moveNotes(
  w: Workspace,
  ids: string[],
  folderId: string | null,
): Workspace {
  const destination = w.folders.some((f) => f.id === folderId)
    ? folderId
    : null;
  return {
    ...w,
    notes: w.notes.map((n) =>
      ids.includes(n.id) ? { ...n, folderId: destination } : n,
    ),
  };
}
export function removeFolder(w: Workspace, id: string): Workspace {
  return {
    ...w,
    folders: w.folders.filter((f) => f.id !== id),
    notes: w.notes.map((n) =>
      n.folderId === id ? { ...n, folderId: null } : n,
    ),
  };
}
export function links(doc: Doc): string[] {
  return [
    ...(doc.marks || [])
      .filter((m) => m.type === "link" && m.attrs?.href?.startsWith("#note/"))
      .map((m) => m.attrs!.href.slice(6)),
    ...(doc.content || []).flatMap(links),
  ];
}
export function markdownText(text: string) {
  return text
    .replace(/([\\`*_[\]<>~|])/g, "\\$1")
    .replace(/^(\s*)(#{1,6}|[-+]|=+)(?=\s|$)/gm, "$1\\$2")
    .replace(/^(\s*\d+)([.)])(?=\s)/gm, "$1\\$2");
}

export function markdown(
  d: Doc,
  resolveLink: (id: string) => string | undefined = () => undefined,
): string {
  const render = (node: Doc): string => markdown(node, resolveLink);
  const children = d.content || [];
  if (d.type === "text") {
    const raw = d.text || "";
    const marks = d.marks || [];
    const has = (type: string) => marks.some((m) => m.type === type);
    let s = markdownText(raw);
    if (has("code")) {
      const fence = "`".repeat(
        Math.max(0, ...Array.from(raw.matchAll(/`+/g), (m) => m[0].length)) + 1,
      );
      const pad = /^`|`$/.test(raw) ? " " : "";
      s = fence + pad + raw + pad + fence;
    }
    const wrap = (left: string, right = left) => {
      if (s.trim())
        s = s.replace(
          /^(\s*)([\s\S]*?)(\s*)$/,
          (_, a, b, c) => a + left + b + right + c,
        );
    };
    if (has("bold") || has("inlineHeading")) wrap("**");
    if (has("italic")) wrap("*");
    if (has("strike")) wrap("~~");
    if (has("highlight")) wrap("<mark>", "</mark>");
    const href = marks.find((m) => m.type === "link")?.attrs?.href;
    if (safeHref(href)) {
      const url = href.startsWith("#note/") ? resolveLink(href.slice(6)) : href;
      if (url)
        wrap(
          "[",
          "](" +
            url.replace(
              /[\s()<>\\]/g,
              (c: string) =>
                "%" + c.charCodeAt(0).toString(16).padStart(2, "0"),
            ) +
            ")",
        );
    }
    return s;
  }
  if (d.type === "codeBlock") {
    const raw = textOf(d);
    const fence = "`".repeat(
      Math.max(2, ...Array.from(raw.matchAll(/`+/g), (m) => m[0].length)) + 1,
    );
    return fence + "\n" + raw + "\n" + fence + "\n\n";
  }
  if (["bulletList", "orderedList", "taskList"].includes(d.type)) {
    return children
      .map((item, i) => {
        const prefix =
          d.type === "orderedList"
            ? String((Number(d.attrs?.start) || 1) + i) + ". "
            : "- ";
        const check =
          item.type === "taskItem"
            ? item.attrs?.checked
              ? "[x] "
              : "[ ] "
            : "";
        const lines = (item.content || [])
          .map((c) => render(c).trimEnd())
          .join("\n");
        return (
          prefix +
          check +
          lines.replace(/\n/g, "\n" + " ".repeat(prefix.length)) +
          "\n"
        );
      })
      .join("");
  }
  const body = children.map(render).join("");
  switch (d.type) {
    case "heading":
      return "#".repeat(d.attrs?.level || 2) + " " + body + "\n\n";
    case "paragraph":
      return body + "\n\n";
    case "blockquote":
      return (
        body
          .trimEnd()
          .split("\n")
          .map((l) => "> " + l)
          .join("\n") + "\n\n"
      );
    case "hardBreak":
      return "  \n";
    case "horizontalRule":
      return "\n---\n\n";
    default:
      return body;
  }
}
export function download(
  name: string,
  data: BlobPart,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
