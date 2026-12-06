import { readdir, readFile } from 'node:fs/promises';
import { pool, transaction } from '../src/lib/db';

try {
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(921307)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    for (const name of (await readdir('migrations')).filter((file) => file.endsWith('.sql')).sort()) {
      const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name]);
      if (applied.rowCount) continue;
      await client.query(await readFile(`migrations/${name}`, 'utf8'));
      await client.query('INSERT INTO schema_migrations VALUES ($1)', [name]);
    }
  });
} finally {
  await pool.end();
}
