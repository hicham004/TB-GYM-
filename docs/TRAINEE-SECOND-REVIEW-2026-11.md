# N9: second review of the trainee review

15 November 2026 · repository `124cc0d` · review only, no application changes or commit.

Read alongside [Claude's review](TRAINEE-REVIEW-2026-11.md) and the N9 decisions in
[the notes plan](NOTES-PLAN-2026-11.md#n9--trainees-without-a-coach).

## Verdict

Claude's main conclusion holds: the trainee journey needs repair before paid launch. Its strongest findings
are the stranded paid workout (P5), the pass/program start window (P4), silent payment outcomes and missing
staff work queue (P2/P3), and sign-up recovery (F1/F2). Keep those priorities.

The review is less reliable when it turns limited checks into assurance that the server foundations are
sound, treats approved product rules as bugs, or assumes a clean accessibility scan means a finished screen.
I reproduced four additional defects through the local API and found one more mismatch in the source.
Three were already recorded in the notes plan but did not make it into Claude's findings.

## Additional findings

### R1 · P2 · A workout completed early appears in history under a future date

**Reproduced.** On Sunday 15 November, Ziad started the three-week starter under his paid Pro+ pass, opened
Wednesday 18 November's Day B using N9's permitted early start, and finished it. The history API returned
`date: 2026-11-18` alongside `completedAtUtc: 2026-11-15T07:54:47.325136Z`. An activity already completed today
is presented as having happened three days in the future.

The history projection copies `ScheduledDateSnapshot` directly. The personal-records projection also dates
records from that field; that consequence is source-confirmed, whereas the live reproduction finished an
empty workout and did not establish a PR. The week's completion strip likewise groups program completions
by scheduled date. A weekly schedule can legitimately retain the planned day, but it should be clearly
distinguished from actual training activity. Currently these views use different meanings of a workout's day.

**Source:** [history projection](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Program.cs#L337),
[record date](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Client.cs#L67),
[week projection](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Client.cs#L163).

**Fix direction:** preserve the prescribed date and add/use an explicit actual training day, derived in the
program's time zone under a named rule. Do not overwrite prescription snapshots. Test early and late sessions,
a session across midnight, and an early session across a calendar-week boundary in history and records.

### R2 · P2 · A completed early session remains the next session

**Reproduced in the same journey.** Before completing Day B, `/api/training/me/upcoming` named it as
`nextSession`. After completion it still named the identical session, dated 18 November. N9 added early
completion without updating this query: it selects the earliest visible future session and never excludes
completed executions. The player renders that field as its next-session guidance.

**Source:** [next-session query](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Reads.cs#L68),
[player rendering](../src/web/src/app/features/training/today-training.html#L164).

**Fix direction:** exclude completed sessions when choosing what is next; distinguish an unfinished workout
to resume from a session to start. Add a regression that completes a future session and reads Upcoming again.
The existing early-session integration tests do not assert that transition.

### R3 · P2 · A description presented as being for the team is published to Free trainees

**Reproduced.** I entered a harmless marker, `Internal team draft: second review fixture 2026-11-15`, in a
program description, published it and offered the program in the house. A Free trainee received that exact
description from `/api/training/me/house-programs`, despite having no paid pass. The fixture was then withdrawn.

The builder's placeholder says **"Add a short description for your team (optional)"**. The catalogue returns
the published description verbatim, and publishing does not warn that house trainees will read it. This is an
audience mismatch that can cause accidental disclosure of staff commentary. It is not evidence of a bypass
of tenant authorization: the catalogue is deliberately readable by house trainees.

**Source:** [builder prompt](../src/web/src/app/features/training/program-builder.html#L54),
[catalogue projection](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.HousePrograms.cs#L232).
Already recorded at [notes-plan line 2087](NOTES-PLAN-2026-11.md#L2087); omitted from Claude's findings.

**Fix direction:** make the description's audience explicit in the house's builder and publish preview.
If staff-only commentary is needed, keep it in a separate owned field; do not silently reuse it as sales copy.

### R4 · P2 · Exercise instructions disappear when the person starts training

**Reproduced.** Bench Press has nonempty instructions in the exercise-pool API, but the same lift in Ziad's
program workout has no instructions field. Neither the program-workout nor own-workout exercise contract
carries it. The player screenshots agree: the pool detail has "How to do it", while the player has the name,
sets and controls. The picker adds an exercise but provides no route to its written instructions.

The exercise editor promises **"Clients read this in their workout, beside the demo."** That promise is false.
This matters especially for the self-directed person who needs the instructions while performing the lift.

**Source:** [editor promise](../src/web/src/app/features/training/exercise-sheet.ts#L596),
[program exercise contract](../src/backend/Modules/Training/TB.Gym.Modules.Training/TrainingContracts.cs#L1144),
[own-workout contract](../src/backend/Modules/Training/TB.Gym.Modules.Training/TrainingContracts.cs#L1566).
Already recorded at [notes-plan line 1984](NOTES-PLAN-2026-11.md#L1984); omitted from Claude's findings.

**Fix direction:** make instructions reachable in the player and picker. For assigned programs, preserve the
snapshot boundary: a later library edit must not silently change an assigned prescription. Verify that rule
alongside the screen change, rather than merely fetching mutable library text in Angular.

### R5 · P3 · The demo uploader offers WebP, but the server rejects it

**Source-confirmed; no upload replay.** The exercise sheet accepts `image/webp`, and its failure message even
recommends WebP. The server's media validation accepts JPEG, PNG, MP4 and WebM, with no WebP case. A coach
following the screen's advice can never upload that file successfully. This predates N9 but affects filling
the house's exercise library.

**Source:** [file picker](../src/web/src/app/features/training/exercise-sheet.ts#L348),
[failure advice](../src/web/src/app/features/training/exercise-sheet.ts#L802),
[server formats](../src/backend/Modules/Media/TB.Gym.Modules.Media/MediaAsset.cs#L552).
Also recorded at [notes-plan line 1985](NOTES-PLAN-2026-11.md#L1985).

**Fix direction:** align the file picker and advice with supported formats. Adding a decoder is a separate
decision; the immediate correction requires no new dependency.

## Corrections to Claude's review

| Claim | More precise assessment |
| --- | --- |
| F5: "The first set of every new trainee fails" | A first **weighted** set fails if the trainee did not select a unit. It is a real setup defect, but selecting kg/lb first avoids it, and a reps-only set does not require a load unit. Keep the fix; narrow the claim. |
| F12: almost every set is a PR | The exact-repetition-count record is the explicitly approved [ADR 0031](adr/0031-workout-personal-record-v1.md), rather than an incorrect implementation. Improve the label to explain "best at 7 reps"; changing the definition requires a versioned domain decision. |
| F14: the Coach can open every trainee's workouts | The assigned Coach can read private progress and aggregate exercise/record data, but the direct coach detail endpoint deliberately returns 404 for an own workout. The privacy disclosure concern remains; the capabilities should be described accurately. See [the guard](../src/backend/TB.Gym.Infrastructure/Application/TrainingApplicationService.Reads.cs#L141). |
| F15: account enumeration leaves no trace | Enumeration is real, but the server logs the sanitized refusal reason `existing-account`. It does not log the email, appropriately. See [the log call](../src/backend/TB.Gym.Infrastructure/Application/TraineeSignUpService.cs#L260) and [reason mapping](../src/backend/TB.Gym.Infrastructure/Application/TraineeSignUpService.cs#L844). |
| F15: all four security issues grouped as Medium | The registration attack deserves its own P1 launch gate: an attacker-chosen password can remain valid after the mailbox owner confirms. This is a different impact from alias abuse or enumeration. Verify that the eventual fix also invalidates credentials/sessions established before email ownership was proven. |
| P7: an unpaid tap holds a Max place | An unpaid ask holds the **turn to pay**, not a booked capacity slot. Another trainee cannot mark payment sent, but staff booking is governed by free capacity rather than FIFO. The stalled customer journey is real; describe that distinction when choosing the remedy. See [SUB-021](DOMAIN-RULES.md#L645). |
| P14: internal billing can stop bookings, but its fix is "Later" in section 10 | Resolve the operating policy before taking trainee money. An expiring full discount is a temporary configuration, not a permanent exemption. The owner's billing decision remains required. |

Free starter programs, editable completed workouts, activation on first program start, private custom
exercises and a different Max queue are proposals to change approved rules. They should remain decisions,
not be bundled into a bug-fix instruction. In particular, "one mailbox one place" is not solved safely by
stripping `+suffixes` from every email provider indiscriminately.

## Visual scan

I inspected 13 existing screenshots: phone layouts at 320/390 px, desktop at 1440 px, light and dark,
and enlarged text. These are Claude's saved captures, not a new browser sweep. Fresh browser inspection
was attempted but the computer-use tool stopped because it could not establish the current Windows
browser URL confidently enough to enforce its policy. No substitute browser automation was used.

The visual system is consistent. The weakness is action hierarchy and excessive space given to explanatory
or empty content. These observations are UX recommendations, separately from the reproduced defects above.

| Screen and evidence | Precise critique | Recommendation |
| --- | --- | --- |
| [Empty player](../artifacts/review-trainees/shots/07-player-empty-390.png) | The only filled lime action is **Finish workout**, before a single exercise exists. **Add an exercise**, the action that makes the screen useful, is dashed and secondary. This is stronger than Claude's V5 observation about two competing buttons later. | Make adding the first exercise primary. Treat finishing an empty workout as a secondary recovery action until discard is decided. |
| [Free Training](../artifacts/review-trainees/shots/13-training-free-390.png) | After a workout exists, the illustration, explanation and three setup actions still occupy most of the initial viewport before the finished history. This strengthens V8. | Collapse the first-run explanation after first use and keep a compact start/browse area above history. |
| [My plan at 320 px](../artifacts/review-trainees/shots/39-myplan-light-320.png) | A large Free card comes first, then a full Max card even when Max is full, then Pro+. The attainable paid option and its price are buried. V14 mentions ordering but understates the space problem. | Show compact current access, then comparable paid options with price and distinguishing benefit visible together. Present Pro+ before unavailable Max. |
| [Pool at enlarged text](../artifacts/review-trainees/shots/sweep/free-390-dark-200-_training_pool.png) | Exercises with no demo still reserve a large thumbnail filled only with initials. The placeholder creates scrolling without conveying how to do the exercise. This is separate from the picker's empty 62 px slot in V1. | Use a compact no-demo fallback; keep large media areas for actual media. |
| [Account closure](../artifacts/review-trainees/shots/31-close-account-390.png) | Irreversible **Close my account** uses the same bright positive accent as **Start a workout**; **Keep my account** is less prominent. | Give the destructive operation a distinct treatment, while preserving the explicit password and consequences. |
| [Today at enlarged text](../artifacts/review-trainees/shots/sweep/free-390-dark-200-_.png) | The week labels visibly collide. No sideways scroll is not equivalent to successful text reflow. This confirms V4. | Test legibility and separation, not just document width or automated accessibility output. |

The bottom navigation appearing in the middle of some long full-page captures is not, by itself, evidence
that navigation floats in the middle during normal scrolling. A fresh viewport check is required before
filing that as a layout bug.

## Verification and next step

- The local API on 5481 and Angular on 4481 used Claude's existing scratch database `tbgym_review` and saved
  Release API build. The owner's demo on 5134/4200 and its database were not changed.
- `artifacts/trainee-second-review/early-session.mjs` completed with explicit assertions and saved its
  responses in `early-session.json`. It confirms R1/R2. It added a starter program and one empty completed
  early session to the synthetic Ziad account; these review facts remain in the scratch database.
- `artifacts/trainee-second-review/catalogue-instructions.mjs` completed and saved
  `catalogue-instructions.json`. It confirms R3/R4; the synthetic catalogue fixture was withdrawn afterward.
  Limited negative controls returned 401 anonymously and 403 for a forged tenant header. These controls
  do not establish comprehensive security assurance.
- R5 was checked in source only. Real video playback, expiry of media grants, reduced-motion behavior,
  iPhone keyboard/focus behavior, and production proxy behavior remain unverified here. The saved review
  exercise fixture creates every exercise with `mediaAssetIds: []`, so its screenshot count does not prove
  the advertised clip experience.
- No application code changed, so the full backend and web suites were not rerun. The original review's
  unfinished full-suite run remains unresolved. Whitespace checks passed for tracked changes and this report.
- A suspected account-closure leak through confirmed sign-up rows was rejected: confirmation already clears
  those fields and the database requires it. It is not a finding.

Next: keep the existing launch blockers, elevate the registration attack, and include R1–R4 in the corrective
slices. Verify real exercise media and the corrected screens in a fresh browser pass. Settle business-rule
changes with the owner before putting them into the notes plan; this review opens no roadmap row.
