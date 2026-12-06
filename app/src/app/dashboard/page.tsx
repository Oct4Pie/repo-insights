import { notFound, redirect } from "next/navigation";
import { account } from "../../lib/auth";
import { dashboard, range, reposFor, uuid } from "../../lib/metrics";
import { AccountSettings, Activity, RepoActions } from "./controls";
import { scanStatus } from "../../lib/verified-stars";
import { Metrics } from "./widgets";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await account();
  if (!user) redirect("/");
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams))
    if (typeof value === "string") params.set(key, value);
  const repoId = params.get("repo") || undefined;
  if (repoId && !uuid.safeParse(repoId).success) notFound();
  let period;
  let rangeError = false;
  try {
    period = range(params);
  } catch {
    period = range();
    rangeError = true;
  }
  const [repos, data] = await Promise.all([
    reposFor(user.id),
    dashboard({ accountId: user.id, repoId }, period),
  ]);
  if (!data) notFound();
  const selected = repos.find((repo) => repo.id === repoId);
  const exportParams = new URLSearchParams({
    start: data.start,
    end: data.end,
    format: "csv",
  });
  if (repoId) exportParams.set("repo", repoId);
  return (
    <div className="dashboard">
      <section className="heading">
        <div>
          <p className="eyebrow">{user.login}</p>
          <h1>{selected?.full_name ?? "Repository overview"}</h1>
        </div>
        <a className="button" href="/api/install/start">
          Connect repositories <span aria-hidden="true">↗</span>
        </a>
      </section>
      {params.get("error") === "installation" && (
        <p role="alert">
          GitHub returned no installed repositories you administer.
        </p>
      )}
      {repos.length ? (
        <>
          <form className="panel filters" action="/dashboard">
            <label>
              Repository{" "}
              <select name="repo" defaultValue={repoId ?? ""}>
                <option value="">All repositories</option>
                {repos.map((repo) => (
                  <option key={repo.id} value={repo.id}>
                    {repo.full_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Start date{" "}
              <input
                type="date"
                name="start"
                defaultValue={data.start}
                required
              />
            </label>
            <label>
              End date{" "}
              <input type="date" name="end" defaultValue={data.end} required />
            </label>
            <button>Apply filters</button>
            <a href={"/api/dashboard?" + exportParams}>Download CSV</a>
          </form>
          {rangeError && (
            <p role="alert">
              Choose a valid range of up to 731 days. Showing the last 30 days.
            </p>
          )}
          {repos
            .filter((repo) => !selected || selected.id === repo.id)
            .map((repo) =>
              repo.sync_error ? (
                <p role="alert" key={repo.id}>
                  {repo.full_name} · {repo.sync_error} The worker will retry
                  automatically.
                </p>
              ) : (
                !repo.synced_at && (
                  <p key={repo.id}>
                    {repo.full_name} · Waiting for first sync.{" "}
                    <a
                      href={repoId ? `/dashboard?repo=${repoId}` : "/dashboard"}
                    >
                      Refresh dashboard
                    </a>
                  </p>
                )
              ),
            )}
          <Metrics data={data} />
          <Activity key={repoId ?? "all"} repo={repoId} />
          {selected && (
            <RepoActions
              id={selected.id}
              publicId={selected.public_id}
              verificationId={selected.verification_id}
              verificationReady={selected.verification_ready}
              verificationStatus={
                selected.verification_status
                  ? scanStatus(selected.verification_status)
                  : null
              }
            />
          )}
        </>
      ) : (
        <section className="panel">
          <h2>Connect your first repository</h2>
          <p>
            Once you install the GitHub App, the worker will collect traffic and
            activity for the repositories you select.
          </p>
        </section>
      )}
      <AccountSettings email={user.email} />
    </div>
  );
}
