# ADR 0047: TB Gym's offers from the log

Status: accepted, 2026-12-12 (the trainee fix plan's CX21a; the coachless plan's 3.4 and defaults 9, 12 and 20; section
3's lead's calls L249 to L260). The screens are CX21b1 to CX21b3.

## Context

A self-directed trainee of the house is told nothing when the log shows a reason to go further: Pro is on and no program
is chosen, the starter is nearly done, or a lift has stopped moving (the coachless plan's 3.4). Today's Pro card was
worked out in the browser and nothing put it away. The phone kept "Not now" for the fasting ask and the install banner,
so an answer was lost with the phone. No rule said a lift had stalled.

## Decision

- **Offers are cards, never messages.** An offer is one card on Today, read when Today opens (`GET
  /api/training/me/offers`). It is never a notification, an email or a notice in the bell (default 9, NOT-006, NOT-010),
  the staff are told nothing, and the read writes and logs nothing. A card asks once, where the person already is; a
  message would reach someone who did not open the app, which is marketing by any reading.
- **One at a time, in one order** (`TraineeOffers` 1.0, TRN-047, L252): Pro on while a Pro plan grants and no program
  holds days; else on Free the program after the starter, from the starter's last week; else on Free a stalled lift,
  never while a followed starter is unfinished. Nothing on Max (its programs are its coach's) or on no tier (L258).
  Nothing on Free on the day the starter is finished, when the finish names what comes next (L253). The program after
  the starter is the shelf's one order read again (`HouseProgramRules.AfterStarter`, L254), not a mark the staff keep.
- **The stall is a named, versioned rule** (`LiftStall` 1.0, TRN-048, L249 to L251): the newest workout's first lift
  whose last three workouts in the ten most recent hold no record, none started it, and the strongest set is the same.
  It reads the marks `StrengthRecords` 2 gave through the one reader, so a workout that showed a PR is never one of the
  three, and it suggests no weight. The card's words say "three", so another number is a new version.
- **"Not interested" is kept on the server** (TRN-049, L255, L256): an append-only row of a kind, a subject and the
  house's day, one a day, the house's alone, written by an end-state PUT with no key. It holds a Pro plan for good, a
  program for good, and every Free offer for 28 house days, as the install banner stays away for a month. An answer
  belongs to the current profile, so a trainee who comes back may be offered again.
- **Built before the lawyer answers.** The coachless plan's question 6 ("Reminder emails and in-app offers: are they
  service or marketing (Law 81 art. 32)?") is open, an owner's step in section 3. The offers are built under the owner's
  word of 2 December 2026 for features that wait on the lawyer; the answer may narrow them. No email or notice exists to
  take back.

## Consequences

- One read and one write in Training, one table (`training."TraineeOfferAnswers"`), two pure rules in the module, and no
  other module's tables: the read does not ask whether Pro is on sale; the screen holds the starter's offer and a stall
  back then (L257).
- The read asks only what the standing needs, so Pro reads nothing of the starter or the log, Free's quiet time reads
  the answers alone, and the stall costs the same commands for three workouts and for forty.
- The 28 days and what counts as a stalled lift wait for the owner (section 3); either change is a new rule version.
