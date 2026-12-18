import { expect, test } from "@playwright/test";

test("offline edits coalesce across reloads, survive retries and preserve parent order", async ({
  page,
}) => {
  await page.goto("/#editor");
  const title = page.getByLabel("Note title");
  const saved = () =>
    expect(page.locator(".save-state")).toContainText("Saved on this device");
  await title.fill("First");
  await saved();
  await page.context().setOffline(true);
  await title.fill("Second");
  await saved();
  await page.context().setOffline(false);
  await page.reload();
  await expect(title).toHaveValue("Second");
  await saved();
  const first = await page.evaluate(async () => {
    const { uploadQueue } = await import("/src/repository.ts");
    return uploadQueue.claim("file-A", 1000);
  });
  expect(first.revision.value.title).toBe("Second");
  expect(first.revision.parents).toEqual([]);
  expect(first.revision.value.lastOpenedAt).toBeUndefined();
  await title.fill("Third");
  await saved();
  const retry = await page.evaluate(async (upload) => {
    const { uploadQueue: q } = await import("/src/repository.ts");
    const during = await q.claim("other", 1500);
    await q.finish(upload, false, 2000);
    const delayed = await q.claim("other", 2500);
    const next = await q.claim("other", 3000);
    const stale = await q.finish(upload, true, 3100);
    return { during, delayed, next, stale };
  }, first);
  expect(retry.during).toBeNull();
  expect(retry.delayed).toBeNull();
  expect(retry.stale).toBe(false);
  expect(retry.next).toMatchObject({
    revision: first.revision,
    fileId: "file-A",
    attempts: 2,
  });
  await page.reload();
  await saved();
  const result = await page.evaluate(async (previous) => {
    const { uploadQueue: q } = await import("/src/repository.ts");
    await q.finish(previous, true, 4000);
    const child = await q.claim("file-B", 5000);
    const expired = await q.claim("file-C", 126000);
    await q.finish(expired, true, 127000);
    return { child, expired, remaining: await q.claim("other", 128000) };
  }, retry.next);
  expect(result.child.revision.parents).toEqual([first.revision.revisionId]);
  expect(result.child.revision.value.title).toBe("Third");
  expect(result.expired.fileId).toBe("file-B");
  expect(result.expired.revision).toEqual(result.child.revision);
  expect(result.remaining).toBeNull();
});

test("v1 IndexedDB bootstrap, folder edits, trash, deletion and local-only changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const open = indexedDB.open("pagekind", 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore("workspaces");
      store.add(
        JSON.stringify({
          version: 2,
          revision: "before",
          preferences: {
            theme: "light",
            lastNote: null,
            wordCount: false,
            fontSize: 18,
          },
          folders: [{ id: "same", name: "Ideas", createdAt: 1, updatedAt: 1 }],
          notes: [
            {
              id: "same",
              title: "Existing",
              doc: { type: "doc", content: [{ type: "paragraph" }] },
              folderId: "same",
              createdAt: 1,
              updatedAt: 2,
              pinned: true,
              trashed: false,
              archived: false,
            },
          ],
        }),
        "guest",
      );
    };
    open.onsuccess = () => open.result.close();
  });
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { repository: r, uploadQueue: q } =
      await import("/src/repository.ts");
    const workspace = await r.load();
    async function save() {
      const expected = workspace.revision;
      workspace.revision = crypto.randomUUID();
      await r.save(workspace, expected);
    }
    async function consume() {
      const item = await q.claim(crypto.randomUUID());
      if (!item) return null;
      await q.finish(item, true);
      return item.revision;
    }
    const roots = [await consume(), await consume()];
    workspace.preferences.theme = "dark";
    workspace.notes[0].lastOpenedAt = 123;
    await save();
    const local = await consume();
    workspace.folders[0].name = "New";
    await save();
    const renamed = await consume();
    workspace.notes[0].trashed = true;
    await save();
    const trash = await consume();
    workspace.notes = [];
    workspace.folders = [];
    await save();
    return {
      roots,
      local,
      renamed,
      trash,
      deletions: [await consume(), await consume()],
      remaining: await consume(),
    };
  });
  expect(result.roots.map((r) => r.kind).sort()).toEqual(["folder", "note"]);
  expect(result.local).toBeNull();
  expect(result.renamed.value.name).toBe("New");
  expect(result.trash.value.trashed).toBe(true);
  for (const rev of result.deletions) {
    expect(rev.op).toBe("delete");
    expect(rev.entityId).toBe("same");
    expect(rev.value).toBeUndefined();
    expect(rev.parents).toEqual([
      rev.kind === "note" ? result.trash.revisionId : result.renamed.revisionId,
    ]);
  }
  expect(result.remaining).toBeNull();
});

test("an aborted outbox write rolls back the workspace", async ({ page }) => {
  await page.goto("/#editor");
  const title = page.getByLabel("Note title");
  await title.fill("Committed");
  await expect(page.locator(".save-state")).toContainText(
    "Saved on this device",
  );
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.name === "outbox") this.transaction.abort();
      return request;
    };
  });
  await title.fill("Unsaved");
  await expect(page.getByRole("alert")).toContainText("could not be saved");
  await expect(title).toHaveValue("Unsaved");
  await page.reload();
  await expect(title).toHaveValue("Committed");
});
