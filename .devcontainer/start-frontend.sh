#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/DayLaborCrew

if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
  export VITE_BACKEND_URL="https://$CODESPACE_NAME-8000.$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
else
  export VITE_BACKEND_URL="${VITE_BACKEND_URL:-http://localhost:8000}"
fi
export ENABLE_HEALTH_CHECK=true
exec npm --prefix frontend start
