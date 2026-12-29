# Phase 1 backend and database work

Status: in progress; Phase 1 is not complete. Better Auth is configured for GitHub and passwordless email, its handler is mounted at `/v1/auth/*`, the Brevo adapter is tested, and the reviewed Prisma schema/migration contains identity and tenant tables. Email sign-in was verified manually; GitHub OAuth initiation and tenant lifecycle checks run in CI.

1. Add the pinned Better Auth dependency and generate/review its Prisma schema with the selected GitHub and magic-link configuration. Create a reviewed additive migration. Keep Brevo API credentials out of source and logs.
2. Implement API auth routes with database-backed sessions, explicit account linking, sign-out and session revocation. Verify email sender and GitHub OAuth configuration before live sign-in tests.
3. Add organization, workspace, project, membership, invitation and audit models with tenant-scoped constraints and indexes. Use server-generated IDs and hashed invitation tokens.
4. Implement server-side resource authorization and versioned identity/workspace/project APIs. Use idempotency for invitation and creation commands; rate-limit auth-sensitive endpoints.
5. Test cross-tenant denial, role matrix, revoked sessions, invitation expiry/reuse, authentication failures and migration behavior against a disposable PostgreSQL database.

The frontend Phase 1 workstream is separate. Backend Phase 1 completion requires real contract integration and the roadmap's Phase 1 exit criteria; none are claimed yet.

## Evidence and remaining work

- Local `pnpm check`, `pnpm build`, and `pnpm test` passed after this schema change. Six API tests passed.
- Generated migration SQL matches a fresh Prisma diff from an empty database to the current schema.
- GitHub Actions run `52524956292` completed successfully after commit `15ffec1`. It applied the migration to disposable PostgreSQL, then passed check, build, and test.
- GitHub Actions run `52531348695` completed successfully after commit `73c55d0`. It applied the migration and passed check, build, and test with auth configuration isolated from unit tests.
- The user verified passwordless email sign-in against the configured database: the magic-link request returned success, the link opened the API callback, and `GET /v1/me` returned the authenticated account. The response was then changed to omit email; that privacy change is included in the passing run.
- Added a PostgreSQL-backed API integration test covering workspace tenant denial, member role limits, invitation email ownership, single-use acceptance and audit creation. It skips when PostgreSQL is unavailable locally and runs in CI after the disposable service migration.
- Extended CI integration coverage to invitation expiry/revocation, role promotion/demotion, member removal, account deactivation, session revocation, deactivation audit, and GitHub OAuth initiation.
- Full GitHub OAuth callback with a real configured GitHub OAuth app and real invitation email delivery remain provider-level smoke checks. Account deletion scheduling remains open; deactivation and immediate session revocation are implemented.
- The existing Phase 0 CI workflow applies all migrations to a disposable PostgreSQL service when these changes are pushed. A passing run will verify migration application, not the remaining Phase 1 behavior.
