import { ZodError } from "zod";
import { dashboard, range, uuid } from "../../../../lib/metrics";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const id = uuid.safeParse((await context.params).id);
  if (!id.success) return new Response(null, { status: 404 });
  try {
    const data = await dashboard(
      { publicId: id.data },
      range(new URL(request.url).searchParams),
    );
    return data
      ? Response.json(data, { headers: { "cache-control": "no-store" } })
      : new Response(null, { status: 404 });
  } catch (error) {
    if (error instanceof ZodError || error instanceof RangeError)
      return new Response(null, { status: 400 });
    throw error;
  }
}
