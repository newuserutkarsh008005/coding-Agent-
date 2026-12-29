# Phase 0 threat model baseline

## Assets and boundaries

Assets: customer repository content, GitHub installation credentials, tenant task data, approvals, worker artifacts, and evidence. Trust boundaries: browser to API; GitHub webhook to API; API to database; API to worker; untrusted repository/model output to all platform processes.

## Priority threats and required controls

| Threat | Required control | Owning phase |
| --- | --- | --- |
| Cross-tenant read/write | Server-side authorization and tenant-scoped data access | 1 onward |
| Forged or replayed webhook | Signature verification and idempotency | 2 |
| Repository prompt injection or malicious scripts | Treat repo as data; execute scripts only in isolated workers | 3, 8 |
| Credential disclosure | Short-lived scoped tokens; redact logs; never send tokens to browser or untrusted workflows | 2, 8 |
| Stale approval reused | Bind to task, repo, branch and blueprint version; check expiry immediately before action | 6 |
| False success | Exact-commit verification evidence and independent review | 10, 11 |
| Worker escape or runaway cost | Isolation, egress/resource/time limits, cleanup and quota caps | 8, 14 |

This is a baseline, not a completed security assessment. Revisit it with each phase and before beta.
