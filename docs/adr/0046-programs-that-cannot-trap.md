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

## Consequences

- The codes Start answers do not change; screens read the new fields from CX20b1 on, and until then fall back to their
  built words.
- Nothing is refused at the door for few days to start, and no sale or offer is refused; the booking sheet's day to
  start by, before a plan is booked, is phase D's (CX27).
- Coaches' spaces do not change: the staff's list answers 404 outside the house and the trainee's read is the house's.
