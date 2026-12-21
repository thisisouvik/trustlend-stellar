import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    }
  ],
  webServer: process.env.CI
    ? {
        command: process.env.PLAYWRIGHT_PREBUILT === "true" ? "npm run start" : "npm run build && npm run start",
        port: 3000,
        reuseExistingServer: false,
        timeout: 120 * 1000,
      }
    : {
        command: "npm run dev",
        port: 3000,
        reuseExistingServer: true,
        timeout: 120 * 1000,
      },
});
