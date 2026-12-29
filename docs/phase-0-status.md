# Phase 0 foundation status

Status: **product-wide Phase 0 in progress**. The backend/database foundation is verified; its remaining cross-workstream gates are tracked below.

The backend/database Phase 0 foundation has passed its local checks and the initial CI run. Frontend and product-wide decisions are tracked separately. Backend/database Phase 1 design has begun under the user's clarified workstream scope; no Phase 1 feature has been implemented or verified.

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
- Git repository exists on branch `main`; `pnpm-lock.yaml` exists.
- GitHub Actions run `52522173506` for the Phase 0 foundation workflow completed with `success`, as reported by the repository owner. The workflow includes Prisma migration deployment to its disposable PostgreSQL service.

## Not verified or complete

- PostgreSQL `initdb` failed in this sandbox because shared-memory creation is denied (`shmget: Operation not permitted`). The baseline migration has not been applied to a test database locally; the successful CI run exercised it against the CI PostgreSQL service.
- Git writes from this workspace remain restricted. The owner created and pushed the initial commit on `main`.
- Socket binding is denied in this environment (`listen EPERM`), so the API route was tested by invoking the handler directly. An HTTP-level smoke test remains open.
- The Phase 0 frontend foundation, session and role details, supported repository stack, worker and AI provider choices, cost/terms verification, and several security decisions remain open. ADR 0002 selects Better Auth and Brevo for GitHub and passwordless email sign-in; tenant boundary and task-event delivery designs are documented.
- CI passed on the initial commit, but later documentation updates have not run through CI. No deployment or production verification is claimed.

The next review must run dependency-backed checks and migrations against a disposable PostgreSQL database, complete frontend and remaining design decisions, and inspect CI evidence before marking Phase 0 complete.
