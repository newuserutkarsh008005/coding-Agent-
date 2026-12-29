# AI Software Engineering Platform

## End-to-End Development Roadmap --- Backend & Frontend Workstreams

**Document version:** 1.0\
**Product:** Trust-first AI Software Engineering Platform\
**Initial beta:** 10 users\
**Repository model:** Customer-owned GitHub repositories\
**Execution model:** Isolated cloud workers; no developer computer used
as a coding worker\
**Development modes:** Interactive AI Workspace and Autonomous Task
Execution\
**Modification scope:** All six levels, subject to policy, approvals,
resource limits and verification

------------------------------------------------------------------------

## 1. Purpose

This document is the phase-by-phase implementation plan for building the
complete application from foundation through beta and later expansion.
It defines the backend and frontend responsibilities separately, the
integration contract between them, dependencies, deliverables,
acceptance criteria and phase exit gates.

The initial delivery target is a trustworthy single-repository workflow:

**Sign in → connect GitHub → understand repository → submit task →
classify and plan → approve → execute in cloud → verify → inspect
changes → create PR → receive Software Change Passport.**

Both interactive and autonomous modes must use the same backend task
model, orchestration engine, policy controls and evidence pipeline. The
frontend provides different interaction experiences over the same
underlying task.

## 2. Product principles

1.  Understand before changing.
2.  Confirm requirements before implementation when ambiguity affects
    behavior.
3.  Plan before executing.
4.  Apply deterministic backend policy to sensitive actions.
5.  Ask for approval before high-risk or destructive operations.
6.  Execute repository code only in isolated cloud workers.
7.  Verify against the exact commit being reviewed.
8.  Distinguish passed, failed, skipped, blocked and not-run checks.
9.  Never claim success without evidence.
10. Preserve customer ownership of repositories, merge decisions and
    production deployment.
11. Make uncertainty and limitations visible.
12. Keep interactive and autonomous modes on one shared task engine.

## 3. Product scope and modification levels

All six modification levels are available to the 10 beta users.
Availability means the platform can accept, analyze, plan and attempt
tasks at every level; it does not guarantee that every task can be
completed within one execution or the free-tier resource budget.

  -----------------------------------------------------------------------
  Level             Scope             Examples          Typical
                                                        safeguards
  ----------------- ----------------- ----------------- -----------------
  L1                Micro changes     Copy, labels,     Targeted tests
                                      CSS, small        and diff review
                                      validation fixes  

  L2                Component changes Forms, modals,    Component tests
                                      navigation,       and visual checks
                                      dashboard         
                                      components        

  L3                Feature           Authentication    Blueprint
                    development       features, search, approval,
                                      uploads,          integration and
                                      chatbots,         E2E tests
                                      payments          

  L4                System-level      DB schema, API    Impact review,
                    changes           contracts,        compatibility
                                      caching,          checks, explicit
                                      background jobs   approvals

  L5                Major refactoring Framework         Staged plan,
                                      upgrades,         baseline
                                      language          comparison,
                                      migration, major  recovery
                                      module refactor   checkpoints

  L6                Application       Architecture      Multi-stage
                    transformation    replacement,      approvals,
                                      database          migration
                                      redesign,         rehearsal, staged
                                      infrastructure    verification
                                      migration         
  -----------------------------------------------------------------------

Risk is assessed independently of level. A small authentication change
may be high risk; a large visual refactor may be relatively low risk.

## 4. System architecture at a glance

### Backend domains

-   Identity, tenant and authorization
-   GitHub App integration
-   Repository ingestion and intelligence
-   Application architecture graph / Digital Twin
-   Feature DNA and engineering memory
-   Task intake and requirement analysis
-   Blueprint, impact and risk assessment
-   Deterministic policy and approvals
-   Persistent task state machine and queue
-   Agent orchestration
-   Cloud worker provider interface
-   Verification and regression
-   Evidence and provenance
-   Pull request and Change Passport
-   Preview integration
-   Usage, quotas and administration

### Frontend domains

-   Authenticated application shell
-   Workspace and project management
-   GitHub installation and repository selection
-   Repository overview and indexing progress
-   Task intake and clarification
-   Level, risk and resource review
-   Blueprint and impact visualization
-   Approval center
-   Shared task workspace
-   Interactive AI chat and task controls
-   Agent and worker activity
-   Diff and verification review
-   Pull request and Change Passport
-   Architecture graph and Feature DNA
-   Preview Studio
-   Usage, settings and administration

### Architecture diagram

``` mermaid
flowchart TD
    User[Developer] --> Web[Next.js Frontend]
    Web --> Gateway[Versioned API and Event Gateway]
    Gateway --> Auth[Identity and Tenant Authorization]
    Gateway --> Task[Persistent Task Engine]

    Task --> Repo[Repository Intelligence]
    Repo --> Twin[Digital Twin and Feature Maps]
    Task --> Planner[Requirements, Impact and Blueprint]
    Planner --> Policy[Trust Policy and Approval Engine]

    Policy -->|Approved action| Orchestrator[Agent Orchestrator]
    Orchestrator --> Workers[Isolated Cloud Workers]
    Workers --> Verify[Verification and Regression Engine]
    Verify --> Evidence[Evidence and Provenance]
    Evidence --> Passport[Software Change Passport]
    Passport --> GitHub[GitHub Branch and Pull Request]
    GitHub --> Web

    Task --> Audit[Audit and Usage Records]
    Policy --> Audit
    Workers --> Audit
    Verify --> Audit
```

The frontend must never authorize a sensitive operation by itself. It
submits a user decision to the backend; the backend validates identity,
scope, approval, expiry and policy before allowing the action.

------------------------------------------------------------------------

# 5. Engineering standards required in every phase

## 5.1 Repository and monorepo standards

Recommended structure:

``` text
apps/
  web/                 # Next.js frontend
  api/                 # Backend API
  worker/              # Cloud execution worker entrypoint
  admin/               # Optional admin application

packages/
  contracts/           # OpenAPI and shared event schemas
  database/            # Prisma schema and migrations
  auth/                # Identity and authorization
  github/              # GitHub App adapter
  repository-intel/    # Parsing and indexing
  digital-twin/        # Architecture graph
  task-engine/         # Persistent task lifecycle
  orchestration/       # Agent orchestration
  trust/               # Policy and approvals
  verification/        # Test and evidence evaluation
  worker-provider/     # Cloud worker abstraction
  ai-providers/        # Gemini/Groq and future adapters
  shared/              # Shared utilities and types

docs/
  product/
  architecture/
  api/
  security/
  runbooks/
  decisions/
```

Use pnpm workspaces and Turborepo. Keep the application as a modular
monolith plus separately executed worker processes until scaling needs
justify service separation.

## 5.2 API and event contracts

Define contracts before parallel frontend/backend implementation.

-   Version REST APIs.
-   Maintain OpenAPI specifications.
-   Use shared schemas for task events.
-   Standardize success and error envelopes.
-   Define pagination, filtering and sorting conventions.
-   Define idempotency keys for commands that may be retried.
-   Include request IDs and task IDs in logs and events.
-   Validate request and response contracts in CI.
-   Generate or validate frontend types from backend contracts.

## 5.3 Task and verification state vocabulary

At minimum, support:

`CREATED`, `REQUIREMENTS_ANALYSIS`, `NEEDS_CLARIFICATION`,
`REPOSITORY_ANALYSIS`, `IMPACT_ANALYSIS`, `RISK_ASSESSMENT`,
`BLUEPRINT_READY`, `AWAITING_APPROVAL`, `APPROVED`, `QUEUED`,
`PROVISIONING`, `IMPLEMENTING`, `TESTING`, `REPAIRING`,
`INDEPENDENT_REVIEW`, `PREVIEW_READY`, `EVIDENCE_COLLECTION`,
`PASSPORT_READY`, `PR_OPEN`, `MERGED`, `DEPLOYMENT_VERIFYING`,
`COMPLETED`, `BLOCKED`, `FAILED`, `CANCELLED`.

Verification statuses must be separate from task statuses:

-   `PASSED`
-   `FAILED`
-   `SKIPPED`
-   `BLOCKED`
-   `NOT_RUN`
-   `INCONCLUSIVE`

A task may have implementation complete but verification incomplete. Do
not collapse these into one success flag.

## 5.4 Definition of Done

A phase or feature is complete only when:

-   Requirements and acceptance criteria are met.
-   Backend and frontend contracts agree.
-   Authorization and tenant boundaries are tested.
-   Error and loading states are implemented.
-   Relevant automated tests pass.
-   Type checking and production build pass.
-   Security implications are reviewed.
-   Logs and operational signals exist.
-   Documentation is updated.
-   Known limitations are recorded.
-   Evidence is attached to the phase exit review.

------------------------------------------------------------------------

# 6. Phase-by-phase implementation plan

## Phase 0 --- Product, architecture and engineering foundation

**Goal:** Establish the contracts, security model and development
standards before feature implementation.

### Backend responsibilities

1.  Define modular backend boundaries and dependency rules.
2.  Define the initial supported repository stack.
3.  Create the initial database architecture and migration conventions.
4.  Define API versioning and standard response/error envelopes.
5.  Define task-event schemas and event delivery semantics.
6.  Define authentication, tenant isolation and authorization
    architecture.
7.  Create threat model and data classification.
8.  Define secret handling and repository-content trust boundaries.
9.  Define worker security requirements.
10. Define logging, correlation IDs and audit-event conventions.
11. Define configuration and environment-variable handling.
12. Create backend test harness and CI checks.

### Frontend responsibilities

1.  Create Next.js and TypeScript application.
2.  Configure Tailwind and component system.
3.  Establish routing and authenticated route boundaries.
4.  Create typed API client from shared contracts.
5.  Create task-event client abstraction.
6.  Define global loading, error, empty and permission-denied patterns.
7.  Define accessible form, dialog, table and navigation primitives.
8.  Establish frontend test and build pipeline.
9.  Create responsive application shell without connecting sensitive
    workflows yet.

### Shared deliverables

-   Monorepo and workspace configuration.
-   Architecture decision records.
-   OpenAPI and event-contract baseline.
-   Security and threat model.
-   CI pipelines.
-   Coding conventions.
-   Local development guide.

### Exit criteria

-   Frontend and backend build in CI.
-   Unit tests run in CI.
-   Database migrations run against a test database.
-   API and event schemas validate.
-   Security boundaries and trust assumptions are documented.
-   No secrets are committed.

------------------------------------------------------------------------

## Phase 1 --- Identity, users and tenant access

**Goal:** Establish secure user, organization, workspace and project
boundaries.

### Backend responsibilities

1.  Implement sign-in and session lifecycle.
2.  Implement user profile and account state.
3.  Implement organizations and workspaces.
4.  Implement projects and project ownership.
5.  Implement workspace membership and roles.
6.  Implement invitations and invitation expiry.
7.  Implement server-side role and resource authorization.
8.  Implement session revocation and account deactivation.
9.  Implement audit events for sensitive account actions.
10. Define retention and account-deletion behavior.
11. Add tenant-scoped database access patterns.
12. Add rate limits to authentication-sensitive endpoints.

### Frontend responsibilities

1.  Build sign-in and sign-out screens.
2.  Build onboarding flow.
3.  Build organization/workspace creation.
4.  Build project creation and project switcher.
5.  Build member list and invitation screens.
6.  Build role and permission displays.
7.  Build account and workspace settings.
8.  Show expired-session and access-denied states.
9.  Hide unavailable actions while relying on backend authorization as
    the actual control.

### API examples

-   `POST /v1/auth/session`
-   `DELETE /v1/auth/session`
-   `GET /v1/me`
-   `GET /v1/workspaces`
-   `POST /v1/workspaces`
-   `GET /v1/workspaces/{workspaceId}/members`
-   `POST /v1/workspaces/{workspaceId}/invitations`

### Exit criteria

-   Cross-tenant access tests pass.
-   Role-based authorization tests pass.
-   Revoked sessions cannot access protected APIs.
-   Invitation expiry and reuse rules work.
-   Frontend displays only the current user's authorized workspaces and
    projects.

------------------------------------------------------------------------

## Phase 2 --- GitHub App and repository connection

**Goal:** Allow a developer to securely connect an existing GitHub
repository.

### Backend responsibilities

1.  Register and configure the GitHub App.
2.  Implement installation callback and installation records.
3.  List repositories available to an installation.
4.  Store repository identity and installation mapping.
5.  Issue short-lived installation tokens only when needed.
6.  Implement branch and commit discovery.
7.  Verify webhook signatures.
8.  Make webhook processing idempotent.
9.  Handle installation removal and permission revocation.
10. Enforce repository-level authorization on every operation.
11. Implement safe branch creation and push interfaces.
12. Implement PR creation and status retrieval interfaces.
13. Record GitHub API actions in audit/provenance records.

### Frontend responsibilities

1.  Build GitHub App installation CTA.
2.  Explain repository permissions and access scope.
3.  Build repository picker.
4.  Build connected repository list.
5.  Show installation and permission status.
6.  Show default branch and available branches.
7.  Show latest commit and connection health.
8.  Provide reconnect and revoke guidance.
9.  Disclose when customer GitHub Actions minutes or other
    customer-owned resources may be consumed.

### Security requirements

-   Least-privilege GitHub App permissions.
-   Short-lived installation tokens.
-   No broad personal access token requirement by default.
-   Verify webhooks.
-   Do not expose installation tokens to the browser.
-   Do not push AI changes directly to protected branches.
-   Do not expose secrets to untrusted workflow code.

### Exit criteria

-   A user can connect and select an authorized repository.
-   Repository access is limited to the installation scope.
-   Revoking the installation blocks subsequent operations.
-   Duplicate webhooks do not duplicate actions.
-   Protected branches are not directly modified by AI workers.

------------------------------------------------------------------------

## Phase 3 --- Repository ingestion and intelligence

**Goal:** Build a repeatable, source-backed understanding of supported
repositories.

### Backend responsibilities

1.  Create repository snapshot and indexing-job models.
2.  Fetch a specific commit into an indexing workspace.
3.  Detect languages, frameworks and package managers.
4.  Parse directory structure.
5.  Index files and file metadata.
6.  Extract symbols using AST tooling.
7.  Extract imports and dependency relationships.
8.  Discover frontend routes and backend routes.
9.  Discover API handlers and middleware.
10. Discover database models and ORM definitions.
11. Detect build, test, lint and start commands.
12. Identify environment-variable names without exposing values.
13. Store source references with commit SHA, file path and line range
    where available.
14. Add incremental re-indexing based on changed files.
15. Record parser failures and unsupported structures.
16. Attach confidence and uncertainty labels to inferred findings.

### Frontend responsibilities

1.  Build repository overview page.
2.  Show indexing state and progress.
3.  Display detected languages and frameworks.
4.  Display package managers and discovered commands.
5.  Display routes, APIs and database technologies.
6.  Build searchable file and symbol explorer.
7.  Link findings to source files and line ranges.
8.  Show unsupported areas and low-confidence findings.
9.  Show indexed commit SHA and last refresh time.
10. Allow a user to request a refresh.

### Exit criteria

-   Supported repositories produce repeatable indexing results.
-   Every important finding links to source evidence or is marked
    inferred.
-   Indexing is tied to a specific commit SHA.
-   Failed parsers do not silently produce a complete status.
-   Incremental refresh does not corrupt prior snapshots.

------------------------------------------------------------------------

## Phase 4 --- Requirement intake and six-level classification

**Goal:** Turn natural-language requests into explicit, reviewable
requirements.

### Backend responsibilities

1.  Create task intake API and task record.
2.  Store repository, base branch and base commit.
3.  Support interactive and autonomous task modes.
4.  Extract intent and requirement entities.
5.  Detect missing or ambiguous information.
6.  Generate clarifying questions.
7.  Classify L1--L6.
8.  Detect mixed-level tasks and decompose them.
9.  Generate functional and non-functional requirements.
10. Generate acceptance criteria.
11. Estimate complexity and resource needs with uncertainty.
12. Store classification rationale and evidence.
13. Allow the developer to correct classification and requirements.
14. Version requirement changes.

### Frontend responsibilities

1.  Build task creation form.
2.  Select project, repository and base branch.
3.  Select interactive or autonomous mode.
4.  Enter natural-language task.
5.  Display detected modification level and rationale.
6.  Display mixed-level scope where relevant.
7.  Present clarifying questions.
8.  Allow edits to requirements and acceptance criteria.
9.  Display estimated execution resources and quota availability.
10. Require confirmation before moving to technical planning.

### Exit criteria

-   All six levels can be represented.
-   Mixed-level tasks can be decomposed.
-   Ambiguous requests can be paused for clarification.
-   User corrections are persisted and versioned.
-   No implementation worker starts during requirement clarification.

------------------------------------------------------------------------

## Phase 5 --- Feature Blueprint, impact simulation and risk assessment

**Goal:** Explain what the system intends to change and what could be
affected before execution.

### Backend responsibilities

1.  Build repository-context retrieval for the task.
2.  Identify likely affected files, symbols and modules.
3.  Map affected routes, APIs and database models.
4.  Identify dependent features and user journeys where possible.
5.  Generate implementation alternatives.
6.  Generate ordered implementation steps.
7.  Generate test strategy and acceptance checks.
8.  Assess security, data, compatibility and operational risks.
9.  Keep risk separate from modification level.
10. Identify destructive or irreversible actions.
11. Generate rollback and recovery considerations.
12. Attach evidence or uncertainty to impact predictions.
13. Version blueprints and impact reports.
14. Define approval requirements using deterministic policy.

### Frontend responsibilities

1.  Build editable Feature Blueprint view.
2.  Show requirement interpretation and acceptance criteria.
3.  Show affected files, modules, APIs and data models.
4.  Show impact graph or dependency list.
5.  Display risk severity, rationale and evidence.
6.  Show alternatives and trade-offs.
7.  Show implementation stages and test plan.
8.  Show recovery considerations.
9.  Allow developer edits and blueprint version comparison.
10. Provide explicit approval or rejection controls.

### Exit criteria

-   Every accepted task has a versioned blueprint.
-   Predictions are linked to evidence or marked uncertain.
-   The developer can edit and approve the plan.
-   High-risk or destructive actions are identified before execution.
-   Approval scope is tied to a specific blueprint version.

------------------------------------------------------------------------

## Phase 6 --- Trust policy, approvals and audit foundation

**Goal:** Ensure agents cannot authorize their own sensitive actions or
bypass platform rules.

### Backend responsibilities

1.  Implement deterministic policy evaluation.
2.  Define allowed and prohibited tool actions.
3.  Define approval requirements by action and risk.
4.  Implement scoped approvals tied to task, repository, branch and
    blueprint version.
5.  Add approval expiry and revocation.
6.  Enforce protected-branch rules.
7.  Enforce destructive database and infrastructure approval rules.
8.  Enforce task and organization budgets.
9.  Implement secret redaction in logs and model context.
10. Establish repository content as untrusted input.
11. Record policy decisions and approval events.
12. Ensure policy checks run server-side immediately before sensitive
    actions.
13. Add audit search and event integrity controls.

### Frontend responsibilities

1.  Build approval inbox.
2.  Display requested action and its scope.
3.  Display risk and consequences.
4.  Display affected resources.
5.  Display approval expiry.
6.  Allow approve, reject or request changes.
7.  Display approval history.
8.  Show blocked actions and explain the policy reason.
9.  Clearly distinguish user approval from task completion.

### Exit criteria

-   Agents cannot bypass policy checks.
-   Expired or revoked approvals cannot authorize actions.
-   Approval is bound to the exact scope and plan version.
-   Sensitive actions generate audit records.
-   Policy tests cover allowed, denied and approval-required actions.

------------------------------------------------------------------------

## Phase 7 --- Persistent task engine and event delivery

**Goal:** Make tasks durable across API restarts, worker failures and
reconnecting browsers.

### Backend responsibilities

1.  Implement persistent task state machine.
2.  Define valid state transitions.
3.  Implement PostgreSQL-backed queue.
4.  Implement leases and lease expiry.
5.  Implement idempotent task commands.
6.  Implement pause, resume and cancellation.
7.  Implement retry and timeout policies.
8.  Implement checkpoints and recovery metadata.
9.  Implement task event persistence.
10. Implement reliable event delivery or replay.
11. Implement server-sent events or WebSocket gateway.
12. Implement duplicate command and duplicate webhook protection.
13. Reconcile task state after worker/API restart.
14. Record state transition actor and timestamp.

### Frontend responsibilities

1.  Build shared task timeline.
2.  Subscribe to task events.
3.  Reconnect after network loss.
4.  Fetch authoritative task state after reconnect.
5.  Display state transitions and timestamps.
6.  Provide pause, resume and cancel controls where allowed.
7.  Display retry and recovery states.
8.  Display blocked and failed states distinctly.
9.  Avoid assuming an event was received just because a command was
    sent.

### Exit criteria

-   Tasks survive API restart.
-   Duplicate commands do not duplicate execution.
-   Expired worker leases can be recovered safely.
-   Browser reconnect restores the authoritative task state.
-   Cancellation and pause behavior are deterministic and tested.

------------------------------------------------------------------------

## Phase 8 --- Isolated cloud worker infrastructure

**Goal:** Execute repository operations away from the developer's
computer.

### Backend responsibilities

1.  Define worker-provider interface.
2.  Implement first provider adapter, evaluating GitHub Actions hosted
    runners.
3.  Provision task-specific execution environments.
4.  Checkout exact repository commit and create task branch.
5.  Issue scoped, short-lived credentials.
6.  Enforce CPU, memory, disk and duration limits where provider
    supports them.
7.  Restrict network egress where possible.
8.  Prevent cross-tenant workspace access.
9.  Capture worker logs and artifacts.
10. Monitor worker health and heartbeats.
11. Clean up temporary workspaces.
12. Verify cleanup.
13. Scan or validate produced artifacts before making them available.
14. Record worker image, provider, commit and execution identity.

### Frontend responsibilities

1.  Display worker provisioning state.
2.  Display worker health and execution status.
3.  Display logs with secret redaction.
4.  Display resource and time budget.
5.  Display worker failures and recovery state.
6.  Display cleanup status where relevant.
7.  Explain when execution uses customer-owned GitHub Actions resources.

### Security requirements

-   Ephemeral workspaces.
-   No shared writable workspace across tenants.
-   No Docker socket exposure.
-   No unrestricted secret access.
-   No platform secret exposure to arbitrary repository scripts.
-   Pin third-party GitHub Actions to verified commit SHAs.
-   Treat repository scripts and workflow files as untrusted.
-   Do not assume Docker-in-Docker is available.
-   Use a provider abstraction so execution can move to another cloud
    provider.

### Exit criteria

-   Coding and tests execute in cloud workers only.
-   Worker workspaces are isolated.
-   Credentials expire and are scoped.
-   Worker failures and cleanup are observable.
-   Resource limits are enforced or provider limitations are explicitly
    documented.

------------------------------------------------------------------------

## Phase 9 --- Agent orchestration and implementation

**Goal:** Execute approved plans using specialized agents with limited
tools and context.

### Backend responsibilities

1.  Implement supervisor/orchestrator.
2.  Implement requirement and repository context agents.
3.  Implement planning agent.
4.  Implement frontend, backend and database coding roles as needed.
5.  Implement integration agent.
6.  Implement testing agent.
7.  Implement independent review agent.
8.  Implement GitHub/PR agent.
9.  Define per-agent tool permissions.
10. Define scoped context and token budgets.
11. Define file ownership and conflict prevention.
12. Define dependency ordering and safe parallelism.
13. Implement bounded self-repair.
14. Capture agent inputs, outputs and tool actions.
15. Persist checkpoints between stages.
16. Link resulting commits to task and blueprint versions.

### Frontend responsibilities

1.  Build agent activity panel.
2.  Show current agent role and task.
3.  Show completed and pending steps.
4.  Show files being changed.
5.  Show tool activity at an appropriate level of detail.
6.  Allow interactive user guidance.
7.  Allow pause, cancel and correction.
8.  Show conflicts and blocked actions.
9.  Display repair attempts and their outcomes.
10. Keep autonomous mode focused on status and decisions, while
    interactive mode exposes richer collaboration.

### Exit criteria

-   Approved tasks can produce a commit in the isolated branch.
-   Agents cannot access tools outside their permissions.
-   Conflicting file edits are prevented or detected.
-   Retry limits are enforced.
-   Every agent action is associated with a task and execution record.
-   Interactive and autonomous modes use the same orchestration engine.

------------------------------------------------------------------------

## Phase 10 --- Verification, regression and independent review

**Goal:** Determine what was actually verified on the resulting code.

### Backend responsibilities

1.  Discover existing test/build/lint/type-check commands.
2.  Capture baseline results where feasible.
3.  Define required checks based on task policy.
4.  Run checks against the exact result commit.
5.  Run targeted and regression tests.
6.  Run security checks appropriate to the repository and task.
7.  Run independent diff review.
8.  Store logs, exit codes, durations and environment.
9.  Link every result to exact commit SHA.
10. Distinguish passed, failed, skipped, blocked, not run and
    inconclusive.
11. Compare baseline failures with newly introduced failures.
12. Evaluate completion using deterministic verification policy.
13. Prevent agents from marking required checks as passed without
    evidence.

### Frontend responsibilities

1.  Build verification dashboard.
2.  Show required and optional checks separately.
3.  Show status, command, duration and commit SHA.
4.  Display logs and evidence links.
5.  Show baseline comparison.
6.  Display independent review findings by severity.
7.  Highlight unverified requirements.
8.  Explain why completion is blocked.
9.  Display test limitations and unsupported checks.

### Exit criteria

-   Verification is tied to exact commit SHA.
-   Missing checks never count as passed.
-   New failures are distinguished from baseline failures.
-   Required failures block verified completion.
-   Independent review inspects the actual diff.
-   The final verification status is calculated by backend policy.

------------------------------------------------------------------------

## Phase 11 --- GitHub pull requests and Software Change Passport

**Goal:** Deliver an inspectable, reviewable engineering result.

### Backend responsibilities

1.  Push approved task branch changes.
2.  Create or update pull request.
3.  Include concise task summary and test status.
4.  Track PR URL, number and state.
5.  Track GitHub CI status.
6.  Assemble task, requirement and blueprint history.
7.  Assemble approval and policy decisions.
8.  Assemble agent actions and commit provenance.
9.  Assemble verification results and evidence.
10. Assemble review findings and known limitations.
11. Assemble recovery and migration notes.
12. Generate JSON and HTML Change Passport.
13. Add integrity metadata or tamper-evident record references.
14. Track PR open, merged and closed states separately.
15. Track deployment and production verification separately.

### Frontend responsibilities

1.  Build PR result page.
2.  Show PR link and status.
3.  Show changed files and summary.
4.  Render readable Change Passport.
5.  Allow JSON and HTML export.
6.  Show approvals, evidence and review findings.
7.  Show known limitations and recovery notes.
8.  Show separate PR, merge, deployment and production verification
    states.
9.  Make it clear that merging does not prove production deployment
    succeeded.

### Exit criteria

-   Every executed task has a PR or an honest explanation why no PR was
    created.
-   Every task has an evidence-backed Passport or an incomplete record.
-   Passport links to exact commits and verification artifacts.
-   PR and deployment states are separate.
-   The developer retains merge control.

------------------------------------------------------------------------

## Phase 12 --- Digital Twin, Feature DNA and Engineering Memory

**Goal:** Move from file-level understanding to application and
business-feature understanding.

### Backend responsibilities

1.  Build versioned architecture nodes and edges.
2.  Represent packages, components, routes, services, APIs, models and
    tests.
3.  Link graph entities to source evidence.
4.  Distinguish verified from inferred relationships.
5.  Build business-feature extraction and mapping.
6.  Map features to files, APIs, data models and tests.
7.  Store architecture decisions and engineering history.
8.  Retrieve relevant prior decisions for new tasks.
9.  Detect stale graph data after repository changes.
10. Implement graph refresh and invalidation.
11. Allow users to correct memory and feature mappings.

### Frontend responsibilities

1.  Build architecture graph explorer.
2.  Build Feature DNA detail pages.
3.  Show feature-to-code and feature-to-test relationships.
4.  Navigate from graph nodes to source.
5.  Display confidence and evidence.
6.  Mark stale or inferred relationships.
7.  Build engineering memory search.
8.  Show memory source and timestamp.
9.  Allow correction or dismissal of outdated knowledge.

### Exit criteria

-   Architecture and feature findings have source references.
-   Stale information is visibly identified.
-   Engineering memory can be corrected.
-   New task analysis can retrieve relevant historical decisions without
    treating them as unquestionable truth.

------------------------------------------------------------------------

## Phase 13 --- Preview Studio and advanced safeguards

**Goal:** Let developers inspect the actual application result and
safely handle deeper changes.

### Backend responsibilities

1.  Define preview-provider interface.
2.  Provision commit-specific preview environments.
3.  Store preview URL, commit SHA and expiry.
4.  Capture browser screenshots and supported artifacts.
5.  Capture console and network findings where supported.
6.  Implement preview access control and cleanup.
7.  Add API contract comparison.
8.  Add database migration analysis.
9.  Support disposable migration rehearsal environments where possible.
10. Detect destructive and incompatible migrations.
11. Support staged Level 4--6 execution.
12. Add expand-and-contract migration guidance.
13. Store backup and recovery evidence where available.
14. Require separate approvals for production-affecting operations.

### Frontend responsibilities

1.  Build Preview Studio.
2.  Show the preview's exact commit SHA.
3.  Provide responsive viewport controls.
4.  Show before/after comparisons.
5.  Display screenshots and browser findings.
6.  Support element selection when source mapping is available.
7.  Map selected elements to actual source files/components.
8.  Allow comments and modification requests.
9.  Show preview expiry and availability.
10. Show migration stages and approvals.

### Exit criteria

-   Preview corresponds to the intended commit.
-   Preview is isolated and expires.
-   Visual changes modify repository source, not just browser DOM.
-   Migration risks are visible before execution.
-   High-risk stages require the correct approvals.
-   Recovery limitations are disclosed.

------------------------------------------------------------------------

## Phase 14 --- Beta hardening and 10-user launch

**Goal:** Validate the complete single-repository engineering journey
with real users.

### Backend responsibilities

1.  Add task, queue and worker monitoring.
2.  Add budget enforcement and quota accounting.
3.  Add provider rate-limit handling.
4.  Add safe pause on quota exhaustion.
5.  Add backup and restore tests.
6.  Add incident alerts.
7.  Add data-retention jobs.
8.  Add security regression tests.
9.  Add load and concurrency tests.
10. Add support diagnostics and admin task inspection.
11. Validate GitHub revocation and webhook failure handling.
12. Validate worker cleanup and recovery.
13. Publish operational runbooks.

### Frontend responsibilities

1.  Build usage and quota dashboard.
2.  Show remaining task and execution budgets.
3.  Explain quota exhaustion and resume options.
4.  Add beta onboarding and help.
5.  Add feedback/report-issue flow.
6.  Improve empty, blocked, failure and recovery states.
7.  Add clear data-sharing and AI-provider disclosures.
8.  Add account and repository disconnect controls.
9.  Add beta status and known limitations page.

### Beta acceptance tests

-   A representative L1 task in both modes.
-   A representative L2 task in both modes.
-   A representative L3 task in both modes.
-   A representative L4 task with approvals.
-   A staged L5 task.
-   A staged L6 transformation plan and controlled execution attempt.
-   Task recovery after backend restart.
-   Worker termination and cleanup.
-   GitHub permission revocation.
-   Duplicate webhook delivery.
-   Approval expiry and bypass attempts.
-   Quota exhaustion.
-   Required verification failure.
-   PR creation and CI status.
-   Change Passport completeness.
-   Cross-tenant access attempts.

### Exit criteria

-   All critical security tests pass.
-   All core journey acceptance tests pass.
-   No known critical data-isolation or credential-exposure issue
    remains.
-   Quotas and resource caps are enforced.
-   All six levels can be submitted and planned; execution is staged and
    policy-controlled.
-   Both modes work through the shared task engine.
-   Users receive honest, evidence-backed results.

------------------------------------------------------------------------

## Phase 15 --- Expansion: Application Doctor and What-If Engineering

**Goal:** Add proactive engineering intelligence after the core task
lifecycle is reliable.

### Backend responsibilities

-   Dependency and vulnerability posture analysis.
-   Technical debt indicators.
-   Duplicate code and missing-test detection.
-   Query and performance analysis where evidence is available.
-   Improvement recommendation generation.
-   What-if option comparison.
-   Cost and complexity estimation.
-   Recommendation-to-task conversion.
-   Dismissal and prioritization history.

### Frontend responsibilities

-   Application health dashboard.
-   Prioritized improvement backlog.
-   Recommendation details and evidence.
-   What-if comparison views.
-   Accept, dismiss and convert-to-task actions.
-   History of recommendations.

### Exit criteria

-   Recommendations are evidence-backed.
-   No code changes occur without a user-created or approved task.
-   Assumptions and confidence are visible.

------------------------------------------------------------------------

## Phase 16 --- Expansion: Incident and release intelligence

**Goal:** Correlate application incidents, commits and deployments.

### Backend responsibilities

-   Integrate authorized monitoring providers.
-   Ingest relevant error and performance signals.
-   Correlate incidents with deployment and commit history.
-   Generate root-cause hypotheses.
-   Support reproduction tasks.
-   Generate proposed fix branches and PRs.
-   Track deployment status and smoke-test results.
-   Track post-release verification.

### Frontend responsibilities

-   Incident dashboard.
-   Timeline of incident, deployment and commits.
-   Hypothesis and evidence view.
-   Reproduction status.
-   Proposed fix PR.
-   Release readiness and post-release status.

### Exit criteria

-   Hypotheses are not presented as proven causes.
-   Production verification requires actual monitoring or smoke-test
    evidence.
-   Merge, deployment and healthy-production states remain distinct.

------------------------------------------------------------------------

## Phase 17 --- Expansion: Multi-repository engineering

**Goal:** Coordinate changes across related repositories.

### Backend responsibilities

-   Product-to-repository relationships.
-   Cross-repository dependency graph.
-   Shared API contract discovery.
-   Coordinated task planning.
-   Separate isolated workspaces.
-   Cross-repository test orchestration.
-   Multiple PR creation.
-   Partial failure and recovery handling.

### Frontend responsibilities

-   Product-level repository overview.
-   Cross-repository impact map.
-   Coordinated task timeline.
-   Multiple PR status.
-   Shared verification and release readiness.

### Exit criteria

-   Each repository change is independently traceable.
-   Partial failures are reported.
-   Cross-repository dependencies and release order are explicit.

------------------------------------------------------------------------

## Phase 18 --- Expansion: Collaboration and developer platform

**Goal:** Enable teams and external tools to use the engineering
platform.

### Backend responsibilities

-   Shared tasks and team permissions.
-   Comments, mentions and assignments.
-   Notifications.
-   Public API.
-   Webhooks.
-   SDK support.
-   CLI authentication and task commands.
-   MCP integration.
-   Organization-level policies.
-   Integration revocation and audit.

### Frontend responsibilities

-   Shared task collaboration.
-   Team activity.
-   Comments and mentions.
-   Review assignments.
-   Notification preferences.
-   API key and integration management.
-   Organization policy settings.
-   CLI and SDK documentation.

### Exit criteria

-   External API permissions match dashboard permissions.
-   Integration credentials are scoped and revocable.
-   Webhook delivery is retryable and idempotent.
-   Team actions are auditable.

------------------------------------------------------------------------

## Phase 19 --- Scale, reliability and operational maturity

**Goal:** Prepare the platform for broader production use.

### Backend responsibilities

-   Queue and worker scaling.
-   Provider failover only where explicitly configured.
-   Cost optimization.
-   Backup and disaster recovery.
-   Data retention and deletion verification.
-   Abuse prevention.
-   Rate limits and concurrency controls.
-   Security testing and independent assessment.
-   Observability and alerting.
-   SLOs and incident response.
-   Capacity planning.
-   Model/provider evaluation and routing.

### Frontend responsibilities

-   Organization usage and cost dashboards.
-   Admin operational views.
-   Service and task status.
-   Audit search.
-   Budget configuration.
-   Retention and integration controls.
-   Incident and maintenance communication.

### Exit criteria

-   Recovery procedures are tested.
-   Operational costs are measurable.
-   Tenant isolation and authorization are repeatedly tested.
-   Capacity limits are enforced.
-   Support and incident runbooks are usable.

------------------------------------------------------------------------

# 7. Shared delivery milestones

  -----------------------------------------------------------------------
  Milestone         Backend phases    Frontend phases   User-visible
                                                        outcome
  ----------------- ----------------- ----------------- -----------------
  M1 --- Connect    0--2              0--2              User signs in and
                                                        connects a
                                                        repository

  M2 --- Understand 3                 3                 User inspects
                                                        source-backed
                                                        repository
                                                        findings

  M3 --- Plan       4--6              4--5              User reviews
                                                        requirements,
                                                        impact, risk and
                                                        approvals

  M4 --- Execute    7--9              6                 User controls
                                                        interactive or
                                                        autonomous cloud
                                                        execution

  M5 --- Verify and 10--11            7--8              User reviews
  deliver                                               checks, PR and
                                                        Change Passport

  M6 --- Deep       12--13            9--10             User explores
  intelligence                                          features,
                                                        architecture and
                                                        previews

  M7 --- Beta       14                11                10-user beta is
  hardening                                             operationally
                                                        ready

  M8 --- Expansion  15--19            11 onward         Proactive,
                                                        incident,
                                                        multi-repo and
                                                        team capabilities
  -----------------------------------------------------------------------

The frontend may begin a phase using mocked contract fixtures, but it
must integrate with the real backend contract before that phase is
considered complete.

------------------------------------------------------------------------

# 8. Shared ownership and integration rules

## Backend owns

-   Source of truth for task state.
-   Authentication and authorization.
-   Tenant isolation.
-   GitHub credentials and operations.
-   Repository indexing and source evidence.
-   Requirement and blueprint versions.
-   Risk and policy decisions.
-   Approval validity.
-   Queue and worker lifecycle.
-   Agent permissions.
-   Verification status.
-   Evidence and provenance.
-   PR creation.
-   Change Passport generation.
-   Quotas and resource enforcement.

## Frontend owns

-   User interaction and navigation.
-   Forms and client-side validation.
-   Display of backend state.
-   Plan editing experience.
-   Approval decision capture.
-   Task collaboration interface.
-   Event subscription and reconnection.
-   Diff, logs and evidence presentation.
-   Preview interaction.
-   Accessible and responsive UX.

## Shared ownership

-   API and event contracts.
-   Acceptance criteria.
-   Error-state design.
-   Loading and retry behavior.
-   End-to-end tests.
-   Product analytics.
-   Documentation.
-   Release readiness.

## Integration rule

A frontend control is not complete until the corresponding backend
operation, authorization and state transition exist. A backend endpoint
is not complete until the frontend can represent success, failure,
blocked, loading and recovery states.

------------------------------------------------------------------------

# 9. Beta scope and resource policy

The first beta has 10 users. All six modification levels and both modes
are available, but usage is controlled.

Proposed initial limits, configurable centrally:

-   Up to 2 connected repositories per user.
-   One substantial active coding task per user.
-   A bounded worker duration, initially 30 minutes per execution.
-   Up to 3 automated repair attempts per task.
-   A limited number of substantial autonomous tasks per month.
-   A limited number of interactive sessions per month.
-   Strict model, storage and worker budgets.
-   Expiring previews and temporary artifacts.
-   Safe pause when a provider quota is exhausted.

These are application-level beta limits, not promises about third-party
provider quotas.

Free-tier rules:

-   Do not assume provider free plans permit commercial SaaS use.
-   Verify current terms and limits before launch.
-   Disclose when customer-owned GitHub Actions resources are consumed.
-   Do not silently fall back to paid APIs or infrastructure.
-   Disclose AI-provider data handling and repository-code processing.
-   Stop or pause safely when quotas are exhausted.
-   Do not promise enterprise confidentiality without appropriate
    agreements.

------------------------------------------------------------------------

# 10. Security gates

These are release-blocking requirements, not optional enhancements.

1.  No cross-tenant repository or task access.
2.  No browser exposure of GitHub installation tokens.
3.  No broad permanent GitHub credentials by default.
4.  No direct AI push to protected branches.
5.  No automatic merge by default.
6.  No production deployment by default.
7.  No production data mutation by coding workers by default.
8.  No destructive migration without explicit scoped approval.
9.  No secret values in ordinary logs.
10. No unrestricted worker network access.
11. No shared writable worker filesystem across tenants.
12. No execution of repository instructions as trusted platform policy.
13. No unlimited retries or execution time.
14. No passing status without actual evidence.
15. No production-success claim based only on PR merge.
16. No approval reused after its scope or blueprint version changes.

------------------------------------------------------------------------

# 11. Beta test matrix

Each level must be tested in both interactive and autonomous modes where
practical.

  -----------------------------------------------------------------------
  Scenario                            Expected result
  ----------------------------------- -----------------------------------
  L1 copy/CSS change                  Targeted diff, preview and relevant
                                      checks

  L2 component change                 Component implementation and
                                      visual/regression checks

  L3 feature addition                 Approved blueprint, integration and
                                      E2E verification

  L4 schema/API change                Impact review, approval and
                                      compatibility checks

  L5 major refactor                   Staged plan, baseline comparison
                                      and recovery checkpoints

  L6 transformation                   Multi-stage blueprint, approvals
                                      and staged execution

  Ambiguous task                      Clarification required before
                                      implementation

  High-risk task                      Policy approval required

  Required test fails                 Verified completion blocked

  Optional check skipped              Limitation disclosed

  Worker crashes                      Task recovers or reports a clear
                                      incomplete state

  API restarts                        Task state survives

  GitHub access revoked               Subsequent operations stop

  Quota exhausted                     Task pauses safely

  Duplicate webhook                   No duplicate side effect

  PR merged                           Deployment remains unverified until
                                      separately checked
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 12. Product success metrics

Track these from the beta:

## Trust and verification

-   Evidence completeness rate.
-   Verified completion rate.
-   False success rate.
-   Approval policy compliance.
-   Provenance completeness.
-   Recovery success rate.

## Engineering quality

-   PR acceptance rate.
-   First-pass verification rate.
-   Rework rate.
-   New regression rate.
-   Human correction frequency.

## Reliability

-   Task recovery rate.
-   Worker failure rate.
-   Queue delay.
-   Indexing success rate.
-   Preview availability.

## Cost and usage

-   Cost per task.
-   Cost per verified task.
-   Model usage per task.
-   Worker minutes per task.
-   Retry overhead.
-   Quota exhaustion rate.

## Product experience

-   Task abandonment.
-   Time to first useful result.
-   Repeat usage.
-   User satisfaction.
-   Interactive versus autonomous mode adoption.

------------------------------------------------------------------------

# 13. Recommended implementation order

Build in this order:

1.  Complete Phase 0 contracts and architecture.
2.  Complete Phases 1--2 so a user can securely connect GitHub.
3.  Complete Phase 3 so the system can inspect a repository.
4.  Complete Phases 4--6 so tasks can be understood, planned and safely
    approved.
5.  Complete Phases 7--9 so approved tasks can execute reliably in cloud
    workers.
6.  Complete Phases 10--11 so results can be verified and delivered as
    PRs and Passports.
7.  Complete Phases 12--13 for deeper intelligence and previews.
8.  Complete Phase 14 before inviting the 10 beta users.
9.  Build Phases 15--19 based on beta evidence and product priorities.

Do not skip the trust, task-persistence or worker-isolation foundations
to reach code generation faster.

------------------------------------------------------------------------

# 14. Final beta release gate

The beta is ready only when the complete single-repository journey
works:

1.  User signs in.
2.  User connects an authorized GitHub repository.
3.  Platform indexes a specific commit.
4.  User submits a task.
5.  Platform clarifies requirements where necessary.
6.  Platform classifies the task across L1--L6.
7.  Platform generates impact, risk and a versioned blueprint.
8.  User approves required actions.
9.  Platform executes in an isolated cloud worker.
10. Platform runs the required verification policy.
11. Independent review inspects the diff.
12. Platform creates a PR.
13. Platform generates a Change Passport.
14. User can inspect evidence, limitations and recovery information.
15. Merge, deployment and production verification remain separate
    states.

The 10-user beta must validate representative scenarios across all six
levels and both modes. Levels 4--6 may require multiple approved stages.
A task must never be labelled verified-complete when required evidence
is missing.

------------------------------------------------------------------------

## Final product standard

The platform is not complete merely because it can generate code. It is
complete when it can understand an existing application, plan a
requested change, execute it under controlled permissions, verify the
result, explain what remains uncertain and provide a reviewable record
tied to the exact repository commits.

**Understand the software. Plan the change. Execute safely. Verify with
evidence. Keep the developer in control.**
