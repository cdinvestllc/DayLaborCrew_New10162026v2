#!/usr/bin/env bash
# Run a development command with a per-Codespace secret and safe local defaults.
set -euo pipefail

if [[ $# -eq 0 ]]; then
  echo "Usage: bash .devcontainer/with-dev-env.sh COMMAND [ARG ...]" >&2
  exit 2
fi

state_dir="${XDG_STATE_HOME:-$HOME/.local/state}/daylaborcrew"
secret_file="$state_dir/dev-jwt-secret"
mkdir -p "$state_dir"
chmod 700 "$state_dir"

if [[ ! -s "$secret_file" ]]; then
  umask 077
  python3.11 -c 'import secrets; print(secrets.token_urlsafe(48))' > "$secret_file"
  chmod 600 "$secret_file"
fi

export JWT_SECRET_KEY="$(cat "$secret_file")"
export JWT_EXPIRE_HOURS="${JWT_EXPIRE_HOURS:-1}"
export TRUSTED_PROXY_HOPS="${TRUSTED_PROXY_HOPS:-0}"
export MONGO_URL="${MONGO_URL:-mongodb://mongo:27017/daylaborcrew_dev?replicaSet=rs0}"
export DB_NAME="${DB_NAME:-daylaborcrew_dev}"
export EMERGENT_LLM_KEY="${EMERGENT_LLM_KEY:-}"
# Groq is optional; store GROQ_API_KEY in Codespaces Secrets, never in this file.
export AI_PROVIDER="${AI_PROVIDER:-auto}"
export VERIFIED_BADGE_SALES_ENABLED=false
export VERIFIED_BADGE_IDENTITY_REVIEW_ENABLED=false

if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
  frontend_origin="https://$CODESPACE_NAME-3000.$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
  export VITE_BACKEND_URL="https://$CODESPACE_NAME-8000.$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
  export CORS_ORIGINS="$frontend_origin,http://localhost:3000,http://127.0.0.1:3000"
else
  export VITE_BACKEND_URL="${VITE_BACKEND_URL:-http://localhost:8000}"
  export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:3000,http://127.0.0.1:3000}"
fi

# Do not inherit production or sandbox payment credentials into this workspace.
unset STRIPE_API_KEY STRIPE_WEBHOOK_SECRET PAYPAL_CLIENT_ID PAYPAL_CLIENT_SECRET SQUARE_ACCESS_TOKEN SQUARE_APPLICATION_ID SQUARE_LOCATION_ID VAPID_PRIVATE_KEY || true

exec "$@"
