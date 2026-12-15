# Feature Specification: Platform Staff Portals

**Status:** Proposed  
**Owner:** Product and engineering owners TBD  
**Last updated:** 2026-12-14

## 1. User outcome

Admin can delegate platform work to existing Users through custom staff roles,
without giving those Users the full Admin privilege set. Each role has a
role-specific portal interface that exposes its granted capabilities.

## 2. Context and evidence

- The current API stores one string role on a User. `RolesGuard` compares that
  string against route metadata; the built-in account roles are Admin and
  Reviewee.
- The current web Admin layout also checks for the literal `admin` role.
- The Users module says not to assume a User has exactly one role, while the
  Organizations module leaves role granularity open.
- The user approved a global platform staff model with multiple roles per User,
  additive capabilities, and separate role-specific portal experiences.
- See [ADR 0009](../../adr/0009-admin-managed-staff-roles.md).

## 3. Scope

### In scope

- The Auth module owns Staff Role management and exposes the public
  authorization interface consumed by business modules.
- An application-defined catalog of action-level Capabilities corresponding
  to supported platform operations.
- Built-in Admin authority over all available Capabilities.
- Custom Staff Roles managed only by Admin, each grouping Capabilities and
  having one shared portal navigation/layout.
- Each Staff Role presents either all Programs or an Admin-selected set of
  Programs in its portal. This controls the interface's available Program
  workspaces; API authorization remains based on Capabilities.
- Draft roles with no access; Admin can activate a role after granting
  capabilities. Granted capabilities appear in default
  navigation.
- Admin can assign custom roles to existing Users. A User may hold multiple
  Staff Roles in addition to the built-in Admin or Reviewee Account Role.
  Instructor is a Staff Role, not a built-in Account Role.
- Role-specific portal experiences within the existing web application. Users
  with multiple Staff Roles can switch portals; sign-in opens the last-used
  portal, or the only assigned portal.
- Program availability selection for each Role Portal, including an explicit
  all-Programs option.
- Admin may preview a role portal and arrange its navigation/layout. Every
  granted capability remains visible; layout cannot grant or revoke access.
- Role/capability changes take effect immediately for all assigned Users.
- Retiring a role removes its assignments and access while retaining role and
  audit history.
- Audit records for role creation, changes, retirement, capability grants,
  and role assignments. Only Admin can view the audit trail.
- Staff Role names are trimmed, 2-50 characters, case-insensitively unique,
  and cannot match the built-in names `admin` or `reviewee`.
  Roles may be renamed while they are not retired.

### Out of scope

- Staff invitations or account creation. Staff roles apply only to existing
  Users.
- Review Center-scoped roles or organization-specific authorization.
- Program-scoped API authorization; Program availability is portal interface
  configuration, while Capabilities remain the API security boundary.
- User-defined capability keys, custom pages/widgets, custom branding, or
  hiding granted capabilities from navigation.
- Separate deployed applications per role.
- Restricting API authorization to the currently selected portal.
- An audit-retention duration; this requires a separate privacy/compliance
  decision.

## 4. User flows

1. Admin creates a draft Staff Role.
2. Admin chooses whether its portal presents all Programs or selected
   Programs. Admin can change this scope later.
3. The role editor lists application-defined Capabilities by business action.
   Selecting a Capability grants it to the role; the portal receives its
   default navigation entry.
4. Admin selects any available Capability.
5. Admin activates the role after its capabilities are configured. The role
   can then be assigned to existing Users.
6. Admin assigns one or more eligible roles to an existing User. The change
   applies immediately; the recipient does not need to accept an invitation.
7. A User with multiple Staff Roles switches between their role portals. The
   selected portal changes the interface only; API access is the union of all
   assigned roles.
8. Admin previews a role portal and arranges its shared navigation/layout.
   Admin cannot hide a granted capability.
9. A role edit immediately changes effective access for every assigned User.
   Retiring a role removes its assignments and access, while preserving its
   definition and audit history.
10. A staff User's Overview presents workspaces and actions for the currently
    selected Staff Role, rather than Reviewee study progress.

## 5. Acceptance criteria

- The capability catalog is defined by the application; Admins cannot create
  arbitrary capability keys.
- Every protected API operation declares and enforces the required
  action-level Capability. Hiding or changing a portal never substitutes for
  server authorization.
- Admin is authorized for every available Capability.
- Only Admin may grant Capabilities to a Staff Role.
- Only Admin may create, update, activate, retire, or assign Staff Roles.
- Built-in Account Roles are limited to Admin and Reviewee; staff duties use
  Admin-managed Staff Roles.
- A User's effective permissions are the union of all assigned Staff Roles,
  regardless of the currently selected portal.
- New roles begin as drafts with no access. Only active roles can be assigned.
- Adding a Capability to an active role makes it effective immediately and
  adds its navigation entry by default. Removing a Capability revokes access
  immediately and removes the entry.
- All granted capabilities remain discoverable in the role's navigation;
  layout customization cannot hide them or change permissions.
- Role layouts are shared by all Users assigned to the role. Only Admin can
  arrange them or preview them.
- A Role Portal configured for selected Programs only presents those Program
  workspaces; choosing all Programs presents every active Program. This
  presentation scope does not grant or revoke API Capabilities.
- The staff Overview reflects the currently selected Staff Role and only
  links to that portal's granted workspaces; it does not present Reviewee study
  progress or onboarding.
- Retiring a role removes its User assignments immediately and preserves the
  role record and associated audit history.
- Role creation, edits, retirement, capability grants, and assignments record
  actor, timestamp, and before/after details. Only Admin can read the audit
  trail.

## 6. Module ownership

- Owning module: Auth. It owns Staff Role management, capability evaluation,
  and the public authorization interface.
- Consuming modules: business modules declare the Capabilities required by
  their operations through documented public interfaces; the web application
  renders each role portal from the authorized capability set.
- No module may read another module's private repositories or tables to make
  authorization decisions.

## 7. API contract

Role management, assignment, portal configuration, and capability
authorization operations are defined by NestJS DTOs and OpenAPI. Each
protected operation documents its required Capability and authentication
requirement. Regenerate the OpenAPI contract and web client types together
when the API changes.

## 8. Data and consistency

- The Capability catalog is application-defined. Role definitions,
  role-capability grants, User-role assignments, portal layout, and audit
  records are durable data and use PostgreSQL as their source of truth.
- Role updates and assignments are immediately effective; do not snapshot
  permissions into User records.
- Role retirement is a durable state change that removes assignments without
  deleting the role or audit history.
- Role edits, assignment changes, retirement, and audit writes must be
  transactionally consistent.
- Audit retention period: TBD; decide before implementation.

## 9. Redis and background jobs

Not required for the role and portal model.

## 10. Security and privacy

- Authenticate Users and enforce each Capability on the server for every
  protected action; the portal is not a security boundary.
- Use the union of a User's assigned custom Staff Role capabilities, not the
  selected portal, to authorize API actions.
- Program availability on a Staff Role shapes its portal interface only;
  action authorization remains capability-based.
- Only Admin can create, modify, activate, retire, or assign Staff Roles.
- These are platform-wide staff roles only. Review Center authorization and
  tenant-scoping rules remain separate and must not be inferred from this
  model.
- Audit privileged role and assignment changes. Do not select an audit
  retention period without a privacy/compliance decision.

## 11. UX states

- Draft roles clearly indicate that they grant no access and cannot be
  assigned.
- Users with one role enter that portal directly; users with multiple roles
  return to their last-used portal and can switch among assigned portals.
- A new capability appears in the default navigation; role layout cannot hide
  granted capabilities.
- Admin can preview portal navigation without impersonating a User.
- Loading, save, activation, assignment, and permission-denied failures are
  explicit; no failed operation is presented as successful.
- Portal switching and role management are keyboard-accessible and expose
  accessible names for the active portal.

## 12. Observability

Record role, capability, and assignment changes in the audit trail with actor,
timestamp, and before/after details. Define operational logs, metrics, and
alerts during implementation planning.

## 13. Test plan

- Unit tests for capability-set calculations, Admin-only role management,
  role lifecycle, and role retirement.
- API integration tests proving each operation enforces its required
  Capability, including direct requests that bypass portal navigation.
- Tests that multiple roles produce additive authorization independent of the
  selected portal.
- Tests that role edits and retirement affect assigned Users immediately.
- Tests that draft roles cannot be assigned and retired roles have no
  assignments or access.
- Tests that non-Admin Users cannot create, modify, activate, retire, or
  assign Staff Roles.
- Tests that Admin can manage all custom roles and retains all available
  capabilities.
- Tests for audit records and Admin-only audit access.
- Contract tests and E2E coverage for role creation, assignment, portal
  switching, Admin preview, and layout behavior.

## 14. Risks and open decisions

- **Authorization module ownership and public interface:** role checks span
  business modules. **Resolved:** Auth owns role management and capability
  evaluation.
- **Initial capability inventory:** derive the application-defined action
  catalog from the current and planned Admin operations.
- **Audit retention:** explicitly undecided; resolve privacy/compliance
  requirements before implementing retention.
- **Role naming constraints:** **Resolved:** names are trimmed,
  case-insensitively unique, built-in Account Role names are rejected, and
  non-retired roles may be renamed.
- Review Center-specific roles remain out of scope and require their own
  tenancy decision.
- Existing code used a single `users.role` string including Instructor; the
  migration moves any existing Instructor access to a custom Staff Role and
  constrains built-in Account Roles to Admin and Reviewee.

## 15. Release and rollback

Define schema migration, API/OpenAPI rollout, web client regeneration, and
rollback after the authorization module boundary and data model are approved.
Preserve existing Admin access throughout migration; do not deploy UI-only
authorization changes.
