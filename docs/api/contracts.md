# API and event contract baseline

The Phase 0 API defines only `GET /v1/health`. It reports process liveness, not readiness of the database, queue, workers or GitHub. The OpenAPI source is `packages/contracts/openapi.yaml`.

Responses use `{ data, meta }` for success and `{ error, meta }` for failure. `meta.requestId` is required. Task-related responses and events will include a task ID. Future mutating commands must specify idempotency behavior and server authorization; future list routes must define pagination, filtering and sorting before use.

The version 1 task event schema is `packages/contracts/task-event.schema.json`. Its sequence is per task. Storage, replay window, delivery transport, and event type vocabulary are still Phase 0 design decisions. Do not implement a client against assumed delivery semantics.

API and event contract changes require backend/frontend review and validation in CI. A frontend fixture is not proof that its backend operation exists.

## Phase 2 GitHub connection endpoints

- `POST /v1/workspaces/{workspaceId}/github` — owner/admin only; returns a GitHub App install URL and a ten-minute single-use state. The database stores only the state hash.
- `GET /v1/github/installations/callback?installation_id={id}&state={opaque}` — requires the initiating authenticated user; verifies the installation with the GitHub App API, consumes state once, and records the workspace association.
- `GET /v1/workspaces/{workspaceId}/github/repositories` — owner/admin only; returns repositories visible to an active installation. Installation tokens remain server-side.
- `POST /v1/workspaces/{workspaceId}/github/repositories` with `{ "repositoryId": "numeric GitHub repository ID" }` — owner/admin only; confirms visibility through GitHub and stores the selected repository plus an audit event.
- `GET /v1/workspaces/{workspaceId}/github/repositories/{connectedRepositoryId}/branches` and `GET .../commits?branch={name}` — owner/admin only; use a token restricted to that selected repository.
- `POST .../branches` with `{ "branchName": "codex/...", "baseBranch": "..." }` — creates only `codex/` branches.
- `POST .../commits` with `{ "branch": "codex/...", "message": "...", "files": [{ "path": "...", "content": "..." }] }` — pushes a non-force commit to an existing `codex/` branch; limits the request to 50 files/1 MiB and rejects `.github/workflows` writes.
- `POST .../pulls` with `{ "title": "...", "head": "codex/...", "base": "...", "body": "..." }` and `GET .../pulls?number={n}` — creates and reads pull requests. No protected branch is directly updated.
- `POST /v1/github/webhooks` — public GitHub delivery endpoint; requires a valid HMAC signature and delivery ID. Duplicate delivery IDs return accepted without repeating processing.

Repository discovery follows GitHub pagination up to a 5,000-repository safety limit. Client pagination is not implemented yet.
