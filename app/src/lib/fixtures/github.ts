export default {
  views: [82, 94, 77, 103, 98, 120, 106, 117, 104, 130, 139, 121, 160, 212],
  clones: [8, 9, 7, 12, 10, 14, 9, 15, 14, 17, 19, 12, 15, 26],
  referrers: [
    { referrer: "github.com", count: 390, uniques: 201 },
    { referrer: "news.ycombinator.com", count: 242, uniques: 169 },
    { referrer: "google.com", count: 183, uniques: 91 },
  ],
  paths: [
    { path: "/demo/Archify", title: "Archify", count: 628, uniques: 310 },
    {
      path: "/demo/Archify/releases",
      title: "Releases",
      count: 244,
      uniques: 126,
    },
  ],
  releases: [
    { assets: [{ id: 42, name: "desktop.zip", download_count: 204 }] },
  ],
  failureResponses: {
    primary: {
      status: 403,
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "4102444800",
      },
    },
    secondary: { status: 429, headers: { "retry-after": "120" } },
    transient: { status: 502, headers: {} },
  },
} as const;
