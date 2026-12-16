import { describe, it, expect } from "vitest";
import {
  empty,
  makeNote,
  paragraph,
  parseWorkspace,
  mergeImport,
  links,
  templateDoc,
  markdown,
  safeHref,
} from "./store";
describe("workspace integrity", () => {
  it("round trips notes, trash and preferences", () => {
    const w = empty();
    w.notes = [{ ...makeNote("Hello"), trashed: true }];
    w.preferences.theme = "light";
    expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
  });
  it("rejects invalid documents and executable links", () => {
    const w = empty();
    w.notes = [
      makeNote("Unsafe", {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "bad",
                marks: [
                  { type: "link", attrs: { href: "javascript:alert(1)" } },
                ],
              },
            ],
          },
        ],
      }),
    ];
    expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
    expect(safeHref("https://example.com")).toBe(true);
    expect(safeHref("data:text/html,hi")).toBe(false);
  });
  it("imports copies and remaps internal links", () => {
    const current = empty();
    const a = makeNote("A");
    const b = makeNote("B", {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "A",
              marks: [{ type: "link", attrs: { href: "#note/" + a.id } }],
            },
          ],
        },
      ],
    });
    current.notes = [a];
    const incoming = empty();
    incoming.notes = [a, b];
    const merged = mergeImport(current, incoming);
    expect(merged.notes).toHaveLength(3);
    expect(merged.notes[1].id).not.toBe(a.id);
    expect(links(merged.notes[2].doc)).toEqual([merged.notes[1].id]);
    expect(merged.notes[0]).toEqual(a);
  });
  it("rejects duplicate IDs and unknown versions", () => {
    const w = empty();
    const n = makeNote();
    w.notes = [n, n];
    expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
    expect(() => parseWorkspace('{"version":2}')).toThrow();
  });
  it("templates are valid editable documents and export headings", () => {
    const w = empty();
    w.notes = [makeNote("Plan", templateDoc("plan", "A new idea"))];
    expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
    expect(markdown(w.notes[0].doc)).toContain("## Next three actions");
    expect(markdown(paragraph("Hello"))).toBe("Hello\n\n");
  });
});

it("keeps nested bullet indentation in Markdown exports", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              paragraph("Parent"),
              {
                type: "bulletList",
                content: [{ type: "listItem", content: [paragraph("Child")] }],
              },
            ],
          },
        ],
      },
    ],
  };
  expect(markdown(doc)).toBe("- Parent\n  - Child\n");
});

it("loads older workspaces with the default writing size", () => {
  const old = JSON.parse(JSON.stringify(empty()));
  delete old.preferences.fontSize;
  expect(parseWorkspace(JSON.stringify(old)).preferences.fontSize).toBe(18);
  old.preferences.fontSize = 200;
  expect(() => parseWorkspace(JSON.stringify(old))).toThrow("font size");
});

it("round trips character formatting and rejects unsupported size values", () => {
  const w = empty();
  w.notes = [
    makeNote("Mixed sizes", {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Heading",
              marks: [
                { type: "fontSize", attrs: { size: 22 } },
                { type: "inlineHeading", attrs: { level: 2 } },
              ],
            },
            { type: "text", text: " ordinary" },
          ],
        },
      ],
    }),
  ];
  expect(parseWorkspace(JSON.stringify(w))).toEqual(w);
  w.notes[0].doc.content![0].content![0].marks![0].attrs!.size = 1000;
  expect(() => parseWorkspace(JSON.stringify(w))).toThrow();
});
