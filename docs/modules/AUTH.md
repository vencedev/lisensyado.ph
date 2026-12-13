# Authentication and Identity Module

**Status:** Active baseline.

## Purpose and ownership

Credentials, sessions/tokens, OAuth identity linkage, authentication lifecycle.

## Proposed dependencies

Users, Organizations (authorization context only).

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- credential storage and verification
- session/token lifecycle
- OAuth provider callback handling
- account recovery and verification (if approved)

## Boundary rules

- Never expose credential/session internals to other modules.
- Do not use profile records as an authentication source of truth.
- Rate-limit sensitive authentication flows.

## Persistence and API

- PostgreSQL stores credentials and sessions; Redis session entries are a
  bounded cache, not the authentication source of truth.
- The session guard resolves a current `UserSummary` through the public
  `UsersService` interface. `GET /auth/me` resolves the public profile,
  including its time-limited avatar URL.
- Registration responses use `AuthUserDto`. Password and Google sign-in return
  either the authenticated profile or a persisted in-app approval request.
- By default, new sign-ins are limited to one active session per User. An
  Admin can enable multi-device login for selected Users. When enabled, future
  sign-ins create independent sessions without replacing existing sessions.
  Disabling it only
  affects future sign-ins and does not revoke sessions that are already active.
  `PATCH /admin/users/multi-device-login` updates the setting for selected
  Users. With the setting disabled, a sign-in while one or more sessions are
  active creates a pending request and does not grant the new device access.
  The existing authenticated device polls for requests, including after
  reconnecting. Approving revokes all current sessions; the requesting device
  receives its session when it claims the approval. Denying preserves current
  sessions.
  Unanswered requests expire after 24 hours. An approved request remains
  claimable when the requesting device reconnects, and the requester receives a
  session only when it confirms the approval. If the existing device is lost or
  unavailable, the requester can instead send a time-limited email code to the
  account's registered email. Verifying it revokes old sessions and activates
  the requesting device.
- Email recovery codes are six digits, expire after 10 minutes, allow five
  attempts, and can be sent at most three times per sign-in request with a
  60-second cooldown. The code is stored as an HMAC using `AUTH_OTP_SECRET`.
- Auth recovery email is sent directly through the connected Gmail mailbox's
  Gmail API; it does not use Resend. Configure `GMAIL_OAUTH_CLIENT_ID`,
  `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL`, and
  a random `AUTH_OTP_SECRET` of at least 32 characters on the API server. The
  Google Cloud project must have the Gmail API enabled, and its OAuth grant for
  the sender mailbox must include
  `https://www.googleapis.com/auth/gmail.send` and offline access. The refresh
  token must belong to the configured OAuth client. Keep the refresh token and
  client secret in server-side secret storage and never expose them to the web
  application.
- Gmail delivery is for low-volume application sign-in recovery and remains
  subject to Google's sending limits and account policies. If Gmail is not
  configured or rejects delivery, the code request fails explicitly; in-app
  device approval remains available.
- The pending device token is held in an HttpOnly cookie and only its hash is
  stored in PostgreSQL. Approval requests are durable in PostgreSQL, not Redis.
  Session rows are checked in PostgreSQL before cached user data is used, so
  deleting a session takes effect immediately even when Redis has a cache entry.
- HTTP endpoints and OpenAPI schemas: define per feature specification.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [x] Cookie session strategy
- [ ] Supported OAuth providers
- [x] In-app approval for replacing an active session
- [x] Account recovery by registered-email code

## Implementation notes

The Users profile controller is composed in `AuthModule` so it can reuse the
session guard without a module cycle; profile persistence remains owned by
`UsersService`. Do not treat this document as a complete PRD or schema. Update
it when decisions are approved, and link relevant ADRs and feature specs.
