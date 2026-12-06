"use client";

import { useState } from "react";
import {
  repoName,
  widgets,
  widgetPath,
  type Theme,
  type Widget,
  type WindowDays,
} from "../../lib/widget-options";

export function Builder({
  initial,
  widget,
  origin,
}: {
  initial: string;
  widget: Widget;
  origin: string;
}) {
  const [repo, setRepo] = useState(initial);
  const [selected, setSelected] = useState(initial);
  const [kind, setKind] = useState<Widget>(widget);
  const [days, setDays] = useState<WindowDays>(28);
  const [theme, setTheme] = useState<Theme>("light");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const light = origin + widgetPath(selected, kind, days, "light");
  const dark = origin + widgetPath(selected, kind, days, "dark");
  const title = `${widgets[kind]} for ${selected}`;
  const snippet = `<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="${dark}">\n  <img alt="${title}" src="${light}">\n</picture>`;
  return (
    <div className="widget-builder">
      <form
        className="panel widget-form"
        onSubmit={(event) => {
          event.preventDefault();
          const valid = repoName(repo);
          if (valid) setSelected(valid);
        }}
      >
        <label>
          Public repository
          <input
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
            placeholder="owner/repository"
            required
          />
        </label>
        <button type="submit" disabled={!repoName(repo)}>
          Load repository
        </button>
        <div className="widget-field">
          <label htmlFor="widget-kind">Widget</label>
          <select
            id="widget-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as Widget)}
          >
            {Object.entries(widgets).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="widget-field">
          <label htmlFor="widget-window">Window</label>
          <select
            id="widget-window"
            value={days}
            disabled={kind === "downloads"}
            onChange={(event) =>
              setDays(Number(event.target.value) as WindowDays)
            }
          >
            <option value={28}>28 days</option>
            <option value={90}>90 days</option>
          </select>
        </div>
        <div className="widget-field">
          <label htmlFor="widget-theme">Preview theme</label>
          <select
            id="widget-theme"
            value={theme}
            onChange={(event) => setTheme(event.target.value as Theme)}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </form>
      <section className="panel widget-preview" key={title + days + theme}>
        <h2>{title}</h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={theme === "dark" ? dark : light}
          alt={title}
          onError={() => setFailed(true)}
          onLoad={() => setFailed(false)}
        />
        {failed && (
          <p role="status">
            The preview is unavailable. Check the repository name or try again
            shortly.
          </p>
        )}
      </section>
      <section className="panel widget-code">
        <h2>Embed in your README</h2>
        <textarea
          aria-label="README embed code"
          readOnly
          value={snippet}
          rows={5}
          onFocus={(event) => event.target.select()}
        />
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(snippet);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy embed code"}
        </button>
      </section>
    </div>
  );
}
