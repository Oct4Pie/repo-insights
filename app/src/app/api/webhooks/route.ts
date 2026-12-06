import { ZodError } from 'zod';
import { demo, required } from '../../../lib/github';
import { recordDelivery, validSignature } from '../../../lib/webhooks';

export async function POST(request: Request) {
  const id = request.headers.get('x-github-delivery');
  const kind = request.headers.get('x-github-event');
  if (!id || id.length > 128 || !kind || kind.length > 64) return new Response(null, { status: 400 });
  const raw = new Uint8Array(await request.arrayBuffer());
  const secret = demo() ? 'fixture-webhook-secret' : required('GITHUB_WEBHOOK_SECRET');
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'), secret)) return new Response(null, { status: 401 });
  try {
    return Response.json({ result: await recordDelivery(id, kind, JSON.parse(Buffer.from(raw).toString('utf8'))) });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof ZodError) return new Response(null, { status: 400 });
    throw error;
  }
}
