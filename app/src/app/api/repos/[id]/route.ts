import { parseJson, readBody } from "../../../../lib/request-body";
import { z } from "zod";
import { account, sameOrigin } from "../../../../lib/auth";
import { requestPool } from "../../../../lib/db";
import { changeVerification } from "../../../../lib/verified-stars";
import { uuid } from "../../../../lib/metrics";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const id = uuid.safeParse((await context.params).id);
  const raw = await readBody(request, 1024);
  if (!raw.bytes) return new Response(null, { status: raw.status });
  const body = z
    .discriminatedUnion("action", [
      z.object({ action: z.literal("share"), enabled: z.boolean() }),
      z.object({ action: z.literal("sync") }),
      z.object({ action: z.literal("verification"), enabled: z.boolean() }),
    ])
    .safeParse(parseJson(raw.bytes));
  if (!id.success || !body.success) return new Response(null, { status: 400 });
  const operation = body.data;
  if (operation.action === "verification") {
    const state = await changeVerification(id.data, user.id, operation.enabled);
    return state ? Response.json(state) : new Response(null, { status: 404 });
  }
  const result =
    operation.action === "share"
      ? await requestPool().query(
          `UPDATE repositories SET public_id=CASE WHEN $3 THEN coalesce(public_id,gen_random_uuid()) ELSE NULL END
      WHERE id=$1 AND account_id=$2 AND available RETURNING public_id`,
          [id.data, user.id, operation.enabled],
        )
      : await requestPool().query(
          `UPDATE repositories SET next_sync=CASE WHEN sync_error IS NULL THEN now() ELSE next_sync END
      WHERE id=$1 AND account_id=$2 AND available RETURNING next_sync`,
          [id.data, user.id],
        );
  if (!result.rowCount) return new Response(null, { status: 404 });
  return Response.json(result.rows[0]);
}
