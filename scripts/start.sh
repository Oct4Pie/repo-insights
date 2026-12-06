#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Select a free loopback web port and share its origin with the app.
export WEB_PORT="${WEB_PORT:-$(node --input-type=module -e '
  import {createServer} from "node:net";
  const server = createServer().listen(0, "127.0.0.1", () => {
    console.log(server.address().port);
    server.close();
  });
')}"
export APP_ORIGIN="${APP_ORIGIN:-http://127.0.0.1:$WEB_PORT}"
project="${COMPOSE_PROJECT_NAME:-repo-insights-local-$PPID}"
compose=(docker compose --env-file /dev/null --project-name "$project")
echo "Repo Insights will be available at $APP_ORIGIN/widgets"
echo "Compose project: $project"
trap '"${compose[@]}" down' EXIT
"${compose[@]}" up --build
