import { parseJson, readBody } from "../../../lib/request-body";
import { ZodError } from "zod";
import { demo, required } from "../../../lib/github";
import { recordDelivery, validSignature } from "../../../lib/webhooks";

export async function POST(request: Request) {
  const id = request.headers.get("x-github-delivery");
  const kind = request.headers.get("x-github-event");
  if (!id || id.length > 128 || !kind || kind.length > 64)
    return new Response(null, { status: 400 });
  const raw = await readBody(request, 25 * 1024 * 1024);
  if (!raw.bytes) return new Response(null, { status: raw.status });
  const secret = demo()
    ? "fixture-webhook-secret"
    : required("GITHUB_WEBHOOK_SECRET");
  if (
    !validSignature(
      raw.bytes,
      request.headers.get("x-hub-signature-256"),
      secret,
    )
  )
    return new Response(null, { status: 401 });
  try {
    return Response.json({
      result: await recordDelivery(id, kind, parseJson(raw.bytes)),
    });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof ZodError)
      return new Response(null, { status: 400 });
    throw error;
  }
}
