import { z } from "zod";
import { transaction } from "./db";
import { github } from "./github";

const repoSchema = z.object({
  id: z.number(),
  full_name: z.string(),
  created_at: z.iso.datetime(),
  permissions: z.object({ admin: z.boolean() }).optional(),
});
type InstallationRepo = z.infer<typeof repoSchema>;

export async function connectRepos(
  accountId: number,
  installationId: string,
  repos: InstallationRepo[],
) {
  await transaction(async (client) => {
    for (const repo of repos) {
      await client.query(
        `INSERT INTO repositories(account_id, github_id, installation_id, full_name, created_on)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (account_id, github_id) DO UPDATE
        SET installation_id=excluded.installation_id, full_name=excluded.full_name, next_sync=now(), available=true,
            star_page=CASE WHEN NOT repositories.available OR repositories.installation_id<>excluded.installation_id
              THEN 'initial' ELSE repositories.star_page END,
            issues_page=CASE WHEN repositories.full_name<>excluded.full_name THEN NULL ELSE repositories.issues_page END`,
        [
          accountId,
          repo.id,
          installationId,
          repo.full_name,
          repo.created_at.slice(0, 10),
        ],
      );
    }
  });
}

export async function verifyInstallation(
  token: string,
  installationId: string,
) {
  let next: string | null =
    `/user/installations/${installationId}/repositories?per_page=100`;
  const repos: InstallationRepo[] = [];
  while (next) {
    const page: {
      data: { repositories: InstallationRepo[] };
      next: string | null;
    } = await github(
      next,
      z.object({ repositories: z.array(repoSchema) }),
      token,
    );
    repos.push(
      ...page.data.repositories.filter((repo) => repo.permissions?.admin),
    );
    next = page.next;
  }
  return repos;
}
