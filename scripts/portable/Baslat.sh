#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_ROOT"

PORT=4173
while lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done

URL="http://127.0.0.1:${PORT}/"
echo "============================================================"
echo "  Kara Altinin Pesinde - Hacivat ve Karagoz"
echo "  Sunucu hazir: $URL"
echo "  Kapatmak icin Ctrl+C tuslarina basin."
echo "============================================================"

if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "$URL") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "$URL") &
fi

if command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v python >/dev/null 2>&1; then
  exec python -m http.server "$PORT" --bind 127.0.0.1
else
  echo "HATA: Python bulunamadi. Lutfen python3 kurun veya bir web sunucusu ile acin."
  exit 1
fi
