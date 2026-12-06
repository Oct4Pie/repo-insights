import { z } from "zod";
import { maintainers } from "./sync";
import { PublicGitHubError, publicGitHub } from "./widget-cache";
import type { Widget, WindowDays } from "./widget-options";

export const DAY = 86_400_000;
export type Series = { label: string; values: number[] };
export type Card = {
  subtitle: string;
  notes: string;
  series?: Series[];
  rows?: [string, string][];
};
const actor = z
  .object({ id: z.number(), login: z.string().optional() })
  .nullish();
const issue = z.object({
  number: z.number(),
  created_at: z.iso.datetime(),
  user: actor,
  pull_request: z.object({}).optional(),
});
const commit = z.object({
  commit: z.object({ committer: z.object({ date: z.iso.datetime() }) }),
  author: actor,
});
const reply = z.object({
  user: actor,
  author_association: z.string(),
  created_at: z.iso.datetime().optional(),
  submitted_at: z.iso.datetime().nullish(),
});
const starWeek = z.object({
  week: z.number().int(),
  total: z.number().int().nonnegative(),
  days: z.array(z.number().int().nonnegative()).length(7),
});
const release = z.object({
  tag_name: z.string(),
  assets: z.array(z.object({ download_count: z.number().int().nonnegative() })),
});

const fmt = new Intl.NumberFormat("en-US");
export function median(values: number[]) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2
    ? ordered[mid]
    : (ordered[mid - 1] + ordered[mid]) / 2;
}

export async function collectWidget(
  repo: string,
  widget: Widget,
  days: WindowDays,
  now = Date.now(),
): Promise<Card> {
  const base = `/repos/${repo}`;
  const read = <T>(suffix: string, schema: z.ZodType<T>) =>
    publicGitHub(repo, base + suffix, schema);
  const end = Math.floor(now / DAY) * DAY;
  const start = end - (days - 1) * DAY;
  const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const window = `${date(start)} to ${date(end)}`;
  const within = (iso: string) =>
    Date.parse(iso) >= start && Date.parse(iso) <= now;
  if (widget === "stars") {
    const { data } = await read(
      "/stargazers/history?per_page=16",
      z.array(starWeek),
    );
    const values = Array<number>(days).fill(0);
    for (const week of data) {
      week.days.forEach((count, index) => {
        const offset = Math.floor((week.week * 1000 - start) / DAY) + index;
        if (offset >= 0 && offset < days) values[offset] = count;
      });
    }
    return {
      subtitle: window,
      notes: "GitHub star history · daily counts · source timezone may vary",
      series: [{ label: "Stars", values }],
    };
  }
  if (widget === "downloads") {
    const { data, more } = await read("/releases?per_page=8", z.array(release));
    return {
      subtitle: "Downloads across assets in recent GitHub releases",
      notes: more
        ? "Latest 8 releases · lifetime downloads per release"
        : "Lifetime downloads per release",
      rows: data.map((item) => [
        item.tag_name,
        fmt.format(
          item.assets.reduce((n, asset) => n + asset.download_count, 0),
        ),
      ]),
    };
  }

  async function list<T>(
    suffix: string,
    schema: z.ZodType<T>,
    dateOf: (item: T) => string,
  ) {
    const items: T[] = [];
    for (let page = 1; page <= 3; page++) {
      const { data, more } = await read(
        suffix + "&page=" + page,
        z.array(schema),
      );
      items.push(...data.filter((item) => within(dateOf(item))));
      if (!more || data.some((item) => Date.parse(dateOf(item)) < start))
        return { items, partial: false };
    }
    return { items, partial: true };
  }
  const byCreation = "?state=all&sort=created&direction=desc&per_page=100";
  async function listIssues() {
    try {
      return {
        ...(await list(
          "/issues" + byCreation,
          issue,
          (item) => item.created_at,
        )),
        issuesDisabled: false,
      };
    } catch (error) {
      if (!(error instanceof PublicGitHubError && error.status === 410))
        throw error;
      const pulls = await list(
        "/pulls" + byCreation,
        issue,
        (item) => item.created_at,
      );
      return {
        ...pulls,
        items: pulls.items.map((item) => ({ ...item, pull_request: {} })),
        issuesDisabled: true,
      };
    }
  }
  if (widget === "response") {
    const { items, partial, issuesDisabled } = await listIssues();
    const rows: [string, string][] = [];
    for (const pull of [false, true]) {
      // Use the midpoint of each segment so a busy repo's last few hours cannot dominate the median.
      const candidates = items.filter(
        (item) => Boolean(item.pull_request) === pull,
      );
      const size = Math.min(3, candidates.length);
      const sample = Array.from(
        { length: size },
        (_, index) =>
          candidates[Math.floor(((index + 0.5) * candidates.length) / size)],
      );
      const hours: number[] = [];
      for (const item of sample) {
        const comments = await read(
          `/issues/${item.number}/comments?per_page=100`,
          z.array(reply),
        );
        const reviews = pull
          ? await read(
              `/pulls/${item.number}/reviews?per_page=100`,
              z.array(reply),
            )
          : null;
        if (comments.more || reviews?.more) continue;
        const opened = Date.parse(item.created_at);
        const first = [...comments.data, ...(reviews?.data ?? [])]
          .filter(
            (entry) =>
              entry.user &&
              entry.user.id !== item.user?.id &&
              maintainers.includes(entry.author_association),
          )
          .reduce((earliest, entry) => {
            const time = Date.parse(
              entry.submitted_at ?? entry.created_at ?? "",
            );
            return time >= opened && time <= now
              ? Math.min(earliest, time)
              : earliest;
          }, Infinity);
        if (Number.isFinite(first)) hours.push((first - opened) / 3_600_000);
      }
      const value = median(hours);
      rows.push([
        pull ? "Pull requests" : "Issues",
        value === null
          ? !pull && issuesDisabled
            ? "Issues disabled"
            : `— (${sample.length} sampled)`
          : `${value.toFixed(1)}h · ${hours.length}/${sample.length} responded`,
      ]);
    }
    return {
      subtitle: window,
      notes:
        "Up to 3 openings per kind spread across the scan · maintainer replies only" +
        (partial ? " · scan capped" : ""),
      rows,
    };
  }

  // Align the source query to a week so both widget windows can reuse validators.
  const since = new Date(
    Math.floor((end - 90 * DAY) / (7 * DAY)) * 7 * DAY,
  ).toISOString();
  const commitDate = (item: z.infer<typeof commit>) =>
    item.commit.committer.date;
  const commits = await list(
    "/commits?per_page=100&since=" + encodeURIComponent(since),
    commit,
    commitDate,
  ).catch((error) => {
    if (error instanceof PublicGitHubError && error.status === 409)
      return { items: [], partial: false };
    throw error;
  });
  if (widget === "contributors") {
    const counts = new Map<string, number>();
    for (const item of commits.items) {
      const login = item.author?.login;
      if (login) counts.set(login, (counts.get(login) ?? 0) + 1);
    }
    return {
      subtitle: window,
      notes:
        "Default branch · linked GitHub commit authors" +
        (commits.partial ? " · scan capped" : ""),
      rows: [...counts]
        .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
        .slice(0, 8)
        .map(([login, n]) => [login, fmt.format(n)]),
    };
  }
  const issues = await listIssues();
  const counts = (dates: string[]) => {
    const values = Array<number>(days).fill(0);
    for (const iso of dates)
      values[Math.floor((Date.parse(iso) - start) / DAY)]++;
    return values;
  };
  return {
    subtitle: window,
    notes:
      "Default branch commits · issues and PRs opened" +
      (commits.partial || issues.partial ? " · scan capped" : ""),
    series: [
      { label: "Commits", values: counts(commits.items.map(commitDate)) },
      {
        label: "PRs",
        values: counts(
          issues.items
            .filter((item) => item.pull_request)
            .map((item) => item.created_at),
        ),
      },
      ...(issues.issuesDisabled
        ? []
        : [
            {
              label: "Issues",
              values: counts(
                issues.items
                  .filter((item) => !item.pull_request)
                  .map((item) => item.created_at),
              ),
            },
          ]),
    ],
  };
}
