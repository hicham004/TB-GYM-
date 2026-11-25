# The trainee fix plan, November 2026

On 15 November 2026 two reviews checked how the app handles people who train without a coach (the house's
trainees on Free, Pro+ and Max) and clients left waiting for a coach:
[the first review](TRAINEE-REVIEW-2026-11.md), 63 findings and a comparison with fifteen other products, and
[the second review](TRAINEE-SECOND-REVIEW-2026-11.md), five more defects and seven corrections to the first.
The owner then asked for a fix plan for all of it, with the small details written down and nothing assumed.

This file is that plan. Section 0 says what is built. Before it was written:

- Six readers went through the code of each area and wrote down, file by file, what it does today and the
  smallest correct fix. Their main claims were checked again in the code.
- The commercial apps publish no source, so seven open-source workout trackers were cloned and read instead
  (wger, Liftosaur, LiftLog, workout-cool, Flex, openGym and wger's app), and the help centres and public API
  pages of Hevy, Strong, JEFIT, Boostcamp, Fitbod, Caliber and Ladder were read for the small behaviours. A
  last pass read Whish's own terms, how others take payment by hand, and the published guidance on safe
  sign-up. Section 5 says what was taken from them. Five of the seven are AGPL: ideas only, no code is
  copied.
- The owner answered 22 questions on 15 November 2026, and one more on 17 November 2026 with the go to
  build the first group. Section 3 records every answer.

Section 0 lists the rows in order with their status. Section 1 says how a row is built. Section 2 says what
each row builds. Section 3 holds the owner's decisions, the choices this plan made on its own (each one the
owner can overturn), and what is left out. Section 4 says where every finding went. Section 5 is the evidence
from other apps. AGENTS.md, DOMAIN-RULES.md and UI-REDESIGN-PLAN.md apply to every row.

Ids used here: F, P, S, W, V, X and D are the first review's. SR1 to SR5 are the second review's R1 to R5
(renamed, since R rows belong to the UI plan). E1 to E28 were found while this plan was written; section 4
lists them.

## 0. Build status

One row is one chat, in this order. A chat builds the first row that is Open. The third column is the owner's
word: an item it leaves out is not built. A status reads Open, Done · date · commit, Built, not committed,
Blocked (with the question), or Waits (the owner has not opened its group). A choice a row makes that its
spec did not settle, and an item it leaves out, wait for the owner in section 3.

On 17 November 2026 the owner said go on the first group, T0 to T12b. The rows after it read Waits: the
runner passes over them, and the owner opens a group by saying so.

| Step | What | The owner's decisions and what is left out | Status |
| --- | --- | --- | --- |
| T0 | Fresh restores build again | Housekeeping, no decision. The SignalR packages go to 10.0.15, which a worktree already tested. | Done · 2026-11-17 · 2aadca3; no lines added to section 3 |
| | **Before any stranger signs up** | | |
| T1a | Sign-up's dead ends · the server | D13: people who confirmed on a full week are let in automatically when places open, oldest first, and emailed. | Done · 2026-11-17 · 592bffc; two lines added to section 3 |
| T1b | Sign-up's dead ends · on screen | D12: no mockups, the owner judges the built screens (every row). | Done · 2026-11-17 · bd73a91; four lines added to section 3 |
| T2a1 | The public form made safe · the server: nothing before the email is proven, one answer, one mailbox | The lead's call: the password is chosen after the email is proven. Left out: nothing. | Done · 2026-11-17 · 17f9e20; five lines added to section 3 |
| T2a2 | The public form made safe · the server: wrong passwords count, the password rule, the changed-password email | L25: no rule about kinds, a list of common passwords, 12 characters. L27: an email when a password changes. | Done · 2026-11-18 · f924cbf; three lines added to section 3 |
| T2b | The public form made safe · on screen | | Done · 2026-11-18 · 668e525; four lines added to section 3 |
| T2c | The coach's sign-up through the same door | D19: the same fix for the coaches' form. | Done · 2026-11-18 · bd7a1d3; five lines added to section 3 |
| T3a | One reader, true words · the server and the one read: the profile read once, Try again, the space's mark, `/me/coach`, the notices | Split from T3 by its chat (2026-11-18). D6 and D11 are T3b's. | Done · 2026-11-18 · c8eb6e9; six lines added to section 3 |
| T3b | One reader, true words · the words on screen | D6: TB Gym's coach may open what a trainee logs, and the trainee is told. D11: the note in a workout is a note to self. | Done · 2026-11-18 · cc46e8d; ten lines added to section 3 |
| T4a | The first run, the unit asked once, the public page · the server: the unit's moment, the load check, the empty library | Split from T4 by its chat (2026-11-18). L2, L3. D7 and every screen are T4b's. | Done · 2026-11-18 · ed7091d; two lines added to section 3 |
| T4b | The first run, the unit asked once, the public page · on screen | D7: one quiet link on the homepage and on sign-in. Left out: pictures on the public page, and "days a week". | Done · 2026-11-18 · f9f9a53; five lines added to section 3 |
| T5a | The player's basics · logging: the set above, ✓ with nothing typed, a far-off weight, the empty player, landing, one accent, the finish screen | Split from T5 by its chat (2026-11-18): items 1 to 7. Items 8 to 15 are T5b's. | Done · 2026-11-18 · 1e617be; four lines added to section 3 |
| T5b | The player's basics · on every phone: the screen reader's line, the wake lock, a logged set's unit, the swipe, the finish question, ×, touch sizes, the boxes' limits | Split from T5 by its chat (2026-11-18): items 8 to 15. | Done · 2026-11-18 · 3eb0af8; four lines added to section 3 |
| T6 | Small fixes on Today, the picker, the library and Progress | | Done · 2026-11-19 · 547422d; four lines added to section 3 |
| T7 | Instructions where the lifting happens | | Done · 2026-11-19 · 5af25ee; four lines added to section 3 |
| T8 | The day a workout was done, and what comes next | The lead's call: every coaching space shows the day a late session was really done. | Done · 2026-11-19 · 207c0c3; five lines added to section 3 |
| T9a | Own workouts: discard, and a past workout's page · the server | D5: a trainee may discard, correct and remove a workout of their own. Nothing is erased. | Done · 2026-11-19 · 8ab1ada; four lines added to section 3 |
| T9b | Own workouts: remove and correct · the server | D5. A program's workout stays frozen. | Done · 2026-11-19 · 8a49a8a; two lines added to section 3 |
| T9c | Own workouts: discard, remove, correct · on screen | | Done · 2026-11-19 · 1b69d78; seven lines added to section 3 |
| T10a | Routines · the server | D9: three saved routines on Free. The number is a house setting. | Done · 2026-11-19 · f7c0821; seven lines added to section 3 |
| T10b | Routines · on screen | | Done · 2026-11-19 · 72560c1; seven lines added to section 3 |
| T11a | Exercises of one's own · the server: the owner's rows kept out of every other read, the four routes, the cap, where they count, the pool searched by name | Split from T11 by its chat (2026-11-19): items 1 to 4 and 6. D4: private, up to seven. The number is a house setting. | Done · 2026-11-19 · 219870b; seven lines added to section 3 |
| T11b | Exercises of one's own · on screen: the picker's "Your exercises" and its sheet, the library page, the House page's words | Split from T11 by its chat (2026-11-19): item 5 and the small details' screens. D4. | Done · 2026-11-19 · e753456; seven lines added to section 3 |
| T12a | Records by strength · the server | D10: "PR" is the strongest set by estimated one-rep max, all-time. "Heaviest weight" is its own mark. The estimate's number is hidden on Free. | Done · 2026-11-20 · 86e03a8; six lines added to section 3 |
| T12b | Records by strength · on screen | D10. Changes coaches' screens too. | Done · 2026-11-20 · b005eed; nine lines added to section 3 |
| | **Before any money is taken** | | |
| T13a | Telling the trainee · the server | D11: a WhatsApp number the admin sets shows while an ask is open or a paid plan runs. | Waits · the owner opens this group |
| T13b | Telling the trainee · on screen | | Waits · the owner opens this group |
| T14a | The staff's money desk · the server | D14: money asks show under Needs you on the coach's Today. D16: staff book a plan and record its payment in one step, for cash. Left out: voiding a receipt (D17, later). | Waits · the owner opens this group |
| T14b | The staff's money desk · on screen | | Waits · the owner opens this group |
| T15 | Trainees shown as trainees | D15: trainees stay in the coaching numbers, and get a line of their own. | Waits · the owner opens this group |
| T16a | Programs that cannot trap · the server | D2: access stays "for the paid period only". A plan is sold longer than its programs, and the app warns and tells. D18: trainees get the coaches' max calculator. | Waits · the owner opens this group |
| T16b | Programs that cannot trap · on screen | | Waits · the owner opens this group |
| T16c | Programs that cannot trap · a coach's client | D21: a client may finish a workout left open when their plan ran out. No new sets, nothing new started. Changes every coaching space. Left out: a coach closing it. | Waits · the owner opens this group |
| T17 | One starter program on Free | D1. | Waits · the owner opens this group |
| T18 | The house is not billed | D8. | Waits · the owner opens this group |
| T19 | The Whish number, safely | | Waits · the owner opens this group |
| | **Max, before it is switched on** | | |
| T20a | Max by application · the server | D3: an ask for Max holds nothing. Staff offer a place. | Waits · the owner opens this group |
| T20b | Max by application · on screen | | Waits · the owner opens this group |
| T21 | Max's first day, and a house with no Coach | | Waits · the owner opens this group |
| | **Every coaching space, and the house's own numbers** | | |
| T22 | Clients waiting for a coach, and one leak | D20: a waiting client can remind the owner once a week. | Waits · the owner opens this group |
| T23 | The house's numbers and its storage | | Waits · the owner opens this group |
| T24 | The whole journey again | | Waits · the owner opens this group |

Later, not rows (section 3 says why): voiding a receipt recorded by mistake (D17); a weekly recap, reminders
and a streak; closing a forgotten workout by itself; a "best at each rep count" table; pictures on the public
page; "days a week" in the first run; Pro; a coach closing a client's abandoned workout (D21 chose the client
finishing it); WebP uploads; a unit per exercise; warm-up sets.

## 1. How a row is built

**Where.** On this laptop, by the plan runner, one fresh chat per Open row, as the notes plan was built:
ultracode on, with at most four readers and one adversarial review of at most four lenses (the owner's limits
of 10 November 2026). Every chat, and every agent it starts, runs on Opus 5.5 at extra-high effort (the
owner, 17 November 2026). The plan was registered in the runner that day: `-Plan trainee` is the default of
`scripts/plan-runner.ps1` and `scripts/start-plan-runner.ps1`, and `docs/ROADMAP.md` names the plan. A row is
never built by a chat that also edits the runner.

**Size.** 37 rows. The notes plan's last five rows, on 14 November 2026, took between 1 hour 41 minutes and
3 hours 3 minutes each on Opus at extra-high effort. Its rows cost about 7 points of the weekly limit each at
max effort; the cost at extra-high was not measured. The four groups in section 0 are natural places to stop
and look. The first group alone makes Free ready for a stranger, and it is the only one open: the runner
stops after its last row and runs the full backend suite and Vitest once.

**What every row keeps.**

- AGENTS.md's rules. The backend is the source of truth and no rule lives only in Angular. Every tenant-owned
  row carries its tenant, and its tests include the unauthorized and wrong-tenant cases. History that AGENTS.md
  names append-only stays append-only. No money rule, price or legal wording is invented by a chat.
- Coaches' spaces do not change unless the row says so. The rows that do say it in their first lines: T2c,
  T4, T5, T6, T7, T8, T9a, T9c, T12a, T12b, T16c and T22.
- Everything stays switched off until the owner turns it on. A new house setting starts empty, and its row says
  what empty means. Sign-up, asks and Max open only when their settings are filled (CLI-023).
- The trainee's words. To a trainee on Free or Pro+ the app never says "your coach", "your coaching space" or
  "pool". TB Gym is the one acting ("TB Gym booked your plan"). The exercises are "TB Gym's exercises" or "the
  exercise library". What a trainee pays for is a "plan", never a "pass". A Max trainee keeps the coach words.
  T3 builds the one place that knows who is reading; later rows use it.
- Nothing sensitive (health answers, photos, notes) reaches logs, analytics, exceptions or notice payloads. A
  notice names no plan, price or day (NOT-006).
- The first download is 477.51 kB against a 520 kB limit: the UI plan's R9.1a moved the coach's shell out of it
  (515.45 to 475.60 kB), R9.1b's dock frame added 0.63 kB and R9.1c's kept fold 1.28 kB (R7.1a had moved the client's bar, 518.79 to 513.89). A web row measures it before
  and after and names both numbers. New trainee code goes in lazy files. A row that would pass 519.5 kB first
  moves trainee-only code out of the first download and says what moved.
- Where a row changes a rule it updates DOMAIN-RULES.md, the ADR or ARCHITECTURE.md in a few lines. A business
  decision of section 3 that changes an ADR is written there by the first row that builds it.
- Today's card and the dock's plate show one day (the UI plan's R7.2b and R7.2c). Since R7.2c the plate is
  Today's one button: the card has no filled link for a session due, a workout begun or one of one's own (its
  workout's name is the link), and a trainee's start card keeps Start a workout beside the quiet plate. A row
  that changes a state of Today's card names the plate's look for it (§5 M0 "Its looks" in the UI plan) and
  keeps the two in step through `ClientDayStore` (`core/client-day`).

**Checks,** in proportion to what changed, as the notes plan's section 1 says and never the whole backend suite
inside a row. A server row builds the backend, runs the domain and architecture tests whole, and runs the
integration classes it added or changed plus every class that calls what its diff changed, inside
`scripts/TestPostgres.ps1` with a container name of its own. A web row runs `format:check`, `lint`, the
production build, the Vitest files of the code it changed, the mocked Playwright specs of the screens it
changed and `git diff --check`. When the run has built its rows, the runner runs the full backend suite and
Vitest once.

**Screens.** No mockups this time (D12): the owner judges what is built. So every new or changed screen gets a
live pass on a fresh demo in a throwaway database of the chat's own, never the owner's API (5134), web (4200)
or the `tbgym` and `tbgym_demo` databases. Stills go to `artifacts/trainee-plan/<row>/` (git-ignored): 390 px
and 1440 px, light and dark, plus 320 px and 200% text for a screen a trainee sees. Axe clean, no sideways
scroll, and at 200% no two words overlap (the first review's sweep passed while day names collided). The
report names the stills. The demo's house has no trainee until T24, so a row signs its own trainees up, as
`artifacts/review-trainees/` did (its scripts are a model, not a dependency).

**Choices.** A technical question is the chat's. A product choice the row does not settle is built the way
closest to section 3 and listed there under "Waiting for the owner" (the row, the question, what was built,
the other way, a recommendation). A new money rule, legal wording or work outside the row is left out and
listed. No chat stops the run for a decision. A row too big for one chat is split (T9a, T9b); the first part
is built and committed and the rest stays Open.

**Commits.** A chat stages only its row's files by explicit path, commits once its checks are green, then
records the hash in its status row in a second small commit. No co-author or "Generated with" lines. It never
pushes; the runner does.

## 2. What each row builds

Paths are short: `Application/` is `src/backend/TB.Gym.Infrastructure/Application/`, `Modules/<Name>/` is
`src/backend/Modules/<Name>/TB.Gym.Modules.<Name>/`, and `features/`, `core/`, `ui/` and `shell/` are under
`src/web/src/app/`. Line numbers are from commit `124cc0d`; a chat reads the code again.

### T0 · Fresh restores build again

**Fixes** X1, in part.

**Today.** `Directory.Packages.props` pins `Microsoft.AspNetCore.SignalR.StackExchangeRedis` and
`Microsoft.AspNetCore.SignalR.Client` at 10.0.13. Advisory GHSA-wr8v-9x5q-ggcm (10 November 2026) names every
version up to 10.0.14, so every fresh restore fails under warnings-as-errors: a new worktree, the Docker
images, the Render copy. The main tree hides it because its restores are no-ops.

**Builds.** Both packages to 10.0.15, in lockstep, and the comment above them. Nothing else.

**Small details.** The full suite has passed on `124cc0d` only in pieces: the runner's final check was cut by
standby on 14 November (2,337 passed, 12 failed across the standby, 259 never ran), and the 271 never-run
methods passed in a worktree the next day. This plan's final check is the first whole run on the final code.

**Tests.** The build; the architecture tests whole; `Phase6B2AMessagingTests`,
`Phase6B2BRealtimeMessagingTests` and `ApiSmokeTests` (154 of 154 on 10.0.15 in the worktree).

### T1a · Sign-up's dead ends, the server

**Fixes** F1, F2, X7 (third part), E17, E22. Decision D13.

**Today.**

- A place is taken when the email is confirmed (`Application/TraineeSignUpService.cs:307-363`). A person who
  confirms on a full week has a confirmed account, a sign-up row that is not finished, and no membership. Only
  `GET /api/auth/register/trainee` knows it (`callerSignUp: "Waiting"`), and not while sign-up is Closed. When
  places open nobody is admitted or told, and finishing asks for the name and date of birth again.
- No route sends a confirmation link again, for coaches either (`Modules/Identity/IdentityEndpoints.cs:19-103`).
  The link lasts one day by the framework's default, which nothing sets. The sweep frees the email two days
  after the form was sent.
- The sweep also drops a confirmed, waiting sign-up two days after the form
  (`Application/HouseAdminService.cs:201-205`), usually before the week reopens (E17).
- `PUT /api/client-profile/me/intake` with no date of birth erases the date sign-up checked
  (`Modules/Clients/ClientProfile.cs:216-221`).
- With the age setting emptied, the profile's age check falls back to 18 whatever age was in force
  (`Application/ClientProfileApplicationService.cs:908`) (E22).

**Builds.**

1. The status read answers for the caller's own waiting row even when sign-up is Closed, and adds
   `waitingUntil`, the house day the row is kept to.
2. Admitting by itself (D13). On its hourly tick the house's sweep (`TraineeSignUpSweepWorker`) admits
   confirmed, waiting sign-ups, oldest confirmation first, while sign-up is open and the week has room, under
   the house lock `CompleteAsync` already takes. Admission uses the name and date of birth the row holds. The
   age is checked again, and a row that fails stays waiting. Each admitted person gets one email through the
   action-mail outbox (a new kind with no token): "Your place at TB Gym is open" / "A place opened and your
   account is ready. Sign in to start training.", with a link to sign-in.
3. `JoinSignedInAsync` uses the row's name and date of birth when the request sends none, so a person who
   comes back before the tick finishes in one tap.
4. `POST /api/auth/confirmation-link`: anonymous, antiforgery, a rate policy of its own (10 an hour per
   address). Body `{ email }` or `{ userId }`. Always `202 { message }`: the same body and the same work (one
   lookup, one mail-request insert) whoever asks. The request names an account only when it exists, is
   unconfirmed, is not blocked and is under its own limit: one every 2 minutes and five a day, counted on the
   existing index `IX_AccountActionMailRequests_Subject_ActionKind_RequestedAtUtc`. A resend restarts a house
   sign-up's sweep clock. Forgot password for an unconfirmed account queues the confirmation link.
5. The link's lifetime is set explicitly, one day, in both composition roots, so "It works for one day" stays
   true.
6. The sweep keeps a confirmed, waiting row for `TraineeSignUps:RemoveWaitingAfterDays` (default 90) from its
   confirmation. That day is what `waitingUntil` returns. Unconfirmed rows go as today.
7. The date of birth stays. `UpdateIntake` refuses emptying it on a self-directed profile, on the self route
   and the staff route: "Your date of birth stays on your profile. Change it if it is wrong." A check
   constraint `CK_ClientProfiles_TraineeBirthDate` (not self-directed, or anonymised, or a date), added
   `NOT VALID` so a row already blanked does not stop the migration. `CreateForHouseSignUp` takes a non-null
   date.
8. `HouseAgeRefusalAsync` reads the age last in force (the newest non-empty change of the setting) when the
   setting stands empty.

**Small details.**

- Admission and a manual join can race. Both take the house lock; the loser finds the membership and answers
  `trainee_already_joined`, which the screen treats as done.
- The week is the house's (Beirut), from the server. A tick that crosses Monday 00:00 admits against the new
  week.
- One email per admission: the outbox key carries the sign-up's id.
- A person who is also a coach's client is admitted the same way and told by the same email.
- CLI-024 said sign-up "stores no waitlist". D13 replaces that sentence: the waiting rows are the list.
- No log line names an email (the existing `existing-account` reason stays as it is).

**Rules and docs.** CLI-024, CLI-025 ("nothing sends a second" goes), ADR 0041, ADR 0021 (a new mail kind),
`docs/GO-LIVE.md:129`.

**Tests.** `N9a1TraineeSignUpTests`: the closed read and `waitingUntil`; a join with no names; two taps at
once; admission oldest first, stopping at the cap, racing a manual join, never while Closed; one email each; a
row past its days removed. `Phase6B3CActionMailTests`: a resend materialises; confirmed, unknown and blocked
accounts answer alike with the same row count; the limits. `N9a1HouseTests`: the date refused on both routes,
the constraint by raw SQL, the age read from the last value in force. `A11aSignUpTests`, `A2SessionTests`,
`A10bApiSurfaceTests`. `N9eAccountClosureTests`: closing an account still empties the date.

**As built** (17 November 2026), for T1b. `GET /api/auth/register/trainee` adds `waitingUntil` (a house date) beside
`callerSignUp: "Waiting"`; while Closed that person gets only `{ status, callerSignUp, waitingUntil }`. The day is the
house date the email was proven plus `TraineeSignUps:RemoveWaitingAfterDays` calendar days. The one-tap finish is
`POST /api/auth/register/trainee` signed in with `email` and `formStamp` and no names or date (the stamp's three
seconds still apply); a tap after the place was given answers 409 `trainee_already_joined`. `POST
/api/auth/confirmation-link` takes `{ email }` or `{ userId }` and always answers 202 `{ message, developmentActionUrl:
null, emailAvailable }`. The email is a workspace notice (`PlaceOpened`, ADR 0027), not account mail. A waiting
sign-up whose account came into the house another way is removed, not admitted. The web client is not regenerated:
T1b does it.

### T1b · Sign-up's dead ends, on screen

**Fixes** F1 and F2 (the screens), V2, V11, V13, X10.

**Builds.**

1. The waiting screen. With no memberships, the dashboard reads the sign-up status. `Waiting` renders a new
   `TraineeWaiting` (built on `app-empty-state`). Anything else, or a failed read, renders today's screen
   unchanged: N9's outline keeps "You are not part of a coaching space right now" as it is for everyone else.
   - Full: "Your place is waiting" / "Your email is confirmed, but this week's places are taken. TB Gym lets
     you in as soon as a place opens, and emails you. Sign-up opens again on {Monday}."
   - Open: "A place is open" / "Your email is confirmed and a place is open now." / "Finish signing up" (one
     tap, no fields).
   - Closed: "Sign-up is closed right now" / "Your email is confirmed, but TB Gym isn't taking new sign-ups at
     the moment. You'll get an email when a place opens."
   - Each ends "We keep your sign-up until {date}."
2. "Send the link again", in four places, with one answer: "If that account is still waiting to be confirmed,
   a new link is on its way. It works for one day."
   - Sign-in, beside "Confirm your email before signing in." (the template never read `needsConfirmation`,
     `features/auth/sign-in.ts:64,114`).
   - Sign-in, a note: "Waiting for a confirmation email? Send it again", to a new `/auth/confirmation-link`
     page with one email field, as forgot-password.
   - The confirm page's error state: "Send a new link", using the link's `userId`, read before the scrub.
   - Sign-up's "Check your email".
3. V2. `app.html:35` hard-codes `data-mode="light"` on the member bar. It becomes
   `[attr.data-mode]="contentMode()"`, and `.brand-mark`'s `color: white` becomes `var(--tb-bg)`
   (`app.scss:136`). `/train` and `/legal` stay light, and so does the bar there.
4. V11. `forget` in `features/train/train-sign-up.ts` also clears the summary's message when it came from a
   field refusal and no server message is left.
5. X10. `logout()` calls `tenants.unload()`, as `expire()` does, so a person with two spaces lands where they
   were. `load()` already drops a space the next account is not in.
6. V13 is the development server, not production: nginx gives a signed-in request `index.csr.html`, titled
   "TB Gym". Add a title assertion to `e2e/built/home-prerender.e2e.ts`; nothing else.

**Small details.** `opensAgainOn` is a house date: print it with `weekdayOf`, and reuse `houseClock`'s line for
a device abroad. The answer line is `role="status"` and takes focus; the button rests 60 seconds. A second tap
on "Finish signing up" answers `trainee_already_joined`: open Today. Once the sweep admits the person, the
waiting screen's next read finds a membership and opens Today.

**Tests.** `dashboard.spec.ts`, `sign-in.spec.ts`, `confirm-email.spec.ts`, `train-sign-up.spec.ts`,
`app.spec.ts`, `auth.store.spec.ts` (the pinned "forgets the space" case changes),
`tenant-selection-persistence.spec.ts`; `train.e2e.ts` at 320 and 390, dark, 200%; `auth.e2e.ts`;
`member-bar.e2e.ts` in dark at 390 and 1440.

**As built** (17 November 2026), for T2b and T2c. "Send the link again" is one component,
`features/auth/confirmation-link-resend.ts` (`[email]` or `[userId]`, `label`), over `ConfirmationLinkSender` and
`ConfirmationLinkApi` in `confirmation-link-sender.ts`, kept out of `ApiClient` and the first download; the page
`/auth/confirmation-link` uses the same sender. Its line is a status region of its own, never inside another one.
Today with no space defers `NoSpace` (`features/dashboard/no-space.ts`), signed in only, which reads the sign-up and
shows `TraineeWaiting` or N9's screen; a read that comes back after signing out changes nothing. The web client is
regenerated (`waitingUntil`, `ConfirmationLinkRequest`). Signing out now keeps `tb-gym.active-tenant`, as an ended
session does; only another account's session or closing the account forgets it.

### T2a · The public form made safe, the server

**Fixes** F15 (all four), E19, E20. The second review makes the first of the four its own launch gate.

**Today.**

- `RegisterCoreAsync` stores the typed password on the unconfirmed account
  (`Application/TraineeSignUpService.cs:486-497`) and confirming only confirms (`882-907`). Someone who
  registers another person's email with their own password can sign in once the real owner opens the link.
- An existing email answers 409 `existing_account_sign_in_required` and a new one 202. The existing branch
  returns before the password is validated, so it is also faster and ignores a weak password.
- A week's places are one per account, so "+tag" aliases of one mailbox can take them all.
- "Close my account" checks the password with no lock check and no failed-attempt count
  (`Application/AccountClosureService.cs:122-125`). `change-password` does the same
  (`IdentityEndpoints.cs:403`) (E19).
- The form's legal ticks are recorded before the mailbox is proven (`TraineeSignUpService.cs:517`), so a
  stranger's ticks stay on the owner's account (E20).

**Builds.**

1. No password, and no acceptance, before the mailbox is proven. Sign-up creates the account with no
   password; `RegisterTraineeRequest.Password` and the document ids leave the request.
   `POST /api/auth/confirm-email/check { userId, code }` answers `200 { passwordNeeded, documents }` or 400
   `invalid_or_expired_token`. `POST /api/auth/confirm-email` takes `password` and `legalDocumentIds`, required
   for an account with a waiting house sign-up or no password (400 `password` or `legal_acceptance_required`,
   nothing consumed). In the confirmation's transaction: confirm the email, remove any password, add the new
   one (which rotates the security stamp, so earlier links die), clear the failed count and the lock, record
   the acceptances, then `CompleteAsync`. Then a session cookie unless the account is blocked; 204.
2. One answer at sign-up. For an anonymous caller, after closed, fields, stamp, age and full: always 202 with
   one body.
   - No account: create it.
   - Unconfirmed account: replace its waiting row's name and date of birth with the latest and send the link,
     within T1a's limits.
   - Confirmed account: store nothing and mail the owner a notice (a new mail kind with no token, a link to
     `/train`): "Somebody tried to sign up to train with TB Gym with this email, which already has an account.
     Sign in, then open Train with TB Gym. If this wasn't you, ignore this message."
   - A unique-index race: 202.
   - Every branch does one lookup, one transaction and one mail-request insert.
3. One mailbox, one place. `TraineeMailboxRule` v1 in Tenancy: a key to compare with, never stored and never
   used to send. Gmail and Googlemail: dots removed and `+…` dropped. Proton and Fastmail: `+…` dropped.
   Every other domain: the address as typed, Outlook, Hotmail, Live, iCloud and Yahoo included. One place a
   house week per key:
   `CompleteAsync` and the sweep's admission leave a second alias waiting, and `JoinSignedInAsync` answers the
   existing 409 `trainee_sign_up_once_a_week`. It compares with the accounts confirmed this week, under the
   house lock already held. No migration.
4. Wrong passwords count. `CloseOwnAsync`, before the closing's transaction and in a scope of its own (a count
   written inside would roll back): locked answers 429 `account_locked` with `Retry-After` and sign-in's
   sentence; wrong calls `AccessFailedAsync`, then 400 `password` or 429. `change-password` shares the helper.
5. The password rule. Today it is 12 characters with four kinds: a digit, a small letter, a capital and a
   symbol (`WorkerDependencyInjection.cs:208-212`). It becomes: at least 12 characters, no rule about kinds,
   and refused when it is on a bundled list of the 10,000 most common passwords or holds the account's own
   email name. Up to 128 characters, and pasting works. Passwords people already have keep working.
6. A notice when a password changes. After change-password or a reset, one email to the account, a new mail
   kind with no token: "Your TB Gym password was changed" / "If this was you, nothing else is needed. If it
   wasn't, reset your password now."

**Small details.**

- Before confirmation no session can exist and no reset token is minted, so the password was the only thing a
  stranger could plant.
- Two tabs confirming at once are ordered by the row lock; the second link is spent.
- The development confirmation link stays in the answer for the capture adapter only. A test asserts that the
  three branches answer alike, status and body, under the provider adapter.
- The mailbox rule follows OWASP's rule for email: the address is kept as typed, and that is where mail goes.
  The key only compares. A provider enters the rule only on its own help page's word: Google's says dots and
  tags reach one Gmail mailbox, and Proton's and Fastmail's say tags do. Exchange can give a "+" address a
  mailbox of its own, Yahoo uses "-", and iCloud's page could not be read, so those stay as typed (the second
  review: never strip tags for every domain).
- The password rule follows NIST SP 800-63B-4: no composition rules, and a check against known common
  passwords. Its own figure for a password used alone is 15 characters; 12 is kept as today (section 3, L25).
  The list's source and licence are named in its file. The rule is the same for coaches.
- A name a stranger typed can be corrected in My profile; the age rule still holds.
- `docs/GO-LIVE.md`: no sign-up setting is filled before this row has shipped.

**Rules and docs.** CLI-024, CLI-025, CLI-027, CLI-010 (acceptance at confirmation), ADR 0041, ADR 0021.

**Tests.** `N9a1TraineeSignUpTests`: a stranger's sign-up leaves no working password after the owner confirms;
old links fail once a password is set; a weak password consumes nothing; existing, unconfirmed and new emails
answer alike (status, body, mail rows); an alias waits; two aliases at once; acceptances recorded only at
confirmation. `N9a1HouseSignUpDomainTests`: the key's table, one case a provider, and "as typed" for the rest.
`N9eAccountClosureTests`: five wrong passwords lock, and the count survives the refused closing. The password
rule: twelve small letters accepted; a common password refused; one holding the email's name refused; a
password made under the old rule still signs in. The changed-password email: once a change, never at the
first password.
`A11aSignUpTests`, `A16aLegalConsentTests`, and a `CapturedTestLog` check that no line names an email.

**Split** (17 November 2026), as section 1 allows for a row too big for one chat. **T2a1** builds 1, 2 and 3: nothing
set before the mailbox is proven, one answer at sign-up, one mailbox one place. **T2a2** builds 4, 5 and 6: wrong
passwords count when closing an account and changing a password, the password rule with its list, and the email when a
password changes. T2a2 reuses T2a1's notice with no token (a new kind on the account queue, its migration and the
dispatcher's branch): it adds `PasswordChanged` to the enum and the two vocabulary checks, its words to
`AccountActionEmailTemplates` and its page (`/auth/forgot-password`) to `BuildAccountNoticeUrl`; the mint guards
already hold only for the two kinds that carry a token, and `CK_AccountActionMailAttempts_NoticeMintsNothing` refuses
a mint for every other kind, so neither changes. The list for build 5 is prepared in
`artifacts/trainee-plan/T2a/CommonPasswords-for-T2a2.txt` (git-ignored), with its source and licence in its first
lines: the row's "10,000 most common passwords" are taken as the 10,000 most common of 12 to 128 characters, since the
usual list of 10,000 holds only 10 that long (section 3).

**As built, T2a1** (17 November 2026), for T2a2, T2b and T2c. The form takes `firstName`, `lastName`, `email`,
`birthDate`, `formStamp` and the honeypot; `RegisterTraineeRequest.Password` is gone, and `legalDocumentIds` stays,
read only from someone signed in who joins at once (section 3). Signed out, after closed, the fields, the stamp, the
age and a full week, every address is answered 202 `{ email, developmentConfirmationUrl, emailAvailable, joined: false
}`: a new one gets an account with no password and a waiting sign-up (its link in `developmentConfirmationUrl` under
the capture adapter only); an unconfirmed one's waiting sign-up takes the latest name and date of birth and its link
goes again under T1a's limit (source `trainee-sign-up-again`, never inline); a confirmed one stores nothing and its
owner gets `SignUpAttempted`, a notice with no token on the account queue, one a day at most, subject "Somebody tried
to sign up with your TB Gym email", linking to `/train`. `existing_account_sign_in_required` is no longer answered by
this route. `POST /api/auth/confirm-email/check { userId, code }` answers `200 { passwordNeeded, documents }`
(documents in the shape of `GET /api/legal/documents/to-accept`) or 400 `invalid_or_expired_token`, spending nothing.
`POST /api/auth/confirm-email { userId, code, password?, legalDocumentIds? }` judges the link first; a password is
needed for an account with none and for an unconfirmed one whose sign-up waits (400 validation `password`: "Choose a
password to finish." or the rule's words), then the documents (400 `legal_acceptance_required`); then confirms, sets
the password, clears the failed count and the lock, takes the sign-up's name as the account's, records the
acceptances, gives the place, and signs the person in unless blocked (204, a new cookie: the page refreshes its
antiforgery token). A coach's link (a password from registration, no sign-up) confirms as before with no session. The
second tab, and every older link, answers 400 `invalid_or_expired_token`. Until T2a2 the password rule is today's
(four kinds). Sign-in of an unconfirmed trainee now answers as a wrong password (`invalid_credentials`, and the lock
after five): there is no password to read before saying the email waits; confirming clears a stranger's count and
lock. A waiting address of a mailbox that took the week's place reads the week as Full on the status read, with the
day the next starts; the Worker weighs the first address of each mailbox in its line and passes such an address over
under the house's lock. A confirmation whose commit landed but whose answer was lost is answered 204 on its retry.
Migration `PasswordAfterTheEmailIsProven`. The web client is not regenerated: T2b does it.

**As built, T2a2** (17 November 2026), for T2b and T2c. `POST /api/auth/account/close` and `POST /api/auth/change-password`
count a wrong password as sign-in does, through one helper (`PasswordAttempts`, which unconfirmed sign-in now uses too):
a wrong one answers as before (closing: 400 `password` "That password isn't right."; changing: 400 `identity` "Your
current password isn't right.") and counts; the fifth, and any password while locked, answers 429 `account_locked`
with `Retry-After` and sign-in's sentence; a right one clears the count. A check whose count or clearing loses a race with another write of the account is answered as a wrong password, as
sign-in answers it. The closing checks it in a scope of its own before its transaction, and passes an account already
closed on to the closing, so a closing raced by another is never refused for its password or as locked: it answers 204,
or 401 once the first has ended the session (the stamp is checked on every request). The rule: Identity's four kinds are switched off, `PasswordRuleValidator` runs in both roots after
Identity's length check, and gives at most one refusal, none under 12 characters (Identity's "Use at least 12
characters." stands alone): `PasswordTooCommon` "This password is too common and easy to guess. Try a few words
together.", `PasswordHoldsEmailName` "Your password can't contain the first part of your email address." and
`PasswordTooLong` "Use at most 128 characters.". The list is
`src/backend/Modules/Identity/TB.Gym.Modules.Identity/CommonPasswords.txt`, embedded, the 10,000 prepared for this row
with its source and SecLists' MIT licence in its first lines. The screens still state the four kinds (section 3). The
notice: `PasswordChanged` (4) on the account queue, template `account.password-changed` v1 with the row's words, its
link `/auth/forgot-password`; sources `password-change` (asked by the account) and `password-reset` (by nobody); never
for a registration, an invitation's new account, a confirmation's password, or a reset of an account that had none.
Migration `PasswordChangedNotice` widens the two vocabulary checks; its Down stops with "roll forward" once one is
queued. Changing the password and closing the account now declare a 429 answer, so the API document changes; the web
client is still not regenerated: T2b regenerates it, with T2a1's changes.

### T2b · The public form made safe, on screen

**Fixes** F15 (the screens), E21, and the second review's note on the closing dialog.

**Builds.**

1. The sign-up form (`features/train/train-sign-up.*`) asks first name, last name, email and date of birth.
   Password, Confirm password and the documents' boxes move to the confirm page. Eight typed fields become
   six on the form.
2. One screen whatever the server did: "Check your email" / "We sent a message to {email}." / "No email after
   a few minutes? You may already have an account: sign in, or send the link again."
3. The confirm page no longer confirms on load. Today anything that opens the link and runs scripts confirms
   the account and takes a place (E21). It calls the check route, then shows "Choose a password to finish.
   You'll use it to sign in.", "Password", "Confirm password", the documents' boxes with the lawyer's sentence
   beside each when any is in force, and "Confirm and sign in". Then Today, signed in, after
   `auth.initialize(true)`, which also refreshes the antiforgery token.
4. The closing dialog (`features/account/close-account.html:80-87`): "Keep my account" filled, and "Close my
   account" outlined, its ink and border from `--tb-danger` in both modes. A lock shows under the password
   field in sign-in's words.

**Small details.** The password rule is said before typing, on this page and on reset-password, whose form
this reuses: "At least 12 characters. A few words together work well." An expired link shows T1b's "Send a
new link". Enter in the password field submits. No kit-wide `danger` button
is added: it would reach coaches' dialogs and needs a line in the UI plan (section 3).

**Tests.** `train-sign-up.spec.ts`, `confirm-email.spec.ts`, `close-account.spec.ts`; `train.e2e.ts`; a new
live `train-sign-up.e2e.ts` (sign up, open the link, choose a password, land on Today); `me.e2e.ts`, light and
dark.

**As built** (18 November 2026), for T2c. A visitor's form sends `firstName`, `lastName`, `email`, `birthDate`, the
stamp and the honeypot, with `legalDocumentIds: null`; someone signed in still ticks the documents on it (section 3,
T2a1). Its answer is one screen, T1b's resend under it, and its "Return to sign in" comes back to the form; a
signed-in form answered 202 and not joined means the session ended, and the page reads it again as before. `/auth/confirm-email` calls `confirm-email/check` on opening and confirms
nothing: `passwordNeeded` shows the row's sentence, Password and Confirm password with the rule's sentence, the
documents from the check and "Confirm and sign in"; a link that needs no password, a coach's, shows "Confirm my email"
alone. Confirming scrubs the code, reads the session again (`auth.initialize(true)`) and opens Today with `replaceUrl`;
with no session (a blocked account, a coach) it shows "Email confirmed" and "Continue to sign in". A refused password
shows the server's words under the field, `legal_acceptance_required` reads the documents again through the check, and
a spent link shows "Send a new link"; a link whose account is not a real id asks the server nothing and offers the
email page. The calls are `ConfirmEmailApi` (`features/auth/confirm-email-api.ts`), out of the first download;
`ApiClient.confirmEmail` is gone. T2c needs no change to this page: once the coach's form drops its
password, its link answers `passwordNeeded` and the page asks for one (then signs in, as the server decides). The
closing dialog's footer is "Keep my account" filled and "Close my account" outlined (`.close-danger`, `--tb-danger`),
and 429 `account_locked` shows under the password field. The five screens state "At least 12 characters. A few words
together work well." The web client is regenerated with T2a1's and T2a2's changes.

### T2c · The coach's sign-up through the same door

**Fixes** D19, E18. Changes the coaches' sign-up.

**Today.** `register/coach` stores the typed password on an unconfirmed account
(`Application/WorkspaceApplicationService.cs:62-92`), the same hole as the trainee form's. A stranger can also
block a coach's invitation: any existing account, unconfirmed too, answers "sign in first"
(`Application/InvitationApplicationService.cs:736-739`), and an unconfirmed account cannot reset its password.

**Builds.** The coach form takes no password and no ticks; T2b's confirm page asks for them. The same single
answer at sign-up, and the same "Send the link again". An invited person whose email has an unconfirmed
account is told to confirm it first, with the resend beside the sentence.

**Small details.** The demo generator and about ten test helpers register coaches with a password: they move
to the two-step path through one helper. `e2e/live/register-and-confirm.e2e.ts` changes with it. No sweep is
added for a coach's unconfirmed registration: the resend is the way back, and the space's name can be changed
in Settings.

**Rules and docs.** ADR 0002 (the confirmation step), CLI-010.

**Tests.** `A11aSignUpTests`, `Phase1WorkflowTests`, `DemoWorkspaceTests`; `register-coach.spec.ts`;
`auth.e2e.ts`, `invite-and-onboard.e2e.ts`, the live register spec.

**As built** (18 November 2026). `POST /api/auth/register/coach` takes `displayName`, `email`, `workspaceName` and the
region; `password` and `legalDocumentIds` left the request. The fields and the space's settings are judged first (400,
alike for every address); then every address gets 202 `{ email, developmentConfirmationUrl, emailAvailable }`: a new
one an account with no password, its space and Owner membership and its link (dev link from the capture adapter only);
an unconfirmed one its link again (source `coach-registration-again`, T1a's limit) and nothing stored; a confirmed
one nothing stored and the notice `RegistrationAttempted` (5) on the account queue (`coach-registration-existing-account`,
one a day, template `account.registration-attempted` v1, link `/auth/sign-in`; migration `RegistrationAttemptedNotice`,
its Down stops with "roll forward" once one is queued). `email_already_registered` and the registration's
`legal_acceptance_required` are gone. The confirmation (`EmailConfirmationService`) asks a password of every account
still unconfirmed (so a coach's from before T2c is replaced) and, for an unconfirmed account owning a space, the
documents in force for an owner (`LegalAudience.Owner`, platform and that space), recorded in the confirmation's
transaction; the coach is signed in and lands on their space's Today. The confirm page needed no change; its one-tap
branch stays for a link of an account already confirmed. Invitations: the public read gains `requiresEmailConfirmation`
(`requiresExistingAccountSignIn` is now for a confirmed account only), and acceptance answers 409
`existing_account_confirmation_required` for an unconfirmed account, writing nothing; the page shows "{email} has an
account that isn't confirmed yet." with Send the link again and "I've confirmed it", which reads the session and the
invitation again. Tests register coaches through one helper (`CoachSignUp` in the integration project); the demo
generator confirms its owners through `IEmailConfirmationService` with their password and documents. CLI-029 holds
the rule; CLI-010, CLI-024, NOT-026, NOT-027, NOT-029, ADR 0002, ARCHITECTURE and GO-LIVE were amended.

### T3 · One reader, true words

**Fixes** X4, F10, F11, F14, V3, X7 (second part), E15, E27. Decisions D6 and D11.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T3a** builds 1, 5, 6 and 7 below,
the removal email's sentence, and the server's three "pass" sentences of appendix A's house-programs row: the
server's part and the one read every later word needs. **T3b** builds 2, 3 (D6), 4 (D11) and 8, every other
sentence of appendix A, and "plan" for "pass" on the web. T3b uses T3a's `voice`, and it reads the profile in
the player during a program's workout, which T3a's player does not yet do.

**Today.** Only six web files read `selfDirected`; every other client template speaks to a coach's client.
Five screens read `GET /api/client-profile/me` separately and none retries, so one failed read hides "Start a
workout". "TB" is typed into Today and Me while "TS" is worked out from the space's name elsewhere.
`GetOwnCoachAsync` returns the named staff member's name to a Free trainee, and only the screens skip the call.

**Builds.**

1. One store. `ClientSelfStore` in `core/`, imported only from lazy feature files. For each workspace it reads
   the own profile once, retries on demand, and exposes `voice`: `client`, `trainee` (self-directed and not
   coached on Max), `max`, or `unknown` (words true for anyone). It replaces the reads at
   `features/dashboard/client-today.ts:456`, `features/account/client-account.ts:241`,
   `features/training/training-program.ts:388`, `today-training.ts:1826`, `pool-exercise.ts:291` and
   `house-programs.ts:396`. While the read has failed each screen offers "Try again": Today its existing
   "Couldn't load today. Try again to check your workout.", Training "We couldn't load your training.", the
   player its existing sentence, the exercise page "We couldn't check if you can start a workout here." It
   never guesses "coached".
2. The words. Every sentence in appendix A takes its trainee wording when `voice` is `trainee`, and a wording
   true for anyone when `unknown`.
3. Who can see (D6). One sentence, one constant, because the lawyer may reword it: "TB Gym's coach can see
   what you log: workouts, weigh-ins, measurements and photos." It shows on `/train` under the offer, on Me's
   card, and on the photo sheets in place of "Your coach can see these photos."
4. The note in a workout (D11, F10). For `trainee` on a program's workout: "Workout note", "Note (optional)",
   "Save note", "Note saved.", and under the box "Kept with this workout. Nobody at TB Gym is told." A Max
   trainee keeps the coach words on a program; on a workout of their own the box adds "Your coach isn't told
   about notes on your own workouts."
5. V3. `TenantMembershipView.isHouse` on `GET /api/tenants` (`Modules/Tenancy/TenantContracts.cs:35-42`). One
   function `spaceMark(membership)` in `shell/initials.ts` returns "TB" for the house and the initials
   otherwise. Today, Me's card and its space rows, the share card and the staff shell use it. Me's card shows
   an uploaded logo as Today does. It also retires the pick-by-name in `features/train/train.models.ts:67-75`.
6. `GetOwnCoachAsync` answers 404 for a self-directed trainee whom Max does not coach today.
7. Server wordings for a self-directed profile, chosen when the notice is queued (as
   `Application/TrainingApplicationService.Client.cs:707` already does): "TB Gym left a note on {workout}",
   "TB Gym set up a new program", "Someone else on TB Gym's team can now see your training and progress." The
   removal email says "contact the people who run it" to everyone.
8. E15. "You", "Coach" and "Set n" in the player become translatable, and note times follow the app's locale
   (`features/training/training-read.models.ts:109` fixes `en-GB`).

**Small details.**

- The note is not called private. The coach can read set notes in the exercise history, so the words promise
  only what is true: nobody is told.
- "Self-directed · TB Gym coaching space" is decision 25's wording and stays. "Coaching space" there is the
  space's own name, which the owner can change in Settings (section 3, the owner's steps).
- A person who is also a coach's client gets the voice of the space that is open.
- The store and the words must not grow the first download.

**Rules and docs.** UI plan §6: a trainee column for the words, "exercise library", "plan". NOT-006: new
template versions. CLI-022, CLI-026, ADR 0041: one line each.

**Tests.** Each spec beside the files in appendix A; `client-today.spec.ts`, `training-program.spec.ts`,
`today-training.own.spec.ts` ("says what is true for anyone…"), `pool-exercise.spec.ts`,
`client-account.spec.ts`, `share-card-maker.spec.ts`, `coach-shell.spec.ts`. `N9a1HouseTests`: `isHouse` true
only for the house and only to its members; `/me/coach` 404 on Free and Pro+, 200 on Max and for an invited
client. Playwright: `me.e2e.ts`, `notifications.e2e.ts`, `client-profile.e2e.ts`, `intake.e2e.ts`,
`share-cards.e2e.ts`, `exercise-pool.e2e.ts`, `house-programs.e2e.ts`.

**As built, T3a** (18 November 2026), for T3b. `ClientSelfStore` (`core/client-self/client-self.store.ts`, imported
only from lazy client screens) holds the open space's own profile with `status` and `voice` (`client`, `trainee`,
`max`, `unknown`; `voiceOf(profile)` is the rule, and `coachedByTheHouse` alone never makes a trainee). `refresh()`
asks the server again and shares a read already on its way; `read()` gives the kept answer; `accept(profile)` takes a
write's answer. Every call is untracked, so an effect that asks never comes to depend on the store. The six screens
ask with `refresh()` on arrival (the review: a kept answer showed a trainee whose Max ended "Waiting for a new
coach"). While the read has failed: Today shows its alert with Retry on a day with nothing assigned, Training
"We couldn’t load your training." with Try again above the finished workouts, the player its "Your workout
couldn’t be loaded" as an alert with Try again, the exercise page "We couldn’t check if you can start a workout
here." with Try again; Me shows no card and the programs page keeps Free's words. Training and the player still
treat Max as a trainee, and the player still reads the profile only when it has nothing to show: T3b reads the voice
during a program's workout for D11. The mark: `spaceMark(membership)` in `shell/initials.ts` and
`WorkspaceBrandStore.mark`, used by Today, Me's card and rows, the share card, the staff shell and Settings › Brand;
Me's card shows the logo. `houseMembership(memberships)` picks by `isHouse` (on `/train`, the sign-up's Today
links, the no-space screen and the signed-in join). Server: `isHouse` on `GET /api/tenants`; `/me/coach` 404 for a
trainee Max does not coach; an optional `traineeWording` flag on the training and commercial payloads (written only
when true, decided at queue time) picks `training.trainee-program-assigned` v1, `training.trainee-coach-workout-note`
v1 and `commercial.trainee-payment-required` v1, also when a started attempt is re-entered; the team notice is v2;
the removal email is v2; the house programs' refusals say "plan". The web still words "pass" itself
(`house-programs.models.ts`), which is T3b's.

**As built, T3b** (18 November 2026), for later rows. Web only. Each screen asks the store on arrival and keeps
`voiceOf(answer)` in a signal of its own (the store's `voice` reads `unknown` while a read is on its way); staff
screens and a coach's view of a client never ask. The player asks on every arrival and draws once it has answered;
Today's closed card and its rows wait for it too. Training tells `max` from `trainee` (Max keeps a trainee's
behaviour, with "No program yet" and, while `/me/coach` answers 404, "TB Gym will give you a new coach…"); the
programs page reads `/me/coach` on Max for its waiting line. `trainingReadAccessLabel(reason, voice)` and
`rowAccessLabel(reason, voice)` hold the closed words for every reader, and `ownTrainingClosedWords` is the first
with `trainee`. Progress's `Audience` carries `voice`; `ShareIdentity` too, and a drawn card is cached by its byline.
D6 is `TB_GYM_COACH_SEES` in `core/client-self/trainee-words.ts`. The intake's self subject carries the voice. E15:
a set's name is `setLabel()` (an `i18n-aria-label` with `{{ }}` sets a property, not the attribute), and note times
take `LOCALE_ID`. A start from a past workout with nothing left to copy says the web's own words, since the server's
still say "pool".

### T4 · The first run, the unit asked once, the public page

**Fixes** F13, F5, F3, F4, F16 (what needs no legal wording). Decision D7. The unit part changes the player
for coaches' clients too.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T4a** builds the server: build 1's
`WeightUnitChosenAtUtc`, `weightUnitChosen` and `CK_WorkoutSetPerformances_ActualLoadHasUnit`; build 6's 409, third
condition and the House read's count; build 7's count of the documents to accept (the age is already on the status
read, as `minimumAge`). **T4b** builds every screen: build 1's player order, the first pick saved as the account's and
Me's rename; builds 2 to 5; the House page's lines of builds 6 and 7; the date field's help; the web client
regenerated; and `e2e/live/train-sign-up.e2e.ts`, whose fresh demo's house holds no exercise, adds one before it signs
up, since sign-up now stays closed on an empty library.

**Today.**

- The player's "kg | lb" starts with neither chosen whenever nothing is prescribed and the lift has no last
  time. A typed load then answers "Select kg or lb before saving a load."
  (`features/training/today-training.ts:826`). The second review is right that a reps-only set needs no unit.
  The choice lives in the component's memory and is lost on re-entry. The account holds a unit
  (`PreferredWeightUnit`, "Body weight: kg | lb" under Me) whose default nobody chose, and TRN-016 and CLI-017
  keep the player from using it.
- After sign-in nothing is asked. The only questions sit behind Me › My profile, worded for a coach.
- `/train` sells Free in two sentences. Sign-in is headed "Coach and client access" / "Sign in to your
  coaching space." Nothing links to `/train`.
- Sign-up can open on an empty exercise library, and "Start a workout" then stores a workout nothing can be
  added to.
- The age is said only as a refusal.

**Builds.**

1. The unit, asked once. `identity."Users"."WeightUnitChosenAtUtc"` (nullable; set by
   `PUT /api/auth/me/weight-unit`; backfilled only where the value is `Pound`). `GET /api/auth/me` gains
   `weightUnitChosen`. The player's `unitFor` order becomes: the tap in this workout, the prescribed unit, the
   unit of this workout's last logged load, last time's loads, the account's unit when it was chosen, else
   neither (TRN-016's unselected choice stays for a person who never chose). The first unit a person picks in
   a workout is also saved as the account's when none was chosen. `settleOwnUnit` does not pin the account's
   unit, so an exercise last done in lb still opens in lb. Me's control is renamed "Weights: kg | lb", with
   "Body weight and lifting weights start in this unit. You can switch inside a workout." A database check
   `CK_WorkoutSetPerformances_ActualLoadHasUnit`: today only the domain guards it.
2. The first run. A card on a trainee's Today, above "Your workout", while the profile's `onboardingStatus` is
   `NotStarted`:
   - "Weights in" kg | lb, saved to the account.
   - "What are you training for?" Build muscle, Get stronger, Lose fat, Stay active: saved to `goals`.
   - "How long have you trained?" New to it, Under a year, 1 to 3 years, More than 3 years: saved to
     `trainingBackground`.
   - "Save" and "Not now". The two answers go through the intake route with the profile's version. No schema
     change.
3. The public page. Open gains three lines, true of Free today: "Exercises to pick from, with a demo where TB
   Gym has one." "Log every set, with last time's numbers beside it." "Your history and records, kept for
   you." Then T3's who-can-see sentence, then the clock line, last. Closed and Full gain "Write to us on
   WhatsApp" when the website's WhatsApp link is set; nothing is stored. Nothing about paid plans or prices:
   those are the house's offers, and they are switched off.
4. Sign-in: eyebrow "TB Gym", lead "Sign in to TB Gym."
5. The links (D7). "No coach? Train with TB Gym" as a third note on sign-in and as an item in the homepage's
   footer links (`features/home/home-finale.html:24-37`). Both are drawn only when the status read is not
   Closed, so nothing shows before the owner opens sign-up. Both pages are pre-rendered, so the line appears
   once the app has started: it sits last.
6. An empty library. `StartOwnWorkoutAsync`, after the in-progress check: no exercise in use answers 409
   `exercise_library_empty`, "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back
   soon.", with nothing stored and the day's count unchanged. Sign-up is Open only while the house's library
   holds an exercise in use (a third condition in `TraineeSignUpRule.IsOpenFor`). The House page shows the
   count and, at 0, "The exercise library is empty, so sign-up stays closed."
7. The age, before sending. The date field's help becomes "Sign-up is open to people aged {N} or older. For
   example, 27 3 1990.", the sentence already shipped as the refusal. The House page gains one line from the
   documents to accept: "People who sign up are asked to accept {n} documents." or "No document is published
   for people who sign up, so they are asked for none."

**Small details.**

- The card's save sets `InProgress`, so the card never returns. "Not now" is remembered on the device only. A
  409 on the version rereads and retries once. Radio groups, one column at 320 px.
- The unit shown is always the draft's unit. A typed number keeps its digits and takes the unit shown; nothing
  is ever converted. A coach's client changes only where nothing is prescribed and there is no last time.
- My profile's own wording for a trainee is in appendix A (T3).
- Sign-in is pre-rendered, so its words stay static.

**Rules and docs.** TRN-016, TRN-029 (v3), CLI-017, CLI-024 (the third condition), TRN-033, UI plan M2 and M8.
CLI-004 does not change.

**Tests.** `R25cWeightUnitTests`, `A4WorkoutPlayerTests`, `Phase3TrainingDomainTests` (a load without a unit
answers 400; the check refuses a crafted row); `N9b2OwnWorkoutTests` (409, no row, the count unchanged);
`N9a1HouseTests` (Open needs an exercise; the count). Web: the drafts spec ("…else on neither" changes),
`today-training.own.spec.ts`, `today-training.interaction.spec.ts`, `client-today.spec.ts`,
`client-profile.spec.ts`, `intake.models.spec.ts`, `train.spec.ts`, `sign-in.spec.ts`, `home-who.spec.ts` (the
pinned "no link" case changes), `home-finale.spec.ts`, `platform-house.spec.ts`. Playwright:
`workout-progress.e2e.ts`, `client-today.e2e.ts`, `train.e2e.ts`, `home.e2e.ts`, `legal.e2e.ts`.

**As built, T4a** (18 November 2026), for T4b. Server only. `GET /api/auth/me`, sign-in and both personal-setting
PUTs answer `weightUnitChosen`. `PUT /api/auth/me/weight-unit` stamps `identity."Users"."WeightUnitChosenAtUtc"` at the
first choice only (Kilogram counts; the stamp never moves), and the migration `WeightUnitAskedOnce` stamps the accounts
already on pounds, so a person who picked kilograms under Me before T4 reads as not chosen and is asked once more.
`CK_WorkoutSetPerformances_ActualLoadHasUnit` holds on every workout; the set route's 400 is the domain's, as before.
`POST /api/training/me/workouts` answers 409 `exercise_library_empty` with the row's sentence, after
`own_workout_in_progress` and before the day's limit, storing nothing. Sign-up (rule v2) is closed while the house's
library holds no exercise in use, at every door: the status read (which tells a stranger nothing more while closed),
the form, the signed-in join, the confirmation (a sign-up proven then waits) and the Worker's admission; `platform-admin
house set` says which. `GET /api/platform-admin/house`'s `signUp` gains `exercisesInUse` and `documentsToAccept` (one
per kind in force for a trainee, as the confirmation shows someone new). The age is already the status read's
`minimumAge` while Open or Full. The web client is not regenerated: T4b runs `npm run api:generate`. A fresh demo's
house holds no exercise, so T4b's live pass and `e2e/live/train-sign-up.e2e.ts` add one before signing up;
`artifacts/demo-day/house-setup/setup.mjs` already adds ten.

**As built, T4b** (18 November 2026), for later rows. Web only. `core/auth/account-weight-unit.ts` (lazy, root) reads the
account's unit once chosen (`chosen()`), saves a first pick in a workout (`adopt`, once, quietly) and an answered one
(`save`). The player's order is in `startingWorkoutUnit`; a unit nobody tapped is worked out again on every read, so
the label follows the drafts after Start or a swap. Today's first run is `features/dashboard/today-first-run.ts`, drawn in
the core, which now waits for the profile within the 1.5 s patience; its Not now key is `tb.first-run.not-now:<user id>`.
`features/train/train-open.ts` is the status read the homepage and sign-in use; `WebsiteSettingsStore.read()` reads the
settings without analytics. `e2e/support.ts` answers the status read Closed, the website settings and the unit's PUT by
default. `firstRunRequest` (intake.models.ts) keeps every other answer.

### T5 · The player's basics

**Fixes** F8, F9, V5, V7, V12, X3, X8, X9, E12, E13, E14, E16, and the second review's row on the empty
player. The player is shared: items 6, 8, 9, 11, 12 and 13 change it for coaches' clients too.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T5a** builds items 1 to 7 (how a set is
logged in a workout of one's own, the server's refusal of item 2 included, the empty player, landing, the one accent and
the finish screen) with their tests. **T5b** builds items 8 to 15 (the screen reader's "Workout started.", the wake
lock, a logged set's unit, the swipe, the finish question as the kit's dialog, ×, the touch sizes and the boxes'
limits) with theirs; `ui/field.spec.ts`, `ui/confirm.spec.ts`, `weigh-in-sheets.spec.ts` and the wake-lock case of
`today-training.interaction.spec.ts` are T5b's, as is the real iPhone of items 9 and 14.

**Builds.**

1. A new set, in a workout of one's own. In `startingValues`
   (`features/training/workout-set-drafts.ts:345-368`), when last time has nothing for this position, the set
   starts from the nearest logged set above it (a load only in the workout's unit). After a set saves,
   untouched sets below pick it up; typed drafts stay. While the boxes hold the copy, the line beside them
   reads "Same as set 1" instead of "Last time —".
2. ✓ with nothing typed. The web says "Type your reps first." and sends nothing; a weight may stay empty. The
   server refuses it too for a workout of one's own: `WorkoutExecution.RecordSetActual`, done with no reps
   and no load, answers 400 `set`, "Type your reps or a weight before logging this set." A program's workout
   is unchanged: there a tick with nothing typed means something on a mobility set.
3. A number far off. Before saving a load more than twice last time's heaviest set of that exercise, and at
   least 10 kg or 20 lb above it, the player asks "Is that right? 800 kg is far above your last 80 kg." with
   "Log it" and "Fix it". Workouts of one's own only.
4. The empty player. With no exercise, "Add an exercise" takes the accent fill and "Finish workout" is not
   drawn. T9c puts "Discard workout" there; until then Finish is grey.
5. Landing. When the picker closes, the player shows the first exercise added in that visit. From the
   exercise page's "Add to your workout" it opens on that exercise. On any other open it shows the first
   exercise with a set still to log.
6. The order on an exercise: sets, "Add set" and "Remove last set", tools, "Add an exercise", the note, then
   one accent button: "Next exercise →", or "Finish workout" on the last exercise. While a next exercise
   exists, Finish takes the grey of `today-training.scss:221-228` (V5).
7. The finish screen of a workout of one's own (V7): no "SESSION COMPLETE" eyebrow, no name line when the
   name is "Workout", and "3" over "sets logged", not "3 / 3". `planFinishCounts` (`finish-moment.ts:52-57`)
   takes the same choice, or the count-up puts "3 / 3" back.
8. "Workout started." is announced to screen readers only (V12): it covered the title while it was being
   read.
9. The screen stays awake (X3). Ask for the wake lock at the end of `load()` and in `selectWorkout` when the
   shown workout is in progress, and guard on `!this.wakeLock.released`: today a released lock is kept, so
   once the phone has locked the screen is never held again.
10. E12. A logged set's box is captioned from the set's own unit, not the workout's: "60" logged in kg reads
    "Load (lb)" after a switch.
11. E13. A swipe changes exercise only when it is more sideways than vertical.
12. E14. "Finish workout?" becomes the kit's dialog: focus moves in and the question is announced, as Remove
    exercise already does.
13. E16. The player's × goes back to where it was opened from: Today, Training or the exercise page.
14. X8. A kit field `density="touch"` (`.tb-control--touch`: body text size, 48 px high), and `size="touch"`
    on the picker's "Done", "Try again" and "Show more exercises", Training's "Carry on" and the confirm
    dialog's buttons on client screens. The tokens stay: every coach table reads them.
15. X9. Bind `max` on "Log weight" and "Your maxes" to the limit each sheet already checks in words; `name`
    and `autocomplete="off"` on the player's boxes. Check one box in Chrome and VoiceOver first: the review's
    "maximum of 0" was not found in the code.

**Small details.** Nothing is copied from a draft or across units. Program sets log as today; the spec "asks
nothing of a set with another weight choice" must still pass. The picker also closes by × and Escape, and
focus returns to "Add an exercise". Progress's sheets are shared with the coach: pass the touch density only
outside `coachMode`. Items 9 and 14 need a real iPhone to prove; the report says whether one was used.

**Rules and docs.** TRN-029, TRN-033, UI plan M8.

**Tests.** The drafts spec; `today-training.own.spec.ts` ("…and shows the last" changes);
`today-training.interaction.spec.ts` (the wake lock with a stubbed `navigator.wakeLock`; "starts a workout
that has not been started"); `finish-moment.spec.ts`; `ui/field.spec.ts`, `ui/confirm.spec.ts`;
`weigh-in-sheets.spec.ts`. `N9b2OwnWorkoutDomainTests` and `N9b2OwnWorkoutTests`: an empty done set refused
on a workout of one's own, accepted on a program's, reps-only accepted. `workout-progress.e2e.ts`.

**As built, T5a** (18 November 2026), for T5b and later rows. Items 1 to 7. The server: `WorkoutExecution.RecordSetActual`
refuses, on a workout of one's own only, a tick with neither reps nor a weight (400 `set`,
`OwnWorkoutRule.NothingTypedRefusal`), after the finished workout's 409; no migration; the new integration test is
`T5aPlayerBasicsServerTests.cs`. The web: `workout-set-drafts.ts` knows a workout of one's own (`loggedSetAbove`,
`copiedSetNumber`, `nothingTyped`, `farAboveLastTime`), and `withWorkoutUnit` re-revisions a typed draft only when it holds
a load; the player's `followLoggedSet` rebuilds the untouched drafts after a save. `landingExerciseIndex`
(`own-workout.models.ts`) lands a workout once per showing (`landedSessionId`); `/training/today?exercise=<performanceId>`
names a row, which the exercise page sends when it adds to an unfinished workout and the player then takes out of the
address. The picker shows the first exercise a visit added and gives focus back to Add an exercise however it closes;
`closePickerQuietly` closes it without moving focus when the page goes or the workspace changes. `ask(title, message,
confirm, cancel)` takes its cancel words ("Keep it" by default), so item 12 can reuse its dialog. `.player-actions` reads
Previous, Finish (`finish-quiet` while a next exercise exists or the workout is empty), Next; `logSet` takes the exercise.
For T5b: the inline `.finish-confirmation` is unchanged (item 12), and the "Workout started." pill still draws over the
sets (item 8; the live pass's axe caught its contrast mid-fade on a coach's client's player).

**As built, T5b** (18 November 2026), for later rows. Items 8 to 15, web only, every one reaching a coach's client's player
too. `say(text, quiet)` puts "Workout started." in the live region as a `tb-visually-hidden` span, and the pinned region
stays in the tree while empty. The wake lock is asked for at the end of `load()`, in `selectWorkout` and on coming back,
whenever the shown workout is in progress and no lock is held unreleased; one ask at a time; a lock arriving late, or a
workout shown that is not running, gives it back (`releaseScreen`). The swipe keeps its touch's origin (`touchOrigin`) and
needs 70 px sideways and more across than down. "Finish workout?" goes through `ask()`, whose dialog the page now keeps
(`questionRef`) and closes on a space switch or when the page goes; the workout finished is the one shown once answered.
`loadUnitOf(set)` and `keepsLoggedUnit` (`workout-set-drafts.ts`): a set logged with a load keeps its unit when edited
(caption, step, what ✓ sends), and `withWorkoutUnit` relabels a logged set only when it holds no load. × reads
`router.currentNavigation().previousNavigation` while the player is built (`player-close.ts`): Training or the exercise
page, else Today, and Today again after a space switch. The kit: `FieldDensity` `'touch'` (`.tb-control--touch`, 16 px,
48 px; `app-select` takes it too), `UiConfirm`'s `size`; `EntrySheet.density` is `touch` outside the coach's audience and
`ReasonPicker` takes a `density`; `weightRange(unit)` gives Log weight, Correct weight and Correct start their `max`, and
Your maxes binds `TRAINEE_MAX_LIMIT`. The player's boxes have `name` and `autocomplete="off"`. A kit modal's body takes
`tabindex="0"` while it scrolls (`ModalSurface.scrolls`), as "Finish workout?" does at 200% text on a phone. In the live
pass Chrome's accessibility tree read the load box as 0 to 2000 and Log weight's as 0 to 500, so no "maximum of 0"; no
iPhone or VoiceOver was used, and items 9 and 14 are proven in Chromium only (the wake lock through a stub).

### T6 · Small fixes on Today, the picker, the library and Progress

**Fixes** V1, V4, V6, V9, X5, SR5, and the second review's rows on the library tile and on Today at enlarged
text. Today is shared with coaches' clients: V4 and X5 change it for them too.

**Builds.**

1. V1. The picker's `.demo-slot` (`features/training/pool-picker.html:93-109`) is drawn only when some row of
   the list has a demo, so cards no longer stop 62 px short.
2. V4. The week strip at 200% text. `.today-week` becomes a size container; under
   `@container (inline-size < 15rem)` the day shows as one letter. Two `aria-hidden` spans (`'EEE'` and
   `'EEEEE'`), and the full day first in the visually hidden span. The ring becomes
   `min(2.25rem, 100% - 0.375rem)`, and `.today-week-top` wraps.
3. V6. The ring counts workouts of one's own beside sessions: its share is
   `100 × (completed + ownCompleted) / (scheduled + ownCompleted)`, with a tick when every session is done
   and anything was done. An open session beside a finished workout of one's own draws a half ring.
4. V9. Progress on Free offers only the ranges its reach covers; with fewer than two it shows no switch. The
   reach sentence ends "… on a paid plan. See My plan.", linked to `/plan`. The client's padding becomes
   `padding-inline: 0; padding-block: 0.5rem 2rem`.
5. X5. Today reads its day, its upcoming and its week again, quietly, when the page becomes visible or is
   shown again more than a minute after the last read, and every 15 minutes while visible. No skeleton and no
   focus move; never while a start is in flight.
6. The library's tile with no demo: a row with a 2.75rem square of initials, not a 4:3 placeholder
   (`features/training/exercise-pool.scss:146-156`).
7. SR5. The exercise sheet's file picker and its advice drop WebP
   (`features/training/exercise-sheet.ts:348, 802`). A server reference test pins that WebP is refused.

**Small details.** Rem inside a container query follows the root size, as `today-training-sets.scss:228`
already relies on. 320 px at 100% keeps three letters. The picker's slot can appear when "Show more exercises"
brings the first demo. A coach's client never has `ownCompleted`, so V6 changes nothing for them.

**Tests.** `pool-picker.spec.ts`, `client-today.spec.ts`, `today.models.spec.ts` (the pinned "calls a day
done by its program's sessions…" changes), `progress-dashboard.spec.ts` ("…under every range" changes),
`exercise-pool.spec.ts`, the exercise sheet's spec. `client-today.e2e.ts`: at 200% no two day names overlap.
`exercise-pool.e2e.ts`, `workout-progress.e2e.ts`.

**As built, T6** (19 November 2026), for later rows. Web only, plus the domain test `MediaPolicyRefusesWebP`. The week
strip's rules moved to `features/dashboard/today-week.scss` (`container: today-week / inline-size`); the ring's share
is `weekDayShare` and its tick `weekDayDone` in `today.models.ts`. Today's quiet read is `reread()` in
`client-today.ts` (lane `quiet`, no generation of its own; `TODAY_REREAD_AFTER_MS` and `TODAY_REREAD_EVERY_MS`, a
minute's beat due half a beat early; `lastReadAt` counts only a day drawn; focus on a control in the card holds the
day, `cardHeld` reading again on the card's `focusout`; focus on the card's heading passes to the new card's). Progress's ranges are `offeredRanges(reach)` (`ChartRange`); the client's page keeps the content on the
shell's margin with `padding-inline: 0.5rem` taken back by a `-0.5rem` margin, so a focus ring at the edge has room
inside the sideways clip in every browser. The library's card with no demo is `.no-demo`, a row; its name link is at
least 1.5rem high (WCAG 2.5.8 beside the tab bar). The picker's `hasDemos()` decides the demo's place.

### T7 · Instructions where the lifting happens

**Fixes** SR4. Changes coaches' clients' player too: it keeps the exercise editor's promise, "Clients read
this in their workout, beside the demo."

**Today.** Neither `ClientExerciseView` nor `OwnWorkoutExerciseView` carries instructions
(`Modules/Training/TrainingContracts.cs:1144-1158, 1566-1573`). Media is copied at assignment and at workout
start; instructions never are. Only the library read returns them.

**Builds.**

1. `training."ProgramExerciseInstructions"` (program, exercise, text up to 8,000; unique; append-only; the
   tenant filter and the write guard). `AddMesocycleSnapshotAsync`, shared by Assign program and the house's
   Start, writes it for every prescribed exercise and approved swap. Edit weeks, Build next block and Replace
   session add only exercises new to the program. Running and coming programs are backfilled.
2. `ClientExerciseView.Instructions` is the row for the lift actually done. A workout of one's own reads the
   library live, as its demos do (MED-017): `OwnWorkoutExerciseView.Instructions`.
3. The player: a kit fold "How to do it" under the clip, line breaks kept, `dir="auto"`, hidden for a lift
   with none.
4. The picker: an info button on rows that have instructions (48 px, "How to do Back Squat",
   `aria-expanded`), opening the text under the row.

**Small details.** First copy wins, so a later library edit never reaches an assigned program. After a swap
the fold shows the swapped lift's text. Other apps put this one tap from the exercise's name inside the live
workout (section 5).

**Rules and docs.** TRN-012, an ADR 0007 line.

**Tests.** `Phase3TrainingWorkflowTests`, `B9ExerciseLibraryTests`, `N9c3HouseProgramTests`: an edit after
assignment does not reach the program; a swap's text; wrong tenant; `TenancyModelInvariantTests`. Web:
`pool-picker.spec.ts`, `today-training.own.spec.ts`, `today-training.interaction.spec.ts`.

**As built, T7** (19 November 2026), for later rows. The copy is `ProgramExerciseInstruction` (Training module;
`training."ProgramExerciseInstructions"`, unique on tenant, program and exercise, nullable `Text`, a check against blank
words, an append-only trigger and EF guard). `AddProgramInstructionsAsync(mesocycle, isNew)` in
`TrainingApplicationService.Instructions.cs` copies every lift and approved swap the program holds no copy of; it is
called by `AddMesocycleSnapshotAsync` (Assign program, the house's Start), `ApplyProgramEditAsync`,
`ReplaceSessionAsync` (which now answers a unique clash with 409) and `ApplyProgressionAsync`, so a row that adds
another way to bring a lift into a program calls it too. Reads go through `ReadProgramInstructionsAsync` (one query a
read) keyed by program and the lift actually done; a workout of one's own reads `HousePool.InstructionsAsync`. Both
views carry `instructions` as an optional field. The migration refuses its own revert while a copy exists that its
backfill would not rebuild as it is. On screen the player's fold is `app-disclosure.exercise-how` (`howToDo()`,
`.how-text`, styles in `today-training-clip.scss`); the picker's `hasHow()`, `opened`, `.how-slot`, `.how-toggle` and
`p.how`, and its rows' `with-how`, `with-demo` and `how-open` classes drive a container query (`picker-items`, under
15rem) that stacks the info button over the thumbnail beside the card.

### T8 · The day a workout was done, and what comes next

**Fixes** SR1, SR2, E23, X2. Changes every coaching space: a session done late shows the day it was done.

**Today.**

- `ScheduledDateSnapshot` is the planned day of a program's workout and the start day of a workout of one's
  own (`Modules/Training/WorkoutExecution.cs:29, 55`). History, records and the coach's exercise history print
  it as the day done. So a session started early shows a day in the future, and one done late shows the day it
  was planned for.
- `next` is the earliest future session of a visible week, whatever its workout
  (`Application/TrainingApplicationService.Reads.cs:68-73`). A session done early is still "next", and on its
  planned day Today lists it again as finished.
- "Last time" goes blank when the lift's latest finished workout holds no loaded set
  (`Application/TrainingApplicationService.Client.cs:925-964`) (E23).
- A workout takes notes without limit, 2,000 characters each, on finished workouts too. Today, history and
  each own-workout answer load all of them (X2).

**Builds.**

1. Rule `WorkoutDay` v1: the calendar day of `StartedAtUtc`, in the program's snapshotted zone, or the house's
   zone for a workout of one's own. A workout across midnight stays on the day it started. Stored as
   `WorkoutExecutions."StartedOn"`: set at the start, immutable in the trigger, indexed. Backfilled with the
   trigger disabled (precedent: `20261029110430_MealOptionOrder.cs`).
2. Readers that use it: history (`startedOn` beside `date`), records (their day and their order), the coach's
   exercise history, last time (the house's own fork goes), the workout page of T9a. The week's days gain
   `trained`.
3. Readers that keep the planned day: the week's `scheduled` and `completed`, Progress's planned against done,
   Coach Today, the timeline, Upcoming's list, and where a lift stands.
4. Next. The query adds `!item.HasStarted`. Today's schedule leaves out a session finished with
   `StartedOn < today`. The player's line reads "Next: Wed 18 Nov · Day B", the name in `<bdi dir="auto">`.
5. Last time reads the latest earlier day that holds a logged set of the lift (a reps-only set counts), not
   the latest day whatever it holds.
6. Notes: at most 30 for each author role on a workout; past that, 409 `workout_note_limit`, counted under the
   workout's row lock. Client reads take the newest 60.

**Small details.**

- For a coach's client only a session done late changes: history and records show the day it was done, and
  the week strip and the adherence numbers still count it on its planned day. Where the two days differ a
  history row says both: "Sun 15 Nov · planned for Wed 18 Nov".
- The backfill moves every `xmin`, so an open player gets one 409 and retries, as TRN-017 already handles.
- `StartOwnWorkoutAsync` reads the clock twice (`TrainingApplicationService.OwnWorkouts.cs:44, 56`): derive the
  day from the one instant.
- The note cap is per role, so a client cannot use up the coach's room.
- Open-source trackers file a workout under the owner's local day of its start (wger), and Ladder ticks the
  day a workout was completed (section 5).

**Rules and docs.** A new TRN rule for `WorkoutDay` v1; TRN-009, TRN-015, TRN-019, TRN-020, TRN-029.

**Tests.** `N9c3HouseProgramSessionTests`: finish early, then Upcoming names the next unstarted session and
Today on the planned day omits the finished one. `R25bClientTrainingProgramTests`,
`R33bClientProfileReadsTests`: early, late, across midnight, and early across a calendar week, in each
reader; the backfill equals `ClientSessionStatePolicy.StartedOn` for Asia/Beirut.
`Phase3TrainingHardeningTests`, `R51cTrainingNoticeTests`: the cap, and two notes at once. The second review's
`artifacts/trainee-second-review/early-session.mjs` reproduces SR1 and SR2: both of its findings must be gone.
Web: `today.models.spec.ts`, `today-training.interaction.spec.ts`, `training-program.spec.ts`.

### T9a · Own workouts: discard, and a past workout's page, the server

**Fixes** F6 (discard), F7. Decision D5.

**Today.** A workout is `InProgress` or `Completed`, nothing else. `protect_workout_execution` allows no
DELETE ever and no UPDATE once Completed; `protect_workout_exercise` and `protect_workout_set` freeze the rest.
A workout started by mistake can only be finished empty, and then stays in history for good. No client read
returns a finished workout's exercises and sets: history sends counts, and the coach's read answers 404 for a
workout of one's own, so nobody can open one.

**Builds.**

1. Discard. Status `Discarded`, and columns `RemovedAtUtc` and `RemovedByUserId` on `WorkoutExecutions`.
   `POST /api/training/me/workouts/{id}/discard { version }` answers 204, for a workout of one's own that is in
   progress. The execution trigger allows Discarded only from InProgress with no session behind the row, and
   freezes a removed row. The child triggers freeze on any status but InProgress. The partial unique index
   frees the next start by itself. Checks: the statuses; the removal columns set exactly when removed, and
   only with no session.
2. `EnsureMutable` refuses anything but InProgress: today a set save on a removed workout would reach the
   trigger and answer 500. The status-blind code follows: `ReadLastWorkoutStartsAsync`
   (`Application/CoachOverviewReader.cs:1082-1091`), the max's source check
   (`Application/StrengthApplicationService.cs:148-151`) and notes (`TrainingApplicationService.Client.cs:581`).
3. A past workout's read. `GET /api/training/me/workouts/{id}?notesSkip=` answers 200
   `ClientWorkoutDetailResult { isAllowed, accessReason, program, own, programName, startedOn, summary,
   actions { canLog, canFinish, canDiscard, canRemove, canCorrect }, nextNotesSkip }`. It reuses
   `ReadWorkoutDetailsAsync`, `ReadOwnWorkoutAsync` and `BuildFinishSummaryAsync`. 404 for another person's,
   another tenant's or a removed workout. Training closed answers 200 with the reason and no workout.

**Small details.**

- Nothing is erased: a discarded workout's rows stay, with who and when. It still counts in the ten starts a
  house day and in `platform-admin house clear`'s refusal.
- A repeat on a workout already discarded answers 204 without the version.
- Where the coach hides finished programs (TRN-031), the read sends actuals only for such a program's
  workout: no prescribed numbers and no coach notes. Otherwise this read undoes that protection.
- A house program's workout whose plan has closed answers `canLog = false, canFinish = true` (T16a uses it).
- The read supplies the `version` that finish, discard and correction need.
- Refusals: 404 another person's or removed; 403 Training closed; 409 `own_workout_only` for a program's
  workout, `workout_immutable`, `concurrency_conflict`.
- A coach's client gets the read too, read-only: every action is false. (T16c later lets them finish a
  workout left open when their plan stopped.)

**Rules and docs.** TRN-008, TRN-012, TRN-015, TRN-031, TRN-033; an ADR 0007 line. D5 is a business decision:
one page, ADR 0042, "A trainee corrects their own workouts", written here and completed by T9b. (0042 was
the next free number when this plan was written; take the next free one if it is taken.)

**Tests.** `N9b2OwnWorkoutTests`, `N9b2OwnWorkoutDatabaseTests`, `N9b2OwnWorkoutGapTests`,
`N9b2OwnWorkoutReviewTests`, `N9b2OwnWorkoutDomainTests`, `R25bClientTrainingProgramTests`,
`B19FinishedProgramsTests`. Add: discard frees the next start; two discards at once; a discard racing a set
save; a program's workout refused by route and by crafted SQL; a removed row refuses every write; the read for
own and program workouts, running and finished; another trainee 404; the coach's header 404; anonymous 401;
staff 403; the hidden-program case; the migration's revert.

**As built, T9a** (19 November 2026), for T9b and T9c. Server only; ADR 0042 is written. `WorkoutExecutionStatus`
gains `Discarded = 3`; `WorkoutExecution` gains `RemovedAtUtc`, `RemovedByUserId`, `IsRemoved` and `Discard(userId,
now)`, and `EnsureMutable` refuses any status but `InProgress` (`WorkoutExecution.RemovedRefusal` for a discarded
one). Migration `20261119041810_WorkoutDiscard`: the two columns, `CK_WorkoutExecutions_Status` (three values: T9b adds
`Voided`) and `CK_WorkoutExecutions_Removal` (removal columns exactly when `Discarded`, only with no session, never
finished: T9b widens it to `Voided`, which keeps `CompletedAtUtc`), the execution guard ("Removed workout history is
immutable" for any status but the two; "Only an unfinished workout of one's own is discarded"), the child guards'
`execution_status <> 'InProgress'`, and `protect_workout_note()` on `"RemovedAtUtc" IS NOT NULL`; Down refuses while a
workout is discarded. Routes: `POST /me/workouts/{id}/discard { version }` (204, `DiscardMyOwnWorkout`) and
`GET /me/workouts/{id}?notesSkip=` (`GetMyWorkout`, `ClientWorkoutDetailResult` with `program` a `ClientWorkoutView`,
`own` an `OwnWorkoutView`, `programName`, `startedOn`, `plannedOn`, `summary` a `WorkoutFinishSummaryView`, `actions`,
`nextNotesSkip` in steps of 60). `canRemove` and `canCorrect` are false until T9b sets them. Every other client write and
the note route answer 404 for a removed workout through `ClientExecutionRefusalAsync`; the set and swap saves map a
guard refusal to 409 `concurrency_conflict`; the coach's last workout start and a max's source skip a removed one.

### T9b · Own workouts: remove and correct, the server

**Fixes** F6 (the rest). Decision D5.

**Builds.**

1. Remove. Status `Voided`. `POST /api/training/me/workouts/{id}/remove { version }` answers 204, for a
   finished workout of one's own. The execution trigger lets a Completed row with no session change only its
   status to Voided, the removal columns, `MutationSequence` and the audit stamps.
2. Correct. `PUT /api/training/me/workouts/{id}/sets/{setId}/correction { repetitions, load, loadUnit,
   rpe | rir, version }` answers 200 with T9a's view. The set trigger lets only the four actual columns of a
   logged set change, on a finished workout of one's own. An AFTER UPDATE trigger writes the old values, who
   and when into append-only `training."WorkoutSetCorrections"`, as `EnrollmentStatusChanges` is written. The
   root's `MutationSequence` moves.

**Small details.**

- Nothing is erased. A removed workout's rows stay with who and when; a corrected set's old values stay in
  the corrections table. This is stricter than every tracker read for section 5: all of them hard-delete.
- Every reader already asks for `Completed` (history, records, last time, the week, Progress, the share
  facts, the coach's reads), so a removed workout leaves them with no change to their code. Records and last
  time are worked out on read: the 800 goes by itself, and later workouts are compared with what remains.
- A correction passes T5's guard (no empty done set) and the set's limits. One whose numbers already stand
  writes nothing.
- A max recorded from a set that is later corrected or removed keeps its own append-only record (STR-017).
  The ADR says so.
- A former trainee's record is read-only (ADR 0027): 409 `client_released`.
- A share picture already saved is a picture. It does not change.
- A program's workout stays frozen, in the house and in every coaching space.

**Rules and docs.** TRN-008, TRN-012, TRN-019, TRN-033; T9a's ADR.

**Tests.** A removed workout leaves history, records, last time, the week, Progress, the share facts, Coach
Today and the client overview; a correction keeps the old values and changes the records; a stale version
409; another trainee 404; a program's workout 409 by route and by crafted SQL; a blocked trainee 403; the
triggers' revert. `A13cCoachTodayRecordsTests`, `N9b5FreeProgressTests`, `R61aShareCardFactsTests`.

**As built, T9b** (19 November 2026), for T9c. Server only; ADR 0042 is complete. `WorkoutExecutionStatus.Voided = 4`;
`WorkoutExecution.Remove(userId, now)` and `CorrectSet(setId, reps, load, unit, rpe)` (false when the numbers already
stand), `WorkoutExecution.VoidedRefusal`, and `WorkoutSetCorrection`, read-only to the application. Migration
`20261119063452_WorkoutRemoveAndCorrect`: `CK_WorkoutExecutions_Status` with `Voided`, `CK_WorkoutExecutions_Removal`
widened (a removed workout keeps `CompletedAtUtc`), `training."WorkoutSetCorrections"` (the old reps, weight, unit and
RPE, `CorrectedAtUtc`, `CorrectedByUserId`) with `record_workout_set_correction()` and an append-only trigger, and the
workout and set guards rewritten; Down refuses once a workout is removed or a set corrected. Routes: `POST
/me/workouts/{id}/remove { version }` (204, `RemoveMyOwnWorkout`) and `PUT /me/workouts/{id}/sets/{setPerformanceId}/correction
{ repetitions, load, loadUnit, rpe, rir, version }` (200 `ClientWorkoutDetailResult`, `CorrectMyOwnWorkoutSet`). A
correction replaces all four values, so T9c's sheet, which shows the weight, its unit and the reps, sends the set's
effort back as it stands (`actualRpe`), or it is cleared. Each `OwnWorkoutSetView` now carries `isCorrected`, true once
a set of a finished workout was corrected: T9c's "Corrected". `canRemove` and `canCorrect` are true on a finished
workout of one's own and false everywhere else. A removed workout answers 404 on every route but remove (204 again),
discard included, and still counts in the ten a house day. The web client is not regenerated (T9c does it).

### T9c · Own workouts: discard, remove, correct, on screen

**Fixes** F6, F7 (the screens). Decision D5.

**Builds.**

1. Discard. In the player of a workout of one's own, the kit's `app-menu` (`icon="more"`, `size="touch"`,
   label "More for this workout") in `.player-top`, with one danger item. In the empty player "Discard
   workout" stands where Finish was. The dialog: "Discard this workout?" / "Nothing in it is kept." or "Its 3
   logged sets go with it. It won't be in your history." / "Discard workout" and "Keep training". Then Today,
   with the toast "Workout discarded."
2. A past workout's page. Route `/training/workouts/:workoutId` (`clientGuard`, under the tabs, Training
   lit), shaped like the exercise page: a back link "Training"; the kicker "Your own workout" or the
   program's name; the name; "Sun 15 Nov · 3 min"; one kit card an exercise, its sets as a list ("1 · 80 kg ×
   5", the record marks, "Not logged"), with targets on a program's workout; "Workout notes"; one filled
   action, "Start from this workout", for trainees. In history the row's top line (name and date) becomes the
   link, with a chevron, 44 px high. The `?workout=` link in notices keeps working.
3. Remove. The same menu on that page's header, never on a history row. "Remove this workout?" / "It leaves
   your history, and its sets stop counting for your records and last time." / "Remove workout" and "Keep it".
   Then Training, with the toast "Workout removed."
4. Correct. A `more` menu on each logged set of that page ("More for set 2 of Back Squat") opens a sheet
   "Correct this set", modelled on Progress's "Correct this weight" (`features/progress/entry-sheets.ts:277`):
   Load with its unit, Reps, "Was 800 kg × 5.", "Save" and "Cancel". The row then reads "Corrected".
5. The finish question on a workout of one's own with nothing logged loses "…and you can't change it
   afterwards". It reads "Nothing is logged yet. Finish it empty, or discard it."

**Small details.** No menu on a program's workout, so a coach's client sees only the new read-only page. The
dialogs take the player's dark mode. `UiConfirm` gains an opt-in danger look and a cancel label (it is fixed
to "Keep it", `ui/confirm.ts:24`). Each action queues behind `workoutSaveQueues` and sends the version; a 409
reads again. States: a skeleton; "This workout couldn't be loaded." with "Try again"; on a 404, "This workout
isn't in your history" with "Back to Training". Names take `dir="auto"`. Hevy and Strong both open a past
workout to full detail, with repeat and delete on its menu (section 5).

**Tests.** A new spec for the page; `today-training.own.spec.ts`, `training-program.spec.ts`;
`training-program.e2e.ts` at 320, 390, 200%, dark and axe; `workout-progress.e2e.ts`. A live spec: start by
mistake and discard; log 800 for 80, correct it, and watch the record go.

**As built, T9c** (19 November 2026). Web only; the API types were regenerated from T9b's server. `OwnWorkoutApi` gains
`get(id, notesSkip)`, `discard(id, version)`, `remove(id, version)` and `correctSet(id, setId, request)`, out of the
first download; `ownRefusal` reads `own_workout_only`, `own_workout_not_finished`, `set_not_logged` and `client_released`,
and `discardRefusalWords` words a refused discard. The player: a running workout of one's own has the kit's `app-menu`
("More for this workout", 44 px) in `.player-top`, its one item "Discard workout" in the danger colour, and an empty one
has "Discard workout" (`.discard-button`) where Finish was; `requestDiscard` asks through `ask()` with a new `tone`
argument (the dialog's answer outlined in the danger colour, dark over the player), `discardOwn` queues behind
`workoutSaveQueues` and sends the version, a refusal reads the day again, and `forgetWorkout` takes the workout, its
drafts, its typed note and the screen lock out of the page before Today and the toast "Workout discarded.". `load()`
asks the workout's own read for a running workout of one's own that Today's read no longer carries and drops it on a 404
(discarded on another phone or tab) instead of keeping it as finished elsewhere. Where the header is narrow for its text
(200%), its title takes a row of its own under ×, the clock and the menu (a size container on `.player-top`). The page:
`/training/workouts/:workoutId`, `PastWorkoutPage` (`past-workout.ts`, a `GuardedSheets` host, `confirmSheetLeave`),
mapped by `mapPastWorkout` (`past-workout.models.ts`: `setFigures`, `pastWorkoutIdFrom`); a program's set says what it
asked for through `setClientTargetText` (training-read.models.ts: reps, the coach's weight unless swapped, the effort,
never a step), and every set "1 · 80 kg × 5 · RPE 8", "Not logged", the PR mark from the summary's records and
"Corrected"; "Start from this workout" only where Training's history offers it (it reads the program, and the upcoming
read when one runs). "Correct this set" is `CorrectSet` (`correct-set-sheet.ts`), which sends the four values with the
logged RPE back. History's top line is `a.history-top` (`training-program-history.scss`, apart from the lists' sheet,
which is near its budget). `UiConfirm` takes `tone="danger"`. On a workout of one's own the finish question with sets
logged says only what stays true (section 3). The first download stays 518.79 kB.

### T10a · Routines, the server

**Fixes** F7's other half (repeating a workout). Decision D9, which changes decision 28.

**Today.** Every workout of one's own is named "Workout" (`Modules/Training/OwnWorkouts.cs:11`), and the
trigger fixes `SessionNameSnapshot`. "Start from this workout" copies a past one, chosen by its date. Every
free logger read for section 5 saves two to four routines for the person.

**Builds.**

1. `training."WorkoutRoutines"` (the client's profile; a name up to 60, unique for that client ignoring case
   and outer spaces) and `training."WorkoutRoutineExercises"` (place, exercise, sets 1 to 20). Tenant-owned:
   the filter, the write guard, tenant-aware indexes, `TenancyModelInvariantTests`.
2. Routes, for the house's trainees, each through `CurrentFor` and asking Training:
   `GET /api/training/me/routines`; `POST` `{ name, fromWorkoutId }` (the exercises of a finished workout of
   one's own, in order, each with the sets done there, at least one); `PUT /{id}` `{ name, version }` or
   `{ fromWorkoutId, version }`, which replaces what it holds; `DELETE /{id}` `{ version }`.
3. Starting from one. `POST /api/training/me/workouts { fromRoutineId }`. The workout takes the routine's
   name (a new column `WorkoutExecutions."OwnName"`, up to 60; null reads "Workout") and remembers
   `SourceRoutineId`, a plain id with no foreign key, since the routine may go. Exercises no longer in use
   are left out; with none left, 409 `routine_empty`.
4. A name at the finish. The finish request takes an optional `name` for a workout of one's own, written by
   the update that completes it.
5. The cap. A house setting `RoutinesOnFree` (1 to 50; empty keeps routines switched off: the routes answer
   404 and nothing shows). On Free, saving past it answers 409 `routine_limit`: "Free keeps {n} routines.
   Remove one to save another." Under a paid plan the ceiling is 50. When a plan ends every routine stays
   and can still be started; only saving a new one is refused.

**Small details.**

- A routine is a template, not a completed fact, so removing one is a real delete. Workouts keep their own
  name.
- Starting from a routine counts in the ten starts a day and is refused while a workout of one's own is
  open, as any start is.
- The read returns, for each routine, its exercises' names, its set counts and the day it was last started.
- `platform-admin house clear` refuses while a routine exists.
- When a plan ends Hevy keeps every routine usable and stops only new ones (section 5); the cap here does
  the same.

**Rules and docs.** A new TRN rule; TRN-033; CLI-023 (the setting); ADR 0041 (decision 28 as D9 changed it).

**Tests.** Domain: the name rule; the cap by tier. Integration: save, rename, replace, remove; the cap on
Free, none under a plan, and Free again; another trainee's routine 404; a coach's client 404; Training closed
403; two saves at once at the cap; a start from a routine holding an archived exercise; the setting empty;
wrong tenant; the migration's revert.

**As built, T10a** (19 November 2026), for T10b. Server only; the web client is not regenerated (T10b does it, and
gives the House page words for the new setting). Domain: `WorkoutRoutineRule` (a name of 1 to 60, `NameKey`,
`WorkoutName`, `Ceiling(routinesOnFree, onFree)`, `LimitRefusal`, the codes and words), `WorkoutRoutine` (`Save`,
`Rename` and `Replace`, which change nothing when nothing differs) and `WorkoutRoutineExercise` (`Position`,
`ExerciseId`, `SetCount`); `WorkoutExecution.OwnName`, `SourceRoutineId`, `DisplayName`, `StartOwn(..., name,
routineId)` and `Complete(now, ownName)`; `HouseSetting.RoutinesOnFree = 7` (1 to 50) and `HouseSettings.RoutinesOnFree`;
`HouseTierReader.HeldToFreeAsync`, which shares Progress's paid-plan read. Migration `20261119101410_WorkoutRoutines`:
the two tables (`UX_WorkoutRoutines_OneNamePerClient` on the normalized name, places 1 to 40, sets 1 to 20, the
library's exercise by a composite key, places deleted by cascade), the two columns, `CK_WorkoutExecutions_OwnName`, and
T9b's guard with the routine's id frozen from the start and the name changed only by the finish of a workout of one's
own; Down refuses once a routine is saved or a workout named. Routes: `GET /api/training/me/routines`
(`WorkoutRoutinesView`: the routines in the order saved, each `WorkoutRoutineView` with `routineId`, `name`, `version`,
`exercises` (`exerciseId`, `exerciseName`, `position`, `sets`, `inUse`) and `lastStartedOn`; then `limit`,
`isFreeLimit` and `canSave`), `POST` `{ name, fromWorkoutId }` (200, the routine), `PUT /{routineId}` `{ version,
name?, fromWorkoutId? }` (200, the routine), `DELETE /{routineId}` `{ version }` (204); `POST /me/workouts` takes
`fromRoutineId`, and the finish an optional `name`. `OwnWorkoutView` carries `sourceRoutineId`, so the finish screen
can compare the workout with its routine for "Update {name} to match", which is `PUT { fromWorkoutId }`. Every routine
route answers 404 while the setting is empty. Seven lines added to section 3.

### T10b · Routines on screen

**Fixes** V8, and the second review's row on the Free Training tab. Decision D9.

**Builds.**

1. Training, for a trainee with no program. The kicker reads "Your workouts". Before the first finished
   workout: the empty state, with "Start a workout, pick exercises and log each set." After it: no picture and
   no heading; a row of "Start a workout" (filled, touch), "Browse exercises" and "TB Gym's programs"
   (outlined); then "Your routines"; then "Finished workouts".
2. "Your routines": one card each, with the name, "5 exercises · last done Sun 15 Nov", "Start", and a menu
   holding "Rename" and "Remove". Remove asks "Remove {name}?" / "Workouts you did from it stay in your
   history." / "Remove routine" and "Keep it".
3. Today's start card. "Start a workout" stays the one filled action. Each routine is an outlined button
   under it, by name; past three, a link "All routines".
4. Saving one. On a past workout's page, "Save as a routine". On the finish screen of a workout of one's
   own, a field "Name this workout (optional)" and "Save as a routine". At the cap the button's place reads
   "Free keeps 3 routines. Remove one to save another."
5. After a workout started from a routine whose exercises or set counts changed, the finish screen offers
   "Update {name} to match" (outlined, one tap, no dialog). Hevy and Strong ask the same at the finish.

**Small details.** Training decides what to show once history has answered, with a skeleton until then, so
the page does not jump. With routines switched off none of this shows, and "Start from this workout" stays as
it is. Names take `dir="auto"` and wrap at 320 px.

**Tests.** `training-program.spec.ts`, `client-today.spec.ts`, `today-training.own.spec.ts`, a new routines
spec; `training-program.e2e.ts`, `client-today.e2e.ts`. A live spec: finish a workout, save it as "Push day",
start it from Today, change it, update the routine.

**As built, T10b** (19 November 2026). Web only; the API types were regenerated from T10a's server. `OwnWorkoutApi` gains
`routines()`, `saveRoutine`, `changeRoutine`, `removeRoutine` and `startFromRoutine`, out of the first download;
`workout-routines.models.ts` maps the list (`RoutineCard` keeps the steps a start takes, those still in the library),
words the limit, a card's line and the refusals, and compares a workout with its routine as a save would write it
(`workoutSteps`, `differsFromRoutine`). A 404 from the list reads as routines switched off everywhere. Training: the
kicker "Your workouts" for a trainee of their own with no program; a skeleton until history and the routines answer;
the empty state before the first finished workout, the row of actions (`[data-own-row]`) after it; "Your routines"
(`#routines`, `training-program-routines.scss`) wherever workouts of one's own start, each card with its name, its
line, Start and a menu with Rename (`RoutineNameSheet`, `routine-name-sheet.ts`, shared with both saves) and Remove
(the danger question); the page is a `GuardedSheets` host and its route asks before a typed name is left. Today: up to
three outlined starts in the hero's ink (`today-routines.scss`), "All routines" to `#routines` past them, the card drawn
once the list has answered. The past workout's page: "Save as a routine" under Start from this workout, Free's limit in
its place. The player: the routines read once a workout of one's own is shown or started there, which "Finish
workout?" waits for; while they are on it is `FinishQuestion` with "Name this workout (optional)"; the finish screen's
`FinishRoutine` (a dark `GuardedSheets` host: `GuardedSheets` gains an optional `modalMode`) offers Save as a routine,
the limit, or "Update {name} to match" for a workout from a routine that came out different. The House page words
`RoutinesOnFree`. The mocked Playwright guard lets the routines-off 404 through.

### T11 · Exercises of one's own

**Fixes** F4 (its second half), X7 (first part). Decision D4.

**Today.** A trainee writes nothing to the library, so an exercise TB Gym has not added cannot be logged at
all. The library's search matches each word against the name or any staff tag
(`Application/ExerciseLibraryApplicationService.cs:90-95`): a typed word shows which exercises carry a staff
tag, though LIB-006 says "never the staff's tags".

**Builds.**

1. An exercise of one's own: a name (2 to 80, unique for the trainee ignoring case) and a type from the
   library's list. The ExerciseLibrary module owns it, kept apart from TB Gym's library by its owner: no
   staff read, no library read, no program builder, no loader and no other trainee ever returns it. EF Core
   10's named query filters fit: the tenant filter always, and a "library only" filter that the owner's own
   reads alone switch off.
2. Routes for the house's trainees: `GET /api/exercise-library/me/own`; `POST` `{ name, type }`; `PUT /{id}`
   `{ name, version }`; `DELETE /{id}` `{ version }`. One that was ever logged is archived, not deleted:
   history keeps its name, and it leaves the picker and the count.
3. The cap. A house setting `OwnExercisesPerTrainee` (1 to 50; empty keeps the feature switched off). Past
   it, 409 `own_exercise_limit`: "You can keep {n} exercises of your own. Remove one to add another."
4. Where it counts. Only in the owner's workouts of their own and in their routines, never in a program. Its
   sets count for history, records and last time as any exercise's. Its type cannot change once a set is
   logged on it.
5. The picker. A section "Your exercises" above TB Gym's. At the end of the list and on an empty search,
   "Can't find it? Add your own exercise", opening a sheet: Name, Type, "Only you can pick it. It isn't added
   to TB Gym's exercises.", "{n} of 7 used", "Add exercise".
6. The trainees' library search matches names only: `Search` takes `matchTags`, and the trainees' read passes
   false.

**Small details.** TB Gym's coach sees a trainee's sets on such an exercise where they see any set (D6),
under the name as it was logged. The library page lists them under "Your exercises", with T6's compact tile.
The uniqueness of a library name holds among library rows only. Names take `dir="auto"`. Hevy and JEFIT give
seven on their free plans, and Fitbod keeps them private to the account (section 5).

**Rules and docs.** LIB-006 ("searched by name"), a new LIB rule, TRN-033, CLI-023, ADR 0041 (its "nobody but
the house's staff adds" line as D4 changed it). MED-002 does not change.

**Tests.** `B9ExerciseLibraryTests`: no staff read returns one. `N9b1ExercisePoolTests`: a tag word finds
nothing for a trainee and still finds it for staff; another trainee never sees one. `N9b2OwnWorkoutTests`:
logged, then in history, records and last time. The cap, and two adds at once; a coach's client 404; wrong
tenant; `TenancyModelInvariantTests`, `ModuleDependencyTests`. Web: `pool-picker.spec.ts`,
`exercise-pool.spec.ts`; `workout-progress.e2e.ts`, `exercise-pool.e2e.ts`.

**Split** by its chat (19 November 2026), as T9 and T10 were: **T11a** is the server, items 1 to 4 and 6 with the
rules and docs and the server's tests; **T11b** is item 5, the library page's "Your exercises" with T6's compact tile,
the House page's words for the new setting, the regenerated web client, the web tests above and the live pass.

**As built, T11a** (19 November 2026), for T11b. Server only; the web client is not regenerated. An exercise of one's
own is a row of `exercise_library."Exercises"` with `OwnerClientProfileId` (a composite key to the client's profile),
made by `Exercise.CreateOwn` and changed by `ChangeOwn` (`OwnExerciseRule`: a name of 2 to 80, `NameKey`, the type,
the codes and words); the library's edit refuses it. The table's tenant filter is now named `Tenant`, beside a second,
`LibraryOnly`, which keeps every existing read the library's; `HousePool.LibraryAndOwnOf` and `PickableForAsync` are
how an owner's own paths reach their rows. Migration `20261119174754_OwnExercises`: the column and key,
`CK_Exercises_OwnExercise`, `UX_Exercises_OneOwnNamePerClient` (the owner's rows still kept) and the library's name index
filtered to the library's rows; Down refuses once one is added. `HouseSetting.OwnExercisesPerTrainee = 8` (1 to 50).
Routes (`OwnExerciseService`, TenantClient, routine writes): `GET /api/exercise-library/me/own` (`OwnExercisesView`:
`exercises` in natural order of name, each `OwnExerciseView` with `exerciseId`, `name`, `type`, `version` and
`isLogged`; then `limit`, `used` and `canAdd`), `POST { name, type }` (200, the exercise), `PUT /{exerciseId} { name,
type?, version }` (200; what stands answers 200 whatever version), `DELETE /{exerciseId} { version }` (204, then 404).
Codes: `own_exercise_limit`, `own_exercise_name_taken`, `own_exercise_type_locked`, `concurrency_conflict`; 400 under
`name` or `type`. Every route answers 404 while the setting is empty, 403 to staff and while Training is closed. A
workout of one's own adds one through the usual `POST /me/workouts/{id}/exercises { exerciseId, version }`; routines
save and start it; the pool never lists it and searches names only (`Search(..., matchTags)`). The House page's
`Record<HouseSetting, ...>` (`platform-house.models.ts`) will not compile after T11b regenerates the client until
`OwnExercisesPerTrainee` has words.

**As built, T11b** (19 November 2026). Web only; the API types were regenerated from T11a's server. `OwnExerciseApi`
(`own-exercise-api.ts`: `list`, `add`, `change`, `remove`) and `own-exercises.models.ts` (`OwnExerciseCard`,
`OwnExerciseList`, `withOwnExercise` and `withoutOwnExercise` in the server's order of name, `matchesOwnSearch` with the
server's every-word rule, `ownNameIssues` with the server's key, the used line, the limit and the refusals) are out of
the first download. `OwnExerciseSheet` (`app-own-exercise`) adds one (Name, Type from Strength, "Only you can pick it.
It isn't added to TB Gym's exercises.", "{used} of {limit} used", "Add exercise") or edits one (its type only while
`isLogged` is false; after a conflict it keeps what the trainee changed and takes the rest fresh). The picker reads the
list once as it opens (any failure, the 404 included, shows nothing of it), lists "Your exercises" above "TB Gym's
exercises" (`[data-own-list]`, `[data-library-list]`), emits `PickedExercise` (`{ id, name }`), which the player's
`addExercise` now takes, and ends TB Gym's list with `OwnExerciseOffer` (`[data-own-offer]`, a dark `GuardedSheets`
host): "Can't find it? Add your own exercise", or the limit in its place, never while a search is on its way; the new
exercise goes into the workout at once and its row takes focus. The library page is a `GuardedSheets` host (its route
asks before typed work is left) with "Your exercises" (`[data-own-exercises]`, `exercise-pool-own.scss`): T6's compact
tile, no link, a menu with Edit and Remove; TB Gym's names are a level under "TB Gym's exercises" while it shows. The
House page words `OwnExercisesPerTrainee`. The mocked Playwright guard lets the switched-off 404 of the list's read
through.

### T12a · Records by strength, the server

**Fixes** F12, E28. Decision D10. Changes records in every coaching space.

**Today.** A record is the heaviest load at an exact rep count (`ExactRepsLoad` 1, ADR 0031). So the first set
at every rep count is one, and 60 kg × 7 is a record right after 60 kg × 8. The owner's example: 110 kg × 15
is the stronger performance than 120 kg × 5, and the rule cannot say so. Records are worked out on every read
and never stored. History and the summaries load every earlier set of the lifts shown
(`Application/TrainingApplicationService.Program.cs:442-466`) (E28).

**Builds.** `StrengthRecords` version 2: three kinds, and one function for the set save, the finish summary,
history, the records lists, the share facts and Coach Today.

1. **PR** (`StrongestSet`). A set's strength is `SetStrength` v1: the load itself for a single, else
   load × (1 + reps ÷ 30), reps above 30 counted as 30, to three decimals. A set is a PR when its strength is
   above that of every earlier set of the exercise in that unit.
2. **Heaviest weight** (`HeaviestWeight`). Its load is above that of every earlier set of the exercise in
   that unit, for at least one rep.
3. **Most reps** (`MostReps`). For a set logged with no weight: more reps than every earlier no-weight set of
   the exercise.
4. All-time. "Earlier" is every completed set of every workout the person finished before this one started,
   and the sets before it in this workout, read in the rule's order (exercises by place, then sets by place),
   as today.
5. The first workout that holds a counted set of an exercise, in that unit, is the starting line: nothing in
   it is a record.
6. A tie is not a record. Kilograms and pounds are never compared.
7. A set that is both a PR and the heaviest weight is marked PR alone.
8. Contracts. Each record carries its `kind`. `estimatedMax`, the PR's strength, is sent only to someone who
   may see it: staff always, a coach's client always, a trainee only while a paid plan of the house grants
   today. For a trainee on Free it is null: the mark shows and the number does not.
9. The records lists (`/api/training/me/personal-records` and the coach's) return, for each exercise and
   unit, the standing PR, the standing heaviest weight when it is another set, or the most reps: the newest
   twelve exercises, as today.
10. The earlier bests come from grouped SQL (the highest strength, load and reps for each exercise and unit,
    over workouts finished before this one started), not from loading every earlier set.

**Small details.**

- Fixed reference cases. After 100 kg × 10 (133.333): 110 × 15 is a PR (165.000), and then 120 × 5 (140.000)
  is Heaviest weight only. 60 × 8 then 60 × 7: nothing. 112.5 × 1 after 100 × 5 (116.667): Heaviest weight
  only. 40 reps count as 30.
- `SetStrength` ranks sets and is shown as an estimate. It never works out a program's weight: there Epley
  v1 keeps its ceiling of 12 reps (STR-005, STR-016 and STR-017 do not change).
- Effort (RPE) does not enter it. A record is what was lifted.
- Everything is worked out on read. From the day this ships every screen shows records by the new rule, old
  workouts included, and nothing stored changes. A share picture saved before keeps what it shows.
- A removed workout or a corrected set changes the records by itself (T9b).
- Hevy counts heaviest weight and best one-rep max as separate records, and gives none on a first-ever log;
  Ladder's PR is "max weight or highest 1RM estimate" (section 5).

**Rules and docs.** ADR 0043, "Workout records v2" (T9a's ADR takes 0042 first; take the next free number
if 0043 is taken), supersedes ADR 0031 and names the three kinds and
`SetStrength` v1. TRN-019, TRN-030. N9's "no calculations on Free" gains "a record's estimate is hidden on
Free".

**Tests.** Domain reference tests for every case above, and: the first workout none; lb after kg none; a
lift prescribed twice in one session; a swapped lift; a no-weight set after a weighted one; the set save
equals the summary; key and version pinned. `A3TrainingRecordDomainTests`, `A13cTrainingRecordDomainTests`,
`A3TrainingRecordTests`, `A13cCoachTodayRecordsTests`, `R25bClientTrainingProgramTests`,
`R61aShareCardFactsTests`. `estimatedMax` null for a Free trainee, and present for a Pro+ trainee, a coach's
client and staff. History's query count, before and after.

**As built, T12a** (19 November 2026), for T12b. Server only; the web client is not regenerated. The rule is
`StrengthRecords` 2 (`Modules/Training/StrengthRecords.cs`, with `SetStrength` 1) and every read goes through
`Application/WorkoutRecordsReader.cs`. Each record now carries `kind`, one of `StrongestSet` ("PR"), `HeaviestWeight`
and `MostReps` (`CoachActivityRecordKind` with the same names on Coach Today and the client page), and `estimatedMax`,
a PR's strength to three decimals, null on the other kinds and for a trainee held to Free. A Most reps record sends
`load` and `unit` null. The set save keeps `isPersonalRecord` (true for any kind) and adds `recordKind` and
`estimatedMax`; `personalRecordRuleKey` is "StrengthRecords", version 2, everywhere. The records lists return per
exercise the PR and, when heavier, the Heaviest weight for each unit, then Most reps, in that order, for the twelve
exercises with the newest record; a lift logged once lists its PR. The program's share facts count every mark. Until
T12b regenerates the client, today's screens label every kind "PR" and draw a Most reps record as "0 kg × N"; the web's
mocked fixtures still pin "ExactRepsLoad" (`src/testing/*-fixtures.ts`, `e2e/training-program.e2e.ts`,
`e2e/workout-progress.e2e.ts`). The live spec `finished-programs.e2e.ts` now expects no PR badge on a client's first
workout.

### T12b · Records by strength, on screen

**Fixes** F12 (the screens). Decision D10. Changes coaches' screens too.

**Builds.**

1. The marks. The player's chip, toast and pill, the finish summary, history rows and the past workout's
   page show "PR", "Heaviest weight" or "Most reps". Toasts: "New PR: 110 kg × 15", "Heaviest weight yet: 120
   kg × 5", "Most reps yet: 15".
2. The finish summary and a history row list, for each exercise, one line a kind: the best set of that kind
   in the workout.
3. The records lists (Progress's "Personal records", the coach's "Strength records", the client page). For
   each exercise: "PR · 110 kg × 15 · Sun 15 Nov", and under it "about 165 kg estimated max" when the server
   sends it; "Heaviest weight · 120 kg × 5 · …" when it is another set; "Most reps · 15 · …".
4. An ⓘ beside "Personal records" opens: "PR is your strongest set so far on an exercise. Sets are compared
   by an estimate of the most you could lift once: weight × (1 + reps ÷ 30). So 110 kg × 15 beats 120 kg × 5.
   Heaviest weight is the most weight you have lifted for at least one rep. Your first workout with an
   exercise sets your starting line."
5. Share cards: "New PR" or "Heaviest weight" with the set, and the estimate only where the server sent it.
6. Coach Today's feed and the client overview's last workout name each record by its kind.

**Small details.** One mark a set. At 320 px "Heaviest weight" wraps under the set, never beside it. The ⓘ is
the kit's popover, reachable by keyboard. Coaches and their clients see the same marks and the same number.

**Tests.** The player's specs, `finish-moment.spec.ts`, `training-program.spec.ts`,
`progress-dashboard.spec.ts`, `share-card.models.spec.ts`, `coach-today.models.spec.ts`;
`workout-progress.e2e.ts`, `share-cards.e2e.ts`, `coach-today.e2e.ts`. A live spec with the owner's example
(110 × 15, then 120 × 5): as a Free trainee, the marks and no number; as a coach's client, the number.

### T13a · Telling the trainee, the server

**Fixes** P2, P10 (the server's part), E9. Decision D11.

**Today.** A trainee's ask and "I've paid" tell the staff in-app. Nothing tells the trainee anything: not when
a plan is booked (`Application/HousePlanAskService.cs:488-517`), when an ask is closed with a reason, when a
plan is ending or has ended, or when staff cancel it. "Free raises no plan notices" was meant for Free's own
four; the paid silence was a builder's recorded choice (plan line 2035). No setting holds a way to reach TB
Gym.

**Builds.**

1. Notices to the trainee, in-app, written in the event's transaction through one shared helper. Each opens
   `/plan`.

   | Event | Kind | Title and body |
   | --- | --- | --- |
   | Booked, a next plan too | `HousePlanBooked` | "TB Gym booked your plan" / "Your payment is recorded. Open My plan to see the days it runs." |
   | An ask closed | `HousePlanAskClosed` | "TB Gym closed your ask for a plan" / "Open My plan to read why. Nothing you have changes." |
   | Cancelled by staff | `HousePlanCancelled` | "TB Gym cancelled your plan" / "Your own workouts keep going, and everything you logged stays yours. Open My plan." |
   | Ending soon | `EnrollmentEndingSoon`, the house's words | "Your plan ends soon" / "Your own workouts keep going after it. To carry on, open My plan." |
   | Ended | `EnrollmentExpired`, the house's words | "Your plan has ended" / "Your own workouts keep going, and everything you logged stays yours. To add a plan again, open My plan." |

2. The house's words for `PaymentRequired`, `EnrollmentActivated` and `EnrollmentRenewed`, so no ordinary
   route tells a trainee about "your coach".
3. When. Ending soon at 09:00 house time on `RenewalEligibility.EndingSoonDay` (three days before the
   exclusive end, never before the first day); ended at 09:00 on the end day. Booking schedules both.
   Cancelled is raised in `ChangeStatusAsync` for a trainee's plan only, never when the relationship ended.
4. Email: the one generic service email, for trainees who turned email on (NOT-009). No new email words.
5. At dispatch the notice is checked again: the profile is current and linked; a booked notice is dropped if
   its plan was cancelled; ending soon is dropped when another paid plan ends later; ended is dropped when
   one grants today. A blocked trainee is told nothing, as today.
6. E9. The staff's two ask notices are dropped at dispatch once the ask has an outcome.
7. The contact (D11). A house setting `ContactWhatsApp` (a number in international form, checked as the
   website's WhatsApp number is; empty shows no contact). `HousePlansView.contact` is sent only while the
   trainee has an open ask or a paid plan running or to come.
8. `ClientSelfProfile.houseTier` (Free, Pro+, Max or none) for T13b's links.

**Small details.**

- One notice an event: a replayed booking returns before any write, and a lost race rolls the outbox row
  back. Keys: `house-plan-booked:{enrollmentId:N}:v1`, `house-plan-ask-closed:{askId:N}:v1`,
  `enrollment:{id:N}:cancelled:v1`, and the existing enrollment keys.
- No template names Free, Pro+, Max, a price or a day (NOT-006).
- The new kinds need a migration widening `CK_NotificationOutboxItems_Vocabulary`
  (`Persistence/GymDbContext.Notifications.cs:37-39`) and words in
  `features/workspace/undelivered-notices.models.ts`.
- A person who is also a coach's client gets these in the house's inbox only.
- No notice promises a time. What TB Gym promises after "I've paid" is the owner's sentence (section 3).

**Rules and docs.** SUB-020 ("raises no plan notice" goes), SUB-012, NOT-006, NOT-009, CLI-023, CLI-026.

**Tests.** `N9c1HousePlanAskTests`, `Phase6B1NotificationDispatchTests`, `Phase6B3ANotificationChannelTests`,
`Phase6B1NotificationDispatchDomainTests`. Add: each notice once (a double tap, a replay, two staff at once);
dropped after a cancel, a next plan or leaving; a wrong-tenant recipient; nothing sensitive in a row or a log
line; a coach's client keeps the coach's words; the contact sent only in its states.

### T13b · Telling the trainee, on screen

**Fixes** P2, P10, V14, E10, and the second review's row on My plan at 320 px.

**Builds.**

1. My plan. The house's part moves into a lazy component of its own first: the page's styles compile to 7.49
   kB against an 8 kB limit.
   - "Your plan": the open ask first, then paid plans, then Free as one row: "Free · no end date · since
     {day}" / "Your own workouts from TB Gym's exercises. It keeps running beside any plan you add." No
     included list.
   - "Plans you can add": Pro+ before Max (the server orders by tier, then name, length and price). Each
     card: the name, the staff's words, "Adds to Free:" (Pro+: "TB Gym's programs, one at a time"; Max: "A
     coach from TB Gym: your program, meals, check-ins and messages"; and any other feature ticked), then each
     option on one line with its length and price together, and its Ask button. A full Max keeps its card,
     after Pro+.
   - Before paying, under the Whish number and its Copy button: "Send {price} from your own Whish account."
     and, when the admin has set it (T19), "In Whish the account shows as {name}. Check it before you send."
   - After "I've paid": "TB Gym checks its Whish account by hand and books your plan once the money is there.
     You'll get a notification when it does." With a contact set: "Something wrong, or it's taking long?
     Message TB Gym on WhatsApp at {number}." The number is text, and a `wa.me` link.
   - A cancelled plan: "TB Gym cancelled this plan. You're on Free, and everything you logged stays yours."
   - On a running Pro+ plan, "Choose a program". On each Pro+ plan on sale, "See the programs".
   - The page reads again when it becomes visible and when a plan notice arrives (E10), so a booked or
     closed ask no longer still offers "I've paid".
2. Today, for a trainee: one line under the start card, linking to My plan, and nothing once a plan has
   ended.
   - "Your ask for {plan} is waiting for your payment."
   - "You told TB Gym you paid for {plan}. It's booked once the money is there."
   - "{plan} runs until {day}."
   - "Your next plan starts {day}."
3. Today, on Pro+ with no program: a card "You're on Pro+. Choose a program to follow." with a filled
   "Choose a program". Training, with a plan and no program: "TB Gym's programs" becomes the filled action.

**Small details.** The two "Adds to Free" lines are the app's sentences about what the server enforces; the
owner may reword them. Nothing of item 3 shows to a Max trainee. Check 320 px and 200%: the option's length
and price stay on one line or wrap together.

**Tests.** `client-plan.spec.ts`, `house-plans.models.spec.ts`, `client-today.spec.ts`,
`notification-inbox.models.spec.ts`; `N9c1HousePlanAskTests` (the order). `me.e2e.ts` at 320 and 390, light
and dark, 200%; `client-today.e2e.ts`, `notifications.e2e.ts`.

### T14a · The staff's money desk, the server

**Fixes** P1, P3, P8, P13 (its second half), E7, E8. Decisions D14 and D16.

**Today.**

- Staff read asks one trainee at a time. Coach attention v9 returns nothing for a self-directed trainee
  (`Modules/Clients/CoachAttentionPolicy.cs:85-88`), so with money waiting Today says "Nothing needs you
  today."
- The API takes a plan's tier (`houseTier`) and the plan sheet sends none. A Pro+ option needs no Training,
  though starting a program needs a plan that holds it.
- "Start a plan" lists every option. The server refuses Free and Max but books a priced Pro+ as unpaid from
  the day typed (`Application/CommercialApplicationService.cs:833-884`), tells the trainee "It starts once
  your coach has your payment.", and that unpaid row pushes any later paid booking to start the day it ends
  (E7).
- A zero-price Max option can be made and never used (E8).

**Builds.**

1. Money asks under Needs you (D14). One set-based read in `CoachOverviewReader.LoadStatesAsync`, in the
   house only: the open asks of the clients in scope, each with its "money sent" row. Coach attention v10:
   kinds `PlanAskMoneySent` and `PlanAskWaiting`, raised for every client, self-directed included.
   `PlanAskMoneySent` ranks first of all. `PlanAskWaiting` ranks after `NoPlan` and never makes a client
   "Needs attention". An item's `Since` is when the money was said sent (else asked), its `Date` the house
   day asked, its `SubjectId` the ask.
2. A plan's tier. `ProductCatalog.sellsHouseTiers`. `CreateOffer` refuses a Pro+ option without Training:
   "A Pro+ plan covers Training: TB Gym's programs are what it sells." `HousePlanAskRule.IsAskable` asks the
   same, so an option made earlier is neither listed nor askable. A zero-price Max option is refused when it
   is made.
3. No unpaid plan. In `AssignCoreAsync`, so for Renew too, after the Max refusal: a priced Pro+ or Max option
   for a self-directed profile answers 409 `house_plan_needs_payment`: "A trainee's Pro+ or Max is booked
   together with its payment, so no paid day passes unpaid." A zero-price Pro+ option still starts, and a
   client the house invited is unchanged.
4. Booking in one step, with no ask (D16).
   `POST /api/commercial/clients/{clientProfileId}/house-plan-bookings { offerId, payment { method,
   reference, receivedOn }, idempotencyKey }`. The same transaction and the same rules as booking from an
   ask: the exact price, an append-only receipt in the plan's currency, the plan from today or from the day
   the running one ends, Max only while a place is free, a blocked trainee refused, and the trainee's booked
   notice. An open ask of that trainee for that tier is closed as Booked in the same transaction.

**Small details.**

- `Items` throws on an unmapped kind (`Application/CoachOverviewReader.cs:621`).
- The read is skipped outside the house, so coaches' query budgets stand (`B4bTodayTests.cs:310`,
  `B4aClientsTableTests.cs:246`).
- A Coach sees the asks of trainees whose record names them; the Owner every current trainee's; a former
  trainee's never.
- An ask's age is counted in house days against the view's `today`, never the browser's.
- `AskAsync` reads the offer without its features (`HousePlanAskService.cs:143-144`): add the include, or the
  new rule passes silently.
- The idempotency key is bound to the offer and the payment. The same booking sent twice answers the first;
  a changed payload with the same key conflicts.
- A read-only house would list and refuse the write; T18 removes that state for the house.
- An unpaid Pro+ row already made by the old path keeps delaying bookings until staff cancel it. T14b says so
  on such a row.

**Rules and docs.** CLI-018 (v10), CLI-020, CLI-026 (its "raises nothing on Coach Today" changes for money
asks), SUB-019, SUB-020, SUB-021.

**Tests.** `CoachAttentionDomainTests` (v10's reference cases), `B4bTodayTests`, `B4aClientsTableTests`,
`R31CoachOverviewTests`, `N9c5MaxCoachedTests`, `N9b1FreePlanTests`, `N9c1HousePlanAskTests`,
`N9c5MaxPlacesTests`, `Phase2CommercialWorkflowTests`. Add: a Coach never sees another coach's trainee's ask;
a former trainee's never lists; another workspace sees none; the order with ties; one more query in the house
only. Pro+ without Training refused on both routes, and an old one not offered; a tier refused in a coach's
space and from a client. The ordinary route refused on Start and on Renew, with nothing stored and no outbox
row. The one-step booking: once under a double tap; a changed payload refused; racing the ask's own booking;
the last Max place; a blocked trainee; a Coach who is not the trainee's; another workspace.

### T14b · The staff's money desk, on screen

**Fixes** P1, P3, P8, V10 (the screens), and S5's first two lines: a plan with a tier, and asks across
trainees, no longer need a developer. Decisions D14 and D16.

**Builds.**

1. Coach Today, Needs you:
   - "{name} says they've paid" · "Said {ago} · asked {n} days ago" · "Book plan", which opens the booking
     sheet (`/clients/{id}/service?ask={askId}`, as `?pay=` does).
   - "{name} asked for a plan" · "Asked {n} days ago · no money said sent yet" · "Open ask".
   - Clients: a chip "Asks for a plan ({n})", shown above zero. The rows' tags come from the same items.
2. New plan, in the house only: a required choice with no default, "TB Gym plan":
   - "Pro+ · trainees ask for it and start TB Gym's programs"
   - "Max · TB Gym coaches the trainee"
   - "Neither · you start it yourself on a client's page"
   - Under it: "This can't be changed later." Unanswered: "Choose what kind of plan this is."
   - Pro+ locks Training on; Max locks its four. The sell line becomes "Trainees pay {price} by Whish for
     {length}. You book it from their ask once the money is there."
3. "Book a plan" on a trainee's page (D16). The sheet lists the Pro+ and Max options on sale, asks how the
   money came (the receipt's methods, as Record payment has them) and its reference, shows "{name} gets
   {plan} from {day} to {day}.", and books in one step. With an open ask: "{name} asked for {plan} on {day}.
   Booking it here closes that ask."
4. "Start a plan" on a trainee's page leaves out Free, Max and every priced Pro+ option, and says "Pro+ and
   Max are booked with their payment: use Book a plan." `overlappingPlan` skips Free rows, so the false
   "already has Free … Start on … or later" goes.
5. Free's card loses Renew, Pause and Cancel and reads "TB Gym's own plan. It starts and renews by itself."
   A trainee's paid card shows Renew switched off, with the server's sentence. An unpaid Pro+ row from the
   old path reads "Not paid. Cancel it, then use Book a plan." Plans you sell marks Free "TB Gym's own plan",
   with no menus.
6. V10. The access panel (`features/clients/client-service.models.ts:901-906`): when the plan that grants is
   Free, "Open · Free, no end date". Otherwise a day carries its year when it is not this year, in "Open
   until", "Plan ended" and "Opens" alike.

**Small details.** Session packs show no "TB Gym plan" choice, and a coach's space never sees it.
`primaryAction` can still fill Renew on an ended tiered row (`client-service.models.ts:734-739`): it must
not. The long sheet is checked at 320 px and 200%. The age of an ask shows everywhere it is listed, since asks
never lapse.

**Tests.** `coach-today.models.spec.ts`, `clients.models.spec.ts`, `product-sheets.spec.ts`,
`products.models.spec.ts`, `plan-sheets.spec.ts`, `client-service.models.spec.ts`,
`client-service-forms.models.spec.ts`; `coach-today.e2e.ts`, `clients.e2e.ts`, `commercial-products.e2e.ts`,
`client-service.e2e.ts`. Live: a trainee asks and says they paid, Today lists it first, and it is booked from
Today; then cash, booked with no ask.

### T15 · Trainees shown as trainees

**Fixes** S1, S2. Decision D15.

**Today.** A Free trainee's row reads "Coached by {coach}", "Not set up yet", "Ends 14 Nov 2027" and "On
track". Their page reads "Active · 364 days left", "Messages go through {coach}." and "End coaching". The
header can name Free beside a running Pro+. The server sends `selfDirected` with every row
(`Modules/Clients/CoachOverviewContracts.cs:440`) and no web file reads it. No list carries a tier.

**Builds.**

1. Server, with no new query: `ClientOverviewRow.trainee` and `houseTier` (an enum of the Clients module,
   null when no tier grants); `ClientPlanSummary.isHouseFree`; `planEndsOn` null for Free; the same two
   fields on `CoachClientDetails`.
2. Clients, in the house: a Tier chip (`?tier=clients|free|proplus|max`), built like the Coach chip.
3. A trainee's row: the pill reads "Free", "Pro+" or "Max" in place of "On track"; "Trains on their own", and
   on Max "Coached by {coach}"; no "Not set up yet"; "No end date" for Free.
4. A trainee's page: the pill "Free" with no days; "Free · no end date"; Free named only when nothing else is
   live; "Free and Pro+ have no Messages." in place of "Messages go through …".
5. Service & access for a trainee: "TB Gym and access"; "Named coach" with "{coach} sees what {name} logs,
   books their plans, and coaches them on Max."; "Remove from TB Gym" / "Only the owner can remove a trainee.
   Their record is kept, read-only, and they can't sign up again by themselves." / "Remove {name} from TB
   Gym?" / "Remove permanently".
6. The trainees' own line (D15). The coaching numbers stay as they are. In the house, This month on Today
   and the month page add "Trainees: 300 · Free 280 · Pro+ 15 · Max 5", and the Clients lede counts them
   apart: "12 clients · 300 trainees".

**Small details.** A blocked trainee has no tier: "Trainee" and "Access blocked". An Owner who is the named
coach gets no coach line. A trainee with no coach on their record reads "Trains on their own", never "Waiting
for a coach". The chip row wraps at 390 px; names keep `dir="auto"`. None of the fields is ever set in a
coach's space.

**Rules and docs.** CLI-018 (the row's fields), CLI-020, CLI-026, SUB-019; UI plan §6.

**Tests.** `R31CoachOverviewTests`, `B4aClientsTableTests`, `B4bTodayTests`, `B10dThisMonthTests`,
`N9a1HouseTests`, `N9b1FreePlanTests`, `N9c5MaxCoachedTests`. Add: the tier on a row for Free, Pro+, Max and a
blocked trainee; Free's null end; the fields absent in a coach's space; the query count unchanged; a house of
3 Free, 1 Pro+, 1 Max and 1 invited client reads "Trainees: 5 · Free 3 · Pro+ 1 · Max 1". Vitest:
`clients.models.spec.ts`, `client-workspace.spec.ts`, `client-service.spec.ts`, `client-release.spec.ts`,
`coach-today.models.spec.ts`, `month.models.spec.ts`. Playwright: `clients.e2e.ts`, `client-service.e2e.ts`
at 390 px and 200%.

### T16a · Programs that cannot trap, the server

**Fixes** P4, P5, P6, P11, SR3, E2, E3, E4, E5. Decisions D2 and D18.

**Today.**

- A plan starts the house day staff book it, or the day the running one ends. A block must end inside it:
  the last day to start is `passEndExclusive − weeks × 7` (`Modules/Training/HousePrograms.cs:311-316`). With
  a four-week plan and a four-week block that is the booking day itself, and every renewal gives block 2 the
  same single day.
- A program's workout left open when its plan stops takes no more sets (409 `program_plan_closed`) but may be
  finished. No read reaches it: Today, the week and Upcoming all drop a closed program. Start under a new
  plan then answers `mesocycle_overlap`, because the old block cannot be cancelled while a workout is open
  (`TrainingMesocycle.cs:189-192`). A test pins the block (`N9c3SAWorkoutStillOpenUnderACancelledPass…`).
  The sets logged in that workout appear in no read (E3).
- A finished block under a cancelled plan still holds its days (E2).
- No route lets a trainee stop a program. The maxes route has no idempotency key (E4). The catalogue calls a
  finished block "running" (E5).
- The catalogue sends the template's description, whose builder placeholder reads "Add a short description
  for your team (optional)", to every trainee, Free included (SR3).

**Builds.**

1. The plan and its programs (D2: access stays for the paid period only). `HouseProgramRules` 1.1:
   `StartDays(passDays, weeks) = passDays − weeks × 7 + 1`, and the constant `ComfortableStartDays = 7`.
   `HouseProgramListingView` gains `shortestPassDays` and `startDays`, against the shortest Pro+ option on
   sale. It warns; it never refuses.
2. A workout left open (P5) becomes finish-only, with no deadline. `GetUpcomingAsync` adds, on its first
   page, the caller's in-progress workouts of a begun house program whose plan does not grant, whatever
   their day (five at most), each marked `finishOnly`. `HouseProgramRunningView` gains `planEnded` and
   `openWorkoutSessionId`. `ClientProgramView` gains `planClosed`, in place of the web's inference
   (`features/training/training-program.ts:400-407`). T9a's read answers `canFinish` and supplies the
   version.
3. E2. Under a cancelled plan, finishing a block's last session does not complete the block
   (`MarkSessionCompleted(…, completeWhenAllDone: false)`). It stays a block the next Start can close:
   `StrandedProgramsAsync` matches `Planned` blocks only
   (`Application/TrainingApplicationService.HousePrograms.cs:689-690`), and the database frees only a
   cancelled one. Start is then no longer refused until the old last day.
4. Stop (P6). `POST /api/training/me/house-programs/started/{programId}/stop { version }` answers 200
   `{ programId, name, stoppedOn }`. Only a program the caller started (a `HouseProgramStart` row), under
   Start's profile lock: `Cancel`, with the lifecycle reason "Stopped by the trainee." 404 otherwise; 403
   Training closed; 409 `program_workout_open` ("Finish the workout you started first."), `lifecycle_conflict`
   (a finished program keeps its dates, TRN-013), `concurrency_conflict`. A program already stopped answers
   200. Start gains a cap of three a house day (409 `house_program_daily_limit`), since each start copies a
   whole program.
5. What trainees read about a program (SR3). `HouseProgramListing.About` (optional, 600 characters) on
   `PUT …/house-listing` and on both views. The catalogue's `description` reads it, never the template's.
6. E4. The trainee's maxes route takes an idempotency key.
7. The calculator (D18). `POST /api/strength/me/maxes/from-set { exerciseId, load, repetitions, unit,
   idempotencyKey }` and a preview route, reusing STR-017 whole: Epley v1, 1 to 10 reps, `TrainingMaxShare`
   v1 at 90%, both records append-only. Open under the conditions typing a max has (STR-021). The trainee
   types the set; nothing is read from their log, so decision 19's note stands.
8. E5. The catalogue's `running` is the block still running, not one whose every session is done.

**Small details.**

- Every day is the house's, from the server.
- A new plan never reopens the old block (TRN-011). The next Start closes it. The trainee starts that
  program again from week 1, or the next block, which already opens from the cancellation day.
- A paused plan that resumes clears `finishOnly`. At a plan's last midnight a set save answers 409
  `program_plan_closed`.
- A stopped block does not open the next block of its run: block 2 still waits for a block 1 that ran to its
  end. A stopped program's typed maxes stay, and the same program starts again from week 1.
- Stop answers 404 for a Max trainee's assigned program and for a coach's client.
- A coaching space gets no `finishOnly` from this row (`HouseProgramsClosedAsync` is empty outside the
  house). T16c gives a coach's client theirs.
- Everfit sells programs "that clients can start, stop, pause on their own" (section 5).

**Rules and docs.** TRN-034, TRN-013, TRN-015, SUB-020, STR-017, STR-021, ADR 0036 (the calculator for a
trainee), ADR 0041.

**Tests.** `N9c3HouseProgramDomainTests` (`StartDays`), `N9c3HouseProgramTests`,
`N9c3HouseProgramSessionTests`. A plan cancelled, paused then resumed, and ended by its date; a session
started early; the block's last session. The pinned
`N9c3SAWorkoutStillOpenUnderACancelledPassHoldsTheNextStartUntilItIsFinished` changes: the workout is listed
finish-only, and the Start goes through once it is finished. A finished block under a cancelled plan holds no
days. Stop then start the same day; stop with a workout open; another trainee; a coaching space; stop and
start at once; the cap; block 2 still closed. A trainee never reads the template's description. The
calculator's two records equal the coach's for the same set. A double tap on a max writes one record.

### T16b · Programs that cannot trap, on screen

**Fixes** P4, P5, P6, P9, P11, SR3, E25 (the screens). Decisions D2 and D18.

**Builds.**

1. The day to start by. On every card under a plan, whether it can start or not, and also while maxes are
   still missing (E25): "Start by {day}. It has to end before your plan does." On Free, from the plans on
   sale: "With {option} you have {n} days to start it." The offer sheet and, in the house, Plans you sell
   warn: "With {option}, a trainee can start {program} only on the day the plan is booked. Sell a plan at
   least a week longer than the block." The booking sheet adds "{name} has to start {longest program} by
   {day}."
2. A workout left open (P5).
   - Today, a card "Finish your workout": "“{session}” in {program} is still open. Its plan isn't running
     now, so nothing more can be logged. Finish it to keep what you logged in your history." with "Open
     workout".
   - The player, a banner: "This program's plan isn't running now. You can't log more here. Finish the
     workout to keep what you logged." The inputs, the swaps and the note box are off.
   - Training's hero: the closed sentence, then "One workout is still open." with "Finish it". Under a
     running plan also "Your plan is running. Choose a program."
   - The programs page, and the server's 409: "Finish the workout you started in “{program}” first. Then you
     can start another program." with "Finish that workout".
3. Stop (P6). A text button "Stop this program" on the programs page's running card. The dialog "Stop
   {program}?": "Its sessions close today and can't be reopened. Everything you logged stays in your history.
   You can start another program straight away, or this one again from week 1. Your plan still ends on
   {day}." When true, also "Block 2 of {run} opens only after block 1 has run to its last day." and "No other
   program fits the days left on this plan." Buttons "Stop program" and "Keep going". Toast "{program}
   stopped." The Start question loses "TB Gym's other programs wait until it ends."
4. Workouts of one's own beside a program (P9). Training, always for a trainee: "Start a workout of your
   own" (outlined; the hero's "Start workout" stays the one filled action), "Browse exercises", "TB Gym's
   programs", and "Start from this workout" on every row. Today: one quiet link in the program's card, "Start
   a workout of your own". With a workout of one's own open, Today adds "Also scheduled today: Day A".
5. Typing a max (P11, D18). The sheet reads: "Your training max is the heaviest weight you could lift once
   with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 kg, a
   set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start. After that it holds
   for the whole block." Beside each box, "Work it out from a set": weight × reps (1 to 10) shows "Estimated
   max 116.67 kg. Training max at 90%: 105 kg." and "Use 105 kg". The Start question adds "Weights come from:
   Back squat 140 kg, …".
6. What trainees read (SR3). The offer sheet gains "What trainees read about it" and loses "Trainees also
   read the program's description." The publish preview, when the program is offered, says "TB Gym offers
   this program to trainees. Publishing changes what the next trainee who starts it copies."

**Small details.** One filled button a page. On the hero the quiet link takes `--tb-on-brand`. The player
switches to finish-only on the 409 at a plan's last midnight and keeps the drafts on screen. Finish sends the
workout's version, and reads again on a 409. An empty "What trainees read" prints nothing. The trainer
partner reads the training-max sentence before it ships (section 3).

**Tests.** `house-programs.models.spec.ts`, `house-programs.spec.ts`, `house-listing-sheet.spec.ts`,
`house-plan-book.spec.ts`, `today.models.spec.ts`, `today-training.spec.ts`, `training-program.spec.ts`,
`client-today.spec.ts`, `program-publish-preview.spec.ts`. Playwright: `house-programs.e2e.ts`,
`client-today.e2e.ts`, `training-program.e2e.ts`, `program-builder.e2e.ts`, `client-service.e2e.ts`. Live,
the first review's worst journey again: a workout left open, the plan cancelled, a new plan booked, the
workout finished from Today, a program started; then Stop, and another program started the same day.

### T16c · Programs that cannot trap, a coach's client

**Fixes** E24. Decision D21. Changes every coaching space. Built after T9a, T9c, T16a and T16b: it reuses the
past workout's read and page, the `finishOnly` mark and Today's "Finish your workout" card.

**Today.**

- In a coach's space Training is open only while a plan of the client's grants it. Once none does, every
  workout route answers a bare 403 before anything else, finishing included
  (`Application/TrainingApplicationService.Client.cs:861-864`). The `finishing` flag skips only the house's
  plan check (`:867`), which a house trainee reaches because Free keeps Training open
  (`Application/CoachingFeatureAccessService.cs:194-203`). A coach's client has no Free.
- No read returns the workout. Today, the week and Upcoming answer 200 with `isAllowed: false`, the reason
  and nothing else. The player needs them open, so it draws "Training is not available".
- While the workout is open the coach can neither cancel nor close the program: 409 `lifecycle_conflict`
  (`Modules/Training/TrainingMesocycle.cs:189-192` and `:211-214`), read as "{name} has a workout open right
  now. Cancel the program once it is finished." A new program on days the block holds answers 409
  `mesocycle_overlap`. Releasing the client skips that program, which then stays open for good
  (`Application/ClientProfileApplicationService.cs:452-453`).
- The coach meets this less often than E24 first said. The coach's program read sends no blocks for a
  lapsed, paused or blocked client (TRN-023), so Cancel is not on screen then. The read opens again once
  the next plan is booked and before it begins (`CoachTrainingReadPolicy`), and that is where the 409 is
  met. It bites hardest after a plan was cancelled or paused early: the block still holds days to come.
- Nothing closes a workout but the client's own Finish: no worker and no coach action. The statuses are
  InProgress and Completed (T9a adds two more, for workouts of one's own only).

**Builds.**

1. The rule, `FinishOnlyWorkout` v1, in `Modules/Training/` beside `CoachTrainingReadPolicy`. The server asks
   the feature decision first, as today, and reads its reason. Closed by the plan (`Expired`, `Cancelled`,
   `Paused`, `PaymentRequired`, `NotStarted`), the client's own program workout that is still in progress is
   finish-only. Closed by the person (`MembershipInactive`, `RelationshipBlocked`, `PlatformBlocked`), it
   stays shut. `NoEntitlement` stays shut too: nobody who never held Training has a program's workout.
2. Finish. `POST /api/training/me/workouts/{id}/complete { version }` answers 200 with its summary for a
   finish-only workout. A set, a swap, a note and Start answer 403 as today, so nothing new begins.
   Finishing a block's last session this way does not complete the block (T16a's
   `completeWhenAllDone: false`): the coach closes or cancels it.
3. Finding it. With Training closed by the plan, Upcoming keeps `isAllowed: false` and its reason, and adds
   `finishOnly`: the caller's open program workouts, oldest first, five at most, each
   `{ workoutId, sessionName, programName, startedOn }` and nothing else. Today's read and the week stay as
   they are.
4. Reading it. T9a's `GET /api/training/me/workouts/{id}` answers for a finish-only workout with
   `isAllowed: false`, the reason, and the workout as logged: the exercises' names and the sets as they
   stand, as it already does for a hidden finished program (TRN-031). No prescribed numbers, coach's notes,
   swaps, demos, last time or workout notes. Of its `actions` only `canFinish` is true. Once the workout is
   finished, the read is closed again like the rest.
5. The client's screens. Today, above the card that says why Training is closed, T16b's card: "Finish your
   workout" / "“{session}” is still open. Nothing more can be logged while Training is closed. Finish it to
   keep what you logged." / "Open workout", outlined beside "Ask to renew". It opens the past workout's page
   (T9c), not the player, which has nothing to read. The page shows the line "Nothing more can be logged
   while Training is closed. Finish this workout to keep what you logged.", the sets as logged ("Not
   logged" for the rest) and one filled action, "Finish workout". Finish shows the usual summary once, then
   Today, with the toast "Workout finished." Training, under its closed sentence: "One workout is still
   open." with "Finish it".
6. The coach's words. The two refusals read "{name} has a workout open. They can finish it from Today, even
   while their plan isn't running. Cancel the program once it is finished." (or "Close the program…"). Once
   it is finished the session reads done, and both actions go through.

**Small details.**

- A blocked client gets 403 and no listing. So does a former client: a released or departed one is refused
  at the workspace, and back on a new record the old workout answers 404. Their program stays as ADR 0027
  leaves it.
- A paused plan counts as a plan that is not running, as in the house (TRN-034; L30).
- The rule follows the reason, not the space: wherever Training is closed by the plan, a program's open
  workout is finish-only. A house trainee never meets it, since Free keeps Training open and T16a's rule is
  theirs. A workout of one's own is not covered: it holds no program.
- A plan that grants again clears `finishOnly`: the workout is an ordinary open workout again. At a plan's
  last midnight a set save answers 403; the player then reads Upcoming again and opens the workout's page.
- Several open workouts are each finish-only, five a read. No notice is sent. No migration.
- Left as today, since D21 chose the client finishing it over a coach closing it: a blocked client's open
  workout still holds the program until the coach unblocks them, and a released client's program with a
  workout open stays open.

**Rules and docs.** A new TRN rule. SUB-009 gains its one named exception, read from the decision's reason.
TRN-013, TRN-015, TRN-023, and TRN-034's last sentence ("a coaching space is unchanged"). D21 is a business
decision that changes ADR 0006's "deny by default" for this one write: written there in a few lines. ADR
0007 and ADR 0027 gain a line each.

**Tests.** Domain: the rule for every `FeatureAccessReason`. `ClosedBetaTrainingReadTests`:
`Slice1ReadsRejectWrongRolesTenantsClientsBlockingAndExpiredAccess` changes (an expired plan lists the open
workout under `finishOnly`; a blocked client still gets none). Add: finish after a plan ended, was
cancelled, was paused, and with the next one unpaid or still to come; a set, a swap, a note and Start
refused in each; the read sends no prescription; a blocked client 403; another client 404; a forged tenant
header; anonymous 401; staff 403; a stale version 409; two finishes at once; the block's last session
leaves the block open; then Cancel program 200 and a new program on its days.
`ReleaseLeavesAProgrammeWithAWorkoutInProgressAsItIs` stays as it is. Web: `today.models.spec.ts`,
`client-today.spec.ts`, the past workout page's spec, `training-program.spec.ts`,
`client-program-forms.models.spec.ts`; `client-today.e2e.ts`, `client-training.e2e.ts`. Live: a plan
cancelled with a workout open, the workout finished from Today, the program cancelled by the coach and a new
one assigned on its days.

### T17 · One starter program on Free

**Fixes** F3's root (Free shows the weakest part of the app). Decision D1, which changes the owner's word of
11 November.

**Builds.**

1. `HouseProgramListing.OpenOnFree`: at most one offered program (a partial unique index). Refused for a
   program whose sets work a weight out from a max: "A starter program has typed weights only: Free has no
   calculations." (STR-021).
2. Start on Free. With the flag, the plan a start stands on is the trainee's Free row, with no fit check.
   Three places learn it: the Free refusal in `EvaluateCoverageAsync`
   (`Application/TrainingApplicationService.cs:716-722`); the trigger's `'ProPlus'`
   (`Persistence/Migrations/20261113234054_HousePrograms.cs:188`); and the sessions gate, which for a Free
   row asks whether Free grants today, not whether that year's row is the one it was started under.
3. One program at a time, unchanged. A trainee who buys Pro+ in the middle of the starter finishes it or
   stops it (T16a).
4. The starter may be block 1 of a run. Block 2 then reads "Opens on {day}. It needs Pro+."
5. Screens. The offer sheet: a box "Free trainees can start this one", with "Only one program can be the
   starter." The programs page: the starter's card says "Free", and Start works with no plan. A new
   trainee's Today, until they have started the starter or finished a workout of their own: the filled
   action is "Start TB Gym's starter program", with "Start a workout of your own" outlined beside it. T4's
   first-run card ends, after Save, on the same two actions.

**Small details.** Free renews by itself as a new row each year: a starter running across that day keeps
opening, which is why the gate asks "does Free grant today". The starter's sessions follow the house's week
and may be done on any day of it, as a trainee's sessions already may. No plan notice is raised. A trainee
who stops the starter can start it again from week 1. Caliber builds a free person's workouts before its
paywall, and a free JEFIT account keeps two plans (section 5).

**Rules and docs.** TRN-011, TRN-034, SUB-019; N9's decision 26 as D1 changes it; ADR 0041.

**Tests.** `N9c3HouseProgramTests`, `N9c3HouseProgramSessionTests`, `N9b1FreePlanTests`. A Free trainee
starts the flagged program and no other; a second flagged listing refused; a program needing a max refused;
sessions stay open across Free's yearly renewal; Pro+ booked in the middle of the starter; block 2 refused on
Free; a coach's space 404; the trigger by crafted SQL. Vitest and Playwright for the three screens.

### T18 · The house is not billed

**Fixes** P14. Decision D8.

**Today.** The monthly run invoices every active workspace. Billable clients are everyone with an activated
plan holding any feature, zero-price included, so every trainee. A discount must end. An unpaid invoice past
its read-only day fails every staff write that is not marked `AllowedWhileWorkspaceReadOnly`: Book, Close,
Choose a coach, programs, the library, messages. Trainees still sign up, ask and say they paid. A test pins
this (`N9c1HousePlanAskTests.cs:1226`).

**Builds.** A new rule, PBL-013: "The house is not billed: while a space carries the house mark it is issued
no invoice, sent no billing email and is never read-only." No schema: the mark is `Tenants.IsHouse`, set only
by `platform-admin house set`. The run and its reminders skip the house, checked again in each workspace's
transaction. `WorkspaceBillingLock.IsReadOnlyAsync` answers false for it, which also frees it from an earlier
invoice (the platform admin voids that one without reissue). A new `WorkspaceBillingStatus.NotBilled`. The
Billing page reads "TB Gym's own coaching space isn't billed.", and the admin's list shows "Not billed".

**Small details.** The read-only allow list does not change, and Book and Close are not added to it: that list
is for reads and personal settings. Coaches' spaces lock as now. A space that loses the mark is billed from
the next run. The test's full discount is no longer needed and may stay.

**Rules and docs.** PBL-002, PBL-005, PBL-013; ADR 0028 and ADR 0041 amended; the notes plan's lines 1259 and
1337 superseded.

**Tests.** The allow list stays pinned, unchanged, by
`PlatformBillingTests.PlatformBillingOnlyTheReviewedRoutesStayOpenWhileAWorkspaceIsReadOnly`. The N9c1 test
becomes "a house past its read-only day still books and closes". No invoice for the house while a coach's
space is invoiced in the same run; a coach's unpaid space still refused; the mark cleared, then billed;
`PlatformBillingDomainTests` for the status.

### T19 · The Whish number, safely

**Fixes** P15, E11.

**Today.** The number is checked for its form, versioned and audited, and only the platform admin changes it.
But it is typed once, nobody is told when it changes, and the page shows only the last change. My plan reads
it when it loads, so an open page keeps the old one. "I've paid" records no destination, so staff cannot tell
which account to look in.

**Builds.**

1. Typed twice. For this setting the PUT takes `{ value, confirmValue, expectedVersion }`; a mismatch answers
   400 on `confirmValue`: "Type the number again: the two don't match." A last step shows "Trainees will send
   money to {new}. Until now: {old}. {n} asks are waiting for payment."
2. Its history. `GET /api/platform-admin/house/settings/WhishNumber/changes`, shown as History on the House
   page: who, when, the number.
3. Open asks. `HousePlansView` gains `whishNumberVersion` and `whishNumberChangedOn`. `money-sent` takes the
   version the page showed and stores it as a nullable `SentToNumberVersion`; it never refuses, since the
   money was sent. My plan, when the number changed after the ask: "TB Gym's Whish number changed on {day}.
   Send your money to this number." The staff's row, when the stored version is not the one in force: "Says
   it was sent to the earlier number {number}."
4. Notices, in the change's transaction, dropped once a later change is in force.
   - To the house's Owner and Coaches: "TB Gym's Whish number for plans changed" / "Trainees now see the new
     number. Money for an open ask may have gone to the old one: check both before you close an ask."
   - To each trainee with an open, unpaid ask: "TB Gym's Whish number changed" / "Open My plan for the new
     number before you send money."
5. E11. The House page shows how many asks are open beside each setting they depend on: the Whish number and
   Max's places.
6. The account's name. A house setting `WhishAccountName` (up to 80 characters; empty shows nothing): the
   name Whish shows a sender for that number. T13b prints it under the number, so a trainee can check it
   before sending. A change to it follows the number's own steps: typed twice, kept in History, and told.

**Small details.** Whish cancels a transfer only with the receiver's agreement, so a wrong digit cannot be
undone by TB Gym: the name under the number is the trainee's own check. The transfer's trigger lists its
columns (`Persistence/Migrations/20261113155845_HousePlanAsks.cs:393-402`): add the new one. The same "I've paid" sent
again still answers the first, whatever version it carries. The number never reaches a log. Its form stays as
CLI-023 has it; the owner enters it in international form.

**Rules and docs.** CLI-023, SUB-020, NOT-006, CLI-027.

**Tests.** `N9a1HouseTests`, `N9c1HousePlanAskTests`, `N9eAccountClosureTests`, `N9a1HouseSignUpDomainTests`.
Add: a mismatch refused; two admins at once; a non-admin refused; the version stored, and an account's
erasure still passing; each notice once. Vitest: `platform-house-setting.spec.ts`,
`platform-house.models.spec.ts`, `client-plan.spec.ts`. Playwright: `platform-house.e2e.ts`, `me.e2e.ts`.

### T20a · Max by application, the server

**Fixes** P7, E6, and P3's "asks never lapse". Decision D3.

**Today** (SUB-021, `Modules/Subscriptions/MaxPlaces.cs:140-179`). A place is held by a Max plan that is not
cancelled and still to end, or by an open ask whose money was said sent. Other open asks line up by the time
they were made, and an ask's turn is open when its position is within the free places. "I've paid" is refused
otherwise: "A Max place isn't open for you yet. Your ask is kept in line; don't send money until a place
opens." One open ask a trainee, across tiers. No withdrawal, no lapse, no position shown, no notice when a
turn opens. The second review is right: an unpaid first ask holds the turn to pay, not a place, and staff can
still book the second person. The stall is on the trainee's side.

**Builds.**

1. An ask for Max is an application. It holds nothing. One open ask a tier, so Pro+ stays askable beside it.
2. Withdraw, any tier, before money is said sent: `POST /api/house-plans/me/asks/{askId}/withdraw` (the
   outcome `Withdrawn`; 409 `house_plan_money_already_sent`, `house_plan_ask_ended`).
3. Offering a place. Staff:
   `POST /api/commercial/clients/{clientProfileId}/house-plan-asks/{askId}/offer-place { idempotencyKey }`
   (409 `house_max_full`, `house_max_closed`). An append-only `HousePlanPlaceOffers` (the ask, by whom,
   offered on, pay by). An offer that is live holds a place and stops holding after its day, read at the
   moment, so nothing sweeps. Staff may take an offer back, as an append-only outcome.
4. A house setting `MaxOfferDays` (1 to 30; empty means an offer has no last day and holds its place until
   staff take it back).
5. "I've paid" only under a live offer. `MaxPlacesRule` 2.0 drops the line: a place is held by a plan, a live
   offer, or an ask whose money was said sent.
6. Notices to the trainee. On an offer: "TB Gym has a Max place for you" / "Open My plan to see how long it
   is kept." When an offer's day passes: "Your Max place is no longer kept" / "Open My plan. You can ask
   again."
7. No Max offer and no Max booking while the house has no Coach: 409 `house_has_no_coach`.
8. E6. A Max booked while a Pro+ plan runs starts the day after that plan ends, as today. The offer and the
   booking sheets say so before staff confirm (T20b).
9. An unpaid ask that runs out (P3: asks never lapse today). A house setting `AskDays` (1 to 90; empty means
   an ask never runs out, as today). On its hourly tick the house's sweep ends an ask of any tier that is
   older than that with no money said sent and no live offer: the outcome `Lapsed`, and a notice to the
   trainee, "Your ask for a plan ran out" / "Nothing you have changes. You can ask again from My plan."

**Small details.** The last place offered twice: both count under the advisory lock taken after the trainee's
row lock, as today. Days are the house's, inclusive. A blocked trainee is neither offered a place nor booked.
T14a's one-step booking of Max counts as an offer taken at once. States: Applied, Offered, Money sent, then
Booked, Closed or Withdrawn; Offered goes back to Applied when its day passes. No money rule changes. The
coaching apps read for section 5 put a quiz, a matched coach and a call before the money; decision 30
already puts a goal call before Max.

**Rules and docs.** SUB-020, SUB-021 (version 2), CLI-023, NOT-006, ADR 0041.

**Tests.** `N9c5MaxPlacesTests`, `N9c5MaxPlacesDomainTests`. Two offers at once for the last place; an offer
running out on the house's day; withdraw, then ask Pro+; an application beside a Pro+ ask; a replayed offer;
another space; 401; "I've paid" with no offer refused; no Coach.

### T20b · Max by application, on screen

**Fixes** P7 (the screens). Decision D3.

**Builds.**

1. My plan's Max card. Before: "Tell TB Gym you're interested". With every place taken the card says so and
   names the other way in the same breath: "Max is full right now. Tell TB Gym you're interested, and it
   offers you a place when one opens. Pro+ is open now." After: "TB Gym knows you want Max. It offers places
   one at a time and tells you here. Asking doesn't hold a place, and there is nothing to pay yet.", with
   "Withdraw". Offered: "TB Gym has a Max place for you, kept until {day}. Send {price} to {number}, then tap
   I've paid."
2. Every ask, of any tier, before money is said sent: "Withdraw this ask" / "Withdraw your ask for {plan}?" /
   "You can ask again whenever you like." / "Withdraw" and "Keep it".
3. The staff's asks panel. Applications oldest first, each with its age. "Offer a place" opens "{name} gets
   a Max place kept until {day}. {n} of {m} places are then taken.", and for a trainee on Pro+ adds "They
   have Pro+ until {day}. Max would start the day after." An offered row reads "Place offered {day} · kept
   until {day}", with "Take the offer back".
4. Today, Needs you, names an application apart: "{name} is interested in Max" · "Asked {n} days ago" ·
   "Open ask".
5. The House page: "Trainees on Max: {n} of {m} · offers out: {k}".

**Small details.** "Send {price} to {number}" shows only under a live offer, so nobody is told to send money
with no place. With `MaxOfferDays` empty the card reads "kept for you" with no day. With `AskDays` set, an
unpaid ask of any tier reads "Kept until {day}.", and the staff's row of an offer that ran out reads "Offer
ran out {day}". "Pro+ is open now" shows only while Pro+ can be asked for. Checked at 320 px and 200%.

**Tests.** `house-plans.models.spec.ts`, `house-plan-asks.models.spec.ts`, `client-plan.spec.ts`,
`coach-today.models.spec.ts`, `platform-house.spec.ts`; `me.e2e.ts`, `client-service.e2e.ts`,
`platform-house.e2e.ts`. Live: two trainees apply for one place, one is offered it and pays, the other
withdraws and asks for Pro+.

### T21 · Max's first day, and a house with no Coach

**Fixes** P12, S4.

**Today.** After a Max booking Today shows "Your coach will put your program here." Nothing asks for the goal
and health answers the coach needs, though the Health step is open (CLI-028). Max adds the Nutrition and
Messages tabs, but `ClientAccessStore` reads access once (`core/access/client-access.store.ts:48-55`), so an
open app keeps three tabs until a reload. If the house's Coach is removed or leaves, every trainee is left
with no coach on their record, only the Owner can book or close asks, and the Owner must give each waiting
trainee a coach one at a time.

**Builds.**

1. Today, on Max with no program, a card "Getting started on Max":
   - "Tell your coach your goal, your training so far and your health." with "Answer the questions"
     (`/profile`), until the profile is complete.
   - "Say hello to your coach." with "Message your coach".
   - "Your coach picks your program after reading your answers."
   - When Max was booked to start later: "Max starts on {day}."
2. The tabs appear with no reload. `ClientAccessStore.load()` runs again when the page becomes visible after
   a minute away, when My plan opens and when a plan notice arrives; Today reads the profile again then.
3. A house with no Coach (S4). `POST /api/clients/waiting-trainees/coach { coachUserId }` (the house's
   Owner; 404 elsewhere) runs each waiting trainee who trains on their own through the existing
   reassignment, with its history entry and its notice, 100 a call, repeatable. The Owner's Today: "{n}
   trainees have no coach on their record. Only you can book their asks." with "Choose a coach for all". The
   remove dialog says the same before the Owner confirms.

**Small details.** The health questions' consent is the lawyer's: the Health step opens on Max as built, and
the consent is asked once a document is published. A Max trainee waiting for a coach keeps N9d2's words.
Coaching spaces are unchanged.

**Rules and docs.** CLI-012, CLI-024, CLI-028, ADR 0026.

**Tests.** `client-access.store.spec.ts`, `client-tabs.spec.ts`, `client-today.spec.ts`,
`client-today.e2e.ts`; `N9c5MaxCoachedTests`. `N9d1bWaitingForACoachTests`: the bulk route run twice, in
another space, and by a Coach. `team.spec.ts`, `coach-today.spec.ts`.

### T22 · Clients waiting for a coach, and one leak

**Fixes** W1, W2, W3, E1. Decision D20. Every coaching space.

**Today.** A waiting client's Messages read "This conversation is read-only because you now have a different
coach." They have none (`features/messaging/messages.html:453-456`). Today's header keeps a worded chip that
pushes "Today, Jad." onto two lines at 390 px. Check-ins keep falling due and read "Overdue since …" with
nobody to read them. The client can write to no one. Apart from that: the coach's exercise history never asks
whether Training is open (`Application/TrainingApplicationService.Client.cs:727-738`), unlike the records
read, so a lapsed or blocked client's sets and set notes stay readable (E1).

**Builds.**

1. `ClientSelfProfile.waitingForCoach` (no coach on the record, and not a trainee who trains on their own),
   in `ToSelfProfileAsync` (`Application/ClientProfileApplicationService.cs:966-978`). Today and Me stop
   reading a 404 on `/me/coach` as "waiting".
2. Messages. Waiting: "This conversation is read-only because this coach has left. You can still read it.
   You can message your new coach once you have one." Empty: "You're waiting for a new coach. When they
   write, you can reply here." A client who was given another coach keeps today's sentence.
3. Today. The chip leaves the header. The first card under it: "Waiting for a new coach" / "{space} will
   choose your new coach and tell you here. Your plan keeps running, so keep training and logging. Your new
   coach will see it all." A check-in row reads "Due {day} · your new coach will read it", never "Overdue
   since"; "Sent today · waiting for your new coach"; and the flow ends "Saved for your new coach".
4. The reminder (D20). On that card, "Tell {space} you're waiting".
   `POST /api/client-profile/me/waiting-reminder`: at most one in any seven days (409
   `waiting_reminder_too_soon`, with the day the next is allowed). An in-app notice to the Owner, "{name} is
   waiting for a coach", opening Today's waiting list, never emailed. Then the card reads "Told {space} on
   {day}. You can remind them again on {day}."
5. E1. `GetExerciseHistoryAsync` asks the Training decision, as the records read beside it does.

**Small details.** NOT-006 adds the reminder to the notices that name a client to staff. A waiting client can
still train, log, weigh in, ask to renew and leave. A check-in sent while waiting is kept and reaches the new
coach's To review. The card wraps at 320 px and 200%, and the space's name sits in `<bdi>`. A trainee of the
house who trains on their own sees none of this.

**Rules and docs.** CLI-012, NOT-006, STR-016 (the read asks Training). CHK-015 does not change.

**Tests.** `N9d1bWaitingForACoachTests`: the field; the reminder once in seven days, twice at once, in
another space, and refused for a client who is not waiting. A check-in sent while waiting is listed to the
coach chosen later. The history read 403 for a lapsed and for a blocked client, and open again with the
plan. Web: `messages.spec.ts`, `client-today.spec.ts`, `today.models.spec.ts`, `today-also.spec.ts`.
Playwright: `messages.e2e.ts`; `client-today.e2e.ts` at 320 and 390, 200%, with a right-to-left name;
`checkin.e2e.ts`.

### T23 · The house's numbers and its storage

**Fixes** S3, X6, E26.

**Builds.**

1. `GET /api/house/desk`, for the house's staff (404 elsewhere; the Owner every trainee, a Coach those whose
   record names them): `tiers { free, proPlus, max, none }`; `maxPlaces { held, places }`; and `cohorts[]`
   by the house week of joining, the last twelve: `signedUp`, `firstWorkout` (any finished workout),
   `secondWeek` (one finished on days 8 to 14), `asked` (any ask) and `paid` (any booked plan). Counts only.
   A `HouseDeskReader` beside `CoachOverviewReader`, with a fixed number of set-based reads, as a named and
   versioned rule.
2. A "TB Gym" page in the house's staff navigation: the tiers, Max's places, and the table, a row a week:
   "Week of 9 Nov · 10 signed up · 7 logged a first workout · 4 trained in their second week · 2 asked · 1
   paid".
3. Storage (X6). Two house settings beside MED-019: one trainee's photo allowance, and a ceiling for all
   trainees' photos together. Both are checked under the advisory lock the allowance already takes, each with
   its own refusal. The House page shows the bytes used. Empty keeps today's behaviour.
4. E26. Measure Coach Today and Clients in a house of 500 trainees. If either passes its query budget or two
   seconds, the trainee rows are paged on the server, and the report says what changed.

**Small details.** Weeks and days follow the house's zone. A returning trainee is a new profile and counts
again. Former trainees stay in their week. Tombstoned bytes count until purged. "Trained in their second
week" is the one early sign of staying with evidence behind it (the first review, section 9), which is why
the table has it.

**Rules and docs.** A new CLI rule for the desk; MED-009, MED-019, CLI-023; ADR 0041, one line.

**Tests.** A new `HouseDeskTests`: the week and midnight edges, a forged tenant header, a trainee 403,
anonymous 401, a coach's space 404, the query count; domain reference cases. `Phase5B5MediaQuotaTests`.
Vitest, and a Playwright spec beside `platform-house.e2e.ts`.

### T24 · The whole journey again

**Fixes** nothing new: it proves the rest.

**Builds.**

1. The demo. `demo-workspace` gives the house trainees on Free, Pro+ and Max, a library with exercises, a
   starter program, two blocks, a Pro+ plan a week longer than them, an open ask and a waiting sign-up.
   `DemoWorkspaceTests` pins it. Every later live pass, and the homepage's pictures, then have real screens.
2. The thirteen journeys of the first review and the two of the second, walked again live at 390 px, and the
   new ones: a waiting sign-up let in by the sweep; cash booked in one step; a Max application offered and
   paid; a client waiting for a coach who sends a reminder. Each is a live Playwright spec, so it runs again.
3. The sweep: every trainee screen for Free, Pro+ and Max at 320 px, 390 px and 200% text, light and dark.
   Axe clean, no sideways scroll, no two words overlapping. The bottom navigation is checked in a real
   viewport: the second review is right that a full-page capture proves nothing about it.
4. The mocked Playwright suite, run once whole, and fixed.
5. The docs read against the code: DOMAIN-RULES, the ADRs this plan touched, ARCHITECTURE, GO-LIVE (the
   settings to fill, and their order) and the launch checklist.

**Small details.** `artifacts/demo-day/house-setup/setup.mjs` (git-ignored, the partner demo's set-up) makes
a four-week plan and a four-week block: the report tells the owner to make its plan five weeks. The review
copy `tbgym_review` and the scripts in `artifacts/review-trainees/` and `artifacts/trainee-second-review/`
can go once this row is Done.

## 3. Decisions

### The owner's, 15 and 17 November 2026

Asked in six rounds of multiple choice, with a recommendation each. Four answers went against the
recommendation (D6, D9, D15, D17), and D10 is the owner's own words. D21 was asked on 17 November 2026, with
the go to build the first group.

| # | Question | The owner's answer | Rows |
| --- | --- | --- | --- |
| D1 | May Free include one starter program? | Yes, one. Changes the word of 11 Nov ("no programs on Free"). | T17 |
| D2 | When do a plan's days start? | As built: access for the paid period only. A plan is sold at least a week longer than its programs, the app warns staff and tells the trainee the last day to start. No new money rule. | T16a, T16b |
| D3 | How does Max take people? | By application: an ask holds nothing, can be withdrawn and does not block Pro+. Staff offer a place to one person, who is told and has a set time to pay. | T20a, T20b |
| D4 | May a trainee add exercises of their own? | Yes: private to them, up to seven. | T11 |
| D5 | What may a trainee do with their own workouts? | Discard an unfinished one, correct a finished one, remove one. Nothing is erased. A program's workout stays frozen. | T9a, T9b, T9c |
| D6 | Who at TB Gym may open a trainee's private data? | TB Gym's coach, as built, and the trainee is told at sign-up and on Me. (Recommended: nobody on Free and Pro+.) | T3 |
| D7 | Where does a link to `/train` go? | The homepage and the sign-in page, one quiet line each. | T4 |
| D8 | Is the house billed like a coaching space? | No. It is exempt. | T18 |
| D9 | Routines on Free? | Three saved routines on Free now, unlimited later with Pro. Changes decision 28. (Recommended: names only.) | T10a, T10b |
| D10 | What is a personal record? | "Calculate personal best as it is required to be calculated": 110 kg × 15 is a stronger performance than 120 kg × 5. So "PR" is the strongest set by estimated one-rep max, all-time, from every set the person logged. The most weight ever lifted gets its own mark, "Heaviest weight". The estimate's number is hidden on Free. | T12a, T12b |
| D11 | Can a trainee reach TB Gym? | A WhatsApp number the admin sets shows on My plan while an ask is open or a paid plan runs. The note in a workout becomes a note to self. | T3, T13a, T13b |
| D12 | Mockups before the build? | No. Build, and the owner judges after. | every row |
| D13 | A sign-up confirmed on a full week? | Let in automatically when places open, oldest first, and emailed. Changes the "no waitlist" default. | T1a, T1b |
| D14 | Where do money asks show for staff? | Under Needs you on the coach's Today, and as a filter on Clients. | T14a, T14b |
| D15 | Do trainees leave the coaching numbers? | No. They stay counted, and get a line of their own. (Recommended: coached people only.) | T15 |
| D16 | A trainee pays cash at the gym? | Staff book the plan and record the payment in one step, with no ask. | T14a, T14b |
| D17 | May the Owner void a receipt recorded by mistake? | Later. Not in this plan. | none |
| D18 | A calculator for the training max? | Yes, the coaches' one. Nothing is suggested from the log. | T16a, T16b |
| D19 | The same sign-up fix for coaches? | Yes. | T2c |
| D20 | May a waiting client remind the owner? | Yes, at most once a week. | T22 |
| D21 | In a coach's space, a workout a client left open when their plan ran out? | The client may finish it: no new sets, nothing new started. The coach can then cancel the program. A coach closing it was the other way, not chosen. | T16c |

### Numbers the admin enters

Every number is a house setting, empty until the platform admin fills it (CLI-023), never a constant.

| Setting | Row | The owner's number | Empty means |
| --- | --- | --- | --- |
| Routines on Free | T10a | 3 (D9) | Routines are switched off |
| Exercises of one's own | T11 | 7 (D4) | The feature is switched off |
| Contact WhatsApp | T13a | The owner's | No contact is shown |
| Days a Max offer is kept | T20a | The owner's | An offer has no last day |
| Days an unpaid ask is kept | T20a | The owner's | An ask never runs out, as today |
| The Whish account's name | T19 | The owner's | Nothing is shown under the number |
| A trainee's photo allowance, and all trainees' photos together | T23 | The owner's | Today's allowance |
| Sign-ups a week, the age, Progress's window, the Whish number, Max's places | built | The owner's | As today |

### The lead's calls

Technical and security choices, and product details no answer above settles. Each is built as written, and
each is the owner's to overturn.

| # | The call | The other way | Row |
| --- | --- | --- | --- |
| L1 | The password is chosen after the email is proven, and the documents are accepted at that same step. | Keep the password on the form and throw it away at confirmation: two wasted fields. | T2a, T2b |
| L2 | One account unit for body weight and lifts, asked once and remembered. | Keep asking in every workout (TRN-016 as written). | T4 |
| L3 | Sign-up stays closed while the exercise library is empty. | Only warn on the House page. | T4 |
| L4 | A confirmed, waiting sign-up is kept 90 days. | 14 days, or for ever. | T1a |
| L5 | The day a workout was done is the day it started, and a late session shows that day in every coaching space. | The house only. | T8 |
| L6 | A record's strength counts 1 to 30 reps, more as 30, and effort does not enter it. | Stop at 12 reps, as Strong and Boostcamp do: the owner's own example has 15. | T12a |
| L7 | A set with no weight gets "Most reps". | No record for exercises done with no weight. | T12a |
| L8 | The first workout with an exercise is the starting line, with no mark. | A mark on the first set ever. | T12a |
| L9 | The old list of bests at each rep count goes. | Keep it as a quiet table, as Hevy does. | T12a |
| L10 | Past the routines cap nothing is locked; only saving a new one is refused. | Lock the ones over the cap (decision 27's first reading). | T10a |
| L11 | A removed exercise of one's own is archived and frees its place. | It keeps counting. | T11 |
| L12 | A trainee may stop a program, and a stopped block does not open the next. | No stop: a wrong choice holds its dates. | T16a |
| L13 | A workout left open under a stopped plan is finished by the trainee, never closed for them. | Start closes it. | T16a |
| L14 | Seven spare days is a named constant, and the app warns, never refuses. | A house setting; a refusal. | T16a |
| L15 | The player asks "Is that right?" before a load more than twice last time's. | No question. | T5 |
| L16 | Notices follow the trainee's email switch, and none promises a time. | Email "booked" to everyone. | T13a |
| L17 | The contact is a house setting, not the website's number. | Reuse the website's WhatsApp number. | T13a |
| L18 | Booking in one step closes the trainee's open ask of that tier. | Leave it open. | T14a |
| L19 | No Max offer or booking while the house has no Coach. | Allow it. | T20a |
| L20 | One mailbox takes one place a week, worked out for Gmail, Proton and Fastmail only, whose own help pages say a tag reaches the same mailbox. | No rule at all, which OWASP's advice leans to; or every domain, which is unsafe. | T2a |
| L21 | The first run asks three things. "Days a week" waits. | Ask it now: no field holds it and nothing uses it. | T4 |
| L22 | The starter program leads a new trainee's Today. | "Start a workout" leads. | T17 |
| L23 | The house's numbers page is for its staff, not the platform admin. | The admin's House page. | T23 |
| L24 | No kit-wide danger button; the closing dialog styles its own. | A new kit variant, which reaches coaches' dialogs. | T2b |
| L25 | The password rule drops the four kinds and checks a list of common passwords. The length stays 12. For coaches too. | Keep the four kinds; or NIST's 15 characters. | T2a |
| L26 | Confirming the email with a new password signs the person in. | Send them to sign-in, as OWASP advises after a reset: one more step. | T2a |
| L27 | An email goes out when a password changes. | None, as today. | T2a |
| L28 | An unpaid ask can run out after a number of days the admin sets. Empty keeps today's "never". | No setting. | T20a |
| L29 | The Whish account's name shows under its number, so a trainee can check it before sending. | The number alone. | T19 |
| L30 | A paused plan counts as a plan that is not running: a coach's client may finish an open workout during a pause, as a house trainee may. | The client waits until the plan resumes. | T16c |
| L31 | That workout is shown as logged, without the coach's numbers or notes, on the past workout's page and not in the player. | Send the whole workout again, though Training is closed. | T16c |
| L32 | Finishing it never completes the block, so the coach can still cancel it and free its days. | Complete the block with its last session: a completed block cannot be cancelled. | T16c |

### The owner's own steps, no code

- Fill no sign-up setting before T2a and T2b have shipped. `docs/GO-LIVE.md` keeps the order.
- Sell Pro+ at least a week longer than the longest block (D2). The app warns when an offer does not.
- In the house's Settings, name the space "TB Gym" and upload its logo: data only. "Self-directed · TB Gym
  coaching space" then reads "Self-directed · TB Gym".
- Write what a month of Max holds before Max opens (the notes plan, line 1342). Every promise found elsewhere
  is weekly or better.
- The lawyer: the consumer terms; the age sentence; the who-can-see sentence (D6); the closing dialog's
  promise; the health consent on Max; whether a calorie-counted meal plan needs a licence.
- The trainer partner: read the training-max sentence (T16b); write "who it suits" and "What trainees read
  about it" for each program; pick the starter program (T17).
- Whish, before any trainee pays. Open a corporate account: Whish's terms keep a personal account, and its
  payment link, for non-commercial use, and the link is paid by card at 3%. Make one test transfer to see
  what the sender's receipt shows. Ask Whish in writing whether a note can go with a transfer, and what Whish
  Pay costs and sends back. Empty the balance before its USD 30,000 limit. Section 5 has the pages.
- Say when TB Gym checks its Whish account (for example "every evening"), so My plan can say it. Until then
  no screen promises a time.

### Left out, and why

- **Voiding a receipt recorded by mistake** (D17: later). Until then: for the wrong trainee, cancel the plan
  with a reason that names the mistake, then book the right person; that month's money and plans sold stay
  one price too high. For the right trainee on the wrong day (Pro+ only): cancel, then start a zero-price
  Pro+ option of the same length on the right day, before a program is started.
- **A weekly recap, reminders and a streak.** Nothing calls a trainee back today. A recap needs email words,
  and push needs a service worker the app does not have. After the test.
- **Closing a forgotten workout by itself** (LiftLog and openGym do). Discard removes the trap. Later, if
  testers leave workouts open.
- **A table of bests at each rep count.** Only if coaches ask.
- **Pictures on the public page.** T24 gives the demo's house real screens to photograph.
- **"Days a week" in the first run.** No field holds it and nothing uses it.
- **Pro.** Decision 32. When it is designed: a few routines free, unlimited ones paid, as the others do.
- **A coach closing a client's abandoned workout.** D21 chose the client finishing it (T16c). Two cases
  stay as today: a blocked client's open workout, and a released client's. Later, if coaches ask.
- **WebP on the server**, a unit for each exercise, warm-up sets, a kit danger button.
- **A plan whose days start at the first Start, refunds and credits.** Money rules (D2's other ways).
- **Part payments, and money that matches no ask.** A part books nothing (SUB-008), and nothing records
  money that could not be matched: staff sort it out on WhatsApp. Recording it would be a new money rule.
- **A picture of the receipt with "I've paid".** The trainee already gives the name and number they sent
  from, and staff book only on what the Whish account itself shows. A picture can be faked.
- **Whish Pay**, a checkout that confirms a payment by itself: Step 5 of the notes plan, once Whish has
  answered.
- **Exporting the trainee list.** Not asked for.

### Waiting for the owner

Rows add their lines here: the row, the question, what was built, the other way, a recommendation.

- **T2a1 · the document ids stay on the sign-up request, for someone signed in.** The row says the ids leave the
  request. Someone already signed in joins at once and never passes through a confirmation link, so without them a
  signed-in join (and T1b's "accept them on the sign-up page to finish") could not accept a document published for
  trainees. Built: `legalDocumentIds` stays, read only from someone signed in; from anyone else it is ignored and
  nothing is recorded. The other way: remove it, and ask a signed-in person's documents on a page of their own.
  Recommendation: keep.
- **T2a1 · the notice's limit and subject.** The row gives the notice's words but no limit and no subject. Built: one a
  day per account (the words never change, and a stranger must not use the form to fill somebody's inbox), counted
  under the account's lock, and the subject "Somebody tried to sign up with your TB Gym email". The other way: the
  confirmation link's own limit (one every two minutes, five a day). Recommendation: keep.
- **T2a1 · signing in before opening the link.** A person who signed up has no password until they open the link, so
  signing in first answers "Email or password is incorrect." rather than "Confirm your email before signing in." Built:
  as that; saying "confirm your email" whatever password is typed would tell a stranger that an account waits there.
  The other way: say it for any password. Recommendation: keep; T2b's "Check your email" and sign-in's "Waiting for a
  confirmation email? Send it again" (T1b) are the way back.
- **T2a1 · the list of common passwords (for T2a2).** The row says "a bundled list of the 10,000 most common
  passwords". The usual list of 10,000 (SecLists' `10k-most-common`) holds only 10 passwords of 12 characters or
  more, which the length rule already refuses otherwise. Prepared for T2a2: the 10,000 most common passwords of 12 to
  128 characters, in rank order, from the same collection's ten-million list (MIT licence). The other way: the literal
  list. Recommendation: the prepared one.
- **T2a1 · a second address of one mailbox.** Built: its page reads the week as full, with the day the next week
  starts (the waiting screen's "Your place is waiting"), and it is let in the next week, keeping its turn. The other
  way: refuse the second address at sign-up. Recommendation: keep; refusing it at the form would tell a stranger that a
  mailbox has a place.

- **T2a2 · the rule's words, and what "the email's name" is.** The row gives no words for the refusals and does not
  say which part of the address counts. Built: "This password is too common and easy to guess. Try a few words together.",
  "Your password can't contain the first part of your email address." and "Use at most 128 characters."; the email's
  name is the whole part before the "@" and before any "+" tag, looked for when it has 4 characters or more (a shorter
  one, such as "lea", sits inside ordinary words), never the domain and never split on dots. The other way: other
  words; or the name's pieces split on dots and dashes, which refuses more (a first name alone). Recommendation: keep.
- **T2a2 · five screens still say "with upper, lower, number, and symbol".** Built: no screen changed, since the row is
  the server's. The screens check only the length, so nothing they send is refused for its kinds; they ask more than the
  rule. The five are the trainee sign-up form (whose password moves to the confirm page in T2b), reset password,
  Password and security, an invitation's acceptance and a coach's registration. The words live in three places: each
  screen's `help` attribute, the field error in `newPasswordReasons` (`features/auth/auth-reasons.ts`, with a comment
  that "the server also checks the character mix"), and Password and security's own copy in `passwordErrors()`
  (`features/account/account-security.ts`). The other way: change them in this row. Recommendation: T2b gives all five
  its sentence "At least 12 characters. A few words together work well." (the sign-up form's on the confirm page) and
  rewrites both error copies and that comment.
- **T2a2 · the changed-password email has no daily limit, and is queued after the password is saved.** Built: one a
  change, queued once the change is saved, outside its write (the Identity module holds no database transaction), so a
  failure between the two loses the email, never the change. The other way: one a day, as the sign-up notice; or one
  transaction through a new contract of Infrastructure's. Recommendation: keep: only the password or the mailbox can
  cause one, and both routes are rate-limited.

- **T2b · a coach's link waits for a tap too.** The row says the confirm page no longer confirms on load; a coach's
  link asks no password until T2c. Built: such a link shows "Confirm my email" alone, and one tap confirms it and shows
  "Email confirmed" with "Continue to sign in", as before; the two live coach specs tap it. The other way: confirm a
  coach's link on load until T2c. Recommendation: keep; a scanner that opens links confirms nothing, and T2c replaces
  the tap with the password.
- **T2b · words the row did not give.** Built: "Checking your link…" while the link is read; "This link couldn’t be
  checked. Check your connection and try again." with "Try again" when it could not be; "Confirming…" on the button;
  "Your account can't be confirmed yet:" over the page's own reasons. On a server with email off the sign-up's answer
  now says "This server sends no email, so the link that finishes signing up can’t reach {email}." (it said the account
  was created, which the one answer can no longer say), and "Check your email" drops "The link works for one day.
  This week’s places go to the people who open their link first." for the row's three sentences. The other way: other
  words, or keep the dropped line. Recommendation: keep.
- **T2b · the five screens' words, as T2a2's line recommended.** Built: the trainee confirm page, reset password,
  Password and security, an invitation's acceptance and a coach's registration say "At least 12 characters. A few
  words together work well."; a short password is told "Use at least 12 characters. A few words together work well.";
  a password over 128 characters, a common one or one holding the email's name is refused by the server alone, in its
  words. The other way: a 128 check on each screen too. Recommendation: keep.
- **T2b · a signed-in form whose session ended.** The server answers it as a visitor's (202, not joined), and for the
  account's own confirmed email it stores nothing and sends the owner T2a1's "Somebody tried to sign up" notice, so the
  person gets that notice about themself. Built: the page reads the session again and, signed out, says "You were
  signed out, so this form now creates a new account. To sign up with the account you have, sign in again." rather
  than "Check your email". The other way: read the session before every signed-in send, one more request each time.
  Recommendation: keep; it happens only when a session ends while the page is open.

- **T2c · the coaches' notice: its words, its limit and its link.** The row says "the same single answer"; the trainees'
  notice names Train with TB Gym, and no account can open a second space. Built: a notice of its own,
  `RegistrationAttempted`: "Somebody tried to register with your TB Gym email" / "Somebody tried to create a coaching
  space on TB Gym with this email, which already has an account. If it was you, sign in with it, or reset its password
  from the sign-in page:" (the sign-in page's link) / "If this wasn't you, ignore this message.", one a day per account,
  counted apart from the trainees' notice. The other way: the trainees' notice for both, or none. Recommendation: keep.
- **T2c · a second form for an address still unconfirmed keeps the first form's space.** The trainees' form replaces a
  waiting sign-up's name and date of birth with the latest; for a coach that would rename an owner and a space. Built:
  nothing stored, the link sent again; the confirmed coach changes the space's name and region in Settings and their
  own name in My profile. The other way: replace the space's name, region and the owner's name with the latest form's.
  Recommendation: keep.
- **T2c · every unconfirmed account chooses its password with its link, a coach's from before T2c included.** Built: a
  coach registered before T2c and never confirmed is asked a password on the link's page like everyone else; the one
  typed on the old form stops working (T1a's line above names that hole). The other way: keep such an account's
  password and its one tap. Recommendation: keep; no such account exists outside test copies yet.
- **T2c · an invited person who confirms an account somebody else's form made gets what that form stored.** Built as
  the row says ("told to confirm it first"): confirming a stranger's coach registration makes the person the Owner of a
  space the stranger named (renamable in Settings), and a stranger's trainee sign-up gives them a house place and asks
  the house's documents. The other way: let the invitation's own link, which proves the mailbox too, confirm the account
  and leave the stranger's space and sign-up behind: a second confirmation path. Recommendation: keep until it happens
  once; it needs a stranger to type the invitee's email before the invitee opens their invitation.
- **T2c · words the row did not give.** Built: on the coaches' form "We email you a link to confirm your address. You
  choose your password there."; its refusal fallback "Your coaching space could not be created."; on an invitation
  "{email} has an account that isn't confirmed yet. Open the confirmation link we sent to it and choose your password
  there, then come back to this invitation." with Send the link again and "I've confirmed it", which, pressed before the
  link is confirmed, says "It isn't confirmed yet. Open the link in the email, or send it again."; the server's sentence
  "This email has an account that isn't confirmed yet. Open the link we emailed to confirm it, then open this
  invitation again."; the coaches' answer uses T2b's three sentences and its email-off words. The other way: other
  words. Recommendation: keep.

- **T3a · the profile is asked again whenever a client screen opens.** The row says the store "reads the own profile
  once" for each space. Built: one place holds it and screens opening together share one read, but each screen asks
  again when it opens, as each did before T3. Read once, a trainee whose Max ended while the app stayed open was told
  "Waiting for a new coach", and one whose Max began still read Self-directed. The other way: once per space, as the
  row says, until a reload or a change of space. Recommendation: keep.
- **T3a · what a screen shows while the profile can't be read.** Built as the row says for its four screens: Today
  "Couldn’t load today. Try again to check your workout." with its existing Retry, Training "We couldn’t load your
  training." with Try again (and the finished workouts below it, true for anyone), the player its "Your workout
  couldn’t be loaded" / "Nothing you logged is lost." with Try again, the exercise page "We couldn’t check if you can
  start a workout here." with Try again. Training draws nothing else then, so a coach's client with a running program
  waits for Try again too. The two screens the row does not name stay as they were: Me shows no card, and the
  programs page keeps Free's words. The other way: draw a coach's client's program and leave out only what depends
  on who reads; a Try again on Me and on the programs page. Recommendation: keep; the read rarely fails, and nothing
  is guessed.
- **T3a · Today's button still says "Retry".** The row keeps Today's existing sentence, which ends "Try again to check
  your workout"; the other three screens say "Try again". Built: "Retry", unchanged, for the day's read and the
  profile's alike. The other way: "Try again" on Today too. Recommendation: T3b says "Try again" there, true for
  every reader.
- **T3a · the payment notice speaks as TB Gym too.** Section 2's build 7 names three notices; appendix A names a
  fourth, "It starts once TB Gym has your payment.", whose cause is E7 (T14a). Built: it, with the other three, by the
  same queue-time choice; T14a still owns the rest of E7. The other way: leave it to T14a. Recommendation: keep.
- **T3a · the removal email's last line.** Appendix A gives "contact the people who run it"; after "Your TB Gym
  account" the "it" reads as TB Gym. Built: "If you think this is a mistake, contact the people who run that coaching
  space." for everyone. The other way: appendix A's words. Recommendation: keep.
- **T3a · notices that still say "your coach" to a trainee (left out, outside the row).** Appendix A lists four
  notices; a trainee nobody coaches can still get five more in a coach's words: "Your coach shared {weeks}" and
  "Your coach updated {weeks}", "Open Today to see what your coach has set up for you.", "ask your coach to renew it"
  (a plan ending soon or ended) and "Your coach set up your next plan". Built: nothing; CLI-026 and ADR 0041 name the
  four that changed. Recommendation: give them TB Gym's words in T13a, which tells the trainee about their plans, by
  the same `traineeWording` flag.
- **T3b · the closed reasons appendix A does not word.** Appendix A words three of Training's closed reasons for a
  trainee. Built: the others keep their meaning without a coach ("Your plan hasn’t started yet.", "Training isn’t
  part of your plan.", "Your plan is paused.", "Your plan was cancelled.", "Training opens once TB Gym has your
  payment.", "You no longer train with TB Gym, so training is closed."), Today's rows the same without a full stop,
  and while the profile can't be read words naming neither a coach nor TB Gym ("Your access is paused.", "Your plan
  has ended.", "Your plan is waiting for payment."). A Max trainee reads them as a trainee, as the appendix says, and
  the refusals of a workout of one's own use the same words. The other way: one sentence for every reason but three.
  Recommendation: keep.
- **T3b · D6 on the photo sheet.** Build 3 puts the D6 sentence in place of "Your coach can see these photos.";
  appendix A gives "TB Gym’s coach can see these photos. …". Built: build 3's, then "If you remove one later, it
  disappears from their view."; the other four photo lines say "TB Gym’s coach" for "your coach". The other way:
  appendix A's. Recommendation: keep, and let the appendix follow.
- **T3b · a Max trainee waiting for a coach.** Built: Training with no program says "TB Gym will give you a new coach,
  who will put your program here. Until then, start a workout of your own." (read from `/me/coach` answering 404, as
  Today reads it), the programs page says the appendix's line, and ", and your coach sees that" and Training's
  "Message your coach" show only to someone who has a coach. Not built: in the player such a trainee still reads the
  coach's note words, though nobody is told, and Today still says "Your coaching space will give you a new coach…".
  Recommendation: T21 (Max's first day) words the three alike.
- **T3b · a trainee's own workout keeps its note words.** D11 names a program's workout. Built: a workout of one's own
  keeps "Workout note", "Save note" and "Workout note added." with no line under the box; on Max it adds "Your coach
  isn’t told about notes on your own workouts.". The other way: the D11 line and "Note saved." on every trainee note.
  Recommendation: one note vocabulary in T9c, which reworks workouts of one's own on screen.
- **T3b · who wrote a note, where appendix A does not say.** Built: Training's finished workouts name a staff note's
  author "TB Gym" to a trainee, as the player does, and "Coach" while the profile can't be read; Progress says "Added
  by a coach" then. The other way: "Your coach" for everyone. Recommendation: keep.
- **T3b · the empty library and the meal card.** Built: under its heading "No exercises yet" the library says only
  "TB Gym adds them, so check back soon." (the picker, with no heading, says both). Progress's meal card says "Meal
  plans come with Max." to a trainee for every closed reason but a platform block, so a trainee whose Max is booked
  but not yet paid, or paused, reads it too where the old card named that state. The other way: the appendix's words
  for a plan without meal plans only. Recommendation: keep; T13b can name a booked Max's state on My plan.
- **T3b · leaving TB Gym's space.** Appendix A ends "… You can sign up again later, as a new person.". Built: that
  only once the person's access is read and the house has not blocked them; otherwise "TB Gym keeps your record and
  can invite you back later." (CLI-009: someone who left while blocked may not sign up again). Recommendation: keep.
- **T3b · words while the profile can't be read.** Built, each true for anyone: the photo lines' "only you can see
  …", the share card's "{name} · trains with {space}" and its note "Only you can share this.", the inbox's trainee
  sentence, the profile's "Your details and answers. Change anything with Edit.", and the intake's "A few details
  about you." and "So you can be reached about your plan." (the intake draws only once the profile is read). The
  other way: a coach's client's words until the read answers. Recommendation: keep.
- **T3b · "Email me about my plan" reaches staff.** Appendix A says "for everyone", and the box is on every member's
  settings, so coaches read it too. Recommendation: keep; T13a can hide it from staff if it reads loosely there.
- **T3b · a coach's words a trainee can still read (left out, outside the row).** Today's "Coach’s note:" on a
  program's workout, Training's "Your coach hasn’t shared this week yet" and the player's "Your sessions will appear
  when your coach shares them." can reach a trainee on a program; the server's "None of that workout's exercises is
  in the exercise pool now." and the house's three `/train` refusals still carry the old words (the web shows its
  own); the programs page keeps Free's words while the profile can't be read (T3a's choice). Recommendation: the
  program words in T16b, the two server sentences in T9a.
- **T4a · a sign-up proven while the library is empty.** The row closes sign-up while the house's library holds no
  exercise in use; it does not say what becomes of a form sent while open whose email is proven after the last
  exercise was archived. Built: it waits, as one proven into a full week or a closed sign-up does, and the Worker lets
  it in once an exercise is back in use, oldest first and emailed (D13's way). The other way: let it in at
  confirmation, since it was sent while open, to a library with nothing to log. Recommendation: keep; it happens only
  if staff archive the whole library.
- **T4a · words the row did not give.** `platform-admin house set` on a space whose settings stand but whose library
  is empty says "Its settings from an earlier mark still stand, but sign-up stays closed until its exercise library
  holds an exercise in use.", and with nothing filled "Sign-up stays closed until the platform admin fills the house's
  settings and its exercise library holds an exercise in use." The House page's count of documents is what someone
  new is asked; a person who already holds a TB Gym account and accepted the platform's documents is asked fewer. The
  other way: other words, or a count per person. Recommendation: keep.
- **T4b · who is asked the first run.** The row says "a trainee's Today". Built: every trainee of TB Gym's own space
  (Free, Pro+ and Max) while the profile is not started, never a coach's client. The other way: Free and Pro+ only,
  since a Max trainee's coach asks in My profile. Recommendation: keep; the two answers help TB Gym's coach too, and
  My profile then carries on from them.
- **T4b · the first run's words the row did not give.** Built: the heading "Three quick questions", the lead "You can
  change these later from Me." (the unit lives on Me, the answers under Me › My profile), "Pick an answer, or choose
  Not now." on Save with nothing picked, and "Your answers aren’t saved. Try again." when a save fails. A unit picked
  alone is saved to the account and puts the card away on that device, as Not now does, since only an answer moves the
  profile on. The answers are stored as their words, which the coach's sheet and My profile read as written. The other
  way: other words, or Save disabled until something is picked. Recommendation: keep.
- **T4b · the homepage's link is for visitors.** The row puts "No coach? Train with TB Gym" in the homepage's footer and
  on sign-in while sign-up is not closed. Built: the footer shows it to a visitor only (someone signed in reads Back to
  Today); sign-in shows it whenever sign-up is open or full, since /train then says when it opens again. The other way:
  the footer for everyone, or both only while open. Recommendation: keep.
- **T4b · the House page's words the row did not give.** Built: the lede's third condition ("…and its exercise library
  holds an exercise in use."), a third tile "Exercises in use" with "In the house’s exercise library", "People who sign
  up are asked to accept 1 document." for one, and, when the settings are unfilled and the library is empty too, the
  settings' sentence followed by the library's. The other way: other words. Recommendation: keep.
- **T4b · Me before anyone chose.** Me's Weights shows kg on an account that never chose (its untouched default, which
  body weight does start in), and pressing kg there sends nothing, while the player opens on neither; the person is
  asked once, in the player or on the first run. Any first pick in a workout becomes the account's, a coach's client's
  too (L2), so a client who taps lb once then reads body weight in lb. The other way: Me shows neither until a choice,
  or only a trainee's pick is kept. Recommendation: keep; it is one unit, asked once, as L2 says.
- **T5a · where the player opens when nothing is left to log.** The row says "the first exercise with a set still to
  log". Built: an exercise with no set yet counts as work left too, and when every exercise is logged the player opens
  on the last one, where Finish is the accent. The other way: open on the first exercise then. Recommendation: keep.
- **T5a · the far-off weight asked once.** The row asks before a load more than twice last time's heaviest set and 10
  kg or 20 lb above it. Built: as that, in the load's own unit; nothing is asked when last time held no weight above 0
  in that unit, nor when a set already logged on the exercise in this workout holds that load or more, so set 2, which
  now starts from set 1, is not asked again. The other way: ask on every set over the line. Recommendation: keep.
- **T5a · where Finish sits beside Next.** The row gives one accent button after the note. Built: the last row reads
  Previous exercise, Finish workout (grey) and Next exercise → (the accent), so the accent always ends the row; on the
  last exercise Previous and Finish (the accent). This changes coaches' clients' player too. The other way: Next, then
  Finish grey after it. Recommendation: keep.
- **T5a · "Same as set 1" only for an exact copy.** Built: the line says it while the boxes hold the set above's reps,
  weight and unit; a set whose copy lost its weight to another unit (reps only) reads "Last time —". The other way:
  "Same as set 1" for a part copy too. Recommendation: keep; the line then never claims what the boxes do not hold.
- **T5b · a logged set's unit when it is edited.** The row captions a logged set's box from its own unit. Built: a set
  logged with a load keeps that unit when edited, in its caption, its ± step and what ✓ sends, so the workout's kg or lb no
  longer changes it and a load logged in the wrong unit is corrected as a number in that unit; a set logged with reps
  alone has no unit of its own, and a load typed into it follows the workout's choice. This changes coaches' clients'
  player too. The other way: an edit takes the workout's unit and the caption turns with the first key. Recommendation:
  keep; nothing is converted, and T9b's correction of a finished workout can carry a unit if testers ask for one.
- **T5b · where the thumb sizes go.** The row names the kit's touch field, the picker's Done, Try again and Show more
  exercises, Training's Carry on and the confirm dialog's buttons on client screens, with Progress's sheets touch only
  outside the coach's view. Built: the touch field on every box of Progress's sheets on the client's side (weight,
  measurements, the start weight, "Something else") and on Your maxes; 48 px answers in the dialogs of the player,
  Training, TB Gym's programs, My profile and Progress on the client's side; both of the picker's Try again buttons. Not
  built: the boxes of other client screens (My profile's sheets, check-in, nutrition, messages), and the dialogs of the
  screens coaches share (Password and security, Notifications, the intake), which keep 14 px text, so an iPhone still
  zooms there. The other way: every box a client types in, now. Recommendation: give the rest to T6 or T24, screen by
  screen, as it needs each screen's coach and client split.
- **T5b · where × goes, and its words.** Built: back to Training, its address as it was, or to the exercise page the
  player was opened from, read when the player opens; from Today, any other page, a reload, a link or after a space
  switch, to Today as before. Its words for a screen reader: "Back to Training", "Back to the exercise", "Back to
  Today". The finish screen's Back to Today is unchanged. The other way: the browser's Back, which leaves a reloaded
  player nowhere to go. Recommendation: keep.
- **T5b · the weight box's most on the two correction sheets too.** The row binds `max` on Log weight and Your maxes.
  Built: also on Correct weight and Correct start, the same box with the same words. The measurement boxes keep no
  `max`. The other way: the two sheets named only. Recommendation: keep.
- **T6 · which ranges a reach covers.** The row says Progress on Free "offers only the ranges its reach covers". Built:
  4 w from 28 days, 12 w from 84, All only beyond 84 days (at 84, All would show what 12 w shows), and no switch with
  fewer than two, so the review's 30 days, and any reach from 28 to 83 days, show no switch and the whole reach. A range
  pressed before the reach shrank (a plan ended, the house's number changed) falls back to 12 w. The other way: also
  offer a range a little longer than the reach, which then shows the whole reach under its name, as before.
  Recommendation: keep.
- **T6 · a card with no demo beside one with a demo.** The row makes the library's card with no demo a row with a
  2.75rem square of its letters. Built: where it shares a line of the grid with a card a demo tops, it keeps the line's
  height, its square and name in the middle, so the grid stays even; on a line of cards with no demo, and at 200% text
  in one column, the cards are short. The other way: a short card at the line's top, the grid ragged. Recommendation:
  keep.
- **T6 · Your entries' sentence keeps no link.** The row ends Progress's reach sentence with "See My plan.", linked to
  `/plan`. Your entries says the same reach in its own sentence (PRG-015) and was left as it was. The other way: the
  same ending there. Recommendation: add it, one line, with the next row that touches Your entries or in T24.
- **T6 · when Today reads again, and what waits.** Built: when the page comes back into view or out of the back-forward
  cache more than a minute after the day was last drawn, and on the 15th minute while it stays in view; once 15
  minutes have passed, a read that failed is asked again each minute. Nothing reads during the first read, a Try again, the day's failure
  line, a start or the card opening into the player. While focus is on a button or link inside the day's card its
  answer waits (and the week with it, when the day moved), so nothing is rebuilt under the person's hand, and it is
  read again once focus leaves; on the card's heading, where the page itself puts focus (the first run's end, Try
  again), the day is drawn and a new card's heading takes focus over. The day's whole name comes first in each day's hidden line ("Monday: 1 workout done"). Not read again: the
  plan's ending, the coach, the profile, Also today and the coach's message, so a plan that ends overnight still shows
  until the next visit. The other way: read those too. Recommendation: keep for now, and read the plan's ending again
  with T13, which tells the trainee about their plan.

- **T7 · a lift with no words when the program was given keeps none.** The row says the first copy wins. Built: the
  program keeps a copy of every lift it holds, a copy with no words too, so a coach who writes a lift's instructions
  after the program was given does not reach that program; the next program given copies them. The other way: let a
  lift's first words in when its copy holds none. Recommendation: keep for now, and add a coach's "update how-to" on
  the program with T16 or later if coaches ask.
- **T7 · which programs got a copy when T7 shipped.** Built: programs running or still to come (not finished or
  stopped, ending after today in their own calendar) were given the library's words as they read that day, which no
  client had seen before; a finished, stopped or ended program got none and shows no fold. The other way: every
  program, finished ones too. Recommendation: keep.
- **T7 · the picker's info button.** Built: while one listed exercise has instructions, every row keeps the 48 px
  place, so the cards line up; several rows may be open at once, so opening one never moves the rows under the
  finger; under large text on a phone the button and the thumbnail stack beside the card, the button first, so the
  card keeps its width. The other way: the place only on rows with words, one open at a time. Recommendation: keep.
- **T7 · the exercise editor's line under "How to do it".** It says "Clients read this in their workout, beside the
  demo.", which is now true for programs given after an edit, but a coach is not told that programs already given keep
  the words they had. The row does not change coaches' words, so it was left as it is. The other way: add "Programs
  already given keep the words they had." Recommendation: add it, one line, with the next row that touches the
  exercise sheet.
- **T8 · the order of history.** The row dates history by the day done but gives no order. Built: newest first by the
  day done, then by when each was finished, so a session done late sits on the day it was done and the days read in
  order down the page; before, the order was by when each was finished alone, which differs only for two workouts open
  at once across midnight. The other way: keep the order by the time finished. Recommendation: keep.
- **T8 · the week's `trained` is sent and nothing draws it.** The row adds `trained` to the week's days and keeps the
  strip on the planned day. Built: the server counts every workout finished on the day it was done; the strip, its rings
  and its hidden lines read only `scheduled`, `completed` and `ownCompleted` as before, so a trainee who does Monday's
  session on Saturday sees Monday ticked and Saturday empty. The other way: mark the day trained on the strip too (a dot,
  and "1 workout done" in the hidden line). Recommendation: with T24, or as soon as testers find Saturday empty.
- **T8 · the note limit's words.** The row gives the code but no words. Built: "You've added 30 notes to this workout,
  the most it holds." to the client, "Coaches have added 30 notes to this workout, the most it holds." to staff, both
  shown where the note was typed, which stays in its box. The other way: other words. Recommendation: keep.
- **T8 · the rest day's sentence, in every coaching space.** Leaving a session done early off its own day's list made
  Today's and the player's "Rest day · No workout is scheduled today." untrue on that day, while the week strip ticks it
  (the review of T8). Built: "Rest day · Nothing left to do today.", true on a real rest day and on that one, for every
  client. The other way: keep the old sentence for a real rest day and say "Day B is done. You did it on Sat 21 Nov." on
  the day of a session done early, which needs Today's week and the player's own read of it. Recommendation: keep, and
  name the early session there if testers ask.
- **T8 · where the planned day stays.** As the row's list of planned-day readers says: the coach's page of one workout
  ("Wed 18 Nov · Read only"), Upcoming's unfinished workouts in the player ("Started for Mon 16 Nov"), the program
  timeline (with its "done Thu 19 Nov" on a late one) and the week strip keep the session's day; history, the records,
  the coach's history of a lift and last time read the day done. A last time whose latest day holds reps alone reads
  "— × 8", as a set with no weight already did. The other way: the day done on the coach's page too. Recommendation:
  T9a, which builds a past workout's page, decides it for both sides.
- **T9a · the past workout's day, for both sides (T8's question).** Built: the client's read carries the day the
  workout was done (`startedOn`) and, for a program's workout, its session's day (`plannedOn`), so T9c's page can
  read "Thu 19 Nov · planned for Fri 20 Nov" as history does; the coach's page of one workout keeps the planned day,
  unchanged, since the row changes no coach screen. The other way: the day done on the coach's page too, with
  "planned for" beside it. Recommendation: T9c dates the client's page by the day done; the coach's page with T24, or
  as soon as a coach asks.
- **T9a · what "no coach notes" leaves on a program kept back (TRN-031).** Built: a finished or stopped program's
  workout sends the actuals alone, without the session's, lifts' and sets' coach notes, the prescribed numbers, the
  weight choice, the swaps, the weight note and the program's copy of how to do a lift; the workout's notes, both
  sides', stay, as history already sends them for that program. The other way: leave out the coach's workout notes
  too, which history would then contradict. Recommendation: keep.
- **T9a · a stopped program counts as finished for that choice.** TRN-031's finished programs leave out a cancelled
  one, which never reached the Training page. Built: with the choice off, a cancelled program's workout is kept back
  like a finished one's, so the page never shows more of it than the Training page did. The other way: show a
  cancelled program's prescription whatever the choice. Recommendation: keep.
- **T9b · the words of a remove or a correction refused.** The row gives the codes it needs, not the words. Built: a
  program's workout answers 409 `own_workout_only`, "Only a workout of your own can be removed. A program's workout
  stays in your history." or "Only a set in a workout of your own can be corrected. A program's workout stays as you
  logged it."; a workout of one's own still running `own_workout_not_finished`, "Only a finished workout can be
  removed. Discard a workout you are still doing." or "This workout isn't finished yet. Change the set in the workout
  itself."; a set never ticked done `set_not_logged`, "Only a set you logged can be corrected."; a correction with
  nothing typed or past a set's limits 400 `set` with the set route's words. The other way: other words.
  Recommendation: keep; T9c offers Remove and Correct only where they work, so a trainee should never read them.
- **T9b · a former trainee is answered 403, not 409 `client_released`.** The row says a former trainee's record is
  read-only with 409 `client_released`. Built: read-only it is, but a trainee who left or was released has no
  membership in the house any more, so the workspace's door answers 403 before either route runs, as every other
  route of theirs does; both routes still ask the read-only check (409) behind it, which no request reaches today.
  The other way: let a person with no membership reach the route to read 409, which would open the workspace to them.
  Recommendation: keep.
- **T9a · the words of a discard refused.** The row gives the codes, not the words. Built: a program's workout answers
  409 `own_workout_only` "Only a workout of your own can be discarded. Finish a program's workout with what you
  logged."; a finished one `workout_immutable` "Completed workout history is immutable." as every other change to it;
  a discarded workout answers 404 to every route but discard, which answers 204 again, as the row says. The other way: other words.
  Recommendation: keep; T9c offers Discard only where it works, so a trainee should never read them.
- **T9c · "Start from this workout" on a workout's page.** The row offers it to trainees. Built: where Training's
  history offers it, so not beside a program that runs while its plan grants, and on a program's finished workout
  too (its lifts still in the library come in). The other way: on every finished workout of a trainee, whatever
  runs. Recommendation: keep, so the page and history never disagree.
- **T9c · what a set's line and the notes say.** The row shows "1 · 80 kg × 5" and "Workout notes". Built: the
  effort logged follows the figures ("80 kg × 5 · RPE 8"), a set's own note sits under it, and the workout's
  notes are one list as history draws them, who and the words, with no time (the read carries no time zone). The
  other way: no effort; each note under its exercise with its time, which needs the zone on the read, a server
  change. Recommendation: keep.
- **T9c · a running workout opened by its address.** History links only finished workouts, but the read answers
  a running one. Built: "This workout is still running." with Carry on to the player, and no menu and no start;
  Discard stays the player's. The other way: the player's Discard on the page too. Recommendation: keep.
- **T9c · the danger look.** The row asks `UiConfirm` for an opt-in danger look. Built: `tone="danger"` draws the
  answer that acts outlined in the danger colour, as the closing dialog's (L24), never filled; "Finish workout?"
  keeps the filled look. The other way: a filled danger button, the kit-wide variant L24 turned down.
  Recommendation: keep.
- **T9c · a notice's link to a workout.** The row keeps `?workout=` working. Built: it still marks the row on
  Training (a coach's note on a program's workout; no notice names a workout of one's own). The other way: notices
  open the workout's page, where its notes are. Recommendation: point them at the page in T24.
- **T9c · the finish question once sets are logged.** The row rewords only the empty case. A finished workout of
  one's own can now be corrected and removed, so "You can't change this workout afterwards." was untrue there too.
  Built: on a workout of one's own, "1 of 2 sets logged. The empty ones can't be logged afterwards.", or "2 of 2 sets
  logged." with every set logged; a program's workout keeps its sentence. The other way: "You can correct a set
  from your history." added. Recommendation: keep.
- **T9c · the note words T3b left to this row.** T3b recommended one note vocabulary "in T9c", which reworks
  workouts of one's own on screen; the row's builds do not name it, so it is not built: a workout of one's own
  keeps "Workout note", "Save note" and "Workout note added.". Recommendation: the owner decides; it is a small
  web change either way.
- **T10a · who keeps routines, and who is held to Free's number.** The row says "for the house's trainees" and "on
  Free". Built: every current client of the house who may start a workout of one's own (TRN-033), a client the
  house's Coach invited too; Free's number holds for whoever the tier read puts on Free with no paid plan of the house
  covering the day, as Free's Progress window reads it (PRG-015), and anyone else, a client on no tier too, keeps 50.
  The other way: routines for self-directed trainees alone, or Free's number for anyone not on Pro+ or Max.
  Recommendation: keep.
- **T10a · the words the row did not give.** Built: `routine_name_taken`, "You already have a routine with this name.
  Choose another name."; `routine_empty` at a start, "None of this routine's exercises is in the exercise library now,
  so there is nothing to start.", and at a save, "That workout has no exercises in the exercise library now, so there
  is nothing to save."; a program's workout `own_workout_only`, "Only a workout of your own can be saved as a
  routine. A program's workout stays with its program.", and at the finish, "Only a workout of your own takes a name.
  A program's workout keeps its session's name."; a running one `own_workout_not_finished`, "Finish this workout
  before you save it as a routine."; under a paid plan, "You can keep 50 routines. Remove one to save another.";
  Free's sentence for a number of one, "Free keeps 1 routine. Remove it to save another."; and the setting's, "Enter a
  whole number of routines from 1 to 50, or leave it empty. Empty keeps routines switched off." The other way: other
  words. Recommendation: keep; T10b shows the limit before a save, so the refusals should rarely be read.
- **T10a · a name at the finish while routines are switched off.** The row's item 4 stands apart from the setting.
  Built: the finish takes a name whatever the setting, since the name is the workout's own and needs no routine.
  The other way: refuse or drop a name while the setting is empty. Recommendation: keep the server open, and let
  T10b hide the field while routines are off, as its "none of this shows" says.
- **T10a · what the routines read gives, and in what order.** The row asks the exercises' names, the set counts and
  the day last started. Built: the routines in the order they were saved; each exercise under the library's name
  now, with its sets and whether it is still in use (one taken out of the library stays listed and marked, and a
  start leaves it out); the day a workout was last started from it, a discarded or removed one left out; and the
  limit, whether it is Free's and whether another may be saved, so T10b can say "Free keeps 3 routines" before a
  tap. The other way: the most recently started first. Recommendation: keep; T10b may order them on screen.
- **T10a · a change that changes nothing, and a second delete.** Built: a rename or replacement that leaves the
  routine as it stands writes nothing and answers 200 whatever version comes, as T9b's correction does; a delete is
  a real one, so a second answers 404. The other way: a stale version refused even when nothing changes, and 204 for
  a routine already gone. Recommendation: keep.
- **T10a · the House page's words for the new setting.** The admin's House page words each setting from a typed map,
  which needs `RoutinesOnFree` once T10b regenerates the API types; no row names its words. Built: nothing on screen
  (server only); until then the page skips a setting it has no words for. Recommendation: T10b adds "Routines on
  Free" with the setting's sentence.
- **T10a · a closed account's routines.** Closing an account (CLI-027) does not name routines, which did not exist.
  Built: they stay under the anonymised record with the workouts they were saved from, whose names repeat theirs,
  and nobody reaches them again. The other way: the closing deletes them, as it deletes the declared allergens; the
  names stay in the workouts all the same. CLI-027's kept list now names routines. Recommendation: keep.
- **T10b · the name box sits in "Finish workout?".** The row puts "Name this workout (optional)" on the finish
  screen, but a workout of one's own takes its name only with the request that finishes it (T10a; the history
  trigger refuses it later). Built: the box is in the finish question of a workout of one's own while routines are
  on, starting from the workout's name unless it is only "Workout"; left as it was, nothing more is sent. The finish
  screen keeps "Save as a routine". The other way: a server route that renames a finished workout of one's own, so
  the box can sit on the finish screen. Recommendation: keep.
- **T10b · who gets the new top of Training.** Built: "Your workouts" over the page and the row of actions alone
  after the first finished workout (any in history, a program's too), for a trainee of their own whatever the
  setting, since V8 is not about routines; a history that cannot be read shows the row; before it, the empty state
  reads "Start a workout, pick exercises and log each set." A trainee Max coaches keeps "Your program" and the
  empty state, whose words say their coach will put a program there, with their routines under it. The other way:
  the row for Max too, or the whole of item 1 only while routines are on. Recommendation: keep.
- **T10b · where "Your routines" shows, in what order, and with none.** Built: wherever a workout of one's own
  starts (no program, or beside one finished, one yet to begin or one whose plan stopped), in the order saved, on
  Training and on Today (its first three); with none saved and a workout finished, "None yet. Save a workout of
  your own as a routine as you finish it, or from its page, to start it again in one tap." (true even when history
  holds only a program's workouts, which cannot be saved); before the first finished workout, nothing. A card counts the exercises a start takes (one taken out of the library is left out; with none, "No
  exercise of it is in the library now"), and one never started has no "last done". The other way: the most
  recently started first, or no list while it is empty. Recommendation: keep.
- **T10b · the words the row did not give.** Built: the sheet "Rename routine" (Name; Rename and Cancel; "That is
  its name already. Change it, or cancel.") and the toasts "Routine renamed." and "Routine removed."; the sheet "Save
  as a routine" ("Start it again from Today or Training, with the same exercises and sets, empty to fill in.", Name,
  "Save routine"), after which the workout's page says "Routine saved. Start it from Today or Training." in a toast
  and the finish screen in its own line; "{name} now matches this workout."; a routine removed on another phone,
  "This routine isn't saved anymore. It was removed on another phone or tab."; Today's buttons read "Start {name}"
  to a screen reader; the House page's "Routines on Free" with the server's bounds. The other way: other words.
  Recommendation: keep.
- **T10b · the finish screen of a workout started from a routine.** Built: while that routine is still saved, it
  offers "Update {name} to match" when the workout came out different and nothing when it did not; "Save as a
  routine" stays on the workout's page for a copy under another name. One from a routine since removed offers
  "Save as a routine". The other way: both on the finish screen. Recommendation: keep, so the screen asks one thing.
- **T10b · what counts as different.** Built: the save's own reading (each exercise in order with the sets logged
  there, at least one), against the routine's exercises still in the library, so a set left empty offers the update
  (Push day's 3 sets become 2), as the update then writes. Hevy and Strong ask when sets were added or removed. The
  other way: count every set, logged or not. Recommendation: keep: the button writes exactly what it compared.
- **T10b · the browser's 404 while routines are off.** Built: the screens ask for the routines and read T10a's 404
  as switched off, so until the setting is filled every trainee's Today, Training, past workout page and player
  logs that 404 in the browser's console (nothing a trainee sees; the mocked Playwright guard lets that one line
  through). The other way: the list answering 200 with "switched off", a server change. Recommendation: keep for
  now; answer 200 when a later row touches the house's settings (T23).
- **T11a · the type before a set is logged.** The row's `PUT` takes `{ name, version }`, and item 4 says the type
  "cannot change once a set is logged on it". Built: `PUT` also takes an optional `type`, taken while no set is logged
  on the exercise and refused after (409 `own_exercise_type_locked`, "Sets are logged on this exercise, so its type
  stays as it is."), so a wrong pick can be put right before the first set. The other way: the type fixed from the
  start, as Hevy does. Recommendation: keep; T11b may offer the type only while `isLogged` is false.
- **T11a · one number on every plan.** The row and D4 name one number and no tier. Built: the house's number caps a
  trainee on Free and under a paid plan alike (routines give 50 under a plan). Lowering it locks nothing: every one
  kept is renamed and logged, only adding is refused (as L10). The other way: a higher ceiling under a paid plan.
  Recommendation: keep until Pro is designed.
- **T11a · switched off with some already kept.** Built: with the setting emptied every route answers 404, a workout
  takes none and a routine's start leaves them out (as an archived exercise), and each is kept with its history; filled
  again, all are back. The other way: keep them usable while new ones are refused. Recommendation: keep; it is the
  admin's off switch.
- **T11a · what removing keeps.** Built: one that any workout names (logged or not, discarded or removed too) or a
  routine names is archived, so every row that names it still finds it; one nothing names is deleted. Either way it
  leaves the list and the count (L11), and its name is free for a new one. The other way: archive every removal.
  Recommendation: keep; nothing a trainee did is lost.
- **T11a · the name on records and history.** Built: a workout's page, history, last time and Coach Today keep the
  name as it was logged (the workout's own copy, D6); the records list names an exercise of one's own by its name now,
  for the trainee and for TB Gym's coach alike, as it names the library's. The other way: the records under the name
  last logged. Recommendation: keep; T12a rewrites the records anyway.
- **T11a · the house's empty library.** A start still answers `exercise_library_empty` while TB Gym's library holds no
  exercise in use, even for a trainee with exercises of their own (sign-up is closed then too, L3). The other way: let
  them start on their own exercises. Recommendation: keep; it happens only if the house archives its whole library.
- **T11a · the House page's words for the new setting.** No row names them. Built: nothing on screen (server only);
  the page skips a setting it has no words for until T11b regenerates the client. Recommendation: T11b adds
  "Exercises of one's own", "How many exercises of their own a trainee keeps, on every plan. Empty keeps them off.",
  as T10b did for routines.
- **T11b · a new exercise goes into the workout at once.** The row says the sheet's "Add exercise" adds one of one's
  own, not whether it goes into the workout too. Built: it is listed under "Your exercises" and added to the running
  workout with its one empty set at once, said "{name} added.", as a press does. The other way: only list it, for a
  second tap. Recommendation: keep; the trainee opened the picker to add an exercise.
- **T11b · where editing and removing live.** The row names adding and the library page's list. Built: each tile on
  the library page has a menu, "More for {name}", with Edit (the sheet "Edit exercise": Name, and Type while no set is
  logged on it, else "Sets are logged on it, so its type stays as it is."; "Save changes"; "Exercise saved.") and Remove
  ("Remove {name}?" / "Workouts you did with it stay in your history.", with "Routines that have it start without it."
  when a routine names it / "Remove exercise" / "Keep it"; "Exercise removed."). The picker lists and adds only. The other
  way: the same menu in the picker. Recommendation: keep; the picker stays for picking.
- **T11b · no "Add your own exercise" on the library page.** The row puts adding in the picker alone, so the library page
  lists, edits and removes. At the limit the picker says "Remove one to add another." without saying where. The other
  way: the same button under "Your exercises", and "on the Exercises page" in the limit's sentence. Recommendation: add
  both with T24's journey pass if testers look for them.
- **T11b · the words the row did not give.** Built: the sheet's title "Add your own exercise", its type starting at
  Strength (as the staff's sheet starts), "Adding…" and "Cancel"; in the picker "Your exercises" and "TB Gym's exercises"
  as small headings, and "None of TB Gym's exercises matches “{search}”." when only one's own match (on the library page
  "None of TB Gym's exercises matches"); the refusals "You already have an exercise of your own with that name.",
  "Exercises of your own can't be added now. TB Gym has switched them off.", "This exercise changed on another phone or
  tab. It's up to date now, so try again." and "Training isn't open for you right now, so your exercises can't change.";
  the House page's "Exercises of one's own", "How many exercises of their own a trainee keeps, a whole number from 1 to
  50, the same on every plan. Empty keeps them switched off for every trainee." and, emptied, "Exercises of one's own is
  now empty, so no trainee can add or pick one." The other way: other words. Recommendation: keep.
- **T11b · the name the sheet starts with.** Built: what was searched for when nothing of TB Gym's matched it, else
  empty. The other way: always empty. Recommendation: keep; it is usually the exercise that was not found.
- **T11b · one's own under the library page's filters.** Built: "Your exercises" follows the search in the address and
  shows none under a muscle or equipment filter, since one's own has neither. The other way: all of them whatever the
  filter. Recommendation: keep.
- **T11b · the browser's 404 while switched off.** As T10b's routines: the picker and the library page read the list and
  take T11a's 404 as switched off, so until the setting is filled each logs one 404 line in the browser's console
  (nothing a trainee sees; the mocked Playwright guard lets that one read through). The other way: the list answering 200
  with "switched off", a server change. Recommendation: answer 200 with the routines' read when T23 touches the house's
  settings.
- **T12a · the records list after the starting line.** The row marks nothing in a lift's first workout and gives the
  list "the standing PR". Built: the list shows the strongest set so far, the starting line's included (the first set to
  reach it), so a trainee who has logged a lift once already sees "PR · 100 kg × 10", while no set was marked in that
  workout; T12b's ⓘ words it "your strongest set so far". The other way: list only sets that were marked, so a lift
  done once lists nothing. Recommendation: keep.
- **T12a · when the heaviest weight is "another set".** Built: the list adds the standing heaviest weight only when its
  load is above the PR's load, so a heavier rep count at the PR's own weight (100 kg × 5 beside a PR of 100 kg × 10)
  adds no second line. The other way: list it whenever the first set to reach the top load is not the PR set itself.
  Recommendation: keep.
- **T12a · a load of 0 is no weight.** Built: a set logged at 0 kg or 0 lb counts on the no-weight line, for Most reps,
  as a set of reps alone does (v1 counted neither). The other way: no record at all for a set at 0. Recommendation: keep.
- **T12a · what counts as a record in the program's share facts and the set save.** Built: the share card's count of a
  finished program counts every mark, PR, Heaviest weight and Most reps, one a set; the set save's `isPersonalRecord`
  is true for any kind, with `recordKind` saying which. The other way: count PRs alone. Recommendation: keep, and let
  T12b word the count "records".
- **T12a · who reads the estimate.** The row says "a trainee only while a paid plan of the house grants today". Built:
  the reading PRG-015 and the routines' limit already use, "not held to Free": a trainee on Pro+ or Max, or with a paid
  plan of the house with no tier, reads it; one whose plan is booked but unpaid, paused or over does not; a client the
  house invited (not self-directed) always does, as a coach's client. The other way: hide it from an invited client of
  the house on the Free product too. Recommendation: keep.
- **T12a · a removal can take a later record away.** Records are worked out on read, so removing a lift's first workout
  (T9b) makes the next one the starting line, and its marks go. Built that way; nothing is stored. The other way: keep a
  mark once given, which needs records stored and rewritten. Recommendation: keep.
- **T12b · the ⓘ opens under the heading, not over the page.** The row says "the kit's popover"; the kit has none (the UI
  plan's Tooltip is not built). Built: an ⓘ button beside "Personal records", outside the heading so its name stays, that
  opens the row's words under the heading and closes them again, by keyboard, as the picker's ⓘ opens an exercise's
  instructions (T7). Coaches' "Strength records" has none. The other way: a new kit popover over the page, built on the
  menu's overlay, with a UI-lab entry. Recommendation: keep.
- **T12b · the estimate in whole units, on the lists and the share card only.** Built: "about 165 kg estimated max" in
  whole kilograms or pounds (133.333 reads "about 133 kg"), under the PR's line of the records lists, and "About 165 kg
  estimated max" on a PR's share card, only where the server sent it. The player, the finish summary, history, Coach
  Today and the chat's last workout show no number. The other way: one decimal, or the number on the finish summary
  too. Recommendation: keep; it is an estimate, never a weight to load.
- **T12b · one line a kind in a workout's lists, counted as listed.** Built: the finish summary, a history row, Coach
  Today and the chat's last workout keep, for each lift and unit, the last PR and the last most reps the rule marked
  (the best of each), and as the heaviest weight the heaviest of all the lift's marks, once a heaviest-weight mark proves
  the workout beat the earlier heaviest and unless the PR is as heavy (as the records lists leave it out); a PR that a
  later, stronger PR passed can so be listed as the workout's heaviest weight. They count those lines:
  the summary's number and Coach Today's "and 1 more record". The summary's heading reads "New records" over the number
  "records", and a finished program's share card "7 records" (T12a's line left T12b to word it). The past workout's
  page and the player mark every set the server marked. The other way: count every mark. Recommendation: keep.
- **T12b · no share card for most reps.** The row names "New PR" and "Heaviest weight". Built: most reps makes no card,
  so a workout whose only mark is most reps offers none. The other way: a "Most reps" card with the count.
  Recommendation: keep.
- **T12b · most reps is a count.** Built: "Most reps · 15" on the lists and "Most reps yet: 15" in the pill (the row's
  words), and "Push-up 15" beside its mark in a history row, the summary, Coach Today and the chat. The other way: "15
  reps" there. Recommendation: keep; the mark already says reps.
- **T12b · the coaches' empty sentences.** v1's "Each one appears when Maya lifts more than before at the same number of
  reps" is untrue under v2, and a lift logged once already lists its PR (T12a). Built: "No records yet. They appear here
  once Maya logs a workout." on the client page and the coach's list; the trainee's "Your best completed lifts will appear
  here." stays. The other way: explain the starting line there. Recommendation: keep.
- **T12b · four exercises on the client page.** Built: the client page's card shows its first four exercises with all
  their lines, so a PR never shows without its heaviest weight; "All records" opens the rest, as before. The other way:
  four lines. Recommendation: keep.
- **T12b · a lift is known by its name in a workout's lists.** The server's records lines are by exercise, but a
  workout's records (`WorkoutPersonalRecordView`, Coach Today's `CoachActivityRecordView`) carry the exercise's name and
  no id, so the finish summary, history, Coach Today and the chat merge the lines of two lifts of one name in one
  workout: a trainee's own exercise named as one of TB Gym's (LIB-008 allows it). Built: by name, with the limit said in
  the code and in TRN-019. The other way, outside this screens-only row: the server adds `exerciseId` to both views and
  the screens key on it. Recommendation: add it with the next server row that touches records; it is rare.
- **T12b · every kind of mark goes under the set on a narrow phone.** The row names "Heaviest weight". Built: where a
  mark sits beside a set (the finish summary, a history row, the past workout's page) it goes on a line of its own under
  the set while the list is narrower than 20rem (a 320 px phone, and every phone at 200% text), whatever its kind, so the
  marks line up; the player already put it under. The other way: only "Heaviest weight" moves. Recommendation: keep.
- **T1a · what "Send the link again" says on a server with email off.** Built: "Email is off on this server, so no
  confirmation link can be sent.", the way "Forgot password" words it on such a server; the sentence with email on
  is the row's ("If that account is still waiting to be confirmed, a new link is on its way. It works for one
  day."). The other way: the same sentence on both, which then promises a link that never comes. Recommendation:
  keep it; production always has email on, and the sentence only shows on a test copy.
- **T1a · a confirmation link still confirms a password somebody else chose, until T2a and T2c.** The row says "Forgot
  password for an unconfirmed account queues the confirmation link", and it does (by the review of 17 November 2026:
  limited to one every two minutes and five a day, under a lock of the account's). Until T2a (trainees) and T2c
  (coaches) move the password to after the email is proven, a stranger who typed someone's email and a password of
  their own on a form gets an account the real owner's tap on any confirmation link (the first, one sent again, or
  recovery's) confirms. T1a adds two more ways to ask for that link; it does not add the hole, which the first link
  already has. Built: as the row says. The other way: recovery of an unconfirmed account sends a reset link that also
  confirms, so the mailbox's owner picks the password; that is T2a's design and needs its confirm-with-password step.
  Recommendation: keep the order GO-LIVE already gives (no sign-up setting filled before T2a and T2b ship), and open
  the coaches' form to the public only after T2c.
- **T1b · words the row did not give.** Built: the new page `/auth/confirmation-link` reads "Send the link again."
  over "Enter the email you signed up with. If its account is still waiting to be confirmed, we email it a new
  confirmation link.", with "Already confirmed? Return to sign in"; the one tap reads "Finishing…" while it works; and
  a person who must first accept a TB Gym document published after they signed up is told "TB Gym's documents changed
  since you signed up. Accept them on the sign-up page to finish." with a link to the sign-up form. The other way:
  other words, or the documents shown on the waiting screen itself. Recommendation: keep; the documents case happens
  only if a trainee document is published while somebody waits.
- **T1b · two sentences T1a had made untrue, rewritten.** `/train` told a person waiting on a full week "Come back
  then to finish it."; it now says "TB Gym lets you in as soon as a place opens, and emails you." (D13). The sign-up
  form's answer for an email that already has an account ended "if that link has stopped working, sign up again in a
  few days"; it now ends "ask for a new one on the sign-in page" (F2). The other way: leave both to T3's words.
  Recommendation: keep.
- **T1b · "Finish signing up" on `/train` still opens the form.** The one tap is on Today, where a person with no
  space lands. A person who is also a coach's client lands on that coach's Today instead, so for them `/train`'s
  button still opens the sign-up form, which asks the name and date of birth again (the server keeps the ones it
  holds only when none are sent). The other way: the one tap on `/train` too. Recommendation: build it with T4,
  which reworks `/train`.
- **T1b · when the waiting screen looks again.** Built: it reads the sign-up when Today opens and again whenever the
  tab comes back into view (the memberships first), so a person TB Gym let in on its hourly tick sees Today on their
  next visit or tab switch, and the email tells them; no timer polls. The other way: also poll every few minutes
  while the screen is open. Recommendation: keep.

## 4. Where each finding went

| Finding | Rows | | Finding | Rows |
| --- | --- | --- | --- | --- |
| F1, F2 | T1a, T1b | | P1 | T14a, T14b |
| F3 | T4, T17 | | P2 | T13a, T13b |
| F4 | T4, T11 | | P3 | T14a, T14b |
| F5 | T4 | | P4, P5, P6 | T16a, T16b |
| F6 | T9a, T9b, T9c | | P7 | T20a, T20b |
| F7 | T9a, T9c, T10a | | P8 | T14a, T14b |
| F8, F9 | T5 | | P9 | T16b |
| F10, F11 | T3 | | P10 | T13a, T13b |
| F12 | T12a, T12b | | P11 | T16a, T16b |
| F13 | T4, T15 | | P12 | T21 |
| F14 | T3 (D6) | | P13 | Later (D17); its second half T14a |
| F15 | T2a, T2b, T2c | | P14 | T18 |
| F16 | T4; the rest is the lawyer's | | P15 | T19 |
| S1, S2 | T15 | | W1, W2, W3 | T22 |
| S3 | T23 | | S4 | T21 |
| S5 | T14, T15, T20, T1a, T23; exporting is left out | | SR1, SR2 | T8 |
| V1, V4, V6, V9 | T6 | | SR3 | T16a, T16b |
| V2, V11, V13 | T1b | | SR4 | T7 |
| V3 | T3 | | SR5 | T6 |
| V5, V7, V12 | T5 | | X1 | T0 and the runner's final check |
| V8 | T10b | | X2 | T8 |
| V10 | T14b | | X3, X8, X9 | T5 |
| V14 | T13b | | X4 | T3 |
| X5 | T6 | | X6 | T23 |
| X7 | T11, T3, T1a | | X10 | T1b |

The second review's corrections: F5 is narrowed in T4; F12 is ADR 0031 as approved, so D10 and a new ADR
change it (T12a); F14's exact reads shape T3's sentence; F15's first hole is a launch gate (T2a); P7's "turn
to pay, not a place" shapes T20a; P14 sits before any money (T18). Its visual scan: the empty player T5, the
Free Training tab T10b, My plan at 320 px T13b, the library tile T6, the closing dialog T2b, Today at 200% T6,
the bottom navigation T24.

Found while this plan was written:

| # | What | Rows |
| --- | --- | --- |
| E1 | The coach's exercise history never asks whether Training is open: a lapsed or blocked client's sets and set notes stay readable. Every space. | T22 |
| E2 | A finished block under a cancelled plan still holds its days, so the next Start is refused until the old last day. | T16a |
| E3 | Sets logged in a program's workout left open under an ended plan appear in no read. | T16a |
| E4 | The trainee's maxes route has no idempotency key: a double tap writes two records. | T16a |
| E5 | The programs page says a finished program "runs until". | T16a |
| E6 | A Max booked during a Pro+ plan holds a place from the booking but starts when that plan ends. | T20a |
| E7 | Staff's "Start a plan" tells a trainee "It starts once your coach has your payment", and its unpaid row delays later bookings. | T14a |
| E8 | A zero-price Max option can be made and never used. | T14a |
| E9 | The staff's ask notices are never dropped once the ask is booked or closed. | T13a |
| E10 | My plan never reads again: a booked ask still offers "I've paid" until a reload. | T13b |
| E11 | A house setting can change while asks are open, with no count shown. | T19 |
| E12 | A logged set edited after a unit switch is captioned in the wrong unit. | T5 |
| E13 | A diagonal scroll swipes to another exercise. | T5 |
| E14 | "Finish workout?" moves no focus and announces nothing. | T5 |
| E15 | "You", "Coach" and "Set n" in the player cannot be translated, and note times are fixed to en-GB. | T3 |
| E16 | The player's × always goes to Today. | T5 |
| E17 | The sweep drops a confirmed, waiting sign-up two days after the form. | T1a |
| E18 | A stranger's unconfirmed account can block a coach's invitation. | T2c |
| E19 | Change password does not count wrong passwords. | T2a |
| E20 | Legal ticks are recorded before the mailbox is proven. | T2a |
| E21 | The confirm page confirms on load, so a link scanner can take a place. | T2b |
| E22 | With the age setting emptied, the profile's age check falls back to 18. | T1a |
| E23 | "Last time" goes blank when the lift's latest workout holds no loaded set. Every space. | T8 |
| E24 | In a coaching space, a workout left open when the plan lapses can never be finished, and it stops the coach from cancelling the program. | T16c (D21) |
| E25 | The last day to start is hidden while maxes are missing, which is a trainee's first state. | T16b |
| E26 | Coach Today and Clients read every trainee with no paging. | T23 |
| E27 | The removal email says "contact your coach directly", and leaving says the space "can invite you back". | T3 |
| E28 | History and the summaries load every earlier set of the lifts shown. | T12a |

## 5. What the others do

The first review's section 9 holds the sources on tiers, prices, onboarding and the published numbers. This
section adds the small behaviours, read on 15 November 2026. Nothing was copied.

**Commercial apps: their help centres and public pages.** They publish no source code.

- **A new set.** Hevy adds an exercise with its earlier sets, weight and reps filled in, and shows "previous"
  beside each set. JEFIT fills every set from last time. Caliber shows "Last: 95 lbs" under a field, filled on
  a tap. Hevy refuses 0 reps. (T5)
- **Units.** Hevy asks at sign-up and keeps one setting with an override for each exercise; its API stores
  kilograms. Fitbod: "Previous workouts remain in their original units". (T4)
- **Mistakes.** Hevy has "Discard Workout", edits every set of a finished workout, and warns that a delete
  "will also affect statistics". Strong has "Cancel Workout" and "Edit Workout". Caliber added a delete
  confirmation on 3 Nov 2026. Ladder cannot delete a workout. (T9)
- **A past workout.** Hevy and Strong open one to full detail, with repeat, save as a routine, edit and
  delete on its menu. (T9c, T10)
- **Routines.** Hevy needs a title, and at the finish asks "Update Routine / Keep Original Routine" only when
  exercises or sets changed; Strong asks the same. When a paid plan ends, Hevy keeps every routine usable and
  stops only new ones. Its refusal reads "Free accounts can have up to 4 routines". (T10)
- **Own exercises.** Hevy: name, equipment, muscles, type, and the type cannot change later. Fitbod: "private
  and tied only to your account". Boostcamp gives three free. (T11)
- **Records.** Hevy counts Heaviest Weight, Best 1RM, Best Set Volume and Best Session Volume for weighted
  lifts and most reps for bodyweight ones, shows a banner when the set is ticked, keeps bests at each rep
  count as a quiet table, and gives no record on a first-ever log. Ladder: "max weight or highest 1RM
  estimate". Strong and Boostcamp stop their estimate at 12 reps; Hevy's own table runs to 30 reps and more,
  at 50%, which is what Epley gives at 30. (T12)
- **Programs.** Ladder ticks the day a workout was completed. Boostcamp: a saved program "keeps the version
  you started". Everfit: programs "that clients can start, stop, pause on their own". (T8, T16)
- **Instructions.** Hevy and Strong: a tap on the exercise's name inside the live workout. (T7)
- **Notes.** Private by default everywhere. (T3)
- **Coming back.** Hevy and Boostcamp count weeks with a workout; Boostcamp sends a weekly report; Fitbod
  emails weekly only after a workout. (Left out, later.)

Pages: Hevy `help.hevyapp.com` (articles 34896293707927 sets, 34953292892823 units, 35119576252951 deleting,
38387296276375 updating a routine, 38279350428695 after Pro ends, 38279531346455 records, 36954464726167 the
one-rep-max table) and `api.hevyapp.com/docs`; Strong `help.strongapp.io` (articles 249, 177, 216, 133);
JEFIT `jefit.com/support/faq`; Boostcamp `boostcamp.app/features/personal-records`; Fitbod
`help.fitbod.me` (articles 23560953306263, 28062570249623); Caliber's guides on `caliberstrong.freshdesk.com`;
Ladder `joinladder.com/help-center`; Everfit `everfit.io/on-demand`.

**Open-source trackers: their code, read at these commits.** wger `be0b52c` and its app `b7b7f25` (AGPL-3.0),
Liftosaur `1a49688` (AGPL-3.0), LiftLog `ab30efc` (AGPL-3.0), openGym `2d70e026` (AGPL-3.0), workout-cool
`d52f9f6` (MIT), Flex `0f404e4` (MIT).

- **A new set** copies the last set of this exercise in this workout, then last time's, then nothing
  (Liftosaur `models/set.ts:107-147`; openGym `views/Workout.jsx:1609-1632`). (T5)
- **Two checks, no more.** wger refuses a set with neither reps nor weight (`manager/models/log.py:255-264`).
  openGym asks "Is that right?" above twice the exercise's best (`lib/typo-check.js:45-55`). (T5)
- **Weights are stored as typed, with their unit**, and a unit switch never rewrites history (Liftosaur
  `models/weight.ts:435-455`; LiftLog `db/schema.ts:129-134`). TB Gym already does this.
- **The day of a workout** is the owner's local day of its start, so one that crosses midnight stays put
  (wger `manager/models/session.py:131-153`). (T8)
- **Records.** LiftLog and openGym keep heaviest weight and best estimated one-rep max apart and give nothing
  on a first session (`store/stats/personal-records.ts:89-148`; `lib/set-records.js:103-159`). openGym's live
  badge and its summary disagree because they are two functions: T12a uses one.
- **The screen lock** is asked for again on every return to the page (openGym `lib/wakelock.js:16-64`). (T5)
- **None of them keeps a removed workout or an old value.** All hard-delete. T9 keeps both.
- **None suggests a training max from the log.** Liftosaur's is typed, at 0.9 of the one-rep max. (T16)

**Paying by hand, limited places and safe sign-up: published pages.**

- **Paying by hand.** WooCommerce's bank transfer shows the account and "Please use your Order ID as the
  payment reference", holds the order "On hold" with no time limit, and emails at each step. Shopify marks
  such an order unpaid, sends up to five reminders, and emails when staff mark it paid. Stripe gives each
  payer a reference and matches on it, then on the amount. A wallet service that takes Whish deposits asks
  for the receipt's picture, the amount, the name and the phone, requires that the name "exactly match the
  name registered", and allows "No third-party transfers". Sellers warn that "Screenshots can be faked", and
  a Whish merchant's review says "a client sent me a fake receipt". (T13, T14, T19: staff book only on what
  the account shows, every step is told, and the name and number sent from are asked.)
- **Whish's own pages.** "Your Whish Account is for personal use only", and a payment link's payments "must
  be for personal, non-commercial purposes"; the link is paid by card. A transfer is cancelled only with
  "confirmation from the receiver". Businesses get a Collection service and Whish Pay, a checkout for
  websites. No page says whether a sender's receipt shows an id, or whether a note can go with a transfer.
  (Section 3, the owner's steps.)
- **Limited places.** Future says a full coach is "fully booked" and offers "her private waitlist" or
  "another top coach" in the same breath. RP's application "takes about three minutes", then a call. A solo
  coach's form says "This form does not guarantee you a spot." Where places are released, the offer is in
  writing and has one deadline, 72 hours at MAGFest and 24 at Texas State, and then goes to the next person.
  (T20)
- **Safe sign-up.** The study of pre-hijacking (Sudhodanan and Paverd, 2022) found 35 of 75 services open to
  it; the cause is "failure to verify ownership of the claimed identifier". OWASP: answer a sign-up the same
  way for a new and a known email; "Preserve the original email address as entered"; "Avoid
  provider-specific transformations (e.g., Gmail dot removal) unless fully controlled". NIST SP 800-63B-4:
  no composition rules, a check against known common passwords, and 15 characters for a password used alone.
  (T2a)
- **Coming back without a native app.** On an iPhone, web push works only for a web app added to the Home
  Screen, and it needs a service worker. Bulk email needs SPF, DKIM, DMARC and one-click unsubscribe. (Left
  out, later.)

Pages: `woocommerce.com/document/bacs`, `help.shopify.com/en/manual/payments/manual-payments`,
`docs.stripe.com/payments/bank-transfers`,
`blog.kazawallet.com/how-to-deposit-lebanese-pounds-via-whish-money`, `whish.money/terms-conditions`,
`whish.money/add-transfer`, `whish.money/corporate-solutions`, `rpstrength.com/pages/coaching-application`,
`super.magfest.org/badge-waitlist`, `usenix.org/conference/usenixsecurity22/presentation/sudhodanan`,
`microsoft.com/en-us/msrc/blog/2022/05/pre-hijacking-attacks`, OWASP's Authentication, Forgot Password and
Email Validation cheat sheets, `pages.nist.gov/800-63-4/sp800-63b.html`,
`support.google.com/mail/answer/7436150`, `proton.me/support/creating-aliases`, Fastmail's plus-addressing
help page, `webkit.org/blog/13878`.

## Appendix A · The words a trainee reads

Built by T3. "Trainee" is someone on Free or Pro+; a Max trainee keeps today's words unless the last column
says otherwise. Where a row says "for everyone", the sentence changes for coaches' clients too, because it is
true for all.

| Where | Today | A trainee reads | On Max |
| --- | --- | --- | --- |
| `features/notifications/notifications.html:75` | "When your coach sets up a program, shares a week or leaves a note on a workout, it shows here." | "News about your plan and your account shows here." | as today |
| `features/account/client-account.html:103`; `features/notifications/notification-preferences.html:56` | "Emails from your coach and quiet hours"; "Email me about my coaching plan" | For everyone: "Emails about your plan and quiet hours"; "Email me about my plan" | the same |
| `features/account/client-account.html:191` | "Your coaches" | For everyone: "Where you train" | the same |
| `features/profile/client-profile.html:18, 22, 50` | "A few short questions so your coach can plan for you. …"; "What your coach knows about you. …"; "Your coach has your answers and can plan around them. …" | "A few short questions about you and your training. Your answers are saved as you go."; "Your details and answers. Change anything with Edit."; "Your answers are saved. You can change them any time from Me." | as today |
| `features/intake/intake.models.ts:260, 262, 264`; `intake-fields.ts:312` | "So your coach knows who they are working with."; "What do you want out of coaching? Your coach builds your plan around it."; "So your plan fits the way you live and eat. …"; "So your coach can reach you." | "So TB Gym knows who you are."; "What do you want out of training?"; "All of this is optional."; "So TB Gym can reach you about your plan." | as today |
| `features/progress/photo-sheets.ts:230, 395, 494`; `entry-sheets.ts:412`; `progress-entries.html:337` | "Your coach can see these photos. …"; "… your coach cannot see it."; "It leaves your coach's view. …"; "Photo removed. Your coach can no longer see it."; "Your coach cannot see these. …" | "TB Gym's coach can see these photos. …"; "… TB Gym's coach cannot see it."; "It leaves TB Gym's coach's view. …"; "Photo removed. TB Gym's coach can no longer see it."; "TB Gym's coach cannot see these. …" | as today |
| `features/progress/progress-entries.models.ts:55` | "Added by your coach" | "Added by TB Gym" | as today |
| `features/progress/progress-dashboard.ts:253` | "This is not part of the current plan." | "Meal plans come with Max." | not shown |
| `features/training/training-read.models.ts:86-104`; `features/dashboard/today.models.ts:405-419` | "Your coach has paused your access."; "Your coaching plan has ended. Contact your coach."; "Training is not available. Contact your coach." | "TB Gym has paused your access."; "Training is closed for now. Check back soon."; "Training isn't available right now." | as a trainee |
| `features/training/training-program.html:3, 309`; `training-program.ts:273` | "Your program"; "Train on your own"; "… it counts as done late." | "Your workouts" (T10b); as today; as today | "No program yet" / "Your coach will put your program here. Until then, start a workout of your own."; and ", and your coach sees that" |
| `features/training/today-training.html:581, 737, 745`; `today-training.ts:243, 1322, 378, 1211` | "Note for your coach"; "Send note"; "Coach"; "Your note to your coach isn't sent. …"; "Your coach set these loads in …"; "The one your coach prescribed" | "Note (optional)"; "Save note"; "TB Gym"; "Your workout note isn't saved. …"; "This program's loads are in …"; "The one the program lists" | as today |
| `features/share-cards/share-card.models.ts:213`; `share-sheet.html:29` | "{name} · coached by {space}"; "Only you can share this, and your coach never posts for you." | "{name} · trains with TB Gym"; "Only you can share this. TB Gym never posts for you." | "{name} · coached by TB Gym"; as today |
| `features/training/exercise-pool.html:3, 13, 15, 23, 107`; `pool-exercise.html:26, 28, 47`; `pool-picker.html:50`; `features/dashboard/client-today.html:436`; `today-training.html:118, 238`; `training-program.html:311` | "TB Gym's pool"; "The pool isn't open here"; "TB Gym's exercise pool is for people training with TB Gym's own space."; "The pool is closed for now"; "No exercises are in the pool yet. …"; "This exercise isn't in the pool"; "… from TB Gym's pool …" | "TB Gym's exercises"; "The exercise library isn't open here"; "TB Gym's exercise library is for people who train with TB Gym."; "The exercise library is closed for now"; "No exercises yet. TB Gym adds them, so check back soon."; "This exercise isn't in the library"; "… from TB Gym's exercise library …" | the same |
| `features/training/house-programs.html:222`; `house-programs.models.ts:323-324, 443`; `Application/TrainingApplicationService.HousePrograms.cs:414, 545-546` | "Last day to start it under this pass: …"; "… your pass ends on …. Start it under your next pass."; "Your Pro+ pass isn't running now …" | "plan" throughout (T16b rewrites the first): "… your Pro+ plan ends on …. Start it on your next plan."; "Your Pro+ plan isn't running now …" | the same |
| `features/training/house-programs.html:75` | "You're on Max, so your coach picks your program and puts it on Training." | not shown | While waiting for a coach: "You're on Max. TB Gym will give you a new coach, who picks your program." |
| `features/account/leave-workspace.html:6-7, 29-31` | "Stop being a client of {space}. Your TB Gym account and your other coaches aren't affected."; "… can invite you back later as a new client." | "Stop training with TB Gym. Your account and any coach you have aren't affected."; "… You can sign up again later, as a new person." | the same |
| `features/train/train.models.ts:250-254` | "You are already part of this coaching space." and two more "this coaching space" refusals | "You're already training with TB Gym."; "You were on TB Gym's team, so you can't sign up to train with it. Talk to its owner."; "TB Gym ended your place or blocked your access, so you can't sign up again by yourself. Ask TB Gym to invite you back." | not shown |
| `Modules/Notifications/NotificationTemplates.cs:232, 195, 176, 113` | "Another member of your coaching space's team can now see your training and progress. …"; "Your coach left a note on {workout}"; "Your coach set up a new program"; "It starts once your coach has your payment." | "Someone else on TB Gym's team can now see your training and progress. …"; "TB Gym left a note on {workout}"; "TB Gym set up a new program"; "It starts once TB Gym has your payment." | as today |
| `Modules/Tenancy/WorkspaceNoticeMailContracts.cs:94-99` (email) | "… If you think this is a mistake, contact your coach directly." | For everyone: "… contact the people who run it." | the same |

Not in the table, because they are true for their reader: Max's check-in, nutrition and chat lines; My plan's
trainee branch, which already says "TB Gym"; the confirmation email. The sign-in page and the no-space screen
are T4's and T1b's.
