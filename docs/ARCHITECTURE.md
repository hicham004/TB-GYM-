# TB Gym Architecture

Status: Phase 6A check-ins complete, 2026-08-26; Phase 5/6 audit remediation applied, 2026-08-29;
Phase 6B-1 notification dispatch and in-app inbox complete, 2026-08-31; Phase 6B-2A persisted
direct messaging complete, 2026-09-01; Phase 6B-2B authorized realtime messaging delivery complete,
2026-09-04; Phase 6B-3A independent notification channels complete, 2026-09-05; Phase 6B-3B
production transactional email, provider events and suppression complete, 2026-09-05; Phase 6B-4A
Production Media Foundation complete, 2026-09-07, audit remediation applied 2026-09-08

## 1. Architectural style

TB Gym is a modular monolith with one deployable ASP.NET Core API, one Angular SPA,
and one PostgreSQL database. It is not a microservice system. The modules have explicit
ownership and dependency rules so a module can be extracted later if operational evidence
justifies the extra distributed-system cost.

```text
Browser
  |
  | same-origin HTTP, cookie session, XSRF token, SignalR
  v
Angular SPA / Nginx
  |
  v
ASP.NET Core API (composition root)
  |-- identity and tenant authorization
  |-- application modules
  |-- provider abstractions
  v
EF Core / Npgsql
  v
PostgreSQL (schema per functional module, tenant discriminator per owned row)
```

The backend and database are the source of truth. Angular may guide the user, but it must
not decide access, totals, dates, progression, subscription validity, or any other business
invariant.

## 2. Repository layout

```text
base44/                  Legacy React/Base44-compatible reference application
docs/                    Architecture, domain rules, and roadmap
scripts/                 Repeatable local commands
src/backend/
  BuildingBlocks/        Very small shared kernel
  Modules/               One assembly per bounded module
  TB.Gym.Api/             HTTP composition root and host
  TB.Gym.Worker/         Background composition root; notification dispatch, no HTTP surface
  TB.Gym.Infrastructure/ EF Core, Identity stores, security, providers
src/web/                  Angular standalone application
tests/backend/            Domain, architecture, and API integration tests
```

One assembly per module is intentional at this stage. It gives enforceable boundaries
without creating four projects per mostly empty module. As a module grows, organize it
internally into `Domain`, `Application`, `Contracts`, and endpoint folders. Split a module
into additional projects only when that produces a measurable boundary benefit.

## 3. Bounded modules

| Module           | Owns                                                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity         | Global account, credential, lockout, platform roles, sessions, legal consent; coach certificate lines, its one tenant-owned record (CLI-021, ADR 0039) |
| Tenancy          | Coach workspace, membership, tenant role, tenant lifecycle; the house: its mark on one workspace, its settings and the sign-ups into it (CLI-022 to CLI-025, ADR 0041)                  |
| Clients          | Tenant-specific profile, onboarding/intake, relationship block state/history                                                                                                             |
| Invitations      | Invite lifecycle, prefilled fields, acceptance and account linking                                                                                                                       |
| Subscriptions    | Products, immutable offers, enrollments, entitlement coverage, payments, renewal, session packs and their ledger                                                                         |
| Training         | Immutable template versions, assigned mesocycle snapshots, prescriptions, executions, actuals                                                                                            |
| Exercise Library | Tenant exercise metadata, muscles, tags, approved alternatives, media associations                                                                                                       |
| Nutrition        | Versioned foods/cooking factors, immutable recipes and meal-plan versions, assigned client snapshots, daily actuals, energy/macro calculations, structured allergens, reviewed AI drafts |
| Progress         | Daily bodyweight, weekly summaries, measurements, dated progress photos and progress views                                                                                               |
| Strength         | Append-only max history, canonical RPE/RIR, versioned estimates, recommendations, rounding                                                                                               |
| Check-ins        | Form lineages, immutable published versions, stable question keys, assignments, typed client answers, one-way submission/review, comparison projections                                  |
| Messaging        | Tenant-scoped direct coach/client conversations, explicit participants, message history, immutable revisions, one-way removal and moderation, per-participant read state                 |
| Notifications    | Idempotent outbox, durable dispatch, versioned templates, per-channel delivery attempts, in-app notifications and read state, transactional email transport, provider events and mailbox suppression |
| Media            | Object metadata, provider-neutral locators and ranges, scan evidence, protected access, subordinate renditions, external embeds, retention and leased purge                              |
| Gamification     | Tenant theme, levels, ranks and auditable experience events                                                                                                                              |
| Integrations     | AI, payment, nutrition-data and other external provider contracts                                                                                                                        |
| Platform billing | What TB Gym charges workspaces: versioned price plans, monthly invoices, voids, payments, discounts, extra included clients granted to founding spaces, the `platform-invoice-v2` calculation (earlier invoices keep v1; ADR 0028); founding status, its terms, the founding seat's included clients and the founding price guarantee `founding-price-v1` (PBL-009, PBL-011, PBL-012) |
| Website          | The public website: Talk-to-us requests from gyms (no tenant, facts frozen, the owner's email as the fourth action-mail queue, the platform admin's list of requests not yet emailed) and the settings the homepage reads (ADR 0037) |

Theme and gamification currently share one boundary because theme-driven labels and rewards
are one optional presentation capability. Split them only if their lifecycles diverge.

## 4. Dependency rules

The allowed compile-time direction is:

```text
SharedKernel <- Modules <- Infrastructure <- API
                  ^                         /
                  +------------------------+
```

The API is the composition root and may reference modules to map endpoints. Infrastructure
may reference modules to implement persistence and external ports. A module may reference
only the shared kernel and platform framework libraries, never another module assembly.
`TB.Gym.Architecture.Tests` enforces the no-module-to-module-reference rule.

`TB.Gym.Worker` is a **second composition root of the same monolith, not a microservice**. It shares
the database, the domain assemblies and the tenant guards with the API; what it does not share is the
HTTP surface. It may reference Infrastructure and the modules, and nothing may reference it back —
which is what the architecture tests assert, along with the absence of any broker, bus, scheduler or
second database. It hosts no endpoints and runs no migrations. See
`docs/adr/0018-notification-dispatch-and-in-app-inbox-v1.md`.

Additional rules:

1. A module owns its domain language and tables. Another module cannot write those tables
   or reuse its entities as a shortcut.
2. Cross-module workflows use narrow public contracts or integration events. They do not
   expose `DbSet`, `IQueryable`, or internal domain objects.
3. The shared kernel contains only genuinely universal primitives such as the clock,
   request identity, tenant context, audit base type, policy names, and the narrow coaching
   feature-access decision port used by every protected module.
4. Infrastructure contains mechanisms, not fitness policy. Formulas and access decisions
   belong in their owning modules.
5. A single `GymDbContext` is acceptable in the monolith and permits atomic local
   transactions. Table ownership and schema boundaries still apply.
6. Add an outbox before asynchronous cross-module side effects become production critical.
   Do not add an in-memory event bus and pretend it guarantees delivery.

Assigned nutrition plans support one audited, one-way cancellation that releases their date
reservation so a misassignment can be corrected; a partial exclusion constraint and a targeted
trigger keep the snapshot itself immutable.

Nutrition follows the same historical layering as training without sharing its entities:
`FoodItemVersion -> RecipeVersion -> MealPlanTemplateVersion -> ClientNutritionPlan ->
DailyNutritionLog`. Publishing locks library versions; assignment deep-copies the selected
plan graph and calculation snapshot reference; actual consumption is stored separately.
The module owns calculation, preparation-basis, allergen, AI-review, and coverage policy.
Infrastructure owns EF persistence and the USDA FoodData Central HTTP adapter. See
`docs/adr/0008-nutrition-engine-v1.md`. R4.4a adds `nutrition."MealPlanDrafts"` (NUT-013), the
meal-plan builder's working copies, shaped and guarded exactly as the program builder's (ADR 0033):
Publish turns one into the next `MealPlanTemplateVersion`, already published, in one transaction, and
is the API's only way to make one since the direct create, version and publish routes went (audit
INV-12; the demo workspace generator still builds through the service).
R4.4b gives each `RecipeVersion` an optional cover photo, `PhotoMediaAssetId`, a Media asset of the
same workspace by composite key (MED-014). Media owns the upload (`POST /api/media/recipe-photo`, new
`RecipePhoto` purpose) and the staff-only read; Infrastructure checks the photo when a version is
saved, as it checks the workspace logo. A recipe save can publish in the same transaction.
Critique B5d adds `nutrition."RecipeDrafts"` (NUT-014), the recipe editor's working copies, shaped and
guarded as the meal-plan builder's (ADR 0033), with the photo and the AI suggestion a new recipe began
from kept as columns beside the content, by composite key; `POST /api/nutrition/recipe-drafts/{id}/publish`
makes the next `RecipeVersion` (published, or kept as a draft version) and approves the suggestion in the
same transaction. The unused-photo sweep counts a draft's photo as named.
R4.4c: the USDA adapter searches by POST with the data types in the body (basic foods, or packaged
products when asked; USDA's edge refused about half the GET searches naming "Survey (FNDDS)"), and
each match carries its brand and nutrients per 100 g. `Nutrition:AiAllowance` is TB Gym's ceiling on
every workspace's monthly AI allowance (zero, so AI is off, until set); the workspace's own allowance
counts only up to it, and only the owner changes the nutrition settings. The adapter also puts
USDA's names in capitals into sentence case and takes Foundation foods' Atwater energy on import as on
search; whether USDA's carbohydrate is usable is the module's rule (`ProviderCarbohydrateRule`), applied
by the application service to searches and imports alike.
R4.4d: assigning a plan copies each recipe version it names into `nutrition."ClientNutritionPlanRecipes"`
and `"ClientNutritionPlanRecipeIngredients"` (append-only, one copy per recipe version and plan, NUT-006);
the client reads the copy (`GET /api/nutrition/me/recipes/{recipeId}`), each option on their day names
its copy and the copy's photo, and Media lets a client read a recipe photo only through a copy in their
own active plan (one grant at a time or the day's photos in one batch, the same check per photo). The media purge worker first tombstones recipe
photos no version names 48 hours after upload (`RetireUnusedRecipePhotosAsync`), and a save stops taking
such an upload at 47 hours, so the sweep never races a save (MED-014). Recipe versions gain optional prep
and cook minutes.
A6 (2026-10-20): a coach's own macros are a `MacroOverrideAudit` plus a new calculation snapshot that
names it (`MacroOverrideAuditId`), so a plan's targets stay one snapshot reference and a plan assigned
before keeps its own; the plan list reads a stop's time and reason from `PlanLifecycleEvents`; the USDA
adapter turns a transport failure, a timeout or an answer that is not its JSON into its `usda_*` failure
codes; and every nutrition route that names a client answers 404 for one not in the workspace (SEC-8).
Critique B5c2 (2026-10-29): the meal-plan builder's daily target reads two staff routes. `GET
/api/nutrition/macro-split` works the NUT-008 split out and records nothing; `GET
/api/nutrition/client-targets` lists the caller's current clients through `CoachClientScope`, never a
released one, whose Nutrition `ICoachingFeatureAccessService.EvaluateManyAsync` finds open, each with their
newest calculation snapshot. A `MealPlanTemplateVersion` filled in names its fat share and the split
(`TargetFatPercentage`, `TargetMacroMethodKey`, `TargetMacroMethodVersion`, migration
`MealPlanTargetSplit`, all three or none by a check); the draft content carries the share and Publish
works the split out again. `GET /api/nutrition/recipes` takes `status` (All, Published, Drafts) beside
the builder's `published=true` and answers with the search's counts of each.
Critique B8a (2026-10-30, NUT-015): the energy models live in the Nutrition module (`EnergyModels`, beside
the v1 strategies), and `Nutrition:EnergyModel:Version` (1 by default, validated on start) picks the one new
calculations use. No schema change: a calculation snapshot already names its activity model, version and
multiplier, and keeps what was sent (the workouts a week and a coach's own multiplier with its reason) in its
append-only `InputJson`, from which the reads say the words again. `GET /api/nutrition/energy-model` tells the
targets sheet what to ask for; `POST /api/nutrition/energy-preview` (antiforgery, open while a workspace is
read-only, as the strength calculators are) works the sheet's numbers out and records nothing, a POST so a
client's body never sits in an address. Since B8b development sets the version to 2 in
`appsettings.Development.json`; the integration tests pin 1 except version 2's own. The client's Nutrition tab
reads the model before it opens the sheet and, under version 2, the Training read of the client's program
for the workouts of its current week; the sheet asks the preview 300 ms after typing pauses.
The trainee fix plan's CX17a (NUT-016, ADR 0045): a self-directed trainee's calorie log is the Nutrition module's own
record (`FoodLogEntry`, `FoodLogEntryRemoval`, `FoodLogCommand`, append-only, kept to the house's self-directed
trainees by a trigger), beside the meal-plan lifecycle and never a daily log. The module takes `FoodLogDetail` and never
names a tier: `NutritionApplicationService.FoodLog` composes it in Infrastructure with the house calendar and
`HouseTierReader` (after `ICoachingFeatureAccessService`), reads the week's meal-plan days only while Nutrition is
allowed, and runs one trainee's writes under a transaction-scoped advisory lock (`/* food-log */`).
CX39a (NUT-017): `SelfServeTarget` and `PersonChosenTarget` are pure Nutrition methods over the existing parts, and
`OwnNutritionTarget` (append-only) and `OwnNutritionPreference` are its records; `NutritionApplicationService.OwnTarget`
reads the latest weigh-in, the profile's height and birth date and the tier in Infrastructure, asks CX43a's
`BodyDataConsentGate`, and writes under the same food-log lock. CX39b (NUT-018): `SelfServeWeeklyMove` is a pure
Nutrition method over trend points and logged-day calories handed to it; `NutritionApplicationService.OwnTargetWeeklyCheck`
gathers them in Infrastructure (Progress's `BodyweightTrendEwma`, the calorie log, a meal plan's daily logs) and keeps
the append-only `OwnTargetWeeklyCheck` under the same lock, only when Food asks, with no Worker loop.

Progress Phase 5A extends the Phase 1 `BodyweightObservation` rather than introducing another
profile weight. It stores canonical kilograms plus the entered value/unit, keeps one current
row per tenant/client/local date, and appends prior-value correction records. Client logging
and history are membership-scoped but deliberately independent of coaching entitlements;
coach views require a coach role, a tenant-local client, and an unblocked workspace
relationship. Workspace-aligned weekly means and the time-aware `BodyweightTrendEwma` v2
estimate read Progress data only and do not recalculate or mutate Nutrition. See
`docs/adr/0009-bodyweight-and-trend-v1.md`.

A profile's starting weight (critique B6) is a Progress record of its own, `StartingWeight`, with
append-only `StartingWeightCorrections`: the intake writes it beside the first observation, and only
staff correct it. The coach's dashboard read composes the person's starts across their profiles in the
workspace (a returning client's older, ended ones included) and the versioned
`BodyweightSinceStartWeeklyMean` summary; the client's own read carries none of it. See PRG-014. The
change beside the weight, for both readers, is the versioned `BodyweightChangeWeeklyMean` (PRG-005).

Progress Phase 5B-1 mirrors that tenant/auth/history boundary for typed body measurements.
Girths store canonical centimetres, body fat stores canonical percent, and corrections append
prior values. See ADR 0010.

Progress photos (5B-2) and their thumbnails (5B-3) reuse the Media pipeline without the Progress
assembly referencing Media; the combined dashboard (5B-4) is a read-side projection in
Infrastructure that owns no tables. See ADRs 0011-0013.

A client's before-and-after (R6.1b) is recorded in the Progress module's append-only
`ProgressPhotoExports` before its picture is drawn on the device: who, when and which two photos,
never the picture. Composite foreign keys to `(TenantId, ClientProfileId, Pose, Id)` keep both photos
the record's own client's and pose, and an insert trigger locks both and refuses a removed one or the
wrong order. See PRG-013.

An uploaded image is bounded by its decoded dimensions, not by its compressed size: a few kilobytes
of PNG or JPEG can describe a bitmap of gigabytes, so the codec header is checked against
`MediaUploadPolicy.TryValidateDecodedImage` — 8 000 px per edge, 30 megapixels, approximately 120 MB
for one RGBA pixel buffer — before any pixel buffer is allocated. That number is not peak process
memory: orientation can require a second full bitmap and codec/encoder data, managed streams and the
thumbnail add more. The per-tenant upload gate is retained and the decode/re-encode section also has
a configurable, startup-validated process-wide concurrency cap. A progress photo is recorded only
against a media asset that reached `Ready`; a refused or unscannable upload commits no photo. Each
object is reserved durably before storage and ends attached, confirmed deleted, or retained as
quota-counted cleanup state for the purge sweep, so a failed attempt never loses an object key or
occupies the client's date-and-pose uniqueness slot. See ADR 0011.

Phase 5B-6 closes the one correction the model could not express. A bodyweight observation's
measurement date is its identity — the unique index is keyed on it and a trigger refuses to change
it — so a mis-dated entry is corrected by void-and-replace rather than by editing the date. The
original is voided with a required reason and actor and retained as history; a replacement carrying
the same weight is created on the correct date in the same transaction. The unique index is partial
on an `IsActive` predicate, tied to the status by a check constraint, so a voided row keeps its date
without reserving it and the freed date can be logged again. Every current-truth read excludes
voided rows, including the onboarding earliest-observation lookup; the audit read still resolves
them. See `docs/adr/0015-bodyweight-date-correction-v1.md`.

## 5. Multi-tenancy

The initial model is a shared database with a tenant discriminator. A tenant represents a
logical coaching workspace, not necessarily a physical gym or company. A solo coach owns a
workspace directly; the same workspace can later contain an Owner and multiple Coaches. No
coach requires a parent gym. One global Identity user may have memberships in multiple
tenants, with a separate tenant role in each. Platform administrator is a global role;
Owner, Coach, and Client are tenant membership roles.

A global identity may be linked to separate client profiles under multiple coaches. Those
profiles and every coaching fact remain tenant-local; only credentials and basic account
identity are global. See `docs/adr/0001-workspace-tenancy.md` and
`docs/adr/0002-identity-and-invitations.md`.

Request flow:

1. ASP.NET Core Identity authenticates the user from an HTTP-only cookie.
2. The SPA sends the selected workspace in `X-Tenant-Id`.
3. The tenant authorization handler treats that header only as a request, verifies an
   active membership and active tenant, then sets the scoped tenant context.
4. Tenant-owned EF entities use a global query filter tied to that context.
5. `SaveChanges` rejects tenant-owned writes whose `TenantId` differs from the active
   context.
6. Unique keys and indexes include `TenantId`; future foreign keys between tenant-owned
   rows should include it where PostgreSQL can enforce the ownership relationship.

`ClientProfile` proves this pipeline now. Every new tenant-owned aggregate must receive the
same filter, write guard, composite indexes, authorization test, and cross-tenant negative
integration test. Calling `IgnoreQueryFilters` is restricted to explicit platform operations
that separately authorize and scope the query. The exercise table alone carries a second, named filter
(`LibraryOnly`, beside its named `Tenant` filter; T11a): a trainee's own exercises (LIB-008) stay out of every read
but their owner's, whose own paths switch that one off by name (`IgnoreQueryFilters([LibraryOnlyFilter])`) and ask
for the owner's profile. A bare `IgnoreQueryFilters()` there switches both off, so a platform read names the rows it
wants (`OwnerClientProfileId == null` for the library's).

Database row-level security can be added later as defense in depth after connection/session
context and migration behavior are integration-tested. It must not replace application
authorization. Separate database-per-tenant deployment is reserved for contractual or
regulatory customers; it is not the default SaaS topology.

See the official EF Core guidance on
[global query filters](https://learn.microsoft.com/en-us/ef/core/querying/filters) and
[multi-tenancy](https://learn.microsoft.com/en-us/ef/core/miscellaneous/multitenancy).

## 6. Authentication and authorization

The SPA uses ASP.NET Core Identity with a same-origin server cookie:

- The authentication cookie is HTTP-only, secure in production, SameSite Lax, and never
  stored in browser storage. It is a browser-session cookie with an 8-hour ticket, or a 30-day
  cookie and ticket when "Keep me signed in" is ticked (CLI-019, set in `OnSigningIn`), at sign-in or on the
  password page of a trainee's sign-up (`keepSignedIn` on the confirmation, the trainee fix plan's CX08a). The security
  stamp is checked on every request and each check renews the ticket for its own span, so both
  slide with use.
- Nothing about a person sits in browser storage but through `KeptOnThisPhone`
  (`core/auth/kept-on-this-phone.ts`, CLI-019's phone rule, the trainee fix plan's CX08b): under the account's id, in
  local storage only while the browser holds the nameless mark of a trainee's kept sign-in, else in session storage,
  and wiped by `AuthStore` at sign-out, at an ended session and at a check answering nobody, and by Sign out everywhere
  and closing the account. The chosen workspace and display settings keep their own keys. "I'm fasting" (the trainee
  fix plan's CX38a, `features/fasting/`) is kept this way alone and never sent: the house day it was turned on and
  its offer's put-aways, read by a root store in a lazy file that Me, Today, the player and the first run import.
  The sets waiting for a signal (`features/training/sets-waiting.ts`, TRN-059, CX34b1) are kept this way too, under a
  second nameless mark (`tb.kept-sets`) that any kept sign-in sets, so a coach's client's outlast the browser as well;
  the root queue is imported by the player and Today's line (`features/dashboard/today-sets-waiting.ts`, deferred) and
  reads only `core/`, the kit's dialog and the own-workout API. The client's bar loads its file from any page when the
  phone keeps sets for the account, and starts it (`START_SETS_WAITING`, CX34b2); staff never load it. An ended session
  counts them through `SetsLostAtEnd` (`core/auth/session-expiry.ts`) before the wipe.
- State-changing requests validate ASP.NET Core antiforgery tokens. The framework cookie
  (`tb-gym-antiforgery`) is HTTP-only; `/api/auth/csrf` publishes the paired request token
  in the readable `XSRF-TOKEN` cookie, which Angular sends as `X-XSRF-TOKEN`. A missing or invalid
  token is answered 400 `antiforgery_token_invalid`, never a 500, so a stale tab or a forged request
  does not count as a server fault. Every POST checks the token, the two strength calculators included
  (audit SEC-4).
- A request the API cannot read is answered alike in every environment (audit SEC-1):
  `RouteHandlerOptions.ThrowOnBadRequest` is on everywhere and `UnreadableRequestExceptionHandler`
  answers 400 `request_invalid` with the `field` the reader stopped at (`sets[0].reps`, never its
  value; the sentence also under `errors` keyed by that field, like every validation refusal), "This
  request needs its fields as a JSON body." for an empty or `null` body, 413
  `request_too_large` past a route's `RequestSizeLimit` (the contact form's is 16 KB, BEB-3) and 415
  `request_unsupported_media_type`. `StorableTextMiddleware` (after authorization) refuses a NUL in a
  query value or a JSON string as 400 `text_invalid_character` naming the field (SEC-2), because
  PostgreSQL cannot store it; a middleware, not a JSON converter, because a custom `string` converter
  made the OpenAPI document describe every string as "anything". A refusal's sentence comes from
  `exception.PersonMessage()`, which drops .NET's "(Parameter 'x')" and "Actual value was …"
  (CLIENT-5, NCM-10, AUTH-5), and Identity speaks through `PersonIdentityErrorDescriber` (AUTH-6). The
  Angular `apiErrorMessage` never shows the browser's or the framework's words (UIQ-2): a connection
  failure (status 0; Angular's fetch backend puts the browser's "Failed to fetch" in the error) reads one
  app sentence on every screen, and a 5xx without an API code reads the screen's own sentence of what
  failed, never a 500's title. Messages, the player and Progress offer Try again after a failed read.
- Inside a workspace, somebody else's row answers as a missing one (ADR 0026, audit SEC-7): media access
  (`POST /api/media/{id}/access`, authorized before its readiness is said) answers one 404 for any asset
  the person may not open now, and another client's workout (the set, substitution, finish, note, discard
  and read routes) answers 404, as a row that does not exist does; so does the client's own discarded
  workout (ADR 0042) on every route but discard, which answers 204 again, and their own removed one on every route
  but remove (T9b); so does another client's routine on its routes and on a start from it (T10a), and another
  trainee's exercise of their own on its routes and in a workout (T11a). A client's own workout while their training is closed is still 403 with its reason,
  and its read 200 with the reason and no workout.
  Search boxes match their words literally: `LikePattern` escapes `%`, `_` and `\` for `ILIKE` (SEC-10).
- Failed API authorization returns 401 or 403, never an HTML redirect. The SPA reads a 401 from
  any route but sign-in and the session check as a session that ended under the open app (audit
  WEB-1, `sessionInterceptor` and `SessionExpiry`): it goes to sign-in with the page to return to,
  through the leave guards, and clears its own state only once the person has left (`signedOutGuard`),
  keeping the chosen workspace. Whoever keeps typed work stays with it, under a notice that offers
  Sign in. A tab back from five minutes or more hidden asks `/api/auth/me` again.
- "Nothing here" is an answer, not an error (audit AUTH-12): the session check `GET /api/auth/me` is
  open to anyone and answers nobody (a visitor, an ended session, a blocked account) with 200 and JSON
  null, and a client's `GET /api/nutrition/me/day` for a date with no meal plan, or none they may see
  now, answers the same way; the access answer (`GET /api/client-access/me`) says why. Every other
  route still answers 401 or 403. The client's Today, Nutrition and Check-ins pages read that access
  answer first and never ask for a feature it calls closed, which the API would refuse with a 403
  (asking anyway only when the answer could not be read), so an ordinary page logs nothing.
- Password lockout (five wrong passwords, fifteen minutes) and unique email are enabled; production
  requires confirmed email. A locked account answers 429 `account_locked` with the time left in
  `Retry-After`, whichever password is typed. Closing the account and changing the password count a
  wrong password the same way, through one helper (`PasswordAttempts`); the closing checks it in a scope
  of its own before its transaction, so a refusal never rolls the count back (T2a2).
- The password rule beyond Identity's length is `PasswordRuleValidator` (Identity module), registered
  in both roots: 12 to 128 characters, no kinds, refused when on the embedded list of common passwords
  or holding the email's name (CLI-019).
- Public authentication is rate-limited by source address. A limiter refusal answers 429 with
  `Retry-After` and a code: `too_many_attempts` on the public authentication routes,
  `too_many_requests` elsewhere. Sensitive authenticated writes (60 a
  minute; `RateLimiting:SensitiveWriteWindowSeconds` may lengthen the window, never shorten it, which
  is how tests stay independent of machine speed) and media
  uploads are rate-limited by the **signed-in user id alone**, and authenticated API responses use
  `no-store`. The limiter runs after `UseAuthentication`, because a partition on `context.User` is
  meaningless before the cookie has been read: running it first left every authenticated write in a
  source-address bucket. The workspace is deliberately not part of the key. It could only come from
  the raw `X-Tenant-Id` header, which is untrusted by design and is not verified until the tenant
  authorization handler runs later — so mixing it in let a caller reset their own allowance by
  varying a header they control, and a limit whose partition the attacker chooses is not a limit.
  One bucket per user is strictly tighter than one per user and workspace.
- Every state-changing API route names a limit (audit INV-10; an integration test fails when one does
  not), each policy its own bucket per user. `SensitiveWrite` (60 a minute): every write of Messaging,
  Invitations, Notifications, Check-ins, Subscriptions and PlatformBilling (but the owner's founding badge
  switch, a personal setting), and the writes that change a
  relationship, the team or an account (a client's release, block, leave and coach change, a coach's
  removal and resignation, a password change, signing out everywhere, a legal acceptance, a photo
  export). `RoutineWrite` (300 a minute; `RateLimiting:RoutineWriteWindowSeconds` lengthens like the
  sensitive window): a person's own authoring and logging, bursty by nature (the builders autosave
  after each pause, the player saves every set), so it has a bucket of its own rather than starving
  the sensitive one. It covers every other write of Exercises, Strength, Training, Nutrition and
  Progress, given at their group in `Program.cs` (`RequireRateLimitingOnWrites`, so a route added
  there is limited without being named), and is named per route for intake, onboarding, coach notes,
  personal settings, signing out, the workspace's settings and brand, and media grants, links and
  removal. Uploads count against `MediaUpload` (10 an hour), anonymous routes against their address.
- Tenant policies verify membership on every scoped request. A UI role check is cosmetic.
- Account authentication and coaching-feature access are separate. An unpaid client can
  authenticate and view permitted profile/account data. `ICoachingFeatureAccessService`
  combines membership, platform block, workspace-local relationship block, entitlement,
  dates, enrollment lifecycle, and payment on every protected feature request.
- Access denies by default and returns a stable reason code. Angular may explain that reason
  but cannot override it.
- A read that composes across domains evaluates access per section, for the feature that owns
  each section's data, before reading it. Progress data is deliberately entitlement-independent
  and stays readable; a section whose feature is gated is returned present, explicitly
  unavailable, with its reason and no content. Omitting it would be indistinguishable from
  emptiness, and populating it would leak exactly what the entitlement gates.

Within a workspace a Coach acts only on the clients assigned to them; the Owner may manage all and
coaches only their own (ADR 0026, C8). `CoachClientScope` in Infrastructure is the one place that
decides it, with two questions: may manage (the business side) and may coach (the private side, the
client's own coach alone; of a former client only an Owner who coached them when they left). Every route whose parameter is named
`clientProfileId` or `clientId` carries SharedKernel's `ClientSide` metadata, `Business` or
`Private` (a group's default, a route's own last), and the tenant authorization handler asks the
matching question, a route with neither counting as private. A route that reaches a client through
another row asks it after loading that row: programs, workout notes and progress photos may coach,
enrollments and sessions may manage; reads that mix both (a client's details, the client list, a
client's page, Coach Today) fill the private fields only where the caller coaches and say so in
`MayCoach`. Another coach's client, or a private route the Owner does not coach, answers 404, the
same as a missing one. Integration tests fail if a client-named route parameter uses another name,
lacks a side, or a business route is added without updating the pinned list.

A released or departed client (ADR 0027) is read-only for everyone. The same handler refuses any
non-GET request whose route names one, and the indirect writes call
`CoachClientScope.EnsureNotReleasedAsync`; both answer 409 `client_released` through one exception
handler. Database triggers freeze the ended profile row. A former client invited back reuses their one
membership row with a new profile, so client self-service resolves `ClientProfiles.CurrentFor(userId)`
(linked and not ended), feature access answers `MembershipInactive` for an ended profile, and a
client membership may become active again only with a current profile.

An unpaid platform invoice past its grace days makes the workspace read-only for its owner and
coaches (ADR 0028), never the house, which is not billed (PBL-013). The same tenant authorization handler refuses their state-changing requests with
403 `workspace_read_only`, except routes marked `AllowedWhileWorkspaceReadOnly` (reads sent as POST,
personal settings such as the owner's founding badge switch and a coach's certificate line switch,
resigning); clients are never affected.
The platform admin's routes use the `PlatformAdmin` policy, which needs the role claim and re-reads
the account and role from the database on every request; no workspace header is involved, and only
the `platform-admin` command grants the role. The Worker issues last month's invoices, queues
billing notices and records earned Founding coach badges (PBL-009) on a timer, idempotently; seats
come from `tenancy."MembershipStatusChanges"` and client pauses from
`subscriptions."EnrollmentStatusChanges"`, both written by database triggers.

Legal document versions are global identity records, while a workspace consent acceptance is
contextual. Listing current documents accepts an optional workspace context, verifies active
membership, and never treats acceptance in Workspace A as acceptance in Workspace B. The platform admin
publishes and withdraws versions under `/api/platform-admin/legal-documents` (audit A16a); anyone reads one
at `GET /api/legal/documents/{id}` and what a new owner, coach, client or house trainee must accept at
`GET /api/legal/documents/to-accept`. An invitation's acceptance (Invitations) and a signed-in join of the house
(Tenancy) carry the ticked version ids and check them through `LegalAcceptanceGate` in Infrastructure, inside their
own transaction, so neither module references Identity. A coach's registration (CLI-029) and a visitor's house sign-up
(CLI-024) carry none: the email confirmation (`EmailConfirmationService`) checks and records them through the same gate,
in the confirmation's transaction, after the account's row lock (T2a, T2c). The gate holds a transaction advisory lock shared
from the check to the join's commit, and publishing and withdrawing hold it alone, so a join never checks
documents a publish is about to replace. Beside it, `BodyDataConsentGate` (PRG-017, ADR 0044, the trainee fix plan's
CX43a) answers whether a trainee of the house must accept the body-data consent before a new weigh-in, measurement, photo
or set-up start is kept: Progress's writes pass their workspace calendar's `IsHouse` and the set-up's finish its profile,
so outside the house it sends no query, and in it one tagged query reads the profile, the version in force and that
account's acceptance. It takes no lock with publishing. Progress's own read of it,
`GET /api/progress/me/body-data-consent`, answers in Progress's own contract of plain fields, so Progress references
nothing new.

Coach certificate lines (CLI-021, ADR 0039, notes plan N4a) are the one tenant-owned record in Identity:
one text-only line per proof about a coach in one coaching space, under the global query filter and the
write guard. The platform admin keeps them under `/api/platform-admin/coaches` (list, lines, add, confirm,
drop, take down, erase on request); the admin service in Infrastructure reads every space with
`IgnoreQueryFilters`, sets the space as the request's tenant before each write, as the billing admin does,
and reads Tenancy's memberships so a line is added only for active staff. A trigger keeps a confirmed line's
words and its row, an erasure blanks the words once, and no log line carries them. Inside a workspace (notes
plan N4b) a coach reads their own lines and flips each confirmed one's switch under `/api/coach-certificates/me`
(the tenant-coach policy; the filter and the service both name the space and the caller), and a client reads
their current coach's shown lines with `GET /api/client-profile/me/coach`, composed in Infrastructure so
Clients references no other module. The Worker's daily keeping sweep (`CoachCertificates:KeepMonthsAfterTakenDown`,
refused at start outside 1 to 120 months) finds due lines past the filter and erases each space's in a scope of
its own after `SetTenant`, logging counts only.

The house (ADR 0041, notes plan N9a1) is one workspace with `IsHouse` set, by the `platform-admin house` command
alone. Tenancy owns the mark, the settings (`tenancy."HouseSettingChanges"`, append-only, the platform admin's under
`/api/platform-admin/house`) and the sign-ups (`tenancy."TraineeSignUps"`); both tables are tenant-owned, so a
coaching space never reads them, and triggers keep their rows and the self-directed mark in the house alone. The
public routes carry no workspace: `TraineeSignUpService` in Infrastructure, beside `RegisterCoachAsync`, finds the
house itself and sets it as the request's tenant before it writes, whatever header a request carries. It composes
Identity's account, legal gate (audience `Trainee`, the consumer terms) and confirmation mail, Clients' profile and
the Website's form stamp under a purpose of its own, so Tenancy references none of them. A new account's sign-up
stores the account and one sign-up row; `IEmailConfirmationService` (Identity's port, composed in Infrastructure)
confirms the email and creates the membership and the self-directed profile in one transaction, taking the
sign-up's row lock first. The Worker's hourly sweep (`TraineeSignUps:RemoveUnconfirmedAfterDays`, refused at start
outside 1 to 90 days, and `RemoveWaitingAfterDays`, 1 to 365) takes the same lock first, deletes a sign-up never
confirmed and empties its account, or deletes a confirmed one that waited for a place past its last day, logging
counts only. On the same tick `TraineeAdmission` lets waiting sign-ups in (D13, T1a) through `HouseJoin`, the steps
the confirmation and the signed-in join share, composed in both roots. `IConfirmationLinkRequests` (Identity's port,
composed in Infrastructure) sends a confirmation link again, for `POST /api/auth/confirmation-link` (its own rate
policy, ten an hour by source address) and for password recovery of an unconfirmed account.

Free in the house (SUB-019, notes plan N9b1) is a Subscriptions plan whose tier the house's products name and each
enrollment copies. `HouseFreePlan` in Infrastructure makes it when `house set` marks the house, starts it inside the
confirmation's or the signed-in join's transaction, and renews it from the same hourly Worker tick as the sign-up
sweep (`IHouseFreePlanRenewal`, which that sweep's switch never stops; `house clear` takes Free off sale), each write
under the house's advisory lock and the trainee's profile row lock, the
row lock ending a relationship now also takes before it cancels plans. `HouseTierReader` reads the tier for the
client's plan read through the access port. The pool (LIB-006) is the ExerciseLibrary module's contract and route
(`/api/exercise-pool`, TenantClient); `ExercisePoolService` in Infrastructure composes it from the library, the
house's mark, the caller's `CurrentFor` profile and the access port, and the media grant reads the same mark (MED-017),
so neither ExerciseLibrary nor Media references Tenancy or Clients. Its search in plain words (LIB-010, CX35a) keeps
ExerciseLibrary's pure rules (`SearchFold` 1.0, `PlainSearchWords` 1.0) in the module and sends two commands whatever
the words, a count tagged `exercise-pool-count` and the page with its muscles tagged `exercise-pool-page` (a single
query), then the demos; the coach's search stays `ExerciseLibraryApplicationService.Search`. A trainee's own exercises (LIB-008, T11a) are the
same module's contract and routes (`/api/exercise-library/me/own`, TenantClient); `OwnExerciseService` composes them
the same way with the house's `OwnExercisesPerTrainee` setting, and the owner's composite key to `ClientProfiles` is
configured in Infrastructure, so the module still references neither.

Asking for one of the house's plans (SUB-020, notes plan N9c1) is the Subscriptions module's: its records
(`HousePlanAsk`, `HousePlanTransfer` for the trainee's word on the money, `HousePlanAskOutcome`), its rule and its routes
(`/api/house-plans/me` for the trainee, `/api/commercial/clients/{clientProfileId}/house-plan-asks` for the house's staff).
`HousePlanAskService` in Infrastructure composes them with the house's mark, Whish number and WhatsApp contact (Tenancy;
trainee plan CX02a, sent since CX30 to every trainee who is not blocked), the trainee's
`CurrentFor` profile (Clients) and the staff notices (Notifications); every write takes the trainee's profile row lock
first, and a booking writes the enrollment, its receipt and the outcome in one transaction, never through the
two-step staff routes. The account closing erases the Whish details through the same DbContext. Max's places
(SUB-021, notes plan N9c5) are the Subscriptions module's rule (`MaxPlacesRule`) fed by the same service from the
house's setting and the commercial records; a Max booking takes a house-wide advisory lock after the trainee's row
lock. Whether the house coaches a trainee today (CLI-026, a Max plan granting) is `HouseTierReader`'s answer, one
tagged query for a whole Coach Today scope, and the Clients module sees only the resulting flag, or the tier mapped to
its own `TraineeTier`, on the trainee's own profile (CX02a) and on the staff's Clients row, client details and This
month (T15), named apart from Subscriptions' `HouseTier` so the
files composing both modules and the API document never meet two types of one name. `HouseTierNames`, beside
`HouseTier`, is the server's one source of the tiers' names a person reads (Free, Pro for `ProPlus`, Max) for the
sentences of Subscriptions and Infrastructure; Clients, Training and Tenancy cannot reference it and name only Free and
Max (trainee plan CX03a). A plan's notices
(SUB-012, SUB-020) are queued and withdrawn by one Infrastructure helper, `PlanNotices`, inside the caller's
transaction: the staff's commercial routes, the house's bookings and closings, and release all use it, and it decides
when a notice is queued whether it is said in TB Gym's words (`PlanVoice`, NOT-006).

The house's programs for trainees (TRN-034, notes plan N9c3) are the Training module's: its records (`HouseProgramListing`,
the staff's entry for a published program; `HouseProgramStart`, append-only, a trainee's start), its rule
(`HouseProgramRules`) and its routes (`/api/training/house-programs` and `.../templates/{templateId}/house-listing` for
the staff, `/api/training/me/house-programs` for the trainee). Start runs in `TrainingApplicationService` under the
trainee's profile row lock and makes the program through the same snapshot step as Assign program; the Pro+ pass and
the gate on a program's sessions read the commercial records through `HouseProgramPlans` in Infrastructure, so
Training references no other module; the equipment a program needs (trainee plan CX16a) is read there from the library's
`Exercises` and mapped by name to Training's own `HouseProgramEquipment`. Since the trainee plan's CX20a1 (SUB-022,
ADR 0046) `HouseProgramPlans.ShortestOnSaleAsync` also reads the shortest Pro option on sale there, once a request in
one tagged query, through Subscriptions' `HousePlanAskRule.IsAskable`, and Training's pure `HouseProgramRules.StartDays`
counts the days it leaves: the staff's `HouseProgramListingView` carries them with the option's id, plan name and label,
the trainee's `HouseProgramsView` the option and a `finished` program, and each `HouseProgramView` its `startDays`.
Since CX20a2 (TRN-040, ADR 0046) `HouseProgramPlans.Granting` is also composed into two reads' own SQL: Upcoming's first
page lists a program's workouts left open under a plan that stopped, finish-only (`DatedWorkoutView.finishOnly` and
`programName`, one query tagged `FinishOnlyTag`, in the house alone), and the shelf's `running` reads `planEnded` and
`openWorkoutSessionId` in one query tagged `RunningPlanTag` (with `planCancelled` from the stranded blocks); the
Training read's `ClientProgramView.planClosed` reuses the closed-program check. Since CX20a3 (TRN-041, TRN-042,
ADR 0046) the trainee stops a program at `/api/training/me/house-programs/started/{programId}/stop`, under Start's lock on
the profile row, and a listing holds the About trainees read (`training."HouseProgramListings"."About"`, kept by
`CK_HouseProgramListings_About`). Since CX20a5 (TRN-043) `/api/training/me/house-programs/{listingId}` reads one
program's page: the shelf's item and standing from the builders the shelf calls, week 1 in full from the page before a
session's own helper, Training's pure `HouseProgramLaterWeeks` 1.0 on the later weeks and Day A's try, in the same tagged
queries whatever the program holds. Since CX20a6 (TRN-044) Start places a block on the weekdays the trainee chose by
Training's pure `HouseProgramDays` 1.0, the days read from Clients by value and handed to the snapshot step in its terms
(Assign program hands none), and the shelf's one builder sends `firstWeekDays`, `followsOwnDays` and `daysNeeded` on
each `HouseProgramView`, from the profile and the version it already holds, at no query. Since CX20a6b (STR-024) the
client's reads (Today, Upcoming's workouts left open, a workout's page) send `ClientSetView.maxShare`, a set's share of its
block's max and that max, from one query tagged `ClientSetMaxShareTag` that joins the set's prescription to the working-max
snapshot it names for a block with a `HouseProgramStart` row, asked only in the house and only when a set shown is a share
of a max; the coach's workout read, which shares the loader, never asks it. A listing's facts and the shelf's one order
(trainee plan CX19a, `HouseProgramRules.OrderShelf`) are Training's too, as is `StarterMatch` 1.0 (TRN-037), a pure rule
with no route: Infrastructure composes it (CX13a's first run) from Training's listings and their latest versions and the
person's answers, mapped by name from their own module. A trainee's own max (STR-021) is the Strength module's route
(`/api/strength/me/maxes`), composed the same way; since CX20a4 (STR-022, STR-023) its siblings `/maxes/from-set` and
`/maxes/from-set/preview` open the coach's calculator to the trainee, and a trainee's max is written under an idempotency
key held on its own row (`strength."MaxHistory"."IdempotencyKey"`, `UX_StrengthMaxHistory_Key` unique per tenant where
set, `CK_StrengthMaxHistory_Key`), so a retry reads the first record. Since CX34a (TRN-058, ADR 0050) the set's write in
every space and Add set and Remove set of a workout of one's own take an optional key, spent in Training's own
`training."WorkoutSetCommands"` (`UX_WorkoutSetCommands_OneCommandPerKey` per tenant, append-only by trigger), read under
a row lock on the workout tagged `workout-set-key` that moves no version, in one transaction with the write. Since
CX34b1 every ✓ of the player sends one, through the phone's queue (TRN-059), and since CX34b3 Add set and Remove last
set do too, a set added drawn under a stand-in id until the add's `addedSetPerformanceId` names TB Gym's (TRN-060). Following TB Gym's starter (TRN-038, CX11a1) is Training's too: its record
(`StarterFollow`, `training."StarterFollows"`, beside the listings), its rule (`StarterFollowRule`) and its routes
(`/api/training/me/starter`, `.../{followId}/stop`), under the same row lock as Start. A follow names no enrollment and
no mesocycle, so `TrainingCoveragePolicy` never weighs it. Its table carries `tenancy.assert_house_row()` and a guard
trigger (`training.guard_starter_follow()`): an insert only live, for a self-directed profile, an offered listing marked
Start here of its program and a published version of that program; a live follow changes only its first day and its
end, an ended one nothing, and none is deleted. A coach's workout (CX11a2) is a `WorkoutExecution` of one's own that
names its house session, program and follow (`SourceTemplateSessionId`, `SourceTemplateId`, `StarterFollowId`, and an
exercise's `SourceTemplateExerciseId`, all composite keys), with `CK_WorkoutExecutions_HouseSource`, a guard at insert
(`training.guard_workout_house_source()`), the history triggers freezing the columns, and two partial unique indexes (a
follow's session once while running or finished; a try once a program). Its guide is `SessionGuide` v1, a pure
Training rule read live from the version in two tagged queries (`coach-workout-source`, `coach-workout-guide`); the
try's refusal names the tier through `HouseTierNames`, which Infrastructure reads. How a set is logged (CX36a2, TRN-055, ADR 0049) is the
library's `ExerciseLogging` mirrored into Training as `SetLogging` and mapped in Infrastructure, as a load unit is for
Strength; a workout's exercise snapshots it (`LoggedAs`) and a set holds its time (`ActualDurationSeconds`). A follow's days (CX11a3) are two
Training tables beside it, `training."StarterFollowPauses"` (a house week's first day) and `training."StarterFollowMoves"`
(a session of the follow's version and its new day), dates alone, one a week and one a session, each a composite key to
the follow, with `StarterDaysRule` and `tenancy.assert_house_row()`; `training.guard_starter_follow_day()` keeps a moved
session one of the follow's version, a row's week or session unchanged and everything frozen once the follow ends. Each
change moves the follow's version (`MutationSequence`). The starter's read is five tagged queries (`starter-follow`,
`starter-sessions`, `starter-workouts`, `starter-pauses`, `starter-moves`) however many sessions are done; the read of a
house session before it starts reuses the start's lookup, the pool's demos and words, last time and `SessionGuide`.
CX14a1 composes the starter's day in Infrastructure (`TrainingApplicationService.StarterDay.cs`): the follow's four
tagged fact reads, Clients' chosen weekdays by value and the listing's minutes feed `StarterWeek` 2.0 (TRN-039, pure, in
Training), which also gives CX11a3's move its two day checks. Today's `starter` adds `starter-day-follow` and
`starter-day-program`, and with a session due `starter-day-exercises`, `starter-day-names` and last time; a coach's client
asks nothing more.
CX14a2 composes the rest of the week there too (`TrainingApplicationService.WeekStanding.cs`), from Training's programs,
workouts and the same `StarterWeek` reading and Clients' days a week, and `WeekStanding` (pure, in Training) counts the
standing: the day read's `week` adds `day-week-finishes` (and for a program `week-planned-sessions` and `week-finished-sessions`, the
week read's own two, now shared and tagged), the week read's `standing` the follow and program reads, Upcoming's
`stillHere` `upcoming-still-here`, and a trainee's finish `finish-program-next` or, for an older follow, `finish-follow`.
Each new read is asked for a trainee of the house alone; a coach's client's three reads ask nothing more.
On the web (CX11b1) the starter's calls (read, follow with a key made once a tap, stop, a session's read) are the lazy
`features/training/starter-api.ts`, outside `ApiClient`, and a session's start is `OwnWorkoutApi.startFromHouseSession`;
each write waits for `CsrfService.refresh()`. The shelf reads the starter beside its programs when it shows Start here,
and the page before a session is the lazy `/training/house-sessions/:sessionId` (`features/training/house-session.*`).
The first download was 482.64 kB before and 482.64 kB after.
In the player (CX11b2) a coach's workout's guide is mapped from the server's view in `ownWorkoutAsPlayed`; its words
are the lazy `features/training/session-guide.models.ts`, shared with the page before a session. The first download was
482.64 kB before and 482.64 kB after; the player's lazy chunk went from 198.99 kB to 200.84 kB.
TB Gym's offers from the log (CX21a, TRN-047 to TRN-049, ADR 0047) are Training's too: two pure rules, `TraineeOffers`
1.0 (which offer stands) and `LiftStall` 1.0 (a stalled lift, over the marks `WorkoutRecordsReader` reads), and
`training."TraineeOfferAnswers"` beside the starter's tables, an append-only "Not interested" row (a kind, a subject, a
house day; `UX_TraineeOfferAnswers_OneADay`, `CK_TraineeOfferAnswers_Kind`, a composite key to the profile,
`tenancy.assert_house_row()` and `platform.reject_append_only_mutation()`). `TrainingApplicationService.Offers.cs`
composes the read (`/api/training/me/offers`) from the plan Infrastructure reads, the starter's day and the shelf, each
only when the rule can use it, in tagged queries; the write is `.../{kind}/{subjectId}/not-interested`. Neither reads
another module's tables, and neither raises a notice. The routines read adds one grouped, tagged query
(`WorkoutRecordsReader.ReadBestsAsync`) for each routine's best.
A program's end (CX22a, TRN-050 and TRN-051) is Training's pure rule `ProgramProgress` v1 over the marks
`WorkoutRecordsReader.ReadProgressAsync` reads for one run's finished workouts, in two tagged commands whatever the run's
length (`program-progress`, `program-progress-names`). `TrainingApplicationService.ProgramEnd.cs` composes the two reads
(`/api/training/me/programs/{programId}/end`, `/api/training/me/starter/{followId}/end`) and the finish's `programEnd`,
each only for an end, and the shelf's `lastRun` in two tagged queries; nothing reads another module's tables or writes.

Closing an account (CLI-027, notes plan N9e) is Identity's route, record (`identity."AccountClosures"`) and port
(`IAccountClosureService`), composed by `AccountClosureService` in Infrastructure, because it reaches every module that
holds the person. It is the one operation that writes in several workspaces at once, and it does so in one database
transaction: a request's workspace never changes, so each space gets a scope of its own set to it, whose context joins
the account scope's connection and transaction (`SetDbConnection`, `UseTransactionAsync`) and keeps that space's query
filter and write guard; a waiting sign-up's row lock and then the account's are taken first (the confirmation's order),
and deferred constraint triggers refuse anything new for a closed account at commit (`identity.refuse_closed_account`), and the ending itself is `ClientProfileApplicationService`'s
leave, run inside that transaction.

Cookie authentication assumes the SPA and API are served under one public origin. The
Angular development proxy and production Nginx configuration preserve that model.

Private media follows the same-origin model without requiring Angular headers on native
subresource requests. An authorized API call sets a short-lived HTTP-only cookie scoped to
one asset content path. Its protected payload binds tenant, user, and asset. The content
endpoint requires the normal auth cookie, restores only that bound tenant context, rechecks
membership, current feature access, and assignment history, then streams server-controlled
content with range support. A previously issued grant therefore does not survive revoked
entitlement.

A subordinate rendition, such as a progress-photo thumbnail, is served beneath that same asset
content path and is covered by that same cookie, so it needs no grant, route pattern, or policy of
its own. The variant is selected only after the grant has been unprotected and the parent asset has
been authorized, inside the same method, so a rendition can never be reached by a caller who could
not already reach the original.

Active membership of the asset's tenant is the first thing every media authorization decision
establishes, for the subject of a progress photo as much as for a coach. Authentication plus an
unexpired grant is not sufficient: a grant may be configured for as long as four hours, so a check
that trusted user identity alone let a removed or deactivated member keep reading that workspace's
images until the cookie expired. Rechecking on every original and every thumbnail request is what
makes removal take effect immediately rather than eventually.

A screen that shows many protected thumbnails needs one grant per asset before the browser can
fetch any of them, and asking per tile is one request per asset. `POST /api/media/access` is the
bounded alternative: it accepts at most 32 asset ids, authorizes each through exactly the decision
the single-asset route makes, and sets one path-scoped cookie per granted asset. It is a transport
convenience and nothing more — no grant's scope is widened, no URL becomes public, and an asset the
caller may not read is absent from the result rather than reported.

The grant carries its absolute expiry inside the protected payload and the content endpoint
compares that expiry against `IClock`, so expiry is deterministic and testable rather than
dependent on a provider-internal wall clock. `Media:AccessLifetimeSeconds` is configurable
between 60 seconds and 4 hours and defaults to 1800. The default is sized for one realistic
viewing session because each seek in a paused video issues a fresh Range request carrying the
same grant; a shorter lifetime interrupts playback without adding protection, since the
content endpoint reauthorizes membership and entitlement on every request and therefore
revokes access immediately regardless of the remaining lifetime. A looping demo (MED-018, notes plan
N9b4) can outlive one grant, since a workout often lasts longer: when its bytes are refused it asks
a fresh grant once and loads again, so the lifetime stays as it is.

A YouTube or Vimeo link holds no bytes and needs no grant to be shown: since critique B9 the coach's media
list (`GET /api/media`) carries its `watchUrl`, built from the stored id on the provider's own host as the
grant's is (MED-016), its `externalTitle` and its `externalShape`. Title and shape are the one outside call
Media makes: Infrastructure's `OEmbedVideoTitles`, a typed `HttpClient` behind the module's `IExternalVideoTitles`
port, asks the provider's public oEmbed endpoint once, on the server, while the link is added (a 4-second timeout,
at most 64 KB read, only `title`, cleaned by `ExternalVideoTitle`, and `width`/`height`, read as upright or wide,
kept; YouTube's asked with the `/shorts/{id}` address, the only one that gives a Short's upright size, UI plan
R8.1b), never while a page reads; any failure adds the link without them, and adding the same link again fills
what is missing, never what it has (MED-015). The operator's one-time `video-titles` command
(`VideoTitlesCommand`, critique B17) goes through the same port for every link missing a title or a shape, one at
a time, each saved on its own inside its workspace. A link's grant also names its player
(`https://www.youtube-nocookie.com/embed/{id}`, `https://player.vimeo.com/video/{id}`), which the web's
`external-video.ts` accepts in exactly those shapes and `video-player.ts` loads in a frame only after the
person's press (UI plan R8.1a, MED-016), drawn 9:16 when the grant's `externalShape` says upright (R8.1b);
nothing from the provider loads before it.

The operator's `house-library` command (`HouseLibraryCommand`, notes plan N9b6, LIB-007) loads a library of clips or
links into the house's exercise library alone: the house is named by its slug or id and checked by its mark, a sheet in
the ExerciseLibrary module's own form (`ExerciseSheet`, a CSV read without a package) is read line by line, and each
line runs in fresh scopes as the house's Coach, the way the demo generator's requests run (`DemoRequests`), writing only
through `IExerciseLibraryApplicationService` and `IMediaApplicationService`, so the library's rules and the upload's
checks, scan and locked allowance apply; it reads the exercise of the line's name and its demos' hashes, titles and file
names from `GymDbContext` itself. A clip is matched by its SHA-256 against the exercise's demos (`MediaAsset.Sha256`) and
replaced only when the loader uploaded it (its title ends "(library clip)"), a dry run checks what it can without
writing, and the allowance's measure is read once through `MediaApplicationService.StoredBytesAsync`. Since the trainee
fix plan's CX10a a line may name a YouTube or Vimeo link: the sheet keeps it as text, since the ExerciseLibrary module
cannot reach Media's types; the Media module's pure `ExternalVideoLink` reads it as the web's `parseVideoLink` does, and
the loader adds it through `RegisterExternalAsync`, matching it by provider and id and replacing only its own (titled
"(library link)"). A sheet whose lines name no clip skips the storage check.

## 7. Persistence

PostgreSQL 18 is the target database, accessed through EF Core 10 and Npgsql. Functional
modules own PostgreSQL schemas such as `identity`, `tenancy`, and `clients`; these are not
schemas per customer. EF migrations live in Infrastructure and the migration history uses
the `platform` schema.

Persistence conventions:

- UUIDv7 identifiers are generated in the application.
- Instants use `DateTimeOffset` in UTC. Calendar values use `DateOnly` plus an explicit
  tenant time zone where conversion is required.
- Service periods use half-open intervals `[start, endExclusive)` so adjacent periods do
  not overlap.
- Auditable rows carry created/updated time and actor identifiers.
- PostgreSQL `xmin` is the initial optimistic concurrency token for mutable aggregates.
- Money uses an exact decimal amount plus ISO currency. Offers and enrollment commercial
  snapshots preserve immutable price/currency; payments are append-only ledger operations.
- Workspace defaults use an IANA time zone, culture, configurable week start, and ISO
  currency. Initial Lebanon defaults are `Asia/Beirut`, `en-LB`, Monday, and `USD`; none are
  global business constants.
- Database check, unique, foreign-key, and exclusion constraints duplicate critical domain
  guards where possible.

The subscription module stores one `EnrollmentEntitlement` coverage row per included
feature. A partial GiST exclusion constraint over tenant, client, feature, and a PostgreSQL
date range rejects conflicting coverage under concurrent requests. It does not globally
reject simultaneous products: training and nutrition can coexist when their entitlement
sets do not conflict. An explicit offer-level concurrency rule removes a coverage row from
the exclusion predicate. PostgreSQL
[exclusion constraints](https://www.postgresql.org/docs/18/ddl-constraints.html) protect the
cross-row invariant after application pre-validation.

Database triggers complement the domain model by rejecting updates/deletes to payment,
relationship-event, offer-entitlement, intake-change and consent ledgers. Separate triggers protect offer
terms and enrollment price/date snapshots while still allowing lifecycle status changes, and keep
coverage rows from being deleted or re-dated, allowing only the overlap release a cancellation makes
(audit A7, SEC-5, SEC-6). A plan's name is guarded the same way: a trigger with a per-name advisory
lock refuses a new, renamed or restored plan for sale that takes another's name, and leaves older
duplicates alone (BILL-7).

Phase 3 extends database defense in depth to immutable template-version content, append-only
strength max and working-max history (one first max per lift and one successor per max, plus an
append-only record of each update; a max estimated from a logged set references that completed set
and keeps its numbers, STR-012, and each keep of a max over a suggestion is append-only too, STR-013,
though neither kind has been written since notes plan N10b removed suggested maxes (7 Nov 2026), the
rows stored before keeping their guards; a max carried into a new program names the earlier max
through a key that includes the client, STR-014, and a recorded estimate from a set they did keeps its
set while the training max set from it names it through a key holding the client, lift, unit and
value, with its share checked, STR-017),
append-only workout notes/progression applications,
started/completed prescription snapshots, and completed actual performance. A second GiST
exclusion constraint rejects overlapping primary mesocycles per tenant/client/date range,
while `pg_trgm` indexes support tenant-local exercise and tag search.

Local Docker startup may apply migrations because there is one API instance. Production
migrations run as a separate deployment step, not concurrently in every API replica.
Schema rollback means restoring a tested backup or deploying a forward repair migration;
destructive down migrations are not a production strategy.

The current audit fields are operational metadata, not a complete legal audit log. Payment,
block, prescription, and sensitive profile changes will need immutable domain audit events.

## 8. Angular application

The Angular 22 application is standalone and feature-oriented:

- root providers and interceptors live under `core`;
- feature routes are lazy loaded;
- Signals own local UI/session state;
- relative API URLs retain a same-origin security model;
- Angular's built-in XSRF integration is used;
- forms display server validation but never replace it;
- a control whose value feeds a `computed` must itself be a signal, because a computed reading a
  plain field never re-evaluates and silently disables whatever depends on it;
- currency inputs accept either case and are normalised on send, matching the server's ISO code;
- feature code does not calculate authoritative fitness or billing state.
- English source text is marked for Angular extraction and layouts use logical CSS properties
  so a later Arabic locale can provide RTL presentation without component rewrites.

**Vite override (2026-10-23).** `package.json` lifts Vite to 8.3.5 through `overrides`. Vite only builds
and serves the app on developer and CI machines and never ships to users, but `@angular/build` 22.2.4
still asks for 8.3.0, which `npm audit --audit-level=high` flags through its launch-editor dependency.
Drop the override once `@angular/build` asks for 8.3.3 or later.

**Ratified convention — inline field validation.** A _derived_ validation reason is one the form
works out for itself from what has been entered: "choose a due date", "this question has to be
answered". It is distinct from a _server_ error, which reports what the backend actually said. The
two are displayed differently because they are different events.

A derived field- or question-level reason appears once that field has been left, or once a submit
has been attempted, whichever comes first. Once shown it stays and updates live. It renders as
plain text — never `role="alert"`. It is linked to its control with `aria-describedby`, and the
control carries `aria-invalid="true"` for exactly as long as the reason is showing.

Each form has one `role="alert"` summary region, present in the DOM from first render so the live
region is registered before anything lands in it, `tabindex="-1"` so it can take focus without
entering the tab order, and populated only when a submit is refused, naming everything outstanding
at once. A refused submit moves focus to it, so the refusal is where the user already is.

The kit's `<app-form-summary>` (`ui/form-summary.ts`) is that region (audit A12b, WEA-9). Empty, it is
visually hidden but stays in the accessibility tree, never `display: none`; its `focus()` takes focus
once the words are drawn and scrolls it into view. Each form in a sheet or dialog in
clients, nutrition, training, progress and intake, the intake steps and Notification settings has one:
the server's words first, else the form's own pointer ("Check the fields marked above."). A submit the
form refuses itself moves focus to the first box marked wrong, whose reason is read with it, and to the
summary only when no box is (nothing entered yet); a server refusal always moves focus to the summary.
`SheetForm` and `EntrySheet` do this for their sheets. Load failures and side actions inside a sheet
(a list that could not be read, a photo that cannot be used, a preview's verdict) keep their own lines.
Plans you sell's sheet and the chat composer have it since audit A15b, Name and region and the recipe
editor's cooking sheet since A16b; the invitation, platform, team and account forms, and a message's edit
and removal and the saved replies, adopt it when next changed.

**Submit controls are not disabled by invalidity.** They are disabled only while a request is in
flight. Phase 6A-5 shipped the opposite and Phase 6A-6 measured it in Chrome 150: with the form's
default button disabled, pressing Enter in a field fires no `submit` event, a real mouse click on
the button fires no `click` event, and the button cannot take focus at all — so it can neither be
acted on nor announce why it is refusing, and the summary it pointed at was unreachable. The
6A-5 tests passed only because they dispatched a `submit` event directly, which no user can do.
An invalid form now lets the attempt happen and refuses it out loud: nothing reaches the API, the
summary fills, and focus moves there.

`role="alert"` is an assertive live region, so it is reserved for the two cases where something has
just happened: a server error, and a refused submit. Using it for text that is already present when
it renders is an anti-pattern — announcement is inconsistent across assistive technologies, and the
region re-fires on every keystroke as the reason is re-evaluated. That is what the four in-scope
sites did before this chunk.

Touched state is tracked by `core/forms/form-attempt.ts`, one `FormAttempt` per form, keyed by field
name. `shows(field, messages)` is the single expression the text, `aria-invalid`, and
`aria-describedby` all read, so they cannot drift apart. Reasons with no control of their own — how
many questions a draft has, which client is selected — are keyed form-level and only a submit
attempt reveals them, because there is nothing for the user to leave.

Derived reasons never write into the `error` signal. That channel carries what the server said, and
a reason the form worked out for itself has never been near the server.

Phase 6A-5 applied this to the four sites that rendered derived reasons on a pristine form, all in
`features/checkins/` and spread across three templates. The remaining 8 `ngModel` templates (11
carry `ngModel`, 3 are the ones converted here) and all 12 reactive-forms templates have **not**
been retrofitted, and that is deliberate: they render server errors only, so they have no
derived-reason lists to mistime and are not currently wrong today. They adopt this convention when
they next gain derived validation or are otherwise changed.

Three sites were examined and excluded, because each reports an action that has already happened
rather than a standing property of the form: `today-nutrition` sets a per-meal error only inside
`save(slot)`; `client-intake-form` (replaced in R5.3b by steps and sheets that use `FormAttempt`) sets
`localError` only inside `save()`/`complete()`, which is already this convention's summary-region
shape on a reactive form; and `client-training` renders a
server-computed coverage verdict that only exists once a progression preview has been requested.

The `client-training` exclusion was re-examined in 6A-6 and confirmed: a coverage verdict is the
server's answer to a preview the user just asked for, so an assertive region is right for it, and
it carries no derived per-field reasons. But its **Apply reviewed preview** button is disabled by
exactly the condition that renders the verdict, which is the same defect 6A-6 fixed in check-ins —
a control that cannot be pressed, reached, or focused while the thing explaining it sits next to
it. That is recorded as known and left, because it is Phase 3 training code and deciding what
`applyProgression` should do outside coverage is a domain question, not a display one.

Phase 1 transport contracts are generated from the running API's OpenAPI document with
`npm run api:generate` and checked in for deterministic Angular builds. The API client maps
generated DTOs into stable Angular view models; generated files are never edited manually
and remain separate from backend domain entities.

Phase 2 adds lazy-loaded product management and a focused commercial section on the client
view. Coaches create products/offers, assign service, record payment, renew, manage lifecycle,
and see backend access explanations without exposing raw database concepts.

Phase 3 adds lazy coach routes for the exercise library and program builder, a client-training
section on each coach client view, and a separate focused client `Today` route. The mutable
Angular builder draft exists only for editing ergonomics; saving creates a backend-owned
immutable template version. Assignment, calculated loads, unlock state, substitutions,
completion, and history always come back from the API.

Workout entry uses a separate local draft map keyed by set-performance ID. Saving one set
reconciles only that set and the authoritative execution version; other dirty drafts survive
success, failure, stale responses, and normal read-model refreshes. Writes for one workout
are serialized to preserve optimistic-concurrency order and duplicate taps are suppressed.

The `Today` read model first selects only sessions whose `ScheduledDate` equals the tenant's
current date, then loads the selected prescription/execution IDs with no-tracking split
queries. It does not materialize historical mesocycles before filtering. A PostgreSQL
integration interceptor measures 21 SQL commands for the complete authenticated request
(including authentication, tenant policy, and commercial access) and enforces a ceiling of
24; the schedule SQL must contain client and date predicates.

Closed-beta Slice 1 adds two bounded Training read surfaces beside that dated `Today` model:
the caller's upcoming/resumable work and a coach's client workout detail. The former distinguishes
no assignment, unshared programming, rest/next-session and unfinished-workout states; it looks no
more than 90 days ahead and pages at five unfinished workouts. The latter returns prescriptions,
actuals, captured swaps and bounded append-only notes, with 50 notes per page. Both reads apply the
existing tenant, role, publication/calendar and server-side feature-access decisions before data is
returned. The Angular runner maps generated DTOs into owned view models, keeps local drafts keyed by
set-performance ID, serializes same-workout set writes, and drops stale load/write/media replies on
a tenant-context generation change. This is read/UI composition only: no training write contract,
schema or invariant changes.

Step 3B (2026-09-25) adds `todayCoverage` to the upcoming read (TRN-018): two bounded metadata
queries (at most eight open blocks, then the published week numbers of the ones covering today)
feed the pure `TodayCoveragePolicy`, only when a client has an open block. The client shell has no
top bar: bottom tabs after `<main>`, hidden per feature only for `NoEntitlement` from
`GET /api/client-access/me` (`ClientAccessStore`, presentation only), and workspace switching and
sign-out on `/me` through the same `SessionActions` the coach shell uses. The empty paths open the
reader's own page (trainee fix plan CX03b): `/training`, `/nutrition` and `/checkins` are async redirect
functions in their lazy route files, after `auth.initialize()`, to a client's Training, Meals or Check-ins
and the staff's Programs, Meal plans or Check-ins to review; `/training/programs` sends a self-directed
trainee of the house to TB Gym's programs and any other client to Training. The redirects run before the sign-in
guard, so `core/auth/own-page.ts` sends a visitor signed out to sign-in with the bare address to come back to.
Since UI plan R7.1b the tabs are
a floating dock: the host stays the sticky last row of the page's column, the night dock inset inside it.
Since trainee fix plan CX09 the host is the dock's ground: it paints the page's tone (`--tb-bg`) from the
round plate's top (the dock's top where the plate is flat) to the window's foot, across the window, and takes
the taps there, so no control shows or answers beside the dock; the client's stand-in and failed frames
paint the same ground, and the coach's phone dock keeps its see-through host. Its places wait for the plan's
and the profile's answers, a failed read counting as one, or 1.5 s (a failed plan read shows every place; a
failed or late profile shows no Programs), and five places draw the plate flat; unread is a dot whose count is in
words. Since trainee fix plan CX16b a trainee of the house whom Max does not coach (Free, Pro) has a Programs
place after Training, leading to TB Gym's programs (`/training/house-programs`), decided by the profile the
dock reads once (`ClientSelfStore.read()`), never by the plan; Training no longer links there. Since CX17b1 every
trainee of the house, Max too, has Food (`/food`, the lazy `features/food/` section) in Nutrition's place, by the same
profile: each place names the voices it shows to (`visibleClientTabs(notInPlan, voice)`), and a coach's client or a
profile not known keeps Nutrition by the plan. Since R7.1c its Messages place shows the coach (initials over
the first name) where Messaging is open and `GET /api/client-profile/me/coach` names one; that read is one
shared `ClientCoachStore` (core/client-self) for the dock and the six pages that name the coach, kept per
space and session, read again after a minute away or on Try again, and never asked by the dock for a trainee
who trains on their own. Since R7.2a the client's day is kept in one place, `ClientDayStore`
(core/client-day, with the card's own decision `trainingCard` moved beside it), per space and session and
never on the device: on Today the page hands it what its card draws and it reads nothing; elsewhere, once
the dock asks, it reads the day and upcoming reads itself, again after the player, a write that changes the
day (the player, a start or removal elsewhere, a program started) or by Today's quiet rules, and its
"today" is always the server's `localDate`. Since R7.2b Today is the plate in the dock's middle
(`shell/today-plate.ts`, in the dock's lazy file, a picture with inputs and no reads), drawn from that
store: on Today START or CONTINUE opens the workout's address, every other look and every page leads to
Today; it is round with its rise in the host's published height where the dock is 20rem wide inside and the
window taller than 32rem, flat in the dock's row elsewhere. The dock tells the store whether Today is the
page once a navigation has ended, so a cold start off Today adds the day's two reads and a move between
places adds none. Today hands its day over only in the frame its card is drawn. Since R7.2c the plate is
Today's one button: the card's filled link is gone (Open workout, Continue workout, Carry on) and the
workout's name is the card's link, stretched over it. Since the trainee fix plan's CX14b1 the card's kinds include TB
Gym's starter (`starter-due`, `starter-done`, `starter-rest`, from CX14a's `starter` on the day read), decided in
`trainingCard` so the dock decides as Today does; on Today the starter's START opens the session's page before it starts
(`/training/house-sessions/{id}`), which the reveal takes too, and Today reads `HouseCoachStore` (lazy) only on a day
that shows one of {Coach}'s lines. Since CX14b2 a trainee's week, when the week read carries CX14a's standing, is the
`WeekBar` (`ui/week-bar.ts`, with its own stylesheet and `WeekBarMemory`) in a `@defer (on immediate)` block above the
card in place of the strip: the block sits outside the drawn-together gate, hidden until the core draws, so its file
loads as the week answers and the core waits for the bar rather than the whole patience. The bar's options menu and
the card's "Move it to" send through `StarterApi`, loaded by a dynamic import only when one is sent; a coach's client
keeps the strip and loads none of it. Since CX14c the store also keeps the day's facts from CX14a's `week` on the day
read (`dayFactsOf`: upcoming's next session's day, the week done today, a workout finished earlier this week, and the
day's mark from a workout finished today), handed over with Today's card and taken from its own read off Today, so the
plate can name the next session's weekday and draw the week's full ring, and a reload off Today keeps the tick; a
coach's client's day read carries no `week`, so nothing changes for them, and a cold start off Today still adds only
the day's two reads. Since CX18, for a dock holding Food's place, a rest day after a workout earlier this house week is
the dinner face (`dinnerDay` in `shell/today-plate.ts`), whose tap on Today opens `/food` (a look
elsewhere still leads to Today); the dock holds a dinner day bare until its places are drawn and keeps a face drawn
while a write in the space has the day read again, and the store remembers in memory which day's face has turned over
in this app load (`firstFace`, `faceDrawn`). Today's reveal (`features/dashboard/open-moment.ts`)
listens on the document while Today is on screen, so START and CONTINUE grow the day's card (marked
`data-day-card`), or the plate's own box when no part of the card is in the window, into the player; the
dock holds no reveal code. The plate's moves (the press, a new look fading in, and after the player the
tick drawn with one turn or the arc grown from the last count drawn) are its own stylesheet behind
`tb-motion-off = R7.2`; a dock drawn as the player closes keeps the plate bare until the store's next answer,
and the store keeps, in memory only, the player's word that a workout finished and the last count drawn. Since R7.3
the rest between sets outlives the player: `RestClock` (`features/training/rest-clock.ts`, provided in root
but imported only by the player and its card, so it loads with the player's chunk) holds the end time, the
end's buzz, tone and "Rest is over", a wake lock while no card is on screen, and stops on Finish, Discard,
Skip, a space switch, a sign-out or an ended session. It tells `ClientDayStore` the end time, the length,
the workout and the exercise (`rest`, in memory only); the dock counts down from it on a tick of its own,
draws the plate's resting look (a plain link to the player on the exercise left on) and says "Rest is over"
in a hidden line of its own, so neither the dock nor the store imports the clock. Since CX05b2 `WorkoutMemory`
(`features/training/workout-memory.ts`, root, imported only by the player) keeps sets typed and not logged and the
note's words when the router takes the player away, in memory only, keyed by space and session as
`ClientDayStore.follow()` and forgotten on its `TenantAsyncScope`'s reset; the player takes them back on the first read
that shows the workout running. Today reads training,
nutrition, check-ins and the latest conversation independently, each with its own retry and tenant
scope. No schema, write contract or invariant changed.

R2.1 adds a bounded, tenant-local client training week read and an own-coach name read for Today.
Both use the current client profile and server-side access rules. The user's light/dark/system mode
is stored on the Identity account and applied after session load; it is independent of the tenant
brand and can be changed from the personal Appearance screen.

Critique B10a adds one client read beside `GET /api/client-access/me`: `GET /api/client-plan/me`, the
client's own plans through the current profile (SUB-017), for the My plan page. It carries no money. No
schema, write contract or invariant changed.

Critique B10b adds session packs to the Subscriptions module (ADR 0038): `CoachingFeature.Sessions`, a plan's
`Kind`, a count on the price option and its enrollment, and the append-only `subscriptions."SessionLedgerEntries"`,
written by `POST /api/commercial/clients/{clientProfileId}/sessions` and `.../sessions/{entryId}/void` and read as
`ClientEnrollmentView.Sessions`. Every other reader of a plan keeps reading features. Infrastructure's
`CommercialApplicationService.Sessions.cs` holds the commands; `SessionPackRules` and `SessionLedger` are pure rules
in the module (SES-001 to SES-006). The receipt taken with a session goes through the same `ApplyReceiptAsync` as
Record payment.

Critique B10c adds no table, route or migration. `GET /api/client-plan/me` carries each pack's `OwnSessionsView` and the
coach's name, and Today's row reads it only while the access answer says a pack is not over (SES-007). The Clients
row and Needs you read the balance as a sum on the plan-ends read Today and the list already make, so it costs no query,
and `CoachAttention` moves to v5 for `SessionsRunningOut` (SES-008). This month's count is one tagged query on the
ledger's coach-and-day index. A pack's notices keep the plan's kinds: the dispatcher picks the words from the enrollment
it already re-reads, through `NotificationTemplateCatalog.TryResolveForEnrollment` (SES-009), so nothing already
scheduled needs rewriting.

Critique B14 adds no table, route or migration. `RenewalEligibility` gains the plan a client may ask about before
its end, and `EndingSoonDay`, the one rule for that day and the ending-soon notice's. `GET /api/client-renewal/me`
names that plan and its last day, and `GET /api/client-plan/me` carries the same answer, read by
`IClientRenewalService`, so My plan puts Ask to renew on the plan it is about and lists one that is over (SUB-017). The
web's `RenewalAsk` is the one button and answer on Today and My plan. The plan notices open `/plan`, by kind, on the web.

Critique B12 adds who recorded a session beside who held it: a nullable `RecordedByUserId` on the ledger, with its
tenant-composite foreign key to the membership and a check, while `CoachUserId` stays the person a session counts for,
so every reader and the coach-and-day index stand as they were and a row from before B12 needs no backfill. The route
takes an optional `HeldByUserId`, the owner's alone, and `guard_session_entry` refuses a new session that does not keep
who recorded it or names anyone but active staff (ADR 0038). `MonthNumbersPolicy` moves to v2 for what it now says.

R2.5b adds two client reads for the Training tab (`/training/program`), with no schema or write
change. `GET /api/training/me/program` describes one block: the one covering today, else the next,
else the last finished (at most eight open blocks are read, as for coverage). It sends every week's
number, start and sharing, but sessions only for weeks the calendar policy shows (TRN-006), each
with its `ClientSessionStatePolicy` state (TRN-020). `GET /api/training/me/history` pages finished
workouts ten at a time, newest first. Its records come from the same rule and reader as the finish summary
(`StrengthRecords` v2 and `WorkoutRecordsReader` since T12a, ADR 0043), compared with the client's workouts finished
before each one started. Since the trainee fix plan's CX42a each row also names the lines its workout started
(`startingLines`), from those same grouped reads, so the page asks no more of the database. Since CX37a,
`GET /api/training/me/exercises/{exerciseId}/history` turns the coach's lift history (STR-016) to a trainee of TB Gym's
own space, sharing its query, with the lift's records and `SetStrength` v1's estimate where D10 lets it show (STR-028);
CX37b reads it as a lift's page, `/progress/lifts/{id}`.

Audit A9 adds fields and no schema: both program reads give each started session its start day in the
block's time zone and whether that was late (`StartedOn`, `IsLate`, TRN-020 v2), from the workout's
`StartedAtUtc`; the conversation list gives each row the other participant's newest message still
present (`LatestFromCounterpart`, one correlated query beside the existing previews, MSG-022); and a
weigh-in's history walks back through the voids that name it as their replacement (at most 20 hops,
PRG-011). The client's Today reads its coach card again on `MessagingRealtimeService.listRefreshRequests`,
the same coalesced signal the unread badge follows, so no new channel or poll is added.

The trainee fix plan's T8 stores that start day: `training."WorkoutExecutions"."StartedOn"` (`WorkoutDay` v1,
TRN-035), set by the domain from the one start instant and the program's zone (the house's for a workout of one's
own), indexed by tenant, client and day, kept by `protect_workout_execution()`, and backfilled by its migration with
the trigger stepped aside. History, records, the coach's lift history, last time (one query now, the house's own
fork gone) and the week's `trained` read it; the planned day stays the session's for the week, Progress, Coach Today
and the timeline. Workout notes are counted per author role under a `FOR UPDATE` lock on the workout row (30 each),
and the client's reads take each workout's newest 60 in one correlated query.

T9a (ADR 0042) adds a third workout status, `Discarded`, with `RemovedAtUtc` and `RemovedByUserId` on the row:
`protect_workout_execution()` lets only a running workout of one's own take it and then freezes the row, the exercise
and set guards freeze on any status but `InProgress`, `protect_workout_note()` refuses a note on a removed workout
(the note's lock reads the row again too), and two checks keep the status's values and the removal columns. Every
other client write reaches a removed workout through `ClientExecutionRefusalAsync` and answers 404; a discard
asked again answers 204. The client's read of one
workout (`GetMyWorkoutAsync`) reuses the player's reads (`ReadWorkoutDetailsAsync`, `ReadOwnWorkoutAsync`, now
paging its notes) and the finish summary, and works out its actions from the house, the status and the program's plan.

T9b (ADR 0042) adds a fourth status, `Voided`, for a finished workout of one's own the client removed: the same two
removal columns, `CompletedAtUtc` kept, the checks widened to say so. `protect_workout_execution()` lets a finished
workout of one's own change only its status to `Voided`, the removal columns, `MutationSequence` (which must move) and
its update stamps, by comparing the new row with the old one carrying just those; a program's finished workout still
takes no change. `protect_workout_set()` lets a ticked set of a finished workout of one's own change only its four
actual values and update stamps the same way, and keep reps or a weight. An `AFTER UPDATE` trigger on those four
columns, `record_workout_set_correction()`, writes the old values, who (the set's `UpdatedByUserId`) and when (its
`UpdatedAtUtc`) into the append-only, tenant-filtered `training."WorkoutSetCorrections"`, which the application never
writes. The correction route bumps the root's sequence, so the workout's version moves with the set and two
corrections or a correction and a remove from the same read leave one. Every read already asks for `Completed` or the
removal columns, so none changed; records and last time are worked out on read, so a correction reaches them at once.
T9c puts both on screen: the player's discard, and `/training/workouts/:workoutId` (`PastWorkoutPage`, a
`GuardedSheets` host over T9a's read) for remove and correct; the four calls live in `OwnWorkoutApi`, out of the
first download, and the menus follow the read's `actions`, which the server alone decides.

T10a (TRN-036) adds routines to the Training module: `WorkoutRoutine` with its `WorkoutRoutineExercise` places, two
tenant-owned tables (a client's names unique on a normalized column, positions 1 to 40, sets 1 to 20, the library's
exercise by a composite key), written and read in `TrainingApplicationService.Routines.cs` behind the house trainee's
check, the house's `RoutinesOnFree` setting read from Tenancy (`HouseReader`) and `HouseTierReader.HeldToFreeAsync`,
which shares Progress's paid-plan read. A save counts and inserts under a per-trainee advisory lock
(`/* workout-routines */`); a rename or replacement moves the routine's `MutationSequence`, so its `xmin` version moves
with its places, and a delete is a real one, its places going by cascade. A workout of one's own gains `OwnName` and
`SourceRoutineId` (no foreign key, since a routine is deleted outright): `protect_workout_execution()` freezes the
routine's id from the start and lets the name change only in the update that sets a workout of one's own to
`Completed`; a finished row was already compared whole. The reads that name a workout use `DisplayName`, or
`OwnName ?? SessionNameSnapshot` in a projection. Server only: T10b regenerates the web client and puts it on screen.

T11a (LIB-008) adds a trainee's own exercises to the ExerciseLibrary module's table, not a table of their own, so a
workout's and a routine's keys and every read that keys on an exercise's id work unchanged: `Exercise.OwnerClientProfileId`
(a composite key to the client's profile, `Restrict`), `CK_Exercises_OwnExercise` (a name of 2 to 80 and a type alone),
`UX_Exercises_OneOwnNamePerClient` (filtered to the owner's rows still kept) and the library's name index filtered to
the library's rows. The `LibraryOnly` filter keeps every existing read the library's; `HousePool.LibraryAndOwnOf` and
`PickableForAsync` are the only ways Training reaches an owner's rows (adding to a workout of one's own, a routine's
steps and starts, the routines read, the records' names). An add counts and inserts under a per-trainee advisory lock
(`/* own-exercises */`). Remove archives one that a workout or a routine names (a workout's exercise rows carry no key
to the table), else deletes it, under the same lock taken whole, which adding one of them to a workout holds shared, so
a removal never deletes one a workout is taking at that moment. Server only: T11b regenerates the web client and puts it on screen.

R2.5c adds one column and one endpoint: `identity."Users"."PreferredWeightUnit"` (`Kilogram` or
`Pound`, default `Kilogram`, a database check) and `PUT /api/auth/me/weight-unit`, beside the personal
light/dark mode and answering with the same account shape (CLI-017). `AuthStore` saves personal
settings one at a time, because the account's concurrency stamp refuses two at once, and the Progress
dashboard asks the server for the client's own numbers in that unit (`displayUnit`); no stored value
changes. The trainee fix plan's T4a adds `identity."Users"."WeightUnitChosenAtUtc"`, stamped once by that endpoint
and backfilled for accounts on pounds, and the account shape's `weightUnitChosen`, so a client can tell a chosen unit
from the default; and `CK_WorkoutSetPerformances_ActualLoadHasUnit`, so the database refuses a logged load with no
unit as the domain does (TRN-016). CX42a adds `identity."Users"."HidesWeightLine"` (false for every account; the
migration's way back stops while any account holds it) and `PUT /api/auth/me/weight-line`, answering with the same
account shape (`hidesWeightLine`, PRG-016). The installable app is static files plus one service: `public/manifest.webmanifest`, the
icons, a launch screen in `index.html`, and `InstallPrompt`, created at start-up to keep Chrome's
one-time install event. There is no service worker, so nothing is cached offline but the sets waiting to be sent,
kept under the phone rule until TB Gym has them (TRN-059). nginx's default
type table has no `.webmanifest`, so `nginx.conf` names the manifest's type itself; the built app
behind that image and its existing CSP reports no installability errors in Chromium.

R3.1 adds the coach's two overview reads, with no schema change: `GET /api/coach-today` (attention
queue, activity feed, this week's sessions, counts) and `GET /api/clients/overview` (one row per
client with status, plan end, last activity and the last seven days). The Clients module owns their
shape and `CoachAttentionPolicy` (CLI-018), Training owns `TrainingAttentionPolicy` (TRN-021), and
`CoachOverviewReader` in Infrastructure composes them like the progress dashboard (ADR 0013): each
read is one set-based query over every client in scope, about 22 commands for a whole Coach Today.
To decide every client's access at once, `ICoachingFeatureAccessService` gained `EvaluateManyAsync`;
`EvaluateAllAsync` and `EvaluateAsync` are now a batch of one, so all features share one decision path.
Critique B18 added `EvaluateOnDayAsync`, the same path read against a day still to come, so a program
shown early (TRN-023) asks the rule that will open it on its first day rather than a second payment check.
Since audit A13c (BEB-2) the feed's records, and the client page's last workout, read the history once,
grouped by the database: each client's heaviest load per lift, rep count and unit (a set with no weight one row
for each rep count) among the workouts finished before the earliest shown workout began, the shown ones left out by
id.
Beside it come the shown workouts' own sets and the same bests, workout by workout, of the workouts finished
between the earliest and the latest shown start (the feed's own week, longer only while a shown workout had been
started weeks before it finished), so each workout is still compared with exactly the workouts finished before it
began, itself left out, whatever a clock stamped; a single workout needs one grouped read. The rows read grow with
the feed, never with a client's history, and there is no date floor (records are all-time, ADR 0043). On a copy
with two years of the demo's training (28,864 logged sets) Coach Today answered in about 80–110 ms against
105–235 ms before. Since the trainee fix plan's T12a this is `WorkoutRecordsReader`, which the set save, the finish
summary, the past workout's page, history, the share facts and the records lists read too (E28): page one of a
trainee's history read 47 rows in 16 commands after 11 workouts and 58 after 22 before, and 51 rows in 21 commands
after either since (the second grouped read, and four reads that decide a PR's estimate for a trainee of the house). The records lists group the same rows over all time and pick each line's standing records in C#
(`StrengthRecords.Standing`). Since CX42a a list holding an item asks one more command (`StartingLineTag`): the
client's counted sets' distinct workouts, two at most, so it can say `startingLineOnly` when there is one.

R3.2 draws Coach Today from that read with no other call. `ApiClient.getCoachToday` returns the
generated contract, and `coach-today.models.ts` turns it into sentences and links inside the lazy
dashboard chunk, so none of it reaches the initial bundle. `/` serves both Todays, so the route
carried `REDESIGNED_FOR_STAFF` (dark mode for staff only) until R5.4b checked the client's Today in
dark. Messages opens `?conversation=<id>` once, when that thread is in the first page of the inbox.

R3.3a draws Clients from `GET /api/clients/overview` with no other call, through a feature-local
`ClientListApi` (like `FormerClientsApi`, so it stays out of the initial bundle). The read returns
every client in scope at once, so the chips and the search filter in the browser; the chosen chip is
kept in `?show=` so Back returns to it. Both list routes carry `REDESIGNED`; the sections of a
client's record follow in R3.3b and later.

R3.3b adds two coach reads and rebuilds the front of a client's record, with no schema change.
`GET /api/clients/{clientId}/overview` is one client's slice of the R3.1 reader (`LoadScopeAsync` can
narrow to one client, so status, attention items and the workspace week come from the same code as
Today and Clients). `GET /api/training/clients/{clientProfileId}/personal-records` shares one query
with the client's own read (`ReadPersonalRecordsAsync`) and the training access decision. Both route
parameters are named so the tenant handler answers another coach's client 404 before any code runs.
In the web app the record's header (`ClientWorkspace`) shows the person, the plan with its days left,
Message and an Actions menu (`ClientActions`, a disclosure menu like the shell's); the Overview and
Progress routes carry `REDESIGNED`, the other sections stay light. The Overview loads five reads
independently (`Part<T>`: one failure never blanks the page; a refused feature is `denied` with its
reason, not "could not be loaded") and phrases them in `client-profile.models.ts`. The coach's
Progress is the shared `ProgressDashboardView` in coach mode (client name input, coach wording, no
self-service links, the coach's records read); the older entry, correction and photo tools sit behind
one collapsed "Entries and corrections" that loads only when opened, in a light scope. The chart
pieces draw with `--tb-accent-ink` and a new `--tb-chart-band` token, so they read on dark.

Critique B4a widens the same list read for the Clients table, with no schema change and no new endpoint.
Each row also carries the birth date (the age is worked out on screen for the workspace's today), the
plan's own status beside the reasons (`ClientPlanStatus`), a summary of the plan whose end it shows (name,
features, length as sold, exact price and currency, never added across plans) with how many other plans
run or are booked, the pause's start, the features granted today, Today's attention items with what their
links need, the last workout's name and the last check-in's sent time. Reads only the list needs run in
`ListAsync`. The overdue check-in (CHK-015, `CheckInAttentionPolicy` in CheckIns, counted and ranked by
Coach attention v4) rides on the waiting-check-ins read and its chat on the unread read, so Coach Today and
the client page read no more commands than before; in their tests' scenarios both sat at their pinned limits
(25 and 24), so a new shared read must merge into one of these or move the limit with a reason. The list
cost 23 commands whatever the client count (24 until notes plan N10a; 26 since notes plan N6d, below), one more
while some client's plan has ended (the renewal requests' read).

Critique B4b gives the same Today read This month and two plan lists (CLI-020), with no schema change and no
new endpoint, and takes the workspace week off it (`CoachTodayView` loses `Week` and gains `Month`,
`PlansEndingSoon` and `PlansEndedNotRenewed`; the client page keeps its week, and Today's sessions read spans
the missed-session lookback alone). Money received v1 (`MoneyReceivedPolicy` in Subscriptions, beside
`PaymentDay`, SUB-016) is a pure rule: Infrastructure reads, in one query, the receipts whose instant falls
within the workspace month's bounds widened by a day on each side (worked out in .NET from the workspace's
zone, so a clock change at a month's edge loses nothing), each with its client's coach
history as a collection (a coach's read narrowed to clients they ever coached), and the rule decides each
receipt's day and coach and totals per currency. The owner's team is one more query, the owner's alone
(`CoachClientScope.IsOwnerAsync` answers from the role it already reads). The lapsed plans' names ride on the
plan-ends read, widened for Today alone to plans that ran out in the last 30 days, and the client's version on
the clients read. Today's busiest case cost 29 commands (32 since notes plan N6d, below), pinned exactly
(`B4bTodayQueryPin`): B4a's 24 (25 before
notes plan N10a), the renewal requests' read, which runs only while some client's whole plan has run out, This
month's three (critique B10c added the sessions held), and critique B13's read of which clients with a pack had a
coaching plan run out (`CoachingPlanRunOut` in Subscriptions, SES-010), which runs only while a client in scope has a
pack. The client list and a client's page read nothing else new, and `ClientRenewalService` asks the same rule for the
one client.
Notes plan N10a (Coach attention v7) took maxes to review off these reads: one read of each client's latest program
not cancelled, which No program names, replaced P4c's two (the maxes in use, then the logged sets), so each costs one
command fewer than before it: Today's busiest case 29 rather than 30, the list 23 rather than 24, and a client's page
23 in its tests' scenarios, now its limit (24 before).
Notes plan N6d (Coach attention v8) adds where lifts stand to these reads, through `LiftStandingsReader`, which the
Training tab's reads share so a weight Today counts is one the tab offers: the coming step sets, one command whenever
a client in scope has training, which keeps each lift's first open session on or after the UTC day after and the few
before it; those lifts' workouts of the last 15 days, while a step is coming; and the workouts before them of a lift
those days cannot settle (`LastTimeStepRule.RecentSettles`), each read for exactly the clients coming to its lift. So
the rows grow with a client's history only for a lift whose step sets were given no weight its client logged near in
those days (BEB-2; notes plan section 3). Today's busiest case costs 32 (`B4bTodayQueryPin`, 29 before), the list 26
(23 before), and a client's page 24 in R33b's and R35b's scenarios (training, no step lift) and 26 with a step lift
coming.
Notes plan N9a1 (Coach attention v9) adds no read: the profile's self-directed mark comes with the clients already
read, the rule raises nothing for it, and Today's feed and Ended, not renewed leave such a client out in memory, so
every pin above stands.
The trainee fix plan's CX02a (Coach attention v10, the house's money asks) adds one tagged, set-based read of the open
asks (`CoachOverviewReader.OpenPlanAsksTag`), in the house alone and only with a self-directed trainee in scope, mapped
into the Clients module's signals as two flags: the house's Today, list and a trainee's page cost one command more,
however many trainees, and a coach's space nothing, so the pins above stand.
The trainee fix plan's T15 adds no read there: the scope keeps the tier `HouseTierReader` already read for each
trainee, which the row (`trainee`, `houseTier`) and This month's trainees' line take in memory, `isHouseFree` comes in
the plan summaries' read, and a client's details carry the tier their read already made. The house's Today, list, a
trainee's page and their details cost what they did before it (`T15CTheHousesReadsCostNoCommandMore` pins each).
The trainee fix plan's CX14e adds the trainees' weeks to the list and a trainee's page (`traineeWeek`): one tagged,
set-based read of the workouts they finished over the row's or the page's days, and a second of the live starter
follows with their sessions done and in all, only for the trainees the caller coaches (both `TraineeWeekTag`), each read
only for trainees whose plan includes Training. The house's list and a trainee's page cost one command more for an
Owner who coaches none of them and two for their Coach, whatever their number (the T15 pins rise by those, and
`CX14eTheTraineesWeeksCostTheSameCommandsForThreeTimesTheTrainees` holds them for three times the trainees); Today,
the details and the month page read neither, and a coach's space nothing, so the pins above stand.

Critique B10d adds the This month page's one read, `GET /api/coach-month` (`ICoachMonthService` in Clients,
`CoachMonthReader` in Infrastructure), again with no schema change. Month numbers v2 (`MonthNumbersPolicy` in
Subscriptions, beside money received, SUB-018) is a pure rule: the reader gathers two months of facts in three reads,
and the rule decides what counts, in which month and for whom. The receipts and the sessions held come through
`MonthReads`, which Today's This month calls too, so a number never differs between them; the plans booked or
covering days come each with its client's coach history. The owner's rows are two reads more, the team and the
names, a former coach's included. The page costs 11 commands whatever the client count, pinned exactly
(`B10dMonthQueryPin`). In the house alone (the calendar read says so, so nothing more elsewhere) the trainee fix plan's
T15 adds the caller's current trainees by tier: one tagged read of who they are (`CoachMonthReader.TraineesTag`),
their access decisions in one batch (`EvaluateManyAsync`, up to five commands) and `HouseTierReader`'s one read (none
when no trainee is entitled), so the house's page costs at most 18 commands for the Owner however many trainees: 18
once one is entitled (`T15HouseMonthOwnerPin`), 12 with none. On the web the read stays out of `ApiClient` (`MonthApi`), so it loads with its lazy page.

The trainee fix plan's CX23a adds the house's first weeks, `GET /api/coach-month/first-weeks`
(`ITraineeFirstWeeksService` in Clients, `TraineeCohortReader` in Infrastructure beside `CoachMonthReader`, CLI-030),
again with no schema change and nothing written. Trainee first weeks v1 (`TraineeCohortRule` in Clients) is a pure
rule over house days: Clients reaches no other module, so the reader turns every instant into a house day with
Tenancy's week (`TraineeSignUpRule.WeekOf` and `StartOfDayUtc`) before the rule sees it. Five tagged, set-based reads,
one each whatever the house's size: the calendar (`WorkspaceCalendarReader`'s tagged overload), the twelve weeks'
places (`TraineeSignUps` confirmed between the weeks' instants, as the House page counts a week), and, only once a week
has five joiners, those profiles' finished, unremoved workouts as distinct (profile, `StartedOn`) pairs, their asks'
days and their Pro and Max receipts, each bounded by the earliest join day and the latest window's end. The Owner's
read costs 6 commands while no week has five and 9 once one has, however many trainees
(`CX23NobodyCountedPin`, `CX23WeekCountedPin`). Outside the house the calendar read is the only one. On the web
(CX23b) the lazy `FirstWeeks` page at `/month/first-weeks` reads it through `FirstWeeksApi`, outside `ApiClient`; its
route's `houseMatchGuard` (`canMatch`) lets the router fall through to the not-found page in any other space, and
`ownerGuard` sends a house Coach to Today.

The trainee fix plan's CX13a1 keeps a trainee's answers on their profile (CLI-032; Clients' `TraineeAnswersRule`, a
`TraineeAnswers` migration) behind `IFirstRunService` in Clients, which `FirstRunService` in Infrastructure implements
(`/api/client-profile/me/answers` and `.../home-program`). It composes Clients' profile with Training's `StarterMatch`:
Training answers the candidates through its own listing read (`TrainingApplicationService.StarterMatchCandidatesAsync`,
tagged, reached as the concrete service, which DI registers once for both its interface and itself), and the answers
map to StarterMatch's codes by name, so neither module references the other. The read of the shelf is made only when a
place not yet kept arrives; a change costs no read otherwise. CX13a2 adds the first run (`/api/client-profile/me/first-run`,
its preview and its end) to the same service: Training's `FirstRunProgramsAsync` gives each candidate with its latest
version and week 1's sessions, `StarterWeek` (TRN-039, pure, in Training; 2.0 since CX14a1, the days Today shows) places them, and the end runs CX11a1's
follow core (`FollowStarterUnderCallersLockAsync`) under the trainee's row lock and inside the end's own transaction, so
the answers, the end and the follow commit together. Clients keeps its own fit codes, mapped by name (a domain test pins
the pairs). The own profile's `firstRunDue` takes the house's today from the tier read it already makes
(`HouseTierReader.TraineeTierTodayAsync`) and adds one tagged query (`FirstRunStandingReader`) only while the profile's
fields leave the run possible.
CX29a adds a trainee's weekly calendar file (NOT-037) behind `ITrainingCalendarService` in Clients, which
`TrainingCalendarService` in Infrastructure implements (`/api/client-profile/me/training-calendar`): Clients' pure
`TrainingCalendarFile` 1.0 over the profile's days, with the same gate as the answers (the tier read) and the house's
zone and today from `WorkspaceCalendarReader`; it reads BCL zone data only (no package) and writes nothing. The finish's
`firstWorkout` (NOT-038) is one command tagged `finish-first` in `WithWhatComesNextAsync`, for the house's
self-directed trainees alone.
A plain link to the file cannot send `X-Tenant-Id`, so `CalendarLinkTenantMiddleware` (Infrastructure/Security, before
authentication) copies the address's `tenantId` into that header on the file's GET alone when none came; the tenant
authorization handler then verifies membership unchanged, as the chat hub verifies its address's workspace (CX29b1).

On the web (B4a) every screen shows the server's ending-soon flag and counts no days of its own: the list
reads `planStatus`, the chat panel and the client's record the `PlanEndingSoon` item. The record's header
therefore reads the client's overview too, once per page through `ClientWorkspaceContext.overviewForPage`,
shared with the Overview tab (no second read there; one more on the other tabs when a record opens), and its
plan pill waits for it. Remind with no chat yet starts the chat as the header's Message does, through the
root `ConversationStarter` (one command key per workspace and client until it succeeds). Messages' own New
message (review fixes F4) lists the caller's own clients from `GET /api/clients` and goes through the same
starter, which stays on Messages there: the page takes the chat from `ConversationLaunch` itself.

R3.4a rebuilds the Training section of a client's record, with one new read and no schema change.
`GET /api/training/clients/{clientProfileId}/program` (TRN-022) is the coach's counterpart of the
client's `/program`: every block with its weeks and the state of each session from
`ClientSessionStatePolicy.EvaluateForCoach`, after the same Training access check as the coach's
records and workout reads. In the web app the section (`ClientProgram`, route `…/training`,
`REDESIGNED`) draws the running block as a timeline and keeps its writes where they were, on the
existing mesocycle endpoints, reached through one Manage program menu whose items open sheets and
dialogs (Assign program, Build next block, a session; Reschedule, Close program, Cancel program).
`ClientAction` is now a link or a button that reports an `action`; the header's Assign program, Today
and the Overview arrive as `?action=assign` and open the same sheet. The read sits in a feature-local
`ClientProgramApi`, not `ApiClient`, so it stays out of the initial bundle. The server's refusals
(overlap, coverage, a stale version, a started program) are worded for a coach in `programWriteError`,
and the old stylesheet-and-form screen is gone; training max history and an exercise's history are
the Strength history card (`ClientStrength`, R5.3d): every max by lift, a Record a max sheet (a
training max, a tested one, or a set they did whose estimate the server works out through the
feature-local `ClientStrengthApi`, critique B7b) and a How they have done sheet.
The coach's program, workout and records reads ask `CoachTrainingReadPolicy` (TRN-023, Training
module) of the same access decision, so they also open before a booked plan begins; the client's own
reads do not.

R3.4b rebuilds Service & access (`ClientService`, route `…/service`, `REDESIGNED`) on the existing
commercial and relationship endpoints, with no backend change. It reads the plans
(`/api/commercial/clients/{id}`, also handed to the record's header), the product catalog and, for the
client's request to renew, the R3.3b overview read. Pure mapping lives in `client-service.models.ts`
and the form rules and coach wording of refusals in `client-service-forms.models.ts`; Start or renew a
plan and Record payment are sheets (`plan-sheets.ts`), Pause, Cancel and Block access are dialogs
(`plan-dialogs.ts`). A payment retry reuses its idempotency key and its received instant, because the
server binds the key to the whole payload (SUB-011). The older `ClientCommercial` screen is gone;
change coach and End coaching keep their components (ADR 0026, ADR 0027) inside the new page.

R3.5a adds the coach's brand (plan §3.1, GAM-005, MED-013). `tenancy."Tenants"` gains `BrandColor`,
`AccentColor` (both or neither, `#rrggbb`, by check constraint) and `LogoMediaAssetId`, whose key pairs
the tenant with the asset (`(Id, LogoMediaAssetId)` → `media."Assets"(TenantId, Id)`), so a workspace can
never point at another's upload. The owner uploads through `POST /api/media/workspace-logo` (Media, new
`WorkspaceLogo` purpose, re-encoded small by the progress-photo sanitiser) and saves through
`PUT /api/workspace/brand` (Tenancy, owner only, version checked), which also tombstones every other
logo upload. Every member reads the brand on `GET /api/tenants` and `GET /api/workspace`. In the web
app `WorkspaceBrandStore` (core/theme) paints the selected membership's colours on <html> and grants
the logo for the sidebar and the client's Today; the colour derivation (`brand-theme.ts`) is a lazy
chunk it fetches at start-up, so the first load does not carry it, and `HOUSE_BRAND` routes (billing,
platform admin) keep TB Gym's colours. The owner's page is `WorkspaceBrand` (`/workspace/brand`, a
Settings section), with `BrandPreview` drawing the unsaved brand on its own element.

R2.4a keeps client-entered extra food in a separate Nutrition log table, linked by tenant and log
ID. The day read returns it beside planned slots and includes it in consumed totals; the assigned
meal snapshot and targets remain unchanged. The add command checks the current client and server
feature access, uses the daily log version, and freezes with the completed day (ADR 0032).
R2.4b adds tenant-bound, append-only reversals for mistaken extra foods. The client day projection
and totals omit reversed foods, while the original entry and actor/time-stamped reversal persist.
R2.4c rebuilds the client check-in (`/checkins/me` and `/checkins/me/:assignmentId`) on the existing
6A contracts; no API, schema or rule changed. The flow saves the lenient draft on every step and
after a pause in typing, one save at a time carrying the version the previous save returned, and a
`CanDeactivate` guard saves before leaving and holds the client if that save fails. Its optional
photo step records ordinary progress photos (ADR 0011), dated by the server in the workspace
calendar; they are not attached to the check-in, whose file uploads stay deferred (ADR 0016).

Step 3B2 (ADR 0029) adds `subscriptions."RenewalRequests"` (append-only, one per client in any 7
days by exclusion constraint) and `IClientRenewalService` in the Subscriptions module, implemented in
Infrastructure beside the commercial service. The coach's notice reuses the workspace-notice path
(`WorkspaceRelationshipNotices`, in-app only); the dispatcher names the client when it writes the
inbox row, and the inbox view carries `clientProfileId` for that kind as a link target only.

Design-system foundation slice 1 (2026-09-22) adds the v1 design tokens as CSS custom properties
(`src/styles/_tokens.scss`), opt-in `.tb-*` primitive styles (`src/styles/_ui.scss`) and small
primitives under `src/app/ui`: buttons and links, icon buttons, icons, status labels, avatars, and a
field wrapper with a control directive over native inputs, selects, textareas and checkboxes. The
primitives add no value accessors and change neither the validation convention above
(`FormAttempt`) nor any cookie, antiforgery, tenancy, route-guard or API behaviour. They are
additive: an existing route is restyled only when it is migrated on purpose. The development-only UI
lab exists only in the development build (`fileReplacements`), and Playwright/axe browser checks
live in `src/web/e2e`. Where the code lives and how to run the lab and tests is in
[FRONTEND-DESIGN-SYSTEM.md](FRONTEND-DESIGN-SYSTEM.md); the visual direction, component kit v2 and
screen order are decided only by [UI-REDESIGN-PLAN.md](UI-REDESIGN-PLAN.md). R1.1 replaces the v1
colour values with brand v2 light/dark roles while keeping aliases for unmigrated screens. A route
marked `REDESIGNED` follows the selected mode; other routed content stays light during migration.
The development build alone reads brand and mode preview query parameters.
R1.2 puts the reusable display, chart and selection components in `src/app/ui`; `@angular/aria`
owns tab interaction, and `@angular/cdk` owns dialog, sheet, toast and (since critique B2a) menu
overlays. The UI lab exercises the kit in light, dark and RTL before any redesigned screen adopts it.
Since B2a a sheet's or dialog's actions go in its `appModalFooter`, which the surface draws outside the
body that scrolls, so no sticky bar or scroll-margin workaround sits inside a modal; a submit button
there names its form with `form`, since it is outside it. The sheets the UI plan's follow-ups list are
the exception: their buttons still end their content until they are next changed. The kit menu's
list is a top-layer popover anchored on its button, never a box drawn inside the card or row that
holds it.
Since B2b every fold is the kit's `app-disclosure` on a native `<details>`, and its content is made on
first open: a save that can refuse a field inside a closed fold opens the fold before it moves focus
(Assign program's Load settings is the pattern), since a field never made cannot take focus.

R5.3f removes the pre-foundation global classes and colour aliases. `npm run lint:styles` reads
Angular's actual template and style metadata (including shared style constants) and rejects old
colour names, unsupported former global classes and browser-default buttons; its fixtures test refusals.
Since audit A14a it also rejects a picker the browser draws: a `<select>`, or an `<input>` of type date,
time, datetime-local, month or week. Since audit A14b rebuilt the coach's two check-in pages, no
template is excused.
Check-in drafts and exercise sheets join `UnsavedWork`; a sheet can keep itself open on Browser Back
until its leave guard answers. The router's `canceledNavigationResolution` is `'computed'` (CX05b1): after a Back a
guard refuses it moves the browser forward again, so the entries behind the page stay whole; a page that writes its
own address keeps the router's history state (`ɵrouterPageId`), `keepPlaceOnRefusedBack` keeps the scroll, and a
page may close what is on top of it first (`HoldsUnsavedWork.closeTopOnBack`, the player's). The player's route guard
keeps typed work in `WorkoutMemory` and asks nothing; it asks only where the work would go: through `UnsavedWork` (a
sign-out, a space switch) and on an ended session's way to sign-in (`AuthStore.ended()`), CX05b2. `RouteHeadingFocus` supplies a heading focus fallback after navigation
or a delayed read, preserves deliberate field/dialog focus, and leaves filters, anchors and router scroll alone.

R5.4b marks the client's Today, Training and Check-ins `REDESIGNED` after a dark pass, so no route is
rebuilt for staff only and `REDESIGNED_FOR_STAFF` is gone. A failed navigation reaches
`NavigationFailure` through `withNavigationErrorHandler` and shows the kit toast: Reload (a full load
of the address) when the page's code file could not be fetched, offline or after a release renamed its
files, otherwise Try again. A leave guard's refusal cancels its navigation and never reaches it. The
toast and its CDK overlay (about 90 kB) stay out of the initial bundle; the service fetches them at idle
once someone is signed in, so they still open with no connection. A client record whose read answers
404 (another coach's client, ADR 0026) says "This client isn't here" instead of offering Retry.

Design-system slice 2 (2026-09-22) adds the coach shell (`src/app/shell/`) and migrates the exercise
library's default list state. **Which shell renders is presentation, and only that**: `App` picks the
coach shell when the selected membership is Owner or Coach, keeps the pre-existing top bar for a
client or an account with no workspace, and keeps the signed-out bar for a visitor. Route guards,
tenant headers, `TenantAsyncScope` and every server decision are unchanged; Settings is omitted for a
coach in the sidebar while `ownerGuard` and the API still refuse `/workspace` either way. A sidebar
destination is marked `aria-current="page"` only on its own page and `aria-current="true"` when
another page of its section is open, so the shell never claims a page the user is not on. Workspace
switching runs through one path in `App` for both shells: `TenantStore.select` invalidates the tenant
context synchronously, which resets every `TenantAsyncScope`, and the shell closes its menus (and the
phone dock folds More's sheet) on that same signal. Sign-out keeps its existing sequence — both unread
counts cleared, then the request, then the navigation. Since UI plan R9.2a the coach's day is kept in one
place, `CoachDayStore` (core/coach-day, with the part of Coach Today's mapping it needs moved beside it), per
space and session and never on the device: on Today the page hands it what it drew and it reads nothing;
elsewhere, once something asks (the plate, from R9.2b), it reads `GET /api/coach-today` itself, again by
Today's quiet rules and after a navigation that ends more than 30 s after its last read. Since R9.2b the shell
asks it when each navigation ends and after a space or session change, and the dock draws Today as the
coach's plate (`shell/coach-plate`, a picture with inputs) and Check-ins' count from it, bare while not known.
Since R9.3a a phone has no Menu dialog: below 1024 px `CoachDock` (`shell/coach-dock`, a file of its own that App
draws after `<main>`, as the client's bar) is the coach's night dock, and its More grows into a modal sheet of
the other places; while it is open App makes the skip link, the shell and `<main>` inert, and the sheet's one
history entry (same address, dropped when it folds another way) lets Back fold it. Since R9.3b a phone draws no
top bar either: More's sheet holds the coaching space and the account, its switch and Sign out handed to App's
one path and one sequence (an open editor asked first), and More carries a dot while notifications are unread.

The public homepage shares `/` with the signed-in dashboard. A session-aware route match selects the
homepage for visitors and the existing guarded dashboard for members; protected feature routes and
the invitation-only client onboarding flow are unchanged. The homepage has its own navigation, so
the sign-in and registration screens retain their existing public top bar.

R6.2a renders that homepage at build time (UI plan R6.2a), so Google and link previews read finished
HTML. Two packages carry it, both pinned to the installed Angular version: `@angular/platform-server`
(the DOM-less render) and `@angular/ssr` (the per-route render modes). There is no Node server:
`angular.json` sets `outputMode: "static"`, `app.routes.server.ts` marks `/` for pre-rendering and
everything else client-only, and the build writes the homepage as `index.html` and the plain shell as
`index.csr.html`. `nginx.conf` answers `/` with the homepage, or with the shell when the request
carries the sign-in cookie (either environment's spelling, matched on the whole Cookie header, with
`Cache-Control: no-cache` so the choice is made afresh); every other address gets the shell, so a deep
link never shows the homepage first. The browser hydrates the pre-rendered page in place
(`provideClientHydration`, incremental hydration and event replay off because their inline scripts
would break the CSP, HTTP transfer cache off because the render calls no API). `AuthStore` records a
"rendered signed out" mark in the transfer state during the build; a browser that finds it draws the
page at once and checks the session without the launch screen, while the route guards still decide
what to show. Browser-only work waits for the browser: the session request, tenant storage and the
install prompt do nothing on the server, and `<html data-mode>` is written with `setAttribute`
because the build-time DOM has no `dataset`. `npm run build` ends with `scripts/check-prerender.mjs`
(headline, description and preview tags in `index.html`; an empty `<app-root>` and no homepage text in
`index.csr.html`; no inline script), and the `built` Playwright project runs `e2e/built/` against a
real build served by `scripts/serve-built.mjs` with nginx's rules and headers. `ng serve` renders `/`
on request the same way (with the mark, and without nginx's cookie rule, so a signed-in developer
sees the homepage for the moment the session check takes, then their Today); every other address
is the plain shell there too, so the rest of the browser checks are unchanged.

R6.2b rebuilt that homepage as one week of coaching told from both sides with the real app on the
demo (UI plan R6.2b; the research and the decision are in `docs/design/homepage-research.md`), and
R6.2f rebuilt it again as the premium page the R6.2d mockups recommended
(`docs/design/r62d-mockups.html`, after `docs/design/homepage-visual-research.md`). The page is
`features/home/`: `home` (the root, which starts the motion and reads the header's tone on scroll),
`home-header` (sticky, clear over the dark hero, frosted cream over the body and frosted night over the dark ending (R6.2j), a disclosure
menu on phones; `/changelog` uses it too), `home-hero` (one promise line, the coach's dark Today at
1:1 beside the client's phone), `home-week` (four stages with the Mon–Sun strip as the chapter label
and an upright serif numeral, and a panel of two slots whose composition is the panel's `data-stage`),
`home-rows` (six feature rows pairing the coach's screen and the client's phone, and the strip for
clients), `home-who` (the product-fact strip with the changelog's newest date, and the dark band where the two audiences split)
and `home-finale`; `home-content.ts` holds the words and `home-pictures.ts` the picture names and
sizes. The whole page is rendered at build time, painted in full; nothing waits for the browser except
the motion. `HomeMotion` asks the browser one question, `WIDE_STORY` (a wide screen and no request
for reduced motion, the same query the stylesheet draws the panel under), and only when it matches
does it load GSAP, ScrollTrigger, Flip and SplitText as one chunk: ScrollTrigger pins the panel while
the week scrolls and says which stage has reached the line, Flip carries the two slots from one
composition to the next (the component writes the panel's `data-stage` synchronously so Flip can
measure the new layout), and SplitText reveals each headline line by line after `document.fonts.ready`
(`autoSplit`, masked lines, `aria: auto`). A phone, a reader who asked for less motion and the
build-time render never load GSAP: a phone stacks the stages with one asset each and a narrower crop
in every feature row; a wide screen with reduced motion shows each stage with both of its screens,
still. The panel is `aria-hidden`, because every stage says in words what its two screens show.
`/changelog` is the second pre-rendered route (`app.routes.server.ts`, `nginx.conf`'s
`location = /changelog`, `serve-built.mjs`): `src/content/changelog.md` is imported as text
(`angular.json` `loader`: `.md` as `text`), `changelog-parser.ts` reads its `## YYYY-MM-DD`
releases, the page lists them and the homepage prints the newest date; a signed-in person who
opens it gets the app's own shell around it and no website header. The pictures are AVIF with a WebP
fallback in `public/images/home/`, made by `scripts/home-pictures.mjs` from captures of the sample
demo (phones under Apple's bezel at four widths, coach windows at 2x and 1x; the masters stay in
`artifacts/`); the panel's pictures are lazy so a layout that does not draw it never fetches them,
and the hero's two are asked for from 1100 px by the homepage's document alone: its build-time render
writes their preloads from the very srcsets and sizes the hero draws (`home-hero-preloads.ts`; the
private build's stand-in hero, which draws no coach's window, asks for the phone alone), so no other
page fetches them (the trainee fix plan's CX06b). `public/robots.txt` answers
crawlers as a file, so nginx's fallback no longer hands them the shell for it. Two more build-time
steps serve the first paint: `scripts/inline-home-styles.mjs` (run by `npm run build` and by the
`built` Playwright project's build) puts the global stylesheet inside the pre-rendered documents,
so the first paint needs the HTML alone (the CSP allows inline styles; the shell keeps its link), and
marks their module scripts and module preloads `fetchpriority="low"`, because a pre-rendered page is
complete before the app runs and its words should not wait behind the bundle that only makes it
interactive (the shell keeps full priority: it has nothing to show without the app); the Latin IBM
Plex files are subsets (`public/fonts/ibm-plex/README.md`; the homepage's own faces, Plex Medium,
Plex Mono Medium and the upright Instrument Serif, are declared by `home.scss` alone, and the serif
is asked for only once the page is live, since the numerals sit below the first screen).
`check-prerender.mjs` fails a build whose homepage lost its headline, whose changelog lost its
releases, or whose pages still link the stylesheet.

Audit A11b (UIQ-13, AUTH-12, AUTH-10) adds sign-in as the third pre-rendered page
(`auth/sign-in/index.html`, where the installed app starts), so its form is drawn before the scripts
arrive on a slow phone. nginx (and `serve-built.mjs`) now gives all three pre-rendered documents to a
visitor without the sign-in cookie only, by one `map` on the cookie and the address, with no-cache;
someone signed in gets the shell at `/`, `/changelog` and `/auth/sign-in` alike, and any other
spelling of those documents (`/index.html`, a trailing slash) is the shell too. That is what lets
`AuthStore` skip the session check on a page that arrived pre-rendered (`PRERENDERED_FOR_VISITORS_ONLY`;
a development build still asks, quietly, because `ng serve` renders those pages for every request).
Sign-in's button is disabled until the app is live, so an early Enter cannot submit the page natively
and lose the typing, and `SignIn.ngOnInit` starts the form from what the fields already hold, in the
same pass as the form's first write, so nothing typed or filled before the app arrived is lost; its
scripts keep full priority, as its form needs the app to send. A missing file (an address whose last
segment has an extension, such as `/sitemap.xml`) answers 404 with the shell (`error_page`; the API's
own 404s pass through), and the app's `**` route is a not-found page, signed out in the signed-out
frame and signed in inside the person's shell, with a robots `noindex` while it is shown; an address
without an extension is the app's to answer. `check-prerender.mjs` also fails a sign-in page that lost
its form, submits before the app is live or names a field.

The trainee fix plan's CX06a adds `/train` as the fourth pre-rendered page (`train/index.html`; the form
at `/train/sign-up` never is): nginx's map and `location = /train`, `serve-built.mjs` and
`inline-home-styles.mjs` (inlined stylesheet, scripts at low priority) take it like the others, and a
signed-in person gets the shell there too. The build-time render asks the API nothing and draws the page
open, so its words and its plain link to the form arrive with the HTML; once live the page reads
sign-up's status and settles on it in place. Its head is its own (`train-head.ts`, written by the render
alone with `Meta.updateTag`, so one tag of each): title, description and `og:*` with
`/images/og-train.jpg`. `check-prerender.mjs` fails a build whose `/train` lost its heading or its link
to the form, carries the coaches' preview, names a price or a currency, or whose documents hold a preview
tag twice; `private-preview.mjs` answers its sign-up read as closed. Since CX06b the homepage carries
three links to `/train` for a visitor (the hero's line, the phone Menu's last item and the facts) in
the HTML the build writes, whatever sign-up's state, and asks sign-up nothing; `check-prerender.mjs`
fails a homepage without the three.

Audit A13a (WEB-5, UIQ-7, WEB-4, WEB-14, WEB-15, WEB-13, UIQ-23) keeps the first download under the
`initial` budget of 520 kB, which is now a build error (510 kB warns; 501.5 kB after A13a, from 579.2).
The client's bottom bar is a file of its own since UI plan R7.1a (513.89 kB after it, from 518.79): App
draws `<app-client-tabs>` in a deferred block whose stand-in is the bar's empty frame, and nothing that
starts with the app may name `ClientTabs` outside that block's `imports`, nor import
`shell/client-navigation` or `core/access/client-access.store`.
The coach's sidebar and top bar are one too since UI plan R9.1a (475.60 kB after it, from 515.45): App draws
`<app-coach-shell>` in a deferred block whose stand-in is their launch frame, the bar's saying "The menu
couldn’t be loaded." with Reload if the file is lost (on a laptop: since R9.3b a phone draws neither frame, the
dock's own saying so when its file is lost), and nothing that starts with the app may name
`CoachShell` outside that block's `imports`; `FETCH_SHELL_FILE` (`shell/launch-shell.ts`) asks for the
remembered shell's file as the app starts. The coach's phone dock (R9.3a) is a third (`CoachDock`, after the
page, the client's empty frame its stand-in), fetched early beside the shell's.
`ApiClient` imports nothing from a feature at run time: a read only a feature shows returns the server's
own type, and the feature maps it with its own models (in the page, or in a feature API service such as
`ProgressEntriesApi`), so those models and their `$localize` words load with their lazy chunk; the core
stores map what they read themselves, and the two unread counts stay numbers. `MessagingRealtimeService`
fetches `@microsoft/signalr` the first time a member connects: `MESSAGING_HUB_CONNECTION` may answer a
promise, a library that cannot be fetched is retried on the initial start's backoff, a connection built
for a workspace left meanwhile is dropped unopened, and a thread opened before it arrives keeps saying
"connecting" rather than offline. The coach shell's role label is `core/i18n/role-labels.ts`, so the rest
of `display-labels.ts` stays lazy. The homepage's own faces (Plex Medium, Plex Mono Medium) are asked for
by the homepage and what changed alone, and the hero's two pictures by the homepage alone
(`features/home/home-faces.ts`, `home-hero-preloads.ts`, written into those documents by the
build-time render, never by the browser). Since the trainee fix plan's CX06b the regular face is asked
for by the four pre-rendered documents alone, also written by their render (`core/theme/regular-face.ts`,
an initializer in `app.config.server.ts`), and the shell asks for no face or picture: its words wait for
the scripts, by which time the stylesheet has asked for the face, and on a second full load in the same
tab Chrome hands the cached stylesheet the face the page before loaded, so a shell preload went unclaimed
and Chrome warned it was unused (the coachless review's B29, reproduced in Chrome; the face still
arrives before the shell's first words without it). `check-prerender.mjs` fails a shell, sign-in or `/train`
that asks for the homepage's faces, any page but the homepage that asks for its hero's pictures, a homepage
whose picture requests differ from what its hero draws, a shell that asks for the regular face and a
rendered page that does not. The
Arabic faces carry a `unicode-range`, so an emoji in a message no longer fetches 72 kB. nginx decides
`Cache-Control` with one `map` on the file that answers: a document `no-cache`, the hashed scripts and
stylesheet a year `immutable`, anything else nginx's default (`serve-built.mjs` repeats it); a second
`map`, on `$request_uri` because `$uri` names the shell by then, sends `X-Robots-Tag: noindex` on `/about`
alone, from the server block so no location drops the security headers (notes plan N2;
`serve-built.mjs` repeats it and `e2e/edge/` reads it); `connect-src`
is `'self'` alone, which covers the same-origin chat socket, and `frame-src` names YouTube's privacy-enhanced
player and Vimeo's alone, for a demo played after a press (UI plan R8.1a, MED-016; `e2e/built/video-frames`
reads it). `Referrer-Policy: no-referrer` stays on every page; the player's frame alone carries
`referrerpolicy="strict-origin-when-cross-origin"`, so it sends the page's origin, which YouTube's player
needs, and never an address that may hold a token. `hero-lab.css` sits in the dev lab's folder
and only the development build copies it. `scripts/edge-proof.ps1` runs `e2e/edge/`
(`playwright.edge.config.ts`) against a real nginx started from `nginx.conf` and the production output,
or against a deployment given with `-Url` such as the test copy, reading each kind of answer's headers.
The coach shell has its own "Skip to content" link, its first tab stop: fixed, it shows over the
sidebar's brand on a wide screen, at the window's top on a phone, which has no top bar since UI plan R9.3b,
or beside a folded dock's rail just below the bar (by its published `--tb-topbar-block-size`, R9.1c), so it
never covers a control. A "→" in the player, the homepage's quiet links
and Progress turns round under right-to-left text.

Audit A13b (UIQ-8, UIQ-5): one read per fact per page, and pages that arrive in place. A client's record
reads the client, the plans and the workspace once when it opens, and a tab that opens with it takes those
answers (`ClientWorkspaceContext.plansForPage()` and `workspace()`); a tab opened later reads the plans
afresh, so a change made elsewhere shows. The billing banner reads `/api/billing/access` once per workspace,
one read at a time, and again on a page change only while it says something a recorded payment would clear
or once its answer is ten minutes old. Opening a thread reports its read cursor once. A page whose parts
land separately draws them in one frame (`ui/drawn-together.ts`: once all have answered, or 1.5 s after the
first while one is still out, which then shows its own skeleton), shaped like itself until then: the
record's header and section, its Overview, its Training tab (whose maxes are read with the program), the
Progress tab's fold, the client's Today (the week with the day's card, then the cards below). Places are
kept while a name or a date is read (Today's date and coach, Me's coach card, the coach's Today), and a
client's Messages starts as their one thread. `LaunchShellHint` (`shell/launch-shell.ts`) remembers on the
device which shell was last drawn, `coach` or `client`: never a credential, it grants nothing and is
forgotten once nobody is signed in. `CoachDockFold` (`shell/coach-dock-fold.ts`, UI plan R9.1c) keeps on the
device whether the coach's laptop dock stands open or folded (`tb-gym.coach-dock`, read and written in
try/catch; with nothing kept the dock follows the window, folded below 1280 px); App puts it on its host
as `data-dock-fold`, so the sidebar's frame stands at the width the dock arrives at. The launch screen draws that shell's empty frame (the sidebar and top
bar, or the client's dock as its empty night ground, the same box the dock takes) while the session is checked, and the app asks for the serif the signed-in pages
greet with as soon as the shell is known, so their words do not reflow when it lands.

Audit A13c (WEA-14): the program builder, Edit weeks and the meal-plan builder never read their library
whole. Each reads its first page (48, by name) once a visit, shared by the panel beside the grid and the add
sheet (`ProgramLibrarySource`, `RecipeLibrarySource`); a search goes to the server once the typing pauses for
250 ms (a search the server reads alike, such as one with a trailing space, is not sent again), a movement
chip asks for its patterns (`movementPattern` repeated), Show more brings the next page from where the
server's rows end, with that page's total, and only the newest answer is drawn, the rows before it kept
meanwhile (`ui/paged-search.ts`); once the last page is in, focus moves to the first row it brought. The first
page asks the exercise search for the library's count per pattern (`patterns=true`), so the chips still offer
only groups it has. The program's own lifts and the swaps approved for them are read by id (`ids`, a hundred
a request) once the first page is in, and each exercise names the swaps it offers (`isArchived` marks one
archived, which a sheet calls an archived exercise as before), so names, swaps and Watch demo need nothing
more; a by-id read that fails is the panel's error, and its Try again reads them again. Every exercise or
recipe read on the visit stays known, so a meal keeps its macros whatever is searched next. Pictures are
granted for the rows each page brings, 32 a request and at most 96 a visit (each grant is a cookie), and a row
carries `content-visibility: auto`. Names come in ICU root order (`und-x-icu`, `NameOrder`) on every server,
since the alpine image's own collation sorts by byte. The builders' old in-browser search also matched
equipment, pattern and muscle words and ignored accents; the server's finds every word, in any order, in an
exercise's name or a tag or a recipe's name (LIB-003).
Critique B9: the exercise search reads `status=Active` (the default every picker keeps), `Archived` or `Both`
in place of `includeArchived`, and Other's own name (`typeName`, in any case); the Exercises page's first page
asks `facets=true` for the counts in use and archived ("Archived (n)") and, in the view asked for, the tags with
how many carry each and the own type names, whatever the other filters, so a choice never empties its menu
(LIB-004, LIB-005).
Notes plan N9b4: the house's pool is the trainee's lazy `/training/pool` and `/training/pool/:exerciseId`, its
reads in `ExercisePoolApi` outside `ApiClient`. Its looping demos (`DemoClip` over `DemoClips`, MED-018) ask for
nothing until a clip is near the screen, then grant through the batch route, six a request (each a cookie in the answer, under nginx's 4 KB header
buffer) after one antiforgery read, keep each grant 20 minutes, hold back past 96 live a visit (each a cookie) until a press, and forget them all
on a workspace change. The first download was 518.31 kB before and 518.31 kB after.

Audit A14a (TRAIN-5, VER3B-NEW-1, UIQ-19): no screen draws a browser picker.
- A list to choose from is the kit's `UiSelect` (`ui/select.ts`): its button names the choice and opens the
  options in the page's flow, so a sheet never clips them. It takes the W3C select-only combobox's keys and
  binds either with `[(value)]` or as a form control (it is a `ControlValueAccessor`), not both. A press
  outside closes it; a press on its own button or label keeps focus where it is, since WebKit focuses no
  button. An empty list leaves it focusable and marked unavailable.
- A day is `DateField`, given the workspace's week start where the page has it. A time is `TimeInput`
  (`ui/time-input.ts`), a text box on the 24-hour clock that tidies what it can read to `HH:MM` on Enter, on
  change and when it is left (before a form submits or commits on blur), and keeps what it cannot, so the
  page's reason can say why.
- Specs drive them as a person does (`chooseOption`, `chooseDay` and `chosenDay` in `src/testing/dom.ts`,
  and in `e2e/kit-controls.ts` for Playwright).
- The root font is the loaded IBM Plex Sans (`--font-sans`), and page titles follow UI plan §3: bold sans,
  with Instrument Serif for moments only.

R6.2g adds Talk to us for gyms and analytics (ADR 0037). `home-talk` is the form (name, gym, one
field for an email address or a WhatsApp number, a line about the gym, and a hidden honeypot) between
the audience split and the finale; the hero's and finale's quiet links and the gym story's button
lead to it. The form asks `GET /api/website/contact-form` for a server-signed stamp when it scrolls
into view (or on the first touch), refreshes the antiforgery token and posts
`POST /api/website/contact-requests`; sent back inside three seconds it waits out the rest and tries
once more, and with a stamp the server no longer takes it fetches a fresh one, once. The homepage, and
What changed, the sign-up page, `/train` and its form for a visitor once the session has answered, ask
`GET /api/website/settings` once they
are live (`WebsiteSettingsStore`, browser only): a WhatsApp number becomes a `wa.me` link beside
the form, and for a visitor alone (never for someone signed in, who can open the homepage at `/about`)
a named Plausible site script makes `WebsiteAnalytics` write Plausible's queue stub
from the bundle (the CSP allows no inline script) and add one `<script>` from `/stats/`, which
nginx proxies to plausible.io together with the events endpoint, so the page connects to nothing
but its own origin and sets no cookie; both proxies drop the browser's `Cookie` header and the far
side's `Set-Cookie` (`WebsiteBoundaryTests` pins it), since the sign-in cookie rides every
same-origin request. Since notes plan N1 the script counts nothing on its own
(`autoCapturePageviews` and the three tracks a new Plausible site switches on are off in `init`):
`Home`, at `/` alone, and `Changelog`, the sign-up page (`RegisterCoach`, notes plan N2), `/train` (`Train`) and its
form (`TrainSignUpPage`, trainee fix plan CX23b), for a visitor, each call `WebsiteAnalytics.pageview()` once
per opening, which keeps the script's own two rules (a page opened out of sight counts when first
shown, and a return from the back/forward cache counts again); `transformRequest` drops any event
but a page view of those five addresses (`COUNTED_PAGES`) and sends its path and campaign tags alone;
and a counted page that closes tells the script of a page the hook drops, which ends its time on
page (Plausible sends that without the hook). So the numbers are people on the website's five pages,
nobody signed in. Since notes plan N2 the homepage also answers at `/about` (the same `Home`,
client-rendered, behind `sessionKnownGuard`), for someone signed in too: `WEBSITE_PAGE` in its route
data makes `App` draw no shell around it and keeps TB Gym's colours, `Home` hands its own address to
its links so none leaves for Today, shows Back to Today in place of Sign in and no sign-up link to
someone signed in, adds a `noindex` tag while it is open, counts nothing there, and loads no
analytics script for someone signed in. The build-time
render asks for nothing, so the finished HTML holds the form and never the script
(`check-prerender.mjs` checks both). `e2e/support.ts`'s `mockSignedOut` answers the settings
with neither configured. Since R6.2j the band, the form and the finale are one dark ending, and the
form draws its fields as lines with resting labels, wiring each `<label for>`, note, `aria-invalid`
and `aria-describedby` itself the way the kit's field does (the kit's field is a label above a boxed
control); the form's requests and guards are unchanged. R6.2k adds the motion below the week,
in `home-motion-below.ts`, which `HomeMotion` imports together with GSAP on a wide screen only: the
rows' screens arrive from both sides and the phone's picture drifts, the facts and the band's
screens come in, and the finale's closing line rises word by word while, for a mouse, its light and
its lime pill follow the pointer. The header's line under the section in view is the page's own
(the same scroll handler as its tone), so it needs no GSAP and marks the section with less motion
too, without sliding.

R6.2h adds the private pre-launch build, for showing the homepage with stand-in photographs before
the shoot and never to the public. The stand-ins live in `src/web/placeholders/` (git-ignored but
for its README; outside the `public/` glob, so no build copies them by accident). The `placeholders`
configuration in `angular.json`, used as `production,placeholders`, copies that folder's JPEGs and
swaps `features/home/home-placeholders.ts` (null on the public build) for
`placeholders/home-placeholders.ts`, which `scripts/private-preview.mjs build` writes from the
files it finds: an address for each, null for a missing one. `home-placeholder.ts` holds the token
(`HOME_PLACEHOLDERS`), the stage mapping and the piece that draws one stand-in with its visible
"Placeholder · file" mark (a grey hatch with a second mark where the file is missing); the hero puts
it behind the copy under a scrim and drops the coach's window, the week puts one behind Monday
evening and Sunday (in the pinned panel, crossfading with the stage while the window slot fades; in
each stage's own scene on phones and under reduced motion), and the gyms story puts one above the
Team screen. `HomeHeader` adds `<meta name="robots" content="noindex, nofollow">` whenever the
token holds a set, so both pre-rendered pages of the private build say so themselves. The guard
is `check-prerender.mjs`: a production output must hold no `placeholders/` folder, no text file
that names it, no page that draws a stand-in and no noindex tag (its tests plant each);
`--private` checks the private build the other way round, and `private-preview.mjs` runs it after
its build. `private-preview.mjs serve` answers the build through `serve-built.mjs`'s server with
`X-Robots-Tag: noindex, nofollow` on every response, a visitor's answers for the three API calls
the page makes (or `--api` to proxy a running API), and with `--network` on every interface behind
an HTTP Basic password for a second screen; `scripts/private-preview.ps1` wraps the two.
`playwright.private.config.ts` (`npm run e2e:private`) runs `e2e/private/` against that server,
apart from `npm run e2e`, so the ordinary checks do not pay for a second production build. Nothing
is deployed; a hosted private address waits for the production stack.

The migrated exercise library keeps every request it made before and adds no new one. Its filters
stay server-side and are applied on Apply or Enter only; the list asks for the 100 rows the server is
willing to return (it clamps `take` to 1-100) and says either "N exercises · sorted by name" or
"Showing the first X of N", never a count it cannot show. Archiving now opens a confirmation and only
that dialog's own action calls `PUT /api/exercises/{id}/archive`; a 409 reloads the list and says so
rather than applying stale local state. The exercise editor and its media management are deliberately
untouched — same form, same payload, same calls — and are entered from New exercise or Edit.

## 9. Realtime, jobs, and integrations

**Phase 6B-2A built the persisted model; Phase 6B-2B added the channel over it** — see sections 16 and
17, `docs/adr/0019-persisted-direct-messaging-v1.md` and
`docs/adr/0020-authorized-realtime-messaging-delivery.md`.

`ChatHub` is now a strongly typed hub with exactly three members: `OnConnectedAsync`,
`SubscribeConversation` and `UnsubscribeConversation`. Every domain mutation stays on REST, where the
cookie authentication, antiforgery, idempotency key, optimistic concurrency and authorization stack
already are. An architecture test enumerates the hub's surface exhaustively and asserts every
parameter is a `Guid`, so a client can name a conversation and never a group, a user or a recipient.

One API replica needs no backplane. More than one declared replica requires Redis and refuses to start
without it, because otherwise each frame reaches only the replica that published it. Transport
fallback stays enabled, so a multi-replica production deployment needs load-balancer session affinity.
Redis is a backplane and nothing else: a publish during an outage is lost, the attempt is retried
under `messaging-realtime-backoff-v1`, and PostgreSQL plus catch-up — not Redis — is what makes that
survivable whether or not the retry ever lands.

Commercial notifications persist an outbox item atomically with enrollment/payment state. Each item
retains the tenant time zone used to calculate its UTC schedule and a unique deduplication key. A
completed/cancelled item cannot be dispatched again, and activation cancels a still-pending
payment-required item without deleting its history.

**Phase 6B-1 gives that outbox a reader.** `TB.Gym.Worker` is a separate .NET Worker Service process
— a second composition root, not a microservice — that sweeps due intents on a `PeriodicTimer`,
starting with one immediate sweep, never overlapping ticks, and surviving an unavailable database or
an unmigrated schema by retrying on the next tick rather than ending its loop.

Four facts are kept apart, and the separation is the design: the **outbox item** is a durable
scheduled intent; the **notification** is what one person was actually told; the **delivery attempt**
is one try at one channel; and **read state** is the reader's own act. Provider acknowledgement is
never recorded as read state.

Claiming is PostgreSQL, not application coordination. A short transaction locks due rows with
`FOR UPDATE SKIP LOCKED`, re-establishes eligibility from the authoritative rows, writes a unique
claim token and expiry, and starts an attempt row; nothing external happens while that lock is held.
After that transaction commits, materialization re-establishes eligibility again from authoritative
state in its own transaction. That second check prevents the claim from becoming a durable permission
to send after payment, cancellation, membership, block or other relevant state changes. The
notification row, the successful attempt and the completed outbox row then commit together or not at
all. Every finalization presents its claim token, so a worker whose lease expired cannot overwrite the
newer claimant's result. A crash leaves either a terminal result or a `Processing` item whose lease
expires and is reclaimed, with the interrupted attempt recorded as `Abandoned` before its replacement
is considered — no item can become permanently invisible.

Several replicas are safe because of that, and because the sweep's only global read is a read-only
list of workspace ids: every tenant-owned write happens in a fresh scope after `SetTenant`, so the
`SaveChanges` write-scope guard stays in force. The batch cap is global rather than per workspace.
Workspace selection uses effective due age plus durable last-service history, not tenant GUID order;
equal first shares prevent a busy workspace from taking the budget, and unused shares are
redistributed without exceeding the cap.

In-app delivery is **at least once with an idempotent write**: a unique
`(TenantId, SourceOutboxItemId)` index makes a replay after a crash at any boundary complete the
outbox row instead of writing a second notification. That is a local database property and does not
generalise — a future external provider will be at-least-once with a stable idempotency key and
provider-specific reconciliation, never exactly-once.

Templates are a code-owned, versioned allowlist: no Razor, no HTML, no database-authored markup, no
user-influenced format string, and no client name, price, currency, product, date, identifier or
payload content in any wording. The rendered title and body are snapshotted onto the notification, so
a later template version never rewrites what somebody was already told. The named exceptions are
NOT-006's: a client's name or a workout's name, read by the dispatcher when it writes the in-app row
and filled into the title as plain text in one pass, never kept in the payload. Each template carries
its own version (audit A12 published version 2 of the plan, team and note notices).

Retry is the named `notification-exponential-v1` policy. With the default maximum of six, failures
after attempts 1–5 wait 1m, 5m, 15m, 1h and 6h, and attempt 6 dead-letters. A configured maximum from
7 through 20 repeats the 6h ceiling until that maximum; a lower configured maximum dead-letters at
that attempt. Every started attempt counts, including an abandoned lease, and no replacement may
create maximum + 1. Permanent failures dead-letter immediately. Suppression and dead-lettering are
different terminal facts. A pre-claim suppression starts no attempt; if authoritative state changes
after the claim commits, the already-started attempt remains in history and completes as `Suppressed`.
Tenant owners get a bounded dead-letter view carrying an id, a kind, a channel, instants, an attempt
count and a stable failure code — no recipient, payload, wording or exception. `AccountEmailSender`
and `InvitationDelivery` keep their existing behaviour:
their links carry single-use credentials, which do not belong in a durable replayable queue row, and
ADR 0021 designs the tokenless scheme that would let them join without one. Since Phase 6B-3A this
retry policy, this claim protocol and this dead-letter view all belong to a **channel delivery**
rather than to the intent, so each channel retries, suppresses and exhausts on its own; see section
18. Since Phase 6B-3B one real provider sits behind that owned transport port, with signed provider
events and mailbox suppression; see section 19. WhatsApp is still not implemented. See
`docs/adr/0018-notification-dispatch-and-in-app-inbox-v1.md`.

Media, nutrition data, AI, and payment providers sit behind module-owned ports. Provider
payloads and credentials do not leak into domain objects. AI output is untrusted input: it
requires schema validation, provenance, human approval where appropriate, and normal domain
validation before persistence.

Phase 6B-4A owns the Media storage seam. The local streaming adapter composes automatically only in
Development; non-Development composition uses an explicit unavailable adapter and rejects an upload
before it reserves an object or accepts upload bytes. A readiness check exposes that closed state.

**Phase 6B-4B fills that seam with two providers.** Object bytes live in one private Cloudflare R2
bucket in the EU jurisdiction, reached over S3 through the account's own EU endpoint with the fixed
signing region `auto` and bucket-scoped Object Read and Write credentials from the environment or a
secret store. Upload scanning is a private ClamAV `clamd` over INSTREAM. Delivery stays
API-proxied and authorized per request: no public bucket, no CDN, no presigned URL, no direct
browser upload, no customer-managed or client-side encryption. See
`docs/adr/0024-production-media-storage-and-scanning.md`, whose Prerequisites section is what an
operator needs before switching either adapter on.

`Media:StorageAdapter` and `Media:ScannerAdapter` select them. Naming a provider with a configuration
it cannot use refuses startup, as does selecting the allow-everything Development scanner outside
Development; naming nothing keeps 6B-4A's fail-closed adapters and Degraded readiness entry exactly
as they were. Readiness additionally asks a composed provider whether it answers — a bucket probe for
an object that cannot exist, and a `PING` — because a configured but unreachable dependency refuses
every upload just as an unconfigured one does. It stays Degraded rather than Unhealthy for the same
reason as before.

The durable location `r2-eu-v1` permanently binds one account, one jurisdiction and one bucket, and
the adapter refuses every other location including `local-v1` before making a provider request. It is
not a router and 6B-4B migrates no local object. Repointing that configuration at a different bucket
while keeping the location name would make historical locators name bytes that are not theirs;
nothing in the process can detect that, so moving buckets is a migration rather than a configuration
edit.

A write streams into one pooled 8 MiB buffer, switches to bounded sequential multipart parts when the
content does not fit it, refuses one byte past the allowance, and aborts an interrupted upload from a
single place on a token independent of the request's. The SHA-256 and signature are computed over
exactly the transmitted bytes; the provider's `ETag` is never used for either, and payload signing and
the SDK's default checksum flavours are disabled per request because R2 does not implement them. A
read serves the full object or one bounded range, and the stream handed back owns the provider
response so disposing it releases the connection.

The scanner streams the *stored* object to `clamd` in bounded chunks — no whole-file buffer, no
temporary file. `stream: OK` allows and `stream: <signature> FOUND` refuses, matched as whole
frames; a daemon error, a configured limit, a timeout, a disconnect, a malformed or unterminated
frame and any reply that merely ends in the right word are all operational failures reporting `503`
with every stored object cleaned up. Frames are parsed exactly as sent — `NUL` ends the record, so
nothing is trimmed, a detection must name a signature that is not only whitespace, and a byte
outside printable ASCII is refused rather than decoded into something that parses. One command per
connection means one record and then its close, so bytes after the terminator are refused instead of
ignored. A limit is never a clean result, which is why `compose.yaml` and
`docker/clamav/clamd.conf` configure `StreamMaxLength`, `MaxFileSize` and `MaxScanSize` above the
application's own 500 MiB ceiling. Signature names are never returned, persisted or logged; the
scanner key and a normalized engine/signature version are, parsed from the daemon's version reply
and refused as unusable metadata when it names no engine or no signature revision. The clamd client is owned rather than
taken from a package, because what it decides is bounds rather than parsing.

**Phase 6B-4C adds a read-only observer beside all of that.** A daily bounded pass compares the
objects at the reconciled location with the rows that own them, in two directions: it enumerates
stored objects and asks the database who owns each key, and it walks rows with a live key and asks the
store whether their object exists. It records what it found in `media.InventoryFindings` and stops
there. It deletes no object, clears no locator, marks nothing purged, releases no allowance, writes no
lifecycle configuration and repairs no finding. That is structural rather than editorial: the service
is composed with `IObjectInventory`, which lists and stats, and three narrow ports —
`IMediaInventoryRowReader`, which answers about the three owning tables in values and never hands
back an aggregate; `IMediaInventoryRunStore`, which writes one row, this run's own; and
`IMediaInventoryFindingStore`, which writes findings. It holds no `IObjectStorage`, no `GymDbContext`
and no container. Each of those three was a real hole in turn: a scope factory resolves the storage
port in a line, and a context is the authority to clear a locator or delete an asset row whatever the
code inside says — `dbContext.MediaAssets` plus one `SaveChangesAsync`, both of which the service
already had. The strongest of the three properties is the plainest: a value cannot be saved, so even
a context reached some other way would find nothing tracked to write. An architecture test asserts
the constructor — no context, no general persistence member, no queryable or context returned, no
mutable media aggregate returned from anywhere including inside a `Task` or a list — and a PostgreSQL
test asserts the consequence, driving a run that opens findings across both passes and a second that
resolves them, then proving every media row's `xmin` is unchanged. `xmin` is PostgreSQL's own record
of the transaction that last wrote a row, so a repair that restored the previous column values would
still fail it, and the check covers the two adapters that do hold a context rather than only the
service. A missing object never tombstones a row and a failed provider call is never read as an
absence. See `docs/adr/0025-media-inventory-reconciliation-and-retention-operations.md` and
`DOMAIN-RULES.md` MED-012.

Only canonical application locators at that one location are reconciled. A key outside the grammar, or
one naming no workspace, is counted on the run and never attributed — a finding is a tenant-owned row
and such an object has no tenant to own one — and rows at another location, `local-v1` included, are
counted as unreconciled rather than probed. Where the leased purge sweep or the ingest reservation
lease already owns a row, the pass observes and stays out of the way; the one thing it adds there is a
`CleanupStuck` finding after repeated failures over a day, which changes no retry schedule and is the
alerting ADR 0014 deferred. `PurgedObjectStillPresent` is distinguishable from an object nobody has
ever heard of only because scan evidence survives a purge and still names the exact object the cleared
key used to address.

`media.InventoryRuns` is not tenant-owned, because a run describes a store rather than a workspace. It
carries the lease, both resume cursors, the counters and the failure counts, and `Completed` is
reachable only when both passes finished with no outstanding page failure — enforced in the domain and
by a check constraint — because "it found nothing" from a pass that could not read everything is a
different statement from the same words after a complete one. A failed page leaves its cursor
untouched so the page is re-read rather than stepped over, and re-reading it clears the outstanding
failure: nothing was skipped, so the run has as much right to finish as one that never failed. The run
keeps a total that says the failures happened, and consecutive failures still fail it. A pass that
spends its budget hands the run back with its cursors intact; a run older than a day is abandoned
rather than resumed on a cursor the store may no longer honour. A listing that says there is more
behind it and hands back no usable cursor, that cannot advance, or that omits an object's key, length
or modification instant is a provider failure rather than the end of the enumeration — every one of
those fails open if it is guessed at, a missing length as a mismatch and a missing instant as an
object old enough to be an orphan.

One unfinished run per location, by partial unique index plus a lease token, so several replicas may
run the loop and only one does the work. The lease bounds the work rather than describing it: no
remote call is started without enough of it left to finish inside, each call carries the remainder as
its own deadline, and ownership is re-checked inside every transaction that writes a finding or moves
a cursor — so a worker whose lease was taken while it was probing writes nothing. No storage call
happens inside a database transaction.

Findings are opened, re-observed and resolved, never duplicated and never deleted; the partial unique
index over unresolved findings is what makes a resumed or concurrent pass converge on one row, and one
object claimed by several rows is one finding rather than a constraint violation. A run counts one
observation per finding however often it replays a page, so a single run can never make a condition
look established. **No pass resolves anything.** Only a run that completed both passes resolves the
findings it did not observe again, which is the only evidence that separates "the condition is gone"
from "this pass stopped early" — and an object that vanished from the store, whose finding nothing
enumerates or probes any more, is reachable in no other way.

Resolution is the third bounded phase of a run rather than something a completing run does all of at
once. How many findings a location has is a property of how wrong the deployment is — the
substitution above makes every object unowned and every row missing together — so a fixed number of
findings is closed per transaction, a fixed number of those runs per pass, the lease is checked
between them and never extended to fit more in, and nothing larger than one batch is materialised. A
pass that spends either bound hands the run back still `Running` with every batch it closed
committed; the next tick resumes without a cursor, because closing a finding removes it from the
query that finds the next one. `Completed` requires that phase to have finished as well, in the
domain and in the check constraint, and what marks it finished is a bounded look for one finding
still standing rather than a batch that happened to close fewer rows than it asked for. The count of
what was closed commits with the rows it closed, so a pass that dies between batches neither loses
one nor counts one twice.

Bucket lifecycle stays an operator prerequisite rather than code: one rule aborting incomplete
multipart uploads after a day, applied by hand with an Admin credential the application never holds,
and no object-expiration or storage-class rule without a future ADR. The runtime credential stays
bucket-scoped Object Read and Write, which already permits the listing this needs. Operator surfaces,
alerting, restore, force-purge and any repair authority remain deferred.

All three of these phases are accepted code, and none of them is a deployed production setup. The
bucket, the bucket-scoped credential, the manual abort rule, the two written agreements the code
cannot enforce, the private `clamd` and its signature feed, and a named reader for
`media.InventoryFindings` are external steps this repository never performs; `LAUNCH-CHECKLIST.md`
carries them unchecked with the evidence each one needs. A deployment that has done none of them
composes the fail-closed adapters, refuses uploads before accepting bytes, and reports media as
Degraded, which is the designed state rather than a fault.

Every stored object has a durable provider-neutral `(location, key)` locator. `MediaAsset`,
`MediaAssetDerivative` and a live `MediaIngestObject` retain the location that produced the bytes,
so changing the current write adapter cannot redirect an existing read or purge. The Phase 6B-4A
migration truthfully backfills pre-existing local objects as `local-v1`. A key is a canonical
relative name — the row's own tenant as a 32-hex first segment, then lower-case unreserved segments,
no dot segments, none dot-terminated — enforced by `StorageObjectLocator` and a matching PostgreSQL
check on all three media tables, so a stored key cannot name another tenant's object through either
separator form, nor alias to another key's object on a case-insensitive store. The owned
storage contract serves either the full stream or one bounded byte range and returns the total object
length; the Media module contains no provider SDK vocabulary. Content authorization completes before
a storage read opens, including a rendition request.

Scan evidence is bound to the exact locator and SHA-256 of the bytes inspected, along with the
scanner identity, version, instant and outcome. An asset or derivative cannot publish without
allowed exact evidence. Historical rows without evidence are represented as `LegacyUnavailable`,
not fabricated as scanned; new writes cannot introduce that state. A scanner that returns unusable
metadata is an operational failure reported as `503`, not a rejected file. Refused bytes keep their
Complete/Refused evidence through tombstoning and purge so they are reclaimed, and the access and
content paths decide on the scan outcome rather than status alone, so they never become readable.

Retention processing remains a minimal in-process `BackgroundService`, not a job platform. A short
transaction claims one due asset or ingest row with a random token and lease, taken immediately
before that item's own deletion and dated by a clock read at that moment, and commits before any
storage deletion. Derivatives are deleted before the original outside a database transaction; a
separate short finalization transaction accepts only the current claim token. An expired lease is
reclaimable and a stale claimant cannot finalize or fail a newer claim. A storage failure leaves the
row due and quota-counted for the next sweep rather than being re-offered inside the failing one, and
quota is released only after confirmed deletion. The same sweep first
reclaims due incomplete-ingest reservations, including a crashed pre-write reservation after its
15-minute lease. Storage allowances count originals, derivatives, tombstoned bytes still on disk,
and non-purged ingest reservations; they exclude only confirmed purges and are checked and committed
inside one transaction holding a transaction-scoped advisory lock keyed on the workspace. Admission
orders concurrent durable reservations by creation instant and id, avoiding symmetric rejection when
exactly one valid upload fits without weakening the hard limit. See ADR 0023.

## 10. Operations and scaling

The API emits structured JSON console logs and exposes:

- `/health/live`: process liveness, no database dependency;
- `/health/ready`: PostgreSQL connectivity;
- `/openapi/v1.json`: development OpenAPI document.

Production configuration comes from environment variables or a secret manager. Secrets,
connection strings, uploaded files, and local databases are not committed.

**Forwarded headers are opt-in and name their edge.** `X-Forwarded-For` and `X-Forwarded-Proto` are
request headers, so they are the caller's invention until the address the connection came from says
otherwise. `ReverseProxy:Enabled` is that decision and defaults to false, which is correct for a
directly reachable deployment: the headers are then not read, not stripped and not acted on.
Enabling it requires at least one `ReverseProxy:TrustedProxies` address or
`ReverseProxy:TrustedNetworks` CIDR entry, and startup refuses an enabled deployment that names
neither — accepting forwarded headers from nobody is not a safe default but a silent one, because
the per-address rate limiters (public authentication and the provider webhook) then partition every
caller in the world onto the proxy's single address and go on looking like limiters. Refused for the
opposite reason: a zero-length prefix (`0.0.0.0/0`, `::/0`), which is "trust everyone" written as
data, and the unspecified address in either list and in either notation — `0.0.0.0` and `::` as
proxies, `0.0.0.0/32` and `::/128` as networks — which names no proxy at all.

How wide an accepted network may be is deliberately not policed: a minimum prefix length would be an
invented rule about somebody else's topology. Prefer an exact `TrustedProxies` address wherever the
edge has a fixed one; a network is for an edge whose address is assigned rather than fixed, and it
should be as small as that deployment allows.

The framework's own defaults — measured as `KnownProxies = [::1]` and
`KnownIPNetworks = [127.0.0.0/8]` — are added to and never cleared. Clearing them does not narrow
the trusted set, it removes the check entirely and believes any caller. The consequence to hold is
that loopback is trusted before configuration adds anything, so the API is bound to a private
interface and is never reachable directly from outside the deployment. The forward limit stays at
one hop, which is what makes a spoofed header harmless behind an edge that appends: nginx's
`$proxy_add_x_forwarded_for` puts the address it actually accepted the connection from last, and the
last entry is the one taken. More than one hop in front of the API is a separate decision and is not
configured here.

Docker persists local uploads and ASP.NET Core Data Protection keys in separate named
volumes. Multiple API replicas must share an external key repository and object storage;
container-local files are never a horizontal-scaling design.

**Single-server production (commercial Step 4).** `compose.production.yaml` runs everything on one
Linux host; `docs/GO-LIVE.md` is the owner's runbook. Only the Caddy edge publishes ports: it
obtains the certificate, sets HSTS, answers 404 for `/health` and `/openapi`, and sends `/api` and
`/hubs` straight to the API, so the API trusts exactly one proxy — the edge's fixed address — and the
one-hop forward limit holds. The one exception since R6.2g is the Talk-to-us form's path,
`/api/website/contact-requests`, which the edge sends through the web container first: nginx reads
the visitor's address from the edge's `X-Forwarded-For` (`set_real_ip_from` the edge's address),
applies its own allowance (`limit_req`, six a minute with a short burst, 429 beyond it) and passes
the request on to the API, which therefore trusts the web container's fixed address as a second proxy
(`ReverseProxy__TrustedProxies__1`). nginx also proxies Plausible's site script and events under
`/stats/` to plausible.io, resolved at request time through Docker's resolver so the container
still starts offline; the script is cached for five minutes. Every other path keeps its one hop. A one-shot `migrate` container runs the EF bundle before the API and
Worker start. In Production both processes refuse development settings no adapter owns
(`ProductionSettingsGuard`): seeding, migrate-on-startup, a localhost public origin, non-HTTPS hub
origins and Npgsql error-detail or parameter logging. The `backup` container dumps PostgreSQL nightly,
encrypts it to the owner's age public key, uploads it to an S3-compatible bucket, keeps 30 days and
pings an optional heartbeat; `restore.sh` restores into a new or empty database in one transaction.
The data loss window is up to a day. Operators run `platform-admin`, `send-test-email`, `video-titles` and
`house-library` as `dotnet TB.Gym.Api.dll` subcommands inside the API container.

Scale in this order:

1. Tune queries, indexes, payloads, and object delivery.
2. Run stateless API replicas behind a load balancer and use managed PostgreSQL/object
   storage.
3. Add a separate worker process, outbox, and SignalR scale-out when needed.
4. Partition very large append-only tables such as messages or measurements only after
   observed volume supports it.
5. Extract a module into a service only when it needs independent scale, ownership, release
   cadence, or isolation. Give the service ownership of its data and accept asynchronous
   consistency explicitly.

### Source encoding: settled, do not re-investigate

Measured in Phase 6A-6 and recorded so this is not opened a third time.

**`base44/` is mojibake-corrupted: 37 files, and it stays that way.** They carry the full
signature — `â€` sequences from UTF-8 em dashes and curly quotes decoded as CP1252, `ðŸ` from
mangled emoji, `Â` prefixes, and a BOM in all 37. The corruption is present in the initial commit
`a256840`, the only commit that has ever touched `base44/`, so it was imported already broken and
predates this repository's own code. It is double-encoded but _well-formed_ UTF-8, which is exactly
what the PowerShell 5.1 ANSI round-trip produces: corruption that compiles and reviews clean.
`base44/` is a preserved legacy reference, so it is deliberately not rewritten.

**The project's own source is clean.** A repository-wide scan of tracked non-`base44` source found
zero invalid UTF-8, zero mojibake signatures, and every tracked `.ps1` file pure ASCII. BOMs on
SDK-generated .NET files are the SDK's own convention, not corruption.

Two earlier sweeps reported this wrongly, both because of the measuring tool rather than the files.
`LC_ALL=C grep -P` **errors out** ("-P supports only unibyte and UTF-8 locales") and, piped to
`wc -l`, reports zero as though it had found nothing; and byte escapes like `\xC3\x82` in a
`git grep -P` pattern match those code points as characters, not as raw bytes. Verify encoding by
decoding the file and inspecting code points — `Buffer.compare(Buffer.from(text,'utf8'), buf)` for
validity, and a search for `â€`/`ðŸ`/`Â`+continuation for mojibake — never with a byte-class grep
under a C locale.

## 11. Testing strategy

- Domain tests cover formulas, state transitions, intervals, and access rules.
- Architecture tests protect dependency and ownership boundaries.
- API integration tests cover HTTP behavior, authentication, tenant isolation, antiforgery,
  PostgreSQL constraints, and concurrency.
- Angular tests cover stores, guards, interceptors, and critical feature interactions.
- A feature's primary action is tested through its rendered controls, not by calling the
  component method behind it. `src/testing/dom.ts` addresses a control by the caption a user reads
  (or its `aria-label`), drives it with the event that kind of control actually reports, and
  settles change detection across the passes Angular's forms pipeline needs. A spec that calls the
  method proves the method; only a spec that drives the control proves the screen is wired to it.
- Container-backed tests use real PostgreSQL for behavior SQLite cannot reproduce, including
  ranges, exclusion constraints, case handling, and `xmin`.
- Every production incident involving an invariant should produce a regression test.

Phase 2 adds domain state-machine tests, Angular commercial contract mapping, and real
PostgreSQL workflows covering unpaid/paid access, payment history, renewal, overlap races,
simultaneous identical assignment/payment retries, non-conflicting services, stale writes,
currency snapshots, notification idempotency, append-only triggers, and relationship
isolation when one identity is a client in two workspaces.

Phase 3 adds fixed-reference domain tests for snapshot isolation, exertion, estimators,
rounding, progression, substitutions, dates, and media signatures. Its PostgreSQL HTTP test
runs the real coach-to-client workflow. Focused scenarios separately verify lifecycle and
same-date replacement, coverage boundaries and atomic progression rejection, overlap races,
multi-workspace notes, entitlement expiry, private browser media grants, tenant isolation,
stale/double progression, and the bounded `Today` SQL shape. The release check sets
`TB_GYM_REQUIRE_POSTGRES_TESTS=true`; an unavailable PostgreSQL environment fails rather than
being reported as a passing integration run.

Phase 6A-4 closes the blindness that let a dead Assign button ship behind a green suite: before it,
18 Angular spec files existed and only 6 touched the DOM, with 8 of 13 features carrying no spec at
all. It adds 21 spec files covering auth, invitations, commercial, clients, workspace, profile,
account, nutrition, and training, each driving the real controls of that feature's primary action
and asserting both that the action becomes performable and that it calls the API with the right
payload. Every added test was proven to fail against deliberately broken wiring before being
accepted. The pass found two dead controls in the commercial screens, both fixed.

Checkpoint counts on 2026-08-21 are intentionally separated: 63 tests repository-wide
(29 domain, 1 architecture, 16 PostgreSQL API integration, 17 Angular); 31 are Phase 3
specific (12 domain, 8 PostgreSQL integration, 11 Angular); and 19 focused tests were added
by the remediation pass (5 domain, 7 PostgreSQL integration, 7 Angular). The required full
PostgreSQL run executed all 16 integration tests with zero skips. A separate headless-Chrome
acceptance run exercises the live Angular/API/PostgreSQL stack, native protected media,
coach cancellation/replacement, multi-set drafts, completion, responsive layout, tenant
denials, grant tampering, and clock-driven grant expiry.

## 12. Phase 2 commercial flow

```text
CoachingProduct
  -> immutable ProductOffer (duration + money + features)
  -> ClientEnrollment (dated commercial snapshot)
       -> EnrollmentEntitlement coverage rows
       -> append-only PaymentRecords
       -> idempotent NotificationOutboxItems

ClientProfile + TenantMembership + ClientEnrollment
  -> ICoachingFeatureAccessService
  -> FeatureAccessDecision
```

Renewal always creates another enrollment. A fixed-duration enrollment is fully paid only
when same-currency receipt operations equal its snapshotted price. Partial payments remain
historical but grant no proportional access. Refund/reversal operation names and provider
ports exist for forward compatibility; their business workflows are not implemented in
Phase 2. See ADR 0005 and ADR 0006.

## 13. Phase 3 training flow

```text
Exercise Library + coach media
  -> the coach's own ProgramDraft (autosaved, unchecked shape; TRN-024)
  -> Publish: immutable ProgramTemplateVersion
  -> assignment command + one Training enrollment + explicit start/time zone
  -> deep TrainingMesocycle snapshot + WorkingMaxSnapshots + ProgramExerciseInstructions (first copy wins)
  -> date-derived Planned/Active or audited Completed/Cancelled lifecycle
  -> published/date/reveal availability
  -> WorkoutExecution prescription snapshot
  -> separate SetPerformance actuals + authored notes + completion
```

One enrollment can authorize several sequential mesocycles and can temporarily authorize
none. The template, assigned mesocycle, and workout execution are intentionally three
different historical layers. Progression is a reviewed, hashed append operation, and global
strength changes never rewrite a captured program. A completed workout remains available in
the dated client view on its scheduled day so terminal mesocycle state does not erase the
just-completed prescription/performance comparison. See ADR 0007.

Notes plan N6a adds a sixth weight choice, `LastTimeStep` (TRN-032, ADR 0040). The set's step
(`LoadStep`) rides on `training."ProgramTemplateSets"` and `training."SetPrescriptions"` beside its unit
and optional starting weight (`DirectLoad`), held by their widened `CK_*_LoadStrategy` checks and a
`CK_*_LoadStep` each; starting a workout copies the choice and the step into
`training."WorkoutSetPerformances"`, where `protect_workout_set` keeps them unchanged. Assignment, the
week copies, Build next block and Edit weeks carry the step and treat the starting weight as a typed
weight, never worked out from a max or rounded; nothing in Training adds the step on its own.

Notes plan N6b adds where a lift stands, `LastTimeStep` v1 (STR-019, ADR 0040). `LastTimeStepRule` in
Training is a pure rule: input records in, an answer out, no database and no clock. In Infrastructure,
`TrainingApplicationService.Standings.cs` reads the coming step sets and, only when there are some, the
client's workouts of those lifts (two queries at most); the coach's program, mesocycle and logged workout
reads carry the answers as `LiftStandingView`, on `CoachClientProgramView`, `TrainingMesocycleView` and
`CoachWorkoutDetailResult`. The client's reads share `ClientWorkoutView` with the coach's workout read and
never carry them, and nothing is written.

Notes plan N6c adds applying a weight (STR-020, ADR 0040). `POST /api/training/clients/{clientProfileId}/
lift-weights/apply` reads the answers again, writes through `TrainingMesocycle.ApplyLiftWeights` (the set's own
weight, the rule's key and version in its calculation fields), so the program's version moves on, and records
each lift in `training."LiftWeightApplications"`: append-only, its sets and sessions named by id with no
foreign key, one row per idempotency key and lift. The client's reads (`/me/today`, `/me/upcoming`, and the
coach's workout read, which shares the view) build `ClientExerciseView.WeightNote` from a writing's latest
record in one query, made only when a set of the read carries the rule's key.

Notes plan N6d moves the standings read into `LiftStandingsReader` (Infrastructure), batched over clients: the
Training tab's reads call it for one client with the whole history, as before, and Coach Today's attention (CLI-018
v8) for every client in scope, with each lift's last 15 days and the workouts before them only where
`LastTimeStepRule.RecentSettles` says those cannot settle the typo guard. Clients' `CoachAttentionPolicy` sees only a
count, since a module never references another.

Critique B19 adds `training."ClientProgramVisibilities"`: one row per client once a coach has chosen
"Can see finished programs" (TRN-031), no row meaning the default, so the migration moves no data. It is
Training's, not a column on `clients."ClientProfiles"`, so the client's record and its version stay out of
it, and the client's program and share-card reads meet it through one query, `FinishedProgramsShownTo`.

R4.2a adds `training."ProgramDrafts"` (ADR 0033): one working copy per person and program, plus
programs not published yet, each tied to its owner's membership. The builder writes it a moment
after each change, carrying the row version so two tabs never overwrite each other; its content is
JSON with only its shape checked. Publish runs the same checks as any save, creates the next version
and deletes the draft in one transaction. Drafts are private to their owner, never reach a client,
and are blocked like any staff write while the workspace is read-only. Publishing a draft is the API's
only way to make a program or a version: the direct template writes the builder used before drafts
are gone (audit INV-12), and only the demo workspace generator still calls the service's one-step
create.

R4.2b shares `ProgramSetsEditor` between the grid and session sheet. Publish previews a read-only
copy of the draft's client-visible prescriptions; only confirmation calls the draft publish API.
The preview hides unshared weeks and leaves dates and calculated loads to assignment.

## 14. Phase 6A check-in flow

```text
CheckInForm lineage
  -> draft CheckInFormVersion (stable QuestionKey per question)
  -> publish freezes the version, its questions and its options at the database
  -> CheckInAssignment pins one published version + one client + workspace-local due date
  -> CheckInResponse (one per assignment): Draft -> Submitted -> Reviewed, one way
  -> typed CheckInAnswer rows + CheckInAnswerChoice rows FK'd to that version's own options
  -> append-only CheckInResponseEvent for submit and review
  -> comparison: read-side projection over two responses, aligned by QuestionKey
```

The form, the published version, the assignment and the response are four deliberately separate
layers. A version is the unit of truth: publishing freezes it, and an assignment resolves the exact
version it named rather than the lineage's latest publication, so a later version can never change
what a client was asked or what a submission means.

Snapshotting is by immutability rather than by copying. An answer stores no question or option text;
a submission renders its original wording by reading the frozen version's rows. The answer chain is
held by composite foreign keys that carry each parent's discriminating columns, so answering a
question of another version, or selecting an option belonging to another question, is refused by
referential integrity rather than by application code.

Drafts are lenient and submission is strict, validating the whole response in one pass and returning
every failure together. Review is a state change plus an append-only event and never touches an
answer. Comparison stores nothing, aligns by `QuestionKey`, carries each side's own wording, and
reports a one-sided question explicitly rather than as an empty answer. No answer is interpreted:
there is no score, rating, adherence measure or trend over check-in content.

The Angular surface under `/checkins` is the coach's form library (`forms`, cards since audit A14b),
each form on its own page (`forms/:formId`, `forms/new`), and the client's own answering screen
(`me`). A form's page renders the version clients are sent as read-only text and offers a derived
draft ("Change the questions") instead of an edit; Publish saves what is typed first, each write on
its own token, and the name and description are renamed in a sheet on the form's own token. The
answering screen saves an incomplete draft freely and blocks only submission. Every rule the screens
enforce is a duplicate of a server rule, never the only copy. The library's one read
(`GET /api/checkins/forms`) carries each form's question count (the version clients are sent, else
the draft) and when it was last published, for the cards and the assign sheet.

A refused read is rendered from the `accessReason` the 403 carries, in the audience's own words,
and it replaces the list it was refused rather than sitting above an empty one — a client who may
not read their two submissions is never told they have none, and a blocked coach is never told
nothing was assigned. Only an unexplained failure falls back to a generic error.

An unsubmitted draft is private to the client writing it. The coach's read returns the response, its
status and its dates with no answers and an explicit `AnswersWithheld`, decided once in the backend
mapping rather than by the screen; the client's own read is complete. The coach's assignment list
carries each response's status so the screen needs no per-assignment read (one assignment is read
with its response, `…/assignments/{assignmentId}/response`, the only single read since audit INV-12),
and every asynchronous result on that screen checks which client it was requested for before it
writes anything, so a reply that arrives after the coach has moved on is discarded rather than shown
under the wrong name.
Due-date validation reads the workspace's own `currentDate` from `GET /api/workspace` rather than
deriving today from the browser clock, which is a different calendar around midnight.

R4.3 moves the coach's reading and review into the client's record (C5), on the same endpoints:
`/clients/:clientId/checkins` lists them by workflow state and `/clients/:clientId/checkins/:assignmentId`
is the review. It asks the comparison projection for this check-in beside the same form's previous
one; the screen marks a row whose two answers differ, as equality only (CHK-010). The weight and
progress photos beside it come from the progress dashboard for the 12 weeks up to the day it was
sent, shown by their own dates because no file belongs to a check-in (ADR 0016). The reply is an
ordinary message in the coach's conversation with the client, sent before the review when both are
asked. Since audit A14b assigning is in the record too: Assign a check-in on that list opens a sheet
(a published form and a due date on the workspace's calendar), and the old `/checkins/clients` page
is gone; its address redirects to the client's Check-ins it named, or to Clients.

Critique B3b adds the one read across clients, `GET /api/checkins/to-review` (staff), where Check-ins
opens: every sent, unreviewed check-in of the caller's current clients whose plan includes check-ins
now, oldest first, at most 500 with the total, and nothing a client typed. A Coach's and the Owner's are
the clients they coach (`CoachClientScope.StaffUserIdAsync`, C8), each with its coach's name (CHK-014).

See ADR 0017 for authoring and ADR 0016 for responses.

## 15. Phase 6B-1 notification flow

```text
commercial event
  -> NotificationOutboxItem (durable scheduled intent, tenant time zone, deduplication key)
       Pending -> Processing -> Dispatched | DeadLettered, or Cancelled from either
  -> Worker sweep: FOR UPDATE SKIP LOCKED, eligibility recheck, claim token + lease
        -> NotificationDeliveryAttempt (per channel, per attempt, immutable once completed)
  -> post-claim eligibility recheck, then versioned code-owned template rendered once
  -> Notification (tenant-owned snapshot for one recipient)
  -> ReadAtUtc (the reader's own act, never a provider acknowledgement)
```

The Angular surface is one lazy route at `/notifications`, offered to every active member whatever
their role, plus an unread badge in the topbar. The badge and the inbox are both scoped to the
recipient-and-workspace pair: whenever that pair changes, both are cleared _before_ anything is
fetched, and every asynchronous reply — list, Load More, unread count, mark-read success and
mark-read failure — checks which pair it was asked for before it writes. Without that, a slow reply
for the workspace the user has just left lands on top of the current one. Marking a notice read is
the root `NotificationStore`'s write, not the page's, so following a notice's link cannot cancel it
while the antiforgery token is on its way (audit WEB-2); it still belongs to the pair it was asked for.

Load More advances its server offset by the number of server rows consumed, not the number of unique
rows rendered. An insertion between pages can make adjacent pages overlap; de-duplication keeps DOM
keys unique while the consumed offset still advances until the bounded result set is exhausted.

Unread is carried by a border weight, a marker glyph and the word "Unread", never by colour alone,
and the badge count is announced in words beside the link rather than left as a bare number. Marking
read is idempotent and is the only write the screen makes. There is no polling and no SignalR in this
slice: an in-app notification is passive persisted state, read when the screen is opened.

The dead-letter view is owner-only, bounded and paginated, and returns identifiers, a kind, instants,
an attempt count and a stable failure code — never a recipient, a payload, rendered wording or an
exception. See ADR 0018. Since audit A15a the owner reads it on Settings › Undelivered notices, 25 at a
time, each kind and code in words and the times on the workspace's clock; the page sends nothing again.

## 16. Phase 6B-2A persisted messaging flow

```text
coach opens a direct conversation with a linked client
  -> Conversation (TenantId, ClientProfileId, CoachUserId) — at most one, ever
       + exactly two ConversationParticipants (one Coach side, one Client side), immutable
  -> send: row lock on the conversation allocates the next Sequence
       -> Message (no body) + immutable MessageRevision 1 + activity update + spent idempotency key,
          all in one transaction
  -> edit: append MessageRevision n+1, bump CurrentRevisionNumber, stamp EditedAtUtc
  -> remove: one way, SenderRemoved or CoachModerated, plus an append-only MessageDeletionEvent
  -> read:  the participant's own LastReadSequence, monotonic, clamped to the newest committed
```

Persistence comes before delivery, and the reason is the same one Phase 6B-1 gave for notifications:
a channel built first can send and cannot say what was sent, to whom, or whether anybody saw it. A
chat that exists only in a socket frame is additionally lost by the first disconnect, and edit,
removal and moderation are properties of a stored message that a channel cannot express.

**Two separate requirements gate every operation**, and both must hold: an explicit
`ConversationParticipant` row, and a current `CoachingFeature.Messaging` decision for the
conversation's client profile. Workspace membership grants neither, so another Owner or Coach of the
same workspace is refused exactly as a stranger is — `404`, indistinguishable from an unknown
conversation and from another workspace's. A known participant whose entitlement is denied receives
the ordinary `403` carrying its stable reason and no content. Nothing is deleted to produce a
refusal, so restoring access restores the thread.

**One lock order, everywhere.** Every command takes a transaction-scoped advisory lock on
`(TenantId, IdempotencyKey)` first, rereads the command record from committed state, and only then
takes an aggregate lock. Locking only the aggregates was not enough: one key presented against two
conversations, two client pairs or two command types shares no aggregate, so nothing serialized it,
and concurrent identical edits or removals collided on the message's `xmin` and were told their
version was stale when they should have been replayed. With the key lock in front, an identical retry
replays the original result and a reused key carrying different content receives the stable conflict
— never a unique-constraint violation surfaced as a server error.

**Sequences are allocated under a row lock**, not by `MAX(sequence) + 1`. The allocator is a column
on the conversation, incremented inside the sending transaction under `FOR UPDATE` — the second lock,
after the key — so committed sequences are unique, gap-free and in commit order, and a rolled-back
attempt returns its number rather than leaving a hole.
`UNIQUE (TenantId, ConversationId, Sequence)` is one guarantee behind it. Database triggers also
require a conversation to start with an empty sequence, restrict each allocator update to one
position, require an inserted message after sequence one to have its predecessor, and assert from
both sides at commit that `(LastSequence, LastMessageId)` names the highest stored message. Raw SQL
therefore cannot manufacture an unread position or commit a message beyond the durable tip.

**A message body never lives on the message row.** Bodies are append-only `MessageRevision` rows and
the message names only which revision number is current, resolved through
`(TenantId, MessageId, RevisionNumber)` — a key that already contains the tenant and the message, so
pointing at another workspace's revision is not expressible rather than merely refused, and no
circular foreign key is needed. A deferred constraint runs from both the message root and every
inserted revision, so the stored rows must be exactly the contiguous chain
`1..CurrentRevisionNumber`; neither a missing current revision nor an unreferenced future revision
can commit. Removal is one way, comes in two distinguishable kinds, keeps the
message in place with no body, and is recorded as an append-only event carrying the actor, the
instant, the reason and the revision number at the time. A moderator removes and never edits.

**Read state belongs to the participant**, never to the conversation and never to a delivery
outcome. The cursor only moves forward, is advanced under its own row lock so concurrent advances
resolve to the greater sequence, and a sequence beyond the newest committed message is **clamped**
down to it rather than refused — a message committed between rendering and reporting is a race, not a
caller error. A deferred constraint trigger refuses a raw write that would push the cursor past the
conversation's newest committed sequence, which would otherwise silently hide the next message.

**Authorization is resolved before the payload is validated**, on every conversation operation and in
the conversation listing. Answering a malformed request differently from a well-formed one is an
oracle for whether an identifier exists, and fetching an unavailable conversation's bodies before
filtering them out of the response is not the same as never fetching them.

Both lists are keyset-paginated: conversations by `(LastActivityAtUtc, Id)` with both cursor halves
required, and history by sequence, retrieved newest-first for the index and returned oldest-first for
the reader.

The Angular surface is one lazy route at `/messages` for every active member, plus a **separate**
unread badge in the topbar. Message unread and notification unread are counted and shown apart: one
is a workspace event somebody scheduled, the other is a person waiting for a reply, and a single
badge summing them could be neither explained nor acted on. Every piece of state on that screen
belongs to one account, one workspace and one conversation; all three are cleared before anything is
fetched when any of them changes, and every asynchronous reply — list, history, send, edit, delete,
moderation, read cursor and unread count — checks which of the three it was asked for before it
writes. Phase 6B-2B added realtime delivery to that screen;
there is still no polling.

R2.5a redraws that screen as a chat (M7; the coach's C6 reuses it) with no contract, key or read
rule changed. Day groups, runs and the "New messages" line come from the pure `chat-timeline.ts`,
in the reader's local days; the line is fixed when a thread loads, so it outlives the cursor move.
A client with a single conversation lands straight in it. There is no Refresh button: only an offline
channel offers a manual check, shown after three failed reconnects or when the browser says it is
offline (NCM-14). The read cursor moves when a thread is loaded and shown, and when a message arrives
live in the open thread of a shown tab while the reader is at its newest message; otherwise it waits
until they scroll to it or come back to the tab, and the badge, the row and the thread's status say
the same (NCM-4, MSG-009). A live list refresh never clears a refused send's sentence (VER3A-NEW-1),
and a stale-version 409 re-reads the message and retries once only while it is unchanged (NCM-12). The client's dock publishes its
host's height (the dock, the gap under it and the safe area) as `--tb-client-tabs-block-size`
(`shell/client-tabs-block-size.ts`, carried by the dock and by its empty frame), so the composer can pin
above it; while pinned the composer, like the check-in review's bar, draws the page's tone from its foot to
the window's foot, so nothing of the page shows under the dock. The coach's top bar
publishes its height the same way (`--tb-topbar-block-size`, `shell/coach-topbar-block-size.ts`, carried by
the bar and by its empty frame since R9.1a), so the thread header sticks below it (a phone draws no bar since
R9.3b, so nothing is published there and the header sticks at the top); the client's check-in review pins its send bar above the tab bar the same way.

R3.5b gives the coach's side of that screen (C6) a search and filters (MSG-022) on the same list
endpoint: `filter` (All, Unread; AwaitingReply went in critique B3b) and `search` (names only). A filter
or a search, and the first page's counts, classify the caller's whole list in a fixed number of queries —
feature access for every client in one batched evaluation, then unread and the marks only for the
conversations that pass — and page the matching identifiers by the same `(LastActivityAtUtc, Id)`
cursor in SQL, so the order and tie-breaker are the plain list's. Since B3b a participant's row in
`messaging."ConversationParticipants"` holds `MarkedUnreadAtUtc` beside its read cursor: `POST
/api/messaging/conversations/{id}/unread` sets it under the cursor's row lock, the next read report clears
it, and each row says `IsMarkedUnread`. Beside the thread, the coach reads the client's page read (`GET /api/clients/{clientId}/overview`),
which now also names the plan and carries the last finished workout. The `/messages` route is
`REDESIGNED`, so the chat follows dark mode on both sides.

R3.5c adds saved replies (MSG-023): `messaging."SavedReplies"`, owned by Messaging, keyed to the
membership `(TenantId, OwnerUserId)` → `tenancy."Memberships"(TenantId, UserId)` and filtered by tenant,
behind `/api/messaging/saved-replies` (list, add, `/{id}/edit`, `/{id}/delete`; Owner and Coach) and
`SavedReplyService`, which narrows every read and write to the caller. In the web app the composer's
Saved replies opens `SavedRepliesSheet` (feature-local `SavedRepliesApi`, so nothing joins the initial
bundle); a chosen reply is appended to the draft, never sent.

Message bodies, revision bodies, moderation reasons, names and addresses reach no log, analytics,
exception or operational view. See `docs/adr/0019-persisted-direct-messaging-v1.md`.

## 17. Phase 6B-2B authorized realtime messaging delivery

```text
REST command (cookie, antiforgery, idempotency key, concurrency, authorization)
  -> one transaction, on the conversation row lock:
       message / revision / removal state  +  RealtimeEvent (content-free, next event position)
       + one RealtimeRecipient per explicit participant  + spent idempotency key
  -> API-hosted sweep, per replica:
       FOR UPDATE SKIP LOCKED  ->  claim token + lease  ->  RealtimeAttempt (started)
       -> re-read authorization from PostgreSQL
            denied  -> suppress with a stable code; no body is ever loaded
            allowed -> materialize the caller-specific safe projection
       -> IHubContext -> in-process manager, or Redis backplane across replicas
            full event   -> tenant + conversation + user group (open thread merges it)
            invalidation -> tenant + user group        (closed thread refreshes its row)
       -> finalize: attempt Published, recipient Published
  -> browser: subscribe, then catch up, then acknowledge what it actually merged
       POST /realtime-acknowledgements -> append-only fact, and nothing else
            -> read back as the message's delivery state; the message row is untouched (NCM-12)
```

**The channel is a convenience over a record that is already correct without it.** PostgreSQL commits
before anything is sent, and a SignalR or Redis failure afterwards cannot roll the command back,
cannot turn a settled idempotent retry into an error, and cannot allocate a second anything.

**Two sequences, because they answer two questions.** The message sequence says which messages exist.
The event sequence says what has happened, and is the only thing a reconnecting client can resume
from: an edit or removal of an old message happens after newer messages, so a client resuming from the
message sequence would never ask for it. Both advance under the same conversation row lock inside the
command transaction, so a rollback returns the number and committed positions are gap-free.

**The event carries no content.** It holds identifiers, a position, a stable kind and a server instant.
What a participant may see is materialized at delivery and catch-up time, from the live tables, after
that participant's current authorization has succeeded — so an event that outlives somebody's access
can never be replayed into content. A deferred database assertion maps each source command type to its
exact event kind; all non-creation mutations are not treated as interchangeable.

**Four facts stay apart.** Persisted, Published, application-acknowledged and read. `Published` means
the hub accepted the frame and is never called `Delivered`. `RealtimeAcknowledged` means the other
participant's _application_ accepted a current safe projection; a sender acknowledging their own event
never sets it, and no acknowledgement touches read state. Provider acknowledgement has no channel and
a trigger refuses to set its column. The message timestamp is checked at commit against the earliest
append-only counterpart acknowledgement, so neither side of that relationship can be forged alone.

**Delivery is at least once by design.** A crash after the hub accepted a frame and before the row is
finalized produces a duplicate after the lease is reclaimed. The client discards it by event identity;
silent loss would have no such remedy.

**Authorization is re-read, and groups are routing.** SignalR caches the principal for the life of a
connection, so membership, blocks, participation and the Messaging decision are re-read on connect, on
every hub method, and again immediately before materialization. Groups are transient, lost on
reconnect, and never authority.

**The browser cannot send a tenant header on a WebSocket**, so the workspace arrives as `?tenantId=`
routing input, is verified against PostgreSQL once, and is then a server-owned binding a connection can
never change. A WebSocket handshake is not protected by CORS, so `/hubs` is checked against an explicit
origin allowlist before authentication; outside Development an empty list fails startup.

**Subscribe, then read.** The overlap between the two is deliberate and deduplicated; the other order
has a window in which an event reaches nobody and is never asked for again. Catch-up ownership is per
conversation generation, so a slow request for the thread being left cannot suppress the new thread's
read. Failed catch-up and acknowledgement calls retry with bounded jitter without waiting for another
frame, and the per-run page limit yields before continuing rather than truncating history.

**The API hosts the sweep.** Publishing needs an `IHubContext`, which is only useful in a process that
holds connections, so `TB.Gym.Worker` keeps no hub, no listener, no exposed port and no Redis
dependency — asserted on the assemblies and on the built image.

**One replica needs no backplane; more than one fails startup without Redis.** Transport fallback stays
on, so multi-replica production needs load-balancer session affinity. Redis is a backplane and nothing
else: a publish during an outage is lost, the attempt is retried under `messaging-realtime-backoff-v1`,
and PostgreSQL plus catch-up is what makes that survivable whether or not the retry lands. The
backplane connection string is never logged, and the backplane's own endpoint chatter is filtered out.

See `docs/adr/0020-authorized-realtime-messaging-delivery.md`.

## 18. Phase 6B-3A independent notification channels

```text
commercial event
  -> NotificationOutboxItem (immutable logical notification: recipient, kind, purpose, due instant)
  -> NotificationChannelPlanner, in the same transaction
       -> NotificationChannelDelivery(InApp)  — always, reason snapshotted
       -> NotificationChannelDelivery(Email)  — only on an explicit opt-in, transport available
  -> Worker sweep, per delivery: FOR UPDATE SKIP LOCKED, recheck, claim token + lease
       -> NotificationDeliveryAttempt (belongs to one delivery, immutable once completed)
  -> recheck again immediately before materialization
       InApp  -> Notification (inbox row) -> ReadAtUtc, the reader's own act
       Email  -> recipient resolved now -> message built in memory -> INotificationEmailTransport
```

The 6B-1 outbox carried one mutable dispatch lifecycle even though attempts already named a channel.
That was honest while exactly one channel existed and stops being honest the moment a second one
does: a row cannot be both "the inbox row was written" and "the email is waiting to retry". The
lifecycle therefore moved off the intent onto a per-channel delivery root, unique on
`(TenantId, NotificationOutboxItemId, Channel)`. Status, due instant, attempt count, claim token and
lease, retry schedule, terminal result, failure code and transport metadata all belong to the
delivery; nothing about one channel can read, block or complete another. Every Phase 6B-1 guarantee
is preserved and now holds per channel: PostgreSQL commits before side effects, exact maximum-attempt
enforcement, abandoned started attempts consuming capacity, post-claim suppression remaining an
auditable terminal attempt, stale claimants finalizing nothing, the bounded
`notification-exponential-v1` schedule, one global sweep cap, and fair tenant scheduling.

Claiming and starting an attempt are deliberately two steps. A claim is a **reservation** — it locks
the row and takes a lease, and costs nothing. The attempt is started only after the final eligibility
recheck succeeds, which is what makes a post-claim quiet-hours deferral free: the lease is released
and the due instant moves without spending any of the delivery's budget. A reservation interrupted
before that point therefore leaves no attempt row to abandon, while a lease that expires after the
attempt started is still recorded as `Abandoned` and still consumes capacity, so maximum + 1 remains
impossible.

**Ten facts, never conflated.** The word "delivered" is not used, because in this system it has no
single referent:

| Fact                      | Where it lives                                        | What it means                                                     |
| ------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| Logically scheduled       | `NotificationOutboxItem`                              | A business event decided somebody should be told something.       |
| Channel selected          | `NotificationChannelDelivery` exists, reason snapshot | This channel was chosen for it, and the row records why.          |
| Claimed                   | `Status = Processing` plus a live token and lease     | One dispatcher reserved it; nothing has been produced yet.        |
| Materialized              | `Status = Materialized`, `MaterializedAtUtc`          | This channel produced its own artefact: an inbox row, or a message handed to the configured transport. Never a provider claim. |
| Provider accepted         | `ProviderAcceptedAtUtc`, `ProviderMessageId`          | Since 6B-3B: a real provider took responsibility for the request. |
| Recipient server accepted | `NotificationProviderMessage.RecipientServerAcceptedAtUtc` | Since 6B-3B: an authenticated provider event, and nothing else. |
| Application acknowledged  | messaging ACK rows (6B-2B)                            | A client merged a projection. Unrelated to email.                 |
| Read by the user          | `Notification.ReadAtUtc`                              | The reader's own act. No delivery outcome ever writes it.         |
| Suppressed                | `Status = Suppressed` plus a stable code              | The reason to use this channel went away. Not a failure.          |
| Exhausted                 | `Status = DeadLettered` after the maximum attempt     | Eligible, and could not be safely completed.                      |

A quiet-hours **deferral** is none of these: it moves `NextAttemptAtUtc` forward, consumes no attempt,
and leaves the delivery `Pending` and invisible to the sweep until its instant arrives.

**Channels are planned once and rechecked twice.** `NotificationChannelPlanner` runs inside the
scheduling transaction and is a pure function of the purpose and a snapshot of the recipient's
preferences, so a domain test can enumerate it exhaustively. In-app is unconditional. Email requires
an explicit opt-in and an available transport. Because selection happens once, opting in later never
resurrects historical notifications; because the dispatcher rechecks membership, relationship
eligibility, the current preference and quiet hours both inside the claim transaction and again
immediately before materialization, opting out afterwards still stops a pending email — and an
opt-out that lands after the claim commits completes the already-started attempt as `Suppressed`
rather than sending.

**Preferences, consent and quiet hours.** `NotificationChannelPreference` is one row per member per
workspace, guarded by optimistic concurrency and by an idempotency key bound to a fingerprint of the
normalized payload. Every email decision also appends an immutable `NotificationConsentEvent`, and
the current preference points at the exact event that explains it, so the fast read and the audit
trail cannot disagree — a database check refuses an enabled channel whose evidence does not say
`Granted`. Quiet hours are a half-open local window in the workspace's current IANA zone under the
named `notification-quiet-hours-v1` policy; equal start and end is refused, an unknown zone fails
closed, and both daylight-saving edge cases resolve forward (a repeated end time to its latest
instant, an end time inside a gap to where the gap finishes). The API exposes only
`GET`/`PUT /api/notifications/preferences` for the caller's own settings: the subject comes from the
authentication cookie, so no request shape lets a coach or owner opt somebody else in.

**Email has a port, and since Phase 6B-3B a provider behind it.** `INotificationEmailTransport` is the
seam; the captured implementation below is the development and test one, and section 19 covers the
production adapter that replaced "no provider" with one. As Phase 6B-3A shipped it, the only
implementation captured in memory outside Production and contacted nothing. Configuration fails closed
in both composition roots — an unknown adapter, an enabled channel with nothing behind it, or the
captured adapter in Production each refuse startup, and production composition registers no transport
at all rather than a disabled one somebody could resolve. The recipient address is resolved at
materialization through `INotificationRecipientContacts`, which reverifies active membership and
returns nothing for a removed member; the Notifications module never touches Identity's `DbSet`, and
an architecture test asserts it holds no reference that would let it. Address, subject and body exist
only in memory for one transport call: no column, dead-letter row or log line carries any of them,
and an integration test dumps every notification column and every captured log line to prove it.

**Angular.** `/notifications/settings` is a lazy child route showing that in-app is on and cannot
be switched off here, toggling service email, and configuring or clearing quiet hours beside the
workspace's zone. Every piece of state is owned by a member-and-workspace generation and discarded
when that pair changes, so a slow reply for the workspace just left cannot land on the current one. A
refused save never resets the form from the server, so a conflict or validation error costs a click
rather than the whole edit. Nothing is written to browser storage.

See `docs/adr/0021-tokenless-action-email-materialization.md` for the action-email design this phase
deliberately does not implement.

## 19. Phase 6B-3B production email, provider events and suppression

```text
Worker sweep -> email delivery claimed -> final recheck (preference, quiet hours, suppression)
  -> ResendNotificationEmailTransport: POST https://api.resend.com/emails
       Authorization: Bearer <key>   Idempotency-Key: <intent:email:v1:fingerprint>
  -> 2xx + id  -> delivery Materialized + ProviderAcceptedAtUtc + ProviderMessageId, in one statement
                  -> NotificationProviderMessage (the durable, tenant-aware relationship)
     4xx/5xx   -> classified into a stable code: transient retries, permanent dead-letters

provider, later and out of order
  -> POST /api/notifications/email/provider-events   (signed, anonymous, rate limited)
       bound -> verify signature over raw bytes -> parse -> resolve workspace -> scope -> write
  -> NotificationProviderEvent (append-only)  +  write-once fact on NotificationProviderMessage
       email.delivered  -> RecipientServerAcceptedAtUtc
       email.bounced    -> BouncedAtUtc + BounceClass; Permanent also -> NotificationEmailSuppression
       email.complained -> ComplainedAtUtc            + NotificationEmailSuppression
       email.opened / email.clicked -> nothing at all
```

The eleventh fact. Section 18's table listed ten and reserved two of them; this phase makes both real
and adds one. **Provider accepted** is now written — by a 2xx carrying a usable identifier, in the same
statement that makes the delivery terminal. **Recipient server accepted** is now modelled, on a
different row, and only an authenticated provider event writes it. **Suppressed by the mailbox** is
the new one: a mailbox that hard-bounced or complained stops receiving email, which is not the same
fact as a delivery being suppressed by a recheck. There is still no `Delivered`, and an open is still
not a read.

**Provider facts live on their own root.** Phase 6B-3A made a terminal delivery immutable and a
trigger enforces it. Provider acceptance is synchronous, so it costs that rule nothing; everything the
provider says afterwards arrives asynchronously and out of order and accumulates on
`NotificationProviderMessage`, with `NotificationProviderEvent` as append-only history. Every fact
column there is **write-once**, which is what makes reordering safe: a bounce that arrives before the
acceptance it contradicts overwrites nothing, and neither does the acceptance when it turns up second.

**The adapter is owned.** `HttpClient`, one request record, one bounded response read, and no provider
SDK anywhere in the repository — an architecture test asserts it. Timeouts are bounded and linked to
the caller's token; the response is read to a hard byte limit and parsed with a depth limit; the one
field taken from it is validated before it becomes a durable correlation key. Every failure is
classified into a stable code rather than thrown, because an exception is where a response body, a URI
or a credential would otherwise travel. The factory's own HTTP logging is removed from that client for
the same reason: it writes the URI at `Information` and every header at `Trace`.

**The webhook is authenticated by signature, not by session**, and could not be otherwise: the caller
holds no cookie and cannot obtain an antiforgery token. The order inside the handler is the security
property — bound, verify, parse, resolve, scope, write — so an unsigned caller reaches no parser, no
query and no row. The signature covers the exact bytes and the signed timestamp, checked against a
bounded tolerance in both directions so a captured event cannot be replayed later. The workspace is
resolved from the provider's message identifier through the durable relationship and is never asserted
by the request; the ingestion contract has no parameter that names one. Recorded, duplicate, ignored
and unknown are one `202`, so an observer learns nothing from the answer.

**Suppression is about a mailbox and stores no mailbox.** A permanent bounce, a complaint or the
provider's own suppression list stops further email to that address; a soft bounce, a delay and a
provider-side failure do not, and there is no threshold that promotes them. The address participates
as an HMAC-SHA256 fingerprint under a configured key — an unsalted hash of an enumerable value is a
synonym for it, not a pseudonym — recorded with the key id that produced it. Rotation is additive: the
new key writes new fingerprints, every retired key stays configured and keeps matching the
suppressions written under it, and removing one is the deliberate act that drops them. Because the
check compares the address the member uses *now*, correcting a mistyped address clears the suppression
by itself. Suppression affects email only; the in-app delivery of the same notification is untouched.
There is no override, clearing or replay surface in this phase.

**The idempotency key binds the message and the mailbox**, and the retry schedule is bounded by the
provider's retention window. The provider forgets a key after 24 hours, so a schedule longer than that
would present a key it no longer remembers and turn a deduplicated retry into a second real message;
`Notifications:Dispatch:MaximumAttempts` is validated against the configured retention at startup in
both composition roots, which caps it at eight. The honest guarantee remains at-least-once within that
window, never exactly-once.

**Configuration fails closed, and every rule is asserted against a real host.** A provider adapter
without its API key, sending identity, webhook signing secret or address-fingerprint key refuses to
start — in every environment, and whether or not the channel is switched on, because a half-configured
provider that one flag flip would activate is the failure this exists to prevent. The endpoint must be
HTTPS on an approved provider host in Production, relaxing only as far as loopback outside it so the
adapter can be proven against a controlled HTTP double with no network at all. Provider secrets beside
the captured adapter, or a webhook secret with no provider, are contradictions and refuse to start
rather than leaving somebody to guess which half is in force. A deployment with no provider answers
`404` on the webhook route, so a scan cannot learn which deployments send real mail.

**Angular.** `/notifications/settings` gains one read-only statement: when the member's mailbox is
suppressed it says so, in their own words, and says that their in-app notifications are unaffected and
that updating the address on their account resumes email. It is deliberately a statement rather than a
control — a button that resumes mail to an address that complained is a decision about somebody else's
mailbox — and the member's own email switch is not rewritten by a bounce.

### Production email prerequisites, and the checks that stay live

None of this is automated and none of it mutates DNS. It is what an operator does before enabling
`Notifications:Email` in Production, and what stays true afterwards.

| Prerequisite | What it means | Why |
| --- | --- | --- |
| Verified sending domain | A subdomain such as `mail.example.com`, verified with the provider | A subdomain isolates transactional reputation from the root domain's other mail |
| SPF | The provider's `include:` in the sending domain's TXT record | Receivers reject or downgrade mail from senders the domain does not authorize |
| DKIM | The provider's public key TXT record, and signing enabled | An unsigned message cannot prove it was not altered in transit |
| DMARC | A `_dmarc` TXT policy, starting at `p=none` with `rua` reporting and tightened once the reports are clean | Publishing enforcement before reading a week of reports is how legitimate mail gets rejected |
| Webhook endpoint | The public `/api/notifications/email/provider-events` URL registered with the provider | Nothing establishes recipient-server acceptance, bounce or complaint without it |
| Webhook secret rotation | Add the new secret at the provider, deploy it, remove the old one | The signature scheme accepts a list, so both are live during the overlap and no event is lost |
| Fingerprint key rotation | Add a new key id, repoint `FingerprintKeyId`, keep the retired key configured | Removing a retired key drops the suppressions written under it and resumes mail to addresses that hard-bounced |
| Support Reply-To | Optional `Provider:ReplyToAddress`, one mailbox, sent as `reply_to` on every message | A reply otherwise goes to the sending address, which nobody reads. Changing it while a retry is pending changes that payload; the provider answers with its idempotency conflict and the delivery dead-letters rather than sending twice |
| Proof it sends | `dotnet TB.Gym.Api.dll send-test-email you@example.com` | Sends one message straight to the provider (nothing queued or stored) and explains a refusal in words |

| Ongoing check | What to watch | Why it matters |
| --- | --- | --- |
| Bounce rate | `NotificationProviderMessage.BouncedAtUtc` with `BounceClass = Permanent` | A rising hard-bounce rate means addresses are being collected or stored wrongly |
| Complaint rate | `ComplainedAtUtc`, against the provider's and Gmail's published thresholds | Crossing a threshold degrades delivery for every message the domain sends |
| Suppression growth | New `NotificationEmailSuppression` rows per day | A spike is a data-quality problem upstream, not a mail problem |
| Rate limiting | Deliveries failing with `notification-email-provider-rate-limited` | The schedule absorbs a burst; a sustained rate needs a provider limit increase |
| Operational faults | `notification-email-provider-unauthorized` at `Error` | A revoked or mistyped key. Alert on this one; it retries and then dead-letters |
| Idempotency retention | `Notifications:Dispatch:MaximumAttempts` against the provider's window | Startup refuses a schedule that outruns it, so this is a review item when either changes |
| Dead letters | The owner-only dead-letter view, per channel | Where an exhausted or permanently rejected email ends up |

**Provider outage and reconciliation.** A provider outage is a transient failure like any other: the
delivery retries on `notification-exponential-v1` and dead-letters if the outage outlasts the schedule.
Nothing is lost, because the intent and its delivery rows are durable and the in-app notification was
written regardless. Missed webhooks are recovered by replaying events from the provider's dashboard —
ingestion is idempotent on the provider's event identifier, so a replay of events already recorded
converges rather than duplicating. A message the provider accepted while acknowledgements were failing
is identifiable by its `ProviderMessageId`, which is why that identifier is recorded synchronously
rather than waiting for an event to supply it.

See `docs/adr/0022-production-transactional-email-provider-and-events.md`.

## 20. Phase 6B-3C tokenless action mail

Account confirmation, password reset and client invitations now run on ADR 0021's tokenless
materialization. Nothing about the tenant notification outbox changes: it still carries no token by
construction, and no action-mail row ever appears in it, in a channel delivery, or in the owner-only
dead-letter view.

### Two queues, because there are two owners

| | `identity."ActionMailRequests"` | `invitations."ActionMailRequests"` |
| --- | --- | --- |
| Owns | Account confirmation, password reset, and three notices with no token: a sign-up tried with the account's email (T2a), a password changed (T2a2), a coach's registration tried with it (T2c) | Client invitations |
| Tenant | **No `TenantId` column at all** | `TenantId`, query filter, composite keys, write-scope guard |
| Authorized by | The Identity account and its security stamp, for the two kinds with a token; a notice with no token (T2a, T2a2, T2c) needs only a confirmed address nobody emptied on an unblocked account, whatever the stamp, since the change it reports moves it (NOT-028) | The invitation aggregate, through a narrow module contract |
| Needs membership | No — the account may have none | No — the invitee is not a member yet |
| Generations | None; Identity's security stamp invalidates outstanding tokens | One per deliberate send |

A third queue, `tenancy."NoticeMailRequests"` (ADR 0027), carries plain workspace notices — "your
access to a workspace has ended" to a released client, and "your coach has changed" to each client of
a coach who resigned or was removed. The in-app side of those events uses the notification outbox as
in-app-only intents (`CoachDeparted`, `ClientLeft`, `CoachResigned` to the owner, `CoachAssigned` to a client the
owner gives a coach (and, since notes plan N9c5, to a self-directed trainee whom Max coaches that day) and
`TraineeStaffChanged` to any other self-directed trainee whose record goes to someone else on the
team, notes plan N9d1b). The notice queue is tenant-owned like the
invitation queue and shares its claim, attempt, retry and dead-letter lifecycle, but mints no token.
Since T1a it also tells a person whose house sign-up waited that a place opened (`PlaceOpened`, keyed by
the sign-up, so once): the one notice with a link, the sign-in page's, built at send time from the
configured origin, the same for everybody and never stored. Its recipient is a membership row, current or
former, and eligibility is the notice's own fact re-checked before sending (for `PlaceOpened`, still an
active client of the house through that sign-up). The same Worker loop sweeps it.

The absence of a tenant column on the global queue is the design, not an omission. ADR 0021 refuses
assigning a fabricated or "first available" workspace so that global mail can fit a tenant-shaped
queue, because that would put one workspace's operator in the dead-letter view of another person's
password reset. A column that does not exist cannot be fabricated, joined on, or swept up by a
tenant-scoped export.

The two queues share one transport, one provider client and one validated public origin, composed in
Infrastructure. They share no durable state and no module reference: `TB.Gym.Modules.Identity` and
`TB.Gym.Modules.Invitations` still reference only `TB.Gym.SharedKernel`, and neither knows the other
or the Notifications module exists.

### What a queue row may hold, and what it may not

A row holds the action kind, a schema version, the subject or invitation it concerns, the logical-send
generation where one exists, timestamps, and authorization provenance — who asked, from which flow. It
may never hold a raw token, a complete action URL, a query string carrying a credential, a recipient
address copied for delivery, a rendered subject or body, or provider authorization data.

The credential's whole life is one method call. The token is minted at materialization, becomes part
of a URL built from the configured origin, becomes part of a rendered body, crosses the transport
seam, and is dropped. An integration test dumps every text column of the `identity` and `invitations`
schemas and every captured log line and asserts that nothing the captured adapter actually produced —
address, token, URL or body — appears in either.

### The materialization sequence, and why its order is the guarantee

1. **Claim** a due row in one short transaction, with `FOR UPDATE SKIP LOCKED`, so replicas divide the
   work without coordinating. No attempt is spent; nothing external happens under the lock.
2. **Establish current eligibility**, after that claim commits, before spending an attempt. A committed
   claim is a lease on work and never durable permission to mail somebody a credential.
3. **Start the attempt and commit it**, so a process that dies mid-send leaves evidence rather than
   silence. Then **re-establish authorization again**: the committed attempt is evidence, not
   permission, and state may have changed across that transaction boundary.
4. **Mint** the token in memory only after the post-commit recheck succeeds.
5. **Commit its hash** — invitations only, and this is the step that matters. A link a provider
   accepted must never be one this system has no record of, and the only way to guarantee that is to
   make the record older than the send. A database trigger refuses to mark a request materialized when
   the attempt that finalized it minted no token, so the ordering cannot be reversed by a later edit.
6. **Send**, then finalize under the same claim token. A stale claimant is refused by the domain and
   again by the database.

### What an action-mail log line may say

The request id, the logical-send generation, the attempt number, the adapter name and a stable code.
Not the address, the token, the link or the wording — and **not the workspace identifier** either.

That last one is a deliberate departure from the notification dispatcher, which does log a tenant id.
Phase 6B-2B established the stricter rule for its own log lines, on the grounds that a workspace
identifier in a log is a workspace an operator can correlate, and an action-mail line has no need of
one: the request id resolves to its workspace by query when somebody genuinely has to know. The
Phase 6B-2B privacy assertions cover the whole log during a messaging flow, so they hold this line too.

### A deliberate resend is not a transport retry

This is the substantive rule of the phase, and the one ADR 0002's original "resending rotates the
token" wording predates.

| | Deliberate resend | Transport retry |
| --- | --- | --- |
| Who asks | A coach or owner, over REST, with an idempotency key and a version | The dispatcher, from its retry schedule |
| Generation | The **next** one | The **same** one |
| Earlier tokens | Revoked immediately, with a recorded reason | Left alone — they may be in a mailbox |
| Durable row | A **new** request | The **same** request, a new attempt |
| Expiry | Recalculated forward | Unchanged |

One request exists per invitation and generation, so a retry has nowhere to write a new generation
even if it tried. Acceptance recognises any unexpired, unrevoked, unredeemed hash of the *current*
generation, which is what makes two tokens from two attempts of one generation valid until one wins.
After acceptance, only the exact redeemed token may read the accepted state; losing, revoked, or
superseded tokens answer exactly like unknown credentials.

### Provider idempotency when the payload changes

The commercial notification key is stable per intent because its payload is stable. An action email's
payload contains a freshly minted token, so a later materialization is a different message, and
presenting one key with two bodies is what a provider answers with a conflict instead of a send.

The action-mail key is therefore per attempt: `account-action:{request}:a{attempt}:v1:{fingerprint}`
and `invitation-action:{request}:a{attempt}:v1:{fingerprint}`, where the fingerprint is the truncated
keyed mailbox fingerprint from ADR 0022. A unique index makes reuse impossible and a check constraint
ties each key to the request and attempt number it names. The guarantee stays at-least-once, never
exactly-once: provider ambiguity may produce two valid emails, and no retry invalidates a link that
may already have arrived.

### Enumeration resistance is structural

Public password recovery writes a durable request whether or not the address resolves to an eligible
account. The two rows differ only in fields nothing outside the process can observe, and the
unresolved one carries no address, no digest of one, and nothing reversible to one; it terminates at
materialization with `account-action-mail-subject-unresolved` and spends no attempt.

Both paths perform exactly one primary-key probe and exactly one insert. Nothing is minted
synchronously, which removes the key-derivation the old implementation performed only for known
addresses. Recovery never materializes inline, in any environment, and never returns a development
link — a difference that existed only outside Production would be one nobody tests where it matters.
A statistical test asserts the medians stay within a factor of three and 250 ms of each other, which
is coarse on purpose: the regression worth catching is a reintroduced synchronous mint, and a tighter
bound would fail on a loaded machine for reasons unrelated to enumeration.

The other anonymous routes follow the same line (audit BEB-4, SEC-9, 2026-10-20). Sign-in reads the
password before it says an account is waiting for its email to be confirmed: a wrong password on such
an account answers 401 `invalid_credentials`, byte for byte what an unknown email gets, and counts
towards the lock as a confirmed account's does; Identity's own order refused it first. Confirmation
judges only the link: a code that is not the link's answers 400 `invalid_or_expired_token` alike for an
unknown, a waiting and a confirmed account, where a confirmed one answered 204 to any code. Every unconfirmed
account's link, a sign-up's (T2a) or a coach's registration's (T2c), is spent by the password chosen with it, so a
second tap or tab answers 400 `invalid_or_expired_token`. Only once the link has been judged does confirmation ask for the password (400 validation
`password`) and the documents (400 `legal_acceptance_required`); `POST /api/auth/confirm-email/check` reads the same
answer without spending the link, and for a link that checks out names the account's address (CX07b), which only
the mailbox's holder could have opened. Since T2c the coaches' registration no longer says an email is taken (its 409
`email_already_registered` is gone): it answers every address alike, as the trainees' form does (CLI-029), and a
confirmed address's owner is told by a notice instead. An invitation's read and acceptance still tell its link's
holder whether the email has an account, and since T2c whether that account is unconfirmed: only someone holding
a token mailed to that address learns it.

### Links, and the headers that may never build one

Every link is built from `Application:PublicBaseUrl`, validated at startup in both composition roots
and required to appear in `Application:PublicOriginAllowlist` outside Development. HTTPS is required
outside Development; credentials, a query string, a fragment and any path are refused, because a base
URL carrying a path is how a lookalike gets built out of a real setting.

`Host`, `X-Forwarded-Host` and `Origin` never reach a link. The builder holds no `HttpContext` and is
resolvable from the Worker, which has no requests at all — a builder that *cannot* see a request
header cannot be persuaded to trust one.

### The Worker mints tokens, so it shares the key ring

Confirmation and reset tokens are data-protection payloads. The Worker mints them and the API
unprotects them, so both compose `AddDataProtection().SetApplicationName("TB.Gym")` and both must point
`DataProtection:KeyPath` at the same persisted location. Two key rings would make every link this
system sends fail on click, with an error that reads as "invalid token" and is really a deployment
mistake. Production refuses to start without a configured persisted key path. The Worker composes
`AddIdentityCore` for the token providers — no cookies, no
`SignInManager`, no authentication handlers — and still hosts no HTTP surface.

### Angular

`/auth/confirm-email`, `/auth/reset-password` and `/invite` are token-bearing pages. They send
`Referrer-Policy: no-referrer` from the API, from the production nginx configuration and from a
document `<meta>` so the guarantee survives any host; they remove the exchanged token from the address
bar by **history replacement** rather than a new entry, so it is gone from the back stack too; and
they never write a token to local storage, session storage, analytics or a log. The invitation screen
states plainly that resending cancels the previous link, because that is a consequence the person
pressing it is entitled to know about in advance. A password chosen from a link or an invitation has one box with
its reveal (CX07b); one the server refuses for its rule stays in the box with the refusal's words under it until it
changes. Any other failed password reset or account-creating invitation submission clears the password while
preserving safe fields such as display name; a
reset whose link the API calls spent (`invalid_or_expired_token`) replaces its form with "Request a
new reset link" (audit AUTH-7). An invitation's "Sign in to accept" opens sign-in with `/invite` to
come back to and hands the token over in memory (`InvitationHandoff`, audit WEB-10), so no second
address or history entry holds it; a reload of sign-in loses it, and the emailed link opens the
invitation again.

See `docs/adr/0021-tokenless-action-email-materialization.md`.

Phase 5 review (2026-10-11): sheet hosts register with `UnsavedWork` and routed parents ask before
teardown; guarded sheets survive popstate until that decision. Audit A8 (COACH-1) moves the last two
hand-rolled sheet hosts, Invitations and Team, onto `GuardedSheets` behind `confirmSheetLeave`, and puts
the Brand and Nutrition settings pages in `UnsavedWork` behind `confirmBeforeLeaving`, as Name and region
was; `memberGuard` (COACH-14) keeps Messages and Notifications to someone with a role in the workspace. Every plan/exercise/media continuation
uses `TenantOperation`. Inbox pagination can use a recipient-scoped keyset cursor with `hasMore`;
read-state changes do not shift its boundary. Delivered week numbers are stored in the immutable
notification snapshot, never rewritten into the outbox, and links narrow them by current visibility.
Measurement/photo windows retain the 366-day cap and expose only the nearest earlier date under the
same tenant/client/audience predicates. API types were regenerated. R5.3g ran the new regressions and
fixed the two bugs they found (the swap search box, Show earlier after an empty year).
