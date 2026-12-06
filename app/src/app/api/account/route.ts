import { cookies } from 'next/headers';
import { z } from 'zod';
import { account, sameOrigin } from '../../../lib/auth';
import { pool } from '../../../lib/db';

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const parsed = z.object({ email: z.email().max(254).nullable() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await pool.query('UPDATE accounts SET email=$2 WHERE id=$1', [user.id, parsed.data.email]);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  await pool.query('DELETE FROM accounts WHERE id=$1', [user.id]);
  (await cookies()).delete('insights_session');
  return new Response(null, { status: 204 });
}
