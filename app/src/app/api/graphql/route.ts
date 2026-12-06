import { z } from 'zod';
import { publicQuery } from '../../../lib/public-graphql';

export async function POST(request: Request) {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 8192) return new Response(null, { status: 413 });
  const text = await request.text();
  if (text.length > 8192) return new Response(null, { status: 413 });
  const value = await new Response(text).json().catch(() => null);
  const body = z.object({query: z.string().max(4000), variables: z.record(z.string(), z.unknown()).optional()}).safeParse(value);
  if (!body.success) return new Response(null, {status: 400});
  return Response.json(await publicQuery(body.data.query, body.data.variables), {headers: {'cache-control': 'no-store'}});
}
