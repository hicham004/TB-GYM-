# Fixes from Toufic's "User interface" notes, December 2026

Toufic, the trainer partner, used the demo as a trainee on his phone and wrote 14 points with three pictures on
20 December 2026 (`User interface.docx`). Each point was read against the code on 21 December 2026. This file is the
build plan for what the screens do: section 0 lists the rows in order with their status, section 1 says how a row is
built, section 2 says what each row builds, section 3 holds what waits for the owner, and section 4 what is left for
later. Each row is written to stand on its own: a chat needs nothing from Toufic's file.

Two things this plan is not. It is not the new look: his picture of Progress (point 10), the plate in place of the
Finish button (point 7) and a new drawing of the week's barbell (point 11) are a matter of look, shown on the design
canvas "TB Gym: iron, chalk and ember" of 21 December 2026, and they become rows of `docs/UI-REDESIGN-PLAN.md` once
the owner accepts a look. And it has not started: the owner has not read it yet, no row is built, and the plan
runner does not know this file until the owner says so (section 3, line 9).

His 14 points and where each went:

| Point | What he wrote, in short | Row |
| --- | --- | --- |
| 1 | He pressed the install button and nothing happened | U7 |
| 2 | Free should get the calorie calculator, Pro the macros by goal | U11 (waits) |
| 3 | Progress: each part its own section that opens alone, no long scroll | U5 |
| 4 | The "4 w, 12 w, All" switch is vague | U5 |
| 5 | A workout he never finished kept counting, past 120 hours | U1 |
| 6 | Starting a workout while one is open only says to finish it: name it, offer to finish it and start the new one | U2 |
| 7 | The how-to video was hard to find; keep the plate idea in the workout in place of Finish | U3; the plate is the look |
| 8 | The plates picture: both sides of the bar, something to press, shown for barbell lifts | U4 |
| 9 | He asked for a plan and read "a message was sent": what does that mean? | U8 |
| 10 | His picture of Progress: rough, but more alive than plain | The look, not a row |
| 11 | The week's barbell on Today is too abstract: days with dates under it, lit by what happened | U6; the drawing is the look |
| 12 | A table of the whole program, weeks down and days across, always at hand | U10a, U10b (waits) |
| 13 | Food: a ring for the day, a sum per meal, a tick that he ate it, "you reached your goal"; "we still can't add food" | U9a, U9b, U12 (waits) |
| 14 | Swiping between exercises exists, but he found it by accident | U3 |

## 0. Build status

One row is one chat, in this order. A chat builds the first row that is Open, as section 2 describes it, under the
rules of section 1. The third column is the owner's word: an item it leaves out is not built. A status reads Open,
Done · date · commit, Built, not committed (with what failed), or Waits (the owner opens it).

| Step | What | The owner's decisions and what is left out | Status |
| --- | --- | --- | --- |
| U1 | The workout's time | Point 5: a stretch of more than three hours with nothing recorded is a break and is not counted, in the clock and in every finished time; the clock shows hours. Nothing closes a workout by itself (TRN-033 and TRN-040 stay). | Open |
| U2 | An open workout is named (web) | Point 6: a workout left open, and a second start, open a sheet that names the open workout and offers Carry on, Finish it, and Discard for an empty one of the trainee's own. | Open |
| U3 | In the workout: the demo, the next exercise, Finish (web) | Points 7 and 14: Watch demo beside the exercise's name, and the right demo after a swap; a bottom row that stays, with Previous, the count and Next; a hint for the swipe, once; Finish always within reach. Left out: the plate as the Finish button (the look). | Open |
| U4 | The plates (web) | Point 8: the whole bar with both sides; plates to press; "Use 112.5 kg" writes the set; shown for barbell lifts only; a small loaded bar under the target. Left out: opening by itself on every barbell lift. | Open |
| U5 | Progress: the range and parts that open (web) | Points 3 and 4: "Last 4 weeks, Last 12 weeks, All time" with the dates it covers, above what it changes; a front page of short cards that each open their own page. | Open |
| U6 | The week on Today: dates and what happened | Point 11: each day reads its weekday and date and one of done, today, planned, rest, missed. Left out: the new drawing of the bar (the look). | Open |
| U7 | Install says what happened (web) | Point 1: pressing Install app always answers: installed, not installed and still here, or the steps for this browser. | Open |
| U8 | "I want one" says what it does | Point 9: the ask for a home program says before the press what it does, and afterwards "You asked on 20 Dec" in place of the button. Nobody is messaged, as today. | Open |
| U9a | Food on your own: the day's picture (web) | Point 13: a ring for the day's calories against the target where the plan has one, macros on Pro and Max, "You reached your calorie target", and a line that says why Add food is missing when the health check hides it. | Open |
| U9b | Food on your own: meals | Point 13: a food entry names its meal; the day is grouped by meal with a sum for each. | Open |
| U10a | The program as a table, for the coach (web) | Point 12: on a client's program and in the builder, a Table view: weeks down, days across, each cell its lifts with sets, reps, effort and weight. Read-only. | Open |
| U10b | The program as a table, for the client | Point 12: the same table on the client's Training. Needs a new read of the weeks ahead and the owner's word on whether a client may read them. | Waits (the owner opens it) |
| U11 | Calories on Free, macros on Pro | Point 2: changes ADR 0045 and NUT-017, and needs the split's numbers from Toufic. | Waits (the owner opens it) |
| U12 | The house's food list | Point 13, "we still can't add food": a trainee types every food until the house has a list. Needs the list and the owner's word. | Waits (the owner opens it) |

## 1. How a row is built

**Where.** Not on the plan runner yet (section 3, line 9). Once it is, one fresh chat a row, as for the review plan:
the chat commits its row once its checks pass and records the commit in the row's status in a second small commit.

**Alone, and reading little.** A chat uses no Workflow tool and starts no subagents. It reads sections 0 and 1, its
own row in section 2, AGENTS.md, the rules and ADRs its row names and the files its row names. It does not read the
other rows, Toufic's file or the other plans.

**Tests** (the owner, 2026-12-20, for the review plan: far fewer on small fixes; section 3, line 8 asks whether that
holds here; for a row this replaces AGENTS.md's "add Vitest coverage" and its full backend suite):

- A web row (U2 to U5, U7, U9a, U10a) writes no new test and no new spec file. It changes an existing test only
  where its change makes that test fail, so the test says the new behaviour.
- A server row (U1, U6, U8, U9b and the three that wait) writes the tests its section names and no others: who may
  and who may not (another client, another workspace, a released client), the rule itself, and a database
  constraint it adds. One case each, no case per wording, no matrix. Its screens get no new Vitest unless the row
  says so.
- Never the whole backend suite or the whole of Vitest in a row. Once at the end: a row that changed server code
  builds the backend, runs the domain and architecture test projects whole (seconds) and the integration test
  classes it added or changed plus every class that calls an endpoint, service or table its diff changed, inside
  Start/Stop-TbGymTestPostgres with a container name of its own. A row that changed web code runs `format:check`,
  `lint`, the production build, the Vitest spec files of the code it changed, and the mocked Playwright spec files
  that mention a word or selector it changed (search `src/web/e2e` for them). A failure an earlier row left is
  fixed first, in its own commit.
- Always `git diff --check`.

**One live pass a row.** Against a fresh demo in a throwaway database of the chat's own, never the owner's API
(5134), web (4200) or the `tbgym` and `tbgym_demo` databases. Every row here is a phone row first: each changed
thing is looked at once at 390 × 844 and once at 1440 × 900, in light, and in dark only where the row adds or changes
a colour. One or two stills an item in `artifacts/interface-plan/<row>/`, each looked at once. No sweep of other
screens.

**No mockups, and no new look.** A row uses the kit and the tokens as they are. Where a row needs a new picture
(U4's bar, U9a's ring) it draws it with the kit's colours and shapes; the look's own versions come with the look.

**Choices the row leaves open.** A technical question is the chat's. A word or a layout the row does not give is
written the way the screen beside it is written, and gets no line anywhere. A choice that changes what a coach or a
client can do or see is built the way closest to the row and listed in section 3 (the row, the question, what was
built, the other way, a recommendation). A new money rule, legal wording or work outside the row is left out and
listed there. No chat stops the run for a decision.

**Rules every row keeps.** A rule that changes is updated in a few lines of DOMAIN-RULES and of the ADR the row
names; no row here writes a new ADR except U11. A contract change regenerates the web's API client with
`npm run api:generate`, never by hand. The first download was 485.54 kB after the review plan's F10, against a
520 kB error budget (510 kB warning): a row that changes web code measures it before and after and names both
numbers. Every new sentence goes through the app's translation marks like the ones beside it. A row too big for one
chat is split, the first part built and the rest left Open. The report is short: what changed for coaches and
clients, the tests run and their result, what was not done or not verified, where the stills are.

## 2. What each row builds

### U1 · The workout's time

Files: `src/backend/Modules/Training/TB.Gym.Modules.Training/WorkoutExecution.cs`,
`src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Program.cs` (the finished time is worked
out near its lines 556 to 564), the reads that carry `durationSeconds`, and on the web
`src/web/src/app/features/training/today-training.ts` (`clockLabel`, `elapsed`) and `workout-clock.ts`
(`startedOnEarlierDay`). Rules: TRN-008, TRN-015, TRN-033, TRN-040 in `docs/DOMAIN-RULES.md`.

What is wrong today. Nothing ends, pauses or caps a workout, by decision (TRN-033, TRN-040). The time is the phone's
clock minus the start while it runs, and the finish minus the start once it is finished. A workout Toufic left open
read more than 120 hours, the clock has no hours (it would read "7200:00"), and when such a workout is finished days
later the long time goes into Training history ("7200 min"), the past workout's page and the coach's Today feed
("finished Lower body A in 7200 min"). On 13 December the header's clock was hidden for a workout begun on an earlier
day (CX47c2, 6834c880); the open player still counts.

- **The rule.** A workout's time is the time from its start to its finish, leaving out every stretch of more than
  three hours in which nothing was recorded. The points are the start, each recorded set's time (`RecordedAtUtc`;
  the chat confirms where it is stored) and the finish; a gap between two neighbours longer than three hours is a
  break and adds nothing. A workout finished the usual way keeps exactly the time it has today. One left open on
  Thursday and finished on Monday counts up to its last set. One carried on the next day counts both sittings and
  not the night between. A single long piece (a 90 minute run logged as one set) is still counted. The rule is a
  named, versioned calculation with fixed reference cases (WorkoutTime 1.0), as AGENTS.md asks of every formula.
- **No fact changes.** The start, the finish and each set's time stay as recorded. `durationSeconds` is worked out
  by the rule wherever it is read, so the workouts already finished read their corrected time too. TRN-015 says so
  in two lines.
- **What the reads carry.** A workout in progress also carries `activeSeconds` (the rule up to the last point) and
  `lastActivityAtUtc`, so the phone never works the rule out by itself.
- **The clock.** While the last point is less than three hours old the clock shows `activeSeconds` plus the time
  since that point, with hours once past 59:59 ("1:02:20"). After three hours it stops and reads "Left open since
  Thu 17 Dec" in the player and wherever the running clock shows (the header's chip, Today's card). Recording a set
  starts it again from the counted time. `startedOnEarlierDay` goes if nothing else needs it.
- **Nothing closes by itself.** TRN-033 and TRN-040 stay word for word: the workout waits for its trainee.

Tests: domain tests for the rule's reference cases (the usual workout, left open then finished, carried on the next
day, no set at all, one long set); one integration test that a finished workout and one in progress read the new
numbers. Nothing about access changes.

Live: start an own workout, record two sets, move its start and sets back four days in the throwaway database, open
it: the clock reads "Left open since …"; finish it and read the time in history, on the past workout and in the
coach's feed.

### U2 · An open workout is named (web)

Files: `src/web/src/app/features/training/` (`own-workout.models.ts` holds today's sentence, `today-training.ts`,
and each place that starts an own workout), the kit's `src/web/src/app/ui/sheet.ts` and `confirm.ts`. Rule: TRN-033.

What is wrong today. A second own workout answers 409 `own_workout_in_progress`, and the screen says "You have a
workout you haven't finished. Carry on with it, or finish it first." It does not say which workout, and "Carry on"
is offered in some places only.

- **The sheet.** One sheet, used in two moments. It names the open workout: "Lower body A is still open", then
  "Started Thu 17 Dec at 18:40 · 9 sets recorded" and, once U1 is built, "52 min counted". Its actions:
  "Carry on with it" opens the player there; "Finish it" finishes it as it stands (its time by U1's rule); and for
  an own workout with no set recorded, "Discard it" in place of Finish. It uses the calls that exist (complete,
  discard); if the server refuses one, its own sentence is shown.
- **Moment one: a second start.** Wherever an own workout is started while another is open, the sheet opens before
  the call is made (the page already knows the open one; the chat finds that read) and its second action reads
  "Finish it and start Push day": it finishes the open one, then starts the new one. A 409 that still arrives opens
  the same sheet.
- **Moment two: a workout left open.** Opening the player on a workout U1 calls left open (three hours with nothing
  recorded) shows the sheet first, so the trainee chooses before a stale screen.
- A program workout and an own workout can be open together today (the limit covers own workouts only). This row
  does not change that; section 4 lists it.

Live: start an own workout, record a set, start another from each place that can: the sheet names the first; take
each action once.

### U3 · In the workout: the demo, the next exercise, Finish (web)

Files: `src/web/src/app/features/training/today-training.html`, `today-training.ts` and their styles.

What is wrong today. The player's order is the name, the looping clip (uploaded demos only), "How to do it", the
sets, Add and Remove set, then a row of chips: "Rest · Plates · Watch demo · Remove exercise". Toufic looked for the
video at the top and found it at the bottom by chance. "Finish workout" sits in a last row that scrolls away, beside
Previous and Next. The "..." menu holds only "Discard workout". A swipe of 70 px anywhere changes exercise, also when
it starts on a number box, it is not mirrored in right-to-left, and nothing says it exists. After a swap, "Watch
demo" still opens the demo of the exercise the program named.

- **The demo, at the top.** "Watch demo" becomes a button beside the exercise's name, with the play icon, on every
  exercise that has a demo. It leaves the chip row. After a swap it opens the demo of the exercise being done.
- **A bottom row that stays.** Previous, "2 of 6" with one dot an exercise, Next: fixed to the bottom of the player
  above the safe area, so changing exercise never needs a scroll. On the last exercise Next gives its place to
  "Finish workout" as the main button.
- **The swipe.** It stays, does not start on a number box, a stepper or the clip, and is mirrored in right-to-left.
  The first time a workout with two or more exercises is opened on a phone, one line above the bottom row says
  "Swipe, or press Next, to change exercise." and goes once an exercise is changed (remembered on the phone).
- **Finish, always within reach.** "Finish workout" is also the first line of the "..." menu, above "Discard
  workout".
- Left out: the plate in place of the Finish button. Toufic asked for it; it is a matter of look and is drawn on the
  design canvas.

Live: a program workout with a swapped exercise and an uploaded demo; a phone at 390 × 844 with the sets scrolled.

### U4 · The plates (web)

Files: `src/web/src/app/features/training/plates-sheet.ts`, `plates.ts` (and its spec, where a case changes),
`today-training.html` and `today-training.ts` (`platesShown`).

What is wrong today. The sheet draws one side of the bar and says "Per side: …". Its minus, plus and "Use 15 kg bar"
change the picture and never the set. It is offered on every reps exercise of a program workout, dumbbell lifts
included, and in an own workout only where the exercise takes plates.

- **Both sides.** The picture is the whole bar: the same plates on the left and on the right, the bar's weight in
  the middle, the total above ("112.5 kg") and "Each side: 25 + 20 + 1.25" under it.
- **Plates to press.** Pressing a plate on the bar takes that pair off; a row of the plates the gym has (the fixed
  sets `plates.ts` already holds, kilograms and pounds, never converted) adds a pair. The total follows. Each plate
  is a real button with its weight as its name.
- **"Use 112.5 kg".** One button writes the total into the set being logged and closes the sheet. A set already
  recorded is not touched.
- **Barbell lifts only.** A program workout offers Plates where the exercise's equipment takes plates, the way an
  own workout decides it today; where the equipment is not known it stays offered.
- **A small loaded bar under the target.** On those lifts the target's weight shows a small picture of the loaded
  bar; pressing it opens the sheet. This stands in for Toufic's "pop up for barbell exercises": a sheet that opens
  by itself on every barbell lift would get in the way of every set (section 3, line 2).

Live: a barbell lift and a dumbbell lift in one program workout; load 112.5 kg, press plates off and on, use the
weight.

### U5 · Progress: the range and parts that open (web)

Files: `src/web/src/app/features/progress/` (`progress-dashboard.html`, `progress-dashboard.ts`,
`progress-entries.html`, `progress-entries.ts`).

What is wrong today. The switch reads "4 w", "12 w", "All" with no visible name. It changes the weight chart, the
measurements, the photos and the period's counts, and not the records; "All" reaches further back for weight only
(the rest stops at twelve months, with a note). On a trainee's page it sits under "Your lifts", which it does not
change. The page stacks every part, with folded lists ("All weigh-ins", "All entries", the chart's "Chart values")
that hold every entry ever made, so a long-time user scrolls a long way.

- **The range says what it is.** The buttons read "Last 4 weeks", "Last 12 weeks", "All time", under the visible
  label "Showing" and with the dates covered beside it ("29 Sep to 21 Dec 2026"). The control sits at the top of the
  page, above everything it changes. A part it does not change says so in its own heading ("Your lifts · all
  time"). The twelve-month note stays where "All time" stops short.
- **A front page of short cards.** Progress opens on one card a part: Weight (the latest weigh-in, the change over
  the range, the chart), Measurements (the latest of each, with its day), Photos (the latest set), Your lifts or
  records (the top few). Each card opens that part alone, on the pages that exist: `/progress?tab=weight`,
  `?tab=measurements`, `?tab=photos` ("Your entries", which already shows earlier entries a year at a time) and
  `/progress/lifts/:exerciseId`.
- **The long lists leave the front page.** "All weigh-ins" and "All entries" live on "Your entries". The chart's
  "Chart values" table stays, as the chart's reading for a screen reader, and lists only the range shown.
- The same page serves the coach's view of a client: both follow. Free's limit ("On Free, Progress shows your last
  N days…") is not touched.

Live: the demo's client with many weigh-ins, on the phone and the laptop, as the client and as the coach.

### U6 · The week on Today: dates and what happened

Files: `src/web/src/app/ui/week-bar.ts`, `src/web/src/app/features/dashboard/client-today.html` and
`client-today.ts`, the read `GET /api/training/me/week` (`ClientTrainingWeekView`: each day's `scheduled`,
`completed`, `ownCompleted`, `trained`, and `standing.pairs`).

What is wrong today. A trainee's week bar draws one pair of plates a planned session and seven one-letter weekdays:
no dates, and nothing for a day that passed without its workout. A coach's client sees a strip of rings, "Mon" to
"Sun", with the same two gaps. Toufic did not see that the picture was a barbell.

- **Each day reads its day.** Under the bar: the weekday and the date ("Mon 15"), today marked in words as well as
  colour.
- **Each day reads what happened.** One of five states, each with its word for a screen reader and none told by
  colour alone: done, today, planned, rest (nothing planned), and missed (a planned session whose day has passed
  with no workout and that was not moved to another day). The kit's success, warning and danger tones carry them.
  For a trainee whose week lets a session move, a moved session is planned on its new day and its old day is rest.
- **The data.** The read already says what was planned and done on each day; the row adds a day's date or its
  missed state to the read only if the web cannot tell them from what is there (the server decides "missed", in the
  house's or the workspace's time zone, never the phone).
- **The coach's client** gets the same dates and states on the ring strip.
- Left out: the new drawing of the bar (a plate dropped on each side for every finished day). It is on the design
  canvas.

Tests: one integration case if the read changes (a missed day, a moved one, today in the workspace's time zone).

Live: the demo's trainee and a coached client, mid-week, with one session done, one missed and one moved.

### U7 · Install says what happened (web)

Files: `src/web/src/app/core/pwa/install-prompt.ts`, `src/web/src/app/features/install/install-card.html` and
`install-card.ts`, `src/web/public/manifest.webmanifest`.

What is wrong today. The card shows on the Me page, on a coached client's Today and after a trainee's first finished
workout. "Install app" is drawn only when Chrome has offered its install prompt. `install()` forgets that offer
before using it and has no catch, so a prompt the person closes, or one that fails, makes the card vanish with no
word: most likely what Toufic met. Where the browser never makes the offer (Firefox, Safari on a Mac, the browsers
inside Instagram, Facebook or WhatsApp) nothing is drawn at all. An iPhone gets written steps.

- **The press always answers.** Accepted: "Installed. Open TB Gym from your home screen." Closed: the card stays,
  with "Not installed. You can install it from here whenever you like." Failed: the written steps for this browser.
- **No offer, still a way.** Where there is no prompt the card shows the steps in two lines for that browser:
  Chrome and Edge ("Open the menu, then Install app"), Firefox on Android, Samsung Internet, Safari on a Mac
  ("File, then Add to Dock"). Inside another app's browser: "Open this page in Chrome or Safari to install it",
  with a button that copies the link.
- **Already installed.** Running as the installed app, the card stays hidden, as today.
- Section 3, line 10 asks Toufic which phone and browser he used, to check the fix on the same pair.

Live: Chrome on Android sizes with the prompt accepted and closed (Playwright cannot show the real prompt: the two
branches are driven through the service), a browser with no offer, and the installed app.

### U8 · "I want one" says what it does

Files: `src/web/src/app/features/answers/home-ask.ts`,
`src/backend/TB.Gym.Infrastructure/Application/FirstRunService.cs` (`POST /api/client-profile/me/home-program` sets
`HomeProgramAskedAtUtc`), and the read that page loads.

What is wrong today. A trainee who trains at home and finds no home program reads "No home program yet." with the
button "I want one". Pressing it stores the time of the ask and says "Thanks. TB Gym has noted it." Nobody is told:
the asks are an unnamed count on `/admin/house`. The web never reads the stored ask, so the button is back on the
next visit. Toufic took it for a message sent to someone.

- **Before the press.** "No home program yet. Tell us you want one: we count the asks to decide what to build next.
  Nobody is messaged."
- **After the press, and on every later visit.** "You asked on 20 Dec. When there is a home program it will show
  here." No button. The page's read returns the ask's day (in the house's time zone) for the signed-in trainee
  only; a second ask keeps the first day.
- Nobody is messaged, as today (section 3, line 4 offers the other way).
- Section 3, line 10 asks Toufic which screen he meant: the other ask in the app is Membership's "Ask for …",
  which does tell the house and says "Asked. Send the money by Whish, then tell TB Gym here."

Tests: one integration case (the ask's day is returned to its trainee and to nobody else, and a second ask keeps
it).

Live: a trainee who trains at home, before and after the press, and after signing in again.

### U9a · Food on your own: the day's picture (web)

Files: `src/web/src/app/features/food/food-page.html` and `food-page.ts`; for the pattern,
`src/web/src/app/features/nutrition/today-nutrition.html` (a coached client's day, which already has four rings,
"I ate this" and "Complete day"). Rules: NUT-016, NUT-017, ADR 0045.

What is wrong today. A trainee's Food is text: the health check, "Add food", a strip of the week's calories; Pro
adds the macros and "Your daily target" (calories and protein); Max adds the meal plan. Nothing draws the day.

- **The ring.** Where the plan gives a calorie target (Pro and Max today), the day opens on a ring: eaten against
  the target, with the number left in words. On Free, which has no target (ADR 0045), the day shows its total and
  no ring. On Pro and Max, protein, carbohydrate and fat follow as three smaller rings or bars, against a target
  where there is one and as plain grams where there is not.
- **The target reached.** Once the day's calories are inside the target, one line says "You reached your calorie
  target." No sound, no badge; the wording never praises eating less.
- **Why Add food is missing.** When "One applies" on the health check has taken "Add food" away, the page says so
  in one line, with the way to answer the check again. The rule itself is not touched.
- **"I ate this" on Max.** If the meal plan on a trainee's Food lacks the tick a coached client has, it gets the
  same one, through the calls that exist. If that needs a new call, it is left out and listed in section 3.

Live: the demo's Free, Pro and Max trainees with a few foods logged; the health check answered "One applies".

### U9b · Food on your own: meals

Files: `src/backend/Modules/Nutrition/TB.Gym.Modules.Nutrition/FoodLog.cs` (`FoodLogEntry` has a date, a name, an
amount and unit, calories and the three macros, and no meal), its endpoints and table, the food page above.

- **A meal on each entry.** `FoodLogEntry` gains `Meal`: Breakfast, Lunch, Dinner, Snack, or none for the entries
  written before this row (a migration with a check constraint; a correction keeps its entry's meal).
- **Adding food asks for it.** "Add food" picks a meal, already set by the time of day in the trainee's time zone
  and changeable.
- **The day by meal.** The day lists its meals in order, each with its entries and its sum ("Lunch · 640 kcal", and
  on Pro and Max the three macros), then the entries with no meal under "Earlier entries".
- Free stays a calorie log (ADR 0045): it shows the calorie sum for each meal and no macros.

Tests: one integration test (saved and read back; an unknown meal is refused with 400; the constraint refuses a
direct write; another trainee never reads it, which the existing tests may already pin).

Live: log one food in each meal as a Free and a Pro trainee.

### U10a · The program as a table, for the coach (web)

Files: `src/web/src/app/features/clients/client-program.html`, `program-edit.html`,
`src/web/src/app/features/training/program-builder.html` (each already lays a week out as seven DAY columns); the
read `GET /api/training/mesocycles/{id}` (`TrainingMesocycleView`: weeks, then sessions, then exercises, then
sets).

- **A Table view.** Beside the view each page has today, a switch "Table" shows the whole program at once: one row a
  week, one column a training day (rest days as one narrow column), and in each cell the session's lifts, a line
  each: "Back squat: 1 × 1 @7 125 kg · 2 × 3 @6 112.5 kg". The values are the prescribed ones, in the program's
  own unit, never converted.
- **Main lifts stand out.** A lift prescribed from a training max is bold. If the read cannot tell, nothing is
  marked and the report says so.
- **A real table.** Row and column headings a screen reader announces, the week column held in place while the days
  scroll sideways on a narrow window, the current week marked for a client's running program. Read-only: editing
  stays in the view that has it.
- No server change, and nothing a client sees.

Live: the demo's client with a four-week program, at 1440 × 900 and 390 × 844.

### U10b · The program as a table, for the client (waits)

Today a client reads the sessions of the day and counts for the rest: `GET /api/training/me/program` carries no
exercise of a session ahead. This row would add a read of the current program's weeks ahead for the client
(their own program only, inside what `TrainingCoveragePolicy` covers, read-only for a released client, 404 for
anyone else) and put U10a's table on the client's Training page with the line "Later weeks can change." It waits for
section 3, line 5.

### U11 · Calories on Free, macros on Pro (waits)

Today the house's calculators are Pro's and Max's: `POST /api/nutrition/me/target` works out a daily calorie and
protein target (SelfServeTarget 1.0: Mifflin-St Jeor, an activity factor and a weekly change, with guards) and
answers `house_numbers_need_pro` on Free; ADR 0045 and NUT-017 keep Free to a calorie log. Toufic asks for the daily
calories on Free and for macros by goal on Pro. That moves a line between what is free and what is paid, so it is the
owner's and the partner's decision, and the split of the macros needs its numbers from Toufic or a dietitian (grams
of protein a kilogram by goal, a floor for fat, carbohydrate as the rest), written as a named, versioned calculation
with fixed reference cases. It waits for section 3, line 6.

### U12 · The house's food list (waits)

A trainee types each food by name with its numbers, because the house has no food list yet (ADR 0045 says "nothing
seeded"). Most likely that is Toufic's "we still can't add food"; the other candidate is the health check hiding
"Add food" (U9a says why when it does). A list needs its foods and their numbers from a source the owner accepts,
and loading it anywhere but a throwaway database needs the owner's word. It waits for section 3, line 7.

## 3. Waiting for the owner

1. **U1, the break of three hours.** Built as written unless the owner says otherwise. The other way is to close a
   workout by itself after some hours, which changes TRN-033 and TRN-040 (both say a workout waits for its
   trainee). Recommended: keep the rule here; three hours can become two or four with one number.
2. **U4, the plates opening by themselves.** Toufic asked for the picture to pop up on barbell lifts. The row puts a
   small loaded bar under the target instead, one press from the sheet. Recommended: the small bar; a sheet over
   every set slows the workout.
3. **U6, "missed".** A planned day that passed with no workout reads "missed" in the danger tone. For a trainee of
   the house, whose week lets sessions move, some may read that as a scolding. The other way: show it for a coached
   client only. Recommended: show it for both, in a quiet tone, and judge it in the app.
4. **U8, who is told.** Today nobody: the asks are counted. The other way: the house's coach gets a notice for each
   ask. Recommended: keep the count until there is a home program to offer.
5. **U10b, the weeks ahead.** May a client read every week of their program before its day comes? Some coaches
   change later weeks as they go. Recommended: yes, read-only, with "Later weeks can change.", and no switch for the
   coach until one asks.
6. **U11, calories on Free and macros on Pro.** Toufic's ask against ADR 0045. Needs the owner's and the partner's
   word on the tiers and Toufic's numbers for the split.
7. **U12, the food list.** Which foods, from which source, and whether the test copy on Render gets them.
8. **Tests.** Section 1 carries over the owner's word of 20 December (far fewer tests on small fixes). Say if it
   does not hold for this plan.
9. **When, and where.** The review plan's run is still on its last row; this plan starts after it, on the owner's
   word. Running it on the plan runner needs the plan named in the runner's scripts, one small change.
10. **Two questions for Toufic.** Which phone and which browser did he press Install on, and what did he see
    after? And on which screen did he ask for a plan and read that a message was sent: the home program's "I want
    one", or Membership's "Ask for …"?

## 4. Later, not rows

- **The look.** The plate as the Finish button, the week's bar that gains a plate a finished day, Progress and Food
  drawn with more life, the dropdowns, boxes, logos and profile pictures: the design canvas of 21 December 2026.
  Nothing of it is built or decided.
- **A program workout and an own workout open together.** The one-open limit covers own workouts only. Whether one
  person may have both open is a rule question nobody has asked yet.
- **The health check is kept on the phone.** "One applies" hides "Add food" on that phone only; a second phone
  asks again.
- **Correcting a food entry.** The server has `/correct` for a food log entry and no screen uses it.
- **Macros in the daily target on Pro.** Today the target is calories and protein; the rest comes with U11.
