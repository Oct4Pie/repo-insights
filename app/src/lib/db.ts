import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';

const globalDb = globalThis as typeof globalThis & { repoInsightsPool?: Pool };
export const pool = globalDb.repoInsightsPool ?? new Pool({
  connectionString: process.env.DATABASE_URL ?? (process.env.NODE_ENV === 'production'
    ? undefined
    : 'postgres://postgres:local-insights@127.0.0.1:55432/insights'),
  max: Number(process.env.DB_POOL_SIZE ?? 10),
  connectionTimeoutMillis: 10_000,
  statement_timeout: 15_000,
});
if (process.env.NODE_ENV !== 'production') globalDb.repoInsightsPool = pool;
export const db = drizzle(pool);

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    return await transactionOn(client, work);
  } finally {
    client.release();
  }
}

export async function transactionOn<T>(client: PoolClient, work: (client: PoolClient) => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
