# ADR 0004: GitHub App credentials and webhook foundation

Status: accepted for Phase 2 foundation, 2026-12-29

Use a GitHub App for repository authorization. Keep App ID, PEM private key and webhook secret server-side. Create short-lived installation tokens on demand; never persist or return them to the browser. Sign app JWTs with RS256 and a maximum ten-minute lifetime. Restrict webhook bodies to 1 MiB, verify `X-Hub-Signature-256` before parsing, and deduplicate on GitHub delivery ID.

Persist installation-to-workspace mapping, installation account and permissions, selected repository identity, and revocation status. Treat deleted and suspended installations as unavailable. Required App configuration is documented in `apps/api/.env.example`.

Owners and admins can start setup for a workspace. The returned random state is stored only as a SHA-256 hash, expires after ten minutes, and is consumed once by the authenticated callback. The callback confirms the installation through GitHub's App API before associating it with the workspace. Repository discovery and selection use a fresh installation token, verify the repository is in that installation's visible list, and write an audit event.

The App must be configured with only required repository permissions, the callback URL `/v1/github/installations/callback`, and subscribed to installation lifecycle and repository-access events. Do not grant it branch-protection or ruleset bypass. Actual permissions and callback URLs must be reviewed in GitHub App settings before connecting a customer repository.
