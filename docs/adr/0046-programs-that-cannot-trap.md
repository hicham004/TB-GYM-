# ADR 0046: Programs that cannot trap

Status: accepted, 2026-12-11 (the trainee fix plan's CX20a1; decision D2 of 15 Nov 2026 and section 3's lead's calls
L14 and L147 to L151). The rows after CX20a1 (CX20a2 to CX20b9) add to it.

## Context

A trainee on Pro starts one of the house's programs under the plan that grants today, and the program must end inside
that plan (TRN-011, TRN-034). A four-week plan and a four-week program leave one day to start it, the plan's first, and
nobody is told before paying; a run's second block is the same cliff (the coachless review's L19, the trainee review's
P4). A run's next block opened from the earliest end of the block before it, so after a cancelled plan and block 1
started again, block 2 read as open and was then refused as a second program at once (T24b2). A program whose every
session was done read as "running" until its last day (E5).

## Decision

- **Access stays for the paid period only (D2).** No program outlives its plan and no new money rule is made. A plan is
  sold at least a week longer than its programs; the app warns the staff and tells the trainee, and refuses nothing more
  than it did.
- **The days a plan leaves are a named rule** (`HouseProgramRules` 1.1, SUB-022): `StartDays` = the plan's days − the
  block's weeks × 7 + 1, never below 0, and `ComfortableStartDays` = 7 a constant in code, not a house setting (L14): at
  seven or fewer the plan is tight (`StartsTight`), so D2's week to spare gives eight.
- **Counted against the shortest Pro option on sale**, the one a trainee could ask for that holds Training, read once a
  request in Infrastructure (`HouseProgramPlans.ShortestOnSaleAsync`). Max is never counted: Max's programs are its
  coach's. The staff's list names the option by id, plan name and label, so no screen holds the 7 or picks an option
  itself (L149); the trainee's read names the option and each program's days on every tier, so Free's card says them
  before paying.
- **A run's next block opens after the newest start of the block before it** (L150): the one started last, the later
  end on a tie. The other way was the earliest end, as built until now: it kept a block run long ago from holding the
  next one, but after a cancelled plan it opened block 2 while block 1 ran again, and the trainee read a block that
  could not start. With the newest start, block 1 run again holds block 2 until the new run ends, and the read says
  that day; a cancelled newest start leaves the one before it to decide, and a start whose plan was cancelled still
  counts as ended on the cancel day.
- **A finished program is said as finished** (L151): `running` names only a program still running, `finished` the first
  finished one still holding its days (TRN-013), and Start's refusal for it says "You finished …, and it keeps its days
  until …".
- **A workout left open when its plan stops is finished by the trainee, never closed for them** (CX20a2, L13, TRN-040):
  it takes no more sets, has no deadline and is listed on Upcoming finish-only whatever its day; the shelf's `running`
  says its plan ended, whether it was cancelled and which workout is open, and the Training read says `planClosed`, so
  no screen infers them. Nothing is stored: each read asks the plan, and a resumed plan clears it.
- **Under a cancelled plan the last finish leaves the block open** (CX20a2, E2, L154). A completed block keeps its days
  to its last day (TRN-013), so finishing a cancelled plan's last session held every Start until then. Two ways were
  weighed: leave such a block open, every session done, for the next Start to close as it closes any stranded block;
  or complete it and teach Start to ignore a completed block under a cancelled plan. The first was taken: it keeps one
  rule for what holds days and one place that closes a cancelled plan's block, at the cost of that block reading as
  cancelled, not completed, once the next program starts. It applies only to a block the trainee started from the shelf:
  a coach's program on Max, a paused plan's block (which keeps its days) and every coaching space complete as before.
- **A trainee stops a program they started** (CX20a3, L12, L157, TRN-041): a cancellation with the reason "Stopped by
  the trainee.", taken under Start's lock so a Stop and a Start never leave two programs, refused while a workout of it
  is in progress and asked again of a program already cancelled with the day it was. No pause is built: a pause would
  move a run's dates and the plan's, and the plan runs on its days either way.
- **A block stopped while its plan ran never opens the next** (L159). A block cancelled before its plan was cancelled
  is a stop, whoever stopped it; one cancelled at or after the plan's cancel was stranded by it and counts as ended on
  that day, as before. The other way was to tell them by the cancel's reason: rejected, since words are for people and
  the staff write their own; the two cancel times are already stored.
- **Three starts a house day at most** (L158, `HouseProgramRules` 1.2): each start copies a whole program, so a
  stop-and-start loop is bounded; every start of the day counts, a stopped one too.
- **Trainees read what the house wrote for them** (L160, L161, TRN-042): the listing's own About, at most 600 characters
  of plain text, never the template's description, which is the team's.
- **Trainees get the coaches' max calculator (D18), and a max goes under a key** (CX20a4, L164 to L168, STR-022,
  STR-023): a set's weight × reps gives the estimate (Epley v1) and the training max at 90 %, both recorded as the coach's
  sheet records them, with a preview that records nothing, under a typed max's bounds. Nothing is suggested from the log.
  The key is a column of the max's own row, as Start's is, rather than a table of commands: both writes are small and
  their rows already hold every number sent. It stays optional on the typed route through phase C, so the built screen
  works until CX20b1 sends one.

## Consequences

- The codes Start answers do not change; screens read the new fields from CX20b1 on, and until then fall back to their
  built words. A workout left open under a cancelled plan now makes Start say T16b's "Finish the workout you started in
  … first. Then you can start another program." (L155).
- Nothing is refused at the door for few days to start, and no sale or offer is refused; the booking sheet's day to
  start by, before a plan is booked, is phase D's (CX27).
- Coaches' spaces do not change: the staff's list answers 404 outside the house and the trainee's read is the house's.
- A listing saved before CX20a3 has no About, so its trainees read no description until the staff write one (CX20b9's
  screen); reverting the About migration is refused once a listing holds one.
