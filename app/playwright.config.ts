import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_ORIGIN ?? "http://127.0.0.1:3100";
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: { baseURL, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: `npm run dev -- --hostname ${new URL(baseURL).hostname} --port ${new URL(baseURL).port}`,
    url: baseURL,
    env: {
      APP_ORIGIN: baseURL,
      GITHUB_MODE: "fixture",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    timeout: 90_000,
  },
});
