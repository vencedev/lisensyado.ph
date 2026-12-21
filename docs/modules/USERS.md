# User Profiles Module

**Status:** Active profile boundary; some preferences remain unapproved.

## Purpose and ownership

User profile and user lifecycle data independent of credential mechanics.

## Proposed dependencies

Auth.

Dependencies are through public module interfaces, not private repositories/entities.

## Initial capabilities

- profile read/update
- Admin-controlled permanent account deletion
- user-facing preferences when not owned elsewhere
- account name, optional nickname, and target exam date
- user-customized profile photo

## Boundary rules

- Auth owns credential secrets and sessions.
- Do not assume a user has exactly one organization or role.

## Persistence and API

- PostgreSQL remains the source of truth. `users.nickname` and
  `users.avatar_object_key` store the optional nickname and private storage key.
- Profile updates require account name and target exam date; nickname is
  optional. Email remains read-only in profile settings.
- `PATCH /users/me/profile` updates those profile fields.
- Profile photos use `POST /users/me/avatar-upload-url` and
  `PATCH /users/me/avatar`. Uploads are user-scoped, presigned, limited to
  PNG/JPEG/WebP, and capped at 5 MB. The API returns a time-limited avatar URL,
  never the storage key.
- The HTTP controller is composed in `AuthModule` to reuse its session guard;
  it calls the exported `UsersService` interface and does not access Auth
  internals.
- Admins can permanently delete another User through
  `DELETE /admin/users/:userId`. The operation revokes sessions, deletes the
  User and account-owned database records (including registrations, learning
  progress, exam attempts, Subscriptions, Support Chat messages, and Payment
  Proofs), and deletes their profile and Payment Proof images from object
  storage. It cannot be restored; the person must sign up again, creating a
  new User with no previous data. An Admin cannot delete their own account or
  the last active Admin. Shared records such as Staff Roles and exam schedules
  remain, with the deleted User's creator/actor references cleared.
- Admins can ban or unban a User through `PATCH /admin/users/:userId/status`.
  Banning blocks sign-in and revokes sessions but preserves the User and all
  their data; unbanning restores sign-in. An Admin cannot ban themselves or
  the last active Admin.
- Events/jobs: define names, payload versions, idempotency, and retry policy before implementation.

## Security and tenancy

- Authentication and authorization requirements must be specified per operation.
- Verify tenant/resource scope on the server.
- Minimize sensitive data in logs and job payloads.
- Define audit requirements for privileged or irreversible actions.

## Tests

At minimum, add unit tests for domain rules and integration tests for persistence and public interfaces. Add authorization, tenant-isolation, idempotency, concurrency, and failure/retry tests wherever the capability requires them.

## Open decisions

- [ ] Whether account name or target exam date needs verification
- [x] Account deletion: permanently remove account-owned database data and
      stored images; require a fresh sign-up
- [ ] Audit-event retention outside the explicitly cleared creator/actor references
- [ ] User uniqueness and lifecycle rules
- [ ] Retention/cleanup policy for replaced profile-photo objects

## Implementation notes

The profile fields and upload behavior above were selected for the account
settings feature. Existing accounts may have no target exam date until it is
set in settings. Replaced profile-photo objects are not currently deleted.
This document is not a complete PRD; update it when additional decisions are
approved and link the relevant ADR or feature specs.
