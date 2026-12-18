import { defineConfig } from "@playwright/test";
const port = process.env.VITE_ACCOUNTS === "true" ? 5183 : 5173;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "./tests",
  use: { baseURL, headless: true },
  webServer: {
    command:
      port === 5183
        ? "npm run build && npm run preview -- --port 5183 --strictPort"
        : "npm run dev -- --port 5173",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
