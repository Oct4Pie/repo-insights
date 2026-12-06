import { z } from "zod";
import { requestPool } from "./db";

export const uuid = z.uuid();
const day = z.iso.date();
const DAY = 86_400_000;
export function range(params = new URLSearchParams()) {
  const end = day.parse(
    params.get("end") ?? new Date().toISOString().slice(0, 10),
  );
  const start = day.parse(
    params.get("start") ??
      new Date(Date.parse(end) - 29 * DAY).toISOString().slice(0, 10),
  );
  const length = (Date.parse(end) - Date.parse(start)) / DAY + 1;
  if (length < 1 || length > 731)
    throw new RangeError("Choose a date range of 1 to 731 days");
  const previousStart = new Date(Date.parse(start) - length * DAY);
  if (previousStart.getUTCFullYear() < 1)
    throw new RangeError(
      "The previous period must start in year 0001 or later",
    );
  const previous = previousStart.toISOString().slice(0, 10);
  return { start, end, previous };
}
type Period = ReturnType<typeof range>;
export type Scope =
  | { accountId: number; repoId?: string }
  | { publicId: string };
export type Daily = {
  day: string;
  views: number | null;
  clones: number | null;
  stars: number;
};
type Summary = { views: number; clones: number; stars: number };

export async function reposFor(accountId: number) {
  const { rows } = await requestPool().query<{
    id: string;
    full_name: string;
    public_id: string | null;
    synced_at: Date | null;
    sync_error: string | null;
    verification_id: string | null;
    verification_status: string | null;
    verification_ready: boolean;
  }>(
    `SELECT r.id,r.full_name,r.public_id,r.synced_at,r.sync_error,s.generation AS verification_id,
    s.status AS verification_status, coalesce((s.report->>'generatedAt')::timestamptz>now()-interval '9 days',false) AS verification_ready
    FROM repositories r LEFT JOIN verified_stars s ON s.repo_id=r.id WHERE r.account_id=$1 AND r.available ORDER BY r.full_name,r.id`,
    [accountId],
  );
  return rows;
}

export async function dashboard(
  scope: Scope,
  { start, end, previous }: Period,
) {
  const shared = "publicId" in scope;
  const scopeId = shared ? scope.publicId : scope.accountId;
  const repo = shared ? null : (scope.repoId ?? null);
  const where = shared ? "public_id=$1::uuid" : "account_id=$1";
  const { rows } = await requestPool().query<{
    names: string[] | null;
    daily: Daily[];
    responses: { kind: string; hours: number; sample: number }[];
    rankings: {
      repo: string;
      day: string;
      kind: string;
      items: {
        count: number;
        uniques: number;
        path?: string;
        referrer?: string;
      }[];
    }[];
    downloads: { repo: string; name: string; downloads: number; day: string }[];
    benchmark: {
      month: string;
      age_band: string;
      popularity: string;
      sample_size: number;
      median_stars: number;
      repo_stars: number;
      observed_hours: number;
    } | null;
  }>(
    `WITH selected AS MATERIALIZED (
      SELECT id, full_name, created_on FROM repositories WHERE ${where} AND available AND ($2::uuid IS NULL OR id=$2)
    ), traffic_by_day AS (
      SELECT t.day, sum(count) FILTER (WHERE kind='views') AS views,
        sum(count) FILTER (WHERE kind='clones') AS clones
      FROM selected s JOIN traffic t ON t.repo_id=s.id AND t.day BETWEEN $3 AND $4 GROUP BY t.day
    ), stars_by_day AS (
      SELECT (starred_at AT TIME ZONE 'UTC')::date AS day,count(*)::int AS stars
      FROM selected s JOIN star_acquisitions st ON st.repo_id=s.id
        AND st.starred_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
        AND st.starred_at < (($4::date+1)::timestamp AT TIME ZONE 'UTC') GROUP BY 1
    ), time_series AS (
      SELECT d::date::text AS day,t.views,t.clones,coalesce(st.stars,0) AS stars
      FROM generate_series($3::date::timestamp,$4::date::timestamp,'1 day') d
      LEFT JOIN traffic_by_day t ON t.day=d::date LEFT JOIN stars_by_day st ON st.day=d::date
    ), response_stats AS (
      SELECT kind, percentile_cont(.5) WITHIN GROUP (ORDER BY extract(epoch FROM response_at-opened_at)/3600) AS hours,
        count(*)::int AS sample
      FROM selected s JOIN conversations c ON c.repo_id=s.id
      WHERE response_at IS NOT NULL AND opened_at>=($5::date::timestamp AT TIME ZONE 'UTC')
        AND opened_at<(($4::date+1)::timestamp AT TIME ZONE 'UTC') GROUP BY kind
    ), latest_rankings AS (
      SELECT DISTINCT ON (r.repo_id,r.kind) s.full_name AS repo,r.day::text,r.kind,r.items
      FROM selected s JOIN rankings r ON r.repo_id=s.id AND r.day BETWEEN $5 AND $4
      ORDER BY r.repo_id,r.kind,r.day DESC
    ), latest_assets AS (
      SELECT s.full_name AS repo,d.name,d.downloads,d.day::text
      FROM selected s JOIN LATERAL (
        SELECT DISTINCT ON (asset_id) asset_id,name,downloads,day FROM release_downloads
        WHERE repo_id=s.id AND day BETWEEN $5 AND $4 ORDER BY asset_id, day DESC
      ) d ON true ORDER BY d.downloads DESC LIMIT 100
    ), coverage AS (
      SELECT DISTINCT month, observed_hours FROM benchmarks WHERE month < DATE '2025-10-01'
    ), latest_month AS (
      SELECT * FROM coverage WHERE month between date_trunc('month',$5::date::timestamp)::date AND $4
      ORDER BY month DESC LIMIT 1
    ), cohort AS (
      SELECT CASE WHEN s.created_on >= m.month - interval '1 year' THEN 'under_1y'
                  WHEN s.created_on >= m.month - interval '3 years' THEN '1_to_3y' ELSE 'over_3y' END AS age_band,
        CASE WHEN totals.prior < 10 THEN 'under_10' WHEN totals.prior < 100 THEN '10_to_99' ELSE '100_plus' END AS popularity,
        m.month, totals.current::int AS repo_stars, cardinality(m.observed_hours) AS observed_hours
      FROM selected s CROSS JOIN latest_month m
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE observed.month<m.month) AS prior,
          count(*) FILTER (WHERE observed.month=m.month) AS current
        FROM coverage observed CROSS JOIN LATERAL unnest(observed.observed_hours) h
        JOIN star_acquisitions st ON st.repo_id=s.id AND st.starred_at>=h AND st.starred_at<h+interval '1 hour'
        WHERE observed.month<=m.month
      ) totals
      WHERE (SELECT count(*) FROM selected)=1 AND s.created_on<m.month+interval '1 month'
    )
    SELECT (SELECT array_agg(full_name ORDER BY full_name) FROM selected) AS names,
      (SELECT jsonb_agg(time_series ORDER BY day) FROM time_series) AS daily,
      coalesce((SELECT jsonb_agg(response_stats) FROM response_stats),'[]') AS responses,
      coalesce((SELECT jsonb_agg(latest_rankings) FROM latest_rankings),'[]') AS rankings,
      coalesce((SELECT jsonb_agg(latest_assets) FROM latest_assets),'[]') AS downloads,
      (SELECT jsonb_build_object('month',b.month,'age_band',b.age_band,'popularity',b.popularity,
        'sample_size',b.sample_size,'median_stars',b.median_stars,'repo_stars',c.repo_stars,'observed_hours',c.observed_hours)
        FROM cohort c JOIN benchmarks b ON b.month=c.month AND b.popularity=c.popularity
          AND b.age_band IN (c.age_band,'unknown') ORDER BY (b.age_band=c.age_band) DESC LIMIT 1) AS benchmark`,
    [scopeId, repo, previous, end, start],
  );
  const result = rows[0];
  if (!result.names && ("publicId" in scope || scope.repoId)) return null;
  const current = result.daily.filter((item) => item.day >= start);
  const prior = result.daily.filter((item) => item.day < start);
  const summarize = (items: Daily[]) =>
    items.reduce<Summary>(
      (sum, item) => ({
        views: sum.views + (item.views ?? 0),
        clones: sum.clones + (item.clones ?? 0),
        stars: sum.stars + item.stars,
      }),
      { views: 0, clones: 0, stars: 0 },
    );
  return {
    ...result,
    rankings: "accountId" in scope ? result.rankings : [],
    downloads: "accountId" in scope ? result.downloads : [],
    responses: "accountId" in scope ? result.responses : [],
    names: result.names ?? [],
    daily: current,
    current: summarize(current),
    previous: summarize(prior),
    start,
    end,
    benchmark: "accountId" in scope ? result.benchmark : null,
  };
}

export function csv(daily: Daily[]) {
  return (
    [
      "day,views,clones,stars",
      ...daily.map((item) =>
        [item.day, item.views, item.clones, item.stars].join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}

export async function badgeViews(publicId: string): Promise<number | null> {
  const {
    rows: [row],
  } = await requestPool().query<{ views: string }>(
    `
    SELECT coalesce(sum(t.count),0) AS views FROM repositories r
    LEFT JOIN traffic t ON t.repo_id=r.id AND t.kind='views' AND
      t.day BETWEEN (now() AT TIME ZONE 'UTC')::date-29 AND (now() AT TIME ZONE 'UTC')::date
    WHERE r.public_id=$1 AND r.available GROUP BY r.id`,
    [publicId],
  );
  return row ? Number(row.views) : null;
}
