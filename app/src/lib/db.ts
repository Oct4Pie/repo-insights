import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';

const localUrl = 'postgres://postgres:local-insights@127.0.0.1:55432/insights';
const globalDb = globalThis as typeof globalThis & { repoInsightsPool?: Pool; repoInsightsDirectPool?: Pool };

function createPool(connectionString: string | undefined, max: number) {
  return new Pool({ connectionString, max, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
}

// Request traffic. On Neon this is the pooled (-pooler) URL, which runs PgBouncer in transaction mode.
export const pool = globalDb.repoInsightsPool
  ?? createPool(process.env.DATABASE_URL ?? (process.env.NODE_ENV === 'production' ? undefined : localUrl),
    Number(process.env.DB_POOL_SIZE ?? 10));

// Session-level work: advisory locks held across statements, and migrations. A transaction-mode
// pooler can move each statement to a different backend, so this must be a direct connection.
// Without DATABASE_URL_UNPOOLED (plain Postgres, Docker), the request pool is already direct.
export const directPool = process.env.DATABASE_URL_UNPOOLED
  ? globalDb.repoInsightsDirectPool ?? createPool(process.env.DATABASE_URL_UNPOOLED, Number(process.env.DB_DIRECT_POOL_SIZE ?? 5))
  : pool;

if (process.env.NODE_ENV !== 'production') {
  globalDb.repoInsightsPool = pool;
  if (directPool !== pool) globalDb.repoInsightsDirectPool = directPool;
}
export const db = drizzle(pool);

export async function endPools() {
  await Promise.all([...new Set([pool, directPool])].map((each) => each.end()));
}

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
