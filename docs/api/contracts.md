# API and event contract baseline

The Phase 0 API defines only `GET /v1/health`. It reports process liveness, not readiness of the database, queue, workers or GitHub. The OpenAPI source is `packages/contracts/openapi.yaml`.

Responses use `{ data, meta }` for success and `{ error, meta }` for failure. `meta.requestId` is required. Task-related responses and events will include a task ID. Future mutating commands must specify idempotency behavior and server authorization; future list routes must define pagination, filtering and sorting before use.

The version 1 task event schema is `packages/contracts/task-event.schema.json`. Its sequence is per task. Storage, replay window, delivery transport, and event type vocabulary are still Phase 0 design decisions. Do not implement a client against assumed delivery semantics.

API and event contract changes require backend/frontend review and validation in CI. A frontend fixture is not proof that its backend operation exists.
