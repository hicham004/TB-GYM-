# ADR 0049: A set may hold a time

Status: accepted, 2026-12-13 (the trainee fix plan's CX36a2; the coachless plan's CX36; the coachless review's L29, L30
and B19; section 3's lead's calls L357 to L362). The screens are CX36b1 and CX36b2. ADR 0048 was never written; the plan
numbers this one 0049.

## Context

Every set was reps and a weight. A plank, a treadmill walk or a bike asked "Load (kg)" and "Reps", and a plank logged as
20 reps became "Plank. Most reps · 20" (B19). CX36a1 gave an exercise its way of being logged (TRN-054); nothing let a
set of a workout hold seconds or minutes, nothing kept a time out of the records, and nothing told the player where
"Plates" belongs.

## Decision

- **One nullable column on the set, shared by every space.** `WorkoutSetPerformances."ActualDurationSeconds"`, whole
  seconds, and the old time on `WorkoutSetCorrections."PreviousDurationSeconds"`. The set and correction routes, which
  every space shares (Q13 (a)), gain one optional field; a coach's client never sends it, so coaching spaces do not
  change.
- **The way is snapshotted on the workout's exercise.** `WorkoutExercisePerformances."LoggedAs"` (`SetLogging`, Training's
  mirror of the library's `ExerciseLogging`, mapped in Infrastructure) is read with the name when the exercise is added
  and never changes (the exercise guard). A program's exercise and a coach's workout's always log reps (a check), so no
  coach prescribes a hold or a walk in this group.
- **Limits by the way, in the domain and the database alike** (TRN-055): reps, no time; seconds, a hold of 1 to 3,600
  with an optional weight and effort and no reps; minutes, cardio of 60 to 36,000 in whole minutes, alone. The set guard
  reads the exercise's way and refuses the rest (23514), its correction branch letting the time change with the four
  values; the correction trigger watches the time too. A check bounds every time at 1 to 36,000, never beside reps, never
  on a prescribed set.
- **Records untouched** (STR-025). Every record already reads sets of at least one rep, so a time ranks nothing, adds no
  volume and has no estimate on any plan (D10). A hold's or a walk's workout counts as any finished workout (TRN-033).
- **Last time by the way.** It keys by the lift and the way it was logged; a timed lift's best is its longest.

The other way was a separate timed-set table beside the set. It would have kept the set's four values as they were but
split every read (the player, last time, history, the correction and its trigger, the guards) into two shapes, and a
set that changed way would have moved tables. One column with checks keyed by a snapshotted way keeps one shape.

## Consequences

- A coach's client's reads gain `loggedAs` (always reps) and `actualDurationSeconds` (always null) and show nothing new;
  a workout of one's own also says `takesPlates` and `bodyweight` from the library now.
- A longest-hold record, a coach writing a hold into a program, a hold's own timer and distance are later work.
- `HoldsAndCardio` adds the three columns and two checks and rewrites the exercise guard, the set guard and the
  correction trigger. Its `Down` restores CX11a2's and T9b's while nothing holds a time or a way other than reps, and
  refuses with "roll forward" once something does (ADR 0040).
