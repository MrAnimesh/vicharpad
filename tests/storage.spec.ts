import { expect, test } from "@playwright/test";

test("migration keeps the original, then reads newer IndexedDB edits", async ({
  page,
}) => {
  const original = JSON.stringify({
    version: 2,
    revision: "before",
    folders: [{ id: "f", name: "Ideas", createdAt: 1, updatedAt: 1 }],
    preferences: {
      theme: "dark",
      lastNote: "n",
      wordCount: true,
      fontSize: 18,
    },
    notes: [
      {
        id: "n",
        title: "Existing",
        folderId: "f",
        pinned: true,
        createdAt: 1,
        updatedAt: 2,
        archived: false,
        trashed: false,
        doc: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "First draft",
                  marks: [{ type: "bold" }],
                },
              ],
            },
          ],
        },
      },
    ],
  });
  await page.goto("/");
  await page.evaluate(
    (raw) => localStorage.setItem("luma.workspace.v1", raw),
    original,
  );
  await page.goto("/#editor");
  await page.reload();
  await expect(page.getByLabel("Note title")).toHaveValue("Existing");
  await expect(page.locator(".tiptap strong")).toHaveText("First draft");
  await expect(page.locator(".note-location")).toContainText("Ideas");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByLabel("Note title").fill("Updated");
  await expect(page.locator(".save-state")).toContainText(
    "Saved on this device",
  );
  await page.reload();
  await expect(page.getByLabel("Note title")).toHaveValue("Updated");
  expect(
    await page.evaluate(() => localStorage.getItem("luma.workspace.v1")),
  ).toBe(original);
  await expect(page.locator(".note-card")).toHaveCount(1);
});

test("aborted migration can be retried without overwriting the original", async ({
  page,
}) => {
  const original = JSON.stringify({
    version: 1,
    revision: "old",
    notes: [],
    preferences: { theme: "dark", wordCount: false, lastNote: null },
  });
  await page.addInitScript((raw) => {
    if (sessionStorage.getItem("tried")) return;
    sessionStorage.setItem("tried", "yes");
    localStorage.setItem("luma.workspace.v1", raw);
    IDBObjectStore.prototype.add = function () {
      throw new DOMException("Full", "QuotaExceededError");
    };
  }, original);
  await page.goto("/#editor");
  await expect(page.getByRole("alert")).toContainText("Browser storage");
  await expect(page.getByRole("button", { name: "Start fresh" })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("luma.workspace.v1")),
  ).toBe(original);
});

test("fresh notes save without writing the legacy key and reach another tab", async ({
  page,
}) => {
  await page.goto("/#editor");
  const other = await page.context().newPage();
  await other.goto("/#editor");
  await expect(other.getByLabel("Note title")).toBeVisible();
  await page.getByLabel("Note title").fill("Across tabs");
  await expect(other.locator(".note-card")).toContainText("Across tabs");
  expect(
    await page.evaluate(() => localStorage.getItem("luma.workspace.v1")),
  ).toBeNull();
  await page.reload();
  await expect(page.getByLabel("Note title")).toHaveValue("Across tabs");
});
