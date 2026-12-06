import Link from "next/link";
import { demo } from "../lib/github";

export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <section className="hero">
      <div>
        <p className="eyebrow">GitHub analytics for maintainers</p>
        <h1>
          Show how your
          <br />
          repositories grow.
        </h1>
        <p className="intro">
          Embed live GitHub charts in your README. Connect your repository to
          publish a star estimate and archive its traffic.
        </p>
        {error && <p role="alert">GitHub sign-in failed. Try again.</p>}
        <div className="actions">
          <Link className="button" href="/widgets">
            Build a README widget <span aria-hidden="true">↗</span>
          </Link>
          <a href="/api/auth/start">Sign in with GitHub</a>
        </div>
        {demo() && (
          <p className="hint">
            Local demo with sample data for Archify and ToolBridge.
          </p>
        )}
      </div>
      <div className="hero-visual" aria-hidden="true">
        <div className="preview-header">
          <span>Repository traffic</span>
          <span>Last 30 days</span>
        </div>
        <div className="preview-chart">
          {[
            24, 37, 30, 35, 45, 40, 55, 62, 50, 57, 70, 65, 73, 67, 84, 75, 92,
            86,
          ].map((value, index) => (
            <i key={index} style={{ height: value + "%" }} />
          ))}
        </div>
        <div className="preview-footer">
          <span>Archive daily</span>
          <span>Compare periods</span>
          <span>Share stats</span>
        </div>
      </div>
    </section>
  );
}
