# Dragging in the builders, and the EZ Program's meals, December 2026

The owner, 24 December 2026: "check the two downloads in downloads that start with EZ_ and also another problem is
the drag and drop in exs program and meal program glitches. i want you to read the files put a plan for applying and
also plan the fix and let it start."

Two jobs that do not depend on each other. Section 0 lists the rows in order with their status, section 1 says how a
row is built, section 2 what each row builds, section 3 holds what waits for the owner, section 4 what is left for
later.

## 0. Build status

| Step | What | What is left out | Status |
| --- | --- | --- | --- |
| DR1 | Dragging in the program builder, Edit weeks and the meal-plan builder (web): nothing on the page moves until you let go; a line shows the exact place; the whole card takes the drop; the page scrolls at its edges; letting go anywhere else changes nothing. | Dragging a meal's options, a day or a week: none can be dragged today, and they keep their buttons. | Done · 2026-12-24 · 24e317ca |
| EZ1 | The EZ Program's meals as a file the app can load: the foods the house lacks, 12 breakfast and dinner meals, 15 lunch and main plates, the shake, and plans for 1,500, 2,000, 2,500 and 3,000 kcal. Proved on a throwaway copy. | Loading them anywhere real (EZ2). Anything the two files do not say (section 3, line 3). | Done · 2026-12-24 · no product code; the load file is outside git |
| EZ2 | The same file loaded into the owner's demo (`tbgym_demo`), and into the test copy on Render. | The copy on Render: it needs its own yes and that copy's password (section 3, line 1). | `tbgym_demo`: Done · 2026-12-24 · 80cd8f91. Render: waits |

## 1. How a row is built

One chat a row, alone. **Tests** follow the owner's word of 20 December 2026 (far fewer on small web fixes): DR1
writes no new spec file; it changes the tests its change breaks, and the two drag tests that exist
(`e2e/program-builder.e2e.ts`, `e2e/meal-plans.e2e.ts`) gain the steps that failed for the owner. EZ1 changes no code,
so it is checked by reading back what was loaded. Checks for DR1: format, lint, build with the first download named
before and after, the spec files of the changed code, the mocked Playwright files that use the builders, then a look
on a `scratch-app` copy as a coach. The trainer's own content stays out of the repository: it lives in
`artifacts/ez-plan/`, which git ignores, as the nine plans of 16 December do in `artifacts/meal-plans/`.

## 2. What each row builds

### DR1 · Dragging in the builders

**What was wrong**, measured on 24 December 2026 in both builders with a real mouse path at 1440 × 900 (the scripts and
their stills are in `artifacts/ez-plan/drag/`):

| What a coach does | What happened |
| --- | --- |
| Holds a meal or an exercise still near the edge of a row | The empty slot jumped back and forth: 10 jumps in 10 small moves (9 px) in 2 of 4 places in a workout and in 2 of 3 places among meals |
| Reads the slot to see where it will land | It was on the wrong side of the pointer in 4 of 14 places in a workout, 3 of 9 among meals |
| Lets go on a meal's name or a workout's name | The recipe went into the meal crossed before it: dropped on Lunch, it landed in Breakfast |
| Lets go outside every meal or workout, or over the library | It was added to the last one crossed instead of nowhere |
| Picks up a tall meal | The day jumped 223 px, so Breakfast aimed under Lunch landed under Dinner |
| Drags to a later week, or to a day off to the right | 12.6 seconds at the bottom edge for week 3; at the right edge the days did not move at all in 12 seconds when the pointer was level with the meals' names |

**Why.** Angular's drag kit (the CDK) rebuilds the lists while you drag: it takes the row out, opens a slot and moves
the slot as the pointer crosses rows. Rows here are of very different heights and the slot is small, so every move of
the slot puts another row under the pointer, which moves it again. It also keeps a row in the last list it crossed
when the pointer is over none, and it scrolls only the list the row is in, at one slow speed.

**What it builds.** One small piece the three screens share, in place of the kit's lists that move:

- The CDK still picks things up (mouse at once, touch after a short hold) and carries them. Its moving lists are off:
  the row stays where it was, faded, until you let go.
- **The whole card is the target.** An exercise goes into the workout under the pointer, its name and its edges
  included, or into the nearest workout of that day; a recipe into the meal under the pointer; a workout into the day
  under it; a meal into the day under it.
- **A line shows the exact place**, between the two rows it will land between. A row is passed at its middle, the one
  next to what you hold as soon as you are on it, so letting go on the next row's name moves it past that row. A recipe
  always becomes a meal's last option (as today), so its line is under the last one. No line where letting go would
  change nothing.
- **Letting go anywhere else, or Escape, changes nothing.** What you were carrying glides back.
- What you carry is a small label beside the pointer (above the finger on a phone), so it no longer hides the target.
- **Scrolling at the edges:** the page up and down, the days left and right, faster the closer to the edge, wherever
  the pointer is level with. It comes up to speed over 0.4 seconds, so a row let go beside an edge does not slip away,
  and it counts the bars that stay put (the top bar, a phone's dock) as the edge.
- The dashed outline of every place that takes what you hold, solid for the one under the pointer, stays as it is
  (critique row B5b), and so does "+, then Add here", which remains the way for a keyboard.

Rules, limits, Undo and what is saved do not change: the line only decides the same "which list, which place" that the
screens already hand to `applyDrop` and `applyPlanDrop`.

**Files.** New `src/web/src/app/ui/drag-board.ts` and one shared style layer; the three builders
(`features/training/program-builder`, `features/clients/program-edit`, `features/nutrition/meal-plan-builder`), their
two libraries and the drag rules in their styles. Loaded with those screens only, never in the first download.

**Done when** each line of the table above behaves: the slot never jumps, the item lands where the line says, a card's
name takes the drop, outside changes nothing, week 3 and day 7 are reached in about two seconds. The mocked drag test
of the program builder, which has failed since November (`docs/TRAINEE-FIX-PLAN-2026-11.md`, "T24c1"), passes.

**As built**, the same mouse paths again:

| | Before | After |
| --- | --- | --- |
| A wavering hand (9 px) | up to 10 jumps in 10 moves | none, in 7 places |
| The place shown against the pointer | wrong in 7 of 23 | wrong in 0 of 22 |
| Let go on Lunch's name, on a workout's name | the meal or workout crossed before it | the one under the pointer |
| Let go outside every meal and workout | added to the last one crossed | nothing changes, as on Escape |
| Breakfast let go under Lunch | landed under Dinner | under Lunch |
| Held at the bottom edge until week 3 | 12.6 s | 1.9 s |
| Held at the right edge until day 7 | 3.2 s over the options, not in 12 s over the names | 0.6 s from either |
| A phone's bottom edge, to the next workout | not measured | 0.6 s |

On the way nothing on the page moves but the scroll; only what took the drop grows. Both drag tests pass, the program
builder's first with its file untouched, then with a step on a card's name and one off the grid added to each; the
program one in the far zone too. The two live specs that drag (`e2e/live/program-builder-publish`, `assign-program`)
pass on a `scratch-app` copy. Longest frame at pick-up and at the drop, development build: under 0.1 s in a program of
12 weeks, about 0.4 s in one of 52, the longest allowed (the browser restyles 572 places at once). Stills:
`artifacts/ez-plan/DR1/`.

### EZ1 · The EZ Program's meals as a file the app can load

**What the two files are.** "EZ Program Diet Plan", a five-page PDF guide and the workbook behind it (ten sheets): a
four-meal day (breakfast, lunch, main meal, dinner) of about 500 kcal and 50 g protein a meal. Breakfast and dinner
share 12 meals; lunch and the main meal share 15 plates (chicken, lean beef, white fish, tuna or shrimp, each with
rice, pasta or potato, vegetables and oil). It shows one worked day at 1,500, 2,000, 2,500 and 3,000 kcal.

**How it fits the app: nothing new to build.** A meal with several options where the client chooses one is what a meal
plan already is, so no code changes. It is applied the way the trainer's nine plans were on 16 December: a load file,
sent through the app's own API as the house's coach.

| In the files | In the app |
| --- | --- |
| 35 ingredients with values per 100 g | 25 are foods the house already has, with almost the same numbers: reused, so a trainee searching foods does not meet two of each. The ten missing ones are added with USDA values and their record named, two of them as stand-ins that say so (white fish, mixed vegetables) |
| A1 to A12, breakfast and dinner | 12 recipes, each with its weights and the guide's own preparation line |
| 5 proteins × 3 carbs, lunch and main meal | 15 recipes, one a plate |
| The 1,500 day (75% portions) | The same recipes at 0.75 of a serving: the client's sheet lists the scaled grams |
| The 2,500 day's larger plates | Two more recipes, with the weights the sheet gives |
| The 3,000 day's shake | One recipe, as a fifth meal |
| One worked day a target | Four plans of seven identical days, every meal offering all its options |
| Weighing rules, "+200 kcal: 55 g more rice", swaps | A plan has no notes, so the weighing rule is in each recipe's method; the adjustments have no home yet (section 4) |

**What to know.** The app counts 4 kcal a gram of protein and carbohydrate and 9 a gram of fat, and never takes a typed
total, so its totals differ a little from the sheet's. The sheet's own faults go into the comparison file. The guide
itself says its numbers are estimates to check against labels before a client uses them.

**Done when** the file loads into the house of a `scratch-app` copy, a second run adds nothing, the check run reads every
food, recipe and plan back with the file's numbers, and a client of that copy sees a day of it on a phone.
`artifacts/ez-plan/comparison.md` lists every meal's numbers in the app beside the sheet's.

**As built.** `artifacts/ez-plan/ez-load.json` holds 35 foods, 30 recipes and 4 plans, made from the workbook by
`work/build.py`; its README says how to load it. On a throwaway copy whose house already had the nine plans, the load
made 10 foods, 30 recipes and 4 plans, a second run made none, and the check run read every number, option, order and
serving back, down to each recipe's grams and method (it also caught every mistake planted in a copy of the file). A
coach of the house gave the 1,500 plan to a trainee on Max: their day offers each option at 0.75 servings, the recipe
lists the scaled grams, and a meal they log counts. DR1's dragging holds on these tall days (54 options): from the
library to Dinner in 3.8 s, the longest frame 67 ms. Stills: `artifacts/ez-plan/EZ1/`.

| Worked day | The sheet | The app |
| --- | --- | --- |
| 1,500 | 1,506 kcal, 153 g protein | 1,477 kcal, 154 g |
| 2,000 | 2,011 kcal, 206 g | 1,970 kcal, 206 g |
| 2,500 | 2,524 kcal, 200 g | 2,495 kcal, 201 g |
| 3,000 | 3,046 kcal, 229 g | 3,048 kcal, 224 g |

22 of the 30 meals are within 4% of the sheet's calories and 3 g of its protein. The eight others are in the comparison:
the shrimp and white fish plates count about 8 g of protein less (section 3, line 4). As with every meal plan, the rings
on a client's day are the client's own targets, so a coach works those out for the same calories before giving the plan.

### EZ2 · Loaded for real (`tbgym_demo` done, Render waits)

**24 Dec 2026, on the owner's yes.** `load-into-demo.ps1` made 10 foods, 30 recipes and 4 plans in `tbgym_demo`'s house,
which now holds 1,324 exercises, 109 foods, 136 recipes and 14 meal plans; the nine plans and the exercises are as they
were. The load brought that database from 120 to 124 migrations, all committed ones. The database before it is in
`artifacts/ez-plan/backup/`, and was restored once to prove it. `/launch fresh` now loads the EZ plans after the nine.
`demo-day.ps1` without `-KeepDemo` still drops `tbgym_demo` and everything loaded into it.

The test copy on Render needs that copy's password and the owner's yes (section 3, line 1).

## 3. Waiting for the owner

1. **EZ2, the copy on Render.** `tbgym_demo` is loaded. Recommended for Render: once the trainer has read
   `artifacts/ez-plan/comparison.md`.
2. **EZ1, the names.** The plans are called "EZ 1,500 kcal" to "EZ 3,000 kcal", and trainees will read those names.
   Say if the program should carry another name.
3. **EZ1, the 2,500 kcal plates.** The files give the larger plate for chicken with rice and chicken with pasta only,
   so lunch and the main meal each offer those two at 2,500. The other plates at that size are the trainer's to
   give; nothing was invented.
4. **EZ1, shrimp and white fish.** The sheet weighs both raw, but gives shrimp 24 g of protein per 100 g, which is
   USDA's number for cooked shrimp, and white fish 23 g, the same as raw chicken. Built: USDA's raw values, 20.1 g and
   18.9 g, so those six plates count about 8 g less than the sheet. The other way is the sheet's own numbers.
   Recommended: keep the raw values, and ask the trainer whether the portion should be about 240 g instead of 200.

## 4. Later, not rows

- **A long list of options on a client's day.** A meal lists every option as a card. The nine plans had three a
  meal; a day of this program has 54, so on a phone it is 11 and a half screens long and dinner starts on the ninth.
  Showing the option chosen, with the others one press away, would make it two or three. Worth drawing first, and
  before trainees get these plans.
- **A note on a meal plan.** Both of the trainer's files carry advice a plan has no place for ("+200 kcal: 55 g more
  dry rice", "add lean chicken"). One text field on a plan, read by the client under the day, would hold it. Since
  25 December 2026 this is rows MP2a and MP2b of `docs/MEAL-PLAN-FEATURES-2026-12.md`, with the trainer's ask for a
  Duplicate button with a multiplier (MP1).
- **One portion for a whole meal.** To make a plan of 75% portions a coach sets the servings of every option one by
  one, 54 fields for a day of this program. The workbook has one number a meal.
