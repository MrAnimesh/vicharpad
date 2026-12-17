import { describe, it, expect } from "vitest";
import {
  empty,
  makeNote,
  paragraph,
  parseWorkspace,
  removeFolder,
  moveNotes,
  textOf,
  links,
  type Workspace,
} from "./store";
import { browseNotes, searchNotes, clearFilters } from "./library";
import {
  markdownDocument,
  plainDocument,
  importSelection,
  fingerprint,
} from "./importing";
import { reconcile } from "./repository";
const folder = { id: "work", name: "Work", createdAt: 1, updatedAt: 1 };
const note = (title: string, body: string) =>
  makeNote(title, { type: "doc", content: [paragraph(body)] });
describe("organization and migration", () => {
  it("migrates v1 without changing note IDs, formatting or preferences", () => {
    const old: any = empty();
    old.version = 1;
    delete old.folders;
    const n = note("Old note", "kept");
    delete (n as any).folderId;
    old.notes = [n];
    const migrated = parseWorkspace(JSON.stringify(old));
    expect(migrated.version).toBe(2);
    expect(migrated.folders).toEqual([]);
    expect(migrated.notes[0]).toEqual({ ...n, folderId: null });
    expect(migrated.preferences).toEqual(old.preferences);
  });
  it("deleting a folder preserves archived and trashed notes", () => {
    let w = empty();
    w.folders = [folder];
    w.notes = [
      { ...note("Archived", "a"), folderId: "work", archived: true },
      { ...note("Trash", "b"), folderId: "work", trashed: true },
    ];
    const result = removeFolder(w, "work");
    expect(result.notes).toHaveLength(2);
    expect(result.notes.every((n) => n.folderId === null)).toBe(true);
    expect(result.notes[0].archived).toBe(true);
    expect(result.notes[1].trashed).toBe(true);
  });
  it("moves notes without changing content dates and tolerates missing references", () => {
    const w = empty();
    w.folders = [folder];
    w.notes = [note("One", "text")];
    const moved = moveNotes(w, [w.notes[0].id], "work");
    expect(moved.notes[0].updatedAt).toBe(w.notes[0].updatedAt);
    moved.folders = [];
    expect(parseWorkspace(JSON.stringify(moved)).notes[0].folderId).toBeNull();
  });
  it("rejects duplicate folder names", () => {
    const w = empty();
    w.folders = [folder, { ...folder, id: "two", name: " work " }];
    expect(() => parseWorkspace(JSON.stringify(w))).toThrow("folder");
  });
  it("Continue tracks opening independently of editing", () => {
    const w = empty();
    w.notes = Array.from({ length: 12 }, (_, i) => ({
      ...note("Note " + i, "x"),
      lastOpenedAt: i + 1,
      updatedAt: 100 - i,
    }));
    expect(browseNotes(w, "continue")).toHaveLength(10);
    expect(browseNotes(w, "continue")[0].title).toBe("Note 11");
  });
});
describe("global retrieval", () => {
  it("finds archived notes and URL words across the entire library", () => {
    const n = {
      ...note("Pricing", "Review this"),
      archived: true,
      folderId: "work",
    };
    n.doc.content![0].content!.push({
      type: "text",
      text: "Reference",
      marks: [{ type: "link", attrs: { href: "https://example.com/budget" } }],
    });
    expect(searchNotes([n], "pricing budget")).toEqual([n]);
    expect(searchNotes([{ ...n, trashed: true }], "pricing")).toEqual([]);
  });
  it("combines date, folder, task and link filters", () => {
    const n = {
      ...note("Plan", ""),
      folderId: "work",
      createdAt: new Date("2026-12-01T12:00:00").getTime(),
    };
    n.doc = {
      type: "doc",
      content: [
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [paragraph("Budget")],
            },
          ],
        },
        paragraph("Link"),
      ],
    };
    n.doc.content![1].content![0].marks = [
      { type: "link", attrs: { href: "https://example.com" } },
    ];
    const filters = {
      ...clearFilters(),
      dateField: "createdAt" as const,
      from: "2026-12-01",
      to: "2026-12-01",
      folder: "work",
      tasks: true,
      links: true,
    };
    expect(searchNotes([n], "budget", filters)).toHaveLength(1);
    expect(
      searchNotes([n], "budget", { ...filters, from: "2026-12-02" }),
    ).toHaveLength(0);
  });
  it("searches words across inline formatting without inserting spaces", () => {
    const n = note("Test", "");
    n.doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "bud", marks: [{ type: "bold" }] },
            { type: "text", text: "get" },
          ],
        },
      ],
    };
    expect(textOf(n.doc)).toBe("budget");
    expect(searchNotes([n], "budget")).toHaveLength(1);
  });
});
describe("safe imports", () => {
  it("converts Markdown lists, tasks and links while retaining HTML as text", () => {
    const doc = markdownDocument(
      "# Heading\n\n- [ ] Task\n- [x] Done\n\n[Site](https://example.com)\n\n<script>alert(1)</script>",
    );
    const w = empty();
    w.notes = [makeNote("Imported", doc)];
    expect(() => parseWorkspace(JSON.stringify(w))).not.toThrow();
    expect(textOf(doc)).toContain("<script>");
    expect(JSON.stringify(doc)).toContain("taskItem");
  });
  it("preserves newlines in plain text", () => {
    expect(textOf(plainDocument("First\nSecond\n\nThird"))).toBe(
      "First\nSecond\nThird",
    );
  });
  it("keeps folder structure and remaps links when a duplicate is skipped", () => {
    const current = empty();
    const existing = note("Existing", "same");
    current.notes = [existing];
    const batch = empty();
    batch.folders = [folder];
    const duplicate = { ...note("Duplicate", "same"), folderId: "work" };
    const linked = { ...note("Link", "Read"), folderId: "work" };
    linked.doc.content![0].content![0].marks = [
      { type: "link", attrs: { href: "#note/" + duplicate.id } },
    ];
    batch.notes = [duplicate, linked];
    const merged = importSelection(
      current,
      batch,
      new Set([linked.id]),
      "keep",
    );
    expect(merged.notes).toHaveLength(2);
    expect(merged.notes[1].folderId).toBe(merged.folders[0].id);
    expect(links(merged.notes[1].doc)).toEqual([existing.id]);
    expect(fingerprint(existing)).toBe(fingerprint(duplicate));
  });
});
describe("tab reconciliation", () => {
  it("copies only competing edits, keeps unrelated notes and combines folders", () => {
    const base = empty();
    base.notes = [note("Shared", "original"), note("Unchanged", "keep")];
    const local = structuredClone(base),
      remote = structuredClone(base);
    local.notes[0].doc = { type: "doc", content: [paragraph("local edit")] };
    remote.notes[0].doc = { type: "doc", content: [paragraph("remote edit")] };
    local.folders = [folder];
    local.notes[0].folderId = folder.id;
    const result = reconcile(base, local, remote);
    expect(result.workspace.notes).toHaveLength(3);
    expect(result.copies.size).toBe(1);
    expect(
      result.workspace.notes.filter((n) => n.title === "Unchanged"),
    ).toHaveLength(1);
    expect(result.workspace.folders).toHaveLength(1);
  });
  it("does not create conflicts for read timestamps", () => {
    const base = empty();
    base.notes = [note("Same", "text")];
    const local = structuredClone(base),
      remote = structuredClone(base);
    local.notes[0].lastOpenedAt = 5;
    remote.notes[0].lastOpenedAt = 10;
    const result = reconcile(base, local, remote);
    expect(result.workspace.notes).toHaveLength(1);
    expect(result.workspace.notes[0].lastOpenedAt).toBe(10);
  });
});
