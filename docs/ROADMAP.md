# TB Gym Delivery Roadmap

This roadmap favors complete vertical slices and enforceable invariants over building 13
screens backed by partial logic. Phase ordering reflects dependency, not visual priority.

## Phase 0: Foundation scaffold

Status: implemented by this architecture pass.

- Preserve the legacy application as a reference (`base44/`, removed on 2026-12-23; in git at `6f90cade`).
- Establish .NET 10, EF Core 10, PostgreSQL 18, and Angular 22 workspaces.
- Create module assemblies and enforce no direct module-to-module references.
- Prove Identity cookie/XSRF setup, tenant membership authorization, EF tenant filtering,
  audit fields, `xmin` concurrency, health checks, OpenAPI, and one client endpoint.
- Add provider ports for jobs, messaging channels, storage, nutrition data, AI, and payment.
- Add Docker local development and domain/architecture/API/Angular smoke tests.
- Record architecture and unresolved domain decisions.

Exit: clean restore/build/test/format/lint/audit; API liveness works without PostgreSQL and
readiness accurately reports PostgreSQL availability.

## Phase 1: Identity, tenancy, and client onboarding

Dependencies: approved tenant/account/invitation and field-ownership decisions recorded in
ADRs 0002-0004.

Status: implemented and reviewed 2026-08-20 for the approved "coach invites the first real
client" vertical slice.

- Record ADRs for tenant shape, identity reuse, time zone, privacy jurisdiction, and field
  ownership.
- Complete account lifecycle: registration/invite-only policy, email verification, password
  reset, security stamp invalidation, lockout, session management, and platform block.
- Create a workspace automatically for an independent coach, support workspace switching,
  and persist configurable culture, time zone, currency, and week-start settings.
- Build client invitation drafts, email delivery records, expiry, resend, revoke,
  acceptance, and existing-account linking.
- Build client intake with coach/client field permissions, units, sensitive-data handling,
  validation, initial bodyweight persistence, coach-only notes, and field-level audit events.
- Generate the Angular API client from versioned OpenAPI and map generated DTOs to view
  models.
- Add PostgreSQL integration fixtures and cross-tenant denial tests for every route.
- Add CI for .NET, Angular, migrations, formatting, dependency audit, and container build.

Exit: a coach can securely create a workspace, invite a new or existing user, complete the
approved intake workflow, and prove that another tenant cannot read or mutate it.

Explicitly deferred: organization staff invitations and membership administration,
WhatsApp delivery, production media/profile photos, and a production transactional email
adapter. Their boundaries exist, but they are not represented as finished Phase 1 behavior.

## Phase 2: Subscriptions, manual payments, and access

Dependencies: Phase 1.

Status: implemented 2026-08-20 for the commercial/access foundation. Phase 3 must not start
until Phase 2 is reviewed and the Phase 3 decisions in `DOMAIN-RULES.md` are answered.

- Separate products, immutable offers, enrollments, entitlement coverage, payments, and
  workspace relationship status. Fixed-duration offers are implemented; recurring billing
  remains architecture only.
- Add explicit pending/active/paused/cancelled/expired transitions, historical renewal, and
  full-payment access with append-only manual receipts.
- Add PostgreSQL checks, tenant-composite foreign keys, immutable-ledger triggers, and a
  partial GiST exclusion constraint per tenant/client/feature/date range.
- Centralize coaching-feature access and return backend reason codes for unpaid, upcoming,
  paused, expired, blocked, and granted states.
- Build coach product management and client commercial workflows for assignment, payment,
  history, renewal, lifecycle, and workspace-local block/unblock.
- Persist idempotent, timezone-aware notification outbox jobs for payment required,
  activation, ending soon, expiration, and renewal. Provider dispatch remains deferred.
- Add versioned legal-document and append-only consent architecture without inventing legal
  wording.
- Test adjacent/overlapping coverage, a real race, non-conflicting concurrent services,
  simultaneous identical command retries, stale writes, payment idempotency/history,
  currency snapshots, access authorization, notification deduplication, tenant isolation,
  and relationship-scoped blocking.

Exit: enrollment, payment, entitlement, and relationship state reliably determine access,
with no duplicate or overwritten commercial history.

Explicitly deferred: automated/recurring provider payments, refunds/reversals/credits,
installment schedules, a notification dispatch worker, final legal documents, and any
training/nutrition/chat feature implementation.

## Phase 3: Exercise library, training, and strength

Dependencies: Phase 2.

Status: implemented and independently remediated 2026-08-21. Decisions and intentionally
deferred scope are recorded in ADR 0007.

- Build tenant exercise/category library, exercise versions, media metadata, uploads, and
  signed viewing access.
- Build training templates, weeks, days, ordered exercises, per-exercise defaults, and
  per-set overrides.
- Implement assignment as a deep client snapshot tied to one subscription and versioned
  source template.
- Implement coach edits, audit history, future-week locking, explicit reveal overrides,
  daily client view, completion, and typed notes.
- Build versioned 1RM observations and program strength snapshots.
- Implement one documented RPE/RIR/load model with valid ranges, plate rounding,
  explanations, deterministic duplication, and manual override protection.
- Add invariant and snapshot tests before adding advanced progression models.

Exit: a coach can safely assign and adjust a mesocycle, and a client can see/complete only
authorized dated work while calculations remain reproducible.

Implemented exit evidence includes a real PostgreSQL coach/client workflow, database-level
history guards, generated Angular contracts, a dense template/exercise workflow, enrollment-
bounded client assignment, reviewed progression, protected media, and a focused client
workout logger. The remediation adds reachable audited lifecycle operations, one authoritative
coverage policy for all date mutations, native-browser private media delivery, resilient
per-set Angular drafts, bounded/predicated `Today` reads, upload abuse controls, paged growing
collections, fixed strength boundaries, and required PostgreSQL release tests.

The remediation checkpoint contains 31 Phase-3-specific automated tests, including 19 added
during remediation, and was accepted through a live Chrome coach/client journey against the
Dockerized API and PostgreSQL. The browser run also verifies the compact mobile workout grid,
native protected-media rendering without `X-Tenant-Id`, and real five-minute grant expiry.

Closed-beta Slice 1 extends the existing Phase 3 surface without opening a new domain phase: bounded
upcoming/resumable and coach-workout reads, a client-focused Today runner, client account navigation,
coach-to-client message handoff, and read-only workout review. It preserves the existing write APIs,
schema and invariants; RPE remains canonical and choosing a preferred client effort-input scale is
deferred.

Explicitly deferred: supplemental mesocycles, completion correction, arbitrary edits to started
sessions, large analytics/PR dashboards, a production object-store/scanner/CDN adapter, and media
retention/purge jobs. (The owner lifted two deferrals on 2026-10-05, more progression transforms
and an intentional future working-max rebase: steps P1 to P4 under the commercial launch track,
ADR 0036.) Configurable local workspace quota enforcement is delivered; provider-
level quota accounting and physical purge are not.

## Phase 4: Nutrition and meal planning

Dependencies: Phase 2 and client intake; open decisions 4, 5, and 9 in `DOMAIN-RULES.md`.

Status: implemented 2026-08-22; production launch remains gated on qualified nutrition,
clinical, and legal review plus configuration of the USDA API key and a real AI provider.

- Approve BMR, TDEE, calorie-target, unit, and macro calculation policies with a qualified
  domain reviewer.
- Build ingredient/source records, raw/cooked basis, recipe versions, servings/yield,
  instructions, macros, provenance, and manual override audit.
- Build recipe library and reviewed provider import. Do not scrape generic search results.
- Build meal-plan templates, slots, alternatives, target totals, chosen totals, and assigned
  client snapshots tied to subscriptions.
- Add a provider-neutral AI draft flow with schema validation, visible failures, review, and
  usage/cost limits.
- Test calculations with fixed reference cases, rounding, invalid residual calories,
  provider discrepancies, allergens, and template isolation.

Exit: every displayed target and recipe total has one explainable source and historical
assignments cannot change through library edits.

Delivered: named/versioned BMR, occupation-and-steps PAL, TDEE, macro, Atwater and EU 1169
policies; structured EU14/US9 allergens; sourced preparation factors; versioned coach/label/
USDA foods; immutable recipes and meal plans; enrollment-bound deep assignment snapshots;
separate daily actuals; reviewed AI-draft state machine; paginated coach library and simple
client logger. USDA FoodData Central is the only external nutrition source. The 2026-10-05 launch
fix selects the optional Anthropic SDK adapter (ADR 0035), with local feedback, configuration
availability, coach review and serialized request/cost reservations. A server key and positive
workspace AI allowance are required; live provider verification and clinical approval remain open.

## Phase 5: Bodyweight and progress

Dependencies: Phases 2-4; approved weekly summary rule.

Status: complete through Phase 5B-6, implemented 2026-08-23 and 2026-08-24 — bodyweight and trend,
body measurements, progress photos and thumbnails, the combined cross-domain dashboard, media purge
and storage quotas, and mis-dated bodyweight correction.

- Build dated bodyweight observations, correction history, unit conversion, one-entry-per-day
  constraint, and client/coach permissions.
- Resolve dates to authoritative subscription/program periods on the backend.
- Build week grids, missing-day display, observed-day counts, weekly means, mesocycle change,
  and trend endpoints.
- Add program/date adjustment impact analysis so existing logs cannot be orphaned silently.
- Add privacy-safe exports and retention/deletion workflows.

Exit: progress remains coherent across date edits, missing days, subscriptions, diet, and
training, with testable statistics.

Phase 5A delivered the existing Phase 1 intake weight as the first progress observation,
daily client/coach entry, canonical kg conversion with entered-unit retention, append-only
correction history, tenant-local dates, workspace-week grids and observed-day means, and the
time-aware `BodyweightTrendEwma` v2 estimate in client and coach views. The estimate uses a
10-day time constant, a bounded 90-day warm-up, and a three-observation minimum. Own access is
not entitlement-gated; coach-facing access respects relationship blocking.

Phase 5B-1 adds typed daily girth/body-fat observations, explicit canonical units, absent
missing facts, tenant/date/type uniqueness, and append-only optimistic-concurrency correction
history inside the existing Progress module and UI.

Phase 5B-2 adds dated, private progress photos on the existing media pipeline with a purpose
discriminator, blocking-aware authorization, one-way audited removal, and database-enforced
immutability. See `docs/adr/0011-progress-photos-v1.md`.

Phase 5B-3 adds server-side thumbnails for progress photos as subordinate derivatives of their
parent media asset, rendered from the already-sanitised pixels, served on the existing grant-cookie
content route, and authorized by the same check as the original. See
`docs/adr/0012-progress-photo-thumbnails-v1.md`.

Phase 5B-4 adds the combined progress dashboard as a read-side projection with no tables of its
own: bodyweight, measurements and photo timelines composed in Infrastructure alongside nutrition
and training context, where each cross-domain section is gated on its own
`ICoachingFeatureAccessService` decision and reports counts against explicit denominators. See
`docs/adr/0013-progress-dashboard-v1.md`.

Phase 5B-5 adds physical purge of tombstoned media and storage quotas: removing a progress photo
now schedules its bytes, a single in-process background sweep deletes derivatives then originals
under `FOR UPDATE SKIP LOCKED` so replicas are safe, and both the workspace allowance and a new
per-client progress-photo allowance are enforced under a transaction-scoped advisory lock. See
`docs/adr/0014-media-purge-and-storage-quotas-v1.md`.

Phase 5B-6 adds correction of a mis-dated bodyweight observation as void-and-replace, keeping the
measurement date immutable: the original is voided with a required reason and actor and retained,
a replacement carrying the same weight is created on the correct date in the same transaction, and
the unique index becomes partial on active rows so a freed date can be logged again. See
`docs/adr/0015-bodyweight-date-correction-v1.md`.

Explicitly deferred to a later phase: photo comparison, device/wearable import, a coach-facing
storage-usage view, voiding a bodyweight observation without a replacement, bulk re-dating, and the
same date correction
for body measurements and progress photos. Previously deferred: mesocycle-aligned summaries and
change statistics, subscription/program period linking, date-adjustment impact analysis,
privacy-safe exports, retention/deletion workflows, device imports, and any coupling to nutrition
calculations.

## Phase 6: Messaging, notifications, and production media

Dependencies: Phase 1 tenancy; can overlap Phases 3-5 after access policies stabilize.

### Phase 6A: Check-ins (complete)

Status: complete through 6A-6, implemented 2026-08-24 to 2026-08-26 — check-in authoring, client
responses, live-browser verification and hardening, Angular interaction-test coverage, the
application-wide form-validation display convention, and the disabled-submit correction that made
its summary region reachable.

6A-1 (authoring) and 6A-2 (responses) are implemented and are the first production consumers of
`CoachingFeature.CheckIns`. See ADR 0017 (authoring) and ADR 0016 (responses), plus
`DOMAIN-RULES.md` section 13. Both halves have a coach and client UI under `/checkins`.

- 6A-1: form lineage, draft versions, published versions frozen at the database, stable
  `QuestionKey` carried across versions, and assignment of one published version to one client with
  a workspace-local due date.
- 6A-2: per-assignment response with a one-way `Draft -> Submitted -> Reviewed` lifecycle, typed
  answers whose version and option membership are held by composite foreign keys, whole-response
  validation returning every failure at once, coach review as an append-only event, and comparison
  as a read-side projection aligned by `QuestionKey` that reports one-sided questions explicitly.

- 6A-3: verification and hardening, no new surface. The full coach and client journey was driven in
  a live browser against a real API and PostgreSQL, in two profiles, including the three denial
  paths. It found one blocking defect — the coach's Assign button could never enable, because the
  assignment draft was a plain object behind a `computed`, so the screen was dead while every unit
  test passed — and two denial surfaces that rendered a refusal as an empty list. All three are
  fixed with regression tests that drive the rendered controls rather than the component fields.
  The authoring-route entitlement deviation is ratified in ADR 0017 rather than left in a comment.

- 6A-4: Angular interaction-test coverage, no new surface. Before it, 18 spec files existed and only
  6 touched the DOM, with 8 of 13 features carrying no spec at all — which is why a dead Assign
  button shipped behind a green suite. It adds `src/testing/dom.ts` and 21 spec files that drive
  each feature's primary action through its rendered controls. Two more dead controls were found in
  the commercial screens and fixed.

- 6A-5: the form-validation display convention, no new surface. Of 35 `role="alert"` occurrences
  across 27 templates, 4 rendered _derived_ validation reasons on a pristine form; the rest report
  server errors or completed actions and are correct as assertive announcements. The four are now
  plain text gated on touched-or-submit-attempted, linked to their controls by `aria-describedby`
  with `aria-invalid`, with one `role="alert"` summary per form populated only by a refused submit
  and named by the submit button's `aria-describedby`. Touched state is one shared mechanism,
  `core/forms/form-attempt.ts`. See `ARCHITECTURE.md` section 8.

- 6A-6: the disabled-submit correction. 6A-5 kept submit buttons disabled while a form was invalid,
  which made its own summary region unreachable — measured in Chrome 150: a disabled default button
  receives no click, is not activated by Enter, and cannot take focus, so nothing could ever
  populate the summary and the button could not explain itself. Its tests passed only by dispatching
  a `submit` event no user can produce. Submit controls are now disabled solely while a request is
  in flight; a refused attempt reaches no API, fills the summary, and moves focus to it. The
  `submitForm` test helper was deleted rather than kept, because driving an interaction no user can
  perform is the same defect as calling a method no template calls.

Exit: a submitted check-in still renders the exact wording it was asked in after a later version is
published, and no answer is scored, rated or interpreted anywhere. A refused read names its reason
and is never shown as an empty list.

Ratified in Phase 6A and carried forward: the authoring-route entitlement deviation (ADR 0017); the
entitlement-lapse rule, under which a lapsed client keeps neither read nor write access to check-ins
including ones already submitted, and the refusal names its own reason; snapshot-by-immutability,
where publishing freezes a version at the database rather than copying it per assignment;
`QuestionKey` as the stable cross-version question identity that makes comparison possible; and the
form-validation display convention above.

Explicitly deferred to 6B or later: recurring scheduling, tasks and habits, reminders and
notifications, comments or chat on a check-in, signatures, file uploads, conditional branching, AI
interpretation, exports, a cross-client outstanding-check-in view, comparing more than two responses,
charting one question over time, and retrofitting the validation convention onto the 8 remaining
`ngModel` templates and 12 reactive-forms templates that have no derived-reason lists today.

#### Phase 5/6 audit remediation (2026-08-29)

A deep review of Phases 5 and 6 found defects in already-shipped surfaces. No new feature scope: every
change below closes something that was wrong, and each carries a regression test that fails against
the behaviour it replaced.

- **Draft privacy.** A coach's read of an unsubmitted check-in returned the client's answers. The
  redaction is in the backend mapping; the coach sees status and dates with `AnswersWithheld`. See
  ADR 0016.
- **Media access revalidates membership.** A progress-photo grant has a configurable bounded
  lifetime and the subject's own check trusted user identity alone, so a removed member kept reading
  that workspace's images until it expired. Every original and thumbnail request now establishes
  active membership first. See ADR 0011.
- **Decoded-image limits.** The compressed byte cap never bounded decoded memory. 8 000 px per edge
  and 30 megapixels are checked against the codec header before allocation; 120 MB describes one
  RGBA buffer, not peak memory. Per-tenant upload serialization and a configurable process-wide
  decode cap bound concurrency. See ADR 0011.
- **Media readiness.** A refused or unscannable upload reported success and a progress photo was
  recorded against it, occupying the date/pose slot with no readable image. It now fails truthfully
  (`503` unavailable/operational scanner, `400` actual refusal) and commits nothing. Every accepted
  key is attached, confirmed deleted, or retained as quota-counted durable cleanup state; the purge
  sweep reconciles the latter. A readiness check reports an unconfigured scanner as `Degraded`.
  See ADR 0011.
- **Duplicate progress-photo race.** The cleanup replayed the failed insert on the same tracked
  context and escaped as a `500`, leaving the ready orphan it existed to prevent. See ADR 0011.
- **Dashboard thumbnails.** Protected paths were bound to `img.src` with no grant, so a first visit
  showed nothing. A bounded preview (8 per pose) plus one bounded batch grant. See ADR 0013.
- **Dashboard range and training denominator.** Weekly figures were computed over a widened read.
  Cancelled mesocycles now retain executed sessions and their completed/in-progress history in both
  denominator and numerator, while withdrawing unexecuted sessions. See ADR 0013.
- **Archived check-in forms** are refused server-side on save, publish and rename and render every
  version, including a Draft, read-only until Restore; form metadata is edited through the rename
  operation with the form's own token. See ADR 0017.
- **Concurrent first draft save** returns one draft and one stable `409`.
- **Check-in assignment lists** carry response status only, sort deterministically newest-first,
  and load bounded pages through every assignment on both coach and client screens. Generation
  ownership prevents stale list/detail/mutation/comparison results crossing clients or workspaces.
- **Workspace-local today** travels on `WorkspaceDetails.CurrentDate` so due-date validation agrees
  with the server across midnight.
- **Purge sweep cap** is global rather than per workspace. See ADR 0014.
- **Inherited cross-cutting hardening, not a Phase 6 feature:** the rate limiter ran before
  `UseAuthentication` and partitioned on the raw `X-Tenant-Id` header, so authenticated writes fell
  into a source-address bucket a caller could reset at will. It now runs after authentication and
  partitions on the signed-in user id alone. See `ARCHITECTURE.md` section 6.

#### Known and left open at the end of Phase 6A

Each verified against the repository on 2026-08-26. None is a check-in defect; they are recorded
here because they were found during 6A and would otherwise be re-discovered.

1. **Console noise on the coach's client detail view.** Opening a client with no nutrition or
   progress data logs one 403 for `/api/nutrition/.../plans` and four 404s for `/api/progress/...`.
   `client-details` composes `ClientNutrition`, `ProgressDashboardView` and `ProgressView`, and each
   child loads its own data on init without first asking whether the client has any. Pre-existing
   Phase 4/5 behaviour; the requests are correctly authorized and correctly refused, so this is
   noise, not a leak.
2. **`Phase3TrainingWorkflowTests` is a partial class spanning many files** in
   `tests/backend/TB.Gym.Api.IntegrationTests`, holding most of the integration suite — including
   later-phase tests. New phases keep extending a class named for Phase 3. Pre-existing since Phase
   3 and undocumented as a deliberate pattern; renaming it is scope creep, but nobody should assume
   the name describes the contents.
3. **Five feature components carry no Angular spec**: `dashboard`, `clients/client-details`,
   `training/client-training`, `training/exercise-library`, `training/program-builder`.
4. **The form-validation convention is not retrofitted.** 8 remaining `ngModel` templates and all 12
   reactive-forms templates still render server errors only. Deliberate: they have no derived-reason
   lists to mistime, so they are not wrong today. See `ARCHITECTURE.md` section 8.
5. **`client-training`'s "Apply reviewed preview" button is disabled by the same condition that
   renders its coverage message**, which is the defect 6A-6 fixed in check-ins: a disabled control
   cannot be pressed, reached by Enter, or focused, so it cannot explain itself. Left because
   deciding what `applyProgression` should do outside coverage is a Phase 3 domain question.
6. **`AccountEmailSender` and `InvitationDelivery` bypass the notification outbox entirely.** Two
   Phase 1 delivery paths that reference no outbox type at all, parallel to the Phase 2 commercial
   outbox. Still open after 6B-1, and now for a sharper reason than "there is no dispatcher": their
   links carry single-use credentials, and the outbox is a durable, replayable, operator-visible
   queue row that a dead-letter view exposes and a worker may retry. Merging them requires a
   tokenless design in which the sender mints the token at send time. See ADR 0018.
7. **Ports 5134 and 4200 are held by Docker Desktop forwards** (`com.docker.backend`, `wslrelay`)
   dating from 2026-08-17. **5134 serves a stale pre-Phase-4 OpenAPI document.** Any contract
   regeneration must start a fresh API on another port with `ASPNETCORE_ENVIRONMENT=Development` and
   `TB_GYM_OPENAPI_URL`; regenerating against 5134 silently produces a contract several phases old.

Fixed during 6A-4 and 6A-5, no longer open: the check-in status badge running into the submitted
date, the missing form version on the client's own check-in list, the "Workspace Workspace" topbar,
and the assign form announcing its outstanding reasons on a form nobody had touched.

### Phase 6B-1: Notification dispatch and in-app inbox (complete)

Status: complete, implemented 2026-08-31. See
`docs/adr/0018-notification-dispatch-and-in-app-inbox-v1.md`, `ARCHITECTURE.md` sections 4, 9 and 15,
and `DOMAIN-RULES.md` **NOT-001** to **NOT-008**.

The Phase 2 outbox finally has a reader. This slice is deliberately the record of delivery rather
than a delivery channel: it builds what can answer _what was sent, to whom, whether it worked, and
whether anybody has seen it_ before any channel that can fail in interesting ways is added.

- **A separate Worker process.** `src/backend/TB.Gym.Worker` is a `Microsoft.NET.Sdk.Worker` service
  and a second composition root of the same monolith, not a microservice: same database, same domain
  assemblies, same tenant guards, no HTTP surface, no migrations, and a narrow registration path that
  does not drag in the API's cookie authentication, antiforgery, rate limiting or endpoint services.
  It runs under an explicitly anonymous background identity. Its container uses the .NET 10 ASP.NET
  runtime because Infrastructure transitively requires `Microsoft.AspNetCore.App`, but exposes no
  port and starts no HTTP listener. Architecture and live-container smoke checks guard that contract.
  `MediaPurgeWorker` is untouched.
- **Four separate facts.** Scheduled intent, domain notification, per-channel delivery attempt, and
  the reader's own read state. Provider acknowledgement is never stored as read state.
- **Durable multi-replica claiming.** `FOR UPDATE SKIP LOCKED`, a unique claim token with an expiry,
  a global batch cap, and fair ordering by effective due age plus durable service history rather than
  tenant GUID. Unused workspace shares are redistributed inside the same global cap. Eligibility is
  checked inside the claim transaction and again after claim commit, inside materialization, so the
  claim cannot authorize stale delivery after a payment, cancellation, membership or block change.
  Materialization commits the notification, terminal attempt and completed or cancelled outbox row
  together, with no lock held between the two transactions. A crash leaves either a terminal result
  or a lease that expires and is reclaimed, with the interrupted attempt recorded as `Abandoned`
  first.
- **At-least-once, stated plainly.** A unique notification-per-source-intent constraint makes replay
  idempotent locally. This is not claimed to generalise to a future external provider.
- **Retry, suppression and dead letters.** The named `notification-exponential-v1` default schedule
  waits 1m, 5m, 15m, 1h and 6h after attempts 1–5, then dead-letters attempt 6. Configured maxima are
  1–20; above six the 6h ceiling repeats until the maximum. Every started attempt, including an
  abandoned lease, counts and maximum + 1 is impossible. Permanent failures dead-letter on their
  first attempt. Pre-claim suppression starts no attempt; post-claim suppression preserves and
  completes the already-started attempt as `Suppressed`. Stable, bounded, non-sensitive failure codes
  are used throughout.
- **Safe templates.** A code-owned, versioned, English-only allowlist with no Razor, HTML,
  database-authored markup or user-controlled format string, and no name, price, currency, product,
  date, identifier or payload content in any wording. Rendered text is snapshotted per notification.
- **Tenant-member inbox.** `GET /api/notifications`, `GET /api/notifications/unread-count`,
  `POST /api/notifications/{id}/read`, plus an owner-only bounded dead-letter view carrying no
  recipient, payload, wording or exception.
- **Angular.** A lazy `/notifications` route for every active member, an accessible unread badge,
  bounded Load More whose server offset advances by consumed rows even when overlapping pages are
  de-duplicated, mark-read, and generation ownership so no stale reply can cross a workspace or
  account boundary. No polling and no SignalR.

Exit: two Worker replicas racing on one intent produce one notification and one terminal dispatch; a
crashed claim always becomes visible again; a stale claimant can finalize nothing; and no recipient,
payload or rendered wording reaches an operational view or a log.

Explicitly deferred from 6B-1 and still open: email/SMTP/WhatsApp adapters and provider
reconciliation; channel preferences, quiet hours, marketing consent and WhatsApp opt-in (they wait
for the first interruptive channel); migrating account-confirmation, password-reset and invitation
delivery onto the outbox, which needs a tokenless design first; manual dead-letter replay;
localisation beyond English; SignalR sending, groups, reconnect and scale-out; recurring check-in
scheduling and reminders; and any generic background-job framework. Chat conversations and messages
were delivered by 6B-2A below.

SignalR sending, group membership, acknowledgements, reconnect/catch-up and scale-out were delivered
by 6B-2B below.

Explicitly deferred from 6B-2A and 6B-2B and still open: client polling; group conversations;
multiple coaches in one conversation; participant add/remove/reassignment; client-created
conversations; typing indicators; online presence; reactions, group counts and retained connection
identifiers; attachments, images, files, voice notes and video; Markdown, HTML, previews and link
unfurling; message search; push, email, SMS and WhatsApp delivery and provider acknowledgement;
notification preference changes and quiet hours; end-to-end encryption claims; retention, export and
legal deletion workflows; read receipts and any automatic read advancement; check-in comments; AI
summaries; a manual replay UI or generic operations console; and any generic event bus, job framework,
Redis cache or new cloud-managed service.

### Phase 6B-2A: persisted direct messaging (complete)

Status: complete, implemented 2026-09-01. See
`docs/adr/0019-persisted-direct-messaging-v1.md` and `DOMAIN-RULES.md` MSG-001 through MSG-011.

- **Persistence before delivery.** PostgreSQL is the source of truth and `ChatHub` gained nothing:
  it is still an empty authorized shell, and an architecture test says so. A channel built first can
  send and cannot say what was sent, to whom or whether anybody saw it, and a chat living only in a
  socket frame is lost by the first disconnect.
- **One conversation shape.** Direct, exactly two explicit and immutable participants — one active
  Owner or Coach, one linked Client — governed by the tenant-local client profile's Messaging
  entitlement. At most one per `(TenantId, ClientProfileId, CoachUserId)`, with concurrent creation
  returning the same conversation. A second coach opens their own thread and never sees the first.
- **Participation and entitlement are separate requirements**, both mandatory on every operation.
  Unknown, wrong-workspace and same-workspace non-participant are one indistinguishable 404; a denied
  participant gets the stable feature-access refusal with no content. Nothing is deleted to refuse.
- **Locked sequence allocation.** A counter on the conversation row, incremented under `FOR UPDATE`
  inside the sending transaction, with `UNIQUE (TenantId, ConversationId, Sequence)` behind it.
  Committed sequences are unique, gap-free and ordered; a rolled-back send returns its number.
- **One idempotency table for every command**, keyed on `(TenantId, IdempotencyKey)` alone and bound
  to a fingerprint of the normalized payload, so a key cannot be spent twice or across command kinds.
  The key is locked before any aggregate, in one order everywhere, so two requests sharing a key but
  no aggregate are still settled by it; the browser retains its key across a failed attempt so a
  retry after a lost response is the same command.
- **Append-only revisions and one-way removal.** Bodies live only in `MessageRevisions`; the message
  names the current revision number. Sender-only editing with no invented time window; two
  distinguishable removal kinds, a required and never-disclosed moderation reason, and an append-only
  removal event. A moderator removes and never edits.
- **Read state is the participant's own act**, monotonic, clamped at the newest committed sequence,
  advanced under its own row lock, and never written from any delivery outcome.
- **Keyset pagination** on both lists, plain-text-only bodies, and no message content, reason, name
  or address anywhere in a log.
- **Angular.** A lazy `/messages` route for every active member, a separate accessible unread badge,
  conversation list, thread, stable Load older, composer, edit, delete, coach moderation, explicit
  read advancement, and generation ownership over account, workspace and conversation. No polling and
  no SignalR.

Exit: two concurrent sends commit unique gap-free sequences; an identical retry writes one message; a
failed commit leaves nothing behind and gives its sequence back; a non-participant coach in the same
workspace sees a 404; and no message body or removal reason reaches a log.

A review-remediation pass on 2026-09-01 closed four classes of defect the first implementation had
claimed but not held: the idempotency namespace was only serialized where two requests happened to
share an aggregate; several invariants ADR 0019 called impossible were unenforced text columns or
missing cross-row checks; three handlers validated their payload before resolving authorization, and
the conversation listing read bodies it then suppressed; and the browser minted a fresh command key
on every click, so a retry after a lost response duplicated the original write. Each was reproduced
by a failing deterministic test before it was fixed. Final independent review also closed the
remaining revision-side bypass: the exact `1..CurrentRevisionNumber` chain is now asserted when either
the message root changes or a revision is inserted, so an unreferenced future revision cannot commit.
The same independent review closed both directions of a conversation-tip bypass: the allocator now
starts empty and advances one position at a time, each later message requires its predecessor, and a
deferred assertion on both sides requires `LastSequence` and `LastMessageId` to identify the newest
stored message.

### Phase 6B-2B: authorized realtime messaging delivery (complete)

Status: complete, implemented 2026-09-04. See
`docs/adr/0020-authorized-realtime-messaging-delivery.md` and `DOMAIN-RULES.md` MSG-012 through
MSG-021.

- **PostgreSQL before the socket.** Every successful 6B-2A command now writes one content-free
  realtime event and one publication row per explicit participant in the same transaction as the
  mutation. REST stays the only authoritative mutation path; the hub adds no write and no
  acknowledgement. A SignalR or Redis failure afterwards changes nothing about the command that
  already succeeded.
- **Two sequences.** A second gap-free allocator on the conversation answers "what has happened",
  separately from the message sequence's "which messages exist". An edit or removal of an old message
  takes a new event position and keeps its original message position, which is the only way a client
  resuming from a cursor can ever learn about it.
- **Content-free events.** Identifiers, a position, a stable kind and a server instant. The projection
  a participant may see is materialized at delivery and catch-up time, after that participant's
  current authorization has succeeded.
- **Four facts kept apart.** Persisted, Published (the hub accepted the frame — never "Delivered"),
  application-acknowledged (the _other_ participant's application merged a current safe projection),
  and read. A sender acknowledging their own event never sets the counterpart timestamp; no
  acknowledgement touches read state; provider acknowledgement stays null and a trigger enforces it.
- **Claimed, leased, at least once.** `FOR UPDATE SKIP LOCKED`, a random claim token and expiry, a
  durable attempt started before anything leaves the process, re-authorization immediately before
  materialization, and the named `messaging-realtime-backoff-v1` schedule. Every started attempt
  counts including abandoned ones, maximum + 1 is impossible, terminal rows never restart, and a
  stale claimant can finalize nothing.
- **Hub, binding and origins.** A strongly typed hub with only `OnConnectedAsync`,
  `SubscribeConversation` and `UnsubscribeConversation`. The workspace arrives as `?tenantId=` routing
  input because a browser cannot header a WebSocket, is verified against PostgreSQL once, and becomes
  a binding the connection can never change. Group names are server-computed; a client passes a
  conversation identifier and nothing else. `/hubs` is checked against an explicit origin allowlist
  before authentication, and an empty list fails startup outside Development.
- **Subscribe, then catch up.** Bounded ascending keyset paging on the event position, at most 100 per
  page, looped until caught up. The deliberate overlap is deduplicated by event identity; the other
  order loses events committed between the read and the join.
- **Scale-out.** One replica uses the in-process lifetime manager; more than one declared replica
  requires Redis and fails startup without it. Transport fallback stays on, so multi-replica
  production requires load-balancer session affinity. Redis is a backplane only — a send during an
  outage is lost, and PostgreSQL plus catch-up is what makes that survivable.
- **Angular.** One root-scoped connection per account and workspace, its own cancellable jittered
  retry for the initial `start()` that `withAutomaticReconnect` does not provide, generation ownership
  over every callback, rejoin-then-catch-up on reconnect, gap recovery, terminal deletion, coalesced
  invalidations with no polling timer, and bounded idempotent acknowledgement batches. Failed
  catch-up and acknowledgement calls retry without needing a later frame, a superseded catch-up cannot
  suppress the newly selected thread, and a defensive page bound yields and continues rather than
  truncating history. Nothing is written to browser storage.

Independent review added the forward-only `Phase6B2BRealtimeIntegrityHardening` migration after the
published 6B-2B migration. It closes exact command-to-event-kind matching, requires attempt rows to be
inserted as `Started`, and derives the message counterpart timestamp from its durable ACK facts. The
ACK write path now resolves a concurrent duplicate per event, so one overlap cannot roll back unrelated
positions from the same bounded batch.

Exit: two dispatchers racing on one backlog claim each row once; an expired claim is reclaimed and its
stale claimant finalizes nothing; a crash after publication duplicates identifiably rather than losing
anything; membership removal, a workspace block and entitlement loss each suppress publication before
any body is loaded; a client connected to one API replica receives an event published by another
through a real Redis backplane; a Redis outage leaves PostgreSQL correct and the sweep alive; and no
message body, moderation reason, participant identity or backplane endpoint reaches any log.

### Phase 6B-3A: independent notification channels, preferences, quiet hours and consent (complete)

Status: complete, implemented 2026-09-05. See
`docs/adr/0021-tokenless-action-email-materialization.md`, `ARCHITECTURE.md` section 18 and
`DOMAIN-RULES.md` NOT-001 through NOT-016.

- **The lifecycle moved off the intent.** Phase 6B-1 kept one mutable dispatch lifecycle on the outbox
  item even though attempts already named a channel, which cannot represent an in-app success beside
  an email retry. The outbox item is now the immutable logical notification, and each selected channel
  owns a `NotificationChannelDelivery` — unique per intent and channel — holding its own status, due
  instant, attempt count, claim lease, retry schedule, terminal result and transport metadata. No
  channel can block, read or complete another.
- **Every 6B-1 guarantee preserved, now per channel.** PostgreSQL commits before side effects, exact
  maximum-attempt enforcement, abandoned started attempts consuming capacity, post-claim suppression
  remaining an auditable terminal attempt, stale claimants finalizing nothing, the bounded
  `notification-exponential-v1` schedule, one global sweep cap, fair tenant scheduling, and eligibility
  rechecked both after the claim commits and immediately before materialization.
- **Selected once, rechecked twice.** Channel rows are written in the scheduling transaction with the
  selection reason and policy version snapshotted. In-app is unconditional and cannot be switched off
  here; email is off by default and requires an explicit opt-in. Opting in later never resurrects
  historical notifications; opting out afterwards still suppresses a pending email, and an opt-out
  after the claim commits completes the started attempt as `Suppressed` rather than sending.
- **Purpose is explicit.** `ServiceTransactional` or `Marketing`, decided by a code-owned catalogue
  rather than inferred from wording. Every notification this repository produces is transactional.
  Marketing is reserved, produced by nothing, fails closed without current affirmative consent, and may
  never ride on the service-email preference — the separation Lebanon's Law 81/2018 Article 32 makes
  worth having structurally rather than editorially.
- **Append-only consent.** Every email decision appends immutable evidence naming the channel, purpose,
  decision, UTC instant, policy version, source and actor — and no IP address, user agent, address or
  rendered message. The mutable preference points at the exact event explaining it, and a database check
  refuses an enabled channel whose evidence does not say `Granted`.
- **Quiet hours defer, never fail.** A half-open local window in the workspace's current IANA zone under
  `notification-quiet-hours-v1`. Equal start and end is refused, unknown zones fail closed, both
  daylight-saving edge cases resolve forward, and a deferral moves the due instant without spending an
  attempt or leaving the worker polling.
- **A port, not a provider.** `INotificationEmailTransport` with one in-memory captured adapter for
  development and tests. Production email is disabled by default and fails closed: an unknown adapter,
  an enabled channel with nothing behind it, or the captured adapter in Production each refuse startup.
  No recipient, subject, body, URL or token reaches any column, dead-letter row or log; the address is
  resolved at materialization through a narrow contract that reverifies membership. `ProviderMessageId`
  and provider acceptance stay null, and the vocabulary says captured, never delivered.
- **API and Angular.** `GET`/`PUT /api/notifications/preferences` for the caller's own settings only —
  cookie-authenticated, antiforgery-protected, tenant-verified, optimistically concurrent and
  idempotent, with no shape that lets one member opt another in. A lazy `/notifications/settings`
  route shows the workspace zone, toggles service email, configures quiet hours, survives a failed save
  with the user's choices intact, and never lets a stale workspace reply overwrite the current one.

Two forward migrations ship: `Phase6B3AIndependentChannelDelivery` backfills an in-app delivery for
every existing intent and reconnects historical attempts to it, preserving every legacy `Pending`,
`Failed`, `Cancelled`, `Suppressed` and `Dispatched` fact along with inbox rows and pagination
identities; `Phase6B3AIntegrityCorrections` adds the tenant-composite foreign keys, enumerated
vocabulary checks, consent-evidence agreement and the immutability triggers.

Exit: in-app completion and email retry are independent; email completion cannot duplicate an inbox
row; duplicate workers cannot materialize one delivery twice; a post-claim opt-out prevents capture;
quiet-hours deferral spends no attempt across normal, overnight, boundary, DST-gap and DST-fold cases;
preference commands survive real races; cross-tenant preference, delivery and attempt relationships are
rejected by the database; and no recipient or rendered content reaches PostgreSQL or a log.

### Phase 6B-3B: production transactional email, provider events, suppression and deliverability (complete)

Status: complete, implemented 2026-09-05. See
`docs/adr/0022-production-transactional-email-provider-and-events.md`, `ARCHITECTURE.md` section 19
and `DOMAIN-RULES.md` NOT-017 through NOT-024.

- **One provider, behind the port that was already there.** Resend, reached through an owned
  `HttpClient` adapter with no provider SDK anywhere in the repository — the retry schedule,
  idempotency key, failure classification and logging discipline were all already decided here, and an
  SDK would take them back. Bounded timeout and cancellation, a hard limit on how much of a response is
  read, a depth limit on parsing it, and a validated identifier before anything becomes durable. Every
  failure is classified into a stable code rather than thrown, and the factory's own HTTP logging is
  removed from that client because it writes the URI at `Information` and every header at `Trace`.
- **Provider acceptance is one fact and delivery is another.** A 2xx with a usable identifier records
  provider acceptance, in the same statement that makes the delivery terminal, so Phase 6B-3A's
  terminal immutability is untouched. Recipient-server acceptance, bounces, complaints, delays and
  provider-side failures arrive asynchronously and out of order, and accumulate write-once on a
  separate `NotificationProviderMessage` root with append-only `NotificationProviderEvent` history.
  There is still no `Delivered`, and `email.opened` and `email.clicked` are not modelled at all.
- **The webhook is authenticated by signature, in that order.** Bound the body, verify an HMAC-SHA256
  signature over the exact raw bytes and its signed timestamp against a two-sided tolerance, parse,
  resolve the workspace from a durable tenant-aware relationship, scope, write. An unsigned caller
  reaches no parser, no query and no row. Idempotent on the provider's own event identifier, unique
  across every workspace; duplicates converge and reordering records both facts truthfully. Recorded,
  duplicate, ignored and unknown are one indistinguishable acknowledgement.
- **Suppression is about a mailbox, and stores no mailbox.** A verified permanent bounce, a complaint
  or the provider's own suppression list stops further email to that address; soft bounces, delays and
  provider failures do not, and no threshold promotes them. The address participates as an HMAC-SHA256
  fingerprint under a configured key with additive rotation, because an unsalted hash of an enumerable
  value is a synonym for it rather than a pseudonym. Rechecked immediately before submission under the
  same recipient-policy lock the preference recheck uses. Email only — in-app is untouched — and there
  is no override, clearing or replay surface.
- **Configuration fails closed in both composition roots.** A provider adapter without its API key,
  sending identity, webhook signing secret or fingerprint key refuses to start, enabled or not; the
  endpoint must be HTTPS on an approved host in Production; contradictory configuration refuses rather
  than guessing. The retry schedule is validated against the provider's 24-hour idempotency retention,
  which caps `MaximumAttempts` at eight. No secret has a committed default and no validation message
  quotes one.
- **Angular.** `/notifications/settings` states, read-only, when the member's mailbox has stopped
  receiving email and why, that their in-app notifications are unaffected, and that correcting the
  address on their account resumes it. A statement rather than a control, and the member's own switch
  is not rewritten by a bounce.

One forward migration ships: `Phase6B3BProviderEmailAndEvents` adds the three provider tables with
tenant-composite foreign keys and enumerated vocabulary checks, amends the delivery and attempt guards
so provider evidence is possible exactly once and only from an adapter that contacted a provider, and
adds write-once, append-only and evidence-consistency triggers for the new roots.

Exit: an accepted send records a real provider identifier and claims nothing more; the captured adapter
can never record provider evidence; retries present one idempotency key; every provider response is
classified correctly; a timeout leaks nothing; valid signed webhooks are accepted while invalid,
expired, malformed, oversized and forged ones are refused without writing anything; duplicates converge
and out-of-order events preserve truthful append-only history; a permanent bounce and a complaint
suppress later email only; a corrected address is not suppressed by the old one's bounce; cross-tenant
provider relationships are rejected by the database; a post-claim opt-out prevents the HTTP request
entirely; production refuses missing secrets, captured configuration and insecure endpoints; direct SQL
cannot fabricate provider acceptance, rewrite provider history or bypass suppression; and no address,
body, key, signature or raw payload reaches PostgreSQL or a log.

### Phase 6B-3C: tokenless account, password-reset and invitation mail (complete)

Status: complete, implemented 2026-09-05. See
`docs/adr/0021-tokenless-action-email-materialization.md` (implementation appendix),
`ARCHITECTURE.md` section 20 and `DOMAIN-RULES.md` NOT-025 through NOT-034.

- **Two queues, because there are two owners.** Account confirmation and password reset belong to a
  global Identity account and are queued in `identity."ActionMailRequests"`, which has **no `TenantId`
  column at all** — ADR 0021 refuses a fabricated workspace, and a column that does not exist cannot be
  fabricated, joined on or swept into a tenant-scoped export. Client invitations are tenant-owned, with
  query filters, tenant-composite keys and the write-scope guard, and are authorized by the invitation
  aggregate through a narrow Invitations-owned contract rather than by membership — the invitee is not
  a member yet, which is the entire point of an invitation. Neither module gained a reference to the
  other or to Notifications.
- **The queue holds identifiers; the credential exists for one method call.** No raw token, complete
  URL, credential-bearing query string, copied recipient address, rendered subject or body, or provider
  authorization data reaches a durable row. The token is minted at materialization, becomes a URL built
  from the configured origin, becomes a body, crosses the transport seam and is dropped. An integration
  test dumps every text column of the `identity` and `invitations` schemas plus every captured log line
  and asserts that nothing the captured adapter produced appears in either.
- **A deliberate resend and a transport retry are different facts.** A resend advances the invitation's
  logical-send generation, revokes every earlier token immediately with a recorded reason, recalculates
  expiry forward, and is idempotency-keyed, version-checked, rate-limited and audited. A retry re-enters
  the same request and generation, appends a second token hash, and revokes nothing — so a link already
  in a mailbox keeps working. One request exists per invitation and generation, so a retry has nowhere
  to write a new one; the database refuses a generation that skips, repeats or moves backwards.
- **The token hash is committed before the provider is invoked.** Append-only evidence tagged with
  invitation, workspace, generation, request, attempt, issue and expiry instants, redemption and
  revocation. A trigger refuses to mark a request materialized when the attempt that finalized it minted
  no token, so a link a provider accepted can never be one this system has no record of. Acceptance takes
  any unexpired, unrevoked, unredeemed hash of the current generation, is single-use, and is
  concurrency-safe through the invitation's optimistic concurrency and the token's write-once redemption.
- **Provider keys are per attempt, not per message.** A re-minted token changes the payload, and one key
  presented with two bodies is what a provider answers with a conflict instead of a send. The key binds
  request, attempt number and the truncated keyed mailbox fingerprint; a unique index and a shape check
  make reuse structurally impossible. The guarantee stays at-least-once, never exactly-once.
- **Enumeration resistance is structural.** Public recovery writes a durable request for every address;
  the unresolved one carries no address, no digest of one and nothing reversible to one, and terminates
  safely with no attempt spent. Both paths cost one index probe and one insert, nothing is minted
  synchronously, and no development link is returned for recovery in any environment. A bounded
  statistical test guards the timing.
- **Links come from configuration, never a header.** One validated, allowlisted, HTTPS-outside-Development
  public origin, refusing credentials, query, fragment and any path, validated identically in both
  composition roots. The link builder holds no `HttpContext` and is resolvable in the Worker, which has
  no requests at all.
- **The Worker mints tokens, so it shares the key ring.** It composes `AddIdentityCore` for the token
  providers — no cookies, no `SignInManager`, no authentication handlers — and the same
  `AddDataProtection().SetApplicationName("TB.Gym")` and `DataProtection:KeyPath` the API uses. It still
  hosts no HTTP surface, and now runs a second sweep beside notification dispatch.
- **Angular.** The three token-bearing routes send `Referrer-Policy: no-referrer` from the API, from
  nginx and from a document `<meta>`; they remove the exchanged token from the address bar by history
  replacement so it leaves the back stack too; and they write no token to local storage, session storage
  or analytics. The invitation screen says plainly that resending cancels the previous link.

One forward migration ships: `Phase6B3CTokenlessActionMail` adds the two queues, their attempt tables
and the append-only token record; adds the logical-send generation to the invitation; maps every real
legacy delivery one-for-one while preserving its identifier, state, timestamps, audit fields, failure
and provider evidence; and fails closed if those rows disagree with the aggregate's send count or
resolved mailbox. It then moves the live token from `ClientInvitations.TokenHash` to the current
generation's token record and removes the address-bearing legacy delivery tables. Reverting restores
the live token and exact mapped delivery history before removing the new structures, so an in-flight
invitation link and its operational evidence survive an apply/revert/reapply round trip.

Exit: a confirmation and a reset work for an account with no workspace at all; no workspace operator can
read global action-mail state; known and unknown recovery requests are indistinguishable in status, body,
durable shape and timing; confirmation and reset are suppressed once the world moves; invalid, expired
and reused tokens fail safely; a transport retry keeps the old invitation link working while a deliberate
resend kills it; concurrent acceptance succeeds exactly once and concurrent resends converge; token
hashes precede provider submission; stale workers cannot finalize newer attempts; provider keys are never
reused across tokenized payloads; hostile `Host` and forwarded-host headers never influence a link;
token-bearing pages scrub the address bar and touch no browser storage; the migration preserves legacy
invitation facts across apply, revert and reapply; and direct SQL cannot violate a generation, token,
tenant, attempt or append-only invariant.

### Phase 6B-4A: Production Media Foundation (complete)

Status: complete, implemented 2026-09-07. See
`docs/adr/0023-production-media-foundation.md`, `ARCHITECTURE.md` section 9 and
`DOMAIN-RULES.md` MED-004, MED-006, MED-008 and MED-010.

- **Fail-closed composition.** Local object storage is automatic only in Development. A
  non-Development deployment without an adapter reports storage unavailable and refuses an upload
  before accepting bytes or reserving a locator.
- **Durable object truth.** Assets, derivatives and ingest reservations use provider-neutral
  `(location, key)` identities, owned full/range reads, exact checksum-bound scan evidence, and an
  honest `LegacyUnavailable` state for rows that predate evidence.
- **Leased purge.** Short claim, lease and finalization transactions keep storage deletion outside
  database transactions; expired claims recover safely and only confirmed deletion releases quota.

#### Phase 6B-4A remediation checkpoint (complete)

Status: complete, implemented 2026-09-08, from an independent audit of the 6B-4A commit. Additive
migration `20260907200911_Phase6B4ARemediationStorageKeyGrammarAndRefusedLifecycle`; no provider is
selected and 6B-4B is not started.

- **Per-item purge leases.** A batch was leased in one transaction, so a sweep slower than the lease
  handed its later items an expiry already in the past and another replica could reclaim them before
  their work began. Each item is now claimed immediately before its own deletion from a clock read
  taken then; batch limits, tenant fairness and one attempt per item per sweep are unchanged.
- **Canonical tenant-bound keys.** The tenant prefix was not tenant binding:
  `<tenantA>/../<tenantB>/object` satisfied the `LIKE` check and resolved inside tenant B. The
  domain and all three media tables now enforce a canonical relative-key grammar covering dot
  segments, empty segments, rooted keys, control characters and both separator forms.
- **Scanner metadata failures.** Unusable scanner metadata reported `400` about the caller's file;
  it now reports `503` as the operational scanner failure it is.
- **Refused-byte lifecycle.** Complete/Refused evidence stays valid through
  `Rejected -> Tombstoned -> Purged` so refused bytes are reclaimed, while access decides on the
  scan outcome so they never become readable.
- **Readiness wording.** ADR 0023 said unavailable storage reports unhealthy; it reports `Degraded`,
  deliberately, and now says so.

Follow-up, 2026-09-08, additive migration
`20260908101303_Phase6B4ACanonicalStorageKeyCaseAndTrailingDot`:

- **Same-workspace lease regression.** The per-item lease proof now also runs several due items
  through one workspace's claim loop, and the failed-item proof does too — that inner loop, not the
  per-workspace one, is where a batched lease aged.
- **Key grammar closed before adoption.** Upper-case and dot-terminated segments are refused in the
  domain and the database. Both alias to one object where the store or path layer is
  case-insensitive or strips trailing dots; every historical key is lower case and unaffected.

### Phase 6B-4B: production media adapters and delivery (complete)

Status: complete, implemented 2026-09-08. See
`docs/adr/0024-production-media-storage-and-scanning.md`, `ARCHITECTURE.md` section 9 and
`DOMAIN-RULES.md` MED-004, MED-006 and MED-011. No migration: the 6B-4A model already held
everything these providers persist.

- **One private EU bucket, over S3.** Object bytes live in a private Cloudflare R2 bucket in the EU
  jurisdiction, addressed at the account's own EU endpoint with region `auto` and bucket-scoped
  Object Read and Write credentials from environment or secret store. The location `r2-eu-v1`
  permanently binds one account, jurisdiction and bucket; the adapter refuses every other location,
  `local-v1` included, before making a provider request, and nothing migrates or routes.
- **Bounded streaming with an owned checksum.** One pooled 8 MiB buffer, multipart for large or
  non-seekable input, exactly the allowance and not one byte more, and an abort from a single place
  on a token independent of the request's. SHA-256 and signature are computed over exactly the bytes
  transmitted; the provider's `ETag` is never a checksum, and payload signing and default checksum
  flavours are disabled per request because R2 does not implement them.
- **A private clamd, streamed the stored bytes.** An owned bounded INSTREAM client, no whole-file
  buffer and no temporary file. `OK` allows, `FOUND` refuses without exposing the signature name, and
  a daemon error, an exceeded limit, a timeout, a disconnect or a malformed frame is an operational
  `503` that commits no asset — a limit is never a clean result. `compose.yaml` and
  `docker/clamav/clamd.conf` run the official image pinned by digest, non-root, with a persistent
  signature volume, freshclam, ~4 GiB, a healthcheck and port 3310 on the private network only.
- **Loud selection, quiet defaults.** Naming a provider with a configuration it cannot use refuses
  startup, as does the allow-everything development scanner outside Development; naming nothing keeps
  6B-4A's fail-closed adapters and Degraded readiness exactly. Readiness now probes a composed
  provider and still reports Degraded, never Unhealthy.

Delivery is unchanged and deliberately so: API-proxied full and range reads, the HTTP-only
path-scoped grant, authorization per request. No public bucket, CDN, presigned URL, direct upload,
SSE-C or client-side encryption — every one of those replaces "the API authorized this request" with
"the holder of this URL may read these bytes".

### Phase 6B-4C: media inventory reconciliation (code accepted, not deployed)

Status: implemented 2026-09-08, with correctness follow-ups on 2026-09-09 and a read-only-authority
hardening the same day. Not deployed: every external prerequisite in `LAUNCH-CHECKLIST.md` under
"Media storage, scanning and inventory" is still outstanding, and none of them is something this
repository can do. See
`docs/adr/0025-media-inventory-reconciliation-and-retention-operations.md`,
`ARCHITECTURE.md` section 9 and `DOMAIN-RULES.md` MED-012. Additive migrations
`20260908190256_Phase6B4CMediaInventoryReconciliation` (two new tables and two partial indexes),
`20260908212945_Phase6B4CFollowUpInventoryFailureRecovery` (one counter and one widened check) and
`20260909071738_Phase6B4CFollowUpBoundedFindingResolution` (one flag and the completion evidence);
each backfills the rows already there before the constraint that judges them, and a seeded
upgrade-path test holds it. No existing media table is altered.

- **It reads and never repairs.** A daily bounded pass enumerates stored objects and asks who owns
  each key, then walks rows with a live key and asks the store whether their object exists. It
  records findings and stops: no deletion, no locator cleared, nothing marked purged, no allowance
  released, no lifecycle configuration written, no automatic repair. The service is composed with a
  list/stat port and three narrow ports — a read model that answers in values, a run store that
  writes one row, a finding store — and with no storage port, no database context and no container,
  so it holds nothing that can delete and nothing tracked it could save. An architecture test asserts
  the constructor and a PostgreSQL test proves no media row's `xmin` moves across a run that opens
  and then closes findings.
- **Seven findings, tenant-owned, idempotent.** Missing object for a live owner, unowned object past
  a 24-hour grace, an object a purged row still names through its retained scan evidence, a length
  mismatch, one key claimed by two live rows, a derivative and parent disagreeing about purge, and a
  cleanup stuck after repeated failures. Unique per tenant/kind/location/key while unresolved, so a
  resumed or concurrent pass converges on one row and one object with several claimants is one
  finding; re-observed rather than duplicated, and one run counts one observation however often it
  replays a page. An object key lives on a finding and never in a log.
- **A pass never closes a finding.** Only a run that finished both passes with no outstanding failure
  resolves what it did not observe again — the only evidence that tells "the condition is gone" from
  "this pass stopped early", and the only thing that can ever close a finding about an object that has
  since vanished from the store. Resolution stays one-way and nothing is deleted.
- **Resolution is a third bounded phase.** A fixed number of findings per transaction, a fixed number
  of transactions per pass, the lease checked between them and never extended to fit more in, and no
  query larger than a batch. A pass that spends either bound hands the run back still Running with
  every batch committed, and the next resumes without a cursor. `Completed` requires that phase to
  have finished, proved by a bounded look for one finding still standing.
- **A partial run is never a clean bill of health.** The run row carries the lease, both cursors, the
  counters and the failure counts, and `Completed` requires both passes finished with no outstanding
  page failure, in the domain and at the database. A failed page leaves its cursor alone so its
  objects are re-read rather than called verified — and re-reading it clears the outstanding failure,
  so one transient blip cannot make a long run permanently incomplete, while the total is retained and
  consecutive failures still fail the run. A truncated listing with no usable cursor, one that cannot
  advance, or an object listed without a key, a length or a modification instant is a provider failure
  and never a completed enumeration. A spent budget hands the run back; a day-old run is abandoned
  rather than resumed on a stale cursor. One unfinished run per location by partial unique index and
  lease.
- **A lease bounds the work rather than describing it.** No remote call starts without enough lease
  left to finish inside it, each call carries the remainder as its deadline, and ownership is
  re-checked inside every transaction that writes a finding or moves a cursor, so a worker whose run
  was taken over mid-probe writes nothing at all.
- **Existing authorities are untouched.** Rows the purge sweep or a live ingest reservation owns are
  observed and left alone, and no storage call happens inside a database transaction.
- **Configuration cannot mean "never finish".** Enabling the pass with no owner-probe budget is
  refused at startup, because such a run can never reach a completed state and would be abandoned
  daily without anything saying so.
- **Lifecycle stays an operator prerequisite.** One rule aborting incomplete multipart uploads after
  a day, applied by hand with an Admin credential the application never holds. No object-expiration
  and no storage-class transition rule without a new ADR. The runtime credential is unchanged.

Deferred, deliberately: any repair authority at all, an operator or coach-facing surface, alerting,
restore, force-purge, enumerating abandoned multipart uploads, local-object migration, and a retention
decision for findings and runs.

#### Phase 6B-4C read-only authority hardening (2026-09-09)

Status: complete, from an independent review of the acceptance commit. No migration, no behaviour
change, no new dependency: the same passes, cursors, leases, bounds and findings, reached through
different seams.

- **The context was the hole the scope factory had been.** The service's first constructor parameter
  was a `GymDbContext` — every table in the application, media aggregates included. `MediaAssets`
  plus one `SaveChangesAsync`, both already in the file, are the authority to clear a locator or
  delete an asset row, so "there is no object in its constructor with a delete on it" was not true.
  Reconciliation now holds no context: a read model that answers about the three owning tables in
  values, a run store that writes one row, and the existing finding store. A value cannot be saved,
  which is the plainest form the guarantee has taken yet.
- **The test that was supposed to catch it looked for the wrong words.** It refused parameters with a
  member containing "Delete", "Purge" or "Put" — an object store's vocabulary. EF's delete is
  `Remove` and its write is `SaveChanges`, so `DbContext` passed; meanwhile the same rule refused
  `ListPurgedEvidenceKeysAsync`, an honest read. It now refuses a `DbContext`, a general persistence
  member, a returned queryable or context, and a returned mutable aggregate anywhere including inside
  a `Task` or a list, and matches mutating verbs at the start of a name.
- **A behavioural proof beside the structural one.** The two adapters still hold a context, because
  writing a run row and a finding is their job. So a PostgreSQL test drives a run that opens findings
  of three kinds across both passes and a second that resolves them, and asserts every media row's
  `xmin` — PostgreSQL's own record of the transaction that last wrote it — is unchanged. A repair
  that carefully restored the previous values would still fail it. A second test holds the same
  through a store that will not answer. Both were confirmed to fail against a deliberately introduced
  write before being relied on.

#### Phase 6B-4 code acceptance and production handoff (2026-09-09)

Status: the code of 6B-4A, 6B-4B and 6B-4C is accepted, 6B-4C after the hardening above. No
deployment of it exists, and nothing below
should be read as one. The distinction matters here more than elsewhere in this roadmap, because two
of the rules these phases rest on are operational agreements rather than anything the code can
enforce: `r2-eu-v1` naming one account, jurisdiction and bucket forever (ADR 0024), and no
object-expiration or storage-class transition rule on that bucket without a new ADR (ADR 0025).

What is accepted is what the repository contains: the provider-neutral seam and its fail-closed
composition, the R2 and ClamAV adapters behind it, the API-proxied authorized delivery path, and the
read-only reconciliation pass with its findings and runs, hardened so that its read-only authority is
a property of its constructor and proved against PostgreSQL rather than argued for.

What is not done is every external step, and all of it belongs to a person with credentials this
repository has never held: creating the private EU bucket, issuing and storing the bucket-scoped
runtime credential, applying the one-day incomplete-multipart abort rule by hand with an Admin
credential, writing down the two agreements above, standing up a private `clamd` with its signature
feed, proving the two adapters and one reconciliation run in staging, and naming who reads
`media.InventoryFindings`. `LAUNCH-CHECKLIST.md` carries them as unchecked items with the evidence
each one needs; none may be ticked from this repository, and a passing check run is not evidence for
any of them.

Until those are done, a non-Development deployment composes 6B-4A's fail-closed adapters, refuses
every upload before accepting bytes, and reports a Degraded media entry on `/health/ready`. That is
the designed state of an unconfigured deployment, not a defect to work around.

### Phase 6B remaining

- Integrate one WhatsApp provider, and SMS or push if either is ever wanted, behind existing ports.
  Email is delivered; see Phase 6B-3B.
- Marketing campaigns, promotional producers, bulk mail and the unsubscribe surface RFC 8058 requires
  of them. The `Marketing` purpose reserves the vocabulary and fails closed; nothing produces it, and
  adding a path needs its own consent flow and Lebanese counsel on Law 81/2018 Article 32.
- Manual dead-letter replay, and a suppression override or replay surface. Both are writes against
  somebody else's inbox or mailbox and need their own decision about who may press them and what is
  recorded when they do.
- An operator view for the two action-mail queues. Deliberately absent: exposing one is a decision
  about who may read that somebody asked to reset their password, and reusing the tenant dead-letter
  surface would be exactly the cross-workspace visibility ADR 0021 refuses.
- Cross-workspace suppression. A mailbox that hard-bounces in one workspace is suppressed there only;
  propagating it would help deliverability and would also let one workspace learn something about
  another's members, which is a privacy decision rather than an implementation detail.
- DNS automation for SPF, DKIM and DMARC. Deliberately not automated: the prerequisites and the live
  checks are documented in `ARCHITECTURE.md` section 19 and remain an operator responsibility.
- A retention decision for provider-event history and dead letters. Neither holds personal data, and
  both grow.

Exit: realtime delivery is convenient but persisted state remains correct during disconnects,
retries, duplicate callbacks, and multiple API replicas.

## Phase 7: Theme and gamification

Dependencies: authoritative completion/diet events; open decisions 4 and 5 in `DOMAIN-RULES.md`
section 12 — what counts as diet completion and a missed workout for experience changes, and whether
uploaded, imported or generated themed assets are owned or licensed. They are the two that GAM-003
and GAM-004 already say must be answered before this phase ships; the numbers 8 and 9 named nothing
in that list.

- Build constrained tenant theme tokens and licensed uploaded/generated assets.
- Build versioned experience rules, append-only experience ledger, levels, ranks, progress
  display, compensating entries, and anti-duplication tests.
- Test accessibility, reduced motion, asset failure, and rule-version changes.
- Keep generic progression branding unless third-party theme rights are documented.

Exit: presentation can vary per tenant without changing domain/API vocabulary, and every
experience point traces to one authoritative event.

## Phase 8: SaaS productization and scale hardening

Dependencies: validated core product.

- Coach onboarding, SaaS plans/quotas, tenant billing, admin support workflow,
  data export/deletion, and production legal-document publication/consent enforcement (publishing and
  the acceptance step at registration and invitation built in audit A16a; asking members who joined
  before a version was published is still to come).
- Production secret management, managed PostgreSQL backups/PITR, object lifecycle, TLS,
  WAF/rate limits, observability, alerting, runbooks, and disaster-recovery exercises.
- Load/security/accessibility testing and independent review of authentication,
  multi-tenancy, file upload, privacy, and health-adjacent features.
- Measure database/message/media load before caching, partitioning, or service extraction.
- Extract a module only through an ADR with ownership, consistency, failure, deployment, and
  migration consequences documented.

Exit: production SLOs, recovery objectives, compliance obligations, support process, and
unit economics are known and exercised.

## Frontend redesign track

Replaced on 2026-09-28 by [UI-REDESIGN-PLAN.md](UI-REDESIGN-PLAN.md), the only UI/UX plan (phases
R0-R6 then, R7 since 2026-11-24, R9, the coach's dock, since 2026-11-25). History up to then: the design-system foundation and coach shell (2026-09-22), the public
homepage (2026-09-24), the signed-out screens and the Step 3 screens (2026-09-25). None of it
changed an API, schema or domain rule. The Figma file is retired as a source of truth.

## Commercial launch track (agreed 2026-09-22)

Launch fixes requested 2026-10-05 come before the next redesign row.

- F1 (done): one active price option per product, duration and currency, and Change price, which
  replaces a price for new plans without touching earlier plans or payments (ADR 0034).
- F2 (built; one live generation waits for the owner's API key): AI meal suggestions through the
  Anthropic SDK, always reviewed by the coach (ADR 0035). Since R4.4c TB Gym caps every workspace's
  monthly allowance from server configuration, which must be set before AI is switched on.
- Progression and training maxes, P1 to P4 (approved by the owner 2026-10-05, ADR 0036; they come
  before R4.4 in the redesign plan's table). P1: a week duplicated with RPE, reps, % and weight
  steps, shown before it is added, and the RTS RPE chart as a load formula (built). P2: each assigned
  program's own training maxes, updated for the coming weeks after a preview, a max worked out from
  week 1's weight, and a program name set when assigning and changed later (built). P3a: Build next
  block with the same four steps and each set's own formula (built). P3b: a client's future weeks edited
  in the builder's grid, reviewed and applied in one sitting (built). P4a: exercise demos on the coach's
  grids and session sheet, and coach and client workout notes both ways (built). P4b: adjusting next week
  from logged performance, decided in ADR 0036 on 2026-10-07 (a suggestion from the week's best logged
  set that the coach applies), built on 2026-10-08 right after the nutrition builder (R4.4a to R4.4d;
  R4.4d, recipes for clients, was added on 2026-10-07 because every competitor shows a client the whole
  recipe). P4c, P4b's follow-ups, the same day at the owner's request: keep a max over a suggestion,
  Coach Today names the lifts to review, the demo's clients hit their numbers, and a new program starts
  where the last one ended (STR-014), with a "Maxes to review" chip on the client list. P4d, its last
  two follow-ups: the client's max history lists every program's training maxes beside the recorded ones
  (STR-015), and Coach Today keeps a number and its unit together on a phone. R5.3c, weight, measurements
  and photos (2026-10-10): the client's Your entries page and a coach's Entries and corrections are one
  screen with sheets for logging and correcting, and a removed progress photo frees its date and pose
  (PRG-012). R5.3d, the coach's client Nutrition tab and Strength history (2026-10-10): the targets
  calculator starts from the client's record, plans are assigned from a sheet that checks overlap first,
  allergens are read and saved in a sheet, and a lift's maxes and sets are read and recorded from Training.

Work follows this order; anything outside it needs the user's approval first.

- Step 1, gym team support (complete, 2026-09-23): owner invites and removes coaches, one coach per
  client with append-only history, owner reassignment, Coach sees only their own clients, Team page
  under Settings and a reassign action on the client page. See ADR 0026.
- Release client (complete, 2026-09-23): the owner ends a client's relationship with the workspace —
  access ends at once, open plans and programmes close with no refund, the record stays read-only
  under Former clients, the client is emailed once, and there is no undo or re-invite. Released
  clients are not active clients. See ADR 0027. Moving a client with their history to another
  workspace is a later feature.
- Coach departure and client choice (complete, 2026-09-24): a coach can resign; their clients are told
  in-app and by email; a client can leave on their own; a former client can be invited back as a new
  relationship. See ADR 0026 and 0027.
- Step 2, manual platform billing (complete, 2026-09-24): versioned placeholder price plan, monthly
  invoices from seats and covered clients, owner Billing page, platform admin screen (payments,
  void and reissue, discounts, new plan versions), email notices, and read-only for staff when
  unpaid. See ADR 0028. Prices are placeholders until validated with founding coaches. The admin screen
  was rebuilt on the new kit in R5.2b (2026-10-10): the list orders spaces by who needs the admin
  first, and a payment is dated the day the money arrived (PBL-007).
- Step 3, redesign of Client Today and the coach client workspace: in progress. Part A, the coach's
  client record (Figma 131:419), built 2026-09-25: one route per section, an Overview of this week,
  a coach-only "This week isn't shared yet" line, and a renewal prompt 14 days before a plan ends.
  Part B1, built 2026-09-25: the client shell (bottom tabs, a tab hidden only for a feature outside
  the plan, workspace switching and sign-out on Me) and Today (Figma 339:2140) with the coverage
  states ("This week's plan is on its way", "Your next program starts …") from a new `todayCoverage`
  on the upcoming read (TRN-018). Part B2, built 2026-09-25: an ended plan says "Your coaching plan
  with {coach} ended on {date}." with an "Ask to renew" button that tells the coach in-app, naming
  the client and linking to their page, at most once per client in any 7 days (a PostgreSQL
  exclusion constraint). See ADR 0029. Further screens follow UI-REDESIGN-PLAN.md.
- Step 4, lean go-live with the founding coaches: prepared 2026-09-25, not deployed. One server
  (`compose.production.yaml`): a Caddy HTTPS edge, a one-shot migrate step, nightly encrypted
  off-server backups with a restore script, Production refusing development settings, an email
  Reply-To and a `send-test-email` command, and the platform-admin grant pinned to the CLI. See
  ADR 0030, `GO-LIVE.md` (the owner's runbook) and `LAUNCH-CHECKLIST.md` Part 1 (the gate). Proven
  on a local copy of the production stack; buying, sign-ups and the deploy are the owner's steps.
- Step 4b, UI/UX redesign before showing the founding coaches (adopted 2026-09-28): phases R0-R3 of
  [UI-REDESIGN-PLAN.md](UI-REDESIGN-PLAN.md) (demo workspace, brand v2 and component kit, the approved
  hero screens, the client app, the coach core). Founding coaches see the product after R3; R4-R6
  follow during the founding period. The Step 4 infrastructure stays ready and unchanged.
  R5 is built through R5.3f (2026-10-10, committed 2026-10-11): legacy styling is removed and the
  remaining editor, focus and reflow fixes are verified. A UI review on 2026-10-11
  led to six repairs, verified and committed in R5.3g, and to three
  slices before the demo, R5.4a to R5.4c, all done on 2026-10-11. The owner then opened optional R6
  the same day: share cards (R6.1a, R6.1b), the homepage's pre-render (R6.2a) and a homepage rebuilt
  after research (R6.2b); the hero video (R6.2c) waits for the owner's Jitter assets. R6.1a, a client's
  share cards of records and finished programs, and R6.1b, a client's before-and-after of two progress
  photos with the server's record of every photo export (PRG-013), were built on 2026-10-12, and so was
  R6.2a: the homepage is rendered at build time for Google and link previews, served by nginx only for `/`
  and only to visitors without the sign-in cookie. R6.2b, the homepage rebuilt as one of one after
  research, was built the same day: one week of coaching told from
  both sides with the real app on the Atlas demo, a GSAP scroll story on wide screens only. The owner
  judged it plain; after two research rounds R6.2d made the device pictures and mockups
  (2026-10-13) and R6.2f built the premium homepage from them: real screens of the sample demo
  "Oakline Strength", four pinned week stages, six feature rows, a changelog page from a markdown
  file. R6.2g (2026-10-13) added Talk to us for gyms, a form on a new Website module whose request
  the Worker emails to the owner through the existing sender behind a honeypot, a minimum-time stamp
  and nginx rate limiting, with a WhatsApp link and Plausible analytics proxied through this origin,
  both off until the owner configures them (ADR 0037). R6.2h made the private placeholder build for
  the partner meeting, and R6.2i repaired what the owner's review of it found first (each phone's
  screen showing its corners past the frame, pictures running past the page's edge). From a
  before/after preview of the rest of that review, the owner picked a dark ending: R6.2j rebuilt who
  it's for as a band of two halves and Talk to us as line fields that answer as they are used, and
  R6.2k carried the scroll story below the week (rows that arrive, a closing line that rises, a
  header that marks where you are); the founding-coach demo follows.
- Fixes from Toufic's critique (chosen by the owner 2026-10-24 to 27): an outside coach tested the test copy,
  and the critique plan's rows B1 to B19 were built by 2026-11-01; only B8c, the energy model's review, is left (Open
  points below). Its B10 rows added session packs, a commercial slice: a sixth coaching feature
  (ADR 0038, SES-001 to SES-009), and the This month page (SUB-018).
- Trainees without a coach (approved by the owner 2026-11-12, outside this track's order): TB Gym's own
  coaching space, "the house", where a person signs up with no invitation. Free is an exercise pool and
  workouts of one's own; Pro+ sells the trainer partner's programs and Max is TB Gym coaching the trainee.
  The notes plan's rows N9a1 to N9c5 built it by 2026-11-14.
  Everything is built switched off: sign-up, asks for a paid plan and Max each open only when the owner
  fills the setting that governs it, and no trainee pays before the company's Whish account exists. Its
  N9d rows changed every coaching space: an owner sees the business side of another coach's client and no
  longer the private side (C8 in `docs/CONCERNS-BRIEF.md`, decided 2026-10-14).
- The trainee fix plan (the owner's go 2026-11-17, outside this track's order): two reviews of 2026-11-15
  found the house not ready for a stranger, nor to take money. The rows in section 0 of
  `docs/TRAINEE-FIX-PLAN-2026-11.md` come next, in their order, one chat each. Its first group (T0 to T12b:
  safe sign-up, true words, logging, corrections, routines, records) is Done (20 Nov 2026); the later groups (money, Max,
  every coaching space) wait for the owner. Everything stays switched off until the owner fills its setting.
- The client's dock and plate (the owner's ask 2026-11-24, outside this track's order): rows R7.1a to R7.3
  in section 0 of `docs/UI-REDESIGN-PLAN.md`. The client's bottom bar becomes a floating dock and Today
  becomes the plate in its middle; web only. The rest clock on the plate (R7.3) waits for the owner, and
  the trainee fix plan's later groups still wait.
- The coachless plan (the owner's go 2026-12-02, outside this track's order): a review of 2026-12-02 found
  the first screen, the profile set-up, the programs and food not ready for a person with no coach. Its
  phase A is open as rows T18 to CX45b2 in section 0 of `docs/TRAINEE-FIX-PLAN-2026-11.md`: the house
  not billed, the payer and staff told, the plans named Free · Pro · Max, true words, an honest finish,
  nothing lost on the gym floor, `/train` and its door, the sign-up and email steps, staying signed in,
  a Programs place with prices that wait for paying, the first weeks counted, the first set never refused, trainees shown as trainees to staff, a dock that never covers a control, and the player's and profile's small slips. It absorbs T13a, T13b
  and parts of T14a, T14b and T23, and was built by 2026-12-04. Phase B (the owner's go 2026-12-04, after the answers
  of 2026-12-03 to Q2 and on food) was built by 2026-12-10 as rows CX10a to CXB.g: video links in the library sheet, listing facts
  and {Coach}'s card, the coach's starter program followed session by session, a health self-check, a rest clock,
  a four-question first run with Today as the week, Ramadan, Training and Progress for a trainee, a yes before body
  data is kept, Food (a calorie log on Free; protein, carbs and fat, a daily target and the plate guide on Pro),
  the dinner face, TB Gym's WhatsApp, and the whole journey walked again. Phase C (the owner's go and Q7 (a) of
  2026-12-10) was built by 2026-12-12 as rows CX20a1 to CXC.g, programs in depth: a program's page with week 1 in
  full, "Try Day A free", a start sheet that says the days and the last day to start, a program placed on the days the
  trainee chose, the trainee's max calculator and the share of the max beside a weight, Stop, a workout left open that
  can still be finished, workouts of one's own beside a program, what the staff write for trainees about a program and
  their warning when a plan leaves few days to start one, offers on Today with "Not interested", honest limits, a
  program's end, and the phase walked again. It absorbs T16a and T16b. Phase G (the owner's go of 2026-12-12, the look
  at phase C left for later, and Q13 (a) of 2026-12-13) is open as rows CX47a to CXG.g, the gym floor: phase C's
  leftover faults fixed, search in plain words (English, Arabic and Arabizi, "Legs" and "Arms", other names, demos on
  a tap), holds in seconds and cardio in minutes, a lift over time, sets logged with no signal kept on the phone and
  sent when it returns, the calendar file and the install moment at the first finish, and the group walked again.
  Phases D, E and H, and phase F's emails, are written into that table when the owner opens each one.
- Fixes from the trainer partner's second review (the owner's word 2026-12-20, outside this track's order): he
  tested the demo and wrote 21 points. The review plan's rows F1 to F11b were built on 2026-12-20 and 21: four rows of small web fixes, then a coach leaving, a client's own body entries,
  how hard each set felt, a reply that names its check-in, the good end of a check-in scale, the owner reading a
  former client's record (changes C8 for former clients), and free time after a plan (a new money rule with its
  ADR). The new look he sketched waits (Open points below). The trainee fix plan stays at its gate CXG.g meanwhile.
- Step 5 (later), Whish automation: payments through the Whish wallet. In-app client payments
  only after a Whish agreement and legal review.
- Suggested follow-up, not scheduled (owner, 2026-10-13): show the client what their coach changed
  and why. A client can screenshot a program and leave, and no app stops that: a web app cannot
  block screenshots, and competitors (Everfit, Trainerize, TrueCoach) only limit how far ahead a
  client sees, which TRN-006 already does by default while TRN-011 keeps a program inside the paid
  dates. So nothing is built against copying; a client stays for the coaching a screenshot cannot
  hold. Today the client's "weeks updated" notice (NOT-035) names the weeks, not what changed or
  why. The idea: one line for each change to a max, a coming week or the next block (later, a meal
  plan's calorie target), such as "Squat up 5 kg: you beat last week's target". It needs a domain
  rule and a UI plan row before it is built.

## Open points from the finished plans

Finished plans and papers left the folder on 2026-12-23. Git keeps them at commit `6f90cade`; read one with
`git show 6f90cade:<path>`. In `docs/`: `FULL-AUDIT-2026-10.md` (the October audit, A1 to A16b),
`CRITIQUE-TOUFIC-2026-10.md` and `CRITIQUE-FIXES-2026-10.md` (B1 to B19), `MOTION-PLAN-2026-11.md` (W1 to W14),
`NOTES-PLAN-2026-11.md` (N1 to N11b), `REVIEW-FIXES-2026-12.md` (F1 to F11b), `TRAINEE-REVIEW-2026-11.md`,
`TRAINEE-SECOND-REVIEW-2026-11.md`, `CLOSED-BETA-READINESS.md`, `CLOSED-BETA-SLICE-1.md`,
`UI-REVIEW-2026-10-11.md` and, under `design/`, the homepage research. At the root: `plan.docx` and `base44/`. A choice a
row made for the owner stands as built; section 3 of its plan says the other way.

What they left open is below, checked against the code on that day, with the row that left it. None is scheduled, and
none is built before the owner opens it. A point with a row in the trainee fix plan (CX27, CX40, T23, its lawyer list)
is not repeated.

### Faults

- Homepage, Talk to us: Send pressed before the page is live puts the visitor's name and contact in the address and in
  nginx's log. Keep Send off until then, pinned in `check-prerender.mjs` (N1).
- Invoices: one workspace whose invoice fails stops every later one, on each sweep of `PlatformInvoiceRun`. Catch, log
  and carry on, with a test (N11a).
- nginx keeps its default header buffers on `/api`: about nine demo grants in one answer already fail with 502, and the
  coach's library asks for 32 (N9b4). Fix before go-live.
- Program builder: a set switched from "% of training max" to "Direct load" keeps its number, so 75% becomes 75 kg
  (N6a). And 0.0004 kg passes validation, then is stored as 0: judge every weight to three decimals (N6a).
- Last time + step reads a lift trained on a heavy and a light day from the other day. Version 2 would prefer the same
  weekly slot (N6b).
- A coaching plan cancelled, paused, unpaid or still to come beside a running session pack reads "On track" (B13).
- A coach who keeps flipping "Show to my clients" can have every take-down of a certificate line refused (N4b).
- What changed: Skip to content loads the homepage and counts a visit (N1); the page stays light inside a dark app, and
  its newest entry is 13 October (N2).
- Homepage pictures: Messages still shows the removed "About 80 kg" suggestion, Today dates from before weights to
  apply, and the week mixes demo builds. Retake them together (N6d, N10c). With less motion, the week's caption lies
  over its picture (N10c).
- Keyboard focus is lost after Stay on Password and security and the admin menu's four rows (N2), after a discount's
  Revoke (N11b) and after saving a week's Shared with box (B19).
- At 200% text a coach's card on Me squeezes the name unless it has certificate lines (N4b). On a phone, Coach Today's
  feed rows sit further in than their heading (N5).
- "You have 1 seats" in the free trial (N7).
- Homepage on a phone: the word Menu sits at the top of its button, which has no `align-items: center` (seen 2026-12-24).
- Log event ids 5502, 5503, 5520 and 6201 to 6205 each name two events (N9b1).

### Before go-live

- Publish the real prices before typing the first founding day: a workspace marked earlier is held at the placeholder
  prices (N8).
- When sign-up opens, watch the House page's waiting count: 20 attempts an hour can stop a gym that shares one
  connection (N9a1).
- Say beside GO-LIVE's 4 GB choice that without progress photos the library's demo videos cannot be loaded either
  (N9b6). Add `/about` and Back to Today, in the installed app, to its real-phone list (N2).
- Before the first price change, an invoice records that its price was held, by which rule and until when. When a plan
  first publishes another seat number, three founding sentences say "the latest price plan's seat" (N8).

### For the lawyer

- The three preset reasons for ending founding status (N3b). The sentence clients read under a coach's certificate,
  whether that line may say "certified", and the words to refuse in Arabic (N4a). How long a taken-down line is kept: 12
  months is only an example (N4b).
- Closing an account: whether what the client wrote may stay, whether staff notices may keep the name, whether a closed
  email may come back, and how long each kind is kept (N9e).

### For the owner, the partners and Toufic

- **B8c, the energy model.** Version 2 becomes the default once Toufic and a dietitian have reviewed it and ADR 0008
  records it. Ask them whether "Counts as ..." names the steps' band or the whole multiplier; whether the six picks from
  1.40 to 2.40 are enough or tenths are wanted; 7,700 kcal a kilogram or a model that slows (Hall 2011); and whether to
  bring back "They burn about 3,161 a day; 2,661 is the target".
- Toufic: what else a pack can include (B10b); whether running out means 2 sessions or 14 days left (B10c); whether a gap
  of up to 7 days still counts as the same client (B10d); a true 1RM or a lighter training max; whether 1-on-1 clients
  pay before or after the first session; whether he meant the day of the latest value on measurements.
- In a founding gym with several coaches, whether only the owner's seat gets the founding client number, who holds the
  badge, and "your space's clients" instead of "your clients" (N11a, N3a, N3b).
- Whether one program's page closes for a lapsed, paused or blocked client, as the coach's other reads do (N6b).
- Whether staff may read a trainee's own workouts, what a Max trainee's notes on them tell the coach (N9b2), and what
  becomes of the testers the house invited, who have no Free, when sign-up opens (N9b1).
- Max's own words for not taking, full and waiting (N9c5a); a read of "Lifts ready to step up" (N6d) and of the words the
  N9 rows wrote themselves.
- Only if asked: the owner correcting another coach's client's name or phone (N9d1a); a client opening a shared week's
  workout before its day (B18).

### Small extras, each a small row

- Coach's side: "Asked to renew on ..." on Ending soon and on Service & access (B14); the exercise pool and picker by
  most used (N9b3, N9b4); Revoke on ended discounts and grants, and the founding sheet's title and toast (N11b); the
  Overview's own links as the kit's (N5).
- Client's side: Today calls a pack by its own words, "Your 1-on-1 sessions with Karim end on ..." (B14); a line on Today
  before a plan begins, with the program shown early (B18); a link-only exercise without the empty clip box (N9b4); Show
  all of a session pack as a link (N5); a trainee's photo on `/train` (N9a2).
- Accounts: a former coach warned before the close-account dialog, "account closed" on every ended record, an admin sheet
  to close an account on request (N9e); a departed coach's certificate lines taken down so their keeping period starts
  (N4b); "one of the founding coaches" for "one of 10 coaches" in LAUNCH-CHECKLIST (N3a).
- Code: the unused `spaceName` inputs of the intake and check-in flows (N9d2); the lift standing stored before step sets
  without starting weights are common (N6d); the library loader's columns once the clip library is bought (N9b6).

### Later

- The new look: Messages and Coach Today drawn first with the app's own colours, the owner picks, then one pass over the
  shared parts.
- Only if coaches ask: a plan that carries a starting program and diet; a session on an unpaid pack recorded as money owed
  (a new money rule); a side drawer for the longest sheets on a wide screen; an estimated 1RM beside a typed training max.

## Continuous requirements

Every phase must update architecture/domain docs, ship migrations with rollback/recovery
notes, preserve tenant isolation, add automated invariant tests, keep structured logs free of
sensitive data, and pass `scripts/check.ps1`. No phase is complete when only its screens work.
