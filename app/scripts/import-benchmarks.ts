import { readFile } from "node:fs/promises";
import { z } from "zod";
import { endPools, transaction } from "../src/lib/db";

const schema = z.array(
  z.object({
    month: z.iso.date(),
    age_band: z.enum(["unknown", "under_1y", "1_to_3y", "over_3y"]),
    popularity: z.enum(["under_10", "10_to_99", "100_plus"]),
    observed_hours: z.array(z.iso.datetime()).min(1).max(744),
    sample_size: z.number().int().positive(),
    median_stars: z.number().nonnegative(),
  }),
);
try {
  const rows = schema.parse(
    JSON.parse(
      await readFile(
        process.argv[2] ?? "../pipeline/data/benchmarks.json",
        "utf8",
      ),
    ),
  );
  if (!rows.length) throw new Error("The benchmark export is empty");
  await transaction(async (client) => {
    await client.query("TRUNCATE benchmarks");
    await client.query(
      "INSERT INTO benchmarks SELECT * FROM jsonb_populate_recordset(NULL::benchmarks,$1)",
      [JSON.stringify(rows)],
    );
  });
  console.log(`Imported ${rows.length} cohorts`);
} finally {
  await endPools();
}
