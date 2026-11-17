# Trainees and clients without a coach: review of 15 November 2026

Asked for by the owner on 14 November 2026: a full check of how the app handles people who train without a
coach (the house's trainees on Free, Pro+ and Max) and clients left without a coach in a coach's space. Nothing
was built or changed. Everything below was seen on a throwaway copy of the app at commit `124cc0d`, or read in
the code, and each finding says which.

## 1. The answer

**The foundations are sound. The product on top of them is not ready for a stranger, and it is not ready to
take money.**

What is sound: the rules on the server. The security review found no way for one person to read another's
data and no hole in the owner privacy split. The review of a trainee's life from sign-up to closing found no
way to get a paid feature without a recorded payment. Asking for a plan never locks or shortens anything. Closing an account works and says honestly what is
erased. The screens look finished, and a scripted sweep of 135 views found no sideways scroll, no serious
accessibility failure and no console error.

What is missing is one idea, and it explains the feeling that something is missing:

> A trainee was built as **a coach's client with the coach taken away**. In a coaching space the coach is the
> person who tells the client what is happening, fixes their mistakes, answers them and notices when something
> is wrong. Take the coach away and each of those jobs became nobody's job.

So the trainee who pays is told nothing. A workout started by mistake cannot be thrown away. A note "for your
coach" goes to no one. A person who confirms their email on a full week is told to ask their coach for an
invitation. On the staff side, money that a trainee says they sent appears on no list, while Today says "All
caught up".

The build itself shows the same seam. Eighteen chats built eighteen rows in three days. Each one wrote down
the gap it saw and passed it to a later row, and about ten of those hand-offs were never picked up
(section 12).

**Five things I would not go live without:**

1. Fix the sign-up dead ends (F1, F2) and the first-set failure (F5).
2. Give the trainee a way out of mistakes: discard a workout, open a past workout (F6, F7).
3. Tell the trainee about their money and their plan, and show staff a list of asks waiting (P2, P3).
4. Remove the two traps that make a paid Pro+ pass useless: the one-day window to start a program (P4) and
   the workout that blocks every program (P5).
5. Rewrite the words that speak of a coach to people who have none, starting with "Note for your coach" (F10,
   F11).

A comparison with fifteen other products, checked on their own pages (end of section 9), points the same way
and adds three things. Every free logger checked saves a few routines for the person, and the house saves
none. Most people who try a paid plan do it on their first day, which is the house's emptiest. And coaching
elsewhere is promised by the week, while the plan thinks of Max by the month.

Sections 3 to 7 list every finding. Section 8 connects them. Section 9 answers "is there a better way".
Section 10 is a suggested order of work, and section 11 the decisions that are yours.

## 2. What I checked, and how

- **Read:** the plan's N9 rows and their 264 recorded choices (`docs/NOTES-PLAN-2026-11.md`), the rules, and
  the code of the eighteen rows (about 120 server files and 170 web files).
- **Ran:** a copy of the app of its own (database `tbgym_review`, API on port 5481, web on 4481, the Worker
  for notices). Your demo stack on ports 5134 and 4200 was running and was not touched.
- **Walked in a real browser,** phone size first: the public page with sign-up closed, open and full; signing
  up; the first workout on Free; history, Progress, Me and My plan; asking for Pro+, "I've paid", the staff
  booking it; typing maxes and starting a program; a program workout; asking for Max with one place and two
  people; a Max trainee's first day; closing an account; a coach's client joining TB Gym with the same
  account; a coach removed so that three clients wait for a coach; a pass stopped in the middle of a program
  and bought again.
- **Four code reviews in parallel,** each by a separate reader who was given the code and not my conclusions:
  the trainee's life across the rows, security and tenant isolation, the screens' code, and the builders' own
  recorded gaps. I replayed their main claims against the running copy before keeping them.
- **A scripted sweep:** every trainee screen for three people (Free, Pro+, Max) at 320 and 390 px, light and
  dark, and at 200% text.
- **Compared:** fifteen other products (workout loggers, program apps, coaching apps and the tools coaches
  use), in a separate research pass that opened about 75 pages on 14 and 15 November. I opened ten of them
  again myself. The result and the sources are at the end of section 9.

**Not checked:** real emails (the copy has no mail provider), a real iPhone, the production stack behind
nginx, hundreds of trainees at once, the house's Coach leaving, Max's meal plan and check-in (they are the
coach features that already exist), four weeks passing by themselves (I cancelled a pass instead), Free's
yearly renewal, and the full backend suite. The plan runner's own final check of the full suite on this
commit did not finish on 14 November ("a run was cut short"), so the whole suite has not passed on the final
code yet.

Marks used below: **[seen]** I saw it in the browser or replayed it against the running copy. **[code]** read
in the code, not run. **[recorded]** the builders already wrote it down in the plan, with the line number.

## 3. The Free trainee: before any stranger signs up

The walk today, counted from the code and done by hand: six pages, one sheet and the mail app; ten typed
fields; eleven taps from the public page to the first logged set. After sign-in nothing is asked and nothing
is explained.

### Getting in

**F1. Someone who confirms their email on a full week is told to ask their coach. [seen] [recorded 1911]**
Sign-up takes a place when the email link is opened, not when the form is sent. A person who opens it after
the week filled reads "Email confirmed", signs in, and lands on "You are not part of a coaching space right
now... To join one again, ask your coach to send you a new invitation." Only the public page, if they think to
go back to it, says their place is waiting. When places opened again in my copy, the same screen still showed,
though the server already knows the person is waiting. In dark mode that screen also has a white header band
over a dark page. `features/dashboard/dashboard.html:5-13`, `features/auth/confirm-email.html:10-14`.

**F2. The email link cannot be sent again. [code] [recorded 1889]** It lasts one day. After that the person
can neither confirm nor sign up again for two days, and sign-in answers "Confirm your email before signing
in." with no button. `features/auth/sign-in.ts:64,114`.

**F3. The public page sells nothing, and nothing leads to it. [seen]** The whole offer is two sentences:
"Train on your own, with no coach. Pick exercises, log your workouts and keep your history." No picture of the
app, no word about the exercise clips, the programs or the coaching, no price. The third line a visitor reads
is "Training days follow Beirut time." The coaches' homepage and the sign-in page both still say "Clients join
by invitation from their coach", and neither links to it. When sign-up is closed or full the page keeps no
email and offers no reminder. A new trainee is then sent to a sign-in page headed "Coach and client access:
sign in to your coaching space". `features/train/train.html`, `features/auth/sign-in.html:2-4,88-94`.

**F4. Sign-up can open on an empty exercise library. [seen]** A new space has no exercises and nothing is
seeded. I opened sign-up, signed up, and got "No exercises yet... check back soon", and "Start a workout"
still started a workout with nothing to add. A trainee cannot add an exercise of their own, so whatever is
missing from the library cannot be logged at all.

**F13. Nothing is asked and nothing is explained. [seen]** No goal, no experience, no days a week, no kg or
lb. Nothing mentions Pro+ or Max. The profile under Me stays "not started" for ever, so the staff list shows
every trainee as "Not set up yet". When a trainee does open it, it asks about their work, steps and foods "so
your coach can plan for you". `features/intake/intake.models.ts:260-266`.

### The first workout

**F5. The first set of every new trainee fails. [seen]** "Weights in: kg | lb" starts with neither chosen.
Logging a set answers "Select kg or lb before saving a load." The choice is forgotten at the next workout,
though Me already holds a kg or lb setting for body weight. `features/training/today-training.ts:209,826`.

**F6. A mistake cannot be undone. [seen] [recorded 1938, 1957]** A workout started by accident has two ends:
leave it open for ever (it blocks the next one), or finish it empty, and then "this workout stays in your
history with no sets, and you can't change it afterwards". A finished workout can never be corrected or
removed, so 800 typed for 80 stays a personal record for good. These rules protect a coach's view of a
client's work. For someone logging for themselves they are a reason to leave.

**F7. A past workout cannot be opened. [seen]** History shows the date, "3 of 3 sets", kilograms lifted,
minutes and any records. The exercises and sets are not shown anywhere. The page promises "keep your
history". `features/training/training-program.html:401-439`.

**F8. Every set is typed from nothing. [seen]** A new set does not copy the one before it. The plus button
starts from zero (2.5 kg, 1 rep). Pressing the tick with both boxes empty saves an empty set as done.

**F9. One exercise per screen, and you land on the last. [seen]** After adding two exercises the player opens
"Exercise 2 of 2". With five, the trainee pages back four times to begin.

**F12. Almost every set is a "personal record". [seen]** The rule is the heaviest weight at that exact number
of reps, so the first set at each rep count is always one. I logged 60 kg for 8, then 60 kg for 7, and the
second was announced as a new personal record. A new trainee's first weeks are a stream of them.
`Modules/Training/.../WorkoutPersonalRecordRule.cs`.

### Words, privacy and safety

**F10. "Note for your coach" reaches nobody. [seen] [recorded 2086]** On a TB Gym program the player offers
"Note for your coach" and "Send note". I wrote "My left knee hurts on the way down. Should I keep going with
this program?" and it answered "Workout note added." No staff member received anything, by design: only a
Max trainee's notes are told to anyone. A paying person can report pain to an empty room.
`features/training/today-training.html:578-582`.

**F11. The trainee's screens speak of a coach they do not have. [seen] [recorded 1917, 1965, 2000, 2146]**
The ones I met: the empty Notifications page ("When your coach sets up a program..."), Me ("Emails from your
coach and quiet hours"), the profile ("so your coach can plan for you", "So your coach can reach you"), the
share card on a Free trainee's record ("Ziad · coached by TB Gym coaching space"), photo screens ("Your coach
can see these photos"), a closed Training tab ("Your coach has paused your access"), and the Max trainee's
Training tab ("Train on your own"). Four rows each passed this to "a small words row" that was never built.
Also: "TB Gym's pool" reads as a swimming pool, and the same thing is called a plan in one place and a pass in
another.

**F14. Who at TB Gym can open a trainee's logs is not said. [code]** The house's Coach can open the workouts,
weigh-ins, measurements and progress photos of every trainee, Free included. The trainee reads
"Self-directed". This is the rule as written (both partners see the trainees, then the Coach keeps the private
side), but it was decided for coaching, and nothing on screen tells a Free trainee. See decision D6.

**F15. The public form can be abused. [seen, replayed] Medium.** No critical hole was found. Four things
should be closed before the form is public:
- Someone can sign up with another person's email and their own password. When the real owner later opens the
  link in their mailbox, the stranger's password works on that account until the owner resets it.
- The form tells whether an email already has an account, with no trace left.
- One mailbox with "+tags" can take every place of the week, each alias a new account.
- Wrong passwords typed into "Close my account" are not counted toward the lockout.

**F16. The legal texts are not there. [recorded 1352, 1910, 2016, 2136]** No consumer terms are published, so
the form asks for none. The age is not said before sending. No health consent is asked on Max. The promise in
the closing dialog is the chat's wording, not the lawyer's. These are yours and the lawyer's, and they come
before strangers.

## 4. Pro+ and Max: before any money is taken

**P1. No screen makes a Pro+ or Max plan. [seen] [recorded 2148]** "New plan" has no place to say which TB Gym
tier a plan is, and trainees are only offered plans that carry one. I had to create both through the API. Until
then the trainee reads "Pro+ can't be asked for yet." `features/commercial/product-sheets.ts:722-728`.

**P2. The trainee who pays is told nothing. [seen] [recorded 2035, 2138, 2131]** After "I've paid" the card
says "TB Gym books your plan once the money is there", with no time and no one to contact. When staff booked
it, the trainee's notifications stayed empty and Today did not change by a single word. The same silence
covers an ask closed with a reason, a pass ending, a pass cancelled by staff, a Max place opening and Max
ending. `Infrastructure/Application/HousePlanAskService.cs:488-517`.

**P3. Money waiting appears on no staff screen. [seen]** With one trainee saying "I've paid" and two asks
open, the Coach's Today read "Nothing needs you today. All caught up. Nice." and Clients read "nobody needs
attention". The only signal is a bell notice. Once it is read, the ask can be found only by opening trainees
one by one. Asks never lapse and the trainee cannot nudge.

**P4. A 4-week pass with a 4-week program can be started on one day only. [seen] [recorded 1334]** A program
must end inside the pass, and the pass starts the day staff press Book. With both four weeks long, the page
reads "Last day to start it under this pass: Sun 15 Nov", the booking day itself. The trainee is not told the
plan was booked (P2), so a person booked at night opens the app the next morning and can never start that
program on that pass. The demo set up for the partner showing uses exactly these two lengths.

**P5. A workout left open blocks every program, even under a new paid pass. [seen] [recorded 2085]** The
worst thing I found. A trainee on Pro+ had a program workout open. The pass stopped (I cancelled it; an
ordinary last day does the same). The workout vanished from Today and could not be opened. The trainee paid
again and was booked a new pass. Every program then answered "Finish the workout you started in Strength Base
1 first", while Training said "This program came with a plan that isn't running now, so its sessions are
closed", with a paid pass running. The server does accept finishing that workout (I sent the request by hand
and everything unlocked), but no screen offers it. The row that built this wrote "fix before Pro+ is switched
on". `features/training/training-program.ts:166-171`.

**P6. A started program cannot be stopped or swapped. [code]** The confirmation says "One program at a time:
TB Gym's other programs wait until it ends." A wrong choice on day one holds its dates to the last day, and by
then the pass is spent.

**P7. One tap can stall Max. [seen] [recorded 2127]** With one place, the first trainee tapped "Ask" and paid
nothing. The second trainee, ready to pay, was told "A Max place isn't open for you yet... don't send money",
and could no longer ask for Pro+ either, because only one ask may be open and an ask cannot be withdrawn. He
is not shown his position and will not be told when a place opens. "I've paid" is taken on trust, so anyone
can hold a place with it. Staff can close the first ask, but nothing shows them it has been idle.

**P8. Staff have a second, wrong way to sell a plan. [seen] [recorded 1930, 2056, 2141]** The ordinary "Start
a plan" on a trainee's page lists Pro+ and Max. Choosing Pro+ shows a false warning ("already has Free from
15 Nov 2026 to 14 Nov 2027. Start on Mon 15 Nov 2027 or later") and then books an unpaid pass whose days are
already running, which is what asks were built to prevent. The trainee then reads "It starts once TB Gym has
your payment", with no number to pay to. The Free plan's own menu offers Renew, Pause and Cancel, all refused
by the server.

**P9. Paying for Pro+ hides the free logger. [seen] [recorded 1962]** While a program runs, "Start a workout"
and "Browse exercises" leave Today and Training. The server still allows both, and the exercise page still
works by its address. A trainee on a two-day program cannot log a third day from any visible button.

**P10. Nothing leads the paying trainee to the programs. [seen]** The only door is Training, then "TB Gym's
programs". Today and My plan do not link to it.

**P11. "Type your training max" with no help. [seen]** Four empty boxes and one sentence. A beginner, who is
the buyer of a ready-made program, does not know what the number is. The app held that trainee's logged sets
from an hour earlier and suggested nothing.

**P12. A Max trainee's first day is empty. [seen]** After booking: no notice, no welcome, and "Your coach
will put your program here." Nothing asks for the goal and health answers the coach needs. If the app was
open while staff booked, the Messages and Nutrition tabs do not appear until a reload [code].

**P13. A booking cannot be corrected. [code]** Booked on the wrong trainee, or a day early, it can only be
cancelled, and the receipt stays in money received. A Pro+ price option can also be made without Training,
and a pass sold on it starts nothing.

**P14. The house is billed for its own Free trainees. [code] [recorded 1928]** Every trainee counts as a
billable client on the house's TB Gym invoice. Only a discount with an end date covers it. If that invoice
goes unpaid, the house's staff become read-only and no payment can be booked, while trainees keep paying.

**P15. The Whish number is one unchecked field. [code]** A wrong digit sends trainees' money to a stranger,
and changing it tells nobody who is in the middle of paying.

## 5. The staff side

**S1. Trainees are shown as coached clients. [seen]** A Free trainee's row reads "Coached by Joelle Rizk",
"Active · 364 days left", "Ends 14 Nov 2027", "Not set up yet", and their page offers "Messages go through
Joelle Rizk" and "End coaching". Free never ends and nobody coaches them. The server already sends a
"self-directed" mark with every row and no staff screen reads it, so there is no way to list who is on Free,
Pro+ or Max. `features/clients/clients.models.ts:189`, `features/clients/clients.html:209-213`.

**S2. Free sign-ups swell the business numbers. [seen]** Three sign-ups made Today read "Active clients: 3 of
3" and the Coach "3 clients". With three hundred, the numbers a coaching business reads stop meaning anything.

**S3. There are no numbers for the house itself.** How many signed up, logged a first workout, came back in
week two, asked, paid. The admin's House page shows this week's places and the six settings.

**S4. One Coach holds everything. [code] [recorded 2102]** If the house's Coach is removed or leaves, every
trainee is left with no coach and told nothing, and only the Owner can book or close asks, one trainee at a
time.

**S5. What only a developer can do today:** make a Pro+ or Max plan; see open asks across trainees; see who
is on which tier and how many Max places are taken; undo or re-date a booking; withdraw an ask; send a
confirmation email again; give a waiting sign-up its place; load exercises in bulk; export the list; write to
a Free or Pro+ trainee.

## 6. Clients waiting for a coach, in any coaching space

I removed a coach from the demo gym, which leaves three clients waiting.

**What works. [seen]** The owner's Today opens with "Waiting for a coach (3)... Nobody sees their training
until you give them a coach. Their plan keeps running and they can still log", each with "Choose a coach".
The Team page explains the rule before the owner acts. The client is told ("Your coach has left. Your coaching
space will give you a new coach and tell you when it does"), keeps their program, and the last message is
labelled "Your former coach".

**W1. The chat gives a false reason. [seen]** The waiting client's Messages read "This conversation is
read-only because you now have a different coach." They have none.

**W2. Today's heading breaks. [seen]** At 390 px the chip "Waiting for a coach" pushes the greeting onto two
lines ("Today," then "Jad.").

**W3. The client can reach no one, and check-ins keep falling due. [seen]** Today still shows "Weekly
check-in: overdue", which nobody will read until a coach is chosen, and there is no one the client can write
to.

## 7. Visual and technical list

Visual, all [seen]:

| # | Where | What |
| --- | --- | --- |
| V1 | Add an exercise sheet | Cards stop 62 px short of the edge when an exercise has no clip: an empty slot is kept for it. `features/training/pool-picker.html` |
| V2 | "Not part of a coaching space" | White header band on a dark page |
| V3 | The house's mark | "TB" on Today and Me, "TS" on the share card, the space switcher and the staff shell. Both show on one screen of Me |
| V4 | Today at 200% text | The seven day names run together ("MONTUE WEDTHU") and the circles touch |
| V5 | Player | "Next exercise" and "Finish workout" are two filled buttons side by side |
| V6 | Today, week strip | The tick for a workout done today disappears when a program is started the same day |
| V7 | Finish screen | "Workout done." over "Workout"; "3 / 3 sets logged" on a workout that had no plan |
| V8 | Training tab, Free | Headed "Your program"; the large empty-state picture stays above the history for ever |
| V9 | Progress, Free | With a 30-day limit, "12 w" and "All" are still offered and "12 w" stays selected; the limit's sentence has no link to My plan; Progress uses wider side margins than the other tabs |
| V10 | Staff, access panel | "Open until Sun 14 Nov" for a date a year away, with no year |
| V11 | Sign-up form | The red message stays after the date of birth is corrected |
| V12 | Player | The "Workout started." toast covers the title |
| V13 | Today, on reload | The tab title shows the public homepage's title for a moment |
| V14 | My plan | Max is listed above Pro+; Pro+ and Free both list only "Training", so the list does not show what Pro+ adds |

Technical:

| # | What | Mark |
| --- | --- | --- |
| X1 | The full backend suite has not finished on the final commit (the runner's check was cut short on 14 Nov) | log |
| X2 | A trainee can add workout notes without limit, and Today loads all of them | code |
| X3 | The screen can sleep in the middle of a workout started from Today or Training | code, needs a phone |
| X4 | One failed profile read hides "Start a workout" with no retry | code |
| X5 | Today read once: an app left open overnight shows yesterday | code |
| X6 | All house uploads share one storage allowance; about forty trainees with full photo allowances stop every upload | code |
| X7 | The pool's search also matches staff tags; the server names the house's Coach to a Free trainee and only the screen hides it; the date of birth can be blanked after sign-up | code, low |
| X8 | Inputs outside sign-up are 14 px, so an iPhone zooms on focus; default buttons are 40 px high | code, needs a phone |
| X9 | Number boxes announce a maximum of 0; some form fields have no name, so browsers cannot autofill | seen, low |
| X10 | A coach's client who also joins TB Gym gets the first space by name after signing out and in | code |

The sweep's result, for the record: 135 views, three people and a visitor, 320 px dark, 390 px light and 390
px at 200% text: no sideways scroll, no serious or critical accessibility finding, no console error, no failed
request.

## 8. Connect the dots

Put the findings side by side and they are one finding.

| The coach's job in a coaching space | What a trainee gets instead |
| --- | --- |
| Tells the client what is happening | Silence after paying (P2), after sign-up on a full week (F1), when a place opens (P7) |
| Fixes mistakes | No discard, no correction, no withdrawing an ask, no stopping a program (F6, P6, P7) |
| Hears the client | "Note for your coach" to nobody; no Messages below Max (F10) |
| Sets the client up | No questions, no goal, "type your training max" (F13, P11) |
| Notices something is wrong | Asks on no list, "All caught up" (P3) |
| Sells the next step | Two sentences on the public page; programs behind two taps (F3, P10) |

Three more threads run through it:

- **The free tier shows the weakest part of the product.** The guided player, with targets, rest timer and
  "last time", is the best thing in the app. Free hides it and offers a bare logger that has no saved
  routines, no exercise of one's own, no way to read a past workout and no way to fix one.
- **The paid tier is sold as four weeks on a calendar, but bought as a program.** That mismatch is behind P4,
  P5, P6 and P9.
- **The staff screens count and describe people the way a coach's list does.** They fit forty watched clients.
  They do not fit four hundred people nobody watches (S1 to S3).

None of this needs the architecture to change. One house inside the same app, Free running under everything,
asks that book nothing and payments recorded by hand are all right, and cheap. What is missing is a thin layer
that does the coach's jobs for people who have no coach.

## 9. Is there a better way

Keep the design. Change six things in it. The first four are product decisions (section 11), the last two are
work. The comparison with other apps at the end of this section was checked on their own pages. It corrected
three things I had first written, and they are named there.

1. **Let Free include one starter program.** Every trainee can follow the three-week starter in the guided
   player. More programs need Pro+. Free then shows what is being sold, and "the next program needs Pro+" is
   an upsell a person meets by training, not by reading. This reopens the owner's decision of 11 November
   ("no programs on Free"), so it is yours. The other way to let people try is a free first week of Pro+,
   which four of the apps below do. It works for them because a card takes the money when the week ends.
   Here the week would end at a wall, and in today's build at P5.
2. **Sell the program, not the calendar.** Start a pass's days when the trainee starts a program, not when
   staff press Book. Until that is built, make the Pro+ option one week longer than the longest block and say
   "start within 7 days". No code. A monthly pass is how most coach-written programs are sold elsewhere too,
   but there a card renews it and nobody meets the join between two passes. By hand, every pass has a join,
   and P2, P4 and P5 all sit on one. Where a program is bought on its own, the buyer runs it: Everfit sells
   programs "that clients can start, stop, pause on their own".
3. **Make Max an application, not a queue.** An ask for Max is "I am interested": it holds nothing and does
   not stop the person buying Pro+. Staff see the list and offer a place to one person, who is told and has a
   few days to pay. It removes P7 whole. The large coaching apps put a short quiz, a matched coach and a call
   before the money, and small coaching businesses keep a waiting list. None was found where a first unpaid
   tap holds the place. Before Max opens, write down what a month of it holds (the plan already asks for
   this, line 1342). Every promise found is weekly or better, and the plan speaks of "every month".
4. **Decide who may open a trainee's logs.** My recommendation: nobody on Free and Pro+, the Coach on Max.
   It matches "self-directed" and is the simpler sentence for the lawyer.
5. **Give the trainee the coach's jobs** (section 10, rows 1 to 3, 5 and 6).
6. **Give staff a desk for the house:** one page with trainees by tier, asks waiting oldest first, passes
   ending this week, and people who stopped logging. Keep Free trainees out of the coaching numbers.

What I would not do now: a separate app or database, card payments, or Pro before the basics above. Dropping
Free is not the answer either. Fitbod, Ladder and Future have no free tier, and across all kinds of app a
hard paywall turns five times more downloads into payers than a free tier does (10.7% against 2.1% by day
35). That needs a card and a trial. With money by hand it would only be a wall.

**Saved routines are the one place where the comparison argues against what I first wrote.** I had said they
can wait, because "Start from this workout" already repeats a session. Every free logger checked saves two to
four routines for the person. In the build, every workout of one's own is called "Workout"
(`OwnWorkouts.cs:11`) and cannot be opened (F7), so repeating one means choosing it by its date. Row 2 now
lets a trainee name a workout and start again from a named one. The full routines feature can still wait for
Pro (decisions 28 and 32). When Pro is designed, note where the others draw the line: a few saved routines
free, unlimited ones paid.

### How other apps treat people without a coach

A separate research pass on 14 and 15 November 2026 opened about 75 pages: the companies' own pages first,
then app-store listings, then screen captures of sign-up flows (undated), then reviews. It covers fifteen
products and the published numbers on who stays and who pays. I opened ten of those pages again myself
(marked "checked twice" in the sources) and the figures this section leans on matched. This replaces the
table I first wrote from my own knowledge. Prices are US prices on those days. Nothing was found on how gyms
or coaches in Lebanon take payment.

**Where the house stands apart from everything found:**

1. **Saved routines.** Free saves none. Every free logger checked saves two to four.
2. **The first run.** Nothing is asked and Today opens almost empty. A logger asks the unit and shows
   something to start from. An app that sells programs asks four questions and ends on a plan.
3. **How often a coach looks.** The plan thinks of Max by the month. Every promise found is weekly or better.
4. **Limited places.** The large coaching apps show none. This one is fine for a small coaching business, as
   long as waiting costs the person nothing (P7).
5. **Money by hand.** None of the fifteen does it, so there is nothing to measure it against.

| What they do | Who | The house today | See |
| --- | --- | --- | --- |
| Logging is never what is sold, and a few saved routines are always free | Hevy 4 routines [1], Strong 3 [6], JEFIT 2 plans [16]. None gives zero | Logging is free. No saved routine. "Start from this workout" repeats a past one, chosen by its date | F7, row 2 |
| The free limit is on depth: how far back the charts go, how many exercises of one's own | Charts: Hevy 3 months [2], JEFIT 14 days [16]. Own exercises: 7 on Hevy [1] and on JEFIT [16]; Caliber sells them in Plus [10] | A Progress window the owner sets, which is in line. No exercise of one's own at all | F4, D4 |
| The unit is asked once, in the first run | Hevy [5], Boostcamp [9] | In every workout, and the first set fails without it | F5 |
| A logger asks almost nothing, but never opens on an empty screen | Hevy: the unit, then routine cards and a tutorial card [5]. Strong: example templates such as "Strong 5x5" [7] | Today with one button. The library itself can be empty | F4, F13 |
| An app that sells programs asks goal, experience, equipment and days a week, and ends on a plan or a named first workout | Boostcamp in 29 steps [9], JEFIT 28 [17], Caliber 27 [13], Fitbod 15 [15]. Ladder ends on a "Welcome Workout" [19] | Nothing is asked, and nothing mentions the programs | F13, P10 |
| The paid offer is shown once, at the end of the first run | Boostcamp, with "Continue for free" [9]. Caliber, Hevy and JEFIT show one too [5, 13, 17] | Never shown. The public page is two sentences | F3, F13 |
| Ready-made programs are sold both ways | Free: Boostcamp, 99 of its 132 coach programs [8], and Hevy's routine library [1]. Paid: Caliber Plus [10], JEFIT Elite [16], TrainHeroic [24], Ladder [18], RP [23]. The paid ones still hand a free person some structure: Caliber builds workouts before its paywall [13], and a free JEFIT account keeps 2 plans [16] | No program below Pro+ | D1 |
| A trial or a money-back promise takes the risk out of paying | 7-day trials: Boostcamp [8], Caliber Plus [13], Fitbod [14], Ladder [18]. Money back: RP [23], Caliber [12], Future [20] | Neither | D1 |
| Coach-written programs are mostly sold by the month, and the buyer runs the program | TrainHeroic: 22 of the 23 listings seen were monthly [24]. Everfit: programs "that clients can start, stop, pause on their own" [22]. Trainerize: delivered "the second they purchase" [21] | By the month too. But staff start the pass by hand, the program can have one day to start, and a started program cannot be stopped | P4, P6, D2 |
| Human coaching starts with a conversation and states its promise | Caliber: a quiz, a matched coach and a call [11, 32]; check-ins "several times a week" at the least, replies "within a few hours (within business hours)", 30 days money back [12]. Future: a quiz, a coach, a kickoff call, and changes "from week to week" [20] | Max: a first tap holds the place, the first day is empty, and what a month holds is not written yet | P7, P12, D3 |
| The large coaching apps show no limited places | No waiting-list wording at Caliber [11], Future [20] or Barbell Medicine [31]. Waiting lists do appear at small coaching businesses (seen in search results only) | My plan says when every place on Max is taken | P7 |
| Something calls the person back | Hevy: a monthly report, free, and streaks [3, 4]. Boostcamp: a weekly report [8]. Ladder: a reminder at a time the person picks [19]. Strong: reminders [7] | Nothing is sent to a trainee who closes the app. The code has no reminder, no recap and no push notice | row 10 |
| A coach's tool does not count self-serve people as coached clients | Trainerize: "Basic clients do not count against your plan's client limit" [21] | Every Free trainee counts as an active, billable client | S2, P14, D8 |

**The numbers.** None is about Lebanon, and none is about paying by transfer.

| Figure | What it measures | How far to trust it |
| --- | --- | --- |
| 2.9% | Of the people who download a health and fitness app, the share paying by day 35 at the median app. The best quarter of apps: above 6.2%. All apps worldwide: 2.0% | Good: over 115,000 apps, 2025 data [26]. Paying there is one tap in a store |
| 2.1% and 10.7% | The same share for apps with a free tier, and for apps with none. After a year the two keep people about equally ("nearly identical") | Good, but all kinds of app, not fitness alone [26] |
| 82.1% | Of health and fitness free trials, the share started on the day of the download | Good [26] |
| 37.7% | Of those trials, the share that go on to pay at the median app. About 6.9% of downloads start a trial | Good [26] |
| 19.4%, 8.6%, 3.3% | People still opening a health and fitness app 1, 7 and 30 days after installing it. A second vendor says 28%, 18.1% and 8.5% | Fair: read second-hand, and the two do not agree [27] |
| 10.1% | Of 100,709 beginners on one app, the share still training every week after a year. Half had stopped by week 19. The number of days trained in the first 28 was the strongest sign of who stayed | One app (Fitbod), an author who works there, about 77% paying users, and only people active in each of their first four weeks [28] |
| None | A published rule such as "three workouts in the first week", or any figure for how many app users go on to buy a coach | Not established |

What they mean here:

- Most strangers leave any fitness app within a month. People picked by hand at the partner's gym will not
  behave like strangers, so do not read the test's result against these figures.
- The one early sign of staying with evidence behind it is the number of days trained in the first four
  weeks. Count that in the test, for each person. The plan says two or three weeks. Four would cover the
  window the study measured.
- Only a small share pays, even where paying is one tap. A transfer and a wait will not raise it. So telling
  the trainee (row 6) and showing staff the asks (row 7) come before any price is published.
- Most trials start on the first day. The first day is the house's emptiest: a public page of two sentences
  (F3), nothing asked and no word of Pro+ (F13), and paying that needs a person on the other side.

**What they charge,** for when you set the house's prices. US prices. Nothing was found for Lebanon.

| The house's tier | The nearest thing elsewhere | US dollars a month |
| --- | --- | --- |
| Pro (not built) | A logger's paid plan | Hevy 2.99, Strong 4.99 [3, 6] |
| Pro+ | A program app | Caliber Plus 9 to 12, JEFIT 12.99, Boostcamp 14.99, Fitbod 15.99 [8, 10, 14, 16] |
| Pro+ | A coach's programs by subscription | TrainHeroic 16 to 49, most 29 to 39; Ladder 29.99 [18, 24] |
| Max | One-to-one coaching | Trainwell 149, Future 199, Caliber "around $200" [11, 20, 25] |

**Whish.** Its own fee page lists a Whish to Whish transfer as free, "Through a Payment Link" at 3%, and a
balance limit of USD 3,000 for an individual account and USD 30,000 for a corporate one [30]. The page has no
date and does not say what happens at the limit. The plan already waits for the company's Whish account
before any trainee pays, and the limit is one more reason to. What the payment link does was not checked. It
is worth asking Whish, because a link for each ask could replace the name and number a trainee types under
"I've paid" (P15).

**What the comparison changed in this review:**

- It agrees with: asking the unit once (F5), never opening on an empty screen (F4, F13), programs a buyer can
  stop (P6), a conversation before coaching money (D3), keeping self-serve people out of the client count
  (S2, D8), and a limited Progress window on Free, which is normal.
- It corrected me three times. Saved routines: the paragraph above. The first-run questions: I had three
  (goal, unit, experience), and row 5 now asks what the program apps ask. And I had written that limited
  coaching "is sold this way everywhere", which was too strong (change 3).
- It could not back four lines of my first table, and they are gone: whether those apps let a person edit or
  delete a finished workout, whether a new set copies the last, what they tell a person about their money,
  and how they sign people in. Findings F6, F8, P2 and F3 rest on what I saw in TB Gym, not on other apps.
- It adds one gap my walk did not list: nothing calls a trainee back (row 10).

**Not checked:** Hevy's help centre and pricing page, Fitbod's pricing and help pages, AppsFlyer's own
report, PubMed, RP's coach pages and TrainHeroic's support pages refused to open. The sign-up flows are
screen captures with no date. Nobody's emails or push notices can be seen from outside. How other apps treat
a training max the person types (P11) was not looked at.

Where TB Gym is different on purpose: payment by hand through Whish, and a real local coach behind the
programs. That fits the country: the World Bank put Lebanon's cash economy at 45.7% of GDP in 2022 [29]. It
also makes telling the trainee more important, because no store or card sends the receipt for you.

**Sources.** "Checked twice" means I opened the page again myself on 15 November 2026.

1. Hevy, tutorial (checked twice): https://www.hevyapp.com/hevy-tutorial/
2. Hevy, gym performance (checked twice): https://www.hevyapp.com/features/gym-performance/
3. Hevy, App Store listing: https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350
4. Hevy, monthly report: https://www.hevyapp.com/features/monthly-report/
5. Hevy, sign-up flow capture: https://screensdesign.com/apps/hevy-workout-tracker-gym-log/?vs=212387
6. Strong, App Store listing (checked twice): https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577
7. Strong, sign-up flow capture: https://screensdesign.com/apps/strong-workout-tracker-gym-log/
8. Boostcamp, "Is Boostcamp free", updated 15 Oct 2026: https://www.boostcamp.app/is-boostcamp-free
9. Boostcamp, sign-up flow capture: https://screensdesign.com/apps/boostcamp-gym-workout-fitness/?vs=293103
10. Caliber, App Store listing: https://apps.apple.com/us/app/caliber-strength-training/id1482405410
11. Caliber, coaching sign-up: https://members.caliberstrong.com/welcome/
12. Caliber, questions and answers (checked twice): https://caliberstrong.com/faqs/
13. Caliber, sign-up flow capture: https://screensdesign.com/apps/caliber-strength-training/
14. Fitbod, App Store listing: https://apps.apple.com/us/app/fitbod-gym-fitness-planner/id1041517543
15. Fitbod, sign-up flow capture: https://screensdesign.com/apps/fitbod-gym-fitness-planner/
16. JEFIT, Elite page and questions (both checked twice): https://www.jefit.com/elite and
    https://www.jefit.com/support/faq
17. JEFIT, sign-up flow capture: https://screensdesign.com/apps/jefit-workout-planner-gym-log/?vs=270488
18. Ladder, pricing: https://joinladder.com/pricing
19. Ladder, sign-up flow capture: https://screensdesign.com/apps/ladder-strength-training-plans/?vs=133035
20. Future, home page and its plans and pricing answers of 14 Oct 2026: https://www.future.co/ and
    https://faq.future.co/en/articles/12073382-membership-plans-pricing
21. Trainerize, pricing (checked twice) and its programming update of 2 Aug 2023:
    https://www.trainerize.com/pricing/ and
    https://www.trainerize.com/blog/trainerize-update-a-brand-new-programming-experience
22. Everfit, on-demand (checked twice) and what packages can sell: https://everfit.io/on-demand/ and
    https://help.everfit.io/en/articles/5718929-what-can-you-sell-with-packages
23. RP Hypertrophy app: https://rpstrength.com/pages/hypertrophy-app
24. TrainHeroic, marketplace: https://marketplace.trainheroic.com/
25. Trainwell, its own comparison with Caliber, 3 Jul 2026:
    https://www.trainwell.net/blog/trainwell-vs-caliber-personal-coaching-apps-compared-2026
26. RevenueCat, State of Subscription Apps 2026 (checked twice):
    https://www.revenuecat.com/state-of-subscription-apps-2026/
27. GetStream, app retention guide, quoting AppsFlyer and OneSignal:
    https://getstream.io/blog/app-retention-guide
28. Frontiers in Sports and Active Living, 10 Aug 2026:
    https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2026.1855668/full
29. World Bank on Lebanon, 16 May 2023:
    https://www.worldbank.org/en/news/press-release/2023/05/16/lebanon-normalization-of-crisis-is-no-road-to-stabilization
30. Whish, fees and commissions (checked twice): https://whish.money/fees-commissions
31. Barbell Medicine, coaching: https://www.barbellmedicine.com/coaching/
32. Garage Gym Reviews on Caliber, updated 9 May 2025: https://www.garagegymreviews.com/caliber-app-review

## 10. A suggested order of work

Sizes are my estimate: S is part of one chat, M is one row, L is two or three rows. Rows 1 to 5 come before
any stranger. Rows 6 to 9 come before any money.

| # | Row | Covers | Size |
| --- | --- | --- | --- |
| 1 | Sign-up dead ends: send the link again, a true screen for a waiting sign-up, the age line, the stale message, the header band | F1, F2, V2, V11 | S |
| 2 | The logger's basics: a default unit from Me, a new set copies the last, discard a workout, open a past workout, name a workout and start again from a named one, land on the first exercise, no empty set | F5, F6, F7, F8, F9 | M |
| 3 | The trainee's words: every coach sentence on a trainee's screen, the share card, "pool", plan and pass, the sign-in page; "Note for your coach" removed or sent somewhere | F10, F11, W1 | S |
| 4 | Harden the public form: take no password before the email is proven or force a reset, check the password before the account, one mailbox one place, count wrong passwords | F15 | S |
| 5 | The public page and first run: what you get, with pictures; a link from the homepage and sign-in; a short first run after sign-in: the unit, then what the program apps ask (goal, experience, days a week, equipment) where the answer chooses a program, and Pro+ shown once with "Not now" | F3, F13 | M |
| 6 | Tell the trainee: notices for booked, closed, ending, ended, cancelled, place open; a line on Today for the plan's state with a link to the programs | P2, P10, P12 | M |
| 7 | The staff's desk: asks waiting on Today and Clients, a tier filter and true labels for trainees, the tier on New plan, Free's refused buttons hidden, Pro+ and Max out of Start a plan | P1, P3, P8, S1, S2 | M |
| 8 | Programs that cannot trap: finish or drop a workout whose plan stopped, stop a program, a true sentence, keep "Start a workout" beside a program | P5, P6, P9 | M |
| 9 | Max as an application, and the pass's clock | P4, P7 | M, after decisions D2 and D3 |
| 10 | Later: numbers for the house, a help line for "training max", booking corrections, the house's own bill, and something that calls a trainee back (a weekly line about their own training) | S3, P11, P13, P14 | L |

Then the test the plan already describes: ten to twenty people from the trainer partner's gym, on Free, for
two or three weeks, with a pass mark written down first. Count the days each person trains in their first
four weeks. It is the one early sign of staying with evidence behind it (section 9).

## 11. Decisions that are yours

| # | Question | My recommendation |
| --- | --- | --- |
| D1 | May Free include one starter program? | Yes, one. It is the reason to come back, and it shows what Pro+ sells. Elsewhere programs are sold both ways, and the apps that charge for them still hand a free person some structure. A free trial week, their other way, would end at a wall here because no card renews it |
| D2 | When do a pass's days start? | When the trainee starts a program. Until built: sell Pro+ a week longer than the blocks |
| D3 | Is Max a queue or an application? | An application: asks hold nothing, staff offer the place. The coaching apps checked put a quiz, a matched coach and a call before the money |
| D4 | May a trainee add an exercise of their own? | Yes, private to them, with a cap. A missing exercise should not stop a workout. Hevy and JEFIT both allow seven on their free plans |
| D5 | May a trainee correct or remove a workout of their own? | Yes for a workout of their own. A program's workout stays frozen, as for a coach's client |
| D6 | Who at TB Gym may open a trainee's logs and photos? | Nobody on Free and Pro+, the Coach on Max. Ask the lawyer for the sentence |
| D7 | Does the coaches' homepage link to the trainee page? | One quiet link, and one on the sign-in page. Today nobody can find it |
| D8 | Is the house billed as a coaching space? | No. Exempt it, so an unpaid internal invoice can never stop a booking |

## 12. What the builders already wrote down

The plan's section 3 holds 264 lines for these rows. Sorted: 30 known gaps still open, about 30 follow-ups
recommended and not built, and these hand-offs that a later row did not pick up:

- The health consent "when Max opens the Health step" (line 1898): not built (2136).
- Free's refused buttons, the tier on the plan sheet, the false "already has Free" line and the client header
  (1923, 1926, 1930, 1931): asked of N9c2, none built (2056, 2148).
- The trainee's words for the inbox and Me (1917): passed to "a small words row" by four later rows (1965,
  2000, 2086, 2146, 2149) and never built.
- Withdrawing an ask and correcting Whish details (2030, 2031): "neither exists" (2047).
- "Your exercises first" in the picker (1951): not built (1986).
- The house's storage use on the House page (1997): still shown nowhere (2009).
- What a Max trainee's own workouts tell the coach (1944): never decided.

Each row was reviewed on its own and each review was sound. The gaps sit between the rows, which is where a
row's review cannot look.

## 13. To look again

The copy used for this review is still there: database `tbgym_review` on the local PostgreSQL, and the start
scripts, the set-up steps and 40 pictures in `artifacts/review-trainees/` (not in git). `api.ps1`, `web.ps1`
and `worker.ps1` start it on ports 5481 and 4481. People in it, all made up: Ziad (Pro+, the pass bought
twice), Lara (Max), Maya (a coach's client who also joined, with an unpaid Pro+ from Start a plan), Nour
(confirmed on a full week), Tala (Free), and three clients waiting for a coach in Atlas Performance. To remove
it: `artifacts/review-trainees/stack.ps1 -Drop`.
