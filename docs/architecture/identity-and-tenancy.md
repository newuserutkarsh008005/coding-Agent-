# Identity and tenant boundary design

Status: Phase 0/1 design. The product requires GitHub sign-in and passwordless email sign-in for the beta. ADR 0002 selects Better Auth with its Prisma adapter and Brevo transactional email. ADR 0003 defines database-backed sessions and workspace roles. Account recovery and deletion/retention policy remain open.

## Sign-in requirements

- A user can sign in through GitHub or email and reach the same platform account when the identities are linked through a verified, explicit account-linking flow.
- Email sign-in uses a single-use, short-lived link sent to the requested address. Store only a hash of the token, consume it atomically, and rate-limit requests and verification attempts. Do not disclose whether an address already has an account.
- GitHub sign-in authenticates a user. GitHub App installation authorizes repository access; these are separate grants and must be checked independently.
- Email addresses must be verified before account access or linking. Linking must not rely on an unverified email claim from either provider.
- Session revocation, account deactivation, authentication-sensitive rate limits, and audit events are required in Phase 1.
- Account deactivation immediately revokes active sessions and denies protected API access. Deletion follows the 30-day recovery and tenant-ownership rules in ADR 0003.
- Brevo is the selected email delivery provider. Require an explicitly verified sender and server-held API credential; account recovery policy remains open. Do not send sign-in links through an unverified or paid provider by default.

## Resource hierarchy

An organization owns workspaces; a workspace owns projects; a project selects customer-owned repositories through a GitHub App installation. A task belongs to exactly one workspace, project and repository. Every task event, approval, worker execution and evidence record must link back to the task and its tenant boundary. Membership and role assignments are workspace-scoped unless an explicit organization-level policy narrows access.

## API authorization path

For each protected command, authenticate the session, resolve current membership and role server-side, resolve the requested resource within its parent tenant, then apply action policy. Do not authorize from a browser-supplied workspace or repository ID alone. Deny access after session revocation, membership removal or GitHub installation revocation. Prefer an indistinguishable not-found response for cross-tenant resources where disclosure would reveal existence.

The policy decision for sensitive actions must recheck the current task, repository, branch, blueprint version, approval scope and expiry immediately before execution. Approval records are immutable decisions with explicit revocation and expiry; the coding agent is never an approver.

## Persistence requirements for Phase 1

The first identity migration must represent users, organizations, workspaces, projects, memberships, roles, invitations and session revocation or provider equivalents. Define ownership foreign keys and tenant-scoped unique constraints before adding API handlers. Include tests for cross-tenant reads/writes, revoked sessions, role denial and invitation reuse/expiry. Do not create placeholder tenant IDs or a bypass mode for local development.

Account recovery and deletion/retention policy require decisions before their corresponding endpoints are implemented.
