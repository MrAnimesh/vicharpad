import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";

async function archive(page: Page) {
  const dialog = page.getByRole("dialog", { name: /Export/ });
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download ZIP" }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^Pagekind-.*\.zip$/);
  const data = unzipSync(await readFile(await file.path()));
  await expect(dialog).toHaveCount(0);
  return Object.fromEntries(
    Object.entries(data).map(([path, bytes]) => [path, strFromU8(bytes)]),
  );
}
test("download a note, folder and explicit selection", async ({ page }) => {
  await page.goto("/#editor");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Create folder").click();
  await page.getByRole("textbox", { name: /folder name/i }).fill("Projects");
  await button("Create folder").last().click();
  await page.getByRole("button", { name: /New thought/ }).click();
  await page.getByLabel("Note title").fill("Plan");
  await page.getByLabel("Note content").fill("Write today");
  await button("Note actions").click();
  const pending = page.waitForEvent("download");
  await button("Export Markdown").click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("Plan.md");
  expect(await readFile(await file.path(), "utf8")).toBe(
    "# Plan\n\nWrite today\n",
  );
  await page.getByRole("button", { name: /New thought/ }).click();
  await page.getByLabel("Note title").fill("Draft");
  await button("Actions for folder Projects").click();
  await button("Export folder").click();
  const folder = await archive(page);
  expect(Object.keys(folder).sort()).toEqual([
    "Index.md",
    "Projects/Draft.md",
    "Projects/Plan.md",
  ]);
  await button("Select notes to move").click();
  await page.getByLabel("Select note: Plan").check();
  await button("Selected note actions").click();
  await button("Export selected").click();
  await page.getByLabel("Preserve folder structure").uncheck();
  expect(Object.keys(await archive(page)).sort()).toEqual([
    "Index.md",
    "Plan.md",
  ]);
});
test("mobile library preview updates with trash and metadata", async ({
  page,
}) => {
  await page.goto("/#editor");
  await page.getByLabel("Note title").fill("Example");
  await page.getByRole("button", { name: "Note actions" }).click();
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.setViewportSize({ width: 375, height: 667 });
  await page
    .getByRole("button", { name: "Export library as Markdown" })
    .click();
  await expect(
    page.getByText("No notes to export with these options."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download ZIP" }),
  ).toBeDisabled();
  await page.getByLabel("Include trashed notes").check();
  await page.getByLabel("Include note metadata").check();
  await expect(page.locator(".export-summary")).toContainText("1 note ·");
  expect(
    await page
      .locator(".export-dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  const files = await archive(page);
  expect(files["Trash/Inbox/Example.md"]).toContain("trashed: true");
  expect(files["Index.md"]).toContain("Trash/Inbox/Example.md");
});
