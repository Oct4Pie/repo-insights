export const widgets = {
  activity: "Activity trend",
  contributors: "Top contributors",
  response: "First response time",
  stars: "Stars over time",
  downloads: "Release downloads",
} as const;
export type Widget = keyof typeof widgets;
export type WindowDays = 28 | 90;
export type Theme = "light" | "dark";

export function repoName(value: string) {
  const parts = value.trim().toLowerCase().split("/");
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (
    !/^[a-z0-9][a-z0-9-]{0,38}$/.test(owner) ||
    !/^[a-z0-9_.-]{1,100}$/.test(repo) ||
    repo === "." ||
    repo === ".."
  )
    return null;
  return owner + "/" + repo;
}

export function widgetPath(
  repo: string,
  widget: Widget,
  days: WindowDays,
  theme: Theme,
) {
  return `/widgets/${repo}/${widget}.svg?days=${days}&theme=${theme}`;
}
