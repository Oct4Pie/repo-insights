import { randomUUID, createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { requestPool } from "../../src/lib/db";
import { hash } from "../../src/lib/tokens";
import { scanVerifiedStars } from "../../src/lib/verified-stars";
import { syncDue } from "../../src/lib/sync";

process.env.GITHUB_MODE = "fixture";

test.afterAll(async () => {
  await requestPool().query("DELETE FROM accounts WHERE id IN (1,222222)");
  await requestPool().end();
});

test("installs, syncs, shares and deletes an account", async ({
  page,
  request,
}) => {
  await requestPool().query("DELETE FROM accounts WHERE id=1");
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in with GitHub" }).click();
  await expect(
    page.getByRole("heading", { name: "Connect your first repository" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Connect repositories" }).click();
  await expect(
    page.getByText("demo/Archify · Waiting for first sync."),
  ).toBeVisible();
  await syncDue();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Daily views" }),
  ).toBeVisible();
  await expect(page.getByText("Repository overview")).toBeVisible();
  const select = page.getByLabel("Repository");
  const id = await select
    .locator("option")
    .filter({ hasText: "demo/Archify" })
    .getAttribute("value");
  expect(id).toBeTruthy();
  await select.selectOption(id!);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("heading", { name: "demo/Archify" }),
  ).toBeVisible();
  const inaccessible = await new AxeBuilder({ page }).analyze();
  expect(inaccessible.violations).toEqual([]);
  const csv = await page.request.get(`/api/dashboard?repo=${id}&format=csv`);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toMatch(/^day,views,clones,stars\r\n/);
  const mobile = await page.request.post("/api/mobile-session", {
    headers: { origin: new URL(page.url()).origin },
  });
  const { token } = await mobile.json();
  const mobileHeaders = { authorization: `Bearer ${token}` };
  const mobileDashboard = await request.get(`/api/dashboard?repo=${id}`, {
    headers: mobileHeaders,
  });
  expect(await mobileDashboard.json()).toMatchObject({
    names: ["demo/Archify"],
  });
  expect(
    (
      await request.put("/api/device", {
        headers: mobileHeaders,
        data: { token: "fixture-device-token" },
      })
    ).status(),
  ).toBe(204);
  expect(
    (
      await request.delete("/api/account", {
        headers: { ...mobileHeaders, origin: new URL(page.url()).origin },
      })
    ).status(),
  ).toBe(401);

  const webhook = JSON.stringify({
    repository: { id: 101 },
    installation: { id: 100 },
  });
  const delivery = randomUUID();
  const headers = {
    "x-github-delivery": delivery,
    "x-github-event": "fork",
    "content-type": "application/json",
  };
  expect(
    (
      await request.post("/api/webhooks", {
        data: webhook,
        headers: { ...headers, "x-hub-signature-256": "sha256=bad" },
      })
    ).status(),
  ).toBe(401);
  const signature =
    "sha256=" +
    createHmac("sha256", "fixture-webhook-secret")
      .update(webhook)
      .digest("hex");
  const signed = () =>
    request.post("/api/webhooks", {
      data: webhook,
      headers: { ...headers, "x-hub-signature-256": signature },
    });
  expect(await (await signed()).json()).toEqual({ result: "accepted" });
  expect(await (await signed()).json()).toEqual({ result: "duplicate" });
  await expect(page.getByText("demo/Archify · fork created")).toBeVisible();

  await page.getByRole("button", { name: "Enable public page" }).click();
  const share = page.getByRole("link", { name: "View public page" });
  await expect(share).toBeVisible();
  const path = (await share.getAttribute("href"))!;
  const publicId = path.split("/").at(-1)!;
  expect((await request.get(path)).status()).toBe(200);
  const publicData = await (
    await request.get(`/api/public/${publicId}`)
  ).json();
  expect(publicData.current.views).toBeGreaterThan(0);
  expect(publicData.rankings).toEqual([]);
  expect(
    (await request.get(`/api/public/${publicId}/badge.svg`)).headers()[
      "content-type"
    ],
  ).toBe("image/svg+xml");
  const gql = await request.post("/api/graphql", {
    data: { query: `{dashboard(id:"${publicId}"){names current{views}}}` },
  });
  expect(await gql.json()).toMatchObject({
    data: { dashboard: { names: ["demo/Archify"] } },
  });
  await page.getByRole("button", { name: "Disable public page" }).click();
  await expect(share).toHaveCount(0);
  expect((await request.get(path)).status()).toBe(404);
  await page.getByRole("button", { name: "Enable public page" }).click();
  await expect(share).toBeVisible();
  const newPath = (await share.getAttribute("href"))!;
  expect(newPath).not.toBe(path);

  await page.getByRole("button", { name: "Enable Verified Stars" }).click();
  await expect(
    page.getByText("Waiting for the next scheduled scan."),
  ).toBeVisible();
  expect(await scanVerifiedStars(id!)).toBe("ready");
  await page.reload();
  const report = await page
    .getByRole("link", { name: "View star report" })
    .getAttribute("href");
  const verified = await request.get(report!);
  expect(verified.status()).toBe(200);
  expect(await verified.text()).toContain("72% estimated organic share");
  expect(
    (await request.get(report + "/badge.svg")).headers()["cache-control"],
  ).toBe("no-store");
  await page.getByRole("button", { name: "Disable Verified Stars" }).click();
  await expect(
    page.getByRole("link", { name: "View star report" }),
  ).toHaveCount(0);
  expect((await request.get(report!)).status()).toBe(404);
  expect((await request.get(report + "/badge.svg")).status()).toBe(404);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(
    page.getByRole("link", { name: "Sign in with GitHub" }),
  ).toBeVisible();
  expect((await request.get(newPath)).status()).toBe(404);
  expect(
    (await requestPool().query("SELECT 1 FROM repositories WHERE account_id=1"))
      .rowCount,
  ).toBe(0);
  expect(
    (await request.get("/api/dashboard", { headers: mobileHeaders })).status(),
  ).toBe(401);
  await requestPool().query("DELETE FROM deliveries WHERE id=$1", [delivery]);
});

test("blocks cross-account repository access", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/api/auth/start");
  await requestPool().query(
    "INSERT INTO accounts VALUES (222222,'owner-b',null) ON CONFLICT DO NOTHING",
  );
  const {
    rows: [repo],
  } = await requestPool()
    .query(`INSERT INTO repositories(account_id,github_id,installation_id,full_name,created_on)
    VALUES (222222,444444,2222,'private/secret',current_date)
    ON CONFLICT (account_id, github_id) DO UPDATE SET full_name=excluded.full_name RETURNING id`);
  const token = randomUUID().replaceAll("-", "");
  await requestPool().query(
    "INSERT INTO sessions(token_hash,account_id,expires_at,kind) VALUES ($1,222222,now()+interval '1 hour','mobile')",
    [hash(token)],
  );
  expect(
    (
      await request.get(`/api/dashboard?repo=${repo.id}`, {
        headers: { authorization: `Bearer ${token}` },
      })
    ).status(),
  ).toBe(200);
  const userA = page.request;
  expect((await userA.get(`/api/dashboard?repo=${repo.id}`)).status()).toBe(
    404,
  );
  expect(
    (await userA.get(`/api/dashboard?repo=${repo.id}&format=csv`)).status(),
  ).toBe(404);
  expect((await userA.get(`/api/events?repo=${repo.id}`)).status()).toBe(404);
  for (const action of ["share", "sync", "verification"]) {
    expect(
      (
        await userA.patch(`/api/repos/${repo.id}`, {
          headers: { origin: baseURL! },
          data: { action, enabled: true },
        })
      ).status(),
    ).toBe(404);
  }
  expect((await userA.get(`/api/public/${repo.id}`)).status()).toBe(404);
  expect((await userA.get(`/api/public/${repo.id}/badge.svg`)).status()).toBe(
    404,
  );
  expect((await userA.get(`/share/${repo.id}`)).status()).toBe(404);
  expect(
    await (
      await userA.post("/api/graphql", {
        data: { query: `{dashboard(id:"${repo.id}"){names}}` },
      })
    ).json(),
  ).toEqual({ data: { dashboard: null } });
  expect(
    (await (await userA.get("/api/dashboard")).json()).names,
  ).not.toContain("private/secret");
});

test("replays scoped SSE events in order", async ({ page, baseURL }) => {
  await page.goto("/api/auth/start");
  const {
    rows: [selected, sibling],
  } = await requestPool().query<{ id: string }>(`INSERT INTO repositories
    (account_id,github_id,installation_id,full_name,created_on) VALUES
    (1,301,300,'fixture/selected',current_date),(1,302,300,'fixture/sibling',current_date)
    RETURNING id`);
  await requestPool().query(
    "INSERT INTO accounts VALUES (222222,'owner-b',null) ON CONFLICT DO NOTHING",
  );
  const {
    rows: [other],
  } = await requestPool().query<{ id: string }>(`INSERT INTO repositories
    (account_id,github_id,installation_id,full_name,created_on)
    VALUES (222222,303,300,'fixture/other',current_date) RETURNING id`);
  const event = async (repoId: string, action: string) =>
    (
      await requestPool().query<{ id: string }>(
        `
    INSERT INTO activity(repo_id,kind,action,occurred_at) VALUES ($1,'fork',$2,now()) RETURNING id`,
        [repoId, action],
      )
    ).rows[0].id;

  const cursor = await event(selected.id, "already seen");
  const expected: string[] = [];
  for (let index = 0; index < 27; index++) {
    if (index === 10) {
      await event(sibling.id, "sibling");
      await event(other.id, "other tenant");
    }
    expected.push(await event(selected.id, `event ${index}`));
  }

  const cookies = (await page.context().cookies())
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
  const response = await fetch(`${baseURL}/api/events?repo=${selected.id}`, {
    headers: { cookie: cookies, "last-event-id": cursor },
    signal: AbortSignal.timeout(10_000),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  const seen: string[] = [];
  let pending = "";
  try {
    while (!seen.includes(expected.at(-1)!)) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += chunk.value;
      const frames = pending.split("\n\n");
      pending = frames.pop()!;
      for (const frame of frames) {
        const id = frame.match(/^id: (\d+)\n/)?.[1];
        if (id) seen.push(id);
      }
    }
    expect(seen).toEqual(expected);
  } finally {
    await reader.cancel();
  }
});

test("rejects invalid filters, origins and sessions", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/api/auth/start");
  const {
    rows: [repo],
  } = await requestPool().query<{ id: string }>(`INSERT INTO repositories
    (account_id,github_id,installation_id,full_name,created_on)
    VALUES (1,304,300,'fixture/settings',current_date) RETURNING id`);
  const url = `/api/repos/${repo.id}`;
  const share = { action: "share", enabled: true };
  expect(
    (await page.request.get("/api/dashboard?repo=not-a-uuid")).status(),
  ).toBe(400);
  expect(
    (await page.request.get("/api/dashboard?start=2024-02-30")).status(),
  ).toBe(400);
  expect((await page.request.patch(url, { data: share })).status()).toBe(403);
  expect(
    (
      await page.request.patch(url, {
        headers: { origin: "https://elsewhere.test" },
        data: share,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.patch(url, {
        headers: { origin: baseURL! },
        data: { action: "share", enabled: "true" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await requestPool().query(
        "SELECT public_id FROM repositories WHERE id=$1",
        [repo.id],
      )
    ).rows,
  ).toEqual([{ public_id: null }]);

  const browser = (await page.context().cookies()).find(
    ({ name }) => name === "insights_session",
  )!.value;
  expect(
    (
      await request.get("/api/dashboard", {
        headers: { authorization: `Bearer ${browser}` },
      })
    ).status(),
  ).toBe(401);
  const token = randomUUID().replaceAll("-", "");
  await requestPool().query(
    `INSERT INTO sessions(token_hash,account_id,expires_at,kind)
    VALUES ($1,1,now()-interval '1 second','mobile')`,
    [hash(token)],
  );
  expect(
    (
      await request.get("/api/dashboard", {
        headers: { authorization: `Bearer ${token}` },
      })
    ).status(),
  ).toBe(401);
});

test("builds embeds and redirects legacy thumbnails", async ({
  page,
  request,
}) => {
  await page.goto("/widgets");
  await expect(
    page.getByRole("heading", { name: "README widgets", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Widget", { exact: true }).selectOption("stars");
  await page.getByLabel("Window").selectOption("90");
  await page.getByLabel("Preview theme").selectOption("dark");
  await expect(
    page.getByRole("textbox", { name: "README embed code" }),
  ).toHaveValue(/stars\.svg\?days=90&theme=dark/);
  await expect(
    page.getByRole("img", { name: "Stars over time for demo/archify" }),
  ).toHaveJSProperty("naturalWidth", 640);
  const old = await request.get(
    "/widgets/official/compose-recent-active-contributors/thumbnail.png?repo_id=101&color_scheme=dark",
    { maxRedirects: 0 },
  );
  expect(old.status()).toBe(302);
  expect(old.headers().location).toBe(
    "/widgets/demo/archify/contributors.svg?days=28&theme=dark",
  );
  const oldStats = await request.get(
    "/widgets/official/compose-last-28-days-stats?repo_id=101",
    { maxRedirects: 0 },
  );
  expect(oldStats.status()).toBe(302);
  expect(oldStats.headers().location).toBe(
    "/widgets?repo=demo/archify&type=activity",
  );
  const image = await request.get(old.headers().location);
  expect(image.headers()["cache-control"]).toContain("stale-while-revalidate");
  const staleKey = "demo/archify/contributors/28";
  await requestPool().query(
    "UPDATE widget_snapshots SET checked_at=now()-interval '7 hours',next_refresh=now() WHERE key=$1",
    [staleKey],
  );
  const stale = await request.get(old.headers().location);
  expect(stale.status()).toBe(200);
  expect(stale.headers()["x-repo-insights-snapshot"]).toBe("stale");
  expect(await stale.text()).toContain("cached snapshot");
  await expect
    .poll(
      async () =>
        (
          await requestPool().query(
            "SELECT checked_at > now()-interval '1 minute' AS fresh FROM widget_snapshots WHERE key=$1",
            [staleKey],
          )
        ).rows[0].fresh,
    )
    .toBe(true);
});
