import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";

const address = net.createServer().listen(0, "127.0.0.1");
await once(address, "listening");
const { port } = address.address();
await new Promise((resolve) => address.close(resolve));
const origin = "http://127.0.0.1:" + port;
const database = new pg.Pool({ connectionString: process.env.DATABASE_URL });
assert.ok(
  process.env.DATABASE_URL && process.env.DATABASE_URL_UNPOOLED,
  "Use the Docker test runner.",
);
const child = spawn(
  process.execPath,
  [
    "node_modules/wrangler/bin/wrangler.js",
    "dev",
    "--local",
    "--test-scheduled",
    "--port",
    String(port),
    "--ip",
    "127.0.0.1",
    "--var",
    "GITHUB_MODE:fixture",
    "--var",
    "APP_ORIGIN:" + origin,
    "--var",
    "DATABASE_URL_UNPOOLED:" + process.env.DATABASE_URL_UNPOOLED,
  ],
  {
    detached: true,
    stdio: "inherit",
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_LOG_PATH: ".wrangler/logs",
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE:
        process.env.DATABASE_URL,
    },
  },
);
const closed = once(child, "exit");
const request = (path, init) =>
  fetch(origin + path, { signal: AbortSignal.timeout(7000), ...init });
async function verifySoon(work, limit = 45_000) {
  const deadline = Date.now() + limit;
  while (true) {
    try {
      return await work();
    } catch (error) {
      if (child.exitCode !== null || Date.now() >= deadline) throw error;
      await delay(350);
    }
  }
}

const fixtureAccount = 990006;
try {
  await verifySoon(async () =>
    assert.equal((await request("/widgets")).status, 200),
  );
  for (const kind of [
    "activity",
    "contributors",
    "response",
    "stars",
    "downloads",
  ]) {
    const response = await request(
      `/widgets/demo/archify/${kind}.svg?days=90&theme=dark`,
    );
    assert.match(
      response.headers.get("cache-control") ?? "",
      /stale-while-revalidate/,
    );
    assert.equal(response.status, 200, await response.clone().text());
    assert.match(response.headers.get("content-type"), /^image\/svg\+xml/);
    assert.match(await response.text(), /#101725/);
  }
  const stalePath = "/widgets/demo/archify/stars.svg?days=90&theme=dark";
  await database.query(`UPDATE widget_snapshots SET checked_at=now()-interval '7 hours',next_refresh=now()
    WHERE key='demo/archify/stars/90'`);
  const stale = await request(stalePath);
  assert.equal(stale.headers.get("x-repo-insights-snapshot"), "stale");
  await verifySoon(async () => {
    const {
      rows: [row],
    } =
      await database.query(`SELECT checked_at > now()-interval '1 minute' AS fresh
      FROM widget_snapshots WHERE key='demo/archify/stars/90'`);
    assert.equal(row.fresh, true);
  });
  await database.query("INSERT INTO accounts(id,login) VALUES ($1,$2)", [
    fixtureAccount,
    "local-cron-fixture",
  ]);
  const {
    rows: [repo],
  } = await database.query(
    `INSERT INTO repositories(account_id,github_id,installation_id,full_name,created_on)
    VALUES ($1,101,100,'demo/Archify',current_date) RETURNING id`,
    [fixtureAccount],
  );
  const {
    rows: [state],
  } = await database.query(
    "INSERT INTO verified_stars(repo_id) VALUES ($1) RETURNING generation",
    [repo.id],
  );
  const tick = await request(
    "/__scheduled?cron=" + encodeURIComponent("*/15 * * * *"),
  );
  assert.equal(tick.status, 200, await tick.text());
  await verifySoon(async () => {
    const {
      rows: [row],
    } = await database.query(
      `SELECT r.synced_at, s.status,
      (SELECT count(*)::int FROM traffic WHERE repo_id=r.id) AS archived
      FROM repositories r JOIN verified_stars s ON s.repo_id=r.id WHERE r.id=$1`,
      [repo.id],
    );
    assert.ok(row.synced_at);
    assert.equal(row.archived, 28);
    assert.equal(row.status, "ready");
  });
  const report = await request("/verified/" + state.generation);
  assert.equal(report.status, 200, await report.clone().text());
  assert.match(await report.text(), /72% estimated organic share/);
  const badge = await request("/verified/" + state.generation + "/badge.svg");
  assert.equal(badge.status, 200);
  assert.equal(badge.headers.get("cache-control"), "no-store");
  await database.query("DELETE FROM verified_stars WHERE repo_id=$1", [
    repo.id,
  ]);
  assert.equal((await request("/verified/" + state.generation)).status, 404);
  assert.equal(
    (await request("/verified/" + state.generation + "/badge.svg")).status,
    404,
  );
  console.log(
    "Workers smoke passed: five SVGs, scheduled queue, archive, publication and revocation.",
  );
} finally {
  if (child.exitCode === null) {
    process.kill(-child.pid, "SIGTERM");
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }, 5000);
    await closed;
    clearTimeout(timer);
  }
  await database.query("DELETE FROM accounts WHERE id=$1", [fixtureAccount]);
  await database.end();
}
