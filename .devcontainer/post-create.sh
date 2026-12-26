#!/usr/bin/env bash
set -euo pipefail
cd /workspaces/DayLaborCrew

node --version
npm --version
python3.11 --version

# Keep uv bootstrap in a user-owned venv; do not mutate system Python.
uv_home="$HOME/.local/share/daylaborcrew-uv"
if ! command -v uv >/dev/null 2>&1; then
  python3.11 -m venv "$uv_home"
  "$uv_home/bin/python" -m pip install --upgrade pip uv
  mkdir -p "$HOME/.local/bin"
  ln -sf "$uv_home/bin/uv" "$HOME/.local/bin/uv"
  ln -sf "$uv_home/bin/uvx" "$HOME/.local/bin/uvx"
fi
export PATH="$HOME/.local/bin:$PATH"

uv venv .venv --python python3.11

# The Emergent SDK is distributed outside public PyPI. Install public pins first.
public_requirements="$(mktemp)"
trap 'rm -f "$public_requirements"' EXIT
grep -v '^emergentintegrations==' backend/requirements.txt > "$public_requirements"
uv pip install --python .venv/bin/python -r "$public_requirements"

if ! uv pip install --python .venv/bin/python 'emergentintegrations==0.1.0'; then
  echo "NOTICE: Optional Emergent provider SDK is unavailable from public PyPI." >&2
  echo "Backend startup remains available; configure GROQ_API_KEY for Groq or use deterministic matching without an AI provider." >&2
fi

npm ci --prefix frontend --legacy-peer-deps
bash .devcontainer/with-dev-env.sh true

cat <<'NOTICE'
DayLaborCrew cloud dependencies installed.
MongoDB is isolated to the daylaborcrew-mongo-dev Docker volume.
The development JWT key is stored outside the repository.
Payment credentials are unset; Verified Badge checkout and review are disabled.
NOTICE
