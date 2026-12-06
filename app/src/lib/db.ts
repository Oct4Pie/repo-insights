import { AsyncLocalStorage } from "node:async_hooks";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";

const localUrl = "postgres://postgres:local-insights@127.0.0.1:55432/insights";
type Pools = {
  request: Pool;
  direct: Pool;
  db: NodePgDatabase;
};
export type DatabaseBindings = {
  HYPERDRIVE: { connectionString: string };
  DATABASE_URL_UNPOOLED?: string;
};
const globalDb = globalThis as typeof globalThis & {
  repoInsightsPools?: Pools;
};
const scheduled = new AsyncLocalStorage<Pools>();
const requestPools = new WeakMap<object, Pools>();
const draining = new WeakSet<Pool>();

function createPool(
  connectionString: string | undefined,
  max: number,
  worker = false,
  maxUses?: number,
) {
  const options = worker
    ? { idleTimeoutMillis: 500, maxUses }
    : { statement_timeout: 15_000 };
  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 10_000,
    ...options,
  });
  // In Workers the socket can close while pg is finishing an already-released one-use client.
  const released = new WeakSet<object>();
  if (maxUses === 1) pool.on("release", (_, client) => released.add(client));
  pool.on("error", (_, client) => {
    if (!released.has(client) && !draining.has(pool))
      console.error("An idle Postgres client disconnected");
  });
  return pool;
}

function createNodePools() {
  const request = createPool(
    process.env.DATABASE_URL ??
      (process.env.NODE_ENV === "production" ? undefined : localUrl),
    Number(process.env.DB_POOL_SIZE ?? 10),
  );
  const direct = process.env.DATABASE_URL_UNPOOLED
    ? createPool(
        process.env.DATABASE_URL_UNPOOLED,
        Number(process.env.DB_DIRECT_POOL_SIZE ?? 5),
      )
    : request;
  return { request, direct, db: drizzle(request) };
}
const nodePools = globalDb.repoInsightsPools ?? createNodePools();
if (process.env.NODE_ENV !== "production")
  globalDb.repoInsightsPools = nodePools;

function workerPools(env: DatabaseBindings, requestScoped = false): Pools {
  // Worker HTTP sockets belong to the originating request. Release each at the end of its query or transaction.
  const request = createPool(
    env.HYPERDRIVE.connectionString,
    4,
    true,
    requestScoped ? 1 : undefined,
  );
  // Session advisory locks need a dedicated backend, even when Hyperdrive serves normal queries.
  const direct = env.DATABASE_URL_UNPOOLED
    ? createPool(env.DATABASE_URL_UNPOOLED, 2, true)
    : request;
  return { request, direct, db: drizzle(request) };
}

function activePools() {
  const active = scheduled.getStore();
  if (active) return active;
  let context;
  try {
    context = getCloudflareContext();
  } catch {
    return nodePools;
  }
  const env = context.env as unknown as DatabaseBindings;
  if (!env.HYPERDRIVE) throw new Error("Missing HYPERDRIVE binding");
  let pools = requestPools.get(context.ctx);
  if (!pools) {
    pools = workerPools(env, true);
    requestPools.set(context.ctx, pools);
  }
  return pools;
}

export function requestPool() {
  return activePools().request;
}

export function directPool() {
  return activePools().direct;
}

export function database() {
  return activePools().db;
}

async function close(pools: Pools) {
  await Promise.all(
    [...new Set([pools.request, pools.direct])].map((connection) => {
      draining.add(connection);
      return connection.end();
    }),
  );
}

export function endPools() {
  return close(nodePools);
}

export async function withWorkerDatabase<T>(
  env: DatabaseBindings,
  callback: () => Promise<T>,
) {
  if (!env.DATABASE_URL_UNPOOLED)
    throw new Error("Scheduled jobs require DATABASE_URL_UNPOOLED");
  const pools = workerPools(env);
  try {
    return await scheduled.run(pools, callback);
  } finally {
    await close(pools);
  }
}

export async function transaction<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await requestPool().connect();
  try {
    return await transactionOn(client, work);
  } finally {
    client.release();
  }
}

export async function transactionOn<T>(
  client: PoolClient,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
