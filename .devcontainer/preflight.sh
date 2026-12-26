#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.local/bin:$PATH"

failures=0
warnings=0
output_file="$(mktemp)"
trap 'rm -f "$output_file"' EXIT

check() {
  local label="$1"
  shift
  if "$@" >"$output_file" 2>&1; then
    printf 'PASS  %-28s %s\n' "$label" "$(head -n 1 "$output_file")"
  else
    printf 'MISS  %-28s %s\n' "$label" "$(head -n 1 "$output_file" || true)"
    failures=$((failures + 1))
  fi
}
warn_check() {
  local label="$1"
  shift
  if "$@" >"$output_file" 2>&1; then
    printf 'PASS  %-28s %s\n' "$label" "$(head -n 1 "$output_file")"
  else
    printf 'WARN  %-28s %s\n' "$label" "$(head -n 1 "$output_file" || true)"
    warnings=$((warnings + 1))
  fi
}

check "Git" git --version
check "Node 22" node -e 'const v=process.versions.node.split(".")[0]; if(v!=="22") process.exit(1); console.log(process.version)'
check "npm" npm --version
check "Python 3.11" python3.11 --version
check "uv" uv --version
check "Chromium" chromium --version
check "FFmpeg" ffmpeg -version
check "MongoDB replica primary" .venv/bin/python .devcontainer/check-mongo.py
check "Python dependency consistency" uv pip check --python .venv/bin/python
check "MongoDB async driver import" .venv/bin/python -c 'from motor.motor_asyncio import AsyncIOMotorClient; import motor, pymongo; print("Motor "+motor.version+" / PyMongo "+pymongo.version)'
check "Frontend dependencies" test -d frontend/node_modules
check "Frontend lockfile v3" node -e 'const p=require("./frontend/package-lock.json"); if(p.lockfileVersion!==3) process.exit(1); console.log("lockfileVersion "+p.lockfileVersion)'
check "No backend .env" bash -c '! test -f backend/.env'
check "AI provider adapter" .venv/bin/python -c 'import sys; sys.path.insert(0, "backend"); from utils.ai_provider import resolve_ai_provider; print("provider: " + (resolve_ai_provider() or "rules-based fallback"))'

printf '\nDisk: '; df -h . | tail -n 1
printf 'Memory: '; free -h | awk '/Mem:/ {print $2 " total, " $7 " available"}'
printf 'Workspace file count: '; find . -type f -not -path '*/node_modules/*' -not -path '*/.git/*' | wc -l

if (( failures > 0 )); then
  printf '\nWorkspace preflight is incomplete (%s missing checks, %s warnings).\n' "$failures" "$warnings"
  exit 1
fi
if (( warnings > 0 )); then
  printf '\nCore environment ready with %s external dependency warning(s).\n' "$warnings"
else
  printf '\nWorkspace preflight passed.\n'
fi
