import sample from "./fixtures/github";

export const fixtureRepos = [
  { id: 101, full_name: "demo/Archify", created_at: "2023-04-01T00:00:00Z" },
  { id: 102, full_name: "demo/ToolBridge", created_at: "2024-05-01T00:00:00Z" },
];

function daysAgo(days: number) {
  return (
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) +
    "T00:00:00Z"
  );
}

export function fixture(url: URL): Response {
  const path = url.pathname;
  const repo = fixtureRepos.find((entry) =>
    path.startsWith("/repos/" + entry.full_name.toLowerCase()),
  );
  if (/^\/repos\/[^/]+\/[^/]+$/.test(path) && repo)
    return Response.json({ ...repo, private: false, stargazers_count: 36 });
  if (path.startsWith("/repositories/")) {
    const found = fixtureRepos.find(
      (entry) => String(entry.id) === path.split("/").at(-1),
    );
    return found
      ? Response.json({ ...found, private: false })
      : new Response(null, { status: 404 });
  }
  if (path.endsWith("/stargazers/history")) {
    const day = Math.floor(Date.now() / 86_400_000);
    const sunday = day - ((day + 4) % 7);
    return Response.json(
      Array.from({ length: 15 }, (_, index) => ({
        week: (sunday - index * 7) * 86_400,
        total: 19 + index,
        days: [1, 4 + index, 2, 0, 7, 2, 3],
      })),
    );
  }
  if (path.endsWith("/commits")) {
    return Response.json(
      Array.from({ length: 17 }, (_, index) => ({
        commit: { committer: { date: daysAgo(index * 2) } },
        author: {
          id: (index % 4) + 1,
          login: ["nora", "tai", "ines", "jules"][index % 4],
        },
      })),
    );
  }
  const actor = /^\/users\/stargazer-(\d+)(\/events\/public)?$/.exec(path);
  if (actor) {
    const id = Number(actor[1]);
    if (actor[2])
      return Response.json(id <= 10 ? [] : [{ created_at: daysAgo(4) }]);
    return Response.json({
      id,
      created_at: daysAgo(id <= 10 ? 8 : 700),
      public_repos: id <= 10 ? 0 : 5,
      public_gists: 0,
      followers: id <= 10 ? 0 : 6,
    });
  }
  for (const kind of ["views", "clones"] as const) {
    if (path.endsWith("/traffic/" + kind)) {
      return Response.json({
        [kind]: sample[kind].map((count, index) => ({
          timestamp: daysAgo(14 - index),
          count,
          uniques: Math.floor(count * 0.65),
        })),
      });
    }
  }
  if (path.endsWith("/referrers")) return Response.json(sample.referrers);
  if (path.endsWith("/paths")) return Response.json(sample.paths);
  if (path.endsWith("/releases"))
    return Response.json(
      sample.releases.map((item, index) => ({
        ...item,
        tag_name: "v1." + (sample.releases.length - index) + ".0",
      })),
    );
  if (path.endsWith("/stargazers"))
    return Response.json(
      Array.from({ length: 36 }, (_, i) => ({
        user: { id: i + 1, login: "stargazer-" + (i + 1) },
        starred_at: daysAgo(i < 10 ? 4 : i),
      })),
    );
  if (path.endsWith("/issues"))
    return Response.json([
      { number: 1, created_at: daysAgo(8), user: { id: 300 } },
      {
        number: 2,
        created_at: daysAgo(7),
        user: { id: 300 },
        pull_request: {},
      },
    ]);
  if (
    /\/issues\/\d+\/comments$/.test(path) ||
    /\/pulls\/\d+\/reviews$/.test(path)
  ) {
    return Response.json([
      {
        user: { id: 400 },
        author_association: "MEMBER",
        created_at: daysAgo(6),
        submitted_at: daysAgo(6),
      },
    ]);
  }
  return Response.json({ message: "Fixture not found" }, { status: 404 });
}
