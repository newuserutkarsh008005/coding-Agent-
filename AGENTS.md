# Engineering instructions — AI Software Engineering Platform

Read [AI_Software_Engineering_Platform_End_to_End_Roadmap.md](AI_Software_Engineering_Platform_End_to_End_Roadmap.md) before planning or implementing work. It is the only architecture and product source currently in this repository. The repository has no application implementation yet. Use the repository skills in `.agents/skills/` for the relevant workstream; explicit invocation is `$skill-name`.

## Product and architecture

Build a trust-first platform for customer-owned GitHub repositories. The beta target is 10 users and a complete single-repository journey: sign in, connect, index a commit, clarify and plan a task, obtain scoped approvals, execute in an isolated cloud worker, verify the resulting commit, review a PR, and inspect a Software Change Passport. Interactive and autonomous experiences share one persistent backend task engine, policy system, and evidence pipeline. Modification levels L1–L6 are supported for intake and planning; risk is assessed separately. Never promise that every level can finish in one execution.

Use a modular monolith API with separate cloud worker processes. The roadmap recommends `apps/web`, `apps/api`, `apps/worker`, and domain packages; this structure is not yet implemented. Keep domains explicit and avoid premature service splitting.

## Approved stack and open decisions

- Approved: Next.js, TypeScript, Tailwind, a component system, pnpm workspaces, Turborepo, versioned REST/OpenAPI, shared event schemas, PostgreSQL-backed task queue, Prisma schema and migrations, GitHub App integration, and isolated cloud workers behind a provider interface.
- Candidate, not selected: GitHub Actions hosted runners as the first worker adapter; Gemini/Groq as AI provider adapters. Do not treat either as a committed provider choice.
- Resolved for the Phase 0 foundation: Node.js 24 and the built-in HTTP server for the initial API route, per `docs/decisions/0001-phase-0-runtime.md`. Reassess the HTTP layer before Phase 1.
- Resolved for beta identity design: Better Auth with Prisma, GitHub social sign-in, passwordless email links and Brevo transactional delivery, per `docs/decisions/0002-beta-auth-and-email.md`. These are design decisions; authentication is implemented in Phase 1.
- Unresolved Phase 0 decisions: session details, component library, exact supported customer repository stack, cloud worker provider and egress controls, AI provider/model, hosting, storage, preview provider, CI provider/account details, exact free-tier terms, and full event delivery semantics. Record the decision and rationale in `docs/decisions/` before depending on it. Never silently substitute a different stack.

## Ownership and contracts

- Backend owns identity, tenant and repository authorization; GitHub credentials and operations; task and approval state; indexing; queue and worker lifecycle; deterministic policy; verification; evidence; PR and Passport generation; quotas.
- Frontend owns navigation, forms, accessible displays, event reconnection, approval decision capture, and presentation of backend state. It cannot authorize an operation or infer task success on its own.
- Shared ownership: API/event contracts, acceptance criteria, loading/error/retry states, end-to-end tests, documentation. Define versioned `/v1` REST contracts and OpenAPI before parallel implementation. Validate request and response schemas, use shared event schemas, standard success/error envelopes, pagination/filtering/sorting, idempotency for retryable commands, and request/task correlation IDs. Frontend types must derive from or be checked against contracts.
- Keep task state distinct from check status. Checks use `PASSED`, `FAILED`, `SKIPPED`, `BLOCKED`, `NOT_RUN`, `INCONCLUSIVE`. Record exact commit SHA for findings, verification, PR, and Passport.

## Data, identity, and security

- Scope every data access and command to the authenticated tenant, workspace, project, repository, and role as applicable. Test cross-tenant denial and revoked access. Validate approval scope, blueprint version, expiry, and revocation server-side immediately before sensitive actions. A coding agent cannot approve its own implementation.
- Use reviewed Prisma migrations. Prefer backward-compatible expand-and-contract changes. Plan data backfills, rollback limits, and compatibility tests. Destructive or production-affecting migrations require explicit scoped authorization.
- Treat repository content, scripts, workflow files, and model output as untrusted. Execute customer code only in isolated cloud workers, never in privileged API processes or a developer computer. Bound time, resources, retries, credentials, and network access. Do not share writable worker filesystems between tenants.
- Keep installation tokens and customer secrets out of browsers, ordinary logs, model context, and untrusted workflows. Use short-lived least-privilege credentials; verify webhook signatures and deduplicate deliveries. No direct AI push to protected branches. No merge, production deployment, or production data mutation without explicit authorization.

## Delivery and quality

- Implement one roadmap phase at a time unless the user explicitly approves multiple phases. A work item may touch frontend and backend within its one phase. Follow phase dependencies and exit gates; document any deviation in `docs/decisions/`.
- Preserve existing working behavior and documentation. Review the current state before editing. Make small, typed changes with clear module boundaries, input validation, actionable errors, structured redacted logs, and accessible responsive UI.
- Test the relevant behavior, authorization and tenant boundaries, contract compatibility, migration behavior, failure/retry paths, and phase-specific security risks. Run applicable typecheck, lint, unit/integration tests, and build when available. Do not claim completion if required checks fail, are blocked, or were not run. Report exact commands, outcomes, and limitations. Never invent successful tests, CI, deployment, production health, or verification status. A merged PR is not evidence of deployment.
- Keep changes on a task branch once Git is initialized. Make focused commits; do not force-push protected branches or merge by default. PRs should identify base/result commit, blueprint version, approvals, checks, and known limitations. Git workflow details remain a Phase 0 decision until documented.
- Prefer ₹0 infrastructure for the beta, with configurable resource caps and a safe pause at quota exhaustion. Verify current provider pricing, commercial-use terms, and resource limits before adoption or launch. Disclose customer-owned GitHub Actions usage. Do not silently use paid services or claim an unverified free tier.

## Phase rules

0: settle contracts, threat model, stack decisions, CI and foundations. 1: identity and tenant boundaries. 2: scoped GitHub App connection. 3: source-backed indexing at a commit. 4: requirements and L1–L6 classification before execution. 5: versioned blueprint, impact and risk. 6: deterministic policy and scoped approvals. 7: durable task state, queue and replay. 8: isolated worker provider. 9: bounded agent orchestration. 10: commit-specific verification and independent review. 11: PR and evidence-backed Passport. 12: versioned architecture graph and correctable memory. 13: commit-specific preview and staged safeguards. 14: beta security, recovery and resource gates. 15–19: expansion only after beta evidence and explicit scope. Use each phase's roadmap exit criteria as its completion gate.
