import { z } from "zod";
import { requestPool, transaction } from "./db";
import { demo, github, GitHubError, installationToken } from "./github";
import {
  MAX_STARGAZERS,
  MIN_PROFILES,
  scoreStars,
  selectSample,
  type Stargazer,
  type StarScore,
} from "./star-score";
import { DAY } from "./widget-data";
import { repoName } from "./widget-options";

const repoInfo = z.object({
  id: z.number(),
  private: z.boolean(),
  stargazers_count: z.number().int().nonnegative(),
});
const stargazer = z.object({
  user: z.object({ id: z.number(), login: z.string() }),
  starred_at: z.iso.datetime(),
});
const profileInfo = z.object({
  id: z.number(),
  created_at: z.iso.datetime(),
  public_repos: z.number(),
  public_gists: z.number(),
  followers: z.number(),
});
const events = z.array(z.object({ created_at: z.iso.datetime() }));
const packageInfo = z.object({
  name: z.string(),
  downloads: z.number().nullish(),
  downloads_period: z.string().nullish(),
  dependent_repos_count: z.number().nullish(),
});
type Usage = z.infer<typeof packageInfo>;
type Report = StarScore & { generatedAt: string; packageUsage: Usage | null };
type ScanRepo = {
  generation: string;
  scan_lease: string;
  github_id: string;
  installation_id: string;
  full_name: string;
};
const statuses = {
  pending: "Waiting for the next scheduled scan.",
  scanning: "Scanning the installed repository.",
  ready: "The public report is available.",
  insufficient:
    "At least 20 readable stargazer profiles are needed for a report.",
  too_large: "This repository exceeds the 5,000-stargazer scan limit.",
  unavailable: "The installation could not read the stargazer list.",
  retry: "The scan will retry automatically.",
} as const;
export function scanStatus(status: string) {
  return statuses[status as keyof typeof statuses] ?? statuses.pending;
}

export async function changeVerification(
  repoId: string,
  accountId: number,
  enabled: boolean,
) {
  return transaction(async (client) => {
    const repo = await client.query(
      "SELECT id FROM repositories WHERE id=$1 AND account_id=$2 AND available FOR UPDATE",
      [repoId, accountId],
    );
    if (!repo.rowCount) return null;
    if (!enabled) {
      await client.query("DELETE FROM verified_stars WHERE repo_id=$1", [
        repoId,
      ]);
      return { generation: null };
    }
    await client.query(
      "INSERT INTO verified_stars(repo_id) VALUES ($1) ON CONFLICT DO NOTHING",
      [repoId],
    );
    const {
      rows: [state],
    } = await client.query<{ generation: string }>(
      "SELECT generation FROM verified_stars WHERE repo_id=$1",
      [repoId],
    );
    return state;
  });
}

async function usage(repo: string) {
  if (demo())
    return {
      name: "archify",
      downloads: 4100,
      downloads_period: "last-month",
      dependent_repos_count: 21,
    };
  try {
    const url = new URL("https://packages.ecosyste.ms/api/v1/packages/lookup");
    url.searchParams.set("repository_url", "https://github.com/" + repo);
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const parsed = packageInfo.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function analyze(repo: ScanRepo) {
  const name = repoName(repo.full_name);
  if (!name) return { status: "unavailable" };
  const base = "/repos/" + name;
  const token = await installationToken(repo.installation_id);
  const metadata = (await github(base, repoInfo, token)).data;
  if (metadata.private || String(metadata.id) !== repo.github_id)
    return { status: "revoked" };
  if (metadata.stargazers_count < MIN_PROFILES)
    return { status: "insufficient" };
  if (metadata.stargazers_count > MAX_STARGAZERS)
    return { status: "too_large" };
  const stars = new Map<number, Stargazer>();
  let next: string | null = base + "/stargazers?per_page=100";
  for (let page = 0; next && page < MAX_STARGAZERS / 100; page++) {
    const batch: { data: z.infer<typeof stargazer>[]; next: string | null } =
      await github(next, z.array(stargazer), token, {
        headers: { accept: "application/vnd.github.star+json" },
      });
    for (const entry of batch.data)
      stars.set(entry.user.id, {
        ...entry.user,
        time: Date.parse(entry.starred_at),
      });
    next = batch.next;
  }
  if (next) return { status: "too_large" };
  // Offset pagination can shift while users star or unstar. Large gaps cannot produce a report.
  if (
    Math.abs(stars.size - metadata.stargazers_count) >
    Math.max(2, 0.02 * metadata.stargazers_count)
  ) {
    return { status: stars.size ? "retry" : "unavailable" };
  }
  const now = Date.now();
  const population = [...stars.values()];
  const sample = selectSample(population);
  const profiles = new Map<
    number,
    {
      created: number;
      publicRepos: number;
      publicGists: number;
      followers: number;
      recentPublicEvent: boolean;
    }
  >();
  const stale = now - 30 * DAY;
  // Missing or renamed profiles are unknown, so they cannot boost the score.
  for (let offset = 0; offset < sample.length; offset += 4) {
    await Promise.all(
      sample.slice(offset, offset + 4).map(async (star) => {
        const user = "/users/" + encodeURIComponent(star.login);
        try {
          const { data } = await github(user, profileInfo, token);
          if (data.id !== star.id) return;
          const activity = await github(
            user + "/events/public?per_page=1",
            events,
            token,
          );
          profiles.set(star.id, {
            created: Date.parse(data.created_at),
            publicRepos: data.public_repos,
            publicGists: data.public_gists,
            followers: data.followers,
            recentPublicEvent: activity.data.some(
              (event) => Date.parse(event.created_at) >= stale,
            ),
          });
        } catch (error) {
          if (!(error instanceof GitHubError && error.status === 404))
            throw error;
        }
      }),
    );
  }
  const score = scoreStars(population, profiles);
  if (!score) return { status: "insufficient" };
  const report: Report = {
    ...score,
    generatedAt: new Date(now).toISOString(),
    packageUsage: await usage(name),
  };
  return { status: "ready", report };
}

export async function scanVerifiedStars(repoId: string) {
  const {
    rows: [repo],
  } = await requestPool().query<ScanRepo>(
    `UPDATE verified_stars s SET
    next_scan=now()+interval '30 minutes',scan_lease=gen_random_uuid(),status='scanning' FROM repositories r
    WHERE s.repo_id=$1 AND s.next_scan<=now() AND r.id=s.repo_id AND r.available
    RETURNING s.generation,s.scan_lease,r.installation_id,r.github_id,r.full_name`,
    [repoId],
  );
  if (!repo) return "skipped";
  let result: { status: string; report?: Report };
  let retryAt: Date | null = null;
  try {
    result = await analyze(repo);
  } catch (error) {
    retryAt = error instanceof GitHubError ? error.retryAt : null;
    const inaccessible =
      error instanceof GitHubError &&
      !retryAt &&
      [401, 403, 404].includes(error.status);
    result = { status: inaccessible ? "unavailable" : "retry" };
  }
  if (result.status === "revoked") {
    await requestPool().query(
      "DELETE FROM verified_stars WHERE repo_id=$1 AND generation=$2 AND scan_lease=$3",
      [repoId, repo.generation, repo.scan_lease],
    );
  } else {
    await requestPool().query(
      `UPDATE verified_stars SET status=$3,scan_lease=null,
      next_scan=greatest(coalesce($5,now()), now()+CASE WHEN $3='ready' THEN interval '7 days'
        WHEN $3='retry' THEN interval '1 hour' ELSE interval '1 day' END),
      report=CASE WHEN $3='retry' THEN report ELSE $4 END WHERE repo_id=$1 AND generation=$2 AND scan_lease=$6`,
      [
        repoId,
        repo.generation,
        result.status,
        result.report ? JSON.stringify(result.report) : null,
        retryAt,
        repo.scan_lease,
      ],
    );
  }
  return result.status;
}

export async function verifiedReport(generation: string) {
  const {
    rows: [row],
  } = await requestPool().query<{ full_name: string; report: Report }>(
    `SELECT r.full_name,s.report
    FROM verified_stars s JOIN repositories r ON r.id=s.repo_id WHERE s.generation=$1 AND r.available
    AND (s.report->>'generatedAt')::timestamptz>now()-interval '9 days'`,
    [generation],
  );
  return row;
}
