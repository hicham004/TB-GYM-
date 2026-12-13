# ADR 0050: Unsent sets on the phone

Status: accepted, 2026-12-13 (the trainee fix plan's CX34a; the owner's Q13 (a) of 13 December 2026; section 3's lead's
calls L385 to L398). CX34a builds the server half; CX34b1 to CX34b3 build the phone's.

## Context

A gym floor often has no signal. With none, a ✓ or an added set could not be sent again safely: a second send either
wrote twice (an add made two sets) or, once the first had landed and moved the workout's version, was refused as a
change made elsewhere, and the phone could not tell those apart without reading the workout again (the coachless
review's L42 and B15). TB Gym has no service worker, on purpose (the UI plan's R2.5c), so the app does not open with no
signal. The set's write is one route shared by every coaching space: a coach's client's ✓, a trainee's in the house and
a Max trainee's on their coach's program all go through it. The phone rule (CLI-019, Q8 (a)) says what may be kept on a
phone and when it goes.

## Decision

- **Keys on three routes, a replay at any version** (TRN-058). The set's write, and Add set and Remove set of a workout
  of one's own, take an optional idempotency key bound to the command's fingerprint, which leaves the version out. The
  same command under a spent key writes nothing and is answered as the workout reads now, before Training's 403, a
  closed plan's 409 and a finished workout's, since the write it repeats is done; another command under it is refused
  (409 `idempotency_conflict`). One transaction holds a row lock on the workout, reads the key under it, and saves the
  key with its write, so a refusal keeps none. Spent keys sit in `training."WorkoutSetCommands"`, append-only.
- **Nothing else takes a key.** Starting, a swap, an exercise added or removed, the note, Finish, discard, remove and a
  correction are sent only with a signal.
- **The phone keeps unsent set writes** (CX34b1 to CX34b3): under the phone rule, until TB Gym answers them, sent again
  by itself when the signal returns, dropped at sign-out. Still no service worker, so the app does not open with no
  signal, and nothing else is queued. As built in CX34b1 (TRN-059): every ✓ goes through one root queue
  (`SetsWaiting`), answered or not; it outlives the browser at any kept sign-in under its own nameless mark,
  `tb.kept-sets`, a coach's client's included (L392), and a space switch keeps it (L393). CX34b2 starts it from any
  page. CX34b3 (TRN-060) puts Add set and Remove last set of a workout of one's own in the same queue, each under its
  key: an added set is drawn at once under a stand-in id that never leaves the phone and takes TB Gym's id from the add's
  answer (L403); a stand-in whose add was never sent is removed with nothing sent (L404). An exercise added or removed
  and Discard still carry no key: they wait for the queue and, while it still holds something, send nothing (L405).

The other ways were a key column on the set's row, as CX20a4's max holds its key, which a set written many times and a
removed set's deleted row cannot carry, and the version in the fingerprint, which would make every resend after a read
need a fresh key, so the phone could never tell its own earlier send from another tab's.

## Consequences

- A coach's client's player changes too once CX34b1 is built: its ✓ waits and is sent the same way. Coaches' own routes
  and screens do not change.
- A few sets may wait on a shared phone until its sign-out.
- Spent keys are kept for good; no sweep removes them yet. `WorkoutSetCommands` reverts with its table while nothing
  depends on it.
