# DayLaborCrew cloud development in GitHub Codespaces

This Dev Container is for isolated development and testing. It does not deploy to Emergent or use production data.

## Create the Codespace

1. Open the repository branch chatgpt/codespaces-bootstrap in GitHub.
2. Select Code, then Codespaces, then create a Codespace on this branch.
3. Choose at least 4 CPU cores and 16 GB RAM if your account offers that machine. Review any charge shown by GitHub.
4. Allow the first Dev Container build and post-create setup to finish.
5. The post-start command initializes the private MongoDB 7 replica set and runs the preflight checks.

## Start the application

Open two VS Code terminals:

- Terminal 1: bash .devcontainer/start-backend.sh
- Terminal 2: bash .devcontainer/start-frontend.sh

Open the forwarded port 3000 URL. The frontend startup script detects the Codespaces URL for the backend.

Run backend tests with bash .devcontainer/run-backend-tests.sh.

## Isolation and credentials

- MongoDB 7 runs only on the private Compose network. Its data is stored in a Codespace-only Docker volume; no MongoDB port is published.
- The configured database is daylaborcrew_dev. Never point this environment at production or import production user/payment records.
- A random development-only JWT_SECRET_KEY is stored under the Codespace home directory, outside the repository.
- Stripe, PayPal, Square and VAPID credentials are unset. Verified Badge checkout and review are disabled.
- Do not paste production secrets into Codespaces settings, files or terminals.
- The backend imports the private emergentintegrations==0.1.0 SDK. Setup attempts its installation but does not fabricate a replacement if the private package is unavailable. An approved vendor distribution is required for full backend startup if public PyPI cannot supply it.

## Resources

Use at least 4 vCPUs and 16 GB RAM where available. The workspace is limited to 3 CPUs / 10 GB and MongoDB to 0.75 CPU / 3 GB. A 64-GB storage target is recommended.

Codespaces is a remote development workspace, not a production or always-on deployment server. GitHub remains the durable source of truth.
