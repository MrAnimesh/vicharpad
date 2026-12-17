import { Lexer, type Token } from "marked";
import {
  empty,
  makeNote,
  paragraph,
  parseWorkspace,
  mergeImport,
  safeHref,
  type Doc,
  type Note,
  type Workspace,
} from "./store";
function inline(tokens: Token[] = []): Doc[] {
  return tokens.flatMap((token: any): Doc[] => {
    if (
      token.type === "strong" ||
      token.type === "em" ||
      token.type === "del"
    ) {
      const mark = {
        type:
          token.type === "strong"
            ? "bold"
            : token.type === "em"
              ? "italic"
              : "strike",
      };
      return inline(token.tokens).map((n) => ({
        ...n,
        marks: [...(n.marks || []), mark],
      }));
    }
    if (token.type === "link") {
      const content = inline(token.tokens);
      return safeHref(token.href)
        ? content.map((n) => ({
            ...n,
            marks: [
              ...(n.marks || []),
              { type: "link", attrs: { href: token.href } },
            ],
          }))
        : content;
    }
    if (token.type === "codespan")
      return [{ type: "text", text: token.text, marks: [{ type: "code" }] }];
    if (token.type === "br") return [{ type: "hardBreak" }];
    if (token.tokens) return inline(token.tokens);
    const text =
      token.type === "html" || token.type === "image"
        ? token.raw
        : (token.text ?? token.raw);
    return text ? [{ type: "text", text }] : [];
  });
}
function blocks(tokens: Token[]): Doc[] {
  return tokens.flatMap((token: any): Doc[] => {
    switch (token.type) {
      case "space":
        return [];
      case "heading":
        return [
          {
            type: "heading",
            attrs: { level: token.depth },
            content: inline(token.tokens),
          },
        ];
      case "paragraph":
      case "text":
        return [
          {
            type: "paragraph",
            content: token.tokens
              ? inline(token.tokens)
              : [{ type: "text", text: token.text }],
          },
        ];
      case "blockquote":
        return [{ type: "blockquote", content: blocks(token.tokens) }];
      case "code":
        return [
          {
            type: "codeBlock",
            content: token.text
              ? [{ type: "text", text: token.text }]
              : undefined,
          },
        ];
      case "hr":
        return [{ type: "horizontalRule" }];
      case "list": {
        const result: Doc[] = [];
        for (const item of token.items) {
          const type = item.task
            ? "taskList"
            : token.ordered
              ? "orderedList"
              : "bulletList";
          const child: Doc = {
            type: item.task ? "taskItem" : "listItem",
            attrs: item.task ? { checked: !!item.checked } : undefined,
            content: blocks(item.tokens),
          };
          if (child.content?.[0]?.type !== "paragraph")
            child.content?.unshift(paragraph(""));
          const last = result[result.length - 1];
          if (last?.type === type) last.content!.push(child);
          else
            result.push({
              type,
              attrs:
                type === "orderedList"
                  ? { start: token.start || 1 }
                  : undefined,
              content: [child],
            });
        }
        return result;
      }
      default:
        return [paragraph(token.raw || token.text || "")];
    }
  });
}
export const markdownDocument = (text: string): Doc => ({
  type: "doc",
  content: blocks(Lexer.lex(text)),
});
export const plainDocument = (text: string): Doc => ({
  type: "doc",
  content: text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((part) => ({
      type: "paragraph",
      content: part
        .split("\n")
        .flatMap((line, i) => [
          ...(i ? [{ type: "hardBreak" }] : []),
          ...(line ? [{ type: "text", text: line }] : []),
        ]),
    })),
});
function canonical(value: any): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export const fingerprint = (note: Note) => canonical(note.doc);
export type ImportBatch = { workspace: Workspace; errors: string[] };
export async function readImports(files: File[]): Promise<ImportBatch> {
  let workspace = empty();
  const errors: string[] = [];
  for (const file of files) {
    try {
      if (!/\.(txt|md|json)$/i.test(file.name)) {
        errors.push(`${file.name}: unsupported file type.`);
        continue;
      }
      const raw = await file.text();
      if (/\.json$/i.test(file.name)) {
        const incoming = parseWorkspace(raw);
        incoming.notes = incoming.notes.map((n) => ({
          ...n,
          source: n.source || { filename: file.name, importedAt: Date.now() },
        }));
        workspace = mergeImport(workspace, incoming);
      } else {
        const note = makeNote(
          file.name.replace(/\.(txt|md)$/i, ""),
          /\.md$/i.test(file.name) ? markdownDocument(raw) : plainDocument(raw),
        );
        note.source = { filename: file.name, importedAt: Date.now() };
        workspace.notes.push(note);
      }
    } catch (error) {
      errors.push(
        `${file.name}: ${error instanceof Error ? error.message : "Could not read file."}`,
      );
    }
  }
  return { workspace, errors };
}
export function importSelection(
  current: Workspace,
  batch: Workspace,
  selected: Set<string>,
  destination: string,
): Workspace {
  const incoming = {
    ...batch,
    notes: batch.notes.map((n) => ({
      ...n,
      folderId: destination === "keep" ? n.folderId : null,
    })),
  };
  const skipped = new Map<string, string>();
  const existing = new Map(current.notes.map((n) => [fingerprint(n), n.id]));
  for (const n of incoming.notes) {
    if (selected.has(n.id)) existing.set(fingerprint(n), n.id);
    else {
      const match = existing.get(fingerprint(n));
      if (match) skipped.set(n.id, match);
    }
  }
  // Resolve references to a skipped duplicate against any selected equivalent.
  for (const n of incoming.notes.filter((n) => !selected.has(n.id))) {
    const match = existing.get(fingerprint(n));
    if (match) skipped.set(n.id, match);
  }
  const filtered = {
    ...incoming,
    notes: incoming.notes.filter(
      (n) => selected.has(n.id) || skipped.has(n.id),
    ),
  };
  const merged = mergeImport(current, filtered, skipped);
  if (
    destination !== "keep" &&
    destination !== "inbox" &&
    current.folders.some((f) => f.id === destination)
  )
    merged.notes = merged.notes.map((n) =>
      current.notes.some((old) => old.id === n.id)
        ? n
        : { ...n, folderId: destination },
    );
  return merged;
}
