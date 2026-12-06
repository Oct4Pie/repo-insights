import { uuid } from "../../../../lib/metrics";
import { verifiedReport } from "../../../../lib/verified-stars";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = uuid.safeParse((await params).id);
  const report = id.success && (await verifiedReport(id.data));
  if (!report)
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  const label = `${report.report.organicShare}% est.`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="28" viewBox="0 0 250 28" role="img" aria-labelledby="title">
<title id="title">Verified Stars: ${label} organic share</title>
<rect width="250" height="28" rx="6" fill="#192338"/>
<path d="M164 0H244Q250 0 250 6V22Q250 28 244 28H164Z" fill="#146450"/>
<g fill="white" text-anchor="middle" font-size="12" font-family="system-ui,sans-serif">
<text x="82" y="18">Verified organic stars</text><text x="207" y="18">${label}</text>
</g></svg>`;
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
