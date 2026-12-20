#!/usr/bin/env bash
# Build the Angular UI and copy it into backend/static/app for the Python backend to serve at /app/.
#   SKIP_INSTALL=1  skip `npm ci` (fast local rebuilds)
#   UI_PROJECT=...  Angular project name in angular.json (default: frontend)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND="$ROOT/frontend"
TARGET="$ROOT/backend/static/app"
PROJECT="${UI_PROJECT:-frontend}"

if [[ "${SKIP_INSTALL:-0}" != "1" ]]; then
  echo "▶ Installing frontend dependencies"
  ( cd "$FRONTEND" && npm ci )
fi

echo "▶ Building Angular (production, base-href /app/)"
( cd "$FRONTEND" && npx ng build --configuration production --base-href /app/ )

DIST="$FRONTEND/dist/$PROJECT/browser"
[[ -f "$DIST/index.html" ]] || { echo "✖ Build output not found at $DIST" >&2; exit 1; }

echo "▶ Copying $DIST → $TARGET"
rm -rf "$TARGET"
mkdir -p "$TARGET"
cp -R "$DIST/." "$TARGET/"

echo "✔ UI ready. Start the backend (cd backend && uv run langgraph dev) and open http://localhost:2024/app/"
