#!/usr/bin/env bash
# Prepares the Grafana dashboard for the local stack (profile `observability`).
#
# deploy/grafana/jarvis-overview.json is written for Grafana's import dialog, where ${DS_PROM} and
# ${DS_LOKI} are filled in by hand. Provisioning does not fill them in, so this copies the file and
# replaces the placeholders with the fixed uids of deploy/observability/grafana/provisioning/datasources.
# The output is generated and git-ignored.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/deploy/grafana/jarvis-overview.json"
OUT_DIR="$ROOT/deploy/observability/generated/dashboards"

mkdir -p "$OUT_DIR"
sed -e 's/\${DS_PROM}/jarvis-prometheus/g' -e 's/\${DS_LOKI}/jarvis-loki/g' "$SRC" > "$OUT_DIR/jarvis-overview.json"

if grep -q '\${DS_' "$OUT_DIR/jarvis-overview.json"; then
  echo "prepare-dashboard: a placeholder is left in the dashboard" >&2
  exit 1
fi
echo "prepare-dashboard: wrote $OUT_DIR/jarvis-overview.json"
