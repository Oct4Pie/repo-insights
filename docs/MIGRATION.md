# Migrate OSS Insight README widgets

Open `/widgets` on your Repo Insights instance and enter the same `owner/repo`. Copy the `<picture>` snippet into your README. Both URLs use the same snapshot, with separate light and dark rendering. Public data needs no GitHub App installation.

## Replace the image and link

For supported repository widgets, change the host while keeping `/widgets/official/<slug>/thumbnail.png?repo_id=<numeric-id>&color_scheme=dark` or `color_scheme=light`. The compatibility endpoint resolves the numeric ID through GitHub and redirects to the SVG. The old page URL without `/thumbnail.png` redirects to the builder. The original hostname stays under OSS Insight's control, so changing your README is required. Values such as `image_size` and `limit` are ignored by the compatibility endpoint. [Original widget catalog](https://next.ossinsight.io/widgets) · [Original slug definitions](https://github.com/pingcap/ossinsight/blob/main/apps/web/lib/charts-types/widgets.d.ts)

| OSS Insight slug | Repo Insights image | Metric changes |
| --- | --- | --- |
| `compose-activity-trends`, `compose-last-28-days-stats`, `analyze-repo-activity-trends` | `activity.svg` | Default-branch commits and new PRs/issues in 28 or 90 days. |
| `analyze-repo-recent-commits`, `analyze-repo-recent-issues`, `analyze-repo-recent-pull-requests` | `activity.svg` | The matching series appears alongside the other two activity counts. |
| `analyze-repo-pushes-and-commits-per-month` | `activity.svg` | Daily commits replace monthly pushes. |
| `compose-recent-active-contributors`, `compose-recent-top-contributors`, `compose-contributors`, `analyze-repo-recent-contributors`, `analyze-repo-recent-top-contributors` | `contributors.svg` | Ranks linked GitHub commit authors by default-branch commits within the window. |
| `analyze-repo-issue-open-to-first-responded` | `response.svg` | Shows median first maintainer response for issues and PRs in a small sample spread across the window. |
| `analyze-repo-stars-history`, `analyze-repo-recent-stars` | `stars.svg` | 28 or 90 daily counts from GitHub's aggregate endpoint. |
| Release downloads | `downloads.svg` | New card for total asset downloads per recent release. |

Canonical image URLs use `/widgets/OWNER/REPO/TYPE.svg?days=28&theme=light`. Use `days=90` for a longer window. Release downloads always use the latest eight releases. SVG dimensions and data semantics differ from the frozen PNGs.

## Widgets with partial or unavailable replacements

| Archived widget | How to migrate |
| --- | --- |
| `analyze-repo-issue-opened-and-closed` | Use Activity for openings. Closure counts are unavailable. |
| `compose-last-28-days-collaborative-productivity`, `analyze-repo-recent-collaborative-productivity-metrics` | Combine Activity and First response. The composite score and closure statistics are unavailable. |
| `analyze-repo-pull-request-open-to-merged` | Activity shows new PRs and First response shows maintainer replies. Time to merge is unavailable. |
| `analyze-repo-pull-requests-size-per-month`, `analyze-repo-loc-per-month`, `analyze-repo-commits-time-distribution` | Activity shows default-branch commits and PR volume. Size, lines changed, and time-of-day distributions are unavailable. |
| `analyze-repo-company`, `analyze-repo-stars-map` | Use Top contributors or Stars for counts. Company and geographic breakdowns are unavailable. |
| Collection rankings, `compose-user-*`, `analyze-user-*`, and organization widgets | Use repository widgets for individual projects. There is no cross-project, personal or organization-wide chart. |

Unsupported legacy URLs return 404 so the README can be updated explicitly.
