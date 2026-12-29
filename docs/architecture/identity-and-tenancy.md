# Identity and tenant boundary design

Status: Phase 0 design; identity provider and session mechanism remain undecided.

## Resource hierarchy

An organization owns workspaces; a workspace owns projects; a project selects customer-owned repositories through a GitHub App installation. A task belongs to exactly one workspace, project and repository. Every task event, approval, worker execution and evidence record must link back to the task and its tenant boundary. Membership and role assignments are workspace-scoped unless an explicit organization-level policy narrows access.

## API authorization path

For each protected command, authenticate the session, resolve current membership and role server-side, resolve the requested resource within its parent tenant, then apply action policy. Do not authorize from a browser-supplied workspace or repository ID alone. Deny access after session revocation, membership removal or GitHub installation revocation. Prefer an indistinguishable not-found response for cross-tenant resources where disclosure would reveal existence.

The policy decision for sensitive actions must recheck the current task, repository, branch, blueprint version, approval scope and expiry immediately before execution. Approval records are immutable decisions with explicit revocation and expiry; the coding agent is never an approver.

## Persistence requirements for Phase 1

The first identity migration must represent users, organizations, workspaces, projects, memberships, roles, invitations and session revocation or provider equivalents. Define ownership foreign keys and tenant-scoped unique constraints before adding API handlers. Include tests for cross-tenant reads/writes, revoked sessions, role denial and invitation reuse/expiry. Do not create placeholder tenant IDs or a bypass mode for local development.

The exact identity provider, session storage, role vocabulary and account deletion/retention policy require Phase 0 decisions before Phase 1 implementation.
