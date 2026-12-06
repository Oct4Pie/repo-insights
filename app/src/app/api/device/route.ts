import { z } from 'zod';
import { account } from '../../../lib/auth';
import { pool } from '../../../lib/db';

export async function PUT(request: Request) {
  if (!request.headers.get('authorization')?.startsWith('Bearer ')) return new Response(null, { status: 401 });
  const user = await account('mobile');
  if (!user) return new Response(null, { status: 401 });
  const parsed = z.object({token: z.string().min(16).max(4096)}).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  await pool.query('INSERT INTO devices VALUES ($1,$2) ON CONFLICT (token) DO UPDATE SET account_id=excluded.account_id', [parsed.data.token, user.id]);
  return new Response(null, { status: 204 });
}
