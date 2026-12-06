import type { dashboard, Daily } from "../../lib/metrics";

type Data = NonNullable<Awaited<ReturnType<typeof dashboard>>>;
const format = (number: number) => number.toLocaleString("en-US");

function Trend({ days }: { days: Daily[] }) {
  const peak = Math.max(1, ...days.map((day) => day.views ?? 0));
  const values = days.map((day, index) =>
    day.views === null
      ? null
      : {
          x: 24 + (index * 752) / Math.max(1, days.length - 1),
          y: 154 - (day.views / peak) * 132,
        },
  );
  const segments = values.reduce<{ x: number; y: number }[][]>(
    (all, point) => {
      if (point) all[all.length - 1].push(point);
      else if (all[all.length - 1].length) all.push([]);
      return all;
    },
    [[]],
  );
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Daily views</h2>
        <span>
          {days[0]?.day} to {days.at(-1)?.day}
        </span>
      </div>
      {values.some(Boolean) ? (
        <svg
          className="trend"
          viewBox="0 0 800 175"
          role="img"
          aria-label={`Daily views chart, peak ${peak} views. The exact values are in the daily data table.`}
        >
          {[22, 66, 110, 154].map((y) => (
            <line key={y} x1="24" x2="776" y1={y} y2={y} stroke="#dce8e4" />
          ))}
          {segments
            .filter((segment) => segment.length)
            .map((segment, index) =>
              segment.length === 1 ? (
                <circle
                  key={index}
                  cx={segment[0].x}
                  cy={segment[0].y}
                  r="4"
                  fill="#087663"
                />
              ) : (
                <polyline
                  key={index}
                  points={segment.map(({ x, y }) => `${x},${y}`).join(" ")}
                  fill="none"
                  stroke="#087663"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ),
            )}
        </svg>
      ) : (
        <p>Traffic will appear here after GitHub returns daily data.</p>
      )}
      <details>
        <summary>Daily data table</summary>
        <div className="table-wrap">
          <table>
            <caption>Daily repository metrics</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Views</th>
                <th scope="col">Clones</th>
                <th scope="col">Stars</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.day}>
                  <th scope="row">{day.day}</th>
                  <td>{day.views ?? "Unavailable"}</td>
                  <td>{day.clones ?? "Unavailable"}</td>
                  <td>{day.stars}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function Metrics({
  data,
  publicView = false,
}: {
  data: Data;
  publicView?: boolean;
}) {
  const titles = {
    views: "Views",
    clones: "Clones",
    stars: "Stars gained",
  } as const;
  return (
    <>
      <div className="metric-grid">
        {(Object.keys(titles) as (keyof typeof titles)[]).map((kind) => {
          const value = data.current[kind];
          const previous = data.previous[kind];
          const change = value - previous;
          return (
            <section className="panel metric" key={kind}>
              <h2>{titles[kind]}</h2>
              <p className="number">{format(value)}</p>
              <p className="hint">
                {change > 0 ? "+" : ""}
                {format(change)} vs. previous period ({format(previous)})
              </p>
            </section>
          );
        })}
      </div>
      <Trend days={data.daily} />
      {!publicView && (
        <>
          <div className="detail-grid">
            {(["referrers", "paths"] as const).map((kind) => (
              <section className="panel" key={kind}>
                <h2>
                  {kind === "referrers" ? "Top referrers" : "Popular paths"}
                </h2>
                {data.rankings.some((entry) => entry.kind === kind) ? (
                  data.rankings
                    .filter((entry) => entry.kind === kind)
                    .map((entry) => (
                      <div key={entry.repo}>
                        <p className="hint">
                          {entry.repo} · snapshot {entry.day}
                        </p>
                        <ul className="rows">
                          {entry.items.map((item) => (
                            <li key={item.referrer ?? item.path}>
                              <span>{item.referrer ?? item.path}</span>
                              <strong>{format(item.count)}</strong>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                ) : (
                  <p>No ranking snapshots in this period.</p>
                )}
              </section>
            ))}
            <section className="panel">
              <h2>Release downloads</h2>
              {data.downloads.length ? (
                <ul className="rows">
                  {data.downloads.map((item, index) => (
                    <li key={index}>
                      <span>
                        {item.name}
                        <small>
                          {item.repo} · {item.day}
                        </small>
                      </span>
                      <strong>{format(item.downloads)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No release snapshots in this period.</p>
              )}
              <p className="hint">
                Latest cumulative count per asset in the selected period.
              </p>
            </section>
            <section className="panel">
              <h2>First maintainer response</h2>
              {data.responses.length ? (
                <ul className="rows">
                  {data.responses.map((item) => (
                    <li key={item.kind}>
                      <span>
                        {item.kind === "issues" ? "Issues" : "Pull requests"}{" "}
                        <small>{item.sample} with a response</small>
                      </span>
                      <strong>{item.hours.toFixed(1)} h</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  No maintainer responses to conversations opened in this
                  period.
                </p>
              )}
              <p className="hint">
                Median time to the first non-author maintainer comment or
                review.
              </p>
            </section>
          </div>
          <section className="panel">
            <h2>Historical ecosystem benchmark</h2>
            {data.benchmark ? (
              <p>
                This repo gained <strong>{data.benchmark.repo_stars}</strong>{" "}
                stars during {data.benchmark.observed_hours} sampled hours in{" "}
                {data.benchmark.month.slice(0, 7)}. The median was{" "}
                <strong>{data.benchmark.median_stars}</strong> across{" "}
                {format(data.benchmark.sample_size)} active repos
                {data.benchmark.age_band === "unknown"
                  ? " with unrecorded creation dates"
                  : " in its age and prior-star cohort"}
                .
              </p>
            ) : (
              <p>
                Cohort comparisons are available for imported GH Archive data
                before October 2025.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
