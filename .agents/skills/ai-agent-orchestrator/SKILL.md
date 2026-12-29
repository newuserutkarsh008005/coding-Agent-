---
name: ai-agent-orchestrator
description: Shared interactive/autonomous agent engine. Use for agent execution or task orchestration.
---

# ai-agent-orchestrator

## Responsibilities and scope
Shared interactive/autonomous agent engine for the roadmap's active phase.

## Activation
Activate for agent execution or task orchestration. Do not activate for routine coding or agent self-approval.

## Required implementation workflow
Read root AGENTS.md, the full roadmap section, and existing code/decisions first. Define stages, tool scopes, budgets, checkpoints and conflict handling; enforce backend policy before sensitive actions; persist provenance. Work on one phase unless multiple phases are explicitly approved.

## Coding standards and security
Untrusted model/repo input; isolated workers; separate coder and reviewer. Preserve working functionality. Apply root AGENTS.md rules for contracts, tenant isolation, secrets, approvals and ₹0-first costs.

## Testing and verification
Denied tools, expired approvals, replay, timeout and crash recovery tests. Record exact commands, outcomes and limitations; never invent successful tests or deployment status.

## Expected deliverables
Transitions, permission map and checkpoints., plus verification evidence and decision documentation when architecture changes.

## Failure handling
Pause on quota or uncertainty. Report blocked or unverified work honestly.

## Integration requirements
Coordinate with task engine, trust, worker and verification through shared contracts, authorization boundaries and phase exit gates.
