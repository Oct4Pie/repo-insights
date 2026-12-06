import { setTimeout } from "node:timers/promises";
import { account } from "../../../lib/auth";
import { requestPool } from "../../../lib/db";
import { uuid } from "../../../lib/metrics";

export async function GET(request: Request) {
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const repo = new URL(request.url).searchParams.get("repo");
  if (repo) {
    if (!uuid.safeParse(repo).success)
      return new Response(null, { status: 400 });
    const found = await requestPool().query(
      "SELECT 1 FROM repositories WHERE id=$1 AND account_id=$2 AND available",
      [repo, user.id],
    );
    if (!found.rowCount) return new Response(null, { status: 404 });
  }
  const supplied = request.headers.get("last-event-id");
  let cursor = supplied && /^\d{1,18}$/.test(supplied) ? supplied : null;
  const encoder = new TextEncoder();
  const cancel = new AbortController();
  const signal = AbortSignal.any([request.signal, cancel.signal]);
  const scoped = `FROM activity a JOIN repositories r ON r.id=a.repo_id
    WHERE r.account_id=$1 AND r.available AND ($2::uuid IS NULL OR r.id=$2)`;
  const stream = new ReadableStream({
    async start(controller) {
      try {
        controller.enqueue(encoder.encode("retry: 2500\n\n"));
        const expiry = Date.now() + 25_000;
        while (!signal.aborted && Date.now() < expiry) {
          const { rows } = await requestPool().query<{ id: string }>(
            `SELECT a.id,a.kind,a.action,a.occurred_at,r.full_name ${scoped}
              AND ($3::bigint IS NULL OR a.id>$3) ORDER BY
              CASE WHEN $3::bigint IS NULL THEN a.id END DESC, a.id ASC LIMIT 25`,
            [user.id, repo, cursor],
          );
          if (cursor === null) rows.reverse();
          for (const row of rows) {
            controller.enqueue(
              encoder.encode(`id: ${row.id}\ndata: ${JSON.stringify(row)}\n\n`),
            );
            cursor = row.id;
          }
          if (!rows.length)
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          await setTimeout(2000, undefined, { signal });
        }
      } catch (error) {
        if (!signal.aborted) controller.error(error);
        return;
      } finally {
        if (!signal.aborted) {
          try {
            controller.close();
          } catch {
            /* The controller may already be errored. */
          }
        }
      }
    },
    cancel() {
      cancel.abort();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
