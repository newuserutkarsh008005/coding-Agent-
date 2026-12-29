# ADR 0003: Phase 1 sessions and workspace roles

Status: accepted for backend/database implementation, 2026-12-29

## Decision

- Store Better Auth sessions in PostgreSQL through the Prisma adapter. Disable session cookie caching so revocation is checked against server state on each protected request.
- Use host-only, HTTP-only, Secure cookies in production. Keep frontend and API under one site through a same-origin route/proxy when deployed; do not rely on cross-site browser cookies.
- Keep OAuth sign-in separate from GitHub App installation. Disable implicit account linking; link an OAuth identity only through an authenticated, explicit flow.
- Workspace roles are `OWNER`, `ADMIN`, and `MEMBER`. OWNER manages ownership and deletion, ADMIN manages members and projects, MEMBER can view and create authorized tasks. The backend authorizes every action against current membership; UI visibility is informational.
- An organization owns workspaces. Projects belong to workspaces. Invitations are scoped to one workspace, one email address and one role, with expiry, one-time acceptance and revocation.
- Deactivation immediately denies new API access and revokes all active sessions. Account deletion is a separate request, requires ownership transfer or organization closure, and is scheduled after a 30-day recovery window. At deletion, authentication records and personal profile data are purged; tenant-owned engineering/audit records are retained without the user's profile identity where required for workspace integrity. Do not promise legal retention periods until reviewed for launch jurisdictions.

## Consequences

The additional database read on protected requests is acceptable for the 10-user beta and makes revocation behavior clear. Role changes and membership removal take effect on the next server authorization check. These rules require cross-tenant, revoked-session, role and invitation tests before Phase 1 is complete.
