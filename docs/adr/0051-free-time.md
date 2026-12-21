# ADR 0051: Free time after a coaching plan

Status: accepted, 2026-12-21 (the review fix plan's F11, decision C of 2026-12-20, Toufic's point 16). F11a builds the
server, F11b the screens.

## Context

A coach who keeps a client's access open for a few days after a plan makes a plan priced at 0 and gives it to the
client: a new plan in Plans you sell, a price option nobody buys, and dates typed by hand. Toufic does this often (a
holiday, an injury, a late payment he trusts). No rule said what such days are, so they looked like a sale.

## Decision

- **Free time is a free plan the app makes in one step** (SUB-023): a new dated enrollment at price 0 under the same
  plan, opening the features of the plan it follows, marked with the enrollment it follows and who gave it. It is
  made on a price option of its own (`ProductOffer.IsFreeTime`): the chosen length at 0 in the plan's currency, with
  the plan's features, retired from the start and never put on sale, so ADR 0034's one-active-option slot is untouched
  and Plans you sell never lists it. Nothing is charged, credited or refunded; the plan it follows, its receipts and
  its option do not change (SUB-007, SUB-008).
- **Who and which.** Whoever may start a plan for the client: the Owner, or the client's Coach (ADR 0026); a released
  client's plans take none (ADR 0027). Only after a coaching plan paid in full or free that is running or ended, with
  no later coaching plan booked; never a session pack, never a plan of the house (SUB-019, SUB-020), never while it is
  paused, cancelled, waiting for payment or not yet started. Free time may follow free time.
- **How long and when.** 1 to 28 days, typed as 1 to 28 days or 1 to 4 weeks. It starts the day after the plan's last
  day, or the workspace's today when that day has passed. SUB-004's GiST exclusion stays the judge of an overlap.
- **The command** is `POST /api/commercial/enrollments/{enrollmentId}/free-time` with the length, the plan's version and
  an idempotency key bound to the plan and the length (SUB-011): a retry answers the same row, a changed payload 409.
  It locks the plan's row, so a second free time after the same plan waits and is then refused; a partial unique index
  (one free time not cancelled after a plan) and the exclusion constraint hold the race. Checks keep a free time free,
  never a pack or a tier, on a retired option of at most 28 days, and the triggers keep its marks immutable.
- **Counted as a free plan is today.** It is no sale and no money (SUB-016, SUB-018), the client is active while it
  runs, and a stint goes on through it. **On TB Gym's bill** (ADR 0028) a billable client is anyone with activated
  coverage of a coaching feature in the month, zero-price plans included, so a client on free time stays billable; the
  sheet says so to whoever sees billing.
- **Notices** (SUB-012): "You have free time" in-app once, when it is given; its ending soon and ended in words that say
  free time. The plan it follows says nothing more of its own end: its ending notices still queued are withdrawn, since
  its client may not ask to renew until the free time ends.
- **Renewal** (SUB-014): a plan has run out only once its free time is over. Renew goes by the plan the free time
  follows, through any free time before it: its price option, or the one that replaced it (ADR 0034). The views carry
  that plan and its option, and a renewal links to the free time row it follows (SUB-003).

## Consequences

- One column on offers, two on enrollments, two indexes, two checks, two foreign keys, a guard trigger, the snapshot
  triggers' new columns and the notice vocabulary (migration `FreeTime`); no new table.
- Every read that counts coverage (access, Coach Today, This month, clients started and ended, the bill) reads free time
  as it reads any free plan, with no change.
- A longer limit, or once per plan, is a new rule version (section 3 of the plan). Refunds, credit and a free time that
  moves the plan's own end stay out (SUB-008, SUB-013).
