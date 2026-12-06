import { parseJson, readBody } from "../../../lib/request-body";
import { z } from "zod";
import { publicQuery } from "../../../lib/public-graphql";

export async function POST(request: Request) {
  const raw = await readBody(request, 8192);
  if (!raw.bytes) return new Response(null, { status: raw.status });
  const body = z
    .object({
      query: z.string().max(4000),
      variables: z.record(z.string(), z.unknown()).optional(),
    })
    .safeParse(parseJson(raw.bytes));
  if (!body.success) return new Response(null, { status: 400 });
  return Response.json(
    await publicQuery(body.data.query, body.data.variables),
    { headers: { "cache-control": "no-store" } },
  );
}
