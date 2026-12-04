# The trainee fix plan, November 2026

On 15 November 2026 two reviews checked how the app handles people who train without a coach (the house's
trainees on Free, Pro+ and Max) and clients left waiting for a coach:
[the first review](TRAINEE-REVIEW-2026-11.md), 63 findings and a comparison with fifteen other products, and
[the second review](TRAINEE-SECOND-REVIEW-2026-11.md), five more defects and seven corrections to the first.
The owner then asked for a fix plan for all of it, with the small details written down and nothing assumed.

This file is that plan. Section 0 says what is built. Before it was written:

- Six readers went through the code of each area and wrote down, file by file, what it does today and the
  smallest correct fix. Their main claims were checked again in the code.
- The commercial apps publish no source, so seven open-source workout trackers were cloned and read instead
  (wger, Liftosaur, LiftLog, workout-cool, Flex, openGym and wger's app), and the help centres and public API
  pages of Hevy, Strong, JEFIT, Boostcamp, Fitbod, Caliber and Ladder were read for the small behaviours. A
  last pass read Whish's own terms, how others take payment by hand, and the published guidance on safe
  sign-up. Section 5 says what was taken from them. Five of the seven are AGPL: ideas only, no code is
  copied.
- The owner answered 22 questions on 15 November 2026, and one more on 17 November 2026 with the go to
  build the first group. Section 3 records every answer.

Section 0 lists the rows in order with their status. Section 1 says how a row is built. Section 2 says what
each row builds. Section 3 holds the owner's decisions, the choices this plan made on its own (each one the
owner can overturn), and what is left out. Section 4 says where every finding went. Section 5 is the evidence
from other apps. AGENTS.md, DOMAIN-RULES.md and UI-REDESIGN-PLAN.md apply to every row.

Ids used here: F, P, S, W, V, X and D are the first review's. SR1 to SR5 are the second review's R1 to R5
(renamed, since R rows belong to the UI plan). E1 to E28 were found while this plan was written; section 4
lists them.

## 0. Build status

One row is one chat, in this order. A chat builds the first row that is Open. The third column is the owner's
word: an item it leaves out is not built. A status reads Open, Done · date · commit, Built, not committed,
Blocked (with the question), or Waits (the owner has not opened its group). A choice a row makes that its
spec did not settle, and an item it leaves out, wait for the owner in section 3.

On 17 November 2026 the owner said go on the first group, T0 to T12b. The rows after it read Waits: the
runner passes over them, and the owner opens a group by saying so.

On 2 December 2026 the owner opened phase A of the coachless plan (section 1 says where it comes from): the group
after T12b, with T18 and T15 moved into it. The rows it absorbs, or sends to a later phase of that plan, read Waits
and say where they went; T16c and T22 still wait for the owner.

| Step | What | The owner's decisions and what is left out | Status |
| --- | --- | --- | --- |
| T0 | Fresh restores build again | Housekeeping, no decision. The SignalR packages go to 10.0.15, which a worktree already tested. | Done · 2026-11-17 · 2aadca3; no lines added to section 3 |
| | **Before any stranger signs up** | | |
| T1a | Sign-up's dead ends · the server | D13: people who confirmed on a full week are let in automatically when places open, oldest first, and emailed. | Done · 2026-11-17 · 592bffc; two lines added to section 3 |
| T1b | Sign-up's dead ends · on screen | D12: no mockups, the owner judges the built screens (every row). | Done · 2026-11-17 · bd73a91; four lines added to section 3 |
| T2a1 | The public form made safe · the server: nothing before the email is proven, one answer, one mailbox | The lead's call: the password is chosen after the email is proven. Left out: nothing. | Done · 2026-11-17 · 17f9e20; five lines added to section 3 |
| T2a2 | The public form made safe · the server: wrong passwords count, the password rule, the changed-password email | L25: no rule about kinds, a list of common passwords, 12 characters. L27: an email when a password changes. | Done · 2026-11-18 · f924cbf; three lines added to section 3 |
| T2b | The public form made safe · on screen | | Done · 2026-11-18 · 668e525; four lines added to section 3 |
| T2c | The coach's sign-up through the same door | D19: the same fix for the coaches' form. | Done · 2026-11-18 · bd7a1d3; five lines added to section 3 |
| T3a | One reader, true words · the server and the one read: the profile read once, Try again, the space's mark, `/me/coach`, the notices | Split from T3 by its chat (2026-11-18). D6 and D11 are T3b's. | Done · 2026-11-18 · c8eb6e9; six lines added to section 3 |
| T3b | One reader, true words · the words on screen | D6: TB Gym's coach may open what a trainee logs, and the trainee is told. D11: the note in a workout is a note to self. | Done · 2026-11-18 · cc46e8d; ten lines added to section 3 |
| T4a | The first run, the unit asked once, the public page · the server: the unit's moment, the load check, the empty library | Split from T4 by its chat (2026-11-18). L2, L3. D7 and every screen are T4b's. | Done · 2026-11-18 · ed7091d; two lines added to section 3 |
| T4b | The first run, the unit asked once, the public page · on screen | D7: one quiet link on the homepage and on sign-in. Left out: pictures on the public page, and "days a week". | Done · 2026-11-18 · f9f9a53; five lines added to section 3 |
| T5a | The player's basics · logging: the set above, ✓ with nothing typed, a far-off weight, the empty player, landing, one accent, the finish screen | Split from T5 by its chat (2026-11-18): items 1 to 7. Items 8 to 15 are T5b's. | Done · 2026-11-18 · 1e617be; four lines added to section 3 |
| T5b | The player's basics · on every phone: the screen reader's line, the wake lock, a logged set's unit, the swipe, the finish question, ×, touch sizes, the boxes' limits | Split from T5 by its chat (2026-11-18): items 8 to 15. | Done · 2026-11-18 · 3eb0af8; four lines added to section 3 |
| T6 | Small fixes on Today, the picker, the library and Progress | | Done · 2026-11-19 · 547422d; four lines added to section 3 |
| T7 | Instructions where the lifting happens | | Done · 2026-11-19 · 5af25ee; four lines added to section 3 |
| T8 | The day a workout was done, and what comes next | The lead's call: every coaching space shows the day a late session was really done. | Done · 2026-11-19 · 207c0c3; five lines added to section 3 |
| T9a | Own workouts: discard, and a past workout's page · the server | D5: a trainee may discard, correct and remove a workout of their own. Nothing is erased. | Done · 2026-11-19 · 8ab1ada; four lines added to section 3 |
| T9b | Own workouts: remove and correct · the server | D5. A program's workout stays frozen. | Done · 2026-11-19 · 8a49a8a; two lines added to section 3 |
| T9c | Own workouts: discard, remove, correct · on screen | | Done · 2026-11-19 · 1b69d78; seven lines added to section 3 |
| T10a | Routines · the server | D9: three saved routines on Free. The number is a house setting. | Done · 2026-11-19 · f7c0821; seven lines added to section 3 |
| T10b | Routines · on screen | | Done · 2026-11-19 · 72560c1; seven lines added to section 3 |
| T11a | Exercises of one's own · the server: the owner's rows kept out of every other read, the four routes, the cap, where they count, the pool searched by name | Split from T11 by its chat (2026-11-19): items 1 to 4 and 6. D4: private, up to seven. The number is a house setting. | Done · 2026-11-19 · 219870b; seven lines added to section 3 |
| T11b | Exercises of one's own · on screen: the picker's "Your exercises" and its sheet, the library page, the House page's words | Split from T11 by its chat (2026-11-19): item 5 and the small details' screens. D4. | Done · 2026-11-19 · e753456; seven lines added to section 3 |
| T12a | Records by strength · the server | D10: "PR" is the strongest set by estimated one-rep max, all-time. "Heaviest weight" is its own mark. The estimate's number is hidden on Free. | Done · 2026-11-20 · 86e03a8; six lines added to section 3 |
| T12b | Records by strength · on screen | D10. Changes coaches' screens too. | Done · 2026-11-20 · b005eed; nine lines added to section 3 |
| | **The coachless plan, phase A: fixes, true words, the plans' names and a Programs place (the owner's go, 2 December 2026)** | | |
| T18 | The house is not billed | D8: the house is exempt: no invoice, no billing email, never read-only. L33: voiding its invoice with a new one is refused. Left out: the AGENTS.md sentence on read-only workspaces, which waits for the owner in section 3. | Done · 2026-12-03 · 12f708f; six lines added to section 3 |
| CX01 | The first set is never refused | The coachless plan's default 11: kg or lb is asked at the first weighted set, as two drawn plates. L35: "Your gym's plates: kg or lb" for every client. Left out: nothing. | Done · 2026-12-03 · 6484c02; no lines added to section 3 |
| CX02a1 | The payer and staff are told · the server: the trainee's notices in TB Gym's words, email, the checks at sending, the migration | Default 13: the notices say Membership. Q3: no notice names a tier. Left out: the meal-plan notice (CX41). | Done · 2026-12-03 · 187bd48; no lines added to section 3 |
| CX02a2 | The payer and staff are told · the server: the contact, three facts for the screens, money asks under Needs you | D11: the WhatsApp number and its hours are house settings; the contact shows while an ask is open or a Pro or Max plan waits, runs or is to come, never to a blocked trainee (Q2 is not answered, so nothing wider). D14: money asks under Needs you. Left out: T14a items 2 to 4 (CX27). | Done · 2026-12-03 · 4c3aa93; no lines added to Waiting for the owner, one row added to the numbers the admin enters (WhatsApp hours) |
| CX02b1 | The payer and staff are told · on screen: the client regenerated, the tiers' names, the three notices, Needs you, the House page's two settings | Split from CX02b by its chat (2026-12-03): items 1, 5, 6 and 7. Q3: Free · Pro · Max from one source, made here. D14: money asks under Needs you. D11: the WhatsApp number and its hours on the House page. Left out: Membership, Today's line and the Pro card (CX02b2). | Done · 2026-12-03 · d0a46f6; three lines added to Waiting for the owner |
| CX02b2 | The payer and staff are told · on screen: Membership, Today's line, the Pro card | Split from CX02b by its chat (2026-12-03): items 2 to 4. Default 13: My plan reads Membership to a self-directed reader. D11: the contact on Membership. Left out: T14b's booking sheets (CX27); the asking words (CX27, CX28); prices while asks are closed (CX16b); Training's programs button (CX16b). | Done · 2026-12-03 · fc3dba0; three lines added to Waiting for the owner |
| T15a | Trainees shown as trainees · the server: who is a trainee and on which tier on the row and a client's details, Free with no end, the trainees' counts on This month and the month page | Split from T15 by its chat (2026-12-03): item 1, with its tests and the regenerated client. D15: trainees stay in the coaching numbers, with a line of their own. Left out: every screen (T15b) and the starter line under CLI-013 (CX14). | Done · 2026-12-03 · 7b70dae; no lines added to Waiting for the owner |
| T15b | Trainees shown as trainees · on screen: the Tier chip and the lede, a trainee's row, page, Service & access and intake, the trainees' line | Split from T15 by its chat (2026-12-03): items 2 to 7. D15. Q3: Free · Pro · Max on staff screens too. Left out: the starter line under CLI-013 (CX14). | Done · 2026-12-03 · 6c08470; five lines added to Waiting for the owner |
| CX03a | Words for a person with no coach · the plans' names, server and screens: Pro from one source, two scans that keep it so | Q3: Free · Pro · Max, "TB Gym's programs" under Pro and "coached by TB Gym" under Max, `ProPlus` in code, one source on screens and in the server's sentences. Left out: Membership (CX02b), the asking words (CX27, CX28), Max's waiting words (CX40). | Done · 2026-12-03 · 4319e50; no lines added to Waiting for the owner |
| CX03b1 | Words for a person with no coach · on screen: no dead ends, the closed words in the reader's voice, what Max holds | Split from CX03b by its chat (2026-12-03): items 1 to 3. Q3's names. Q2 is not answered and Food waits for the owner's question on what each plan holds (section 3): no Food, WhatsApp or coach's name. Left out: links to Max (switched off, default 20); Today and Me, the leaving words and the player's words (CX03b2). | Done · 2026-12-03 · 5cca104; two lines added to Waiting for the owner |
| CX03b2 | Words for a person with no coach · on screen: Today and Me, the leaving words, the player's words | Split from CX03b by its chat (2026-12-03): items 4 to 6. Q3's names. No Food, WhatsApp or coach's name, and the who-can-see sentence waits for Q2 and for Q9's yes (phase B). L35: the player's plain words in TB Gym's own space only. Left out: links to Max (switched off, default 20), `/about` and `/account`. | Done · 2026-12-03 · 0658457; five lines added to Waiting for the owner |
| CX04 | An honest finish, the note kept | No owner decision: the plan's words ("Your starting line", "1 record"). Left out: the next session's line (CX14), and the coachless review's B21 (its plate half to CX14, its trend line to CX42). | Done · 2026-12-03 · 73ca781; two lines added to Waiting for the owner |
| CX05a | Nothing lost on the gym floor · a save that hangs | No owner decision: honest words that hold under either answer to Q13. Left out: keeping and resending sets with no signal (CX34, Q13). | Done · 2026-12-03 · 88cb9bd; three lines added to Waiting for the owner |
| CX05b1 | Nothing lost on the gym floor · Back: the history kept after a refused Back, and Back closing what is on top of the player | Split from CX05b by its chat (2026-12-03): items 1 and 2, with what the computed resolution asks of the coach dock's More sheet, the builders' draft address and the page's scroll. No owner decision: closing a question is its safe answer, as its × is. Left out: typed numbers waiting while the app is open, and Q8 (a) (CX05b2). | Done · 2026-12-03 · 70d7a51; two lines added to Waiting for the owner |
| CX05b2 | Nothing lost on the gym floor · typed numbers wait | Split from CX05b by its chat (2026-12-03): items 3 to 5. Q8 (a): what is kept follows the account and goes at sign-out, Sign out everywhere, an ended session and another account's sign-in. Left out: typed numbers kept across a reload or a sign-out (CX34, Q13). | Done · 2026-12-03 · b6a4d95; four lines added to Waiting for the owner |
| CX06a | `/train` and its door · the page: pre-rendered, its own preview and picture, phase A's words and the drawn bar | Q3: the lead says "Pro", from the one source. Default 17: the Lebanon line. Left out: tiers, programs and prices below the first screen (round 2, CX11, CX24), a sitemap, and a dark signed-out page. | Done · 2026-12-03 · 9343039; four lines added to Waiting for the owner |
| CX06b | `/train` and its door · the homepage: a line under the hero, the Menu's last item, the facts sentence; the manifest's words; the preloads | Q5 (a), which replaces D7's homepage line; sign-in keeps D7's note. Left out: nothing. | Done · 2026-12-03 · a69667e; three lines added to Waiting for the owner |
| CX07a | The form and email steps fixed · the form: any script's digits, date boxes that move on, an address with a dot, a trap box no filler knows, Arabic names | D19: the coaches' registration takes the same email rule. Default 17: the Lebanon line on the form. Left out: the invite sheet's and a profile's email check, and the profile's phone box (CX45b). | Done · 2026-12-03 · 7838dcf; four lines added to Waiting for the owner |
| CX07b | The form and email steps fixed · the email steps: Check your email, the resend's clock, a used link, the password page, sign-in's and recovery's words | Default 13: "Confirm password" goes wherever a password is chosen from a link or an invitation. Left out: the email's own words (CX25) and reading a reset link early (CX08a, CX08b). | Done · 2026-12-04 · d0223fb; six lines added to Waiting for the owner |
| CX08a | Staying signed in; the way back · the server | Q8 (a): 30 days on the confirming phone, the box shown ticked. Left out: nothing. | Done · 2026-12-04 · 80c4167; no lines added to Waiting for the owner |
| CX08b1 | Staying signed in; the way back · on screen: the password page's box, what stays on this phone and the mark, sign-in's box from the mark, landing on Today, the lock said before it comes, the waiting button | Split from CX08b by its chat (2026-12-04): items 1 to 3, 5 to 7 and 9. Q8 (a): "Keep me signed in on this phone" ticked, "Not your phone? Untick this.", the phone rule; Sign out everywhere exists and now wipes the phone. Left out: the bar at `/` and the reset link read first (CX08b2). | Done · 2026-12-04 · 5fb39ea; four lines added to Waiting for the owner |
| CX08b2 | Staying signed in; the way back · on screen: the bar at `/`, a reset link read first | Split from CX08b by its chat (2026-12-04): items 4 and 8. Q8 (a): the nameless mark brings the bar. Left out: "Open my week" (CX14). | Done · 2026-12-04 · 101925d; two lines added to Waiting for the owner |
| CX09 | The dock never covers a control | No decision asked. The dock takes the page's ground, which overturns the UI plan's see-through host: listed for the owner to judge after the phase. Left out: the client's pages and sheets on a laptop, and the coach's phone dock. | Done · 2026-12-04 · c941d0f; three lines added to Waiting for the owner |
| CX16a | A Programs place and the shelf · the server | Default 5: the plans on sale are read while asks are closed, and nobody can ask before the Whish account exists. Left out: nothing. | Done · 2026-12-04 · 83ea7aa; no lines added to Waiting for the owner |
| CX16b1 | A Programs place and the shelf · on screen: the dock's Programs place, Training's links to the shelf gone | Split from CX16b by its chat (2026-12-04): builds 1 and 2. Programs in the dock for Free and Pro. Max has no Programs place, since their coach's program stays in Training, and Training's links to the shelf go for every reader. Left out: the shelf from today's data, the models and Membership's "Paying opens soon" (CX16b2). | Done · 2026-12-04 · e0e1f2a; no lines added to Waiting for the owner |
| CX16b2 | A Programs place and the shelf · on screen: the shelf from today's data, prices with "paying opens soon" | Split from CX16b by its chat (2026-12-04): builds 3 to 5. Q3: "With Pro". Default 5: "paying opens soon" on the shelf and on Membership, no ask possible. Left out: "Start here", the photo, minutes and promise (CX19); a program's page and Try Day A (CX20); a free start (CX11). | Done · 2026-12-04 · 0f40eb4; one line added to Waiting for the owner |
| CX23a | Count the first weeks · the server | Default 14: counting starts in phase A. L34: the house's Owner alone reads it. Left out: "started from" (CX11). | Done · 2026-12-04 · 4f269bf; no lines added to Waiting for the owner |
| CX23b | Count the first weeks · on screen | The coachless plan's R20, a default: `/train` counted by Plausible, with no cookie, through TB Gym's own address. Left out: percentages and charts. | Done · 2026-12-04 · 722816e; no lines added to Waiting for the owner |
| CX45a | The player's small slips: nothing drawn over the page, the focus ring inside its box, Enter logs a set, two columns on a phone on its side, the place kept while the app is open | No owner decision. Three choices wait in section 3: confirmations heard, not drawn; a phone's Done key logs a set; a program's workout also comes back on the exercise last shown. Left out: the picker on its side (the kit's sheet frame) and "Create account" below a 640 px phone's fold (a long form that scrolls). | Done · 2026-12-04 · 0c8a35d; three lines added to Waiting for the owner |
| CX45b1 | The profile's small slips · a phone of digits, the age said to its reader, a unit switch that empties its box, saving and Edit said as they are, the starting unit kept | L36: a unit switch empties its box and never converts. L37: a new or changed phone needs 7 to 15 digits; a stored one stays until edited. Left out: the filled "Leave without saving" (the kit's look on every leave question, for the owner) and changing the email. | Done · 2026-12-04 · 5fca1ad; three lines added to Waiting for the owner |
| CX45b2 | The profile's small slips · the app's own day in every date field, weights to one decimal, weigh-ins counted plainly | No owner decision. Changes every date field in the app, coaches' and the platform admin's included. Left out: month-first dates outside the profile and Progress (a later words pass) and measurements' decimals (CX42). | Done · 2026-12-04 · 768d2b7; three lines added to Waiting for the owner |
| | **Before any money is taken** | | |
| T13a | Telling the trainee · the server | D11: a WhatsApp number the admin sets shows while an ask is open or a paid plan runs. | Waits · built as CX02a1 and CX02a2 (phase A) |
| T13b | Telling the trainee · on screen | | Waits · built as CX02b (phase A), but for its Training button, which CX16b replaces |
| T14a | The staff's money desk · the server | D14: money asks show under Needs you on the coach's Today. D16: staff book a plan and record its payment in one step, for cash. Left out: voiding a receipt (D17, later). | Waits · item 1 built as CX02a2 (phase A); items 2 to 4 go to CX27 (phase D) |
| T14b | The staff's money desk · on screen | | Waits · item 1 (Needs you) built as CX02b (phase A); the rest (the booking sheets, Start a plan, Free's card and the access panel) goes to CX27 (phase D), where T15 has not already built it |
| T16a | Programs that cannot trap · the server | D2: access stays "for the paid period only". A plan is sold longer than its programs, and the app warns and tells. D18: trainees get the coaches' max calculator. | Waits · folded into CX20 (phase C) |
| T16b | Programs that cannot trap · on screen | | Waits · folded into CX20 (phase C) |
| T16c | Programs that cannot trap · a coach's client | D21: a client may finish a workout left open when their plan ran out. No new sets, nothing new started. Changes every coaching space. Left out: a coach closing it. | Waits · the owner opens this group |
| T17 | One starter program on Free | D1. | Waits · replaced by CX11, the coach's workouts (phase B) |
| T19 | The Whish number, safely | | Waits · the first row of phase D |
| | **Max, before it is switched on** | | |
| T20a | Max by application · the server | D3: an ask for Max holds nothing. Staff offer a place. | Waits · folded into CX40 (phase H) |
| T20b | Max by application · on screen | | Waits · folded into CX40 (phase H) |
| T21 | Max's first day, and a house with no Coach | | Waits · folded into CX41 (phase H) |
| | **Every coaching space, and the house's own numbers** | | |
| T22 | Clients waiting for a coach, and one leak | D20: a waiting client can remind the owner once a week. | Waits · the owner opens this group |
| T23 | The house's numbers and its storage | | Waits · its counting part built as CX23a and CX23b (phase A); its storage part (X6) and E26 wait for the owner |
| T24 | The whole journey again | | Waits · runs at the end of phase B, before the owner's look |

Later, not rows (section 3 says why): voiding a receipt recorded by mistake (D17); a weekly recap, reminders
and a streak; closing a forgotten workout by itself; a "best at each rep count" table; pictures on the public
page; "days a week" in the first run; the app's maths inside Pro; a coach closing a client's abandoned workout (D21 chose the client
finishing it); WebP uploads; a unit per exercise; warm-up sets.

## 1. How a row is built

**Where.** On this laptop, by the plan runner, one fresh chat per Open row, as the notes plan was built:
ultracode on, with at most four readers and one adversarial review of at most four lenses (the owner's limits
of 10 November 2026). Every chat, and every agent it starts, runs on Opus 5.5 at extra-high effort (the
owner, 17 November 2026). The plan was registered in the runner that day: `-Plan trainee` is the default of
`scripts/plan-runner.ps1` and `scripts/start-plan-runner.ps1`, and `docs/ROADMAP.md` names the plan. A row is
never built by a chat that also edits the runner.

**Size.** 65 rows: the 37 written on 15 November 2026, five of them split since, and phase A's 23 new ones. The notes plan's last five rows, on 14 November 2026, took between 1 hour 41 minutes and
3 hours 3 minutes each on Opus at extra-high effort. Its rows cost about 7 points of the weekly limit each at
max effort; the cost at extra-high was not measured. The five groups in section 0 are natural places to stop
and look. The first group made Free ready for a stranger (Done by 20 November 2026). Phase A of the coachless
plan, opened on 2 December 2026, is 25 rows (that plan counts about 20 sessions). The runner stops after
its last row, CX45b2, and runs the full backend suite and Vitest once.

**The coachless plan.** Phase A's rows come from the coachless review of 2 December 2026. The owner's page is the
artifact WNDpQiSV2kBePzbeAnX2JD; the builders' plan is `artifacts/coachless-review/reports/plan-final.md`
(git-ignored, on this laptop), with the testers' and code readers' reports beside it. A row's text in section 2
stands alone: read the plan only to look a finding up. Its finding and rule ids (B1 to B30, L1 to L45, R1 to R28)
collide with this plan's lead's calls and the UI plan's R rows, so a spec writes "the coachless review's B2" and "the
coachless plan's default 11". CX45a, CX45b1 and CX45b2 are this plan's own: small faults the testers found
that the coachless plan gives no row. Each spec names what the rows before it built. Where one of them was split, left
an item out (its line in section 3 says so) or named a thing otherwise, the chat builds on what is there, under the
name it has; it builds a missing piece itself only where its spec says so (T15, CX03a), and otherwise leaves out the
part that needs it and lists that in section 3.
The rows its other phases (B to H) hold are written into this section 0 when the owner opens each phase; phase B
waits for the owner's answer to Q2 and to one more question on what each plan holds of food (section 3).

**What every row keeps.**

- AGENTS.md's rules. The backend is the source of truth and no rule lives only in Angular. Every tenant-owned
  row carries its tenant, and its tests include the unauthorized and wrong-tenant cases. History that AGENTS.md
  names append-only stays append-only. No money rule, price or legal wording is invented by a chat.
- Coaches' spaces do not change unless the row says so. The rows that do say it in their first lines: T2c,
  T4, T5, T6, T7, T8, T9a, T9c, T12a, T12b, T16c and T22, and in phase A CX01, CX03b, CX04, CX05a, CX05b, CX06b, CX07a, CX07b, CX08a, CX08b, CX09, CX16b, CX45a, CX45b1 and CX45b2.
- Everything stays switched off until the owner turns it on. A new house setting starts empty, and its row says
  what empty means. Sign-up, asks and Max open only when their settings are filled (CLI-023).
- The trainee's words. To a trainee on Free or Pro+ the app never says "your coach", "your coaching space" or
  "pool". TB Gym is the one acting ("TB Gym booked your plan"). The exercises are "TB Gym's exercises" or "the
  exercise library". What a trainee pays for is a "plan", never a "pass". A Max trainee keeps the coach words.
  T3 builds the one place that knows who is reading; later rows use it. Since the owner's Q3 (2 December 2026)
  the plans read Free · Pro · Max on every screen and in the server's sentences, each name from one source
  (`core/i18n/house-tier-names.ts` on screens, made by CX02b; `HouseTierNames` on the server, CX03a), and
  `ProPlus` stays the code's name. A self-directed person's My plan reads Membership (CX02b).
- Nothing sensitive (health answers, photos, notes) reaches logs, analytics, exceptions or notice payloads. A
  notice names no plan, price or day (NOT-006).
- The first download is 478.74 kB against a 520 kB limit, after the UI plan's R9 rows (R9.1a moved the coach's
  shell out of it, 515.45 to 475.60 kB; R7.1a had moved the client's bar, 518.79 to 513.89). A web row measures it before
  and after and names both numbers. New trainee code goes in lazy files. A row that would pass 519.5 kB first
  moves trainee-only code out of the first download and says what moved.
- Where a row changes a rule it updates DOMAIN-RULES.md, the ADR or ARCHITECTURE.md in a few lines. A business
  decision of section 3 that changes an ADR is written there by the first row that builds it.
- Today's card and the dock's plate show one day (the UI plan's R7.2b and R7.2c). Since R7.2c the plate is
  Today's one button: the card has no filled link for a session due, a workout begun or one of one's own (its
  workout's name is the link), and a trainee's start card keeps Start a workout beside the quiet plate. A row
  that changes a state of Today's card names the plate's look for it (§5 M0 "Its looks" in the UI plan) and
  keeps the two in step through `ClientDayStore` (`core/client-day`).

**Checks,** in proportion to what changed, as the notes plan's section 1 says and never the whole backend suite
inside a row. A server row builds the backend, runs the domain and architecture tests whole, and runs the
integration classes it added or changed plus every class that calls what its diff changed, inside
`scripts/TestPostgres.ps1` with a container name of its own. A web row runs `format:check`, `lint`, the
production build, the Vitest files of the code it changed, the mocked Playwright specs of the screens it
changed and `git diff --check`. When the run has built its rows, the runner runs the full backend suite and
Vitest once.

**Screens.** No mockups (D12): the owner judges what is built, and judges the coachless plan's phase A in the app
once the whole phase is built (the owner, 2 December 2026). So every new or changed screen gets a live pass on a
fresh demo in a throwaway database of the chat's own, never the owner's API (5134), web (4200) or the `tbgym` and
`tbgym_demo` databases. Stills go to `artifacts/trainee-plan/<row>/` (git-ignored) as the chat's own visual
check, not a gallery for the owner: the chat looks at each one for words that overlap or are cut, sideways scroll,
weak contrast and a control under the dock, which tests miss. A screen a trainee sees: 390 px, 360 px at 200%
text, and dark; a coach's screen: 390 px and 1440 px; each also by keyboard (the coachless plan's default 15). Axe
clean, no sideways scroll, and at 200% no two words
overlap (the first review's sweep passed while day names collided). The report names the stills. The demo's house
has no trainee until T24, so a row signs its own trainees up, as `artifacts/review-trainees/` did (its scripts are
a model, not a dependency).

**Choices.** A technical question is the chat's. A product choice the row does not settle is built the way
closest to section 3 and listed there under "Waiting for the owner" (the row, the question, what was built,
the other way, a recommendation). A new money rule, legal wording or work outside the row is left out and
listed. No chat stops the run for a decision. A row too big for one chat is split (T9a, T9b); the first part
is built and committed and the rest stays Open.

**Commits.** A chat stages only its row's files by explicit path, commits once its checks are green, then
records the hash in its status row in a second small commit. No co-author or "Generated with" lines. It never
pushes; the runner does.

## 2. What each row builds

Paths are short: `Application/` is `src/backend/TB.Gym.Infrastructure/Application/`, `Modules/<Name>/` is
`src/backend/Modules/<Name>/TB.Gym.Modules.<Name>/`, and `features/`, `core/`, `ui/` and `shell/` are under
`src/web/src/app/`. Line numbers are from commit `124cc0d`; a chat reads the code again.

### T0 · Fresh restores build again

**Fixes** X1, in part.

**Today.** `Directory.Packages.props` pins `Microsoft.AspNetCore.SignalR.StackExchangeRedis` and
`Microsoft.AspNetCore.SignalR.Client` at 10.0.13. Advisory GHSA-wr8v-9x5q-ggcm (10 November 2026) names every
version up to 10.0.14, so every fresh restore fails under warnings-as-errors: a new worktree, the Docker
images, the Render copy. The main tree hides it because its restores are no-ops.

**Builds.** Both packages to 10.0.15, in lockstep, and the comment above them. Nothing else.

**Small details.** The full suite has passed on `124cc0d` only in pieces: the runner's final check was cut by
standby on 14 November (2,337 passed, 12 failed across the standby, 259 never ran), and the 271 never-run
methods passed in a worktree the next day. This plan's final check is the first whole run on the final code.

**Tests.** The build; the architecture tests whole; `Phase6B2AMessagingTests`,
`Phase6B2BRealtimeMessagingTests` and `ApiSmokeTests` (154 of 154 on 10.0.15 in the worktree).

### T1a · Sign-up's dead ends, the server

**Fixes** F1, F2, X7 (third part), E17, E22. Decision D13.

**Today.**

- A place is taken when the email is confirmed (`Application/TraineeSignUpService.cs:307-363`). A person who
  confirms on a full week has a confirmed account, a sign-up row that is not finished, and no membership. Only
  `GET /api/auth/register/trainee` knows it (`callerSignUp: "Waiting"`), and not while sign-up is Closed. When
  places open nobody is admitted or told, and finishing asks for the name and date of birth again.
- No route sends a confirmation link again, for coaches either (`Modules/Identity/IdentityEndpoints.cs:19-103`).
  The link lasts one day by the framework's default, which nothing sets. The sweep frees the email two days
  after the form was sent.
- The sweep also drops a confirmed, waiting sign-up two days after the form
  (`Application/HouseAdminService.cs:201-205`), usually before the week reopens (E17).
- `PUT /api/client-profile/me/intake` with no date of birth erases the date sign-up checked
  (`Modules/Clients/ClientProfile.cs:216-221`).
- With the age setting emptied, the profile's age check falls back to 18 whatever age was in force
  (`Application/ClientProfileApplicationService.cs:908`) (E22).

**Builds.**

1. The status read answers for the caller's own waiting row even when sign-up is Closed, and adds
   `waitingUntil`, the house day the row is kept to.
2. Admitting by itself (D13). On its hourly tick the house's sweep (`TraineeSignUpSweepWorker`) admits
   confirmed, waiting sign-ups, oldest confirmation first, while sign-up is open and the week has room, under
   the house lock `CompleteAsync` already takes. Admission uses the name and date of birth the row holds. The
   age is checked again, and a row that fails stays waiting. Each admitted person gets one email through the
   action-mail outbox (a new kind with no token): "Your place at TB Gym is open" / "A place opened and your
   account is ready. Sign in to start training.", with a link to sign-in.
3. `JoinSignedInAsync` uses the row's name and date of birth when the request sends none, so a person who
   comes back before the tick finishes in one tap.
4. `POST /api/auth/confirmation-link`: anonymous, antiforgery, a rate policy of its own (10 an hour per
   address). Body `{ email }` or `{ userId }`. Always `202 { message }`: the same body and the same work (one
   lookup, one mail-request insert) whoever asks. The request names an account only when it exists, is
   unconfirmed, is not blocked and is under its own limit: one every 2 minutes and five a day, counted on the
   existing index `IX_AccountActionMailRequests_Subject_ActionKind_RequestedAtUtc`. A resend restarts a house
   sign-up's sweep clock. Forgot password for an unconfirmed account queues the confirmation link.
5. The link's lifetime is set explicitly, one day, in both composition roots, so "It works for one day" stays
   true.
6. The sweep keeps a confirmed, waiting row for `TraineeSignUps:RemoveWaitingAfterDays` (default 90) from its
   confirmation. That day is what `waitingUntil` returns. Unconfirmed rows go as today.
7. The date of birth stays. `UpdateIntake` refuses emptying it on a self-directed profile, on the self route
   and the staff route: "Your date of birth stays on your profile. Change it if it is wrong." A check
   constraint `CK_ClientProfiles_TraineeBirthDate` (not self-directed, or anonymised, or a date), added
   `NOT VALID` so a row already blanked does not stop the migration. `CreateForHouseSignUp` takes a non-null
   date.
8. `HouseAgeRefusalAsync` reads the age last in force (the newest non-empty change of the setting) when the
   setting stands empty.

**Small details.**

- Admission and a manual join can race. Both take the house lock; the loser finds the membership and answers
  `trainee_already_joined`, which the screen treats as done.
- The week is the house's (Beirut), from the server. A tick that crosses Monday 00:00 admits against the new
  week.
- One email per admission: the outbox key carries the sign-up's id.
- A person who is also a coach's client is admitted the same way and told by the same email.
- CLI-024 said sign-up "stores no waitlist". D13 replaces that sentence: the waiting rows are the list.
- No log line names an email (the existing `existing-account` reason stays as it is).

**Rules and docs.** CLI-024, CLI-025 ("nothing sends a second" goes), ADR 0041, ADR 0021 (a new mail kind),
`docs/GO-LIVE.md:129`.

**Tests.** `N9a1TraineeSignUpTests`: the closed read and `waitingUntil`; a join with no names; two taps at
once; admission oldest first, stopping at the cap, racing a manual join, never while Closed; one email each; a
row past its days removed. `Phase6B3CActionMailTests`: a resend materialises; confirmed, unknown and blocked
accounts answer alike with the same row count; the limits. `N9a1HouseTests`: the date refused on both routes,
the constraint by raw SQL, the age read from the last value in force. `A11aSignUpTests`, `A2SessionTests`,
`A10bApiSurfaceTests`. `N9eAccountClosureTests`: closing an account still empties the date.

**As built** (17 November 2026), for T1b. `GET /api/auth/register/trainee` adds `waitingUntil` (a house date) beside
`callerSignUp: "Waiting"`; while Closed that person gets only `{ status, callerSignUp, waitingUntil }`. The day is the
house date the email was proven plus `TraineeSignUps:RemoveWaitingAfterDays` calendar days. The one-tap finish is
`POST /api/auth/register/trainee` signed in with `email` and `formStamp` and no names or date (the stamp's three
seconds still apply); a tap after the place was given answers 409 `trainee_already_joined`. `POST
/api/auth/confirmation-link` takes `{ email }` or `{ userId }` and always answers 202 `{ message, developmentActionUrl:
null, emailAvailable }`. The email is a workspace notice (`PlaceOpened`, ADR 0027), not account mail. A waiting
sign-up whose account came into the house another way is removed, not admitted. The web client is not regenerated:
T1b does it.

### T1b · Sign-up's dead ends, on screen

**Fixes** F1 and F2 (the screens), V2, V11, V13, X10.

**Builds.**

1. The waiting screen. With no memberships, the dashboard reads the sign-up status. `Waiting` renders a new
   `TraineeWaiting` (built on `app-empty-state`). Anything else, or a failed read, renders today's screen
   unchanged: N9's outline keeps "You are not part of a coaching space right now" as it is for everyone else.
   - Full: "Your place is waiting" / "Your email is confirmed, but this week's places are taken. TB Gym lets
     you in as soon as a place opens, and emails you. Sign-up opens again on {Monday}."
   - Open: "A place is open" / "Your email is confirmed and a place is open now." / "Finish signing up" (one
     tap, no fields).
   - Closed: "Sign-up is closed right now" / "Your email is confirmed, but TB Gym isn't taking new sign-ups at
     the moment. You'll get an email when a place opens."
   - Each ends "We keep your sign-up until {date}."
2. "Send the link again", in four places, with one answer: "If that account is still waiting to be confirmed,
   a new link is on its way. It works for one day."
   - Sign-in, beside "Confirm your email before signing in." (the template never read `needsConfirmation`,
     `features/auth/sign-in.ts:64,114`).
   - Sign-in, a note: "Waiting for a confirmation email? Send it again", to a new `/auth/confirmation-link`
     page with one email field, as forgot-password.
   - The confirm page's error state: "Send a new link", using the link's `userId`, read before the scrub.
   - Sign-up's "Check your email".
3. V2. `app.html:35` hard-codes `data-mode="light"` on the member bar. It becomes
   `[attr.data-mode]="contentMode()"`, and `.brand-mark`'s `color: white` becomes `var(--tb-bg)`
   (`app.scss:136`). `/train` and `/legal` stay light, and so does the bar there.
4. V11. `forget` in `features/train/train-sign-up.ts` also clears the summary's message when it came from a
   field refusal and no server message is left.
5. X10. `logout()` calls `tenants.unload()`, as `expire()` does, so a person with two spaces lands where they
   were. `load()` already drops a space the next account is not in.
6. V13 is the development server, not production: nginx gives a signed-in request `index.csr.html`, titled
   "TB Gym". Add a title assertion to `e2e/built/home-prerender.e2e.ts`; nothing else.

**Small details.** `opensAgainOn` is a house date: print it with `weekdayOf`, and reuse `houseClock`'s line for
a device abroad. The answer line is `role="status"` and takes focus; the button rests 60 seconds. A second tap
on "Finish signing up" answers `trainee_already_joined`: open Today. Once the sweep admits the person, the
waiting screen's next read finds a membership and opens Today.

**Tests.** `dashboard.spec.ts`, `sign-in.spec.ts`, `confirm-email.spec.ts`, `train-sign-up.spec.ts`,
`app.spec.ts`, `auth.store.spec.ts` (the pinned "forgets the space" case changes),
`tenant-selection-persistence.spec.ts`; `train.e2e.ts` at 320 and 390, dark, 200%; `auth.e2e.ts`;
`member-bar.e2e.ts` in dark at 390 and 1440.

**As built** (17 November 2026), for T2b and T2c. "Send the link again" is one component,
`features/auth/confirmation-link-resend.ts` (`[email]` or `[userId]`, `label`), over `ConfirmationLinkSender` and
`ConfirmationLinkApi` in `confirmation-link-sender.ts`, kept out of `ApiClient` and the first download; the page
`/auth/confirmation-link` uses the same sender. Its line is a status region of its own, never inside another one.
Today with no space defers `NoSpace` (`features/dashboard/no-space.ts`), signed in only, which reads the sign-up and
shows `TraineeWaiting` or N9's screen; a read that comes back after signing out changes nothing. The web client is
regenerated (`waitingUntil`, `ConfirmationLinkRequest`). Signing out now keeps `tb-gym.active-tenant`, as an ended
session does; only another account's session or closing the account forgets it.

### T2a · The public form made safe, the server

**Fixes** F15 (all four), E19, E20. The second review makes the first of the four its own launch gate.

**Today.**

- `RegisterCoreAsync` stores the typed password on the unconfirmed account
  (`Application/TraineeSignUpService.cs:486-497`) and confirming only confirms (`882-907`). Someone who
  registers another person's email with their own password can sign in once the real owner opens the link.
- An existing email answers 409 `existing_account_sign_in_required` and a new one 202. The existing branch
  returns before the password is validated, so it is also faster and ignores a weak password.
- A week's places are one per account, so "+tag" aliases of one mailbox can take them all.
- "Close my account" checks the password with no lock check and no failed-attempt count
  (`Application/AccountClosureService.cs:122-125`). `change-password` does the same
  (`IdentityEndpoints.cs:403`) (E19).
- The form's legal ticks are recorded before the mailbox is proven (`TraineeSignUpService.cs:517`), so a
  stranger's ticks stay on the owner's account (E20).

**Builds.**

1. No password, and no acceptance, before the mailbox is proven. Sign-up creates the account with no
   password; `RegisterTraineeRequest.Password` and the document ids leave the request.
   `POST /api/auth/confirm-email/check { userId, code }` answers `200 { passwordNeeded, documents }` or 400
   `invalid_or_expired_token`. `POST /api/auth/confirm-email` takes `password` and `legalDocumentIds`, required
   for an account with a waiting house sign-up or no password (400 `password` or `legal_acceptance_required`,
   nothing consumed). In the confirmation's transaction: confirm the email, remove any password, add the new
   one (which rotates the security stamp, so earlier links die), clear the failed count and the lock, record
   the acceptances, then `CompleteAsync`. Then a session cookie unless the account is blocked; 204.
2. One answer at sign-up. For an anonymous caller, after closed, fields, stamp, age and full: always 202 with
   one body.
   - No account: create it.
   - Unconfirmed account: replace its waiting row's name and date of birth with the latest and send the link,
     within T1a's limits.
   - Confirmed account: store nothing and mail the owner a notice (a new mail kind with no token, a link to
     `/train`): "Somebody tried to sign up to train with TB Gym with this email, which already has an account.
     Sign in, then open Train with TB Gym. If this wasn't you, ignore this message."
   - A unique-index race: 202.
   - Every branch does one lookup, one transaction and one mail-request insert.
3. One mailbox, one place. `TraineeMailboxRule` v1 in Tenancy: a key to compare with, never stored and never
   used to send. Gmail and Googlemail: dots removed and `+…` dropped. Proton and Fastmail: `+…` dropped.
   Every other domain: the address as typed, Outlook, Hotmail, Live, iCloud and Yahoo included. One place a
   house week per key:
   `CompleteAsync` and the sweep's admission leave a second alias waiting, and `JoinSignedInAsync` answers the
   existing 409 `trainee_sign_up_once_a_week`. It compares with the accounts confirmed this week, under the
   house lock already held. No migration.
4. Wrong passwords count. `CloseOwnAsync`, before the closing's transaction and in a scope of its own (a count
   written inside would roll back): locked answers 429 `account_locked` with `Retry-After` and sign-in's
   sentence; wrong calls `AccessFailedAsync`, then 400 `password` or 429. `change-password` shares the helper.
5. The password rule. Today it is 12 characters with four kinds: a digit, a small letter, a capital and a
   symbol (`WorkerDependencyInjection.cs:208-212`). It becomes: at least 12 characters, no rule about kinds,
   and refused when it is on a bundled list of the 10,000 most common passwords or holds the account's own
   email name. Up to 128 characters, and pasting works. Passwords people already have keep working.
6. A notice when a password changes. After change-password or a reset, one email to the account, a new mail
   kind with no token: "Your TB Gym password was changed" / "If this was you, nothing else is needed. If it
   wasn't, reset your password now."

**Small details.**

- Before confirmation no session can exist and no reset token is minted, so the password was the only thing a
  stranger could plant.
- Two tabs confirming at once are ordered by the row lock; the second link is spent.
- The development confirmation link stays in the answer for the capture adapter only. A test asserts that the
  three branches answer alike, status and body, under the provider adapter.
- The mailbox rule follows OWASP's rule for email: the address is kept as typed, and that is where mail goes.
  The key only compares. A provider enters the rule only on its own help page's word: Google's says dots and
  tags reach one Gmail mailbox, and Proton's and Fastmail's say tags do. Exchange can give a "+" address a
  mailbox of its own, Yahoo uses "-", and iCloud's page could not be read, so those stay as typed (the second
  review: never strip tags for every domain).
- The password rule follows NIST SP 800-63B-4: no composition rules, and a check against known common
  passwords. Its own figure for a password used alone is 15 characters; 12 is kept as today (section 3, L25).
  The list's source and licence are named in its file. The rule is the same for coaches.
- A name a stranger typed can be corrected in My profile; the age rule still holds.
- `docs/GO-LIVE.md`: no sign-up setting is filled before this row has shipped.

**Rules and docs.** CLI-024, CLI-025, CLI-027, CLI-010 (acceptance at confirmation), ADR 0041, ADR 0021.

**Tests.** `N9a1TraineeSignUpTests`: a stranger's sign-up leaves no working password after the owner confirms;
old links fail once a password is set; a weak password consumes nothing; existing, unconfirmed and new emails
answer alike (status, body, mail rows); an alias waits; two aliases at once; acceptances recorded only at
confirmation. `N9a1HouseSignUpDomainTests`: the key's table, one case a provider, and "as typed" for the rest.
`N9eAccountClosureTests`: five wrong passwords lock, and the count survives the refused closing. The password
rule: twelve small letters accepted; a common password refused; one holding the email's name refused; a
password made under the old rule still signs in. The changed-password email: once a change, never at the
first password.
`A11aSignUpTests`, `A16aLegalConsentTests`, and a `CapturedTestLog` check that no line names an email.

**Split** (17 November 2026), as section 1 allows for a row too big for one chat. **T2a1** builds 1, 2 and 3: nothing
set before the mailbox is proven, one answer at sign-up, one mailbox one place. **T2a2** builds 4, 5 and 6: wrong
passwords count when closing an account and changing a password, the password rule with its list, and the email when a
password changes. T2a2 reuses T2a1's notice with no token (a new kind on the account queue, its migration and the
dispatcher's branch): it adds `PasswordChanged` to the enum and the two vocabulary checks, its words to
`AccountActionEmailTemplates` and its page (`/auth/forgot-password`) to `BuildAccountNoticeUrl`; the mint guards
already hold only for the two kinds that carry a token, and `CK_AccountActionMailAttempts_NoticeMintsNothing` refuses
a mint for every other kind, so neither changes. The list for build 5 is prepared in
`artifacts/trainee-plan/T2a/CommonPasswords-for-T2a2.txt` (git-ignored), with its source and licence in its first
lines: the row's "10,000 most common passwords" are taken as the 10,000 most common of 12 to 128 characters, since the
usual list of 10,000 holds only 10 that long (section 3).

**As built, T2a1** (17 November 2026), for T2a2, T2b and T2c. The form takes `firstName`, `lastName`, `email`,
`birthDate`, `formStamp` and the honeypot; `RegisterTraineeRequest.Password` is gone, and `legalDocumentIds` stays,
read only from someone signed in who joins at once (section 3). Signed out, after closed, the fields, the stamp, the
age and a full week, every address is answered 202 `{ email, developmentConfirmationUrl, emailAvailable, joined: false
}`: a new one gets an account with no password and a waiting sign-up (its link in `developmentConfirmationUrl` under
the capture adapter only); an unconfirmed one's waiting sign-up takes the latest name and date of birth and its link
goes again under T1a's limit (source `trainee-sign-up-again`, never inline); a confirmed one stores nothing and its
owner gets `SignUpAttempted`, a notice with no token on the account queue, one a day at most, subject "Somebody tried
to sign up with your TB Gym email", linking to `/train`. `existing_account_sign_in_required` is no longer answered by
this route. `POST /api/auth/confirm-email/check { userId, code }` answers `200 { passwordNeeded, documents }`
(documents in the shape of `GET /api/legal/documents/to-accept`) or 400 `invalid_or_expired_token`, spending nothing.
`POST /api/auth/confirm-email { userId, code, password?, legalDocumentIds? }` judges the link first; a password is
needed for an account with none and for an unconfirmed one whose sign-up waits (400 validation `password`: "Choose a
password to finish." or the rule's words), then the documents (400 `legal_acceptance_required`); then confirms, sets
the password, clears the failed count and the lock, takes the sign-up's name as the account's, records the
acceptances, gives the place, and signs the person in unless blocked (204, a new cookie: the page refreshes its
antiforgery token). A coach's link (a password from registration, no sign-up) confirms as before with no session. The
second tab, and every older link, answers 400 `invalid_or_expired_token`. Until T2a2 the password rule is today's
(four kinds). Sign-in of an unconfirmed trainee now answers as a wrong password (`invalid_credentials`, and the lock
after five): there is no password to read before saying the email waits; confirming clears a stranger's count and
lock. A waiting address of a mailbox that took the week's place reads the week as Full on the status read, with the
day the next starts; the Worker weighs the first address of each mailbox in its line and passes such an address over
under the house's lock. A confirmation whose commit landed but whose answer was lost is answered 204 on its retry.
Migration `PasswordAfterTheEmailIsProven`. The web client is not regenerated: T2b does it.

**As built, T2a2** (17 November 2026), for T2b and T2c. `POST /api/auth/account/close` and `POST /api/auth/change-password`
count a wrong password as sign-in does, through one helper (`PasswordAttempts`, which unconfirmed sign-in now uses too):
a wrong one answers as before (closing: 400 `password` "That password isn't right."; changing: 400 `identity` "Your
current password isn't right.") and counts; the fifth, and any password while locked, answers 429 `account_locked`
with `Retry-After` and sign-in's sentence; a right one clears the count. A check whose count or clearing loses a race with another write of the account is answered as a wrong password, as
sign-in answers it. The closing checks it in a scope of its own before its transaction, and passes an account already
closed on to the closing, so a closing raced by another is never refused for its password or as locked: it answers 204,
or 401 once the first has ended the session (the stamp is checked on every request). The rule: Identity's four kinds are switched off, `PasswordRuleValidator` runs in both roots after
Identity's length check, and gives at most one refusal, none under 12 characters (Identity's "Use at least 12
characters." stands alone): `PasswordTooCommon` "This password is too common and easy to guess. Try a few words
together.", `PasswordHoldsEmailName` "Your password can't contain the first part of your email address." and
`PasswordTooLong` "Use at most 128 characters.". The list is
`src/backend/Modules/Identity/TB.Gym.Modules.Identity/CommonPasswords.txt`, embedded, the 10,000 prepared for this row
with its source and SecLists' MIT licence in its first lines. The screens still state the four kinds (section 3). The
notice: `PasswordChanged` (4) on the account queue, template `account.password-changed` v1 with the row's words, its
link `/auth/forgot-password`; sources `password-change` (asked by the account) and `password-reset` (by nobody); never
for a registration, an invitation's new account, a confirmation's password, or a reset of an account that had none.
Migration `PasswordChangedNotice` widens the two vocabulary checks; its Down stops with "roll forward" once one is
queued. Changing the password and closing the account now declare a 429 answer, so the API document changes; the web
client is still not regenerated: T2b regenerates it, with T2a1's changes.

### T2b · The public form made safe, on screen

**Fixes** F15 (the screens), E21, and the second review's note on the closing dialog.

**Builds.**

1. The sign-up form (`features/train/train-sign-up.*`) asks first name, last name, email and date of birth.
   Password, Confirm password and the documents' boxes move to the confirm page. Eight typed fields become
   six on the form.
2. One screen whatever the server did: "Check your email" / "We sent a message to {email}." / "No email after
   a few minutes? You may already have an account: sign in, or send the link again."
3. The confirm page no longer confirms on load. Today anything that opens the link and runs scripts confirms
   the account and takes a place (E21). It calls the check route, then shows "Choose a password to finish.
   You'll use it to sign in.", "Password", "Confirm password", the documents' boxes with the lawyer's sentence
   beside each when any is in force, and "Confirm and sign in". Then Today, signed in, after
   `auth.initialize(true)`, which also refreshes the antiforgery token.
4. The closing dialog (`features/account/close-account.html:80-87`): "Keep my account" filled, and "Close my
   account" outlined, its ink and border from `--tb-danger` in both modes. A lock shows under the password
   field in sign-in's words.

**Small details.** The password rule is said before typing, on this page and on reset-password, whose form
this reuses: "At least 12 characters. A few words together work well." An expired link shows T1b's "Send a
new link". Enter in the password field submits. No kit-wide `danger` button
is added: it would reach coaches' dialogs and needs a line in the UI plan (section 3).

**Tests.** `train-sign-up.spec.ts`, `confirm-email.spec.ts`, `close-account.spec.ts`; `train.e2e.ts`; a new
live `train-sign-up.e2e.ts` (sign up, open the link, choose a password, land on Today); `me.e2e.ts`, light and
dark.

**As built** (18 November 2026), for T2c. A visitor's form sends `firstName`, `lastName`, `email`, `birthDate`, the
stamp and the honeypot, with `legalDocumentIds: null`; someone signed in still ticks the documents on it (section 3,
T2a1). Its answer is one screen, T1b's resend under it, and its "Return to sign in" comes back to the form; a
signed-in form answered 202 and not joined means the session ended, and the page reads it again as before. `/auth/confirm-email` calls `confirm-email/check` on opening and confirms
nothing: `passwordNeeded` shows the row's sentence, Password and Confirm password with the rule's sentence, the
documents from the check and "Confirm and sign in"; a link that needs no password, a coach's, shows "Confirm my email"
alone. Confirming scrubs the code, reads the session again (`auth.initialize(true)`) and opens Today with `replaceUrl`;
with no session (a blocked account, a coach) it shows "Email confirmed" and "Continue to sign in". A refused password
shows the server's words under the field, `legal_acceptance_required` reads the documents again through the check, and
a spent link shows "Send a new link"; a link whose account is not a real id asks the server nothing and offers the
email page. The calls are `ConfirmEmailApi` (`features/auth/confirm-email-api.ts`), out of the first download;
`ApiClient.confirmEmail` is gone. T2c needs no change to this page: once the coach's form drops its
password, its link answers `passwordNeeded` and the page asks for one (then signs in, as the server decides). The
closing dialog's footer is "Keep my account" filled and "Close my account" outlined (`.close-danger`, `--tb-danger`),
and 429 `account_locked` shows under the password field. The five screens state "At least 12 characters. A few words
together work well." The web client is regenerated with T2a1's and T2a2's changes.

### T2c · The coach's sign-up through the same door

**Fixes** D19, E18. Changes the coaches' sign-up.

**Today.** `register/coach` stores the typed password on an unconfirmed account
(`Application/WorkspaceApplicationService.cs:62-92`), the same hole as the trainee form's. A stranger can also
block a coach's invitation: any existing account, unconfirmed too, answers "sign in first"
(`Application/InvitationApplicationService.cs:736-739`), and an unconfirmed account cannot reset its password.

**Builds.** The coach form takes no password and no ticks; T2b's confirm page asks for them. The same single
answer at sign-up, and the same "Send the link again". An invited person whose email has an unconfirmed
account is told to confirm it first, with the resend beside the sentence.

**Small details.** The demo generator and about ten test helpers register coaches with a password: they move
to the two-step path through one helper. `e2e/live/register-and-confirm.e2e.ts` changes with it. No sweep is
added for a coach's unconfirmed registration: the resend is the way back, and the space's name can be changed
in Settings.

**Rules and docs.** ADR 0002 (the confirmation step), CLI-010.

**Tests.** `A11aSignUpTests`, `Phase1WorkflowTests`, `DemoWorkspaceTests`; `register-coach.spec.ts`;
`auth.e2e.ts`, `invite-and-onboard.e2e.ts`, the live register spec.

**As built** (18 November 2026). `POST /api/auth/register/coach` takes `displayName`, `email`, `workspaceName` and the
region; `password` and `legalDocumentIds` left the request. The fields and the space's settings are judged first (400,
alike for every address); then every address gets 202 `{ email, developmentConfirmationUrl, emailAvailable }`: a new
one an account with no password, its space and Owner membership and its link (dev link from the capture adapter only);
an unconfirmed one its link again (source `coach-registration-again`, T1a's limit) and nothing stored; a confirmed
one nothing stored and the notice `RegistrationAttempted` (5) on the account queue (`coach-registration-existing-account`,
one a day, template `account.registration-attempted` v1, link `/auth/sign-in`; migration `RegistrationAttemptedNotice`,
its Down stops with "roll forward" once one is queued). `email_already_registered` and the registration's
`legal_acceptance_required` are gone. The confirmation (`EmailConfirmationService`) asks a password of every account
still unconfirmed (so a coach's from before T2c is replaced) and, for an unconfirmed account owning a space, the
documents in force for an owner (`LegalAudience.Owner`, platform and that space), recorded in the confirmation's
transaction; the coach is signed in and lands on their space's Today. The confirm page needed no change; its one-tap
branch stays for a link of an account already confirmed. Invitations: the public read gains `requiresEmailConfirmation`
(`requiresExistingAccountSignIn` is now for a confirmed account only), and acceptance answers 409
`existing_account_confirmation_required` for an unconfirmed account, writing nothing; the page shows "{email} has an
account that isn't confirmed yet." with Send the link again and "I've confirmed it", which reads the session and the
invitation again. Tests register coaches through one helper (`CoachSignUp` in the integration project); the demo
generator confirms its owners through `IEmailConfirmationService` with their password and documents. CLI-029 holds
the rule; CLI-010, CLI-024, NOT-026, NOT-027, NOT-029, ADR 0002, ARCHITECTURE and GO-LIVE were amended.

### T3 · One reader, true words

**Fixes** X4, F10, F11, F14, V3, X7 (second part), E15, E27. Decisions D6 and D11.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T3a** builds 1, 5, 6 and 7 below,
the removal email's sentence, and the server's three "pass" sentences of appendix A's house-programs row: the
server's part and the one read every later word needs. **T3b** builds 2, 3 (D6), 4 (D11) and 8, every other
sentence of appendix A, and "plan" for "pass" on the web. T3b uses T3a's `voice`, and it reads the profile in
the player during a program's workout, which T3a's player does not yet do.

**Today.** Only six web files read `selfDirected`; every other client template speaks to a coach's client.
Five screens read `GET /api/client-profile/me` separately and none retries, so one failed read hides "Start a
workout". "TB" is typed into Today and Me while "TS" is worked out from the space's name elsewhere.
`GetOwnCoachAsync` returns the named staff member's name to a Free trainee, and only the screens skip the call.

**Builds.**

1. One store. `ClientSelfStore` in `core/`, imported only from lazy feature files. For each workspace it reads
   the own profile once, retries on demand, and exposes `voice`: `client`, `trainee` (self-directed and not
   coached on Max), `max`, or `unknown` (words true for anyone). It replaces the reads at
   `features/dashboard/client-today.ts:456`, `features/account/client-account.ts:241`,
   `features/training/training-program.ts:388`, `today-training.ts:1826`, `pool-exercise.ts:291` and
   `house-programs.ts:396`. While the read has failed each screen offers "Try again": Today its existing
   "Couldn't load today. Try again to check your workout.", Training "We couldn't load your training.", the
   player its existing sentence, the exercise page "We couldn't check if you can start a workout here." It
   never guesses "coached".
2. The words. Every sentence in appendix A takes its trainee wording when `voice` is `trainee`, and a wording
   true for anyone when `unknown`.
3. Who can see (D6). One sentence, one constant, because the lawyer may reword it: "TB Gym's coach can see
   what you log: workouts, weigh-ins, measurements and photos." It shows on `/train` under the offer, on Me's
   card, and on the photo sheets in place of "Your coach can see these photos."
4. The note in a workout (D11, F10). For `trainee` on a program's workout: "Workout note", "Note (optional)",
   "Save note", "Note saved.", and under the box "Kept with this workout. Nobody at TB Gym is told." A Max
   trainee keeps the coach words on a program; on a workout of their own the box adds "Your coach isn't told
   about notes on your own workouts."
5. V3. `TenantMembershipView.isHouse` on `GET /api/tenants` (`Modules/Tenancy/TenantContracts.cs:35-42`). One
   function `spaceMark(membership)` in `shell/initials.ts` returns "TB" for the house and the initials
   otherwise. Today, Me's card and its space rows, the share card and the staff shell use it. Me's card shows
   an uploaded logo as Today does. It also retires the pick-by-name in `features/train/train.models.ts:67-75`.
6. `GetOwnCoachAsync` answers 404 for a self-directed trainee whom Max does not coach today.
7. Server wordings for a self-directed profile, chosen when the notice is queued (as
   `Application/TrainingApplicationService.Client.cs:707` already does): "TB Gym left a note on {workout}",
   "TB Gym set up a new program", "Someone else on TB Gym's team can now see your training and progress." The
   removal email says "contact the people who run it" to everyone.
8. E15. "You", "Coach" and "Set n" in the player become translatable, and note times follow the app's locale
   (`features/training/training-read.models.ts:109` fixes `en-GB`).

**Small details.**

- The note is not called private. The coach can read set notes in the exercise history, so the words promise
  only what is true: nobody is told.
- "Self-directed · TB Gym coaching space" is decision 25's wording and stays. "Coaching space" there is the
  space's own name, which the owner can change in Settings (section 3, the owner's steps).
- A person who is also a coach's client gets the voice of the space that is open.
- The store and the words must not grow the first download.

**Rules and docs.** UI plan §6: a trainee column for the words, "exercise library", "plan". NOT-006: new
template versions. CLI-022, CLI-026, ADR 0041: one line each.

**Tests.** Each spec beside the files in appendix A; `client-today.spec.ts`, `training-program.spec.ts`,
`today-training.own.spec.ts` ("says what is true for anyone…"), `pool-exercise.spec.ts`,
`client-account.spec.ts`, `share-card-maker.spec.ts`, `coach-shell.spec.ts`. `N9a1HouseTests`: `isHouse` true
only for the house and only to its members; `/me/coach` 404 on Free and Pro+, 200 on Max and for an invited
client. Playwright: `me.e2e.ts`, `notifications.e2e.ts`, `client-profile.e2e.ts`, `intake.e2e.ts`,
`share-cards.e2e.ts`, `exercise-pool.e2e.ts`, `house-programs.e2e.ts`.

**As built, T3a** (18 November 2026), for T3b. `ClientSelfStore` (`core/client-self/client-self.store.ts`, imported
only from lazy client screens) holds the open space's own profile with `status` and `voice` (`client`, `trainee`,
`max`, `unknown`; `voiceOf(profile)` is the rule, and `coachedByTheHouse` alone never makes a trainee). `refresh()`
asks the server again and shares a read already on its way; `read()` gives the kept answer; `accept(profile)` takes a
write's answer. Every call is untracked, so an effect that asks never comes to depend on the store. The six screens
ask with `refresh()` on arrival (the review: a kept answer showed a trainee whose Max ended "Waiting for a new
coach"). While the read has failed: Today shows its alert with Retry on a day with nothing assigned, Training
"We couldn’t load your training." with Try again above the finished workouts, the player its "Your workout
couldn’t be loaded" as an alert with Try again, the exercise page "We couldn’t check if you can start a workout
here." with Try again; Me shows no card and the programs page keeps Free's words. Training and the player still
treat Max as a trainee, and the player still reads the profile only when it has nothing to show: T3b reads the voice
during a program's workout for D11. The mark: `spaceMark(membership)` in `shell/initials.ts` and
`WorkspaceBrandStore.mark`, used by Today, Me's card and rows, the share card, the staff shell and Settings › Brand;
Me's card shows the logo. `houseMembership(memberships)` picks by `isHouse` (on `/train`, the sign-up's Today
links, the no-space screen and the signed-in join). Server: `isHouse` on `GET /api/tenants`; `/me/coach` 404 for a
trainee Max does not coach; an optional `traineeWording` flag on the training and commercial payloads (written only
when true, decided at queue time) picks `training.trainee-program-assigned` v1, `training.trainee-coach-workout-note`
v1 and `commercial.trainee-payment-required` v1, also when a started attempt is re-entered; the team notice is v2;
the removal email is v2; the house programs' refusals say "plan". The web still words "pass" itself
(`house-programs.models.ts`), which is T3b's.

**As built, T3b** (18 November 2026), for later rows. Web only. Each screen asks the store on arrival and keeps
`voiceOf(answer)` in a signal of its own (the store's `voice` reads `unknown` while a read is on its way); staff
screens and a coach's view of a client never ask. The player asks on every arrival and draws once it has answered;
Today's closed card and its rows wait for it too. Training tells `max` from `trainee` (Max keeps a trainee's
behaviour, with "No program yet" and, while `/me/coach` answers 404, "TB Gym will give you a new coach…"); the
programs page reads `/me/coach` on Max for its waiting line. `trainingReadAccessLabel(reason, voice)` and
`rowAccessLabel(reason, voice)` hold the closed words for every reader, and `ownTrainingClosedWords` is the first
with `trainee`. Progress's `Audience` carries `voice`; `ShareIdentity` too, and a drawn card is cached by its byline.
D6 is `TB_GYM_COACH_SEES` in `core/client-self/trainee-words.ts`. The intake's self subject carries the voice. E15:
a set's name is `setLabel()` (an `i18n-aria-label` with `{{ }}` sets a property, not the attribute), and note times
take `LOCALE_ID`. A start from a past workout with nothing left to copy says the web's own words, since the server's
still say "pool".

### T4 · The first run, the unit asked once, the public page

**Fixes** F13, F5, F3, F4, F16 (what needs no legal wording). Decision D7. The unit part changes the player
for coaches' clients too.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T4a** builds the server: build 1's
`WeightUnitChosenAtUtc`, `weightUnitChosen` and `CK_WorkoutSetPerformances_ActualLoadHasUnit`; build 6's 409, third
condition and the House read's count; build 7's count of the documents to accept (the age is already on the status
read, as `minimumAge`). **T4b** builds every screen: build 1's player order, the first pick saved as the account's and
Me's rename; builds 2 to 5; the House page's lines of builds 6 and 7; the date field's help; the web client
regenerated; and `e2e/live/train-sign-up.e2e.ts`, whose fresh demo's house holds no exercise, adds one before it signs
up, since sign-up now stays closed on an empty library.

**Today.**

- The player's "kg | lb" starts with neither chosen whenever nothing is prescribed and the lift has no last
  time. A typed load then answers "Select kg or lb before saving a load."
  (`features/training/today-training.ts:826`). The second review is right that a reps-only set needs no unit.
  The choice lives in the component's memory and is lost on re-entry. The account holds a unit
  (`PreferredWeightUnit`, "Body weight: kg | lb" under Me) whose default nobody chose, and TRN-016 and CLI-017
  keep the player from using it.
- After sign-in nothing is asked. The only questions sit behind Me › My profile, worded for a coach.
- `/train` sells Free in two sentences. Sign-in is headed "Coach and client access" / "Sign in to your
  coaching space." Nothing links to `/train`.
- Sign-up can open on an empty exercise library, and "Start a workout" then stores a workout nothing can be
  added to.
- The age is said only as a refusal.

**Builds.**

1. The unit, asked once. `identity."Users"."WeightUnitChosenAtUtc"` (nullable; set by
   `PUT /api/auth/me/weight-unit`; backfilled only where the value is `Pound`). `GET /api/auth/me` gains
   `weightUnitChosen`. The player's `unitFor` order becomes: the tap in this workout, the prescribed unit, the
   unit of this workout's last logged load, last time's loads, the account's unit when it was chosen, else
   neither (TRN-016's unselected choice stays for a person who never chose). The first unit a person picks in
   a workout is also saved as the account's when none was chosen. `settleOwnUnit` does not pin the account's
   unit, so an exercise last done in lb still opens in lb. Me's control is renamed "Weights: kg | lb", with
   "Body weight and lifting weights start in this unit. You can switch inside a workout." A database check
   `CK_WorkoutSetPerformances_ActualLoadHasUnit`: today only the domain guards it.
2. The first run. A card on a trainee's Today, above "Your workout", while the profile's `onboardingStatus` is
   `NotStarted`:
   - "Weights in" kg | lb, saved to the account.
   - "What are you training for?" Build muscle, Get stronger, Lose fat, Stay active: saved to `goals`.
   - "How long have you trained?" New to it, Under a year, 1 to 3 years, More than 3 years: saved to
     `trainingBackground`.
   - "Save" and "Not now". The two answers go through the intake route with the profile's version. No schema
     change.
3. The public page. Open gains three lines, true of Free today: "Exercises to pick from, with a demo where TB
   Gym has one." "Log every set, with last time's numbers beside it." "Your history and records, kept for
   you." Then T3's who-can-see sentence, then the clock line, last. Closed and Full gain "Write to us on
   WhatsApp" when the website's WhatsApp link is set; nothing is stored. Nothing about paid plans or prices:
   those are the house's offers, and they are switched off.
4. Sign-in: eyebrow "TB Gym", lead "Sign in to TB Gym."
5. The links (D7). "No coach? Train with TB Gym" as a third note on sign-in and as an item in the homepage's
   footer links (`features/home/home-finale.html:24-37`). Both are drawn only when the status read is not
   Closed, so nothing shows before the owner opens sign-up. Both pages are pre-rendered, so the line appears
   once the app has started: it sits last.
6. An empty library. `StartOwnWorkoutAsync`, after the in-progress check: no exercise in use answers 409
   `exercise_library_empty`, "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back
   soon.", with nothing stored and the day's count unchanged. Sign-up is Open only while the house's library
   holds an exercise in use (a third condition in `TraineeSignUpRule.IsOpenFor`). The House page shows the
   count and, at 0, "The exercise library is empty, so sign-up stays closed."
7. The age, before sending. The date field's help becomes "Sign-up is open to people aged {N} or older. For
   example, 27 3 1990.", the sentence already shipped as the refusal. The House page gains one line from the
   documents to accept: "People who sign up are asked to accept {n} documents." or "No document is published
   for people who sign up, so they are asked for none."

**Small details.**

- The card's save sets `InProgress`, so the card never returns. "Not now" is remembered on the device only. A
  409 on the version rereads and retries once. Radio groups, one column at 320 px.
- The unit shown is always the draft's unit. A typed number keeps its digits and takes the unit shown; nothing
  is ever converted. A coach's client changes only where nothing is prescribed and there is no last time.
- My profile's own wording for a trainee is in appendix A (T3).
- Sign-in is pre-rendered, so its words stay static.

**Rules and docs.** TRN-016, TRN-029 (v3), CLI-017, CLI-024 (the third condition), TRN-033, UI plan M2 and M8.
CLI-004 does not change.

**Tests.** `R25cWeightUnitTests`, `A4WorkoutPlayerTests`, `Phase3TrainingDomainTests` (a load without a unit
answers 400; the check refuses a crafted row); `N9b2OwnWorkoutTests` (409, no row, the count unchanged);
`N9a1HouseTests` (Open needs an exercise; the count). Web: the drafts spec ("…else on neither" changes),
`today-training.own.spec.ts`, `today-training.interaction.spec.ts`, `client-today.spec.ts`,
`client-profile.spec.ts`, `intake.models.spec.ts`, `train.spec.ts`, `sign-in.spec.ts`, `home-who.spec.ts` (the
pinned "no link" case changes), `home-finale.spec.ts`, `platform-house.spec.ts`. Playwright:
`workout-progress.e2e.ts`, `client-today.e2e.ts`, `train.e2e.ts`, `home.e2e.ts`, `legal.e2e.ts`.

**As built, T4a** (18 November 2026), for T4b. Server only. `GET /api/auth/me`, sign-in and both personal-setting
PUTs answer `weightUnitChosen`. `PUT /api/auth/me/weight-unit` stamps `identity."Users"."WeightUnitChosenAtUtc"` at the
first choice only (Kilogram counts; the stamp never moves), and the migration `WeightUnitAskedOnce` stamps the accounts
already on pounds, so a person who picked kilograms under Me before T4 reads as not chosen and is asked once more.
`CK_WorkoutSetPerformances_ActualLoadHasUnit` holds on every workout; the set route's 400 is the domain's, as before.
`POST /api/training/me/workouts` answers 409 `exercise_library_empty` with the row's sentence, after
`own_workout_in_progress` and before the day's limit, storing nothing. Sign-up (rule v2) is closed while the house's
library holds no exercise in use, at every door: the status read (which tells a stranger nothing more while closed),
the form, the signed-in join, the confirmation (a sign-up proven then waits) and the Worker's admission; `platform-admin
house set` says which. `GET /api/platform-admin/house`'s `signUp` gains `exercisesInUse` and `documentsToAccept` (one
per kind in force for a trainee, as the confirmation shows someone new). The age is already the status read's
`minimumAge` while Open or Full. The web client is not regenerated: T4b runs `npm run api:generate`. A fresh demo's
house holds no exercise, so T4b's live pass and `e2e/live/train-sign-up.e2e.ts` add one before signing up;
`artifacts/demo-day/house-setup/setup.mjs` already adds ten.

**As built, T4b** (18 November 2026), for later rows. Web only. `core/auth/account-weight-unit.ts` (lazy, root) reads the
account's unit once chosen (`chosen()`), saves a first pick in a workout (`adopt`, once, quietly) and an answered one
(`save`). The player's order is in `startingWorkoutUnit`; a unit nobody tapped is worked out again on every read, so
the label follows the drafts after Start or a swap. Today's first run is `features/dashboard/today-first-run.ts`, drawn in
the core, which now waits for the profile within the 1.5 s patience; its Not now key is `tb.first-run.not-now:<user id>`.
`features/train/train-open.ts` is the status read the homepage and sign-in use; `WebsiteSettingsStore.read()` reads the
settings without analytics. `e2e/support.ts` answers the status read Closed, the website settings and the unit's PUT by
default. `firstRunRequest` (intake.models.ts) keeps every other answer.

### T5 · The player's basics

**Fixes** F8, F9, V5, V7, V12, X3, X8, X9, E12, E13, E14, E16, and the second review's row on the empty
player. The player is shared: items 6, 8, 9, 11, 12 and 13 change it for coaches' clients too.

**Split (2026-11-18).** Its chat split the row in two, each a chat's work. **T5a** builds items 1 to 7 (how a set is
logged in a workout of one's own, the server's refusal of item 2 included, the empty player, landing, the one accent and
the finish screen) with their tests. **T5b** builds items 8 to 15 (the screen reader's "Workout started.", the wake
lock, a logged set's unit, the swipe, the finish question as the kit's dialog, ×, the touch sizes and the boxes'
limits) with theirs; `ui/field.spec.ts`, `ui/confirm.spec.ts`, `weigh-in-sheets.spec.ts` and the wake-lock case of
`today-training.interaction.spec.ts` are T5b's, as is the real iPhone of items 9 and 14.

**Builds.**

1. A new set, in a workout of one's own. In `startingValues`
   (`features/training/workout-set-drafts.ts:345-368`), when last time has nothing for this position, the set
   starts from the nearest logged set above it (a load only in the workout's unit). After a set saves,
   untouched sets below pick it up; typed drafts stay. While the boxes hold the copy, the line beside them
   reads "Same as set 1" instead of "Last time —".
2. ✓ with nothing typed. The web says "Type your reps first." and sends nothing; a weight may stay empty. The
   server refuses it too for a workout of one's own: `WorkoutExecution.RecordSetActual`, done with no reps
   and no load, answers 400 `set`, "Type your reps or a weight before logging this set." A program's workout
   is unchanged: there a tick with nothing typed means something on a mobility set.
3. A number far off. Before saving a load more than twice last time's heaviest set of that exercise, and at
   least 10 kg or 20 lb above it, the player asks "Is that right? 800 kg is far above your last 80 kg." with
   "Log it" and "Fix it". Workouts of one's own only.
4. The empty player. With no exercise, "Add an exercise" takes the accent fill and "Finish workout" is not
   drawn. T9c puts "Discard workout" there; until then Finish is grey.
5. Landing. When the picker closes, the player shows the first exercise added in that visit. From the
   exercise page's "Add to your workout" it opens on that exercise. On any other open it shows the first
   exercise with a set still to log.
6. The order on an exercise: sets, "Add set" and "Remove last set", tools, "Add an exercise", the note, then
   one accent button: "Next exercise →", or "Finish workout" on the last exercise. While a next exercise
   exists, Finish takes the grey of `today-training.scss:221-228` (V5).
7. The finish screen of a workout of one's own (V7): no "SESSION COMPLETE" eyebrow, no name line when the
   name is "Workout", and "3" over "sets logged", not "3 / 3". `planFinishCounts` (`finish-moment.ts:52-57`)
   takes the same choice, or the count-up puts "3 / 3" back.
8. "Workout started." is announced to screen readers only (V12): it covered the title while it was being
   read.
9. The screen stays awake (X3). Ask for the wake lock at the end of `load()` and in `selectWorkout` when the
   shown workout is in progress, and guard on `!this.wakeLock.released`: today a released lock is kept, so
   once the phone has locked the screen is never held again.
10. E12. A logged set's box is captioned from the set's own unit, not the workout's: "60" logged in kg reads
    "Load (lb)" after a switch.
11. E13. A swipe changes exercise only when it is more sideways than vertical.
12. E14. "Finish workout?" becomes the kit's dialog: focus moves in and the question is announced, as Remove
    exercise already does.
13. E16. The player's × goes back to where it was opened from: Today, Training or the exercise page.
14. X8. A kit field `density="touch"` (`.tb-control--touch`: body text size, 48 px high), and `size="touch"`
    on the picker's "Done", "Try again" and "Show more exercises", Training's "Carry on" and the confirm
    dialog's buttons on client screens. The tokens stay: every coach table reads them.
15. X9. Bind `max` on "Log weight" and "Your maxes" to the limit each sheet already checks in words; `name`
    and `autocomplete="off"` on the player's boxes. Check one box in Chrome and VoiceOver first: the review's
    "maximum of 0" was not found in the code.

**Small details.** Nothing is copied from a draft or across units. Program sets log as today; the spec "asks
nothing of a set with another weight choice" must still pass. The picker also closes by × and Escape, and
focus returns to "Add an exercise". Progress's sheets are shared with the coach: pass the touch density only
outside `coachMode`. Items 9 and 14 need a real iPhone to prove; the report says whether one was used.

**Rules and docs.** TRN-029, TRN-033, UI plan M8.

**Tests.** The drafts spec; `today-training.own.spec.ts` ("…and shows the last" changes);
`today-training.interaction.spec.ts` (the wake lock with a stubbed `navigator.wakeLock`; "starts a workout
that has not been started"); `finish-moment.spec.ts`; `ui/field.spec.ts`, `ui/confirm.spec.ts`;
`weigh-in-sheets.spec.ts`. `N9b2OwnWorkoutDomainTests` and `N9b2OwnWorkoutTests`: an empty done set refused
on a workout of one's own, accepted on a program's, reps-only accepted. `workout-progress.e2e.ts`.

**As built, T5a** (18 November 2026), for T5b and later rows. Items 1 to 7. The server: `WorkoutExecution.RecordSetActual`
refuses, on a workout of one's own only, a tick with neither reps nor a weight (400 `set`,
`OwnWorkoutRule.NothingTypedRefusal`), after the finished workout's 409; no migration; the new integration test is
`T5aPlayerBasicsServerTests.cs`. The web: `workout-set-drafts.ts` knows a workout of one's own (`loggedSetAbove`,
`copiedSetNumber`, `nothingTyped`, `farAboveLastTime`), and `withWorkoutUnit` re-revisions a typed draft only when it holds
a load; the player's `followLoggedSet` rebuilds the untouched drafts after a save. `landingExerciseIndex`
(`own-workout.models.ts`) lands a workout once per showing (`landedSessionId`); `/training/today?exercise=<performanceId>`
names a row, which the exercise page sends when it adds to an unfinished workout and the player then takes out of the
address. The picker shows the first exercise a visit added and gives focus back to Add an exercise however it closes;
`closePickerQuietly` closes it without moving focus when the page goes or the workspace changes. `ask(title, message,
confirm, cancel)` takes its cancel words ("Keep it" by default), so item 12 can reuse its dialog. `.player-actions` reads
Previous, Finish (`finish-quiet` while a next exercise exists or the workout is empty), Next; `logSet` takes the exercise.
For T5b: the inline `.finish-confirmation` is unchanged (item 12), and the "Workout started." pill still draws over the
sets (item 8; the live pass's axe caught its contrast mid-fade on a coach's client's player).

**As built, T5b** (18 November 2026), for later rows. Items 8 to 15, web only, every one reaching a coach's client's player
too. `say(text, quiet)` puts "Workout started." in the live region as a `tb-visually-hidden` span, and the pinned region
stays in the tree while empty. The wake lock is asked for at the end of `load()`, in `selectWorkout` and on coming back,
whenever the shown workout is in progress and no lock is held unreleased; one ask at a time; a lock arriving late, or a
workout shown that is not running, gives it back (`releaseScreen`). The swipe keeps its touch's origin (`touchOrigin`) and
needs 70 px sideways and more across than down. "Finish workout?" goes through `ask()`, whose dialog the page now keeps
(`questionRef`) and closes on a space switch or when the page goes; the workout finished is the one shown once answered.
`loadUnitOf(set)` and `keepsLoggedUnit` (`workout-set-drafts.ts`): a set logged with a load keeps its unit when edited
(caption, step, what ✓ sends), and `withWorkoutUnit` relabels a logged set only when it holds no load. × reads
`router.currentNavigation().previousNavigation` while the player is built (`player-close.ts`): Training or the exercise
page, else Today, and Today again after a space switch. The kit: `FieldDensity` `'touch'` (`.tb-control--touch`, 16 px,
48 px; `app-select` takes it too), `UiConfirm`'s `size`; `EntrySheet.density` is `touch` outside the coach's audience and
`ReasonPicker` takes a `density`; `weightRange(unit)` gives Log weight, Correct weight and Correct start their `max`, and
Your maxes binds `TRAINEE_MAX_LIMIT`. The player's boxes have `name` and `autocomplete="off"`. A kit modal's body takes
`tabindex="0"` while it scrolls (`ModalSurface.scrolls`), as "Finish workout?" does at 200% text on a phone. In the live
pass Chrome's accessibility tree read the load box as 0 to 2000 and Log weight's as 0 to 500, so no "maximum of 0"; no
iPhone or VoiceOver was used, and items 9 and 14 are proven in Chromium only (the wake lock through a stub).

### T6 · Small fixes on Today, the picker, the library and Progress

**Fixes** V1, V4, V6, V9, X5, SR5, and the second review's rows on the library tile and on Today at enlarged
text. Today is shared with coaches' clients: V4 and X5 change it for them too.

**Builds.**

1. V1. The picker's `.demo-slot` (`features/training/pool-picker.html:93-109`) is drawn only when some row of
   the list has a demo, so cards no longer stop 62 px short.
2. V4. The week strip at 200% text. `.today-week` becomes a size container; under
   `@container (inline-size < 15rem)` the day shows as one letter. Two `aria-hidden` spans (`'EEE'` and
   `'EEEEE'`), and the full day first in the visually hidden span. The ring becomes
   `min(2.25rem, 100% - 0.375rem)`, and `.today-week-top` wraps.
3. V6. The ring counts workouts of one's own beside sessions: its share is
   `100 × (completed + ownCompleted) / (scheduled + ownCompleted)`, with a tick when every session is done
   and anything was done. An open session beside a finished workout of one's own draws a half ring.
4. V9. Progress on Free offers only the ranges its reach covers; with fewer than two it shows no switch. The
   reach sentence ends "… on a paid plan. See My plan.", linked to `/plan`. The client's padding becomes
   `padding-inline: 0; padding-block: 0.5rem 2rem`.
5. X5. Today reads its day, its upcoming and its week again, quietly, when the page becomes visible or is
   shown again more than a minute after the last read, and every 15 minutes while visible. No skeleton and no
   focus move; never while a start is in flight.
6. The library's tile with no demo: a row with a 2.75rem square of initials, not a 4:3 placeholder
   (`features/training/exercise-pool.scss:146-156`).
7. SR5. The exercise sheet's file picker and its advice drop WebP
   (`features/training/exercise-sheet.ts:348, 802`). A server reference test pins that WebP is refused.

**Small details.** Rem inside a container query follows the root size, as `today-training-sets.scss:228`
already relies on. 320 px at 100% keeps three letters. The picker's slot can appear when "Show more exercises"
brings the first demo. A coach's client never has `ownCompleted`, so V6 changes nothing for them.

**Tests.** `pool-picker.spec.ts`, `client-today.spec.ts`, `today.models.spec.ts` (the pinned "calls a day
done by its program's sessions…" changes), `progress-dashboard.spec.ts` ("…under every range" changes),
`exercise-pool.spec.ts`, the exercise sheet's spec. `client-today.e2e.ts`: at 200% no two day names overlap.
`exercise-pool.e2e.ts`, `workout-progress.e2e.ts`.

**As built, T6** (19 November 2026), for later rows. Web only, plus the domain test `MediaPolicyRefusesWebP`. The week
strip's rules moved to `features/dashboard/today-week.scss` (`container: today-week / inline-size`); the ring's share
is `weekDayShare` and its tick `weekDayDone` in `today.models.ts`. Today's quiet read is `reread()` in
`client-today.ts` (lane `quiet`, no generation of its own; `TODAY_REREAD_AFTER_MS` and `TODAY_REREAD_EVERY_MS`, a
minute's beat due half a beat early; `lastReadAt` counts only a day drawn; focus on a control in the card holds the
day, `cardHeld` reading again on the card's `focusout`; focus on the card's heading passes to the new card's). Progress's ranges are `offeredRanges(reach)` (`ChartRange`); the client's page keeps the content on the
shell's margin with `padding-inline: 0.5rem` taken back by a `-0.5rem` margin, so a focus ring at the edge has room
inside the sideways clip in every browser. The library's card with no demo is `.no-demo`, a row; its name link is at
least 1.5rem high (WCAG 2.5.8 beside the tab bar). The picker's `hasDemos()` decides the demo's place.

### T7 · Instructions where the lifting happens

**Fixes** SR4. Changes coaches' clients' player too: it keeps the exercise editor's promise, "Clients read
this in their workout, beside the demo."

**Today.** Neither `ClientExerciseView` nor `OwnWorkoutExerciseView` carries instructions
(`Modules/Training/TrainingContracts.cs:1144-1158, 1566-1573`). Media is copied at assignment and at workout
start; instructions never are. Only the library read returns them.

**Builds.**

1. `training."ProgramExerciseInstructions"` (program, exercise, text up to 8,000; unique; append-only; the
   tenant filter and the write guard). `AddMesocycleSnapshotAsync`, shared by Assign program and the house's
   Start, writes it for every prescribed exercise and approved swap. Edit weeks, Build next block and Replace
   session add only exercises new to the program. Running and coming programs are backfilled.
2. `ClientExerciseView.Instructions` is the row for the lift actually done. A workout of one's own reads the
   library live, as its demos do (MED-017): `OwnWorkoutExerciseView.Instructions`.
3. The player: a kit fold "How to do it" under the clip, line breaks kept, `dir="auto"`, hidden for a lift
   with none.
4. The picker: an info button on rows that have instructions (48 px, "How to do Back Squat",
   `aria-expanded`), opening the text under the row.

**Small details.** First copy wins, so a later library edit never reaches an assigned program. After a swap
the fold shows the swapped lift's text. Other apps put this one tap from the exercise's name inside the live
workout (section 5).

**Rules and docs.** TRN-012, an ADR 0007 line.

**Tests.** `Phase3TrainingWorkflowTests`, `B9ExerciseLibraryTests`, `N9c3HouseProgramTests`: an edit after
assignment does not reach the program; a swap's text; wrong tenant; `TenancyModelInvariantTests`. Web:
`pool-picker.spec.ts`, `today-training.own.spec.ts`, `today-training.interaction.spec.ts`.

**As built, T7** (19 November 2026), for later rows. The copy is `ProgramExerciseInstruction` (Training module;
`training."ProgramExerciseInstructions"`, unique on tenant, program and exercise, nullable `Text`, a check against blank
words, an append-only trigger and EF guard). `AddProgramInstructionsAsync(mesocycle, isNew)` in
`TrainingApplicationService.Instructions.cs` copies every lift and approved swap the program holds no copy of; it is
called by `AddMesocycleSnapshotAsync` (Assign program, the house's Start), `ApplyProgramEditAsync`,
`ReplaceSessionAsync` (which now answers a unique clash with 409) and `ApplyProgressionAsync`, so a row that adds
another way to bring a lift into a program calls it too. Reads go through `ReadProgramInstructionsAsync` (one query a
read) keyed by program and the lift actually done; a workout of one's own reads `HousePool.InstructionsAsync`. Both
views carry `instructions` as an optional field. The migration refuses its own revert while a copy exists that its
backfill would not rebuild as it is. On screen the player's fold is `app-disclosure.exercise-how` (`howToDo()`,
`.how-text`, styles in `today-training-clip.scss`); the picker's `hasHow()`, `opened`, `.how-slot`, `.how-toggle` and
`p.how`, and its rows' `with-how`, `with-demo` and `how-open` classes drive a container query (`picker-items`, under
15rem) that stacks the info button over the thumbnail beside the card.

### T8 · The day a workout was done, and what comes next

**Fixes** SR1, SR2, E23, X2. Changes every coaching space: a session done late shows the day it was done.

**Today.**

- `ScheduledDateSnapshot` is the planned day of a program's workout and the start day of a workout of one's
  own (`Modules/Training/WorkoutExecution.cs:29, 55`). History, records and the coach's exercise history print
  it as the day done. So a session started early shows a day in the future, and one done late shows the day it
  was planned for.
- `next` is the earliest future session of a visible week, whatever its workout
  (`Application/TrainingApplicationService.Reads.cs:68-73`). A session done early is still "next", and on its
  planned day Today lists it again as finished.
- "Last time" goes blank when the lift's latest finished workout holds no loaded set
  (`Application/TrainingApplicationService.Client.cs:925-964`) (E23).
- A workout takes notes without limit, 2,000 characters each, on finished workouts too. Today, history and
  each own-workout answer load all of them (X2).

**Builds.**

1. Rule `WorkoutDay` v1: the calendar day of `StartedAtUtc`, in the program's snapshotted zone, or the house's
   zone for a workout of one's own. A workout across midnight stays on the day it started. Stored as
   `WorkoutExecutions."StartedOn"`: set at the start, immutable in the trigger, indexed. Backfilled with the
   trigger disabled (precedent: `20261029110430_MealOptionOrder.cs`).
2. Readers that use it: history (`startedOn` beside `date`), records (their day and their order), the coach's
   exercise history, last time (the house's own fork goes), the workout page of T9a. The week's days gain
   `trained`.
3. Readers that keep the planned day: the week's `scheduled` and `completed`, Progress's planned against done,
   Coach Today, the timeline, Upcoming's list, and where a lift stands.
4. Next. The query adds `!item.HasStarted`. Today's schedule leaves out a session finished with
   `StartedOn < today`. The player's line reads "Next: Wed 18 Nov · Day B", the name in `<bdi dir="auto">`.
5. Last time reads the latest earlier day that holds a logged set of the lift (a reps-only set counts), not
   the latest day whatever it holds.
6. Notes: at most 30 for each author role on a workout; past that, 409 `workout_note_limit`, counted under the
   workout's row lock. Client reads take the newest 60.

**Small details.**

- For a coach's client only a session done late changes: history and records show the day it was done, and
  the week strip and the adherence numbers still count it on its planned day. Where the two days differ a
  history row says both: "Sun 15 Nov · planned for Wed 18 Nov".
- The backfill moves every `xmin`, so an open player gets one 409 and retries, as TRN-017 already handles.
- `StartOwnWorkoutAsync` reads the clock twice (`TrainingApplicationService.OwnWorkouts.cs:44, 56`): derive the
  day from the one instant.
- The note cap is per role, so a client cannot use up the coach's room.
- Open-source trackers file a workout under the owner's local day of its start (wger), and Ladder ticks the
  day a workout was completed (section 5).

**Rules and docs.** A new TRN rule for `WorkoutDay` v1; TRN-009, TRN-015, TRN-019, TRN-020, TRN-029.

**Tests.** `N9c3HouseProgramSessionTests`: finish early, then Upcoming names the next unstarted session and
Today on the planned day omits the finished one. `R25bClientTrainingProgramTests`,
`R33bClientProfileReadsTests`: early, late, across midnight, and early across a calendar week, in each
reader; the backfill equals `ClientSessionStatePolicy.StartedOn` for Asia/Beirut.
`Phase3TrainingHardeningTests`, `R51cTrainingNoticeTests`: the cap, and two notes at once. The second review's
`artifacts/trainee-second-review/early-session.mjs` reproduces SR1 and SR2: both of its findings must be gone.
Web: `today.models.spec.ts`, `today-training.interaction.spec.ts`, `training-program.spec.ts`.

### T9a · Own workouts: discard, and a past workout's page, the server

**Fixes** F6 (discard), F7. Decision D5.

**Today.** A workout is `InProgress` or `Completed`, nothing else. `protect_workout_execution` allows no
DELETE ever and no UPDATE once Completed; `protect_workout_exercise` and `protect_workout_set` freeze the rest.
A workout started by mistake can only be finished empty, and then stays in history for good. No client read
returns a finished workout's exercises and sets: history sends counts, and the coach's read answers 404 for a
workout of one's own, so nobody can open one.

**Builds.**

1. Discard. Status `Discarded`, and columns `RemovedAtUtc` and `RemovedByUserId` on `WorkoutExecutions`.
   `POST /api/training/me/workouts/{id}/discard { version }` answers 204, for a workout of one's own that is in
   progress. The execution trigger allows Discarded only from InProgress with no session behind the row, and
   freezes a removed row. The child triggers freeze on any status but InProgress. The partial unique index
   frees the next start by itself. Checks: the statuses; the removal columns set exactly when removed, and
   only with no session.
2. `EnsureMutable` refuses anything but InProgress: today a set save on a removed workout would reach the
   trigger and answer 500. The status-blind code follows: `ReadLastWorkoutStartsAsync`
   (`Application/CoachOverviewReader.cs:1082-1091`), the max's source check
   (`Application/StrengthApplicationService.cs:148-151`) and notes (`TrainingApplicationService.Client.cs:581`).
3. A past workout's read. `GET /api/training/me/workouts/{id}?notesSkip=` answers 200
   `ClientWorkoutDetailResult { isAllowed, accessReason, program, own, programName, startedOn, summary,
   actions { canLog, canFinish, canDiscard, canRemove, canCorrect }, nextNotesSkip }`. It reuses
   `ReadWorkoutDetailsAsync`, `ReadOwnWorkoutAsync` and `BuildFinishSummaryAsync`. 404 for another person's,
   another tenant's or a removed workout. Training closed answers 200 with the reason and no workout.

**Small details.**

- Nothing is erased: a discarded workout's rows stay, with who and when. It still counts in the ten starts a
  house day and in `platform-admin house clear`'s refusal.
- A repeat on a workout already discarded answers 204 without the version.
- Where the coach hides finished programs (TRN-031), the read sends actuals only for such a program's
  workout: no prescribed numbers and no coach notes. Otherwise this read undoes that protection.
- A house program's workout whose plan has closed answers `canLog = false, canFinish = true` (T16a uses it).
- The read supplies the `version` that finish, discard and correction need.
- Refusals: 404 another person's or removed; 403 Training closed; 409 `own_workout_only` for a program's
  workout, `workout_immutable`, `concurrency_conflict`.
- A coach's client gets the read too, read-only: every action is false. (T16c later lets them finish a
  workout left open when their plan stopped.)

**Rules and docs.** TRN-008, TRN-012, TRN-015, TRN-031, TRN-033; an ADR 0007 line. D5 is a business decision:
one page, ADR 0042, "A trainee corrects their own workouts", written here and completed by T9b. (0042 was
the next free number when this plan was written; take the next free one if it is taken.)

**Tests.** `N9b2OwnWorkoutTests`, `N9b2OwnWorkoutDatabaseTests`, `N9b2OwnWorkoutGapTests`,
`N9b2OwnWorkoutReviewTests`, `N9b2OwnWorkoutDomainTests`, `R25bClientTrainingProgramTests`,
`B19FinishedProgramsTests`. Add: discard frees the next start; two discards at once; a discard racing a set
save; a program's workout refused by route and by crafted SQL; a removed row refuses every write; the read for
own and program workouts, running and finished; another trainee 404; the coach's header 404; anonymous 401;
staff 403; the hidden-program case; the migration's revert.

**As built, T9a** (19 November 2026), for T9b and T9c. Server only; ADR 0042 is written. `WorkoutExecutionStatus`
gains `Discarded = 3`; `WorkoutExecution` gains `RemovedAtUtc`, `RemovedByUserId`, `IsRemoved` and `Discard(userId,
now)`, and `EnsureMutable` refuses any status but `InProgress` (`WorkoutExecution.RemovedRefusal` for a discarded
one). Migration `20261119041810_WorkoutDiscard`: the two columns, `CK_WorkoutExecutions_Status` (three values: T9b adds
`Voided`) and `CK_WorkoutExecutions_Removal` (removal columns exactly when `Discarded`, only with no session, never
finished: T9b widens it to `Voided`, which keeps `CompletedAtUtc`), the execution guard ("Removed workout history is
immutable" for any status but the two; "Only an unfinished workout of one's own is discarded"), the child guards'
`execution_status <> 'InProgress'`, and `protect_workout_note()` on `"RemovedAtUtc" IS NOT NULL`; Down refuses while a
workout is discarded. Routes: `POST /me/workouts/{id}/discard { version }` (204, `DiscardMyOwnWorkout`) and
`GET /me/workouts/{id}?notesSkip=` (`GetMyWorkout`, `ClientWorkoutDetailResult` with `program` a `ClientWorkoutView`,
`own` an `OwnWorkoutView`, `programName`, `startedOn`, `plannedOn`, `summary` a `WorkoutFinishSummaryView`, `actions`,
`nextNotesSkip` in steps of 60). `canRemove` and `canCorrect` are false until T9b sets them. Every other client write and
the note route answer 404 for a removed workout through `ClientExecutionRefusalAsync`; the set and swap saves map a
guard refusal to 409 `concurrency_conflict`; the coach's last workout start and a max's source skip a removed one.

### T9b · Own workouts: remove and correct, the server

**Fixes** F6 (the rest). Decision D5.

**Builds.**

1. Remove. Status `Voided`. `POST /api/training/me/workouts/{id}/remove { version }` answers 204, for a
   finished workout of one's own. The execution trigger lets a Completed row with no session change only its
   status to Voided, the removal columns, `MutationSequence` and the audit stamps.
2. Correct. `PUT /api/training/me/workouts/{id}/sets/{setId}/correction { repetitions, load, loadUnit,
   rpe | rir, version }` answers 200 with T9a's view. The set trigger lets only the four actual columns of a
   logged set change, on a finished workout of one's own. An AFTER UPDATE trigger writes the old values, who
   and when into append-only `training."WorkoutSetCorrections"`, as `EnrollmentStatusChanges` is written. The
   root's `MutationSequence` moves.

**Small details.**

- Nothing is erased. A removed workout's rows stay with who and when; a corrected set's old values stay in
  the corrections table. This is stricter than every tracker read for section 5: all of them hard-delete.
- Every reader already asks for `Completed` (history, records, last time, the week, Progress, the share
  facts, the coach's reads), so a removed workout leaves them with no change to their code. Records and last
  time are worked out on read: the 800 goes by itself, and later workouts are compared with what remains.
- A correction passes T5's guard (no empty done set) and the set's limits. One whose numbers already stand
  writes nothing.
- A max recorded from a set that is later corrected or removed keeps its own append-only record (STR-017).
  The ADR says so.
- A former trainee's record is read-only (ADR 0027): 409 `client_released`.
- A share picture already saved is a picture. It does not change.
- A program's workout stays frozen, in the house and in every coaching space.

**Rules and docs.** TRN-008, TRN-012, TRN-019, TRN-033; T9a's ADR.

**Tests.** A removed workout leaves history, records, last time, the week, Progress, the share facts, Coach
Today and the client overview; a correction keeps the old values and changes the records; a stale version
409; another trainee 404; a program's workout 409 by route and by crafted SQL; a blocked trainee 403; the
triggers' revert. `A13cCoachTodayRecordsTests`, `N9b5FreeProgressTests`, `R61aShareCardFactsTests`.

**As built, T9b** (19 November 2026), for T9c. Server only; ADR 0042 is complete. `WorkoutExecutionStatus.Voided = 4`;
`WorkoutExecution.Remove(userId, now)` and `CorrectSet(setId, reps, load, unit, rpe)` (false when the numbers already
stand), `WorkoutExecution.VoidedRefusal`, and `WorkoutSetCorrection`, read-only to the application. Migration
`20261119063452_WorkoutRemoveAndCorrect`: `CK_WorkoutExecutions_Status` with `Voided`, `CK_WorkoutExecutions_Removal`
widened (a removed workout keeps `CompletedAtUtc`), `training."WorkoutSetCorrections"` (the old reps, weight, unit and
RPE, `CorrectedAtUtc`, `CorrectedByUserId`) with `record_workout_set_correction()` and an append-only trigger, and the
workout and set guards rewritten; Down refuses once a workout is removed or a set corrected. Routes: `POST
/me/workouts/{id}/remove { version }` (204, `RemoveMyOwnWorkout`) and `PUT /me/workouts/{id}/sets/{setPerformanceId}/correction
{ repetitions, load, loadUnit, rpe, rir, version }` (200 `ClientWorkoutDetailResult`, `CorrectMyOwnWorkoutSet`). A
correction replaces all four values, so T9c's sheet, which shows the weight, its unit and the reps, sends the set's
effort back as it stands (`actualRpe`), or it is cleared. Each `OwnWorkoutSetView` now carries `isCorrected`, true once
a set of a finished workout was corrected: T9c's "Corrected". `canRemove` and `canCorrect` are true on a finished
workout of one's own and false everywhere else. A removed workout answers 404 on every route but remove (204 again),
discard included, and still counts in the ten a house day. The web client is not regenerated (T9c does it).

### T9c · Own workouts: discard, remove, correct, on screen

**Fixes** F6, F7 (the screens). Decision D5.

**Builds.**

1. Discard. In the player of a workout of one's own, the kit's `app-menu` (`icon="more"`, `size="touch"`,
   label "More for this workout") in `.player-top`, with one danger item. In the empty player "Discard
   workout" stands where Finish was. The dialog: "Discard this workout?" / "Nothing in it is kept." or "Its 3
   logged sets go with it. It won't be in your history." / "Discard workout" and "Keep training". Then Today,
   with the toast "Workout discarded."
2. A past workout's page. Route `/training/workouts/:workoutId` (`clientGuard`, under the tabs, Training
   lit), shaped like the exercise page: a back link "Training"; the kicker "Your own workout" or the
   program's name; the name; "Sun 15 Nov · 3 min"; one kit card an exercise, its sets as a list ("1 · 80 kg ×
   5", the record marks, "Not logged"), with targets on a program's workout; "Workout notes"; one filled
   action, "Start from this workout", for trainees. In history the row's top line (name and date) becomes the
   link, with a chevron, 44 px high. The `?workout=` link in notices keeps working.
3. Remove. The same menu on that page's header, never on a history row. "Remove this workout?" / "It leaves
   your history, and its sets stop counting for your records and last time." / "Remove workout" and "Keep it".
   Then Training, with the toast "Workout removed."
4. Correct. A `more` menu on each logged set of that page ("More for set 2 of Back Squat") opens a sheet
   "Correct this set", modelled on Progress's "Correct this weight" (`features/progress/entry-sheets.ts:277`):
   Load with its unit, Reps, "Was 800 kg × 5.", "Save" and "Cancel". The row then reads "Corrected".
5. The finish question on a workout of one's own with nothing logged loses "…and you can't change it
   afterwards". It reads "Nothing is logged yet. Finish it empty, or discard it."

**Small details.** No menu on a program's workout, so a coach's client sees only the new read-only page. The
dialogs take the player's dark mode. `UiConfirm` gains an opt-in danger look and a cancel label (it is fixed
to "Keep it", `ui/confirm.ts:24`). Each action queues behind `workoutSaveQueues` and sends the version; a 409
reads again. States: a skeleton; "This workout couldn't be loaded." with "Try again"; on a 404, "This workout
isn't in your history" with "Back to Training". Names take `dir="auto"`. Hevy and Strong both open a past
workout to full detail, with repeat and delete on its menu (section 5).

**Tests.** A new spec for the page; `today-training.own.spec.ts`, `training-program.spec.ts`;
`training-program.e2e.ts` at 320, 390, 200%, dark and axe; `workout-progress.e2e.ts`. A live spec: start by
mistake and discard; log 800 for 80, correct it, and watch the record go.

**As built, T9c** (19 November 2026). Web only; the API types were regenerated from T9b's server. `OwnWorkoutApi` gains
`get(id, notesSkip)`, `discard(id, version)`, `remove(id, version)` and `correctSet(id, setId, request)`, out of the
first download; `ownRefusal` reads `own_workout_only`, `own_workout_not_finished`, `set_not_logged` and `client_released`,
and `discardRefusalWords` words a refused discard. The player: a running workout of one's own has the kit's `app-menu`
("More for this workout", 44 px) in `.player-top`, its one item "Discard workout" in the danger colour, and an empty one
has "Discard workout" (`.discard-button`) where Finish was; `requestDiscard` asks through `ask()` with a new `tone`
argument (the dialog's answer outlined in the danger colour, dark over the player), `discardOwn` queues behind
`workoutSaveQueues` and sends the version, a refusal reads the day again, and `forgetWorkout` takes the workout, its
drafts, its typed note and the screen lock out of the page before Today and the toast "Workout discarded.". `load()`
asks the workout's own read for a running workout of one's own that Today's read no longer carries and drops it on a 404
(discarded on another phone or tab) instead of keeping it as finished elsewhere. Where the header is narrow for its text
(200%), its title takes a row of its own under ×, the clock and the menu (a size container on `.player-top`). The page:
`/training/workouts/:workoutId`, `PastWorkoutPage` (`past-workout.ts`, a `GuardedSheets` host, `confirmSheetLeave`),
mapped by `mapPastWorkout` (`past-workout.models.ts`: `setFigures`, `pastWorkoutIdFrom`); a program's set says what it
asked for through `setClientTargetText` (training-read.models.ts: reps, the coach's weight unless swapped, the effort,
never a step), and every set "1 · 80 kg × 5 · RPE 8", "Not logged", the PR mark from the summary's records and
"Corrected"; "Start from this workout" only where Training's history offers it (it reads the program, and the upcoming
read when one runs). "Correct this set" is `CorrectSet` (`correct-set-sheet.ts`), which sends the four values with the
logged RPE back. History's top line is `a.history-top` (`training-program-history.scss`, apart from the lists' sheet,
which is near its budget). `UiConfirm` takes `tone="danger"`. On a workout of one's own the finish question with sets
logged says only what stays true (section 3). The first download stays 518.79 kB.

### T10a · Routines, the server

**Fixes** F7's other half (repeating a workout). Decision D9, which changes decision 28.

**Today.** Every workout of one's own is named "Workout" (`Modules/Training/OwnWorkouts.cs:11`), and the
trigger fixes `SessionNameSnapshot`. "Start from this workout" copies a past one, chosen by its date. Every
free logger read for section 5 saves two to four routines for the person.

**Builds.**

1. `training."WorkoutRoutines"` (the client's profile; a name up to 60, unique for that client ignoring case
   and outer spaces) and `training."WorkoutRoutineExercises"` (place, exercise, sets 1 to 20). Tenant-owned:
   the filter, the write guard, tenant-aware indexes, `TenancyModelInvariantTests`.
2. Routes, for the house's trainees, each through `CurrentFor` and asking Training:
   `GET /api/training/me/routines`; `POST` `{ name, fromWorkoutId }` (the exercises of a finished workout of
   one's own, in order, each with the sets done there, at least one); `PUT /{id}` `{ name, version }` or
   `{ fromWorkoutId, version }`, which replaces what it holds; `DELETE /{id}` `{ version }`.
3. Starting from one. `POST /api/training/me/workouts { fromRoutineId }`. The workout takes the routine's
   name (a new column `WorkoutExecutions."OwnName"`, up to 60; null reads "Workout") and remembers
   `SourceRoutineId`, a plain id with no foreign key, since the routine may go. Exercises no longer in use
   are left out; with none left, 409 `routine_empty`.
4. A name at the finish. The finish request takes an optional `name` for a workout of one's own, written by
   the update that completes it.
5. The cap. A house setting `RoutinesOnFree` (1 to 50; empty keeps routines switched off: the routes answer
   404 and nothing shows). On Free, saving past it answers 409 `routine_limit`: "Free keeps {n} routines.
   Remove one to save another." Under a paid plan the ceiling is 50. When a plan ends every routine stays
   and can still be started; only saving a new one is refused.

**Small details.**

- A routine is a template, not a completed fact, so removing one is a real delete. Workouts keep their own
  name.
- Starting from a routine counts in the ten starts a day and is refused while a workout of one's own is
  open, as any start is.
- The read returns, for each routine, its exercises' names, its set counts and the day it was last started.
- `platform-admin house clear` refuses while a routine exists.
- When a plan ends Hevy keeps every routine usable and stops only new ones (section 5); the cap here does
  the same.

**Rules and docs.** A new TRN rule; TRN-033; CLI-023 (the setting); ADR 0041 (decision 28 as D9 changed it).

**Tests.** Domain: the name rule; the cap by tier. Integration: save, rename, replace, remove; the cap on
Free, none under a plan, and Free again; another trainee's routine 404; a coach's client 404; Training closed
403; two saves at once at the cap; a start from a routine holding an archived exercise; the setting empty;
wrong tenant; the migration's revert.

**As built, T10a** (19 November 2026), for T10b. Server only; the web client is not regenerated (T10b does it, and
gives the House page words for the new setting). Domain: `WorkoutRoutineRule` (a name of 1 to 60, `NameKey`,
`WorkoutName`, `Ceiling(routinesOnFree, onFree)`, `LimitRefusal`, the codes and words), `WorkoutRoutine` (`Save`,
`Rename` and `Replace`, which change nothing when nothing differs) and `WorkoutRoutineExercise` (`Position`,
`ExerciseId`, `SetCount`); `WorkoutExecution.OwnName`, `SourceRoutineId`, `DisplayName`, `StartOwn(..., name,
routineId)` and `Complete(now, ownName)`; `HouseSetting.RoutinesOnFree = 7` (1 to 50) and `HouseSettings.RoutinesOnFree`;
`HouseTierReader.HeldToFreeAsync`, which shares Progress's paid-plan read. Migration `20261119101410_WorkoutRoutines`:
the two tables (`UX_WorkoutRoutines_OneNamePerClient` on the normalized name, places 1 to 40, sets 1 to 20, the
library's exercise by a composite key, places deleted by cascade), the two columns, `CK_WorkoutExecutions_OwnName`, and
T9b's guard with the routine's id frozen from the start and the name changed only by the finish of a workout of one's
own; Down refuses once a routine is saved or a workout named. Routes: `GET /api/training/me/routines`
(`WorkoutRoutinesView`: the routines in the order saved, each `WorkoutRoutineView` with `routineId`, `name`, `version`,
`exercises` (`exerciseId`, `exerciseName`, `position`, `sets`, `inUse`) and `lastStartedOn`; then `limit`,
`isFreeLimit` and `canSave`), `POST` `{ name, fromWorkoutId }` (200, the routine), `PUT /{routineId}` `{ version,
name?, fromWorkoutId? }` (200, the routine), `DELETE /{routineId}` `{ version }` (204); `POST /me/workouts` takes
`fromRoutineId`, and the finish an optional `name`. `OwnWorkoutView` carries `sourceRoutineId`, so the finish screen
can compare the workout with its routine for "Update {name} to match", which is `PUT { fromWorkoutId }`. Every routine
route answers 404 while the setting is empty. Seven lines added to section 3.

### T10b · Routines on screen

**Fixes** V8, and the second review's row on the Free Training tab. Decision D9.

**Builds.**

1. Training, for a trainee with no program. The kicker reads "Your workouts". Before the first finished
   workout: the empty state, with "Start a workout, pick exercises and log each set." After it: no picture and
   no heading; a row of "Start a workout" (filled, touch), "Browse exercises" and "TB Gym's programs"
   (outlined); then "Your routines"; then "Finished workouts".
2. "Your routines": one card each, with the name, "5 exercises · last done Sun 15 Nov", "Start", and a menu
   holding "Rename" and "Remove". Remove asks "Remove {name}?" / "Workouts you did from it stay in your
   history." / "Remove routine" and "Keep it".
3. Today's start card. "Start a workout" stays the one filled action. Each routine is an outlined button
   under it, by name; past three, a link "All routines".
4. Saving one. On a past workout's page, "Save as a routine". On the finish screen of a workout of one's
   own, a field "Name this workout (optional)" and "Save as a routine". At the cap the button's place reads
   "Free keeps 3 routines. Remove one to save another."
5. After a workout started from a routine whose exercises or set counts changed, the finish screen offers
   "Update {name} to match" (outlined, one tap, no dialog). Hevy and Strong ask the same at the finish.

**Small details.** Training decides what to show once history has answered, with a skeleton until then, so
the page does not jump. With routines switched off none of this shows, and "Start from this workout" stays as
it is. Names take `dir="auto"` and wrap at 320 px.

**Tests.** `training-program.spec.ts`, `client-today.spec.ts`, `today-training.own.spec.ts`, a new routines
spec; `training-program.e2e.ts`, `client-today.e2e.ts`. A live spec: finish a workout, save it as "Push day",
start it from Today, change it, update the routine.

**As built, T10b** (19 November 2026). Web only; the API types were regenerated from T10a's server. `OwnWorkoutApi` gains
`routines()`, `saveRoutine`, `changeRoutine`, `removeRoutine` and `startFromRoutine`, out of the first download;
`workout-routines.models.ts` maps the list (`RoutineCard` keeps the steps a start takes, those still in the library),
words the limit, a card's line and the refusals, and compares a workout with its routine as a save would write it
(`workoutSteps`, `differsFromRoutine`). A 404 from the list reads as routines switched off everywhere. Training: the
kicker "Your workouts" for a trainee of their own with no program; a skeleton until history and the routines answer;
the empty state before the first finished workout, the row of actions (`[data-own-row]`) after it; "Your routines"
(`#routines`, `training-program-routines.scss`) wherever workouts of one's own start, each card with its name, its
line, Start and a menu with Rename (`RoutineNameSheet`, `routine-name-sheet.ts`, shared with both saves) and Remove
(the danger question); the page is a `GuardedSheets` host and its route asks before a typed name is left. Today: up to
three outlined starts in the hero's ink (`today-routines.scss`), "All routines" to `#routines` past them, the card drawn
once the list has answered. The past workout's page: "Save as a routine" under Start from this workout, Free's limit in
its place. The player: the routines read once a workout of one's own is shown or started there, which "Finish
workout?" waits for; while they are on it is `FinishQuestion` with "Name this workout (optional)"; the finish screen's
`FinishRoutine` (a dark `GuardedSheets` host: `GuardedSheets` gains an optional `modalMode`) offers Save as a routine,
the limit, or "Update {name} to match" for a workout from a routine that came out different. The House page words
`RoutinesOnFree`. The mocked Playwright guard lets the routines-off 404 through.

### T11 · Exercises of one's own

**Fixes** F4 (its second half), X7 (first part). Decision D4.

**Today.** A trainee writes nothing to the library, so an exercise TB Gym has not added cannot be logged at
all. The library's search matches each word against the name or any staff tag
(`Application/ExerciseLibraryApplicationService.cs:90-95`): a typed word shows which exercises carry a staff
tag, though LIB-006 says "never the staff's tags".

**Builds.**

1. An exercise of one's own: a name (2 to 80, unique for the trainee ignoring case) and a type from the
   library's list. The ExerciseLibrary module owns it, kept apart from TB Gym's library by its owner: no
   staff read, no library read, no program builder, no loader and no other trainee ever returns it. EF Core
   10's named query filters fit: the tenant filter always, and a "library only" filter that the owner's own
   reads alone switch off.
2. Routes for the house's trainees: `GET /api/exercise-library/me/own`; `POST` `{ name, type }`; `PUT /{id}`
   `{ name, version }`; `DELETE /{id}` `{ version }`. One that was ever logged is archived, not deleted:
   history keeps its name, and it leaves the picker and the count.
3. The cap. A house setting `OwnExercisesPerTrainee` (1 to 50; empty keeps the feature switched off). Past
   it, 409 `own_exercise_limit`: "You can keep {n} exercises of your own. Remove one to add another."
4. Where it counts. Only in the owner's workouts of their own and in their routines, never in a program. Its
   sets count for history, records and last time as any exercise's. Its type cannot change once a set is
   logged on it.
5. The picker. A section "Your exercises" above TB Gym's. At the end of the list and on an empty search,
   "Can't find it? Add your own exercise", opening a sheet: Name, Type, "Only you can pick it. It isn't added
   to TB Gym's exercises.", "{n} of 7 used", "Add exercise".
6. The trainees' library search matches names only: `Search` takes `matchTags`, and the trainees' read passes
   false.

**Small details.** TB Gym's coach sees a trainee's sets on such an exercise where they see any set (D6),
under the name as it was logged. The library page lists them under "Your exercises", with T6's compact tile.
The uniqueness of a library name holds among library rows only. Names take `dir="auto"`. Hevy and JEFIT give
seven on their free plans, and Fitbod keeps them private to the account (section 5).

**Rules and docs.** LIB-006 ("searched by name"), a new LIB rule, TRN-033, CLI-023, ADR 0041 (its "nobody but
the house's staff adds" line as D4 changed it). MED-002 does not change.

**Tests.** `B9ExerciseLibraryTests`: no staff read returns one. `N9b1ExercisePoolTests`: a tag word finds
nothing for a trainee and still finds it for staff; another trainee never sees one. `N9b2OwnWorkoutTests`:
logged, then in history, records and last time. The cap, and two adds at once; a coach's client 404; wrong
tenant; `TenancyModelInvariantTests`, `ModuleDependencyTests`. Web: `pool-picker.spec.ts`,
`exercise-pool.spec.ts`; `workout-progress.e2e.ts`, `exercise-pool.e2e.ts`.

**Split** by its chat (19 November 2026), as T9 and T10 were: **T11a** is the server, items 1 to 4 and 6 with the
rules and docs and the server's tests; **T11b** is item 5, the library page's "Your exercises" with T6's compact tile,
the House page's words for the new setting, the regenerated web client, the web tests above and the live pass.

**As built, T11a** (19 November 2026), for T11b. Server only; the web client is not regenerated. An exercise of one's
own is a row of `exercise_library."Exercises"` with `OwnerClientProfileId` (a composite key to the client's profile),
made by `Exercise.CreateOwn` and changed by `ChangeOwn` (`OwnExerciseRule`: a name of 2 to 80, `NameKey`, the type,
the codes and words); the library's edit refuses it. The table's tenant filter is now named `Tenant`, beside a second,
`LibraryOnly`, which keeps every existing read the library's; `HousePool.LibraryAndOwnOf` and `PickableForAsync` are
how an owner's own paths reach their rows. Migration `20261119174754_OwnExercises`: the column and key,
`CK_Exercises_OwnExercise`, `UX_Exercises_OneOwnNamePerClient` (the owner's rows still kept) and the library's name index
filtered to the library's rows; Down refuses once one is added. `HouseSetting.OwnExercisesPerTrainee = 8` (1 to 50).
Routes (`OwnExerciseService`, TenantClient, routine writes): `GET /api/exercise-library/me/own` (`OwnExercisesView`:
`exercises` in natural order of name, each `OwnExerciseView` with `exerciseId`, `name`, `type`, `version` and
`isLogged`; then `limit`, `used` and `canAdd`), `POST { name, type }` (200, the exercise), `PUT /{exerciseId} { name,
type?, version }` (200; what stands answers 200 whatever version), `DELETE /{exerciseId} { version }` (204, then 404).
Codes: `own_exercise_limit`, `own_exercise_name_taken`, `own_exercise_type_locked`, `concurrency_conflict`; 400 under
`name` or `type`. Every route answers 404 while the setting is empty, 403 to staff and while Training is closed. A
workout of one's own adds one through the usual `POST /me/workouts/{id}/exercises { exerciseId, version }`; routines
save and start it; the pool never lists it and searches names only (`Search(..., matchTags)`). The House page's
`Record<HouseSetting, ...>` (`platform-house.models.ts`) will not compile after T11b regenerates the client until
`OwnExercisesPerTrainee` has words.

**As built, T11b** (19 November 2026). Web only; the API types were regenerated from T11a's server. `OwnExerciseApi`
(`own-exercise-api.ts`: `list`, `add`, `change`, `remove`) and `own-exercises.models.ts` (`OwnExerciseCard`,
`OwnExerciseList`, `withOwnExercise` and `withoutOwnExercise` in the server's order of name, `matchesOwnSearch` with the
server's every-word rule, `ownNameIssues` with the server's key, the used line, the limit and the refusals) are out of
the first download. `OwnExerciseSheet` (`app-own-exercise`) adds one (Name, Type from Strength, "Only you can pick it.
It isn't added to TB Gym's exercises.", "{used} of {limit} used", "Add exercise") or edits one (its type only while
`isLogged` is false; after a conflict it keeps what the trainee changed and takes the rest fresh). The picker reads the
list once as it opens (any failure, the 404 included, shows nothing of it), lists "Your exercises" above "TB Gym's
exercises" (`[data-own-list]`, `[data-library-list]`), emits `PickedExercise` (`{ id, name }`), which the player's
`addExercise` now takes, and ends TB Gym's list with `OwnExerciseOffer` (`[data-own-offer]`, a dark `GuardedSheets`
host): "Can't find it? Add your own exercise", or the limit in its place, never while a search is on its way; the new
exercise goes into the workout at once and its row takes focus. The library page is a `GuardedSheets` host (its route
asks before typed work is left) with "Your exercises" (`[data-own-exercises]`, `exercise-pool-own.scss`): T6's compact
tile, no link, a menu with Edit and Remove; TB Gym's names are a level under "TB Gym's exercises" while it shows. The
House page words `OwnExercisesPerTrainee`. The mocked Playwright guard lets the switched-off 404 of the list's read
through.

### T12a · Records by strength, the server

**Fixes** F12, E28. Decision D10. Changes records in every coaching space.

**Today.** A record is the heaviest load at an exact rep count (`ExactRepsLoad` 1, ADR 0031). So the first set
at every rep count is one, and 60 kg × 7 is a record right after 60 kg × 8. The owner's example: 110 kg × 15
is the stronger performance than 120 kg × 5, and the rule cannot say so. Records are worked out on every read
and never stored. History and the summaries load every earlier set of the lifts shown
(`Application/TrainingApplicationService.Program.cs:442-466`) (E28).

**Builds.** `StrengthRecords` version 2: three kinds, and one function for the set save, the finish summary,
history, the records lists, the share facts and Coach Today.

1. **PR** (`StrongestSet`). A set's strength is `SetStrength` v1: the load itself for a single, else
   load × (1 + reps ÷ 30), reps above 30 counted as 30, to three decimals. A set is a PR when its strength is
   above that of every earlier set of the exercise in that unit.
2. **Heaviest weight** (`HeaviestWeight`). Its load is above that of every earlier set of the exercise in
   that unit, for at least one rep.
3. **Most reps** (`MostReps`). For a set logged with no weight: more reps than every earlier no-weight set of
   the exercise.
4. All-time. "Earlier" is every completed set of every workout the person finished before this one started,
   and the sets before it in this workout, read in the rule's order (exercises by place, then sets by place),
   as today.
5. The first workout that holds a counted set of an exercise, in that unit, is the starting line: nothing in
   it is a record.
6. A tie is not a record. Kilograms and pounds are never compared.
7. A set that is both a PR and the heaviest weight is marked PR alone.
8. Contracts. Each record carries its `kind`. `estimatedMax`, the PR's strength, is sent only to someone who
   may see it: staff always, a coach's client always, a trainee only while a paid plan of the house grants
   today. For a trainee on Free it is null: the mark shows and the number does not.
9. The records lists (`/api/training/me/personal-records` and the coach's) return, for each exercise and
   unit, the standing PR, the standing heaviest weight when it is another set, or the most reps: the newest
   twelve exercises, as today.
10. The earlier bests come from grouped SQL (the highest strength, load and reps for each exercise and unit,
    over workouts finished before this one started), not from loading every earlier set.

**Small details.**

- Fixed reference cases. After 100 kg × 10 (133.333): 110 × 15 is a PR (165.000), and then 120 × 5 (140.000)
  is Heaviest weight only. 60 × 8 then 60 × 7: nothing. 112.5 × 1 after 100 × 5 (116.667): Heaviest weight
  only. 40 reps count as 30.
- `SetStrength` ranks sets and is shown as an estimate. It never works out a program's weight: there Epley
  v1 keeps its ceiling of 12 reps (STR-005, STR-016 and STR-017 do not change).
- Effort (RPE) does not enter it. A record is what was lifted.
- Everything is worked out on read. From the day this ships every screen shows records by the new rule, old
  workouts included, and nothing stored changes. A share picture saved before keeps what it shows.
- A removed workout or a corrected set changes the records by itself (T9b).
- Hevy counts heaviest weight and best one-rep max as separate records, and gives none on a first-ever log;
  Ladder's PR is "max weight or highest 1RM estimate" (section 5).

**Rules and docs.** ADR 0043, "Workout records v2" (T9a's ADR takes 0042 first; take the next free number
if 0043 is taken), supersedes ADR 0031 and names the three kinds and
`SetStrength` v1. TRN-019, TRN-030. N9's "no calculations on Free" gains "a record's estimate is hidden on
Free".

**Tests.** Domain reference tests for every case above, and: the first workout none; lb after kg none; a
lift prescribed twice in one session; a swapped lift; a no-weight set after a weighted one; the set save
equals the summary; key and version pinned. `A3TrainingRecordDomainTests`, `A13cTrainingRecordDomainTests`,
`A3TrainingRecordTests`, `A13cCoachTodayRecordsTests`, `R25bClientTrainingProgramTests`,
`R61aShareCardFactsTests`. `estimatedMax` null for a Free trainee, and present for a Pro+ trainee, a coach's
client and staff. History's query count, before and after.

**As built, T12a** (19 November 2026), for T12b. Server only; the web client is not regenerated. The rule is
`StrengthRecords` 2 (`Modules/Training/StrengthRecords.cs`, with `SetStrength` 1) and every read goes through
`Application/WorkoutRecordsReader.cs`. Each record now carries `kind`, one of `StrongestSet` ("PR"), `HeaviestWeight`
and `MostReps` (`CoachActivityRecordKind` with the same names on Coach Today and the client page), and `estimatedMax`,
a PR's strength to three decimals, null on the other kinds and for a trainee held to Free. A Most reps record sends
`load` and `unit` null. The set save keeps `isPersonalRecord` (true for any kind) and adds `recordKind` and
`estimatedMax`; `personalRecordRuleKey` is "StrengthRecords", version 2, everywhere. The records lists return per
exercise the PR and, when heavier, the Heaviest weight for each unit, then Most reps, in that order, for the twelve
exercises with the newest record; a lift logged once lists its PR. The program's share facts count every mark. Until
T12b regenerates the client, today's screens label every kind "PR" and draw a Most reps record as "0 kg × N"; the web's
mocked fixtures still pin "ExactRepsLoad" (`src/testing/*-fixtures.ts`, `e2e/training-program.e2e.ts`,
`e2e/workout-progress.e2e.ts`). The live spec `finished-programs.e2e.ts` now expects no PR badge on a client's first
workout.

### T12b · Records by strength, on screen

**Fixes** F12 (the screens). Decision D10. Changes coaches' screens too.

**Builds.**

1. The marks. The player's chip, toast and pill, the finish summary, history rows and the past workout's
   page show "PR", "Heaviest weight" or "Most reps". Toasts: "New PR: 110 kg × 15", "Heaviest weight yet: 120
   kg × 5", "Most reps yet: 15".
2. The finish summary and a history row list, for each exercise, one line a kind: the best set of that kind
   in the workout.
3. The records lists (Progress's "Personal records", the coach's "Strength records", the client page). For
   each exercise: "PR · 110 kg × 15 · Sun 15 Nov", and under it "about 165 kg estimated max" when the server
   sends it; "Heaviest weight · 120 kg × 5 · …" when it is another set; "Most reps · 15 · …".
4. An ⓘ beside "Personal records" opens: "PR is your strongest set so far on an exercise. Sets are compared
   by an estimate of the most you could lift once: weight × (1 + reps ÷ 30). So 110 kg × 15 beats 120 kg × 5.
   Heaviest weight is the most weight you have lifted for at least one rep. Your first workout with an
   exercise sets your starting line."
5. Share cards: "New PR" or "Heaviest weight" with the set, and the estimate only where the server sent it.
6. Coach Today's feed and the client overview's last workout name each record by its kind.

**Small details.** One mark a set. At 320 px "Heaviest weight" wraps under the set, never beside it. The ⓘ is
the kit's popover, reachable by keyboard. Coaches and their clients see the same marks and the same number.

**Tests.** The player's specs, `finish-moment.spec.ts`, `training-program.spec.ts`,
`progress-dashboard.spec.ts`, `share-card.models.spec.ts`, `coach-today.models.spec.ts`;
`workout-progress.e2e.ts`, `share-cards.e2e.ts`, `coach-today.e2e.ts`. A live spec with the owner's example
(110 × 15, then 120 × 5): as a Free trainee, the marks and no number; as a coach's client, the number.

### T13a · Telling the trainee, the server

**Fixes** P2, P10 (the server's part), E9. Decision D11.

**Today.** A trainee's ask and "I've paid" tell the staff in-app. Nothing tells the trainee anything: not when
a plan is booked (`Application/HousePlanAskService.cs:488-517`), when an ask is closed with a reason, when a
plan is ending or has ended, or when staff cancel it. "Free raises no plan notices" was meant for Free's own
four; the paid silence was a builder's recorded choice (plan line 2035). No setting holds a way to reach TB
Gym.

**Builds.**

1. Notices to the trainee, in-app, written in the event's transaction through one shared helper. Each opens
   `/plan`.

   | Event | Kind | Title and body |
   | --- | --- | --- |
   | Booked, a next plan too | `HousePlanBooked` | "TB Gym booked your plan" / "Your payment is recorded. Open My plan to see the days it runs." |
   | An ask closed | `HousePlanAskClosed` | "TB Gym closed your ask for a plan" / "Open My plan to read why. Nothing you have changes." |
   | Cancelled by staff | `HousePlanCancelled` | "TB Gym cancelled your plan" / "Your own workouts keep going, and everything you logged stays yours. Open My plan." |
   | Ending soon | `EnrollmentEndingSoon`, the house's words | "Your plan ends soon" / "Your own workouts keep going after it. To carry on, open My plan." |
   | Ended | `EnrollmentExpired`, the house's words | "Your plan has ended" / "Your own workouts keep going, and everything you logged stays yours. To add a plan again, open My plan." |

2. The house's words for `PaymentRequired`, `EnrollmentActivated` and `EnrollmentRenewed`, so no ordinary
   route tells a trainee about "your coach".
3. When. Ending soon at 09:00 house time on `RenewalEligibility.EndingSoonDay` (three days before the
   exclusive end, never before the first day); ended at 09:00 on the end day. Booking schedules both.
   Cancelled is raised in `ChangeStatusAsync` for a trainee's plan only, never when the relationship ended.
4. Email: the one generic service email, for trainees who turned email on (NOT-009). No new email words.
5. At dispatch the notice is checked again: the profile is current and linked; a booked notice is dropped if
   its plan was cancelled; ending soon is dropped when another paid plan ends later; ended is dropped when
   one grants today. A blocked trainee is told nothing, as today.
6. E9. The staff's two ask notices are dropped at dispatch once the ask has an outcome.
7. The contact (D11). A house setting `ContactWhatsApp` (a number in international form, checked as the
   website's WhatsApp number is; empty shows no contact). `HousePlansView.contact` is sent only while the
   trainee has an open ask or a paid plan running or to come.
8. `ClientSelfProfile.houseTier` (Free, Pro+, Max or none) for T13b's links.

**Small details.**

- One notice an event: a replayed booking returns before any write, and a lost race rolls the outbox row
  back. Keys: `house-plan-booked:{enrollmentId:N}:v1`, `house-plan-ask-closed:{askId:N}:v1`,
  `enrollment:{id:N}:cancelled:v1`, and the existing enrollment keys.
- No template names Free, Pro+, Max, a price or a day (NOT-006).
- The new kinds need a migration widening `CK_NotificationOutboxItems_Vocabulary`
  (`Persistence/GymDbContext.Notifications.cs:37-39`) and words in
  `features/workspace/undelivered-notices.models.ts`.
- A person who is also a coach's client gets these in the house's inbox only.
- No notice promises a time. What TB Gym promises after "I've paid" is the owner's sentence (section 3).

**Rules and docs.** SUB-020 ("raises no plan notice" goes), SUB-012, NOT-006, NOT-009, CLI-023, CLI-026.

**Tests.** `N9c1HousePlanAskTests`, `Phase6B1NotificationDispatchTests`, `Phase6B3ANotificationChannelTests`,
`Phase6B1NotificationDispatchDomainTests`. Add: each notice once (a double tap, a replay, two staff at once);
dropped after a cancel, a next plan or leaving; a wrong-tenant recipient; nothing sensitive in a row or a log
line; a coach's client keeps the coach's words; the contact sent only in its states.

### T13b · Telling the trainee, on screen

**Fixes** P2, P10, V14, E10, and the second review's row on My plan at 320 px.

**Builds.**

1. My plan. The house's part moves into a lazy component of its own first: the page's styles compile to 7.49
   kB against an 8 kB limit.
   - "Your plan": the open ask first, then paid plans, then Free as one row: "Free · no end date · since
     {day}" / "Your own workouts from TB Gym's exercises. It keeps running beside any plan you add." No
     included list.
   - "Plans you can add": Pro+ before Max (the server orders by tier, then name, length and price). Each
     card: the name, the staff's words, "Adds to Free:" (Pro+: "TB Gym's programs, one at a time"; Max: "A
     coach from TB Gym: your program, meals, check-ins and messages"; and any other feature ticked), then each
     option on one line with its length and price together, and its Ask button. A full Max keeps its card,
     after Pro+.
   - Before paying, under the Whish number and its Copy button: "Send {price} from your own Whish account."
     and, when the admin has set it (T19), "In Whish the account shows as {name}. Check it before you send."
   - After "I've paid": "TB Gym checks its Whish account by hand and books your plan once the money is there.
     You'll get a notification when it does." With a contact set: "Something wrong, or it's taking long?
     Message TB Gym on WhatsApp at {number}." The number is text, and a `wa.me` link.
   - A cancelled plan: "TB Gym cancelled this plan. You're on Free, and everything you logged stays yours."
   - On a running Pro+ plan, "Choose a program". On each Pro+ plan on sale, "See the programs".
   - The page reads again when it becomes visible and when a plan notice arrives (E10), so a booked or
     closed ask no longer still offers "I've paid".
2. Today, for a trainee: one line under the start card, linking to My plan, and nothing once a plan has
   ended.
   - "Your ask for {plan} is waiting for your payment."
   - "You told TB Gym you paid for {plan}. It's booked once the money is there."
   - "{plan} runs until {day}."
   - "Your next plan starts {day}."
3. Today, on Pro+ with no program: a card "You're on Pro+. Choose a program to follow." with a filled
   "Choose a program". Training, with a plan and no program: "TB Gym's programs" becomes the filled action.

**Small details.** The two "Adds to Free" lines are the app's sentences about what the server enforces; the
owner may reword them. Nothing of item 3 shows to a Max trainee. Check 320 px and 200%: the option's length
and price stay on one line or wrap together.

**Tests.** `client-plan.spec.ts`, `house-plans.models.spec.ts`, `client-today.spec.ts`,
`notification-inbox.models.spec.ts`; `N9c1HousePlanAskTests` (the order). `me.e2e.ts` at 320 and 390, light
and dark, 200%; `client-today.e2e.ts`, `notifications.e2e.ts`.

### T14a · The staff's money desk, the server

**Fixes** P1, P3, P8, P13 (its second half), E7, E8. Decisions D14 and D16.

**Today.**

- Staff read asks one trainee at a time. Coach attention v9 returns nothing for a self-directed trainee
  (`Modules/Clients/CoachAttentionPolicy.cs:85-88`), so with money waiting Today says "Nothing needs you
  today."
- The API takes a plan's tier (`houseTier`) and the plan sheet sends none. A Pro+ option needs no Training,
  though starting a program needs a plan that holds it.
- "Start a plan" lists every option. The server refuses Free and Max but books a priced Pro+ as unpaid from
  the day typed (`Application/CommercialApplicationService.cs:833-884`), tells the trainee "It starts once
  your coach has your payment.", and that unpaid row pushes any later paid booking to start the day it ends
  (E7).
- A zero-price Max option can be made and never used (E8).

**Builds.**

1. Money asks under Needs you (D14). One set-based read in `CoachOverviewReader.LoadStatesAsync`, in the
   house only: the open asks of the clients in scope, each with its "money sent" row. Coach attention v10:
   kinds `PlanAskMoneySent` and `PlanAskWaiting`, raised for every client, self-directed included.
   `PlanAskMoneySent` ranks first of all. `PlanAskWaiting` ranks after `NoPlan` and never makes a client
   "Needs attention". An item's `Since` is when the money was said sent (else asked), its `Date` the house
   day asked, its `SubjectId` the ask.
2. A plan's tier. `ProductCatalog.sellsHouseTiers`. `CreateOffer` refuses a Pro+ option without Training:
   "A Pro+ plan covers Training: TB Gym's programs are what it sells." `HousePlanAskRule.IsAskable` asks the
   same, so an option made earlier is neither listed nor askable. A zero-price Max option is refused when it
   is made.
3. No unpaid plan. In `AssignCoreAsync`, so for Renew too, after the Max refusal: a priced Pro+ or Max option
   for a self-directed profile answers 409 `house_plan_needs_payment`: "A trainee's Pro+ or Max is booked
   together with its payment, so no paid day passes unpaid." A zero-price Pro+ option still starts, and a
   client the house invited is unchanged.
4. Booking in one step, with no ask (D16).
   `POST /api/commercial/clients/{clientProfileId}/house-plan-bookings { offerId, payment { method,
   reference, receivedOn }, idempotencyKey }`. The same transaction and the same rules as booking from an
   ask: the exact price, an append-only receipt in the plan's currency, the plan from today or from the day
   the running one ends, Max only while a place is free, a blocked trainee refused, and the trainee's booked
   notice. An open ask of that trainee for that tier is closed as Booked in the same transaction.

**Small details.**

- `Items` throws on an unmapped kind (`Application/CoachOverviewReader.cs:621`).
- The read is skipped outside the house, so coaches' query budgets stand (`B4bTodayTests.cs:310`,
  `B4aClientsTableTests.cs:246`).
- A Coach sees the asks of trainees whose record names them; the Owner every current trainee's; a former
  trainee's never.
- An ask's age is counted in house days against the view's `today`, never the browser's.
- `AskAsync` reads the offer without its features (`HousePlanAskService.cs:143-144`): add the include, or the
  new rule passes silently.
- The idempotency key is bound to the offer and the payment. The same booking sent twice answers the first;
  a changed payload with the same key conflicts.
- A read-only house would list and refuse the write; T18 removes that state for the house.
- An unpaid Pro+ row already made by the old path keeps delaying bookings until staff cancel it. T14b says so
  on such a row.

**Rules and docs.** CLI-018 (v10), CLI-020, CLI-026 (its "raises nothing on Coach Today" changes for money
asks), SUB-019, SUB-020, SUB-021.

**Tests.** `CoachAttentionDomainTests` (v10's reference cases), `B4bTodayTests`, `B4aClientsTableTests`,
`R31CoachOverviewTests`, `N9c5MaxCoachedTests`, `N9b1FreePlanTests`, `N9c1HousePlanAskTests`,
`N9c5MaxPlacesTests`, `Phase2CommercialWorkflowTests`. Add: a Coach never sees another coach's trainee's ask;
a former trainee's never lists; another workspace sees none; the order with ties; one more query in the house
only. Pro+ without Training refused on both routes, and an old one not offered; a tier refused in a coach's
space and from a client. The ordinary route refused on Start and on Renew, with nothing stored and no outbox
row. The one-step booking: once under a double tap; a changed payload refused; racing the ask's own booking;
the last Max place; a blocked trainee; a Coach who is not the trainee's; another workspace.

### T14b · The staff's money desk, on screen

**Fixes** P1, P3, P8, V10 (the screens), and S5's first two lines: a plan with a tier, and asks across
trainees, no longer need a developer. Decisions D14 and D16.

**Builds.**

1. Coach Today, Needs you:
   - "{name} says they've paid" · "Said {ago} · asked {n} days ago" · "Book plan", which opens the booking
     sheet (`/clients/{id}/service?ask={askId}`, as `?pay=` does).
   - "{name} asked for a plan" · "Asked {n} days ago · no money said sent yet" · "Open ask".
   - Clients: a chip "Asks for a plan ({n})", shown above zero. The rows' tags come from the same items.
2. New plan, in the house only: a required choice with no default, "TB Gym plan":
   - "Pro+ · trainees ask for it and start TB Gym's programs"
   - "Max · TB Gym coaches the trainee"
   - "Neither · you start it yourself on a client's page"
   - Under it: "This can't be changed later." Unanswered: "Choose what kind of plan this is."
   - Pro+ locks Training on; Max locks its four. The sell line becomes "Trainees pay {price} by Whish for
     {length}. You book it from their ask once the money is there."
3. "Book a plan" on a trainee's page (D16). The sheet lists the Pro+ and Max options on sale, asks how the
   money came (the receipt's methods, as Record payment has them) and its reference, shows "{name} gets
   {plan} from {day} to {day}.", and books in one step. With an open ask: "{name} asked for {plan} on {day}.
   Booking it here closes that ask."
4. "Start a plan" on a trainee's page leaves out Free, Max and every priced Pro+ option, and says "Pro+ and
   Max are booked with their payment: use Book a plan." `overlappingPlan` skips Free rows, so the false
   "already has Free … Start on … or later" goes.
5. Free's card loses Renew, Pause and Cancel and reads "TB Gym's own plan. It starts and renews by itself."
   A trainee's paid card shows Renew switched off, with the server's sentence. An unpaid Pro+ row from the
   old path reads "Not paid. Cancel it, then use Book a plan." Plans you sell marks Free "TB Gym's own plan",
   with no menus.
6. V10. The access panel (`features/clients/client-service.models.ts:901-906`): when the plan that grants is
   Free, "Open · Free, no end date". Otherwise a day carries its year when it is not this year, in "Open
   until", "Plan ended" and "Opens" alike.

**Small details.** Session packs show no "TB Gym plan" choice, and a coach's space never sees it.
`primaryAction` can still fill Renew on an ended tiered row (`client-service.models.ts:734-739`): it must
not. The long sheet is checked at 320 px and 200%. The age of an ask shows everywhere it is listed, since asks
never lapse.

**Tests.** `coach-today.models.spec.ts`, `clients.models.spec.ts`, `product-sheets.spec.ts`,
`products.models.spec.ts`, `plan-sheets.spec.ts`, `client-service.models.spec.ts`,
`client-service-forms.models.spec.ts`; `coach-today.e2e.ts`, `clients.e2e.ts`, `commercial-products.e2e.ts`,
`client-service.e2e.ts`. Live: a trainee asks and says they paid, Today lists it first, and it is booked from
Today; then cash, booked with no ask.

### T15 · Trainees shown as trainees

**Fixes** S1, S2, and the staff side of L10 from the coachless review: staff read "Not set up yet" on nearly every trainee, and "Setting up is not finished" on their intake. Decision D15. The owner's Q3 (2 December 2026): the tiers read Free · Pro · Max, and `ProPlus` stays its name in code. Only TB Gym's own space changes: no field is set and no word changes in a coach's space.

**Today.**

- A Free trainee's row on Clients reads, to the Owner, "Coached by {coach}" when their record names a Coach. It also reads "Not set up yet"; the plan "Free · Training · 365 days · Free · Ends 1 Dec 2027"; and the pill "On track" (`features/clients/clients.models.ts` `clientRow` and `planCell`, `clients.html`). A trainee whose record names nobody reads "Waiting for a coach" and sits under the Coach chip's "Waiting for a coach", though the server keeps trainees off the waiting list (CLI-026, `Application/CoachOverviewReader.cs` `ReadWaitingForCoachAsync`).
- Their page shows:
  - "Active · 364 days left" in the header (`features/clients/client-workspace.ts` `planStatus`) and on Service & access's card (`client-service.models.ts` `daysLeftPill`);
  - "Messages go through {coach}." to the Owner and "Messaging isn't part of this plan." to the coach;
  - "Waiting for a coach" when nobody is named;
  - the panel "Coach and access" with its "Coach" line, and the Owner's "End coaching" / "Only the owner can end coaching. The client's record is kept, read-only." / "End coaching with {name}?" / "End coaching permanently" (`client-service.html`, `client-coach.html`, `client-release.html`).

  The header can name Free beside a running Pro: `currentEnrollment` (`client-overview.models.ts`) takes the first active plan covering today, newest start first, and a yearly Free row can start after the Pro plan did.
- Their intake tells the named coach "{name} has not finished setting up. Still needed: height, a goal, and starting weight." (`features/intake/intake-profile.ts` `setup`), though a trainee's answers are optional.
- The list, Today and a client's page already read every trainee's tier, in one tagged read in the house (`CoachOverviewReader.LoadScopeAsync`, `HouseTierReader.TiersAsync`), only to tell Max apart, and then drop it. Each row carries `selfDirected` (`Modules/Clients/CoachOverviewContracts.cs` `ClientOverviewRow`, true for a trainee Max does not coach), which no staff file reads. No row, page or count carries a tier. This month on Today counts trainees among "Active clients". The month page (`Application/CoachMonthReader.cs`) reads no profile at all.

**Builds.**

1. The server, with no new query on the list, Today or a client's page:
   - `ClientOverviewRow.trainee` (self-directed, on Max too) and `houseTier` (`Free`, `ProPlus`, `Max`; null when no tier grants, as for a blocked trainee), kept from the tier read `LoadScopeAsync` already makes. The tier is the Clients module's enum CX02a added for `ClientSelfProfile.houseTier`. If CX02a has not run, this row adds it, named apart from Subscriptions' `HouseTier`, which `Application/CoachOverviewReader.cs` and `Application/ClientProfileApplicationService.cs` import beside it.
   - `ClientPlanSummary.isHouseFree`, selected in the plan summaries' own read; and `planEndsOn` null when Free names the plan.
   - The same `trainee` and `houseTier` on `CoachClientDetails`, from the tier read `ToCoachDetailsAsync` (`Application/ClientProfileApplicationService.cs`) already makes for a self-directed profile. That read keeps the tier, not only whether Max coaches.
   - The trainees' counts, `{ total, free, proPlus, max }`, on `CoachMonthView` (Today, from the scope it holds) and on `CoachMonthReportView`. The month page gets them in the house only, from one tagged read of the caller's current trainees, their access decisions in one batch, and the tier read. The counts are null outside the house and when the caller has no trainee. The Owner counts every current trainee, a Coach those whose record names them (CLI-013).
2. The names. Every tier named below comes from `houseTierName(tier)` in `core/i18n/house-tier-names.ts`, the web's one source of them: "Free", "Pro" (`ProPlus`) and "Max". CX02b makes the file, with `houseTierName` and `houseTierLine`; if it is not there when this row starts, this row makes it with both, as CX02b's item 1 says.
3. Clients, in the house, on a list that holds a trainee: a "Tier" chip built like the Coach chip, with "Everyone", "Invited clients", "Free", "Pro" and "Max" (`?tier=clients|free|proplus|max`). Once chosen, it reads "Tier: Pro". The lede counts them apart: "12 clients · 300 trainees · 9 need attention".
4. A trainee's row:
   - the pill "Free", "Pro" or "Max" in place of "On track";
   - "Trains on their own", and on Max "Coached by {coach}" as today;
   - no "Not set up yet";
   - for Free, the plan cell "Free" and "No end date", without its length and price;
   - with nobody named, "Trains on their own", and not under the Coach chip's "Waiting for a coach". On Max they wait as a coach's client does.
5. A trainee's page:
   - the header's pill "Free" with no days, and the line "Free · no end date". Free names the page only when no other plan is live. Service & access's card for Free shows the same pill;
   - "Free and Pro have no Messages." in place of "Messages go through {coach}." and "Messaging isn't part of this plan.";
   - the Owner's coach line "Trains on their own" in place of "Waiting for a coach";
   - on their intake, no "Setting up is not finished" card while they are not on Max, since a trainee's answers are optional. On Max the card stays, as for a coach's client.
6. Service & access for a trainee:
   - the panel "TB Gym and access";
   - the Owner's coach line "Named coach", with "{coach} sees what {name} logs, books their plans, and coaches them on Max."; with nobody named, "Nobody is named yet." beside "Choose a coach";
   - "Remove from TB Gym" / "Only the owner can remove a trainee. Their record is kept, read-only, and they can't sign up again by themselves." / the dialog "Remove {name} from TB Gym?" / "Remove permanently" ("Removing…").
7. The trainees' own line (D15). The coaching numbers stay as they are, trainees included. In the house, This month on Today and the month page add "Trainees: 300 · Free 280 · Pro 15 · Max 5".

**Small details.**

- A blocked trainee has no tier: "Trainee" and "Access blocked".
- An Owner who is the named coach gets no coach line.
- The removal dialog, for a trainee, says "we email them that their access has ended", the email's own words (`Modules/Tenancy/WorkspaceNoticeMailContracts.cs`). With email off it says "nobody emails them that their access has ended". It ends "They can't sign up again by themselves, but you can invite them back later."
- The chip row wraps at 390 px; names keep `dir="auto"`.
- None of the fields is set in a coach's space, and a client the house invited is not a trainee.
- "Pro" is the screen's name for `ProPlus`: the chip's value stays `proplus`.
- Staff keep their own verbs ("Book plan", "books"); a trainee's "confirms" waits for CX27 and CX28 (section 3, Left out: the asking words on Membership).
- The counts are today's: a former trainee is not counted, and one who came back counts once.
- The starter line under CLI-013 ("Full Body Starter · 2 of 6 done") is CX14's, with its own query cost.

**Split, if the session runs short.** First item 1 with its tests and `npm run api:generate`; then items 2 to 7. Its chat split it so (2026-12-03): T15a builds item 1, its server tests, the regenerated client and the rules' server lines (CLI-018, CLI-020, CLI-026, SUB-018, SUB-019, ARCHITECTURE.md); T15b builds items 2 to 7 and the small details on screen, the UI plan's §5 and §6, the Vitest and Playwright files and the live pass.

**Rules and docs.** CLI-018 (the row's fields), CLI-020 (Today's line), SUB-018 (the month page reads trainees in the house), CLI-026 (their row and page say so), SUB-019. ARCHITECTURE.md's This month page paragraph (its reads in the house). UI plan §5 C1, C2 and C3, and §6 (the staff's words for a trainee).

**Tests.** `R31CoachOverviewTests`, `B4aClientsTableTests`, `B4bTodayTests`, `B10dThisMonthTests`, `N9a1HouseTests`, `N9b1FreePlanTests`, `N9c5MaxCoachedTests`. Add:
- the tier on a row for Free, Pro, Max and a blocked trainee;
- Free's null end and `isHouseFree`;
- `trainee` false and `houseTier` null for a client the house invited and in a coach's space;
- the fields on a client's page;
- a Coach opening a trainee whose record names another Coach gets 404, and another workspace's staff read none;
- the pinned query counts of the list, Today and a page unchanged in a coach's space;
- in the house, the tiers still read in one command (`HouseTierReader.TiersTag`, measured as `N9c5MaxCoachedTests` does), with no command more than before this row;
- the month page's count unchanged in a coach's space, and a house case that pins it and shows that two more trainees cost no query;
- a house of 3 Free, 1 Pro, 1 Max and 1 invited client reads "Trainees: 5 · Free 3 · Pro 1 · Max 1", and a blocked trainee counts in the total alone;
- a Coach's line counts only their own.

Vitest: `house-tier-names.spec.ts`, `clients.models.spec.ts`, `clients.spec.ts`, `client-workspace.spec.ts`, `client-service.spec.ts`, `client-service.models.spec.ts`, `client-coach.spec.ts`, `client-release.spec.ts`, `client-intake.spec.ts`, `coach-today.models.spec.ts`, `month.models.spec.ts`. Playwright: `clients.e2e.ts`, `client-service.e2e.ts`, `coach-today.e2e.ts` and `this-month.e2e.ts`, at 390 px, 1440 px and 200% text. A live pass on a demo of its own, with trainees it signs up (Free, a confirmed Pro, a Max with places set, a blocked one), as the Owner and as the Coach. Stills are for its own check only: 390 px, 360 px at 200% text, dark, and 1440 px for these staff screens.

### T16a · Programs that cannot trap, the server

**Fixes** P4, P5, P6, P11, SR3, E2, E3, E4, E5. Decisions D2 and D18.

**Today.**

- A plan starts the house day staff book it, or the day the running one ends. A block must end inside it:
  the last day to start is `passEndExclusive − weeks × 7` (`Modules/Training/HousePrograms.cs:311-316`). With
  a four-week plan and a four-week block that is the booking day itself, and every renewal gives block 2 the
  same single day.
- A program's workout left open when its plan stops takes no more sets (409 `program_plan_closed`) but may be
  finished. No read reaches it: Today, the week and Upcoming all drop a closed program. Start under a new
  plan then answers `mesocycle_overlap`, because the old block cannot be cancelled while a workout is open
  (`TrainingMesocycle.cs:189-192`). A test pins the block (`N9c3SAWorkoutStillOpenUnderACancelledPass…`).
  The sets logged in that workout appear in no read (E3).
- A finished block under a cancelled plan still holds its days (E2).
- No route lets a trainee stop a program. The maxes route has no idempotency key (E4). The catalogue calls a
  finished block "running" (E5).
- The catalogue sends the template's description, whose builder placeholder reads "Add a short description
  for your team (optional)", to every trainee, Free included (SR3).

**Builds.**

1. The plan and its programs (D2: access stays for the paid period only). `HouseProgramRules` 1.1:
   `StartDays(passDays, weeks) = passDays − weeks × 7 + 1`, and the constant `ComfortableStartDays = 7`.
   `HouseProgramListingView` gains `shortestPassDays` and `startDays`, against the shortest Pro+ option on
   sale. It warns; it never refuses.
2. A workout left open (P5) becomes finish-only, with no deadline. `GetUpcomingAsync` adds, on its first
   page, the caller's in-progress workouts of a begun house program whose plan does not grant, whatever
   their day (five at most), each marked `finishOnly`. `HouseProgramRunningView` gains `planEnded` and
   `openWorkoutSessionId`. `ClientProgramView` gains `planClosed`, in place of the web's inference
   (`features/training/training-program.ts:400-407`). T9a's read answers `canFinish` and supplies the
   version.
3. E2. Under a cancelled plan, finishing a block's last session does not complete the block
   (`MarkSessionCompleted(…, completeWhenAllDone: false)`). It stays a block the next Start can close:
   `StrandedProgramsAsync` matches `Planned` blocks only
   (`Application/TrainingApplicationService.HousePrograms.cs:689-690`), and the database frees only a
   cancelled one. Start is then no longer refused until the old last day.
4. Stop (P6). `POST /api/training/me/house-programs/started/{programId}/stop { version }` answers 200
   `{ programId, name, stoppedOn }`. Only a program the caller started (a `HouseProgramStart` row), under
   Start's profile lock: `Cancel`, with the lifecycle reason "Stopped by the trainee." 404 otherwise; 403
   Training closed; 409 `program_workout_open` ("Finish the workout you started first."), `lifecycle_conflict`
   (a finished program keeps its dates, TRN-013), `concurrency_conflict`. A program already stopped answers
   200. Start gains a cap of three a house day (409 `house_program_daily_limit`), since each start copies a
   whole program.
5. What trainees read about a program (SR3). `HouseProgramListing.About` (optional, 600 characters) on
   `PUT …/house-listing` and on both views. The catalogue's `description` reads it, never the template's.
6. E4. The trainee's maxes route takes an idempotency key.
7. The calculator (D18). `POST /api/strength/me/maxes/from-set { exerciseId, load, repetitions, unit,
   idempotencyKey }` and a preview route, reusing STR-017 whole: Epley v1, 1 to 10 reps, `TrainingMaxShare`
   v1 at 90%, both records append-only. Open under the conditions typing a max has (STR-021). The trainee
   types the set; nothing is read from their log, so decision 19's note stands.
8. E5. The catalogue's `running` is the block still running, not one whose every session is done.

**Small details.**

- Every day is the house's, from the server.
- A new plan never reopens the old block (TRN-011). The next Start closes it. The trainee starts that
  program again from week 1, or the next block, which already opens from the cancellation day.
- A paused plan that resumes clears `finishOnly`. At a plan's last midnight a set save answers 409
  `program_plan_closed`.
- A stopped block does not open the next block of its run: block 2 still waits for a block 1 that ran to its
  end. A stopped program's typed maxes stay, and the same program starts again from week 1.
- Stop answers 404 for a Max trainee's assigned program and for a coach's client.
- A coaching space gets no `finishOnly` from this row (`HouseProgramsClosedAsync` is empty outside the
  house). T16c gives a coach's client theirs.
- Everfit sells programs "that clients can start, stop, pause on their own" (section 5).

**Rules and docs.** TRN-034, TRN-013, TRN-015, SUB-020, STR-017, STR-021, ADR 0036 (the calculator for a
trainee), ADR 0041.

**Tests.** `N9c3HouseProgramDomainTests` (`StartDays`), `N9c3HouseProgramTests`,
`N9c3HouseProgramSessionTests`. A plan cancelled, paused then resumed, and ended by its date; a session
started early; the block's last session. The pinned
`N9c3SAWorkoutStillOpenUnderACancelledPassHoldsTheNextStartUntilItIsFinished` changes: the workout is listed
finish-only, and the Start goes through once it is finished. A finished block under a cancelled plan holds no
days. Stop then start the same day; stop with a workout open; another trainee; a coaching space; stop and
start at once; the cap; block 2 still closed. A trainee never reads the template's description. The
calculator's two records equal the coach's for the same set. A double tap on a max writes one record.

### T16b · Programs that cannot trap, on screen

**Fixes** P4, P5, P6, P9, P11, SR3, E25 (the screens). Decisions D2 and D18.

**Builds.**

1. The day to start by. On every card under a plan, whether it can start or not, and also while maxes are
   still missing (E25): "Start by {day}. It has to end before your plan does." On Free, from the plans on
   sale: "With {option} you have {n} days to start it." The offer sheet and, in the house, Plans you sell
   warn: "With {option}, a trainee can start {program} only on the day the plan is booked. Sell a plan at
   least a week longer than the block." The booking sheet adds "{name} has to start {longest program} by
   {day}."
2. A workout left open (P5).
   - Today, a card "Finish your workout": "“{session}” in {program} is still open. Its plan isn't running
     now, so nothing more can be logged. Finish it to keep what you logged in your history." with "Open
     workout".
   - The player, a banner: "This program's plan isn't running now. You can't log more here. Finish the
     workout to keep what you logged." The inputs, the swaps and the note box are off.
   - Training's hero: the closed sentence, then "One workout is still open." with "Finish it". Under a
     running plan also "Your plan is running. Choose a program."
   - The programs page, and the server's 409: "Finish the workout you started in “{program}” first. Then you
     can start another program." with "Finish that workout".
3. Stop (P6). A text button "Stop this program" on the programs page's running card. The dialog "Stop
   {program}?": "Its sessions close today and can't be reopened. Everything you logged stays in your history.
   You can start another program straight away, or this one again from week 1. Your plan still ends on
   {day}." When true, also "Block 2 of {run} opens only after block 1 has run to its last day." and "No other
   program fits the days left on this plan." Buttons "Stop program" and "Keep going". Toast "{program}
   stopped." The Start question loses "TB Gym's other programs wait until it ends."
4. Workouts of one's own beside a program (P9). Training, always for a trainee: "Start a workout of your
   own" (outlined; the hero's "Start workout" stays the one filled action), "Browse exercises", "TB Gym's
   programs", and "Start from this workout" on every row. Today: one quiet link in the program's card, "Start
   a workout of your own". With a workout of one's own open, Today adds "Also scheduled today: Day A".
5. Typing a max (P11, D18). The sheet reads: "Your training max is the heaviest weight you could lift once
   with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 kg, a
   set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start. After that it holds
   for the whole block." Beside each box, "Work it out from a set": weight × reps (1 to 10) shows "Estimated
   max 116.67 kg. Training max at 90%: 105 kg." and "Use 105 kg". The Start question adds "Weights come from:
   Back squat 140 kg, …".
6. What trainees read (SR3). The offer sheet gains "What trainees read about it" and loses "Trainees also
   read the program's description." The publish preview, when the program is offered, says "TB Gym offers
   this program to trainees. Publishing changes what the next trainee who starts it copies."

**Small details.** One filled button a page. On the hero the quiet link takes `--tb-on-brand`. The player
switches to finish-only on the 409 at a plan's last midnight and keeps the drafts on screen. Finish sends the
workout's version, and reads again on a 409. An empty "What trainees read" prints nothing. The trainer
partner reads the training-max sentence before it ships (section 3).

**Tests.** `house-programs.models.spec.ts`, `house-programs.spec.ts`, `house-listing-sheet.spec.ts`,
`house-plan-book.spec.ts`, `today.models.spec.ts`, `today-training.spec.ts`, `training-program.spec.ts`,
`client-today.spec.ts`, `program-publish-preview.spec.ts`. Playwright: `house-programs.e2e.ts`,
`client-today.e2e.ts`, `training-program.e2e.ts`, `program-builder.e2e.ts`, `client-service.e2e.ts`. Live,
the first review's worst journey again: a workout left open, the plan cancelled, a new plan booked, the
workout finished from Today, a program started; then Stop, and another program started the same day.

### T16c · Programs that cannot trap, a coach's client

**Fixes** E24. Decision D21. Changes every coaching space. Built after T9a, T9c, T16a and T16b: it reuses the
past workout's read and page, the `finishOnly` mark and Today's "Finish your workout" card.

**Today.**

- In a coach's space Training is open only while a plan of the client's grants it. Once none does, every
  workout route answers a bare 403 before anything else, finishing included
  (`Application/TrainingApplicationService.Client.cs:861-864`). The `finishing` flag skips only the house's
  plan check (`:867`), which a house trainee reaches because Free keeps Training open
  (`Application/CoachingFeatureAccessService.cs:194-203`). A coach's client has no Free.
- No read returns the workout. Today, the week and Upcoming answer 200 with `isAllowed: false`, the reason
  and nothing else. The player needs them open, so it draws "Training is not available".
- While the workout is open the coach can neither cancel nor close the program: 409 `lifecycle_conflict`
  (`Modules/Training/TrainingMesocycle.cs:189-192` and `:211-214`), read as "{name} has a workout open right
  now. Cancel the program once it is finished." A new program on days the block holds answers 409
  `mesocycle_overlap`. Releasing the client skips that program, which then stays open for good
  (`Application/ClientProfileApplicationService.cs:452-453`).
- The coach meets this less often than E24 first said. The coach's program read sends no blocks for a
  lapsed, paused or blocked client (TRN-023), so Cancel is not on screen then. The read opens again once
  the next plan is booked and before it begins (`CoachTrainingReadPolicy`), and that is where the 409 is
  met. It bites hardest after a plan was cancelled or paused early: the block still holds days to come.
- Nothing closes a workout but the client's own Finish: no worker and no coach action. The statuses are
  InProgress and Completed (T9a adds two more, for workouts of one's own only).

**Builds.**

1. The rule, `FinishOnlyWorkout` v1, in `Modules/Training/` beside `CoachTrainingReadPolicy`. The server asks
   the feature decision first, as today, and reads its reason. Closed by the plan (`Expired`, `Cancelled`,
   `Paused`, `PaymentRequired`, `NotStarted`), the client's own program workout that is still in progress is
   finish-only. Closed by the person (`MembershipInactive`, `RelationshipBlocked`, `PlatformBlocked`), it
   stays shut. `NoEntitlement` stays shut too: nobody who never held Training has a program's workout.
2. Finish. `POST /api/training/me/workouts/{id}/complete { version }` answers 200 with its summary for a
   finish-only workout. A set, a swap, a note and Start answer 403 as today, so nothing new begins.
   Finishing a block's last session this way does not complete the block (T16a's
   `completeWhenAllDone: false`): the coach closes or cancels it.
3. Finding it. With Training closed by the plan, Upcoming keeps `isAllowed: false` and its reason, and adds
   `finishOnly`: the caller's open program workouts, oldest first, five at most, each
   `{ workoutId, sessionName, programName, startedOn }` and nothing else. Today's read and the week stay as
   they are.
4. Reading it. T9a's `GET /api/training/me/workouts/{id}` answers for a finish-only workout with
   `isAllowed: false`, the reason, and the workout as logged: the exercises' names and the sets as they
   stand, as it already does for a hidden finished program (TRN-031). No prescribed numbers, coach's notes,
   swaps, demos, last time or workout notes. Of its `actions` only `canFinish` is true. Once the workout is
   finished, the read is closed again like the rest.
5. The client's screens. Today, above the card that says why Training is closed, T16b's card: "Finish your
   workout" / "“{session}” is still open. Nothing more can be logged while Training is closed. Finish it to
   keep what you logged." / "Open workout", outlined beside "Ask to renew". It opens the past workout's page
   (T9c), not the player, which has nothing to read. The page shows the line "Nothing more can be logged
   while Training is closed. Finish this workout to keep what you logged.", the sets as logged ("Not
   logged" for the rest) and one filled action, "Finish workout". Finish shows the usual summary once, then
   Today, with the toast "Workout finished." Training, under its closed sentence: "One workout is still
   open." with "Finish it".
6. The coach's words. The two refusals read "{name} has a workout open. They can finish it from Today, even
   while their plan isn't running. Cancel the program once it is finished." (or "Close the program…"). Once
   it is finished the session reads done, and both actions go through.

**Small details.**

- A blocked client gets 403 and no listing. So does a former client: a released or departed one is refused
  at the workspace, and back on a new record the old workout answers 404. Their program stays as ADR 0027
  leaves it.
- A paused plan counts as a plan that is not running, as in the house (TRN-034; L30).
- The rule follows the reason, not the space: wherever Training is closed by the plan, a program's open
  workout is finish-only. A house trainee never meets it, since Free keeps Training open and T16a's rule is
  theirs. A workout of one's own is not covered: it holds no program.
- A plan that grants again clears `finishOnly`: the workout is an ordinary open workout again. At a plan's
  last midnight a set save answers 403; the player then reads Upcoming again and opens the workout's page.
- Several open workouts are each finish-only, five a read. No notice is sent. No migration.
- Left as today, since D21 chose the client finishing it over a coach closing it: a blocked client's open
  workout still holds the program until the coach unblocks them, and a released client's program with a
  workout open stays open.

**Rules and docs.** A new TRN rule. SUB-009 gains its one named exception, read from the decision's reason.
TRN-013, TRN-015, TRN-023, and TRN-034's last sentence ("a coaching space is unchanged"). D21 is a business
decision that changes ADR 0006's "deny by default" for this one write: written there in a few lines. ADR
0007 and ADR 0027 gain a line each.

**Tests.** Domain: the rule for every `FeatureAccessReason`. `ClosedBetaTrainingReadTests`:
`Slice1ReadsRejectWrongRolesTenantsClientsBlockingAndExpiredAccess` changes (an expired plan lists the open
workout under `finishOnly`; a blocked client still gets none). Add: finish after a plan ended, was
cancelled, was paused, and with the next one unpaid or still to come; a set, a swap, a note and Start
refused in each; the read sends no prescription; a blocked client 403; another client 404; a forged tenant
header; anonymous 401; staff 403; a stale version 409; two finishes at once; the block's last session
leaves the block open; then Cancel program 200 and a new program on its days.
`ReleaseLeavesAProgrammeWithAWorkoutInProgressAsItIs` stays as it is. Web: `today.models.spec.ts`,
`client-today.spec.ts`, the past workout page's spec, `training-program.spec.ts`,
`client-program-forms.models.spec.ts`; `client-today.e2e.ts`, `client-training.e2e.ts`. Live: a plan
cancelled with a workout open, the workout finished from Today, the program cancelled by the coach and a new
one assigned on its days.

### T17 · One starter program on Free

**Fixes** F3's root (Free shows the weakest part of the app). Decision D1, which changes the owner's word of
11 November.

**Builds.**

1. `HouseProgramListing.OpenOnFree`: at most one offered program (a partial unique index). Refused for a
   program whose sets work a weight out from a max: "A starter program has typed weights only: Free has no
   calculations." (STR-021).
2. Start on Free. With the flag, the plan a start stands on is the trainee's Free row, with no fit check.
   Three places learn it: the Free refusal in `EvaluateCoverageAsync`
   (`Application/TrainingApplicationService.cs:716-722`); the trigger's `'ProPlus'`
   (`Persistence/Migrations/20261113234054_HousePrograms.cs:188`); and the sessions gate, which for a Free
   row asks whether Free grants today, not whether that year's row is the one it was started under.
3. One program at a time, unchanged. A trainee who buys Pro+ in the middle of the starter finishes it or
   stops it (T16a).
4. The starter may be block 1 of a run. Block 2 then reads "Opens on {day}. It needs Pro+."
5. Screens. The offer sheet: a box "Free trainees can start this one", with "Only one program can be the
   starter." The programs page: the starter's card says "Free", and Start works with no plan. A new
   trainee's Today, until they have started the starter or finished a workout of their own: the filled
   action is "Start TB Gym's starter program", with "Start a workout of your own" outlined beside it. T4's
   first-run card ends, after Save, on the same two actions.

**Small details.** Free renews by itself as a new row each year: a starter running across that day keeps
opening, which is why the gate asks "does Free grant today". The starter's sessions follow the house's week
and may be done on any day of it, as a trainee's sessions already may. No plan notice is raised. A trainee
who stops the starter can start it again from week 1. Caliber builds a free person's workouts before its
paywall, and a free JEFIT account keeps two plans (section 5).

**Rules and docs.** TRN-011, TRN-034, SUB-019; N9's decision 26 as D1 changes it; ADR 0041.

**Tests.** `N9c3HouseProgramTests`, `N9c3HouseProgramSessionTests`, `N9b1FreePlanTests`. A Free trainee
starts the flagged program and no other; a second flagged listing refused; a program needing a max refused;
sessions stay open across Free's yearly renewal; Pro+ booked in the middle of the starter; block 2 refused on
Free; a coach's space 404; the trigger by crafted SQL. Vitest and Playwright for the three screens.

### T18 · The house is not billed

**Fixes** P14. Decision D8. Only the house changes: coaches' spaces are billed and lock as now.

**Today.** The monthly run invoices every active workspace (`Application/PlatformInvoiceRun.cs`, `IssueForMonthAsync`). Billable clients are everyone with an activated plan holding any feature, zero-price included (`Application/PlatformBillingReader.cs`, `CountAsync`), so every trainee. A discount must end. An unpaid invoice past its read-only day fails every staff write that is not marked `AllowedWhileWorkspaceReadOnly`: Book, Close, Choose a coach, programs, the library, messages (`Security/TenantAuthorization.cs` asks `WorkspaceBillingLock.IsReadOnlyAsync`, in `Application/WorkspaceBillingService.cs`). Trainees still sign up, ask and say they paid. A test pins this (`N9c1HousePlanAskTests.N9c1AnUnpaidHouseCannotBookOrCloseAnAskWhileItsTraineeMaySayTheMoneyWasSent`). Other places work the same state out from the unpaid invoices on their own, not through `IsReadOnlyAsync`: the coach app's banner (`GET /api/billing/access`, `WorkspaceBillingService.GetAccessAsync`); the Billing page's and the admin's status (`PlatformBillingReader.StateAsync`, through `PlatformInvoiceStatusPolicy.Workspace` in `Modules/PlatformBilling/PlatformBillingRules.cs`) and each invoice's lock flag (`PlatformBillingReader.ToView`); the reminders (`PlatformInvoiceRun.QueueRemindersAsync`, across workspaces); and the check before a billing email is sent (`Application/WorkspaceNoticeMailService.cs`, `BillingNoticeStillTrueAsync`). The admin can void an invoice and issue a new one in the same step (`Application/PlatformBillingAdminService.cs`, `VoidInvoiceAsync` with `Reissue`, which adds the void before it builds the new invoice), and the void sheet ticks "Issue a corrected invoice" by default (`features/platform-admin/platform-sheets.ts`). The Billing page names a "Read-only from" day under every unpaid invoice (`features/billing/billing.html`). The Worker logs each run's counts (`src/backend/TB.Gym.Worker/PlatformBillingWorker.cs`, `LogIssued`).

**Builds.**

1. A new rule, PBL-013: "The house is not billed: while a space carries the house mark it is issued no invoice, sent no billing email and is never read-only." No schema: the mark is `Tenants.IsHouse` (`Modules/Tenancy/House.cs`), set only by `platform-admin house set`.
2. The run and its reminders skip the house. Each reads the mark again in the workspace's own scope before an invoice or a reminder is written, so a mark set during a run holds. The check before sending drops a billing email for the house, so one queued before the mark never goes. `InvoiceRunOutcome` gains `NotBilled`: the spaces skipped for the mark, which the Worker's log line counts too.
3. `WorkspaceBillingLock.IsReadOnlyAsync` answers false for the house, inside its one query, which also frees it from an earlier invoice (the platform admin voids that one without reissue). The banner's read answers the same for the house: not read-only, not overdue, no read-only day. Its invoices' lock flag reads false.
4. A new `WorkspaceBillingStatus.NotBilled`, which `PlatformInvoiceStatusPolicy.Workspace` gives the house before every other state. `BillingWorkspace` carries the mark, read in `PlatformBillingReader.WorkspacesAsync`, so the PlatformBilling module reads a flag and never the Tenancy module.
5. Voiding an invoice of the house with `Reissue` answers 409 `house_not_billed`, "TB Gym's own coaching space isn't billed. Void it without a new invoice.", and writes nothing: the refusal comes before the void is added. Without `Reissue` it voids as today.
6. Screens, after `npm run api:generate`. The Billing page reads "TB Gym's own coaching space isn't billed." and shows no estimate of the month and no How to pay. Earlier invoices stay listed as issued, and an unpaid one names no read-only day. The admin's list shows "Not billed" in the neutral tone, sorts it last, counts it under All only and leaves it out of the tiles (owed, owing, read-only, overdue), a leftover invoice included. The space's page says the Billing page's sentence, and its void sheet offers no new invoice for the house: no "Issue a corrected invoice" box. The admin's run line adds ", {n} not billed" when there is one.

**Small details.** The read-only allow list does not change, and Book and Close are not added to it: that list is for reads and personal settings. Coaches' spaces lock as now. A space that loses the mark is billed from the next run (`house clear` is refused once the house holds a sign-up or a self-directed trainee). The notes plan expected the platform admin to grant the house a 100% discount ("the test's full discount", its line 1259). It is no longer needed, and one already granted may stay. No staff write costs a query more: the mark rides in the lock's own query. The house's estimate still counts every trainee, and no screen shows it as owed. `billingStatusLabel` and `billingStatusTone` (`features/billing/billing.models.ts`) switch with no default, so the compiler names each place the new status needs. `features/billing/billing.ts`'s status sentence and `features/platform-admin/platform-admin.models.ts` (rank, filters, tiles, the next line, the status sentence) use defaults or `if` chains, so each is changed by hand. These pages are lazy: measure the first download before and after anyway (478.74 of 520 kB).

**Rules and docs.** PBL-001 (every workspace but the house), PBL-002, PBL-003 (an invoice of the house is corrected by a void alone), PBL-005, PBL-013; ADR 0028 and ADR 0041 amended; ARCHITECTURE.md's read-only paragraph (one clause: never the house); the notes plan's lines 1259 and 1337 superseded. AGENTS.md's "An unpaid workspace is read-only for staff" is no longer exact for the house. This row edits no agent instructions: it adds the one-clause amendment ("An unpaid workspace, the house aside (PBL-013), is read-only for staff …") under section 3's "Waiting for the owner".

**Tests.** The allow list stays pinned, unchanged, by `PlatformBillingTests.PlatformBillingOnlyTheReviewedRoutesStayOpenWhileAWorkspaceIsReadOnly`. The N9c1 test becomes "a house past its read-only day still books and closes": an invoice issued before the mark and left unpaid past its day, then Book and Close succeed and `/api/billing/access` says not read-only. `PlatformBillingTests`:
- no invoice and no issued email for the house while a coach's space is invoiced in the same run, with the outcome counting one not billed;
- a second run, and two runs at once, issue nothing for it;
- no reminder and no email sent for the house's earlier unpaid invoice;
- a coach's unpaid space still refused (403 `workspace_read_only`) in the same test;
- the mark cleared, then billed by the next run;
- a void with reissue refused on the house's invoice with nothing written, and without reissue accepted;
- the owner's read and the admin's list say `NotBilled`;
- as today, anonymous 401 on `/api/billing/access`, and a non-member naming the house in `X-Tenant-Id` refused.

`PlatformBillingDomainTests` for the status (the house wins over ReadOnly, Overdue, Trial and Active). Vitest: `billing.models.spec.ts`, `billing.spec.ts` (the sentence; no estimate, How to pay or read-only day), `platform-admin.models.spec.ts` (rank, filters, tiles), `platform-admin.spec.ts` (the run line), `platform-space.spec.ts`, `platform-sheets.spec.ts` (no new invoice offered for the house). Playwright: `platform-admin.e2e.ts` (the list's row, axe).

### T19 · The Whish number, safely

**Fixes** P15, E11.

**Today.** The number is checked for its form, versioned and audited, and only the platform admin changes it.
But it is typed once, nobody is told when it changes, and the page shows only the last change. My plan reads
it when it loads, so an open page keeps the old one. "I've paid" records no destination, so staff cannot tell
which account to look in.

**Builds.**

1. Typed twice. For this setting the PUT takes `{ value, confirmValue, expectedVersion }`; a mismatch answers
   400 on `confirmValue`: "Type the number again: the two don't match." A last step shows "Trainees will send
   money to {new}. Until now: {old}. {n} asks are waiting for payment."
2. Its history. `GET /api/platform-admin/house/settings/WhishNumber/changes`, shown as History on the House
   page: who, when, the number.
3. Open asks. `HousePlansView` gains `whishNumberVersion` and `whishNumberChangedOn`. `money-sent` takes the
   version the page showed and stores it as a nullable `SentToNumberVersion`; it never refuses, since the
   money was sent. My plan, when the number changed after the ask: "TB Gym's Whish number changed on {day}.
   Send your money to this number." The staff's row, when the stored version is not the one in force: "Says
   it was sent to the earlier number {number}."
4. Notices, in the change's transaction, dropped once a later change is in force.
   - To the house's Owner and Coaches: "TB Gym's Whish number for plans changed" / "Trainees now see the new
     number. Money for an open ask may have gone to the old one: check both before you close an ask."
   - To each trainee with an open, unpaid ask: "TB Gym's Whish number changed" / "Open My plan for the new
     number before you send money."
5. E11. The House page shows how many asks are open beside each setting they depend on: the Whish number and
   Max's places.
6. The account's name. A house setting `WhishAccountName` (up to 80 characters; empty shows nothing): the
   name Whish shows a sender for that number. T13b prints it under the number, so a trainee can check it
   before sending. A change to it follows the number's own steps: typed twice, kept in History, and told.

**Small details.** Whish cancels a transfer only with the receiver's agreement, so a wrong digit cannot be
undone by TB Gym: the name under the number is the trainee's own check. The transfer's trigger lists its
columns (`Persistence/Migrations/20261113155845_HousePlanAsks.cs:393-402`): add the new one. The same "I've paid" sent
again still answers the first, whatever version it carries. The number never reaches a log. Its form stays as
CLI-023 has it; the owner enters it in international form.

**Rules and docs.** CLI-023, SUB-020, NOT-006, CLI-027.

**Tests.** `N9a1HouseTests`, `N9c1HousePlanAskTests`, `N9eAccountClosureTests`, `N9a1HouseSignUpDomainTests`.
Add: a mismatch refused; two admins at once; a non-admin refused; the version stored, and an account's
erasure still passing; each notice once. Vitest: `platform-house-setting.spec.ts`,
`platform-house.models.spec.ts`, `client-plan.spec.ts`. Playwright: `platform-house.e2e.ts`, `me.e2e.ts`.

### T20a · Max by application, the server

**Fixes** P7, E6, and P3's "asks never lapse". Decision D3.

**Today** (SUB-021, `Modules/Subscriptions/MaxPlaces.cs:140-179`). A place is held by a Max plan that is not
cancelled and still to end, or by an open ask whose money was said sent. Other open asks line up by the time
they were made, and an ask's turn is open when its position is within the free places. "I've paid" is refused
otherwise: "A Max place isn't open for you yet. Your ask is kept in line; don't send money until a place
opens." One open ask a trainee, across tiers. No withdrawal, no lapse, no position shown, no notice when a
turn opens. The second review is right: an unpaid first ask holds the turn to pay, not a place, and staff can
still book the second person. The stall is on the trainee's side.

**Builds.**

1. An ask for Max is an application. It holds nothing. One open ask a tier, so Pro+ stays askable beside it.
2. Withdraw, any tier, before money is said sent: `POST /api/house-plans/me/asks/{askId}/withdraw` (the
   outcome `Withdrawn`; 409 `house_plan_money_already_sent`, `house_plan_ask_ended`).
3. Offering a place. Staff:
   `POST /api/commercial/clients/{clientProfileId}/house-plan-asks/{askId}/offer-place { idempotencyKey }`
   (409 `house_max_full`, `house_max_closed`). An append-only `HousePlanPlaceOffers` (the ask, by whom,
   offered on, pay by). An offer that is live holds a place and stops holding after its day, read at the
   moment, so nothing sweeps. Staff may take an offer back, as an append-only outcome.
4. A house setting `MaxOfferDays` (1 to 30; empty means an offer has no last day and holds its place until
   staff take it back).
5. "I've paid" only under a live offer. `MaxPlacesRule` 2.0 drops the line: a place is held by a plan, a live
   offer, or an ask whose money was said sent.
6. Notices to the trainee. On an offer: "TB Gym has a Max place for you" / "Open My plan to see how long it
   is kept." When an offer's day passes: "Your Max place is no longer kept" / "Open My plan. You can ask
   again."
7. No Max offer and no Max booking while the house has no Coach: 409 `house_has_no_coach`.
8. E6. A Max booked while a Pro+ plan runs starts the day after that plan ends, as today. The offer and the
   booking sheets say so before staff confirm (T20b).
9. An unpaid ask that runs out (P3: asks never lapse today). A house setting `AskDays` (1 to 90; empty means
   an ask never runs out, as today). On its hourly tick the house's sweep ends an ask of any tier that is
   older than that with no money said sent and no live offer: the outcome `Lapsed`, and a notice to the
   trainee, "Your ask for a plan ran out" / "Nothing you have changes. You can ask again from My plan."

**Small details.** The last place offered twice: both count under the advisory lock taken after the trainee's
row lock, as today. Days are the house's, inclusive. A blocked trainee is neither offered a place nor booked.
T14a's one-step booking of Max counts as an offer taken at once. States: Applied, Offered, Money sent, then
Booked, Closed or Withdrawn; Offered goes back to Applied when its day passes. No money rule changes. The
coaching apps read for section 5 put a quiz, a matched coach and a call before the money; decision 30
already puts a goal call before Max.

**Rules and docs.** SUB-020, SUB-021 (version 2), CLI-023, NOT-006, ADR 0041.

**Tests.** `N9c5MaxPlacesTests`, `N9c5MaxPlacesDomainTests`. Two offers at once for the last place; an offer
running out on the house's day; withdraw, then ask Pro+; an application beside a Pro+ ask; a replayed offer;
another space; 401; "I've paid" with no offer refused; no Coach.

### T20b · Max by application, on screen

**Fixes** P7 (the screens). Decision D3.

**Builds.**

1. My plan's Max card. Before: "Tell TB Gym you're interested". With every place taken the card says so and
   names the other way in the same breath: "Max is full right now. Tell TB Gym you're interested, and it
   offers you a place when one opens. Pro+ is open now." After: "TB Gym knows you want Max. It offers places
   one at a time and tells you here. Asking doesn't hold a place, and there is nothing to pay yet.", with
   "Withdraw". Offered: "TB Gym has a Max place for you, kept until {day}. Send {price} to {number}, then tap
   I've paid."
2. Every ask, of any tier, before money is said sent: "Withdraw this ask" / "Withdraw your ask for {plan}?" /
   "You can ask again whenever you like." / "Withdraw" and "Keep it".
3. The staff's asks panel. Applications oldest first, each with its age. "Offer a place" opens "{name} gets
   a Max place kept until {day}. {n} of {m} places are then taken.", and for a trainee on Pro+ adds "They
   have Pro+ until {day}. Max would start the day after." An offered row reads "Place offered {day} · kept
   until {day}", with "Take the offer back".
4. Today, Needs you, names an application apart: "{name} is interested in Max" · "Asked {n} days ago" ·
   "Open ask".
5. The House page: "Trainees on Max: {n} of {m} · offers out: {k}".

**Small details.** "Send {price} to {number}" shows only under a live offer, so nobody is told to send money
with no place. With `MaxOfferDays` empty the card reads "kept for you" with no day. With `AskDays` set, an
unpaid ask of any tier reads "Kept until {day}.", and the staff's row of an offer that ran out reads "Offer
ran out {day}". "Pro+ is open now" shows only while Pro+ can be asked for. Checked at 320 px and 200%.

**Tests.** `house-plans.models.spec.ts`, `house-plan-asks.models.spec.ts`, `client-plan.spec.ts`,
`coach-today.models.spec.ts`, `platform-house.spec.ts`; `me.e2e.ts`, `client-service.e2e.ts`,
`platform-house.e2e.ts`. Live: two trainees apply for one place, one is offered it and pays, the other
withdraws and asks for Pro+.

### T21 · Max's first day, and a house with no Coach

**Fixes** P12, S4.

**Today.** After a Max booking Today shows "Your coach will put your program here." Nothing asks for the goal
and health answers the coach needs, though the Health step is open (CLI-028). Max adds the Nutrition and
Messages tabs, but `ClientAccessStore` reads access once (`core/access/client-access.store.ts:48-55`), so an
open app keeps three tabs until a reload. If the house's Coach is removed or leaves, every trainee is left
with no coach on their record, only the Owner can book or close asks, and the Owner must give each waiting
trainee a coach one at a time.

**Builds.**

1. Today, on Max with no program, a card "Getting started on Max":
   - "Tell your coach your goal, your training so far and your health." with "Answer the questions"
     (`/profile`), until the profile is complete.
   - "Say hello to your coach." with "Message your coach".
   - "Your coach picks your program after reading your answers."
   - When Max was booked to start later: "Max starts on {day}."
2. The tabs appear with no reload. `ClientAccessStore.load()` runs again when the page becomes visible after
   a minute away, when My plan opens and when a plan notice arrives; Today reads the profile again then.
3. A house with no Coach (S4). `POST /api/clients/waiting-trainees/coach { coachUserId }` (the house's
   Owner; 404 elsewhere) runs each waiting trainee who trains on their own through the existing
   reassignment, with its history entry and its notice, 100 a call, repeatable. The Owner's Today: "{n}
   trainees have no coach on their record. Only you can book their asks." with "Choose a coach for all". The
   remove dialog says the same before the Owner confirms.

**Small details.** The health questions' consent is the lawyer's: the Health step opens on Max as built, and
the consent is asked once a document is published. A Max trainee waiting for a coach keeps N9d2's words.
Coaching spaces are unchanged.

**Rules and docs.** CLI-012, CLI-024, CLI-028, ADR 0026.

**Tests.** `client-access.store.spec.ts`, `client-tabs.spec.ts`, `client-today.spec.ts`,
`client-today.e2e.ts`; `N9c5MaxCoachedTests`. `N9d1bWaitingForACoachTests`: the bulk route run twice, in
another space, and by a Coach. `team.spec.ts`, `coach-today.spec.ts`.

### T22 · Clients waiting for a coach, and one leak

**Fixes** W1, W2, W3, E1. Decision D20. Every coaching space.

**Today.** A waiting client's Messages read "This conversation is read-only because you now have a different
coach." They have none (`features/messaging/messages.html:453-456`). Today's header keeps a worded chip that
pushes "Today, Jad." onto two lines at 390 px. Check-ins keep falling due and read "Overdue since …" with
nobody to read them. The client can write to no one. Apart from that: the coach's exercise history never asks
whether Training is open (`Application/TrainingApplicationService.Client.cs:727-738`), unlike the records
read, so a lapsed or blocked client's sets and set notes stay readable (E1).

**Builds.**

1. `ClientSelfProfile.waitingForCoach` (no coach on the record, and not a trainee who trains on their own),
   in `ToSelfProfileAsync` (`Application/ClientProfileApplicationService.cs:966-978`). Today and Me stop
   reading a 404 on `/me/coach` as "waiting".
2. Messages. Waiting: "This conversation is read-only because this coach has left. You can still read it.
   You can message your new coach once you have one." Empty: "You're waiting for a new coach. When they
   write, you can reply here." A client who was given another coach keeps today's sentence.
3. Today. The chip leaves the header. The first card under it: "Waiting for a new coach" / "{space} will
   choose your new coach and tell you here. Your plan keeps running, so keep training and logging. Your new
   coach will see it all." A check-in row reads "Due {day} · your new coach will read it", never "Overdue
   since"; "Sent today · waiting for your new coach"; and the flow ends "Saved for your new coach".
4. The reminder (D20). On that card, "Tell {space} you're waiting".
   `POST /api/client-profile/me/waiting-reminder`: at most one in any seven days (409
   `waiting_reminder_too_soon`, with the day the next is allowed). An in-app notice to the Owner, "{name} is
   waiting for a coach", opening Today's waiting list, never emailed. Then the card reads "Told {space} on
   {day}. You can remind them again on {day}."
5. E1. `GetExerciseHistoryAsync` asks the Training decision, as the records read beside it does.

**Small details.** NOT-006 adds the reminder to the notices that name a client to staff. A waiting client can
still train, log, weigh in, ask to renew and leave. A check-in sent while waiting is kept and reaches the new
coach's To review. The card wraps at 320 px and 200%, and the space's name sits in `<bdi>`. A trainee of the
house who trains on their own sees none of this.

**Rules and docs.** CLI-012, NOT-006, STR-016 (the read asks Training). CHK-015 does not change.

**Tests.** `N9d1bWaitingForACoachTests`: the field; the reminder once in seven days, twice at once, in
another space, and refused for a client who is not waiting. A check-in sent while waiting is listed to the
coach chosen later. The history read 403 for a lapsed and for a blocked client, and open again with the
plan. Web: `messages.spec.ts`, `client-today.spec.ts`, `today.models.spec.ts`, `today-also.spec.ts`.
Playwright: `messages.e2e.ts`; `client-today.e2e.ts` at 320 and 390, 200%, with a right-to-left name;
`checkin.e2e.ts`.

### T23 · The house's numbers and its storage

**Fixes** X6, E26. Its counting part (S3) was built as CX23a and CX23b (the coachless plan's default 14), and the
tiers are This month's trainees line (T15). Max's places (held of places), which the desk this row once planned
also showed, are T20b's House page line (item 5, folded into CX40).

**Builds.**

1. Storage (X6). Two house settings beside MED-019: one trainee's photo allowance, and a ceiling for all
   trainees' photos together. Both are checked under the advisory lock the allowance already takes, each with
   its own refusal. The House page shows the bytes used. Empty keeps today's behaviour.
2. E26. Measure Coach Today and Clients in a house of 500 trainees. If either passes its query budget or two
   seconds, the trainee rows are paged on the server, and the report says what changed.

**Small details.** Tombstoned bytes count until purged.

**Rules and docs.** MED-009, MED-019, CLI-023; ADR 0041, one line.

**Tests.** `Phase5B5MediaQuotaTests`, and the measure of E26. Web: Vitest for the House page's two settings and its
bytes used (`platform-house.models.spec.ts`, `platform-house-setting.spec.ts`), and `platform-house.e2e.ts`.

### T24 · The whole journey again

**Fixes** nothing new: it proves the rest.

**Builds.**

1. The demo. `demo-workspace` gives the house trainees on Free, Pro+ and Max, a library with exercises, a
   starter program, two blocks, a Pro+ plan a week longer than them, an open ask and a waiting sign-up.
   `DemoWorkspaceTests` pins it. Every later live pass, and the homepage's pictures, then have real screens.
2. The thirteen journeys of the first review and the two of the second, walked again live at 390 px, and the
   new ones: a waiting sign-up let in by the sweep; cash booked in one step; a Max application offered and
   paid; a client waiting for a coach who sends a reminder. Each is a live Playwright spec, so it runs again.
3. The sweep: every trainee screen for Free, Pro+ and Max at 320 px, 390 px and 200% text, light and dark.
   Axe clean, no sideways scroll, no two words overlapping. The bottom navigation is checked in a real
   viewport: the second review is right that a full-page capture proves nothing about it.
4. The mocked Playwright suite, run once whole, and fixed.
5. The docs read against the code: DOMAIN-RULES, the ADRs this plan touched, ARCHITECTURE, GO-LIVE (the
   settings to fill, and their order) and the launch checklist.

**Small details.** `artifacts/demo-day/house-setup/setup.mjs` (git-ignored, the partner demo's set-up) makes
a four-week plan and a four-week block: the report tells the owner to make its plan five weeks. The review
copy `tbgym_review` and the scripts in `artifacts/review-trainees/` and `artifacts/trainee-second-review/`
can go once this row is Done.

**The coachless plan's phase A** (registered on 2 December 2026). T18 and T15, above, are two of its rows; the others
follow, in section 0's order. Each spec was drafted from the code at `a056299` and checked against it again by a
second reader, and each builds on the rows before it in section 0.

### CX01 · The first set is never refused

**Fixes** the coachless review's B2 and L27 (with what the first review's F5 left), and its L6's "Weights in" read as body weight. The coachless plan's default 11: kg or lb is asked at the first weighted set. The player and Me are shared: a coach's client who never chose a unit gets the question in place of the refusal, and Me's not-chosen line. Coaches' own screens do not change.

**Today.**

- Since T4b the player starts on the account's unit once it was chosen (`startingWorkoutUnit` in `features/training/workout-set-drafts.ts`; `core/auth/account-weight-unit.ts`). A person who never chose (Today's first run put away with "Not now"), on a set with nothing prescribed and no last time, sees "Weights in" with neither unit picked (`features/training/today-training.html`). They type 20 and 10 and press ✓: `logSet` marks the set's draft done, then `saveSet` refuses with "Select kg or lb before saving a load." (`features/training/today-training.ts`, the `hasLoadUnitForActualLoad` guard). The draft stays marked done and edited, so Finish answers "Save every edited set before completing the workout." (B2).
- Me's Weights (`features/account/client-account.html` and `.ts`) shows kg picked while nothing was chosen: its `unit` follows `AuthStore.weightUnit()`, which is Kilogram by default. A tap on that kg sends nothing (`chooseUnit` returns when the value is the one shown), so the account stays unchosen and the player keeps refusing.
- "Weights in" on the player and on Today's first run (`features/dashboard/today-first-run.ts`) reads as body weight (L6).
- The server already refuses a load with no unit (the domain's 400, and `CK_WorkoutSetPerformances_ActualLoadHasUnit`). That stays. Nothing on the server changes.

**Builds.**

1. The question at the first weighted set. In `logSet`, after the reps check and before the far-off load's question: when the set's draft holds a load and neither the draft nor the set names a unit, the player asks in the kit's dark dialog. It is opened as `ask()` opens its questions and kept in `questionRef`, so a space switch or leaving closes it with nothing logged.
   - Title: "kg or lb?"
   - "Pick what your gym's plates say."
   - Two drawn plates, each a button named by its stamp: "20 kg" and "45 lb".
   - Under them, quiet: "Change it any time on Me."
2. What a pick does. The same as a tap on the unit at the top (`chooseUnit`): it becomes the workout's unit and, while the account never chose one, the account's (`AccountWeightUnit.adopt`). Typed loads keep their numbers. Then the same tap goes on: the draft is read again, the far-off question comes if it is due, and the set is logged and saved. One tap more than a set in a chosen unit, and never a refusal. Closing the dialog (×, Escape) logs nothing: the set stays as typed and not done, no rest starts, and focus goes back to ✓.
3. The plates. A small component in a file of its own (for example `features/training/unit-plates.ts`), with its own styles, since the player's sheets sit at the 8 kB budget. The player opens it from a template, as it opens `FinishQuestion`. Each plate is an inline SVG disc seen face on (rim, inner ring, hub) with its stamp as real text over it, so the stamp grows with the text and is the button's name. The two sit side by side from 320 px, one under the other where they no longer fit (200% text). They are drawn in the dialog's dark tokens, with no hex, and not in W11's competition colours, which draw plates from the side.
4. Me says "not chosen yet". While `weightUnitChosen` is false, Me's Weights shows neither kg nor lb picked. Its line reads "Not chosen yet · asked at your first weighted set" for a trainee (T3's voice `trainee`), and "Not chosen yet" for anyone else. The control reads the account through `AccountWeightUnit.chosen()`, so a first tap on either unit is sent and marks it chosen. Once chosen, the line is today's: "Body weight and lifting weights start in this unit. You can switch inside a workout."
5. The words. "Weights in" becomes "Your gym's plates: kg or lb" on the player's control and on Today's first-run question. That card stays until CX13 takes it from trainees.

**Small details.**

- The question never shows when anything names a unit: a tap in this workout, a prescribed unit, a load logged in this workout, last time's loads, or the account's chosen unit (TRN-029 v3's order, unchanged). A set with reps and no load is never asked.
- Nothing is converted: 20 typed before the pick is 20 in the unit picked.
- A failed save of the account's unit is not shown, as `adopt` does today: the workout keeps the pick and the set is logged, and the next workout asks again.
- `saveSet`'s guard stays as the last line. ✓ never reaches it now.
- With reduced motion nothing moves; the dialog opens as the kit's other questions do.
- New code is lazy (the player's chunk and the plates' file). Measure the first download before and after (478.74 of 520 kB).
- The live pass, on a fresh demo in a throwaway database of the chat's own: a trainee signs up, puts the first run away with "Not now", starts a workout, adds Back Squat, types 20 and 10, presses ✓ and picks "20 kg". The set is saved in kg and Me shows kg. A second trainee reads Me's not-chosen line first. Stills for the row's own check only: 390 px, 360 px at 200% text, and dark. By keyboard too.

**Rules and docs.** TRN-016 (✓ on a load with no unit asks "kg or lb?" and never refuses; the server's refusal stays). CLI-017 (Me shows a unit only once chosen; the first run's words). TRN-029 (one line: the first pick may come from the question). UI plan §5 M2 and M8.

**Tests.** No new write and no server change: the unit's route is T4a's, covered by `R25cWeightUnitTests`, and no backend test runs for this row.

- `workout-set-drafts.spec.ts`: the helper that says a draft wants a unit (a load with no unit; not with the prescribed unit; not without a load).
- `today-training.interaction.spec.ts`: "refuses to save a load with no unit" and "opens on neither for an account that never chose, and asks for a unit before a load" change on purpose. ✓ opens the question; "45 lb" logs `{ load: 60, loadUnit: 'Pound' }`, `units.adopt` is called once with Pound, and the control at the top reads lb. Closing sends nothing, starts no rest and leaves the set not done. Reps alone never ask; a chosen account unit, a prescribed unit or last time's never ask. The far-off question comes after, in the unit picked. A space switch closes it with nothing logged. "Select kg or lb before saving a load." appears nowhere.
- `today-training.own.spec.ts`: a workout of one's own, the first set through the question, then "Same as set 1" in that unit.
- A new `unit-plates.spec.ts`: two buttons named "20 kg" and "45 lb", the line, the answer.
- `client-account.spec.ts`: while never chosen, neither picked and the right line for a trainee and for a coach's client; a tap on kg sends Kilogram; once chosen, today's line; a refused save puts it back to neither.
- `today-first-run.spec.ts`: the question's new words.
- Playwright: `workout-progress.e2e.ts` (the own workout's "never chose a unit" step: type, ✓, the question, "20 kg", the unit's PUT and the set's PUT in kg, axe on the open question, 360 px at 200% text); `me.e2e.ts` (the default account never chose: neither picked and the line, so its pinned "kg is checked" changes on purpose; so do "the weight unit saves on the account as soon as it is chosen, and sticks", whose mocked PUT must now answer `weightUnitChosen` true for lb to stay picked after the reload, and "the control goes back where the account has it, and says so", where a refused first pick leaves neither picked); `client-today.e2e.ts` (the first run's group name).

### CX02a · The payer and staff are told, the server (rows CX02a1 and CX02a2)

**Fixes** the coachless review's B1 for a booking and a closing, and its L17 (the payer is never told; that L17's meal-plan notice waits for Max, CX41). It also fixes the server's half of its B10 and L18 (staff are not told), and part of its L16 (no contact; the renewal unsaid): not this plan's lead's calls L16 to L18. It absorbs T13a whole (P2, P10's server part, E9) and T14a's item 1 (P3). Decisions D11 and D14. The owner's Q3 of 2 December 2026: Free · Pro · Max; `ProPlus` stays its name in code; no notice names a tier. The coachless plan's default 13: "My plan" becomes "Membership". Built after T18, so the house is never read-only. Coaches' spaces do not change: every new kind, item and setting exists in the house alone.

**Today.** Lines are at `a056299`.

- Booking from an ask writes the plan, its receipt and the ask's outcome, and tells the trainee nothing (`Application/HousePlanAskService.cs:488-517`); closing writes the outcome alone (`:594-604`). SUB-020 says so: "The booked plan raises no plan notice to the trainee." Such a plan is never told it ends soon or has ended either. Those two notices are queued only on the staff's ordinary route, in private methods of `Application/CommercialApplicationService.cs` (`ScheduleEnrollmentNotifications` `:1447-1492`, `Schedule` `:1559-1601`). Activation is queued there, and again when a payment completes a plan (`ApplyReceiptAsync`, `:594-609`). A staff cancel (`ChangeStatusAsync`, `:977-1027`, shared by every space) withdraws the plan's notices and tells nobody.
- Of the plan notices, only "waiting for payment" speaks as TB Gym, since T3a (`Modules/Notifications/NotificationTemplates.cs:248-269`). It is chosen by the payload's flag for "a trainee whom nobody coaches" (`Modules/Notifications/NotificationContracts.cs`). A trainee nobody coaches still reads "Open Today to see what your coach has set up for you.", "If you'd like to keep going, ask your coach to renew it." and "Your coach set up your next plan", though no trainee asks to renew that way (SUB-014).
- The staff's two ask notices carry only the trainee's id (`Application/WorkspaceRelationshipNotices.cs:169-236`), and the dispatcher checks only that the trainee is still theirs (`Application/NotificationDispatchService.cs:759-801`). So one still waiting when the ask is booked or closed goes out anyway (E9). The dispatcher's plan-notice branch refuses a payload whose enrollment is not the row's aggregate (`:425-428`), and drops every notice of a cancelled plan (`:513-516`).
- Coach attention v9 raises nothing for a trainee nobody coaches (`Modules/Clients/CoachAttentionPolicy.cs:83-88`). With money said sent, the Owner's Today reads "Nothing needs you today." and the coach's plate "All clear" (B10).
- No house setting holds a way to reach TB Gym (`Modules/Tenancy/House.cs:48-92`). The website's WhatsApp number is a deployment setting (`Application/WebsiteOptions.cs`).
- The plans on sale come by plan name, so Max lists before Pro+ (`HousePlanAskService.cs:741-744`). A blocked trainee's read offers no plan and no Whish number (`:72`).
- The own profile says whether Max coaches the person (`coachedByTheHouse`), not their tier (`Modules/Clients/ClientContracts.cs:185-209`). The plans read gives today's tier and no plan's own (`Modules/Subscriptions/OwnPlans.cs`, `OwnPlanView`).
- The outbox's kinds are pinned by `CK_NotificationOutboxItems_Vocabulary` (`Persistence/GymDbContext.Notifications.cs:37-39`).

**Builds.**

1. Five notices to the trainee, in-app, each written in its event's transaction through one shared helper. The helper takes `Schedule`, the two ending notices and `CancelScheduledNotificationsAsync` out of `CommercialApplicationService`, so a booking, the staff's routes and release share them. The words say "Membership", the page CX02b names. None names a tier, a price or a day (NOT-006).

   | Event | Kind | When | Title / body |
   | --- | --- | --- | --- |
   | Booked from an ask, a next plan too | `HousePlanBooked` (new) | now, in `BookAsync` | "TB Gym booked your plan" / "Your payment is recorded. Open Membership to see the days it runs." |
   | An ask closed | `HousePlanAskClosed` (new) | now, in `CloseAsync` | "TB Gym closed your ask for a plan" / "Open Membership to read why. Nothing you have changes." |
   | Cancelled by staff | `HousePlanCancelled` (new) | now, in `ChangeStatusAsync`'s cancel. Only for a self-directed trainee's plan, never a session pack (SES-009). The trainee's mark is read in the house only, so a coach's cancel costs nothing more. Queued after the plan's other notices are withdrawn; never when the relationship ends | "TB Gym cancelled your plan" / "Your own workouts keep going, and everything you logged stays yours. Open Membership." |
   | Ending soon | `EnrollmentEndingSoon`, TB Gym's words | 09:00 house time on `RenewalEligibility.EndingSoonDay` (three days before the exclusive end), never before the plan's first day, only while still ahead | "Your plan ends soon" / "Your own workouts keep going after it. To carry on, open Membership." |
   | Ended | `EnrollmentExpired`, TB Gym's words | 09:00 house time on the exclusive end | "Your plan has ended" / "Your own workouts keep going, and everything you logged stays yours. To add a plan again, open Membership." |

   A booking queues its own three notices (booked, ending soon, ended), and no "Your plan has started". Keys: `house-plan-booked:{enrollmentId:N}:v1`, `house-plan-ask-closed:{askId:N}:v1`, `enrollment:{id:N}:cancelled:v1`, and the existing enrollment keys. Booked and cancelled carry the enrollment's payload. Closed carries a new payload (the trainee's record and the ask, nothing else), and its aggregate is the ask.

2. TB Gym's words for the other plan notices, chosen when queued and kept on the payload (`TraineeWording`), as T3a did for "waiting for payment". The flag then means "in TB Gym's words", decided per kind as below, and its comment says so:
   - To a trainee nobody coaches (CLI-026): `EnrollmentActivated` "Your plan has started" / "Open Today to start using it.", both on Start a plan and when a payment completes a plan. A Max trainee keeps the coach's words, as appendix A says.
   - To every self-directed trainee, Max included, whose page is Membership and who never asks to renew the coach's way (SUB-014): `EnrollmentRenewed` "TB Gym set up your next plan" / "It follows on from this one. Open Membership to see where your plan stands." The wording stays careful, since a renewal may still wait for payment. Ending soon and ended also go in item 1's words, on every route that queues them (a booking, Start a plan, Renew).
   - A session pack keeps its own words (SES-009). Each new wording has a key of its own, at version 1.

3. Email. The three new kinds are service notices (NOT-010), not workspace kinds. Their channels are planned as a plan's are, from the trainee's own email switch: in-app always, plus the one generic service email for a trainee who turned email on, where the deployment has email (NOT-009). No new email words.

4. Checked again at dispatch (NOT-005):
   - The trainee's record is current (not released) and still linked to the recipient. A blocked trainee is told nothing, as today, and nobody outside the house is.
   - A booked notice is dropped once its plan is cancelled. A cancelled notice goes only while its plan is still cancelled: the dispatcher's drop of a cancelled plan's notices (`NotificationDispatchService.cs:513-516`) must not catch it. A closed notice goes only while the ask's outcome is Closed. It is checked in a branch of its own, since its aggregate is the ask, not a plan (`:425-428`).
   - For a plan of a tier, ending soon is dropped when another plan of a tier ends later, if that plan is active or paused and not cancelled. Ended is dropped when a plan of a tier grants that day (SUB-019's tier read: active and paid in full).

5. E9. The staff's two ask notices carry the ask's id on their payload. It is written only when set and the schema version is unchanged, as with `TraineeWording`. The notices are dropped at dispatch once that ask has an outcome. Their aggregate stays the trainee's record, which the inbox's link reads (`Application/NotificationApplicationService.cs:215-218`). A row queued before this row carries no ask and goes out as today.

6. The contact (D11; Q2 is not answered, so nothing wider). Two house settings (CLI-023), empty until the platform admin fills them:
   - `ContactWhatsApp`: a number in international form, checked as the website's is: a + and 7 to 15 digits, the first not 0. The rule is written again in `HouseSettingRule`, since the Tenancy module cannot reach `Application/WebsiteOptions.cs`. Spaces typed between groups are dropped. Refused: "Enter the WhatsApp number in international form, such as +96170123456, or leave it empty, which shows trainees none." Empty shows no contact.
   - `ContactWhatsAppHours`: when TB Gym answers there, kept as typed but trimmed, on one line of 80 characters at most. Refused: "Enter when TB Gym answers on WhatsApp, on one line of 80 characters at most, or leave it empty." Empty shows the number alone.
   - `HousePlansView.contact` (`{ whatsAppNumber, hours }`) is sent only while all of these hold: the number is set; the trainee is not blocked (the read offers a blocked trainee nothing else, SUB-020); and the trainee has an open ask, or a Pro+ or Max plan, not cancelled, that ends after the house's today. Such a plan may be waiting for payment (one staff started the old way still has money to come), running, paused or booked to start later. Otherwise the contact is null.

7. Three facts for CX02b's screens, with no new query:
   - `ClientSelfProfile.houseTier`: `Free`, `ProPlus`, `Max` or null. It is an enum of the Clients module that T15 reuses, named apart from Subscriptions' `HouseTier` (for example `TraineeTier`). `Application/CoachOverviewReader.cs` and `Application/ClientProfileApplicationService.cs` import both namespaces, and two schemas of one name would clash in the generated client. It comes from the tier read `coachedByTheHouse` already makes (`Application/ClientProfileApplicationService.cs:974-986`). Null for a coach's client, outside the house and for a blocked trainee.
   - `OwnPlanView.houseTier`: each plan's own tier, null for a plan with none, from the enrollment's copy.
   - The plans on sale ordered by tier, Pro+ before Max, then by name, length and price.

8. Money asks under Needs you (D14), as Coach attention v10 (CLI-018):
   - One set-based read in `CoachOverviewReader.LoadStatesAsync`, in the house only and only with a trainee in scope, tagged as the tier read is. It reads the open asks (no outcome) of the clients in scope, each with when it was asked (the instant and the house day) and when its money was said sent, if it was. It reads no Whish detail. `LoadStatesAsync` serves Today, the Clients list and a client's page alike, so each of the three costs one command more in the house.
   - Two kinds, raised for every client with an open ask, self-directed included (before the rule's early return for a trainee nobody coaches). `PlanAskMoneySent` ranks first of all and makes a client Needs attention. `PlanAskWaiting` ranks right after `NoPlan` and never does.
   - An item's `Since` is when the money was said sent, else when asked; its `Date` is the house day asked; its `SubjectId` is the ask. `Items` maps both (it throws on an unmapped kind, `Application/CoachOverviewReader.cs:624`). Today's queue, the Clients rows and a client's page read them alike.

9. A migration widening `CK_NotificationOutboxItems_Vocabulary` with the three kinds. Its `Down` refuses ("roll forward") once a row of a new kind is queued, as N9d1b's does. The settings need no migration: each is stored by name.

**Small details.**

- One notice an event: a replayed booking returns before any write, a second tap of the same closing answers the first, and a lost race rolls the outbox row back with the rest.
- Free stays silent (SUB-019): no notice is about a row of Free.
- A person who is also a coach's client gets these in the house's inbox only.
- No notice promises a time.
- No Whish name, number, reference or closing reason reaches a payload or a log line; the new code logs ids only.
- The ask read keeps the overview's scope: a Coach sees the asks of trainees whose record names them, the Owner every current trainee's, a former trainee's never. An ask's age is in house days against the view's `today`.
- A blocked trainee's open ask still lists: the booking refuses it in its own words, and Close stays.
- An open Max ask with no place open raises `PlanAskWaiting`. Max stays switched off in this phase (the coachless plan's default 20), and its paths are tested all the same.
- Coaches' query pins stand, as the read is skipped outside the house (`B4bTodayTests.cs:310`, 32; `B4aClientsTableTests.cs:246`, 26). The house's Today, list and client page each cost one command more, the same however many trainees.
- This row changes no web file. A regenerated client would widen the kinds that `attentionTag` (`core/coach-day/coach-day.models.ts`) and `attentionReason` (`features/clients/clients.models.ts`) switch over with no default, and the notices' kinds too. So CX02b runs `npm run api:generate` and words every new kind and setting, as T4b did after T4a. Until then a notice says "Membership" while the page still says "My plan", so the two rows run one after the other. Until CX02b, in the house with an ask open, the staff's Today and a trainee's client page also throw at runtime (`coach-today.models.ts` `phrasedRow` and `client-profile.models.ts` `needRow` return nothing, and `row.key` throws), and the Clients list shows an empty tag (seen live in CX02a2). CX02b gives every switch over the kinds a case for both.

**Split.** Too much for one chat: the coachless plan sizes CX02 at three sessions, this server half at two. It runs as two chats, each committed on its own, in this order.
- CX02a1 builds items 1 to 5 and 9 (the trainee's notices, TB Gym's words, email, the checks at sending, E9, the migration), with their tests and rules.
- CX02a2 builds items 6 to 8 (the contact, the three facts, Needs you), with theirs.

Both are rows of section 0.

**Rules and docs.**
- SUB-020: "raises no plan notice" goes; it gains the notices, the order by tier, the contact on the read, and the staff's ask notices dropped once the ask has an outcome.
- SUB-012: a booking queues the two ending notices too.
- NOT-006: three kinds at version 1 and four trainee wordings. NOT-009.
- CLI-018 (v10), CLI-020 (Needs you holds the house's money asks), CLI-023 (two settings).
- CLI-026: money asks raise two kinds; the plan notices speak as TB Gym; only the week notices still say "your coach".
- ADR 0041 and ARCHITECTURE.md, a few lines each: the shared helper, and the house's one extra read on Today, the list and a client's page.
- Section 3's "Numbers the admin enters": "Contact WhatsApp" moves from T13a to CX02a, and "WhatsApp hours" joins it (empty shows the number alone).

**Tests.** Domain:
- `CoachAttentionDomainTests`, v10's reference cases: money said sent first of all and Needs attention; waiting after `NoPlan` and never Needs attention; both for a trainee nobody coaches and on Max; ties by `Since`, then name.
- `A12NoticeWordsDomainTests`: the new words name no tier, price, day or person; every kind has a purpose; the trainee wordings resolve by the flag.
- `Phase6B1NotificationDispatchDomainTests`.
- `N9a1HouseSignUpDomainTests`, the two settings: stored forms, spaces dropped, no +, a leading 0, hours too long or on two lines.

Integration:
- `N9c1HousePlanAskTests`:
  - its "told nothing" after a booking (`:536`) becomes one booked notice now and the two ending notices at 09:00 house time;
  - each notice once under a double tap, a replay under the same key and two staff booking or closing at once, and a lost race (the overlap) leaves no outbox row;
  - Pro+ before Max;
  - the contact in its states only: no ask, an open ask, money said sent, a plan waiting for payment, running, paused, to come, cancelled, ended; a blocked trainee; the number empty;
  - no Whish detail or reason in a payload or a log line;
  - the migration's way up, and its way back refused once a new kind is queued.
- `T3TraineeVoiceTests`, `T3QueuedWordingTests`:
  - activation in TB Gym's words to a trainee nobody coaches, on Start a plan and on a completing payment, and the coach's words on Max;
  - renewal, ending soon and ended in TB Gym's words, on Max too;
  - the coach's words to a coach's client;
  - a re-entered attempt keeps the queued words;
  - `houseTier` for Free, Pro+, Max, a blocked trainee and a coach's client.
- `Phase6B1NotificationDispatchTests`:
  - dropped after a cancel, after a next plan is booked, when a plan grants on the end day, after leaving, unlinked, blocked;
  - the cancelled notice delivered while its plan stays cancelled, and none for a session pack or a coach's client;
  - a closed notice;
  - a recipient of another workspace;
  - E9's drop once booked or closed, and an older row delivered.
- `Phase6B3ANotificationChannelTests`: email planned for the new kinds only with the trainee's switch on and email available; suppressed if the switch is turned off later; the generic words.
- `B4bTodayTests`, `B4aClientsTableTests`, `R31CoachOverviewTests`, `N9c5MaxCoachedTests`:
  - coaches' pins unchanged;
  - the house's Today, list and a trainee's page one command more, and none more for each extra trainee;
  - the items' fields;
  - a Coach never sees another coach's trainee's ask, a former trainee's ask never lists, and another workspace sees none;
  - the order with ties.
- `N9a1HouseTests`: the two settings on the admin's route: 401; 403 to staff and trainees; stored forms, refusals, history.

### CX02b · The payer and staff are told, on screen

**Fixes** the coachless review's B10 (Needs you), B1 on screen (a plan notice opens Membership, which reads again), L17,
L18, and part of L16 (a contact, what happens after "I've paid", Free as one honest row). It absorbs T13b (P2, P10,
V14, E10, the second review's My plan at 320 px) but for its Training button, and T14b's Needs you rows (P3 on screen;
S5's asks across trainees). Decisions D11 and D14, the owner's Q3 of 2 December 2026 and the coachless plan's default
13. Built after CX02a. Coaches' spaces do not change: the money rows, the chip and the plate's lines come only where
asks exist, in the house, and a coach's client keeps "My plan".

**Today.** Lines are at `a056299`.

- My plan is one page for a coach's client and a trainee (`features/account/client-plan.ts:67-79`). "My plan" is its
  heading (`client-plan.html:8`), the tab's title (`app.routes.ts:179`), Me's row (`client-account.html:82-89`), and a
  link in Progress's Free line (`features/progress/progress-dashboard.html:67-73`) and the programs page's ask line
  (`features/training/house-programs.html:103-108`). Its styles compile to 7.49 of the 8 kB error (T13b's measure).
- For a trainee, Free is the biggest card ("No end date", "Free", "It never ends, and it keeps running beside any plan
  you add.", What's included "Training"; `client-plan.html:231-256`). The plans on sale follow the server's order, Max
  first, each with the staff's name, their words and the chip "Training", as Free has (`:274-356`;
  `house-plans.models.ts:236-273`). After "I've paid" the card reads "TB Gym books your plan once the money is there.
  Free keeps running underneath." with no contact (`:108-112`). A cancelled plan says nothing past its pill
  (`client-plan.models.ts:107-117`). Nothing leads to the programs.
- The page reads the house once, as it opens (`client-plan.ts:174-181`, `:208-224`), so a booked or closed ask still
  offers "I've paid" until a reload (E10).
- Today's trainee card says nothing of an ask or a plan (`features/dashboard/client-today.html:433-514`). Training's
  "TB Gym's programs" stays outlined whatever the plan (`features/training/training-program.html:394-403`).
- The inbox opens `/plan` for four plan kinds and nothing for a kind it does not know
  (`features/notifications/notification-inbox.models.ts:62-66`). Undelivered notices words each kind
  (`features/workspace/undelivered-notices.models.ts:87-163`).
- Five files word the attention kinds: `features/dashboard/coach-today.models.ts` (rows `:541-727`, targets
  `:771-812`), `core/coach-day/coach-day.models.ts:56-83` (tags), `shell/coach-plate.ts:87-123` (the plate's next
  line), `features/clients/clients.models.ts:482-512` (tags) and `features/clients/client-profile.models.ts:85-318`.
  Clients' chips are All, Needs attention, Ending soon, Paused and New (`clients.models.ts:34-42`, `clients.ts:53-59`).
  Service & access opens a sheet from `?renew=`, `?pay=` and `?action=` (`client-service.ts:338-373`), never from an
  ask.
- The admin's House page words each setting from a typed map (`features/platform-admin/platform-house.models.ts:137-221`),
  so it will not compile with CX02a's two settings until they have words.

**Builds.**

1. The API client regenerated (`npm run api:generate`) for CX02a's changes. The tiers' names in one place, a new
   `core/i18n/house-tier-names.ts`: words only, no imports, imported by lazy files alone, as `TB_GYM_COACH_SEES` is.
   `houseTierName(tier)` gives "Free", "Pro" and "Max" for `Free`, `ProPlus` and `Max`, and `houseTierLine(tier)` gives
   "training with TB Gym", "TB Gym's programs" and "coached by TB Gym" (Q3's lines), each a `$localize` with an id of
   its own. Every sentence this row writes that names a tier takes the name from there; T15, CX03a and later rows name
   tiers from the same file, and CX03a moves the other screens and the server's sentences onto it. Item 2's two "Adds
   to Free" sentences stay in the house's own models.
2. Membership. For a self-directed person, Max included, My plan becomes Membership: its heading (named from the own
   profile, `ClientSelfStore`, so it never changes under the reader), the tab's title ("Membership | TB Gym", set by
   the page), Me's row ("Membership" over "What's included and your dates"), Progress's Free line ("See Membership.")
   and the programs page ("You asked for {plan}. Membership shows where it stands." with the link "Membership"). A
   coach's client keeps "My plan"; the route stays `/plan`. The house's part first moves into a lazy component of its
   own, for the style budget. Then:
   - "Your plan": the open ask first, then paid plans, then Free as one row, "Free · no end date · since {day}" / "Your
     own workouts from TB Gym's exercises. It keeps running beside any plan you add.", with no included list. Blocked:
     "Free · access paused" / "TB Gym has paused your access."
   - A running Pro plan's card adds "Choose a program". A cancelled plan's reads "TB Gym cancelled this plan. You're on
     Free, and everything you logged stays yours."
   - "Plans you can add", Pro before Max (the server's order since CX02a). Each card: the plan's name and the staff's
     words; then, in place of the chips, "Adds to Free: TB Gym's programs, one at a time." (Pro) or "Adds to Free:
     coached by TB Gym, with your program, meals, check-ins and messages." (Max), naming any other feature an option
     includes; then each option on one line, its length and price together, with its Ask button. A Pro card adds "See
     the programs". A full Max keeps its card, after Pro.
   - Before paying, under the Whish number and Copy: "Send {price} from your own Whish account."
   - After "I've paid": "TB Gym checks its Whish account by hand and books your plan once the money is there. You'll get
     a notification when it does."
   - The contact, while the read sends it (D11), once on the page. On the open ask's card once the money was said sent:
     "Something wrong, or it's taking long? Message TB Gym on WhatsApp at {number}." Otherwise, on the open ask or under
     the paid plan running or to come: "Questions about your plan? Message TB Gym on WhatsApp at {number}." Each ends
     with "· {hours}" when the hours are set, then "Please don't send health details on WhatsApp." (decision 36). The
     number is text and a `wa.me` link (`whatsAppLink`, `core/website/website-settings.ts`).
   - The page reads again, both reads, when it becomes visible and when the notice count rises while it is open
     (`NotificationStore.unread`), so a booked or closed ask no longer offers "I've paid" (E10).
3. Today, for every self-directed trainee, Max included: one line under the day's card, a link to Membership. A lazy
   component of its own reads the house-plans read and the plans read once the card is drawn, and shows nothing on a
   failure. The first of these that holds:
   - "Your ask for {plan} is waiting for your payment." (a Max ask with no place open: "Your ask for Max is waiting for
     a place.")
   - "You told TB Gym you paid for {plan}. It's booked once the money is there."
   - "{plan} runs until {day}." (a paused plan shows no line; Membership says why)
   - "Your next plan starts {day}." (a paid plan still to start, nothing running)

   Nothing once the plans have ended. {plan} is the tier's name (item 1), or a plan's own name when it has no tier;
   {day} is written as Membership writes it.
4. On Pro with no program (voice `trainee`, the profile's `houseTier` `ProPlus`, the trainee's start card): a card under
   the day's card, "You're on Pro until {day}." / "Choose a program to follow." with a filled "Choose a program", once
   the plans read has answered; item 3's line then names only an ask or a next plan. Start a workout is outlined while
   the card shows. None of this shows on Max. Training does not change here: T13b's filled "TB Gym's programs" there
   is not built, since CX16b takes TB Gym's programs out of Training and into the dock.
5. The three new notices open Membership (`/plan`) with the plan's icon. Undelivered notices words them "A plan booked
   from an ask", "An ask for a plan closed" and "A plan cancelled", each "For a client".
6. Needs you, in the house (D14):
   - Coach Today: "{name} says they've paid" · "Said {ago} · asked {age}" · "Book plan"; "{name} asked for a plan" ·
     "Asked {age} · no money said sent yet" · "Open ask". {age} is "today", "yesterday" or "{n} days ago", in house days
     against the view's `today`. Tags "Payment" and "Plan ask", in the renewal's tone. Neither kind is private: an Owner
     acts on a team member's trainee's ask (CLI-013).
   - The coach's plate: "Next: {name}'s payment" and "Next: {name}'s plan ask".
   - Clients: the rows' tags "Says they've paid" and "Asked for a plan", from the same items, and a chip "Asks for a
     plan" with its count (`?show=asks`), shown only while above zero, with its empty-list headings.
   - A client's page: the same two rows and actions. "How these statuses work" gains their two lines, in the house only
     (the membership's `isHouse`).
   - Both actions open `/clients/{id}/service?ask={askId}`. The page opens the booking sheet for an open ask whose
     money was said sent, and otherwise moves focus to that ask under "Asks for a plan"; then it takes the parameter out
     of the address, as `?pay=` does.
7. The admin's House page words the two settings: "WhatsApp number for trainees" / "The number trainees see on
   Membership while they have an ask open or a paid plan running, in international form, such as +96170123456. Empty
   shows them none." and "WhatsApp hours" / "When TB Gym answers there, as trainees read it beside the number, such as
   “Mon to Sat, 9:00 to 18:00”. One line, 80 characters at most. Empty shows the number alone."

**Split, if the session runs short.** The regenerated client compiles only once the two new attention kinds and the two
settings have words (`attentionTag` and the Clients' tag switch name every kind with no default, and
`houseSettingWords` is a typed map), so the first part is items 1, 6 and 7, with item 5; then items 2 to 4.

Split so by its chat (2026-12-03), two rows of section 0, each committed on its own:
- CX02b1 builds items 1, 5, 6 and 7 with their tests, and the UI plan's C1 and C2.
- CX02b2 builds items 2 to 4 with theirs, the UI plan's My plan paragraph, and section 3's two lines (Membership for a
  self-directed reader only; the contact's sentences). It finds `house-tier-names.ts`, the regenerated client
  (`houseTier` on the own profile and on each own plan, `contact` on the house's plans read) and the three notices
  already opening `/plan`.

**Small details.**

- One filled button a page (rule 5 of §2): the Pro card holds Today's, and the plate stays quiet (§5 M0, a trainee's
  start card).
- At 320 px and 200% text an option's length and price stay on one line or wrap together, and the contact line wraps
  with nothing overlapping.
- The number is `dir="ltr"` and `translate="no"`, the hours `dir="auto"`; the link opens outside the app.
- Nothing of item 4 shows to a Max trainee, a coach's client, or while the profile can't be read.
- The staff's names for their plans still head Membership's cards: the owner names them "Pro" and "Max" in Plans you
  sell (data; the coachless plan's R17).
- Every link here opens `/training/house-programs`, the address CX16b's Programs place keeps.
- The first download measured before and after, both named; every trainee part in a lazy file; `client-plan.scss` and
  the new component's styles measured before and after the split.
- Stills only as the row's own check (the trainee's screens at 390 px, 360 px at 200% text and dark; the staff's and the admin's, Today with the plate, Clients, a client's page and the House page, at 390 px and 1440 px), not a gallery: the owner judges the phase in
  the app.

**Rules and docs.** UI plan §5: the My plan paragraph (a trainee reads Membership; the contact; the page reads again),
and C1 and C2 (the two money rows, the plate's lines, the chip). The domain rules are CX02a's. Section 3, Waiting for
the owner: Membership for a self-directed reader only (the other way: every client of the house), and the contact's
two sentences beyond T13b's after-paid one.

**Tests.** Vitest: `house-tier-names.spec.ts` (each tier's name and line); `client-plan.spec.ts`,
`client-plan.models.spec.ts` and `house-plans.models.spec.ts` (Free's row; the server's order kept; the Adds to Free
lines; the contact's places and its absence; the cancelled line; reading again when visible and when the count rises),
`client-account.spec.ts` (Membership for a self-directed person only), `client-today.spec.ts` and the new line's own
spec (each line and its precedence; nothing after an end or on a failure; the Pro card with Start outlined; nothing on
Max), `notification-inbox.models.spec.ts`, `undelivered-notices.models.spec.ts`, `coach-today.models.spec.ts`,
`coach-day.models.spec.ts`, `coach-plate.spec.ts`, `clients.models.spec.ts`, `clients.spec.ts` (the chip above zero
only; `?show=asks`), `client-profile.models.spec.ts`, `statuses-help.spec.ts`, `client-service.spec.ts` (`?ask=` opens
the sheet or moves focus, then leaves the address), `platform-house.models.spec.ts`, `platform-house.spec.ts`,
`progress-dashboard.spec.ts`, `house-programs.spec.ts`. Mocked Playwright: `me.e2e.ts` (Membership at 320 and 390 px,
light and dark, 200%), `client-today.e2e.ts`, `notifications.e2e.ts`, `undelivered-notices.e2e.ts`,
`coach-today.e2e.ts`, `coach-dock.e2e.ts`, `clients.e2e.ts`, `client-service.e2e.ts`, `platform-house.e2e.ts`,
`house-programs.e2e.ts`; any baseline the rename changes redrawn and looked at. Live, on a demo of the chat's own: a
trainee asks and says they paid; the Owner reads it first under Needs you and on the plate and books it from Today; the
trainee's bell says "TB Gym booked your plan" and Membership shows the plan without a reload; an ask closed; a plan
cancelled; at 390 px, 360 px with 200% text and dark, and by keyboard; axe clean, no sideways scroll.

### CX03a · Words for a person with no coach: the plans' names, server and screens

**Fixes** the coachless review's "no Pro" half of L15, and C18 of its code review: the names reach the server's
sentences. The owner's Q3 (2 December 2026): the plans are Free · Pro · Max, with "TB Gym's programs" under Pro and
"coached by TB Gym" under Max; `ProPlus` stays the code's name; one source of names on every screen and in the
server's sentences; the app's future maths goes inside Pro. Coaches' spaces do not change: they never name a tier.

**Today.**

- The server types each tier's name where it speaks. Five sentences say "Pro+". In
  `Application/TrainingApplicationService.HousePrograms.cs`: Start's refusal "Starting a program needs Pro+. Free
  keeps running, with everything you logged."; the late start's "This block runs {n} weeks and your Pro+ plan ends on
  {day}, so the last day to start it was {day}. Start it on your next plan."; and the reason written on a block closed
  when the trainee starts another program, "Its Pro+ pass was cancelled; closed when the trainee started another
  program." (a `MesocycleLifecycleEvent`, which staff read on the program's history). In
  `Application/StrengthApplicationService.cs`: "Typing your max is for a program, which needs Pro+." In
  `Application/CommercialApplicationService.cs`, to staff: "Choose Pro+ or Max. Free is TB Gym's own plan, made with
  its coaching space." "Free" and "Max" are typed in Subscriptions (`MaxPlaces.cs`, `HousePlans.cs`), Clients
  (`ClientProfile.cs`, the Health step's refusal), Training (`WorkoutRoutines.cs`, "Free keeps {n} routines."),
  Tenancy (`House.cs`) and Infrastructure's own sentences. The house programs migration's trigger names "Pro+" in an
  error nobody reads.
- The web types them too: "Pro+" on the Programs page ("Pro+ until {day}", its head sentence, "Ask for Pro+", "Pro+
  can't be asked for yet.", `features/training/house-programs.html`), in its refusals (`house-programs.models.ts`)
  and on the staff's listings ("TB Gym's trainees on Pro+ start these themselves", `house-listings.html`); "Free" and
  "Max" in a dozen sentences (`progress-dashboard.*`, `intake.models.ts`, `workout-routines.models.ts`,
  `client-plan.*`, `house-plans.models.ts`, `client-service.models.ts`, `house-plan-asks.models.ts`). The plans' cards
  show the names staff typed in Plans you sell.
- Rows built before this one name tiers too: CX02b made the web's one source, `core/i18n/house-tier-names.ts`, and
  names Membership's, Today's and Needs you's tiers from it; T15 names them on the house's staff screens (a trainee's
  pill, the Tier chip, This month's trainees line, the trainee page's Messages line).

**Builds.**

1. The server's one source. `HouseTierNames` in `Modules/Subscriptions/`, beside `HouseTier`: `Free` "Free", `Pro`
   "Pro" (`HouseTier.ProPlus`), `Max` "Max", and `Of(HouseTier)`. Every person-facing sentence of Subscriptions and
   Infrastructure that names a tier takes the name from it:
   - "Starting a program needs Pro. Free stays yours, with everything you logged."
   - "This block runs {n} weeks and your Pro plan ends on {day}, so the last day to start it was {day}. Start it on
     your next plan."
   - "Typing your max is for a program, which needs Pro."
   - "Choose Pro or Max. Free is TB Gym's own plan, made with its coaching space."
   - The reason, on a new row: "Its Pro plan was cancelled; closed when the trainee started another program." Rows
     already written keep their words.

   Clients, Training and Tenancy may not reference Subscriptions. They name only Free and Max, whose names stay.
2. `ClientSelfProfile.houseTier` is CX02a's item 7, built by CX02a2. If it is not there when this row starts, this row
   adds it: in `ToSelfProfileAsync` (`Application/ClientProfileApplicationService.cs`), from the tier read
   `CoachedOnMaxAsync` already makes for a self-directed profile found through `ClientProfiles.CurrentFor`, null for
   anyone else, with no query added.
3. The web's one source is CX02b's `core/i18n/house-tier-names.ts` (`houseTierName`, `houseTierLine`). If it is not
   there when this row starts, this row makes it: words only, no imports, imported by lazy files alone, each word a
   `$localize` with an id of its own.
4. Every screen names a tier from it, the house's staff screens included:
   - Programs: "Pro until {day}"; "Starting a program needs Pro. Free stays yours, with everything you logged."; "Get
     Pro" (was "Ask for Pro+"); "Paying for Pro opens soon." (was "Pro+ can't be asked for yet."); the refusals "…
     your Pro plan ends on {day} …", "Your Pro plan isn't running now, so this program couldn't start." and "Typing
     your max is for a program, which needs Pro.";
   - the staff's listings: "TB Gym's trainees on Pro start these themselves, one at a time." and the rest as it is;
   - T15's words, wherever they say "Pro+": "Pro" from the source (its query value `?tier=proplus` stays);
   - the sentences that name Free or Max keep their words and take the name from the source.
5. Two scans hold it. On the server, an architecture test reads every `.cs` file under `src/backend`, as
   `HouseLogEventTests` does, and fails on "Pro+" in a string literal outside `Persistence/Migrations/`. On the web, a
   fifth rule in `src/web/scripts/check-legacy-styles.mjs` (run by `npm run lint`) fails on "Pro+" in a `.ts` or
   `.html` file under `src/app`, outside `core/api/generated/`, spec files and comments.

**Small details.**

- "Pro" is only the screen's name for `ProPlus`: the enum, the database's values and checks, the API, the query
  values (`?tier=proplus`), the settings and the logs keep `ProPlus`.
- The plans' own names are data staff type: the owner renames the house's Pro+ plan "Pro" in Plans you sell (section
  3, the owner's steps). Nothing here renames data.
- Notices name no plan or tier (NOT-006); this row adds no template.
- Max's waiting words ("your ask waits in line", "Your ask is kept in line", in `MaxPlaces.cs` and its web copies)
  stay for CX40, since Max stays switched off until then (default 20). They take Max's name from the source.
- Staff keep their own verbs: "Book plan", "Open ask", "asked for a plan".
- Left out: "Membership", which CX02b built, and the asking words of the coachless plan's words table ("Ask for 4
  weeks", "Your ask", "books" and "Free keeps running underneath" becoming "Get Pro", "Your Pro request", "confirms"
  and "Free stays yours" on Membership): CX27 and CX28 write them with the pay sheet they redraw, and CX02b keeps
  T13a's ask words until then. The Programs page's own "Get Pro" is item 4's.
- The app's maths for Pro is not built; SUB-019 says where it will go.
- The first download is measured before and after; the source file is lazy.

**Rules and docs.** SUB-019: the screen names Free · Pro · Max and their lines (Q3, 2 December 2026, which renames the
11 November table's Pro+ and puts decision 32's maths inside Pro), `ProPlus` the code's name, one source on each side
and the two scans. TRN-034 and CLI-026, one line each: "Pro+" there is the tier screens call Pro. ADR 0041, one
line. UI plan §6: the trainee's table gains "Pro" and "Get Pro". The plan's appendix A: the rows this changes.
Section 3, the owner's own steps: rename the house's Pro+ plan "Pro" in Plans you sell.

**Tests.** `N9c3HouseProgramTests` (Start's refusal, the max's refusal, the late start), `N9c3HouseProgramSessionTests`
(the reason on a new row; an old row keeps its words), `N9b1FreePlanTests` (the staff's refusal); a domain test for
`HouseTierNames.Of` (every tier named, `ProPlus` "Pro"); the architecture scan. If item 2 is built,
`N9c5MaxCoachedTests`: `houseTier` Free, ProPlus and Max; null for a blocked trainee, for a client the house invited
and in a coach's space; 401 signed out. Web: `house-tier-names.spec.ts` if this row makes the file;
`check-legacy-styles.test.mjs` (the new rule fails on "Pro+" in a template and in a `$localize`, and passes it in a
comment, a spec and `generated/`); `house-programs.spec.ts`, `house-programs.models.spec.ts`, `house-listings.spec.ts`,
`client-plan.spec.ts`, `client-plan.models.spec.ts`, `house-plans.models.spec.ts`, `progress-dashboard.spec.ts`,
`intake.models.spec.ts`, `client-service.spec.ts`, `house-plan-asks.models.spec.ts`, and T15's `clients.models.spec.ts`
and `month.models.spec.ts` where they name a tier. Playwright: `house-programs.e2e.ts`, `client-service.e2e.ts`,
`clients.e2e.ts`. A live pass as a Free trainee on the Programs page (Start's refusal and the late start in Pro's
name), as the house's Owner on the listings and Clients, and as a coach's client (nothing names a tier); stills for
its own check only (390 px, 360 px at 200% text, dark).

### CX03b · Words for a person with no coach, on screen (rows CX03b1 and CX03b2)

**Fixes** the coachless review's B23, L40, and parts of its L6, L9, L23, L28, L29, L33 and L41. The owner's
Q3, through CX03a's source of names. Q2 is not answered and Food waits for the owner's question on what each plan holds (section 3), so nothing here uses Food, WhatsApp or {Coach}'s name,
and the privacy sentence (D6) does not change: it waits for Q2 and Q9. It changes every coaching space in one way only:
a client who types `/training`, `/nutrition` or `/checkins` opens their own page instead of Today. Every other change
is in TB Gym's own space.

**Today.**

- Typed addresses: `/training`, `/nutrition` and `/checkins` redirect to the staff's Programs, Meal plans and
  Check-ins to review, whose `coachGuard` (`core/auth/auth.guards.ts`) sends any client to Today without a word
  (`features/training/training.routes.ts`, `features/nutrition/nutrition.routes.ts`,
  `features/checkins/checkins.routes.ts`); so does `/training/programs`.
- A trainee on Free or Pro who opens Meals (`/nutrition/today`) reads "YOUR DAILY PLAN", "Meals for the day", "See
  what your coach planned, then log what you ate.", a week of days, then "Meals are closed for now" / "Nutrition is
  not in your plan. Ask your coach." (`features/nutrition/today-nutrition.html`). Check-ins (`/checkins/me`): "Your
  coach's questions, one at a time. Your answers save as you go." over "Check-ins are closed" / "Check-ins are not in
  your plan. Ask your coach." (`features/checkins/my-checkins.html`). Messages: "No messages yet" / "Your coach starts
  the conversation. When they write, you can reply here." (`features/messaging/messages.ts`). The closed sentences
  come from `ownNutritionDenialMessage`, `ownCheckInDenialMessage` and `ownMessagingDenialMessage`
  (`core/i18n/display-labels.ts`), which take no voice and also say "Your coach has paused your access …" and "Your
  coaching has ended …". Training's take the voice since T3b (`trainingReadAccessLabel`).
- Progress's last panel for a trainee: "DAILY RHYTHM" / "Nutrition logging" / "Meal plans come with Max.", not a link
  (`features/progress/progress-dashboard.html`, `nutritionUnavailable` in `progress-dashboard.ts`).
- Today's header for a trainee: the space's mark ("TB", or its logo) with "Self-directed · {space}", hidden under 560
  px and not a link; the bell; and the initials, the only door to Me, with no word on screen
  (`features/dashboard/client-today.html`, the `data-self-directed` block and `.today-me`). Me's card: the mark,
  "Self-directed", the space's stored name ("TB Gym coaching space" in the demo) and D6's sentence
  (`features/account/client-account.html`).
- Leaving, in the house. Password and security shows "Leave {space's name}" over T3b's "Stop training with TB Gym.
  Your account and any coach you have aren't affected."; its dialog says "You lose access right away, including your
  history there. Your open plans and programs are closed, with no refund. …" and "The owner will see this. Up to 500
  characters.", with "Leave permanently" filled and "Stay" quiet (`features/account/leave-workspace.html`). Me says
  "Leave every coaching space and erase your details from TB Gym.", and its dialog "You leave every coaching space
  you're part of, and any coach who coaches you is told you left." (`close-account.html`), with "Keep my account"
  filled. Nothing helps a person choose between the two. After leaving, the no-space screen ends "To join one again,
  ask your coach to send you a new invitation." (`features/dashboard/no-space.html`), though it already reads TB Gym's
  sign-up status.
- The player: the column "Load" and the box "Load (kg)" or "Load (lb)" (`today-training.html`, `loadCaption`); "More
  options" with "RPE (optional)" / "5 to 10, in half steps" and "Reps left (optional)" / "0 to 5, in half steps", and
  their refusals "RPE is a number from 5 to 10 …" and "Reps left is a number from 0 to 5 …" (`today-training.ts`).
  The library's Muscle filter, an exercise's page and the picker's lines name muscles with `muscleGroupLabel`
  (`core/i18n/display-labels.ts`: "Quadriceps", "Hamstrings", "Adductors", "Abductors"), shared with the coaches'
  library. A workout of one's own that nobody named carries the server's `OwnWorkoutRule.Name`, "Workout"
  (`Modules/Training/OwnWorkouts.cs`; otherwise its routine's name or the one given at its finish), shown as the
  player's title, on Today's card, in Training's finished workouts and on the workout's page. The player's own
  fallback, "Your workout", is a template literal nobody can translate.

**Builds.**

1. No dead ends. The empty paths open the reader's own page: `/training` a client's Training (`/training/program`),
   `/nutrition` Meals (`/nutrition/today`) and `/checkins` their Check-ins (`/checkins/me`); staff keep Programs,
   Meal plans and Check-ins to review. `/training/programs` opens TB Gym's programs (`/training/house-programs`) for
   a self-directed trainee of TB Gym's own space (the profile's `selfDirected`, read through `ClientSelfStore`), and
   Training for any other client. Each guard lives in its lazy route file and waits for `auth.initialize()`, as
   `coachGuard` does.
2. The closed words take the voice, as `trainingReadAccessLabel` does. A coach's client reads today's words.
   `trainee` and `max` read "TB Gym has paused your access, so {meals are | check-ins are | messaging is} closed." and
   "You no longer train with TB Gym, so {…} closed."; `unknown` reads "Your access is paused, so {…} closed." and
   "{Meals | Check-ins | Messages} aren't part of your plan.". The other reasons keep their words, which name no
   coach.
3. What Max holds, said where it is missed. A trainee whose plan does not hold the feature (Free, or Pro) gets one
   card on each page:
   - Meals: "Meal plans come with Max";
   - Check-ins: "Check-ins come with Max";
   - Messages: "Messages come with Max", in place of "No messages yet" and "Your coach starts the conversation …";
   - under each: "With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and
     Pro you train on your own." and "Back to Today".

   The coach's ledes ("See what your coach planned, then log what you ate.", "Your coach's questions, one at a time
   …") and the meals' week of days are left out then. Progress's last panel reads "Meal plans" over "Meal plans come
   with Max, coached by TB Gym.". The names and Max's line come from the source.
4. Today and Me (L6, L9).
   - Today: for a trainee, the space's mark and "Self-directed · {space}" leave the header; the bell and Me stay.
   - In TB Gym's own space the initials carry the word "Me" under them; the link's name stays "Me: {name}", which
     starts with it.
   - Me's card for a trainee reads "{tier} · {line}" in place of "Self-directed" and the space's name: "Free ·
     training with TB Gym", "Pro · TB Gym's programs", and with no tier "Training with TB Gym". The mark or logo and
     D6's sentence stay. The tier is `ClientSelfProfile.houseTier`.
5. The leaving words (L41), in TB Gym's own space.
   - Password and security: the heading and button "Leave TB Gym", whatever the space's stored name; after T3b's
     sentence, "To erase your details too, close your account on Me."
   - Its dialog: "Leave TB Gym?"; "You lose access right away to the workouts and records you logged here. Any paid
     plan ends with no refund, and so does any program you follow." in place of the first two sentences, the rest as
     T3b left it; "TB Gym will see this. Up to 500 characters."; "Stay" filled and "Leave permanently" outlined, as
     closing's "Keep my account" is.
   - Me's Close your account, for a trainee: "Leave TB Gym and any coach you have, and erase your details. You can't
     undo this."; its dialog's first line becomes "You stop training with TB Gym, and any coach you have elsewhere is
     told you left."
   - The no-space screen, for anyone: its last sentence becomes "To join a coaching space again, ask its coach for a
     new invitation. No coach? Train with TB Gym, free.", with "Train with TB Gym" (`/train`) while TB Gym's sign-up
     is Open or Full; while it is Closed, only the first sentence.
6. The player and the exercise library, in TB Gym's own space; a coach's client keeps today's words.
   - "Load" becomes "Weight": the column, "Weight (kg)" and "Weight (lb)".
   - "RPE (optional)" becomes "How hard (optional)", with the hint "RPE, 5 to 10 in half steps" and the refusal "How
     hard is a number from 5 to 10 in half steps, like 8 or 8.5."
   - "Reps left (optional)" becomes "Reps you had left (optional)", with the refusal "Reps you had left is a number
     from 0 to 5 in half steps, like 2 or 1.5."
   - The Muscle filter, an exercise's page and the picker: "Front of thighs" (Quadriceps), "Back of thighs"
     (Hamstrings), "Inner thighs" (Adductors), "Outer thighs" (Abductors). The other muscles keep their names, and
     the coaches' library keeps the anatomy.
   - A workout of one's own that nobody named reads "Your workout" on the player, Today's card, Training's finished
     workouts and its page; a routine's name, or the one given at the finish, shows as today. The server keeps storing
     "Workout". The player's fallback becomes a `$localize`.

**Small details.**

- Words about the reader follow the voice (`ClientSelfStore`, T3b). Words about the place ("Me", "Leave TB Gym", the
  player's) follow the open membership's `isHouse`, known before the page draws.
- While the voice is unknown (a failed read), the closed sentences are true for anyone, in every space, as Training's
  are since T3b.
- A Max trainee holds Meals, Check-ins and Messages, so those pages read as today, and their Me card stays the coach's.
- A Pro plan staff made with Nutrition, Check-ins or Messaging, possible until CX27's tier rule, opens those pages as
  today.
- No link to Max or Membership from the closed pages: Max stays switched off until CX40 and CX41 (default 20), and
  Food waits for phase B (Q1's follow-up question on what each plan holds, section 3).
- The header is checked at 320 and 360 px with 200% text: the word sits under the initials, so the header grows no
  wider.
- The who-can-see sentence (`TB_GYM_COACH_SEES`), a note's words and `/train` do not change here.
- `/about` stays the website (CX06 adds its door); `/account` typed still answers "This page isn't here".
- The guards sit in lazy route files; the first download is measured before and after.
- Styles: `messages.scss` compiles at about 7.8 kB, and `today-nutrition.scss` and `progress-dashboard.scss` are over
  9 kB of source, so the closed cards use the kit's empty state (`app-empty-state`) or a lazy component of their own,
  and every touched stylesheet is measured before and after against the 8 kB limit.

**Split, if the session runs short.** First items 1 to 3; then items 4 to 6. Its chat split it so (2026-12-03):
CX03b1 builds items 1 to 3, their Vitest and Playwright files, the UI plan's M4 to M7 lines, §6's "… come with Max",
ARCHITECTURE.md's line and the live pass; CX03b2 builds items 4 to 6 with M1, M2 and M8, the rest of §6 and its own
live pass.

**Rules and docs.** UI plan §5: M1 (a trainee's header), M2 (the house's plain set words), M4, M6 and M7 (what a
trainee reads where the feature is not theirs), M5 (Progress's last panel), M8 (Me's card names the tier); §6, the
trainee's table gains "Weight", "How hard", "Reps you had left", the thigh words, "Your workout", "Me", "Leave TB
Gym" and "… come with Max". ARCHITECTURE.md, one line in the client shell's paragraph: the empty paths open the
reader's own page. The plan's appendix A: the rows this changes.

**Tests.** Vitest: `checkins.routes.spec.ts` and new specs beside `training.routes.ts` and `nutrition.routes.ts` (a
client and a coach on each path; a self-directed trainee of the house and any other client on `/training/programs`);
the three closed sentences in four voices; `today-nutrition.spec.ts`, `my-checkins.spec.ts`, `checkin-flow.spec.ts` and
`messages.spec.ts` (a trainee with the feature closed, a Max trainee, a coach's client); `progress-dashboard.spec.ts`;
`client-today.spec.ts` (no mark for a trainee; "Me" in the house only; a coach's client unchanged);
`client-account.spec.ts` (Free, Pro, no tier, Max); `leave-workspace.spec.ts`, `close-account.spec.ts` and
`dashboard.spec.ts` (the no-space link while Open, Full and Closed); `today-training.own.spec.ts` and
`today-training.interaction.spec.ts` (the words in the house, unchanged for a coach's client),
`exercise-pool.models.spec.ts`, `pool-picker.spec.ts`, `past-workout.spec.ts` and `training-program.spec.ts` ("Your
workout"). Playwright: `existing-routes.e2e.ts` (the paths for a client and for a coach), `nutrition-day.e2e.ts`,
`checkin.e2e.ts`, `messages.e2e.ts`, `me.e2e.ts`, `client-today.e2e.ts` (a trainee's baselines redrawn and looked at;
a coach's client's unchanged), `workout-progress.e2e.ts` and `exercise-pool.e2e.ts`. A live pass as a Free trainee
who types the four addresses, reads Today, Me and the player, then leaves and reads the no-space screen, and as a
coach's client on the same addresses; stills for its own check only (390 px, 360 px at 200% text, dark).

### CX04 · An honest finish, the note kept

**Fixes** the coachless review's B3, B12, L31, L32 at Finish (its × case is CX05b's), and B26's focus after "Confirm finish". No owner decision is needed: the words are the plan's (its 3.8: "0 records" · "1 records" become "Your starting line" · "1 record"). The finish screen is shared: a coach's client's finish changes too (the plural, no zero, the starting line, the note at Finish); coaches' own screens do not.

**Today.**

- The finish screen (`features/training/today-training.html`, its `finish-summary` section) always draws a records tile, `summaryRecords().length` over the word "records": "0 records" after a first workout, "1 records" after one record (B12). "New records" and the share card come only with a record (`finish-moment.ts`, `features/share-cards/share-card.models.ts`).
- By the record rule the first workout holding a counted set of a line (an exercise in a unit, or with no weight) is its starting line and marks nothing (`Modules/Training/StrengthRecords.cs`, `StrengthRecords.Of`; TRN-019, ADR 0043). So every exercise's first workout reads "0 records", while Progress's "Personal records" lists those same sets as "PR" that day, because the standing list counts the starting line (`StrengthRecords.Standing`). The one sentence that explains it sits behind Progress's ⓘ: "Your first workout with an exercise sets your starting line." The web cannot work the lines out from "Last time", which reads earlier days only and one unit: a second workout the same day, or pounds after kilograms, would come out wrong.
- `WorkoutFinishSummaryView` (`Modules/Training/TrainingContracts.cs`) carries the time, the set counts, the volume, the records and a finished program; nothing names the lines a workout started. `BuildFinishSummaryAsync` (`Application/TrainingApplicationService.Client.cs`) builds it for a program's finish, for one's own (`TrainingApplicationService.OwnWorkouts.cs`) and for the past workout's read (`TrainingApplicationService.PastWorkouts.cs`). `WorkoutRecordsReader.ReadAsync` (`Application/WorkoutRecordsReader.cs`) already folds the workout's earlier bests from one grouped read before it asks `StrengthRecords.Of`.
- The workout note (`features/training/today-training.ts`): the box's words (`workoutNotes`) go only by its own "Save note" or "Send note" (`addNote()`). `requestFinish()` stops for a set still saving or typed and not logged, never for the note, and `complete()` sends the finish alone, so the typed note is dropped and the workout's page reads "No workout notes." (B3). The server takes a client's note on a finished workout too, under the same cap of 30 (TRN-009), and a note moves no version (`AddWorkoutNoteAsync`).
- After "Confirm finish" the question gives focus back to Finish workout, which the summary has just replaced: focus falls to the page.

**Builds.**

1. The server names the lines a workout started. A pure `StrengthRecords.StartingLines(workoutSetsInOrder, earlierBests)` in `Modules/Training/StrengthRecords.cs`: each line holding a counted set in the workout and no earlier best (exactly the lines `Of` marks nothing on), in the rule's order, with the number of its counted sets and its strongest set (`SetStrength` 1; on a line with no weight, the most reps). `WorkoutRecordsReader` gives it beside the records, from the bests it already folds: no new query. `WorkoutFinishSummaryView` gains `StartingLines` (`WorkoutStartingLineView`: the exercise's name as the records name it, the unit or null, the sets counted, and the strongest set's reps and load), filled wherever `BuildFinishSummaryAsync` builds the summary, an empty list when there is none. No estimate goes with it, on any plan. `npm run api:generate`.
2. The finish says what is true (`today-training.html`, `finish-moment.ts`):
   - The records tile's word agrees with its number: "1 record", "2 records" (one ICU plural on its label).
   - With no record there is no records tile: "0 records" is gone.
   - When the summary has starting lines, under the tiles (after "New records" when both are there): the heading "Your starting line"; one row a line, the exercise's name and "3 sets · best 60 kg × 8" ("1 set · 60 kg × 8"; with no weight "2 sets · best 12 reps" and "1 set · 12 reps"); then "Next time, these are the numbers to beat."
3. The note is kept at Finish. While the note box holds words, "Finish workout?" ends its message with "Your note is saved with the workout." (a note that reaches no coach) or "Your note is sent to your coach." (`notesReachCoach`), for a program's workout and for one's own with its name box alike. "Confirm finish" sends the note first, through its existing route, then finishes. When the note is refused or does not go, nothing is finished: the page's line says "Your note isn’t saved, so the workout isn’t finished yet." ("Your note isn’t sent, …" for a note to a coach) followed by the reason, the box keeps the words, and Finish workout works again. Once the note is in, it shows among the workout's notes and the box empties, as after "Save note".
4. Focus after the finish: once the summary is drawn, "Workout done." takes focus (its heading with `tabindex="-1"`), so a keyboard or a screen reader goes on from the summary. "Workout completed." is still said.

**Small details.**

- Nothing new moves: the rows rise with the summary's other parts (W4's `risingParts`), with no burst, buzz or share card. A first log is said, never marked or celebrated (ADR 0043; UI plan §2 rule 9). The count-up finds no records tile when there is none and counts the others.
- A workout that set records and started lines shows both lists, "New records" first. An exercise started in kilograms and in pounds in one workout is two rows, each in its unit.
- Words true for anyone: no "Day A", no coach word, and no next-session line, which is CX14's (there is no next session before phase B; the plan's review C27).
- A coach's client's finish keeps "SESSION COMPLETE" and "n / m". The note at Finish follows D11: a trainee's note on a program is "saved", a coach's client's and a Max trainee's is "sent to your coach".
- A program's workout whose plan has stopped (TRN-034) refuses notes but may be finished: the refusal's own words stand, and emptying the box lets it finish.
- No new write and no new lookup: the note goes through its route, where released clients are refused (ADR 0027) and the cap holds; the summary reads the client the finish already checked (`FindSelfClientAsync`, through `ClientProfiles.CurrentFor`).
- The past workout's page keeps its marks; the new field is there for a later row (a newcomer's Progress, CX42).
- The note's words ("Workout note", "Save note", "Workout note added.") stay as T3b and T9c left them; section 3's open line on one note vocabulary stays the owner's.
- "60 kg lifted" stays: the volume is weight × reps added up, and true. Phase B's finish (CX14) draws one line with no tiles.
- Styles: new rules go in `today-training-moments.scss`; `today-training.scss` compiles at 8.00 kB against the 8 kB error line and takes nothing. Measure the compiled styles and the first download (478.74 of 520 kB) before and after.
- A live pass on a throwaway stack: a trainee's first workout with one lift with a weight and one with none ("Your starting line", no "0 records"), a second workout the same day with one record ("1 record"), and a note typed and left unsaved at Finish (it shows on the workout's page). At 390 px, at 360 px with 200% text, in dark (the player is always dark) and by keyboard; the stills are the row's own check, not a gallery for the owner.

**Rules and docs.** TRN-019: the finish summary also names the lines the workout started, each with its sets counted and its strongest set; nothing is marked, and the rule stays `StrengthRecords` 2. ADR 0043, one line under Consequences: a first log is said on the finish ("Your starting line"), never marked. TRN-017: Finish saves a note typed and not yet saved before it finishes, and finishes nothing when the note is refused. UI plan §5 M2, the finish summary's bullet: "Your starting line", "1 record", the note kept at Finish.

**Tests.** `T12aStrengthRecordsDomainTests`: a first workout's lines in kilograms, in pounds and with no weight; none in a later workout; pounds after kilograms start their own line; a set that does not count makes none; a line's strongest set (100 × 10 then 110 × 15 in one first workout gives 110 × 15) and with no weight the most reps; the rule's order; every set on a starting line unmarked by `Of`. A new `CX04StartingLineTests` beside `T12aStrengthRecordTests`: a trainee's first workout of their own finishes with its lines and no record, and a second the same day with none and its record; a coach's client's first program workout lists its lines; the past workout's read carries the same lines; another trainee's, and another workspace's, earlier sets never make a line old; the finish still asks the database for its earlier bests once (`WorkoutRecordsReader.EarlierBestTag`). Vitest: `finish-moment.spec.ts` (the plural; no records tile at 0; the rows and words in kg, lb and with no weight); `today-training.own.spec.ts` ("the finish screen"; "finishing and leaving": the note sent before the finish, the question's sentence, a refused note finishes nothing and keeps the box); `today-training.interaction.spec.ts` (a program's finish keeps SESSION COMPLETE and n / m and lists its lines; a coach's client's note is sent at Finish; focus on "Workout done."). Playwright: `workout-progress.e2e.ts` (the records tile reads "1 record"; a first workout's "Your starting line"); the live `records-by-strength.e2e.ts` (the owner's example: the first workout's finish says "Your starting line", the next "1 record"); `live/workout-logging.e2e.ts` where it reads the finish.

### CX05a · Nothing lost on the gym floor, a save that hangs

**Fixes** the coachless review's B4, L43, and L42's words (the offline row names its button; keeping and resending sets stays CX34's). No owner decision is needed: these are the honest words that stand under either answer to Q13. The player is shared: a coach's client gets the limit and the words too; coaches' own screens do not change.

**Today.**

- No request in the web code has a time limit: a save that leaves the phone and is never answered waits as long as the browser does. At 0.4, 3, 10 and 25 seconds the gym tester saw a grey tick and no word (B4).
- A ✓ (`saveSet` in `features/training/today-training.ts`) first asks for an antiforgery token (`core/security/csrf.service.ts`, a GET before every write), then sends the set on the workout's version. While it is out its set sits in `savingSetIds`: the tick is disabled and nothing is said. Saves to one workout wait behind each other (`workoutSaveQueues`), so one that hangs holds the next.
- A change to a workout of one's own (Add an exercise, Add set, Remove set, Remove exercise: `changeOwn`; Discard: `discardOwn`), a start, a swap, the note and Finish (`runWrite`) hold `busy`, which disables every button, through the write and the read after it.
- Finish answers "Save every edited set before completing the workout." both while a ✓ is out and when a set holds numbers not logged (`requestFinish`, `complete`): it blames edits the person never made (L43).
- A refused connection says "Couldn’t save this set: the app couldn’t connect. Your entries are still on this page. Check your connection and retry." (`saveFailure`): "retry" names no button, and the words stay after the signal is back (L42).
- Every write but the note carries the workout's version, so one sent again after it landed answers 409. A ✓ then reads the workout and saves once more on the new version (TRN-017: the same set, harmless), but a change answers "This workout changed on another phone or tab. It’s up to date now, so try again." (`own-workout.models.ts`, `changeRefusalWords`), untrue after its own time-out, and Add set tapped again would add a second set. The note's route takes no version.
- `core/api/api-error.ts`'s `failureKind` reads status 0 as a lost connection. Angular 22's HttpClient has a `timeout` request option (status 0 with a `DOMException` named `TimeoutError`), but the player's specs mock `ApiClient`, which that option never reaches.

**Builds.**

1. An 8-second limit on every request the player waits on: a ✓ (the token and the set together, from the tap), a start, every change, a swap, the note, Finish, the read after a write, the first read and a demo's grant. One named constant (8,000 ms) in the player's lazy files; `ApiClient`, `CsrfService` and the interceptors stay as they are (an RxJS `timeout` or a race on what the player awaits, which fake timers can test).
2. "Saving…": a ✓ still out after 1 second says "Saving…" on its set's own line (heard once, politely); any other write still out after 1 second says it on the page's line. A fast save never shows it.
3. A ✓ that times out: its line and the page's line say "TB Gym didn’t answer in time, so this set may not be saved. Your entries are still on this page. Tap the tick to try again." The tick works again and the numbers stay in their boxes. A ✓ queued behind it on the same workout gives up with it, with the same words.
4. A refused connection names its button: "Couldn’t save this set: the app couldn’t connect. Your entries are still on this page. Tap the tick to try again once you have a signal."
5. Other writes that time out: "TB Gym didn’t answer in time, so this may not have gone through. Check your connection and try again." A start's: "TB Gym didn’t answer in time, so the workout may not have started. Try again." The note's: "TB Gym didn’t answer in time, so your note may not be saved. It’s still in the box."
6. Read before writing again. After a time-out nothing is sent again by itself. The next write to that workout, or the next start, first reads the workout again within the same limit, so it goes out on what TB Gym holds. When that read shows the timed-out write landed (the set logged, a set or exercise added or taken away, the workout started, the note there), the page shows it done, sends nothing for it, and says no "another phone or tab" sentence for the page's own write.
7. Finish, honestly:
   - While a ✓ is out: "A set is still saving. Finish once it has saved."
   - With numbers typed and not logged: "Set 2 of Bench Press has numbers you haven’t logged. Log it with its tick, then finish.", and the player opens on that exercise.
   - A Finish that times out says "TB Gym didn’t answer in time, so your workout may not be finished." and the player reads the workout by its own address (`GET /api/training/me/workouts/{id}`, T9a, open to any client for their own workout). Finished there, the finish screen opens from that read's summary as if the answer had come; still running, Finish workout works again; if that read fails too, the sentence stays.
   - The note sent at Finish (CX04) has the limit too: a time-out finishes nothing, keeps the note in the box, and the next Finish reads first and sends the note only when the workout's newest note of the person's own is not those words.

**Small details.**

- At a time-out the request is dropped (unsubscribing aborts it). The server may still have done it: the words say "may", never "not saved".
- A time-out is told from a refused connection before `failureKind` reads the error.
- Each wait gets its own 8 seconds; a ✓'s count from its tap, the token's request included. A read that times out keeps what is shown, as a failed read does; the first read (the day, and the profile it waits for), with nothing shown, falls back to "Your workout couldn’t be loaded" with Try again.
- The picker's list and the Plates and demo grants follow the same limit with their existing failure words ("The exercises couldn’t be loaded.", "Exercise media could not be opened.").
- "Saving…" sits in the set's own message slot in the muted colour, never over the header (the pill over the header, the coachless review's L34, stays as it is here; CX45a takes it away). New rules go in `today-training-sets.scss`; `today-training.scss` (8.00 kB compiled, the error line) takes nothing. Measure the styles and the first download (478.74 of 520 kB) before and after.
- `moreUnfinished`'s "Save every edited set before opening another page of workouts." keeps its words.
- Nothing is queued, resent by itself or stored on the phone: that is CX34, under Q13.

**Rules and docs.** TRN-017: a request the player waits on gives up after 8 seconds; the typed numbers stay, the words say it may not have landed, and the next write reads the workout first; nothing is resent by itself (CX34). UI plan §5 M2: one bullet for the limit and its words.

**Tests.** Vitest with fake timers in `today-training.interaction.spec.ts` and `today-training.own.spec.ts`: a ✓ never answered ("Saving…" from 1 s, the words at 8 s, the tick usable, the numbers kept, nothing sent again); a second ✓ queued behind it gives up with it; a retry after a time-out that had landed (409, the read, the save on the new version, "Set saved.", no "another phone or tab"); a connection refused at once (the new words); Add set, Add an exercise, Remove set and Discard timing out, then the next tap reading first and adding nothing twice; a start timing out and then shown in progress with no "Carry on" refusal; Finish timing out on a workout the server finished (the finish screen from the workout's read) and on one still running; Finish while a ✓ is out, and with a set typed and not logged (named, and the player on its exercise); CX04's note at Finish timing out (nothing finished, the note kept, read before sending again); the first read timing out (Try again). The pinned words change in "refuses to complete a workout with an unsaved set", "focuses the persistent error summary when finishing is refused", "says a lost connection once, and a server fault without its title, when a set cannot be saved" and the own spec's finishing cases. Playwright mocked, `workout-progress.e2e.ts`: a set's PUT left unanswered ("Saving…", then the words at the limit with the tick usable; Finish's sentence meanwhile). `live/workout-logging.e2e.ts`'s check that Finish no longer says "Save every edited set" keeps its sense. A live pass on a throwaway stack with writes to `/api/training/me/workouts/**` held unanswered (the gym tester's way), at 390 px, at 360 px with 200% text and by keyboard; the stills are the row's own check.

### CX05b · Nothing lost on the gym floor, Back and typed numbers

**Fixes** the coachless review's B5, L44, B24 and L34 for leaving the player (a reload and a sign-out stay CX34's), and L32's × case. Q8 (a) for what is kept. Changes every coaching space in one way: after a page refuses a Back ("Stay"), the history stays whole, on coaches' editors too (the program builder, the exercise library, check-in forms, Settings). The player is shared: a coach's client gets Back and the kept numbers too.

**Today.**

- `app.config.ts` calls `provideRouter` with no `withRouterConfig`, so `canceledNavigationResolution` is Angular's `'replace'`: when a page refuses a Back, the router writes the page's address over the entry Back moved to (Today). The next Back leaves TB Gym for whatever came before it (B5: WhatsApp, for the gym tester).
- The kit's sheets and dialogs (`ui/sheet.ts`, `ui/dialog.ts`) default to `closeOnNavigation: true`: the CDK closes them on the popstate itself, before any guard runs, and the router then leaves the player. Back with the picker, Plates, "Finish workout?", a question or the demo open lands on Today (L44). The guarded sheets (`core/forms/guarded-sheets.ts`: the picker's "Add your own exercise", the finish screen's routine sheet) open with `closeOnNavigation: false` and ask before typed work goes. The player's menus (More for this workout, Choose workout, Swap exercise) are `UiMenu` overlays (`ui/menu.ts`) with no public close; the demo is the player's own overlay (`activeMedia`, `closeMedia()`); the share teaser (`features/share-cards/share-teaser.ts`) keeps no handle on its sheet.
- Numbers typed in a set and not ticked live only in the player (`setDrafts`), and the note box's words in `workoutNotes`: both go when the player goes. So `canLeave()` (`today-training.ts`, through `confirmBeforeLeaving` in `core/forms/leave-guard.ts`) asks "Leave without saving?" ("Sets you changed aren’t logged. If you leave now, the changes are lost.", or the note's sentence) before any route change; `UnsavedWork` (`core/forms/unsaved-work.ts`) asks the same before a sign-out or a space switch; an ended session's way to sign-in passes the same guard (`core/auth/session-expiry.ts`); a reload gets the browser's question (`onBeforeUnload`). Answering "Leave without saving" on ×, then coming back, gives empty boxes (B24, L34; L32's × case).
- R9.3a's coach dock already folds its More sheet on Back with a history entry of its own (`shell/coach-dock.ts`, `SHEET_ENTRY`), and its `NavigationCancel` branch handles a page that refuses.

**Builds.**

1. Back after "Stay": `withRouterConfig({ canceledNavigationResolution: 'computed' })` in `app.config.ts`. After any refused Back the router moves the browser forward again to the page that refused, so the entries before it stay and the next Back goes where it should, inside TB Gym.
2. Back closes what is on top of the player. With a sheet (the picker, Plates, the picker's "Add your own exercise", the finish screen's routine and share sheets, CX01's unit question if it is one), a question (Remove set, Remove exercise, "Is that right?", "Discard this workout?", "Finish workout?"), a menu or the demo open, one Back closes the top one and the player stays at its address. Closing a question is its safe answer, as its × is. A sheet holding typed work asks its own question first, as now ("Discard what you typed?"): "Keep editing" keeps it; "Discard" closes that sheet and the one under it stays.
3. Typed numbers wait while the app is open. When the person goes from the player to another page of TB Gym, the sets they changed and did not log, and the note box's words, are kept in memory by a root service in the player's lazy files (`features/training/`), for that workout, account and space. When the player shows that workout again, still running, they are back in their boxes, unticked, and the player opens on the first exercise holding them (else as T5a lands). Nothing is written to localStorage, sessionStorage or IndexedDB.
4. What is kept goes when its set is logged, when its workout is finished or discarded (here, or as a read shows it elsewhere), and when the space changes, the person signs out (sign-out everywhere included), the session is found to have ended or another account signs in (Q8 (a)), as `ClientDayStore` and `RestClock` forget on `TenantAsyncScope`'s reset. A reload ends it.
5. Leaving asks only when the kept work would go. A route change inside TB Gym (×, Back, a link) keeps the numbers and the note and asks nothing. A sign-out or a space switch with the player on screen, and an ended session (`AuthStore.ended()`, whose route change passes the guard), still ask in today's words, which stay true there; a reload still gets the browser's question.

**Small details.**

- The chat picks how Back closes the top one. Either the player opens its own sheets and questions with the kit's `closeOnNavigation: false`, and its guard, on a Back (`router.currentNavigation()?.trigger === 'popstate'`) with anything open, closes the top one (the CDK `Dialog`'s `openDialogs`, the player's menus, the demo) and answers false, which item 1's computed resolution turns into a stay; or R9.3a's history entry. A link followed from a sheet is an ordinary navigation and is not stopped.
- `UiMenu` gains a public way for its page to know it is open and to close it; nothing changes for a page that does not call it.
- Every modal the player now opens with `closeOnNavigation: false` still closes when the page goes (`closePickerQuietly`, `closeQuestionQuietly`, `platesRef` on destroy); the share teaser closes its sheet when it goes.
- Focus after a Back closed something returns where that thing's × returns it.
- The memory keys by space and session as `ClientDayStore.follow()` does, so nothing typed under one account or space ever shows under another. A kept draft for a set the server shows logged meanwhile stays over it, as a read again within the page keeps it today (TRN-017).
- Off the player, a sign-out, a space switch or a reload drops kept numbers with no question: asking there, and keeping them across a reload or a sign-out, is CX34's (Q13).
- R9.3a's More sheet keeps its own entry and reacts to refused navigations: its specs and the coach editors' leave specs run whole under the computed resolution.
- `app.config.ts` is in the first download: measure it before and after (478.74 of 520 kB).

**Split.** Its chat split it so (2026-12-03): CX05b1 builds items 1 and 2 with the small details on Back (the
computed resolution's consequences: the coach dock's More sheet numbers its entry one past the page's and lets the
router step back after a refusal; the three builders keep their draft address in the router's history state and do not
read the draft again when the router moves forward to it; the page keeps its scroll after a refused Back), TRN-017's
Back sentence, the UI plan's Back bullet, ARCHITECTURE.md's line, `menu.spec.ts`, `leave-guard.spec.ts`, a Back
spec beside the player's (`today-training.back.spec.ts`), the Playwright Back steps and its own live pass. CX05b2
builds items 3 to 5 (the memory service, Q8 (a), asking only when kept work would go), the rest of TRN-017 and of
the UI plan's bullet, the interaction and own specs' leaving cases, the memory's spec, the Playwright "type 60 and
8, ×, open again" steps, `live/workout-logging.e2e.ts`'s leaving step and its own live pass.

**Rules and docs.** TRN-017: leaving the player inside TB Gym keeps sets changed and not logged, and the note's words, in memory while the app is open; a sign-out, a space switch or an ended session asks and then forgets them; a reload asks through the browser; a Back closes what is on top of the player first. UI plan §5 M2: one bullet (Back closes the top sheet, question, menu or demo; typed numbers wait while the app is open). ARCHITECTURE.md, the paragraph on leave guards: one line, the router's computed resolution keeps history whole after a refused Back.

**Tests.** Vitest: `today-training.interaction.spec.ts` "leaving (WEA-1)": "asks before dropping a set changed but not logged" becomes a route change answered true with no question and a new player showing the typed 8 again; a sign-out or a space switch still asks (as "is asked by a workspace switch or a sign-out about a note not sent" does); an ended session still asks; a Back (a navigation whose trigger is popstate) with the picker, Plates, a question, "Finish workout?", each menu and the demo open closes it and answers false; a link followed from a sheet is not stopped. `today-training.own.spec.ts` "finishing and leaving" ("…before leaving one unsaved asks…" changes the same way). A spec for the memory: per space and session; gone on a space switch, a sign-out, another account, a finish, a discard and a logged set; storage untouched. `ui/menu.spec.ts` for its close; `core/forms/leave-guard.spec.ts`. Playwright mocked: `workout-progress.e2e.ts` (from Today into the player, open the picker, Back: closed and still `/training/today`; Back: `/`; type 60 and 8, ×, open the workout again: 60 and 8, unticked; Back with "Finish workout?" open keeps the workout running); `exercises.e2e.ts` (after "Keep editing" and the sheet closed, Back lands on `/training/programs`, inside TB Gym: B5's history); `coach-dock.e2e.ts`, `client-dock.e2e.ts`, `program-builder.e2e.ts`, `checkin-forms.e2e.ts`, `settings.e2e.ts` and `intake.e2e.ts` whole. `live/workout-logging.e2e.ts`'s leaving step changes: × with 77.5 typed asks nothing, and the workout shows 77.5 again. A live pass on a throwaway stack: the phone's Back at 390 px and at 360 px with 200% text, and by keyboard; the stills are the row's own check.

### CX06a · `/train` and its door, the page

**Fixes** the coachless review's B7, L3, L45 (the blank first screen; the preloads are CX06b's), L2 (what `/train` says; programs and prices before an account wait for CX24). Decisions Q3 (2 Dec 2026: the lead names Pro) and default 17 (the Lebanon line); default 5's prices reach `/train` only with CX24's public read. Web only; coaches' pages do not change.

**Today.**

- `/train` is not rendered ahead of time. `app.routes.server.ts` pre-renders `''`, `changelog` and `auth/sign-in` only, so nginx answers `/train` with the shell `index.csr.html` (`src/web/nginx.conf`, the `$tb_gym_document` map). The shell's head is the coaches' (`src/web/src/index.html`): title "TB Gym", description and `og:description` "One coaching space for programs, meal plans, check-ins and messages. … For personal trainers, coaches and gyms.", `og:title` "TB Gym: coach both sides of the week" and the coaches' picture `/images/og-home.jpg`. A shared link to `/train` previews as the coaches' advert (B7, L3). No code writes a description or an `og:` tag for one page; `features/train/train.ts` touches only `robots`.
- Before a word shows, a phone downloads the app (478.74 kB), draws the launch screen, asks who is signed in, fetches the page's file, shows "Checking sign-up…" and reads the status: 4.9 to 5.9 s of blank on the testers' slow line (L45).
- Then (`features/train/train.html`): the house's stored name as an eyebrow ("TB GYM COACHING SPACE" in the demo), "Train with *TB Gym.*", "Train on your own, with no coach. Pick exercises, log your workouts and keep your history.", T4's three lines, T3b's who-can-see sentence, a dark `appButton` "Create your account", "Already have an account? Sign in", "Creating an account is free." and the clock. No picture on a phone; from 1024 px the signed-out frame's coach photo. Closed: "Sign-up is closed right now.", "If a coach invited you, open the link in their email instead.", Sign in and, when a number is set, WhatsApp. Full: "Sign-up is full for this week. It opens again on Monday." (`train.models.ts` `fullSentence`). A failed read shows "This page couldn't load." and adds `noindex`.
- `train.spec.ts` pins the words and their order, the closed page's silence, `noindex` on a failed read, and "nothing about paid plans or prices" (a pattern refusing "plan", "price", "paid", "pay" and "$").

**Builds.**

1. The fourth pre-rendered page. `{ path: 'train', renderMode: RenderMode.Prerender }`, so the build writes `train/index.html`. nginx gives it to a visitor without the sign-in cookie and the shell to anyone signed in, as for the other three: `"visitor /train" /train/index.html;` in the map and `location = /train { try_files $tb_gym_document =404; }`. The same address and document in `src/web/scripts/serve-built.mjs` (`PRERENDERED_PAGES`) and `inline-home-styles.mjs` (`PRERENDERED_DOCUMENTS`, its scripts at low priority as the homepage's, since its pill is a plain link before the app is live). `check-prerender.mjs` reads it, and the private build treats it as sign-in (its server's header says noindex). `/train/sign-up` stays client-rendered.
2. Drawn with no API. The build-time render has no browser and no server, so the page reads nothing while rendering: not the status, the website's settings or the clock. A visitor's page, as built and as the browser first draws it (hydration needs the two to match), is the open page of item 4; once live in the browser it reads the status and settles (item 6). Someone signed in gets the shell and keeps "Checking sign-up…" until the read, as today.
3. Its own head, written by the build-time render only, as `features/home/home-faces.ts` writes its fonts: title "Train with TB Gym, free" (the route's title too); description and `og:description` "Log your workouts and follow TB Gym's programs."; `og:title` "Train with TB Gym, free"; `og:image` `/images/og-train.jpg` with its width, height and an `og:image:alt` saying what it shows; `twitter:card` as today. The render replaces the tags `index.html` gives every page (`Meta.updateTag`, and the route's title), so the document holds one of each; `check-prerender.mjs` fails a duplicate. The picture is new, 1200 × 630: the page's drawn bar on its cream page with "Train with TB Gym, free", made once from the page's own drawing (a Playwright capture of a scratch page in the brand's fonts), kept near `og-home.jpg`'s 80 kB and never over 300 kB. Both pictures stay relative until a production origin exists: the step in `docs/LAUNCH-CHECKLIST.md` names both. No price is ever written into the document.
4. Phase A's first screen (plan 3.1):
   - The frame's header: "TB. TB Gym" and, at its inline end, "Sign in" (an `AuthFrame` input that `/train` alone sets).
   - The drawn bar: an inline SVG, `aria-hidden`, the column's width and at most 120 px high: a bare barbell, the shaft in ink, a sleeve at each end, the collars open, no plates (plates stand for sessions from phase B), in the palette of `styles/_brand.scss`, scaled by its `viewBox`.
   - "Train with TB Gym. *Free.*", "Free." in the serif accent.
   - "Log every workout with last time's numbers in front of you. Free, and it stays free. Programs by TB Gym's coach come with Pro."
   - A lime pill, 56 px high, "Create my free account", to `/train/sign-up` (the homepage's `pill` and `pill-lime`, moved to `styles/_brand.scss` to be shared).
   - "No card. No app store. It opens in your browser."
   - "Already training with us? **Sign in**"
5. Below it, in order: an h2 "Who sees what" over T3b's sentence (`TB_GYM_COACH_SEES`, word for word: the lawyer's to change); "TB Gym's own plans are for people who live in Lebanon."; "Coach other people? TB Gym is built for coaches too. **See TB Gym for coaches** →", to `/`; then, once the status is read, the clock line and its line for a device abroad, last.
6. The states, once the status is read in the browser:
   - Open: as drawn.
   - Full: the pill's place reads "This week's places are taken. We open more on {Monday}." (`fullSentence` rewritten, so the form's full state says it too; with no day, "This week's places are taken."), then the website's WhatsApp link when a number is set.
   - Closed: the pill's place reads "Sign-up opens soon.", then "If a coach invited you, open the link in their email instead." and the WhatsApp link when set. The words above stay; the page adds `noindex` as today. The form's closed state (`/train/sign-up`, which the pill opens before the app is live) says "Sign-up opens soon." too, in place of "Sign-up is closed right now."
   - A failed read: the page stays as drawn and adds no tag. A crawler that may not fetch `/api/` (robots.txt) still finds an indexable page, and the form reads the status again.
   - Signed in, inside the app's shell: the same words with today's states ("Sign up with this account"; "You're already training with TB Gym." and "Open Today"; the waiting lines), without the header's Sign in, "No card…", "Already training with us?" or the coaches' line.
   - The eyebrow with the house's stored name, T4's three lines and "Creating an account is free." go: the lead says it all.

**Small details.**

- Hydration: nothing in the render touches `window`, browser storage or the API, and Domino, the build's DOM, has no `dataset` (`ARCHITECTURE.md`'s pre-render paragraph). App's house-brand effect (`HOUSE_BRAND`) runs in the render too.
- The pill is a link, so it works before the app is live: a tap loads `/train/sign-up` from the shell, which reads the status itself.
- "Pro" comes from the one source of tier names (`core/i18n/house-tier-names.ts`), never typed here.
- The page stays light on a dark phone, and the browser's bar with it (audit UIQ-9, `core/theme/browser-bar.ts`). A dark signed-out frame would reach the coaches' sign-in and registration too: not built, listed under Waiting for the owner (B26's dark part).
- The pill keeps 3:1 against the cream page, with an edge if lime alone does not. From 1024 px the frame's photo panel stays as it is.
- At 320 px, and at 360 px with 200% text, the bar scales and nothing scrolls sideways. Tab goes TB Gym, Sign in, the pill, Sign in.
- The page counts no visit and starts no analytics (CX23 counts it). Where Sign in lands does not change here (CX08 sends it to Today).
- `/train` stays a lazy route. The first download is measured before and after (478.74 of 520 kB), and `train.scss` stays under 8 kB.
- Left out, each needing what phase A lacks: the tiers as plates and the program names below the first screen (round 2, CX11's starter, CX24's public read), prices (CX24), WhatsApp while open (Q2, CX30), and a sitemap, whose addresses must be absolute (`docs/LAUNCH-CHECKLIST.md` gains the line).

**Rules and docs.** CLI-024 (`/train` is pre-rendered; its words are its own and name no house; closed reads "Sign-up opens soon."; the full sentence). ADR 0041, one line under Consequences: the public read still tells a stranger nothing while closed. `ARCHITECTURE.md`'s pre-render paragraph (four pages). The comments in `app.routes.server.ts`, `app.routes.ts` ("never rendered ahead of time") and `core/auth/auth.store.ts`. The UI plan's N9a2 note. `docs/LAUNCH-CHECKLIST.md`.

**Tests.** Vitest: `train.spec.ts` (its pins change on purpose: a visitor's open page at once, its words and order; full and closed keep the words and change the pill's place; a failed read keeps the page and adds no tag; nothing is read on the server platform; the price pin narrows to prices and currencies, since the page now says "plans" and "Pro"), `train.models.spec.ts` (`fullSentence`), `train-sign-up.spec.ts` (the closed words), `auth-frame.spec.ts`. Node: `check-prerender.test.mjs` (`train/index.html` holds its h1, its own preview tags once each and the rendered mark, no price or currency and no homepage face; the shell holds none of its words), `inline-home-styles.test.mjs`, `private-preview.test.mjs`. Architecture: `WebsiteBoundaryTests.NginxGivesThePrerenderedPagesToVisitorsOnlyAndAMissingFileA404` gains `/train`. Playwright: `e2e/built/home-prerender.e2e.ts` (a visitor gets finished HTML with its own tags; someone signed in gets the shell; it hydrates in place with no launch screen and no console error, then settles to full and to closed), `e2e/train.e2e.ts` at 390 px, 320 px, 360 px with 200% text and on a dark phone, `e2e/home.e2e.ts` where it follows the homepage's link to `/train` (its pinned h1 changes), `e2e/live/train-sign-up.e2e.ts` from the new pill. No server route changes, so no new authorization case. Stills for the row's own check only: 390 px, 360 px at 200% text, dark.

### CX06b · `/train` and its door, the homepage

**Fixes** the coachless review's L1, L36 (the manifest's words), L45 and B29 (what every document preloads). Decision Q5 (a) (2 Dec 2026), which replaces D7's homepage line; sign-in keeps D7's note. Changes the coaches' homepage, the shell every page starts from, and the manifest every installed app shares, coaches' included.

**Today.**

- The homepage's one way in for a person with no coach is the foot's last link, "No coach? Train with TB Gym" (`features/home/home-finale.html`), 19,347 px down a 19,427 px phone page. It is drawn only once the app is live and the status read says sign-up is not closed (`features/home/home.ts`, `features/train/train-open.ts`), so the built HTML holds no link to `/train`. The phone Menu (`home-header.html`) holds The week, What's inside, For gyms, Sign in and Start your coaching space; from 1100 px the links sit in the header and no Menu is drawn. The facts strip says "Clients join by invitation from their coach." (`home-content.ts` `PRODUCT_FACTS`, drawn by `home-who.html`).
- The manifest (`src/web/public/manifest.webmanifest`) says "Your training, meals, check-ins, progress and messages from your coach, in one place.": untrue for a coach and for a trainee on Free. `me.e2e.ts` pins its other fields.
- `src/web/src/index.html` asks for the hero's two AVIF pictures (from 1100 px) and the regular Plex face with every document, the shell included. At laptop width `/train`, sign-in and every signed-in page fetch about 53 kB of pictures they never show, and Chrome warns that the pictures and the face were "preloaded using link preload but not used" (B29). Reading the code did not find why the face counts as unused: `styles.scss` declares it at the same address, the built shell's preload carries `crossorigin`, and the launch screen's hidden "Loading TB Gym…" is drawn in it.

**Builds.**

1. The door (Q5), drawn for a visitor in the HTML the build writes, whatever sign-up's state: `/train` (CX06a) says itself when sign-up is closed, so the links never arrive late, never move the hero, and a crawler can follow them.
   - Under the hero's two actions: "Training on your own? *Start free* →". "Start free" is the link to `/train`, in the serif accent, lime on the dark hero; the arrow is the hero's `quiet__mark`. A line of text, not a second pill (one lime button per view).
   - The phone Menu's last item, after Start your coaching space: "Train on your own, free", to `/train`.
   - The facts line becomes "Have a coach? They send you the invitation. No coach? Train with TB Gym, free.", with "Train with TB Gym, free" the link.
   - Someone signed in on `/about` (notes plan N2): no hero line and no Menu item; the facts line reads "Have a coach? They send you the invitation." alone.
   - The foot's "No coach? Train with TB Gym" goes (Q5 moves it), and so does the homepage's status read. Sign-in's note stays as T4 built it.
   - No program, price or Max on the homepage.
2. The manifest's description, true for everyone who installs: "Plan, log and follow training week by week: for coaches, the people they coach, and anyone training with TB Gym." `start_url` stays `/auth/sign-in` (CX08 decides where the installed app opens).
3. The hero's pictures leave `index.html`. The homepage's build-time render writes their preloads into its own document only, beside `preloadHomeFaces`, and only the pictures its hero draws (the private build's stand-in hero draws no coach's window). `check-prerender.mjs` fails a shell, sign-in, What changed or `/train` that asks for them.
4. The face's warning (B29). Reproduce it in Chrome at 390 and 1440 px on `/train`, sign-in, the homepage and Today, and remove its cause. If no page can use the face in time, its preload moves from `index.html` into the four pre-rendered documents only, written by their render, and `check-prerender.mjs` fails a shell that asks for it. The report says which, and why.

**Small details.**

- The door shows whatever sign-up's state, where T4 drew its link only once the status read said open or full (D7's "nothing shows before the owner opens sign-up"). Listed under Waiting for the owner: the other way is T4's, drawn late, moving the hero and invisible to a crawler. Recommendation: keep.
- From 1100 px there is no Menu; the hero line is the laptop's door.
- The hero line is checked at 390 px, at 360 px with 200% text, and on a laptop: the copy still fills a phone's first screen, and Lighthouse on a phone shows no new layout shift.
- The clients' strip, "Here as a client? Your coach sends the invitation. Already joined? Sign in.", stays: it speaks to a coach's client.
- `/about` keeps its noindex and counts nothing.

**Rules and docs.** Section 3: D7's row notes that Q5 replaced its homepage half. CLI-024's sentence on the homepage's link. The UI plan's N9a2 note on the homepage's facts line. `ARCHITECTURE.md`'s A13a paragraph (the hero's pictures written by the homepage's render, and the face as item 4 left it).

**Tests.** Vitest: `home-hero.spec.ts`, `home-header.spec.ts` (the Menu's last item; none signed in), `home-who.spec.ts` (the facts line and its link; signed in, the first half alone), `home-finale.spec.ts` (no foot link), `home.spec.ts` (no status read), `home-faces.spec.ts` or a spec beside the new preload (written by the server render, nothing in the browser, nothing for a picture not drawn). Node: `check-prerender.test.mjs` (the homepage's HTML holds three links to `/train`; only the homepage asks for the hero's pictures). Playwright: `e2e/home.e2e.ts` (its two pinned `/train` cases change: three links whatever the status read says), `e2e/built/home-prerender.e2e.ts` (the door in the finished HTML; the case "the way to TB Gym's own sign-up arrives once the app is live" keeps sign-in alone; no preload warning in the console), `e2e/me.e2e.ts` (the manifest's description). Lighthouse on a phone, before and after. No server change. Stills for the row's own check only: 390 px, 360 px at 200% text, dark.

### CX07a · The form and email steps fixed, the form

**Fixes** the coachless review's B8, B14, B25 (two of its parts: "rami@gmail" and "09052004" in Day), B26 (Arabic initials), L4, L41 (Arabic initials and names). Decisions D19 (the coaches' registration takes the same email rule) and default 17 (the Lebanon line). The date boxes are the kit's, so the coach's Invite a client sheet and My profile type a date the new way too; the email rule reaches the coaches' registration; the trap box changes in the homepage's Talk to us too; initials change on every avatar, coaches' lists of clients included.

**Today.**

- The date boxes (`ui/date-input.ts`) keep ASCII digits alone (`digits()` drops `\D`). Arabic-Indic digits from an Arabic keyboard count as nothing, yet stay on screen, because the box's signal did not change: "١٤ ٣ ١٩٩٦" shows and the form says "Enter your date of birth." (B8). Letters stay on screen the same way. The boxes never move on and hold two or four characters (`maxlength`), so "09052004" typed straight through leaves "09" in Day, and a year typed first becomes "19". One sentence, "Enter the day, month and year.", covers every half-typed date (`features/train/train.models.ts` `birthDateReasons`). `ui/time-input.ts` already reads Arabic-Indic, Persian and full-width digits, in a private `asciiDigits`.
- The email field takes what Angular's `Validators.email` takes, and the server what `MailAddress.TryCreate` reads (`Application/TraineeSignUpService.cs` `Validate`): "rami@gmail", with no dot after the @, passes both, and the person waits for a link that cannot arrive. The coach's registration is the same (`features/auth/register-coach.ts`; `Application/WorkspaceApplicationService.cs` `ValidateRegistration`).
- The trap box for robots (`features/train/train-sign-up.html`) is a text box named `website`, labelled "Website". A browser or password manager that fills it makes the server keep nothing and answer as if the sign-up worked (`TraineeSignUpService.RegisterAsync`'s honeypot branch), so a real person reads "We sent a message to …" and no account exists (B14). Talk to us has the same box (`features/home/home-talk.html`). `train-sign-up.spec.ts` pins the name `website` on purpose.
- The form never says a link comes next; its button reads "Create account".
- The name boxes have no `dir="auto"` (the profile's have, `features/intake/intake-fields.ts`), so an Arabic name sits at the left of its box. On Me the name's `dir="auto"` (`features/account/client-account.html`) puts an Arabic name at the card's far right, away from the email. `initialsOf` (`shell/initials.ts`) sets two Arabic letters side by side, and they join into one shape, "نخ".

**Builds.**

1. Digits. The digit part of the time input's `asciiDigits` becomes a kit helper in a file of its own under `ui/`, which both inputs import (CX45b's phone boxes will too): Arabic-Indic, Persian and full-width digits read as 0 to 9, and nothing else changes. The time input keeps its turn of ٫ ، ： into a colon in its own file. The date boxes keep those and drop anything else at once, so a box shows exactly what it keeps: "١٤" becomes "14", "Ma" disappears.
2. The boxes move on. A box moves on once it holds all it can: Day at its second digit, or at a first digit of 4 to 9; Month at its second digit, or at a first digit of 2 to 9. A space, "/", "." or "-" typed in Day or Month moves on and keeps a single digit as typed (in an empty box it does nothing). A digit that cannot follow the one in the box (Day 3 then 5, Month 1 then 3) goes on into the next box, as a digit typed into a full box does. So "14 3 1996", "1431996", "09052004" and the help's own "27 3 1990", typed straight through on a phone's number pad or an Arabic keyboard, land as typed. Deleting, Tab and Shift+Tab never move by themselves. A whole date pasted into one box spreads across the three, day first: "14 3 1996", "14/03/1996", "14.3.1996", and eight digits, "14031996". Autofill's `bday-day`, `bday-month` and `bday-year` still fill each box.
3. Which part is missing. `DateInput` also says which boxes are empty and whether the year is short, in an output beside `status`; `status` keeps its four values, so the intake and the invite sheet read it as before. The trainee's form says "Enter the day.", "Enter the month.", "Enter the year.", "Enter the day and month.", "Enter the day and year." or "Enter the month and year."; for a year of one to three digits, "Use four digits for the year, for example 1990."; the other sentences stay.
4. One email rule for a new address. `EmailAddressRule` v1 in the Identity module, beside `PasswordRule`: an address `MailAddress` reads as exactly itself (no display name), at most 320 characters, whose domain holds a dot with at least two characters after the last one. The trainee's form and the coach's registration check it where they check the email now, and answer as now: 400 on `email`, "A valid email address is required.", nothing stored, alike for every address. On screen, a helper beside `emailReasons` (`features/auth/auth-reasons.ts`) for those two forms: "Enter an email address in the format name@example.com." Sign-in, password recovery and the confirmation-link page keep `emailReasons`: an address that exists is taken as it is.
5. A trap box no filler knows, on the trainee's form and Talk to us: a name, an id and a label that no browser or password manager maps (none of "website", "url", "name", "email", "phone", "company", "organization" or "address"), `autocomplete="off"`, and the common managers' ignore marks (`data-1p-ignore`, `data-lpignore="true"`, `data-bwignore`, `data-form-type="other"`). It stays off screen, out of the Tab order and hidden from screen readers. The request's `website` field and the server's answer do not change.
6. Names in Arabic. The form's first and last name boxes get `dir="auto"`, as the profile's have. Me's card shows the name in a `<bdi>` instead of `dir="auto"`, so an Arabic name keeps its reading order at the card's start, beside the email. `initialsOf` puts a zero-width non-joiner (U+200C) between two initials from a joining script (Arabic letters), so "نور خليل" shows ن and خ as two letters, not the joined "نخ"; Latin initials are unchanged.
7. What comes next. The visitor's button reads "Email me the link" ("Signing you up…" while sending). Under it: "Next: open the link and choose a password. Nothing to pay." Under the date: "TB Gym's own plans are for people who live in Lebanon." (default 17). The signed-in form keeps "Sign up".

**Small details.**

- GOV.UK's date pattern advises against moving between boxes by itself, as it can fight the keyboard. Here only a typed digit or separator that completes a box moves the focus; deleting and Tab never do. Plan 3.2 asks for it, and an iPhone's number pad has no Next key and no separator.
- A spread date shows each box's own message; nothing is sent until it is a real day.
- The trap box's old name was chosen to tempt robots that fill only fields they know. The three-second stamp and the hourly limit still stand, and nothing lets a person in before the mailbox is proven, so a robot that slips through costs one unconfirmed account the sweep removes after two days.
- The Invite a client sheet and a client profile's email keep `MailAddress`'s reading: listed under Waiting for the owner.
- The first download is measured before and after.

**Rules and docs.** CLI-024 and CLI-029 (one rule for a new address). The UI plan's kit note on `DateInput` (any script's digits, moving on, a spread date, the part named).

**Tests.** Domain: the rule's own table, in a class beside `T2a2PasswordRuleDomainTests`: "rami@gmail" and "rami@gmail." refused; "rami@gmail.com", "rami@sub.example.lb" and a punycode domain accepted; a display name and 321 characters refused. Integration: `N9a1TraineeSignUpTests` and `A11aSignUpTests`: a dotless address answers 400 on `email` with nothing stored and no mail row; a filled trap box still answers as a sign-up that worked and keeps nothing. Vitest: `date-input.spec.ts` (each script's digits kept as 0 to 9 and shown so; letters dropped; moving on at two digits, at a first digit that cannot start a longer day or month, and at a separator; a digit that cannot follow going on into the next box; "27 3 1990" and "1431996" typed straight through; deleting stays; a pasted date spread; the parts named), `train.models.spec.ts` (`birthDateReasons`), `train-sign-up.spec.ts` (the trap box; the dotless refusal; `dir="auto"`; the button and its two lines), `register-coach.spec.ts`, `home-talk.spec.ts`, a spec for `shell/initials.ts`, `client-account.spec.ts`, `invite-client.spec.ts`, and every other spec that types into a `DateInput`. Playwright: `e2e/train.e2e.ts` (an Arabic name and an Arabic-Indic date typed straight through, at 390 px and at 360 px with 200%, by keyboard), `e2e/live/train-sign-up.e2e.ts` (the new button), `e2e/auth.e2e.ts` (the coach's form), `e2e/me.e2e.ts` (an Arabic name's card); the specs that type a date run whole: `e2e/intake.e2e.ts`, `e2e/invitations.e2e.ts`, `e2e/legal.e2e.ts` and `e2e/live/invite-and-onboard.e2e.ts`. Stills for the row's own check only: 390 px, 360 px at 200% text, dark.

### CX07b · The form and email steps fixed, the email steps

**Fixes** the coachless review's B13, B25 ("password1234" empties both boxes), L5 (all but the email's own words: NOT-034 keeps it nameless, and CX25's new mail key words it). Decision default 13 ("Confirm password" goes). The resend's clock, the used link, the password pages, sign-in's line and password recovery are shared: the coaches' registration, an invitation, sign-in, the confirm page and the reset page change too.

**Today.**

- "Check your email" (`features/train/train-sign-up.html`): an h2 under "Create your account.", "We sent a message to {email}.", "No email after a few minutes? You may already have an account: sign in, or send the link again.", "Send the link again" and "Return to sign in" (`returnUrl=/train/sign-up`). A mistyped address cannot be fixed; nothing mentions spam or the one day; the answer is page state, so a reload shows the empty form. "Return to sign in" leads a newcomer to a sign-in that cannot work yet: the account has no password, and five tries lock it.
- The resend (`features/auth/confirmation-link-sender.ts`) rests 60 seconds. The server sends one link every two minutes, the form's own included, and five a day (`Application/ConfirmationLinkService.cs`), so a tap inside the first two minutes answers "If that account is still waiting to be confirmed, a new link is on its way. It works for one day." and nothing is sent.
- A used link (`features/auth/confirm-email.html`, state `spent`): the server's red "This confirmation link has expired or was already used.", an outlined "Send a new link", then a small "Return to sign in". For a finished account the green answer promises a link that never comes (B13), and signing in, the right move, is the smallest thing there.
- The password page names no account: the check answers `passwordNeeded` and `documents` alone (`EmailConfirmationCheck` in `Modules/Identity/AccountActionMailContracts.cs`; `ConfirmEmailCheckResponse` in `Modules/Identity/IdentityEndpoints.cs`), so a password manager saves the new password with no email. "Confirm password" is a second box the server never sees, there, on the reset page and on an invitation's new account. A password the server refuses (too common, holding the email's name, too long) empties both boxes (`confirm-email.ts` `refused()`; `reset-password.ts` the same).
- Sign-in answers someone who has not opened the link "Email or password is incorrect.": no password exists yet (T2a1, so nobody learns an account waits). Its "Send the link again" shows only after a 403 such an account never earns.
- Password recovery shows the server's "If the account is eligible, password reset instructions have been queued." (`IdentityEndpoints.cs` `ForgotPasswordAsync`), though for an unconfirmed account it sends the confirmation link.

**Builds.**

1. "Check your email", on the trainee's form.
   - The h1 becomes "Check your *email.*" and takes the focus; the h2 goes.
   - "We sent a link to {email}. It works once, for one day."
   - "Not there after a minute? Look in Spam or Promotions."
   - "Wrong address? **Fix it**": back to the form with everything typed kept and the trap box emptied, ready to send again.
   - **Send it again**: the resend, resting from the answer (item 2).
   - "Return to sign in" goes. "Open development confirmation" (the capture adapter's) and the email-off answer stay.
   - The answer outlives a reload without keeping the address: the page adds `?sent=1` to its address, replacing the history entry. Opened with it and nothing in memory, it reads "We sent you a link. It works once, for one day.", the spam line, "Wrong address? **Fix it**" (an empty form) and "Not there? **Send it again**", to `/auth/confirmation-link`. Nothing is kept in the browser.
2. The resend's clock. The button rests two minutes, the server's spacing (CLI-025), and shows the time left on itself: "Send it again in 1:42". A page that has just sent the first link (the trainee's and the coach's "Check your email") starts it resting at once. The answer line's words stay. Every page that holds it gets the clock: sign-in, `/auth/confirmation-link`, an invitation for an unconfirmed account, the used link.
3. A used link:
   - "This link was already used, or it's more than a day old.", as a notice, not an error.
   - "Already chose your password?" and a filled **Sign in**, first.
   - "Never finished signing up?" and the outlined **Send a new link**, second (by the link's account as today, or the email page for a link with no account in it).
   - The small "Return to sign in" goes.
4. The password page.
   - The check names the account: `EmailConfirmationCheck` and `ConfirmEmailCheckResponse` gain `email`, the account's address, for a link that checks out. A wrong, spent or unknown link answers 400 as today, naming nobody. `npm run api:generate`.
   - "Choose a password for {email}. You'll use it to sign in."; a link that asks no password reads "Confirm the email {email}." over "Confirm my email".
   - A hidden field holds the address with `autocomplete="username"`, so a password manager saves the pair.
   - "Confirm password" goes (default 13): one box with its eye. A password the server refuses stays in the box, its words under it until it changes.
   - The reset page and an invitation's new account the same: one box, and a refused password kept.
5. Sign-in: under "Email or password is incorrect.", for every 401, "Just signed up? Open the link we emailed you to choose your password." with **Send it again**, to `/auth/confirmation-link`. Not under a lock or a failed connection.
6. Password recovery words its own answer, the same for every address: "If there's a TB Gym account for {email}, a link is on its way: to choose a new password, or to finish signing up if you haven't yet. It works for one day." and the spam line. The server's sentence stays in the API; the email-off answer is unchanged.

**Small details.**

- "It works once, for one day" holds for every link these pages send: confirmation and reset links share `ActionLinkLifespan`.
- "We sent a link" is true for every address the form answers alike: a new one gets its link, a waiting one has one that still works, a confirmed one gets the notice, which says to sign in.
- A sixth link in a day is not sent while the screen still says one is on its way: no page can know it (CLI-025's one answer).
- The clock is not read aloud each second; a screen reader hears the button's name and that it is unavailable.
- Only someone holding a working link from that mailbox sees the address; nobody else learns more.
- `?sent=1` holds no address and no token. A mistyped address's account waits unconfirmed and is removed after two days (CLI-025), as any other.
- Where sign-in lands, "Keep me signed in on this phone" on the password page (Q8), and checking a reset link before the password is typed are CX08's, which builds on this page.
- The first download is measured before and after.

**Rules and docs.** CLI-024 (the answer's words), CLI-025 (the resend rests two minutes on screen too), CLI-029 (the coach's link names the address).

**Tests.** Integration: `N9a1TraineeSignUpTests` and `A11aSignUpTests`: the check answers the account's address for a trainee's link and a coach's; a wrong code, a spent link and an unknown id answer 400 alike, with no address and nothing spent. Vitest: `train-sign-up.spec.ts` (the answer's words and focus; Fix it keeps what was typed and empties the trap box; `?sent=1` after a reload; no Return to sign in), `confirmation-link-resend.spec.ts` (two minutes, the clock, resting from the start), `register-coach.spec.ts`, `accept-invitation.spec.ts`, `confirm-email.spec.ts` (the used link's order and words; the address named; the hidden username; one box; a refused password kept), `reset-password.spec.ts`, `sign-in.spec.ts` (the line under a 401 only), `forgot-password.spec.ts`. Playwright: `e2e/train.e2e.ts`, `e2e/auth.e2e.ts` (a used link signed out; the coach's "Check your email"), `e2e/invitations.e2e.ts`, `e2e/live/train-sign-up.e2e.ts` (sign up, Fix it, open the link, one box, Today), `e2e/live/register-and-confirm.e2e.ts`. No new route; the check stays anonymous and rate-limited. Stills for the row's own check only: 390 px, 360 px at 200% text, dark.

### CX08a · Staying signed in; the way back, the server

**Fixes** the coachless review's B11 and L37 (the server's half), and B25's last part: a reset link found out only after the new password is typed twice. Decision Q8 (a), the owner's answer of 2 December 2026: "Keep me signed in on this phone", shown ticked on the password page, lasts 30 days. Both routes are shared with coaches: a coach's registration keeps its browser session (item 2), and a coach's reset link is read early too (item 3).

**Today.**

- Confirming a link that chose a password signs the person in with `isPersistent: false` (`ConfirmEmailAsync` in `Modules/Identity/IdentityEndpoints.cs`). A trainee's first sign-in is therefore the 8-hour browser session, and closing the browser ends it. That is B11: "Join by the emailed link, close the browser, open `/`: the coaches' homepage." `ConfirmEmailRequest` carries no choice.
- `POST /api/auth/confirm-email/check` answers `passwordNeeded` and `documents` only, though `EmailConfirmationService.CheckAsync` (`Application/TraineeSignUpService.cs`) already knows whether the link completes a sign-up into the house (`CompletesSignUp`).
- The two lengths are set once, in `TB.Gym.Infrastructure/DependencyInjection.cs`: `ExpireTimeSpan` is 8 hours, and `OnSigningIn` dates a persistent ticket 30 days from its issue. Sign-in's `rememberMe` already makes the 30-day cookie. `A2SessionTests` pins both lengths, their sliding, and Sign out everywhere and a password change ending a 30-day sign-in at once.
- Sign out everywhere is built, though the plan thought it was not: `POST /api/auth/sessions/revoke-all`, which a trainee reaches from Me › Password and security.
- Only `POST /api/auth/reset-password` reads a reset link, so the page learns that a link is spent after the new password is typed twice (`features/auth/reset-password.ts`).

**Builds.**

1. The password page's choice (Q8). `ConfirmEmailRequest` gains `keepSignedIn` (bool, default false). A confirmation that chose a password signs in with `isPersistent: keepSignedIn`. The 30 days come from `OnSigningIn`, as for sign-in, so there is no new constant. A blocked account is confirmed and signed in nowhere, as now.
2. The link says it is a trainee's. `EmailConfirmationCheck` and `ConfirmEmailCheckResponse` gain `traineeSignUp`: true when confirming the link completes a sign-up into the house (`CompletesSignUp`), false for a coach's registration and any other link. It is answered after the link is judged, like the rest, so a caller without the real link learns nothing (SEC-9). CX08b offers the box only when it is true, so a coach's registration still signs in for the browser session.
3. A reset link read without being spent. `POST /api/auth/reset-password/check { userId, code }` answers 204 when the code would reset that account's password now (`VerifyUserTokenAsync` with the reset purpose, which writes nothing and moves no stamp). Otherwise it answers 400 `invalid_or_expired_token` with the reset's own sentence, "This reset link has expired or was already used. Ask for a new one.", alike for a spent link, a made-up code, an unknown account id and an empty one. It is anonymous, checks the antiforgery token and sits under `PublicAuthentication`'s limit, as the reset does.

**Small details.**

- `keepSignedIn` on a confirmation that makes no session (no password chosen there, or a blocked account) changes nothing.
- The flag is the person's own choice, as sign-in's box is, so the server takes it from whoever confirms. Only the screen decides where it is offered.
- `CompletesSignUp` is already worked out in `CheckAsync`, so the check adds no query. `DemoWorkspaceGenerator` uses the same service and must keep working.
- The check, like the reset, puts neither the code nor the account id in a log line.
- No migration. CX08b regenerates the web client.

**Rules and docs.** CLI-019: the password page of a trainee's sign-up offers "Keep me signed in on this phone", ticked; confirming with it ticked signs in for 30 days, and unticked, or from a coach's registration, for the browser session; a reset link is read without being spent before a new password is asked. CLI-024: "the person is then signed in" gains "for 30 days unless they untick the box (CLI-019)". ARCHITECTURE.md §6, the cookie bullet: a trainee's confirmation makes the 30-day cookie too. ADR 0002 gains a "Since CX08" line (Q8); ADR 0041 one line.

**Tests.** `T2aSignUpDoorTests`: the check answers `traineeSignUp` true for a sign-up's link; a confirmation with `keepSignedIn` answers a sign-in cookie dated about 30 days out, and one without it a cookie with no date; a blocked account's confirmation sets no cookie either way. `T2cCoachSignUpTests`: a coach's link answers `traineeSignUp` false, and its confirmation without the flag stays a browser session. `A2SessionTests`: a 30-day sign-in made by a confirmation slides with use, ends after 30 days unused, and ends at once on Sign out everywhere and on a reset. `T2a2PasswordTests`: the check answers 204 for a fresh link, which then still resets, so nothing was spent; 400 alike for a spent link, a made-up code, an unknown id and an empty one; a missing antiforgery token 400 `antiforgery_token_invalid`; past the limit 429, as the reset answers. `A2SessionTests`' cookie helpers (`AuthCookie`, `AssertExpiresAbout`) move to a shared file if the sign-up tests need them.

### CX08b · Staying signed in; the way back, on screen

**Fixes** the coachless review's B11 and L37 (the screens), and B25's reset link. Decision Q8 (a): "Keep me signed in on this phone", shown ticked, with "Not your phone? Untick this.", and the phone-storage rule. Sign-in and the reset page are shared: sign-in's lock sentence (item 7) and waiting button (item 9), and the reset page's early check (item 8), change for coaches too. The password page's box, the mark, the bar, sign-in's box starting ticked and the landing on Today are a trainee's alone.

**Today.**

- The password page (`features/auth/confirm-email.html`) has two password boxes, the documents and one button: nothing offers to stay signed in. Once confirmed it reads the session and opens Today.
- Sign-in's "Keep me signed in" starts unticked (`rememberMe: [false]` in `features/auth/sign-in.ts`).
- Signed out, `/` is the coaches' homepage. nginx serves it pre-rendered to a request without the sign-in cookie, and `AuthStore` then asks the API nothing (`PRERENDERED_FOR_VISITORS_ONLY`, `core/auth/auth.store.ts`). Nothing on it says the person has been here, and on a phone its Sign in sits inside Menu (`features/home/home-header.html`).
- `/train`'s Sign in links carry `returnUrl: '/train'`, and `/train/sign-up`'s carry `'/train/sign-up'`, "Return to sign in" on Check your email among them until CX07b removes it (`features/train/train.html`, `train-sign-up.html`). `SignIn.submit()` goes back there, so a trainee lands on "You're already training with TB Gym.", one tap short of Today. The installed app starts at sign-in (`src/web/public/manifest.webmanifest`), and `signedOutGuard` sends a signed-in person to Today, so a kept sign-in already opens Today there.
- What the app keeps in the browser:
  - first run's "Not now", as `tb.first-run.not-now:<user id>` (`features/dashboard/today-first-run.ts`), never wiped;
  - the chosen workspace, `tb-gym.active-tenant` (`core/tenancy/tenant.store.ts`), kept across a sign-out and an ended session on purpose (T1b; CLI-019 brings a person back to the workspace they were in), and forgotten when another account signs in or the account closes;
  - display settings that hold nothing about a person: the launch frame (`shell/launch-shell.ts`, already forgotten at sign-out), the coach dock's fold, the install banner's month of rest (`core/pwa/install-prompt.ts`), the builders' rail, tips and folds (`features/training/builder-preferences.ts`) and the motion switch.
- Sign out (Me), Sign out everywhere (Me › Password and security, `features/account/account-security.ts`), closing the account (`close-account.ts`) and an ended session (`AuthStore.expire`) all leave first run's "Not now" in place.
- Four wrong passwords read "Email or password is incorrect." The fifth locks the account for 15 minutes, with nothing said before (`signInFailure` in `sign-in.ts`).
- Sign-in's button is disabled until the app is live (`[disabled]="!live()"`): 4.7 s on the gym tester's weak line, with nothing said.
- The reset page shows its form for any link (`features/auth/reset-password.*`).

**Builds.**

1. The box on the password page (Q8). Run `npm run api:generate` first. When the check says `traineeSignUp`, under the password: a checkbox "Keep me signed in on this phone", ticked, and under it "Not your phone? Untick this." The confirmation sends `keepSignedIn` as the box stands. A coach's registration shows no box and sends false.
2. What stays on this phone. One small root helper, `core/auth/kept-on-this-phone.ts`, is the only way a page keeps something about a person:
   - It keeps it under the account's id (`tb.me:<account id>:<name>`): in `localStorage` while this browser holds the mark (item 3), else in `sessionStorage`, so an unticked sign-in keeps nothing past the browser (the plan's 3.10).
   - Everything it holds, and the mark, is wiped at sign-out (`AuthStore.logout`), at Sign out everywhere (before the page reads the session again), when the account closes, and when a session is found ended: `AuthStore.expire`, and a session check that the API answers with nobody while this browser holds the mark or a `tb.me:` key. When another account signs in, the other account's keys go.
   - First run's "Not now" moves into it, and the old `tb.first-run.not-now:*` keys are removed once.
   - The chosen workspace and the display settings above stay as they are: they hold nothing about the person (the lead's call, for the owner in section 3).
3. The mark. One key, `tb.kept-signed-in`, holding "1": no name, id or email. It is set after a sign-in kept on this phone by someone who trains with TB Gym: the password page with its box ticked, or sign-in with its box ticked by an account holding a Client membership of the house (`isHouse`). Any other sign-in removes it, and it goes with item 2's wipes.
4. The way back. At `/`, with nobody signed in and the mark there, once the app is live: a bar "Welcome back." with the link "Open Today →", which opens sign-in, and a close button "Hide", which removes the mark. "Open Today" stands until Today is the week: CX14 changes it to the plan's "Open my week".
   - It floats over the foot of the screen, so nothing on the pre-rendered page moves when it arrives. The page gains its height at the end, so the last links never sit under it.
   - It comes first in the page's order, after the skip link. It is never drawn at `/about`, for someone signed in, or in the build-time render.
5. Sign-in remembers this phone. Its box starts ticked when the mark is there, with "Not your phone? Untick this." under it; otherwise it starts unticked, as now.
6. Landing on Today. After a sign-in whose `returnUrl` is `/train` or an address under it, an account with a Client membership of the house opens Today, with the house chosen first, as `Train.openToday` does. Anyone else goes to the address, as now: a coach's client signs up there with their own account (decision 34).
7. The lock, said before it comes. From the third refused password on the page, the refusal reads: "Email or password is incorrect. Five wrong passwords in a row lock the account for 15 minutes. Not sure? Reset your password." "Reset your password" links to `/auth/forgot-password`. The page counts its own refusals and asks the server nothing, so it reads alike for every address. CX07b's "Just signed up? Open the link we emailed you to choose your password." and its Send it again stay under every 401, after this sentence.
8. A reset link read first. As it opens, the reset page asks `POST /api/auth/reset-password/check` ("Checking your link…"), through a small API file of its own outside `ApiClient`. Then it shows the form, or at once the spent state it has today, with "Request a new reset link" and "Return to sign in". The code stays in the component until the reset and leaves the address as it does now, as the password page does (T2b).
9. The waiting button. Until the app is live, sign-in's button stays disabled and reads "Getting ready…" in the kit's loading look, then "Sign in".

**Small details.**

- A session is found ended only by the API's answer. A pre-rendered page that asked nothing finds nothing, and that is when the bar shows: a 30-day sign-in ran out unused, and the browser dropped its cookie. A phone signed out from elsewhere still holds its cookie, so its next check finds the end and wipes it. A check that fails (offline) wipes nothing, and `expire()` runs after the leave guards, so typed work is offered first (WEB-1).
- The development server renders every page for everyone and always asks, so the bar is checked on the built app served as nginx serves it (`scripts/serve-built.mjs`).
- Every read and write is in try/catch: a browser that refuses storage keeps nothing, and every page still works.
- Two tabs share storage: a sign-out in one wipes both, and the other finds its session ended on its next request.
- The hint is tied to its box (`aria-describedby`). The bar is a region named "Welcome back" that takes no focus by itself. It uses the homepage's own colours (night ground, cream words, the lime arrow), is checked in dark and at 200% text, and lives in the homepage's lazy file.
- Nothing the mark or the helper holds reaches a log or analytics.
- `AuthStore` and the helper are in the first download (478.74 kB): measure it before and after and name both numbers. The bar and the pages stay lazy.
- An invitation's acceptance is unchanged: a coach's client signs in for the browser session.
- A person confirmed into a full week is kept signed in and gets the mark (`traineeSignUp`), so the admission email leads straight back in.

**Rules and docs.** CLI-019, in a few lines: the phone rule (kept under the account, in session storage while not kept, the four wipes, the chosen workspace and the display settings kept); the nameless mark and the bar; sign-in's box starting from the mark; the landing from `/train`; and the lock said from the third refusal. ARCHITECTURE.md §6: one bullet for the phone rule. The UI plan: §4's "No service worker, on purpose" bullet gains the rule, with the password page's and sign-in's words. The fix plan's section 3, Waiting for the owner (the lead's calls stop at L37): what the rule covers and what stays; the mark a trainee's alone; "Open Today" until CX14.

**Tests.** Vitest: a new `kept-on-this-phone.spec.ts` (keys under the account; local storage with the mark, session storage without; each wipe; another account's keys go; old keys removed once; storage that throws); `auth.store.spec.ts` (the wipes at sign-out, at an ended session and at a check that names nobody while the mark is there; none when a pre-rendered page asked nothing, none on a failed check; another account's keys); `confirm-email.spec.ts` (the box ticked with its hint for a trainee's link, none for a coach's; `keepSignedIn` as the box stands; the mark after a ticked confirmation); `sign-in.spec.ts` (the box from the mark; Today with the house chosen from `/train` and `/train/sign-up`, the address for an account outside the house; the lock sentence from the third refusal only, with CX07b's line after it; "Getting ready…" until live); `today-first-run.spec.ts`, `account-security.spec.ts` and `close-account.spec.ts` (the wipes); `home.spec.ts` and a new `home-way-back.spec.ts` (the bar with the mark and nobody signed in; none at `/about`, none signed in, none at build time; Hide removes the mark); `reset-password.spec.ts` (checked first; spent at once with no form; the form after a good check; the address scrubbed). Playwright, mocked: `auth.e2e.ts` (the password page's box, the reset page's early answer, the lock sentence), `home.e2e.ts` (the bar at 390 px, at 360 px with 200% text and in dark; nothing under it at the foot; axe), `train.e2e.ts` (Sign in from `/train` opens Today). Built: `e2e/built/home-prerender.e2e.ts` (a browser holding the mark and no sign-in cookie gets the finished homepage, then the bar once live, with the hero's heading unmoved; the pinned sign-in button reads "Getting ready…" before the app). Live: `e2e/live/train-sign-up.e2e.ts` (confirmed with the box ticked, the sign-in cookie is dated about 30 days out; with the session cookies dropped as a closed browser drops them, `/` opens Today), `e2e/live/sign-in-and-reset.e2e.ts` (a made-up reset link is answered before any password is typed). Stills only for the row's own check: 390 px, 360 px at 200% text, dark.

**Split.** Its chat split it so (2026-12-04): CX08b1 builds items 1, 2, 3, 5, 6, 7 and 9 (the password page's box,
the phone rule and its wipes, the mark, sign-in's box from the mark, landing on Today from `/train`, the lock said from
the third refusal, the waiting button), with CLI-019's lines for them, ARCHITECTURE.md's bullet, the UI plan's bullet,
section 3's lines on what the rule covers and the mark, the Vitest files named above but `home.spec.ts`,
`home-way-back.spec.ts` and `reset-password.spec.ts`, `auth.e2e.ts`'s box and lock sentence, `train.e2e.ts`, the built
spec's "Getting ready…", the live sign-up's 30-day cookie and `/` opening Today, and its own live pass. CX08b2 builds
items 4 and 8: the bar at `/` (`home-way-back`, `home.spec.ts`, `home.e2e.ts`, the built spec's bar), the reset page's
early check (`reset-password.spec.ts`, `auth.e2e.ts`'s early answer, `e2e/live/sign-in-and-reset.e2e.ts`), CLI-019's
lines on the bar and the reset page, and section 3's "Open Today" until CX14, on CX08b1's helper and mark.

### CX09 · The dock never covers a control

**Fixes** the coachless review's B9 and the dock half of its L7; B18 (L34's "How to do" opening under "Done"); and two laptop slips, Me's "Device follows your phone's…" (L7) and Notification settings hugging the left edge at 1440 px (B26's laptop part). The client's dock is shared, so every coaching space's clients get the change. Notification settings is shared too, and now centres for coaches as their inbox does. The coach's own phone dock (UI plan R9.3a) does not change.

**Today.**

- The dock's host (`shell/client-tabs.scss`) is the sticky last row of the client's column. It is as wide as the window, see-through and `pointer-events: none`, and holds the margins (12 px each side, 14 px plus the safe area below). The dock inside it is at most 26rem wide and centred, and it takes the taps.
- At the end of a page nothing is under it. The host follows `<main>` in the flow (`app.scss`: `.client-layout`, and `.client-main` with 24 px under the last row, 32 px from 60rem). Its published height (`--tb-client-tabs-block-size`) reaches the round plate's top, and `html`'s `scroll-padding-block-end` (`styles.scss`) keeps a focused control clear of it.
- While a page scrolls, whatever is at the window's foot sits under the dock, and on a wider window beside it, half shown. At 390 × 844 Today's "Save" (the first-run card) starts at pixel 838, under the dock. At 1440 × 900 the 416 px dock floats over the 704 to 720 px column. It covers "Not now" (a click on its centre opens Training) and My plan's Max price row ("USD 60" hidden, "Ask for 4 weeks" half shown). At 1920 × 1080 it covers Training's "TB Gym's programs".
- The see-through margin is pinned by `e2e/client-dock.e2e.ts` ("a tap in the dock's see-through margin reaches the page under it"), and UI plan §5 M0 says "The dock's host stays see-through on every page." The frame that stands in for the dock (`app.scss`, `.frame-tabs`) is see-through too.
- Me's Appearance line says "Device follows your phone’s light or dark setting." on a laptop too (`features/account/client-account.html`).
- Notification settings (`features/notifications/notification-preferences.scss`) caps `.preferences` at 40rem with no `margin-inline: auto`, so at 1440 px it hugs the left edge while the inbox and Me centre.
- B18: in the picker of a workout of one's own (`features/training/pool-picker.ts`, `toggleHow`), the info button opens TB Gym's words under the row. On the bottom row they open below the sheet body's visible edge, behind "Done" (the kit's foot sits outside the body, `ui/modal-surface.ts`), and nothing scrolls them into view.

**Builds.**

1. The dock's ground. The host paints the page's tone (`--tb-bg`, the tone the chat composer's ground reads) over its whole box: from the round plate's top (the dock's top where the plate is flat) to the window's foot, across the full width of the window. It takes the taps there; the dock and the plate keep theirs. So nothing of a page shows under or beside the dock or the plate. A page reads as ending at the host's top and scrolls under it, a tap on the ground reaches nothing, and every control can be scrolled wholly above it. The published height and its five readers do not change (the scroll padding, the chat's composer, the wide chat's height, the check-in review's actions, the intake summary).
2. The client's stand-in frame (`app.scss`, `.frame-tabs` but not `.frame-coach-dock`), its failed form included, paints the same ground and takes the taps, so nothing moves when the dock's file arrives.
3. A laptop keeps its phone-wide, centred dock (the R7 call (9) the owner kept at R7.2g). The ground spans the window, so no row shows half beside it: "Not now" and Max's price are under the ground until scrolled, then wholly above it.
4. Me's Appearance line: "Device follows the light or dark setting of this phone or computer."
5. Notification settings centres its column, as the inbox does.
6. B18. When an info button opens words, its row is scrolled into the sheet body's view at the nearest edge, so the words show above "Done". Nothing moves when they already show. Where the row and its words are taller than the room under the search, the row's own line stays in view at the top. No smooth scroll.

**Small details.**

- The coach's phone dock (`shell/coach-dock.scss`) keeps its see-through host and its pinned test in `e2e/coach-dock.e2e.ts`: coaches' docks do not change. Whether it should take the same ground is the owner's (section 3).
- Pages that pin a bar above the dock (the chat's composer under 60rem, the check-in review's actions) keep their sticky offsets and their own ground; the host's ground meets it.
- A finger that starts on the ground still scrolls the page, as a wheel does. Nothing sets `touch-action`.
- Forced colours turn the ground into the system's Canvas; the dock keeps its CanvasText edge. The host is still not printed.
- The plate's shadow falls on the ground. Its looks, motion and rim words do not change.
- The host's rules are in the bar's lazy file. The frame's rule is in `app.scss`, which starts with the app: measure the first download before and after (478.74 of 520 kB).
- The dock's stylesheet (`shell/client-tabs.scss`, 8,434 bytes of source, its compiled size not yet measured) is measured before and after against the 8 kB component limit; the host's rules move to a file of their own first if it comes near.
- Left out, L7's other half: the client's pages keep their phone-wide column on a laptop (704 to 720 px of 1,440), and sheets stay bottom sheets there. Widening them is a UI plan question for the owner (section 3).
- Stills for the row's own check only: 390 px, 360 px at 200% text, dark, and 1440 × 900 for the laptop.

**Rules and docs.** UI plan §5 M0 "The dock" (the host paints the page's ground and takes the taps; "The dock's host stays see-through on every page" goes) and the Follow-ups line for the owner's phone ("a tap on a row showing through its margin"); §5 M8's Appearance line. Section 3, Waiting for the owner: the ground, with the other way (the see-through float the owner passed at R7.2g) and a recommendation. No DOMAIN-RULES change: this is presentation only.

**Tests.** Web only, no new write.

- `e2e/client-dock.e2e.ts`: "a tap in the dock's see-through margin reaches the page under it" changes on purpose: every point of the host's box outside the dock and the plate finds the dock's ground, never the page, in both directions. "the dock floats at the window's foot" keeps its numbers (12 px, 14 px, 26rem, 111 px). "the page's last row ends at or above the plate's top" gains `/plan` (My plan, or Membership once CX02b is built) as Free and Training with a program. New: on Today with the first-run card, `/plan` and Training, at 390 × 844, 360 × 800 at 200% text, 1440 × 900 and 1920 × 1080, light and dark, at first paint and at three scroll positions, no link, button or form control shows beside the dock; the testers' "Save", "Not now", Max's price row and "TB Gym's programs" are reached by scrolling and then lie wholly above the ground. The launch frame's test gains its ground. The four `plate-*-390.png` baselines are retaken only if they change, and named in the report.
- `e2e/client-today.e2e.ts`: `client-today-390.png` and `client-today-1440.png` retaken on purpose.
- `e2e/messages.e2e.ts` keeps passing: its margin point now finds the dock's ground (its comment changes). `e2e/coach-dock.e2e.ts` passes unchanged.
- `client-account.spec.ts` and `e2e/me.e2e.ts`: the Appearance line. `e2e/notifications.e2e.ts`: Settings at 1440 px has equal room on each side, for a client and a coach.
- `pool-picker.spec.ts`: opening an info button asks its row to scroll into view at the nearest edge (a stubbed `scrollIntoView`); closing does not. `e2e/workout-progress.e2e.ts` (the picker at 390 × 844, mocked): the last row's words lie inside the body's visible box, above "Done".
- The dock's axe and target-size test at 390 and 1440 px still passes.

### CX16a · A Programs place and the shelf, the server

**Fixes** the coachless review's L14 in part: no price anywhere, the beginner's program last, and nothing said
about what a program needs. The owner's default 5 and the coachless plan's R5: prices show wherever the owner set
an offer, with "paying opens soon", and nobody can ask before the company's Whish account exists. Q3 (a): `ProPlus`
keeps its name in code, and this row names no tier. Server only; CX16b draws it. Coaches' spaces do not change:
both reads are the house's alone.

**Today.**

- `GET /api/house-plans/me` (`Application/HousePlanAskService.cs`, `GetOwnAsync`) reads the plans on sale only
  while asks are open. `open` means the house's Whish number is filled and the trainee is not blocked, and the
  plans are `open ? AskablePlansAsync(...) : []`. The number stays empty until the company's Whish account exists,
  so every trainee reads no plan and no price, and the shelf can only say "Pro+ can't be asked for yet." ("Paying
  for Pro opens soon." since CX03a). SUB-020 says so ("the read offers nothing"), as does the contract's comment
  (`Modules/Subscriptions/HousePlanAskContracts.cs`: "none while asks are closed").
  `N9c1HousePlanAskTests.N9c1TheHousesWhishNumberOpensAsksAndTheTraineeReadsOnlyTheProPlusOptionsOnSale` pins it
  (`Assert.IsEmpty(closed.Plans)`, and again once the number is emptied).
- `GET /api/training/me/house-programs` (`Application/TrainingApplicationService.HousePrograms.cs`,
  `GetHouseProgramsAsync`) lists runs first, by run name and block, then the programs in no run by name. So a
  beginner's program in no run comes last: the testers' "Full Body Starter" sat 1.6 screens down, under "Strength
  Base 1" and "2".
- `HouseProgramView` (`Modules/Training/TrainingContracts.cs`) carries the weeks, the unit, week 1 and the lifts
  that need a max, and nothing about equipment. A program keeps each exercise's id and a name snapshot. The
  equipment is the library's (`Modules/ExerciseLibrary/Exercise.cs`, `ExerciseEquipment`: None, Barbell, Dumbbell,
  Kettlebell, Machine, Cable, Band, Bodyweight, SpecialtyBar, Other). No Training contract carries it, since
  Training references no other module. Infrastructure already reads `dbContext.Exercises` beside Training's tables,
  for names and instructions (`Application/TrainingApplicationService.Instructions.cs`).

**Builds.**

1. Offers while asks are closed (R5). `GetOwnAsync` reads the plans on sale for every trainee who is not blocked,
   whether or not the Whish number is filled. `AskablePlansAsync` is unchanged: Pro+ options priced above nothing,
   and Max only while its places are filled (SUB-021). `asksOpen` keeps its meaning (the number filled and the
   trainee not blocked), and `whishNumber` is still sent only then. A blocked trainee still reads no plan. Asking is
   unchanged: while the number is empty an ask is refused (409 `house_plan_asks_closed`). Max's `placeOpen` is
   worked out as today, only when a Max plan is listed.
2. What a program needs. `HouseProgramView` gains `Equipment`: each kind of equipment used by the prescribed
   exercises of the program's latest published version, in every week (not the swaps it allows), each kind once,
   in the library's order. The kinds are a Training enum, `HouseProgramEquipment`, with the library's ten names.
   Infrastructure reads `Exercises` (`Id`, `Equipment`) for the shown versions' exercises in one query and maps them
   by name. An archived exercise counts; an id the library no longer holds is left out.
3. The beginner's program first. The read lists first the programs that need no max (`Maxes` empty), a run taken
   whole by its first offered block, then the rest. Inside each part the order is today's: runs by run name and
   block, then the programs in no run by name, ties by id. So the demo's "Full Body Starter" comes before "Strength
   Base 1" and "2". CX19's order field replaces this rule.

**Small details.**

- Reads only: nothing is written, and there is no migration, new route or key. Both reads keep finding the
  trainee through `ClientProfiles.CurrentFor(userId)`, as built.
- The web does not change. Membership (CX02b) draws "Plans you can add" only while `asksOpen`, and the shelf's
  `free()` keeps its asks-closed line (CX03a's "Paying for Pro opens soon.") until CX16b, which shows the prices on
  both. The row checks that every web reader of the read (Membership, the shelf, and Today's plan line from CX02b)
  still offers no Ask while `asksOpen` is false, and fixes here one that would.
- CX02a2's `contact` on the same read (CX02a's item 6) keeps its own rule.
- A Pro+ plan already on sale shows its price to trainees from this row on (default 5). To keep prices hidden, the
  owner takes the plan off sale in Plans you sell. The report says so.
- The equipment is the library's as it is now: a library edit changes what the shelf says, never a started
  program (TRN-003).
- The programs read gains one query. A coach's space reaches neither read (404, as today).
- `npm run api:generate` is CX16b's, as T4a left it to T4b.
- Nothing new is logged, and no notice changes.

**Rules and docs.** SUB-020: "While the house's Whish number (CLI-023) is empty, or the trainee is blocked, the read
offers nothing and an ask is refused" becomes "While the house's Whish number (CLI-023) is empty the read still
lists the plans on sale, with asks closed and no number; while the trainee is blocked it offers nothing; either way
an ask is refused (409 `house_plan_asks_closed`, `client_blocked`)." The contract's comment says the same. TRN-034:
the read also names the equipment its exercises use, and lists first the programs that need no max, until a listing
has an order of its own. ADR 0041: N9c1's "(empty keeps asks closed)" gains "; the plans on sale are still read".

**Tests.** `N9c1HousePlanAskTests`: `N9c1TheHousesWhishNumberOpensAsksAndTheTraineeReadsOnlyTheProPlusOptionsOnSale`
changes: with the number empty the read lists the same two Pro+ options as when it is filled, in the same order and
fields, with `asksOpen` false and no number, and the ask is still refused; emptied again after an ask, the read
lists them too. `N9c1ABlockedTraineeCannotAskOrBeBookedButMaySayTheMoneyWasSent`: a blocked trainee reads no plan,
with the number filled or empty. `N9c1AsksLiveInTheHouseAloneAndNoOtherSpaceReadsOrWritesThem`: a coach's space
404, a member of another space sending the house's `X-Tenant-Id` refused, anonymous 401. `N9c5MaxPlacesTests`: no
Max listed while its places are empty, with the number empty or filled. `N9c3HouseProgramTests`:
`N9c3AATraineeOnFreeReadsEachProgramsWeekOneAndTheMaxesItNeedsButCannotStartIt` gains the equipment and the new
order. Add: a program with no max in no run before a run whose first block needs a max; a run whose first block
needs no max kept whole in the first part; ties as today; equipment from an exercise met only in week 3 and not
from a swap, an archived exercise counted, each kind once and in order.
`N9c3AOnlyTheHousesOwnTraineeReadsTheProgramsStartsOneOrTypesAMax` still 404 for a coach's client, staff and another
space. `TB.Gym.Domain.Tests`: every `ExerciseEquipment` name has a `HouseProgramEquipment` of the same name. No
concurrency or idempotency case: nothing is written.

### CX16b · A Programs place and the shelf, on screen (rows CX16b1 and CX16b2)

**Fixes** the coachless review's L13, and L14 in part (the refusal first, no price, the beginner's program last, the
eight "not typed yet", block 2 as a full card, "BLOCK 1 OF STRENGTH BASE", "4 weeks · kg"). The coachless plan's R2
(a trainee-only place in the dock) and R5 (prices, with "paying opens soon", on the shelf and on Membership), the
owner's default 5, and Q3 (a) for the tier's name ("With Pro"). D12, with the owner's note of 2 December: he judges
phase A in the app once the phase is built, so the stills here are the row's own check. Web only, on CX16a's reads.
Coaches' spaces do not change on screen: a coach's client's dock, Training and baselines stay as they are, though
their dock's places now also wait for the profile read that Today already makes.

**Today.**

- The dock (`shell/client-navigation.ts`, `shell/client-tabs.*`). `CLIENT_TABS` holds Today (the plate), Training,
  Nutrition, Progress and Messages, and `visibleClientTabs` drops a feature that is not in the plan, so a Free or
  Pro trainee's dock is Training · plate · Progress. Nothing in it leads to the programs. A place is lit on its own
  address or its first path segment (`clientTabState`), so the shelf, at `/training/house-programs`, lights
  Training. The places arrive together once the plan has answered (`drawnTogether`, 1.5 s patience). The dock reads
  the person's profile (`ClientSelfStore`) only for the Messages place.
- The only doors to the shelf are three outlined "TB Gym's programs" links on Training
  (`features/training/training-program.html`), for Free, Pro and Max alike: in the empty state, in the row after
  the first finished workout, and at a program's foot (after a muted "See what's next" while it runs). Pinned by
  `training-program.spec.ts` and `e2e/training-program.e2e.ts`.
- The shelf (`features/training/house-programs.*`) opens on its pass card. On Free its first words are, since CX03a,
  "Starting a program needs Pro. Free stays yours, with everything you logged.", then "Get Pro", "You asked for
  {plan}. Membership shows where it stands." (CX02b) or "Paying for Pro opens soon." No price shows anywhere. A card
  shows the kicker "Block {n} of {run}", the name, "For: {suits}", "{n} weeks · kg", the description, a closed "Week
  1", and, for a program that works weights out from a max, "Works its weights out from your max for:" with a line a
  lift ("{lift}: not typed yet" while none is typed). On Free the start line is empty (`house_program_needs_pass` has
  no words), so a card just ends. A run's later block is a full card. Since CX16a the read lists a program that needs
  no max first and names each program's `equipment`, and the house-plans read lists the Pro (`ProPlus`) options on
  sale while asks are closed.
- Membership (CX02b) draws "Plans you can add" only while asks are open, so with the Whish number empty a trainee
  reads no plan and no price there either.

**Builds.**

1. The Programs place (R2).
   - `ClientTabKey` gains `programs`. `CLIENT_TABS` gains, after Training, the place "Programs" (note "Bottom tab;
     about 8 characters at most"), linking to `/training/house-programs`.
   - It shows only to a trainee of TB Gym's own space whom Max does not coach (`voiceOf(profile) === 'trainee'`:
     Free and Pro). A coach's client, a Max trainee and a profile not known get none. It is not a feature, so the
     plan's answer never hides or shows it.
   - The dock reads the profile on its first draw, through `ClientSelfStore.read()` (the kept answer or the read in
     flight, never `refresh()`). The places then arrive together once the plan and the profile have answered, or
     after the 1.5 s patience. A late answer that says "trainee" adds Programs once, as a late plan answer changes
     the places once.
   - The place follows the profile kept (`ClientSelfStore.profile()` through `voiceOf`), never `voice()`, which
     reads unknown while a page reads the profile again. So a page's refresh never takes it away; an answer that
     differs (Max booked, a failed read) changes it once.
   - A trainee's dock is Training · plate · Programs, Progress: three places are one and two (§5 M0 "The plate").
     With Food (CX17) it becomes Training, Programs · plate · Food, Progress, as the coachless plan draws it.
   - `clientTabState`: the shelf is Programs' page, any address under it (CX20's program pages) its section, and
     Training is never lit on either. Elsewhere under `/training` Training stays lit. Where the dock has no Programs
     place (a Max trainee or a coach's client who typed the address), no place is lit on the shelf.
   - The drawing: the dock's own 24 px inline SVG in the weight of the other four, hidden from screen readers.
     Plain parts in `currentColor`, the accent through `.acc-fill` or `.acc-line`: a clipboard, its board outlined,
     two short lines on it, the clip in the accent. A picture, not live data. No new style rule.
2. Training loses its programs button. The three "TB Gym's programs" links go, with the foot's "See what's next",
   which led to one. The foot keeps "Start a workout" and "Browse exercises" where a trainee may start their own
   (`ownWorkouts()`), and draws nothing while a program runs. Max loses the link too: their coach puts their program
   on Training. Today's "Choose a program" card (CX02b) stays.
3. The shelf, from today's data. The heading "Programs" and the lede stay as built.
   - The top. The refusal goes: "Starting a program needs Pro. Free stays yours, with everything you logged.", the
     accent "Get Pro" and "Paying for Pro opens soon." On Free nothing stands above the cards unless an ask is open:
     "You asked for {plan}. Membership shows where it stands." with "Membership", as CX02b left it. Pro's card ("{tier}
     until {day}", the program running, "Open Training") and Max's sentences stay as built.
   - A card, top to bottom: the name; "{n} weeks · {d} days a week" ("1 week", "1 day a week"), the days being
     week 1's distinct day offsets (only "{n} weeks" when week 1 holds no session); "Who it's for: {suits}"; "What
     you need: …"; the description and the closed "Week 1", as built; the maxes; the foot. The kicker "Block {n} of
     {run}" and "{n} weeks · kg" go.
   - What you need, from the read's `equipment`: Barbell "a barbell", Dumbbell "dumbbells", Kettlebell "a
     kettlebell", Machine "gym machines", Cable "a cable machine", Band "a resistance band", SpecialtyBar "a
     specialty bar", joined as the lifts are joined (`liftList`): "What you need: a barbell, dumbbells and gym
     machines". None, Bodyweight and Other add no word. Only None and Bodyweight: "What you need: no equipment".
     Nothing to say: no line.
   - The maxes. On Free and on Max the list goes, with "Works its weights out from your max for:" and every "not
     typed yet"; a program that reads maxes says "Weights worked out from your best lifts." instead. Under Pro the
     list, "Type your maxes" and its sheet stay as built: CX20 rewrites them with D18's calculator.
   - A run's later block (place 2 or more) whose block before is on the shelf is one line, not a card, while that
     block stands in its way: always on Free and on Max, and under Pro while its refusal is
     `house_program_block_not_open`. "{name}: comes after {block before}.", and under Pro with `opensOn` known
     "{name}: comes after {block before}. It opens on {day}." It stays where the read puts it, after its block
     before. A later block whose block before is not on the shelf, or one under Pro that can start or is refused
     for another reason, keeps a full card.
   - The foot. Under Pro, the start line as built. On Max, none. On Free, the price line, from the house-plans
     read's Pro option on sale (the shortest, then the cheapest, when there are several): "With Pro · {price} for
     {length}" (`price` and `duration` from `features/commercial/products.models.ts`: "With Pro · USD 10 for 5
     weeks"). Then:
     - asks closed and no ask open: " · paying opens soon" on the same line, and no button (default 5: nobody
       asks before the Whish account exists);
     - asks open and no ask open: a text link "Get Pro" to `/plan`, named "Get Pro, to start {program}";
     - an ask open: nothing more, since the top line says it.
     With no Pro option on sale: "With Pro · not on sale yet". When the plans could not be read: "With Pro".
   - The tier's names ("Pro" here and on the pass card) come from the one source (`core/i18n/house-tier-names.ts`,
     Q3 a); nothing here types one.
4. The models. `npm run api:generate`; `HouseProgram` gains `equipment`. `house-programs.models.ts` gains pure
   functions for the fact line, the days, the equipment words, the later block's line and the price line, each
   with fixed tests. `blockLine` and `weeksLine` go once nothing reads them. The comment on the read's order says
   the new one.
5. Membership while asks are closed (default 5, R5). Since CX16a the house-plans read lists the plans on sale while
   asks are closed, with `asksOpen` false and no Whish number. Membership's "Plans you can add" then shows them as
   CX02b draws them, Pro before Max (Max is listed only while its places are filled, so not while it is off), each
   option's length and price on its line, and in place of its "Ask for" button the muted words "Paying opens soon",
   with no sheet and nothing sent. An open ask, the Whish number and "I've paid" stay as CX02b built them; a blocked
   trainee reads no plan, as the read sends none.

**Small details.**

- If the chat runs short, it splits as section 1 allows: builds 1 and 2 first, each with its tests and live check,
  then builds 3 to 5.
- The shelf keeps its address: CX02b's links ("Choose a program", "See the programs") and the specs already use it.
- The round dock fits at 360 px. Measured on 2 December in IBM Plex Sans 600 at 12 px: "Programs" (53.5 px) and
  "Progress" (48.8 px) need 110.3 px beside the plate. A side holds 113 px at 360 px, and 112 px at 358 px, where
  the plate turns round. "Progress" and "Messages" need 111.0 px and pass today. At 320 px and with larger text
  the plate is flat and the row wraps. With Food, "Training" and "Programs" need 106.5 px.
- Free's shelf has no filled button. Under Pro, Start stays a card's one filled action.
- The price line is one sentence and wraps whole at 360 px and 200% text, never as chips. Names keep `dir="auto"`.
- Nothing is kept on the device: not the place, not the voice. The dock still imports nothing under `features/`.
- `e2e/notifications.e2e.ts` counts one profile read for a trainee (R7.1c). The dock's read shares the page's;
  the count is checked again, and a change is named in the report.
- `client-tabs.spec.ts` reads places by position (`tabs()[3]`, `CLIENT_TABS` taken apart by place). With Programs
  after Training, they are read by key or address.
- The first download is measured before and after: the dock and the shelf are lazy files, so it should not move.
  `house-programs.scss` (3.3 kB of source) and Membership's house component's styles are measured; the dock gets no
  new rule.
- The description stays as built: the offer sheet warns staff that trainees read it, and CX20 gives trainees the
  listing's own "About" (T16a item 5).
- For later rows: "Start here", the photo, minutes, promise and "why" (CX19); "See week 1", Try Day A and a
  program's page (CX20); a free start (CX11). Nobody on Free starts a program in phase A.
- `docs/design/r7-dock.html` gains the Programs drawing under "Fewer places, and the drawings".

**Rules and docs.** UI plan §5 M0, "The places": five drawings, and Programs only for a trainee of TB Gym's own
space whom Max does not coach, a branch the plan's answer never decides; "How it arrives": the places wait for the
plan and the profile. The dock's comment in `shell/client-tabs.ts` ("A feature outside the client's plan has no
place") gains the branch. UI plan §5's My plan paragraph: Membership shows the plans on sale with "Paying opens soon"
while asks are closed. ARCHITECTURE.md's client shell paragraph ("its places wait for the plan's answer"): the
plan's and the profile's, and the Programs place. The notes plan's N9c4 default on where the page is reached
(`docs/NOTES-PLAN-2026-11.md`) gains one line: superseded by CX16b. No ADR; TRN-034 is CX16a's.

**Tests.** Vitest. `client-tabs.spec.ts`: a trainee's dock reads Training · plate · Programs, Progress, with
addresses and labels; a coach's client, a Max trainee and an unknown profile have no Programs; the places wait for
the plan and the profile, then arrive in one frame; after 1.5 s with the profile out they come without Programs,
and a late trainee answer adds it once; a page's refresh keeps it; the drawing is hidden on a 24 grid, its accent
through a class; nothing kept on the device; one profile read. `clientTabState`: the shelf lights Programs and
never Training; `/training/program` and a past workout as before. `training-program.spec.ts`: no programs link in
any state, for a trainee or Max; the foot's two actions where own workouts start, nothing at a running program's
foot (the pinned order of three becomes two). `house-programs.spec.ts` and `house-programs.models.spec.ts`: every
line above, the price line in its five states, and the read's order kept. `client-plan.spec.ts`, or the spec of
CX02b's house component: Membership's plans while asks are closed (each option's price and "Paying opens soon", no
Ask, nothing sent; an open ask as before). `src/testing/house-program-fixtures.ts` gains `equipment` and a starter
with no max and no run, and `src/testing/client-dock-fakes.ts` a trainee's profile. Mocked Playwright.
`e2e/client-dock.e2e.ts`: a trainee's set (Training, Programs, Progress and the plate) in the fit loop at 320, 360,
390 and 1440 px and 100, 150 and 200% text, both directions; Programs current on the shelf and Training not; the
places held until the profile answers; axe and the target-size check on a trainee's dock at 390 px; one new
baseline, `programs-place-390.png`. The coach's client's baselines (`client-today-390`, `client-today-1440`, the
plate's) do not move. `e2e/house-programs.e2e.ts`: on Free the starter first, its facts, no refusal, Pro's price
with "paying opens soon" and no button; asks open, "Get Pro" to `/plan`; an ask open; under Pro, Start and the
maxes' list; on Max no price and no list; block 2 as one line, and under Pro with its day; dark and 200% at 390 px.
`e2e/me.e2e.ts`: Membership while asks are closed, at 390 px. `e2e/training-program.e2e.ts`: the four tests that
find "TB Gym's programs" find none. Live, on a fresh demo in a throwaway database of the chat's own, the house
filled as `artifacts/demo-day/house-setup/setup.mjs` does (a Pro+ plan made through the API with `houseTier:
'ProPlus'`, three programs, a Whish number), then the number emptied on the admin's House page: a trainee signed up
on Free goes from Today through the dock's Programs to the shelf, and Membership shows Pro's price with "Paying opens
soon"; with the number filled again, "Get Pro"; as a coach's client and a Max trainee, no Programs place. By
keyboard, the places in order. Stills only as the row's own check: 390 px, 360 px at 200% text, and dark; no gallery
for the owner.

**Split.** Its chat split it so (2026-12-04), as its small details allow: CX16b1 builds 1 and 2 (the dock's Programs
place, its drawing, its arrival with the plan and the profile, and `clientTabState`'s rule that the shelf and what is
under it are Programs' and never Training's; Training's three "TB Gym's programs" links and "See what's next" gone),
with the UI plan's "The places", "The plate" and "How it arrives", the comment in `shell/client-tabs.ts`,
ARCHITECTURE.md's client shell paragraph, the notes plan's N9c4 line and `docs/design/r7-dock.html`;
`client-tabs.spec.ts`, `client-dock-fakes.ts`, `training-program.spec.ts`, `e2e/client-dock.e2e.ts` (a trainee's set
in the fit loop and at the plate's centre, Programs lit on the shelf and none for Max there, the places held for the
profile, axe and the target-size check, `programs-place-390.png`; CX09's scene "Training with a program" checks the
last finished workout now that the testers' "TB Gym's programs" left the page), `e2e/training-program.e2e.ts`'s four
tests; and its own live pass, with `e2e/notifications.e2e.ts`'s one profile read still holding. The dock reads the profile once the first
navigation has ended, so the page arriving, which reads it again, asks first and the two share one read. Five places (a trainee whose lapsed or paused Max keeps Nutrition's and Messages' places) are two and three with the plate drawn flat, since a side of three never fits the round dock's half. CX16b2 builds
3 to 5: the shelf from today's data, `npm run api:generate` and the models, and Membership's "Paying opens soon", with
UI plan §5's My plan paragraph, `house-programs.spec.ts`, `house-programs.models.spec.ts`, `client-plan.spec.ts` (or
the house component's spec), the fixtures' `equipment` and starter, `e2e/house-programs.e2e.ts`, `e2e/me.e2e.ts`'s
Membership, and the live pass of the shelf and Membership with the Whish number emptied, then filled.

### CX23a · Count the first weeks, the server

**Fixes** S3 (no numbers for the house itself), with the fix plan's T23 giving up its counting part. The coachless plan's default 14 (counting starts in phase A) and its section 9. Read only. Coaches' spaces do not change: the read answers 404 outside the house.

**Today.**

- Nothing groups trainees by the week they joined. This month (`GET /api/coach-month`, `Application/CoachMonthReader.cs`, SUB-018) counts money, sessions and plans, and T15 adds the house's trainees by tier.
- The facts are already kept, in house time:
  - `TraineeSignUp` (`Modules/Tenancy/House.cs`): `ConfirmedAtUtc` is when a place of the house's week was given, by the email link, the Worker's admission or a signed-in join, with its `ClientProfileId`. A confirmed row is kept for good: the sweep removes only unconfirmed and long-waiting ones (CLI-025), and closing an account keeps it (CLI-027).
  - `WorkoutExecution` (`Modules/Training/WorkoutExecution.cs`): `Status` Completed, `RemovedAtUtc` (discarded or removed, ADR 0042) and `StartedOn`, the house day it was done (TRN-035).
  - `HousePlanAsk.AskedOn` (`Modules/Subscriptions/HousePlanAsks.cs`), and `PaymentRecord.ReceivedAtUtc` on an enrollment whose `HouseTier` is ProPlus or Max.
  - The house's week: `TraineeSignUpRule.WeekOf` and `StartOfDayUtc` (the house's zone and first day, Beirut's midnight clock change included).
- The fix plan's T23 (Waits) planned `GET /api/house/desk` with `cohorts[]`: signed up, first workout, second week, asked, paid.

**Builds.**

1. The rule, `TraineeCohorts` v1: `TraineeCohortRule` in the Clients module, pure, named and versioned like `CoachAttentionPolicy`, with fixed reference tests. For one person it takes the join day (day 1) and the house days of their finished workouts, their asks and their payments for a Pro or Max plan. It answers six measures:
   - trained in week 1: a finished workout on days 1 to 7;
   - trained on two days in week 1: finished workouts on two different days within days 1 to 7;
   - trained in week 2: one on days 8 to 14;
   - trained in each of weeks 1 to 4: one in each of days 1 to 7, 8 to 14, 15 to 21 and 22 to 28;
   - asked for a plan: an ask on days 1 to 28;
   - paid: money received for a Pro or Max plan on days 1 to 28.
   For a week of joiners and the house's today, a measure is "so far" until its window has closed for whoever joined on the week's last day (today after that day plus the window's last day less one), and final after.
2. The read. `GET /api/coach-month/first-weeks` (`GetTraineeFirstWeeks`), for the house's Owner alone (`TenantOwner`; outside the house the service answers null and the route 404). It answers `rule`, `version`, `today` and `weeks`: the last twelve house weeks, this one included, newest first. Each week has `startsOn`, `endsOnExclusive`, `joined`, `fewerThanFive`, and six counts, each `{ count, soFar }`: `trainedWeekOne`, `twoDaysWeekOne`, `trainedWeekTwo`, `everyWeekOfFour`, `asked` and `paid`. A week of one to four joiners sends `joined` null, `fewerThanFive` true and no counts. A week of none sends `joined` 0 and no counts.
3. `TraineeCohortReader` in `Application/`, beside `CoachMonthReader`, behind `ITraineeFirstWeeksService` (a Clients contract), mapped in `Modules/Clients/ClientEndpoints.cs` beside `/api/coach-month`. Five tagged, set-based reads: the calendar; the twelve weeks' sign-ups that took a place; those profiles' finished, unremoved workouts as distinct (profile, `StartedOn`) pairs within their first 28 days; their asks' days; their Pro and Max payments' days. One query each, whatever the house's size; the rule runs in memory. Nothing is written; no migration.

**Small details.**

- "Joined" is the week's places as CLI-024 counts them (the plan's "confirmations"), so the table and the House page's week agree. Forms sent are not counted: an unconfirmed sign-up is deleted after two days (CLI-025). A client the house invited has no sign-up row and is not a trainee here.
- A returning trainee is a new sign-up and counts again, in their new week. A former trainee and a closed account stay in their week, their workouts kept (CLI-027).
- A workout counts on its own day once finished. One in progress, discarded or removed counts nothing, and two on one day are one day.
- Days and weeks are the house's. A payment's day is `ReceivedAtUtc` in the house's zone.
- Counts only: the answer holds no name, email, id, answer, weight, check-in or note, and logs carry counts alone. Activity counts are the Owner's business side (CLI-013), and a week under five sends none, so nobody can be picked out. A count inside a week of five or more is sent as it is.
- The Owner alone: a Coach's own slice would leave out everyone who left, since a released record names the Owner (ADR 0027), so it could only flatter. The lead's call, L34 in section 3; the other way is the whole house for the house's Coaches.
- One 28-day window for every measure, asks and payments included, so weeks compare. The plan's section 9 gives asks and payments no window.
- "Started from" (the plan's, with CX11's coach's workouts) waits for that row, as v2.
- The route sits under This month's (`/api/coach-month/…`), in Today's section: no new navigation. A read-only workspace still reads it.

**Rules and docs.** A new CLI rule, the next free number (CLI-030 today), for the read and `TraineeCohorts` v1. CLI-013 gains one line: a cohort's counts are business side, and none is sent for a week under five. ARCHITECTURE.md: the reader beside `CoachMonthReader`, with its five reads. ADR 0041: one line. The fix plan's T23 keeps storage (X6) and E26 alone.

**Tests.** A new `CX23TraineeFirstWeeksTests` on a stepped clock in Beirut:
- five joiners in one week and four in the next, the four sent as fewer than five with no counts in the JSON;
- places given at 23:59 on a week's last day and at 00:00 on its first, with the house's week not starting on Monday, and across the March clock change;
- a workout on day 7 and on day 8; two on one day counted once; an unfinished, a discarded and a removed workout counting nothing;
- an ask and a payment on day 28 and on day 29;
- a returning trainee counted in both weeks; a released trainee and a closed account still counted;
- "so far" turning final on the right day;
- the JSON holding no name, email or id;
- the Owner reads; a Coach of the house and a trainee 403; anonymous 401; a forged `X-Tenant-Id` naming the house 403; the Owner of a coach's space 404;
- the queries pinned by their tags (`RequiredTodayQueryCounter`), unchanged with three times the trainees.

A new `CX23TraineeCohortDomainTests` holds the rule's reference cases.

### CX23b · Count the first weeks, on screen

**Fixes** S3 (the screen), and `/train` counted (R20, a default). Coaches' spaces do not change: the link and the page are the house Owner's alone.

**Today.**

- `core/website/website-analytics.ts` counts three pages, for a visitor who is not signed in (`COUNTED_PAGES`: `/`, `/changelog` and `/auth/register`; WEB-003), through nginx's `/stats/` proxy to Plausible, with no cookie. `/train` reads the website's settings for its WhatsApp link alone and never starts the script (`features/train/train.ts`, `WebsiteSettingsStore.read`). `/train/sign-up` counts nothing.
- This month (`features/month/`) shows no trainees' weeks.

**Builds.**

1. `/train` counted. `COUNTED_PAGES` gains `/train` and `/train/sign-up`. Each page, once the session has answered and only for a visitor, `load()`s the website's settings and asks `pageview` once, as What changed and the coaches' sign-up page do. The address sent keeps its campaign tags alone (`ref`, `source` and `utm_*`, as `countedAddress` keeps them), so a shared link's source shows and nothing else does. `/train` is pre-rendered since CX06a, so its count waits for the browser and the session's answer, as What changed does.
2. The link. On This month, in the house, for the Owner (`isHouse` on the chosen membership), beside T15's trainees line: "New trainees, week by week", to `/month/first-weeks`.
3. The page, `/month/first-weeks`. It is lazy (`features/month/first-weeks.*`, its read in `first-weeks-api.ts`, outside `ApiClient`), behind `authGuard` and `ownerGuard`, titled "First weeks | TB Gym", in Today's section of the navigation as This month is, and drawn as This month is (UI plan §5, critique B10d):
   - the back link "This month"; the heading "First weeks"; the lede "The people who joined TB Gym each week, and what they did in their first four weeks. Counts only, on TB Gym's calendar."
   - A table, a row a week, newest first, with the columns "Week" · "Joined" · "Trained in week 1" · "Trained on 2 days in week 1" · "Trained in week 2" · "Trained in each of weeks 1 to 4" · "Asked for a plan" · "Paid". A week reads "Week of Mon 9 Nov", with its year when it is not this year. Below the table's width each row becomes a small card, as This month's By coach does.
   - A count still running reads "3 so far". A week of one to four joiners reads "Fewer than 5 joined" across its row and nothing else. A week of none reads "Nobody joined".
   - Nobody in twelve weeks: the empty state "Nobody has joined yet" / "Each week's new trainees show here once sign-up is open."
   - A failed read: "These numbers couldn't be loaded." with "Try again".
   - "How these are counted" folds six lines:
     - "Joined": "People whose sign-up took a place that week: by the email link, by the hourly admission of a waiting sign-up, or signed in. Someone who comes back after leaving counts again in their new week. Someone who left or closed their account stays in theirs."
     - "Weeks 1 to 4": "Counted from the day each person joined, which is day 1, on TB Gym's calendar. A workout counts on the day it was done, once it is finished. One discarded or removed doesn't count, and two on one day count once."
     - "Asked for a plan" and "Paid": "An ask for Pro or Max, and money received for one, in their first 28 days."
     - "So far": "Someone who joined that week is still inside the days this number counts, so it can still grow."
     - "Fewer than 5": "A week with fewer than 5 people shows nothing more, so nobody can be picked out."
     - "Nothing else": "Only counts. No names, answers, weights, check-ins or notes."
   - No percentage and no chart: a few people join a week.

**Small details.** Pro and Max come from the one source of names (`core/i18n/house-tier-names.ts`, Q3). Dates come from the house's frame (`core/tenancy/workspace-calendar.ts`). Numbers use `tabular-nums`; at 360 px with 200% text each card's lines wrap and none is cut. The page's stylesheet is measured against its 8 kB limit; the first download is measured before and after, since the new route's entry in `app.routes.ts` is in it. The `/train` count sends nothing at build time and nothing for someone signed in; the words about analytics stay the owner's (WEB-003), so none are added. A typed `/month/first-weeks` outside the house shows the not-found page.

**Rules and docs.** WEB-003: five counted pages, `/train` and its form added (R20). The UI plan §5's This month paragraph gains the link and the page. CX23a's new CLI rule names the page.

**Tests.** Vitest: `website-analytics.spec.ts` (`/train` and `/train/sign-up` counted with their campaign tags alone, `/train/anything` not); `train.spec.ts` and `train-sign-up.spec.ts` (a visitor starts the script and counts once; someone signed in neither; the build-time render neither); new `first-weeks.spec.ts` and `first-weeks.models.spec.ts` (the rows, "so far", "Fewer than 5 joined", "Nobody joined", the empty state, a year shown, the failed read); `month.spec.ts` (the link in the house, for the Owner alone). Playwright, mocked: `this-month.e2e.ts` (the link, then the page at 390 px, at 360 px with 200% text and in dark, rows as cards below the table's width, axe); `train.e2e.ts` (the `/stats/event` payload names `/train` with its campaign tags alone, and none is sent for someone signed in). A live pass on a throwaway demo of its own: six trainees signed up in one house week, two of them logging a workout, read on the page. Stills only for the row's own check: 390 px, 360 px at 200% text, dark, and 1440 px, where the weeks are a table.

### CX45a · The player's small slips

**Fixes** the coachless review's L34 in five of its nine parts:
- toasts over the header;
- a focused box over its label;
- Enter on a laptop;
- the player on its side;
- the plate reopening on the next exercise.

It also fixes the first two parts of the coachless review's B26 ("The focus ring covers 'Load (kg)'; 'Set saved.' sits on the header"), and the motion plan's open W5 line (the pill fails axe's contrast while it fades). The testers saw these in:
- gym-floor's step 15 and its finding 17;
- sami-week's 18;
- karim-lifter's 18;
- edges-trust's 24;
- rima-beginner's 22 (the plate);
- max-nutrition's "seen in passing" 9.

The player is shared, so a coach's client gets every change too: no sentence drawn over the page, the ring, Enter, two columns on its side, and the place kept. Coaches' own screens do not change. Web only.

L34's other parts belong to other rows:
- "How to do" under "Done" is CX09's.
- Typed numbers lost on leaving are CX05b's. A reload and a sign-out are CX34's.
- Focus after "Confirm finish" is CX04's.
- "Create account" below a small phone's fold is judged here and left out.

No owner decision blocks this row. Three choices go to section 3.

**Today.**

- **The pill.** `say()` (`features/training/today-training.ts`) puts each sentence in the status line (`today-training.html`, `.save-status`, `role="status"`). Everywhere except the finish screen (`[class.save-status-pinned]="!finishSummary()"`), that line is a pill fixed at the top centre of the screen, 0.95rem down. It fades after 4.5 s (`today-training-moments.scss`: `.save-status-pinned` and `set-notice`). Taps pass through it, but it hides what is under it:
  - at 390 px, "YOUR OWN WORKOUT" and the workout's name (gym-floor's `20-second-set-row.png`, edges-trust's `74-first-set-no-unit.png`);
  - on a phone on its side, scrolled to the sets, the set's Load box (`53-player-row-side.png`).

  Since T5b, "Workout started." is a visually hidden span in that line (`say(text, true)`). The pill still draws these sentences:
  - "Set saved.";
  - a record's "New PR: 110 kg × 15", "Heaviest weight yet: …" or "Most reps yet: …" (`recordToast` in `set-moment.ts`);
  - "Set added.", "Set removed." and "{exercise} removed.";
  - "{exercise} added." and "{exercise} added again.", when the picker closed before the server answered (`tell()`; while the picker is open they go to the picker's own hidden line);
  - "Swapped to {exercise}.";
  - "Workout note added." and "Note saved.".

  Each one repeats what the screen already shows:
  - The set folds to "60 kg × 5", its tick draws and its segment fills (W3, W9).
  - A record pops its chip and bursts (W3, T12b).
  - A row or an exercise comes or goes.
  - A note joins the list.

  On the finish screen the line is not pinned: "Workout completed." sits in the flow above "Workout done.".
- **The ring.** The player rings a focused box with `outline: 3px solid` at `outline-offset: 3px` (`today-training.scss`). On the light set card the ring is drawn in the brand colour (`today-training-sets.scss`). The set's weight and reps boxes sit 0.1rem under their captions (`.set-step label`). So the ring crosses "Load (kg)" and "Reps" and touches the − and + beside them, on a phone and on a laptop (sami-week's `40-edit-set-open.png`, karim-lifter's `136-session-enter-key.png`). More options' boxes sit 0.25rem under their captions.
- **Enter.** The set's boxes are `set-load` and `set-reps`, plus More options' `set-rpe`, `set-rir` and `set-note`. They sit in no form, no key listener is bound to them, and none has `enterkeyhint`. Enter does nothing; only ✓ (`logSet`) logs a set.
- **On its side.** At 844 × 390 the first screen holds:
  - the header and the segments;
  - "Weights in" with kg | lb;
  - the exercise's 4.5rem number square and its name;
  - "How to do it" and the column heads.

  The first set row starts at about 395 px (gym-floor's `52-player-top-side.png`). Any of these pushes it lower still: a demo clip (14rem wide, under the name, `today-training-clip.scss`), Last time's block, the weight note or a coach's note. The player has no rule for a short screen. The app already has one, in the dock: at 32rem tall or less it draws its plate flat (`@media not (max-height: 32rem)` in `shell/client-tabs.scss` and `shell/today-plate.scss`).
- **Coming back.** The player is a routed page, built anew on each visit. Its first read picks where each workout opens, once per workout (`load()`, `landedSessionId`), through `landingExerciseIndex` (`own-workout.models.ts`):
  1. the exercise the address names (`?exercise=`). The exercise page's "Add to your workout" names one, and since R7.3 so does the plate during a rest (`RestClock.showing`);
  2. else, for a workout of one's own, the first exercise with a set to log or with no set yet, else the last;
  3. a program's workout opens on the first exercise.

  "Choose workout" (`selectWorkout`) picks where to open the same way. So Rima logged Walking Lunge's only set, went to Today and came back by CONTINUE, and she was shown Dumbbell Curl (`103-today-workout-in-progress.png`, `107-workout-set-2-plus-buttons.png`). A coach's client whose rest has ended comes back on exercise 1. CX05b adds one step before T5a's rule: the first exercise holding numbers kept in CX05b's memory service.

**Builds.**

1. **Nothing drawn over the page.**
   - The player's confirmations are heard and not drawn, as "Workout started." is since T5b (`say(text, true)`). They are:
     - "Set saved.";
     - a record's "New PR: …", "Heaviest weight yet: …" and "Most reps yet: …";
     - "Set added." and "Set removed.";
     - "{exercise} added." and "{exercise} added again." on the page's line;
     - "{exercise} removed.";
     - "Swapped to {exercise}.";
     - "Workout note added." and "Note saved.".

     Their words do not change.
   - The status line is never fixed over the page. The pill and its fade go (`.save-status-pinned .save-status-text`, `set-notice`, `set-notice-rise`). While a workout is open, the line sits in the flow under the header. It stays in the page while empty, so its live region still speaks (T5b). It takes no height while nothing on it is drawn.
   - A sentence that another row still draws there takes a line of its own in the flow, in the accent-bright words the line already uses, and covers nothing. That means CX05a's "Saving…" for a change, if that row put it on this line, or a refusal another row put there rather than in the error summary.
   - Everything else a sighted person sees stays: the set's tick, its segment and the buzz; a record's chip, its burst and the record buzz (W3, T12b). The finish screen's "Workout completed." stays as it is.
2. **The ring inside its box.** A focused box in the player draws its ring inside its own edge (`outline-offset: -3px`, the inset ring `shell/today-plate.scss` and `shell/client-tabs.scss` already draw). So it never crosses its caption or the − and + beside it. This covers the set's weight and reps boxes, More options' three boxes and the workout note. The ring keeps its colour and width. The red ring on a reps box that ✓ asked for (TRN-029 v2) is unchanged.
3. **Enter logs the set.**
   - Enter in a box of a set being entered or edited does what ✓ does. The boxes are the set's weight and reps and More options' three boxes. Enter calls `logSet` for that set, through the same path and the same checks, in the same order:
     1. "Type your reps first." where ✓ says it;
     2. CX01's "kg or lb?" at a first weighted set with no unit;
     3. T5a's "Is that right?";
     4. the effort ranges' refusals;
     5. CX05a's time limit and "Saving…";
     6. then the rest, a record and the buzz.

     Enter's default action is prevented.
   - Enter does nothing:
     - with Shift, Ctrl, Alt or ⌘ (Angular's `keydown.enter` matches only a bare Enter);
     - on a held key's repeats (`event.repeat`);
     - while an input method is composing (`event.isComposing`);
     - where ✓ is disabled or would do nothing: that set saving, the page busy, training closed, or a workout not started or finished (the ✓'s `[disabled]` and `logSet`'s `cannotLog()`).
   - After a logged set, focus goes where ✓ sends it: the set's "Edit set".
   - A question that Enter opens puts focus on its title, as after ✓ (the kit's dialog starts on its heading), so a held Enter cannot press its buttons.
     - "Fix it", × or Escape on "Is that right?" put focus in the weight box with its number selected, as today.
     - When CX01's question closes with nothing picked, focus goes back to where it was opened: ✓ after a tap, the box after Enter.
   - On a phone, the five boxes say `enterkeyhint="done"`, so the keyboard's own key reads Done. Where that key sends Enter (Android's keyboards do), it logs the set as Enter does. On an iPhone, the number pads have no such key, so the weight, reps and effort boxes change nothing there. The note box's keyboard does have one, and there it logs the set, as on Android.
   - A screen reader hears nothing new on the box: Enter is the keyboard's usual way to finish a field. What follows is heard as after ✓:
     - "Set saved." or the record's sentence from the status line, then focus on "Edit set";
     - a refusal from the error summary, which takes focus as after ✓, with the reps box described by the set's error;
     - a question, read by its title and message.
4. **On its side.**
   - On a screen 32rem tall or less (the dock's line), the space above the exercise tightens:
     - the player's top padding shrinks;
     - so do the margins of the segments, the unit choice and the exercise's body;
     - the exercise's number square and name are smaller.
   - Two columns apply when the player's body is also at least 36rem wide in the page's own text size. A container query on the player's body checks this, so 200% text keeps one column. With two columns, the exercise shown sits in two columns that start on the same line, the left one about 16rem wide.
     - On the left: its name, its demo, "How to do it", the coach's note, Last time and the weight note.
     - On the right: the column heads or the no-sets line, the sets, "Add set" and "Remove last set", the exercise's tools (Plates, Watch demo, Swap exercise, Remove exercise) and "Next: …".
     - "Add an exercise", the workout note, and Previous, Finish and Next stay full width under both.
   - The template wraps each of the two groups in an element of its own.
     - Everywhere else the wrappers are `display: contents`, so a phone held upright, a laptop and 200% text lay out exactly as today.
     - On the short screen, the right wrapper is the set rows' container (`set-rows`), so the sets read their own column's width.
   - The goal is measured at 844 × 390 and at 667 × 375 with 100% text, at the page's top, on an exercise with no set logged yet: its first set, that set's ✓ and its two boxes lie wholly on the screen.
     - This must hold for a workout of one's own whose exercise has a demo and "How to do it".
     - It must also hold for a coach's client's program set with its Target line, under Last time.
     - A later set, below sets already logged, may need a scroll, as it does on a phone held upright.
5. **The place kept while the app is open.**
   - CX05b's memory service is the root service in `features/training/` that keeps typed numbers by workout, account and space. It also keeps, for each running workout, the exercise last shown (its performance id).
   - The player tells it whenever the exercise shown changes in a workout in progress: Next, Previous, a swipe, the picker's first added exercise, a removal. The effect that tells `RestClock.showing` today is the model.
   - Wherever the player picks a workout's opening exercise (its first read showing it, and "Choose workout"), the order CX05b leaves gains one step just before T5a's rule. In full:
     1. the exercise the address names;
     2. the first exercise holding kept numbers (CX05b);
     3. the exercise last shown while the app is open (new);
     4. else T5a's rule.
   - It is forgotten with the rest of that memory:
     - a finish or a discard, here or as a read shows it;
     - a space switch;
     - a sign-out;
     - an ended session;
     - another account signing in.

     An exercise no longer in the workout falls through to T5a's rule. A reload ends the memory, as it ends CX05b's numbers, and the player then picks the opening exercise as T5a does.
   - It holds for every running workout, a program's too. A coach's client whose rest has ended comes back on the exercise they left, as the rest's plate already brings them (R7.3).

**Small details.**

- A first open is unchanged. On another phone, after a reload, or the first time a workout is shown while the app is open, T5a's rule picks the exercise.
- The player records the exercise shown only once that workout's opening exercise has been picked (`landedSessionId`). So a read's first frame never writes exercise 1 over the place kept.
- Nothing is written to the phone's storage. The memory is CX05b's and lives in memory alone, so Q8 (a) needs nothing more here.
- The quiet sentences are still said politely, each in a new span (W3's count), so the same words said twice are heard twice.
- The rule that hides an empty status line (`.save-status-empty:not(.save-status-pinned)` in `today-training.scss`) keys on the pill's class. While a workout is open the line keeps a class of its own, so the empty live region stays in the tree.
- A sentence still drawn on the status line in the flow (CX05a's) is seen only near the page's top: scrolled to the sets, it is above the screen. While it shows, what is below it moves down a line, unless the browser holds the scroll still. Nothing else moves.
- The motion plan's W5 line on the pill's fade is settled: there is no pill. The motion plan is not edited (its rows are history); the report says so.
- Enter is bound on each box (`(keydown.enter)`), so `logSet` reads the box as its trigger, as it reads ✓ (`event.currentTarget`). Focus returns to "Edit set" only when that trigger held focus.
- Enter never logs a set on its own: leaving a box, or Tab, sends nothing, as today.
- The player's body is a named query container only under the short screen's rule. The wrappers take their two-column rules there too. So nothing else gains a container or a box.
- The two columns follow the page's direction, so in right-to-left text the sets sit on the left. The swipe (E13) and the rest card at the screen's foot are unchanged.
- Left out: the picker on its side (gym-floor step 15, "one and a half exercises between the search box and Done").
  - Nothing is cut there: the list scrolls under a search kept in reach.
  - Its room goes to the kit's sheet frame, the title bar and the footer that holds "Done" (`ui/modal-surface.ts`). Every sheet shares that frame, coaches' sheets included.
  - A shorter frame on a short screen is a question for the UI plan's kit, not a player slip.
- Left out: "Create account" at 645 px on a 640 px phone (gym-floor step 15; the button reads "Email me the link" since CX07a). This is not a fault.
  - The sign-up form (`features/train/train-sign-up.html`) holds four fields, the date's help and the button.
  - The keyboard covers half the screen as soon as the first box is tapped, so the button is reached by scrolling wherever it sits.
  - Nothing is cut or covered. CX07a's line under the date pushes the button a little lower.
  - It is a long form that scrolls.
- Styles.
  - `today-training.scss` (8.00 kB compiled, at the error line) takes nothing. Its one rule on the empty line may change, at no more bytes.
  - The ring's rule goes in `today-training-sets.scss`.
  - The short screen's rules go in a new `today-training-short.scss` in the player's `styleUrls`.
  - `today-training-moments.scss` shrinks.
  - Each stylesheet is measured before and after against the 8 kB limit.
  - All of it loads with the player, so the first download (478.74 of 520 kB) should not move. It is measured before and after.
- The live pass runs on a throwaway stack of the chat's own, never 5134, 4200, `tbgym` or `tbgym_demo`. It uses a trainee the chat signs up and a coach's client (Maya). It covers:
  - a set saved and a record at 390 px, with nothing over the header;
  - "Add set" at 844 × 390;
  - a focused weight box at 390 and 1440 px;
  - Enter at 1440 × 900, by keyboard alone;
  - the first screen at 844 × 390 and 667 × 375;
  - × to Today, then back by the plate's CONTINUE;
  - the same at 360 px with 200% text, and in dark (the player is always dark).

  The stills are for the row's own check only.

**Split, if the session runs short.** First items 1 to 3; then items 4 and 5.

**Rules and docs.**
- UI plan §5 M2:
  - the player's confirmations are heard, not drawn, and nothing is drawn over the page; a record keeps its chip, its burst and its buzz;
  - Enter in a set's box logs it as ✓ does;
  - a focused box draws its ring inside its edge;
  - on a phone on its side the exercise sits in two columns, with its first set on the first screen;
  - T5a's sentence on where the player opens gains "else, coming back while the app is open, the exercise last shown", for every workout.
- DOMAIN-RULES:
  - TRN-017, beside CX05b's sentence on what the player keeps in memory: the player also keeps each running workout's exercise last shown. When it comes back, it opens there, after the exercise the address names and the first exercise holding kept numbers.
  - TRN-033's sentence on where the player opens names the same step, and CX05b's step if that row left it out.
- Section 3, Waiting for the owner, three lines:
  - The confirmations are heard, not drawn. The other way: keep a record's sentence on screen, in a line always kept free under the header. That line makes every phone's player a line taller, against item 4. Recommendation: keep.
  - A phone's Done key logs the set, as Enter does. The other way: the weight box's key reads Next and moves to the reps box, and only Enter in the reps box or More options' boxes logs. That is one key more on a laptop, and no set is logged by a Done tapped only to put the keyboard away. Recommendation: keep.
  - A program's workout also comes back on the exercise last shown. The other way: workouts of one's own only, as T5a's rule. Recommendation: keep.
- Section 3, Left out:
  - the picker on its side, a question for the kit;
  - "Create account" below a 640 px phone's fold, a long form that scrolls.

**Tests.** No server change and no new write, so no backend test runs for this row.

- Vitest, `today-training.interaction.spec.ts`:
  - "says Workout started. to screen readers only, and Set saved. on screen as before (V12)" changes on purpose. "Set saved." and a record's sentence are in the line as visually hidden spans. After each confirmation no `.save-status-text` is drawn. The line stays in the page while empty.
  - Enter in the weight box and in the reps box logs as ✓ does: one `recordMyTrainingSet` call with the typed numbers, the rest started for a program's set with rest, and focus on "Edit set".
  - Shift+Enter, a repeated key and Enter while composing send nothing. Enter while that set is saving sends nothing more.
  - From Enter, CX01's question and then "Is that right?" come in that order. Closing CX01's question gives focus back to the box.
  - A program's workout comes back on the exercise last shown in a new player. "opens on the first exercise even when it is all logged" stays, for a first open.
  - How to stand for a new player and a reload. `render()` configures TestBed on every call. A new player in the same app is the fixture destroyed and `TestBed.createComponent` called again, which keeps the root memory. A reload is `TestBed.resetTestingModule()` and a new render.
  - CX05a's "Saving…" for a change, if it is on this line, is still drawn; its own cases keep passing.
- Vitest, `today-training.own.spec.ts`:
  - The `saidLine` cases keep their words.
  - T5a's cases on where the player opens stay, for a first open.
  - New cases:
    - back on exercise 1 when its only set is logged (rima-beginner 22);
    - a removed exercise falls through to T5a's rule;
    - the exercise page's named row and CX05b's kept numbers still come first;
    - "Choose workout" opens on its own last shown exercise;
    - a reload (a fresh service) opens as T5a's rule says;
    - Enter on a set of one's own with nothing typed says "Type your reps first." and sends nothing;
    - Enter on 800 kg asks "Is that right?".
- CX05b's memory spec: the exercise last shown by workout, account and space; forgotten with the rest; storage untouched. `own-workout.models.spec.ts` changes if `landingExerciseIndex` takes the kept exercise.
- Playwright, mocked, `workout-progress.e2e.ts`:
  - `getByText('Set saved.')).toBeVisible()` changes on purpose: the line holds the words. Check by bounding boxes, not `elementFromPoint`: the old pill let taps through, so `elementFromPoint` never saw it.
    - At 390 × 844, after a set saves and after "Add set", the status line is in the flow, not fixed, and no box of it overlaps the header's eyebrow or the workout's name.
    - At 844 × 390, scrolled to the sets, "Add set" leaves the set's boxes uncovered.
  - The ring, at 390 and 1440 px: a focused weight box and a focused reps box have `outline-offset` -3px, and each caption ends above its box.
  - Enter at 1440 × 900 logs the set: the set's PUT, the logged row, and focus on "Edit set". Shift+Enter does not.
  - At 844 × 390 and at 667 × 375, at the page's top, on an exercise with no set logged yet, its first set's ✓ and boxes lie on the screen.
    - Check this for a workout of one's own with the N9b4 clip fixtures and "How to do it".
    - Check it for a program set with Target and Last time.
    - No sideways scroll; axe clean.
    - These checks read the window, not a full-page capture, which can flip the 32rem rule for a frame (the UI plan's R9.3a note).
  - At 844 × 390 with 200% text, and at 390 × 844, the exercise keeps one column.
  - `exerciseClip()`'s `section.workout-exercise > header…` selector changes on purpose.
  - Coming back by the plate shows the exercise last shown. The test comes back through the app, never with `page.goto`, which reloads and starts the memory afresh.
- `live/workout-logging.e2e.ts` and `live/records-by-strength.e2e.ts` keep reading their sentences from `.save-status`.

### CX45b · The profile's small slips (rows CX45b1 and CX45b2)

**Fixes** the coachless review's L12 and B20, and B25's phone part: the profile tester's findings 8 to 11 and the email part of 12, the beginner's finding 23 on dates and "1 of 84 days recorded", and the coachless code reader's P11 and the first and third points of its P13 (`code-profile-intake.md`; not this plan's P11 and P13). My profile, its Edit sheets and Progress are shared, so a coach's client gets every fix. Coaches' spaces change in four ways: a phone typed on Invite a client or on a client's intake follows the new rule; the intake's height and weight boxes empty on a unit switch in the coach's sheets too; every date field in the app, coaches' and the platform admin's included, writes its day as the app does; and a coach reading a client's Progress sees weights to one decimal and the chart's days in words. The staff's "Clients have to be 18 or older." and their "N of M days recorded" stay.

**Today.**

- A unit switch keeps the number. The intake's Height (Centimeters | Inches) and starting Weight (Kilograms | Pounds) boxes (`features/intake/intake-fields.ts`) set only the unit. So 176 typed in centimeters, then Inches, is refused ("Height has to be between 19.7 and 118.1 inches."). 172 typed in pounds, then Kilograms, passes the 20 to 500 kg check (`weightErrors`, `intake.models.ts`). It would be saved as a starting weight of 172 kg, which only staff can correct (PRG-014).
- Any text is a phone. The box (`type="tel"`, 32 characters) is checked for length alone (`stepErrors`). The server stores any trimmed text up to 32 characters (`Modules/Clients/ClientProfile.cs`, `UpdateIntake` through `NormalizeOptional`): "call me maybe" was saved, and staff read it. Invite a client is the same (`features/invitations/invitations.models.ts` `inviteErrors`, 30 characters; `Application/InvitationApplicationService.cs` `CreateAsync`; `Modules/Invitations/Invitation.cs`, 32), and `ClientProfile.CreateForAcceptedInvitation` copies the invitation's phone. There is no database check. Two number rules exist elsewhere: Talk to us (`Modules/Website/ContactRequestRules.cs` `ReadContact`: an optional leading +, spaces, dashes, dots and brackets, 7 to 15 digits) and the Whish number (`Modules/Subscriptions/HousePlanAsks.cs` `NormalizeWhishNumber`, 6 to 20 digits).
- The age. `birthDateErrors` (`intake.models.ts`) says "Clients have to be 18 or older." to whoever types, the person themselves included. For a trainee whose new date of birth is under the house's age, the server says "This coaching space is open to people aged {N} or older." (`Application/ClientProfileApplicationService.cs` `HouseAgeRefusalAsync`), to them and to the house's staff.
- Saving. My profile's set-up lede (`features/profile/client-profile.html`) ends "Your answers are saved as you go.". But a step is saved only by the button at its end: Continue, or "Finish setting up" on the last step (`intake-steps.ts` `next`, `intake-steps.html`). Leaving the page drops a step's typed answers after "Leave without saving?" / "The answers on this step aren't saved. If you leave now, they are lost." (`client-profile.ts` `canLeave`), with "Stay" as text and "Leave without saving" filled. That look is the kit's rule for every confirmation (`ui/confirm.ts`: "the safe answer as text and the one that acts filled"; UI plan §4, T9c: "every other confirmation keeps the filled look"). Every leave question that asks before typed work is lost draws it so: the player, Settings, Brand, Notification settings, Password and security, and the coaches' editors, the check-in form among them. Only the questions before a step that cannot be undone fill the safe answer: closing the account (T2b, L24) and, from CX03b, leaving TB Gym. The client's check-in saves as it goes. Its card after a failed save fills "Save and leave" (`features/checkins/checkin-flow.html`).
- The email. A finished profile says "Your details and answers. Change anything with Edit." (a coach's client: "What your coach knows about you. Change anything with Edit."). Its About you card lists the Email, which no sheet and no route changes (`answerRows`; ADR 0004 asks for a re-verification flow first).
- Dates. The kit's `DateField` (`ui/date-field.ts`) writes its day with `Intl.DateTimeFormat` in the app's locale, `en-LB`, which the browser reads as US English. Its button says "Wed, Dec 2, 2026", and a day is read aloud as "Wednesday, December 2, 2026". Progress's Log weight sheet shows "Wed, Dec 2, 2026" over "172 lb is already logged for Wed 2 Dec.". The app writes "Wed 2 Dec", or "3 Nov 2025" in another year (`houseDay`, `core/i18n/house-dates.ts`; UI plan §6). Progress's All entries uses `mediumDate`, "Dec 2, 2026" (`features/progress/progress-dashboard.html`). The weight chart's Chart values table shows the raw "2026-12-02" (`ui/trend-chart.ts`).
- Weights. Progress shows a weight converted from another unit with up to two decimals (`number: '1.0-2'`). 172 lb read in kg is "78.02 kg" (the server sends 78.018, `BodyweightUnitConverter`). That shows in these places:
  - the hero and its count-up (`progress-dashboard.ts` `draw`);
  - the chart's readings and scrub;
  - All entries;
  - Your entries (`features/progress/progress-entries.models.ts` `weighInRows`: "176.37 lb").

  Chart values shows the raw three decimals. The coach's weight card (`features/clients/client-profile.models.ts` `weightStory`), the start lines and the change beside the weight (`progress-dashboard.models.ts`) already show one decimal (`'1.1-1'`).
- "1 of 84 days recorded". Under the weight: "Last weighed 2 Dec · {n} of {days} days recorded". The days are the chart's range (84 for 12 w), and for a new person most of them are before they joined.

**Builds.**

1. A phone holds digits.
   - `PhoneNumberRule` v1 in `Modules/Clients/`. A phone, trimmed, is at most 32 characters. It may have a "+" before the first digit, and otherwise only digits, spaces, dashes, dots and brackets. It holds 7 to 15 digits (Talk to us reads a number the same way; E.164's longest is 15). Its words: "Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups." It is stored trimmed, as typed.
   - `ClientProfile.UpdateIntake` checks a phone only when it is new or changed. The check comes after `EnsureNotReleased` and before any field changes. That covers the person's intake, the staff's, and finishing set-up on either side (`CompleteOnboarding` saves through it).
     - The answer is the route's own 400 with the rule's words, as for every other intake refusal. A save answers on `intake`, and finishing set-up on `onboarding` (`Application/ClientProfileApplicationService.cs`, `UpdateAsync` and `CompleteAsync`).
     - An emptied phone passes.
     - A phone sent again as stored passes, so a stored value that breaks the rule stays until someone edits it.
   - `InvitationApplicationService.CreateAsync` checks a phone typed on Invite a client the same way, before the invitation is made: 400 `phoneNumber`, nothing stored, no email. An invitation made before this row keeps its phone, and so does the profile its acceptance makes.
   - On screen: `phoneNumberProblems` in a lazy `core/forms/phone-number.ts` holds the same rule in the same words.
     - My profile's About you step, its sheet and the staff's sheet show it at the box when the phone differs from the saved one (`IntakeCheck` carries the saved phone).
     - Invite a client shows it after its 30-character line.
     - Both phone boxes turn Arabic-Indic, Persian and full-width digits into 0 to 9 as they are typed, with CX07a's kit helper for any script's digits (from the time input's `asciiDigits`). So an Arabic keyboard is not refused. The server counts only 0 to 9.
2. The age, true for the reader.
   - On My profile, in every voice: "You have to be 18 or older." in place of "Clients have to be 18 or older.". The staff's intake sheets and Invite a client keep "Clients have to be 18 or older.", which is true there. `IntakeCheck` says whose answers they are.
   - The server's refusal of a house trainee's date of birth under the house's age: "TB Gym is open to people aged {N} or older.". The trainee and the house's staff read it.
3. A unit switch empties its box. In the intake's two boxes with a unit beside them, choosing the other unit while the box holds a number empties the box.
   - Nothing is converted, and nothing stored changes until a save.
   - The step then holds unsaved work, so leaving asks.
   - Tapping the unit already chosen changes nothing.
   - Focus stays on the switch.
4. Saving, said as it is. My profile's set-up lede reads:
   - for a trainee: "A few short questions about you and your training. Your answers are saved at the end of each step.";
   - for a coach's client and a Max trainee: "A few short questions so your coach can plan for you. Your answers are saved at the end of each step.".

   The leave question keeps its words, which are true, and the kit's look (Small details).
5. Edit, said as it is. A finished profile reads "Your details and answers. Change your answers with Edit." and "What your coach knows about you. Change your answers with Edit.". The email stays as it is: it was never asked as an answer.
6. One date style.
   - `DateField`'s button says the day as the app writes it, `houseDay(value, locale, today)`: "Wed 2 Dec", or "3 Nov 2025" in another year. Each day of its calendar is read aloud day first: "Wednesday 2 December 2026". Every date field in the app follows. Search the specs and e2e files for the old style ("Wed, Dec 2, 2026", "Dec 2, 2026") and update every pin, those the earlier phase A rows added included.
   - Progress's All entries: "Wed 2 Dec", with the year for another year (`dayWords`, as Your entries writes it).
   - Chart values: its Date column says the day as the app writes it (`houseDay`). The chart has no today now (`ui/trend-chart.ts` takes only points, weeks, unit and audience), so Progress passes its own.
7. Body weight to one decimal. `bodyweightShown(value, locale)` in `core/units/body-units.ts` gives one decimal, half away from zero, as its comment says. The coach's weight card, the start lines and the change already show a weight that way.
   - Where it is used: Progress's hero (its count-up ends on the same words), the chart's readings, its scrub and its Chart values table, All entries and Your entries' rows. 172 lb read in kg is "78.0 kg".
   - The change between the chart's two readings is worked out from the two weights as shown. So the three numbers add up and no sign stands beside "0.0". Today `readings` rounds it to two decimals and picks its sign from that.
   - What was typed still shows as typed where a screen says so: "Entered as 172 lb", "172 lb is already logged for Wed 2 Dec." and a correction's earlier value.
   - The server, the API and what is stored do not change.
8. Weigh-ins counted plainly. On the person's own Progress: "Last weighed 2 Dec · 1 weigh-in in this period" ("· 12 weigh-ins in this period"), as the page's nutrition line already says "in this period". A coach reading a client's Progress keeps "12 of 84 days recorded", which tells them how often the client weighs.
9. The starting unit kept. When a person finishes their own set-up with a starting weight, and the account has never chosen a unit, that weight's unit becomes the account's, through `AccountWeightUnit.adopt`, as a pick in the player, Today's first run or Me does (T4b). Only after the finish succeeds; never from a staff sheet, and never over a unit already chosen. So a coach's client who started in lb is not asked "kg or lb?" at their first weighted set (CX01), and reads Progress in lb. A failed save of the unit is not shown, as `adopt` does today.

**Small details.**

- Why empty, not convert. The app cannot tell a switch that fixes the label of a number typed in the wrong unit from a switch that wants the number converted. Either guess stores a wrong number in one of the two cases, and a starting weight is one the person cannot correct. An empty box costs a few keys, needs no rounding rule, and never stores a number nobody typed (AGENTS.md: no implicit kg/lb conversion).
  - Left out: Progress's Log weight, Correct weight, Correct start and the measurement sheets keep the number on a switch, as the player does (T4, T5b). Their entries can be corrected, and on a correction sheet the switch is how a unit typed wrong is put right.
- The phone.
  - There is no database check, so rows typed before the rule keep their words until edited.
  - The screen checks first, so the server's 400 is only a fallback.
  - A stored phone that breaks the rule never stops a save of another answer: a coach fixing a client's height is not held up by it.
  - Nothing is reformatted, and no country is assumed.
  - The refusal names no value, so nothing typed reaches a log (CLI-008).
  - A control character is refused earlier by the API's text guard (`text_invalid_character`, A10), as now.
  - The Whish number and Talk to us keep their own rules: they are other fields in other modules.
- The phone boxes turn digits only. If CX07a's helper also turns the time input's separators (٫ ، ：) into ":", the phone boxes take only its digits. Anything that is not a digit stays as typed for the rule to judge.
- The age.
  - 18 is the lowest age every space accepts, so "You have to be 18 or older." is true for any reader.
  - A date between 18 and the house's own age passes the screen and gets the server's sentence in the summary.
  - The domain's own 18 (`ValidateAdultBirthDate`) stays as it is, since the screen stops a younger date first.
- The leave question's look is left out, for the owner. The filled "Leave without saving" is the kit's rule for every confirmation. Filling "Stay" on My profile alone would make it the one leave question unlike the player's, Settings' and the editors'. Filling it everywhere reaches every coach's editor. It is listed under Waiting for the owner, with the other way.
- The email stays a feature: no route changes the account's address, and ADR 0004 asks for a re-verification flow first. Only the words that promised it change.
  - Left out: Today and Me greet the person by the account's name, which a name changed in My profile does not reach (the coachless code reader's P7). That is a product question, for the owner.
- The starting unit (item 9). At HEAD only the player, Today's first run and Me save a unit (`core/auth/account-weight-unit.ts`), and "Where you start" opens on the account's default, kilograms. The weight itself is stored with the unit typed (PRG-014), so nothing kept was wrong; only the account's choice was missing.
- Dates left as they are, each already day first at its own length: Today's "Wednesday 2 December", "Wed 2 Dec" on Me and My plan, and Progress's "Recorded from 2 Dec 2026" and its span, where the year matters.
  - Month-first dates outside the profile and Progress wait for a later words pass: the inbox's day headings (`notification-inbox.models.ts`), workout note times (`training-read.models.ts` `workoutNoteTime`), the Meals day (`today-nutrition.html`, `fullDate`), and billing and admin dates.
- Measurements keep up to two decimals: a girth typed in inches reads "80.01 cm" in the same way. Left out, for the later Progress row (CX42).
- CX13 (phase B) later replaces a trainee's own set-up steps. These fixes still serve a coach's client, a Max trainee, every Edit sheet, the staff's intake and Progress. CX42 may redraw Progress's weight card, and the rounding and the words carry over.
- No migration and no change to the API's shape, so the web client is not regenerated. No new styles. Every new line is in a lazy file. The first download is measured before and after (478.74 of 520 kB).

**Split.** Two chats, each committed on its own, in this order. CX45b1 builds items 1 to 5 and 9: the server's rule and sentence, My profile's boxes and words, and the starting unit. CX45b2 builds items 6 to 8: the date field and Progress. Both are rows of section 0. Each takes the rules, tests, live pass and section 3 lines of its own items: CX45b1 the server's tests and the phone, age, unit-switch, lede, Edit and starting-unit cases, and three lines for the owner (the leave question's look, a unit switch on Progress's sheets, the name Today greets the person by); CX45b2 the date field's, Progress's and the trend chart's cases and pins (Start a plan's date field in the live pass among them), and two lines (the month-first dates, measurements' decimals).

**Rules and docs.**

- CLI-006: `PhoneNumberRule` v1 applies to a new or changed phone on the intake and on Invite a client. A phone is stored as typed. A stored one is kept until edited, and an invitation's phone passes to its profile as it came.
- CLI-024: the house's age refusal on a profile reads "TB Gym is open to people aged {N} or older.".
- PRG-001, one line: screens show a body weight to one decimal, half away from zero. The observation keeps three decimals of a kilogram, with the entered value and unit.
- UI plan §4: `DateField` writes its day as `houseDay` does and reads days aloud day first.
- UI plan §5 M5: one decimal; "in this period"; All entries' days.
- UI plan §5 M8: My profile's two ledes; a unit switch empties its box; the starting weight's unit becomes the account's at the person's own finish while none was chosen (item 9). CLI-017 gains the same line.
- UI plan §6: the new words.
- The plan's appendix A: the profile's row.
- Section 3, Waiting for the owner, five lines:
  - The leave question's look. Built: as the kit draws it. The other way: T9c's `tone="danger"`, or a filled "Stay", on every leave question. Recommendation: the danger tone everywhere, in a small row of its own, since it reaches coaches' editors.
  - A unit switch on Progress's sheets: built to keep the number.
  - The month-first dates left.
  - The name Today greets the person by.
  - Measurements' decimals.

**Tests.**

Server: run the domain and architecture tests whole. Inside `scripts/TestPostgres.ps1`, run the classes below and the twelve that call an intake route:
- `A10ErrorWordsTests`, `A8CoachScreensTests`, `B6StartingWeightTests`, `N9a1HouseTests`;
- `N9c5HealthStepTests`, `N9d1aOwnerPrivacySplitTests`, `N9eAccountClosureTests`;
- `Phase1WorkflowTests` (which also creates and accepts invitations), `Phase4NutritionHardeningTests`;
- `Phase5AProgressTests`, `Phase5B6BodyweightDateCorrectionTests` and `T1aWaitingLineTests`.

Every phone the existing tests send ("+96170000000", "+961 70 000 000") passes the rule. So the many classes that invite only through a shared helper need not run here; the runner's full suite covers them.

- Domain: a new `CX45bPhoneNumberRuleDomainTests`, beside `T2a2PasswordRuleDomainTests`.
  - The rule's table.
    - Accepted: "+961 70 123 456", "70123456", "03 123 456", "(01) 234-567", "+1 (555) 010-2000", seven digits and fifteen.
    - Refused: "call me maybe", "+", six digits, sixteen digits, "70+123456", "++96170123456", a letter among the digits, 33 characters.
  - `UpdateIntake` refuses a new or changed phone that breaks the rule before any field changes. It passes a stored phone sent again beside a changed answer, passes an emptied phone, and stores a good one trimmed, as typed.
  - `CreateForAcceptedInvitation` keeps an invitation's phone as it came.
- Integration: a new `CX45bProfileSlipsTests`.
  - A coach's client sends their own intake with "call me maybe": 400 on `intake` with the rule's words, and the phone, the version and the change history stay as they were. With "+961 70 123 456": 200, stored as typed.
  - A stored phone that breaks the rule, written to the row by the test as an old invitation would leave it: changing only the goal answers 200 and keeps the phone, through the person's route and the staff's.
  - A changed bad phone through the staff's intake route answers 400 on `intake`, and through complete-onboarding 400 on `onboarding`.
  - On Invite a client: 400 `phoneNumber`, no invitation and no mail row. With a good phone: the invitation is created.
  - Signed out: 401 on each route.
  - A client on the staff's routes and on invitations: 403.
  - Another workspace's coach: 404 on this client with their own space's id, 403 with this space's id.
  - A Coach on another Coach's client: 404 (ADR 0026).
  - A released client:
    - One the Owner coached and released answers 409 `client_released` on the staff's route, from the tenant handler, before the phone is checked.
    - One another Coach coached answers 404 there, its private side (ADR 0027).
    - Either gets 403 at the workspace's door on their own route.
  - A house trainee whose new date of birth is under the house's age reads "TB Gym is open to people aged {N} or older.", on their own route and the staff's.
- `N9a1HouseTests` and `T1aWaitingLineTests`: update their pinned age sentences, two in each.

Web: `format:check`, `lint`, the production build and `git diff --check`, then these Vitest files:
- `core/forms/phone-number.spec.ts` (new): the server's table; Arabic-Indic and Persian digits read as 0 to 9.
- `intake.models.spec.ts`:
  - the phone in `stepErrors`: new, changed, stored and unchanged, emptied; after the 32-character line. Its pinned 32 sevens, accepted today, are now refused (32 digits).
  - "You have to be 18 or older." for the person and "Clients have to be 18 or older." for staff.
- `client-profile.spec.ts`:
  - the four ledes and the age line;
  - Inches and Pounds empty a typed box and change nothing saved;
  - "call me maybe" stopped at Continue;
  - the leave question unchanged;
  - the date field's pinned "Oct 10, 2026" now reads as the app writes it;
  - item 9: the person's own finish of set-up with a starting weight in lb adopts lb while the account never chose a unit, a chosen unit is kept, a failed finish adopts nothing, and a staff sheet never adopts.
- `client-intake.spec.ts`: the staff's words kept; a stored bad phone does not stop a height change; a unit switch empties the coach's box.
- `invitations.models.spec.ts` and `invite-client.spec.ts`: the rule after the 30-character line.
- `ui/date-field.spec.ts`: "Wed 2 Dec", "3 Nov 2025" and "Sunday 15 November 2026". Update the days pinned in `program-assign.spec.ts`, `platform-sheets.spec.ts` and `platform-space.spec.ts`. The Meals page's "Thursday, August 20, 2026" in `today-nutrition.spec.ts` is its own `fullDate` and stays.
- `core/units/body-units.spec.ts`: `bodyweightShown` (78.018 reads "78.0", 81.95 "82.0", 172 "172.0").
- `progress-dashboard.spec.ts`:
  - "78.0 kg" and its count-up's last words;
  - "1 weigh-in in this period" and "3 weigh-ins in this period" for the person, with "1 of 1 days recorded" kept for a coach;
  - All entries' days.
- `progress-entries.models.spec.ts`: "176.37 lb" becomes "176.4 lb", and "Entered as" stays as typed. Also `progress-entries.spec.ts`.
- `ui/trend-chart.spec.ts`:
  - the readings, the scrub's words ("trend 81.95 kg" becomes "trend 82.0 kg") and Chart values with its days;
  - the change between the readings adds up to the two weights shown, and never reads "+0.0".

Playwright, mocked:
- `intake.e2e.ts` (its pinned ledes; a unit switch; "call me maybe"; its half-typed "+9617" still asks on leaving).
- `client-profile.e2e.ts` (a client's Progress in the coach's words), `invitations.e2e.ts`, `progress-entries.e2e.ts` and the Progress steps of `workout-progress.e2e.ts`.
- Update the days pinned in `checkin-review.e2e.ts`, `client-service.e2e.ts` and `platform-admin.e2e.ts`.
- `live/invite-and-onboard.e2e.ts` keeps its "Clients have to be 18 or older." (the invite sheet).

Live pass on a throwaway stack:
- A trainee the row signs up (the fresh demo's house needs an exercise in use first, T4a), through My profile's four steps: 176 then Inches; 172 lb then Kilograms; "call me maybe"; a date under 18; the date field; leaving mid-step. Then the finished profile, and Progress after a weigh-in typed in lb and read in kg.
- A demo coach's client, through the same words.
- The coach: Invite a client with "call me maybe", and a date field in Start a plan.

Stills are for the row's own check: 390 px, 360 px at 200% text, dark, and 1440 px for the coach's sheets. Axe clean, with no sideways scroll.

## 3. Decisions

### The owner's, 15 and 17 November 2026

Asked in six rounds of multiple choice, with a recommendation each. Four answers went against the
recommendation (D6, D9, D15, D17), and D10 is the owner's own words. D21 was asked on 17 November 2026, with
the go to build the first group.

| # | Question | The owner's answer | Rows |
| --- | --- | --- | --- |
| D1 | May Free include one starter program? | Yes, one. Changes the word of 11 Nov ("no programs on Free"). | T17 |
| D2 | When do a plan's days start? | As built: access for the paid period only. A plan is sold at least a week longer than its programs, the app warns staff and tells the trainee the last day to start. No new money rule. | T16a, T16b |
| D3 | How does Max take people? | By application: an ask holds nothing, can be withdrawn and does not block Pro+. Staff offer a place to one person, who is told and has a set time to pay. | T20a, T20b |
| D4 | May a trainee add exercises of their own? | Yes: private to them, up to seven. | T11 |
| D5 | What may a trainee do with their own workouts? | Discard an unfinished one, correct a finished one, remove one. Nothing is erased. A program's workout stays frozen. | T9a, T9b, T9c |
| D6 | Who at TB Gym may open a trainee's private data? | TB Gym's coach, as built, and the trainee is told at sign-up and on Me. (Recommended: nobody on Free and Pro+.) | T3 |
| D7 | Where does a link to `/train` go? | The homepage and the sign-in page, one quiet line each. Q5 (2 December 2026) replaced the homepage's half: three doors, built by CX06b; sign-in keeps its note. | T4, CX06b |
| D8 | Is the house billed like a coaching space? | No. It is exempt. | T18 |
| D9 | Routines on Free? | Three saved routines on Free now, unlimited later with Pro. Changes decision 28. (Recommended: names only.) | T10a, T10b |
| D10 | What is a personal record? | "Calculate personal best as it is required to be calculated": 110 kg × 15 is a stronger performance than 120 kg × 5. So "PR" is the strongest set by estimated one-rep max, all-time, from every set the person logged. The most weight ever lifted gets its own mark, "Heaviest weight". The estimate's number is hidden on Free. | T12a, T12b |
| D11 | Can a trainee reach TB Gym? | A WhatsApp number the admin sets shows on My plan while an ask is open or a paid plan runs. The note in a workout becomes a note to self. | T3, T13a, T13b |
| D12 | Mockups before the build? | No. Build, and the owner judges after. | every row |
| D13 | A sign-up confirmed on a full week? | Let in automatically when places open, oldest first, and emailed. Changes the "no waitlist" default. | T1a, T1b |
| D14 | Where do money asks show for staff? | Under Needs you on the coach's Today, and as a filter on Clients. | T14a, T14b |
| D15 | Do trainees leave the coaching numbers? | No. They stay counted, and get a line of their own. (Recommended: coached people only.) | T15 |
| D16 | A trainee pays cash at the gym? | Staff book the plan and record the payment in one step, with no ask. | T14a, T14b |
| D17 | May the Owner void a receipt recorded by mistake? | Later. Not in this plan. | none |
| D18 | A calculator for the training max? | Yes, the coaches' one. Nothing is suggested from the log. | T16a, T16b |
| D19 | The same sign-up fix for coaches? | Yes. | T2c |
| D20 | May a waiting client remind the owner? | Yes, at most once a week. | T22 |
| D21 | In a coach's space, a workout a client left open when their plan ran out? | The client may finish it: no new sets, nothing new started. The coach can then cancel the program. A coach closing it was the other way, not chosen. | T16c |

### The owner's, 2 December 2026

The coachless review's questions, asked on its page with a recommendation each (the builders' text is
`plan-final.md` section 7). Round 1 opened phase A. Round 2 was answered the same day but for Q2. Phase B waits for
Q2, and for one more question on what Free, Pro and Max each hold of food (the owner's note on Q1).

| # | Question | The owner's answer | Rows |
| --- | --- | --- | --- |
| Q3 | What are the paid tiers called? | Free · Pro · Max, with "TB Gym's programs" under Pro and "coached by TB Gym" under Max. `ProPlus` stays the code's name, with one source of names on every screen and in the server's sentences. The app's maths goes inside Pro once it is built. Changes the tier names of 11 November. | CX02a1, CX02b, T15, CX03a, CX03b, CX06a, CX16b |
| Q5 | How visible is the door on the homepage? | A line under the hero, "Training on your own? *Start free* →"; "Train on your own, free" last in the Menu; the facts sentence "Have a coach? They send you the invitation. No coach? Train with TB Gym, free."; no program, price or Max on the homepage. Replaces D7's homepage line; sign-in keeps D7's note. | CX06b |
| Q8 | Staying signed in? | On the password page, "Keep me signed in on this phone", shown ticked, with "Not your phone? Untick this.": 30 days. What TB Gym keeps on a phone is stored under the account and wiped at sign-out, at Sign out everywhere, when a session is found to have ended and when another account signs in. Changes CLI-019. | CX05b, CX08a, CX08b |
| Q14 | Ramadan this year? | Yes, as recommended: an opt-in "I'm fasting" switch, kept on the phone, shipped before about 8 February 2027; its iftar and suhoor plate only if Food is open by then. CX38 moves up: the date, not phase B's open questions, decides when its row is written into section 0. | CX38, moved up |
| Q1 | Food on Free? | Yes, with limits, so Pro and Max are worth more: perhaps calorie logs alone on Free. Later, a paid macro calculator from a photo of a meal, never on Free. The recommendation had no numbers, so what each plan holds is asked again before phase B. | phase B |
| Q4 | The plate in the dock? | As recommended: START on training days (a tap opens the day and never starts it), the next day's letters before the first workout, a dinner face with food drawn on it and SAHTEIN on rest days after it, a full ring when the week is done. | phase B |
| Q9 | Body data only after a yes? | As recommended: weigh-ins, measurements and photos are kept only after the person's explicit yes at the first one; TB Gym's coach sees them as D6 decided, and the yes says so. | phase B |
| Q2 | A person in the product? | Not answered yet; needed before phase B. | phase B |

**The lawyer.** The owner does not wait for the lawyer (2 December 2026): where the coachless plan opened a feature
only after the lawyer's written word (Food, under Q1), it opens once it is built, and the lawyer's reading adjusts it
afterwards. No chat writes legal wording all the same (AGENTS.md): consents, terms and Q9's yes are the owner's to
publish, and a feature that needs one waits for that text. A house setting still starts empty, and the owner fills
it to turn its feature on.

### Numbers the admin enters

Every number is a house setting, empty until the platform admin fills it (CLI-023), never a constant.

| Setting | Row | The owner's number | Empty means |
| --- | --- | --- | --- |
| Routines on Free | T10a | 3 (D9) | Routines are switched off |
| Exercises of one's own | T11 | 7 (D4) | The feature is switched off |
| Contact WhatsApp | CX02a (was T13a) | The owner's | No contact is shown |
| WhatsApp hours | CX02a | The owner's | The number shows alone |
| Days a Max offer is kept | T20a | The owner's | An offer has no last day |
| Days an unpaid ask is kept | T20a | The owner's | An ask never runs out, as today |
| The Whish account's name | T19 | The owner's | Nothing is shown under the number |
| A trainee's photo allowance, and all trainees' photos together | T23 | The owner's | Today's allowance |
| Sign-ups a week, the age, Progress's window, the Whish number, Max's places | built | The owner's | As today |

### The lead's calls

Technical and security choices, and product details no answer above settles. Each is built as written, and
each is the owner's to overturn.

| # | The call | The other way | Row |
| --- | --- | --- | --- |
| L1 | The password is chosen after the email is proven, and the documents are accepted at that same step. | Keep the password on the form and throw it away at confirmation: two wasted fields. | T2a, T2b |
| L2 | One account unit for body weight and lifts, asked once and remembered. | Keep asking in every workout (TRN-016 as written). | T4 |
| L3 | Sign-up stays closed while the exercise library is empty. | Only warn on the House page. | T4 |
| L4 | A confirmed, waiting sign-up is kept 90 days. | 14 days, or for ever. | T1a |
| L5 | The day a workout was done is the day it started, and a late session shows that day in every coaching space. | The house only. | T8 |
| L6 | A record's strength counts 1 to 30 reps, more as 30, and effort does not enter it. | Stop at 12 reps, as Strong and Boostcamp do: the owner's own example has 15. | T12a |
| L7 | A set with no weight gets "Most reps". | No record for exercises done with no weight. | T12a |
| L8 | The first workout with an exercise is the starting line, with no mark. | A mark on the first set ever. | T12a |
| L9 | The old list of bests at each rep count goes. | Keep it as a quiet table, as Hevy does. | T12a |
| L10 | Past the routines cap nothing is locked; only saving a new one is refused. | Lock the ones over the cap (decision 27's first reading). | T10a |
| L11 | A removed exercise of one's own is archived and frees its place. | It keeps counting. | T11 |
| L12 | A trainee may stop a program, and a stopped block does not open the next. | No stop: a wrong choice holds its dates. | T16a |
| L13 | A workout left open under a stopped plan is finished by the trainee, never closed for them. | Start closes it. | T16a |
| L14 | Seven spare days is a named constant, and the app warns, never refuses. | A house setting; a refusal. | T16a |
| L15 | The player asks "Is that right?" before a load more than twice last time's. | No question. | T5 |
| L16 | Notices follow the trainee's email switch, and none promises a time. | Email "booked" to everyone. | T13a |
| L17 | The contact is a house setting, not the website's number. | Reuse the website's WhatsApp number. | T13a |
| L18 | Booking in one step closes the trainee's open ask of that tier. | Leave it open. | T14a |
| L19 | No Max offer or booking while the house has no Coach. | Allow it. | T20a |
| L20 | One mailbox takes one place a week, worked out for Gmail, Proton and Fastmail only, whose own help pages say a tag reaches the same mailbox. | No rule at all, which OWASP's advice leans to; or every domain, which is unsafe. | T2a |
| L21 | The first run asks three things. "Days a week" waits. | Ask it now: no field holds it and nothing uses it. | T4 |
| L22 | The starter program leads a new trainee's Today. | "Start a workout" leads. | T17 |
| L23 | The house's numbers page is for its staff, not the platform admin. | The admin's House page. | T23 |
| L24 | No kit-wide danger button; the closing dialog styles its own. | A new kit variant, which reaches coaches' dialogs. | T2b |
| L25 | The password rule drops the four kinds and checks a list of common passwords. The length stays 12. For coaches too. | Keep the four kinds; or NIST's 15 characters. | T2a |
| L26 | Confirming the email with a new password signs the person in. | Send them to sign-in, as OWASP advises after a reset: one more step. | T2a |
| L27 | An email goes out when a password changes. | None, as today. | T2a |
| L28 | An unpaid ask can run out after a number of days the admin sets. Empty keeps today's "never". | No setting. | T20a |
| L29 | The Whish account's name shows under its number, so a trainee can check it before sending. | The number alone. | T19 |
| L30 | A paused plan counts as a plan that is not running: a coach's client may finish an open workout during a pause, as a house trainee may. | The client waits until the plan resumes. | T16c |
| L31 | That workout is shown as logged, without the coach's numbers or notes, on the past workout's page and not in the player. | Send the whole workout again, though Training is closed. | T16c |
| L32 | Finishing it never completes the block, so the coach can still cancel it and free its days. | Complete the block with its last session: a completed block cannot be cancelled. | T16c |
| L33 | Voiding an invoice of the house with a new invoice is refused (409 `house_not_billed`): the house is never billed (PBL-013), so a void alone corrects it. | Allow the new invoice and void it again. | T18 |
| L34 | Only the house's Owner reads the first weeks: a Coach's own slice would leave out everyone who left, since a released record names the Owner, so it could only flatter. | The whole house for the house's Coaches too. | CX23a |
| L35 | The player's words follow two rules: "Your gym's plates: kg or lb" for every client, since the unit question is shared (CX01); "Weight", "How hard", "Reps you had left" and the thigh words in TB Gym's own space only, since a coach's client keeps their coach's words (CX03b). | One rule for both: every client, or the house only. | CX01, CX03b |
| L36 | In the intake's height and weight boxes a unit switch empties the box and never converts: the app cannot tell a switch that fixes a label from one that wants a conversion, and a starting weight is one the person cannot correct. | Convert, with a named rounding. | CX45b1 |
| L37 | A new or changed phone needs 7 to 15 digits (an optional + first; spaces, dashes, dots and brackets between), on the intake and on Invite a client. A stored phone that breaks the rule stays until someone edits it, and never stops a save of another answer. | A database check, after the stored rows are cleaned. | CX45b1 |

### The owner's own steps, no code

- Fill no sign-up setting before T2a and T2b have shipped. `docs/GO-LIVE.md` keeps the order.
- Sell Pro+ at least a week longer than the longest block (D2). The app warns when an offer does not.
- In Plans you sell, rename the house's Pro+ plan "Pro" (CX03a; Q3). The screens name the tier Pro from one source,
  but a plan's own name is data staff type, which the app never renames.
- In the house's Settings, name the space "TB Gym" and upload its logo: data only. Since CX03b2 a trainee no longer
  reads the space's stored name on Today, Me or Password and security (Me's card shows the logo beside the plan's
  name, and leaving says "Leave TB Gym"); staff, the space switcher and emails still read the stored name.
- Write what a month of Max holds before Max opens (the notes plan, line 1342). Every promise found elsewhere
  is weekly or better.
- The lawyer: the consumer terms; the age sentence; the who-can-see sentence (D6); the closing dialog's
  promise; the health consent on Max; whether a calorie-counted meal plan needs a licence.
- The trainer partner: read the training-max sentence (T16b); write "who it suits" and "What trainees read
  about it" for each program; pick the starter program (T17).
- Whish, before any trainee pays. Open a corporate account: Whish's terms keep a personal account, and its
  payment link, for non-commercial use, and the link is paid by card at 3%. Make one test transfer to see
  what the sender's receipt shows. Ask Whish in writing whether a note can go with a transfer, and what Whish
  Pay costs and sends back. Empty the balance before its USD 30,000 limit. Section 5 has the pages.
- Say when TB Gym checks its Whish account (for example "every evening"), so My plan can say it. Until then
  no screen promises a time.

### Left out, and why

- **Voiding a receipt recorded by mistake** (D17: later). Until then: for the wrong trainee, cancel the plan
  with a reason that names the mistake, then book the right person; that month's money and plans sold stay
  one price too high. For the right trainee on the wrong day (Pro+ only): cancel, then start a zero-price
  Pro+ option of the same length on the right day, before a program is started.
- **A weekly recap, reminders and a streak.** Nothing calls a trainee back today. A recap needs email words,
  and push needs a service worker the app does not have. After the test.
- **Closing a forgotten workout by itself** (LiftLog and openGym do). Discard removes the trap. Later, if
  testers leave workouts open.
- **A table of bests at each rep count.** Only if coaches ask.
- **Pictures on the public page.** T24 gives the demo's house real screens to photograph.
- **"Days a week" in the first run.** No field holds it and nothing uses it.
- **The app's maths inside Pro** (decision 32; the owner's Q3 of 2 December 2026 renamed Pro+ to Pro and put the
  maths inside it). When it is designed: a few routines free, unlimited ones paid, as the others do.
- **A coach closing a client's abandoned workout.** D21 chose the client finishing it (T16c). Two cases
  stay as today: a blocked client's open workout, and a released client's. Later, if coaches ask.
- **WebP on the server**, a unit for each exercise, warm-up sets, a kit danger button.
- **A plan whose days start at the first Start, refunds and credits.** Money rules (D2's other ways).
- **Part payments, and money that matches no ask.** A part books nothing (SUB-008), and nothing records
  money that could not be matched: staff sort it out on WhatsApp. Recording it would be a new money rule.
- **A picture of the receipt with "I've paid".** The trainee already gives the name and number they sent
  from, and staff book only on what the Whish account itself shows. A picture can be faked.
- **Whish Pay**, a checkout that confirms a payment by itself: Step 5 of the notes plan, once Whish has
  answered.
- **Exporting the trainee list.** Not asked for.
- **The asking words on Membership** ("Your Pro request", "confirms", "Free stays yours"; the coachless plan's
  3.8). CX27 and CX28 write them with the pay sheet they redraw (phase D). Until then the page and the notices keep
  T13a's ask words; the row that changes them publishes version 2 of the booked and closed notices, so the bell and
  the page agree.
- **What a trainee's answers are for.** T15 drops the staff's "Setting up is not finished" card for a trainee off
  Max, and the coachless plan's CX13 (phase B) replaces a trainee's own set-up form with four questions: CX13
  keeps the two in step.
- **Samsung Internet and real phones** (the coachless plan's default 15 and its risk 7). The chats check in Chromium
  alone, by keyboard and at 200% text. Samsung Internet, iPhone Safari and a small Android phone are the owner's look
  at the end of the phase, and T24's pass.
- **The workout picker on a phone on its side** (CX45a; gym-floor's step 15). Nothing is cut: the list scrolls under
  a search kept in reach. Its room goes to the kit's sheet frame, its title bar and the footer holding Done
  (`ui/modal-surface.ts`), which every sheet shares, coaches' too: a shorter frame on a short screen is a question for
  the UI plan's kit, not a player slip.
- **"Email me the link" below a 640 px phone's fold** (CX45a; gym-floor's step 15 read it as "Create account"). Not a
  fault: the sign-up form holds four fields, the date's help and the button, the keyboard covers half the screen from
  the first tap, and nothing is cut or covered. It is a long form that scrolls.

### Waiting for the owner

Rows add their lines here: the row, the question, what was built, the other way, a recommendation.

- **T2a1 · the document ids stay on the sign-up request, for someone signed in.** The row says the ids leave the
  request. Someone already signed in joins at once and never passes through a confirmation link, so without them a
  signed-in join (and T1b's "accept them on the sign-up page to finish") could not accept a document published for
  trainees. Built: `legalDocumentIds` stays, read only from someone signed in; from anyone else it is ignored and
  nothing is recorded. The other way: remove it, and ask a signed-in person's documents on a page of their own.
  Recommendation: keep.
- **T2a1 · the notice's limit and subject.** The row gives the notice's words but no limit and no subject. Built: one a
  day per account (the words never change, and a stranger must not use the form to fill somebody's inbox), counted
  under the account's lock, and the subject "Somebody tried to sign up with your TB Gym email". The other way: the
  confirmation link's own limit (one every two minutes, five a day). Recommendation: keep.
- **T2a1 · signing in before opening the link.** A person who signed up has no password until they open the link, so
  signing in first answers "Email or password is incorrect." rather than "Confirm your email before signing in." Built:
  as that; saying "confirm your email" whatever password is typed would tell a stranger that an account waits there.
  The other way: say it for any password. Recommendation: keep; T2b's "Check your email" and sign-in's "Waiting for a
  confirmation email? Send it again" (T1b) are the way back.
- **T2a1 · the list of common passwords (for T2a2).** The row says "a bundled list of the 10,000 most common
  passwords". The usual list of 10,000 (SecLists' `10k-most-common`) holds only 10 passwords of 12 characters or
  more, which the length rule already refuses otherwise. Prepared for T2a2: the 10,000 most common passwords of 12 to
  128 characters, in rank order, from the same collection's ten-million list (MIT licence). The other way: the literal
  list. Recommendation: the prepared one.
- **T2a1 · a second address of one mailbox.** Built: its page reads the week as full, with the day the next week
  starts (the waiting screen's "Your place is waiting"), and it is let in the next week, keeping its turn. The other
  way: refuse the second address at sign-up. Recommendation: keep; refusing it at the form would tell a stranger that a
  mailbox has a place.

- **T2a2 · the rule's words, and what "the email's name" is.** The row gives no words for the refusals and does not
  say which part of the address counts. Built: "This password is too common and easy to guess. Try a few words together.",
  "Your password can't contain the first part of your email address." and "Use at most 128 characters."; the email's
  name is the whole part before the "@" and before any "+" tag, looked for when it has 4 characters or more (a shorter
  one, such as "lea", sits inside ordinary words), never the domain and never split on dots. The other way: other
  words; or the name's pieces split on dots and dashes, which refuses more (a first name alone). Recommendation: keep.
- **T2a2 · five screens still say "with upper, lower, number, and symbol".** Built: no screen changed, since the row is
  the server's. The screens check only the length, so nothing they send is refused for its kinds; they ask more than the
  rule. The five are the trainee sign-up form (whose password moves to the confirm page in T2b), reset password,
  Password and security, an invitation's acceptance and a coach's registration. The words live in three places: each
  screen's `help` attribute, the field error in `newPasswordReasons` (`features/auth/auth-reasons.ts`, with a comment
  that "the server also checks the character mix"), and Password and security's own copy in `passwordErrors()`
  (`features/account/account-security.ts`). The other way: change them in this row. Recommendation: T2b gives all five
  its sentence "At least 12 characters. A few words together work well." (the sign-up form's on the confirm page) and
  rewrites both error copies and that comment.
- **T2a2 · the changed-password email has no daily limit, and is queued after the password is saved.** Built: one a
  change, queued once the change is saved, outside its write (the Identity module holds no database transaction), so a
  failure between the two loses the email, never the change. The other way: one a day, as the sign-up notice; or one
  transaction through a new contract of Infrastructure's. Recommendation: keep: only the password or the mailbox can
  cause one, and both routes are rate-limited.

- **T2b · a coach's link waits for a tap too.** The row says the confirm page no longer confirms on load; a coach's
  link asks no password until T2c. Built: such a link shows "Confirm my email" alone, and one tap confirms it and shows
  "Email confirmed" with "Continue to sign in", as before; the two live coach specs tap it. The other way: confirm a
  coach's link on load until T2c. Recommendation: keep; a scanner that opens links confirms nothing, and T2c replaces
  the tap with the password.
- **T2b · words the row did not give.** Built: "Checking your link…" while the link is read; "This link couldn’t be
  checked. Check your connection and try again." with "Try again" when it could not be; "Confirming…" on the button;
  "Your account can't be confirmed yet:" over the page's own reasons. On a server with email off the sign-up's answer
  now says "This server sends no email, so the link that finishes signing up can’t reach {email}." (it said the account
  was created, which the one answer can no longer say), and "Check your email" drops "The link works for one day.
  This week’s places go to the people who open their link first." for the row's three sentences. The other way: other
  words, or keep the dropped line. Recommendation: keep.
- **T2b · the five screens' words, as T2a2's line recommended.** Built: the trainee confirm page, reset password,
  Password and security, an invitation's acceptance and a coach's registration say "At least 12 characters. A few
  words together work well."; a short password is told "Use at least 12 characters. A few words together work well.";
  a password over 128 characters, a common one or one holding the email's name is refused by the server alone, in its
  words. The other way: a 128 check on each screen too. Recommendation: keep.
- **T2b · a signed-in form whose session ended.** The server answers it as a visitor's (202, not joined), and for the
  account's own confirmed email it stores nothing and sends the owner T2a1's "Somebody tried to sign up" notice, so the
  person gets that notice about themself. Built: the page reads the session again and, signed out, says "You were
  signed out, so this form now creates a new account. To sign up with the account you have, sign in again." rather
  than "Check your email". The other way: read the session before every signed-in send, one more request each time.
  Recommendation: keep; it happens only when a session ends while the page is open.

- **T2c · the coaches' notice: its words, its limit and its link.** The row says "the same single answer"; the trainees'
  notice names Train with TB Gym, and no account can open a second space. Built: a notice of its own,
  `RegistrationAttempted`: "Somebody tried to register with your TB Gym email" / "Somebody tried to create a coaching
  space on TB Gym with this email, which already has an account. If it was you, sign in with it, or reset its password
  from the sign-in page:" (the sign-in page's link) / "If this wasn't you, ignore this message.", one a day per account,
  counted apart from the trainees' notice. The other way: the trainees' notice for both, or none. Recommendation: keep.
- **T2c · a second form for an address still unconfirmed keeps the first form's space.** The trainees' form replaces a
  waiting sign-up's name and date of birth with the latest; for a coach that would rename an owner and a space. Built:
  nothing stored, the link sent again; the confirmed coach changes the space's name and region in Settings and their
  own name in My profile. The other way: replace the space's name, region and the owner's name with the latest form's.
  Recommendation: keep.
- **T2c · every unconfirmed account chooses its password with its link, a coach's from before T2c included.** Built: a
  coach registered before T2c and never confirmed is asked a password on the link's page like everyone else; the one
  typed on the old form stops working (T1a's line above names that hole). The other way: keep such an account's
  password and its one tap. Recommendation: keep; no such account exists outside test copies yet.
- **T2c · an invited person who confirms an account somebody else's form made gets what that form stored.** Built as
  the row says ("told to confirm it first"): confirming a stranger's coach registration makes the person the Owner of a
  space the stranger named (renamable in Settings), and a stranger's trainee sign-up gives them a house place and asks
  the house's documents. The other way: let the invitation's own link, which proves the mailbox too, confirm the account
  and leave the stranger's space and sign-up behind: a second confirmation path. Recommendation: keep until it happens
  once; it needs a stranger to type the invitee's email before the invitee opens their invitation.
- **T2c · words the row did not give.** Built: on the coaches' form "We email you a link to confirm your address. You
  choose your password there."; its refusal fallback "Your coaching space could not be created."; on an invitation
  "{email} has an account that isn't confirmed yet. Open the confirmation link we sent to it and choose your password
  there, then come back to this invitation." with Send the link again and "I've confirmed it", which, pressed before the
  link is confirmed, says "It isn't confirmed yet. Open the link in the email, or send it again."; the server's sentence
  "This email has an account that isn't confirmed yet. Open the link we emailed to confirm it, then open this
  invitation again."; the coaches' answer uses T2b's three sentences and its email-off words. The other way: other
  words. Recommendation: keep.

- **T3a · the profile is asked again whenever a client screen opens.** The row says the store "reads the own profile
  once" for each space. Built: one place holds it and screens opening together share one read, but each screen asks
  again when it opens, as each did before T3. Read once, a trainee whose Max ended while the app stayed open was told
  "Waiting for a new coach", and one whose Max began still read Self-directed. The other way: once per space, as the
  row says, until a reload or a change of space. Recommendation: keep.
- **T3a · what a screen shows while the profile can't be read.** Built as the row says for its four screens: Today
  "Couldn’t load today. Try again to check your workout." with its existing Retry, Training "We couldn’t load your
  training." with Try again (and the finished workouts below it, true for anyone), the player its "Your workout
  couldn’t be loaded" / "Nothing you logged is lost." with Try again, the exercise page "We couldn’t check if you can
  start a workout here." with Try again. Training draws nothing else then, so a coach's client with a running program
  waits for Try again too. The two screens the row does not name stay as they were: Me shows no card, and the
  programs page keeps Free's words. The other way: draw a coach's client's program and leave out only what depends
  on who reads; a Try again on Me and on the programs page. Recommendation: keep; the read rarely fails, and nothing
  is guessed.
- **T3a · Today's button still says "Retry".** The row keeps Today's existing sentence, which ends "Try again to check
  your workout"; the other three screens say "Try again". Built: "Retry", unchanged, for the day's read and the
  profile's alike. The other way: "Try again" on Today too. Recommendation: T3b says "Try again" there, true for
  every reader.
- **T3a · the payment notice speaks as TB Gym too.** Section 2's build 7 names three notices; appendix A names a
  fourth, "It starts once TB Gym has your payment.", whose cause is E7 (T14a). Built: it, with the other three, by the
  same queue-time choice; T14a still owns the rest of E7. The other way: leave it to T14a. Recommendation: keep.
- **T3a · the removal email's last line.** Appendix A gives "contact the people who run it"; after "Your TB Gym
  account" the "it" reads as TB Gym. Built: "If you think this is a mistake, contact the people who run that coaching
  space." for everyone. The other way: appendix A's words. Recommendation: keep.
- **T3a · notices that still say "your coach" to a trainee (left out, outside the row).** Appendix A lists four
  notices; a trainee nobody coaches can still get five more in a coach's words: "Your coach shared {weeks}" and
  "Your coach updated {weeks}", "Open Today to see what your coach has set up for you.", "ask your coach to renew it"
  (a plan ending soon or ended) and "Your coach set up your next plan". Built: nothing; CLI-026 and ADR 0041 name the
  four that changed. Recommendation: give them TB Gym's words in T13a, which tells the trainee about their plans, by
  the same `traineeWording` flag.
- **T3b · the closed reasons appendix A does not word.** Appendix A words three of Training's closed reasons for a
  trainee. Built: the others keep their meaning without a coach ("Your plan hasn’t started yet.", "Training isn’t
  part of your plan.", "Your plan is paused.", "Your plan was cancelled.", "Training opens once TB Gym has your
  payment.", "You no longer train with TB Gym, so training is closed."), Today's rows the same without a full stop,
  and while the profile can't be read words naming neither a coach nor TB Gym ("Your access is paused.", "Your plan
  has ended.", "Your plan is waiting for payment."). A Max trainee reads them as a trainee, as the appendix says, and
  the refusals of a workout of one's own use the same words. The other way: one sentence for every reason but three.
  Recommendation: keep.
- **T3b · D6 on the photo sheet.** Build 3 puts the D6 sentence in place of "Your coach can see these photos.";
  appendix A gives "TB Gym’s coach can see these photos. …". Built: build 3's, then "If you remove one later, it
  disappears from their view."; the other four photo lines say "TB Gym’s coach" for "your coach". The other way:
  appendix A's. Recommendation: keep, and let the appendix follow.
- **T3b · a Max trainee waiting for a coach.** Built: Training with no program says "TB Gym will give you a new coach,
  who will put your program here. Until then, start a workout of your own." (read from `/me/coach` answering 404, as
  Today reads it), the programs page says the appendix's line, and ", and your coach sees that" and Training's
  "Message your coach" show only to someone who has a coach. Not built: in the player such a trainee still reads the
  coach's note words, though nobody is told, and Today still says "Your coaching space will give you a new coach…".
  Recommendation: T21 (Max's first day) words the three alike.
- **T3b · a trainee's own workout keeps its note words.** D11 names a program's workout. Built: a workout of one's own
  keeps "Workout note", "Save note" and "Workout note added." with no line under the box; on Max it adds "Your coach
  isn’t told about notes on your own workouts.". The other way: the D11 line and "Note saved." on every trainee note.
  Recommendation: one note vocabulary in T9c, which reworks workouts of one's own on screen.
- **T3b · who wrote a note, where appendix A does not say.** Built: Training's finished workouts name a staff note's
  author "TB Gym" to a trainee, as the player does, and "Coach" while the profile can't be read; Progress says "Added
  by a coach" then. The other way: "Your coach" for everyone. Recommendation: keep.
- **T3b · the empty library and the meal card.** Built: under its heading "No exercises yet" the library says only
  "TB Gym adds them, so check back soon." (the picker, with no heading, says both). Progress's meal card says "Meal
  plans come with Max." to a trainee for every closed reason but a platform block, so a trainee whose Max is booked
  but not yet paid, or paused, reads it too where the old card named that state. The other way: the appendix's words
  for a plan without meal plans only. Recommendation: keep; T13b can name a booked Max's state on My plan.
- **T3b · leaving TB Gym's space.** Appendix A ends "… You can sign up again later, as a new person.". Built: that
  only once the person's access is read and the house has not blocked them; otherwise "TB Gym keeps your record and
  can invite you back later." (CLI-009: someone who left while blocked may not sign up again). Recommendation: keep.
- **T3b · words while the profile can't be read.** Built, each true for anyone: the photo lines' "only you can see
  …", the share card's "{name} · trains with {space}" and its note "Only you can share this.", the inbox's trainee
  sentence, the profile's "Your details and answers. Change anything with Edit.", and the intake's "A few details
  about you." and "So you can be reached about your plan." (the intake draws only once the profile is read). The
  other way: a coach's client's words until the read answers. Recommendation: keep.
- **T3b · "Email me about my plan" reaches staff.** Appendix A says "for everyone", and the box is on every member's
  settings, so coaches read it too. Recommendation: keep; T13a can hide it from staff if it reads loosely there.
- **T3b · a coach's words a trainee can still read (left out, outside the row).** Today's "Coach’s note:" on a
  program's workout, Training's "Your coach hasn’t shared this week yet" and the player's "Your sessions will appear
  when your coach shares them." can reach a trainee on a program; the server's "None of that workout's exercises is
  in the exercise pool now." and the house's three `/train` refusals still carry the old words (the web shows its
  own); the programs page keeps Free's words while the profile can't be read (T3a's choice). Recommendation: the
  program words in T16b, the two server sentences in T9a.
- **T4a · a sign-up proven while the library is empty.** The row closes sign-up while the house's library holds no
  exercise in use; it does not say what becomes of a form sent while open whose email is proven after the last
  exercise was archived. Built: it waits, as one proven into a full week or a closed sign-up does, and the Worker lets
  it in once an exercise is back in use, oldest first and emailed (D13's way). The other way: let it in at
  confirmation, since it was sent while open, to a library with nothing to log. Recommendation: keep; it happens only
  if staff archive the whole library.
- **T4a · words the row did not give.** `platform-admin house set` on a space whose settings stand but whose library
  is empty says "Its settings from an earlier mark still stand, but sign-up stays closed until its exercise library
  holds an exercise in use.", and with nothing filled "Sign-up stays closed until the platform admin fills the house's
  settings and its exercise library holds an exercise in use." The House page's count of documents is what someone
  new is asked; a person who already holds a TB Gym account and accepted the platform's documents is asked fewer. The
  other way: other words, or a count per person. Recommendation: keep.
- **T4b · who is asked the first run.** The row says "a trainee's Today". Built: every trainee of TB Gym's own space
  (Free, Pro+ and Max) while the profile is not started, never a coach's client. The other way: Free and Pro+ only,
  since a Max trainee's coach asks in My profile. Recommendation: keep; the two answers help TB Gym's coach too, and
  My profile then carries on from them.
- **T4b · the first run's words the row did not give.** Built: the heading "Three quick questions", the lead "You can
  change these later from Me." (the unit lives on Me, the answers under Me › My profile), "Pick an answer, or choose
  Not now." on Save with nothing picked, and "Your answers aren’t saved. Try again." when a save fails. A unit picked
  alone is saved to the account and puts the card away on that device, as Not now does, since only an answer moves the
  profile on. The answers are stored as their words, which the coach's sheet and My profile read as written. The other
  way: other words, or Save disabled until something is picked. Recommendation: keep.
- **T4b · the homepage's link is for visitors.** The row puts "No coach? Train with TB Gym" in the homepage's footer and
  on sign-in while sign-up is not closed. Built: the footer shows it to a visitor only (someone signed in reads Back to
  Today); sign-in shows it whenever sign-up is open or full, since /train then says when it opens again. The other way:
  the footer for everyone, or both only while open. Recommendation: keep.
- **T4b · the House page's words the row did not give.** Built: the lede's third condition ("…and its exercise library
  holds an exercise in use."), a third tile "Exercises in use" with "In the house’s exercise library", "People who sign
  up are asked to accept 1 document." for one, and, when the settings are unfilled and the library is empty too, the
  settings' sentence followed by the library's. The other way: other words. Recommendation: keep.
- **T4b · Me before anyone chose.** Me's Weights shows kg on an account that never chose (its untouched default, which
  body weight does start in), and pressing kg there sends nothing, while the player opens on neither; the person is
  asked once, in the player or on the first run. Any first pick in a workout becomes the account's, a coach's client's
  too (L2), so a client who taps lb once then reads body weight in lb. The other way: Me shows neither until a choice,
  or only a trainee's pick is kept. Recommendation: keep; it is one unit, asked once, as L2 says.
- **T5a · where the player opens when nothing is left to log.** The row says "the first exercise with a set still to
  log". Built: an exercise with no set yet counts as work left too, and when every exercise is logged the player opens
  on the last one, where Finish is the accent. The other way: open on the first exercise then. Recommendation: keep.
- **T5a · the far-off weight asked once.** The row asks before a load more than twice last time's heaviest set and 10
  kg or 20 lb above it. Built: as that, in the load's own unit; nothing is asked when last time held no weight above 0
  in that unit, nor when a set already logged on the exercise in this workout holds that load or more, so set 2, which
  now starts from set 1, is not asked again. The other way: ask on every set over the line. Recommendation: keep.
- **T5a · where Finish sits beside Next.** The row gives one accent button after the note. Built: the last row reads
  Previous exercise, Finish workout (grey) and Next exercise → (the accent), so the accent always ends the row; on the
  last exercise Previous and Finish (the accent). This changes coaches' clients' player too. The other way: Next, then
  Finish grey after it. Recommendation: keep.
- **T5a · "Same as set 1" only for an exact copy.** Built: the line says it while the boxes hold the set above's reps,
  weight and unit; a set whose copy lost its weight to another unit (reps only) reads "Last time —". The other way:
  "Same as set 1" for a part copy too. Recommendation: keep; the line then never claims what the boxes do not hold.
- **T5b · a logged set's unit when it is edited.** The row captions a logged set's box from its own unit. Built: a set
  logged with a load keeps that unit when edited, in its caption, its ± step and what ✓ sends, so the workout's kg or lb no
  longer changes it and a load logged in the wrong unit is corrected as a number in that unit; a set logged with reps
  alone has no unit of its own, and a load typed into it follows the workout's choice. This changes coaches' clients'
  player too. The other way: an edit takes the workout's unit and the caption turns with the first key. Recommendation:
  keep; nothing is converted, and T9b's correction of a finished workout can carry a unit if testers ask for one.
- **T5b · where the thumb sizes go.** The row names the kit's touch field, the picker's Done, Try again and Show more
  exercises, Training's Carry on and the confirm dialog's buttons on client screens, with Progress's sheets touch only
  outside the coach's view. Built: the touch field on every box of Progress's sheets on the client's side (weight,
  measurements, the start weight, "Something else") and on Your maxes; 48 px answers in the dialogs of the player,
  Training, TB Gym's programs, My profile and Progress on the client's side; both of the picker's Try again buttons. Not
  built: the boxes of other client screens (My profile's sheets, check-in, nutrition, messages), and the dialogs of the
  screens coaches share (Password and security, Notifications, the intake), which keep 14 px text, so an iPhone still
  zooms there. The other way: every box a client types in, now. Recommendation: give the rest to T6 or T24, screen by
  screen, as it needs each screen's coach and client split.
- **T5b · where × goes, and its words.** Built: back to Training, its address as it was, or to the exercise page the
  player was opened from, read when the player opens; from Today, any other page, a reload, a link or after a space
  switch, to Today as before. Its words for a screen reader: "Back to Training", "Back to the exercise", "Back to
  Today". The finish screen's Back to Today is unchanged. The other way: the browser's Back, which leaves a reloaded
  player nowhere to go. Recommendation: keep.
- **T5b · the weight box's most on the two correction sheets too.** The row binds `max` on Log weight and Your maxes.
  Built: also on Correct weight and Correct start, the same box with the same words. The measurement boxes keep no
  `max`. The other way: the two sheets named only. Recommendation: keep.
- **T6 · which ranges a reach covers.** The row says Progress on Free "offers only the ranges its reach covers". Built:
  4 w from 28 days, 12 w from 84, All only beyond 84 days (at 84, All would show what 12 w shows), and no switch with
  fewer than two, so the review's 30 days, and any reach from 28 to 83 days, show no switch and the whole reach. A range
  pressed before the reach shrank (a plan ended, the house's number changed) falls back to 12 w. The other way: also
  offer a range a little longer than the reach, which then shows the whole reach under its name, as before.
  Recommendation: keep.
- **T6 · a card with no demo beside one with a demo.** The row makes the library's card with no demo a row with a
  2.75rem square of its letters. Built: where it shares a line of the grid with a card a demo tops, it keeps the line's
  height, its square and name in the middle, so the grid stays even; on a line of cards with no demo, and at 200% text
  in one column, the cards are short. The other way: a short card at the line's top, the grid ragged. Recommendation:
  keep.
- **T6 · Your entries' sentence keeps no link.** The row ends Progress's reach sentence with "See My plan.", linked to
  `/plan`. Your entries says the same reach in its own sentence (PRG-015) and was left as it was. The other way: the
  same ending there. Recommendation: add it, one line, with the next row that touches Your entries or in T24.
- **T6 · when Today reads again, and what waits.** Built: when the page comes back into view or out of the back-forward
  cache more than a minute after the day was last drawn, and on the 15th minute while it stays in view; once 15
  minutes have passed, a read that failed is asked again each minute. Nothing reads during the first read, a Try again, the day's failure
  line, a start or the card opening into the player. While focus is on a button or link inside the day's card its
  answer waits (and the week with it, when the day moved), so nothing is rebuilt under the person's hand, and it is
  read again once focus leaves; on the card's heading, where the page itself puts focus (the first run's end, Try
  again), the day is drawn and a new card's heading takes focus over. The day's whole name comes first in each day's hidden line ("Monday: 1 workout done"). Not read again: the
  plan's ending, the coach, the profile, Also today and the coach's message, so a plan that ends overnight still shows
  until the next visit. The other way: read those too. Recommendation: keep for now, and read the plan's ending again
  with T13, which tells the trainee about their plan.

- **T7 · a lift with no words when the program was given keeps none.** The row says the first copy wins. Built: the
  program keeps a copy of every lift it holds, a copy with no words too, so a coach who writes a lift's instructions
  after the program was given does not reach that program; the next program given copies them. The other way: let a
  lift's first words in when its copy holds none. Recommendation: keep for now, and add a coach's "update how-to" on
  the program with T16 or later if coaches ask.
- **T7 · which programs got a copy when T7 shipped.** Built: programs running or still to come (not finished or
  stopped, ending after today in their own calendar) were given the library's words as they read that day, which no
  client had seen before; a finished, stopped or ended program got none and shows no fold. The other way: every
  program, finished ones too. Recommendation: keep.
- **T7 · the picker's info button.** Built: while one listed exercise has instructions, every row keeps the 48 px
  place, so the cards line up; several rows may be open at once, so opening one never moves the rows under the
  finger; under large text on a phone the button and the thumbnail stack beside the card, the button first, so the
  card keeps its width. The other way: the place only on rows with words, one open at a time. Recommendation: keep.
- **T7 · the exercise editor's line under "How to do it".** It says "Clients read this in their workout, beside the
  demo.", which is now true for programs given after an edit, but a coach is not told that programs already given keep
  the words they had. The row does not change coaches' words, so it was left as it is. The other way: add "Programs
  already given keep the words they had." Recommendation: add it, one line, with the next row that touches the
  exercise sheet.
- **T8 · the order of history.** The row dates history by the day done but gives no order. Built: newest first by the
  day done, then by when each was finished, so a session done late sits on the day it was done and the days read in
  order down the page; before, the order was by when each was finished alone, which differs only for two workouts open
  at once across midnight. The other way: keep the order by the time finished. Recommendation: keep.
- **T8 · the week's `trained` is sent and nothing draws it.** The row adds `trained` to the week's days and keeps the
  strip on the planned day. Built: the server counts every workout finished on the day it was done; the strip, its rings
  and its hidden lines read only `scheduled`, `completed` and `ownCompleted` as before, so a trainee who does Monday's
  session on Saturday sees Monday ticked and Saturday empty. The other way: mark the day trained on the strip too (a dot,
  and "1 workout done" in the hidden line). Recommendation: with T24, or as soon as testers find Saturday empty.
- **T8 · the note limit's words.** The row gives the code but no words. Built: "You've added 30 notes to this workout,
  the most it holds." to the client, "Coaches have added 30 notes to this workout, the most it holds." to staff, both
  shown where the note was typed, which stays in its box. The other way: other words. Recommendation: keep.
- **T8 · the rest day's sentence, in every coaching space.** Leaving a session done early off its own day's list made
  Today's and the player's "Rest day · No workout is scheduled today." untrue on that day, while the week strip ticks it
  (the review of T8). Built: "Rest day · Nothing left to do today.", true on a real rest day and on that one, for every
  client. The other way: keep the old sentence for a real rest day and say "Day B is done. You did it on Sat 21 Nov." on
  the day of a session done early, which needs Today's week and the player's own read of it. Recommendation: keep, and
  name the early session there if testers ask.
- **T8 · where the planned day stays.** As the row's list of planned-day readers says: the coach's page of one workout
  ("Wed 18 Nov · Read only"), Upcoming's unfinished workouts in the player ("Started for Mon 16 Nov"), the program
  timeline (with its "done Thu 19 Nov" on a late one) and the week strip keep the session's day; history, the records,
  the coach's history of a lift and last time read the day done. A last time whose latest day holds reps alone reads
  "— × 8", as a set with no weight already did. The other way: the day done on the coach's page too. Recommendation:
  T9a, which builds a past workout's page, decides it for both sides.
- **T9a · the past workout's day, for both sides (T8's question).** Built: the client's read carries the day the
  workout was done (`startedOn`) and, for a program's workout, its session's day (`plannedOn`), so T9c's page can
  read "Thu 19 Nov · planned for Fri 20 Nov" as history does; the coach's page of one workout keeps the planned day,
  unchanged, since the row changes no coach screen. The other way: the day done on the coach's page too, with
  "planned for" beside it. Recommendation: T9c dates the client's page by the day done; the coach's page with T24, or
  as soon as a coach asks.
- **T9a · what "no coach notes" leaves on a program kept back (TRN-031).** Built: a finished or stopped program's
  workout sends the actuals alone, without the session's, lifts' and sets' coach notes, the prescribed numbers, the
  weight choice, the swaps, the weight note and the program's copy of how to do a lift; the workout's notes, both
  sides', stay, as history already sends them for that program. The other way: leave out the coach's workout notes
  too, which history would then contradict. Recommendation: keep.
- **T9a · a stopped program counts as finished for that choice.** TRN-031's finished programs leave out a cancelled
  one, which never reached the Training page. Built: with the choice off, a cancelled program's workout is kept back
  like a finished one's, so the page never shows more of it than the Training page did. The other way: show a
  cancelled program's prescription whatever the choice. Recommendation: keep.
- **T9b · the words of a remove or a correction refused.** The row gives the codes it needs, not the words. Built: a
  program's workout answers 409 `own_workout_only`, "Only a workout of your own can be removed. A program's workout
  stays in your history." or "Only a set in a workout of your own can be corrected. A program's workout stays as you
  logged it."; a workout of one's own still running `own_workout_not_finished`, "Only a finished workout can be
  removed. Discard a workout you are still doing." or "This workout isn't finished yet. Change the set in the workout
  itself."; a set never ticked done `set_not_logged`, "Only a set you logged can be corrected."; a correction with
  nothing typed or past a set's limits 400 `set` with the set route's words. The other way: other words.
  Recommendation: keep; T9c offers Remove and Correct only where they work, so a trainee should never read them.
- **T9b · a former trainee is answered 403, not 409 `client_released`.** The row says a former trainee's record is
  read-only with 409 `client_released`. Built: read-only it is, but a trainee who left or was released has no
  membership in the house any more, so the workspace's door answers 403 before either route runs, as every other
  route of theirs does; both routes still ask the read-only check (409) behind it, which no request reaches today.
  The other way: let a person with no membership reach the route to read 409, which would open the workspace to them.
  Recommendation: keep.
- **T9a · the words of a discard refused.** The row gives the codes, not the words. Built: a program's workout answers
  409 `own_workout_only` "Only a workout of your own can be discarded. Finish a program's workout with what you
  logged."; a finished one `workout_immutable` "Completed workout history is immutable." as every other change to it;
  a discarded workout answers 404 to every route but discard, which answers 204 again, as the row says. The other way: other words.
  Recommendation: keep; T9c offers Discard only where it works, so a trainee should never read them.
- **T9c · "Start from this workout" on a workout's page.** The row offers it to trainees. Built: where Training's
  history offers it, so not beside a program that runs while its plan grants, and on a program's finished workout
  too (its lifts still in the library come in). The other way: on every finished workout of a trainee, whatever
  runs. Recommendation: keep, so the page and history never disagree.
- **T9c · what a set's line and the notes say.** The row shows "1 · 80 kg × 5" and "Workout notes". Built: the
  effort logged follows the figures ("80 kg × 5 · RPE 8"), a set's own note sits under it, and the workout's
  notes are one list as history draws them, who and the words, with no time (the read carries no time zone). The
  other way: no effort; each note under its exercise with its time, which needs the zone on the read, a server
  change. Recommendation: keep.
- **T9c · a running workout opened by its address.** History links only finished workouts, but the read answers
  a running one. Built: "This workout is still running." with Carry on to the player, and no menu and no start;
  Discard stays the player's. The other way: the player's Discard on the page too. Recommendation: keep.
- **T9c · the danger look.** The row asks `UiConfirm` for an opt-in danger look. Built: `tone="danger"` draws the
  answer that acts outlined in the danger colour, as the closing dialog's (L24), never filled; "Finish workout?"
  keeps the filled look. The other way: a filled danger button, the kit-wide variant L24 turned down.
  Recommendation: keep.
- **T9c · a notice's link to a workout.** The row keeps `?workout=` working. Built: it still marks the row on
  Training (a coach's note on a program's workout; no notice names a workout of one's own). The other way: notices
  open the workout's page, where its notes are. Recommendation: point them at the page in T24.
- **T9c · the finish question once sets are logged.** The row rewords only the empty case. A finished workout of
  one's own can now be corrected and removed, so "You can't change this workout afterwards." was untrue there too.
  Built: on a workout of one's own, "1 of 2 sets logged. The empty ones can't be logged afterwards.", or "2 of 2 sets
  logged." with every set logged; a program's workout keeps its sentence. The other way: "You can correct a set
  from your history." added. Recommendation: keep.
- **T9c · the note words T3b left to this row.** T3b recommended one note vocabulary "in T9c", which reworks
  workouts of one's own on screen; the row's builds do not name it, so it is not built: a workout of one's own
  keeps "Workout note", "Save note" and "Workout note added.". Recommendation: the owner decides; it is a small
  web change either way.
- **T10a · who keeps routines, and who is held to Free's number.** The row says "for the house's trainees" and "on
  Free". Built: every current client of the house who may start a workout of one's own (TRN-033), a client the
  house's Coach invited too; Free's number holds for whoever the tier read puts on Free with no paid plan of the house
  covering the day, as Free's Progress window reads it (PRG-015), and anyone else, a client on no tier too, keeps 50.
  The other way: routines for self-directed trainees alone, or Free's number for anyone not on Pro+ or Max.
  Recommendation: keep.
- **T10a · the words the row did not give.** Built: `routine_name_taken`, "You already have a routine with this name.
  Choose another name."; `routine_empty` at a start, "None of this routine's exercises is in the exercise library now,
  so there is nothing to start.", and at a save, "That workout has no exercises in the exercise library now, so there
  is nothing to save."; a program's workout `own_workout_only`, "Only a workout of your own can be saved as a
  routine. A program's workout stays with its program.", and at the finish, "Only a workout of your own takes a name.
  A program's workout keeps its session's name."; a running one `own_workout_not_finished`, "Finish this workout
  before you save it as a routine."; under a paid plan, "You can keep 50 routines. Remove one to save another.";
  Free's sentence for a number of one, "Free keeps 1 routine. Remove it to save another."; and the setting's, "Enter a
  whole number of routines from 1 to 50, or leave it empty. Empty keeps routines switched off." The other way: other
  words. Recommendation: keep; T10b shows the limit before a save, so the refusals should rarely be read.
- **T10a · a name at the finish while routines are switched off.** The row's item 4 stands apart from the setting.
  Built: the finish takes a name whatever the setting, since the name is the workout's own and needs no routine.
  The other way: refuse or drop a name while the setting is empty. Recommendation: keep the server open, and let
  T10b hide the field while routines are off, as its "none of this shows" says.
- **T10a · what the routines read gives, and in what order.** The row asks the exercises' names, the set counts and
  the day last started. Built: the routines in the order they were saved; each exercise under the library's name
  now, with its sets and whether it is still in use (one taken out of the library stays listed and marked, and a
  start leaves it out); the day a workout was last started from it, a discarded or removed one left out; and the
  limit, whether it is Free's and whether another may be saved, so T10b can say "Free keeps 3 routines" before a
  tap. The other way: the most recently started first. Recommendation: keep; T10b may order them on screen.
- **T10a · a change that changes nothing, and a second delete.** Built: a rename or replacement that leaves the
  routine as it stands writes nothing and answers 200 whatever version comes, as T9b's correction does; a delete is
  a real one, so a second answers 404. The other way: a stale version refused even when nothing changes, and 204 for
  a routine already gone. Recommendation: keep.
- **T10a · the House page's words for the new setting.** The admin's House page words each setting from a typed map,
  which needs `RoutinesOnFree` once T10b regenerates the API types; no row names its words. Built: nothing on screen
  (server only); until then the page skips a setting it has no words for. Recommendation: T10b adds "Routines on
  Free" with the setting's sentence.
- **T10a · a closed account's routines.** Closing an account (CLI-027) does not name routines, which did not exist.
  Built: they stay under the anonymised record with the workouts they were saved from, whose names repeat theirs,
  and nobody reaches them again. The other way: the closing deletes them, as it deletes the declared allergens; the
  names stay in the workouts all the same. CLI-027's kept list now names routines. Recommendation: keep.
- **T10b · the name box sits in "Finish workout?".** The row puts "Name this workout (optional)" on the finish
  screen, but a workout of one's own takes its name only with the request that finishes it (T10a; the history
  trigger refuses it later). Built: the box is in the finish question of a workout of one's own while routines are
  on, starting from the workout's name unless it is only "Workout"; left as it was, nothing more is sent. The finish
  screen keeps "Save as a routine". The other way: a server route that renames a finished workout of one's own, so
  the box can sit on the finish screen. Recommendation: keep.
- **T10b · who gets the new top of Training.** Built: "Your workouts" over the page and the row of actions alone
  after the first finished workout (any in history, a program's too), for a trainee of their own whatever the
  setting, since V8 is not about routines; a history that cannot be read shows the row; before it, the empty state
  reads "Start a workout, pick exercises and log each set." A trainee Max coaches keeps "Your program" and the
  empty state, whose words say their coach will put a program there, with their routines under it. The other way:
  the row for Max too, or the whole of item 1 only while routines are on. Recommendation: keep.
- **T10b · where "Your routines" shows, in what order, and with none.** Built: wherever a workout of one's own
  starts (no program, or beside one finished, one yet to begin or one whose plan stopped), in the order saved, on
  Training and on Today (its first three); with none saved and a workout finished, "None yet. Save a workout of
  your own as a routine as you finish it, or from its page, to start it again in one tap." (true even when history
  holds only a program's workouts, which cannot be saved); before the first finished workout, nothing. A card counts the exercises a start takes (one taken out of the library is left out; with none, "No
  exercise of it is in the library now"), and one never started has no "last done". The other way: the most
  recently started first, or no list while it is empty. Recommendation: keep.
- **T10b · the words the row did not give.** Built: the sheet "Rename routine" (Name; Rename and Cancel; "That is
  its name already. Change it, or cancel.") and the toasts "Routine renamed." and "Routine removed."; the sheet "Save
  as a routine" ("Start it again from Today or Training, with the same exercises and sets, empty to fill in.", Name,
  "Save routine"), after which the workout's page says "Routine saved. Start it from Today or Training." in a toast
  and the finish screen in its own line; "{name} now matches this workout."; a routine removed on another phone,
  "This routine isn't saved anymore. It was removed on another phone or tab."; Today's buttons read "Start {name}"
  to a screen reader; the House page's "Routines on Free" with the server's bounds. The other way: other words.
  Recommendation: keep.
- **T10b · the finish screen of a workout started from a routine.** Built: while that routine is still saved, it
  offers "Update {name} to match" when the workout came out different and nothing when it did not; "Save as a
  routine" stays on the workout's page for a copy under another name. One from a routine since removed offers
  "Save as a routine". The other way: both on the finish screen. Recommendation: keep, so the screen asks one thing.
- **T10b · what counts as different.** Built: the save's own reading (each exercise in order with the sets logged
  there, at least one), against the routine's exercises still in the library, so a set left empty offers the update
  (Push day's 3 sets become 2), as the update then writes. Hevy and Strong ask when sets were added or removed. The
  other way: count every set, logged or not. Recommendation: keep: the button writes exactly what it compared.
- **T10b · the browser's 404 while routines are off.** Built: the screens ask for the routines and read T10a's 404
  as switched off, so until the setting is filled every trainee's Today, Training, past workout page and player
  logs that 404 in the browser's console (nothing a trainee sees; the mocked Playwright guard lets that one line
  through). The other way: the list answering 200 with "switched off", a server change. Recommendation: keep for
  now; answer 200 when a later row touches the house's settings (T23).
- **T11a · the type before a set is logged.** The row's `PUT` takes `{ name, version }`, and item 4 says the type
  "cannot change once a set is logged on it". Built: `PUT` also takes an optional `type`, taken while no set is logged
  on the exercise and refused after (409 `own_exercise_type_locked`, "Sets are logged on this exercise, so its type
  stays as it is."), so a wrong pick can be put right before the first set. The other way: the type fixed from the
  start, as Hevy does. Recommendation: keep; T11b may offer the type only while `isLogged` is false.
- **T11a · one number on every plan.** The row and D4 name one number and no tier. Built: the house's number caps a
  trainee on Free and under a paid plan alike (routines give 50 under a plan). Lowering it locks nothing: every one
  kept is renamed and logged, only adding is refused (as L10). The other way: a higher ceiling under a paid plan.
  Recommendation: keep until Pro is designed.
- **T11a · switched off with some already kept.** Built: with the setting emptied every route answers 404, a workout
  takes none and a routine's start leaves them out (as an archived exercise), and each is kept with its history; filled
  again, all are back. The other way: keep them usable while new ones are refused. Recommendation: keep; it is the
  admin's off switch.
- **T11a · what removing keeps.** Built: one that any workout names (logged or not, discarded or removed too) or a
  routine names is archived, so every row that names it still finds it; one nothing names is deleted. Either way it
  leaves the list and the count (L11), and its name is free for a new one. The other way: archive every removal.
  Recommendation: keep; nothing a trainee did is lost.
- **T11a · the name on records and history.** Built: a workout's page, history, last time and Coach Today keep the
  name as it was logged (the workout's own copy, D6); the records list names an exercise of one's own by its name now,
  for the trainee and for TB Gym's coach alike, as it names the library's. The other way: the records under the name
  last logged. Recommendation: keep; T12a rewrites the records anyway.
- **T11a · the house's empty library.** A start still answers `exercise_library_empty` while TB Gym's library holds no
  exercise in use, even for a trainee with exercises of their own (sign-up is closed then too, L3). The other way: let
  them start on their own exercises. Recommendation: keep; it happens only if the house archives its whole library.
- **T11a · the House page's words for the new setting.** No row names them. Built: nothing on screen (server only);
  the page skips a setting it has no words for until T11b regenerates the client. Recommendation: T11b adds
  "Exercises of one's own", "How many exercises of their own a trainee keeps, on every plan. Empty keeps them off.",
  as T10b did for routines.
- **T11b · a new exercise goes into the workout at once.** The row says the sheet's "Add exercise" adds one of one's
  own, not whether it goes into the workout too. Built: it is listed under "Your exercises" and added to the running
  workout with its one empty set at once, said "{name} added.", as a press does. The other way: only list it, for a
  second tap. Recommendation: keep; the trainee opened the picker to add an exercise.
- **T11b · where editing and removing live.** The row names adding and the library page's list. Built: each tile on
  the library page has a menu, "More for {name}", with Edit (the sheet "Edit exercise": Name, and Type while no set is
  logged on it, else "Sets are logged on it, so its type stays as it is."; "Save changes"; "Exercise saved.") and Remove
  ("Remove {name}?" / "Workouts you did with it stay in your history.", with "Routines that have it start without it."
  when a routine names it / "Remove exercise" / "Keep it"; "Exercise removed."). The picker lists and adds only. The other
  way: the same menu in the picker. Recommendation: keep; the picker stays for picking.
- **T11b · no "Add your own exercise" on the library page.** The row puts adding in the picker alone, so the library page
  lists, edits and removes. At the limit the picker says "Remove one to add another." without saying where. The other
  way: the same button under "Your exercises", and "on the Exercises page" in the limit's sentence. Recommendation: add
  both with T24's journey pass if testers look for them.
- **T11b · the words the row did not give.** Built: the sheet's title "Add your own exercise", its type starting at
  Strength (as the staff's sheet starts), "Adding…" and "Cancel"; in the picker "Your exercises" and "TB Gym's exercises"
  as small headings, and "None of TB Gym's exercises matches “{search}”." when only one's own match (on the library page
  "None of TB Gym's exercises matches"); the refusals "You already have an exercise of your own with that name.",
  "Exercises of your own can't be added now. TB Gym has switched them off.", "This exercise changed on another phone or
  tab. It's up to date now, so try again." and "Training isn't open for you right now, so your exercises can't change.";
  the House page's "Exercises of one's own", "How many exercises of their own a trainee keeps, a whole number from 1 to
  50, the same on every plan. Empty keeps them switched off for every trainee." and, emptied, "Exercises of one's own is
  now empty, so no trainee can add or pick one." The other way: other words. Recommendation: keep.
- **T11b · the name the sheet starts with.** Built: what was searched for when nothing of TB Gym's matched it, else
  empty. The other way: always empty. Recommendation: keep; it is usually the exercise that was not found.
- **T11b · one's own under the library page's filters.** Built: "Your exercises" follows the search in the address and
  shows none under a muscle or equipment filter, since one's own has neither. The other way: all of them whatever the
  filter. Recommendation: keep.
- **T11b · the browser's 404 while switched off.** As T10b's routines: the picker and the library page read the list and
  take T11a's 404 as switched off, so until the setting is filled each logs one 404 line in the browser's console
  (nothing a trainee sees; the mocked Playwright guard lets that one read through). The other way: the list answering 200
  with "switched off", a server change. Recommendation: answer 200 with the routines' read when T23 touches the house's
  settings.
- **T12a · the records list after the starting line.** The row marks nothing in a lift's first workout and gives the
  list "the standing PR". Built: the list shows the strongest set so far, the starting line's included (the first set to
  reach it), so a trainee who has logged a lift once already sees "PR · 100 kg × 10", while no set was marked in that
  workout; T12b's ⓘ words it "your strongest set so far". The other way: list only sets that were marked, so a lift
  done once lists nothing. Recommendation: keep.
- **T12a · when the heaviest weight is "another set".** Built: the list adds the standing heaviest weight only when its
  load is above the PR's load, so a heavier rep count at the PR's own weight (100 kg × 5 beside a PR of 100 kg × 10)
  adds no second line. The other way: list it whenever the first set to reach the top load is not the PR set itself.
  Recommendation: keep.
- **T12a · a load of 0 is no weight.** Built: a set logged at 0 kg or 0 lb counts on the no-weight line, for Most reps,
  as a set of reps alone does (v1 counted neither). The other way: no record at all for a set at 0. Recommendation: keep.
- **T12a · what counts as a record in the program's share facts and the set save.** Built: the share card's count of a
  finished program counts every mark, PR, Heaviest weight and Most reps, one a set; the set save's `isPersonalRecord`
  is true for any kind, with `recordKind` saying which. The other way: count PRs alone. Recommendation: keep, and let
  T12b word the count "records".
- **T12a · who reads the estimate.** The row says "a trainee only while a paid plan of the house grants today". Built:
  the reading PRG-015 and the routines' limit already use, "not held to Free": a trainee on Pro+ or Max, or with a paid
  plan of the house with no tier, reads it; one whose plan is booked but unpaid, paused or over does not; a client the
  house invited (not self-directed) always does, as a coach's client. The other way: hide it from an invited client of
  the house on the Free product too. Recommendation: keep.
- **T12a · a removal can take a later record away.** Records are worked out on read, so removing a lift's first workout
  (T9b) makes the next one the starting line, and its marks go. Built that way; nothing is stored. The other way: keep a
  mark once given, which needs records stored and rewritten. Recommendation: keep.
- **T12b · the ⓘ opens under the heading, not over the page.** The row says "the kit's popover"; the kit has none (the UI
  plan's Tooltip is not built). Built: an ⓘ button beside "Personal records", outside the heading so its name stays, that
  opens the row's words under the heading and closes them again, by keyboard, as the picker's ⓘ opens an exercise's
  instructions (T7). Coaches' "Strength records" has none. The other way: a new kit popover over the page, built on the
  menu's overlay, with a UI-lab entry. Recommendation: keep.
- **T12b · the estimate in whole units, on the lists and the share card only.** Built: "about 165 kg estimated max" in
  whole kilograms or pounds (133.333 reads "about 133 kg"), under the PR's line of the records lists, and "About 165 kg
  estimated max" on a PR's share card, only where the server sent it. The player, the finish summary, history, Coach
  Today and the chat's last workout show no number. The other way: one decimal, or the number on the finish summary
  too. Recommendation: keep; it is an estimate, never a weight to load.
- **T12b · one line a kind in a workout's lists, counted as listed.** Built: the finish summary, a history row, Coach
  Today and the chat's last workout keep, for each lift and unit, the last PR and the last most reps the rule marked
  (the best of each), and as the heaviest weight the heaviest of all the lift's marks, once a heaviest-weight mark proves
  the workout beat the earlier heaviest and unless the PR is as heavy (as the records lists leave it out); a PR that a
  later, stronger PR passed can so be listed as the workout's heaviest weight. They count those lines:
  the summary's number and Coach Today's "and 1 more record". The summary's heading reads "New records" over the number
  "records", and a finished program's share card "7 records" (T12a's line left T12b to word it). The past workout's
  page and the player mark every set the server marked. The other way: count every mark. Recommendation: keep.
- **T12b · no share card for most reps.** The row names "New PR" and "Heaviest weight". Built: most reps makes no card,
  so a workout whose only mark is most reps offers none. The other way: a "Most reps" card with the count.
  Recommendation: keep.
- **T12b · most reps is a count.** Built: "Most reps · 15" on the lists and "Most reps yet: 15" in the pill (the row's
  words), and "Push-up 15" beside its mark in a history row, the summary, Coach Today and the chat. The other way: "15
  reps" there. Recommendation: keep; the mark already says reps.
- **T12b · the coaches' empty sentences.** v1's "Each one appears when Maya lifts more than before at the same number of
  reps" is untrue under v2, and a lift logged once already lists its PR (T12a). Built: "No records yet. They appear here
  once Maya logs a workout." on the client page and the coach's list; the trainee's "Your best completed lifts will appear
  here." stays. The other way: explain the starting line there. Recommendation: keep.
- **T12b · four exercises on the client page.** Built: the client page's card shows its first four exercises with all
  their lines, so a PR never shows without its heaviest weight; "All records" opens the rest, as before. The other way:
  four lines. Recommendation: keep.
- **T12b · a lift is known by its name in a workout's lists.** The server's records lines are by exercise, but a
  workout's records (`WorkoutPersonalRecordView`, Coach Today's `CoachActivityRecordView`) carry the exercise's name and
  no id, so the finish summary, history, Coach Today and the chat merge the lines of two lifts of one name in one
  workout: a trainee's own exercise named as one of TB Gym's (LIB-008 allows it). Built: by name, with the limit said in
  the code and in TRN-019. The other way, outside this screens-only row: the server adds `exerciseId` to both views and
  the screens key on it. Recommendation: add it with the next server row that touches records; it is rare.
- **T12b · every kind of mark goes under the set on a narrow phone.** The row names "Heaviest weight". Built: where a
  mark sits beside a set (the finish summary, a history row, the past workout's page) it goes on a line of its own under
  the set while the list is narrower than 20rem (a 320 px phone, and every phone at 200% text), whatever its kind, so the
  marks line up; the player already put it under. The other way: only "Heaviest weight" moves. Recommendation: keep.
- **T1a · what "Send the link again" says on a server with email off.** Built: "Email is off on this server, so no
  confirmation link can be sent.", the way "Forgot password" words it on such a server; the sentence with email on
  is the row's ("If that account is still waiting to be confirmed, a new link is on its way. It works for one
  day."). The other way: the same sentence on both, which then promises a link that never comes. Recommendation:
  keep it; production always has email on, and the sentence only shows on a test copy.
- **T1a · a confirmation link still confirms a password somebody else chose, until T2a and T2c.** The row says "Forgot
  password for an unconfirmed account queues the confirmation link", and it does (by the review of 17 November 2026:
  limited to one every two minutes and five a day, under a lock of the account's). Until T2a (trainees) and T2c
  (coaches) move the password to after the email is proven, a stranger who typed someone's email and a password of
  their own on a form gets an account the real owner's tap on any confirmation link (the first, one sent again, or
  recovery's) confirms. T1a adds two more ways to ask for that link; it does not add the hole, which the first link
  already has. Built: as the row says. The other way: recovery of an unconfirmed account sends a reset link that also
  confirms, so the mailbox's owner picks the password; that is T2a's design and needs its confirm-with-password step.
  Recommendation: keep the order GO-LIVE already gives (no sign-up setting filled before T2a and T2b ship), and open
  the coaches' form to the public only after T2c.
- **T1b · words the row did not give.** Built: the new page `/auth/confirmation-link` reads "Send the link again."
  over "Enter the email you signed up with. If its account is still waiting to be confirmed, we email it a new
  confirmation link.", with "Already confirmed? Return to sign in"; the one tap reads "Finishing…" while it works; and
  a person who must first accept a TB Gym document published after they signed up is told "TB Gym's documents changed
  since you signed up. Accept them on the sign-up page to finish." with a link to the sign-up form. The other way:
  other words, or the documents shown on the waiting screen itself. Recommendation: keep; the documents case happens
  only if a trainee document is published while somebody waits.
- **T1b · two sentences T1a had made untrue, rewritten.** `/train` told a person waiting on a full week "Come back
  then to finish it."; it now says "TB Gym lets you in as soon as a place opens, and emails you." (D13). The sign-up
  form's answer for an email that already has an account ended "if that link has stopped working, sign up again in a
  few days"; it now ends "ask for a new one on the sign-in page" (F2). The other way: leave both to T3's words.
  Recommendation: keep.
- **T1b · "Finish signing up" on `/train` still opens the form.** The one tap is on Today, where a person with no
  space lands. A person who is also a coach's client lands on that coach's Today instead, so for them `/train`'s
  button still opens the sign-up form, which asks the name and date of birth again (the server keeps the ones it
  holds only when none are sent). The other way: the one tap on `/train` too. Recommendation: build it with T4,
  which reworks `/train`.
- **T1b · when the waiting screen looks again.** Built: it reads the sign-up when Today opens and again whenever the
  tab comes back into view (the memberships first), so a person TB Gym let in on its hourly tick sees Today on their
  next visit or tab switch, and the email tells them; no timer polls. The other way: also poll every few minutes
  while the screen is open. Recommendation: keep.
- **T18 · AGENTS.md's sentence on read-only workspaces.** AGENTS.md says "An unpaid workspace is read-only for staff in
  the tenant authorization handler", which is no longer exact for the house (PBL-013). This row edits no agent
  instructions. Built: nothing in AGENTS.md. The amendment, one clause: "An unpaid workspace, the house aside
  (PBL-013), is read-only for staff in the tenant authorization handler: …". The other way: leave it, and let
  DOMAIN-RULES and ADR 0028 carry the exception. Recommendation: apply the clause.
- **T18 · a month of the house billed after `house clear`.** The mark has no history: the Worker issues the previous
  month on every tick, so a space cleared on 20 August is invoiced for August on 1 September, a month it spent as the
  house (pinned by `PlatformBillingASpaceThatLosesTheHouseMarkIsBilledFromTheNextRun`). Built: billed, as "billed from
  the next run" reads. The other way: keep the mark's history and skip any month it touched, which is a new money
  rule and a schema change. Recommendation: keep; `house clear` is refused once the house holds a sign-up or a
  self-directed trainee, so it only happens before launch, and the admin voids such an invoice without a new one.
- **T18 · words the row did not give.** Built: the admin's list names the house's next step "TB Gym's own coaching
  space" in place of a due day; with no invoices, the Billing page and the space's page read "No invoices." in place
  of the trial's promise of a first invoice; the run's question reads "Every coaching space past its trial but TB
  Gym's own gets one and its owner is emailed."; an invoice of the house from before the mark reads "Was due {day}"
  with no read-only day on the space's page too, as the row says for the Billing page. The other way: other words.
  Recommendation: keep.
- **T18 · this month on the house's pages.** The row says the Billing page shows no estimate. Built: the Billing page
  shows neither the month so far nor the discount, the clients a seat includes and the held prices, which describe a
  bill; its lede is unchanged. The admin's space page keeps the month's section and reads "Not billed: nothing is
  charged for this month. It has {seats} seats and {clients} clients with a coaching plan so far." in place of the
  amounts. The other way: show the estimate on the admin's page as for any space. Recommendation: keep; the counts
  are what the admin may want, a price is not.
- **T18 · follow-up outside the row: the house's Team page.** The Team page tells the house's Owner "Each coach you
  invite counts as a seat on your TB Gym bill." and its summary says "{n} seats this month"
  (`features/team/team.html`, `team.models.ts`), true for every space but the house. Built: nothing. The other way:
  the Team page reads the billing status and drops both for `NotBilled`. Recommendation: a small row before the
  house opens; only the house's own staff see it.
- **T18 · follow-up outside the row: a voided invoice "replaced" with nothing.** The Billing page's list says
  "{reference} · replaced, nothing to pay" under every voided invoice (`features/billing/billing.ts`,
  `invoiceDetail`), also one voided without a new invoice, the only correction the house's invoice has now (and
  one a coach's space may get). Built: nothing; the sheet already offers no "replaced it" link then. The other
  way: "voided, nothing to pay" when no invoice replaced it. Recommendation: a one-line fix with the next Billing
  page row.
- **CX02b1 · the chip "Asks for a plan" while chosen.** The row shows it only while above zero. Built: in the house
  it also shows while it is the chosen chip at zero, so a list left on `?show=asks` after the last ask is booked still
  names its filter over "No ask for a plan is open"; it sits after Needs attention; outside the house it never shows
  and `?show=asks` reads as All. The other way: hide it at zero even when chosen, leaving that empty list under no
  chosen chip. Recommendation: keep.
- **CX02b1 · Book plan on the page of a trainee nobody coaches.** A client's page fills its "Choose a coach" while the
  client waits for a coach (N9d1a), so there "Book plan" is outlined, where Today fills it; the list and the page also
  still say "Waiting for a coach", or "Coached by" the Coach their record names, of a trainee (Today's money rows say
  neither). Built: as the page already was. The other way: fill "Book plan" while the money is said sent and outline
  "Choose a coach". Recommendation: the other way, decided with T15's words for trainees.
- **CX02b1 · words and boxes the row did not give.** Built: the statuses help's two lines in the house ("Says they've
  paid": "They asked for a plan and told TB Gym they sent the money. Check TB Gym's Whish account, then book the plan
  from their ask. It clears once the plan is booked or the ask is closed."; "Asked for a plan": "They asked for a plan
  and haven't said they sent the money yet. It doesn't count as needing attention. …"); the chip's empty headings
  ("No ask for a plan is open" and three narrower ones); the House page's notes when either setting is emptied ("…
  so trainees see no WhatsApp number", "… so trainees see the number alone"); the number's box at 24 characters with
  the phone keypad, left to right, the hours' box with the letter keyboard, either direction. The other way: other
  words. Recommendation: keep.
- **CX02b2 · Membership for a self-directed reader only.** Built: `/plan` reads Membership to a person whose own
  profile says `selfDirected`, Max included (default 13), named once from that profile so it never changes under
  them; a coach's client keeps My plan, in a coach's space and in the house alike, and so do Me's row, Progress's
  Free line and the programs page's ask line. The other way: every client of the house (the membership's
  `isHouse`), whoever coaches them. Recommendation: keep, as only TB Gym sells and books a self-directed person's plans.
- **CX02b2 · the contact's two sentences beyond T13b's after-paid one.** Built as section 2 words them: on the open
  ask once the money was said sent, "Something wrong, or it's taking long? Message TB Gym on WhatsApp at {number}.";
  otherwise "Questions about your plan? Message TB Gym on WhatsApp at {number}."; each with " · {hours}" when set, then
  "Please don't send health details on WhatsApp." The other way: one sentence for both. Recommendation: keep.
- **CX02b2 · looks and words the row did not give.** Built: Membership's "Choose a program" on a running Pro plan is
  outlined on the brand card (one filled button a page; I've paid keeps the accent); a feature an offer adds beyond
  its tier's line reads "Also includes {features}." after the Adds to Free line; Free's row in a state the row did not
  word reads "Free · {its pill}" (such as "Free · Paused"); with no open ask and no paid plan still to end, the
  contact sits after the plans; on Today the Pro card stands above the line when both show; Me's row reads My plan
  until the own profile has been read. The other way: other words or places. Recommendation: keep.
- **T15b · "Not set up yet" and the set-up card on Max.** Item 4 drops "Not set up yet" from every trainee's row;
  item 5 keeps the intake's card on Max. Built: both follow item 5, so off Max neither shows and on Max both stay, as
  for a coach's client; a blocked trainee has no tier and reads as off Max. The other way: no "Not set up yet" on any
  trainee's row, Max included. Recommendation: keep, since Max's coach needs the answers.
- **T15b · the trainees' line, the Tier chip and Free's plan cell.** Built: a tier with nobody on it is left out of
  the line ("Trainees: 12 · Free 12"), as This month shows no "0" counters (UI plan C1); the Tier chip offers only the
  tiers the rows the chosen coach keeps hold, so no choice opens an empty list (one a status chip then empties says
  "No Free trainee needs attention right now" and "Show every Free trainee", keeping the tier as the Coach chip's
  does), and once chosen "Invited clients" reads alone, not "Tier: Invited clients"; Free's plan cell is "Free" and
  "No end date" with no included features.
  The other way: always three tiers ("Pro 0 · Max 0"); all five choices always; "Training" under Free.
  Recommendation: keep.
- **T15b · a trainee nobody coaches, on their page (CX02b1's Book plan line).** The row gives no words for the
  closed side, which said "{name} is waiting for a coach". Built: off Max, "{name} trains on their own" and "Nobody
  sees what {name} logs until you name a coach for them, yourself included. Their plan keeps running and they can
  still log.", with Choose a coach outlined, so the Overview fills Book plan once the money is said sent (CX02b1's
  recommendation taken); named to another coach, "{coach} sees what {name} logs and books their plans. As the owner
  you see {name}'s plan and payments." The other way: keep the waiting words and the filled Choose a coach.
  Recommendation: keep.
- **T15b · the named Owner, the removal's other words and Free's card.** Built: an Owner who is the named coach gets
  no line in the header (not "Trains on their own" either); the panel keeps its line in the second person, "You see
  what {name} logs, book their plans, and coach them on Max.", so Reassign stays; removing a trainee asks "Write why
  they are removed.", fails as "They could not be removed. …" and ends with "{name} was removed from TB Gym. …";
  Free's card on Service & access says "Since {day} · no end date" in place of a year of dates and "Free · Free",
  while it runs. The other way: no panel line for the named Owner; coaching words in those three places; Free's
  dates as they were. Recommendation: keep.
- **T15b · left for later.** "How these statuses work" does not explain the Free, Pro and Max pills, and a running
  Free card's menu still offers Pause, Cancel and Renew, which the server refuses (`house_free_plan`). On Service &
  access, Payments still dates Free ("Free · 3 Dec 2026 – 2 Dec 2027") and Access reads "Training: Open until Thu
  2 Dec", a year on with no year, which reads as yesterday. All are outside the row. Recommendation: the help's
  lines with CX03b; the Free card's menu, its Payments line and "Open" with no end on Access with CX27 (T14b's Free
  card).
- **CX03b1 · where "… come with Max" shows.** The row says a trainee whose plan (Free or Pro) does not hold the
  feature. Built: the card shows for a trainee whose Meals, Check-ins or Messages answer `NoEntitlement` (no plan
  holds it, as the dock's hidden places read it); a trainee whose Max ended, was cancelled, is paused or unpaid reads
  that plan's sentence instead ("Your plan has ended, so its meals are closed."). It also shows in a check-in's own
  closed card (`/checkins/me/{id}`), which the row does not name, and the date line under the meals' week goes with
  the week. The coach's ledes (and the meals' week) also go for a trainee who reads a closed sentence (blocked, or a
  Max that ended), so no trainee reads "your coach"; in TB Gym's own space they wait for the plan's answer on a cold
  arrival, so they may come in (a Max trainee) but never go. Progress keeps its eyebrow "DAILY RHYTHM" over "Meal plans". `/training/programs` sends a Max trainee to
  TB Gym's programs too (the row's "self-directed"), whose page says their coach picks the program. The other ways:
  the card for an ended or cancelled Max as well; the check-in page's closed words as they were; Max to Training.
  Recommendation: keep, and look again when CX40 and CX41 switch Max on.
- **CX03b1 · the closed words the row does not spell out.** Built: while who reads is not known, a client whose place
  ended reads "Your place here has ended, so … closed." (Training's words since T3b), not "Your coaching has ended";
  a trainee whose plan holds the feature not at all, where no card shows (an old thread of a Max that ended), reads
  "Messages aren’t part of your plan."; a Max trainee keeps "… is not in your plan. Ask your coach.", since TB Gym's
  coach coaches them. A trainee's empty Messages list closed for another reason reads "Messages are closed" with the
  plan's sentence (an ended plan's still says "this conversation"), and an open one or one whose plan could not be
  read says "No messages yet. Your messages show here.", not "Your coach starts the conversation." The other way:
  today's coaching words in those places. Recommendation: keep.
- **CX03b2 · Today's header and Me's card where the row is silent.** Built: in TB Gym's own space Today draws no
  coach's placeholder while it reads, so nothing comes and goes before the mark-free header; "Me" sits under the
  initials for every reader there, Max and a client the house invited included, with the bell and Me lowered to
  meet a coach's chip when one shows; Me's card reads the tier line in TB Gym's words ("Free · training with TB
  Gym") and "Training with TB Gym" with no tier (a blocked trainee). The other way: "Me" for Free and Pro only; the
  space's stored name on the card. Recommendation: keep.
- **CX03b2 · the leaving and closing words, by the space that is open.** Built: Me's Close your account reads the
  trainee's words while TB Gym's space is the one open, and the coach's client's words while a coach's space is,
  for someone who is both; "Leave TB Gym" points to closing on Me only for someone Me lets close (every place a
  client's, not a platform admin), and in other cases ends at "aren't affected." Stay is filled and Leave
  permanently outlined in danger in TB Gym's space only; leaving a coach keeps its look. The other way: the
  trainee's closing words whenever any place is TB Gym's; the pointer for everyone; the same look on both leave
  dialogs. Recommendation: keep.
- **CX03b2 · the player's words beyond the row's list.** Built: each box's spoken name follows the words beside
  it in TB Gym's space ("Actual weight", "How hard", "Reps you had left"), the correction sheet's boxes say
  "Weight" (only TB Gym's space corrects a set), and an own workout typed as "Workout" also reads "Your
  workout", since the two can't be told apart. The other way: the coach's spoken names; the typed name kept.
  Recommendation: keep.
- **CX03b2 · the no-space screen's link.** Built: "Train with TB Gym" is the kit's outlined button under the
  sentence while sign-up is Open or Full; a platform admin keeps Open platform billing beside it; with sign-up
  Closed the sentence ends at "a new invitation." with no link. The other way: a text link inside the sentence.
  Recommendation: keep.
- **CX03b2 · left for later.** In TB Gym's space the player still says "Select kg or lb before saving a load.",
  "Your coach set these loads in kg…" and the target line "RPE 8 · about 2 reps left"; the dock's plate reads
  "Today: Workout, in progress" for an own workout nobody named (`keptDayOf` in `core/client-day`). Someone the
  house blocked or released, or a former coach, reads the same no-space sentence, with the link to sign up
  that the server may refuse; telling them apart needs a value from the server. Two older crowding faults at
  200% text, from before this row: at 320px the More options grid runs 11px past the screen
  (`.effort`'s `minmax(9rem, 1fr)` in `today-training-sets.scss`, since 6629f12; the fix is `minmax(min(9rem,
  100%), 1fr)`), and at 360px a logged set's "60 kg × 5" crowds its Edit set button. Recommendation: the player's
  words, the plate and the two crowding faults with CX45a; the no-space split as a small row of its own, server
  and screen together.
- **CX04 · a note that went in when the finish was then refused.** The row says what happens when the note is
  refused, not when the note goes in and the finish is refused after it (the workout changed elsewhere, a lost
  connection). Built: the note stays saved, the box empties as after Save note, the day is read again so the note
  shows among the workout's notes, and the finish's own refusal is said; Finish works again. The other way: keep
  the words in the box too, which would send the note a second time on the next Finish. Recommendation: keep.
- **CX04 · left for later.** An older crowding fault at 200% text, from before this row: at 360px the finish's New
  records row breaks the lift's name inside a word ("Back squa / t") because its figures never go to a line of their
  own (`.pr-list li` in `today-training.scss`, T12b). "Your starting line" rows let the figures wrap under the name
  instead. Recommendation: give the records rows the same wrap with CX45a's crowding faults.
- **CX05a · a note's words at a time-out.** The row gives one sentence, "…so your note may not be saved. It’s still
  in the box.", and none for the note sent first at Finish. Built: a note that reaches a coach says "may not be
  sent", a trainee's "may not be saved" (D11's split, as CX04 does); at Finish "TB Gym didn’t answer in time, so your
  note may not be saved and the workout isn’t finished yet. The note is still in the box." (or "sent"). The other
  way: "saved" for everyone, and Finish's time-out in the note's own sentence. Recommendation: keep.
- **CX05a · what waits behind a time-out.** The row says a queued ✓ gives up with the one ahead of it, and names
  nothing else in the queue. Built: a ✓'s eight seconds count from its tap, as the row says, its time in the queue
  included; behind a write that ran out, a queued ✓ gives up with the row's words, and a queued Add set, removal,
  add, swap or Discard gives up with "…may not have gone through. Check your connection and try again."; nothing
  goes without a new tap. The other way: a queued write goes out after a read. Recommendation: keep.
- **CX05a · left for later.** Plates asks TB Gym nothing, so it has no limit. Outside the player, the finish's routine
  sheet (`finish-routine.ts`), the exercise pages' demos and a past workout's page wait as long as the browser does.
  A looping clip's grant (`DemoClips`, shared with the exercise pages and the picker) has no limit either: a hung one
  leaves its clip waiting, and Watch demo, which has the limit, still opens the demo. Recommendation: the routine sheet with CX45a; the rest when a
  row touches those screens.
- **CX05b1 · Back on the other pages.** The row's Back closes what is on top of the player. Built: the player alone;
  on the coaches' editors, the exercise pages, Settings and check-ins a sheet still closes with the Back and the page
  then leaves, or asks as before (a sheet holding typed words asks first, as it did), with the history now whole
  after a "Stay" on every page. The other way: every page closes its top sheet first and stays (the kit now has
  `UiDialog.closeTop()` and `UiMenu.dismiss()` for it). Recommendation: page by page, when a row touches that page.
- **CX05b1 · left for later.** Until CX05b2 keeps typed numbers, a Back with nothing open from a player holding a set
  changed and not logged still asks "Leave without saving?"; "Stay" now keeps the history whole and the place on the
  page. An older crowding fault, seen in this row's live pass: at 360px with 200% text the kit dialog's title breaks
  inside a word ("Finish worko / ut?"). Recommendation: CX05b2 as written; the title's wrap with CX45a's crowding faults.
- **CX05b2 · where a workout opens when it comes back.** The row opens it on the first exercise holding kept numbers,
  "else as T5a lands", and does not say what wins over an exercise the address names (the exercise page's "Add to
  your workout"). Built: the address's exercise first, then the first exercise holding kept numbers, then T5a,
  chosen once the first read has settled a ✓ that went in meanwhile. The other way: kept numbers over the address.
  Recommendation: keep.
- **CX05b2 · what comes back beside the numbers and the note.** Built: the kg or lb tapped, the sets' More options
  left open, and the note's fold opened when it holds kept words; a ✓ or a note still on its way as the person left
  is settled by the first read as after a CX05a time-out (in: gone from the boxes; not in: the numbers stay, unticked,
  and the next write reads first). The other way: the numbers and the note's words alone. Recommendation: keep.
- **CX05b2 · a program's workout today's read does not show.** Item 4 forgets a workout finished or discarded "as a
  read shows it elsewhere". Built: a workout of one's own that today's read no longer carries is forgotten; a
  program's workout missing from a read stays kept (the player opens other days by their address), until a read shows
  it finished, a sign-out, a space switch or a reload. The other way: forget any workout a read does not show.
  Recommendation: keep.
- **CX05b2 · left for later.** CX05b1's "until CX05b2" line is settled: ×, Back and links leave the player asking
  nothing. Older, seen in this row's live pass: after "Stay" on an ended session, session-expiry's toast ("You were
  signed out. Copy anything you want to keep, then sign in again.", with Sign in) stays over the player's × until
  tapped; its Sign in asks again. Recommendation: the toast below the player's top bar with CX45a's crowding faults.
- **CX06a · a dark signed-out page (B26's dark part).** The row leaves it out. Built: `/train` stays light on a dark
  phone, with a cream browser bar, as sign-in and registration do (UIQ-9). The other way: a dark signed-out frame,
  which reaches the coaches' sign-in and registration too. Recommendation: decide it with the homepage's look (CX06b
  or later), for every signed-out page at once.
- **CX06a · "No card…" and Sign in's return in full and closed.** The row puts "No card. No app store. It opens in
  your browser." under the pill and gives full and closed "the pill's place". Built: the line goes with the pill, so
  full and closed do not show it; open and full send both Sign in links back to `/train`, closed sends them where
  sign-in sends anyone, as before. The other way: "No card…" in every state, and `/train` as the return while closed.
  Recommendation: keep.
- **CX06a · someone signed in whose read fails.** The row's "the page stays as drawn" is a visitor's, whose page was
  drawn by the build. Built: someone signed in, who gets the shell, still sees "This page couldn't load." with Try
  again, and no tag is added. The other way: the open page with "Sign up with this account", which the form then
  refuses if sign-up is closed. Recommendation: keep.
- **CX06a · looks the row did not give.** Built: the pill fills the column's width, lime with a forest edge (lime on
  cream is 1.15:1, the edge carries the 3:1); only a visitor's pill is lime, the signed-in states keep the dark
  button; the bar's sleeves are the muted green and its collars are outlines; WhatsApp sits right after the state's
  sentences, before "Already training with us?"; the private preview answers `/train`'s read as closed; the preview
  picture is 28 kB, against the row's "about 80". The other way for each: say which. Recommendation: keep.
- **CX06b · the door whatever sign-up's state.** D7 said nothing shows before the owner opens sign-up, and T4 drew
  the homepage's link only once the status read said open or full. Built, as the row says: the hero's line, the phone
  Menu's last item and the facts' link are in the HTML the build writes, closed or not, and the homepage asks sign-up
  nothing; `/train` says "Sign-up opens soon." while closed. The other way: T4's, drawn late, moving the hero and
  invisible to a crawler. Recommendation: keep.
- **CX06b · the Menu's item on every page with the website's header.** The row names the homepage's Menu. The phone
  Menu is one header, also drawn by What changed and the legal documents' pages. Built: "Train on your own, free" ends
  a visitor's Menu wherever that header is drawn, as Sign in and Start your coaching space already do. The other way:
  an input so the homepage alone draws it. Recommendation: keep.
- **CX06b · looks the row did not give.** Built: the question in the hero's dim grey and "Start free" in the lime
  serif italic, its arrow the sans one Talk to us has; on a phone the line is centred under the full-width pill and
  Talk to us; the Menu's item a plain centred line under the forest pill; the private pre-launch build draws the door
  too, over its photograph's dark layer. The other way for each: say which. Recommendation: keep.
- **CX07a · the Invite a client sheet and a client profile's email.** The row gives the rule for a new address to
  the trainees' form and the coaches' registration only. Built: the coach's Invite a client sheet and a client
  profile's email still take what `MailAddress` reads, so a coach can still invite "rami@gmail", whose invitation
  can never arrive. The other way: the same `EmailAddressRule` there too, a refusal the coach reads at once.
  Recommendation: the same rule there, in CX45b with the profile's other boxes.
- **CX07a · a half-typed date with a part missing and a short year.** The row gives one sentence for each. Built: both
  are said, the part first ("Enter the month." then "Use four digits for the year, for example 1990."). The other way:
  the missing part alone until it is typed. Recommendation: keep.
- **CX07a · when the date's messages show.** Moving on by itself leaves a box, which until now showed the date's
  messages at once ("Enter the month and year." while the person types the month). Built: the kit's date boxes say
  they were left only when the focus leaves all three, so the trainee's form, the first run, My profile, the intake
  and the coach's Invite a client sheet show a date's messages once the person moves past the date. The other way:
  each box left shows them, as before. Recommendation: keep.
- **CX07a · the Lebanon line for someone signed in.** The row puts it under the date. Built: under the date for a
  visitor and for someone signed in, who joins the same plans; "Next: open the link…" only under a visitor's button,
  since someone signed in joins at once. The other way: the Lebanon line for a visitor alone. Recommendation: keep.
- **CX07b · the coach's "Check your email".** The row gives the trainee's answer its new words and the coach's page
  only the clock. Built: the coaches' registration keeps its h2, "We sent a message to {email}.", its "No email after a
  few minutes?" line and Return to sign in, with Send the link again resting two minutes from the answer. The other
  way: the trainee's answer there too (the h1, the one-day line, the spam line, Fix it). Recommendation: the same
  answer for coaches, in a later words row.
- **CX07b · the trainee's answer when the server sends no email.** The row keeps the email-off answer. Built: as
  before, with its Return to sign in, though the account has no password yet. The other way: no Return to sign in
  there either. Recommendation: drop it there too when go-live's email is settled.
- **CX07b · the resend's words on the other pages.** The row names "Send it again" on the trainee's answer and "Send a
  new link" on a used link. Built: those two; sign-in's 403, `/auth/confirmation-link`, an invitation for an
  unconfirmed account and the coach's answer keep "Send the link again", each with the clock. The other way: "Send it
  again" everywhere. Recommendation: keep.
- **CX07b · a failure that is not a refused password.** The row keeps a password the server refuses for its rule.
  Built: a reset or an invitation that fails another way (a spent link, a dropped connection, a conflict) still
  empties the box, as ARCHITECTURE has said since the audit. The other way: keep the password on every failure.
  Recommendation: keep.
- **CX07b · Password recovery's heading and a signed-in password change.** The row gives recovery's answer its words
  and takes "Confirm password" off the pages a link or an invitation opens. Built: recovery keeps its h2 "Check your
  email" over the new words, and Me › Password and security keeps its second box, "New password again". The other
  way: recovery's answer as the trainee's h1, and one box for a signed-in change too. Recommendation: one box for a
  signed-in change too, in a later words row; keep recovery's heading.
- **CX07b · a confirmation link the page cannot read.** The row words a used or old link. Built: a link whose account
  id is no id at all reads the same notice, as the server answers a wrong code alike, while a link missing its code or
  id keeps "This confirmation link is incomplete." The other way: a sentence of its own for a damaged link.
  Recommendation: keep.
- **CX08b1 · what the phone rule covers, and what stays.** The row keeps the chosen workspace and the display settings
  (the lead's call). Built: first run's "Not now" is the one thing kept about a person, now under the account and
  wiped at sign-out; the chosen workspace, the coach dock's fold, the install banner's month of rest, the builders'
  rail, tips and folds and the motion switch keep their own keys through every sign-out, and the launch frame still
  goes at sign-out, as before. The other way:
  wipe the chosen workspace too, which brings a person back to the space they were in (T1b, CLI-019).
  Recommendation: keep.
- **CX08b1 · the mark is a trainee's alone.** Built: only a kept sign-in by an account with a Client membership of the
  house sets it, so a coach or a coach's client who ticks "Keep me signed in" gets the 30 days but no mark: what the
  app keeps about them lasts the browser session, sign-in's box starts unticked for them, and CX08b2's bar never
  greets them. The other way: the mark for every kept sign-in, with words for coaches. Recommendation: keep.
- **CX08b1 · the old "Not now" removed, not moved.** The row removes the old keys. Built: they go at the first start of
  this build, so a trainee who chose "Not now" before sees the three questions once more. The other way: move each
  into the account's new place. Recommendation: keep; few trainees exist before go-live.
- **CX08b1 · "Not now" without the mark lasts one tab.** Session storage belongs to one tab, so a trainee who did not
  stay signed in sees the first run again in a new tab, and once more after closing the browser. The other way: local
  storage for everyone, wiped at sign-out, which keeps it past the browser on a phone that is not theirs.
  Recommendation: keep, as the row's rule says.
- **CX08b2 · "Open Today" until CX14.** The plan's words for the bar are "Open my week", and Today is not the week
  yet. Built: the bar reads "Welcome back." and "Open Today →"; CX14 changes the link's words when Today becomes the
  week. The other way: "Open my week" now. Recommendation: keep.
- **CX08b2 · where "Open Today" lands.** The row says it opens sign-in. Built: sign-in with no return address, as the
  homepage's own Sign in, so the person lands on Today in the space they were last in (the chosen workspace outlives
  the ended sign-in, CLI-019); for a trainee that is the house. The other way: sign-in returning to `/train`, which
  always opens the house's Today for a house client, and `/train` itself for anyone else signing in on that phone.
  Recommendation: keep.
- **CX09 · the dock's ground.** The row's own word, which overturns the see-through host the owner passed at R7.2g.
  Built: the client's dock stands on a band of the page's tone, from the plate's top to the window's foot and across
  the window, so a page ends at the band's top and nothing shows or is tapped beside or under the dock, on a phone or
  a laptop. The other way: the see-through float, where a page's rows pass under and beside the dock and a control
  can sit half under it while the page scrolls. Recommendation: keep the ground; judge it on the phone at the
  phase's end, with the coach's phone dock, which keeps its see-through host until the owner says otherwise.
- **CX09 · the coach's phone dock, left out.** The row leaves the coach's phone dock (UI plan R9.3a) as it was: its
  host stays see-through, so a coach's page still shows and takes taps beside it, and its pinned test is unchanged.
  The other way: the same ground for the coach's dock, a small change in `shell/coach-dock.scss` and its frame.
  Recommendation: give it the same ground once the owner keeps the client's, so both docks behave alike.
- **CX09 · a client's pages and sheets on a laptop, left out.** The coachless review's L7 asks for a laptop-sized
  page too. Built: only the dock's half; a client's pages keep their phone-wide column (704 to 720 px of 1,440) and
  sheets stay bottom sheets on a laptop. The other way: wider columns, centred dialogs and a laptop layout for the
  client's pages, a UI plan question. Recommendation: wait until the owner says how many clients use a laptop;
  phone first, as the product is.
- **CX16b2 · Max's "every place is taken" line while asks are closed.** The row has Membership show the plans on sale
  as CX02b draws them, with "Paying opens soon" in place of each Ask for. CX02b's line under a full Max says "You can
  still ask: your ask waits in line…", which is not true while nobody can ask. Built: that line is left out while asks
  are closed, so a full Max shows its options, prices and "Paying opens soon" as Pro does; it comes back once the Whish
  number is filled. The other way: keep the line, or say only "Every place on Max is taken right now." Recommendation:
  keep it as built; Max is listed only once its number of places is set, so a full Max before the Whish account
  exists is rare.
- **CX45a · confirmations heard, not drawn.** The row's own words. Built: "Set saved.", a record's sentence, a set
  or an exercise added or removed, a swap and a note are said to screen readers alone; the set's tick, its segment,
  a record's chip, its burst and the buzz show them, and nothing is drawn over the header or the sets. The other way:
  keep a record's sentence on screen, in a line always kept free under the header, which makes every phone's player a
  line taller, against the row's two columns on a phone on its side. Recommendation: keep.
- **CX45a · a phone's Done key logs the set.** Built: the five boxes say `enterkeyhint="done"`, and where that key
  sends Enter (Android's keyboards) it logs the set as Enter and ✓ do; an iPhone's number pads have no such key. The
  other way: the weight box's key reads Next and moves to the reps box, and only Enter in the reps box or More
  options' boxes logs: one key more on a laptop, and no set logged by a Done tapped only to put the keyboard away.
  Recommendation: keep.
- **CX45a · a program's workout also comes back on the exercise last shown.** Built: every running workout, a coach's
  client's too, opens where it was left while the app is open, after the exercise the address names and the one
  holding typed numbers. The other way: workouts of one's own only, as T5a's rule, so a program's opens on its first
  exercise again. Recommendation: keep.
- **CX45b1 · the leave question's look.** Built: as the kit draws every confirmation, "Stay" as text and "Leave without
  saving" filled, on My profile as on the player, Settings and the coaches' editors; only its words were checked. The
  other way: T9c's `tone="danger"` (the answer that acts outlined in the danger colour, neither filled), or a filled
  "Stay", on every leave question at once. Recommendation: the danger tone everywhere, in a small row of its own, since
  it reaches every coach's editor.
- **CX45b1 · a unit switch on Progress's sheets.** Built: Log weight, Correct weight, Correct start and the measurement
  sheets keep the number on a switch, as the player does (T4, T5b); only the intake's height and weight boxes empty
  (L36). On a correction sheet the switch is how a unit typed wrong is put right. The other way: empty those boxes too,
  so every unit switch in the app behaves alike. Recommendation: keep; their entries can be corrected, and a
  correction sheet would lose the number it was opened to relabel.
- **CX45b1 · the name Today greets the person by.** Built: nothing. Today and Me greet the person by the account's
  name, which a name changed on My profile does not reach: the profile's name is per space (`ClientProfile.FirstName`,
  `LastName`), the account's is one (the coachless code reader's P7). The other way: a name changed on one's own profile
  renames the account, or Today and Me read the space's profile name. Recommendation: the owner's product call, best
  with CX13 (phase B), which replaces a trainee's set-up steps; until then a changed name shows on My profile and on
  staff screens only.
- **CX45b2 · the month-first dates left.** Built: every date field and Progress's Chart values write a day as the app
  does ("Wed 2 Dec", "3 Nov 2025"), and All entries as Your entries does ("Wed 2 Dec", "Mon 3 Nov 2025"); the dates
  the row leaves keep their month-first look: the inbox's day headings (`notification-inbox.models.ts`), workout note
  times (`training-read.models.ts` `workoutNoteTime`), the Meals day ("Thursday, August 20, 2026",
  `today-nutrition.html` `fullDate`), and billing and the platform admin's dates ("Founding since Sep 15, 2026",
  "Sep 1, 2026 to Nov 30, 2026"). The other way: move them in this row. Recommendation: one small words row before
  go-live that writes each through `houseDay` or its day-first long form, with its pins; none is wrong, they only
  differ from the rest.
- **CX45b2 · measurements' decimals.** Built: a measurement keeps up to two decimals, so a girth typed in inches reads
  "80.01 cm" and its change "+0.25 since 2 Dec", while a body weight reads one decimal. The other way: one decimal for
  a girth and a body fat too. Recommendation: one decimal, built with CX42, which redraws Progress's measurement card.
- **CX45b2 · the calendar on a narrow phone at 200% text (found, not built).** The kit's date field calendar is wider
  than a 360 px sheet at 200% text: opening it scrolls the sheet sideways and cuts the Sunday column (Log weight's
  "Day you weighed", seen the same in HEAD's build before this row, `artifacts/trainee-plan/CX45b2/stills-head`). The
  row changed only the field's words, so it is left as it was. Recommendation: a small kit row that lets the grid's
  seven columns shrink to the sheet (smaller day cells and gaps under a container query), checked at 320 and 360 px
  with 200% text.

## 4. Where each finding went

The coachless review's findings (2 December 2026) are mapped to rows in `plan-final.md`, section 8 (the Closes column of its phase tables; `live-journey.md` beside it defines them). The few it left
without a row are phase A's last: CX45a (the player's slips in its L34 and B26) and CX45b1 and CX45b2 (its L12, B20
and B25's phone).

| Finding | Rows | | Finding | Rows |
| --- | --- | --- | --- | --- |
| F1, F2 | T1a, T1b | | P1 | T14a, T14b |
| F3 | T4, T17 | | P2 | T13a, T13b |
| F4 | T4, T11 | | P3 | T14a, T14b |
| F5 | T4 | | P4, P5, P6 | T16a, T16b |
| F6 | T9a, T9b, T9c | | P7 | T20a, T20b |
| F7 | T9a, T9c, T10a | | P8 | T14a, T14b |
| F8, F9 | T5 | | P9 | T16b |
| F10, F11 | T3 | | P10 | T13a, T13b |
| F12 | T12a, T12b | | P11 | T16a, T16b |
| F13 | T4, T15 | | P12 | T21 |
| F14 | T3 (D6) | | P13 | Later (D17); its second half T14a |
| F15 | T2a, T2b, T2c | | P14 | T18 |
| F16 | T4; the rest is the lawyer's | | P15 | T19 |
| S1, S2 | T15 | | W1, W2, W3 | T22 |
| S3 | CX23a, CX23b | | S4 | T21 |
| S5 | T14, T15, T20, T1a; exporting is left out | | SR1, SR2 | T8 |
| V1, V4, V6, V9 | T6 | | SR3 | T16a, T16b |
| V2, V11, V13 | T1b | | SR4 | T7 |
| V3 | T3 | | SR5 | T6 |
| V5, V7, V12 | T5 | | X1 | T0 and the runner's final check |
| V8 | T10b | | X2 | T8 |
| V10 | T14b | | X3, X8, X9 | T5 |
| V14 | T13b | | X4 | T3 |
| X5 | T6 | | X6 | T23 |
| X7 | T11, T3, T1a | | X10 | T1b |

The second review's corrections: F5 is narrowed in T4; F12 is ADR 0031 as approved, so D10 and a new ADR
change it (T12a); F14's exact reads shape T3's sentence; F15's first hole is a launch gate (T2a); P7's "turn
to pay, not a place" shapes T20a; P14 sits before any money (T18). Its visual scan: the empty player T5, the
Free Training tab T10b, My plan at 320 px T13b, the library tile T6, the closing dialog T2b, Today at 200% T6,
the bottom navigation T24.

Found while this plan was written:

| # | What | Rows |
| --- | --- | --- |
| E1 | The coach's exercise history never asks whether Training is open: a lapsed or blocked client's sets and set notes stay readable. Every space. | T22 |
| E2 | A finished block under a cancelled plan still holds its days, so the next Start is refused until the old last day. | T16a |
| E3 | Sets logged in a program's workout left open under an ended plan appear in no read. | T16a |
| E4 | The trainee's maxes route has no idempotency key: a double tap writes two records. | T16a |
| E5 | The programs page says a finished program "runs until". | T16a |
| E6 | A Max booked during a Pro+ plan holds a place from the booking but starts when that plan ends. | T20a |
| E7 | Staff's "Start a plan" tells a trainee "It starts once your coach has your payment", and its unpaid row delays later bookings. | T14a |
| E8 | A zero-price Max option can be made and never used. | T14a |
| E9 | The staff's ask notices are never dropped once the ask is booked or closed. | T13a |
| E10 | My plan never reads again: a booked ask still offers "I've paid" until a reload. | T13b |
| E11 | A house setting can change while asks are open, with no count shown. | T19 |
| E12 | A logged set edited after a unit switch is captioned in the wrong unit. | T5 |
| E13 | A diagonal scroll swipes to another exercise. | T5 |
| E14 | "Finish workout?" moves no focus and announces nothing. | T5 |
| E15 | "You", "Coach" and "Set n" in the player cannot be translated, and note times are fixed to en-GB. | T3 |
| E16 | The player's × always goes to Today. | T5 |
| E17 | The sweep drops a confirmed, waiting sign-up two days after the form. | T1a |
| E18 | A stranger's unconfirmed account can block a coach's invitation. | T2c |
| E19 | Change password does not count wrong passwords. | T2a |
| E20 | Legal ticks are recorded before the mailbox is proven. | T2a |
| E21 | The confirm page confirms on load, so a link scanner can take a place. | T2b |
| E22 | With the age setting emptied, the profile's age check falls back to 18. | T1a |
| E23 | "Last time" goes blank when the lift's latest workout holds no loaded set. Every space. | T8 |
| E24 | In a coaching space, a workout left open when the plan lapses can never be finished, and it stops the coach from cancelling the program. | T16c (D21) |
| E25 | The last day to start is hidden while maxes are missing, which is a trainee's first state. | T16b |
| E26 | Coach Today and Clients read every trainee with no paging. | T23 |
| E27 | The removal email says "contact your coach directly", and leaving says the space "can invite you back". | T3 |
| E28 | History and the summaries load every earlier set of the lifts shown. | T12a |

## 5. What the others do

The first review's section 9 holds the sources on tiers, prices, onboarding and the published numbers. This
section adds the small behaviours, read on 15 November 2026. Nothing was copied.

**Commercial apps: their help centres and public pages.** They publish no source code.

- **A new set.** Hevy adds an exercise with its earlier sets, weight and reps filled in, and shows "previous"
  beside each set. JEFIT fills every set from last time. Caliber shows "Last: 95 lbs" under a field, filled on
  a tap. Hevy refuses 0 reps. (T5)
- **Units.** Hevy asks at sign-up and keeps one setting with an override for each exercise; its API stores
  kilograms. Fitbod: "Previous workouts remain in their original units". (T4)
- **Mistakes.** Hevy has "Discard Workout", edits every set of a finished workout, and warns that a delete
  "will also affect statistics". Strong has "Cancel Workout" and "Edit Workout". Caliber added a delete
  confirmation on 3 Nov 2026. Ladder cannot delete a workout. (T9)
- **A past workout.** Hevy and Strong open one to full detail, with repeat, save as a routine, edit and
  delete on its menu. (T9c, T10)
- **Routines.** Hevy needs a title, and at the finish asks "Update Routine / Keep Original Routine" only when
  exercises or sets changed; Strong asks the same. When a paid plan ends, Hevy keeps every routine usable and
  stops only new ones. Its refusal reads "Free accounts can have up to 4 routines". (T10)
- **Own exercises.** Hevy: name, equipment, muscles, type, and the type cannot change later. Fitbod: "private
  and tied only to your account". Boostcamp gives three free. (T11)
- **Records.** Hevy counts Heaviest Weight, Best 1RM, Best Set Volume and Best Session Volume for weighted
  lifts and most reps for bodyweight ones, shows a banner when the set is ticked, keeps bests at each rep
  count as a quiet table, and gives no record on a first-ever log. Ladder: "max weight or highest 1RM
  estimate". Strong and Boostcamp stop their estimate at 12 reps; Hevy's own table runs to 30 reps and more,
  at 50%, which is what Epley gives at 30. (T12)
- **Programs.** Ladder ticks the day a workout was completed. Boostcamp: a saved program "keeps the version
  you started". Everfit: programs "that clients can start, stop, pause on their own". (T8, T16)
- **Instructions.** Hevy and Strong: a tap on the exercise's name inside the live workout. (T7)
- **Notes.** Private by default everywhere. (T3)
- **Coming back.** Hevy and Boostcamp count weeks with a workout; Boostcamp sends a weekly report; Fitbod
  emails weekly only after a workout. (Left out, later.)

Pages: Hevy `help.hevyapp.com` (articles 34896293707927 sets, 34953292892823 units, 35119576252951 deleting,
38387296276375 updating a routine, 38279350428695 after Pro ends, 38279531346455 records, 36954464726167 the
one-rep-max table) and `api.hevyapp.com/docs`; Strong `help.strongapp.io` (articles 249, 177, 216, 133);
JEFIT `jefit.com/support/faq`; Boostcamp `boostcamp.app/features/personal-records`; Fitbod
`help.fitbod.me` (articles 23560953306263, 28062570249623); Caliber's guides on `caliberstrong.freshdesk.com`;
Ladder `joinladder.com/help-center`; Everfit `everfit.io/on-demand`.

**Open-source trackers: their code, read at these commits.** wger `be0b52c` and its app `b7b7f25` (AGPL-3.0),
Liftosaur `1a49688` (AGPL-3.0), LiftLog `ab30efc` (AGPL-3.0), openGym `2d70e026` (AGPL-3.0), workout-cool
`d52f9f6` (MIT), Flex `0f404e4` (MIT).

- **A new set** copies the last set of this exercise in this workout, then last time's, then nothing
  (Liftosaur `models/set.ts:107-147`; openGym `views/Workout.jsx:1609-1632`). (T5)
- **Two checks, no more.** wger refuses a set with neither reps nor weight (`manager/models/log.py:255-264`).
  openGym asks "Is that right?" above twice the exercise's best (`lib/typo-check.js:45-55`). (T5)
- **Weights are stored as typed, with their unit**, and a unit switch never rewrites history (Liftosaur
  `models/weight.ts:435-455`; LiftLog `db/schema.ts:129-134`). TB Gym already does this.
- **The day of a workout** is the owner's local day of its start, so one that crosses midnight stays put
  (wger `manager/models/session.py:131-153`). (T8)
- **Records.** LiftLog and openGym keep heaviest weight and best estimated one-rep max apart and give nothing
  on a first session (`store/stats/personal-records.ts:89-148`; `lib/set-records.js:103-159`). openGym's live
  badge and its summary disagree because they are two functions: T12a uses one.
- **The screen lock** is asked for again on every return to the page (openGym `lib/wakelock.js:16-64`). (T5)
- **None of them keeps a removed workout or an old value.** All hard-delete. T9 keeps both.
- **None suggests a training max from the log.** Liftosaur's is typed, at 0.9 of the one-rep max. (T16)

**Paying by hand, limited places and safe sign-up: published pages.**

- **Paying by hand.** WooCommerce's bank transfer shows the account and "Please use your Order ID as the
  payment reference", holds the order "On hold" with no time limit, and emails at each step. Shopify marks
  such an order unpaid, sends up to five reminders, and emails when staff mark it paid. Stripe gives each
  payer a reference and matches on it, then on the amount. A wallet service that takes Whish deposits asks
  for the receipt's picture, the amount, the name and the phone, requires that the name "exactly match the
  name registered", and allows "No third-party transfers". Sellers warn that "Screenshots can be faked", and
  a Whish merchant's review says "a client sent me a fake receipt". (T13, T14, T19: staff book only on what
  the account shows, every step is told, and the name and number sent from are asked.)
- **Whish's own pages.** "Your Whish Account is for personal use only", and a payment link's payments "must
  be for personal, non-commercial purposes"; the link is paid by card. A transfer is cancelled only with
  "confirmation from the receiver". Businesses get a Collection service and Whish Pay, a checkout for
  websites. No page says whether a sender's receipt shows an id, or whether a note can go with a transfer.
  (Section 3, the owner's steps.)
- **Limited places.** Future says a full coach is "fully booked" and offers "her private waitlist" or
  "another top coach" in the same breath. RP's application "takes about three minutes", then a call. A solo
  coach's form says "This form does not guarantee you a spot." Where places are released, the offer is in
  writing and has one deadline, 72 hours at MAGFest and 24 at Texas State, and then goes to the next person.
  (T20)
- **Safe sign-up.** The study of pre-hijacking (Sudhodanan and Paverd, 2022) found 35 of 75 services open to
  it; the cause is "failure to verify ownership of the claimed identifier". OWASP: answer a sign-up the same
  way for a new and a known email; "Preserve the original email address as entered"; "Avoid
  provider-specific transformations (e.g., Gmail dot removal) unless fully controlled". NIST SP 800-63B-4:
  no composition rules, a check against known common passwords, and 15 characters for a password used alone.
  (T2a)
- **Coming back without a native app.** On an iPhone, web push works only for a web app added to the Home
  Screen, and it needs a service worker. Bulk email needs SPF, DKIM, DMARC and one-click unsubscribe. (Left
  out, later.)

Pages: `woocommerce.com/document/bacs`, `help.shopify.com/en/manual/payments/manual-payments`,
`docs.stripe.com/payments/bank-transfers`,
`blog.kazawallet.com/how-to-deposit-lebanese-pounds-via-whish-money`, `whish.money/terms-conditions`,
`whish.money/add-transfer`, `whish.money/corporate-solutions`, `rpstrength.com/pages/coaching-application`,
`super.magfest.org/badge-waitlist`, `usenix.org/conference/usenixsecurity22/presentation/sudhodanan`,
`microsoft.com/en-us/msrc/blog/2022/05/pre-hijacking-attacks`, OWASP's Authentication, Forgot Password and
Email Validation cheat sheets, `pages.nist.gov/800-63-4/sp800-63b.html`,
`support.google.com/mail/answer/7436150`, `proton.me/support/creating-aliases`, Fastmail's plus-addressing
help page, `webkit.org/blog/13878`.

## Appendix A · The words a trainee reads

Built by T3. "Trainee" is someone on Free or Pro (`ProPlus` in code; Pro+ before CX03a); a Max trainee keeps today's words unless the last column
says otherwise. Where a row says "for everyone", the sentence changes for coaches' clients too, because it is
true for all.

| Where | Today | A trainee reads | On Max |
| --- | --- | --- | --- |
| `features/notifications/notifications.html:75` | "When your coach sets up a program, shares a week or leaves a note on a workout, it shows here." | "News about your plan and your account shows here." | as today |
| `features/account/client-account.html:103`; `features/notifications/notification-preferences.html:56` | "Emails from your coach and quiet hours"; "Email me about my coaching plan" | For everyone: "Emails about your plan and quiet hours"; "Email me about my plan" | the same |
| `features/account/client-account.html:191` | "Your coaches" | For everyone: "Where you train" | the same |
| `features/profile/client-profile.html:21, 25, 32, 35, 63, 67` | "A few short questions so your coach can plan for you. …"; "What your coach knows about you. …"; "Your coach has your answers and can plan around them. …" | "A few short questions about you and your training. Your answers are saved at the end of each step."; "Your details and answers. Change your answers with Edit."; "Your answers are saved. You can change them any time from Me." (CX45b1, for everyone: "saved at the end of each step", "Change your answers with Edit.") | as today |
| `features/intake/intake.models.ts:260, 262, 264`; `intake-fields.ts:312` | "So your coach knows who they are working with."; "What do you want out of coaching? Your coach builds your plan around it."; "So your plan fits the way you live and eat. …"; "So your coach can reach you." | "So TB Gym knows who you are."; "What do you want out of training?"; "All of this is optional."; "So TB Gym can reach you about your plan." | as today |
| `features/progress/photo-sheets.ts:230, 395, 494`; `entry-sheets.ts:412`; `progress-entries.html:337` | "Your coach can see these photos. …"; "… your coach cannot see it."; "It leaves your coach's view. …"; "Photo removed. Your coach can no longer see it."; "Your coach cannot see these. …" | "TB Gym's coach can see these photos. …"; "… TB Gym's coach cannot see it."; "It leaves TB Gym's coach's view. …"; "Photo removed. TB Gym's coach can no longer see it."; "TB Gym's coach cannot see these. …" | as today |
| `features/progress/progress-entries.models.ts:55` | "Added by your coach" | "Added by TB Gym" | as today |
| `features/progress/progress-dashboard.html:442-450` | "Nutrition logging" / "This is not part of the current plan." | CX03b: "Meal plans" / "Meal plans come with Max, coached by TB Gym." | not shown |
| `features/nutrition/today-nutrition.html:3-45`; `features/checkins/my-checkins.html:5-7`, `checkin-flow.html:8`; `features/messaging/messages.ts` (empty list) | "See what your coach planned, then log what you ate." and the week of days; "Your coach's questions, one at a time. …"; "Check-ins are closed"; "No messages yet" / "Your coach starts the conversation. …" | CX03b, where the plan holds none: "Meal plans come with Max", "Check-ins come with Max", "Messages come with Max", each over "With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and Pro you train on your own." and Back to Today; no lede, no week. Closed for another reason, Messages' empty list says "Messages are closed" over the plan's sentence, and an open one "Your messages show here." | as today |
| `core/client-self/closed-words.ts` (was `core/i18n/display-labels.ts`) | "Your coach has paused your access, so check-ins are closed." (and meals', messaging's); "Your coaching has ended, so … closed."; "… is not in your plan. Ask your coach." | CX03b: "TB Gym has paused your access, so … closed."; "You no longer train with TB Gym, so … closed."; "Meals aren’t part of your plan." where no card shows. While who reads is not known, for anyone: "Your access is paused, so … closed."; "Your place here has ended, so … closed."; "… aren’t part of your plan." | TB Gym's two sentences; "… Ask your coach." kept |
| `features/training/training-read.models.ts:86-104`; `features/dashboard/today.models.ts:405-419` | "Your coach has paused your access."; "Your coaching plan has ended. Contact your coach."; "Training is not available. Contact your coach." | "TB Gym has paused your access."; "Training is closed for now. Check back soon."; "Training isn't available right now." | as a trainee |
| `features/training/training-program.html:3, 309`; `training-program.ts:273` | "Your program"; "Train on your own"; "… it counts as done late." | "Your workouts" (T10b); as today; as today | "No program yet" / "Your coach will put your program here. Until then, start a workout of your own."; and ", and your coach sees that" |
| `features/training/today-training.html:581, 737, 745`; `today-training.ts:243, 1322, 378, 1211` | "Note for your coach"; "Send note"; "Coach"; "Your note to your coach isn't sent. …"; "Your coach set these loads in …"; "The one your coach prescribed" | "Note (optional)"; "Save note"; "TB Gym"; "Your workout note isn't saved. …"; "This program's loads are in …"; "The one the program lists" | as today |
| `features/share-cards/share-card.models.ts:213`; `share-sheet.html:29` | "{name} · coached by {space}"; "Only you can share this, and your coach never posts for you." | "{name} · trains with TB Gym"; "Only you can share this. TB Gym never posts for you." | "{name} · coached by TB Gym"; as today |
| `features/training/exercise-pool.html:3, 13, 15, 23, 107`; `pool-exercise.html:26, 28, 47`; `pool-picker.html:50`; `features/dashboard/client-today.html:436`; `today-training.html:118, 238`; `training-program.html:311` | "TB Gym's pool"; "The pool isn't open here"; "TB Gym's exercise pool is for people training with TB Gym's own space."; "The pool is closed for now"; "No exercises are in the pool yet. …"; "This exercise isn't in the pool"; "… from TB Gym's pool …" | "TB Gym's exercises"; "The exercise library isn't open here"; "TB Gym's exercise library is for people who train with TB Gym."; "The exercise library is closed for now"; "No exercises yet. TB Gym adds them, so check back soon."; "This exercise isn't in the library"; "… from TB Gym's exercise library …" | the same |
| `features/training/house-programs.html:229`; `house-programs.models.ts:324, 444`; `Application/TrainingApplicationService.HousePrograms.cs:546` | "Last day to start it under this pass: …"; "… your pass ends on …. Start it under your next pass."; "Your Pro+ pass isn't running now …" | "plan" throughout (T16b rewrites the first): "… your Pro plan ends on …. Start it on your next plan."; "Your Pro plan isn't running now …" (CX03a: Pro, from the one source) | the same |
| `features/training/house-programs.html:56, 100, 120, 124`; `house-programs.models.ts:519`; `Application/TrainingApplicationService.HousePrograms.cs:474`; `StrengthApplicationService.cs:57` | "Pro+ until {day}"; "Starting a program needs Pro+. Free keeps running, with everything you logged."; "Ask for Pro+"; "Pro+ can't be asked for yet."; "Typing your max is for a program, which needs Pro+." | CX03a (Q3): "Pro until {day}"; "Starting a program needs Pro. Free stays yours, with everything you logged."; "Get Pro"; "Paying for Pro opens soon."; "Typing your max is for a program, which needs Pro." | the same: a Max trainee still holding a Pro plan reads "Pro until {day}" and Pro's refusals |
| `features/training/house-programs.html:75` | "You're on Max, so your coach picks your program and puts it on Training." | not shown | While waiting for a coach: "You're on Max. TB Gym will give you a new coach, who picks your program." |
| `features/account/leave-workspace.html:6-7, 29-31` | "Stop being a client of {space}. Your TB Gym account and your other coaches aren't affected."; "… can invite you back later as a new client." | "Stop training with TB Gym. Your account and any coach you have aren't affected."; "… You can sign up again later, as a new person." | the same |
| `features/account/leave-workspace.html`, `leave-workspace.ts` (TB Gym's own space) | "Leave {space}"; "Leave {space}?"; "You lose access right away, including your history there. Your open plans and programs are closed, with no refund."; "The owner will see this. …"; Stay as text, Leave permanently filled | CX03b: "Leave TB Gym", the lede ending "To erase your details too, close your account on Me."; "Leave TB Gym?"; "You lose access right away to the workouts and records you logged here. Any paid plan ends with no refund, and so does any program you follow."; "TB Gym will see this. …"; Stay filled, Leave permanently outlined in the danger colour | the same |
| `features/account/close-account.html` (Me, TB Gym's own space) | "Leave every coaching space and erase your details from TB Gym. …"; "You leave every coaching space you're part of, and any coach who coaches you is told you left." | CX03b: "Leave TB Gym and any coach you have, and erase your details. You can't undo this."; "You stop training with TB Gym, and any coach you have elsewhere is told you left." | the same |
| `features/dashboard/no-space.html` | "… To join one again, ask your coach to send you a new invitation." | For everyone, CX03b: "… To join a coaching space again, ask its coach for a new invitation.", with "No coach? Train with TB Gym, free." and a Train with TB Gym link while TB Gym's sign-up is Open or Full | the same |
| `features/dashboard/client-today.html` (header); `features/account/client-account.html` (Me's card) | TB Gym's mark with "Self-directed · {space}"; the initials alone; Me's "Self-directed" over the space's stored name | CX03b: no mark on Today; the initials over "Me" (TB Gym's own space, for everyone there); Me reads "Free · training with TB Gym", "Pro · TB Gym's programs" or "Training with TB Gym" | the coach's chip and card as today; "Me" under the initials |
| `features/training/today-training.html`, `today-training.ts`, `correct-set-sheet.ts` (TB Gym's own space) | "Load", "Load (kg)"; "RPE (optional)", "5 to 10, in half steps"; "Reps left (optional)"; "RPE is a number from 5 to 10 …", "Reps left is a number from 0 to 5 …" | CX03b: "Weight", "Weight (kg)"; "How hard (optional)", "RPE, 5 to 10 in half steps"; "Reps you had left (optional)"; "How hard is a number from 5 to 10 in half steps, like 8 or 8.5.", "Reps you had left is a number from 0 to 5 in half steps, like 2 or 1.5." | the same |
| `features/training/exercise-pool.models.ts`, `own-workout.models.ts` (the library, an exercise's page, the picker) | "Quadriceps", "Hamstrings", "Adductors", "Abductors" | CX03b: "Front of thighs", "Back of thighs", "Inner thighs", "Outer thighs" | the same |
| The player's title, Today's card, Training's finished workouts, a past workout's page (a workout of one's own nobody named) | "Workout" | CX03b: "Your workout" (the server keeps storing "Workout") | the same |
| `features/train/train.models.ts:250-254` | "You are already part of this coaching space." and two more "this coaching space" refusals | "You're already training with TB Gym."; "You were on TB Gym's team, so you can't sign up to train with it. Talk to its owner."; "TB Gym ended your place or blocked your access, so you can't sign up again by yourself. Ask TB Gym to invite you back." | not shown |
| `Modules/Notifications/NotificationTemplates.cs:232, 195, 176, 113` | "Another member of your coaching space's team can now see your training and progress. …"; "Your coach left a note on {workout}"; "Your coach set up a new program"; "It starts once your coach has your payment." | "Someone else on TB Gym's team can now see your training and progress. …"; "TB Gym left a note on {workout}"; "TB Gym set up a new program"; "It starts once TB Gym has your payment." | as today |
| `Modules/Tenancy/WorkspaceNoticeMailContracts.cs:94-99` (email) | "… If you think this is a mistake, contact your coach directly." | For everyone: "… contact the people who run it." | the same |

Not in the table, because they are true for their reader: Max's check-in, nutrition and chat lines; My plan's
trainee branch, which already says "TB Gym"; the confirmation email. The sign-in page and the no-space screen
are T4's and T1b's.
