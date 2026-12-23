#!/usr/bin/env sh
# Maeda — start on this machine. First run seeds the demo data if the DB is empty.
set -e
cd "$(dirname "$0")"
export MAEDA_DB="${MAEDA_DB:-./data/maeda.db}"
if [ ! -f "$MAEDA_DB" ]; then
  echo "first run: creating demo data…"
  node --no-warnings src/seed.js
fi
exec node --no-warnings src/server.js
