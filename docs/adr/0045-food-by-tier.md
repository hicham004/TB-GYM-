# ADR 0045: Food by tier

Status: accepted, 2026-12-06 (trainee fix plan CX17a; the owner's food ladder of 3 Dec 2026). Changes decision 26 and
C20 ("no food below the paid tiers") and plan-final 3.6's tier table and Q1 (a)'s "no numbers".

## Context

Someone who joins TB Gym alone had no food at all on Free or Pro (the coachless review's L23): a client's food was a
player for a meal plan a coach assigned, gated by the Nutrition feature. On 3 December 2026 the owner set the ladder:
Free keeps a calorie log; Pro and Max also log protein, carbs and fat; Max keeps the coach's meal plan and its daily log
as today. The lawyer's note of 2 December: Food opens once it is built, with the lawyer's and a dietitian's reading after.

## Decision

- The calorie log is a record of its own (`FoodLogEntry`, its once-only `FoodLogEntryRemoval` and the `FoodLogCommand`
  that spent each key), append-only, not a daily log without a plan (L108). A daily log must name a coach's plan day,
  one a date, so a log without a plan would change every meal-plan route and clash with a plan assigned later for that
  date (NUT-016).
- The gate is the house's tier read (`HouseTierReader`, which asks `ICoachingFeatureAccessService` first), not the
  Nutrition feature or a new `CoachingFeature` (L109). Nutrition means a coach's meal plan, and granting it to Free
  would open the meal-plan routes; a new feature would change SharedKernel's enum and every offer's features. The
  Nutrition module takes `FoodLogDetail` (`Calories`, `CaloriesAndMacros`) and never names a tier; Infrastructure maps.
- The food list is the house's own Foods, current versions only, nothing seeded (ADR 0008), and no USDA search for
  trainees (L110): the key, its limits and its licences stay with the staff. A list item copies its version's numbers
  and `ComputedCalories` in proportion (L113) and keeps its macros on every tier; only the read hides them on Free (L111).
- On a day an open meal plan covers, while Nutrition is allowed, the log takes no new item, so each day has one place
  to log (L112).
- Pro's numbers (CX39a, 2026-12-06): Pro and Max also work out a daily target with the app's own maths or keep a
  number of their own (NUT-017, ADR 0008 amended), behind the same door and tier read; Free's read answers 403 and its
  writes 409 `house_numbers_need_pro`. Numbers off is one flag on every tier. The log's read carries the day's target,
  a Max meal plan's own on its days, since the coach's numbers win there.
- Pro's weekly moves (CX39b, 2026-12-06): a worked-out target moves each week from what the log and a Max meal plan's
  daily logs say was eaten and how the weight trend moved (NUT-018), so Pro's numbers read the log Free also keeps; a
  number of one's own never moves, and Free has no target to move.
- Ramadan (CX38b, 2026-12-10; Q14 (a)): while "I'm fasting" is on, on the phone alone, the plate guide's iftar and
  suhoor part is Pro's and Max's with the guide; the target keeps its number and guards, split between iftar and
  suhoor in words only (L140); no line words losing fat; Free's log does not change. Nothing reaches the server.
- A meal plan of one's own (MP4b, 2026-12-26): on 26 December 2026 the owner let a trainee on Pro or Max pick a meal
  plan from the house's shelf (NUT-020, NUT-021), which changes the ladder's "Max keeps the coach's meal plan" alone.
  The gate for it is the Nutrition feature, as for every meal-plan route, and the house's Pro plan covers it once its
  owner ticks Nutrition on it (the demo's does); no price changes and Free gets no Nutrition. Every tier reads the
  shelf, so Food can show Free what Pro adds. Max keeps the coach, whose plan wins over a trainee's pick.

## Other ways

- A daily log with no plan: refused for the reasons above.
- Opening Food to Free through the Nutrition feature, or a new feature: refused (L109).
- A food diary with any number on Free (plan-final §10): overturned by the ladder; Free keeps calories alone.
- Trainees searching USDA themselves: not taken (L110).

## Consequences

Food opens for every self-directed trainee once the screens (CX17b1) ship, with nothing switched on. The food list is
empty until the house's staff add foods, so a trainee types their food until then. No staff route reads the log, so
D6's sentence stays true. Pro's daily target (CX39a, CX39b) and the plate guide (CX17c, shown only where
`macrosShown`) build on it. The photo macro calculator comes later, on Pro and Max, never on Free. A coach's client and
a client the house invited keep the meal plan alone.
