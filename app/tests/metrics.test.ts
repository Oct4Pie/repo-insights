import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { requestPool } from "../src/lib/db";
import { csv, dashboard, range } from "../src/lib/metrics";
import { seedRepo } from "./support/database";

const owner = 950008;
const dates = (start: string, end: string) =>
  range(new URLSearchParams({ start, end }));

afterAll(async () => {
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [owner]);
  await requestPool().end();
});

it("sets an equal prior period across calendar boundaries", () => {
  const day = 86_400_000;
  for (let year = 1996; year <= 2104; year++) {
    for (const [month, date] of [
      [0, 1],
      [2, 1],
      [11, 31],
    ]) {
      const midnight = Date.UTC(year, month, date);
      for (const length of [1, 2, 28, 365, 366, 731]) {
        const iso = (timestamp: number) =>
          new Date(timestamp).toISOString().slice(0, 10);
        const start = iso(midnight);
        const end = iso(midnight + (length - 1) * day);
        expect(dates(start, end)).toEqual({
          start,
          end,
          previous: iso(midnight - length * day),
        });
      }
    }
  }
});

it.each([
  ["0001-01-01", "0001-01-01"],
  ["2023-02-29", "2023-03-01"],
  ["2024-03-02", "2024-03-01"],
  ["2024-01-01", "2026-01-02"],
  ["2024-01-01T00:00:00Z", "2024-01-02"],
])("rejects invalid or out-of-bounds dates %s through %s", (start, end) => {
  expect(() => dates(start, end)).toThrow();
});

it("compares UTC periods and preserves missing values", async () => {
  const first = await seedRepo(owner, 621, 620, "fixture/first");
  const second = await seedRepo(owner, 622, 620, "fixture/second");
  const excluded = await seedRepo(owner, 623, 620, "fixture/unavailable");
  await requestPool().query(
    "UPDATE repositories SET available=false WHERE id=$1",
    [excluded],
  );
  await requestPool().query(
    `INSERT INTO traffic VALUES
    ($1,'2024-02-27','views',900,1),($1,'2024-02-28','views',11,1),
    ($1,'2024-02-29','clones',4,1),($1,'2024-03-01','views',0,0),
    ($2,'2024-03-01','views',5,1),($1,'2024-03-02','clones',2,1),
    ($2,'2024-03-03','views',999,1),($3,'2024-03-01','views',999,1)`,
    [first, second, excluded],
  );
  await requestPool().query(
    `INSERT INTO star_acquisitions VALUES
    ($1,'2024-02-29T23:59:59Z',1),($1,'2024-02-29T19:00:00-05:00',2),
    ($2,'2024-03-02T23:59:59Z',3),($2,'2024-03-03T00:00:00Z',4),
    ($3,'2024-03-01T12:00:00Z',5)`,
    [first, second, excluded],
  );

  const period = dates("2024-03-01", "2024-03-02");
  const combined = await dashboard({ accountId: owner }, period);
  expect(combined).toMatchObject({
    names: ["fixture/first", "fixture/second"],
    previous: { views: 11, clones: 4, stars: 1 },
    current: { views: 5, clones: 2, stars: 2 },
    daily: [
      { day: "2024-03-01", views: 5, clones: null, stars: 1 },
      { day: "2024-03-02", views: null, clones: 2, stars: 1 },
    ],
  });
  const one = await dashboard({ accountId: owner, repoId: first }, period);
  expect(csv(one!.daily)).toBe(
    "day,views,clones,stars\r\n2024-03-01,0,,1\r\n2024-03-02,,2,0\r\n",
  );
  expect(
    await dashboard({ accountId: owner, repoId: excluded }, period),
  ).toBeNull();
});

it("matches cohorts using observed hours and known age", async () => {
  const repoId = await seedRepo(owner, 624, 620, "fixture/cohort");
  const publicId = randomUUID();
  await requestPool().query(
    "UPDATE repositories SET public_id=$2 WHERE id=$1",
    [repoId, publicId],
  );
  const months = ["2024-08-01", "2024-09-01"];
  try {
    await requestPool().query(`INSERT INTO benchmarks VALUES
      ('2024-08-01','unknown','under_10',9,1,ARRAY['2024-08-31T23:00:00Z'::timestamptz]),
      ('2024-09-01','under_1y','10_to_99',12,3,ARRAY['2024-09-01T00:00:00Z'::timestamptz,'2024-09-01T02:00:00Z']),
      ('2024-09-01','unknown','10_to_99',99,2,ARRAY['2024-09-01T00:00:00Z'::timestamptz,'2024-09-01T02:00:00Z'])`);
    await requestPool().query(
      `INSERT INTO star_acquisitions
      SELECT $1,'2024-08-31T23:00:00Z',i FROM generate_series(1,10) i`,
      [repoId],
    );
    await requestPool().query(
      `INSERT INTO star_acquisitions VALUES
      ($1,'2024-09-01T00:00:00Z',20),($1,'2024-09-01T01:00:00Z',21),
      ($1,'2024-09-01T02:59:59Z',22),($1,'2024-09-01T03:00:00Z',23)`,
      [repoId],
    );
    const period = dates("2024-09-01", "2024-09-30");
    const expected = {
      month: "2024-09-01",
      age_band: "under_1y",
      popularity: "10_to_99",
      sample_size: 12,
      median_stars: 3,
      repo_stars: 2,
      observed_hours: 2,
    };
    expect(
      (await dashboard({ accountId: owner, repoId }, period))?.benchmark,
    ).toEqual(expected);
    expect((await dashboard({ publicId }, period))?.benchmark).toBeNull();
    await requestPool().query(
      "DELETE FROM benchmarks WHERE month='2024-09-01' AND age_band='under_1y'",
    );
    expect(
      (await dashboard({ accountId: owner, repoId }, period))?.benchmark,
    ).toEqual({
      ...expected,
      age_band: "unknown",
      sample_size: 99,
      median_stars: 2,
    });
  } finally {
    await requestPool().query(
      "DELETE FROM benchmarks WHERE month=ANY($1::date[])",
      [months],
    );
  }
});

it("sums traffic above the Postgres integer limit", async () => {
  const first = await seedRepo(owner, 625, 620, "fixture/large-first");
  const second = await seedRepo(owner, 626, 620, "fixture/large-second");
  await requestPool().query(
    `INSERT INTO traffic VALUES
    ($1,'2026-01-01','views',2147483647,1),($2,'2026-01-01','views',1,1)`,
    [first, second],
  );
  const combined = await dashboard(
    { accountId: owner },
    dates("2026-01-01", "2026-01-01"),
  );
  expect(combined?.daily[0].views).toBe(2147483648);
  expect(combined?.current.views).toBe(2147483648);
});
