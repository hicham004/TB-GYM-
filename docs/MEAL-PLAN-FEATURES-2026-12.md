# Meal plan features the trainer asked for, December 2026

Toufic, the trainer partner, sent the EZ Program's diet workbook on 18 December 2026 with a few texts, and nine
voice notes on 4 December 2026. The owner asked on 24 December 2026 for a plan that builds what he wants and for the
plan runner to build it. This file is that plan: section 0 lists the rows in order with their status, section 1
says how a row is built, section 2 says what each row builds, section 3 holds what waits for the owner, and
section 4 what is left for later. Each row is written to stand on its own: a chat needs nothing from his texts.

Where it stands: the EZ meals themselves are in the app since 24 December (`docs/BUILDERS-AND-EZ-PLAN-2026-12.md`,
rows EZ1 and EZ2). What his texts ask for on top was read against the code on 25 December 2026 and none of it
existed: a meal plan had no place for notes, and nothing copied or scaled a whole plan. The nine voice notes are not
in this plan yet: they are being written out on the laptop, and their rows are added once the owner has read what
was understood (section 3, line 7).

His texts and where each went:

| What he wrote, in short | Row |
| --- | --- |
| A place with the meal plans to write notes on the whole plan, not tied to one meal | MP2a, MP2b |
| A Duplicate button with a multiplier, 0.8 or 1.2: "2,000 kcal × 1.2 = 2,400 kcal, 200 g protein × 1.2 = 240 g" | MP1 |
| The workbook's tricks: 1,700 kcal out of the 2,000 plan, or 300 more for 2,300, simply | MP3 (waits) |
| How will the meals be added, and how will they be read? | Answered in chat on 24 December: they are loaded as foods, recipes and four plans; not a row |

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

## 1. How a row is built

**Where.** On the plan runner (`-Plan meals`), one fresh chat a row. The chat commits its row once its checks pass
and records the commit in the row's status in a second small commit. Nothing is pushed: the owner pushes
(their word of 24 December 2026).

**Alone, and reading little.** A chat uses no Workflow tool and starts no subagents. It reads sections 0 and 1, its
own row in section 2, AGENTS.md, the rules and ADRs its row names and the files its row names. It does not read the
other rows, the trainer's files or the other plans.

**Tests** (the owner, 2026-12-20: far fewer on small fixes; for a row this replaces AGENTS.md's "add Vitest
coverage" and its full backend suite):

- A web row (MP1) writes the one test its section names and no new spec file. It changes an existing test only
  where its change makes that test fail, so the test says the new behaviour.
- A server row (MP2a, MP2b) writes the tests its section names and no others. One case each, no case per wording,
  no matrix. Its screens get no new Vitest.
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
writes an ADR. A contract change regenerates the web's API client with `npm run api:generate`, never by hand (the
note `openapi-regeneration-port` holds its trap). The first download was 482.70 kB after DR1, against a 520 kB error
budget (510 kB warning): a row that changes web code measures it before and after and names both numbers; the
meal-plan pages are lazy, and new code for them stays in their lazy files. Every new sentence goes through the
app's translation marks like the ones beside it. A coach may write in Arabic: text a person typed is shown with
`dir="auto"`. A plan's notes are a coach's free text about a client's food and may hold health details: they never
go into a log, an analytics event, an exception or a notification. A row too big for one chat is split, the first
part built and the rest left Open. The report is short: what changed for coaches and clients, the tests run and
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
7. **The nine voice notes of 4 December.** Not heard yet: they are written out on the laptop (the speech model
   was still downloading when this plan was written). The owner reads what was understood and says what was
   meant where a word is unclear; then their rows are added here.
8. **Pushing.** This plan's commits stay on the laptop; the owner pushes when they have looked.
9. **Tests.** Section 1 carries over the owner's word of 20 December (far fewer tests on small fixes). Say if it
   does not hold for this plan.

## 4. Later, not rows

- **Cutting only the carbs.** "Take 300 kcal off, keep the protein": a tool that changes the rice, pasta, bread
  and potato lines of a plan's recipes and leaves the rest. It needs the trainer's rules for which foods count
  and by how much, and a recipe's ingredients are fixed per version, so it is a design question first.
- **One portion for a whole meal.** A multiplier on one meal of one day, from
  `docs/BUILDERS-AND-EZ-PLAN-2026-12.md`, section 4.
- **A private note for coaches** and **notes for one client**: section 3, lines 4 and 5.
- **Formatting in notes.** Bold, lists and links, once somebody misses them.
