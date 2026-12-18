import { it, expect } from "vitest";
import { buildExport, defaults } from "./export";
import { empty, makeNote, paragraph, markdown } from "./store";

it("resolves links after assigning unique paths, excluding private targets", () => {
  const w = empty();
  w.folders = [
    { id: "a", name: "Work", createdAt: 1, updatedAt: 1 },
    { id: "b", name: "Inbox", createdAt: 1, updatedAt: 1 },
  ];
  const target = { ...makeNote("Plan A"), folderId: "b", pinned: true };
  const hidden = { ...makeNote("Hidden"), trashed: true };
  const source = {
    ...makeNote("Start", {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [target, hidden].map((n, i) => ({
            type: "text",
            text: i ? "elsewhere" : "here",
            marks: [{ type: "link", attrs: { href: "#note/" + n.id } }],
          })),
        },
      ],
    }),
    folderId: "a",
  };
  w.notes = [source, target, hidden];
  const { files } = buildExport(w, { kind: "library" });
  expect(files.map((f) => f.path)).toEqual([
    "Index.md",
    "Work/Start.md",
    "Inbox (2)/Plan A.md",
  ]);
  expect(files[1].content).toContain(
    "[here](../Inbox%20%282%29/Plan%20A.md)elsewhere",
  );
  expect(files[0].content).toContain("## Pinned");
  expect(JSON.stringify(files)).not.toMatch(/Hidden|#note\//);
  expect(
    buildExport(w, { kind: "note", id: source.id }).files[0].content,
  ).toContain("hereelsewhere");
});

it("keeps duplicate, blank, reserved, long and Unicode filenames safe", () => {
  const w = empty();
  w.notes = [
    "Index",
    "DRAFT",
    "draft",
    "../x",
    "CON",
    "",
    "नमस्ते 😊",
    "😊".repeat(150),
  ].map((s) => makeNote(s));
  const { files } = buildExport(
    w,
    { kind: "library" },
    { ...defaults, preserveFolders: false },
  );
  const paths = files.map((f) => f.path);
  expect(new Set(paths.map((p) => p.toLowerCase())).size).toBe(9);
  expect(paths).toContain("नमस्ते 😊.md");
  expect(paths).toContain("_CON.md");
  expect(paths).toContain("Untitled thought.md");
  for (const p of paths) {
    expect(p).not.toMatch(/[\\/]/);
    expect(new TextEncoder().encode(p).length).toBeLessThan(256);
  }
});

it("preserves rich text and nested tasks and escapes literal Markdown", () => {
  expect(
    markdown({
      type: "orderedList",
      attrs: { start: 3 },
      content: [
        {
          type: "listItem",
          content: [
            paragraph("Plan"),
            {
              type: "taskList",
              content: [
                {
                  type: "taskItem",
                  attrs: { checked: true },
                  content: [paragraph("Done")],
                },
              ],
            },
          ],
        },
      ],
    }),
  ).toBe("3. Plan\n   - [x] Done\n");
  expect(
    markdown({
      type: "text",
      text: "a*b",
      marks: [{ type: "highlight" }, { type: "strike" }],
    }),
  ).toBe("<mark>~~a\\*b~~</mark>");
  expect(
    markdown({ type: "codeBlock", content: [{ type: "text", text: "```" }] }),
  ).toBe("````\n```\n````\n\n");
});

it("excludes archived notes on request and retains explicit selections", () => {
  const w = empty();
  const n = { ...makeNote("A"), archived: true };
  w.notes = [n];
  expect(
    buildExport(w, { kind: "library" }, { ...defaults, includeArchived: false })
      .files,
  ).toEqual([]);
  expect(buildExport(w, { kind: "selected", ids: [n.id] }).files[1].path).toBe(
    "Archive/Inbox/A.md",
  );
});
