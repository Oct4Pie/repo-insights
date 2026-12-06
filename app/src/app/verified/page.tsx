export const metadata = { title: "Verified Stars methodology · Repo Insights" };

export default function Methodology() {
  return (
    <div className="dashboard">
      <section className="heading">
        <div>
          <p className="eyebrow">Methodology v1.0</p>
          <h1>Verified Stars</h1>
        </div>
      </section>
      <section className="panel">
        <h2>What the badge measures</h2>
        <p>
          The badge shows the estimated share of sampled stargazers that cleared
          a heuristic check. The GitHub App installation grants access to the
          list and a repository admin chooses whether to publish it.
        </p>
        <p>
          Repo Insights reads up to 5,000 current stargazers from GitHub and
          samples up to 60 by hashing numeric account IDs. A report requires at
          least 20 readable profiles and 80% sample coverage. An unreadable
          profile contributes neither to the numerator nor to the denominator.
        </p>
      </section>
      <section className="panel">
        <h2>Signals used in the estimate</h2>
        <ul>
          <li>
            Low public activity. Zero public repositories and gists, at most one
            follower and no public event in the prior 30 days.
          </li>
          <li>
            New account. The account was less than 30 days old at the time it
            starred the repository.
          </li>
          <li>
            Synchronized starring. At least eight current stargazers starred
            within a sliding five-minute window.
          </li>
        </ul>
        <p>
          A profile is considered anomalous when at least two signals apply. A
          popular release can create a genuine burst, and people with private
          work can have little visible activity. These thresholds are heuristics
          inspired by StarScout and have no calibrated error rate. The package
          metrics come from ecosyste.ms and do not influence the score.
        </p>
      </section>
      <section className="panel">
        <h2>Publishing and revocation</h2>
        <p>
          Only aggregate counts and weekly burst totals of at least ten are
          published. Account IDs, handles and individual scores are held in
          memory during analysis. Reports refresh weekly and expire after nine
          days. Turn off Verified Stars in the repository dashboard to remove
          the public badge and report. A README image proxy may retain its own
          copy.
        </p>
      </section>
    </div>
  );
}
