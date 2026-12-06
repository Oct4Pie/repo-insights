import { afterAll, afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { requestPool } from "../src/lib/db";
import { publicGitHub, reserveWidgetRequest } from "../src/lib/widget-cache";
import { collectWidget, median } from "../src/lib/widget-data";
import { repoName } from "../src/lib/widget-options";
import { widgetSvg } from "../src/lib/widget-svg";

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await requestPool().query("TRUNCATE widget_requests, widget_backoff");
  await requestPool().query(
    "DELETE FROM widget_http_cache WHERE path LIKE '/repos/test/%'",
  );
});
afterAll(() => requestPool().end());

it("enforces rolling global and per-repo caps", async () => {
  vi.stubEnv("GITHUB_MODE", "live");
  const hot = await Promise.all(
    Array.from({ length: 33 }, () => reserveWidgetRequest("test/hot")),
  );
  expect(hot.filter(Boolean)).toHaveLength(24);
  const shared = await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      reserveWidgetRequest("test/repo-" + i),
    ),
  );
  expect(shared.filter(Boolean)).toHaveLength(16);
  await requestPool().query(
    "UPDATE widget_requests SET requested_at=now()-interval '61 minutes'",
  );
  await expect(reserveWidgetRequest("test/hot")).resolves.toBe(true);
});

it("reuses 304 payloads and pauses on throttling", async () => {
  vi.stubEnv("GITHUB_MODE", "live");
  const path = "/repos/test/etag";
  const schema = z.object({ count: z.number() });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { count: 8, extra: "discarded" },
        { headers: { etag: '"demo"' } },
      ),
    )
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "retry-after": "90" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  await expect(publicGitHub("test/etag", path, schema)).resolves.toMatchObject({
    data: { count: 8 },
  });
  await publicGitHub("test/etag", path, schema);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await requestPool().query(
    "UPDATE widget_http_cache SET checked_at=now()-interval '6 hours' WHERE path=$1",
    [path],
  );
  await expect(publicGitHub("test/etag", path, schema)).resolves.toMatchObject({
    data: { count: 8 },
  });
  expect(fetcher.mock.calls[1][1].headers.get("if-none-match")).toBe('"demo"');
  await expect(
    publicGitHub("test/other", "/repos/test/other", schema),
  ).rejects.toMatchObject({ status: 429 });
  await expect(
    publicGitHub("test/third", "/repos/test/third", schema),
  ).rejects.toMatchObject({ status: 429 });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("aggregates all five cards from fixtures", async () => {
  vi.stubEnv("GITHUB_MODE", "fixture");
  const name = "test/widget";
  const activity = await collectWidget(name, "activity", 28);
  expect(
    activity.series?.map(({ label, values }) => [
      label,
      values.length,
      values.reduce((a, b) => a + b, 0),
    ]),
  ).toEqual([
    ["Commits", 28, 14],
    ["PRs", 28, 1],
    ["Issues", 28, 1],
  ]);
  const stars = await collectWidget(name, "stars", 90);
  expect(stars.series?.[0].values).toHaveLength(90);
  expect(stars.series?.[0].values.some((value) => value > 0)).toBe(true);
  expect((await collectWidget(name, "contributors", 28)).rows?.[0]).toEqual([
    "nora",
    "4",
  ]);
  expect((await collectWidget(name, "response", 28)).rows).toEqual([
    ["Issues", "48.0h · 1/1 responded"],
    ["Pull requests", "24.0h · 1/1 responded"],
  ]);
  expect((await collectWidget(name, "downloads", 28)).rows?.[0][0]).toMatch(
    /^v1\./,
  );
});

it("escapes SVG labels and rejects invalid slugs", () => {
  const svg = widgetSvg(
    "<script>",
    "repo<fake>",
    {
      notes: "",
      subtitle: "More & less",
      rows: [["x</text><script>", '"42"']],
    },
    "dark",
  );
  expect(svg).not.toContain("<script>");
  expect(svg).toContain("&lt;script&gt;");
  expect(svg).toContain("More &amp; less");
  for (const name of [
    "owner/..",
    "owner/.",
    "x/%2f",
    "x/x\\x",
    "//x",
    "x/x?x",
    "__proto__/a",
  ])
    expect(repoName(name)).toBeNull();
  expect(median([5, 1, 2, 4])).toBe(3);
  expect(median([])).toBeNull();
});

it("samples maintainer replies across the window", async () => {
  vi.stubEnv("GITHUB_MODE", "live");
  const now = Date.now();
  const issues = Array.from({ length: 9 }, (_, index) => ({
    number: index + 1,
    created_at: new Date(now - (index + 1) * 86_400_000).toISOString(),
    user: { id: 1 },
  }));
  const visited: number[] = [];
  vi.stubGlobal("fetch", async (url: URL) => {
    if (url.pathname === "/repos/test/replies/issues")
      return Response.json(issues);
    const number = Number(url.pathname.split("/").at(-2));
    visited.push(number);
    const opened = Date.parse(issues[number - 1].created_at);
    return Response.json([
      {
        user: { id: 1 },
        author_association: "OWNER",
        created_at: new Date(opened + 1000).toISOString(),
      },
      {
        user: { id: 2 },
        author_association: "MEMBER",
        created_at: new Date(opened + number * 3_600_000).toISOString(),
      },
    ]);
  });
  const card = await collectWidget("test/replies", "response", 28, now);
  expect(visited).toEqual([2, 5, 8]);
  expect(card.rows).toEqual([
    ["Issues", "5.0h · 3/3 responded"],
    ["Pull requests", "— (0 sampled)"],
  ]);
});
