import { requestPool } from "../../src/lib/db";

export async function seedRepo(
  accountId: number,
  githubId: number,
  installationId: number,
  name: string,
) {
  await requestPool().query(
    "INSERT INTO accounts (id,login) VALUES ($1,'test-account') ON CONFLICT DO NOTHING",
    [accountId],
  );
  const {
    rows: [repo],
  } = await requestPool().query<{ id: string }>(
    `INSERT INTO repositories
    (account_id,github_id,installation_id,full_name,created_on)
    VALUES ($1,$2,$3,$4,'2024-01-01') RETURNING id`,
    [accountId, githubId, installationId, name],
  );
  return repo.id;
}
