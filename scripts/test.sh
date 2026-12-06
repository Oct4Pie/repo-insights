#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
mkdir -p .local
run_dir="$(mktemp -d "$root/.local/test.XXXXXXXX")"
project="repo-insights-$(basename "$run_dir" | tr '[:upper:].' '[:lower:]-')"
compose=(docker compose --env-file /dev/null -p "$project" -f scripts/compose.test.yaml)
database_started=false

cleanup() {
  local result=$?
  trap - EXIT
  if "$database_started"; then
    "${compose[@]}" down --volumes || result=1
  fi
  rm -rf "$run_dir"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

setup_java() {
  if [[ -z "${JAVA_HOME:-}" && "$(uname -s)" == Darwin ]]; then
    if ! JAVA_HOME="$(/usr/libexec/java_home -F -v 17 2>/dev/null)" || [[ -z "$JAVA_HOME" ]]; then
      JAVA_HOME="$(brew --prefix openjdk@17)/libexec/openjdk.jdk/Contents/Home"
    fi
    export JAVA_HOME
  fi
  if [[ -n "${JAVA_HOME:-}" ]]; then
    export PATH="$JAVA_HOME/bin:$PATH"
  fi
  local java_version
  java_version="$(java -version 2>&1)"
  if [[ "$java_version" != *'version "17.'* ]]; then
    echo 'Install JDK 17 and make it the active JDK.' >&2
    exit 1
  fi
}

test_web() {
  export PLAYWRIGHT_BROWSERS_PATH="$root/.local/playwright"
  export NEXT_TELEMETRY_DISABLED=1 GITHUB_MODE=fixture SMTP_URL= FCM_PROJECT_ID=
  export DB_POOL_SIZE=10 SPIKE_MULTIPLIER=2
  export E2E_ORIGIN
  E2E_ORIGIN="$(node -e '
    const server = require("node:net").createServer();
    server.listen(0, "127.0.0.1", () => {
      console.log("http://127.0.0.1:" + server.address().port);
      server.close();
    });
  ')"
  (
    cd app
    npm ci --no-audit --no-fund
    npx playwright install chromium
  )

  database_started=true
  "${compose[@]}" up --detach --wait --wait-timeout 90
  local address
  address="$("${compose[@]}" port postgres 5432)"
  export DATABASE_URL="postgres://postgres:local-insights@$address/insights_test"
  # Override both URLs so a developer's app/.env.local (e.g. a linked Neon branch) is never used by tests.
  export DATABASE_URL_UNPOOLED="$DATABASE_URL"
  (
    cd app
    npm run migrate
    npm run lint
    npm run typecheck
    npm test
    npm run e2e
  )
  "${compose[@]}" down --volumes
  database_started=false
}

test_pipeline() (
  setup_java
  export DBT_SEND_ANONYMOUS_USAGE_STATS=false DAGSTER_DISABLE_TELEMETRY=1
  cd pipeline
  if [[ ! -x .venv/bin/python ]]; then
    python3.12 -m venv .venv
  fi
  if ! .venv/bin/python -m pip --version >/dev/null 2>&1; then
    .venv/bin/python -m ensurepip
  fi
  .venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt
  .venv/bin/ruff check .
  .venv/bin/python -m pytest -q --basetemp "$run_dir/pytest"
)

test_android() (
  setup_java
  if [[ -z "${ANDROID_HOME:-}" ]]; then
    if [[ -d "$root/.local/android-sdk" ]]; then
      export ANDROID_HOME="$root/.local/android-sdk"
    elif [[ "$(uname -s)" == Darwin ]]; then
      export ANDROID_HOME="$HOME/Library/Android/sdk"
    else
      export ANDROID_HOME="$HOME/Android/Sdk"
    fi
  fi
  if [[ ! -d "$ANDROID_HOME/platforms/android-35" || ! -d "$ANDROID_HOME/build-tools/35.0.0" ]]; then
    echo "Install Android SDK platform 35 and build-tools 35.0.0 in $ANDROID_HOME." >&2
    exit 1
  fi
  export GRADLE_USER_HOME="$root/.local/gradle-home"
  export FCM_PROJECT_ID= FCM_APP_ID= FCM_SENDER_ID= FCM_API_KEY=
  cd android
  ./gradlew --no-daemon assembleDebug testDebugUnitTest lintDebug
)

case "${TEST_PART:-all}" in
  all) test_web; test_pipeline; test_android ;;
  web) test_web ;;
  pipeline) test_pipeline ;;
  android) test_android ;;
  *) echo "Unknown TEST_PART: $TEST_PART" >&2; exit 2 ;;
esac
