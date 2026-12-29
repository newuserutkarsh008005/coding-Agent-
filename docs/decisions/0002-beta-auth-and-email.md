# ADR 0002: Beta authentication and email delivery

Status: accepted for Phase 0 design, 2026-12-29

## Context

The beta needs both GitHub and passwordless email sign-in. The application uses a separate API process, PostgreSQL and Prisma. The user has an existing Brevo account for email delivery. GitHub App repository installation remains separate from user sign-in.

## Decision

Use Better Auth in the backend API for identity and sessions, with its Prisma adapter, GitHub social provider and magic-link plugin. Integrate the plugin's email send callback with Brevo's transactional email API. Keep Better Auth tables in the database package and manage their migrations with Prisma. Keep tenant membership, project authorization and sensitive-action policy in platform domain modules, enforced server-side after authentication.

Email links must be short-lived and single-use. Use database-backed verification records, an explicitly verified sender, rate limits and non-enumerating responses. Keep Brevo credentials on the server, redact them from logs, and pause email login with a clear error if sending fails or quota is exhausted. Do not link GitHub and email identities solely because their email strings match; require verified, explicit account linking.

## Rationale and limits

Better Auth documents GitHub social sign-in, a magic-link plugin, and a Prisma adapter. Brevo documents transactional email through its API. This design keeps identity handling in the backend domain and avoids building OAuth and token consumption from scratch. It is a Phase 0 design decision, not a claim that Phase 1 authentication is implemented or tested.

Brevo's published free-plan limits and terms can change. Confirm the account's transactional-email eligibility, daily quota, sender/domain verification, data handling and commercial-use terms before beta launch. Do not silently switch to a paid tier.

Sources: https://better-auth.com/docs/basic-usage, https://better-auth.com/docs/plugins/magic-link, https://better-auth.com/docs/adapters/prisma, https://developers.brevo.com/docs/send-a-transactional-email, https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan
