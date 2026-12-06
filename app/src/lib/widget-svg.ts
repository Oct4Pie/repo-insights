import type { Card } from "./widget-data";
import { widgets, type Theme, type Widget } from "./widget-options";

const escape = (value: string) =>
  value.replace(/[\u0000-\u001f]/g, " ").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char]!,
  );
const shorten = (value: string, max: number) =>
  [...value].length > max ? [...value].slice(0, max - 1).join("") + "…" : value;

export function widgetSvg(
  title: string,
  repo: string,
  card: Card,
  theme: Theme,
  stale = false,
) {
  const dark = theme === "dark";
  const bg = dark ? "#101725" : "#fff";
  const ink = dark ? "#f0f4ff" : "#142039";
  const muted = dark ? "#a9b8d0" : "#53627a";
  const line = dark ? "#2b3850" : "#d9e2ef";
  const colors = dark
    ? ["#78a5ff", "#62d8b7", "#f5b775"]
    : ["#245ac8", "#087b61", "#9c5108"];
  const rows = card.rows ?? [];
  const height = card.series ? 252 : Math.max(150, 110 + rows.length * 25);
  const text = (
    x: number,
    y: number,
    value: string,
    size: number,
    color = ink,
    more = "",
  ) =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${more}>${escape(value)}</text>`;
  const name = shorten(repo, 51);
  let chart = "";
  if (card.series) {
    const max = Math.max(1, ...card.series.flatMap((series) => series.values));
    const step = Math.max(1, Math.ceil(max / 3));
    chart = Array.from({ length: 4 }, (_, index) => {
      const y = 190 - index * 24;
      return (
        `<path d="M65 ${y}H615" stroke="${line}"/>` +
        text(58, y + 4, String(index * step), 11, muted, 'text-anchor="end"')
      );
    }).join("");
    chart += card.series
      .map(({ label, values }, index) => {
        const color = colors[index];
        const coords = values
          .map(
            (value, i) =>
              `${65 + (i * 550) / Math.max(1, values.length - 1)},${190 - (value / (3 * step)) * 72}`,
          )
          .join(" ");
        return (
          `<polyline points="${coords}" fill="none" stroke="${color}" stroke-width="2" />` +
          text(
            27 + index * 125,
            216,
            `● ${label} ${values.reduce((a, b) => a + b, 0).toLocaleString("en-US")}`,
            12,
            color,
          )
        );
      })
      .join("");
  } else {
    chart = rows.length
      ? rows
          .map(([label, count], index) => {
            const y = 100 + index * 25;
            return (
              text(25, y, shorten(label, 46), 14) +
              text(
                615,
                y,
                shorten(count, 38),
                14,
                ink,
                'text-anchor="end" font-weight="600"',
              )
            );
          })
          .join("")
      : text(25, 102, "No data to show", 14, muted);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${height}" viewBox="0 0 640 ${height}" role="img" aria-labelledby="title desc">
<title id="title">${escape(title)} · ${escape(repo)}</title><desc id="desc">${escape(card.subtitle + ". " + card.notes)}</desc>
<rect x=".5" y=".5" width="639" height="${height - 1}" rx="12" fill="${bg}" stroke="${line}"/>
<g font-family="system-ui,sans-serif">
${text(25, 37, title, 22, ink, 'font-weight="700"')}
${text(615, 36, name, 13, muted, 'text-anchor="end"')}
${text(25, 65, card.subtitle, 13, muted)}
<path d="M25 77H615" stroke="${line}"/>
${chart}
${text(25, height - 13, shorten(card.notes + (stale ? " · cached snapshot" : ""), 92), 11, muted)}
</g></svg>`;
}

export function svgResponse(
  widget: Widget,
  repo: string,
  card: Card,
  theme: Theme,
  status = 200,
  stale = false,
) {
  return new Response(widgetSvg(widgets[widget], repo, card, theme, stale), {
    status,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control":
        status === 200
          ? "public, max-age=300, s-maxage=900, stale-while-revalidate=3600"
          : "no-store",
      "content-security-policy":
        "default-src 'none'; style-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      ...(stale ? { "x-repo-insights-snapshot": "stale" } : {}),
      ...(status === 503 ? { "retry-after": "300" } : {}),
    },
  });
}
