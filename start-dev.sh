#!/usr/bin/env bash
# Launches AI Engine (:8000), Node Backend (:5000), and React PWA (:5173) on macOS/Linux.
set -e

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

for dir in ai-engine backend frontend; do
  if [ ! -f "$ROOT/$dir/.env" ] && [ -f "$ROOT/$dir/.env.example" ]; then
    cp "$ROOT/$dir/.env.example" "$ROOT/$dir/.env"
  fi
done

if [ ! -d "$ROOT/ai-engine/.venv" ]; then
  python3 -m venv "$ROOT/ai-engine/.venv"
  "$ROOT/ai-engine/.venv/bin/pip" install -r "$ROOT/ai-engine/requirements.txt"
fi

[ -d "$ROOT/backend/node_modules" ] || npm --prefix "$ROOT/backend" install
[ -d "$ROOT/frontend/node_modules" ] || npm --prefix "$ROOT/frontend" install

cleanup() {
  echo ""
  echo "Stopping Coercion Shield services..."
  kill $AI_PID $BE_PID $FE_PID 2>/dev/null || true
}
trap cleanup EXIT INT TERM

(cd "$ROOT/ai-engine" && ./.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000) &
AI_PID=$!

(cd "$ROOT/backend" && node src/server.js) &
BE_PID=$!

(cd "$ROOT/frontend" && npm run dev) &
FE_PID=$!

echo "Coercion Shield running:"
echo "  Frontend : http://localhost:5173"
echo "  Backend  : http://localhost:5000/api/health"
echo "  AI Engine: http://localhost:8000/ai/health"

wait
