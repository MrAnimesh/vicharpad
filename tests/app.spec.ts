import { test, expect } from "@playwright/test";
test("capture, persist, extract and restore a thought", async ({ page }) => {
  await page.goto("/#editor");
  await page
    .getByRole("textbox", { name: "Note title" })
    .fill("An idea worth keeping");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill("Build a tiny garden.");
  await expect(
    page.getByText("Saved on this device", { exact: true }).first(),
  ).toBeVisible();
  await page.waitForTimeout(550);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
    "An idea worth keeping",
  );
  await expect(body).toContainText("Build a tiny garden.");
  await body.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Shape this thought" }).click();
  await page.getByRole("button", { name: "Extract a linked note" }).click();
  await expect(page.locator(".note-card")).toHaveCount(2);
  await expect(body.locator("a")).toContainText("Build a tiny garden.");
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Restore note", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(0);
});
test("mobile capture and templates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Grow an idea" }).click();
  await expect(
    page.getByRole("textbox", { name: "Note content" }),
  ).toContainText("Next three actions");
  await expect(
    page.getByRole("textbox", { name: "Note title" }),
  ).toBeInViewport();
  await expect(page.locator(".tiptap p").first()).toHaveAttribute(
    "data-placeholder",
    "What possibility would you like to explore?",
  );
  await page.getByRole("button", { name: "Toggle library" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.getByRole("button", { name: "Back to writing" }).click();
  await expect(page.locator(".sidebar")).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
test("invalid stored data remains recoverable", async ({ page }) => {
  await page.goto("/#editor");
  await page.evaluate(() =>
    localStorage.setItem("luma.workspace.v1", "broken-json"),
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("couldn’t be read");
  await page.getByRole("textbox", { name: "Note title" }).fill("Unsaved");
  await page.waitForTimeout(600);
  expect(
    await page.evaluate(() => localStorage.getItem("luma.workspace.v1")),
  ).toBe("broken-json");
});
test("quota failure keeps content and offers backup", async ({ page }) => {
  await page.goto("/#editor");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await page.getByRole("textbox", { name: "Note title" }).fill("Still here");
  await expect(page.getByRole("alert")).toContainText("could not be saved");
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
    "Still here",
  );
  await expect(
    page.getByRole("button", { name: "Download backup" }),
  ).toBeVisible();
});

test("backup export and import retain independent linked copies", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Grow an idea" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export workspace" }).click();
  const file = await downloaded;
  const filePath = await file.path();
  await page.locator("input[type=file]").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: await (await import("node:fs/promises")).readFile(filePath!) });
  await page.getByRole("checkbox", { name: /Import / }).first().check();
  await page.getByRole("button", { name: "Import 1 note", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(2);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".note-card")).toHaveCount(2);
});

test("conflicting tab changes preserve local copies and subsequent edits", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("Local draft");
  await page.evaluate(() => {
    const incoming = {
      version: 1,
      revision: "external-revision",
      preferences: { theme: "dark", lastNote: null, wordCount: false },
      notes: [
        {
          id: "external",
          title: "Other tab",
          doc: { type: "doc", content: [{ type: "paragraph" }] },
          createdAt: Date.now(),
          updatedAt: Date.now(),
          pinned: false,
          archived: false,
          trashed: false,
        },
      ],
    };
    localStorage.setItem("luma.workspace.v1", JSON.stringify(incoming));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "luma.workspace.v1",
        newValue: JSON.stringify(incoming),
      }),
    );
  });
  await expect(page.getByRole("alert")).toContainText("Saving is paused");
  await page.getByRole("button", { name: "Keep local copies & merge" }).click();
  await page
    .getByRole("textbox", { name: "Note title" })
    .fill("Preserved local draft");
  await page.waitForTimeout(550);
  await page.reload();
  await expect(page.locator(".note-card")).toHaveCount(2);
  await expect(
    page.locator(".note-card").filter({ hasText: "Other tab" }),
  ).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
    "Preserved local draft",
  );
});

test("search and edit a 500-note workspace", async ({ page }) => {
  await page.goto("/#editor");
  await page.evaluate(() => {
    const notes = Array.from({ length: 500 }, (_, i) => ({
      id: String(i),
      title: `Thought ${i}`,
      doc: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: `A short idea about project ${i}.` },
            ],
          },
        ],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false,
      archived: false,
      trashed: false,
    }));
    localStorage.setItem(
      "luma.workspace.v1",
      JSON.stringify({
        version: 1,
        revision: "fixture",
        preferences: { theme: "dark", lastNote: "499", wordCount: false },
        notes,
      }),
    );
  });
  await page.reload();
  await page.getByRole("textbox", { name: "Search notes" }).fill("Thought 499");
  await expect(page.locator(".note-card")).toHaveCount(1);
  await page
    .getByRole("textbox", { name: "Note content" })
    .fill("Still responsive with 500 notes.");
  await page.waitForTimeout(550);
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Note content" }),
  ).toContainText("Still responsive with 500 notes.");
});

test("command palette supports keyboard search and returns focus", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).focus();
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByPlaceholder("Search notes and actions…");
  await expect(search).toBeFocused();
  await page.keyboard.type("focus");
  await expect(
    page.getByRole("button", { name: "Focus mode", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "Note title" })).toBeFocused();
});

test("individual delete preserves other notes and can be undone", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Grow an idea" }).click();
  await page.getByRole("button", { name: "New thought", exact: false }).click();
  await page
    .getByRole("textbox", { name: "Note title" })
    .fill("Keep this note");
  await page.locator(".note-card").filter({ hasText: "Idea → plan" }).hover();
  await page
    .getByRole("button", { name: "Delete note: Idea → plan", exact: true })
    .click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
    "Keep this note",
  );
  await page
    .locator(".toast")
    .getByRole("button", { name: "Undo", exact: true })
    .click();
  await expect(page.locator(".note-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(
    "Idea → plan",
  );
  await page.waitForTimeout(550);
  await page.reload();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await page.locator(".note-card").filter({ hasText: "Idea → plan" }).hover();
  await page
    .getByRole("button", { name: "Restore note: Idea → plan", exact: true })
    .click();
  await expect(page.locator(".note-card")).toHaveCount(0);
});

test("formatting buttons update immediately and preserve the writing selection", async ({
  page,
}) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  const italic = page.getByRole("button", { name: "Italic", exact: true });
  const quote = page.getByRole("button", { name: "Quote", exact: true });
  await body.click();
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "false");
  await italic.click();
  await expect(italic).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("A quiet thought");
  await expect(body.locator("em")).toHaveText("A quiet thought");
  await expect(body.locator("em")).toHaveCSS("font-style", "italic");
  await italic.click();
  await expect(italic).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ControlOrMeta+a");
  await bold.click();
  await expect(body.locator("strong")).toHaveText("A quiet thought");
  await bold.click();
  await expect(body.locator("strong")).toHaveCount(0);
  await quote.click();
  await expect(quote).toHaveAttribute("aria-pressed", "true");
  await expect(body.locator("blockquote")).toContainText("A quiet thought");
  await quote.click();
  await expect(quote).toHaveAttribute("aria-pressed", "false");
  await expect(body.locator("blockquote")).toHaveCount(0);
});

test("bullet toggle and keyboard indentation", async ({ page }) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  const bullet = page.getByRole("button", { name: "Bullet list", exact: true });
  await body.click();
  await bullet.click();
  await page.keyboard.type("Parent");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Child");
  await page.keyboard.press("Tab");
  await expect(body.locator("ul > li > ul > li")).toHaveText("Child");
  await page.keyboard.press("Shift+Tab");
  await expect(body.locator("ul ul")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await bullet.click();
  await expect(body.locator("ul ul")).toHaveCount(0);
  await expect(body.locator(":scope > p").first()).toHaveText("Child");
});

test("external links have titles, URL previews, safe navigation and URL copying", async ({
  page,
}) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill("Read the guide");
  await page.keyboard.press("ControlOrMeta+a");
  await page
    .getByRole("button", { name: "Insert external link", exact: true })
    .click();
  await expect(page.getByLabel("Link title", { exact: true })).toHaveValue(
    "Read the guide",
  );
  await page
    .getByLabel("Website URL", { exact: true })
    .fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Save link" }).click();
  await expect(page.getByRole("alert")).toContainText("http");
  await page
    .getByLabel("Website URL", { exact: true })
    .fill("example.com/guide");
  await page.getByRole("button", { name: "Save link" }).click();
  const link = body.getByRole("link", { name: "Read the guide" });
  await expect(link).toHaveAttribute("href", "https://example.com/guide");
  await expect(link).toHaveAttribute("title", "https://example.com/guide");
  await expect(link).toHaveCSS("color", "rgb(36, 94, 199)");
  await page.evaluate(() => {
    (window as any).__opened = [];
    window.open = ((...args: unknown[]) => {
      (window as any).__opened.push(args);
      return null;
    }) as typeof window.open;
  });
  await link.click();
  expect(await page.evaluate(() => (window as any).__opened[0])).toEqual([
    "https://example.com/guide",
    "_blank",
    "noopener,noreferrer",
  ]);
  await body.focus();
  await page.keyboard.press("ControlOrMeta+a");
  const clipboard = await body.evaluate((el) => {
    const data = new DataTransfer();
    el.dispatchEvent(
      new ClipboardEvent("copy", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    );
    return {
      plain: data.getData("text/plain"),
      html: data.getData("text/html"),
    };
  });
  expect(clipboard.plain).toBe("https://example.com/guide");
  expect(clipboard.html).toContain("Read the guide");
  await page.waitForTimeout(550);
  await page.reload();
  await expect(link).toHaveAttribute("title", "https://example.com/guide");
});

test("writing size persists and visible pins organize compact note rows", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page
    .getByRole("textbox", { name: "Note title" })
    .fill("A note to keep close");
  await page
    .getByRole("textbox", { name: "Note content" })
    .fill(
      "A long preview that should remain on a single line in the library, even when the note has plenty to say.",
    );
  await page.keyboard.press("ControlOrMeta+a");
  await page
    .getByRole("combobox", { name: "Writing font size" })
    .selectOption("22");
  await expect(page.locator('.tiptap [data-font-size="22"]')).toHaveCSS(
    "font-size",
    "22px",
  );
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Pin note", exact: true }).click();
  await page.getByRole("button", { name: /^Pinned/ }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await expect(page.locator(".note-card p")).toHaveCSS("white-space", "nowrap");
  await expect(page.locator(".note-card time")).toHaveCount(0);
  await page.waitForTimeout(550);
  await page.reload();
  await page.getByRole("textbox", { name: "Note content" }).click();
  await expect(
    page.getByRole("combobox", { name: "Writing font size" }),
  ).toHaveValue("22");
  await page.getByRole("button", { name: "Note actions" }).click();
  await expect(page.getByRole("button", { name: "Unpin note", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: /^Pinned/ }).click();
  await page.locator(".note-card").hover();
  await page
    .getByRole("button", {
      name: "Unpin note: A note to keep close",
      exact: true,
    })
    .click();
  await expect(page.locator(".note-card")).toHaveCount(0);
});

test("font size changes only selected characters and future typing", async ({
  page,
}) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill("Alpha beta gamma");
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
  await page
    .getByRole("combobox", { name: "Writing font size" })
    .selectOption("22");
  await expect(body.locator('[data-font-size="22"]')).toHaveText("beta");
  await expect(body).toHaveCSS("font-size", "18px");
  await page.keyboard.press("ArrowRight");
  await page
    .getByRole("combobox", { name: "Writing font size" })
    .selectOption("16");
  await page.keyboard.type(" small");
  await expect(body.locator('[data-font-size="16"]')).toHaveText(" small");
  await expect(body.locator('[data-font-size="22"]')).toHaveText("beta");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(
    page.getByRole("combobox", { name: "Writing font size" }),
  ).toHaveValue("mixed");
  await page.waitForTimeout(550);
  await page.reload();
  await expect(body.locator('[data-font-size="22"]')).toHaveText("beta");
  await expect(body.locator('[data-font-size="16"]')).toHaveText(" small");
});

test("heading can turn off mid-paragraph without changing earlier heading text", async ({
  page,
}) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.click();
  await page
    .getByRole("combobox", { name: "Writing font size" })
    .selectOption("22");
  const heading = page.getByRole("button", { name: "Heading", exact: true });
  await heading.click();
  await expect(heading).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Heading words");
  await heading.click();
  await expect(heading).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("combobox", { name: "Writing font size" }),
  ).toHaveValue("22");
  await page.keyboard.type(" ordinary words");
  await expect(body.locator("p")).toHaveCount(1);
  await expect(body.locator(".inline-heading")).toHaveText("Heading words");
  await expect(body.locator('[data-font-size="22"]')).toContainText(
    "ordinary words",
  );
  await expect(body.locator('[data-font-size="22"]')).toHaveCSS(
    "font-size",
    "22px",
  );
  await page.waitForTimeout(550);
  await page.reload();
  await expect(body.locator(".inline-heading")).toHaveText("Heading words");
  await expect(body).toContainText("ordinary words");
});

test("turning off an existing template heading preserves its text and starts normal typing", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Grow an idea" }).click();
  const section = page.getByRole("heading", { name: "The idea", exact: true });
  await section.click();
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "Heading", exact: true }).click();
  await page.keyboard.type(" normal");
  const body = page.getByRole("textbox", { name: "Note content" });
  await expect(body.locator(".inline-heading").first()).toHaveText("The idea");
  await expect(body.locator("p").first()).toContainText("normal");
});


test("folder bulk delete moves only selected notes to Trash", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Create folder" }).click();
  await page.getByRole("textbox", { name: /folder name/i }).fill("Projects");
  await page.getByRole("button", { name: "Create folder", exact: true }).last().click();
  await page.getByRole("button", { name: "New thought" }).click();
  await page.getByRole("textbox", { name: "Note title" }).fill("Remove me");
  await page.getByRole("button", { name: "New thought" }).click();
  await page.getByRole("textbox", { name: "Note title" }).fill("Keep me");
  await page.getByRole("button", { name: "Select notes to move" }).click();
  await page.getByRole("checkbox", { name: "Select note: Remove me" }).check();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Selected note actions" }).click();
  await page.getByRole("button", { name: "Delete selected notes", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await expect(page.locator(".note-card")).toContainText("Keep me");
  await expect(page.getByRole("button", { name: "Select notes to move" })).toBeVisible();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await expect(page.locator(".note-card")).toContainText("Remove me");
});


test("expanded library opens a note and returns to writing", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: "Grow an idea" }).click();
  await page.getByRole("button", { name: "Browse library" }).click();
  const library = page.getByRole("dialog", { name: "Browse library" });
  await expect(library).toBeVisible();
  await library.getByRole("textbox", { name: "Search notes" }).fill("Idea");
  await library.locator(".note-open").first().click();
  await expect(library).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Idea → plan");
  await page.getByRole("button", { name: "Browse library" }).click();
  await page.keyboard.press("Escape");
  await expect(library).toHaveCount(0);
});

test("connected notes return to their source reading position", async ({ page }) => {
  await page.goto("/#editor");
  await page.evaluate(() => {
    const base = { createdAt: Date.now(), updatedAt: Date.now(), pinned: false, archived: false, trashed: false };
    const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const notes = [
      { ...base, id: "parent", title: "Parent", doc: { type: "doc", content: [ ...Array.from({ length: 50 }, (_, i) => paragraph(`Paragraph ${i}`)), { type: "paragraph", content: [{ type: "text", text: "Visit child", marks: [{ type: "link", attrs: { href: "#note/child" } }] }] }, ...Array.from({ length: 20 }, (_, i) => paragraph(`After ${i}`)) ] } },
      { ...base, id: "child", title: "Child", doc: { type: "doc", content: [paragraph("Child content")] } },
    ];
    localStorage.setItem("luma.workspace.v1", JSON.stringify({ version: 1, revision: "test", preferences: { theme: "light", lastNote: "parent", wordCount: false }, notes }));
  });
  await page.reload();
  const link = page.getByRole("textbox", { name: "Note content" }).locator('a[href="#note/child"]');
  await link.scrollIntoViewIfNeeded();
  const before = await page.locator(".writing-scroll").evaluate(el => el.scrollTop);
  await link.click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Child");
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Parent");
  await expect.poll(() => page.locator(".writing-scroll").evaluate(el => el.scrollTop)).toBe(before);
  await expect(page.getByRole("button", { name: "Go back" })).toHaveCount(0);
});

test("highlighter applies red immediately, changes color, and persists", async ({ page }) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await expect(body).toHaveCSS("font-size", "18px");
  await body.fill("one gentle thought");
  await body.evaluate((el) => {
    const text = el.querySelector("p")!.firstChild!;
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.setStart(text, 4); range.setEnd(text, 10);
    selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
  const highlighter = page.getByRole("button", { name: "Highlight text" });
  await expect(highlighter).toHaveAttribute("data-color", "red");
  await highlighter.click();
  await expect(body.locator('mark[data-highlight="red"]')).toHaveText("gentle");
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true);
  await page.getByRole("button", { name: "Choose highlight color" }).click();
  await page.getByRole("button", { name: "Sage", exact: true }).click();
  await expect(highlighter).toHaveAttribute("data-color", "sage");
  await page.waitForTimeout(550);
  await page.reload();
  await expect(body.locator('mark[data-highlight="red"]')).toHaveText("gentle");
  await page.getByRole("button", { name: "Choose highlight color" }).click();
  await page.getByRole("button", { name: "Sage", exact: true }).click();
  await body.locator("mark").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection()!;
    selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await highlighter.click();
  await expect(body.locator("mark")).toHaveCount(0);
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true);
  await expect(body).toContainText("one gentle thought");
});

test("new paragraphs start at the default writing size", async ({ page }) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  const size = page.getByRole("combobox", { name: "Writing font size" });
  await body.click();
  await size.selectOption("24");
  await page.keyboard.type("Larger text");
  await page.keyboard.press("Enter");
  await expect(size).toHaveValue("18");
  await page.keyboard.type("Normal text");
  await expect(body.locator('p').first().locator('[data-font-size="24"]')).toHaveText("Larger text");
  await expect(body.locator('p').nth(1)).toHaveText("Normal text");
  await expect(body.locator('p').nth(1)).toHaveCSS("font-size", "18px");
  await page.getByRole("button", { name: "Heading", exact: true }).click();
  await page.keyboard.type(" heading");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Next paragraph");
  await expect(body.locator('p').nth(2).locator('.inline-heading')).toHaveCount(0);
  await expect(size).toHaveValue("18");
});


test("new paragraphs use 18px with an older saved font preference", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("Older workspace");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("luma.workspace.v1"))).not.toBeNull();
  await page.evaluate(() => {
    const workspace = JSON.parse(localStorage.getItem("luma.workspace.v1")!);
    workspace.preferences.fontSize = 24;
    localStorage.setItem("luma.workspace.v1", JSON.stringify(workspace));
  });
  await page.reload();
  const body = page.getByRole("textbox", { name: "Note content" });
  const size = page.getByRole("combobox", { name: "Writing font size" });
  await body.click();
  await page.keyboard.type("First paragraph");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Next paragraph");
  await expect(size).toHaveValue("18");
  await expect(body.locator("p").nth(1)).toHaveCSS("font-size", "18px");
});


test("note actions close on outside click", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("A thought");
  const actions = page.getByRole("button", { name: "Note actions" });
  await expect(page.getByRole("button", { name: "Pin current note" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete current note" })).toHaveCount(0);
  await actions.click();
  await expect(page.getByRole("button", { name: "Pin note", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Note content" }).click();
  await expect(page.getByRole("button", { name: "Pin note", exact: true })).toBeHidden();
  await actions.click();
  await actions.click();
  await expect(page.getByRole("button", { name: "Pin note", exact: true })).toBeHidden();
});


test("formatting stays visible in long notes and focus hides the header", async ({ page }) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill(Array.from({ length: 100 }, (_, i) => `Line ${i}`).join("\n"));
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator(".writing-scroll").evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(toolbar).toBeInViewport();
    await expect(page.getByRole("button", { name: "Bold", exact: true })).toBeInViewport();
  }
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(toolbar).toBeInViewport();
  await page.getByRole("button", { name: "Exit focus", exact: true }).click();
  await expect(page.locator(".topbar")).toBeVisible();
});

test("selected text colors persist and can be reset", async ({ page }) => {
  await page.goto("/#editor");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill("Color this only");
  await body.locator("p").evaluate(el => {
    const range = document.createRange();
    range.setStart(el.firstChild!, 0);
    range.setEnd(el.firstChild!, 5);
    const selection = window.getSelection()!;
    selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await page.getByRole("button", { name: "Choose text color" }).click();
  await expect(page.getByRole("button", { name: "Muted red", exact: true })).toHaveAttribute("title", "Muted red");
  await page.getByRole("button", { name: "Muted red", exact: true }).click();
  await expect(body.locator('[data-text-color="red"]')).toHaveText("Color");
  await expect(body).toHaveText("Color this only");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(body.locator('[data-text-color="red"]')).toHaveText("Color");
  await body.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Choose text color" }).click();
  await page.getByRole("button", { name: "Default text color", exact: true }).click();
  await expect(body.locator("[data-text-color]")).toHaveCount(0);
});


test("select all and deselect all follow the current note list", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("First idea");
  await page.getByRole("button", { name: "New thought", exact: false }).click();
  await page.getByRole("textbox", { name: "Note title" }).fill("Second idea");
  await page.getByRole("button", { name: "Select notes to move" }).click();
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Select note: First idea" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Select note: Second idea" })).toBeChecked();
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Deselect all", exact: true }).click();
  await expect(page.getByText("0 selected", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Select note: First idea" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Select note: Second idea" })).not.toBeChecked();
});

test("Library section collapses independently and remembers its state", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("button", { name: /^Pinned/ }).click();
  const toggle = page.getByRole("button", { name: "Toggle Library section" });
  await toggle.click();
  await expect(toggle).toContainText("Pinned");
  await expect(page.getByRole("navigation", { name: "Library views" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "FOLDERS", exact: true })).toBeVisible();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(page.getByRole("button", { name: /^All notes/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Trash/ })).toBeVisible();
});

test("reading mode is read-only and remembers reading position", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("A chapter");
  const body = page.getByRole("textbox", { name: "Note content" });
  await body.fill(Array.from({ length: 100 }, (_, i) => `Thought ${i}`).join("\n"));
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Read mode", exact: true }).click();
  const reader = page.getByRole("dialog", { name: "Reading mode" });
  await expect(reader).toBeVisible();
  await expect(reader.getByRole("heading", { name: "A chapter" })).toBeVisible();
  await expect(reader.locator('[contenteditable="true"]')).toHaveCount(0);
  await page.getByRole("combobox", { name: "Reading font size" }).selectOption("24");
  await page.getByRole("combobox", { name: "Reading theme" }).selectOption("dark");
  await reader.locator(".reading-scroll").evaluate(el => { el.scrollTop = 500; });
  await expect.poll(() => page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("luma.reading.position.")) || ""))).toBe("500");
  await page.getByRole("button", { name: "Exit reading mode" }).click();
  await expect(reader).toHaveCount(0);
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Read mode", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Reading theme" })).toHaveValue("dark");
  await expect.poll(() => reader.locator(".reading-scroll").evaluate(el => el.scrollTop)).toBe(500);
  await page.keyboard.press("Escape");
  await expect(reader).toHaveCount(0);
  await expect(body).toContainText("Thought 99");
});

test("homepage introduces Pagekind and opens the editor on mobile and desktop", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Little thoughts.");
  await expect(page.getByText("Your notes stay in this browser.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole("link", { name: "Start writing", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Note content" })).toBeVisible();
  await page.getByRole("textbox", { name: "Note title" }).fill("From the homepage");
  await page.getByRole("textbox", { name: "Note content" }).fill("An idea worth keeping");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("From the homepage");
});


test("Pagekind branding links home without losing existing notes", async ({ page }) => {
  await page.goto("/#editor");
  await page.getByRole("textbox", { name: "Note title" }).fill("Keep my notes");
  await page.getByRole("link", { name: "Pagekind home" }).click();
  await expect(page).toHaveTitle("Pagekind — room to think");
  await expect(page.locator(".home-nav .home-brand")).toContainText("pagekind");
  await page.getByRole("link", { name: "Open editor", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue("Keep my notes");
});
