import sample from './fixtures/github.json';

export const fixtureRepos = [
  { id: 101, full_name: 'demo/Archify', created_at: '2023-04-01T00:00:00Z' },
  { id: 102, full_name: 'demo/ToolBridge', created_at: '2024-05-01T00:00:00Z' },
];

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) + 'T00:00:00Z';
}

export function fixture(url: URL): Response {
  const path = url.pathname;
  for (const kind of ['views', 'clones'] as const) {
    if (path.endsWith('/traffic/' + kind)) {
      return Response.json({ [kind]: sample[kind].map((count, index) => ({
        timestamp: daysAgo(14 - index), count, uniques: Math.floor(count * .65),
      })) });
    }
  }
  if (path.endsWith('/referrers')) return Response.json(sample.referrers);
  if (path.endsWith('/paths')) return Response.json(sample.paths);
  if (path.endsWith('/releases')) return Response.json(sample.releases);
  if (path.endsWith('/stargazers')) return Response.json(
    Array.from({ length: 36 }, (_, i) => ({ user: { id: i + 1 }, starred_at: daysAgo(i) })),
  );
  if (path.endsWith('/issues')) return Response.json([
    { number: 1, created_at: daysAgo(8), user: { id: 300 } },
    { number: 2, created_at: daysAgo(7), user: { id: 300 }, pull_request: {} },
  ]);
  if (/\/issues\/\d+\/comments$/.test(path) || /\/pulls\/\d+\/reviews$/.test(path)) {
    return Response.json([{ user: { id: 400 }, author_association: 'MEMBER', created_at: daysAgo(6), submitted_at: daysAgo(6) }]);
  }
  return Response.json({ message: 'Fixture not found' }, { status: 404 });
}
