import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { transaction } from "./db";

export function validSignature(
  raw: Uint8Array,
  signature: string | null,
  secret: string,
) {
  if (!signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(raw).digest(),
    Buffer.from(signature.slice(7), "hex"),
  );
}

const githubId = z.int().positive();
const payloadSchema = z.object({
  action: z.string().max(100).optional(),
  installation: z.object({ id: githubId }).optional(),
  repository: z
    .object({ id: githubId, full_name: z.string().optional() })
    .optional(),
  repositories_removed: z.array(z.object({ id: githubId })).optional(),
  sender: z.object({ id: githubId }).optional(),
  starred_at: z.iso.datetime().nullable().optional(),
});
const activityKinds = new Set([
  "star",
  "fork",
  "release",
  "issues",
  "pull_request",
  "issue_comment",
  "pull_request_review",
]);

export async function recordDelivery(id: string, kind: string, raw: unknown) {
  const data = payloadSchema.parse(raw);
  return transaction(async (client) => {
    const inserted = await client.query(
      "INSERT INTO deliveries(id) VALUES ($1) ON CONFLICT DO NOTHING",
      [id],
    );
    if (!inserted.rowCount) return "duplicate";
    if (!data.installation) return "ignored";
    const installation = data.installation.id;
    if (
      kind === "installation" &&
      ["deleted", "suspend"].includes(data.action ?? "")
    ) {
      await client.query(
        "UPDATE repositories SET available=false,public_id=null WHERE installation_id=$1",
        [installation],
      );
    }
    if (
      kind === "installation_repositories" &&
      data.repositories_removed?.length
    ) {
      await client.query(
        "UPDATE repositories SET available=false,public_id=null WHERE installation_id=$1 AND github_id=ANY($2::bigint[])",
        [installation, data.repositories_removed.map((repo) => repo.id)],
      );
    }
    if (
      kind === "repository" &&
      data.repository &&
      ["deleted", "transferred"].includes(data.action ?? "")
    ) {
      await client.query(
        "UPDATE repositories SET available=false,public_id=null WHERE installation_id=$1 AND github_id=$2",
        [installation, data.repository.id],
      );
    }
    if (
      kind === "repository" &&
      data.repository &&
      data.action === "privatized"
    ) {
      // Match opt-in's row lock before deleting consent, so concurrent opt-in cannot resurrect it.
      await client.query(
        `SELECT id FROM repositories WHERE installation_id=$1 AND github_id=$2 FOR UPDATE`,
        [installation, data.repository.id],
      );
      await client.query(
        `DELETE FROM verified_stars s USING repositories r
        WHERE s.repo_id=r.id AND r.installation_id=$1 AND r.github_id=$2`,
        [installation, data.repository.id],
      );
    }
    if (
      kind === "repository" &&
      data.repository?.full_name &&
      data.action === "renamed"
    ) {
      await client.query(
        `UPDATE repositories SET full_name=$3,issues_page=null,
        star_page=CASE WHEN star_page IS NULL THEN NULL ELSE 'initial' END
        WHERE installation_id=$1 AND github_id=$2`,
        [installation, data.repository.id, data.repository.full_name],
      );
    }
    if (!data.repository || !activityKinds.has(kind)) return "accepted";

    // Serialize event IDs through commit so a replay cursor never jumps over a later commit.
    await client.query("SELECT pg_advisory_xact_lock(921308)");
    const { rows } = await client.query<{ id: string }>(
      "SELECT id FROM repositories WHERE installation_id=$1 AND github_id=$2 AND available",
      [installation, data.repository.id],
    );
    const now = new Date();
    for (const repo of rows) {
      await client.query(
        "INSERT INTO activity(repo_id,kind,action,occurred_at) VALUES ($1,$2,$3,$4)",
        [repo.id, kind, data.action ?? "created", now],
      );
      if (
        kind === "star" &&
        data.action === "created" &&
        data.sender &&
        data.starred_at
      ) {
        await client.query(
          "INSERT INTO star_acquisitions VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [repo.id, data.starred_at, data.sender.id],
        );
      }
    }
    return "accepted";
  });
}
