#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/DayLaborCrew
exec bash .devcontainer/with-dev-env.sh bash -lc 'cd /workspaces/DayLaborCrew/backend && ../.venv/bin/python -m pytest -q'
