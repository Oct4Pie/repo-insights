import { badgeViews, uuid } from "../../../../../lib/metrics";
export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  const id = uuid.safeParse((await context.params).id);
  if (!id.success) return new Response(null, { status: 404 });
  const views = await badgeViews(id.data);
  if (views === null) return new Response(null, { status: 404 });
  const count = views.toLocaleString("en-US");
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="24" role="img" aria-label="Views last 30 days: ${count}"><rect width="180" height="24" rx="4" fill="#182839"/><path fill="#075c4e" d="M112 0h64q4 0 4 4v16q0 4-4 4h-64z"/><g fill="#fff" font-family="system-ui,sans-serif" font-size="11" text-anchor="middle"><text x="56" y="16">Views last 30 days</text><text x="146" y="16">${count}</text></g></svg>`,
    {
      headers: {
        "content-type": "image/svg+xml",
        "cache-control": "public, max-age=0, s-maxage=60",
        "x-content-type-options": "nosniff",
      },
    },
  );
}
