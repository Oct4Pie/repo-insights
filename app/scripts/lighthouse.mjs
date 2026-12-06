import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import lighthouse from "lighthouse";

const base = new URL(process.env.APP_ORIGIN ?? "http://localhost:3000");
const profiles = resolve(
  process.env.LIGHTHOUSE_OUTPUT ?? "../.local/lighthouse",
);
await mkdir(profiles, { recursive: true });
const profile = await mkdtemp(resolve(profiles, "chrome-"));
const port = Number(process.env.LIGHTHOUSE_DEBUG_PORT ?? 9225);
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  args: ["--no-proxy-server", `--remote-debugging-port=${port}`],
});

try {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(base.href, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
  await page.waitForURL("**/dashboard");
  const initial = await context.request.get(
    new URL("/api/dashboard", base).href,
  );
  if (!initial.ok())
    throw new Error(`Fixture sign-in failed: HTTP ${initial.status()}`);
  if (!(await initial.json()).repositories.length) {
    await page.goto(new URL("/api/install/start", base).href);
    await expect(page.getByLabel("Repository")).toBeVisible();
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await context.request.get(
      new URL("/api/dashboard", base).href,
    );
    if (response.ok() && (await response.json()).current.views > 0) break;
    if (attempt === 29) throw new Error("Fixture worker did not sync");
    await setTimeout(1000);
  }

  const paths = [
    ["home", "/"],
    ["dashboard", "/dashboard"],
  ];
  const settings = {
    port,
    output: "json",
    logLevel: "error",
    onlyCategories: ["accessibility"],
    disableStorageReset: true,
  };
  for (const [name, url] of paths) {
    const result = await lighthouse(new URL(url, base).href, settings);
    const score = result?.lhr.categories.accessibility.score;
    if (typeof score !== "number")
      throw new Error(`Lighthouse did not score ${name}`);
    if (new URL(result.lhr.finalDisplayedUrl).pathname !== url)
      throw new Error(`Lighthouse was redirected from ${url}`);
    await writeFile(resolve(profiles, `${name}.json`), result.report);
    console.log(`${name} accessibility ${Math.round(score * 100)}`);
    if (score < 0.95) process.exitCode = 1;
  }
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true });
}
