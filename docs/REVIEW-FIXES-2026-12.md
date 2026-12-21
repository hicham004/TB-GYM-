# Fixes from Toufic's second review, December 2026

Toufic, the trainer partner, tested the demo (Atlas Performance) around 17 December 2026 and wrote 21 points with
screenshots. The owner added notes, and each point was answered against the code on 20 December 2026. The owner's
word that day: take the recommended answer on decisions A to D, leave the new look (decision E) for later, write far
fewer tests on the small fixes, and run the plan on Opus 5.5 at max effort. This file is the build plan: section 0
lists the rows in order with their status, section 1 says how a row is built, section 2 says what each row builds,
section 3 holds what waits for the owner, and section 4 what is left for later. Each row is written to stand on its
own: a chat needs nothing from the review itself.

## 0. Build status

One row is one chat, in this order. A chat builds the first row that is Open, as section 2 describes it, under the
rules of section 1. The third column is the owner's word: an item it leaves out is not built. A status reads Open,
Done · date · commit, Built, not committed (with what failed), or Waits (the owner opens it).

| Step | What | The owner's decisions and what is left out | Status |
| --- | --- | --- | --- |
| F1 | Check-in forms (web) | Points 2, 4 and 5: "Count by" with the client's numbers shown live and an example in the hint box; an "In use" heading; "Use this version again" and the In use and Replaced labels. No server change. | Done · 2026-12-21 · c9225038; no lines added to Waiting for the owner |
| F2 | The weight chart and measurements (web) | Points 12, 14 and 21: a day is read by hovering and kept by a click or a tap, today's weight staying on the right; the chart starts at the first weigh-in; a measurement shows its day and its unit. | Done · 2026-12-21 · 28094bf4; no lines added to Waiting for the owner |
| F3 | Sheets in the middle on a laptop, and two wordings (web) | Points 3, 18 and 10: the kit's sheet opens in the middle of a wide window and from the bottom on a phone; "Edit details"; one more sentence on training maxes. Left out: a side drawer for long sheets, an estimated 1RM that needs a new read. | Done · 2026-12-21 · aaf636d5; no lines added to Waiting for the owner |
| F4 | New message, the paid question, after a sale (web) | Points 8, 19 and 20, decision D: a New message button; Record a session asks whether an unpaid pack is paid, and "Not yet" refuses; after a plan is started, links to assign a program and a meal plan. Left out: a session on an unpaid pack as money owed; a plan that carries a program. | Done · 2026-12-21 · e75dfa8c; no lines added to Waiting for the owner |
| F5 | A coach leaves | Point 1: the menu and the confirm box say what happens to the coach's clients; a "Give them all to me" tick, unticked by default, gives them to the owner in the same step. | Done · 2026-12-21 · 067ea321; no lines added to Waiting for the owner |
| F6 | A client's own body entries | Point 15, decision B: coaches keep adding weigh-ins, measurements and photos; only the client changes or removes what the client entered. | Done · 2026-12-21 · c1da27bb; no lines added to Waiting for the owner |
| F7 | How hard each set felt | Point 13: a switch per client program puts the effort boxes on every set; the coach reads as planned, easier or harder on a finished workout. Off by default. The house's programs are not touched. | Done · 2026-12-21 · ad942cc4; no lines added to Waiting for the owner |
| F8 | A reply that names its check-in | Point 7: a reply written on the review page says in the chat which check-in it answers, for the client and the coach, and opens it. | Done · 2026-12-21 · 6c6694cc; no lines added to Waiting for the owner |
| F9 | Check-in review: dates and the good end | Point 6: the day instead of "This time"; each scale question says which end is good; the review colours the bar toward the good end and says Better or Worse in words. The client's screens show no colour. | Done · 2026-12-21 · 695428d2; 1 line added to Waiting for the owner |
| F10 | A former client's record | Point 17, decision A (changes C8 of 14 Oct 2026 for former clients only): the owner reads a former client's whole record, read-only, whoever coached them; a returning client's record and the old one link to each other for the owner. Chats stay private. | Done · 2026-12-21 · ca114bd0; 1 line added to Waiting for the owner |
| F11a | Free time · the server | Split from F11 by its chat (2026-12-21): the rule, the command, the reads and the notices. Point 16, decision C, a new money rule with its ADR: one step gives a client 1 to 28 free days after a coaching plan, as a free plan the app makes. Nothing is charged, credited or counted as a sale. Never on a session pack or one of the house's plans. | Done · 2026-12-21 · 70445496; 3 lines added to Waiting for the owner |
| F11b | Free time · the screens | Split from F11 by its chat (2026-12-21): Service & access's Give free time and its sheet, the card's words, Renew by the paid plan's option, My plan's words and the notice's link. Point 16, decision C, as F11a. | Done · 2026-12-21 · c15e288e; no lines added to Waiting for the owner |

## 1. How a row is built

**Where.** `.\scripts\start-plan-runner.ps1 -Plan review -Now` runs the Open rows one fresh chat at a time on Opus
5.5 at max effort (the owner, 2026-12-20; both are the scripts' defaults). The chat commits its row once its checks
pass and records the commit in the row's status in a second small commit; the runner pushes. When the rows are built
the runner itself runs the full backend suite and Vitest once and starts one chat to fix what fails.

**Alone, and reading little.** A chat uses no Workflow tool and starts no subagents. It reads sections 0 and 1, its
own row in section 2, AGENTS.md, the rules and ADRs its row names and the files its row names. It does not read the
other rows, the review or the other plans.

**Tests** (the owner, 2026-12-20: far fewer on small fixes; for a row this replaces AGENTS.md's "add Vitest
coverage" and its full backend suite):

- A web row (F1 to F4) writes no new test and no new spec file. It changes an existing test only where its change
  makes that test fail, so the test says the new behaviour. The one exception is F4's paid question, which decides
  whether money is recorded: one Vitest case.
- A server row (F5 to F11) writes the tests its section names and no others: who may and who may not (another coach,
  another workspace, a released client), the rule itself, money where the row touches it, and a database constraint
  it adds. One case each, no case per wording, no matrix. Its screens get no new Vitest unless the row says so.
- Never the whole backend suite or the whole of Vitest in a row. Once at the end: a row that changed server code
  builds the backend, runs the domain and architecture test projects whole (seconds) and the integration test classes
  it added or changed plus every class that calls an endpoint, service or table its diff changed, inside
  Start/Stop-TbGymTestPostgres with a container name of its own. A row that changed web code runs `format:check`,
  `lint`, the production build, the Vitest spec files of the code it changed, and the mocked Playwright spec files
  that mention a word or selector it changed (search `src/web/e2e` for them). A failure an earlier row left is fixed
  first, in its own commit.
- Always `git diff --check`.

**One live pass a row.** Against a fresh demo in a throwaway database of the chat's own, never the owner's API
(5134), web (4200) or the `tbgym` and `tbgym_demo` databases. Each changed thing is looked at once at 1440 × 900 and
390 × 844 in light, and in dark only where the row adds or changes a colour; a row names more sizes where it needs
them. One or two stills an item in `artifacts/review-plan/<row>/`, each looked at once. No sweep of other screens.

**No mockups.** The owner judges in the app once the rows are built, as for the plans before this one.

**Choices the row leaves open.** A technical question is the chat's. A word or a layout the row does not give is
written the way the screen beside it is written, and gets no line anywhere. A choice that changes what a coach or a
client can do or see is built the way closest to the row and listed in section 3 (the row, the question, what was
built, the other way, a recommendation). A new money rule, legal wording or work outside the row is left out and
listed there. No chat stops the run for a decision.

**Rules every row keeps.** A rule that changes is updated in a few lines of DOMAIN-RULES and of the ADR the row
names; only F11 writes a new ADR. A contract change regenerates the web's API client with `npm run api:generate`,
never by hand. The first download is 484.83 kB against a 520 kB error budget (510 kB warning): a row that changes web
code measures it before and after and names both numbers. A row too big for one chat is split (F9 into F9a and F9b),
the first part built and the rest left Open. A chat writes a memory note only for a trap the next rows will meet. The
report is short: what changed for coaches and clients, the tests run and their result, what was not done or not
verified, where the stills are.

## 2. What each row builds

### F1 · Check-in forms (web)

Files: `src/web/src/app/features/checkins/` (`checkin-form.html`, `checkin-form.ts`, `checkin-forms.html`,
`checkin-form-sheets.ts`, `checkin-forms.models.ts`).

- **Count by (point 2).** Toufic asked what "In steps of" means. The box becomes "Count by", and the web's own
  sentences about it follow ("Counting from 1 by 4 never lands on 10."). Under the three scale boxes a line shows what
  the client will pick from, as they are typed: "Your client picks from: 0 · 2 · 4 · 6 · 8 · 10", the first twelve
  numbers and then "… 100" when there are more, and nothing while a box is refused. The server's sentences stay.
- **The hint (point 2).** The hint box shows an example as its placeholder, for a scale "For example: 0 = exhausted,
  10 = full of energy", and one that fits for the other kinds of question. Its help says "Shown under the question."
- **In use (point 4).** On Check-ins, Forms, the forms in use get the heading "In use (n)", written like the
  "Archived (n)" label but always open.
- **Use this version again (point 5).** In the Versions sheet the version clients are sent now reads "In use" and
  every older published one "Replaced" (both read "Published" today). A Replaced version has "Use this version
  again": it starts the next version from that one's questions through the call the editor's Change questions
  already makes (`POST /api/checkins/forms/{formId}/versions`, with that version as `sourceVersionId`; the server
  takes any published version of the form), closes the sheet and opens the new draft with one line above the
  questions, "Copied from version 1. Publish to start sending it." Nothing old changes (CHK-002). While a draft is
  open the server answers 409 `CheckInDraftAlreadyOpen`: the button is off with the reason beside it. An archived
  form has no button.

Live: write a scale question, see the numbers line; use version 1 again on the demo's form and publish it.

### F2 · The weight chart and measurements (web)

Files: `src/web/src/app/ui/trend-chart.ts` (and its spec, whose press-and-hold cases change) and
`src/web/src/app/features/progress/progress-dashboard.html`; `progress-moment.ts` draws the chart too.

- **Reading a day (point 12).** Today the chart reads a day only while it is pressed and jumps back on release, which
  feels broken with a mouse. New: with a mouse, moving over the plot reads the nearest day and a click keeps it; a
  click on the kept day, a click outside the plot or Escape lets it go. With a finger, a tap keeps the nearest day, a
  sideways drag still moves it and the day stays kept on release, and an up or down move still scrolls the page. The
  arrow keys work as today and keep the day. The day read shows in a small label beside its dot ("Tue 9 Dec ·
  71.4 kg"), held inside the plot at both edges and never over the dot. The reading on the right stays the latest
  weigh-in and its change at all times. The slider's spoken value still says the day read. Reduced motion, forced
  colours, right-to-left and 200% text keep working.
- **The first weeks (point 21).** When the range opens before the first weigh-in it shows, the plot starts at that
  weigh-in, so a client who began seven weeks ago has no empty half. The range's name ("12 weeks") and every number
  stay as they are.
- **Measurements (point 14).** Each row reads the value with its unit and the day it was measured, "80.9 cm ·
  12 Dec" (`latestDate` is already in the read), and the change carries its unit: "−3.1 cm since 31 Oct". Percent
  reads "%", inches "in".

Live: the client's Progress and the coach's view of the same client, with a mouse at 1440 and by touch at 390.

### F3 · Sheets in the middle on a laptop, and two wordings (web)

- **Sheets (point 3).** `src/web/src/app/ui/sheet.ts` opens every sheet from the bottom edge at every width
  (`global().centerHorizontally().bottom('0')`); `modal-surface.ts` holds its looks. That is right on a phone and
  wrong on a laptop, where the sheet sits glued to the taskbar, in about 26 places. From 48 rem wide a sheet opens in
  the middle of the window, clear of every edge by 1 rem, all four corners rounded, entering as the kit's dialog does
  and not by sliding up; its width stays 40 rem and its height stays capped as today. Under 48 rem nothing changes. A
  sheet that is open while the window crosses that width follows it. The bottom safe-area padding belongs to the
  bottom form only. The footer, the print mode, and the selects, date pickers and menus that open inside a sheet keep
  working. The line "Sheets on a wide screen" under Follow-ups in section 0 of `docs/UI-REDESIGN-PLAN.md` is updated
  in two lines; its side drawer stays for later. `sheet.spec.ts` pins the bottom edge: that case now says both forms.
  Live at 1440 × 900, 1093 × 489, 768 × 1024 and 390 × 844: a check-in form's Name and description and Versions,
  Saved replies, Assign program (the longest), Record a session, and the client's Log weight (still from the bottom at
  390).
- **Edit details (point 18).** In the client page's Actions (`features/clients/client-workspace.ts`), "Edit intake"
  becomes "Edit details" and "View intake" becomes "View details"; the page they open says the same in its title and
  heading. Addresses and code names stay, and the client's own screens are not touched.
- **Training maxes (point 10).** Toufic read the numbers as 1RMs. They are training maxes on purpose (ADR 0036), so
  the name stays and the panel says so (`features/clients/program-maxes.ts`): "What {program} works its % sets out
  from. Type a true 1RM or a lighter training max, often about 90% of it." Assign program's paragraph on its maxes
  gains the second sentence. No new read: where the panel already tells a max's estimate, it stays as it is.

### F4 · New message, the paid question, after a sale (web)

- **New message (point 8).** Messages lists only the chats that exist, so a coach with ten clients may see four. On
  the staff's Messages (`features/messaging/messages.html`) a "New message" button sits beside Saved replies, and the
  empty state's action becomes New message. It opens a sheet listing the clients the caller coaches, by name, with a
  search box above eight; choosing one opens their chat through `ConversationStarter.open(clientId)`, which starts it
  when there is none. A refusal (messaging is not in their plan, their access is closed) is said in the sheet, which
  stays open. The owner's list holds the owner's own clients, since a thread is live only between a client and their
  coach (CLI-013). The client's Messages has no button. No new endpoint: the lightest read that already lists them.
- **The paid question (point 19, decision D).** Record a session on a pack that still waits for its money records
  the whole payment with the session and says so in one line that is easy to miss (`features/clients/session-sheet.ts`,
  `sessionTarget()` in `client-service.models.ts`). The sheet now asks, above Save, "Has {first name} paid the
  {price} for {pack}?", with nothing chosen at first. "Yes, it's paid" shows How it was paid and "Saving records the
  session and the {price}, received on the day of the session." "Not yet" refuses the save with "A session can't go
  on a pack that isn't paid. Record the payment when it arrives, then the session." and sends nothing. With neither
  chosen the save says "Choose whether it's paid." The server does not change (SES-002 to SES-005).
  One Vitest case in the sheet's spec: Not yet sends nothing, Yes sends the session with its receipt.
- **After a sale (point 20).** A plan carries no program or diet, on purpose: each client gets their own copy. So
  when Start a plan succeeds for a coaching plan (not a renewal, not a pack) on Service & access, the page says
  "{Plan} started for {first name}. Next:" with "Assign a program" when the plan includes training and "Build a
  meal plan" when it includes nutrition, each opening the place that exists today (Assign program, or the Training
  tab when it cannot be opened by a link; the Nutrition tab). It stays until dismissed or the page is left. A plan
  waiting for payment shows it too; what cannot be done yet refuses in its own words.

### F5 · A coach leaves

Rules: CLI-012, CLI-014, ADR 0026. Server: `TeamApplicationService.DepartAsync`, `RemoveCoachRequest`,
`POST /api/team/members/{coachUserId}/remove`. Web: `features/team/` (`team.models.ts`, `team.html`).

- **Words.** The menu's hint "Their clients wait for a coach" becomes "Their clients keep training; you give them a
  new coach". The confirm box says, with the member's own count: "Omar's 3 clients keep their plan, program and meal
  plan and keep training. Until you give each one a new coach (you can take them yourself), nobody reviews their
  check-ins or answers their messages, and nobody sees their training." With no client it says so in one line.
- **Give them all to me.** A tick in that box, unticked by default: C8 stands, the owner never gets a client
  automatically, only by their own choice. Ticked (`TakeClients` on the request; a resignation never has it), the
  same transaction gives each of the coach's clients to the owner in place of leaving them waiting: one coach-history
  entry each naming the owner (a new reason value if the history's check needs one), the client told once in-app that
  they have a new coach, as any reassignment tells them, and no "will give you a new coach" notice or email. The
  coach's pending client invitations name the owner. A self-directed trainee follows CLI-026 as a reassignment does.
  The result counts who went to the owner, and the toast says "Omar was removed. Their 3 clients are yours now."
- CLI-014 gains the sentence and ADR 0026 two lines.

Tests: the ticked removal (clients and invitations are the owner's, one history entry each, the reassignment's
notice and no departure notice or email). The existing tests cover who may remove and the unticked removal.

### F6 · A client's own body entries

Decision B (the owner, 2026-12-20). Rule: a coach adds a client's weigh-ins, measurements and photos as today,
since a coach weighs and measures in the gym and clients send a number by WhatsApp. A coach changes or removes only
what a coach entered. An entry whose current value the client entered is the client's alone to change.

- **Server** (`Modules/Progress`, `ProgressEndpoints.cs` and `ProgressApplicationService`): the coach routes
  `PUT /bodyweight/{id}`, `POST /bodyweight/{id}/replace-date`, `PUT /measurements/{id}` and
  `POST /photos/{id}/remove` answer 403 `client_entered` ("{Name} entered this. Only they can change it.") when the
  entry's source is the client (`BodyweightSource`, `BodyMeasurementSource`, `ProgressPhotoSource`). An entry a
  coach entered stays the coach's to correct. The client's own routes do not change: a client may correct an entry
  their coach added, and it is then theirs. The start's correction (`PUT /start`, critique B6) stays. No migration is
  expected: the source is already kept.
- **Web** (the coach's Progress on the client page): an entry the client entered has no Edit, Change date or Remove
  and reads "Entered by Sara · only she can change it" where "Added by Sara" stands; a stale page shows the
  refusal's sentence.
- The PRG rule on corrections gains the sentence and ADR 0009 one line.

Tests: one case a route, a coach on a client-entered entry is refused and nothing changes; existing tests in which a
coach corrects a client's entry are rewritten to the new rule.

### F7 · How hard each set felt

Toufic's idea: beside each set the client says how hard it felt, the coach switches it on for a program, then
compares with the plan. Most of it exists: a client can log RPE or reps left on every set (STR-003, STR-004), but
the boxes hide under "More options" on each set, so nobody finds them.

- **The switch.** "Ask how hard each set felt", one more yes or no on a client's program (`TrainingMesocycle`), off
  by default, set on Assign program and changed later from the program's menu exactly as "The client sees it" is
  (`RevealAllWeeks`, `UpdateMesocycleVisibilityRequest`): a column, a migration, the views that carry the one carry
  the other, and the client's workout read says it. The house's programs and a trainee's own workouts are not
  touched.
- **The client** (`features/training/today-training.html`): with the switch on, the effort boxes that live under
  More options sit on the set's own row, seen without opening anything and optional as today; More options keeps the
  note. With it off the screen is exactly as today.
- **The coach.** On a finished workout's sets (`past-workout.models.ts`, `standing-words.ts`), a set with a planned
  effort and a logged one says "As planned", "Easier than planned" or "Harder than planned" beside the logged number,
  by the difference the standing already uses for harder than planned. Words, never colour alone.
- One line in the TRN rule that names what a program shows the client.

Tests: the setting's write as the visibility write is tested (the client's coach may; another coach's client 404; a
released client 409; a stale version 409). Existing specs that open More options to type an effort are updated.

### F8 · A reply that names its check-in

A reply written on the review page lands in the chat as plain text, so the client cannot tell it answers their
check-in (`client-checkin-review.ts` sends it through `sendConversationMessage`).

- **Server** (`Modules/Messaging`): a message may carry what it answers: a kind (only `CheckIn` for now), the
  check-in assignment's id and that check-in's due day, kept on the message so Messaging reads nothing of CheckIns
  later. `SendMessageRequest` takes it as optional. Only staff may send one, and the server checks through a narrow
  port of Messaging's own, implemented in Infrastructure, that the check-in is this conversation's client's in this
  workspace and that the caller coaches them; anything else answers as a message to a missing conversation does. The
  idempotency fingerprint binds it. `MessageView` and the realtime event carry it; an edit keeps it; a deleted or
  moderated message shows none. A migration adds the three columns with a check that they come together.
  Notification payloads do not change.
- **Web.** The review page's reply sends it. In the chat, above such a message, the client reads "Reply to your
  check-in · Sat 12 Dec", a link to that check-in as they read it, and the coach "Reply to Sara's check-in · Sat
  12 Dec", a link to its review. A check-in the reader can no longer open lands on that page's own not-found words.
- One line each in the MSG and CHK rules.

Tests: a reference to this client's check-in is stored and read back by both sides; another client's check-in,
another workspace's, and a client sending one are refused with nothing stored; the same key with another reference
conflicts.

### F9 · Check-in review: dates and the good end

Toufic asked for the date and for colour: green when better, red when worse. The app does not know which end of a
scale is good: stress from 7 to 6 is better, and "high is green" would paint a stress of 9 green.

- **Dates.** On the review page (`features/clients/client-checkin-review.html`) "This time" becomes the day the
  check-in was sent ("Sat 12 Dec"), and the earlier column is named by its day too.
- **The good end.** A scale question says which end is good: Higher, Lower or Neither, Neither by default and for
  every question that exists. It is kept on `CheckInQuestion` (a column with a check: only a numeric scale may have
  one), carried by `CheckInQuestionRequest` and `CheckInQuestionView`, copied when a draft is started from a version,
  and frozen with a published version like the rest of a question (CHK-001, CHK-002). The form editor asks "Which end
  is good?" in the scale's group, with the help "Colours a change on your review: green for better, red for worse.
  Your clients never see it." The weekly starter form comes with its answers (energy, sleep and mood higher; stress,
  soreness and hunger lower; Neither where it is not clear), and so does the demo's form in the demo generator, so
  the demo's reviews show it.
- **The review.** A scale answer already draws a bar filled to the answer, in one plain colour (`.meter` in the
  page's answer cell). With a good end the fill takes the kit's tones by how near that end it is: danger at the bad
  end, warm in the middle, success at the good end. Neither keeps the plain fill. A changed scale answer with a good
  end reads "Better" or "Worse" where "Changed" stands, with an arrow for the way the number moved; every other
  answer keeps "Changed". The word carries the meaning, never the colour alone, and both pass contrast in light and
  dark. The earlier answer's bar uses the same question's good end. The client's own screens show no colour.
- The CHK rule on a question's parts gains the line.

Tests: domain, a good end only on a numeric scale and carried when a draft is derived; integration, saved, published
and read back, and refused on another kind of question; the demo's pinned test follows. This row may be split: F9a
the dates and the server, F9b the editor and the review.

### F10 · A former client's record

Decision A (the owner, 2026-12-20), which changes C8 of 14 October 2026 for former clients only. Today the owner
keeps a former client's plan and payments but reads their training, check-ins and progress only when the owner was
their coach, so another coach's former client is read by nobody, while the page says "kept read-only".

- **The rule.** The owner reads a former client's whole record, read-only, whoever coached them when it ended. Chats
  stay private to their participants. The coach the client left still loses the record. Current clients do not
  change: the owner reads only the business side of another coach's client, and nobody reads the private side of a
  client waiting for a coach. The house, TB Gym's own coaching space, does not change either: a former trainee's
  private side stays as it is today (CLI-026, ADR 0044), since what a trainee said yes to names TB Gym's coach.
- **Server.** `CoachClientScope.MayCoachAsync` opens a released profile's private side to its keeper with or
  without a `Released` or `ClientLeft` history entry; every write still answers 409 `client_released`, the private
  ones that answered 404 included. Every private read that lists "current clients only" or carries its own
  former-client condition is checked (training, nutrition, check-ins, progress, intake): each opens for the owner
  and stays 404 for every Coach. Messaging is not opened.
- **Coming back.** The coach's client read gains the person's earlier records in this workspace (first day, end
  day, newest first; the profile ids for the Owner alone), and a former client's read the current profile's id when
  the person is a client again (Owner alone).
- **Web.** On a former client's page the owner's "closed" reason goes and Training, Nutrition, Check-ins and
  Progress open read-only with no action. On a returning client's page the owner reads "Sara was a client before:
  12 Sep 2025 to 3 Dec 2026. Open that record", and a coach "Sara was a client here before (12 Sep 2025 to 3 Dec
  2026). The owner can open that record." The old record says "Sara came back on 14 Dec 2026. Open their current
  record." Any sentence that says a former client's training is closed to the owner follows.
- No legal wording is written. A published legal text or a client's sentence that says otherwise is listed in
  section 3. What a leaving client is told, "{gym} keeps your record", already fits.
- CLI-013, CLI-015 and CLI-016 are amended, ADR 0027 gets a dated amendment and C8 in `docs/CONCERNS-BRIEF.md` a
  dated line.

Tests: the owner reads each private area of a former client another coach had; a Coach, the one who coached them
included, gets 404; another workspace's owner 404; a write 409; the owner still gets 404 on the private side of
another coach's current client and of a waiting client; the old coach's thread stays closed to the owner; earlier
records carry ids for the owner alone and never another workspace's. Tests that pin "nobody reads it" follow the new
rule.

### F11 · Free time

Decision C (the owner, 2026-12-20). A new money rule: the row first writes its ADR, the next free number, one page.
Today a coach who wants to keep a client's access open for a week makes a plan priced at 0 and gives it to them.

- **The rule.** Free time is a free plan the app makes in one step: a new dated enrollment at price 0 that follows a
  client's coaching plan and opens the same features. No receipt, credit or refund, and the plan it follows and its
  payments do not change.
- **Who and which.** Whoever may start a plan for the client. Only after a coaching plan, never a session pack and
  never one of the house's plans, that is paid in full or free and is running or ended, with no later coaching plan
  booked. Not while it is paused, cancelled or waiting for payment.
- **How long and when.** 1 to 28 days, typed as days or weeks. It starts the day after the plan's last day, or today
  when that day has passed. It is refused when another plan covers one of its features on those days (SUB-004's
  constraint stays the judge). Free time may follow free time, each its own row saying who gave it and when.
- **Counted** as a free plan is today, everywhere: not a sale and no money on This month (SUB-016, SUB-018), an
  active client while it runs, and on TB Gym's bill whatever a free plan counts as (ADR 0028; the row reads it,
  writes the fact into its ADR, and if a client on free time is billed the sheet says "They stay one of your clients
  on TB Gym's bill.").
- **The client** reads "Free time from {coach's first name} until Sat 3 Jan" on My plan (SUB-017) and is told once
  in-app when it is given; ending soon and ended are told as for any plan (SUB-012), in words that say free time.
- **Renewal.** Renew and Ask to renew go by the paid plan the free time follows (its price option, or the one that
  replaced it), never by the free time's own row, and a plan has run out only once its free time is over (SUB-014).
- **Shape** (suggested; the route is the chat's while the invariants hold): the command makes, under the same
  product, a price option of the chosen length at 0 with the followed plan's features, already retired so it is never
  for sale and ADR 0034's one-active-option rule is untouched, and the enrollment on it, marked as free time with
  the enrollment it follows and who gave it. `POST /api/commercial/enrollments/{enrollmentId}/free-time`, with an
  idempotency key bound to its payload, optimistic concurrency, `CoachClientScope` and `EnsureNotReleasedAsync`.
- **Web** (Service & access): "Give free time" in the plan's menu, and beside Renew once the plan has ended. The
  sheet asks how long, says the dates back ("Free from Sun 21 Dec to Sat 3 Jan") and "Sara keeps what {plan} opens.
  Nothing is charged and no sale is counted." The plan's card then reads "Free time until Sat 3 Jan".
- The ADR, a new SUB rule, and the lines of SUB-014, SUB-017 and SUB-018 it touches.

Tests: lengths 1 and 28 accepted, 0 and 29 refused, and the start day; access to the followed plan's features on
exactly those days; no payment row, no money received and no sale counted; refused on a pack, on one of the house's
plans, while waiting for payment, paused or cancelled, and when another plan overlaps; a retry returns the same row
and a changed payload conflicts; another coach's client 404, another workspace 404, a released client 409; Renew
after free time uses the paid option.

**Split.** Its chat split it so (2026-12-21), as section 1 allows. F11a builds the server: ADR 0051, SUB-023 and the
lines of SUB-012, SUB-014, SUB-017 and SUB-018; the migration `FreeTime`; `POST
/api/commercial/enrollments/{enrollmentId}/free-time` (`GiveClientFreeTime`: `durationCount`, `durationUnit` Day or
Week, the plan's `version`, `idempotencyKey`); the staff's enrollment reads' `freeTime` (`followsEnrollmentId`,
`planEnrollmentId`, `planOfferId`, `givenByUserId`, `givenByName`); My plan's `isFreeTime` and `freeTimeGivenBy`; the
in-app notice `FreeTimeGiven` and the two ending notices in free time's words; the row's tests (`F11FreeTimeTests`).
F11b builds the screens on it: `npm run api:generate` first; "Give free time" in the plan's menu and beside Renew once
the plan has ended, on a coaching plan paid in full or free that has started, with nothing booked after it (the
server's refusals, in its words, cover the rest); the sheet (days or weeks, 1 to 28 days, the dates said back, the
"keeps what {plan} opens" sentence, and the bill sentence where the client is billed: a client on free time is
billable, ADR 0051); the card "Free time until {day}"; Renew on a free time by `freeTime.planOfferId` or the option
that replaced it; My plan's "Free time from {first name} until {day}"; `FreeTimeGiven` opening My plan in the inbox;
the specs the new client asks for, a live pass and the first-download numbers.

## 3. Waiting for the owner

The lead's calls made while writing the rows (2026-12-20). Each is built as written unless the owner says otherwise.

- F4: "Not yet" refuses the session (decision D's recommended answer). The other way, the session recorded and the
  money owed, is a new money rule; it waits for Toufic's answer on when his 1-on-1 clients pay.
- F5: with the tick, the coach's pending client invitations go to the owner too. The other way: they wait for a
  coach as today.
- F6: "the client's own" is an entry whose current value the client entered, so a coach cannot change a weigh-in
  the client corrected after the coach added it. The other way: go by who entered it first.
- F7: the switch is per client program and off by default. The other way: on for every new program.
- F9: only the coach's review is coloured. The other way: the client sees Better and Worse on their own check-ins.
- F9 (built): the bar's middle third is the kit's amber warning tone, not warm: warm shows at 1.3:1 on the light
  meter where the row asks 3:1, and in dark mode its ink is the danger tone's twin. The other way: a warm made for it.
- F10: a coach who gets a returning client is told an earlier record exists and that the owner can open it, and
  does not read it. The other way: the returning client's coach reads the old record too.
- F10: the house is left as it is, so a former trainee's training and body data open to nobody new. The other way
  needs the lawyer first, since the trainee's yes names who sees them.
- F10 (built): in the house an Owner who coached a trainee when they left now reads that former trainee's training,
  nutrition and check-ins read-only, as every keeper does; an Owner who did not still reads nothing. The other way:
  those stay closed to everyone, as before F10. I recommend keeping it: the trainee's yes named that coach.
- F11: 1 to 28 days a time, any number of times, after a plan paid in full or free. The other ways: a longer limit,
  or once per plan.
- F11a (built): giving free time withdraws the ending notices still queued for the plan it follows, so the client is
  not told to ask for a renewal the free time answers. The other way: both plans' notices go out. I recommend keeping
  it.
- F11a (built): free time follows a plan that has started, so more free time waits until the first has begun. The
  other way: give it after a plan or a free time still to come. I recommend keeping it: the row says running or ended.
- F11a (built): the client's Ask to renew sits on the free time, the plan that ends last, and the coach's Renew from it
  goes by the paid plan's option (F11b). The other way: the ask on the paid plan's own card. I recommend keeping it:
  the client asks where their access ends.
- Section 1: no mockups, the owner judges in the app after the rows are built.

Questions for Toufic, asked by the owner. None blocks a row.

- Does he program from a true 1RM or from a lighter training max? (F3's sentence fits both.)
- Do his 1-on-1 clients pay before their first session or after? (It decides the other way of F4.)
- On measurements, did he mean the day of the latest value? (F2 builds that reading.)

## 4. Later, not rows

- **The new look** (decision E, point 9; the owner, 2026-12-20: later). When opened: Messages and Coach Today drawn
  first with the app's own colours, the owner picks, then one pass over the shared parts (top bar, page titles,
  panels).
- A plan that carries a starting program and diet (point 20), if coaches ask.
- A session on an unpaid pack recorded as money owed (decision D's other way).
- A side drawer for the longest sheets on a wide screen (UI plan).
- An estimated 1RM beside a typed training max, where it needs a new read (point 10).
- "Weight trend" stays (point 11): it is the usual name for the smoothed line.
