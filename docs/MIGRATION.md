# Migrate OSS Insight README widgets

Open `/widgets` on your Repo Insights instance and enter the same `owner/repo`. Copy the `<picture>` snippet into your README. Both URLs use the same snapshot, with separate light and dark rendering. Public data needs no GitHub App installation.

## Replace the image and link

For supported repository widgets, change the host while keeping `/widgets/official/<slug>/thumbnail.png?repo_id=<numeric-id>&color_scheme=dark` or `color_scheme=light`. The compatibility endpoint resolves the numeric ID through GitHub and redirects to the SVG. The old page URL without `/thumbnail.png` redirects to the builder. The original hostname stays under OSS Insight's control, so changing your README is required. Values such as `image_size` and `limit` are ignored by the compatibility endpoint. [Original widget catalog](https://next.ossinsight.io/widgets) · [Original slug definitions](https://github.com/pingcap/ossinsight/blob/main/apps/web/lib/charts-types/widgets.d.ts)

| OSS Insight slug | Repo Insights image | Metric changes |
| --- | --- | --- |
| `compose-activity-trends`, `analyze-repo-activity-trends` | `activity.svg` | Default-branch commits and new PRs/issues in 28 or 90 days. |
| `analyze-repo-pushes-and-commits-per-month` | `activity.svg` | Daily commits replace monthly pushes. |
| `compose-recent-active-contributors`, `compose-recent-top-contributors`, `compose-contributors`, `analyze-repo-recent-contributors` | `contributors.svg` | Ranks linked GitHub commit authors by default-branch commits within the window. |
| `analyze-repo-issue-open-to-first-responded` | `response.svg` | Shows median first maintainer response for issues and PRs in a small recent sample. |
| `analyze-repo-stars-history`, `analyze-repo-recent-stars` | `stars.svg` | 28 or 90 daily counts from GitHub's aggregate endpoint. |
| Release downloads | `downloads.svg` | New card for total asset downloads per recent release. |

Canonical image URLs use `/widgets/OWNER/REPO/TYPE.svg?days=28&theme=light`. Use `days=90` for a longer window. Release downloads always use the latest eight releases. SVG dimensions and data semantics differ from the frozen PNGs.

Other OSS Insight URLs include issue closure, PR merge or review events, PR size, changed lines, company affiliation, geographic breakdown, time-of-day charts, rankings, and personal or organization-wide widgets. Those layouts are outside the current catalog. Where the metric fits, use the activity, contributors, or first-response card as a manual replacement. Unsupported legacy URLs return 404 so the README can be updated explicitly.
