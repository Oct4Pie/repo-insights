import Link from "next/link";
import { notFound } from "next/navigation";
import { uuid } from "../../../lib/metrics";
import { verifiedReport } from "../../../lib/verified-stars";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Verified Stars · Repo Insights",
  robots: { index: false },
};

export default async function Report({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const row = await verifiedReport(id.data);
  if (!row) notFound();
  const { full_name, report } = row;
  return (
    <div className="dashboard">
      <section className="heading">
        <div>
          <p className="eyebrow">
            Verified Stars · installation-backed estimate
          </p>
          <h1>{full_name}</h1>
          <p>
            Analyzed{" "}
            <time dateTime={report.generatedAt}>
              {report.generatedAt.slice(0, 10)} UTC
            </time>
          </p>
        </div>
        <a className="button" href={`/verified/${id.data}/badge.svg`}>
          Badge SVG
        </a>
      </section>
      <section className="panel">
        <h2>{`${report.organicShare}% estimated organic share`}</h2>
        <p>
          {report.scored.toLocaleString("en-US")} scored profiles from a sample
          of {report.sample.toLocaleString("en-US")}, out of{" "}
          {report.population.toLocaleString("en-US")} stargazers returned by
          GitHub.
        </p>
        <p>
          People can star a project together after a launch or announcement. The
          score uses a combination of public activity, account age and burst
          timing. Private activity is invisible to this method.
        </p>
        <p>
          <Link href="/verified">Read the scoring and privacy methodology</Link>
        </p>
      </section>
      <section className="panel">
        <h2>Starring bursts by week</h2>
        <p>
          Counts include stars in five-minute bursts. Weeks with fewer than ten
          burst stars are omitted.
        </p>
        {report.bursts.length ? (
          <ul className="rows">
            {report.bursts.map((burst) => (
              <li key={burst.week}>
                <time dateTime={burst.week}>{burst.week}</time>
                <strong>{burst.stars} stars</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>No weeks met the reporting threshold.</p>
        )}
      </section>
      {report.packageUsage && (
        <section className="panel">
          <h2>Package usage</h2>
          <p>{report.packageUsage.name} · ecosyste.ms package lookup</p>
          <ul className="rows">
            <li>
              <span>
                Downloads{" "}
                {report.packageUsage.downloads_period &&
                  `(${report.packageUsage.downloads_period})`}
              </span>
              <strong>
                {report.packageUsage.downloads?.toLocaleString("en-US") ??
                  "Unavailable"}
              </strong>
            </li>
            <li>
              <span>Dependent repositories</span>
              <strong>
                {report.packageUsage.dependent_repos_count?.toLocaleString(
                  "en-US",
                ) ?? "Unavailable"}
              </strong>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
