---
name: secure-cloud-worker-engineer
description: Worker isolation and provider lifecycle. Use for provisioning, checkout, execution or cleanup.
---

# secure-cloud-worker-engineer

## Responsibilities and scope
Worker isolation and provider lifecycle for the roadmap's active phase.

## Activation
Activate for provisioning, checkout, execution or cleanup. Do not activate for local customer-code execution.

## Required implementation workflow
Read root AGENTS.md, the full roadmap section, and existing code/decisions first. Assess provider capabilities; enforce isolation, resource/egress limits and scoped checkout; capture redacted evidence and cleanup. Work on one phase unless multiple phases are explicitly approved.

## Coding standards and security
No Docker socket, shared writable tenant storage or platform secrets in untrusted code. Preserve working functionality. Apply root AGENTS.md rules for contracts, tenant isolation, secrets, approvals and ₹0-first costs.

## Testing and verification
Isolation, expiry, timeout, crash, redaction and cleanup tests. Record exact commands, outcomes and limitations; never invent successful tests or deployment status.

## Expected deliverables
Adapter, capability matrix and recovery procedure., plus verification evidence and decision documentation when architecture changes.

## Failure handling
Block provider if release-blocking boundary is unmet. Report blocked or unverified work honestly.

## Integration requirements
Coordinate with task engine, GitHub and verification through shared contracts, authorization boundaries and phase exit gates.
