import { parseJson, readBody } from "../../../lib/request-body";
import { cookies } from "next/headers";
import { z } from "zod";
import { account, sameOrigin } from "../../../lib/auth";
import { requestPool } from "../../../lib/db";

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const raw = await readBody(request, 1024);
  if (!raw.bytes) return new Response(null, { status: raw.status });
  const parsed = z
    .object({ email: z.email().max(254).nullable() })
    .safeParse(parseJson(raw.bytes));
  if (!parsed.success) return new Response(null, { status: 400 });
  await requestPool().query("UPDATE accounts SET email=$2 WHERE id=$1", [
    user.id,
    parsed.data.email,
  ]);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  await requestPool().query("DELETE FROM accounts WHERE id=$1", [user.id]);
  (await cookies()).delete("insights_session");
  return new Response(null, { status: 204 });
}
