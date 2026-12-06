import { readdir, readFile } from "node:fs/promises";
import { directPool, endPools, transactionOn } from "../src/lib/db";

// DDL and the advisory lock run on a direct connection, never through a transaction-mode pooler.
const client = await directPool().connect();
try {
  await transactionOn(client, async () => {
    await client.query("SELECT pg_advisory_xact_lock(921307)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)",
    );
    for (const name of (await readdir("migrations"))
      .filter((file) => file.endsWith(".sql"))
      .sort()) {
      const applied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name=$1",
        [name],
      );
      if (applied.rowCount) continue;
      await client.query(await readFile(`migrations/${name}`, "utf8"));
      await client.query("INSERT INTO schema_migrations VALUES ($1)", [name]);
    }
  });
} finally {
  client.release();
  await endPools();
}
