# Phase 2 backend and database work

Status: started; not complete.

## Implemented foundation

- GitHub App JWT signing with RS256 and eight-minute expiry.
- On-demand installation-token exchange helper; token is returned only to server code.
- HMAC-SHA256 webhook signature verification with constant-time comparison.
- Bounded webhook body, idempotent delivery records, and installation suspend/delete status handling.
- Prisma models and an additive migration for installations, connected repositories, and webhook deliveries.
- Owner/admin installation start endpoint with hashed, ten-minute, single-use state bound to the user and workspace.
- Authenticated callback verifies installation metadata with GitHub before persisting the workspace association.
- Workspace-scoped repository discovery and selection, short-lived server-side installation tokens, and audit events.
- Branch and commit discovery for selected repositories.
- Repository-scoped token use for GitHub reads and writes, `codex/` branch creation, non-force commits with bounded text payloads, and a block on `.github/workflows` writes.
- Pull request creation/status lookup and audit records for branch, commit, PR, and repository actions.
- Webhook handling for installation suspension/removal and removal of repository access.

## Remaining Phase 2 work

- Verify the database-backed callback state, repository, branch/commit, pull request, webhook duplicate-delivery, repository-removal, and suspension tests against PostgreSQL in CI.
- Configure the real GitHub App and verify callback and webhook delivery end to end.

The local API check, monorepo build, and unit tests pass. Two database integration tests skip because local PostgreSQL is unavailable; database-backed Phase 2 assertions are present for CI. No live GitHub App has been configured or tested.
