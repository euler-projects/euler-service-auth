#!/usr/bin/env bash
set -euo pipefail

# Resolve paths relative to this script so it works from any CWD. The
# Spring resource root is two levels up (pages/admin -> pages -> user-center).
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
res="$here/../../src/main/resources"

cd "$here"

# Formal/CI builds (EULER_UI_LOCAL unset) stay strictly reproducible via
# `npm ci && npm run build` against published npm packages in package-lock.json.
# Opt-in local debugging against a sibling `euler-ui` checkout:
#   EULER_UI_LOCAL=1 ./pages/admin/build.sh
# (Set EULER_UI_SKIP_BUILD=1 to skip rebuilding local euler-ui if already built.)
if [[ -n "${EULER_UI_LOCAL:-}" ]]; then
  if [[ "$EULER_UI_LOCAL" == "1" || "$EULER_UI_LOCAL" == "true" ]]; then
    euler_ui_candidate="$here/../../../euler-ui"
  else
    euler_ui_candidate="$EULER_UI_LOCAL"
  fi

  if [[ ! -d "$euler_ui_candidate" ]]; then
    echo "Error: local euler-ui directory not found: $euler_ui_candidate" >&2
    exit 1
  fi
  euler_ui_root="$(cd "$euler_ui_candidate" && pwd)"

  if [[ "${EULER_UI_SKIP_BUILD:-0}" != "1" ]]; then
    echo "[build.sh] Building local euler-ui at $euler_ui_root ..."
    pnpm --dir "$euler_ui_root" build
  fi

  if [[ ! -d "$here/node_modules" ]]; then
    npm ci
  fi

  echo "[build.sh] Building admin console against local euler-ui ..."
  EULER_UI_LOCAL="$euler_ui_root" npm run build:local
else
  npm ci
  npm run build
fi

# Clear only what THIS app owns, never the whole static root: the
# sibling `entrance` app keeps its own `assets/entrance/` subtree here.
rm -rf "$res/static/assets/admin"
rm -rf "$res/templates/admin"

mkdir -p "$res/static/assets" "$res/templates/admin"
cp -rp "$here/dist/assets/admin" "$res/static/assets/"
cp -p "$here/dist/index.html" "$res/templates/admin/index.html"
