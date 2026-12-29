# Database and migration conventions

Prisma schema and migration history live in `packages/database/prisma`. PostgreSQL is the database selected by the roadmap. Phase 0 contains an empty baseline migration so later domain changes have an ordered history; it creates no user or task tables.

For each schema change:

1. Identify the owning roadmap phase and its authorization/tenant rules before defining tables.
2. Prefer additive columns and tables. Use expand, backfill, switch reads/writes, then contract in a separately reviewed migration when compatibility requires it.
3. Include foreign keys, tenant ownership paths, uniqueness and indexes with the change. Do not accept client IDs as proof of access.
4. Review lock duration, existing data, backfill batching, rollback limits and retention before applying.
5. Validate the Prisma schema and apply migrations to a disposable PostgreSQL database in CI. Test old/new application compatibility where applicable.
6. Require explicit scoped authorization before destructive or production-affecting migrations. Do not run production migrations from a coding worker.

Never edit an applied migration. Add a new migration and record the reason.
