# ADR 0042: A trainee corrects their own workouts

Status: accepted, 2026-11-19 (trainee fix plan T9a; decision D5 of 15 Nov 2026). Completed the same day by T9b with
remove and correct.

## Context

A workout of one's own (TRN-033) started by mistake could only be finished empty, and then stayed in history for
good; a typo such as 800 kg for 80 stood as a record for ever. Training history was immutable from Phase 3 (ADR
0007, TRN-008), and that ADR left "completion corrections" to later approved work. The owner decided on 15 November
2026 (D5) that a trainee may discard an unfinished workout of their own, correct a finished one and remove one;
nothing is erased, and a program's workout stays frozen. Every tracker read for the fix plan hard-deletes instead.

## Decision

**Discard (T9a).** A client discards their own workout of their own while it runs: its status becomes `Discarded`
and two columns, `RemovedAtUtc` and `RemovedByUserId`, say when and who. Its rows, sets and notes stay. The
workout guard lets only an `InProgress` row with no session become `Discarded`, never a finished one, and then
refuses every change to it; the exercise and set guards take a change only while their workout is `InProgress`;
a note on a workout out of the record is refused. Database checks keep the status to its values (three, four with
T9b's `Voided`) and the removal columns set exactly when it is out, and only on a workout of one's own. A discarded workout leaves every
read (the partial unique index frees the next start by itself), but still counts in the ten a house day and keeps
the house's mark, so nothing written can be hidden from those limits. Asked again, a discard answers as done.

**One read of a past workout (T9a).** `GET /api/training/me/workouts/{id}` gives the client any workout of theirs,
running or finished, as the player read it, with its summary, its version and what they may do with it now. A
coach's client may do nothing there; the coach's space is unchanged. Where the coach keeps finished programs back
(TRN-031) a finished or stopped program's workout sends what was done alone, so the page never undoes that choice.

**Remove and correct (T9b).** A finished workout of one's own becomes `Voided` with the same columns and keeps when it
was finished; the workout guard lets a finished workout of one's own change only that, its sequence (which must move)
and its update stamps. A ticked set's four actual values (reps, weight, unit, RPE) may change on a finished workout of
one's own, and nothing else of it: the set guard compares the whole new row with the old one carrying just those, and
still asks for reps or a weight. An `AFTER UPDATE` trigger writes the old values, who (the set's update stamp) and when
into `training."WorkoutSetCorrections"`, append-only and never written by the application, and the route moves the
workout's version, so two corrections from one read, or a correction and a remove, leave one. Asked again, a remove
answers as done, and a correction whose numbers already stand writes nothing. Records and last time are worked out on
read, so both follow at once. A max a coach recorded from a set later corrected or removed keeps its own append-only
record (STR-017), and no new max names a removed workout. Amended by ADR 0049 (CX36a2): a correction replaces five values since,
the four and a hold's or cardio set's time, which the trigger keeps too.

**Never.** A program's workout, in the house or any coaching space, is never discarded, removed or corrected: it
is finished, even empty, so its session stays done and the coach's record of the program holds.

## Consequences

- Nothing a trainee logged is deleted; the rows say who took a workout out and when.
- Every read that lists workouts already asks for `Completed` or `InProgress`, so `Discarded` and `Voided` leave them
  with no change; the few status-blind reads (the coach's last workout start, a max's source workout, a note's lock)
  skip a removed workout by its removal columns, which both statuses set.
- A removed workout still counts in the ten a house day, as a discarded one does.
- A share picture already saved is a picture and does not change.
- On screen (T9c): Discard in the player of a running workout of one's own (its menu, or where Finish was while it
  holds nothing), Remove and Correct on the workout's page (`/training/workouts/:id`), each asked in the danger
  colour; a program's workout has no menu anywhere. The screens offer only what the read's actions allow, and
  every write sends the version it read; the server still decides.

## Migration and recovery

`WorkoutDiscard` adds the two nullable columns, the two checks and the note guard, and rewrites the three workout
guards. Its `Down` restores T8's and N9b2's guards and drops the rest while no workout is discarded, and refuses
with "roll forward" once one is (ADR 0040: a rollback is a forward fix). `WorkoutRemoveAndCorrect` (T9b) widens the
two checks, adds the corrections table with its two triggers, and rewrites the workout and set guards; its `Down`
restores T9a's and refuses with "roll forward" once a workout is removed or a set corrected.
