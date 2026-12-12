# ADR 0041: The house and trainee sign-up

Status: accepted, 2026-11-12 (notes plan N9a1; decisions 24, 25, 33 and 34 of 5 Nov 2026, decision 2 of 7 Nov
2026, and the owner's word of 12 Nov 2026: build now, every part switched off until the owner turns it on)

## Context

TB Gym takes trainees who have no coach (decision 24) into a coaching space of its own, "the house" (25):
a person signs up with no invitation, becomes its client and is handled as their own coach. ADR 0002 made
clients invite-only, so this is a business decision, and it needs an owner for the new facts: which
workspace is the house, the figures that open sign-up, and the sign-up itself.

## Decision

**The house is one ordinary workspace with a mark.** `tenancy."Tenants"."IsHouse"`, at most one (a unique
index), set and cleared only by `platform-admin house set <slug or id>` and `house clear`, the command that
already alone grants the admin role (CLI-022). A configuration key was refused: a wrong deployment setting
could point it at a coach's space. No new tenancy model, no second database: a trainee is a `ClientProfile`
with its `TenantId`, the query filter and the write guard.

**The Tenancy module owns the mark, the settings and the sign-up**; the orchestration lives in
Infrastructure beside `RegisterCoachAsync` (`TraineeSignUpService`), which composes Identity (the account,
the legal gate, the confirmation mail), Clients (the profile) and the Website's form stamp. A module of its
own for the house is the other way, if it grows rules no other module owns.

**Its settings are data** (CLI-023): `tenancy."HouseSettingChanges"`, one append-only row per change with
who and when, the highest number of a setting in force, entered by the platform admin
(`/api/platform-admin/house`). Each starts empty and nothing is seeded. This row adds new sign-ups a week and
the age that may sign up (18 to 100: the platform is adults only, so the house's age is never lower); later
rows add theirs as values of the same table. Sign-up is closed while no space is marked or either is empty, and
since the trainee fix plan's T4a also while the house's library holds no exercise in use (CLI-024 v2): a trainee
would have nothing to log.
N9b5 added how far back a Free trainee's Progress reaches (empty: no limit, PRG-015) and the house's media
storage (empty: the platform's allowance, MED-019); sign-up reads its own two alone. The trainee fix plan's T10a adds
how many routines a Free trainee keeps (1 to 50; empty keeps routines switched off, TRN-036). T11a adds how many
exercises of their own a trainee keeps, the same on every plan (1 to 50; empty keeps them switched off, LIB-008).
CX02a adds TB Gym's WhatsApp number and its hours (decision D11; empty shows it nowhere since CX30, or the number
alone): the house's own, not the website's deployment setting, whose rule `HouseSettingRule` writes again since
Tenancy cannot reach Infrastructure.

**Sign-up** (CLI-024) is `POST /api/auth/register/trainee`, anonymous, with Talk to us's honeypot and a
stamp of its own purpose, a rate limit of its own (20 an hour by address) and the age check before any
account is stored. A new person gets an unconfirmed account, their legal acceptances and one
`tenancy."TraineeSignUps"` row holding the name and date of birth they typed. **The membership and the
client profile are created when the email is confirmed**, in the confirmation's own transaction
(`IEmailConfirmationService`), not at sign-up as the plan's outline first said: the coach history, profile
changes and legal acceptances are append-only, so a profile made at sign-up could never be removed again,
and until confirmation the house's staff would read the name and email of somebody who may never have
asked. **A place of the house's week is taken at that confirmation too**, under one advisory lock: a
sign-up still waiting holds none, so made-up addresses cannot keep the week full, and a confirmation into
a week that has filled leaves the sign-up waiting for a place. Amended by T1a (D13, 17 November 2026): the
waiting sign-ups are a line, oldest confirmation first, which the Worker lets in on its hourly tick while sign-up
is open and the week has room, under the same locks, checking the age again and emailing each person once (a
workspace notice, ADR 0027); the person may also finish at once with the signed-in form, which then needs no name or
date. A confirmed, waiting sign-up is kept `TraineeSignUps:RemoveWaitingAfterDays` days (90, L4). Someone already signed in has a
confirmed account and joins at once, once in a week; an email that has an account signs in first (34).
Amended by T2a (L1, L20, 17 November 2026): a signed-out form sets no password and records no acceptance, since
both would stay on the account of whoever owns the mailbox (someone signed in, who joins at once and never opens a
link, still accepts the documents on the form); the link is read without being spent, and confirming it chooses the
password, accepts the documents and signs the person in, in the confirmation's transaction, spending every older
link. A signed-out form is answered alike whatever the address: a waiting one takes the latest details and its link
again, a confirmed one stores nothing and its owner gets a notice with no token. One mailbox (`TraineeMailboxRule`
v1: Gmail without dots or tags, Proton and Fastmail without tags, every other address as typed) takes one place a
week. T2a's `PasswordAfterTheEmailIsProven` lets an unproven waiting sign-up take new details and adds the notice
kind; its `Down` stops with "roll forward" once a notice is queued. Since the trainee fix plan's CX08a (Q8) the
check says whether the link completes a sign-up into the house (`traineeSignUp`), and a confirmation sent with
`keepSignedIn` signs the person in for 30 days instead of the browser session (CLI-019).
Whoever the house itself turned away (it ended their coaching, or they left while blocked) is not let back
in by a sign-up: that stays the house's invitation. The consumer terms are a new
`LegalDocumentKind`, asked of the new `LegalAudience.Trainee` alone and published by the platform admin;
the health intake consent is not asked at sign-up, since a trainee's health is asked only on Max (33).

**A sign-up never confirmed is removed** by a Worker sweep after `TraineeSignUps:RemoveUnconfirmedAfterDays`
days (2, since a confirmation link works for a day; housekeeping, not the owner's figure), counted since T1a from
the last link asked for, because a link can now be asked for again (CLI-025): its row is deleted and its account
emptied (no name, no
address anyone can reach, no password, every link spent), which frees the email. The emptied account row
stays, because its mail history and acceptances name it and are never deleted; it identifies nobody (CLI-025).

**Self-directed** (CLI-026) is a flag on the profile, the house's alone (a trigger). The record names the
house's Coach who joined first, or nobody while the house has none, and the trainee then waits until the Owner
gives them one (ADR 0026 as amended for C8, CLI-012, CLI-024; notes plan N9d1b). Coach attention v9 raises nothing for such a profile but, since v10 (trainee plan CX02a, decision D14), an open
ask for a plan, and
their notes, their leaving and a coach's departure reach no inbox; both partners keep them on Clients. Their money
asks are the exception (N9c1, SUB-020): asking for a plan and saying its money was sent tell the Owner and their coach.
Since N9c5, while a trainee's Max plan grants the house coaches them as a coach's client (CLI-026): that is read from
the house's plans on each request (`HouseTierReader`, `HouseTierRule.CoachesTheTrainee`), never by clearing the mark,
which four triggers and the asks keep, so the trainee is their own coach again the day Max stops granting with nothing
written. Their Health step opens only then (CLI-028). Otherwise nobody is their coach (trainee plan T3): their own
coach read answers 404, the plan, program and note notices a coach would have sent speak as TB Gym (NOT-006; the week
notices and a session pack's own do not), and only their own list of spaces
marks the house (`isHouse`). Since trainee plan CX02a the house tells a trainee of its bookings, closed asks and
cancels (SUB-020) through `PlanNotices`, the one helper the staff's commercial routes, the house's asks and release
share to queue and withdraw a plan's notices inside the caller's transaction. Their screens speak as TB Gym from one read of their own profile (T3b), and tell them
that TB Gym's coach can see what they log (decision D6, 15 Nov 2026, against the recommendation that nobody on Free and
Pro+ could): the house's staff keep the access every coaching space's staff have, and the trainee is told.

## Consequences

- Nothing opens by being deployed: the owner marks a space, then fills both settings in the app, and (T4a) the
  house's library holds an exercise in use, loaded by `house-library` or added by its staff.
- The public read tells a closed sign-up apart from nothing else to a stranger: not whether a house exists, nor its
  name. Since T1a a signed-in person whose own sign-up waits is told that, and the last house day it is kept
  (`waitingUntil`), and nothing more. Since the trainee fix plan's CX06a `/train` is rendered ahead of time and
  drawn open before the read; the read still tells a stranger nothing while closed, and the page then says only
  "Sign-up opens soon.", with no house's name, clock or form.
- A coach's space never reads the house's rows, and database triggers keep the house's rows, and the
  self-directed mark, in the house alone; the mark cannot be cleared while the house holds anyone.
- N9a2 built the screens on these routes: `/train` and `/train/sign-up` for a visitor or someone signed in,
  the platform admin's House page (`/admin/house`), and a self-directed trainee's Today and Me, which read
  the trainee's own profile first and never ask for the staff member the record names. N9b1 starts Free at
  the same confirmation step and at the signed-in join, in their transaction; `house set` also makes the
  house's Free plan, and the house's hourly sweeps renew it (SUB-019). The pool and its demos are the house's
  alone (LIB-006, MED-017). N9b6's `house-library` command loads a library of clips or links into the house alone, named by
  its slug or id and checked by the mark, as the house's Coach and through the library's own services (LIB-007).
  N9c1 adds the house's Whish number to its settings (empty keeps asks closed; the plans on sale are still read) and the asks for a paid plan
  (SUB-020): the Subscriptions module's records, routes and rule, composed in Infrastructure by `HousePlanAskService`,
  which reads the mark and the Whish number from Tenancy and books through the commercial records; a trigger keeps
  the asks in the house alone. Since the trainee fix plan's CX02a the trainee's read lists Pro+ before Max and carries
  TB Gym's WhatsApp from Tenancy (since CX30 to every trainee who is not blocked), and Coach Today, the
  client list and a client's page read the house's open asks once for Needs you (Coach attention v10). A coach's Ask to renew is never a trainee's (SUB-014). N9c3 adds the house's programs
  for trainees (TRN-034): the Training module's list entries and started-program records, kept in the house alone by
  triggers and composed in Infrastructure with the Pro+ pass read from the commercial records; Start makes the same
  snapshot as Assign program. A trainee's own max (STR-021) is the Strength module's, behind the same pass. In the
  house a program's sessions follow the plan it sits under, since Free opens Training beside every plan. How a plan
  and its programs fit together (the days a plan leaves to start one, a run's next block, a finished program) is
  ADR 0046's, since the trainee fix plan's CX20a1; since CX20a3 a trainee stops a program they started (TRN-041) and
  reads what the house wrote about it, never the template's description (TRN-042). Since CX20a5 one read by listing
  gives a program's page (TRN-043): the shelf's item, week 1 in full, a named word on the later weeks and Day A's try.
- The trainee fix plan's CX17a gives every self-directed trainee a calorie log of their own, gated by the house's tier
  read: calories on Free, protein, carbs and fat on Pro and Max (ADR 0045, NUT-016).
  N9c5 adds Max's places to the settings (empty keeps Max closed) and their rule (SUB-021) to the Subscriptions module,
  kept by `HousePlanAskService` under a house-wide lock of its own; no migration.
- The owner's Q3 (2 Dec 2026, the trainee fix plan's CX03a): a person reads the tiers Free, Pro and Max, each named
  from one source (`HouseTierNames` in Subscriptions, `core/i18n/house-tier-names.ts` on screens), and two scans keep
  "Pro+" out of the server's strings and the screens. `ProPlus` stays the code's name: "Pro+" above is the tier now
  called Pro, and "Pro" in decision 28 below is the same tier, where the app's maths will go.
- Decision 28 as D9 changed it (15 Nov 2026, the trainee fix plan's T10a): own routines now, three on Free by the
  house's setting and 50 under a paid plan, unlimited later with Pro. They are the Training module's
  `WorkoutRoutines` and `WorkoutRoutineExercises`, tenant-owned, read and written through `TrainingApplicationService`
  with the setting read from Tenancy and the tier from `HouseTierReader` (TRN-036); past the cap nothing is locked,
  only a new save is refused (L10). `house clear` refuses while a routine exists.
- A trainee's own exercises as D4 changed the notes plan's "nobody but the house's staff adds to the pool" (15 Nov 2026,
  the trainee fix plan's T11a): a trainee of the house adds up to the house's number (seven, the owner's), private to
  them. Each is a row of the ExerciseLibrary module's own table with an owner (`OwnerClientProfileId`, a composite key
  to a client of the same workspace), kept out of every read of the library by a second, named query filter
  (`LibraryOnly`, beside the now named `Tenant` filter: EF Core 10 names every filter of an entity with two), which
  only the owner's own reads switch off for their own rows (LIB-008). The routes are composed in Infrastructure by
  `OwnExerciseService`, which reads the mark and the setting from Tenancy and the profile through `CurrentFor`;
  Training takes them through `HousePool` in workouts of one's own and routines, never in a program. A removed one a
  workout names is archived and frees its place (L11). The pool's search stops matching the staff's tags. `house
  clear` refuses while one exists.
- The house is not billed (3 Dec 2026, the trainee fix plan's T18, decision D8, PBL-013): while a space carries the
  mark the monthly run issues it no invoice, no billing email goes, and it is never read-only, so Book and Close stay
  open to its staff whatever an invoice from before the mark says. The full discount the notes plan expected the
  admin to grant the house is no longer needed; one already granted may stay. A space that loses the mark is
  billed from the next run.
- The house's Owner alone reads its trainees' first weeks (4 Dec 2026, the trainee fix plan's CX23a, CLI-030,
  `TraineeCohorts` v1, the lead's call L34): counts only, by the week each sign-up took a place, none for a week of
  fewer than five; a coach's space answers 404, and nothing is written.
- A house program's listing holds six facts its staff type (4 Dec 2026, the trainee fix plan's CX19a, TRN-034): a
  promise, minutes a session, a level, a place, Start here (one offered a place, a newcomer's program outside runs that
  works no weight out from a max) and the shelf's order, which both reads now share. `StarterMatch` 1.0 (TRN-037) is a
  pure rule in Training that Infrastructure composes from Training's listings and the person's answers, so Training
  still references no other module.
- TB Gym's coach is named on one card (the owner's Q2 (a) of 3 Dec 2026, the trainee fix plan's CX19c), which changes
  decision 25's note that a trainee's screens name the house and never a person. Three house settings hold the first
  name and two lines, empty until the coach agrees in writing; the card is one pure rule in Tenancy (`HouseCoachCard`).
  The public status read carries it while sign-up is open or full, and `GET /api/house/coach`, composed in
  Infrastructure from Tenancy's settings and the caller's current profile, gives it to any current client of the
  house. The photo ships as a static file of the web build, never a media asset. No migration: settings are stored by
  name.
- TB Gym's WhatsApp is for anyone joining or paying (the owner's Q2 (a) of 3 Dec 2026, the trainee fix plan's CX30,
  widening D11): the public status read carries it (`contact`, a Tenancy record of its own, `TraineeSignUpContactView`,
  since Tenancy cannot name Subscriptions' `HouseContactView`) while sign-up is open or full, from the settings it
  already reads and never while closed, and the trainee's plans read carries it to every trainee who is not blocked.
- Decision D1 (one starter program on Free) is built as the coachless plan's default 2 (4 Dec 2026, the trainee fix
  plan's CX11a1 to CX11b2, in place of T17's Free enrollment; TRN-038). The offered program the staff mark Start here
  is TB Gym's starter: any self-directed trainee follows it free, on Free, Pro+ or Max, and its sessions run as
  workouts of their own. A follow (`training."StarterFollows"`) is no mesocycle and stands on no enrollment, so no
  coverage, overlap or money rule moves, Start refuses the starter, a follow never blocks a paying trainee's program,
  and it outlives Free's yearly renewal. A trigger keeps follows in the house. Since CX11a2 the starter's sessions run
  as coach's workouts, read with their guide, and a follow whose every session is done may be followed again. Try Day A
  (the coachless plan's R15, once a program whatever became of it) is built on the server; since the owner's Q7 (a) of
  10 Dec 2026, CX20b8 offers it on Free from a program's page, a paid card and the first run's reveal (TRN-038).
  Since CX11a3 a follow keeps its paused house weeks and moved sessions as dates alone, beside it, its first day
  moves until a session is begun, and the starter and each of its sessions are read before a start; none of them is a
  date operation of a mesocycle or dates a workout.
- The health self-check (the coachless plan's default 16 and R21; the trainee fix plan's CX15, CLI-031) opens once built
  under the owner's word of 2 Dec 2026, with plan-final's words for the lawyer to adjust: three questions before a
  session TB Gym hands over or one of its programs, on Free and Pro alone, only the date kept and only on the phone. It
  is a prompt the screens give, not a server check, and the Health step below Max stays closed.
- A trainee's answers live on their profile in Clients (the trainee fix plan's CX13a, CLI-032), never on a phone:
  the five as codes, the first run's end and key, and the first tap on "I want one", which the platform admin's House
  read counts. Infrastructure maps the answers to StarterMatch's codes by name (`FirstRunService`), so the modules
  still reference only the SharedKernel.
- A program a trainee starts falls on the weekdays they chose (11 Dec 2026, the trainee fix plan's CX20a6, the lead's
  call L174, TRN-044), as the coachless plan's start sheet draws it ("Your days: Thu and Sat", "Day A waits for
  Thursday"). Start places every week's sessions by `HouseProgramDays` 1.0, a pure rule in Training fed the weekdays
  from Clients by value through the snapshot step's terms, all or nothing for a block (L175); a count of days or "Not
  sure yet" places nothing, and Assign program never uses it. The other way was no placement: Start keeping the
  program's own days counted from today, as it did, with the shelf only saying which days those are and no "Change".
  The block's dates do not move, so no coverage, overlap or money rule changes, and a later change of days moves no
  started block (L177): moving sessions not started is rescheduling, with its own checks (TRN-011).
- Running a program again is the ordinary Start or follow (12 Dec 2026, the trainee fix plan's CX22a, the lead's call
  L278, TRN-051): a new block or follow from week 1 at the latest published version, its maxes picked as any Start picks
  them, the earlier run left as it was; TB Gym raises no weight, max or guide by itself. A program's end (TRN-050) is two
  reads and a field of the finish for the house's trainees nobody coaches, and writes nothing.

## Migration and recovery

`HouseAndTraineeSignUp` adds the two columns with constant defaults (no row is rewritten), the two tables,
their checks and triggers, and `SignUp` as a first coach-history reason. It reverts cleanly while no space is
marked; once a house, a setting, a sign-up, a self-directed profile or a consumer terms document exists,
its `Down` stops with "roll forward", since those are facts the earlier schema cannot hold. Since N9b1, `house set`
also makes the house's Free plan, which `house clear` takes off sale but keeps, so `HouseFreePlan`'s own `Down` refuses
first once a space has been marked. N9c3's `HousePrograms` reverts while no trainee has started a program; after that
its `Down` stops with "roll forward" too. T1a's `TraineeSignUpWaitingLine` adds the email's moment to a sign-up, lets
the guard trigger take it once, adds `PlaceOpened` to the notices and `CK_ClientProfiles_TraineeBirthDate` NOT VALID;
its `Down` restores the guard and drops them while nobody has been let in by the Worker; once a `PlaceOpened` notice
exists it stops with "roll forward". T4a's `WeightUnitAskedOnce` adds no house fact: its `Down` drops the account's
unit moment and the load check, and reverting loses only which accounts chose their unit. T10a's `WorkoutRoutines`
adds the two routine tables, a workout's `OwnName` and `SourceRoutineId` and T9b's guard with their two rules; its
`Down` restores T9b's guard and drops them while no routine is saved and no workout named, and stops with "roll
forward" once one is, since both are what a person typed. T11a's `OwnExercises` adds the owner's column, its key and
check, the trainee's name index and the library's name index narrowed to the library's rows; its `Down` restores the
index across the table and drops the rest while no trainee has added an exercise, and stops with "roll forward" once
one has, since dropping the owner would put a trainee's private exercise in the library. CX02a's `HousePlanNotices`
widens the outbox's kinds by the house's three plan notices; its `Down` narrows them back while none is queued and
stops with "roll forward" once one is. CX19a's `HouseProgramListingFacts` adds a listing's six facts, their checks and
the one-a-place Start here index, rewriting no row; its `Down` drops them while no listing holds a fact and stops with
"roll forward" once one does, since those are what the staff typed. CX11a1's `StarterFollows` adds the follows' table, its
guard and its house trigger; its `Down` drops them while nobody has followed the starter and stops with "roll forward"
once someone has. CX11a2's `CoachWorkouts` adds a workout's house session, program and follow and an exercise's
program exercise, their checks, guard and indexes, and the history triggers that freeze them; its `Down` restores
T10a's and T9a's triggers and drops the rest while no workout names a house session, and stops with "roll forward"
once one does. CX11a3's `StarterDays` adds a follow's paused weeks and moved sessions, their indexes, house triggers and
guard; its `Down` drops them while no week is paused and no session moved, and stops with "roll forward" once one is. CX13a's
`TraineeAnswers` adds a profile's answers, the first run's end, key and fingerprint and the home ask, their checks and
the key's index, and keeps the end and the key through AccountClosure's freeze; its `Down` restores that freeze and
drops them while nobody has answered, ended a first run or asked, and stops with "roll forward" once someone has.
CX17a's `FoodLog` adds the calorie log's three tables, their checks, keys and indexes, the guard keeping them to
self-directed trainees and their append-only triggers; its `Down` drops them while no item is kept and stops with "roll
forward" once one is.
