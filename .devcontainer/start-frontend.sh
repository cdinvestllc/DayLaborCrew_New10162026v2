#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/DayLaborCrew

# Vite 8.4+ stores process locks in <cacheDir>/lock. This project does not
# override cacheDir, so Vite's default is frontend/node_modules/.vite/lock.
# Vite's PID check can see a zombie as alive; remove only matching dev locks
# whose recorded PID is conclusively in Linux zombie state.
lock_dir="/workspaces/DayLaborCrew/frontend/node_modules/.vite/lock"
if [[ -d "$lock_dir" ]]; then
  python3.11 - "$lock_dir" "/workspaces/DayLaborCrew/frontend" <<'PY'
import json
import pathlib
import sys

lock_dir = pathlib.Path(sys.argv[1])
expected_root = pathlib.Path(sys.argv[2]).resolve()

for lock_path in sorted(lock_dir.glob("*.json")):
    try:
        record = json.loads(lock_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        continue
    if not isinstance(record, dict):
        continue

    if record.get("command") != "dev":
        continue
    recorded_root = record.get("root")
    if not isinstance(recorded_root, str):
        continue
    try:
        if pathlib.Path(recorded_root).resolve() != expected_root:
            continue
    except (OSError, RuntimeError):
        continue

    pid = record.get("pid")
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        continue

    # Linux /proc/<pid>/stat reports process state after the final ')'.
    try:
        stat = pathlib.Path(f"/proc/{pid}/stat").read_text(encoding="utf-8")
        closing_paren = stat.rfind(")")
        state = stat[closing_paren + 2 : closing_paren + 3] if closing_paren >= 0 else ""
    except (FileNotFoundError, PermissionError, OSError):
        # Let Vite remove ordinary dead-PID locks itself.
        continue

    if state == "Z":
        try:
            lock_path.unlink()
            print(f"Removed stale Vite dev lock for zombie PID {pid}: {lock_path.name}")
        except FileNotFoundError:
            pass
        except OSError as exc:
            print(f"Could not remove stale Vite lock {lock_path.name}: {exc}", file=sys.stderr)
            raise
PY
fi

if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
  # Browser requests stay same-origin on port 3000; Vite proxies them to private port 8000.
  export VITE_BACKEND_URL=""
else
  export VITE_BACKEND_URL="${VITE_BACKEND_URL:-http://localhost:8000}"
fi
export ENABLE_HEALTH_CHECK=true
exec npm --prefix frontend start
