import { test, expect, type Page } from "@playwright/test";

test.skip(
  process.env.VITE_ACCOUNTS !== "true",
  "Requires the optional accounts build",
);
const workspaceId = "a".repeat(64);
type Files = Map<string, { meta: any; content: any }>;
async function simulate(page: Page, files: Files) {
  await page.route("https://www.googleapis.com/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    expect(req.headers().authorization).toBe("Bearer short-lived");
    if (url.pathname.endsWith("/generateIds"))
      return route.fulfill({ json: { ids: [crypto.randomUUID()] } });
    if (req.method() === "POST") {
      const parts = req.postData()!.split("\r\n");
      const meta = JSON.parse(parts.length === 1 ? parts[0] : parts[3]);
      const content = parts.length === 1 ? null : JSON.parse(parts[7]);
      const id = meta.id ?? crypto.randomUUID();
      if (files.has(id)) return route.fulfill({ status: 409 });
      files.set(id, {
        meta: { ...meta, id, version: "1", shared: false },
        content,
      });
      return route.fulfill({ json: { id } });
    }
    if (url.searchParams.has("alt"))
      return route.fulfill({
        json: files.get(url.pathname.split("/").pop()!)!.content,
      });
    return route.fulfill({
      json: { files: Array.from(files.values(), (f) => f.meta) },
    });
  });
  const user = {
    workspaceId,
    name: "Reader",
    email: "reader@example.org",
    plan: "free",
  };
  let signed = false;
  const requests: string[] = [];
  await page.route("**/api/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path === "/api/session")
      return route.fulfill({
        json: { user: signed ? user : null, clientId: "fake" },
      });
    expect(route.request().headers()["x-requested-with"]).toBe(
      "XMLHttpRequest",
    );
    if (path === "/api/drive") {
      expect(route.request().postDataJSON()).toEqual({ code: "drive" });
      return route.fulfill({
        json: { workspaceId, token: "short-lived", expiresIn: 3600 },
      });
    }
    signed = path === "/api/sign-in";
    if (signed)
      expect(route.request().postDataJSON()).toEqual({ code: "login" });
    return route.fulfill({ json: signed ? user : { user: null } });
  });
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.google={accounts:{oauth2:{initCodeClient(options){return {requestCode(){options.callback({code:options.scope.includes("drive.file")?"drive":"login"})}}}}}}',
    }),
  );
  return requests;
}
for (const copy of [true, false])
  test(
    "guest isolation and Drive sync: " + (copy ? "copy" : "start fresh"),
    async ({ page, browser }) => {
      const files: Files = new Map();
      const requests = await simulate(page, files);
      await page.goto("/");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await button("Sign in").click();
      await button("Continue as guest").click();
      await page.getByLabel("Note title").fill("Private draft");
      await button("Settings").click();
      await button("Sign in").click();
      await button("Continue with Google").click();
      await expect(page.getByText("PAGEKIND FREE")).toBeVisible();
      expect(requests).not.toContain("/api/drive");
      await expect(
        page.getByText("Bring your thoughts with you"),
      ).toBeVisible();
      await button(copy ? "Bring my notes" : "Start fresh").click();
      expect(files.size).toBe(0);
      await button("Connect Google Drive").click();
      await expect(
        page.locator(".account-dialog [role=status]", {
          hasText: "Saved to Drive",
        }),
      ).toBeVisible();
      const revisions = Array.from(files.values()).filter(
        (f) => f.content?.kind === "note",
      );
      expect(revisions.length).toBe(copy ? 1 : 0);
      if (copy) {
        expect(revisions[0].content.value.title).toBe("Private draft");
        const other = await browser.newPage();
        await simulate(other, files);
        await other.goto("/");
        for (const name of [
          "Sign in",
          "Continue with Google",
          "Connect Google Drive",
        ]) {
          await other.getByRole("button", { name, exact: true }).click();
        }
        await expect(other.locator(".account-dialog [role=status]")).toHaveText(
          "Saved to Drive",
        );
        await other.getByLabel("Close account").click();
        await other
          .getByRole("link", { name: "Open editor", exact: true })
          .click();
        await expect(other.locator(".note-card")).toContainText(
          "Private draft",
        );
        await other.locator(".note-open").first().click();
        await other.getByLabel("Note title").fill("From my phone");
        await other
          .getByRole("button", { name: "Settings", exact: true })
          .click();
        await other
          .getByRole("button", { name: "Account", exact: true })
          .click();
        await other.getByRole("button", { name: "Sync now" }).click();
        await expect
          .poll(() =>
            Array.from(files.values()).some(
              (f) => f.content?.value?.title === "From my phone",
            ),
          )
          .toBe(true);
        await button("Sync now").click();
        await expect(page.locator(".note-card")).toContainText("From my phone");
        await other.close();
        const original = revisions[0];
        const sibling = crypto.randomUUID();
        files.set(sibling, {
          meta: { ...original.meta, id: sibling },
          content: {
            ...original.content,
            revisionId: sibling,
            parents: [original.content.revisionId],
            value: { ...original.content.value, title: "Concurrent draft" },
          },
        });
        await button("Sync now").click();
        await expect(
          page.locator(".account-dialog [role=status]"),
        ).toContainText("Conflicting edits");
        await expect(page.locator(".note-card")).toContainText("From my phone");
        expect(files.get(sibling)?.content.value.title).toBe(
          "Concurrent draft",
        );
      }
      await button("Disconnect Drive").click();
      await expect(button("Connect Google Drive")).toBeVisible();
      await button("Sign out").click();
      await expect(button("Continue with Google")).toBeVisible();
      await button("Close account").click();
      await page.keyboard.press("Escape");
      await expect(page.getByLabel("Note title")).toHaveValue("Private draft");
    },
  );
