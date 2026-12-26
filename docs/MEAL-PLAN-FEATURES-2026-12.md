# Meal plan features the trainer asked for, December 2026

Toufic, the trainer partner, sent the EZ Program's diet workbook on 18 December 2026 with a few texts, and nine
voice notes on 4 December 2026. The owner asked on 24 December 2026 for a plan that builds what he wants and for the
plan runner to build it. This file is that plan: section 0 lists the rows in order with their status, section 1
says how a row is built, section 2 says what each row builds, section 3 holds what waits for the owner, and
section 4 what is left for later. Each row is written to stand on its own: a chat needs nothing from his texts.

Where it stands: the EZ meals themselves are in the app since 24 December (`docs/BUILDERS-AND-EZ-PLAN-2026-12.md`,
rows EZ1 and EZ2). What his texts ask for on top (rows MP1 to MP2b) was built on 25 December 2026. The nine voice
notes were written out on the laptop that night and the owner said on 26 December what was meant where a word was
unclear. They are mostly his questions from before he sent the files, not a list of features; one of them, with the
owner's word of 26 December, became rows MP4a to MP4f: a trainee picks a meal plan themself.

His texts and where each went:

| What he wrote, in short | Row |
| --- | --- |
| A place with the meal plans to write notes on the whole plan, not tied to one meal | MP2a, MP2b |
| A Duplicate button with a multiplier, 0.8 or 1.2: "2,000 kcal × 1.2 = 2,400 kcal, 200 g protein × 1.2 = 240 g" | MP1 |
| The workbook's tricks: 1,700 kcal out of the 2,000 plan, or 300 more for 2,300, simply | MP3 (waits) |
| How will the meals be added, and how will they be read? | Answered in chat on 24 December: they are loaded as foods, recipes and four plans; not a row |

His voice notes of 4 December and where each went (what was understood of each one is in
`artifacts/meal-features/voice-notes.md`, outside git):

| What he says, in short | Where it went |
| --- | --- |
| 1. A sentence that stops | Nothing. The owner, 26 December: he had not yet prepared what he meant to say |
| 2 and 9. He does the meals first and sends one day to look at; the file is not finished, so nothing from it goes in yet | Done: the files that were loaded are the later ones, of 16 and 18 December |
| 3. He checked the macros one by one | Each recipe was compared with his sheets at both loads; not a row |
| 4. "We can import them directly, right?" | They are loaded by this project's scripts. A screen where a coach imports a sheet: section 4 |
| 5 and 8. Several standard plans, split by macros (2,000 kcal with 200 g protein, 2,000 kcal with 150 g), a vegetarian one among them. "What do you think?" | Yes: his nine plans are named by calories and protein, and MP1 makes the variants. A vegetarian plan is loaded when he sends one (section 3, line 17) |
| 6. The plans go on the website, and the plan that fits a person comes up for them | MP4a to MP4f |
| 7. Inside a plan a person switches a meal for another | Built before: a meal lists its options and the client picks one (NUT-005). Swapping across meals is left out, on the owner's word of 26 December (section 4) |

## 0. Build status

One row is one chat, in this order. A chat builds the first row that is Open, as section 2 describes it, under the
rules of section 1. The third column is the owner's word: an item it leaves out is not built. A status reads Open,
Done · date · commit, Built, not committed (with what failed), or Waits (the owner opens it).

| Step | What | The owner's decisions and what is left out | Status |
| --- | --- | --- | --- |
| MP1 | Duplicate a meal plan, with a multiplier (web) | A coach duplicates a plan from its card or from the builder, names the copy and picks a multiplier (0.8, 1, 1.2 or a typed one). Every option's servings and the four daily targets are multiplied; the copy opens as a draft only its maker sees until Publish. Left out: scaling only the carbs, and a multiplier for one meal or one day. | Done · 2026-12-25 · a530a16a (no line added to section 3) |
| MP2a | Notes on a meal plan: the server and the builder | One plain text on a plan, up to 4,000 characters, written in the builder as "Notes for your client", kept with each published version. Left out: bold, lists and links; a private note only coaches read. | Done · 2026-12-25 · baecbbff (no line added to section 3) |
| MP2b | The client reads the plan's notes | Assigning a plan copies its notes onto the client's own plan. The client reads them as "From your coach" above their meals, on every day; the coach sees the same text on the client's Nutrition tab. Left out: changing the notes for one client after assigning. | Done · 2026-12-25 · 4c5e360b (no line added to section 3) |
| MP3 | The EZ tricks as the EZ plans' notes | The workbook's "Simple Adjustments" written as the notes of the four EZ plans and loaded. It is the trainer's content, outside git, and it writes to `tbgym_demo`: the owner's chat does it, not the runner. | Waits (the owner opens it) |
| MP4a | The house offers meal plans to its trainees (server and the staff's screen) | In TB Gym's own space, staff put a published meal plan on a shelf for its trainees, with a line on whom it suits and an order, and take it off again. Left out: a kind of diet to filter by; a shelf in a coach's own space. | Done · 2026-12-26 · 9708444c (no line added to section 3) |
| MP4b | A trainee reads the shelf (server), and Pro holds meal plans | The owner, 2026-12-26: a trainee picks a meal plan themself, on Pro and on Max. Every trainee reads the shelf, with how far each plan is from their own target and which is closest. The demo's Pro covers food. Left out: a price change (none). | Done · 2026-12-26 · 1c476312 (no line added to section 3) |
| MP4c | A trainee starts a meal plan (server) | Start makes the trainee's own copy from today until their paid plan ends, 12 weeks at most, the plan's days repeating, with the plan's own daily target as the day's. It needs the trainee's worked-out target and refuses a plan under the lowest TB Gym goes for them. Left out: a trainee declaring allergens; carrying a plan over a renewal. | Done · 2026-12-26 · 682ae767 (1 line added to section 3) |
| MP4d | A trainee stops a meal plan, and what the coach sees (server and the coach's tab) | Stop keeps the days already logged and frees the rest; the next plan starts on the first free day. A Max trainee's coach sees the pick marked as the trainee's and can end it to give their own. Left out: changing the meals of a running plan. | Done · 2026-12-26 · 277310dc (no line added to section 3) |
| MP4e | The shelf and a plan's page on Food (web) | From Food a trainee opens "Meal plans": the closest plan first, a page for each plan with a sample of its days, and Start. Free reads the shelf and what Pro adds. Left out: swapping a meal across the day (the owner, 2026-12-26); a recipe's ingredients before a start. | Done · 2026-12-26 · 40ef08f0 (1 line added to section 3) |
| MP4f | The running plan on Food, Stop, and Pro's words (web) | Food shows the plan that runs, its last day and Stop, and Start again once it ended. Pro's line on every screen says programs and meal plans. | Done · 2026-12-26 · 0837759e (no line added to section 3) |
| MP5 | The trainer's plans on the demo's shelf | His nine plans and the four EZ plans offered to trainees in `tbgym_demo`, each with his line on whom it suits. It is his content and it writes to the demo database: the owner's chat does it, not the runner. | Waits (the owner opens it) |

## 1. How a row is built

**Where.** On the plan runner (`-Plan meals`), one fresh chat a row. The chat commits its row once its checks pass
and records the commit in the row's status in a second small commit. Nothing is pushed: the owner pushes
(their word of 24 December 2026).

**Alone, and reading little.** A chat uses no Workflow tool and starts no subagents. It reads sections 0 and 1, its
own row in section 2, AGENTS.md, the rules and ADRs its row names and the files its row names. A row from MP4a to
MP4f also reads the part "MP4 · A trainee picks a meal plan", which stands before them in section 2. It does not
read the other rows, the trainer's files or the other plans.

**Tests** (the owner, 2026-12-20: far fewer on small fixes; for a row this replaces AGENTS.md's "add Vitest
coverage" and its full backend suite):

- A web row (MP1, MP4e, MP4f) writes the tests its section names and no others; MP1 adds no new spec file. It
  changes an existing test only where its change makes that test fail, so the test says the new behaviour.
- A server row (MP2a, MP2b, MP4a to MP4d) writes the tests its section names and no others. One case each, no
  case per wording, no matrix. Its screens get no new Vitest. The cases a row names on who may reach a route
  (another workspace, the wrong role, the wrong tier) are never dropped to save time.
- Never the whole backend suite or the whole of Vitest in a row. Once at the end: a row that changed server code
  builds the backend, runs the domain and architecture test projects whole (seconds) and the integration test
  classes it added or changed plus every class that calls an endpoint, service or table its diff changed, inside
  Start/Stop-TbGymTestPostgres with a container name of its own. A row that changed web code runs `format:check`,
  `lint`, the production build, the Vitest spec files of the code it changed, and the mocked Playwright spec files
  that mention a word or selector it changed (search `src/web/e2e` for them). A failure an earlier row left is
  fixed first, in its own commit.
- Always `git diff --check`.

**One live pass a row.** On a copy from the scratch-app skill (`.claude/skills/scratch-app/SKILL.md`), named after
the row and started early, since the first copy of a day takes about twelve minutes; stopped at the end. Never the
owner's API (5134), web (4200) or the `tbgym` and `tbgym_demo` databases. Each changed thing is looked at once at
390 × 844 and once at 1440 × 900, in light, and in dark only where the row adds or changes a colour. One or two
stills an item in `artifacts/meal-features/<row>/`, each looked at once. No sweep of other screens.

**No mockups, and no new look.** A row uses the kit and the tokens as they are, and writes a new screen part the
way the part beside it is written.

**Choices the row leaves open.** A technical question is the chat's. A word or a layout the row does not give is
written the way the screen beside it is written, and gets no line anywhere. A choice that changes what a coach or a
client can do or see is built the way closest to the row and listed in section 3 (the row, the question, what was
built, the other way, a recommendation). A new money rule, legal wording or work outside the row is left out and
listed there. No chat stops the run for a decision.

**Rules every row keeps.** A rule that changes is updated in a few lines of `docs/DOMAIN-RULES.md`; no row here
writes a new ADR, and MP4b alone adds a dated paragraph to ADR 0045, since the owner changed the food ladder on
26 December 2026. A contract change regenerates the web's API client with `npm run api:generate`, never by hand (the
note `openapi-regeneration-port` holds its trap). The first download was 482.70 kB after DR1, against a 520 kB error
budget (510 kB warning): a row that changes web code measures it before and after and names both numbers; the
meal-plan pages are lazy, and new code for them stays in their lazy files. Every new sentence goes through the
app's translation marks like the ones beside it. A coach may write in Arabic: text a person typed is shown with
`dir="auto"`. A plan's notes are a coach's free text about a client's food and may hold health details: they never
go into a log, an analytics event, an exception or a notification. Which meal plan a trainee picked, and their
target beside it, are about their health too: a log line names ids and codes only. A row too big for one chat is
split, the first part built and the rest left Open. The report is short: what changed for coaches and clients, the tests run and
their result, what was not done or not verified, where the stills are.

## 2. What each row builds

### MP1 · Duplicate a meal plan, with a multiplier (web)

**Why.** The trainer builds one plan, 2,000 kcal, and wants the 1,600 and the 2,400 from it without building them
again: "press Duplicate and set a multiplier, 0.8 or 1.2; 2,000 kcal × 1.2 = 2,400 kcal, 200 g protein × 1.2 =
240 g". His workbook's rule is that the multiplier goes on every ingredient of a meal. In the app a meal's option
is a recipe and a number of servings, and the client's amounts are the recipe's ingredients times those servings
(NUT-006), so multiplying the servings multiplies every ingredient.

**Today.** A plan can only be built by hand. The builder copies a day or a week inside one plan and nothing copies
a plan. No server change is needed: a new plan is already a draft made by `POST /api/nutrition/meal-plan-drafts`
with the plan's content and no plan id (NUT-013).

**Build.**

- One sheet, "Duplicate meal plan", in a lazy file of its own beside the builder's other sheets
  (`src/web/src/app/features/nutrition/`), opened from two places:
  - the list (`meal-plan-list`): a small menu on each saved plan's card with "Duplicate…". The card is one
    stretched link, so the menu sits above it and a press on it never opens the plan. It copies the plan's newest
    version (`MealPlanTemplateSummary.versionId`, read with `getVersion`). A draft card gets no menu;
  - the builder (`meal-plan-builder`): "Duplicate…" beside Versions. It copies the plan as it is on the screen,
    after any pending save has gone through, the way Publish waits for it.
- The sheet asks for:
  - the copy's name, filled in as "<name> × 1.2" (for 1: "<name> (copy)"), following the multiplier until the
    coach types in it; 300 characters at most, as the builder's own field;
  - the multiplier: three quick picks, 0.8, 1 and 1.2, and a number box from 0.25 to 3 in steps of 0.05; it
    starts at 1.
- Under them, before the press, what it will do: the daily target's calories, protein, carbs and fat as they are
  and as they will be ("2,000 kcal → 2,400 kcal"), and one line: every option's servings are multiplied too, so
  each ingredient of a meal changes with it, protein included.
- The arithmetic is one pure function in `meal-plan-builder.models.ts` (a plan and a multiplier in, a plan out):
  each option's servings × the multiplier, rounded to two decimals and never below 0.01; calories rounded to a
  whole number; protein, carbs and fat to whole grams; a target not set stays not set. The filled-in fat share
  (`fatShare`, NUT-008) is dropped unless the multiplier is 1, since rounded grams are no longer the split's own.
  Days, meals, their names, the options and their order are copied as they are.
- "Duplicate" creates the draft (`createDraft` with the content, no plan id) and opens it in the builder
  (`/nutrition/plans/new?draft=<id>`). It is a draft like any new plan: only its maker sees it until Publish, and
  the builder's own checks apply (a recipe no longer published, servings above 1,000). The meal editor's servings
  box steps by 0.25: a scaled 0.9 must not be shown as a mistake there.
- When the coach already has 20 new plans not published (`meal_plan_draft_limit`), the sheet says so in the words
  the builder uses for it, and nothing is made.

**Left out.** Scaling only the carbs (his workbook's way to 1,700 keeps the protein: section 4). A multiplier for
one meal or one day. Duplicating a draft from the list. Any server change.

**Test.** One Vitest case in the existing `meal-plan-builder.models.spec.ts` for the function, with his numbers:
2,000 kcal and 200 g protein × 1.2 give 2,400 and 240; servings 1 and 0.75 give 1.2 and 0.9; × 1 changes nothing.

**Live pass.** As a coach whose workspace has a published meal plan (`artifacts/scratch-app/demo-summary.txt` says
who): duplicate from the card at 1.2, read the draft's targets and a meal's servings, publish it and see both
plans in the list; once from the builder at 0.8. Phone and desktop.

### MP2a · Notes on a meal plan: the server and the builder

**Why.** The trainer wants a place with a meal plan to write what holds for the whole plan, not for one meal: how
to use it, what to swap, how to take a little off or add a little. Today a plan has a name, daily targets and its
meals, and no text anywhere.

**Rule (new, NUT-019, a few lines; one clause in NUT-013).** A meal plan carries notes: one plain text of up to
4,000 characters, line breaks kept, no formatting. They are part of the plan's content: a working draft holds them
as typed, Publish keeps them on the new version, trimmed, and an empty text is no notes. A version never changes,
so its notes never change; changing them is a new version, like any other change to a plan.

**Server** (`src/backend/Modules/Nutrition/TB.Gym.Modules.Nutrition/`, `TB.Gym.Infrastructure`).

- `MealPlanDraftContent` (`MealPlanDrafts.cs`) gains `Notes`, optional and last, so a draft stored before reads
  as having none. `MealPlanDraftShape` keeps it as typed and refuses more than 4,000 characters with the field
  `notes`, the way it bounds the other texts.
- `MealPlanTemplateVersion` (`NutritionDomain.cs`) gains `Notes` (null when there are none), set when the version
  is made; `PublishMealPlanDraftAsync` (`NutritionApplicationService.MealPlans.cs`) passes the draft's. Any other
  caller that makes a version passes none.
- `MealPlanVersionView` returns them, so a draft started from a saved version starts with its notes.
- EF: a nullable column of 4,000 characters on the versions table, with a migration. No backfill.
- `npm run api:generate`.

**Web** (`src/web/src/app/features/nutrition/`).

- `MealPlanModel` gains `notes`; `emptyPlan`, `planFromDraft`, `planFromVersion` and `toDraftContent`
  (`meal-plan-builder.models.ts`) carry it. MP1's copy carries a plan's notes unchanged: check it once.
- The builder gets a panel under "Daily target", titled "Notes for your client": a text area that grows with its
  text, 4,000 characters at most with a count once it is near the end, `dir="auto"`, and one line of help: "Your
  client reads this above their meals, on every day of the plan. Write what holds for the whole plan: swaps,
  water, how to adjust a portion." It saves with the draft like the name does, and reads back as typed.

**Left out.** Bold, lists and links. A private note only coaches read (section 3, line 4). The client's screen:
that is MP2b, so until it is built a published note is kept and shown to no client.

**Tests.** Domain, one test: a version keeps its notes trimmed, an empty text is none, 4,001 characters are
refused. Integration, in `R44aMealPlanDraftTests`: a draft with notes publishes and the version reads them back,
and a second version with other notes leaves the first version's as they were; a draft whose notes are too long
is refused with the field `notes`. Who may read or write a draft is unchanged and already tested there.

**Live pass.** In the builder as a coach: type notes with a line break and one line in Arabic, publish, reload,
open Versions: the notes are there as typed. Phone and desktop.

### MP2b · The client reads the plan's notes

**Why.** Notes nobody reads help no one: the plan's notes (MP2a, NUT-019) are written for the client, who must
find them with their meals.

**Rule (NUT-019 gains a few lines; one clause in NUT-006).** Assigning a plan copies the version's notes onto the
client's own plan, with the rest of their copy. The client reads only that copy: a later version of the library
plan, with other notes or none, never reaches a plan already assigned. A plan assigned before this row has none.

**Server.**

- `ClientNutritionPlan` (`NutritionDomain.cs`) gains `Notes`, set in `Assign` from the version
  (`AssignPlanAsync` in `NutritionApplicationService.cs`); a nullable column of 4,000 characters with a migration,
  no backfill. They are copied, never read through the library's tables (NUT-006).
- `ClientNutritionDayView` (`GET /api/nutrition/day`) returns the plan's notes for the client, and
  `ClientNutritionPlanSummary` (`GET /api/nutrition/clients/{clientProfileId}/plans`) for the coach. Who may read
  either is unchanged.
- The demo (`DemoWorkspaceGenerator.Nutrition.cs`): one of its assigned meal plans gets a short note of two or
  three lines, so a scratch copy and the owner's demo show the card.
- `npm run api:generate`.

**Web.**

- The client's "Meals for the day" (`today-nutrition`): a card "From your coach" between Daily targets and Meals,
  on every day of the plan: the text with its line breaks, `dir="auto"`. Longer than about six lines it is
  folded, with "Show all" and "Show less" on a real button. No notes, no card.
- The coach's view of a client, the Nutrition tab (`client-nutrition`): in the "Meal plan" card, under the plan
  that is running or coming, "Notes your client reads" with the same text, folded the same way. Read only.

**Left out.** Changing the notes for one client after assigning. A notice to the client when a plan with notes is
assigned. Notes on a trainee's own food log, which has no plan.

**Tests.** Integration, beside the tests that assign a plan and read the client's day (`R44dRecipesForClientsTests`
shows how): a plan assigned from a version with notes gives the client's day those notes; publishing a newer
version with other notes changes nothing for that client; a plan from a version without notes reads none. Who may
reach the day and the client's plans is unchanged and already tested.

**Live pass.** As the demo client whose plan carries the note, on a phone and on a desktop: the card above the
meals, folded and opened. As their coach: the client's Nutrition tab shows the same text.

### MP3 · The EZ tricks as the EZ plans' notes (waits)

The workbook's sheet "Simple Adjustments" says how to take the 2,000 kcal plan to about 1,700 (dry rice 50 g to
25 g, dry pasta 51 g to 25 g, bread 55 g to 10 g, protein kept), how to add 100 or 200 kcal (rice, pasta, potato
or pita by weight) and that taking Meal D out is a large cut. Once MP2a and MP2b are built these become the notes
of the four EZ plans: the text is agreed with the trainer, added to `artifacts/ez-plan/ez-load.json` and its
loader, and loaded into `tbgym_demo` (the copy on Render on the owner's word). It is content, outside git, and it
writes to the demo database, so the runner does not build it.

### MP4 · A trainee picks a meal plan (read by every row from MP4a to MP4f)

**Why.** The trainer's picture, from his voice notes of 4 December: he makes several standard plans, they go on
TB Gym, and when a person comes the plan that fits them comes up. The owner, 26 December 2026: "a trainee can pick
one", on Pro and on Max, and no swapping of meals across the day. This changes the food ladder of 3 December
(ADR 0045), where a meal plan came with Max alone, given by the coach.

**Today, read in the code on 26 December.**

- Only a coach gives a meal plan. `AssignPlanAsync` (`NutritionApplicationService.cs`) copies a published version
  onto the client as a `ClientNutritionPlan` (NUT-006) and needs three things a trainee alone does not have:
  Nutrition allowed for the client (feature access), an enrollment that covers Nutrition with the whole plan inside
  its dates (`NutritionCoveragePolicy`), and a coach's calculation (`NutritionCalculationSnapshot`), whose numbers
  are the day's targets. A plan covers its days once (`start + DayCount`).
- In the house, Max's plan covers Training, Nutrition, Check-ins and Messaging; Pro's covers Training alone (the
  demo's cast, `HousePlans` in `DemoWorkspaceCast.House.cs`). Nothing stops a Pro plan from covering Nutrition:
  only Max's four are checked (`MaxPlanRule.CoversItsFour`).
- A trainee's Food (`/food`, `features/food/`) is the calorie log, with a target of their own on Pro and Max
  (NUT-016, NUT-017). Its card "Your meal plan" already shows whenever the reader's plan covers Nutrition and opens
  the client's meals (`/nutrition/today`, `today-nutrition`).
- The house's programs already work the way this builds for food, and are the model to write beside: staff offer
  a published program with a line on whom it suits (`HouseProgramListing` in Training's `HousePrograms.cs`,
  TRN-034; the screen `features/training/house-listing-sheet.ts`), and a trainee reads the shelf, starts one and
  stops it themself (`TrainingApplicationService.HousePrograms.cs`, TRN-041; `features/training/house-programs.*`
  and `house-program-page.*`). The Nutrition module references no Training code: it is a model, not a dependency.

**Decided, not to be reopened by a row.**

1. **Who.** A current self-directed trainee of the house (CLI-026) and nobody else. A coach's client in a coach's
   own space, and a client the house invited, keep the coach's assign alone. `FoodLogCallerAsync`
   (`NutritionApplicationService.FoodLog.cs`) already answers who that is: 404 outside the house and to anyone
   else, 403 while no tier grants.
2. **The gate is the Nutrition feature**, as for every meal-plan route (AGENTS.md): a trainee starts a plan while
   a paid plan of theirs covers Nutrition today. "Pro holds meal plans" is the house's Pro plan covering
   Nutrition, which its owner ticks on Pro and the demo's cast does; no price changes. The Nutrition module still
   names no tier; a refusal's words name Pro through `HouseTierNames`, composed in Infrastructure.
3. **The numbers of a picked plan are the plan's own.** Its daily target (calories, protein, carbs and fat) is
   copied onto the trainee's plan when it starts and is the day's target. No coach's calculation is made up for
   it. So only a plan whose newest published version has all four is offered.
4. **How long.** A picked plan runs from its first day through the last day the paid plan covers Nutrition, 84
   days at most, the version's days repeating in order (day 1 again after its last day).
5. **The guards of a trainee's own numbers hold** (NUT-017): no start while numbers are off; a start needs a
   target in force; a plan whose daily calories are under that target's floor is not started.
6. **One plan a day.** The exclusion constraint on a client's plans stays as it is. A trainee does not start over
   days a plan of theirs covers, their own pick or a coach's.
7. **The coach wins on Max.** A Max trainee's coach ends the pick and assigns their own.
8. **No new wording about health or law.** A refusal about the floor uses the words NUT-017 already has; allergens
   are named the way the coach's screens name them, with the line the app already says about them.

### MP4a · The house offers meal plans to its trainees (server and the staff's screen)

**Rule (new, NUT-020, a few lines).** In TB Gym's own space the Owner or a Coach offers a meal plan to the house's
self-directed trainees: one listing a plan, with a line on whom it suits (one line, 1 to 200 characters), an
optional order (1 to 99) and whether it is offered or withdrawn. Offering needs a published version whose daily
target has calories, protein, carbs and fat. The shelf always shows the plan's newest published version.
Withdrawing changes nothing a trainee started. Each change carries the listing's version. Outside the house the
routes answer 404.

**Server** (`src/backend/Modules/Nutrition/TB.Gym.Modules.Nutrition/`, `TB.Gym.Infrastructure`).

- `HouseMealPlanListing`, tenant-owned like every Nutrition entity (TenantId, the global filter, the write guard):
  the plan's id, unique per tenant, the line, the order, offered or not, a row version. Database checks hold the
  line's length and the order's range. One migration.
- Routes in the staff's group (`NutritionEndpoints.cs`), antiforgery as the routes beside them:
  `GET /api/nutrition/house-meal-plans` (each listing with the plan's name, its newest published version's days
  and daily target, whether it is offered, and why an offered plan is not on the shelf when its newest version
  lost a target); `PUT /api/nutrition/meal-plans/{mealPlanTemplateId}/house-listing` with the line, the order and
  the version, which offers, changes an offer, or offers again after a withdrawal; `POST
  /api/nutrition/meal-plans/{mealPlanTemplateId}/house-listing/withdraw`.
- Answers: 404 outside the house and for a plan of another space; 409 `meal_plan_not_published` for a plan with
  no published version; 409 `meal_plan_targets_needed` when its newest published version lacks one of the four
  targets; 409 on a stale version; 400 beside the field for the line and the order.
- Whether the space is the house is read the way Training's listing reads it, in Infrastructure.
- `npm run api:generate`.

**Web** (`src/web/src/app/features/nutrition/`), only while the open membership is the house
(`tenants.selectedMembership()?.isHouse`):

- The menu MP1 put on each saved plan's card (`meal-plan-list`) gains "Offer to trainees…", and once offered
  "Change the offer…" and "Stop offering". The sheet, in a lazy file of its own and written like Training's
  `house-listing-sheet`, asks whom it suits (a count near the end, `dir="auto"`) and the order, checks both as the
  server does, and puts the server's refusal under its field.
- An offered plan's card carries a pill, "Offered to trainees"; one that fell off the shelf says why in a line.
- In a coach's own space nothing changes: no menu item, no pill and no call.

**Left out.** A kind of diet (vegetarian, halal) to filter by: the line says it. A shelf in a coach's own space. A
notice to trainees when a plan is offered.

**Tests.** Integration, one class: the house's coach offers a plan, reads it back, changes it and withdraws it; a
stale version is refused; a plan with no published version, and one without a protein target, are refused; a
coach of another workspace gets 404 on the three routes, with the house's plan id too; a client of the house gets
403. No new Vitest.

**Live pass.** As `houseCoach`: offer the house's meal plan from its card, change the line, stop offering, on a
phone and on a desktop. As `coachLea`, in a coach's own space: the card's menu has no such item.

### MP4b · A trainee reads the shelf (server), and Pro holds meal plans

**Rule (new, NUT-021 begins here; one clause each in SUB-019 and NUT-016; a dated paragraph in ADR 0045).** The
owner, 26 December 2026: a self-directed trainee of the house picks a meal plan themself from the house's shelf,
on Pro and on Max. The gate is the Nutrition feature, which the house's Pro plan now covers (decision 2 above).
Every trainee a tier grants reads the shelf, Free too, so Food can show what Pro adds.

**Server.**

- In the client's group (`/api/nutrition/me`): `GET /api/nutrition/me/meal-plans` and
  `GET /api/nutrition/me/meal-plans/{listingId}`. Who may read: decision 1, through the caller check the food log
  uses. A listing that is withdrawn, off the shelf, or not the house's answers 404.
- The list holds the offered plans whose newest published version has the four targets, in the staff's order
  (none last), then by name. Each one: the listing's id, the plan's name, whom it suits, how many days the version
  has, how many meals its first day has, and its daily calories, protein, carbs and fat.
- The fit, worked out on the server: with a target in force for the caller (NUT-017) and numbers on, each plan
  carries its calories minus the target as shown, and one plan is marked closest (the smallest difference; of two
  equally far, the lower). Without a target, neither. While numbers are off the read says so and lists no plan.
- The read also says whether meal plans are covered for the caller today (Nutrition allowed).
- One plan's page adds: the notes (NUT-019), the allergens its recipes declare, and its first seven days at most,
  each with its meals in order and every option's recipe name, servings and calories. No recipe's method or
  ingredients: those are read from the trainee's own copy after a start (NUT-006).
- The demo: Pro in the cast covers Training and Nutrition (`HousePlans`), and its line names meal plans. The
  house builds two more plans from its meal plan's meals at other servings, near 1,600 and 2,400 kcal beside the
  one near 2,000 (`BuildHouseMealPlanAsync` in `DemoWorkspaceGenerator.House.cs`), and offers the three with a
  line each, so a shelf has a closest plan. An existing test that pinned Pro without food is changed to say the
  new behaviour.
- `npm run api:generate`.

**Docs.** `docs/DOMAIN-RULES.md` as above. ADR 0045 gains one dated paragraph under its decision: on 26 December
2026 the owner let a trainee on Pro or Max pick a meal plan from the house's shelf; the gate for it is the
Nutrition feature, which Pro's plan covers; Max keeps the coach.

**Left out.** Starting a plan (MP4c). Any price. The screens (MP4e).

**Tests.** Integration, one class: a Pro trainee whose plan covers Nutrition reads the offered plans in order and
neither the withdrawn one nor one never offered; with a target in force the differences and the closest plan are
right, and without one there are none; with numbers off no plan is listed; a Free trainee reads the shelf and is
told meal plans are not covered; a coach's client in a coach's own workspace, and a client the house invited, get
404 on both routes; a withdrawn listing's page answers 404.

**Live pass.** No screen changes: on a scratch copy started with `-NoWeb`, read both routes as `housePro` and as
`houseLogsAlone` (Free) with the browser helper's `api()`, and keep the two answers as text files.

### MP4c · A trainee starts a meal plan (server)

**Rule (NUT-021; one clause each in NUT-006, NUT-016 and NUT-017).** A trainee starts a plan from the shelf and it
becomes their own copy, as a coach's assign makes one, with the differences of decisions 3 to 6.

**Server.**

- `POST /api/nutrition/me/meal-plans/{listingId}/start` with `acknowledgeAllergenWarnings`, antiforgery-checked
  and with no key: the plan that runs answers a retry (a second Start of the listing whose plan is running answers
  200 with that plan).
- Its answers, in this order: who may call and the listing, as MP4b's page; 409 `meal_plans_need_pro` while
  Nutrition is not allowed ("Meal plans come with Pro.", worded like the program Start's refusal on Free in
  `TrainingApplicationService.HousePrograms.cs`); then, under a lock on the trainee's profile row so two starts
  queue: 409 `numbers_off`; 409 `target_needed` with no target in force; 409 `meal_plan_under_floor` when the
  version's daily calories are under the floor of the worked-out target in force, in the words
  `own_target_under_floor` uses; 409 `meal_plan_running` when a plan of theirs covers the first day, saying
  whether it is their pick ("Stop it first.") or their coach's and until which day; 409
  `allergen_review_required` exactly as the coach's assign answers it, the acknowledgement kept as an
  `AllergenConflictRecord` (a trainee has no allergens unless the house's coach declared them).
- What it makes, in one transaction: a `ClientNutritionPlan` from the newest published version, under the
  enrollment that grants Nutrition today (`FeatureAccessDecision.EnrollmentId`), from the house's today through
  the day before that access ends (`AccessibleUntilExclusive`), 84 days at most, the version's days repeating in
  order; the recipes and the notes copied as `Assign` copies them; the version's four daily targets kept on the
  plan itself; no `NutritionCalculationSnapshot`. The calculation becomes optional on a client's plan, and a
  database check holds that a plan has a calculation or its own four targets, never both and never neither.
  `NutritionCoveragePolicy` is not loosened: the enrollment covers Nutrition and holds the whole plan. A lifecycle
  event says the trainee started it.
- The reads that join a plan to its calculation give a picked plan's own targets instead: the client's day, the
  coach's list of the client's plans, the day row behind a choice, and the food log's target on a meal-plan day
  (`NutritionApplicationService.cs`, `NutritionApplicationService.OwnTarget.cs`). The coach's list says a plan was
  picked by the client and carries no calculation id for it; the coach's tab keeps working with that, and its
  look is MP4d's. A picked plan's days are meal-plan days to the calorie log (NUT-016), and its daily logs feed
  the weekly move as a Max plan's do (NUT-018).
- The demo: one Pro trainee who has a target in force starts the plan closest to it, so a scratch copy shows a
  running pick.
- `npm run api:generate`.

**Left out.** Stop, and a start on a later day (MP4d). A trainee declaring their own allergens (section 3, line
15). Carrying a plan over a renewal: a renewed trainee starts it again (section 4). The screens.

**Tests.** Domain: a two-day version over five days gives days 1, 2, 1, 2, 1 with their meals; a picked plan
needs all four targets. Integration, one class: a Pro trainee starts a plan and their day reads day 1's meals,
the plan's own targets and its notes; the day after the version's last day reads day 1's meals again; the last
day is the day before the paid plan ends; a retry answers the same plan; Free is refused `meal_plans_need_pro`;
no target, numbers off and a plan under the floor are each refused; a second listing while one runs is refused; a
withdrawn listing answers 404; a coach's client in a coach's own workspace gets 404; the database refuses a plan
with neither a calculation nor its own targets. The existing overlap and coverage tests still pass.

**Live pass.** On a scratch copy: start a plan as a Pro trainee through `api()`, then on a phone `/nutrition/today`
shows the plan's meals, targets and notes, and `/food` says the meal plan covers the day.

### MP4d · A trainee stops a meal plan, and what the coach sees (server and the coach's tab)

**Rule (NUT-021).** A trainee ends a plan they picked. Nothing logged is lost or hidden: the plan ends from the
first of its days with nothing logged on it, today or tomorrow; the days before stay readable with what was
logged, count in the week's totals and feed the weekly move (NUT-018); the days freed go back to the calorie log
(NUT-016) and to the next Start. A lifecycle event says who ended it and when.

**Server.**

- `POST /api/nutrition/me/meal-plans/running/stop` with the plan's version, antiforgery-checked, under MP4c's
  lock. 404 as MP4b's reads, and with no plan of the caller's running; 409 `meal_plan_from_coach` for a plan a
  coach assigned ("Your coach gave you this plan. Ask them to change it."); a plan already ended answers 200
  again with the day it ended from.
- How the plan is ended (a shorter end with the later days gone, or another way) is the chat's, inside the rule:
  the exclusion constraint frees the range, no day with a log is touched, and no read shows a freed day as the
  plan's.
- Start (MP4c) begins on the first free day: today, or tomorrow when today stays with a plan that was ended. Its
  answer and the shelf say which.
- The shelf's read (MP4b) gains the caller's running plan (its name, first and last day, whether they picked it,
  its listing when it is still offered, its version for Stop), the plan that ended last, and the day a Start
  would begin.
- A coach's Cancel of a picked plan (`CancelPlanAsync`) ends it the same way, with the coach's reason; a plan a
  coach assigned is cancelled as before. Assigning over a pick's days is refused by the overlap as today, so the
  coach ends the pick first.
- `npm run api:generate`.

**Web** (`features/nutrition/client-nutrition`, the coach's tab on a client). A picked plan's row says the client
picked it, shows its own daily target where a coach's plan shows the calculation's, and keeps the tab's "Stop this
meal plan", which now ends a pick the way the rule says. Nothing else changes there.

**Left out.** Changing the meals or the dates of a running plan. A notice to the coach when a Max trainee picks
or stops a plan.

**Tests.** Integration, one class: a trainee logs a meal yesterday and stops today: yesterday's day still reads
with its log, today is free, and the week's totals keep yesterday; a stop on a day already logged frees from
tomorrow, and the next Start begins tomorrow; a plan a coach assigned cannot be stopped by the trainee; another
trainee's plan answers 404; the coach's list marks the pick, and the coach ends it and assigns their own.

**Live pass.** As the demo's trainee with a running pick: stop it through `api()` and read `/food` on a phone. As
the house's coach on a desktop and a phone: the trainee's Nutrition tab with the pick marked.

### MP4e · The shelf and a plan's page on Food (web)

**What a trainee gets.** From Food, "Meal plans": the plans TB Gym offers, the one closest to their target first,
a page for each with what a day looks like, and Start. Written beside Training's shelf
(`features/training/house-programs.*`, `house-program-page.*`, `house-program-start-sheet.ts`), in lazy files of
`features/food/`, with routes in `food.routes.ts`.

**Build.**

- **The way in.** Food's card "Your meal plan" (`food-page.html`), shown while the reader's plan covers
  Nutrition, gains "Pick a meal plan" to `/food/plans` while no plan runs. On Free, Food's door to Pro
  (`food-page.models.ts`, the doors) names meal plans among what Pro adds and opens the same page.
- **`/food/plans`, the shelf.** With a target in force: the closest plan first under "Closest to your target",
  saying how far it is ("150 kcal under your target", "On your target"), then the others in the read's order. With
  no target: one line that TB Gym shows the closest plan once their numbers are worked out, with the way into the
  numbers Food already has (`food-target-setup`), and the plans in the read's order. While numbers are off: no
  plan, and Food's own words for numbers off. An empty shelf says so. Each plan is a card: its name, whom it suits
  (`dir="auto"`), calories a day, protein, carbs and fat, "7 days, then it repeats" and its meals a day.
- **`/food/plans/:listingId`, a plan's page.** The same facts, the plan's notes (`dir="auto"`, folded as MP2b
  folds them), the allergens its recipes declare, and the sample: a day picker over the days the read gives, each
  meal with its options as the client's day lists them, without a way to pick.
- **Start.** A sheet says the first day, the last day and why ("until your Pro ends"), and that the day's target
  becomes the plan's. When the server asks for the allergen acknowledgement, the sheet shows its message with the
  tick the coach's assign sheet has (`assign-plan-sheet.ts`). A success opens `/nutrition/today`.
- **Refusals**, in the server's words, each with its way on: `target_needed` to the numbers;
  `meal_plan_under_floor` with Food's link to help (`get-help.ts`); `meal_plan_running` naming the plan that
  runs; `meal_plans_need_pro` with the door to Pro. On Free the page shows the door where Start would be.
- The first download does not grow: every new file is lazy.

**Left out.** Swapping a meal across the day (the owner, 26 December). A recipe's ingredients before a start. A
filter by kind of diet. Stop and the running plan (MP4f).

**Tests.** One new spec file for the shelf's pure model: the closest plan first and the rest in order; the words
for under, over and on the target; no target and numbers off.

**Live pass.** As `housePro` on a phone and on a desktop: the shelf, a plan's page with its sample, Start, and the
day it lands on. As `houseLogsAlone` (Free) on a phone: the shelf with the door to Pro.

### MP4f · The running plan on Food, Stop, and Pro's words (web)

**Build.**

- **Food's card "Your meal plan"** (`food-page.*`), from the shelf's read: while a plan runs, its name, its last
  day and "Open your meal plan"; for a pick also "Stop this plan", and on Max a line that their coach can give
  them one of their own. Once the last plan ended: the day it ended and "Start it again" to its page while it is
  still offered. With none: MP4e's "Pick a meal plan". The line about fasting stays where it is.
- **Stop.** A sheet says what it does in two lines, with the day from the read: the days already logged stay,
  and from that day they log on Food again. It calls MP4d's Stop and shows the server's refusal in its words.
- **On the shelf and a plan's page**: the plan that runs is marked "Your plan". Another plan's page says which
  plan runs and until when, with "Stop it" beside the line; Start opens once nothing runs, and says "Starts
  tomorrow" when the read does.
- **Pro's words.** Pro's line, "TB Gym's programs", becomes "TB Gym's programs and meal plans" in both sources
  (`HouseTierNames` in Subscriptions and `core/i18n/house-tier-names.ts`, SUB-019), and the tests and mocked
  Playwright files that pin the old line say the new one. Food's door on Pro to Max keeps its sentence: a meal
  plan made for you still comes with Max.

**Left out.** Switching in one press. A notice when the plan is about to end. Words on the public homepage.

**Tests.** One case in MP4e's spec file for the card's states: none, a pick running, a coach's plan running, the
last one ended.

**Live pass.** As the demo's trainee with a running pick, on a phone and on a desktop: Food's card, Stop, the
card after it, and Start again. As `houseMax` on a phone: the card with the coach's plan and no Stop. One still
of a screen that shows Pro's new line.

### MP5 · The trainer's plans on the demo's shelf (waits)

His nine plans and the four EZ plans sit in the demo's house and are offered to no one. Once MP4a is built they
are offered with a line each on whom they suit, in his words, and any plan missing one of the four daily targets
gets them from its own days first. It is his content and it writes to `tbgym_demo` (the copy on Render on the
owner's word), so the owner's chat does it with the loaders in `artifacts/meal-plans` and `artifacts/ez-plan`,
not the runner.

## 3. Waiting for the owner

1. **MP1, protein scales too.** Built as he wrote it: × 1.2 takes 200 g of protein to 240 g, and × 0.85 takes it
   down as well. His own workbook reaches 1,700 another way, by cutting only rice, pasta and bread. Recommended:
   keep the plain multiplier now; cutting only the carbs is section 4.
2. **MP1, the copy is a draft.** The copy opens in the builder and is not ready to assign until Publish, so a
   coach reads the scaled numbers first. The other way: publish it at once. Recommended: the draft.
3. **MP1, the multiplier's range.** 0.25 to 3 in steps of 0.05, servings rounded to two decimals, targets to
   whole numbers. Say if he needs finer steps.
4. **MP2, who reads the notes.** Built as notes for the client: the builder's panel says "Notes for your client",
   the client reads them above their meals, and the coach sees the same text. The other way: a note only coaches
   read (how he built the plan, what to change for whom), or both kinds. Recommended: the client's now; a private
   one if he asks for it after using this.
5. **MP2b, one client's notes.** After assigning, the notes cannot be changed for that client; a coach changes the
   plan and assigns it again. Recommended: wait for a coach to ask.
6. **MP3, the tricks.** Waits for MP2a and MP2b, for the trainer's eye on the text, and for the owner's word on
   the copy on Render.
7. **The nine voice notes of 4 December.** Written out on 25 December and answered by the owner on 26 December:
   note 1 does not matter; he does say "vegetarian"; the file of note 9 is one the owner has since passed on;
   swapping across meals is left out; a trainee picks a plan themself, on Pro and on Max. The table at the top
   says where each note went.
8. **Pushing.** This plan's commits stay on the laptop; the owner pushes when they have looked.
9. **Tests.** Section 1 carries over the owner's word of 20 December (far fewer tests on small fixes). Say if it
   does not hold for this plan.
10. **MP4, Pro must cover food in the real house.** "Pro holds meal plans" is Pro's plan covering Nutrition. The
    demo's Pro does. When the real house is set up, its owner ticks Nutrition on the Pro plan; someone already on
    a Pro without it gets meal plans at their next Pro. No price changes. The other way: the code refusing a Pro
    plan without Nutrition, as it refuses a Max plan without its four. Recommended: leave it to the plan.
11. **MP4c, a target first.** A trainee starts a plan only once TB Gym has worked out their numbers (weight,
    height, age and the pace they chose), so the shelf can show the closest plan and refuse one that is too low.
    The other way: anyone on Pro starts any plan. Recommended: the target first.
12. **MP4c, a plan that is too low is refused.** A plan whose daily calories are under the lowest TB Gym goes for
    that person (1,200 kcal for women, 1,500 for men, or what they burn at rest if that is higher) cannot be
    started, in the words their own number already gets. The other way: warn and let them. Recommended: refuse.
13. **MP4c, whose numbers show on the day.** On a picked plan the day's rings are the plan's own target (2,000
    kcal for the 2,000 plan), not the trainee's worked-out target, which may be 2,150. The shelf says how far the
    two are apart. The other way: the trainee's target on the rings. Recommended: the plan's.
14. **MP4c, how long a picked plan runs.** Until the paid plan ends, 12 weeks at most, its days repeating. After
    a renewal the trainee starts it again in one press. A coach's assign still covers the plan's days once.
    Carrying a pick over a renewal is section 4.
15. **MP4c, allergens.** A trainee has no place to say what they avoid; only a coach declares a client's
    allergens. A plan's page lists the allergens its recipes declare, and Start asks for a yes only where the
    house's coach declared one for that trainee. Recommended next: a trainee declares their own, a row of its own.
16. **MP4, the readings.** The lawyer's note of 2 December asks for a lawyer's and a dietitian's reading of Food
    after it is built. A meal plan a trainee picks with no coach now belongs in both readings.
17. **MP5, the trainer's plans on the shelf, and a vegetarian one.** His thirteen plans are offered in the demo
    by the owner's chat once MP4a is built, each with his line on whom it suits. No vegetarian plan is loaded;
    when he sends one it is loaded and offered with a line that says so.
18. **MP4c, a later plan already set.** When the house's coach has set a Max trainee's next meal plan to start
    later, a plan the trainee picks today ends the day before it, so the coach's days stay as they are. The other
    way: refuse the start until that plan has run. Recommended: end the pick before it.
19. **MP4e, the meals page after a start.** Start opens the meals of the day, whose words are written for a coach's
    plan: "See what your coach planned, then log what you ate.", "Targets come from your coach's plan." and "Food
    you log outside your coach's plan will appear here." A trainee on Pro has no coach. Nothing is built for it
    here, since that page is outside this row. Recommended: MP4f words that page for a plan the trainee picked.

## 4. Later, not rows

- **Cutting only the carbs.** "Take 300 kcal off, keep the protein": a tool that changes the rice, pasta, bread
  and potato lines of a plan's recipes and leaves the rest. It needs the trainer's rules for which foods count
  and by how much, and a recipe's ingredients are fixed per version, so it is a design question first.
- **One portion for a whole meal.** A multiplier on one meal of one day, from
  `docs/BUILDERS-AND-EZ-PLAN-2026-12.md`, section 4.
- **A private note for coaches** and **notes for one client**: section 3, lines 4 and 5.
- **Formatting in notes.** Bold, lists and links, once somebody misses them.
- **Swapping a meal across the day.** Lunch for dinner, or any dish in any meal. Left out on the owner's word of
  26 December 2026: a meal already lists its options, and the day's numbers hold only when a swap stays inside one
  meal. If he asks again: between meals built to the same numbers.
- **A coach imports a sheet.** His voice note 4. Today his files are loaded by this project's scripts; a screen
  that reads a workbook needs a fixed sheet layout first.
- **A kind of diet on a plan** (vegetarian, halal) to filter the shelf by, once it holds more than a screenful.
- **A trainee declares their own allergens** (section 3, line 15).
- **A pick carried over a renewal**, and a line on Food when another plan has become closer to a target that
  moved.
- **The coach's side of the same idea.** On the assign sheet, the plans closest to the client's target first;
  and a coach's assign that repeats a plan for several weeks.
