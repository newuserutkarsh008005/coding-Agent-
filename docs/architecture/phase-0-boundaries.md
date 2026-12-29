# Phase 0 boundaries

The roadmap is the source of truth for phase order and product behavior.

- Web (planned) consumes versioned REST/OpenAPI and task events. It never stores GitHub installation credentials or decides whether an action is authorized.
- API is the modular monolith and eventual owner of identity, tenant authorization, deterministic policy, task state, audit and evidence metadata. Phase 0 implements only a liveness route.
- Database package owns Prisma schema and migrations. Phase 0 intentionally has no domain tables; tables are introduced with their owning phases after tenancy and retention rules are defined.
- Worker (planned) runs customer repository code in isolated cloud execution. API and indexer must never execute repository scripts.
- Contracts package owns OpenAPI and versioned event schemas. The Phase 0 event delivery design is in `task-events.md`; retention and endpoint shape remain Phase 7 implementation details.

## Open Phase 0 decisions

Identity/session provider, initial supported customer repository stack, component system, cloud worker provider and egress controls, AI provider, hosting and storage, preview provider, event retention and endpoint shape, CI provider/account and verified ₹0 commercial terms remain open. They must be recorded before dependent features are built.
