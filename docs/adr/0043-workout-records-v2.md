# ADR 0043: Workout records v2

Status: accepted, 2026-11-19 (trainee fix plan T12a; decision D10 of 15 Nov 2026). Supersedes ADR 0031.

## Context

Workout record v1 (`ExactRepsLoad`, ADR 0031) was the heaviest load at an exact rep count. The first set at every
rep count was a record, 60 kg × 7 was one right after 60 kg × 8, and the rule could not say that 110 kg × 15 is a
stronger performance than 120 kg × 5, the owner's own example. The owner decided on 15 November 2026 (D10): "PR" is
the strongest set by estimated one-rep max, all-time, from every set the person logged; the most weight ever lifted
gets its own mark, "Heaviest weight"; the estimate's number is hidden on Free. Hevy keeps heaviest weight and best
one-rep max as separate records and gives none on a first-ever log; Ladder's PR is "max weight or highest 1RM
estimate" (the fix plan's section 5).

## Decision

`StrengthRecords` version 2 marks a completed set of at least one rep with one kind, per exercise and per unit:

- **`SetStrength` v1** ranks a set: its load for a single, else load × (1 + reps ÷ 30), reps above 30 counted as 30,
  to three decimals, half away from zero, the division last. Effort does not enter it. It is shown as an estimate and
  never works out a program's weight: Epley v1 keeps its 12-rep ceiling there (STR-005, STR-016, STR-017).
- **PR** (`StrongestSet`): stronger than every earlier set of the exercise in that unit. **Heaviest weight**
  (`HeaviestWeight`): not a PR, but heavier than every earlier set. **Most reps** (`MostReps`): a set with no weight
  (no load, or 0) with more reps than every earlier no-weight set. One mark a set; a tie is never a record; kilograms
  and pounds are never compared.
- "Earlier" is every counted set of the workouts the person finished before this one started, and the sets before it
  in this workout, read in one order (exercises by place, then sets by place). The first workout holding a counted set
  of a line is its starting line and marks nothing on it.
- One function (`StrengthRecords.Of`) answers the set save, the finish summary, the past workout's page, history, the
  share facts, Coach Today and the client page. One reader (`WorkoutRecordsReader`) feeds it grouped bests from the
  database (each lift's heaviest load at each rep count and unit), never every earlier set (E28).
- Each record carries its kind. A PR carries `estimatedMax` (its strength) to staff and to a coach's client always,
  and to a trainee of the house only while they are not held to Free (PRG-015, N9's "no calculations on Free").
- The records lists give, per exercise and unit, the standing PR (the strongest set so far, the starting line's
  included), the standing heaviest weight when its load is above the PR's, or the most reps; twelve exercises.
- Everything is worked out on read. From the day this ships every screen shows records by v2, old workouts included,
  and nothing stored changes; a share picture saved before keeps what it shows. A removed or corrected workout
  changes the records at once (ADR 0042), and removing one can make a later workout a lift's starting line.

## Consequences

A lighter set with many reps can now be the PR, and the heaviest lift keeps a mark of its own. The old list of bests
at each rep count is gone (the lead's call L9); a table of it waits until coaches ask. Records are fewer: a first log
is never celebrated. Since the trainee fix plan's CX04 a first log is said on the finish ("Your starting line", its sets
and its best set), never marked, and the finish counts no "0 records". The contracts keep their names and fields, add
`kind` and `estimatedMax`, and send no load or unit on a Most reps record. The screens followed in T12b: one mark a
set, one line a kind an exercise in a workout's lists, and the estimate in whole units under a PR where the server
sends it (TRN-019). Since CX42a the records list says when every set behind it is one workout's (`startingLineOnly`),
so a newcomer's list can read as their starting line rather than a row of PRs, and each history row names the lines its
workout started; the rule itself is unchanged.
