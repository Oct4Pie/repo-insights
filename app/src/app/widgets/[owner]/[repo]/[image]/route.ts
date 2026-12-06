import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { requestPool } from "../../../../../lib/db";
import { HOUR, PublicGitHubError } from "../../../../../lib/widget-cache";
import { collectWidget, type Card } from "../../../../../lib/widget-data";
import {
  repoName,
  widgets,
  type Widget,
} from "../../../../../lib/widget-options";
import { svgResponse } from "../../../../../lib/widget-svg";

export const dynamic = "force-dynamic";
type Snapshot = {
  card: Card | null;
  checked_at: Date | null;
  next_refresh: Date;
  missing: boolean;
};

export async function GET(
  request: Request,
  {
    params,
  }: { params: Promise<{ owner: string; repo: string; image: string }> },
) {
  const { owner, repo, image } = await params;
  const name = repoName(owner + "/" + repo);
  const kind = image.endsWith(".svg") ? (image.slice(0, -4) as Widget) : null;
  if (!name || !kind || !Object.hasOwn(widgets, kind))
    return new Response("Unknown widget", { status: 404 });
  const query = new URL(request.url).searchParams;
  const days = query.get("days") === "90" && kind !== "downloads" ? 90 : 28;
  const theme = query.get("theme") === "dark" ? "dark" : "light";
  const key = `${name}/${kind}/${days}`;
  const send = (card: Card | null, status = 200, stale = false) =>
    svgResponse(
      kind,
      name,
      card ?? {
        subtitle:
          status === 404
            ? "Public repository or endpoint unavailable"
            : "Data is temporarily unavailable",
        notes:
          status === 404
            ? "Check the repository name and visibility."
            : "Try again in a few minutes.",
      },
      theme,
      status,
      stale,
    );

  async function refresh() {
    const lease = randomUUID();
    const claim = await requestPool().query(
      `INSERT INTO widget_snapshots(key,lease,next_refresh)
      VALUES ($1,$2,now()+interval '3 minutes') ON CONFLICT(key) DO UPDATE
      SET lease=excluded.lease,next_refresh=excluded.next_refresh
      WHERE widget_snapshots.next_refresh<=now() RETURNING key`,
      [key, lease],
    );
    if (!claim.rowCount) return send(null, 503);
    try {
      const card = await collectWidget(name!, kind!, days);
      await requestPool().query(
        `UPDATE widget_snapshots SET card=$3,checked_at=now(),next_refresh=now()+interval '6 hours',
        lease=null,missing=false WHERE key=$1 AND lease=$2`,
        [key, lease, JSON.stringify(card)],
      );
      return send(card);
    } catch (error) {
      const missing =
        error instanceof PublicGitHubError && error.status === 404;
      await requestPool().query(
        `UPDATE widget_snapshots SET card=CASE WHEN $3 THEN NULL ELSE card END,lease=null,missing=$3,
        next_refresh=now()+CASE WHEN $3 THEN interval '1 hour' ELSE interval '10 minutes' END
        WHERE key=$1 AND lease=$2`,
        [key, lease, missing],
      );
      return send(null, missing ? 404 : 503);
    }
  }

  try {
    const {
      rows: [snapshot],
    } = await requestPool().query<Snapshot>(
      "SELECT card,checked_at,next_refresh,missing FROM widget_snapshots WHERE key=$1",
      [key],
    );
    if (snapshot && snapshot.next_refresh.getTime() > Date.now()) {
      if (
        snapshot.card &&
        Date.now() - (snapshot.checked_at?.getTime() ?? 0) < 7 * 24 * HOUR
      ) {
        return send(
          snapshot.card,
          200,
          Date.now() - (snapshot.checked_at?.getTime() ?? 0) >= 6 * HOUR,
        );
      }
      return send(null, snapshot.missing ? 404 : 503);
    }
    if (
      snapshot?.card &&
      Date.now() - (snapshot.checked_at?.getTime() ?? 0) < 7 * 24 * HOUR
    ) {
      after(async () => {
        await refresh();
      });
      return send(snapshot.card, 200, true);
    }
    return await refresh();
  } catch {
    return send(null, 503);
  }
}
