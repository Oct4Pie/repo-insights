import { z } from "zod";
import { requestPool, transaction } from "./db";
import { demo } from "./github";
import { fixture } from "./github-fixture";

const origin = "https://api.github.com";
export const HOUR = 3_600_000;
export class PublicGitHubError extends Error {
  constructor(public status: number) {
    super(`Public GitHub data unavailable (${status})`);
  }
}

// Count all attempts, including 304s and failures. A rolling window avoids bursts at hour boundaries.
export async function reserveWidgetRequest(repo: string) {
  if (demo()) return true;
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(741386)");
    await client.query(
      "DELETE FROM widget_requests WHERE requested_at <= now() - interval '1 hour'",
    );
    const {
      rows: [budget],
    } = await client.query<{
      total: number;
      per_repo: number;
      blocked: boolean;
    }>(
      `
      SELECT count(*)::int AS total, count(*) FILTER (WHERE repo=$1)::int AS per_repo,
        EXISTS (SELECT 1 FROM widget_backoff WHERE until_at>now()) AS blocked FROM widget_requests`,
      [repo],
    );
    if (budget.blocked || budget.total >= 40 || budget.per_repo >= 24)
      return false;
    await client.query("INSERT INTO widget_requests(repo) VALUES ($1)", [repo]);
    return true;
  });
}

export async function publicGitHub<T>(
  repo: string,
  path: string,
  schema: z.ZodType<T>,
) {
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error("Invalid GitHub origin");
  const {
    rows: [cached],
  } = await requestPool().query<{
    etag: string | null;
    body: unknown;
    next_page: boolean;
    checked_at: Date;
  }>(
    "SELECT etag,body,next_page,checked_at FROM widget_http_cache WHERE path=$1",
    [path],
  );
  if (cached && Date.now() - cached.checked_at.getTime() < 5 * HOUR) {
    return { data: schema.parse(cached.body), more: cached.next_page };
  }
  if (!(await reserveWidgetRequest(repo))) throw new PublicGitHubError(429);
  const headers = new Headers({
    accept: "application/vnd.github+json",
    "user-agent": "Repo-Insights",
    "x-github-api-version": "2026-03-10",
  });
  if (cached?.etag) headers.set("if-none-match", cached.etag);
  const response = demo()
    ? fixture(url)
    : await fetch(url, {
        headers,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(4_000),
      });
  if (response.status === 304 && cached) {
    await requestPool().query(
      "UPDATE widget_http_cache SET checked_at=now() WHERE path=$1",
      [path],
    );
    return { data: schema.parse(cached.body), more: cached.next_page };
  }
  const secondaryLimit =
    response.status === 403 &&
    /secondary rate limit/i.test(await response.text());
  if (
    response.status === 429 ||
    response.headers.get("x-ratelimit-remaining") === "0" ||
    (response.status === 403 &&
      (response.headers.has("retry-after") || secondaryLimit))
  ) {
    const retry = response.headers.get("retry-after");
    const reset = response.headers.get("x-ratelimit-reset");
    const later = retry
      ? /^\d+$/.test(retry)
        ? Date.now() + Number(retry) * 1000
        : Date.parse(retry)
      : reset
        ? Number(reset) * 1000
        : Date.now() + HOUR;
    await requestPool().query(
      `INSERT INTO widget_backoff(until_at) VALUES ($1)
      ON CONFLICT(slot) DO UPDATE SET until_at=greatest(widget_backoff.until_at,excluded.until_at)`,
      [new Date(Math.max(Date.now() + 60_000, later || 0))],
    );
  }
  if (!response.ok) throw new PublicGitHubError(response.status);
  const data = schema.parse(await response.json());
  const more = /rel="next"/.test(response.headers.get("link") ?? "");
  await requestPool().query(
    `INSERT INTO widget_http_cache(path,etag,body,next_page) VALUES ($1,$2,$3,$4)
    ON CONFLICT(path) DO UPDATE SET etag=excluded.etag,body=excluded.body,next_page=excluded.next_page,checked_at=now()`,
    [path, response.headers.get("etag"), JSON.stringify(data), more],
  );
  return { data, more };
}

export async function pruneWidgets() {
  await requestPool().query(
    "DELETE FROM widget_http_cache WHERE checked_at < now() - interval '14 days'",
  );
  await requestPool().query(
    "DELETE FROM widget_snapshots WHERE next_refresh < now() - interval '14 days'",
  );
}
