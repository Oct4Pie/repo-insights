import { ZodError } from "zod";
import { account } from "../../../lib/auth";
import { csv, dashboard, range, reposFor, uuid } from "../../../lib/metrics";
export async function GET(request: Request) {
  const user = await account("either");
  if (!user) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  try {
    const id = params.get("repo");
    const data = await dashboard(
      { accountId: user.id, repoId: id ? uuid.parse(id) : undefined },
      range(params),
    );
    if (!data) return new Response(null, { status: 404 });
    return params.get("format") === "csv"
      ? new Response(csv(data.daily), {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="repo-insights.csv"',
            "cache-control": "private, no-store",
          },
        })
      : Response.json(
          {
            ...data,
            repositories: (await reposFor(user.id)).map(
              ({ id, full_name }) => ({ id, name: full_name }),
            ),
          },
          { headers: { "cache-control": "private, no-store" } },
        );
  } catch (error) {
    if (error instanceof ZodError || error instanceof RangeError)
      return Response.json(
        { error: "Invalid repository or date range" },
        { status: 400 },
      );
    throw error;
  }
}
