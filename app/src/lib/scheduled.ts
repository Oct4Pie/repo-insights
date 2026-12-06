import { sendAlerts } from "./alerts";
import { requestPool } from "./db";
import { dueRepositories, syncOne } from "./sync";
import { scanVerifiedStars } from "./verified-stars";
import { pruneWidgets } from "./widget-cache";

export type Job =
  | { kind: "archive" | "verify"; id: string }
  | { kind: "alerts" };

export async function scheduledJobs(time: number): Promise<Job[]> {
  if (new Date(time).getUTCMinutes() === 0) await pruneWidgets();
  const [archives, verification, installed] = await Promise.all([
    dueRepositories(),
    requestPool().query<{
      repo_id: string;
    }>(`SELECT s.repo_id FROM verified_stars s JOIN repositories r ON r.id=s.repo_id
      WHERE s.next_scan<=now() AND r.available ORDER BY s.next_scan LIMIT 20`),
    requestPool().query("SELECT 1 FROM repositories WHERE available LIMIT 1"),
  ]);
  return [
    ...archives.map((id): Job => ({ kind: "archive", id })),
    ...verification.rows.map(
      ({ repo_id }): Job => ({ kind: "verify", id: repo_id }),
    ),
    ...(installed.rowCount ? [{ kind: "alerts" } as const] : []),
  ];
}

export async function runJob(job: Job) {
  switch (job.kind) {
    case "archive":
      await syncOne(job.id);
      break;
    case "verify":
      await scanVerifiedStars(job.id);
      break;
    case "alerts":
      await sendAlerts();
      break;
  }
}
