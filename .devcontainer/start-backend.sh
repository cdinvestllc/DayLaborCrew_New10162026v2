#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/DayLaborCrew
exec bash .devcontainer/with-dev-env.sh bash -lc 'cd /workspaces/DayLaborCrew/backend && ../.venv/bin/python -m uvicorn server:app --host 0.0.0.0 --port 8000 --reload'
