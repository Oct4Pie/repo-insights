import { z } from "zod";
import type { PoolClient } from "pg";
import { directPool, requestPool, transactionOn } from "./db";
import { github, GitHubError, installationToken, pages } from "./github";

const daily = z.object({
  timestamp: z.iso.datetime(),
  count: z.number().int().nonnegative(),
  uniques: z.number().int().nonnegative(),
});
const ranking = z.object({
  count: z.number(),
  uniques: z.number(),
  referrer: z.string().optional(),
  path: z.string().optional(),
  title: z.string().optional(),
});
const release = z.object({
  assets: z.array(
    z.object({ id: z.number(), name: z.string(), download_count: z.number() }),
  ),
});
const star = z.object({
  user: z.object({ id: z.number() }),
  starred_at: z.iso.datetime(),
});
const conversation = z.object({
  number: z.number(),
  created_at: z.iso.datetime(),
  user: z.object({ id: z.number() }).nullable(),
  pull_request: z.object({}).optional(),
});
const reply = z.object({
  user: z.object({ id: z.number() }).nullable(),
  author_association: z.string(),
  created_at: z.iso.datetime().optional(),
  submitted_at: z.iso.datetime().nullable().optional(),
});
export const maintainers = ["OWNER", "MEMBER", "COLLABORATOR"];

type SyncRepo = {
  id: string;
  installation_id: string;
  full_name: string;
  star_page: string | null;
  issues_page: string | null;
  failures: number;
  synced_at: Date | null;
};

async function syncTraffic(
  client: PoolClient,
  repo: SyncRepo,
  path: string,
  token: string,
) {
  for (const kind of ["views", "clones"] as const) {
    const { data } = await github(
      `${path}/traffic/${kind}`,
      z.record(z.string(), z.unknown()),
      token,
    );
    const rows = z.array(daily).parse(data[kind]);
    await client.query(
      `INSERT INTO traffic (repo_id, day, kind, count, uniques)
      SELECT $1, left(timestamp,10)::date, $2, count, uniques
      FROM jsonb_to_recordset($3::jsonb) AS t(timestamp text,count integer,uniques integer)
      ON CONFLICT (repo_id,day,kind) DO UPDATE SET count=excluded.count,uniques=excluded.uniques`,
      [repo.id, kind, JSON.stringify(rows)],
    );
  }
  for (const kind of ["referrers", "paths"]) {
    const { data } = await github(
      `${path}/traffic/popular/${kind}`,
      z.array(ranking),
      token,
    );
    await client.query(
      `INSERT INTO rankings VALUES ($1,(now() AT TIME ZONE 'UTC')::date,$2,$3)
      ON CONFLICT (repo_id,kind,day) DO UPDATE SET items=excluded.items`,
      [repo.id, kind, JSON.stringify(data)],
    );
  }
}

async function syncDownloads(
  client: PoolClient,
  repo: SyncRepo,
  path: string,
  token: string,
) {
  const assets: z.infer<typeof release>["assets"] = [];
  for await (const releases of pages(
    `${path}/releases?per_page=100`,
    release,
    token,
  )) {
    assets.push(...releases.flatMap((item) => item.assets));
  }
  await transactionOn(client, async () => {
    await client.query(
      `DELETE FROM release_downloads WHERE repo_id=$1 AND day=(now() AT TIME ZONE 'UTC')::date`,
      [repo.id],
    );
    await client.query(
      `INSERT INTO release_downloads
      SELECT $1,(now() AT TIME ZONE 'UTC')::date,id,name,download_count
      FROM jsonb_to_recordset($2::jsonb) AS a(id bigint,name text,download_count bigint)`,
      [repo.id, JSON.stringify(assets)],
    );
  });
}

async function syncStars(
  client: PoolClient,
  repo: SyncRepo,
  path: string,
  token: string,
) {
  let cursor = repo.star_page;
  while (cursor) {
    const { data, next } = await github(
      cursor === "initial" ? `${path}/stargazers?per_page=100` : cursor,
      z.array(star),
      token,
      { headers: { accept: "application/vnd.github.star+json" } },
    );
    await transactionOn(client, async () => {
      await client.query(
        `INSERT INTO star_acquisitions
        SELECT $1,(item->>'starred_at')::timestamptz,(item->'user'->>'id')::bigint
        FROM jsonb_array_elements($2::jsonb) item ON CONFLICT DO NOTHING`,
        [repo.id, JSON.stringify(data)],
      );
      await client.query("UPDATE repositories SET star_page=$2 WHERE id=$1", [
        repo.id,
        next,
      ]);
    });
    cursor = next;
  }
}

async function syncConversations(
  client: PoolClient,
  repo: SyncRepo,
  path: string,
  token: string,
) {
  const params = new URLSearchParams({
    state: "all",
    per_page: "100",
    sort: "updated",
    direction: "asc",
  });
  if (repo.synced_at)
    params.set(
      "since",
      new Date(repo.synced_at.getTime() - 86_400_000).toISOString(),
    );
  let cursor: string | null = repo.issues_page ?? `${path}/issues?${params}`;
  while (cursor && cursor !== "complete") {
    const page: { data: z.infer<typeof conversation>[]; next: string | null } =
      await github(cursor, z.array(conversation), token);
    for (const item of page.data) {
      const kind = item.pull_request ? "pull_request" : "issues";
      const endpoints = [`${path}/issues/${item.number}/comments`];
      if (item.pull_request)
        endpoints.push(`${path}/pulls/${item.number}/reviews`);
      let first = Number.POSITIVE_INFINITY;
      for (const endpoint of endpoints) {
        for await (const replies of pages(
          `${endpoint}?per_page=100`,
          reply,
          token,
        )) {
          for (const entry of replies) {
            const date = Date.parse(
              entry.submitted_at ?? entry.created_at ?? "",
            );
            if (
              entry.user &&
              entry.user.id !== item.user?.id &&
              maintainers.includes(entry.author_association) &&
              date >= Date.parse(item.created_at)
            )
              first = Math.min(first, date);
          }
        }
      }
      await client.query(
        `INSERT INTO conversations VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (repo_id,kind,number) DO UPDATE
        SET response_at=least(conversations.response_at,excluded.response_at)`,
        [
          repo.id,
          kind,
          item.number,
          item.created_at,
          Number.isFinite(first) ? new Date(first) : null,
        ],
      );
    }
    await client.query("UPDATE repositories SET issues_page=$2 WHERE id=$1", [
      repo.id,
      page.next ?? "complete",
    ]);
    cursor = page.next;
  }
}

export async function syncOne(id: string) {
  const lock = await directPool().connect();
  let acquired = false;
  try {
    const {
      rows: [guard],
    } = await lock.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired",
      [id],
    );
    acquired = guard.acquired;
    if (!acquired) return "busy";
    const {
      rows: [repo],
    } = await lock.query<SyncRepo>(
      "SELECT * FROM repositories WHERE id=$1 AND next_sync <= now() AND available",
      [id],
    );
    if (!repo) return "queued";
    const started = new Date();
    try {
      const token = await installationToken(repo.installation_id);
      const base =
        "/repos/" + repo.full_name.split("/").map(encodeURIComponent).join("/");
      await syncTraffic(lock, repo, base, token);
      await syncDownloads(lock, repo, base, token);
      try {
        await syncStars(lock, repo, base, token);
      } catch (error) {
        // GitHub may restrict individual stars while still granting traffic and conversation access.
        if (
          !(
            error instanceof GitHubError &&
            !error.retryAt &&
            [403, 404].includes(error.status)
          )
        )
          throw error;
        await lock.query("UPDATE repositories SET star_page=NULL WHERE id=$1", [
          id,
        ]);
      }
      await syncConversations(lock, repo, base, token);
      await lock.query(
        `UPDATE repositories SET synced_at=$2,next_sync=now()+interval '1 day',
        failures=0,sync_error=null,issues_page=null WHERE id=$1`,
        [id, started],
      );
      return "synced";
    } catch (error) {
      const rateLimit = error instanceof GitHubError ? error.retryAt : null;
      const next =
        rateLimit ??
        new Date(
          Date.now() +
            Math.min(21_600, 60 * 2 ** Math.min(repo.failures, 10)) * 1000,
        );
      const message =
        error instanceof GitHubError
          ? error.message
          : "Sync failed. Check worker logs.";
      console.error(
        "Repository sync failed",
        id,
        error instanceof Error ? error.name : "unknown",
        message,
      );
      await lock.query(
        "UPDATE repositories SET next_sync=$2,failures=failures+1,sync_error=$3 WHERE id=$1",
        [id, next, message],
      );
      if (rateLimit)
        await lock.query(
          "UPDATE repositories SET next_sync=greatest(next_sync,$2) WHERE installation_id=$1",
          [repo.installation_id, rateLimit],
        );
      return "retry";
    }
  } finally {
    try {
      if (acquired)
        await lock.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [
          id,
        ]);
      lock.release();
    } catch {
      lock.release(true);
    }
  }
}

export async function dueRepositories() {
  const { rows } = await requestPool().query<{ id: string }>(
    "SELECT id FROM repositories WHERE next_sync <= now() AND available ORDER BY next_sync LIMIT 50",
  );
  return rows.map(({ id }) => id);
}

export async function syncDue() {
  for (const id of await dueRepositories()) await syncOne(id);
}
