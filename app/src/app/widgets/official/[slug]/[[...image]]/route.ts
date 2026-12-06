import { z } from "zod";
import { publicGitHub } from "../../../../../lib/widget-cache";
import {
  repoName,
  widgetPath,
  type Widget,
} from "../../../../../lib/widget-options";

const equivalents = new Map<string, Widget>([
  ["compose-activity-trends", "activity"],
  ["compose-last-28-days-stats", "activity"],
  ["analyze-repo-activity-trends", "activity"],
  ["analyze-repo-recent-commits", "activity"],
  ["analyze-repo-recent-issues", "activity"],
  ["analyze-repo-recent-pull-requests", "activity"],
  ["analyze-repo-pushes-and-commits-per-month", "activity"],
  ["compose-recent-active-contributors", "contributors"],
  ["compose-recent-top-contributors", "contributors"],
  ["compose-contributors", "contributors"],
  ["analyze-repo-recent-contributors", "contributors"],
  ["analyze-repo-recent-top-contributors", "contributors"],
  ["analyze-repo-issue-open-to-first-responded", "response"],
  ["analyze-repo-stars-history", "stars"],
  ["analyze-repo-recent-stars", "stars"],
]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; image?: string[] }> },
) {
  const { slug, image } = await params;
  const kind = equivalents.get(slug);
  const url = new URL(request.url);
  const id = url.searchParams.get("repo_id") ?? "";
  if (
    !kind ||
    (image && (image.length !== 1 || image[0] !== "thumbnail.png")) ||
    !/^[1-9]\d{0,15}$/.test(id)
  ) {
    return new Response(
      "No equivalent for this OSS Insight widget. Select a replacement at /widgets.",
      { status: 404 },
    );
  }
  try {
    const { data } = await publicGitHub(
      "id:" + id,
      "/repositories/" + id,
      z.object({ full_name: z.string(), private: z.literal(false) }),
    );
    const name = repoName(data.full_name);
    if (!name) return new Response(null, { status: 404 });
    const target = image
      ? widgetPath(
          name,
          kind,
          28,
          url.searchParams.get("color_scheme") === "dark" ? "dark" : "light",
        )
      : `/widgets?repo=${name}&type=${kind}`;
    return new Response(null, {
      status: 302,
      headers: { location: target, "cache-control": "public, max-age=900" },
    });
  } catch {
    return new Response(
      "Repository lookup unavailable. Retry or use the repository name at /widgets.",
      { status: 503 },
    );
  }
}
