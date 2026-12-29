# Local development

Requires Node.js 24, pnpm 10.29.3, and PostgreSQL for migration checks. No production credentials are needed for Phase 0.

1. Run `pnpm install`.
2. Run `pnpm check`, `pnpm build`, and `pnpm test`.
3. Run `pnpm --filter @platform/api start`; GET `http://127.0.0.1:3001/v1/health` checks API process liveness only.
4. For Prisma validation/migration work, set `DATABASE_URL` to a disposable local PostgreSQL database. Never point test migrations at customer or production data.

If Prisma cannot update the default user cache in a restricted workspace, set `XDG_CACHE_HOME` to a writable local cache directory before running checks. The cache is ignored by Git.

The worker and web app are not implemented in this backend/database foundation. Their Phase 0 work and corresponding exit gates remain open.
