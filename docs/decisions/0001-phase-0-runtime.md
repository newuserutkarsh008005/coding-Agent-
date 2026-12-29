# ADR 0001: Phase 0 backend runtime

Status: accepted for Phase 0 foundation, 2026-12-29

## Context

The roadmap approves TypeScript, pnpm, Turborepo, a modular monolith API, and a separate worker process. It leaves the Node.js version and API framework open. The repository has no existing implementation to preserve.

## Decision

Use Node.js 24 and TypeScript. Start the API with Node's built-in HTTP server and a single liveness route. This keeps the initial contract and error-envelope work small while identity and task routes remain unimplemented. Place domain logic behind separate modules as those phases begin. Revisit the HTTP layer before Phase 1 if route count, validation, or instrumentation justify a framework. A framework change requires an ADR and contract compatibility review.

## Consequences

No third-party API framework is approved by this ADR. Runtime request validation, authentication, authorization, rate limits, and readiness checks are still required in their owning phases. The liveness endpoint does not imply database or worker readiness.
