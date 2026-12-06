import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { requestPool } from "../src/lib/db";
import { GitHubError, github } from "../src/lib/github";
import { connectRepos } from "../src/lib/installs";
import { dashboard, range } from "../src/lib/metrics";
import { syncOne } from "../src/lib/sync";
import { publicQuery } from "../src/lib/public-graphql";
import { recordDelivery, validSignature } from "../src/lib/webhooks";
import { sendAlerts } from "../src/lib/alerts";
import { fixture } from "../src/lib/github-fixture";
import recorded from "../src/lib/fixtures/github";
import { z } from "zod";

vi.mock("../src/lib/github-fixture", { spy: true });
const failure = recorded.failureResponses;
const owner = 950001;
const visitor = 950002;
let repoId: string;
const webhook = {
  action: "created",
  installation: { id: 129 },
  repository: { id: 119 },
  sender: { id: 75 },
  starred_at: "2024-10-01T00:00:00Z",
};

beforeAll(async () => {
  process.env.GITHUB_MODE = "fixture";
  await requestPool().query("DELETE FROM accounts WHERE id=ANY($1)", [
    [owner, visitor],
  ]);
  await requestPool().query("DELETE FROM deliveries WHERE id=$1", [
    "vitest-delivery",
  ]);
  await requestPool().query(
    "INSERT INTO accounts VALUES ($1,'owner',null),($2,'visitor',null)",
    [owner, visitor],
  );
  await connectRepos(owner, "129", [
    {
      id: 119,
      full_name: "fixture/private",
      created_at: "2024-01-01T00:00:00Z",
    },
  ]);
  repoId = (
    await requestPool().query(
      "SELECT id FROM repositories WHERE account_id=$1",
      [owner],
    )
  ).rows[0].id;
});

afterAll(async () => {
  await requestPool().query("DELETE FROM accounts WHERE id=ANY($1)", [
    [owner, visitor],
  ]);
  await requestPool().query("DELETE FROM deliveries WHERE id=$1", [
    "vitest-delivery",
  ]);
  await requestPool().end();
});

describe("worker and storage", () => {
  it("retries sync without duplicating traffic", async () => {
    vi.mocked(fixture).mockReturnValueOnce(Response.json({}, failure.primary));
    expect(await syncOne(repoId)).toBe("retry");
    const query = () =>
      requestPool().query(
        "SELECT next_sync, failures, sync_error, synced_at FROM repositories WHERE id=$1",
        [repoId],
      );
    expect((await query()).rows[0].next_sync.toISOString()).toBe(
      "2100-01-01T00:00:00.000Z",
    );
    expect(await syncOne(repoId)).toBe("queued");
    const due = () =>
      requestPool().query(
        "UPDATE repositories SET next_sync=now() WHERE id=$1",
        [repoId],
      );
    await due();
    const { fixture: normalFixture } = await vi.importActual<
      typeof import("../src/lib/github-fixture")
    >("../src/lib/github-fixture");
    vi.mocked(fixture).mockImplementation((url) =>
      url.pathname.endsWith("/clones")
        ? Response.json({}, failure.transient)
        : normalFixture(url),
    );
    try {
      expect(await syncOne(repoId)).toBe("retry");
    } finally {
      vi.mocked(fixture).mockImplementation(normalFixture);
    }
    expect((await query()).rows[0]).toMatchObject({
      failures: 2,
      sync_error: "GitHub returned HTTP 502",
    });
    const countTraffic = async () =>
      Number(
        (
          await requestPool().query(
            "SELECT count(*) FROM traffic WHERE repo_id=$1",
            [repoId],
          )
        ).rows[0].count,
      );
    expect(await countTraffic()).toBe(14);
    await due();
    expect(await syncOne(repoId)).toBe("synced");
    expect((await query()).rows[0]).toMatchObject({
      failures: 0,
      sync_error: null,
    });
    expect(await countTraffic()).toBe(28);
    await due();
    expect(await syncOne(repoId)).toBe("synced");
    expect(await countTraffic()).toBe(28);
    expect(
      (await dashboard({ accountId: owner, repoId }, range()))?.responses,
    ).toHaveLength(2);
  });

  it("honors Retry-After on secondary limits", async () => {
    vi.mocked(fixture).mockReturnValueOnce(
      Response.json({}, failure.secondary),
    );
    const now = Date.now();
    const error = await github("/rate-test", z.unknown(), "fixture").catch(
      (error) => error,
    );
    expect(error).toBeInstanceOf(GitHubError);
    expect(error.retryAt.getTime()).toBeGreaterThanOrEqual(now + 120_000);
  });

  it("deduplicates concurrent signed deliveries", async () => {
    const payload = Buffer.from(JSON.stringify(webhook));
    const signature =
      "sha256=" + createHmac("sha256", "test").update(payload).digest("hex");
    expect(validSignature(payload, signature, "test")).toBe(true);
    expect(validSignature(Buffer.from("{}"), signature, "test")).toBe(false);
    expect(validSignature(payload, "sha256=bad", "test")).toBe(false);
    const results = await Promise.all([
      recordDelivery("vitest-delivery", "star", webhook),
      recordDelivery("vitest-delivery", "star", webhook),
    ]);
    expect(results.sort()).toEqual(["accepted", "duplicate"]);
    expect(
      (
        await requestPool().query("SELECT id FROM activity WHERE repo_id=$1", [
          repoId,
        ])
      ).rowCount,
    ).toBe(1);
  });

  it("rejects private dashboards and bounds GraphQL cost", async () => {
    expect(await dashboard({ accountId: visitor, repoId }, range())).toBeNull();
    expect((await dashboard({ accountId: visitor }, range()))?.names).toEqual(
      [],
    );
    expect(
      await publicQuery(`{dashboard(id:"${repoId}"){names}}`),
    ).toMatchObject({ data: { dashboard: null } });
    expect(
      await publicQuery(
        `{a:dashboard(id:"${repoId}"){daily{day}} b:dashboard(id:"${repoId}"){daily{day}}}`,
      ),
    ).toMatchObject({
      errors: [{ message: "Query exceeds the public query limits" }],
    });
  });

  it("deduplicates spikes and digests", async () => {
    await requestPool().query(
      `INSERT INTO traffic
      SELECT $1,(now() AT TIME ZONE 'UTC')::date-n,'views',CASE WHEN n=1 THEN 20 ELSE 10 END,1
      FROM generate_series(1,14) n
      ON CONFLICT (repo_id,day,kind) DO UPDATE SET count=excluded.count`,
      [repoId],
    );
    await Promise.all([sendAlerts(), sendAlerts()]);
    await sendAlerts();
    const { rows } = await requestPool().query(
      "SELECT kind FROM alerts WHERE repo_id=$1 ORDER BY kind",
      [repoId],
    );
    expect(rows).toEqual([{ kind: "digest" }, { kind: "spike" }]);
  });
});
