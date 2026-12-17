import { label, textOf, type Doc, type Note, type Workspace } from "./store";
export type SearchFilters = {
  folder: string;
  dateField: "createdAt" | "updatedAt";
  from: string;
  to: string;
  links: boolean;
  tasks: boolean;
  trash: boolean;
};
export const clearFilters = (): SearchFilters => ({
  folder: "all",
  dateField: "updatedAt",
  from: "",
  to: "",
  links: false,
  tasks: false,
  trash: false,
});
export const hasFilters = (f: SearchFilters) =>
  f.folder !== "all" || !!f.from || !!f.to || f.links || f.tasks || f.trash;
export const urls = (doc: Doc): string[] => [
  ...(doc.marks || [])
    .filter(
      (m) => m.type === "link" && /^https?:\/\//i.test(m.attrs?.href || ""),
    )
    .map((m) => m.attrs!.href),
  ...(doc.content || []).flatMap(urls),
];
export const unfinished = (doc: Doc): boolean =>
  (doc.type === "taskItem" && !doc.attrs?.checked) ||
  (doc.content || []).some(unfinished);
export const words = (query: string) =>
  query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
export function searchNotes(
  notes: Note[],
  query: string,
  filters = clearFilters(),
): Note[] {
  const terms = words(query);
  const beginning = filters.from
    ? new Date(filters.from + "T00:00:00").getTime()
    : -Infinity;
  const end = filters.to
    ? new Date(filters.to + "T23:59:59.999").getTime()
    : Infinity;
  const score = (n: Note) =>
    label(n).toLocaleLowerCase() === query.trim().toLocaleLowerCase()
      ? 1000
      : terms.filter((t) => label(n).toLocaleLowerCase().includes(t)).length;
  return notes
    .filter((n) => (filters.trash ? n.trashed : !n.trashed))
    .filter(
      (n) =>
        filters.folder === "all" ||
        (filters.folder === "inbox"
          ? !n.folderId
          : n.folderId === filters.folder),
    )
    .filter(
      (n) => n[filters.dateField] >= beginning && n[filters.dateField] <= end,
    )
    .filter((n) => !filters.links || urls(n.doc).length > 0)
    .filter((n) => !filters.tasks || unfinished(n.doc))
    .filter((n) => {
      const haystack = [label(n), textOf(n.doc), ...urls(n.doc)]
        .join(" ")
        .toLocaleLowerCase();
      return terms.every((t) => haystack.includes(t));
    })
    .sort((a, b) => score(b) - score(a) || b.updatedAt - a.updatedAt);
}
export function browseNotes(w: Workspace, view: string): Note[] {
  const notes = w.notes.filter((n) =>
    view === "trash"
      ? n.trashed
      : !n.trashed &&
        (view === "continue" ||
          (view === "archive" ? n.archived : !n.archived)) &&
        (view !== "inbox" || !n.folderId) &&
        (view !== "pinned" || n.pinned) &&
        (!view.startsWith("folder:") || n.folderId === view.slice(7)),
  );
  return view === "continue"
    ? notes
        .filter((n) => n.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
        .slice(0, 10)
    : notes.sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
      );
}
export function snippet(n: Note, query: string): string {
  const text = textOf(n.doc).replace(/\s+/g, " ").trim();
  const terms = words(query);
  const position = terms
    .map((t) => text.toLocaleLowerCase().indexOf(t))
    .filter((p) => p >= 0)
    .sort((a, b) => a - b)[0];
  if (position !== undefined) {
    const start = Math.max(0, position - 35);
    return (
      (start ? "…" : "") +
      text.slice(start, start + 150) +
      (text.length > start + 150 ? "…" : "")
    );
  }
  const matchingUrl = urls(n.doc).find((u) =>
    terms.some((t) => u.toLocaleLowerCase().includes(t)),
  );
  return matchingUrl || text.slice(0, 150) || "An empty thought.";
}
