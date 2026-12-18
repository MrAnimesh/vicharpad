import { test, expect } from "@playwright/test";

test("optional sign-in keeps local notes and asks separately for Drive", async ({
  page,
}) => {
  test.skip(
    process.env.VITE_ACCOUNTS !== "true",
    "Requires the optional accounts build",
  );
  const user = { name: "Reader", email: "reader@example.org", plan: "free" };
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
      return route.fulfill({ json: { token: "short-lived", expiresIn: 3600 } });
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
  await button("Connect Google Drive").click();
  await expect(
    page.getByText("Drive connected for this session"),
  ).toBeVisible();
  await button("Disconnect Drive").click();
  await expect(button("Connect Google Drive")).toBeVisible();
  await button("Sign out").click();
  await expect(button("Continue with Google")).toBeVisible();
  await button("Close account").click();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Note title")).toHaveValue("Private draft");
});
