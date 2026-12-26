# DayLaborCrew cloud development in GitHub Codespaces

This Dev Container is for isolated development and testing. It does not deploy to Emergent or use production data.

## Create the Codespace

1. Open the repository branch chatgpt/codespaces-bootstrap in GitHub.
2. Select Code, then Codespaces, then create a Codespace on this branch.
3. Choose at least 4 CPU cores and 16 GB RAM if your account offers that machine. Review any charge shown by GitHub.
4. Allow the first Dev Container build and post-create setup to finish.
5. The post-start command initializes the private MongoDB 7 replica set and runs the preflight checks.

## Start services and tests

Use Terminal, then Run Task:

- DayLaborCrew: MongoDB initialize / repair
- DayLaborCrew: MongoDB diagnostics
- DayLaborCrew: Environment preflight
- DayLaborCrew: Start backend
- DayLaborCrew: Start frontend
- DayLaborCrew: Run backend tests

## Isolation and credentials

- MongoDB 7 runs only on the private Compose network. Its data is stored in a Codespace-only Docker volume; no MongoDB port is published.
- The MongoDB repair task refuses any host other than mongo:27017, any DB other than daylaborcrew_dev, any URI credentials, or a replica set with more than one member. It may initialize the one-member development replica set or correct its advertised hostname. It never drops collections or removes the volume.
- The configured database is daylaborcrew_dev. Never point this environment at production or import production user/payment records.
- A random development-only JWT_SECRET_KEY is stored under the Codespace home directory, outside the repository.
- Stripe, PayPal, Square and VAPID credentials are unset. Verified Badge checkout and review are disabled.
- Do not paste production secrets into Codespaces settings, files or terminals.
- AI providers are optional at backend startup. Job matching always has a deterministic rules-based fallback.
- Groq is supported through the existing pinned OpenAI Python client and Groq's OpenAI-compatible endpoint; no extra SDK install is required. In Codespaces, add `GROQ_API_KEY` under the repository or Codespaces secrets settings. Never place the key in a committed file or paste it into chat.
- `AI_PROVIDER=auto` (default) prefers Groq when `GROQ_API_KEY` is present and otherwise uses the existing Emergent provider when its private SDK and key are available. Set `AI_PROVIDER=groq`, `emergent`, or `none` to select explicitly. `GROQ_MODEL` can override the default `llama-3.3-70b-versatile` model.
- Setup still attempts the approved Emergent SDK install for compatibility. If it is unavailable, the backend can start; Groq can provide AI features or the app can run with rules-based matching.

## Resources

Use at least 4 vCPUs and 16 GB RAM where available. The workspace is limited to 3 CPUs / 10 GB and MongoDB to 0.75 CPU / 3 GB. A 64-GB storage target is recommended.

Codespaces is a persistent remote development workspace, not a production or always-on deployment server. GitHub remains the durable source of truth.
