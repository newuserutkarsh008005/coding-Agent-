# Phase 0 foundation status

Status: **in progress**. Do not start Phase 1 under the current one-phase-at-a-time rule until the Phase 0 exit gate is reviewed.

## Implemented

- pnpm/Turborepo workspace and TypeScript API package.
- Process liveness endpoint with request IDs and standard response/error envelopes.
- OpenAPI and versioned task-event schema baseline.
- Prisma/PostgreSQL package with an empty baseline migration and migration conventions.
- Backend runtime ADR, architecture boundaries, threat model, local development instructions, and a CI workflow definition.

## Verified locally

- `pnpm check`: passed for API TypeScript, contract validation, and Prisma schema validation using a writable local Prisma engine cache.
- `pnpm build`: passed for all three workspace packages.
- `pnpm test`: passed; API tests 2/2 and contract validation passed.
- JSON and YAML parsing: passed with local Python/Ruby checks.
- Git repository exists on branch `phase-0-foundation`; `pnpm-lock.yaml` exists.

## Not verified or complete

- PostgreSQL `initdb` failed in this sandbox because shared-memory creation is denied (`shmget: Operation not permitted`). The baseline migration has not been applied to a test database locally.
- Git staging from this workspace failed because writing `.git/index.lock` is denied. The branch exists, but the new files are untracked and no commit has been made.
- Socket binding is denied in this environment (`listen EPERM`), so the API route was tested by invoking the handler directly. An HTTP-level smoke test remains open.
- The Phase 0 frontend foundation, identity provider/session and role decisions, supported repository stack, worker and AI provider choices, cost/terms verification, and several security decisions remain open. Tenant boundary and task-event delivery designs are documented.
- The CI workflow is authored but has not run. It is configured to apply the baseline migration to a disposable PostgreSQL service. No deployment or production verification is claimed.

The next review must run dependency-backed checks and migrations against a disposable PostgreSQL database, complete frontend and remaining design decisions, and inspect CI evidence before marking Phase 0 complete.
