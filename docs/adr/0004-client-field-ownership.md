# ADR 0004: Client onboarding field ownership

- Status: Accepted
- Date: 2026-08-20

## Context

Coach-prefilled data, client-entered intake, and private professional notes must not be mixed
in one unrestricted update model.

## Decision

- Clients may edit their own name, phone, birth date, height, work/activity information,
  training background, food preferences and aversions, goals, allergies, medications, and
  previous injuries inside the active workspace.
- Account email is read-only in the intake flow. Email change requires a separate
  re-verification workflow.
- Owners and Coaches may correct client-editable intake fields for clients they manage. Actor,
  UTC timestamp, and optimistic concurrency version are retained for every update.
- Coach professional notes and coach-block state are separate coach-only fields and are never
  returned in the client's self-profile contract.
- Initial bodyweight is submitted with an explicit unit and measurement date and becomes a
  tenant-owned progress observation. It is not copied into a second mutable "current weight"
  profile field.
- Onboarding completion requires an adult birth date, valid height, initial bodyweight, and a
  non-empty goal. Other sensitive answers may be omitted or explicitly left blank.
- Profile photography is optional. Bytes and publication metadata will use the Media module's
  validated upload flow; Phase 1 does not introduce an unsafe ad hoc upload endpoint.

## Consequences

- Client and coach updates use different request contracts and authorization policies.
- Backend validation remains authoritative even when Angular hides coach-only controls.
- Sensitive intake values are excluded from logs, notification payloads, and generic audit
  messages.
- Since the trainee fix plan's CX13a (4 Dec 2026, CLI-032): a self-directed trainee's coded answers (experience,
  place, days a week and goal) and the house's ask for a program at home are the person's alone. The staff's
  correction above does not reach them: no staff route writes them, the trainee's own coach reads them as the
  private side, and a database check keeps them empty on any profile that is not self-directed. Each change keeps
  its version and a history row naming the fields, never their values.

