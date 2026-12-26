#!/usr/bin/env bash
set -uo pipefail
export PATH="$HOME/.local/bin:$PATH"

failures=0
warnings=0
check() {
  local label="$1" command="$2"
  if eval "$command" >/tmp/dlc-check.out 2>&1; then
    printf 'PASS  %-28s %s\n' "$label" "$(head -n 1 /tmp/dlc-check.out)"
  else
    printf 'MISS  %-28s %s\n' "$label" "$(head -n 1 /tmp/dlc-check.out)"
    failures=$((failures + 1))
  fi
}
warn_check() {
  local label="$1" command="$2"
  if eval "$command" >/tmp/dlc-check.out 2>&1; then
    printf 'PASS  %-28s %s\n' "$label" "$(head -n 1 /tmp/dlc-check.out)"
  else
    printf 'WARN  %-28s %s\n' "$label" "$(head -n 1 /tmp/dlc-check.out)"
    warnings=$((warnings + 1))
  fi
}

check "Git" 'git --version'
check "Node 22" 'node -e "const v=process.versions.node.split(\".\")[0]; if(v!==\"22\") process.exit(1); console.log(process.version)"'
check "npm" 'npm --version'
check "Python 3.11" 'python3.11 --version'
check "uv" 'uv --version'
check "Chromium" 'chromium --version'
check "FFmpeg" 'ffmpeg -version'
check "MongoDB replica primary" '.venv/bin/python -c "import os; from pymongo import MongoClient; c=MongoClient(os.getenv(\"MONGO_URL\", \"mongodb://mongo:27017/daylaborcrew_dev?replicaSet=rs0\"), serverSelectionTimeoutMS=3000); assert c.admin.command(\"hello\").get(\"isWritablePrimary\')"'
check "Python dependency consistency" 'uv pip check --python .venv/bin/python'
check "Frontend dependencies" 'test -d frontend/node_modules'
check "Frontend lockfile v3" 'node -e "const p=require(\"./frontend/package-lock.json\"); if(p.lockfileVersion!==3) process.exit(1); console.log(\"lockfileVersion \"+p.lockfileVersion)"'
check "No backend .env" '! test -f backend/.env'
warn_check "Emergent private SDK" '.venv/bin/python -c "import emergentintegrations"'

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
