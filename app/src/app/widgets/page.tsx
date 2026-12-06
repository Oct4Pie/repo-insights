import { headers } from "next/headers";
import { demo } from "../../lib/github";
import { repoName, widgets, type Widget } from "../../lib/widget-options";
import { Builder } from "./builder";

export const metadata = { title: "README widgets · Repo Insights" };
export default async function Widgets({
  searchParams,
}: {
  searchParams: Promise<{ repo?: string; type?: string }>;
}) {
  const params = await searchParams;
  const fixtureMode = demo();
  const initial =
    (typeof params.repo === "string" && repoName(params.repo)) ||
    (fixtureMode ? "demo/archify" : "cli/cli");
  const widget =
    typeof params.type === "string" && Object.hasOwn(widgets, params.type)
      ? (params.type as Widget)
      : "activity";
  const host = (await headers()).get("host") ?? "localhost:3000";
  const origin = process.env.APP_ORIGIN ?? `http://${host}`;
  return (
    <>
      <section className="heading">
        <div>
          <p className="eyebrow">Public GitHub data</p>
          <h1>README widgets</h1>
          <p className="intro">
            Preview a chart for any public repository and copy its embed code.
            No GitHub sign-in required.
          </p>
          {fixtureMode && (
            <p className="hint">
              Local demo · sample data for Archify and ToolBridge
            </p>
          )}
        </div>
      </section>
      <Builder initial={initial} widget={widget} origin={origin} />
    </>
  );
}
