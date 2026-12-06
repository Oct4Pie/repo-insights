import { performance } from "node:perf_hooks";
import { endPools, requestPool, transaction } from "../src/lib/db";
import { dashboard, range } from "../src/lib/metrics";

const owner = -509001;
const count = 50;
const days = 730;
const samples = 40;
const params = new URLSearchParams({ start: "2024-01-01", end: "2025-12-30" });

try {
  await transaction(async (tx) => {
    await tx.query("DELETE FROM accounts WHERE id=$1", [owner]);
    await tx.query("INSERT INTO accounts VALUES ($1,'benchmark',null)", [
      owner,
    ]);
    await tx.query(
      `INSERT INTO repositories(account_id,github_id,installation_id,full_name,created_on)
      SELECT $1,i,-13,'benchmark/repo-'||i,date '2020-01-01' FROM generate_series(1,$2) i`,
      [owner, count],
    );
    await tx.query(
      `INSERT INTO traffic
      SELECT r.id,date '2024-01-01'+i,k.kind,100+(i+r.github_id)%500,70+(i+r.github_id)%200
      FROM repositories r CROSS JOIN generate_series(0,$2::int-1) i
      CROSS JOIN (VALUES ('views'),('clones')) k(kind) WHERE account_id=$1`,
      [owner, days],
    );
    await tx.query(
      `INSERT INTO star_acquisitions
      SELECT r.id,date '2024-01-01'+i,i FROM repositories r
      CROSS JOIN generate_series(0,$2::int-1) i WHERE account_id=$1`,
      [owner, days],
    );
    await tx.query(
      `INSERT INTO conversations
      SELECT r.id,CASE WHEN i%2=0 THEN 'issues' ELSE 'pull_request' END,i,date '2024-01-01'+i,
        date '2024-01-01'+i+interval '2 hours'
      FROM repositories r CROSS JOIN generate_series(0,$2::int-1,7) i WHERE account_id=$1`,
      [owner, days],
    );
    await tx.query(
      `INSERT INTO rankings
      SELECT r.id,date '2024-01-01'+i,k.kind,'[{"count":10,"path":"/example","uniques":5}]'::jsonb
      FROM repositories r CROSS JOIN generate_series(0,$2::int-1) i
      CROSS JOIN (VALUES ('paths'),('referrers')) k(kind) WHERE account_id=$1`,
      [owner, days],
    );
    await tx.query(
      `INSERT INTO release_downloads
      SELECT r.id,date '2024-01-01'+i,1,'demo.zip',i+500
      FROM repositories r CROSS JOIN generate_series(0,$2::int-1) i WHERE account_id=$1`,
      [owner, days],
    );
  });
  await requestPool().query("ANALYZE");
  const {
    rows: [repo],
  } = await requestPool().query(
    "SELECT id FROM repositories WHERE account_id=$1 ORDER BY github_id LIMIT 1",
    [owner],
  );
  const version = (await requestPool().query("SHOW server_version")).rows[0]
    .server_version;
  console.log(
    JSON.stringify({
      version,
      repositories: count,
      days,
      samples,
      trafficRows: count * days * 2,
      starRows: count * days,
      rankingRows: count * days * 2,
      releaseRows: count * days,
      conversationRows: count * Math.ceil(days / 7),
    }),
  );
  for (const [label, repoId] of [
    ["all", undefined],
    ["one", repo.id],
  ]) {
    for (let i = 0; i < 5; i++)
      await dashboard({ accountId: owner, repoId }, range(params));
    const values = [];
    for (let i = 0; i < samples; i++) {
      const start = performance.now();
      const data = await dashboard({ accountId: owner, repoId }, range(params));
      if (!data?.current.views) throw new Error("Benchmark returned no views");
      values.push(performance.now() - start);
    }
    values.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        label,
        medianMs: values[Math.ceil(samples * 0.5) - 1],
        p95Ms: values[Math.ceil(samples * 0.95) - 1],
        maxMs: values.at(-1),
      }),
    );
  }
} finally {
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [owner]);
  await endPools();
}
