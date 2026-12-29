# Task event contract and delivery design

Status: Phase 0 interface decision; persistence and transport are implemented in Phase 7.

- The backend is the source of truth. Events are append-only records within a task and have a monotonically increasing per-task sequence.
- Each event has a UUID event ID, task ID, request ID, timestamp, version, type and payload as defined in `packages/contracts/task-event.schema.json`.
- Clients first fetch an authoritative task snapshot, then subscribe from the snapshot's last sequence. On reconnect, clients request replay after their last applied sequence and fetch a fresh snapshot if replay is unavailable or a gap is detected.
- A command response acknowledges receipt or a state transition; it does not imply that a worker completed or that an event reached every browser.
- Duplicate delivery is allowed. Consumers deduplicate by task ID and sequence. Ordering is guaranteed only within one task, not across tasks.
- Event payloads contain no GitHub tokens, secret values or raw untrusted logs. Logs and artifacts are separate access-controlled resources with redaction.
- An SSE gateway is the initial transport design. The backend checks authentication and tenant authorization on snapshot and stream access and again when permissions change. Exact retention window, heartbeat interval and replay endpoint shape will be finalized with Phase 7 implementation and documented in OpenAPI.
