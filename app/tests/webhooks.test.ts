import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/webhooks/route";
import { requestPool } from "../src/lib/db";
import { connectRepos } from "../src/lib/installs";
import { badgeViews, dashboard, range } from "../src/lib/metrics";
import { recordDelivery } from "../src/lib/webhooks";
import { seedRepo } from "./support/database";

const owner = 950005;
const otherOwner = 950006;
const repoInfo = {
  id: 510,
  full_name: "fixture/shared",
  created_at: "2024-01-01T00:00:00Z",
};
const payload = { installation: { id: 500 }, repository: { id: repoInfo.id } };
const star = {
  ...payload,
  action: "created",
  sender: { id: 998877 },
  starred_at: "2024-10-01T00:00:00Z",
};
const deliveries: string[] = [];
let repo: string;

function deliveryId() {
  const id = randomUUID();
  deliveries.push(id);
  return id;
}

function post(id: string, body: string, signedBody = body) {
  const signature = createHmac("sha256", "fixture-webhook-secret")
    .update(signedBody)
    .digest("hex");
  return POST(
    new Request("http://localhost/api/webhooks", {
      method: "POST",
      body,
      headers: {
        "x-github-delivery": id,
        "x-github-event": "star",
        "x-hub-signature-256": `sha256=${signature}`,
      },
    }),
  );
}

const acquisitionCount = async () =>
  (
    await requestPool().query(
      "SELECT 1 FROM star_acquisitions WHERE repo_id=$1",
      [repo],
    )
  ).rowCount;
const events = async () =>
  (
    await requestPool().query(
      "SELECT kind,action FROM activity WHERE repo_id=$1 ORDER BY id",
      [repo],
    )
  ).rows;

beforeEach(async () => {
  vi.stubEnv("GITHUB_MODE", "fixture");
  repo = await seedRepo(owner, repoInfo.id, 500, repoInfo.full_name);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await requestPool().query("DELETE FROM accounts WHERE id=ANY($1)", [
    [owner, otherOwner],
  ]);
  await requestPool().query("DELETE FROM deliveries WHERE id=ANY($1)", [
    deliveries.splice(0),
  ]);
});
afterAll(async () => {
  await requestPool().end();
});

it("leaves invalid deliveries unclaimed", async () => {
  const id = deliveryId();
  const body = JSON.stringify(star);
  expect((await post(id, body + " ", body)).status).toBe(401);
  expect((await post(id, '{"action":')).status).toBe(400);
  expect(
    (await post(id, JSON.stringify({ ...star, starred_at: "October" }))).status,
  ).toBe(400);
  expect(await events()).toEqual([]);
  expect(await acquisitionCount()).toBe(0);
  const retry = await post(id, body);
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ result: "accepted" });
});

it("retries a delivery after its star write rolls back", async () => {
  const id = deliveryId();
  await requestPool().query(
    "ALTER TABLE star_acquisitions ADD CONSTRAINT test_reject_actor CHECK (actor_id <> 998877) NOT VALID",
  );
  try {
    await expect(recordDelivery(id, "star", star)).rejects.toMatchObject({
      code: "23514",
      constraint: "test_reject_actor",
    });
    expect(await events()).toEqual([]);
    expect(
      (await requestPool().query("SELECT 1 FROM deliveries WHERE id=$1", [id]))
        .rowCount,
    ).toBe(0);
  } finally {
    await requestPool().query(
      "ALTER TABLE star_acquisitions DROP CONSTRAINT test_reject_actor",
    );
  }
  expect(await recordDelivery(id, "star", star)).toBe("accepted");
  expect(await events()).toEqual([{ kind: "star", action: "created" }]);
  expect(await acquisitionCount()).toBe(1);
});

it("preserves star acquisitions and deduplicates retries", async () => {
  await recordDelivery(deliveryId(), "star", star);
  await recordDelivery(deliveryId(), "star", star);
  await recordDelivery(deliveryId(), "star", {
    ...star,
    action: "deleted",
    starred_at: null,
  });
  await recordDelivery(deliveryId(), "star", {
    ...star,
    starred_at: "2024-10-02T00:00:00Z",
  });
  expect(await acquisitionCount()).toBe(2);
  expect((await events()).map(({ action }) => action)).toEqual([
    "created",
    "created",
    "deleted",
    "created",
  ]);
});

it("scopes revocation and restores reconnected archives", async () => {
  const neighbor = await seedRepo(owner, 511, 500, "fixture/neighbor");
  const elsewhere = await seedRepo(
    otherOwner,
    repoInfo.id,
    501,
    "fixture/elsewhere",
  );
  const oldShare = randomUUID();
  await requestPool().query(
    "UPDATE repositories SET public_id=$2,star_page=NULL WHERE id=$1",
    [repo, oldShare],
  );
  await requestPool().query(
    "INSERT INTO traffic VALUES ($1,'2024-10-01','views',17,12)",
    [repo],
  );
  await recordDelivery(deliveryId(), "installation_repositories", {
    installation: payload.installation,
    repositories_removed: [{ id: repoInfo.id }],
  });
  await recordDelivery(deliveryId(), "star", star);
  expect(await events()).toEqual([]);
  expect(
    (
      await requestPool().query(
        "SELECT 1 FROM activity WHERE repo_id=ANY($1)",
        [[neighbor, elsewhere]],
      )
    ).rowCount,
  ).toBe(0);

  const period = range(new URLSearchParams("start=2024-10-01&end=2024-10-01"));
  expect(
    await dashboard({ accountId: owner, repoId: repo }, period),
  ).toBeNull();
  expect(await dashboard({ publicId: oldShare }, period)).toBeNull();
  expect(await badgeViews(oldShare)).toBeNull();
  expect((await dashboard({ accountId: owner }, period))?.names).toEqual([
    "fixture/neighbor",
  ]);
  expect((await dashboard({ accountId: otherOwner }, period))?.names).toEqual([
    "fixture/elsewhere",
  ]);

  await connectRepos(owner, "500", [repoInfo]);
  expect(
    (await dashboard({ accountId: owner, repoId: repo }, period))?.current
      .views,
  ).toBe(17);
  expect(await dashboard({ publicId: oldShare }, period)).toBeNull();
  expect(
    (
      await requestPool().query(
        "SELECT star_page FROM repositories WHERE id=$1",
        [repo],
      )
    ).rows,
  ).toEqual([{ star_page: "initial" }]);
});

it.each(["deleted", "transferred"])(
  "revokes sharing when a repository is %s",
  async (action) => {
    const publicId = randomUUID();
    await requestPool().query(
      "UPDATE repositories SET public_id=$2 WHERE id=$1",
      [repo, publicId],
    );
    await recordDelivery(deliveryId(), "repository", {
      ...payload,
      action,
      repository: { ...payload.repository, full_name: "fixture/new-owner" },
    });
    expect(
      await dashboard({ accountId: owner, repoId: repo }, range()),
    ).toBeNull();
    expect(await badgeViews(publicId)).toBeNull();
  },
);

it("commits events in cursor order", async () => {
  const blocker = await requestPool().connect();
  let first: ReturnType<typeof recordDelivery> | undefined;
  let second: ReturnType<typeof recordDelivery> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query("LOCK TABLE star_acquisitions IN SHARE MODE");
    first = recordDelivery(deliveryId(), "star", star);
    try {
      await vi.waitFor(async () => {
        const waiting = await requestPool().query(`SELECT 1 FROM pg_locks
          WHERE relation='star_acquisitions'::regclass AND mode='RowExclusiveLock' AND NOT granted`);
        expect(waiting.rowCount).toBe(1);
      });
      second = recordDelivery(deliveryId(), "fork", payload);
      await vi.waitFor(async () => {
        const waiting = await requestPool().query(`SELECT 1 FROM pg_locks
          WHERE locktype='advisory' AND classid=0 AND objid=921308 AND NOT granted`);
        expect(waiting.rowCount).toBe(1);
      });
      expect(await events()).toEqual([]);
    } finally {
      await blocker.query("ROLLBACK");
    }
    await expect(Promise.all([first, second])).resolves.toEqual([
      "accepted",
      "accepted",
    ]);
    expect(await events()).toEqual([
      { kind: "star", action: "created" },
      { kind: "fork", action: "created" },
    ]);
  } finally {
    blocker.release();
    await Promise.all([first, second]);
  }
});
