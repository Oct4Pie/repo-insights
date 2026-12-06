# Migrate OSS Insight widgets

Open `/widgets`, enter the same `owner/repo`, and copy the light/dark `<picture>` into your README. Public charts need no installation.

For a supported embed, you can change just the host. Keep `/widgets/official/<slug>/thumbnail.png?repo_id=<numeric-id>&color_scheme=dark` (or `light`). The endpoint looks up the numeric ID and redirects to the SVG. The old page path without `/thumbnail.png` opens the builder. Extra parameters such as `image_size` and `limit` are ignored. [Original slug catalog](https://github.com/pingcap/ossinsight/blob/main/apps/web/lib/charts-types/widgets.d.ts) · [Supported slugs](../app/src/app/widgets/official/%5Bslug%5D/%5B%5B...image%5D%5D/route.ts)

Legacy redirects use a 28-day window. New images use `/widgets/OWNER/REPO/TYPE.svg?days=28&theme=light`. Use `days=90` for a longer window.

- `activity.svg` shows daily default-branch commits and issue and PR openings.
- `contributors.svg` ranks linked commit authors in that window.
- `response.svg` shows sampled times to first maintainer reply on issues and PRs.
- `stars.svg` shows daily aggregate stars from GitHub.
- `downloads.svg` totals asset downloads for the latest eight releases.

Unsupported slugs return 404. Activity can replace the openings series on a closure chart. Combine it with First response for part of the old collaborative productivity card. Time to merge, PR size, lines changed, time of day, company and geographic charts, and collection, user, and organization views have no direct replacement.
