import { account, hash, randomToken, sameOrigin } from "../../../lib/auth";
import { database } from "../../../lib/db";
import { sessions } from "../../../lib/schema";

export async function POST(request: Request) {
  if (!sameOrigin(request) || request.headers.has("authorization"))
    return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const token = randomToken();
  await database()
    .insert(sessions)
    .values({
      kind: "mobile",
      tokenHash: hash(token),
      accountId: user.id,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
  return Response.json({ token }, { headers: { "cache-control": "no-store" } });
}
