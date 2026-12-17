import { Mark, type Editor } from "@tiptap/react";
import { FONT_SIZES } from "./store";

export const CharacterSize = Mark.create({
  name: "fontSize",
  keepOnSplit: false,
  priority: 110,
  addAttributes() {
    return {
      size: {
        default: 18,
        parseHTML: (element) => {
          const size = Number(
            element.getAttribute("data-font-size") ||
              element.style.fontSize.replace("px", ""),
          );
          return (FONT_SIZES as readonly number[]).includes(size) ? size : 18;
        },
      },
    };
  },
  parseHTML() {
    return [
      { tag: "span[data-font-size]" },
      { tag: 'span[style*="font-size"]' },
    ];
  },
  renderHTML({ mark }) {
    return [
      "span",
      {
        "data-font-size": mark.attrs.size,
        style: `font-size: ${mark.attrs.size}px`,
      },
      0,
    ];
  },
});

export const InlineHeading = Mark.create({
  name: "inlineHeading",
  keepOnSplit: false,
  addAttributes() {
    return {
      level: {
        default: 2,
        parseHTML: (element) =>
          Number(element.getAttribute("data-inline-heading")) || 2,
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-inline-heading]" }];
  },
  renderHTML({ mark }) {
    return [
      "span",
      { "data-inline-heading": mark.attrs.level, class: "inline-heading" },
      0,
    ];
  },
});

export function selectedFontSize(
  editor: Editor | null,
  fallback: number,
): number | "mixed" {
  if (!editor) return fallback;
  const { from, to, empty } = editor.state.selection;
  if (empty) return editor.getAttributes("fontSize").size || fallback;
  const sizes = new Set<number>();
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText && pos < to && pos + node.nodeSize > from)
      sizes.add(
        node.marks.find((m) => m.type.name === "fontSize")?.attrs.size ||
          fallback,
      );
  });
  return sizes.size > 1 ? "mixed" : [...sizes][0] || fallback;
}

export function toggleInlineHeading(editor: Editor) {
  const wasHeading =
    editor.isActive("inlineHeading") || editor.isActive("heading");
  const { from, to } = editor.state.selection;
  const chain = editor.chain().focus();
  if (!editor.state.selection.empty) chain.setTextSelection({ from, to });
  chain.command(({ tr, state }) => {
    // Preserve the appearance of existing block headings while allowing their
    // selected characters (or subsequent typing) to return to normal text.
    const headings: { pos: number; size: number; level: number }[] = [];
    tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
      if (node.type.name === "heading")
        headings.push({ pos, size: node.nodeSize, level: node.attrs.level });
    });
    for (const heading of headings) {
      tr.setNodeMarkup(heading.pos, state.schema.nodes.paragraph);
      tr.addMark(
        heading.pos + 1,
        heading.pos + heading.size - 1,
        state.schema.marks.inlineHeading.create({ level: heading.level }),
      );
    }
    return true;
  });
  if (wasHeading) chain.unsetMark("inlineHeading").run();
  else chain.setMark("inlineHeading", { level: 2 }).run();
}

export const SoftHighlight = Mark.create({
  name: "highlight",
  addAttributes() {
    return {
      color: {
        default: "amber",
        parseHTML: (element) => {
          const color = element.getAttribute("data-highlight");
          return ["red", "amber", "sage", "rose", "lavender"].includes(
            color || "",
          )
            ? color
            : "amber";
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "mark[data-highlight]" }];
  },
  renderHTML({ mark }) {
    return ["mark", { "data-highlight": mark.attrs.color }, 0];
  },
});

export const TextColor = Mark.create({
  name: "textColor",
  addAttributes() {
    return {
      color: {
        default: "blue",
        parseHTML: (element) => element.getAttribute("data-text-color"),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-text-color]", getAttrs: (element) =>
      ["blue", "green", "red", "purple", "brown"].includes(element.getAttribute("data-text-color") || "") ? {} : false }];
  },
  renderHTML({ mark }) {
    return ["span", { "data-text-color": mark.attrs.color }, 0];
  },
});
