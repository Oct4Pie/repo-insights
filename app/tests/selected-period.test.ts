import { afterAll, expect, it } from "vitest";
import { requestPool } from "../src/lib/db";
import { dashboard, range } from "../src/lib/metrics";
import { seedRepo } from "./support/database";

const owner = 950007;
afterAll(async () => {
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [owner]);
  await requestPool().end();
});

it("applies the date filter to secondary metrics", async () => {
  const repo = await seedRepo(owner, 610, 600, "fixture/dates");
  await requestPool().query(
    `INSERT INTO rankings VALUES
    ($1,'2024-10-01','paths','[{"path":"/prior","count":500,"uniques":200}]'),
    ($1,'2024-10-03','paths','[{"path":"/old","count":80,"uniques":20}]'),
    ($1,'2024-10-04','paths','[{"path":"/latest","count":30,"uniques":20}]'),
    ($1,'2024-10-05','paths','[{"path":"/future","count":1,"uniques":1}]'),
    ($1,'2024-10-02','referrers','[{"referrer":"prior-only","count":1,"uniques":1}]')`,
    [repo],
  );
  await requestPool().query(
    `INSERT INTO release_downloads VALUES
    ($1,'2024-10-02',2,'prior-only',900),
    ($1,'2024-10-03',1,'app.zip',45),
    ($1,'2024-10-04',1,'app.zip',70),
    ($1,'2024-10-05',1,'app.zip',999)`,
    [repo],
  );
  await requestPool().query(
    `INSERT INTO conversations VALUES
    ($1,'issues',1,'2024-10-02T23:59:59Z','2024-10-06T00:00:00Z'),
    ($1,'issues',2,'2024-10-03T00:00:00Z','2024-10-03T02:00:00Z'),
    ($1,'issues',3,'2024-10-04T23:59:59Z','2024-10-05T05:59:59Z'),
    ($1,'issues',4,'2024-10-04T00:00:00Z',NULL),
    ($1,'issues',5,'2024-10-05T00:00:00Z','2024-10-05T10:00:00Z'),
    ($1,'pull_request',1,'2024-10-04T00:00:00Z','2024-10-04T08:00:00Z')`,
    [repo],
  );

  const result = await dashboard(
    { accountId: owner, repoId: repo },
    range(new URLSearchParams("start=2024-10-03&end=2024-10-04")),
  );
  expect(result?.responses).toEqual(
    expect.arrayContaining([
      { kind: "issues", hours: 4, sample: 2 },
      { kind: "pull_request", hours: 8, sample: 1 },
    ]),
  );
  expect(result?.responses).toHaveLength(2);
  expect(result?.rankings).toEqual([
    {
      repo: "fixture/dates",
      day: "2024-10-04",
      kind: "paths",
      items: [{ path: "/latest", count: 30, uniques: 20 }],
    },
  ]);
  expect(result?.downloads).toEqual([
    {
      repo: "fixture/dates",
      day: "2024-10-04",
      name: "app.zip",
      downloads: 70,
    },
  ]);
});
