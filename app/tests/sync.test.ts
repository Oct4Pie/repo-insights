import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { requestPool } from "../src/lib/db";
import { github, GitHubError } from "../src/lib/github";
import { fixture } from "../src/lib/github-fixture";
import { verifyInstallation } from "../src/lib/installs";
import { syncOne } from "../src/lib/sync";
import { z } from "zod";
import { seedRepo } from "./support/database";

vi.mock("../src/lib/github-fixture", { spy: true });
const upstream = vi.mocked(fixture);
const { fixture: defaultFixture } = await vi.importActual<
  typeof import("../src/lib/github-fixture")
>("../src/lib/github-fixture");
const accountId = 950003;
const installation = 170;
const base = "/repos/fixture/sync";
const oldDay = "2024-10-01T00:00:00Z";
const star = (id: number) => ({ user: { id }, starred_at: oldDay });
const next = (path: string) => ({
  headers: { link: `<https://api.github.com${base}${path}>; rel="next"` },
});
let repo: string;

function respond(responses: (url: URL) => Response | undefined) {
  upstream.mockImplementation((url) => responses(url) ?? defaultFixture(url));
}

async function checkpoint() {
  return (
    await requestPool().query(
      "SELECT star_page,issues_page,failures,sync_error,synced_at FROM repositories WHERE id=$1",
      [repo],
    )
  ).rows[0];
}

const makeDue = () =>
  requestPool().query("UPDATE repositories SET next_sync=now() WHERE id=$1", [
    repo,
  ]);

beforeEach(async () => {
  vi.stubEnv("GITHUB_MODE", "fixture");
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [accountId]);
  repo = await seedRepo(accountId, 171, installation, "fixture/sync");
});
afterEach(() => {
  upstream.mockReset();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [accountId]);
  await requestPool().end();
});

describe("sync checkpoints", () => {
  it("completes a sync with only one pool connection available", async () => {
    const held = [];
    try {
      for (let index = 1; index < (requestPool().options.max ?? 10); index++)
        held.push(await requestPool().connect());
      expect(await syncOne(repo)).toBe("synced");
    } finally {
      for (const client of held) client.release();
    }
  });

  it("resumes star pages without duplicates", async () => {
    let recover = false;
    respond((url) => {
      if (url.pathname !== base + "/stargazers") return;
      if (!url.searchParams.has("page"))
        return Response.json([star(1)], next("/stargazers?page=2"));
      return recover
        ? Response.json([star(1), star(2)])
        : Response.json([star(2), { user: { id: 3 } }]);
    });
    const actors = async () =>
      (
        await requestPool().query(
          "SELECT actor_id FROM star_acquisitions WHERE repo_id=$1 ORDER BY actor_id",
          [repo],
        )
      ).rows;
    expect(await syncOne(repo)).toBe("retry");
    expect(await checkpoint()).toMatchObject({
      star_page: `https://api.github.com${base}/stargazers?page=2`,
      synced_at: null,
      failures: 1,
    });
    expect(await actors()).toEqual([{ actor_id: "1" }]);

    recover = true;
    upstream.mockClear();
    await makeDue();
    expect(await syncOne(repo)).toBe("synced");
    expect(
      upstream.mock.calls
        .filter(([url]) => url.pathname.endsWith("/stargazers"))
        .map(([url]) => url.search),
    ).toEqual(["?page=2"]);
    expect(await actors()).toEqual([{ actor_id: "1" }, { actor_id: "2" }]);
    expect(await checkpoint()).toMatchObject({
      star_page: null,
      failures: 0,
      sync_error: null,
    });
  });

  it("preserves the first reply when replaying a page", async () => {
    let recover = false;
    const reply = (id: number, association: string, day: string) => ({
      user: { id },
      author_association: association,
      created_at: `2024-10-${day}T00:00:00Z`,
    });
    respond((url) => {
      switch (url.pathname) {
        case base + "/issues":
          return Response.json([
            {
              number: 1,
              created_at: oldDay,
              user: { id: 1 },
              pull_request: {},
            },
            { number: 2, created_at: oldDay, user: { id: 1 } },
          ]);
        case base + "/issues/1/comments":
          return Response.json([
            reply(1, "OWNER", "01"),
            reply(2, "CONTRIBUTOR", "02"),
            reply(3, "MEMBER", "05"),
          ]);
        case base + "/pulls/1/reviews":
          return Response.json([
            {
              user: { id: 3 },
              author_association: "COLLABORATOR",
              submitted_at: recover ? null : "2024-10-03T00:00:00Z",
            },
          ]);
        case base + "/issues/2/comments":
          return recover
            ? Response.json([reply(2, "CONTRIBUTOR", "02")])
            : new Response("", { status: 502 });
      }
    });
    const conversations = async () =>
      (
        await requestPool().query(
          `SELECT number,kind,response_at FROM conversations
      WHERE repo_id=$1 ORDER BY number`,
          [repo],
        )
      ).rows;
    const first = {
      number: 1,
      kind: "pull_request",
      response_at: new Date("2024-10-03T00:00:00Z"),
    };
    expect(await syncOne(repo)).toBe("retry");
    expect(await checkpoint()).toMatchObject({
      issues_page: null,
      synced_at: null,
    });
    expect(await conversations()).toEqual([first]);

    recover = true;
    await makeDue();
    expect(await syncOne(repo)).toBe("synced");
    expect(await conversations()).toEqual([
      first,
      { number: 2, kind: "issues", response_at: null },
    ]);
  });

  it("keeps release data until a retry succeeds", async () => {
    const asset = (id: number, count: number) => ({
      id,
      name: `asset-${id}`,
      download_count: count,
    });
    let assets = [asset(1, 10), asset(2, 20)];
    respond((url) =>
      url.pathname.endsWith("/releases")
        ? Response.json([{ assets }])
        : undefined,
    );
    const downloads = async () =>
      (
        await requestPool().query(
          `SELECT asset_id,downloads FROM release_downloads
      WHERE repo_id=$1 AND day=(now() AT TIME ZONE 'UTC')::date ORDER BY asset_id`,
          [repo],
        )
      ).rows;
    expect(await syncOne(repo)).toBe("synced");
    const original = [
      { asset_id: "1", downloads: "10" },
      { asset_id: "2", downloads: "20" },
    ];
    expect(await downloads()).toEqual(original);
    assets = [asset(1, 30), asset(1, 30)];
    await makeDue();
    expect(await syncOne(repo)).toBe("retry");
    expect(await downloads()).toEqual(original);
    assets = [asset(1, 31)];
    await makeDue();
    expect(await syncOne(repo)).toBe("synced");
    expect(await downloads()).toEqual([{ asset_id: "1", downloads: "31" }]);
  });

  it("serializes concurrent syncs", async () => {
    const writer = await requestPool().connect();
    let first: ReturnType<typeof syncOne> | undefined;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    respond((url) => {
      if (url.pathname === base + "/traffic/views") markStarted();
    });
    try {
      await writer.query("BEGIN");
      await writer.query("LOCK TABLE traffic IN SHARE MODE");
      first = syncOne(repo);
      try {
        await Promise.race([
          started,
          first.then((result) => {
            throw new Error(`First worker exited: ${result}`);
          }),
        ]);
        expect(await syncOne(repo)).toBe("busy");
        expect(
          upstream.mock.calls.filter(
            ([url]) => url.pathname === base + "/traffic/views",
          ),
        ).toHaveLength(1);
      } finally {
        await writer.query("ROLLBACK");
      }
      expect(await first).toBe("synced");
      expect(await syncOne(repo)).toBe("queued");
    } finally {
      writer.release();
      await first;
    }
  });

  it("caps sync backoff at six hours", async () => {
    await requestPool().query(
      "UPDATE repositories SET failures=20 WHERE id=$1",
      [repo],
    );
    upstream.mockReturnValueOnce(new Response(null, { status: 503 }));
    const start = Date.now();
    expect(await syncOne(repo)).toBe("retry");
    const {
      rows: [row],
    } = await requestPool().query(
      "SELECT next_sync,failures FROM repositories WHERE id=$1",
      [repo],
    );
    expect(row.failures).toBe(21);
    expect(row.next_sync.getTime()).toBeGreaterThanOrEqual(start + 21_600_000);
    expect(row.next_sync.getTime()).toBeLessThanOrEqual(
      Date.now() + 21_600_000,
    );
    expect(await syncOne(repo)).toBe("queued");
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("syncs other metrics when stargazers are restricted", async () => {
    respond((url) =>
      url.pathname.endsWith("/stargazers")
        ? new Response(null, { status: 403 })
        : undefined,
    );
    expect(await syncOne(repo)).toBe("synced");
    expect(await checkpoint()).toMatchObject({ star_page: null, failures: 0 });
    expect(
      (
        await requestPool().query("SELECT 1 FROM traffic WHERE repo_id=$1", [
          repo,
        ])
      ).rowCount,
    ).toBe(28);
    expect(
      (
        await requestPool().query(
          "SELECT 1 FROM conversations WHERE repo_id=$1",
          [repo],
        )
      ).rowCount,
    ).toBe(2);
  });

  it("applies throttling per installation across owners", async () => {
    const same = await seedRepo(
      accountId + 1,
      171,
      installation,
      "fixture/same",
    );
    const other = await seedRepo(
      accountId,
      172,
      installation + 1,
      "fixture/other",
    );
    try {
      upstream.mockReturnValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "120" } }),
      );
      const start = Date.now();
      expect(await syncOne(repo)).toBe("retry");
      const rows = (
        await requestPool().query(
          "SELECT id,next_sync,failures FROM repositories WHERE id=ANY($1)",
          [[repo, same, other]],
        )
      ).rows;
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(repo).next_sync.getTime()).toBeGreaterThanOrEqual(
        start + 120_000,
      );
      expect(byId.get(same)).toMatchObject({
        next_sync: byId.get(repo).next_sync,
        failures: 0,
      });
      expect(byId.get(other).next_sync.getTime()).toBeLessThan(start + 60_000);
      const calls = upstream.mock.calls.length;
      expect(await syncOne(same)).toBe("queued");
      expect(upstream.mock.calls).toHaveLength(calls);
    } finally {
      await requestPool().query("DELETE FROM accounts WHERE id=$1", [
        accountId + 1,
      ]);
    }
  });
});

it("checks admin rights and pagination origin", async () => {
  const path = "/user/installations/170/repositories";
  const entry = (id: number, admin: boolean) => ({
    id,
    full_name: `fixture/repo-${id}`,
    permissions: { admin },
    created_at: oldDay,
  });
  upstream
    .mockReturnValueOnce(
      Response.json(
        { repositories: [entry(1, false)] },
        {
          headers: {
            link: `<https://api.github.com${path}?page=2>; rel="next"`,
          },
        },
      ),
    )
    .mockReturnValueOnce(
      Response.json({ repositories: [entry(2, true), entry(3, false)] }),
    );
  await expect(verifyInstallation("fixture", "170")).resolves.toEqual([
    entry(2, true),
  ]);
  expect(upstream.mock.calls.map(([url]) => url.pathname + url.search)).toEqual(
    [path + "?per_page=100", path + "?page=2"],
  );

  upstream.mockClear();
  upstream.mockReturnValueOnce(
    Response.json(
      { repositories: [entry(2, true)] },
      {
        headers: { link: '<https://example.test/next>; rel="next"' },
      },
    ),
  );
  await expect(verifyInstallation("fixture", "170")).rejects.toThrow(
    "Invalid GitHub pagination origin",
  );
  expect(upstream).toHaveBeenCalledTimes(1);
});

describe("GitHub response classification", () => {
  it.each([
    [403, {}, "Repository access denied", null],
    [403, {}, "You have exceeded a secondary rate limit", 60_000],
    [429, { "retry-after": "-5" }, "", 60_000],
    [429, { "retry-after": "invalid" }, "", 60_000],
  ] as const)(
    "classifies HTTP %s with headers %j and message %j",
    async (status, headers, message, delay) => {
      vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
      try {
        upstream.mockReturnValueOnce(
          Response.json({ message }, { status, headers }),
        );
        await expect(
          github("/test", z.unknown(), "fixture"),
        ).rejects.toMatchObject({
          status,
          retryAt: delay === null ? null : new Date(Date.now() + delay),
        } satisfies Pick<GitHubError, "status" | "retryAt">);
      } finally {
        vi.restoreAllMocks();
      }
    },
  );

  it("honors an HTTP-date Retry-After", async () => {
    const retry = new Date(Math.ceil(Date.now() / 1000) * 1000 + 180_000);
    upstream.mockReturnValueOnce(
      new Response(null, {
        status: 429,
        headers: { "retry-after": retry.toUTCString() },
      }),
    );
    await expect(github("/test", z.unknown(), "fixture")).rejects.toMatchObject(
      { retryAt: retry },
    );
  });
});
