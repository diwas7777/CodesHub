import { defineConfig, devices } from "@playwright/test"

const PORT = 4321
const baseURL = `http://127.0.0.1:${PORT}`

/** Smoke tests run against the production build (`pnpm build` first). */
export default defineConfig({
  testDir: "./tests",
  // tests/build/*.test.ts check the build output with node --test (`pnpm test:build`).
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm exec astro preview --ignore-lock --host 127.0.0.1 --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
})
