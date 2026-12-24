# TB Gym — UI/UX Redesign Plan

Status: **the only UI/UX plan.** Adopted 2026-09-28. It replaces `docs/FRONTEND-UX-AUDIT.md`,
`docs/PRE-DESIGN-VERIFICATION.md`, the Figma-driven redesign slices and every earlier frontend plan.
Those documents are deleted, and git history keeps them. If another document disagrees with this
one about how the product should look or behave on screen, this one wins.

What does **not** change: the backend, the database, security, tenancy, money rules and their tests.
`AGENTS.md` still applies to anything that touches data. This plan changes what people see and
touch.

---

## 0. How to use this plan: one line per chat

The owner starts every build chat with:

> Read docs/UI-REDESIGN-PLAN.md and do the next step.

What the chat does:

1. **Find the next step.** It is the first row below whose status is not **Done**, passing over a row
   marked **Open, not blocking** or **Optional**: those wait for the owner. If that row is
   **Built, not committed**, ask the owner whether to commit it first.
2. **Stop at gates.** A 🚦 row needs the owner (and, where it says so, the partner). Ask, and don't
   skip ahead.
3. **Plan first** (see `AGENTS.md`, "How we work"). State in a few lines what you will build for this
   step and what you won't, then build. Read the sections the row points to; you don't need the
   whole plan.
4. **Stay inside the step.** Anything else goes in the follow-ups list at the end of this section.
5. **Finish properly.**
   - Meet the definition of done (§2).
   - Change the row's status to **Built, not committed** (or **Done · date · commit** once
     committed).
   - Add any follow-ups.
   - Report plainly, and include the 390 px and 1440 px screenshots so the owner can judge the look.
   - Commit only when the owner says so, with no co-author line.
6. **Too big for one session?** Split the row (for example R2.2a and R2.2b), finish the first part,
   and leave the rest as the next step.

**Unattended runs.** `scripts/plan-runner.ps1 -Plan ui` (the runner's default is the trainee plan) starts
one fresh chat per Open row on Opus 5.5 at extra-high effort (the R6.2 rows ran on Fable).
`scripts/start-plan-runner.ps1` starts it as a scheduled task that outlives VS Code. Such a chat commits
its step once every check is green and never pushes; the runner pushes each row that ends Done unless
started with `-NoPush`. The runner stops at gates, at the first Optional row (so an Open row never stands
below one) and at any step that doesn't end Done; when its rows are built it runs the full backend suite
and Vitest once, about two hours, web-only rows included. R7.1a to R7.2a were built in an interactive chat
(2026-11-24); a run built R7.2b, R8.1a and R8.1b (R8.1 split in two by its build chat) the same day, and after
the owner's go at the gate R7.2g a run builds R7.2c and R7.3 (2026-11-25). For R9 a run builds R9.1a to R9.3b and stops at the gate R9.g. It writes its logs and `summary.md` to `artifacts/plan-runner/`.

The clickable prototype that R1 and R2 match is committed at
[`docs/design/prototype/tb-gym-prototype.html`](design/prototype/tb-gym-prototype.html) (open it in a
browser). The live copy is at https://claude.ai/artifact/RHKaDiQAVU8FBJBBTQMyn4.

Most pictures this plan names for finished steps left the folder on 2026-12-23. Git keeps them:
`git show 6f90cade:docs/design/<name>`.

### Status

| Step | What (sections) | Done when | Status |
| --- | --- | --- | --- |
| R0.1 | **Demo workspace generator** (§7). Development-only CLI next to `platform-admin grant`. Running it on production for sales demos is a later owner decision | One command fills an empty dev database with "Atlas Performance". Coach Today, Clients and client Today look real in screenshots | Done · 2026-09-29 · efbaaa0 |
| R0.2 | **Words pass** (§6). Text only, on the existing screens | No system word from §6 is left in visible template text; tests are updated | Done · 2026-09-29 |
| R1.1 | **Brand v2 tokens, theme-ready** (§3, §3.1). Brand, accent and light/dark as custom properties; legacy aliases kept for now | Lab and shells render in all 4 prototype brands, in light and dark, at AA contrast | Done · 2026-09-29 · a728fa8 |
| R1.2 | **Component kit v2 core** (§4): Card, StatTile, Avatar/Stack, StatusPill, Buttons (the Link look since notes plan N5), Sheet, Dialog, Toast, EmptyState, Skeleton, ProgressRing, Sparkline, SegmentedControl, Tabs | All of them are in the UI lab, pass axe, and work in RTL and dark | Done · 2026-09-29 · 7668dd9 |
| R1.3 | **Three hero screens in the lab** on demo data: Coach Today, Client Today, Workout player, matching the prototype (GSAP moments included) | Side-by-side screenshots against the prototype at 390 and 1440 px | Done · 2026-09-29 · 6dfb5af |
| R1.4 | 🚦 **Owner and partner approve the look** | The owner says go | Done · approved 2026-09-29 · f3e3e96 |
| R2.1 | **Client Today** (M1) for real, plus the personal light/dark setting (§3.1) | §2 definition of done | Done · 2026-09-30 · 3124581 |
| R2.2 | **Workout player** (M2), with backend pre-fill from last time, the versioned PR rule and the finish summary | §2, plus backend tests | Done · 2026-09-30 · 3124581 |
| R2.3 | **Progress** (M5) and the chart components | §2 | Done · 2026-09-30 · 3124581 |
| R2.4a | **Nutrition day** (M4): day strip, macro rings, meal cards, planned and alternative logging, and client-entered extra food | Web/API and PostgreSQL tests, axe, reflow, 390/1440 screenshots | Done · 2026-09-30 · 181df23 |
| R2.4b | **Nutrition demo data:** assigned meal plan for Atlas plus screenshot review on that workspace; correction for mistaken extra-food entries | §2 on the demo workspace | Done · 2026-09-30 · 9634bc4 |
| R2.4c | **Check-in** (M6): one question per screen, optional progress photos, review and a sent moment; Today opens the check-in due | §2 | Done · 2026-10-01 · b184eca |
| R2.5a | **Messages** (M7, the shared chat C6 reuses): inbox with faces and counts, a thread of bubbles by day with a "New messages" line, a pinned composer, live updates with no Refresh | §2 | Done · 2026-10-01 |
| R2.5b | **Training** (M3): the program overview (week x of y, sessions done and missed) and history with PRs | §2 | Done · 2026-10-01 · 9218e29 |
| R2.5c | **Me** (M8) and the **installable app** (manifest, icons, splash, install prompt) | §2 | Done · 2026-10-01 · 9218e29 |
| R3.1 | **Backend reads:** attention and activity, and the client-list projection (§5 C1–C2) | Integration tests, including wrong-tenant and other-coach cases | Done · 2026-10-03 · 971482d |
| R3.2 | **Coach Today** (C1) | §2 | Done · 2026-10-03 · 428346f |
| R3.3a | **Clients** (C2): the list with status, last activity, the last 7 days, filter chips and search | §2 | Done · 2026-10-03 · b702cfc |
| R3.3b | **Client profile** header, overview and progress (C3), with a coach read of the client's personal records | §2, plus backend tests | Done · 2026-10-03 · 214f8b1 |
| R3.4a | **Client profile Training** (C3): the program as a timeline, with Assign, Reschedule, Complete, Cancel, Build next block and a session sheet | §2, plus backend tests | Done · 2026-10-03 · 80f7b9e |
| R3.4b | **Client profile Service & access** (C3): plan, payments, renew, change coach and release | §2 | Done · 2026-10-04 · 9c1468f |
| R3.5a | **Coach brand settings** (§3.1): a look or own colours and a logo, with the backend setting and logo upload, drawn for the coach's staff and clients | §2, plus backend tests | Done · 2026-10-04 · a37645d |
| R3.5b | **Coach Messages** (C6): search and filters (unread, waiting for a reply) over every conversation, the client's plan and last workout beside the thread | §2, plus backend tests | Done · 2026-10-04 · fe6aa5e |
| R3.5c | **Saved replies** (C6): a coach's own short replies, kept on the server and dropped into the composer | §2, plus backend tests | Done · 2026-10-04 · 039e121 |
| R3.6 | 🚦 **Demo to the founding coaches** (the owner's step) | The owner reports back | Open, not blocking · 2026-10-05: the owner will demo later and said to carry on with R4 |
| R4.1 | **Program builder** (C4), part 1: library panel, week grid, drag and drop | §2 | Done · 2026-10-05 |
| R4.2a | **Program builder**, part 2a: autosave to the coach's own draft on the server, and the unsaved-changes guard (Save draft goes; Publish makes the version) | §2, plus backend tests | Done · 2026-10-05 · e51143f |
| R4.2b | **Program builder**, part 2b: inline sets × reps × load / RPE editing on the grid, and the publish preview | §2 | Done · 2026-10-05 · e51143f |
| R4.3 | **Check-in review** (C5) | §2 | Done · 2026-10-05 |
| P1 | **Progression, builder** (owner-approved 2026-10-05, ADR 0036): "Duplicate with progression" on a week's menu (1 to 12 copies; RPE, reps, % and weight steps; the new weeks are shown before they are added), the RTS RPE chart as a load formula, and the program's formula choice | §2, plus domain reference tests (the chart, the steps) and API tests | Done · 2026-10-06 · 3538285 |
| P2 | **Progression, training maxes** (ADR 0036): a "Training maxes" panel at the top right of a client's program (each lift, value, source, date); "Update maxes for the coming weeks" with a preview of every changed weight; name or rename the program; weights from week 1's weight | §2, plus backend tests (superseding snapshot, stale preview, retry, other coach, released client) | Done · 2026-10-06 · a94b973 |
| P3a | **Progression, next block** (ADR 0036): Build next block takes the builder's four steps (RPE, reps, % of the max, weight) and each set's own formula, and shows the new weeks with their weights before adding them | §2, plus backend tests (each step and formula, limits, stale preview, coverage, race, other coach, released client) | Done · 2026-10-07 · f0f0bb9 |
| P3b | **Progression, editing** (ADR 0036): a client's future weeks are edited in the builder's grid through the coverage policy, with an audit record; started and finished sessions stay locked | §2, plus backend tests | Done · 2026-10-07 · f0f0bb9 |
| P4a | **Session extras** (ADR 0036): an exercise video button in the builder, the session sheet and the client's workout player; coach and client notes visible both ways | §2 | Done · 2026-10-07 · f0f0bb9 |
| R4.4a | **Meal plans** (C7, part 1): the plans as cards, and the meal-plan builder: days side by side with each day's total against the daily target, recipes dragged into meals, options per meal, the coach's server draft (NUT-013) and Publish | §2, plus backend tests | Done · 2026-10-07 · 4556bd2 |
| R4.4b | **Recipes** (C7, part 2): recipe cards with macro bars, the recipe editor (ingredients from a food search, totals per serving as they are typed, publish), the AI suggestion inside New recipe, and recipe photos | §2, plus backend tests | Done · 2026-10-07 · b71d004 |
| R4.4c | **Foods** (C7, part 3): one clean search over the coach's own foods and USDA (database codes behind a details toggle), adding your own food, and the calculation defaults moved to Settings; the older Recipes and foods page goes. Its first follow-ups were closed in the same step: archive and restore, a recipe line offered its food's new numbers, USDA names in sentence case, USDA carbs just below zero counted as 0 g, and the food sheet asking before it closes | §2, plus backend tests | Done · 2026-10-07 · fd42b34 |
| R4.4d | **Recipes for clients** (M4 and C7, decided 2026-10-07): assigning a plan copies each recipe's ingredients, method, prep and cook time and cover photo into the client's snapshot (NUT-006), and the client's day opens a recipe in a sheet; the recipe editor gains prep and cook time; the meal-plan builder offers "Use the newest version" for a recipe republished since; recipe photos no version names are removed 48 hours after upload (MED-014). Its first follow-ups were closed in the same step: the ingredients scaled to the client's portion, the recipe photo on the meal cards, and Print recipe | §2, plus backend tests (the snapshot, the client's read, the photo only for the client's own plan, another client, a released client, the 48-hour sweep) | Done · 2026-10-08 · 810f642 |
| P4b | **Adjusting next week from logged performance** (ADR 0036, decided 2026-10-07): the Training maxes panel suggests a new max from the best logged set of the week (1 to 8 reps at RPE 7 to 10), and the coach applies it through the existing preview; never automatic | §2, plus domain reference tests (which sets count, the estimate) and API tests (other coach, released client, kg and lb kept apart) | Done · 2026-10-08 · d9835b2 |
| P4c | **Suggested maxes, P4b's follow-ups** (owner, 2026-10-08: "do the last session's not-done work"; decided by Claude after comparing competitors, ADR 0036): **Keep this max** on a suggestion (STR-013), Coach Today names the lifts whose logged sets suggest a new max (CLI-018 v2), a newer set during review says so, and demo clients hit their numbers. Its own follow-ups were closed in the same step: a new program starts where the last one ended, with the last program's suggestion one tap away in Assign program and on Coach Today's No program item (STR-014), and the client list has a Maxes to review chip | §2, plus domain tests (the keep, the attention rule, the carried max) and API tests (keep, retry, newer set, other coach, other workspace, released client, Coach Today, append-only, carry from the latest program only, the same client only) | Done · 2026-10-08 · cac5874 |
| P4d | **P4c's last two follow-ups** (owner, 2026-10-08: "the last session's not-done work"; decided by Claude after comparing competitors, ADR 0036): the client's **Training max history** lists every program's training maxes beside the recorded ones, named with the program and the week they apply from (STR-015, each fact stored once), and Coach Today keeps a number and its unit on one line at 390 px | §2, plus API tests (asked for or not, order, pages, lift filter, other coach, other workspace) | Done · 2026-10-08 · 7b6218b |
| R5.1a | **Plans you sell** (C8): each plan a card with its price options (shortest first), what they include and the coach's clients on each, now and starting (SUB-015); New plan, Add price option, Change price and Edit name and description in sheets; Stop selling and Sell again with Undo; old price options and plans no longer sold behind a closed disclosure | §2, plus API tests (counts per option and plan, each client once, cancelled and released left out, a Coach's own clients, another workspace) | Done · 2026-10-08 · 7d758d8 |
| R5.1b | **Exercise library** (C10): the coach's exercises as cards with their first picture or video (or a lettered tile), or as a list; a search and four filter chips (muscle, pattern, type, equipment) plus Archived too, all in the address; New exercise as a quick add (name, a YouTube or Vimeo link, what it trains) with More details (how to do it, other muscles, tags, swaps, pictures and videos, uploads) in one sheet that Edit opens too; Archive with Undo. Two server bugs found on the way were fixed: a video link added twice answered 500 (MED-015), and editing an exercise to add a muscle or a second video answered a conflict (LIB-002) | §2, plus API tests (the same link twice, by a colleague, after removal, at the same moment, another workspace, a client refused; an edit adding and dropping every kind of row) | Done · 2026-10-09 · 01b6118 |
| R5.1c | **Notifications**, including the client's training notices (ADR 0036: a new program, a week shared, a shared week changed, a coach's workout note; in-app only). The inbox for coaches and clients in days (Today, Yesterday, the weekday, the date), All and Unread, Mark all as read, and each notice opening what it is about (a week or a finished workout in Training, a session on a client's Training, a client's plan); no Refresh button, the badge reads itself again. The client hears only what they can see now (NOT-035), and the coach hears of a client's note on a workout (decided by Claude, ADR 0036). Notification settings rebuilt in cards, with the leave warning (§9). The demo delivers its notices as it is built | §2, plus domain tests (the week wording, the kinds) and API tests (each notice, only what the client can open, a note both ways without its text, a notice no longer true left unsaid, unread filter, mark all only the reader's own, another workspace, signed out) | Done · 2026-10-09 · 89291d9 |
| R5.2a | **Settings, Team, Billing** (C9): one Settings layout for staff, the coaching space's pages (the owner's: Name and region, Brand, Nutrition, Team, Billing) and the person's own (Notifications, Appearance, Password and security), a column on a wide page and a row that scrolls on a phone; Name and region rebuilt (the time zone from a searchable sheet, the week's first day, the currency new plans start in, the leave warning); Team with faces, Invite a coach in a sheet and each row's actions in a menu; Billing with what is owed first, how to pay with copy buttons, this month so far and a clean list of invoices that open in a sheet; Password and security rebuilt for staff and clients, Sign out everywhere asked first, leaving in a kit dialog | §2 | Done · 2026-10-09 · 2e0497a |
| R5.2b | **The platform admin screen** (ADR 0028): every coaching space in the order that needs the admin first, with what it owes, when it falls due and when it locks; a page for each space (invoices, this month, discounts); sheets to record a payment dated the day the money arrived, void with or without a corrected invoice, grant and revoke a discount, and publish a price plan version after seeing what changes; and the kit's new date field instead of the browser's date inputs | §2, plus API tests (a payment's date in the service and the database, the list's due and lock days) | Done · 2026-10-10 · cb30bd1 |
| R5.3a | **Invitations** (C2): who is waiting to join first with what happens next, Invite a client in a sheet (a name and an email, an optional phone and a birth date typed in three boxes), Send again, and Cancel after asking, Invite again when a link ran out or was cancelled, everyone earlier behind a closed disclosure; the kit's typed date input | §2, plus Vitest (the invitation tenant-ownership tests moved to the sheet) | Done · 2026-10-10 · ad46000 |
| R5.3b | **My profile and the intake form** (M8, C3): the client's first-run questions as five short steps, each saved as they go and resumed where they stopped, then their answers as cards with an Edit sheet on each; the coach's view of the same answers with the same sheets, what a client still needs, and Finish setting up for the starting weight; the typed birth date; and the unsaved-changes guard on the steps and the sheets (§9) | §2, plus Vitest (steps, resume, validation in words, refusals, the guard, a late answer after a workspace switch) | Done · 2026-10-10 · a865fce |
| R5.3c | **Weigh-ins, photos and measurements** (M5, C3): one Your entries page for the client with Weight, Measurements and Photos tabs (the tab kept in the address), and the same tabs for a coach inside a client's Progress; Log weight, Correct (a one-tap reason), Wrong day and See changes in sheets with the kit's date field, the client's saved kg or lb and a number out of range told in words; one sheet logs several measurements at once and another adds a photo set (front, side, back); a photo opens small and is removed with a reason; each entry says who added it; Show earlier reads the year before; Progress follows dark mode. A removed photo frees its date and pose, so a wrong shot can be retaken the same day (PRG-012) | §2, plus Vitest (the rules, every sheet, the page, the dashboard) and an API test (a retake after a removal, by the client and by the coach) | Done · 2026-10-10 · 2648962 |
| R5.3d1 | **The coach's client Nutrition tab** (C3): the latest targets with the numbers they came from, Work out targets in a sheet that starts from what the record knows (weight, height, age, steps, each with where it came from), the meal plans (current, coming, earlier) with their calories and macros, Assign a meal plan in a sheet that says in words what overlaps or is not covered before sending, and the client's allergens in a sheet; two new coach reads (the declared allergens, the last work-outs with their inputs and warnings) and the plan list now names each plan | §2, plus Vitest (the rules, every sheet, the page) and API tests (the two reads, plan names and macros, tenant, coach and released scoping) | Done · 2026-10-10 · 31ffbde |
| R5.3d2 | **The coach's Strength history** (C7), replacing "More training tools" at the foot of Training: every max on record by lift (a program's training maxes beside the recorded ones, STR-015) with how it moved, a Record a max sheet (a training max or a tested one; a manual estimate is refused by the server, so it is not offered), and How they have done on a lift (their sets newest first, the best estimated max, a chart) | §2, plus Vitest (the rules, the picker, both sheets, the card, the date defaults moved to it) | Done · 2026-10-10 · 4d5b514 |
| R5.3e | **The leftovers** (C5, C3, M2, M8): the coach's two check-in pages (the form library and builder; assigning a check-in, reading and comparing) on the kit's buttons, fields, calendar and status labels, with coach words for each kind of question and each status; the coach's workout page (Target and Actual per set, units in one helper, a loading and a Retry state, each note by its author, and the closed-plan sentences said to the coach rather than as "Your plan"); the client's Training player's empty, completed and error states (always on the dark tokens, so the kit's pieces fit it); the plain top bar of an account with no coaching space (the kit's buttons and the brand tokens); and the former-client note on Training and Nutrition | §2, plus Vitest (the new wording, units, a failed read, the validation reasons through the kit's field ids) and Playwright (the plain top bar at 1440 and 390 px) | Done · 2026-10-10 · c2cfb1c |
| R5.3f | **Delete the legacy CSS** (the global rules and variables in `styles.scss`), add the lint check and final words pass; later review limits §9 closure | No legacy variables, no default buttons; review findings repaired and verified in R5.3g | Done · 2026-10-11 · 3816db7 |
| R5 review | **Six repairs**: tenant-owned plan/exercise/media operations; sheet edits across route/session/browser exits; unread cursor pagination; delivered and visible week shortcuts; server-paged swaps retaining selections; measurement/photo history across empty years | Repairs and focused regressions built; five repairs checked live in the review of 2026-10-11 and every regression run green in R5.3g | Done · 2026-10-11 · 3290bc5 |
| R5.3g | **Verify and commit R5.3f and the review repairs** (the review of 2026-10-11, "Step 0"): run the Vitest, Playwright and backend regressions written for them, then commit them as two commits on the owner's go | Every regression named in Step 0 has run green and the two rows above carry their hashes | Done · 2026-10-11 · 3290bc5 |
| R5.4a | **The player logs what the coach prescribed** (review doc, "Slice 1"): a set's draft starts from the prescription and last time's numbers are the reference, a "Rest is over" cue, the kit's controls instead of the player's three browser selects, and nothing under the client tab bar in the player | §2, plus Vitest for the draft precedence, the rest end and the controls, the player's Playwright spec, and one TRN line in `DOMAIN-RULES.md` | Done · 2026-10-11 · e03aeb6 |
| R5.4b | **One client, one mode, and honest failures** (review doc, "Slice 2"): client Today, Training and Check-ins marked `REDESIGNED` after a dark pass, a "This client isn't here" state for a 404, and a toast with Retry when a page fails to load | §2, plus the theme e2e for the three client routes and Vitest for the 404 state and the toast | Done · 2026-10-11 · b538386 |
| R5.4c | **Sheet hosts on one base, and the small fixes** (review doc, "Slice 3"): Products, Service & access, Intake and Your entries on `GuardedSheets`; week-notice links read in two queries; the Strength history card reloads after Update maxes; suggested maxes in plate steps; the calories step, two wording fixes and the inbox line | §2, plus the folded hosts' specs green unchanged, one backend command-count test, and Vitest for the rounding and the wording | Done · 2026-10-11 · 6dc3088 |
| R6.1a | **Share cards, records and programs** (M9; the owner opened R6 on 2026-10-11): a client turns a new personal record (from the workout's finish summary, by the server's record rule) or a finished program into an image in the coach's brand, sees it first, then shares it through the phone's share sheet or saves it. The client taps every time; the image is made on the phone, and TB Gym uploads, stores and posts nothing | §2, plus Vitest (the card from the record and program facts, the preview, share and save) and API tests for any new read (other tenant, other client, released client) | Done · 2026-10-12 · 0b25dbb |
| R6.1b | **Share cards, before and after** (M9, CLI-008): a client picks two of their own progress photos of one pose and makes a before-and-after image in the coach's brand. Each time, a confirmation names the photos and their dates before anything is made, and nothing is remembered. The server records every photo export (who, when, which photos; never the image), because photo exports are auditable (CLI-008); a removed photo cannot be used | §2, plus API tests (own photos only, another client, another tenant, a removed photo, a released client, the record append-only) and Vitest (the picker, the confirmation, the card) | Done · 2026-10-12 · 1837417 |
| R6.2a | **Homepage pre-render** (website): the homepage is built as finished HTML at build time, so Google and link previews read it. Every other route keeps the app shell, so a deep link never shows the homepage first (nginx falls back to the client-only page). Browser-only code waits for the browser, and the homepage's words, offers and prices stay as they are. A new package is explained and documented as `AGENTS.md` asks | §2, plus a check that the built homepage holds its headline and meta tags, Playwright for a deep link and the homepage, and the nginx architecture test kept green | Done · 2026-10-12 · 07fd867 |
| R6.2b | **The homepage, one of one** (website; the owner, 2026-10-11: "something extraordinary, something I have never seen"): research first, then rebuild. Study at least 15 of the best homepages in and beyond fitness (award winners, the best product sites, coaching and training apps, the competitors) and write one page with links: what each does best, what TB Gym can own that none of them has, three concepts and the one chosen. Then build it as the real homepage with a GSAP scroll story at its heart, from the app's real screens on the Atlas demo (no AI-made people; only licensed images and fonts), and polish at least twice by setting its screenshots beside the references. Everything may change except money terms (prices, offers, the trial) and legal statements, which stay as they are. The hero works without the video R6.2c adds later. Install the tools you need: packages (each explained and documented as `AGENTS.md` asks), browsers and connectors (at user scope, not in the repo; a connector that needs a sign-in, such as Figma, cannot be used unattended) | §2, plus the research page, Lighthouse on a phone (performance 90 or more, accessibility 100, best practices and SEO 95 or more), reduced motion and keyboard paths, the pre-render kept, Vitest for the motion set-up and clean-up, and Playwright at 390 and 1440 px | Done · 2026-10-12 · a488ea9 |
| R6.3 | **Builder density** (the owner, 2026-10-12, from a numbered mockup page): the exercise library starts closed as a rail at the edge of the grid and opens beside it on a click, the choice kept in the browser; a session is a flat list with one line per exercise (name, then its sets at the end, which wrap under a long name); a rest day is a thin strip with its label written downward; a week folds to its head line with a summary (chevron in the head; "Fold the other weeks" and "Unfold every week" in its menu), a drop on a folded week lands on its first free day, and the folds are kept per program. The rail, rows and strips serve Edit weeks too; folding is the builder's only | §2, plus Vitest (the rail, the kept choice, the columns, the folds) and Playwright (the drags through the rail, the phone without one) | Done · 2026-10-12 · 631b991 |
| R6.2d | **Homepage, premium rebuild: pictures and mockups** (website; the owner, 2026-10-12, after two rounds of research: the direction "Real coaches, real week" built on the skeleton of "Forest night"). (1) The device pipeline: Playwright captures of the Atlas demo as the client at 402 × 874 and scale 3 with a drawn 9:41 status bar, composited whole and front-on under Apple's free iPhone bezel (no shadow, no tilt), and the coach's screens as 1:1 crops of one region in a bare window with a hairline edge; AVIF, WebP and PNG; a first-name sample cast for these pictures through a switch in the demo generator, so the owner's own demo keeps its names; the sample workspace's name checked against real businesses. (2) Static mockup pages at 1440 and 390 px of the hero (two headlines: the current three beats and one promise line), one week stage, one feature row that pairs the coach's screen with the client's phone, and the audience split, in the final look: a dark green-cast hero and finale around a cream body, headline weight 500 at about 84 and 46 px, IBM Plex Mono eyebrows, Instrument Serif upright for numerals, lime only as text, marks and one pill (never a band, a marquee or a card fill), and a grey stand-in where the shoot's photograph will go; the mockups' screenshots set beside the reference captures in `artifacts/homepage-references/` (third-party screenshots of 2026-10-12, git-ignored and never committed; its README says what each shows). No AI-made people, no CSS-drawn devices; money terms and legal text untouched | The mockup page at `docs/design/r62d-mockups.html` with its screenshots at both sizes and its recommendation for R6.2f (one headline, and any change to the row), the pipeline script documented under `scripts/`, the generator switch tested | Done · 2026-10-13 · 2cc8262 |
| R6.2e | 🚦 **The owner picks the mockup** (the headline, and any change before the build) | The owner says go | Open, not blocking · 2026-10-12: the owner said no stops; R6.2f builds what R6.2d recommends, and the owner judges the finished page |
| R6.2f | **The homepage, premium** (website): the page from the mockup R6.2d recommends (the owner skipped the pick on 2026-10-12 and judges the finished page). R6.2d recommends (2026-10-12, `docs/design/r62d-mockups.html`): hero B, the one line "Coach both sides of the week." at weight 500 and 84 px in three short lines, the three beats living on as the chapter titles; the hero's coach window is the dark-mode Today at 1:1 beside the light phone; a phone is at least 330 CSS px wide, so a feature row crops a 560–700 px region of the coach's screen and phones get narrower crops; the Mon–Sun strip is the stage's chapter label and the travelling number an upright serif numeral; one lime pill per view, every other button forest or hairline; one "Shown with sample data" caption per picture group; pictures from `scripts/home-pictures.ps1` on the sample cast (`demo-workspace --cast sample`, "Oakline Strength"). Hero: a full-screen dark stage with the real phone beside the coach's window, one headline, one sentence, "Start your coaching space" and a quieter "Talk to us about your gym" (its form comes in R6.2g; until then the link goes to the audience section), painted at full opacity in the pre-render with the still as the largest paint. The week as three or four short scroll stages that change composition (GSAP ScrollTrigger pins one element per stage, SplitText masked line reveals after the fonts load, Flip for crops that move; wide screens only; a phone gets one asset per stage and no pin; reduced motion shows the final states), with the Mon–Sun strip as the sticky chapter label. Six feature rows in the premium grammar (a 3–7-word outcome headline, at most one sentence, a readable real crop, one quiet link, no numbering), each pairing the coach's screen and the client's phone for the same moment. A "For gyms" nav item, a thin strip for clients, and a late story-led split "For independent coaches" / "For gyms and coaching teams" with a real screen and its own button each. Proof without a founder: a product-fact strip, a build-time `/changelog` page from a markdown file whose newest date prints on the homepage, and "Shown with sample data" captions; no quotes, ratings or outcomes. The first-name cast and pictures from R6.2d. The ribbon, the marquee and the old sections go. Nothing third-party loads | §2, plus Lighthouse on a phone (performance 90 or more, accessibility 100, best practices and SEO 95 or more), reduced motion and keyboard paths, the pre-render kept, Vitest for the stages' set-up and clean-up, Playwright at 390 and 1440 px with axe, and two polish rounds whose screenshots sit beside the reference captures in `artifacts/homepage-references/` | Done · 2026-10-13 · 20ea532 |
| R6.2g | **Talk to us for gyms, and analytics** (website, backend, deploy): a first-party contact form (name, gym, email or WhatsApp, a line about the gym) posting to a new public endpoint that stores the request and emails the owner through the existing sender, with a honeypot field, a minimum-time check and nginx rate limiting; a plain WhatsApp link beside it (the number from configuration; none until the owner gives one). Plausible analytics proxied through nginx so its script and events are same-origin (no cookies, no banner, the CSP unchanged), enabled by configuration and off until the owner has an account; the privacy wording is the owner's. Nothing third-party loads on the homepage | §2, plus API tests (validation, the honeypot, the rate limit, no sign-in needed, no tenant data, the email), the nginx architecture test, and Vitest and Playwright for the form | Done · 2026-10-13 · 1d1328c |
| R6.2h | **Private pre-launch build for the partner meeting** (website): a `placeholders` build configuration that adds `src/web/placeholders/` (git-ignored except its README since 2026-10-12, and outside the `public/` glob the production build copies), so the stand-in photographs the owner generates (`hero.jpg`, `train.jpg`, `talk.jpg`, `team.jpg`; any that exist are used, grey stand-ins for the rest) fill the hero, the week stages and the audience split for a private showing only, each with a visible "Placeholder" mark; `scripts/check-prerender.mjs` fails any production build whose output references the placeholders folder, proven with a planted file; `scripts/private-preview.ps1` builds the private version and serves it on the laptop with `X-Robots-Tag: noindex`, and with a switch on the local network behind a password, for a second screen. Nothing is deployed and the public build is unchanged; a hosted private address waits for the production stack | §2, plus the planted-file test, Playwright at 390 and 1440 px of the private build, and the one command that starts it in the report | Done · 2026-10-13 · 83d119b |
| R6.2i | **Homepage repairs from the owner's review** (website; the owner, 2026-10-13): the phones no longer show their screen's square corners past Apple's round frame (the picture script keeps only the screen inside the frame's outline, and the nine phones are recomposed from the R6.2d captures, nothing else in them changed), and no picture runs past the page's edge: a row with the phone at the left shows the narrow crop of the coach's screen beside it (the owner's pick), a row's window shrinks to its column, and where a phone covers a window (the hero, the rows, Thursday's panel) no sliver of the window shows past the phone's edge | §2, plus the picture script's test and Playwright at 1280 and 1440 px (no picture past the page's edge or beside a phone's edge, every phone clear past the frame's corners) | Done · 2026-10-13 · 3817f5b |
| R6.2j | **Homepage, who it's for and Talk to us** (website; the owner, 2026-10-13: "built for one coach ready for a whole floor is ugly" and Talk to us "ugly … and not interactive"; he took 3A and 4 from the before/after preview, https://claude.ai/artifact/DWRV8HHrmiBruHwBnscTsg): who it's for becomes a dark band in two halves split by a hairline (coaches 46 %, gyms 54 %), each with its words, its own button and its real screen whole, at 1:1 from about 1440 px (the private build lifts the Team screen onto the gym-floor stand-in); hovering or tabbing into a half lifts its screen and steps the other back. Talk to us becomes the start of the dark ending: no card, fields drawn as lines whose labels rest inside them and float up in use, a lime line under the field in use, warm-orange reasons, and Send running a line while it sends and folding into a check before the thanks takes the form's place (at the form's height on a wide screen); its lead says only "Leave your details and we'll get back to you." (the owner's yes). The finale's closing line at the hero's size under the hero's green light, and a frosted night fill on the header over the dark ending. The form's guards, its fields' words and how it posts are unchanged; no motion yet (R6.2k) | §2, plus Vitest for the band and for the form's lines, notes and check, and Playwright at 390 and 1440 px (1280 for the screens' fit) with axe, the header's tone over the ending, and Send's check with the finale staying put | Done · 2026-10-13 · e6bdd6d |
| R6.2k | **Homepage motion below the week** (website; the owner's pick from the same preview, 2026-10-13: 5a, 5b, 5d, 5e, 5f and 5g; 5c not taken): the feature rows' screens arrive from both sides with their words following (5a) and the phone drifts a little slower than the screen as the row scrolls past (5b); the facts come in one after another, each dot popping on (5d); who it's for's two screens rise in (5e); the finale's closing line rises word by word, the green light follows the pointer and the lime pill leans toward it (5f); a line under the header's links marks the section in view and turns lime over the dark parts (5g). Wide screens without a request for less motion only, inside the chunk `HomeMotion` already loads; no ScrollSmoother | §2, plus Vitest for each piece's set-up and clean-up, Playwright at 1440 px with and without reduced motion, and Lighthouse on a phone no worse than before | Done · 2026-10-13 · bfdc9ac |
| R6.2l | **Homepage polish** (website; the owner, 2026-10-13: "do the fixes"): the week panel's caption sits on its own dark strip along the panel's foot, so on a short window (the owner's laptop, 1536 × 730) no screen crosses it, as Sunday's maxes did; and who it's for's two screens get narrow crops for phones and tablets (`builder-week-narrow`, `team-window-narrow`, 380 px), drawn at their own size or the column's | §2, plus Playwright for the caption's strip at 1536 × 730 and the narrow crops at 390 px, and Vitest for the crops' sources | Done · 2026-10-13 · d83fd7c |
| R7.1a | **The client's bar leaves the first download** (client; §5 M0, "What stays"; nothing changes to the eye). The first download is 518.79 kB against the 520 kB at which the production build fails, and the whole bar is in it, so nothing R7 adds fits until the bar moves. `app.html` draws `<app-client-tabs />` inside `@defer (on immediate)`; its `@placeholder` is the launch frame (`.frame-tabs`), and its `@error` the same frame, not hidden from screen readers, holding one line, "The menu couldn’t be loaded." (`role="alert"`), and a Reload button, because Angular never asks again for a file it failed to fetch. Reload loads the address in full through `LOAD_PAGE` (`core/routing/navigation-failure.ts`). The failed frame keeps the stand-in's box at 390 px and ordinary text, the line and Reload on its one row (where the line cannot share the row it is for screen readers only). `App` asks for the bar's file as the app starts when this device remembers a client's shell (`launchShell()`), with a failure swallowed, so a returning client's bar is there when the session answers. `--tb-client-tabs-block-size` and its publisher move from `shell/client-tabs.ts` to a directive in `shell/client-tabs-block-size.ts` that the bar carries as a host directive and its stand-in and the failed frame as an attribute, so the chat's composer and the check-in's pinned actions never read zero while the bar is on its way. An app that starts on the player's address draws neither the bar nor its frame: `fullScreen` takes its first value from `startsFullScreen(address)` in `core/theme/redesigned-route.ts`, which compares the path with a list of its own (`training/today`, the one `FULL_SCREEN` route, whatever its query). The route's own data cannot be read as `startsOnWebsitePage` reads /about: it sits in the lazy `trainingRoutes`, which the router does not hold when the app starts. Like `websitePage`, `fullScreen` is read again when a navigation ends, is refused or fails, so the bar comes back if the player cannot be opened, and the launch frame's branch asks `!fullScreen()` too. From here the build's first download holds none of `shell/client-tabs`, `shell/client-navigation` or `core/access/client-access.store`: `app.ts` keeps its import of `ClientTabs` and its place in `imports`, which the compiler turns into the block's own import, and names `ClientTabs` nowhere else. Built once on a scratch copy of 73719f9: 513.04 kB, with the bar's file (6.0 kB) and the access store's (1.4 kB) among the lazy ones; the player's address and the failed frame's line came after that number | The build's "Initial total" at 515 kB or less with the bar's file among the lazy ones (`npx ng build --verbose` lists it), the limits in `angular.json` unchanged, and the total before and after in the report. Vitest for the stand-in (drawn after `<main>`, publishing its height), the hand-over and the failed frame (its line, its Reload, on one row), drawn through the test bed (`DeferBlockBehavior.Manual`, `render(DeferBlockState.Error)`) and never by failing the import, which would stay failed for every later test of the run; `client-tabs.spec.ts` takes the constant from the new file; `app.spec.ts` gains the player's address beside its /about cases, with the route declared as the app has it (a `training` route whose children load lazily), and `redesigned-route.spec.ts` pins the list to the routes of `trainingRoutes` that carry `FULL_SCREEN`. One Playwright check in `e2e/built/` (a development build served as nginx serves it), the only place where the bar is a file of its own. It opens `/me` under a mocked client session (at `/` that server answers the homepage to a request without the sign-in cookie), finds the bar's file as the one `chunk-*.js` in `.e2e-dist/browser` that holds `app-client-tabs`, and allows the browser's console line for the lost file. Held back: the stand-in and a published height; lost: the line and Reload, and Reload brings the bar. The mocked specs that open a client session pass unchanged, and the baselines `client-today-390` and `client-today-1440` come out unchanged. One line in ARCHITECTURE.md's A13a paragraph (the client's bar is a file of its own, and what must not import it) and the new number in the trainee fix plan's "What every row keeps" | Done · 2026-11-24 · fdc6376: first download 518.79 to 513.89 kB; Vitest 5,820 of 5,820; mocked Playwright 472 of 472 in the 17 client specs, baselines unchanged; the built check 2 of 2; lint and format clean |
| R7.1b | **The dock** (client; §5 M0: "The dock", "The places", "Unread", "How it arrives"; the drawing `docs/design/r7-dock.html` and its `r7-dock-*.png` stills). The white strip at the page's end becomes a dark rounded dock that floats over the page's foot in the coaching space's own tones, the same in light and dark mode. The host stays the sticky last row of the page's column and turns see-through with the margins inside it, so every page still ends above the dock at any text size and the height it publishes keeps serving its five readers; it is never `position: fixed`. The five drawings (Today, Training, Nutrition, Progress, Messages) are the dock's own inline SVG; `ui/icon.ts` loses only `progress`, which no other screen uses, and the coach's sidebar keeps its glyphs. Today stays an ordinary place until R7.2b and Messages stays "Messages" until R7.1c. The unread number becomes a dot, with the count kept in the words a screen reader hears; it pops only on a later change from none to some (M0, "Unread"). The launch frame, the stand-in and the failed frame become the dock's empty ground in the stylesheet's own night tone, the failed frame's line and its Reload in `--tb-on-brand` with the dock's focus ring (the kit's button reads mode colours and is dark on the night in light mode); the places are drawn together once the plan has answered (trainee fix plan T21 later reads the plan again: whichever row is built second keeps the other's cases in the dock's spec). The chat's composer and the check-in review's actions draw the page's tone from their foot to the window's foot (M0, "The dock"). The dock is not printed and has its forced-colours block | §2, judged beside the drawing and its stills instead of the prototype. A new mocked spec on the real client shell, `e2e/client-dock.e2e.ts` (no dev lab page), opened on `/me` under the three answers `e2e/theme.e2e.ts` gives it and on a page of a place where a current place is needed, with axe and the target-size check at 390 and 1440 px, and from bounding boxes at 320, 360, 390 and 1440 px, at 100 %, 150 % and 200 % text, left to right and right to left, for five, four, three and two places: no label cut, none touching, no place under 48 px, nothing past the dock or the screen (`pastTheEdge` lifted from `e2e/exercise-pool.e2e.ts` into `e2e/support.ts`, since the sideways-scroll check cannot see a floating dock). In the same spec: with the session held for a second the ground's box is the same within 1 px before and after (at 390 px and ordinary text) and nothing accent-coloured shows before the session answers; the places are held, then drawn in one frame; a tap in the host's see-through margin reaches the page under it; forced colours; print preview without the dock; axe clean on the failed frame. In `e2e/messages.e2e.ts` and `e2e/checkin.e2e.ts`, beside those pages' own fixtures (a test file cannot import another): at 390 × 600 the composer's and the check-in actions' bottom edges are at or above the dock's top and no page shows beside or under it. Colours measured, since axe judges no marks: labels, the failed frame's line and Reload's word 4.5:1, and the current place's bar, the dot, the drawings' accent parts and the focus rings 3:1 on the ground, for the four brands and two own-colour brands (`#425f55` with `#f90398`, `#000000` with `#ffffff`), in light and dark; the pairs in `brand-theme.spec.ts`; the drawn colours in `e2e/theme.e2e.ts`, on a page of a place (not `/me`, where none is current) with `unreadMessages: 1`: the four brands through `?brand=`, the two own-colour brands through the membership's `brandColor` and `accentColor`, which `mockSession`'s `memberships` gains. Vitest: the places from two to five and before the plan is known (none while it is read, all in one frame when it answers, all five after the wait or a failure, unchanged during a later read), the dot with its count in words (still when drawn with the dock or by the count's first answer, a pop on a later change from none to some, none under W8's switch), and local and session storage untouched. Rewritten: the checks that read the bar's box (`client-today.e2e.ts`, `me.e2e.ts`, `intake.e2e.ts`) and `client-tabs.spec.ts`'s count cases. Redrawn and looked at: `client-today-390` and `client-today-1440` only; the card and Me crops come out unchanged and `TB_GYM_DOCS_PICTURES` stays unset. The first download at 515 kB or less, R7.1a's number and this row's both named: the rules of the launch frame, the stand-in and the failed frame in `app.scss`, which starts with the app and cannot be lazy, are its only growth, and everything else the row adds is in the bar's file. No component stylesheet reaches the 8 kB at which the build fails (`app.scss` may pass the 5 kB warning; `messages.scss` stands at 7.8 kB, so what the chat needs goes in `chat-composer.scss`; `checkin-flow.scss` stands at 4.97 kB). A live pass on a demo built that day in a database of the chat's own (never `tbgym` or `tbgym_demo`): as Maya, Today, Training, Nutrition, Progress and Messages at 390 and 1440 px in light and dark; stills in `artifacts/r7/R7.1b/`. A few lines in ARCHITECTURE.md (the client shell, the launch frame, the published height), §3's W8 sentence, §4's kit list, §5 M5 to M7 here, FRONTEND-DESIGN-SYSTEM.md's `shell/` row and W8's line in the motion plan. The report shows the dock at 390 px in light and dark, at 320 px, at 1440 px and at 390 px with 200 % text | Done · 2026-11-24 · fdc6376: first download 514.81 kB (513.89 after R7.1a); Vitest 5,828 of 5,828; mocked Playwright 531 of 531 (the 17 client specs, the new client-dock spec, coach-shell), the built check 2 of 2; baselines client-today-390 and -1440 redrawn and looked at; a live pass as Maya on a demo of its own (tbgym_r71b, dropped), 20 stills in artifacts/r7/R7.1b/live, no console error; lint and format clean. Built differently: the dock's drawn colours are measured in e2e/client-dock.e2e.ts (six brands by two modes) rather than in theme.e2e.ts; the checks that read the bar's box passed unchanged; the intake spec's own axe helper now judges targets with personFacing, since the host grew from 73 to 80 px |
| R7.1c | **The coach's place** (client; §5 M0: "The coach's place", "How it arrives"; the coach's half of `r7-dock-places.png`). Where the client has a coach to write to, the Messages place becomes the coach: a small disc with their initials over their first name, with the unread dot. One store in `core/`, beside `ClientSelfStore`, keeps the whole answer of `GET /api/client-profile/me/coach` (the name, the founding mark, the certificate lines Me shows) or how it failed (a 404, which Today and Me read as "Waiting for a coach", a 403, anything else) for the open coaching space. Whoever asks gets the kept answer or the read in flight. It reads again only after a space change, when the app returns to view after a minute away, or when a page's Try again asks. The six callers of `getOwnCoach` (Today, Me, the check-in list, a check-in's page, Training and TB Gym's programs) read through it and ask as they do today, whatever the plan says about Messaging, so a paused client's Today and Me still name the coach and a page still makes one coach read. The place asks last, and only when two things are known: the plan says Messaging is open, and `ClientSelfStore.read()` (the kept answer or the read in flight, never `refresh()`) says the profile is not a trainee who trains on their own. The name comes only from this read. While the coach is read the place keeps its shape (a disc and a line) and is already the link to /messages, named "Messages"; it becomes the coach, or the Messages drawing and word on any other answer (404, 403, a failure, or 1.5 s gone), in one change. It never reads a 404 as "waiting" and has no words for it (trainee fix plan T22 carries that). The tab opens /messages as built. If the session runs short, split by rule 6: first the store and the six pages, with nothing changing on screen and the mocked counts unchanged; then the place, the `mockSession` defaults and the live pass | §2, plus Vitest for the store (one read shared by two askers; an asker that arrives after the answer gets the kept one with no second request; cleared in the turn the space changes or the person signs out; a reply from the space just left dropped; read again when the app returns to view after a minute away; nothing written to storage) and for the place (its shape while the coach is read; the initials and first name; Messages on 404, on a failure and after the wait; one change for a late answer; the place never asks for a trainee who trains on their own or while Messaging is closed, and a page that asks then still gets the coach; with Messaging closed the place reads neither the coach nor the profile, so `notifications.e2e.ts` keeps its one profile read; a 14-letter first name cut, with the whole name in the accessible name; an Arabic and a one-word name). `app.spec.ts` and `client-tabs.spec.ts` give their `render` a fake of the new store, since they draw the real bar with no API behind it; their tests stay as they are. `mockSession` in `e2e/support.ts` answers the own profile and the coach by default for a client session, each spec overriding them, so no client spec logs a 404; the mocked checks that count the coach's read keep their numbers (none for a trainee who trains on their own, one a page otherwise). In `e2e/client-dock.e2e.ts`: the coach's place at 320, 360 and 390 px with a long, an Arabic and a one-word name, the disc's pairs measured for the brands of R7.1b (initials 4.5:1), and the tab's name ("Messages with {name}" plus the unread words; never "Your coach" or "Message your coach", which other tests find page-wide). A live pass on a demo built that day in a database of the chat's own (never `tbgym` or `tbgym_demo`): Maya (Lea's place, one unread), Rami, Karl (a paused plan: Messages), Lynn; then, last, as Karim, Maya is given to Omar and the dock names the new coach once Maya's page is loaded again. `client-today-390` and `client-today-1440` redrawn and looked at. The first download unchanged, both numbers named. One line each in ARCHITECTURE.md's client shell paragraph and in §5 M7 | Done · 2026-11-24 · fdc6376: core/client-self/client-coach.store.ts (ClientCoachStore) read by the six pages and the dock; first download 514.81 kB, unchanged; Vitest 5,841 of 5,841; mocked Playwright 533 of 535 then the two page baselines redrawn and looked at (the coach in the dock), the client-dock spec 28 of 28 (a long, an Arabic and a one-word name at 320, 360 and 390 px, a trainee who trains on their own never asked); mockSession answers the own profile and the coach (Nadia Saleh) for any client session; a live pass on a demo of its own (tbgym_r71c, dropped): Maya LK Lea with one unread, Rami and Lynn KH Karim, Karl (paused) plain Messages, then Karim gave Maya to Omar and her reloaded page named ON Omar; no console error; lint and format clean |
| R7.2a | **The day in one place** (client; §5 M0: "The day's store"; nothing changes on screen). `ClientDayStore` in `core/` keeps, for the open coaching space and session, the workspace's date (`localDate`) and what the day's card shows on it: its kind, the workout's address and name, the sets logged of its sets, and whether today is marked done: by the week's read on Today, or by a workout of one's own the player saw finished. A read of the store's own keeps that mark while the date is the same; a read that brings another date drops everything kept. Today reads as it does now and hands the store what its card draws, in the frame the card is drawn; while the card is loading or held the store keeps the day it already has for this space and date ("not known" when it has none, when Today could not read the day, or after the player reported a finish or a discard). The store can also read `GET /api/training/me/today` and `/upcoming` itself and decide the kind with the card's own function: `trainingCard`, `workoutSummary` and their types move from `features/dashboard/today.models.ts` to a small `core/` file, and with them what `trainingCard` takes: `UpcomingTraining`, `TodayCoverage`, `DatedWorkout` and `mapUpcomingTraining` from `features/training/training-read.models.ts`. Both feature files export them again, so no other import changes; the closed-access words stay where they are, and the `core/` file imports nothing under `features/`: a core store maps what it reads. Off Today the store passes `hideWhenNotInPlan` as false; both answers draw the quiet plate. The store keys on `TenantStore.selectedTenantId()` and `TenantContext`, as `ClientSelfStore` does, so Today's 128 tests need no new fake. The player tells the store what it knows as it happens. Started and sets logged change what is kept at once, when it is the same workout. Finished and discarded cannot say what the day shows next (a second session due, an earlier workout still open), so they clear what is kept and the day is read again: by Today when the player closes onto it, by the store once the dock is back on another page. One thing is kept from the player's word alone: a workout of one's own finished, for the day's `localDate`, since the two reads never say it. The other screens that change the day tell it too (a start from Training or an exercise page); a removal and a program started clear what is kept the same way. The three other pages that read one of the pair (Training for a trainee, the exercise page, a past workout) keep their own read in this row; on a cold start there that endpoint is read twice, and R7.2b's report says so (the other way: they ask through the store). No endpoint is added and no request is made yet: the plate, R7.2b, is the first to ask | Vitest: `client-today.spec.ts` (128 tests) and `today.models.spec.ts` pass with at most their imports changed; a store spec for Today's hand-over (in the frame the card is drawn; the kept day while the card is loading or held; "not known" when nothing is kept, when Today could not read the day, or after a finish or a discard; what Today handed is still there after Today is destroyed), the read off Today (never while the dock says Today is the page, also before Today's own code has loaded; two askers, one pair of requests; a failure remembered until someone asks again; one pair of reads after a move from Today before its card drew, and on the next move after a failed read; none on a move with a known day kept; a read still out dropped when Today hands over or the player tells it something), what the player and the other writers tell it (the day kept after each thing the player tells), the mark kept across the store's own read and dropped on a new date, the tick for a workout of one's own outliving a quiet read off Today and going when the workspace's date moves on, the quiet rules (shown again more than a minute after the last read, back from the back-forward cache, the 15th minute in view; never on a move between places while a day is kept; the day always the answers' `localDate`, never the browser's date), a space switch and a sign-out clearing it in the same turn, a late reply from the space left dropped, and storage untouched. The far-zone project still passes (the day is the workspace's, never the device's). The first download unchanged, both numbers named. No baseline moves. One line in ARCHITECTURE.md's client shell paragraph (the day's store) | Done · 2026-11-24 · fdc6376: core/client-day (the card's decision moved there, ClientDayStore beside it); first download 514.81 kB, unchanged; Vitest 5,862 of 5,862 (the store spec 14; Today's 128 unchanged plus 5 on the hand-over, tested through the page in a describe of their own; the player's 2 on what it tells); mocked Playwright 683 of 686 in the chromium and far-zone projects (client-today, workout-progress, training-program, house-programs, exercise-pool, client-dock, me, train), the 3 failures caused by edits made during the run (a stale chunk, the dev server's error overlay), then 136 of 136 on a rerun of them and the player's specs; no baseline moved; lint, format and git diff --check clean; no live pass, since nothing on screen changes and no request is added. Built differently: the player tells only what changed (a workout already finished when it opened is not told; Discarded and Voided read as a discard), and its word carries its day's date, so a workout of one's own finished marks that date even with nothing kept; any word from the player drops a read of the store's own still out |
| R7.2b | **The plate** (client; §5 M0: "The plate", "The plate drawn flat", "Its looks", "Rule 5 with the plate", "How it arrives"; the drawing's `r7-plate-*.png` stills). Today leaves the row of places and becomes the plate in the dock's middle, with the other places in a list before it and a list after it. It is `shell/today-plate.ts` (`app-today-plate`), a picture with inputs and no reads of its own, with its own stylesheet, in the bar's lazy file; the dock gives it its look from `ClientDayStore`, which now reads off Today, and tells the store whether Today is the page. Every look of M0's table is built, the round plate where the dock has room and the flat one elsewhere, each with its name for a screen reader. In this row every tap is a plain link: on Today START and CONTINUE open the workout's address; every other look, and every look on another page, leads to Today. The card keeps its buttons until R7.2c, so until then Today shows both the plate and the card's button, and the plate opens the workout with a plain cut while the card's button still grows into it (rule 5 of §2 is met at R7.2c, and the report says so). While the plate is round the host's box includes its rise, so the published height reaches the plate's top and nothing pinned sits under it; drawn flat there is no rise. The launch frame and the stand-in draw the bare plate. The four places' notes in `client-navigation.ts` change from "about 10 characters" to "about 8" | §2, judged beside the drawing. Vitest: one table over every kind of the day's card, and one kind it does not know, giving the look, the word, the name, the address and where `aria-current` goes, on Today and off it; the split for one to four places, right to left included; the rim's fit rule from the table (START, TODAY and CONTINUE fit; a longer word, or one with a character outside A to Z, does not) and the switch (round with the build's words; flat for every look when one of them does not fit); the look, the name and the address kept while pressed or focused; the arrival cases (bare until the day is known; with Today on the page and nothing kept, never before the card; with a day kept, the kept look until the card is drawn; one pair of reads with Today and the dock on a page; a look that arrives is drawn still); storage untouched. `app.spec.ts` and `client-tabs.spec.ts` give their `render` a fake of the day's store; their tests stay as they are. `mockSession` answers today and upcoming by default (a rest day), so no client spec logs a 404, and the Today fixtures move from `client-today.e2e.ts` to a module the dock's spec shares. In `e2e/client-dock.e2e.ts`: every look at 390 px in light and dark; 320 px (flat), 360 px, 1440 px, 390 px at 150 % and 200 % text, and 844 × 390; one to four places; right to left; forced colours; every letter of START, TODAY and CONTINUE has a place on the rim (`getExtentOfChar`) on a left-to-right and a right-to-left page, and at 1440 px with 200 % text, where the plate is round at twice its size; the plate at the dock's centre with nothing under it; the published height is the dock's plus the rise at 390 px, and the dock's alone at 320 px, at 390 px with 200 % text and on 844 × 390; a page's last row ends at or above the plate's top; the keyboard order (places, plate, places); with a workout begun, a tap on the plate on Training lands on Today; the quiet plate on Training reads TODAY, 4.5:1 on its disc; from Progress to Today with a session due the plate is never bare (TODAY, then START); a cold start on Today asks `/api/training/me/today` and `/upcoming` once each; a cold start on Training as a coach's client asks each once, for the dock; leaving Today before its card is drawn gives the plate its look on the next page; axe and the target-size check. In `e2e/messages.e2e.ts` and `e2e/checkin.e2e.ts`: at 390 × 600 the composer and the check-in's actions end at or above the plate's top. The plate's pairs measured for the brands of R7.1b, in light and dark: the word 4.5:1; the hub, the arc on its track, the tick, the dashes and the bare plate's rim 3:1; the focus ring's two tones against the page in light and in dark and against the ground, one of them 3:1 on each; the flat place's label 4.5:1 and its focus ring 3:1 on the fill. Rewritten: the checks that pin Today as the first place (`client-tabs.spec.ts`, `client-today.e2e.ts`, `me.e2e.ts`) and `training-program.e2e.ts`'s "never asks about a plan behind the program", which now counts one request for `/upcoming`, the dock's, and none from Training's page (`training-program.spec.ts` keeps the rule for the page itself); the whole mocked suite is run once, since `mockSession` changes under every spec. Redrawn and looked at: `client-today-390`, `client-today-1440`, and four new baselines of the dock at 390 px (START, CONTINUE, the tick, the quiet plate). A live pass on a demo built that day in a database of the chat's own (never `tbgym` or `tbgym_demo`): as Maya, Today, Training, Nutrition, Progress and Messages at 390 and 1440 px in light and dark, with the plate's look on each; stills in `artifacts/r7/R7.2b/`. The report names the requests a cold start off Today adds (two) and a move between places adds (none), and shows every look, round and flat. The first download at 516 kB or less, both numbers named: the bare plate of the launch frame and the stand-in, drawn by `app.scss`, is its only growth; the plate's own file and stylesheet are not in it. One line each in ARCHITECTURE.md's client shell paragraph and in §5 M6 and M7 (pinned bars end above the plate's top); M0's five drawings become four, Today's ring going with its place | Done · 2026-11-24 · 57c7744: shell/today-plate.ts (app-today-plate, its look, name and address from plateOf, the rim's fit rule from the face's advances) in the dock's lazy file; first download 515.45 kB (514.81 before; the bare plate of the launch frame and the stand-in in app.scss); Vitest 5,930 of 5,930; the whole mocked Playwright suite once in the chromium and far-zone projects, 2,186 of 2,206: e2e/private's known 5 (they need their own server), the two Today baselines this row redraws, 10 the row's own test fixes (the forced-colours check read the current place before the first navigation had ended; intake's getByLabel('Day') also matched the plate's 'Today', now exact) and 3 the dev server reloaded after edits made during the run; then the seven specs those touch (client-dock, intake, client-today, messages, checkin, training-program, platform-admin) 550 of 550 in both projects; four new dock baselines (START, CONTINUE, the tick, the quiet plate) and client-today-390 and -1440 redrawn and looked at; a live pass as Maya on a demo of its own (tbgym_r72b, dropped): START on Today and TODAY on Training, Nutrition, Progress and Messages, round at 390 and 1440 px in light and dark, flat at 320 px and at 200 % text, 22 stills and report.json in artifacts/r7/R7.2b/live, no console error; a cold start off Today adds the day's two reads, a move between places none; lint, format and git diff --check clean. Built differently: the plate marks no page until a navigation has ended, and a dock drawn while one is under way (after a sign-in, with the sign-in page's address) tells the store nothing until it ends (the live pass found the extra pair of reads); Today hands its day over only once its card is drawn (coreDrawn), which R7.2a's hand-over did not wait for; the store's visit takes afterPlayer in place of backFromPlayer; until R7.2c rule 5 of §2 is not met on Today, which shows the card's Open workout and START together |
| R8.1a | **Demo videos play inside TB Gym** (clients, trainees and coaches; the owner, 2026-11-24: "the yt mini player"; the second half of C18 in `docs/CONCERNS-BRIEF.md`; MED-016; ADR 0007; R8.1's first half: its build chat split the row on 2026-11-24, since a Short's upright frame needs the server to know a video's shape, R8.1b). A YouTube or Vimeo demo plays in a small player inside the app after one press, instead of only opening the provider's page. Where: the client's "Watch demo" in the workout player (`today-training`), the exercise page of the trainee's pool (`pool-exercise`, through its clip and its "See all demos" sheet) and the coach's demo sheet (`exercise-demo.ts`). First our own tile is drawn (`features/training/video-player.ts`): a play mark, the demo's name (the video's own title, else the exercise's) and "Plays from YouTube" or "Plays from Vimeo". The provider's frame is added only after the press, because the frame contacts Google the moment it is on a page, and it is removed when the person closes the sheet, changes demo or exercise or leaves, so the sound stops; a demo sheet now closes with the page that opened it. "Watch on YouTube" stays beside it as the fallback. The player's address is the one the server already builds from the id it parsed (`MediaApplicationService.BuildExternalEmbedUrl`: `https://www.youtube-nocookie.com/embed/{id}` and `https://player.vimeo.com/video/{id}`; every screen already received it as the grant's `url`, so no contract changed), never a person's text; `features/training/external-video.ts` accepts exactly those two shapes (an 11-character YouTube id, a Vimeo id in digits) and adds fixed settings of its own: `autoplay=1` (the press is the ask), `playsinline=1` and `rel=0` for YouTube, `dnt=1` for Vimeo. The security policy gains `frame-src https://www.youtube-nocookie.com https://player.vimeo.com` and nothing else, in `src/web/nginx.conf` and in its copy in `src/web/scripts/serve-built.mjs` (the architecture test's pinned policy and the edge check follow). `Referrer-Policy: no-referrer` stays everywhere (a reset or invitation token in an address must never reach a third party); the player's frame alone carries `referrerpolicy="strict-origin-when-cross-origin"`, without which YouTube shows "Error 153". The frame is wide (16:9) and at least 200 by 200 px (YouTube's rule), with a title for screen readers, and nothing of ours covers or restyles it. Proven on 2026-11-24 outside the app, with nginx.conf's exact headers (`artifacts/exercise-review/youtube-player-proof/`). Left out: a player in list cards, autoplay without a press and looping, any change to uploaded clips (MED-018), a Short's upright frame (R8.1b), and the privacy notice's wording, which is the owner's or the lawyer's | §2, plus Vitest (no frame before the press; after it the frame's address, its `referrerpolicy`, title and size; the frame gone when the sheet closes, the exercise changes or the page is left; a link with no player address stays a link; `external-video.ts` refuses any other host), a mocked Playwright check on each of the three screens with the two player hosts answered by a local page (no request to either host before the press), one check in the `built` project under the real headers (the frame is let in, any other host is still refused, the page's own `Referrer-Policy` is unchanged), and a live pass in a browser at 390 px and 1440 px on a demo in a database of the chat's own, with a YouTube video, a Short and a Vimeo video a coach adds: each plays after the press, full screen works, and the sound stops on leaving. An iPhone is the owner's, at the gate R7.2g (the Follow-ups item "The owner's phone"). The first download unchanged, both numbers named. MED-016 reworded, C18's status closed, and a line where ARCHITECTURE.md describes the security headers | Done · 2026-11-24 · 6fcc846: features/training/video-player.ts (app-video-player: our tile, then the provider's frame on the press with its own referrer rule, its address given in code after isPlayerAddress so Angular's sanitizer stays out of the first download) in the workout player's overlay, every demo sheet and the pool's clip; external-video.ts takes exactly the two players; frame-src in nginx.conf and serve-built.mjs. First download 515.45 kB, as HEAD's 515.45 kB built the same way (a bound frame address had made it 517.07). Vitest 5,942 of 5,942; mocked Playwright 138 of 138 in the three specs it touched and the built check (one coach check had timed out once under load and passed alone); architecture 59 of 59; lint, format, build and audit clean. A live pass in Chrome under the real headers on a demo of its own (tbgym_r81, dropped): a YouTube video, a Short and a Vimeo video each play after one press in the workout player, the coach's session sheet and a pool exercise at 390 and 1440 px, nothing of the provider's asked before it, the frame sends the origin alone, full screen works (Vimeo's at 390 px behind its own "more controls"), the player gone on leaving; stills in artifacts/r81/live/shots and artifacts/r81/mocked. Not verified: an iPhone (the gate R7.2g), the edge check against a real nginx (needs Docker), Vimeo video 76979871 (it plays nowhere here, even alone; 22439234 was used). Vimeo's player sets Cloudflare cookies after the press despite dnt=1; YouTube's set none |
| R8.1b | **A Short plays upright** (clients, trainees and coaches; R8.1's second half, split off by R8.1a's build chat on 2026-11-24; a server row too). R8.1a draws every frame wide, so a Short plays as a narrow strip in the middle, and the trainer partner's most used channel (SEQD Training) posts Shorts. The server stores only a link's provider and id, so the app cannot tell a Short from an ordinary video. Measured on 2026-11-24: YouTube's public oEmbed page answers SEQD's "How to Do a Pull-Up" (`lkqw5Ysf3zA`) with 113 by 200 when asked with `https://www.youtube.com/shorts/{id}` and 200 by 113 when asked with `watch?v=`, and answers an ordinary video (`KEFQyLkDYtI`) 200 by 113 both ways; Vimeo's oEmbed answers a video's own width and height (480 by 270 for `76979871`). So the server learns a link's shape where it already asks oEmbed for the title (`OEmbedVideoTitles`, MED-015), asking YouTube's with the Shorts address; it keeps "upright or wide" with the asset (a migration; null when the provider said nothing, drawn wide), the grant and the media list carry it, and the `video-titles` command fills it once for links added before, never changing one it has. The player draws an upright link's frame 9:16, at least 200 by 200 px and no taller than the screen leaves room for, beside the same fallback. Left out: anything else of R8.1a's | Domain and API integration tests (the shape kept from each provider's answer, an unknown one null and wide, another workspace's link untouched, the command filling only what is missing and changing nothing on a second run), the OpenAPI client regenerated, Vitest (an upright frame's size), the mocked pool check with an upright link, and a live pass with a real Short and an ordinary video at 390 px and 1440 px; the full backend suite | Done · 2026-11-24 · 86217c5: a link keeps its shape, `ExternalShape` (Wide or Upright, null when the provider gave no whole-number size; migration R81bVideoShape, CK_MediaAssets_ExternalShape), from the same oEmbed answer as its title, YouTube's asked with the /shorts/ address (six videos checked that day: every title still comes, a Short 113 by 200, others wide); adding a link again and the `video-titles` command fill a missing title or shape and never change one; the grant and the media list carry `externalShape`. features/training/video-player.ts draws an upright link's tile and frame 9:16 in the middle, at least 200 by 200 px, no taller than `--video-player-room` (60dvh; the workout overlay's 100dvh - 10rem). First download 515.45 kB, as HEAD's. Domain 1,396 of 1,396, architecture 59 of 59, integration 43 of 43 in the media classes touched (R81b, B9, B17, R51b, A1, N9b1Pool, N9b6, DemoWorkspace, Phase5B5) on the throwaway PostgreSQL; the full backend suite is left to the runner's final check (owner, 2026-11-10). Vitest 5,946 of 5,946; mocked Playwright 117 of 117 in the three specs R8.1a touched, the pool's new upright check at 390, 1440 and 844 by 390 among them; lint, format, build, audit clean. A live pass in Chrome under the real headers on a demo of its own (tbgym_r81b, dropped): the real server learned Upright for SEQD's Short and Wide for KEFQyLkDYtI and Vimeo 22439234; the Short plays upright in the workout player (358 by 636 at 390 px, 416 by 740 at 1440), the coach's sheet and a pool exercise (285 by 506; 304 by 540), the frame in the tile's exact place; `video-titles` filled four links whose shape was cleared and a second run changed nothing; stills in artifacts/r81b/live/shots and artifacts/r81b/pw. Not verified: an iPhone (the gate R7.2g) |
| R7.2g | 🚦 **The owner looks at the dock and the plate, and a demo video playing in the app (R8.1a, R8.1b), on his phone** (`.\scripts\demo-day.ps1`, its QR code, signed in as Maya; the list is the Follow-ups item "The owner's phone"). The card still has its button beside the plate. He says whether the calls made for him (Follow-ups, the first item) stand, above all (1), (3), (4), (8) and (10) | The owner says go; where he turns a call over, R7.2c's row and §5 M0 are changed before R7.2c is built | Done · 2026-11-25 · the owner's go: the calls made for the owner stand |
| R7.2c | **The plate opens the workout, and moves** (client; §5 M0: "Opening the workout", "The card", "Motion"; §3 Motion, W7). On Today a tap on START or CONTINUE now opens the workout through the card's own reveal, which stays Today's: its two listeners move from Today's element to the document and also take a plain left click, and a press, on the plate; the dock holds no reveal code. The card loses its filled link in three kinds only (Open workout, Continue workout, Carry on), and the workout's name becomes the link the button was, covering the card, so the page itself still opens the workout for a tap on the card, a keyboard and a screen reader. Everything else on the card stays, a trainee's Start a workout and routines included. The plate gets its moves: the press, a change of look, and, after the player closes, the sets arc's sweep, the tick's draw and one turn, in its own stylesheet behind the switch `R7.2`; `ClientDayStore` gains, in memory only, the last count the plate drew with its date, and the player's word that this workout finished | §2, plus the tests that name the card's button rewritten: `client-today.spec.ts` (8 with Open or Continue workout, 8 with Carry on), `open-moment.spec.ts` (its two selector tests), `e2e/client-today.e2e.ts` (the scheduled and in-progress states, a plan's last days at both widths, the keyboard order, Carry on's six) and the opening step of `e2e/live/workout-logging.e2e.ts`, which no routine check runs, so it is run once against the live pass's copy. Vitest for both ways the plate opens the workout (the reveal; the plain link where the browser has no view transitions, motion is reduced or `tb-motion-off` names W7), a modifier click left to the browser, the press preloading the player, the rectangle and radius handed to the reveal for a card in view, half in view and out of view, the moves' class left off when `tb-motion-off` names R7.2, and the turn played once: on Today in the frame the card is drawn, off Today when the store's read lands; after the player reported this workout finished in this app load, a trainee who started from the card included; never after the first of two sessions, on a reload or on a day found finished; the arc's sweep and the tick's draw only in that frame. Playwright at 390 px: with motion one view transition from a tap on the plate, after which `<html>` loses `tb-player-reveal`, the plate stays centred while pressed and while it turns, and nothing shows before the tick draws; with reduced motion no transition and every look at once; W7's Start a workout test stays green; the keyboard reaches the workout from the card, and the name's focus ring reads 3:1 on the card in light and dark. Redrawn and looked at: `client-today-390`, `client-today-1440`, `client-today-card-scheduled` and `client-today-card-in-progress`. A live pass on a demo built that day, after 02:15 in Beirut (before it Rami has no workout that day), in a database of the chat's own, stills and clips in `artifacts/r7/R7.2c/`: as Maya from START, through CONTINUE with no set and with one, to the tick and its turn, reading TODAY on Training, Nutrition, Progress and Messages before she starts and again while the workout is left open; Rami's tick on arrival; a rest day; Nour's week not shared; Lynn with nothing assigned; Karl's paused plan; and a trainee on Free signed up the way `e2e/live/train-sign-up.e2e.ts` does (the quiet plate beside the start card, CONTINUE in a workout of their own, the tick after it). The first download unchanged, both numbers named. A few lines in §5 M1 here ("one big button"), §3's Motion paragraph (the switch `R7.2`), the headers of `open-moment.ts` and of the reveal's rules in `_ui.scss`, ARCHITECTURE.md's client shell paragraph and the trainee fix plan's section 1 (a row that changes a state of Today's card names the plate's look) | Done · 2026-11-25 · 2f4d736: the card's Open workout, Continue workout and Carry on are gone and the workout's name is the card's link (`a.today-open`, stretched over the card above the summary's own layer, its ring `--tb-on-brand`, 3:1 measured in light and dark); Today's two W7 listeners sit on the document and take the plate's START and CONTINUE (`revealTarget`, `revealFrom` in `open-moment.ts`: the day's card, marked `data-day-card`, or the plate's box with half its width as a px radius when none of the card is in the window); the plate's moves in `today-plate.scss` behind `tb-motion-off = R7.2` (the press 0.97 over 120 ms, a new picture fading in over 200 ms, after the player the tick drawn over 320 ms with one 600 ms turn, or the arc grown over 600 ms from the last count drawn); `ClientDayStore` keeps the player's finished word (taken by the first look after it) and the last count drawn, in memory, and counts its answers, so a dock drawn as the player closes keeps the plate bare until the next. First download 515.45 kB, unchanged (515.45 kB before). Vitest 5,972 of 5,972 (5,946 before); mocked Playwright 1,088 of 1,088 in the 14 client specs (client-today, client-dock, workout-progress, training-program, house-programs, me, train, exercise-pool, client-training, intake, messages, checkin, theme, notifications) in the chromium and far-zone projects; `client-today-390`, `-1440`, `client-today-card-scheduled` and `-in-progress` redrawn and looked at; the opening step of `e2e/live/workout-logging.e2e.ts` rewritten and its file run once against the live pass's copy, 3 of 3; lint, format, production build and git diff --check clean. A live pass on a demo built at 02:16 in Beirut (tbgym_r72c, dropped): Maya from START (one view transition, `tb-player-reveal` gone after it), TODAY on Training, Nutrition, Progress and Messages before she starts and again with the workout left open, CONTINUE with no set and with one, a set more swept from 1 to 2 of 12, and the tick with its turn after Finish, the plate at the dock's centre mid-turn (195 px both), resting after it and still on a reload; Rami's tick on arrival, still; Yasmine, Hadi, Rita and Tarek's rest day, Nour's week not shared, Lynn with nothing assigned, Karl's paused plan and Elie's ended plan quiet; Jad and Sara START with the name their card's link; a trainee on Free signed up as `train-sign-up.e2e.ts` does: the quiet plate beside the start card, CONTINUE in a workout of their own, the tick and its turn after it. No console error but the sign-up form's own "too quick" refusal and the house's switched-off routines and own exercises (404). Stills and clips in `artifacts/r7/R7.2c/live`. Built differently: the arc also grows when the last look drawn was START (a count of none), not only CONTINUE; the flat plate fades in a new look but neither turns nor draws its tick; a picture rests once its move has ended, so showing it again (a turn of the phone) replays nothing |
| R7.3 | **The plate during a rest** (client; a program's workout only, since a workout of one's own has no rest; §5 M0: "The rest on the plate"). Today a rest ends silently when the client leaves the player. The rest's clock leaves the player's card for a service that is provided in root and loads with the player's chunk, so the first download does not grow: the end time and the total, the tick and the look when the app is shown again, the end itself (the buzz, the two beeps on the sound the ✓ tap prepared, "Rest is over" for six seconds), +15 s, Skip, a wake lock of its own while a rest runs off the player (the player keeps `keepScreenAwake` for the workout in progress), and which workout and exercise it belongs to. `RestTimer` keeps the card, its moves and the page's scroll padding; it draws from the service and picks a running rest up when the player opens. Leaving the player no longer ends the rest (today the player's reset runs when it is destroyed and stops it): only Finish, Discard, Skip, a space switch, a sign-out and an ended session do, the last three silently and from the service itself. On every page but the player, which has no dock and keeps its card, the plate shows the time left, and a tap opens the player on the exercise it was left on, by a plain link (a running rest is the one time the plate opens the workout away from Today). The service writes the end time, the workout and the exercise into `ClientDayStore`; the dock counts down from that end time on a tick of its own, so neither the dock nor the store imports the service. The resting look is not held while the plate is pressed or focused, as the other looks are. At zero the plate shows the begun workout's look again; off the player nothing else is shown. "Rest is over" is said once: by the card in the player, by a hidden line in the dock's own file elsewhere, never both. The end time lives in memory only: after a reload the plate shows the workout as begun and no rest | §2, plus Vitest for the service (the timer's cases moved to it; it outlives the player; a space switch, a sign-out and an ended session stop it with no buzz, tone or word; Finish and Discard stop it; one announcement in the player, off it, and when the client crosses between the two inside the six seconds), for the card picking a running rest up, for the player opening on the exercise it was left on, and for the plate's name holding no digits and not changing while the rest counts; Playwright at 390 px on a pinned clock for the time left on Training, Nutrition, Progress and Messages, the way back to the player, and the flat plate's label; the existing rest tests pass; the first download unchanged, both numbers named; and a live pass in the chat's own browser with a real rest of 20 s or more, left untouched on another page | Done · 2026-11-25 · c3df6c1: the rest's clock is `features/training/rest-clock.ts` (`RestClock`, in the player's chunk; its own `TenantAsyncScope` ends a rest on a space switch, a sign-out or an ended session) and `RestTimer` only draws it and picks a running rest up; the player ends a rest on Finish and Discard only, tells the clock the exercise on screen, and opens on a named `?exercise=` for a program's workout too; `ClientDayStore.rest` keeps the end time, the length, the workout and the exercise in memory through the six seconds of "Rest is over"; the dock ticks from it 15 ms past each second's edge and when the app is shown again, draws the plate's resting look (the ring at radius 36 and the time at 20 units, flat its label; named "Continue workout: {name}, resting"; never held under a press or focus; a plain link, Today's reveal leaving it out) and says "Rest is over" in a hidden line of its own only for a rest it saw counting. First download 515.45 kB, unchanged (515.45 kB before; its estimated transfer 140.37 → 140.43 kB, the same bytes under new chunk names); the player's chunk 171.32 → 174.23 kB. Vitest 6,006 of 6,006 (5,972 before); mocked Playwright 470 of 470 in client-dock, workout-progress, client-today and training-program in the chromium and far-zone projects, with the rest on a pinned clock on Training, Nutrition, Progress and Messages, flat at 320 px, the way back to the player and the end off the player; lint, format, production build, npm audit (high) and git diff --check clean. A live pass on a demo of its own (tbgym_r73, dropped), the production build served by vite preview: Maya started Lower A, logged a set (a rest of 3:00), moved on to Leg Press and left by ×; the plate counted on Today, Messages (1440 px) and Training, and left untouched on Training it went back to "Today: Lower A, in progress" at zero while the dock's hidden line said "Rest is over." once and cleared six seconds later; a second rest left on Nutrition: a tap on the plate opened the player on Leg Press, its card picking the rest up at 2:48. No console error or warning. Stills in `artifacts/r7/R7.3/live`. Not seen live: the flat plate (the browser's window stops at 502 px; Playwright proves it at 320 px), the buzz and the tone (no phone) |
| R9.1a | **The coach's shell leaves the first download** (coach; §5 C0, "Where the shell lives"; as R7.1a). `CoachShell` moves behind `@defer (on immediate)` in `app.html`, with the launch frame (`.frame-sidebar`, `.frame-topbar`) as its placeholder and, as its error, the same frame with "The menu couldn’t be loaded." and Reload (R7.1a's words and button); `app.ts` fetches its file early when `LaunchShellHint` remembers the coach shell; the sidebar's and top bar's published sizes, the skip link and Ctrl+K's palette keep working. Nothing else changes on screen | The first download drops, both numbers named (515.45 kB before); Vitest for `app.ts` (the placeholder, the error with Reload, the early fetch) and the coach shell's own specs pass with at most their imports changed; the mocked specs that show the shell (coach-shell, coach-today, account-certificates, home, me, settings, theme, workspace-brand) pass unchanged in the chromium and far-zone projects; a `built` project check of a held and a lost chunk, as `e2e/built/client-tabs-file.e2e.ts` does, with axe and contrast on the failed frame; no baseline moves; one line in ARCHITECTURE.md where the first download is described | Done · 2026-11-25 · bb7b109: first download 515.45 to 475.60 kB (`main` 84.78 to 44.93 kB; the shell's own file 30.75 kB beside the client's bar's, and the icons, avatar and navigation it alone used now lazy too). The top bar's height moved to `shell/coach-topbar-block-size.ts` (`CoachTopbarBlockSize`, `TOPBAR_BLOCK_SIZE`), carried by the bar, its stand-in and the failed frame; the sidebar publishes no size, so there was none to keep. The failed frame's line and Reload sit in the top bar's frame, the part drawn at every width, the sidebar's frame staying empty and hidden; the top bar's frame is sticky now, as the bar is, since it can stand over a drawn page (a first sign-in on a device). The early fetch is `FETCH_SHELL_FILE` in `shell/launch-shell.ts`, for both shells, so a test sees it. Vitest 6,012 of 6,012 (6 new in `app.spec.ts`; `coach-shell.spec.ts` with its import changed); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright 550 of 550 (the eight named specs in chromium and far-zone, and `e2e/built/` with the new `coach-shell-file.e2e.ts`: held, fetched early, and lost at 1440 and 390 px in light and dark with axe and contrast), no baseline moved; a live pass on a demo of its own (`tbgym_r91a`, dropped) through nginx's rules as Karim and Lea, 33 of 33, stills in `artifacts/r9/R9.1a/live/` |
| R9.1b | **The coach's dock on a laptop: the places drawn and the mark that slides** (coach; §5 C0: "The laptop dock", "The places, drawn", "The current mark"). From 1024 px the sidebar becomes the floating night dock with the eight drawings, the faint current ground and the 3 × 22 px accent bar that slides between rows when a navigation ends. Messages' unread count stays as it is. Today keeps a row until R9.2b turns it into the plate, drawn as a ring with an accent arc. The phone's Menu and dialog are untouched until R9.3a | Vitest for the coach navigation (each destination's drawing; the bar beside a page and a section; the owner's Team and a coach's Settings); mocked Playwright in `coach-shell.e2e.ts` (the dock's geometry at 1024, 1280 and 1440 px: the 12 px margins, the radius, the page's column beside it; the bar beside the current row after each navigation, and jumping under reduced motion; forced colours; print without it; axe; 200 % text; right to left); the accent and the labels on night measured for six brands in light and dark, as `client-dock.e2e.ts` does; the baselines the dock changes (coach-shell, existing-routes and any other) redrawn and looked at; a live pass on a demo built that day in a database of the chat's own (never `tbgym` or `tbgym_demo`) as Karim (owner) and Lea (coach): Today, Clients, a client page, Check-ins, Messages and Settings at 1024, 1280 and 1440 px in light and dark, stills in `artifacts/r9/R9.1b/`; the first download, both numbers named | Done · 2026-11-25 · 0157c8b: from 1024 px the sidebar floats as the night dock (`--tb-night`, 12 px in, radius 24; a shadow in light and a hairline in dark, from the new mode tokens `--tb-coach-dock-shadow` and `--tb-coach-dock-edge`), every place drawn in `coach-nav.html` (`app-icon` gone from the sidebar; Today a ring with an accent arc until R9.2b), the current row white on a 12 % accent ground and the 3 × 22 px mark measured beside it when a navigation ends (`markOffset`, again on a size change; it slides over 300 ms and jumps under reduced motion; none where no row is current, none while the rows are not laid out); the launch frame stands on the dock's ground; print leaves the dock out and forced colours keep its edge. The Menu dialog shares the drawn rows on its own ground. First download 475.60 to 476.23 kB (`main` 44.93 to 45.23 kB, styles 28.09 to 28.41 kB: the frame's rules and the two tokens); the shell's own file 30.75 to 36.64 kB with the drawings. Vitest 6,023 of 6,023 (11 new in `coach-nav.spec.ts`); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright 606 of 606 (`coach-shell.e2e.ts` with 23 new checks: the dock at 1024, 1280 and 1440 px with axe, dark, the drawings, the mark after each navigation, beside a section, sliding with motion, right to left and 200 % text, forced colours, print, six brands in light and dark; coach-today, account-certificates, settings, theme, workspace-brand, home, me and existing-routes in chromium and far-zone; `e2e/built/coach-shell-file.e2e.ts` with the frame 12 px in and the dock arriving on it); the baselines coach-shell-1440-ltr/rtl and coach-nav-390-ltr/rtl redrawn and looked at, no other moved; a live pass on a demo of its own (`tbgym_r91b`, dropped) through nginx's rules as Karim and Lea: Today, Clients, a client page, Check-ins, Messages and Settings at 1024, 1280 and 1440 px in light and dark, the slide with motion and the 390 px Menu, 453 of 453, stills in `artifacts/r9/R9.1b/live/` |
| R9.1c | **The dock folds** (coach; §5 C0, "Folding"). The fold button on the dock's edge, the 72 px rail (drawings, Today's ring, chips as dots, headings as rules, the avatar), the tags on hover and on keyboard focus, `[`, the choice kept on this device, folded by default below 1280 px wide, and the page's column following | Vitest (the default by width; the kept choice; storage that throws; `[` ignored in a field, with a modifier key, under a dialog and while the palette is open; the button's name and `aria-expanded`); mocked Playwright (fold and open by the button and by `[`; the dock's width and the page's column each way; a tag with its count on hover and on focus; a reload keeps the choice; 1279 and 1280 px with nothing kept; reduced motion moves at once; right to left; axe in both states); baselines folded and open, looked at; R9.1b's live pass again, folded, stills in `artifacts/r9/R9.1c/`; the first download, both numbers named | Done · 2026-11-25 · 735a0fd: the fold is `CoachDockFold` (`shell/coach-dock-fold.ts`, in the first download: `tb-gym.coach-dock`, read and written in try/catch, nothing kept = folded below 1280 px and following the window), which App also puts on its host as `data-dock-fold`, so the launch frame stands at the width the dock arrives at. The 28 px night disc on the dock's inline-end edge in a 44 px target ("Fold the sidebar" / "Open the sidebar", `aria-expanded`, `aria-keyshortcuts="["`; a two-tone focus ring, white on the night and the page's focus colour on the page), its chevron turning, mirrored in right to left; `[` from anywhere but a field, with no modifier, not held, not under a dialog or the palette, and only where the dock shows. The 72 px rail: drawings, the tile and the 36 px avatar centred on it, the words faded but still read, headings as 20 px rules, Messages' count a 10 px dot on its drawing (chip and dot both drawn, so folding replays no W8 tick), the scrollbar hidden; the width moves over 320 ms on the curve with the page's column (an `auto` track) beside it, the words fading over 180 ms, all at once under reduced motion. A folded row's name, and its count, in a night tag 16 px past it on hover and on keyboard focus (`position: fixed`, so the scrolling edge cuts nothing; the pointer can cross onto it; Escape dismisses it; it follows its row when the rail scrolls). Focused, the skip link stands below the top bar beside the rail. First download 476.23 to 477.51 kB (`main` 45.23 to 46.52 kB); the shell's own file 36.64 to 46.42 kB; `app.scss` compiles to 7.28 of its 8 kB (6.67 before). Vitest 6,056 of 6,056 (33 new: `coach-dock-fold.spec.ts`, the fold in `coach-shell.spec.ts`, the rail and its tags in `coach-nav.spec.ts`, the frame's attribute in `app.spec.ts`); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright 642 of 642 (`coach-shell.e2e.ts` with 16 new checks: 1279 and 1280 px with nothing kept, the button and a reload, a kept choice over the width, the move with motion, `[` and its refusals, the rail's geometry with axe both ways, the tag on hover and focus, the mark folded, right to left, 200 % text, the skip link, forced colours and print, the button's ring and chevron measured in light and dark; coach-today, account-certificates, settings, theme, workspace-brand, home, me and existing-routes in chromium and far-zone; `e2e/built/coach-shell-file.e2e.ts` with the frame folded and open four ways); the baselines coach-shell-1440-ltr/rtl redrawn and coach-dock-folded-1440-ltr/rtl and coach-dock-open-1440-ltr new, looked at, no other moved. R9.1b's live pass again, folded, on a demo of its own (`tbgym_r91c`, dropped) through nginx's rules as Karim and Lea: Today, Clients, a client page, Check-ins, Messages and Settings at 1024, 1280 and 1440 px in light and dark, folded by `[` and by the button, the tags, Messages' dot, a reload, the move with motion and the 390 px Menu, 704 of 705, the one miss a read of the tag before the frame drew it, passed when read after (`escape-check.cjs`); stills in `artifacts/r9/R9.1c/live/` |
| R9.2a | **The coach's day in one place** (coach; §5 C0, "The coach's day in one place"; built like R7.2a; nothing changes on screen). `CoachDayStore` in `core/` keeps, per space and session, what Coach Today counts: the clients who need the coach, the queue's first row (whose and what) and the check-ins waiting for review. Coach Today hands it what it drew; off Today the store reads `GET /api/coach-today` itself once something asks (nothing asks yet), maps it with Today's own functions, moved to `core/` where the store needs them (the feature file exports them again, so no other import changes), and reads again by Today's quiet rules and after a navigation that ends more than 30 s after its last read | Vitest: `coach-today.spec.ts` passes with at most its imports changed; a store spec (the hand-over in the frame drawn; the day kept while Today reads again; not known when Today could not read; off Today one read for two askers, and a failure remembered until someone asks again; the 30 s navigation rule; the quiet rules; a space switch and a sign-out clearing it in the same turn; a late reply dropped; storage untouched); the first download unchanged, both numbers named; one line in ARCHITECTURE.md's coach shell paragraph | Done · 2026-11-25 · de1bee8: `CoachDayStore` and the part of Today's mapping it needs live in `core/coach-day/` (`coach-day.models.ts`: `coachDayOf`, `needsCountOf`, `checkInsToReviewOf`, `attentionTag`, `isWithheld`, `fullName`, `daysBetween` and W6's beats, each exported again by `coach-today.models.ts` or `arrival-moment.ts`, so no other import changed); Today's model carries the answer's `day`, and Today hands it over in an effect (a failed read with a view still drawn keeps that view; with none, "not known"). The day: the workspace's date, the needs count, the queue's first row (kind, the client's names, the tag's word, its count, whether withheld) and Check-ins' count, which leaves out the owner's withheld check-ins, since Check-ins lists only the reader's own (CHK-014). Off Today `visit(false)` reads when nothing is known or the last read is more than 30 s old; then on Today's W6 beat while the tab is shown (4 s, a minute after fifteen quiet minutes, 15 s after a failed quiet read, which keeps the day), and when shown again more than a minute after the last read or back from the back-forward cache; a failure with nothing kept waits for the next ask. Nothing asks yet, so no request is added. First download 477.51 kB before and after (`main` 46.52 kB). Vitest 6,080 of 6,080 (24 new: the store spec 14, `coach-day.models.spec.ts` 5, five hand-over checks in `coach-today.spec.ts`, its other tests unchanged); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright `coach-today.e2e.ts` and `coach-shell.e2e.ts` in chromium and far-zone 177 of 178, the one miss R9.1c's `[` check reading the width before the frame drew it (6 of 6 alone; follow-up), no baseline moved; no live pass, since nothing on screen changes and no request is added (as R7.2a) |
| R9.2b | **The coach's plate and the live marks** (coach; §5 C0: "The coach's plate", "Live marks"). Today's row becomes the plate at the top of the dock, open and folded, with its words, the tick at zero and its moves when the count reaches zero while watched; Check-ins gets its count (a chip open, a dot folded); the plate asks the store | Vitest (each look: a number, one client, zero, not known, failed; the names; the tick's moment, once; reduced motion); mocked Playwright (the plate's geometry open and folded at 1024, 1280 and 1440 px; the current mark beside the plate on Today; Check-ins' chip and dot; the plate's ink and the tick measured on six brands in light and dark; 200 % text; right to left; axe); the baselines it changes redrawn and looked at; a live pass on a demo of its own: the plate's number matches Coach Today's list, and after a check-in is reviewed on its page the plate and Check-ins drop within 30 s, stills in `artifacts/r9/R9.2b/`; the first download, both numbers named | Done · 2026-11-25 · ce591cf: Today is the coach's plate at the top of the places (`shell/coach-plate`, a picture with inputs): a lime disc, 60 px open and 44 px folded, holding Coach Today's count, with "4 clients need you" and "Next: Maya’s check-in" beside it in Today's words for each kind; at zero the tick on night, "All clear" and "Nobody is waiting on you"; bare, with no number, while the day is not known or its read failed. It is named "Today: 4 clients need you" or "Today: all clear", its second line describing it; the current mark stands beside it on Today and This month; folded, its tag shows Today and its first line; the tick draws and turns once when a count it drew reaches zero, none under reduced motion or `tb-motion-off = R9.2`. Check-ins counts the check-ins waiting for the reader's review: the chip open, a 10 px dot folded, the number in words, in its tag too, W8's tick on a change. The shell tells `CoachDayStore` whether Today is the page when each navigation ends and after a space or session change. The words wrap, at the rows' 14 px and 12 px (the frame's 15 and 12.5 px do not fit beside the disc), at the open dock's width while it folds; crossing the fold button from a row to its tag now keeps the tag. First download 477.51 kB before and after (`main` 46.52 kB); the shell's own file 46.42 to 58.87 kB. Vitest 6,111 of 6,111 (31 new: `coach-plate.spec.ts` 18, `coach-nav.spec.ts` 9, `coach-shell.spec.ts` 4); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright `coach-shell.e2e.ts` 86 of 86 with 14 new checks (the plate open and folded at 1024, 1280 and 1440 px with axe, its number against Today's list, all clear, off Today its own read and the bare plate on a failed one, Check-ins' chip, dot and tag, the owner's withheld check-in left out, the tick with motion and still under reduced motion, right to left, 200 % text, forced colours, the plate's ink and tick on six brands in light and dark, two baselines); the whole chromium and built suites 1,256 passed and 8 failed, `e2e/private`'s known 5, this row's own 2 fixed and passed again, and the builder's drag check, which fails on the committed tree too (follow-up); far-zone for the shell's specs 348 of 348; coach-shell-1440-ltr/rtl, coach-nav-390-ltr/rtl, coach-dock-folded-1440-ltr/rtl and coach-dock-open-1440-ltr redrawn, coach-plate-open/folded-1440-ltr new, all looked at. A live pass on a demo of its own (`tbgym_r92b`, dropped) through nginx's rules as Karim and Lea at 1024, 1280 and 1440 px in light and dark, open and folded, and at 390 px: the plate's number matched Today's list and Check-ins its page every time; Lea's Check-ins fell from 2 to 1 3.3 s after Mark reviewed; Karim's from 1 to 0 in 3.3 s, and once that client's messages were opened his plate fell from 9 to 8 off Today in 3.6 s; 197 of 197, stills in `artifacts/r9/R9.2b/live/` |
| R9.3a | **The coach's phone dock** (coach; §5 C0: "The phone", "More"). Below 1024 px the Menu button and its dialog go, and the coach's night dock stands at the foot of every coach page: Clients, Check-ins, the plate, Messages and More. More grows the dock into the sheet with the places' tiles (Training, Nutrition, Products, Team, Settings, Notifications); it folds back by More, the page behind, the handle, Escape and Back, and is a modal sheet (focus in, the page inert, focus back to More). The phone's top bar keeps the coaching space, notifications and account until R9.3b | Vitest (the dock's places by role; the sheet opening and folding each way; focus moving in, staying and coming back; Back folding it without leaving the page); mocked Playwright at 320, 360 and 390 px and with the phone on its side (the dock's geometry as `client-dock.e2e.ts` checks the client's: the margins, the plate rising, taps passing through the margin, the published height leaving room at the page's foot; the sheet growing and folding; focus and inertness; 200 % text; dark; right to left; forced colours; axe); every spec that used Menu or Close moved to the dock; baselines redrawn and looked at; a live pass at 390 px on a demo of its own, stills in `artifacts/r9/R9.3a/`; the first download, both numbers named | Done · 2026-11-25 · 619f43e: below 1024 px the Menu button and its dialog are gone, and the coach's night dock (`shell/coach-dock`, a file of its own App draws after `<main>`, with `coach-dock-plate` and `coach-drawing`) stands at the foot of every coach page, shaped like the client's: Clients and Check-ins, the plate (the client plate's size and rule: round and rising 31 px from a 358 px screen in a window taller than 32rem, flat at 320 px, with larger text and on its side; NEED YOU over the number and TODAY under it where both fit, the tick on the night at zero, bare while not known, the sidebar plate's moves), Messages and More, each drawn, the accent bar under the current one, dots on Check-ins and Messages with the number in words. More grows the dock upward into a sheet (380 ms, at once under reduced motion) with the handle and the tiles: Training, Nutrition, Products, Team (the owner's), Settings (the owner's or a coach's own) and Notifications with its count; its dots turn into a chevron. It folds by More, the page behind, the handle, Escape and Back: one history entry of the same address, replaced by a tile or a place followed from it and dropped when it folds another way, the page kept where it was scrolled; a modal sheet (`role="dialog"`), focus moved to its first tile and staying in the dock, App making the skip link, the shell and `<main>` inert, focus back on More. The dock publishes its height on `--tb-client-tabs-block-size`, so the chat composer, the wide chat to 1024 px, the builder's adding bar, the check-in form's foot, the recipe editor's bar and the top bar's two menus stay above it; the client's frame stands in for it while it arrives and says "The menu couldn’t be loaded." with Reload when lost; its file is fetched early beside the shell's. First download 477.51 to 478.99 kB (`main` 46.52 to 47.97 kB; `app.scss` 7.28 to 7.38 of its 8 kB); the shell's own file 58.87 kB before, now 27.13 kB with the places and plate it shares with the dock 28.88 kB, and the dock's 36.38 kB. Vitest 6,142 of 6,142 (`coach-dock.spec.ts` 21, `coach-dock-plate.spec.ts` 10, 3 in `app.spec.ts`; the shell's dialog tests gone); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright: `coach-dock.e2e.ts` 25 of 25 (320, 360 and 390 px both directions, on its side, the margin, the page's foot, the counts, More each way with focus, inertness, scroll and Back, motion, a coach's tiles, 200 % text, dark, contrast light and dark, forced colours, axe, a laptop's width, three baselines new), `e2e/built/coach-dock-file.e2e.ts` 4 new (held, fetched early, lost light and dark); `coach-shell.e2e.ts` and `theme.e2e.ts` moved off Menu, coach-nav-390-ltr/rtl removed; the whole chromium and built suites 1,267 passed and 23 failed: `e2e/private`'s known 5, the builder's known drag check, and 17 of this row's (a `.row` class the check-in review's locator also matched, renamed `.places`; axe's target-size on controls under the dock, now looked at again where a person reaches them as the client's scans do; a full-page picture under an open sheet), all passing again; far-zone for the dock, shell, theme and Coach Today specs 137 of 137. A live pass on a demo of its own (`tbgym_r93a`, dropped) through nginx's rules as Karim and Lea at 390 px in light and dark: the dock's geometry, the plate's number against Today's list, every place and tile, More folded every way with focus, inertness, scroll and Back, a conversation's composer above the plate, on its side, and a laptop drawing the sidebar instead, 128 of 128, stills in `artifacts/r9/R9.3a/live/` |
| R9.3b | **More holds the coaching space and the account; the phone's top bar goes** (coach; §5 C0, "More"). The sheet gains the coaching space (switch, for a person in more than one) and the account (password and security, dark mode, the TB Gym website, What changed, the platform admin's pages, sign out), and More its dot for unread notifications; below 1024 px the top bar goes, with its published size; a laptop keeps it | Vitest (each item and who sees it; the switch; sign out asking as it does now; the dot); mocked Playwright (every former top-bar action reachable from More at 320 and 390 px; nothing hidden under the dock; the page's top without the bar; the skip link; axe); the baselines that showed the phone's top bar redrawn and looked at; a live pass at 390 px as Karim, Lea and a platform admin on a demo of its own, stills in `artifacts/r9/R9.3b/`; the first download, both numbers named | Done · 2026-11-25 · 29ed04f: below 1024 px the top bar and its frames are gone and More's sheet holds what they held: under the tiles, ruled off, the coaching space (its mark, its name and "Switch coaching space", opening the person's spaces with their role there and the open one ticked, for a person in more than one; named in a plain row for one alone) and the account (initials, name and "Account, dark mode, sign out", opening the email, Password and security, Dark mode, TB Gym website, What changed, the platform admin's Platform billing, Legal documents, Coaches and House, and Sign out), one list open at a time and brought into the sheet's view (`coach-dock-account.scss`). A switch and Sign out go to App's one path and one sequence, an open editor asked first, the sheet staying open behind the question; the links replace the sheet's history entry as the tiles do; More carries a dot while notifications are unread, the number in its name, giving way while the sheet is open; a navigation from the sheet that goes nowhere or is refused gives focus back to More. The phone's page starts 24 px from the window's top (plus the safe area), the focused skip link 8 px from it; a laptop keeps its top bar. First download 478.99 to 478.74 kB (`main` 47.97 to 47.73 kB; `app.scss` 7.38 to 7.05 of its 8 kB); the dock's file 36.38 to 48.09 kB, the shell's 27.13 to 26.72 kB. Vitest 6,155 of 6,155 (13 new: `coach-dock.spec.ts` 12, `app.spec.ts` 1); lint, format, `npm run build` and npm audit (high) clean; mocked Playwright: `coach-dock.e2e.ts` 37 of 37 (12 new: every former top-bar action reached from More at 320 and 390 px and at 390 px with 200 % text, none under the dock; the list brought into view with the page kept; one space; Dark mode and Password and security; Sign out; the switch; More's dot both ways; the page's top without the bar; the skip link; axe with each list open; the rows' contrast; baselines coach-dock-390-ltr and coach-dock-more-390-ltr/rtl redrawn and coach-dock-account-390-ltr/rtl new, all looked at); `coach-shell.e2e.ts`, `settings.e2e.ts`, `home.e2e.ts` and the built shell and dock files moved off the phone's top bar; the whole chromium and built suites 1,286 passed and 17 failed: `e2e/private`'s known 5, the builder's known drag check, and 11 of this row's (axe's target-size on small links next to the dock now that pages start 65 px higher, and the hidden bar publishing 0px), fixed and passed again (every spec using `e2e/axe-target-size.ts` and the shell's 844 of 845, the known drag check the one; built 35 of 35); far-zone for the dock, shell, theme, settings and Coach Today specs 199 of 199. A live pass on a demo of its own (`tbgym_r93b`, dropped) through nginx's rules as Karim, Lea and Nadim (the house's owner, made a platform admin) at 390 px in light and dark and at 1440 px: no top bar, the page's top and the skip link, More's dot against the inbox's count, the space and account rows, every row reached above the plate, Dark mode, Password and security and Back, What changed and again on its own page, the website and Back to Today, the admin's four pages, Sign out, and the laptop's top bar and account menu, 152 of 152, stills in `artifacts/r9/R9.3b/live/` |
| R9.g | 🚦 **The owner looks at the coach's dock on a laptop and on a phone** (the list is the Follow-ups item "The owner's laptop and phone, at R9.g") | The owner says go, or names what to change; a change becomes a row before it is built | Done · 2026-11-25 · the owner's go ("done, I like it"); nothing to change |
| R6.2c | **Homepage hero video and the shoot swap**: the owner makes the loop in Jitter (MP4 and WebM, with a poster frame) and commissions the shoot (`docs/design/homepage-shoot-brief.md`); then a chat puts the photographs in the hero, the week stages and the audience split, and the loop in the hero, loaded late, with the poster for reduced motion, measured on a phone against the still before it stays | §2, plus Lighthouse on a phone with and without the loop | Optional · for later (owner, 2026-10-12): waits for the owner's video and photographs |

**Design approval:** the owner approved the prototype direction on 2026-09-28. The partner saw
and approved the saved artifact design, as the owner confirmed on 2026-09-29. R1.4 is the review
of the implemented R1.3 screens before production rollout.

**The coachless plan (2026-12-02).** The owner opened phase A of the coachless plan, built by the plan runner
from section 0 of `docs/TRAINEE-FIX-PLAN-2026-11.md` (rows T18 to CX45b2), not from this table. Its rows
change screens this plan owns: the client's dock gains Programs for a trainee and paints its ground (CX09,
CX16b), My plan reads Membership to TB Gym's own trainees, Max included (CX02b), `/train` is pre-rendered and the homepage
gains its door to it (CX06a, CX06b), the player and the sign-in steps change their words, and staff screens change too: Clients, a trainee's page and This month (T15), Needs you and the coach's plate (CX02b), Billing and the admin's list (T18), First weeks (CX23b) and every date field (CX45b2). Each row updates
the §5 paragraphs it changes, as its spec says. Phase B (rows CX10a to CXB.g, opened 2026-12-04) changes Today and
the plate, the shelf, `/train`, Me, Food, Progress, Training, the player, Get help, and the staff's House page and
lists, the same way. Phase C (rows CX20a1 to CXC.g, opened 2026-12-10) adds a program's page and the start sheet,
and changes the shelf, Today's card and its one offer, Training's hero, the player, the finish and a past workout's
page, the first run's reveal, the exercise picker, and the house's staff screens for Programs and Plans you sell, the
same way. Phase G (rows CX47a to CXG.g, opened 2026-12-12) adds a lift's page under Progress and the first finish's
calendar ask and install moment, and changes the player (sets waiting for a signal, holds and cardio), the exercise
library and its picker, the exercise's page, Progress's lifts, Today's bar, the first run's reveal, the past workout's
page, the kit's dialog and sheet titles, and the house's staff screens for a trainee's program and the exercise
editor, the same way; as built it also changes Today (the line for sets waiting, no install banner in TB Gym's own
space), every install card's iPhone steps, the sign-out question and the sign-in page after an ended session, the
sheet for an exercise of one's own, Training's hero, the share card's top row, the staff's lift history and Plans you
sell's price options (a coach's screen).

### Follow-ups

*(Sessions add items here instead of building them.)*

- **The client's dock and plate: calls made for the owner (R7; Claude, 2026-11-24).** The owner approved
  the frame and asked for the bar only. These are the calls made for him (§5 M0 has the reasons). Most
  are where the frame was silent; (3) and (4) go another way than the frame he pressed or the words he was
  given in chat. (2), (3), (4), (8) and (9) were put to him with pictures on 2026-11-24; until he answers,
  each is built as written here, and his answer is written after it. All of them are his to turn over at
  the gate R7.2g. (0) Six sessions, not the two he was told, and one optional: the app's first download is
  1.2 kB under the size at which its build fails, so the bar is first moved out of it (R7.1a), and the day
  is put in one place before the plate reads it (R7.2a); neither changes what he sees. He sees the dock
  after the second session, the coach's place after the third, the plate after the fifth (then the gate,
  on his phone) and its motion after the sixth. (1) The card loses its filled button where the plate does
  the same job, and the workout's name becomes the card's link. (2) Away from Today the plate always reads
  TODAY and leads to Today, a workout begun included, since Today alone holds the way to Notifications and
  Me: in lime when a session is due or a workout is begun, in the quiet tone when nothing is planned, and
  a finished day shows the tick alone (the other way: CONTINUE opening the workout from any page saves one
  tap for someone who stepped out of the player, but leaves the dock no way to Today while a workout stays
  open; a session left unfinished stays open until its program ends, and from Training the player's ×
  leads back to Training). (3) START opens the workout and the player's own Start workout starts it, as
  "Open workout" did: two taps where the frame showed one (the other way, one tap that starts it, means a
  session started by a slip cannot be taken back). (4) A trainee of the house who trains on their own
  never sees START or TODAY in lime: nothing is planned for them, so their plate is the quiet outline
  every day until they start a workout from the card's Start a workout, then CONTINUE if they leave it
  open, then the tick (the other way, an estimate of half a session to a row of its own: on Today the
  plate reads START and presses the card's own start, a write with its busy state and its refusals on the
  card, the card's filled button goes, and away from Today the plate reads TODAY in lime). Changed by the
  owner's Q4 (a) of 2026-12-02 (the trainee fix plan's CX14b): a trainee of TB Gym's own space reads START on
  a day their starter places a session, and on a day a starter session of theirs is still here; a tap on
  Today opens the session's page (`/training/house-sessions/{id}`) and never starts it ("Start Day A" inside
  it does, after CX15's check); away from Today the plate reads TODAY in lime. A program's session still
  here leaves the rest day's look, since the player holds no missed session until Training's "Do it now"
  starts it. The quiet plate beside the start card stays for a trainee with nothing planned. The rest of Q4 (a)
  (the trainee fix plan's CX14c): on a trainee's day with nothing due (the starter's rest day, a program's rest day
  with no session still here, between programs) the plate's rim names the weekday of their next session when it
  falls one to six days ahead ("THU"; further off, the quiet plate), and on the day their week is done the finished
  plate's ring is drawn full, closing from the top after the player. (5) The unread
  number becomes a dot. (6) The frame's small second rim line is not built. (7) The player keeps the
  whole screen, so the plate is not on it; the rest clock the frame put on the plate waits for his go as
  R7.3, and the lift's name on the rim is not built. (8) The chat's composer and the check-in's actions
  sit above the plate's top, about 30 px higher than today (the other way: the plate drawn flat on those
  two pages). (9) A laptop shows a phone-wide dock (the other way: one as long as today's bar, at most
  45rem). (10) A 320 px phone, and a phone set to larger text, show the plate flat, and the card's big
  button is gone there too, so Start is one place in the dock (the other way: where the plate is flat the
  card keeps its filled button; about two hours more in R7.2c, an estimate). (11) Where the client has no
  coach to write to, the Messages place is a speech bubble drawn for the dock in the weight of the other
  four; it was not on the frame, which draws the coach there (the other way: today's outline bubble).
  (12) The five drawings are fixed pictures: the lit week in Training's, the filled part of Nutrition's
  plate and the dot on Progress's line do not follow her day, though the sketch page said each icon is a
  small picture of her own day (the other way: a row of its own, with a read for each). (13) The finished
  plate's disc is the dark night tone, not the frame's forest green, so a coach's own colours keep their
  contrast. (14) The plate stands on every client page beside that page's own main button; Today's card
  alone gives its button up, and Training keeps Start workout and Continue workout (the other way:
  Training's hero loses them too).
- **The owner's phone, at R7.2g and after R7.2c.** No build chat can see these. Run
  `.\scripts\demo-day.ps1`, scan its QR code and sign in as Maya. At the gate R7.2g, in Safari and as the
  installed app: the gap under the dock over the home indicator; the dock while Safari's own bar hides and
  returns; a page scrolled by a finger that starts on the dock or on its ground (since the trainee fix plan's
  CX09 no row shows through the margin; a tap there reaches nothing); Messages with the keyboard up (the
  composer on the keyboard, the dock not over the field, and how much of the thread is left: the composer now
  stands about 111 px above the window's foot plus the safe area; it was 73 px); the phone on its side; the three words on the rim; a tap on the plate's top
  edge, above the dock. From R8.1a and R8.1b, a YouTube video, a Short (upright from R8.1b) and a Vimeo video in the workout player's "Watch
  demo" and on a pool exercise: each plays after the press (an iPhone may ask for a second tap), full
  screen works, and the sound stops on leaving. After R7.2c: the workout growing out of the card (iOS 18 or later; a plain cut
  before); a finished workout: nothing before the tick draws, one turn, the shadow still under it; a press
  and hold: the plate dips in place. After R7.3: a rest left on another page (the buzz on Android, none
  on an iPhone; the tone; a phone that locks hears nothing, as now).
- **Run `video-titles` again where links already exist (from R8.1b).** A link added before R8.1b has no shape,
  so a Short added then still plays wide until the command asks YouTube once more. Once R8.1b runs on the test
  copy on Render, run `bash /app/start.sh video-titles` there (GO-LIVE.md, "a test copy on Render", step 4); a new server
  runs it in its Deploy step 7 anyway. It prints how many links it filled, and a second run changes nothing.
- **The owner's laptop and phone, at R9.g.** No build chat can judge these. On the laptop, at 1280 px and
  wider and at 1024 px: the dock floating, folding by its button and by `[`, the tags on the folded rail, the
  bar sliding between places, and the plate's number against Today's list before and after reviewing a
  check-in. On the phone (`.\scripts\demo-day.ps1`, signed in as Karim): the dock and the plate, More
  folding back every way (More, the page behind, the handle, the phone's Back), Messages with the keyboard
  up, and every former top-bar action reached from More.
- **Pictures that still show the old bar (from R7.2c).** The homepage's and the README's phone pictures
  (`src/web/public/images/home/client-*`) show the white bar and the Open workout button: retake them with
  `scripts/home-pictures.ps1` (Apple's bezel, the sample cast, a morning). Settings > Brand's phone
  preview draws no dock: it should show the dock and the plate in the colours being chosen. The saved
  prototype keeps its bar; it is the September record.
- **A second browser engine (from R7).** Every check of the dock runs in Chromium. A `webkit` project in
  `playwright.config.ts` for the client shell's specs, without pixels (`ignoreSnapshots: true`, as
  far-zone), after `npx playwright install webkit`, would catch a missing API or a drawing the engines
  disagree on. It is the engine's Windows port, not Safari: it never shows the home indicator, the
  keyboard or Safari's bars. It would not show whether Safari keeps the dock's two lists as lists while
  they are `display: contents`; that needs VoiceOver on an iPhone at 320 px or with the phone on its side.
- **Smaller things seen while planning R7.** The rest card's ring is `--tb-accent` on `--tb-brand-strong`,
  2.8:1 at worst for a coach's own colours: draw it in `--tb-accent-bright`. The coach's place can open a
  former coach's read-only thread when the new coach has not written yet; opening the live thread needs
  its id. A finished workout of one's own is not in the day's two reads, so after a cold start off Today
  the plate stays quiet until Today is opened: a lighter read for the dock would be a backend row.
- **Left by R7.3 (the plate during a rest).** A phone that locks during a rest still hears nothing at its
  end: the page's timers sleep, and a push from a service worker is ruled out by §4. A rest is this
  device's: a workout finished on another phone leaves this phone's rest counting on the plate until it
  ends. There is no setting to turn the end's beeps off.
- **The coach's launch frame (from R9.1a).** `.frame-sidebar` and `.frame-topbar` in `app.scss` are now the
  shell's stand-in and failed frame too, not only the launch screen's. R9.1b gave the sidebar's frame the
  dock's ground (12 px in, radius 24, night, the dock's shadow in light and hairline in dark, through the
  mode tokens `--tb-coach-dock-shadow` and `--tb-coach-dock-edge`), so the dock arrives where its frame
  stands, as R7.1b did for the client's. When R9.3b takes the top bar away below 1024 px, the failed
  frame's line and Reload need a place there (the dock's ground, as the client's failed frame has), and the
  top bar's frame goes with the bar. R9.3b drew neither frame on a phone instead: see "Left by R9.3b".
- **Left by R9.1b (the coach's laptop dock).** Settings › Brand's preview (`features/workspace/brand-preview`)
  still draws a small coach sidebar in the space's brand colour; since R9.1b the dock is night in every space,
  so the preview should draw the night dock, its tile and accent in the colours being chosen (beside the
  client's dock the R7 item "Pictures that still show the old bar" asks for). The phone's Menu dialog shares
  the places' component, so until R9.3a replaces it, it shows the drawings, the faint current ground and the
  mark on its brand ground. The places' scrolling region keeps critique B2b's stable scrollbar gutter, so on
  Windows a row's ground ends about 18 px from the dock's inline-end edge and 8 px from its start (the frame
  draws 8 and 8); R9.1c's fold button sits on that edge.
- **Left by R9.1c (the dock folds).** The rail hides the places' scrollbar and gutter, so its rows stay centred;
  on a short window it still scrolls by wheel and by focus. The open dock's words keep their open width while it
  folds (the brand's name clipped by its row, the headings one line now, open too, with an ellipsis), so nothing
  rewraps mid-move; a space name long enough to wrap keeps its two lines' height in the rail, the tile centred
  on it. Focused, the skip link stands below the top bar beside the rail, over the page's first line as on a
  phone, since over the rail's brand it would reach the top bar's controls. Messages' count is drawn as both
  the chip and the dot and the stylesheet shows one, so folding replays no W8 tick; R9.2b's Check-ins count
  can do the same. Two stylesheets near their budget: `app.scss` compiles to 7.28 kB of the 8 kB at which a
  component's styles fail the build (6.67 before; the frame's folded width and the skip link's place), and
  `coach-shell.scss` to 5.68 kB, past the 5 kB warning; R9.2b's plate and R9.3's phone dock should put their
  rules in files of their own.
- **Left by R9.2a (the coach's day in one place).** `CoachDayStore` reads nothing until something calls
  `visit(todayIsThePage)`: R9.2b's plate calls it when each navigation ends, as the client's dock does, and
  again after a space switch, since the switch forgets the asking with the day. Check-ins' count
  (`checkInsToReview`) leaves out the queue's check-ins of a client the reader does not coach (the owner on
  a team member's client, N9d1a), since Check-ins lists only the reader's own (CHK-014); the plate's number
  counts every client in the queue, as Today's greeting does. The queue's first row (`next`) carries its kind,
  the client's names, the tag's word and whether it is withheld, so R9.2b phrases "Next: Maya’s check-in"
  per kind. Off Today the store reads on Today's beat (W6: 4 s, a minute after fifteen quiet minutes, 15 s
  after a failed read) while the tab is shown, as Today does while it is the page; it does not hear a
  message land (W6's bump), which the plan's rules leave out. R9.2b's tick "when the count reaches zero while
  the coach watches" needs to tell a count it watched fall from one it found at zero: the store has no
  counter of answers yet (the client's has `answers`, from R7.2c). R9.1c's mocked check "[ folds and opens
  the dock, but not typed in a field nor while the palette is open" (`coach-shell.e2e.ts`) reads the dock's
  width straight after the key press: it failed once in R9.2a's run (232 for 72) while the dev server was
  busy, and passed 6 of 6 alone; it should wait with `expect.poll`, as the check before it does (done in R9.2b).
- **Left by R9.2b (the coach's plate and the live marks).** The plate (`shell/coach-plate`) stands at the top
  of the places' scrolling region, so the current mark slides between it and the rows; on a short window it
  scrolls with them (measured on the demo: nothing scrolls down to 600 px tall). Its two lines wrap: beside the
  60 px disc about 120 px are left, and the frame's 15 and 12.5 px words do not fit there ("7 clients need you"
  runs 126 px, "Nobody is waiting on you" 140), so they are set at the rows' 14 px and the 12 px of small print,
  at the open dock's width less 10 px for the thin scrollbar's gutter Windows keeps (they never rewrap while the
  dock folds; folded they leave the plate's flow, so the rail's plate is the disc's 56 px). A two-digit count
  with a long next line takes four lines and the open plate grows past 72 px. The tick turns when a count the
  plate drew reaches zero; a zero found after the bare plate (a cold start, a space switch) is drawn still.
  Every coach page off Today now reads `GET /api/coach-today` on W6's beat while shown, the heaviest overview
  read: a lighter read for the dock would be a backend row, as for the client's. The phone's Menu dialog
  shows the plate on its brand ground until R9.3a. R9.1c's fold button stands level with a row at some window
  heights (Messages at 800 px once the plate is there), between that row and its tag: crossing it now keeps
  the tag (`coach-nav.ts`). The mocked specs' `mockSession` answers `GET /api/coach-today` for staff with an
  empty day. Seen in R9.2b's whole mocked run and not looked into: `program-builder.e2e.ts` "the builder takes
  drags, keeps them as the coach’s draft, and publishes it" fails on the committed tree before R9.2b too
  (5dc847f, 2 of 2 in an export of it): the library's Goblet squat lands below Romanian deadlift, not above it.
  Fixed on 24 December 2026 by DR1 (`docs/BUILDERS-AND-EZ-PLAN-2026-12.md`): the drag was wrong, not the test.
- **Left by R9.3a (the coach's phone dock).** The dock is a third file of its own (`shell/coach-dock`, with
  `coach-dock-plate` and `coach-drawing`), drawn by App after `<main>` and fetched early beside the shell's; its
  stand-in and failed frame are the client's (`.frame-tabs` with `.frame-coach-dock`), since the plate is the
  client plate's size and follows its rule (round from a 358 px screen in a window taller than 32rem at
  ordinary text; flat at 320 px, with larger text and with the phone on its side). So on a phone a lost shell
  file and a lost dock file each say "The menu couldn’t be loaded." in their own place until R9.3b takes the
  top bar away. NEED YOU and TODAY are drawn on the rim only when both fit (A to Z and spaces, measured with
  the client plate's advances); otherwise the number stands alone and the link's name says the rest. The
  dock publishes its height on `--tb-client-tabs-block-size`, the property the chat composer and the page's
  scroll padding already read (the name says client; both docks share it), and the coach pages that pin
  something to the window's foot now leave it room: the wide chat between 60rem and 1024 px, the builder's
  adding bar, the check-in form's foot, the recipe editor's bar, and the top bar's two menus, which end above
  it and scroll. More's sheet adds one history entry of the same address so Back folds it: a tile or a place
  followed from it replaces that entry, a refused or same-page one drops it, and a redirect or a failed
  navigation leaves it (Back then steps once over the same page). The router answers that step back as a
  press of the page already open and scrolls to the top, so the dock puts the page back where it was in the
  same frame. While the sheet is open the window's scroll padding for the dock is let go: otherwise keyboard
  focus on a pinned place scrolls the page behind it. Folded, it still does: Tab from a page's last control onto
  Clients scrolls Today about 430 px at 390 px, since the browser reads a pinned place inside that padding as
  hidden (styles.scss' CLIENT-7 rule; the client's dock shares the rule and was not checked; not changed). The sheet is `role="dialog"` without `aria-modal`, since the
  dock's own row and More stay live; the page behind is inert by `inert`. More's dot, the coaching space and
  the account wait for R9.3b, as the phone's top bar does. Seen in the whole mocked run: at 390 px axe's
  target-size calls a page's control lying under the dock too small, so the coach pages' scans (check-in forms,
  a client's Training, meal plans, the platform admin, the program builder, Settings) now look again where a
  person reaches it, through `e2e/axe-target-size.ts`, as the client's scans do; and with a sheet holding the
  page still, Chromium's full-page capture takes the window under the 32rem rule and back within one frame,
  which the dock's height observer reports as a ResizeObserver loop, so client-training.e2e.ts' Build next block
  picture at 390 px is the window's now.
- **Left by R9.3b (More holds the coaching space and the account).** Calls made where the frame was silent: the
  frame's two rows under the tiles each open their list in place under the row, one at a time, and opening one
  scrolls the sheet (never the page behind) to show it with its row still in sight; a person in one coaching
  space has the space named in a plain row, not a button; Sign out asks nothing more than the top bar's did (an
  open editor first), the sheet staying open behind the question so "Stay" leaves the person in it; the
  account's email stands under its row as the top bar's menu showed it; More's dot gives way while the sheet is
  open (the Notifications tile carries the count) and does not pop as Messages' and Check-ins' do, since the
  notification count has no first-answer signal to tell a rise from a first read. A navigation started from the
  sheet that goes nowhere (the page already open) or that a page refuses ("Stay") now gives focus back to More,
  as the top bar's menu gives it to its button; R9.3a left it on the folded sheet's link. Below 1024 px the top
  bar, its launch frame and its failed frame are not drawn, so nothing is published for its height there (the
  chat's thread header and Settings' sticky parts stick at the top); the page's top is 24 px plus the safe area,
  as the client's page, and the focused skip link shows 8 px from the window's top over the page's first line.
  A lost shell file on a phone says nothing: the phone's menu is the dock's file, which says so in its own place
  when it is lost, and the dock still holds every place and the account; but the shell is what asks the coach's
  day when a navigation ends (R9.2b), so in that case the phone's plate stays bare until a reload (the dock could
  ask too; not done). The top bar's menu panel still subtracts the dock's published height (R9.3a), which is
  zero wherever the bar now shows. Settings › Brand's preview still draws the old sidebar (R9.1b's item). Seen in
  the whole mocked run: with no bar a page's first rows reach the dock at 390 px, and axe's target-size called a
  small link beside it too small (a space's name on the platform admin's overview, a client's name on Coach Today,
  a menu button on Products and Exercises, a legal version's link); `e2e/axe-target-size.ts` now looks again when
  only the spacing check names the dock, with the target in the middle of the window rather than flush with the
  dock, and the Coach Today, products, exercises and legal scans use it.
- **Sheets whose buttons end their content (from critique B2a).** These keep their buttons in the
  body, where they scroll with it; none covers a line: the share card and before-and-after sheets,
  saved replies, a food's details, a workout opened from a client's program (`program-session`),
  Edit workout in the program builder and in Edit weeks (`program-session-editor`), the builder's
  Duplicate with progression (`program-week-progression`), the meal plan builder's Edit meal
  (`meal-plan-meal-editor`), and the Close of a weigh-in's or a measurement's See changes and of an
  exercise's history (`WeighInChanges`, `MeasurementChanges`, `ExerciseHistory`). Each moves to
  `appModalFooter` when it is next changed. A program's maxes are a page panel, not a sheet, and
  their update sheet already has its footer.

- **Demo data gaps (from R0.1).** The demo has no progress photos
  or coach/exercise media (the real M1 uses coach initials until a profile photo source exists; use
  licensed images, never AI-made people), and no former client. Add each when its screen is built.
- **Planned workout duration (from R2.1).** Training sessions do not store one, so the Today hero
  shows exercise and set counts. Add a real planned duration to the training contract before showing
  an estimate; do not infer minutes from set count. Still open after audit A9 (2026-10-20), which built
  the hero's "Week 4 of 6" kicker and left the duration for the owner: it means a new field coaches fill
  in for every session (recommended: an optional "Planned time" in the builder, copied to the client's
  program and shown as a chip only when set).
- **Demo freshness.** Dates are relative to the day the command runs, so the data ages. Rebuild it
  before every screenshot review or demo. Since 2026-10-04 (owner's decision for R3.6) the demo has its
  own database, `tbgym_demo` in the Docker PostgreSQL, because the development database `tbgym` holds
  the owner's own accounts: never drop `tbgym`. Set `$env:POSTGRES_DB = 'tbgym_demo'` in the terminal
  before `.\scripts\demo-workspace.ps1` and `.\scripts\run-api.ps1`; to rebuild, first run
  `docker compose exec postgres dropdb -U tbgym --force --if-exists tbgym_demo`. A build chat never does this: it
  builds its demo in a database of its own.
- **The production web build failed at HEAD from R6.3 to R6.2d (seen 2026-10-12).** `npm run build`
  stopped on `src/app/features/training/program-week.scss` at 8.77 kB against the 8 kB `anyComponentStyle`
  error budget. Closed in R6.2f: the sessions' rules moved to `program-week-session.scss`, which the
  builder and Edit weeks both list; nothing on screen changed and the budget stays.
- **Homepage pictures and the sample cast (R6.2d, 2026-10-12).** `demo-workspace --cast sample` builds the
  same demo as "Oakline Strength" with a last initial on every person (the product requires a last
  name), for the public pictures only; "Atlas Performance" is a Florida training centre and a US
  trademark, "Oakline Strength" matched no business when searched on 2026-10-12. The pipeline
  (`scripts/home-pictures.ps1`, `src/web/scripts/home-pictures.mjs`) needs Apple's iPhone 17 bezel
  for the phone pictures, from its Design Resources (a disk image; 7-Zip opens it; kept out of git;
  since N10c a run of coach windows alone needs none), and `sharp` outside the repository. Known
  limits: the share-card shot only exists right after the finish summary, so it
  needs a demo whose hero client has not trained yet; the coach's greeting follows the capture
  time (a night run says "Good evening", capture in the Beirut morning for the hero); the 390 px
  rows scale the coach crops, so R6.2f should crop narrower regions for phones; the composite
  pictures for the mockups are AVIF only in `docs/design/r62d/`, the masters stay in `artifacts/`.
  R6.2f (2026-10-13) built the page from the R6.2d captures themselves (one consistent run; the
  masters in `artifacts/home-pictures/r62f/`), with narrow crops for phones and 1x variants of every
  window. Still open: the hero's coach window says "Good evening", and the share card is not
  pictured anywhere on the page (its shot needs a fresh demo); a morning capture of the sample demo
  would refresh both, through `scripts/home-pictures.ps1` and the picture names in
  `home-pictures.ts`. N10c took Sunday's `maxes-dark` again from a demo built on 7 Nov; its master
  is in `artifacts/home-pictures/n10c/`.
- **Homepage decisions taken in R6.2f (Claude for the owner, 2026-10-13).** Every feature row's quiet
  link is an invitation to register ("Build your first program →"), because the product has no
  per-feature pages and the registration page is where each of them starts; the gym story's button
  is "Start your gym's coaching space" (to registration) until R6.2g's form exists, while the hero's
  and finale's "Talk to us about your gym" links go to the audience section as the row says; the
  product facts name only what ships (installs from the browser, invitation-only clients, share cards
  made on the phone, light or dark, the coach's brand), and the newest changelog date; the shoot's
  photographs and the hero loop have no stand-in on the public page (R6.2h adds the private
  placeholders, R6.2c the real ones). The changelog lives at `src/web/src/content/changelog.md`:
  a `## YYYY-MM-DD` heading per release, one `- ` line per change in coaches' words; the build
  reads it, so a release is a commit of that file.
- **Talk to us and analytics, decisions taken in R6.2g (Claude for the owner, 2026-10-13; ADR 0037).**
  The form is four fields and the line about the gym is optional (a name, a gym and one way to reach
  them are enough to answer; a required essay loses leads). One field takes an email address or a
  WhatsApp number, because asking which is one question too many; a number is kept as its digits.
  The bot filters are a honeypot, a server-signed stamp with a three-second minimum (fetched when the
  form scrolls into view, so a person who reads the page has long met it; refused inside the minimum
  with a code the page waits out once) and two per-address allowances: nginx six a minute with a
  burst of four on the one path the edge sends through it, the API five an hour behind it. The
  request is stored first and the owner's email rides the action-mail sweep as its fourth queue,
  to `TB_GYM_CONTACT_EMAIL` or the support inbox while that is empty; without any recipient the
  requests wait as pending. Analytics is Plausible's current site script (`pa-….js`, named per site,
  no `data-domain`), proxied under `/stats/` with its queue stub written from the bundle so the CSP
  keeps `script-src 'self'`. Still the owner's: the WhatsApp number (`TB_GYM_WHATSAPP_NUMBER`), the
  Plausible account and script name (`TB_GYM_ANALYTICS_SCRIPT`), and the privacy wording, none of
  which the code holds. Not built: a list of the requests for the platform admin (the owner reads
  the email; the rows stay in `website."ContactRequests"`). Traps: an integration test that posts
  the form more than five times from one host trips the API's own allowance (the limiter counts real
  time, not the test clock); nginx now needs Docker's resolver (`127.0.0.11`) for the analytics
  proxy, so the image is for compose only, as it always was. The form is written on signals and
  native inputs: a first version on `@angular/forms` made the homepage preload a 52.8 kB forms chunk
  and cost three Lighthouse points. Phone Lighthouse on the final build, three idle runs: performance
  91, 89, 89 (R6.2f measured 91-94; LCP 3.5-3.6 s against 3.1-3.4 s, the home chunk 14.3 kB gzipped
  against 11.4 kB), accessibility 100, best practices 96 (the signed-out 401, as before), SEO 100.
- **Private pre-launch build, decisions taken in R6.2h (Claude for the owner, 2026-10-13).** Where
  the stand-ins go: `hero.jpg` behind the whole hero under a scrim, with the client's phone in front
  and the coach's window not drawn (Direction 2's hero is the photograph plus one device, and a
  660-px window over a photograph was two subjects); `train.jpg` behind Monday evening and `talk.jpg`
  behind Sunday's "You both see it" (the coach and the client looking at the phone together is that
  stage's sentence, not the check-in's, which the client answers alone), with the phone lifted out
  and the coach's window fading away, because the window covered the person; `team.jpg` above the
  Team screen in the gyms story, as the R6.2d mockup drew it; Monday and Thursday keep their screens
  alone. On a phone a stage's photograph is a 3:2 band above the phone, whole. The build knows which
  files exist because `private-preview.mjs` writes the module the configuration swaps in (a tracked
  module cannot import a git-ignored file, and a runtime check would leave broken requests in the
  pre-rendered page); `ng build --configuration production,placeholders` alone fails until that
  module exists, which keeps the script the one way in. The private server answers the page's three
  API calls as for a signed-out visitor so a showing without an API opens cleanly, and `-Api` proxies
  a running one so Talk to us can send; the password is HTTP Basic over plain HTTP on the local
  network, enough for a meeting, not for the internet (a hosted private address waits for the
  production stack and its TLS). The committed screenshots (`docs/design/r62h-*.png`) are of the
  build with `-NoPictures`, every stand-in grey, because the pictures never enter the repository;
  the ones with the owner's stand-ins are in `artifacts/homepage-references/ours-r62h/`. Cost on the
  public page: the placeholder piece rides in the home chunk (about 0.8 kB compressed) because a
  `@defer` would keep the stand-ins out of the pre-render.
- **Homepage repairs, R6.2i (2026-10-13).** The rectangle the owner saw around each phone was the
  screen's own: Apple's frame rounds its corners more than the screen's rectangle reaches, so its
  square corners showed past the frame. `compose` now keeps the screen inside the frame's outline;
  recomposed from `%TEMP%\tb-r62d\shots`, each phone loses about 1,290 pixels at each corner and
  nothing else (the unchanged script reproduces the shipped files byte for byte). The phone-first
  rows' wide crops could not fit beside the phone at any width, since the wrap stops at 1440; the
  owner chose the narrow crop over a wider one fading out at the edge, so `week-done`, `review` and
  `clients` are gone. The narrow crop is 1:1 from 1366 px and 76-99 % at 1280. Left for the gyms
  story's redesign: the Team window (640 px) is wider than its card, which cuts it (closed in
  R6.2j: the gym half is 54 % of the band, so the Team screen is whole at 1:1 from about 1440 px
  and shrinks to its half below that, as the rows' windows do).
- **Homepage decisions taken in R6.2j (Claude for the owner, 2026-10-13, from his picks).** The
  band, the form and the finale are one dark ending (the page goes from about 12 % dark to about
  27 %, inside the 21–35 % of the pages he liked), each part opened by a hairline. The form no
  longer uses the kit's field: the kit draws a label above a boxed control, and a line with a
  resting label could only be drawn by reaching into it with `::ng-deep`, which this codebase does
  not use; so each field wires its own `<label for>`, note, `aria-invalid` and `aria-describedby`
  the way the kit's does, and a field's note holds its help until its reasons are due. The hover
  spotlight dims the other half's words to 75 % (still AA on the night) and its screen to 55 %;
  keyboard focus does the same. Send's check holds for 0.9 s and is skipped for a reader who asked
  for less motion; the thanks keeps the form's height on a wide screen only (on a phone the page
  closes up and focus brings the thanks into view). The header's third tone, `night`, is a frosted
  dark fill over everything from the band down, because the page's words scroll under it there;
  over the hero it stays clear. Left as they were: the band's screens on a phone are the wide
  crops drawn at the column's width (no narrow crops of the builder or the Team page yet; closed in
  R6.2l).
- **Homepage motion, decisions taken in R6.2k (Claude for the owner, 2026-10-13).** Everything
  below the week rides in its own chunk, `home-motion-below.ts`, imported with GSAP, so a phone
  downloads none of it; it finds its parts in the page by their classes (`findBelow`) rather than
  through new component methods, which kept the homepage's own chunk within 0.4 kB of R6.2j (phone
  Lighthouse measured back to back: R6.2j 92, 92, 92; R6.2k 91, 92, 92, LCP 3.3 s both). A part is
  hidden ahead of its entrance only while it is still below its line, so a reload part-way down
  never blinks; fades use opacity, never visibility, so a link not yet arrived is still reached by
  the keyboard; every entrance clears its inline styles when done, so the band's hover and the
  rows' fit are the stylesheet's again. The phone's drift moves its picture, not the phone, so it
  never fights the entrance. The light and the pill follow only a fine pointer that can hover. The
  header's line is not motion-gated: it marks the section for everyone on a wide screen and only
  its slide is dropped for reduced motion; it reads the page's position from the same scroll
  handler as the header's tone, with the reading line 40 % down the screen. The finale's light now
  fades in from the finale's top edge, so it never draws a seam against Talk to us.
- **The week's Sunday stage prints its caption over the coach's screen (seen 2026-10-13, from
  R6.2f).** In the pinned panel at 1440-1536 px, "Shown with sample data" sits on the maxes
  window's "Review the new weights" button, so the two texts overlap. Not touched in R6.2k (the
  week is outside it); closed in R6.2l (the caption's own strip at the panel's foot).
- **The hero's morning retake (still open, 2026-10-13).** The hero's coach screen says "Good
  evening" because R6.2d captured it at night. The app picks the greeting from the clock in the
  workspace's time zone (morning before noon), and faking the browser's clock would break the
  "Sent 2 hours ago" times on the same screen, so it needs a real morning: before noon Beirut, on a
  day the sample demo has a session (Maya trains Monday, Tuesday, Thursday and Saturday), build
  `demo-workspace --cast sample` into a throwaway database, run the API and the web, and run
  `scripts/home-pictures.ps1 -Only coach-today,client-today` so the hero's two screens show the
  same day; then check the hero's hidden description (it names the day's session, Lower A today)
  and render the link-preview image again (it is the hero). Fix first: the coach's Today says
  "1 were due by today" (`coach-today.ts`, `sessionsContext` has no singular), which the hero's
  picture shows.
- **Progress photo demo assets (R2.3).** The protected photo timeline and comparison work with
  granted thumbnails; the Atlas demo still needs two consented, licensed photos of the same pose
  before that section can be photographed with real demo data.
- **Demo billing.** The demo workspace is backdated past its trial. If the Worker runs against the
  demo database it will invoice Atlas, and the workspace turns read-only after the grace days unless
  the platform admin records the payment.
- **Backend words (from R0.2).** Text written by the API still uses system words: notification
  titles and bodies ("Open your workspace…", `NotificationTemplates.cs`), stored history reasons
  ("Assigned from a published program template."), emails and problem messages such as the
  training-coverage refusal. They need a backend words pass with its own tests.
- **Reading live messages (from R2.5a).** Built in audit batch A5 (NCM-4, 2026-10-20, the owner's
  approval of the batch): a message that arrives in the open thread of a shown tab while the reader is
  at its newest message is read at once; one in a hidden tab or below where they are reading waits
  until they reach it, and the badge, the row and the thread's status agree (MSG-009). Delivery and
  its acknowledgement still never write the read cursor (ADR 0020).
- **Coach chat extras (R3.5b, R3.5c).** R3.5b built search, the filters and the client beside the
  thread; R3.5c saved replies. The owner said "continue" without choosing between each coach's own
  replies and replies shared with the team, so R3.5c built Claude's recommendation: each coach's own
  (MSG-023). Sharing a reply with the team would be a later, separate choice. C5's "reply with saved
  templates" can use the same ones. They stay plain text the coach edits before sending: MSG-004
  allows no template that fills itself in, so "{first name}" is not offered.
  Removing your own message stays immediate, as it always was, now behind the message's options; an
  undo would need care because removal is one way (MSG-008).
- **Searching message text (from R3.5b).** The inbox search reads names only (MSG-022); searching
  what was said is deferred by the roadmap (Phase 6B) and would need its own index and access rules.
- **The client beside the chat is read when a thread opens (from R3.5b).** A workout the client
  finishes while the coach has the thread open shows the next time it is opened, like the plan.
- **Translations.** The repository holds no extracted word list (the last one, from Phase 5, was
  removed on 2026-12-23). Run `npm run i18n:extract` before any translation work.
- **Check-in photos (from R2.4c).** The check-in's photo step saves ordinary progress photos dated
  today; nothing links them to the check-in record, because ADR 0016 defers check-in file uploads.
  Since R4.3 the review shows the client's progress photos by the day they were taken, up to the day
  the check-in was sent. Attaching photos to a check-in, or letting a coach turn the photo step off
  per form, needs an owner decision and backend work.
- **Client "today" (from R2.4c).** The check-ins page shows plain due dates ("Due Sun 4 Oct"), not
  "Due today" or "Overdue", because only the training API returns the workspace's date to a client.
  A small own-workspace date read would allow relative wording without trusting the phone's clock.
- **Client dark mode (seen in R2.4c), closed in R5.4b.** Today, Nutrition, Progress and Check-in use
  brand tokens but none was marked `REDESIGNED`, so all stayed light in dark mode. R2.5c marked Me,
  R4.4d Nutrition and R5.3c Progress, and R5.4b marked Today, Training, Check-ins and the player after
  one dark pass on the Atlas demo. The pass found one defect: a chosen check-in answer
  (a number, an option, a hovered photo tile) was drawn in the brand colour, which all but vanishes on
  a dark card; it now uses the accent ink. Screenshots: `docs/design/r54b-*.png`.
- **Scale answers in other languages (from R2.4c).** "8 out of 10" formats the number with plain
  digits, as the coach's comparison view already did. Use locale number formatting with the
  translation work.
- **E2E writes into docs (seen in R2.4c; closed in audit A15a, WEB-17: the pictures are written only behind `TB_GYM_DOCS_PICTURES`).** `nutrition-day.e2e.ts` and `workout-progress.e2e.ts`
  save their screenshots into `docs/design/`, so every full e2e run rewrites committed images. Point
  them at `test-results/` as `checkin.e2e.ts` does.
- **Prototype fidelity pass (owner, 2026-10-01).** The owner felt the built screens have the
  prototype's feel but not its look, and will test the app and list changes per screen. Claude
  recommended doing that after R2.5c, before the coach side. Gaps found against the prototype:
  - **Motion.** GSAP ran only in the dev lab's hero page (removed on 2026-12-23). The client screens have no motion: no
    card opening into the player, set tick, PR burst, rest ring or count-ups (§3 signature moments).
  - **Rest timer.** It works (starts after a ticked set, keeps time while the phone is locked,
    +15 s, Skip, screen kept awake), but at zero it just disappears; the prototype buzzes and says
    "Rest is over". Closed in R5.4a.
  - **Workout player.** The kg/lb choice is a browser `<select>` (forbidden by §2), the client tabs
    show inside the player, and the prototype's set table with a "previous" column and the pill
    tools (Watch demo, Note, Swap) are not there. R5.4a closed the select and the tabs; the set table
    and the pill tools remain.
  - **Type and accent.** Today, Check-in and other pages use small italic serif titles; the
    prototype uses bold sans headings, lime for done days, ticked sets and the active tab, and a
    coach pill with a face. R2.5b's Training page follows the prototype, so it can serve as the
    comparison. The titles were settled in audit A14a (§3).
- **Doing a missed session later (from R2.5b).** The API lets a client start a past session while
  its block is active, but no screen offers it: the Training page marks it missed. Offering it is an
  owner decision (TRN-020). Built in audit A9 (2026-10-20, the owner's decision of 2026-10-19): "Do it
  now" on a missed session of the program running now; it then reads "Done late" for the client and the
  coach (TRN-020 v2).
- **A finished workout from an earlier day (from R2.5b).** History rows show sets, volume, time and
  records but open nothing; the player opens only today's and unfinished workouts.
- **Weight unit in the workout player (from R2.5c).** Me's saved unit reaches weigh-ins and
  Progress but not the player: TRN-016 says a set with no prescribed unit asks rather than assumes,
  so a client who chose lb on Me is still asked there. Pre-selecting the saved unit in the draft (the
  client could still change it) would fix that. It changes TRN-016, so it needs an owner decision;
  Claude recommends yes.
- **The coach's brand and the installed app (from R2.5c).** The manifest, icon and launch colours
  are TB Gym's own and static, so a coach's brand (R3.5a) does not colour the home-screen icon or the
  phone's launch screen. Per-coach manifests would need the server to render them; not planned.
- **Old screens behind Me (from R2.5c).** My profile (the intake form, which the coach's client page
  reuses), Password and security and Notification settings are still the old screens. Rebuild each
  with its unsaved-changes guard (§9): the intake form with R3.3, notifications with R5.1 and
  security with R5.2. Notifications was rebuilt in R5.1c, Password and security in R5.2a and My profile
  (with the intake form and its leave guard) in R5.3b.
- **The brand hero (from R2.5c).** Training and Me each carry their own copy of the hero's gradient,
  glow and dots. Move it into one shared style when a third screen needs it.
- **Coach Today extras (from R3.1).** The prototype's "+3 this month", "↑ 6% vs this point last
  week" and "$240 at stake" are not returned: the deltas need agreed definitions, and plan prices in
  different currencies cannot be added up. The feed has no nutrition line ("logged every meal" needs
  a definition of a complete day) and no client messages (their text stays in the chat). Weigh-ins
  are not feed lines either: on the Atlas demo, daily weigh-ins filled 14 of the 20, so they only
  count as last activity. A weekly line ("82.4 kg, down 0.6 kg") would need the honest-trend rules of
  ADR 0013. The "Live"
  dot needs a push channel; until then the screen reloads.
- **The Owner's Today in a gym (from R3.1).** The Owner's queue covers every coach's clients
  (CLI-013), each item naming its coach. An owner with several coaches may want "Mine / Everyone";
  R3.2 can filter on the coach id without backend work. The same holds for the Clients list
  (R3.3a), where a coach chip could sit beside the others.
- **Coach Today, not built in R3.2.**
  - The sidebar has no Today count. It would need the queue read on every page.
  - No GSAP count-ups or chart draw-in yet, only a CSS bar growth. This belongs with the
    prototype fidelity pass.
  - Queue actions open the place to act; nothing is resolved in place. "Missed sessions" opens
    the client's training rather than a message, because Today does not know whether messaging
    is in that client's plan.
  - The coach's brand logo in the sidebar came with R3.5a.
- **Missed-session rule (from R3.1).** The owner asked Claude to choose: TRN-021 counts misses since
  the client's last workout, 14 days back. Revisit after the founding coaches use it (R3.6).
- **Initial bundle budget.** The initial bundle is 539.2 kB against the 520 kB warning (530.1 kB
  before R2.4c, which added only three icon glyphs; R2.5a's shell changes added about 1 kB, R2.5b
  0.2 kB, its mapping kept in the lazy Training chunk, R2.5c 3.9 kB: the install service, four
  icon glyphs and the saved-unit code, R3.2 0.3 kB, Coach Today itself being lazy, and R3.3a 0.2 kB,
  the search glyph in the shared icon set, which brought it to 536.2 kB). R3.3b put the client page's
  two reads in `ApiClient` and measured 536.1 kB. R3.4a kept its read in a feature-local
  `ClientProgramApi` and measured 534.7 kB; its stylesheet, `client-program.scss`, is 7.2 kB against
  the 5 kB component-style warning (8 kB is an error), like the Today, Messages and Progress ones.
  R3.5a measured 537.9 kB: `WorkspaceBrandStore` and the sidebar's space name and logo (+3.1 kB). The
  colour derivation it needs (`brand-theme.ts`, `color.ts`, about 2.5 kB) is a lazy chunk the store
  fetches at start-up, so the first frame still wears the coach's colours. R3.5b measured 538.3 kB
  (+0.4 kB, the list's filter and search parameters in `ApiClient`); `messages.scss` is 7.5 kB, the
  client column's own styles living in its component. R3.5c measured 538.3 kB, and the Angular 22.2.1
  upgrade (2026-10-04, which cleared the router and `piscina` audit advisories) 539.2 kB: +0.9 kB of
  framework code. R4.1 measured 541.3 kB (+2.1 kB): two icon glyphs, the drag preview rule, and CDK
  helpers that drag and drop shares with the overlay code already loaded at start-up (about 1.6 kB
  in the shared chunk). The builder, drag and drop included, is a lazy chunk; its week stylesheet,
  `program-week.scss`, is 6.8 kB against the 5 kB warning. R4.2a measured 541.7 kB (+0.4 kB):
  `UnsavedWork`, which the workspace switch and sign-out ask before acting; the drafts, autosave and
  the confirmation dialog stay in the builder's lazy chunk. R4.2b keeps the initial bundle at
  541.7 kB; inline editing and preview stay lazy, with `program-week.scss` now 7.3 kB. R4.3 keeps it
  at 541.7 kB too: the check-in list and review are lazy (the review's chunk is about 39 kB, saved
  replies included), and both stylesheets stay under the 5 kB warning. P1 and P2 were not measured; the
  build at their commit reads 542.13 kB, and P3a keeps it there (the sheet and its models stay in the
  lazy client-program chunk, and its inline styles are under the 5 kB warning). P3b keeps it at 542.13 kB:
  Edit weeks is its own lazy chunk (about 62 kB with the builder's grid pieces it reuses), and its own
  stylesheet is under the 5 kB warning. P4a measured 542.33 kB (+0.2 kB, the `play` glyph in the shared
  icon set); `ExerciseDemo` loads with the lazy pages that use it. R4.4a keeps it at 542.33 kB: the meal-plan
  builder is its own lazy chunk (about 82 kB), and its two stylesheets warn as the program builder's do
  (`meal-plan-builder.scss` 5.6 kB, `meal-plan-days.scss` 7.4 kB; the error is at 8 kB). R4.4b measures
  542.23 kB: the recipe pages are lazy chunks (the editor about 50 kB), the old library page shrank, and
  `recipe-editor.scss` warns at 6.3 kB. R4.4c measures 540.42 kB: Foods is a lazy chunk (about 47 kB
  with its two sheets), and the older library page and the food calls `ApiClient` carried are gone.
  R5.2a measures 542.60 kB: every Settings page and `SettingsFrame` load lazily with their routes, and only
  the route guards, the sidebar's Settings addresses and a menu word changed at start-up; `billing.scss`
  warns at 5.85 kB (the error is at 8 kB). R5.3c measures 546.02 kB (R5.3b's build reads 542.92 kB): the
  build's stats show all of the +3.1 kB is Angular's own runtime moving into the start-up chunks, and the
  app's code in them is unchanged to within 13 bytes (the API client grew 42, for the date range on two
  reads). The Entries page, its three sheet files and their models are lazy chunks. R5.3d measures 544.91 kB (−1.1 kB):
  the nutrition calls and models the old client page used left `ApiClient`, and the new Nutrition page and the
  Strength history card load with their routes. R5.3e measures 546.95 kB (+2.04 kB): the kit's button in the app shell's plain top bar; the check-in pages, the
  coach's workout page and the Training states are lazy chunks, and `today-training.scss` is 8.00 kB against the 8 kB
  error line (it shrank when the older global classes it borrowed were removed).
  R5.3f measures 541.89 kB (−5.06 kB): the older globals are gone; the heading-focus fallback and the
  standalone empty heading are the only new start-up behavior. The 520 kB target remains a follow-up.
  R6.1a measures 544.39 kB, +0.06 kB on 0580f99's 544.33 kB. The share cards load with Training and the
  player; only the API client's new read and the kit's `mode` option are in the start-up files.
  R6.1b measures 544.48 kB (+0.09 kB): the API client's one new write; the before-and-after sheet and its
  painter load with the Progress pages. `progress-dashboard.scss` is 5.36 kB against its 5 kB warning.
  Audit A13a measures 501.48 kB (from 579.21) and makes 520 kB a build error (510 kB warns): the SignalR
  client loads when a member connects, `ApiClient` hands feature reads back unmapped so their models load
  with their pages, and the shell's role label left the label table (ARCHITECTURE section 8).
- **"Need you" and "Needs attention" count differently (seen in R3.3a).** On the Atlas demo, Today
  says "10 clients need you" and Clients "8 need attention": a plan ending soon puts a client in
  Today's queue but gives them the Ending soon status, not Needs attention (CLI-018). Both are
  right, but a coach may read them as a mismatch. Rewording Today's line ("8 need attention, 2 plans
  ending") or linking Today's tiles to `/clients?show=attention` and `?show=ending` would join them
  up; R3.2's files, so not changed here.
- **A very large client list (from R3.3a).** Clients draws every row; fine for founding coaches (10
  to 80 clients). A gym with several hundred would want CDK virtual scroll or paging on the
  server. The search text is not kept in the address, so typing never navigates.
- **Entry and correction tools (from R3.3b), closed in R5.3c.** Recording a weigh-in, measurement or
  photo, and correcting or re-dating one, are sheets with the unsaved-changes guard (§9); the client's
  own `/progress` page and a coach's "Entries and corrections" are one screen.
- **Client Progress in dark (from R3.3b).** The weight, bar and photo-compare pieces now draw with
  `--tb-accent-ink` and `--tb-chart-band`, and the dashboard's own colours are tokens, so the
  client's Progress can be marked `REDESIGNED` after one dark screenshot pass (done in R5.3c; see "Client dark
  mode"). Its "Personal records" list shows all 12 at once; the coach's does too, and both could
  show five with "Show all".
- **An unsaved coach note (from R3.3b).** A refresh or closed tab asks first, but moving to another
  section discards a note being edited. R4.2a built the kit's leave confirmation for C4 (`UiConfirm`
  in a Dialog, the `confirmBeforeLeaving` route guard and `UnsavedWork` for a workspace switch or
  sign-out); the coach note, C7 (§9) and the Brand page (R3.5a), which also only asks before a refresh
  or a closed tab, can use it. The intake form uses it since R5.3b.
- **Numbers in right-to-left (from R3.3b).** With English text in an RTL layout "60 kg × 5" and
  "2 of 5" reorder their pieces, as they already do on Today and Clients. Settle it with the
  translation work (locale number formatting, isolating each figure).
- **Older training tools (from R3.4a), closed in R5.3d2.** Training max history, the form to record one and an
  exercise's history are the Strength history card at the foot of Training: sheets and a chart with the
  unsaved-changes guard (§9).
- **Sheets on a wide screen (from R3.4a).** Since F3 of the review fix plan (2026-12-21) a sheet opens in
  the middle of a window from 48 rem wide, as a dialog does, 40 rem wide, and from the bottom under it.
  A side drawer from about 960 px would suit the long ones, Assign program and Build next block (later).
- **Closing a program with a missed session (from R3.4a; decided and built 2026-10-03).** The owner
  left both R3.4a questions to Claude. Once a block's last day has passed the coach may close it as
  finished (TRN-013): Manage program's **Close program** says the missed sessions stay on record, and
  the client can no longer start them late (the API used to allow it). Before the last day it is still
  Cancel or Reschedule. Other coaching apps simply end a program on its date with the misses kept. An
  automatic close on the last day is possible later; it would need a scheduled job.
- **Training before a booked plan begins (from R3.4a; decided and built 2026-10-03).** The coach's
  program, workout and records reads open before a booked plan begins (TRN-023): a new client, or the
  gap before a renewal, since the coach may already assign and change programs on those dates. The
  program's header says "Maya sees it from Mon 12 Oct, when the plan starts". The client's own reads
  still follow today, but for a program the coach shows early (critique B18, TRN-023): "The client sees
  it" on Assign program and on a program not begun, and the client's Training shows a Next program, or
  that program in place of "Training is not available", once a paid plan covers its dates.
- **Engine sentences (from R3.4a).** The sheets rewrite the refusals the server is known to send
  (overlap, coverage, a stale version, a started program) into coach words in `programWriteError`, and
  show a generic line for anything else that still names the engine. The backend words pass above is
  the real fix.
- **Correcting a payment (from R3.4b, needs an owner decision).** Receipts are append-only (SUB-007), so
  a coach who records the wrong amount or method has no way to correct it on screen; reversals and
  corrections are reserved as new linked operations but not designed. Until then a wrong receipt stays,
  and an overpayment is refused.
- **Older dialogs inside Service & access (from R3.4b).** Reassign coach and End coaching keep their
  native `<dialog>` forms, now inside the new page's rows; move them to the kit Dialog with the rest.
- **The brand outside the app (from R3.5a).** Sign-in, accepting an invitation, emails and notifications
  are still TB Gym's: a person signs in before any workspace is known. Branding the invitation page and
  emails would need the workspace on those requests; not planned.
- **A logo on its tile (from R3.5a).** Every logo sits on a white tile, so a dark logo on a clear
  background stays visible on the dark sidebar; a white logo on a clear background would vanish. A
  per-logo backing choice could come later if a founding coach has one.
- **Logo uploads never saved (from R3.5a).** A logo previewed but never saved stays in storage, counted
  in the allowance, until the next brand save tombstones it. A sweep for unsaved logos older than a day
  would reclaim them sooner.
- **Header extras (from R3.3b).** The header shows initials until there is a profile photo source,
  and the owner sees "Coached by …" only for a team member's client. A "Last active" line beside the
  plan is possible: the new overview read already returns it.
- **Program builder, left for later (from R4.1).**
  - Approved swaps offer the exercise's alternatives from the library plus any approved before. The
    old screen's multi-select could approve any exercise; an "approve another" picker would bring
    that back.
  - "Add to saved sessions" copies the session from a saved version, so since R4.2a it waits for
    Publish ("Publish the program first").
  - With five or more training days beside the library, a week scrolls sideways; closing the
    library to its rail (R6.3) gives the grid the page, and the weeks not being worked on fold.
  - Edit weeks has the rail, the one-line rows and the rest strips (R6.3) but not the folding weeks,
    nor the library's + and Add here (critique B5b named the two builders only).
  - On a phone, a session moves to another week only through a wide screen (there is no "Move to
    week" in its menu).
  - The Atlas demo has no exercise pictures, so its library shows initials (see "Demo data gaps").
  - `ui/menu.ts` (`UiMenu`) is the kit's menu now. The client page's `ClientActions` could move to
    it.
- **Program drafts, left for later (from R4.2a).**
  - Programs' summary line ("4 programs, 4 ready to assign") counts saved programs only, not the
    coach's new drafts listed above them.
  - A card keeps the program's published name while the coach's draft renames it; the draft's name
    shows once it is published.
  - Drafts of a coach who left a workspace stay with their ended membership, unseen. A sweep could
    remove them, and new-program drafts untouched for months, if storage ever matters.
  - The leave confirmation (`UiConfirm`, `confirmBeforeLeaving`, `UnsavedWork`) is ready for the other
    editors that still lose work on navigation: the coach note, Brand and C7 (the intake since R5.3b).
- **Check-in review, left for later (from R4.3).**
  - Done in audit A14b: assigning moved from the Client check-ins page (`/checkins/clients`, now gone)
    to a sheet on the client's Check-ins (C5).
  - After Mark reviewed the coach goes back by hand. A "next check-in to review" step, from Today's
    queue, would make a Monday of reviews faster.
  - The reply in the chat carries no link back to the check-in it answers.
  - An owner's reply goes into the owner's own chat with the client, as the header's Message does:
    a conversation belongs to one coach and one client.
  - Comparing more than two check-ins, or one question over time, stays deferred (roadmap 6A), and
    would need a decision about what a series of answers may imply (CHK-012).
- **Progress photo compare order (seen in R4.3; fixed in R6.1b, 2026-10-12).** On Progress the slider's
  "before" side showed the newest photo and "after" the oldest: the dashboard sends its previews oldest
  first and `progress-dashboard.ts` took them the other way round. Fixed in R6.1b, whose Share a before and
  after sits under that slider: the older photo is now the before, as the new sheet has it.
- **Progression when duplicating a week (decided 2026-10-05).** The owner approved it: steps P1 to P4
  above and ADR 0036. The first built is the builder's "Duplicate with progression" (P1). Left for
  later from P1: the weeks a coach adds are plain numbers, so weights from a max are worked out when
  a program is assigned (P2 shows them, with their explanation); the RTS chart stops at RPE 6.5, so an
  RPE 6 set needs a typed weight or the Epley curve, and covering RPE 5 to 6 would need a new chart
  version and the owner's decision.
- **Training maxes (from P2, built 2026-10-06; screenshots `docs/design/p2-*.png`).** The panel sits
  beside the program's header from 64 rem of page width and under it on a phone; the sheet that
  updates the maxes shows every changed weight first (ADR 0036). Left for later: (1) choosing the load
  formula again at assignment (decision 2 of ADR 0036 asks for it; today the formula is chosen in the
  builder, then the program is assigned); (2) on a wide page the header is shorter than the panel, so
  there is a gap under it, which a later step could fill (for example with the next sessions); (3) the
  per-client sequence "Meso 1" of TRN-002 was never built, so programs are told apart by name and date.
- **Build next block (from P3a, built 2026-10-06; screenshots `docs/design/p3a-*.png`).** The sheet takes
  the builder's four steps (TRN-027); each step says how many of the chosen weeks' sets it would move,
  the preview marks the sets that moved against the week each copy builds on, and one line names the
  formula the weights follow. Left for later: (1) choosing the formula again for the new block (each set
  keeps the one it has, as decision 1 of ADR 0036 says the coach picks it per program in the builder);
  (2) the new weeks are shared as their source week is, as before, so a coach who wants them private
  unshares them on the timeline; (3) a client is not told when a shared week changes, here or in the
  session swap: decided 2026-10-07, it came with R5.1c's training notices (ADR 0036, NOT-035); (4) the old RPE-only wording
  moved warm-up sets too, the builder's rule does not (TRN-025), so warm-ups now stay as they are;
  (5) a program only grows inside the plan it was assigned under (TRN-011), so on the Atlas demo, where
  every program ends with its plan, the sheet says "run past the end of the plan" for all but Sara
  Mansour (two spare weeks). It now says what to do next: fewer copies, or renew the plan and assign the
  next program; (6) the builder's "Duplicate with progression" panel gives its step fields `inputmode`
  "numeric" or "decimal", and a phone's numeric keypads have no minus key, so a negative step is hard to
  type there; this sheet leaves `inputmode` off its step fields for that reason (not changed in the builder).
- **Edit weeks (from P3b, built 2026-10-07; screenshots `docs/design/p3b-*.png`).** Manage program's **Edit
  weeks** opens `/clients/:clientId/training/:mesocycleId/edit`: the builder's grid with real dates, the
  sessions that started, finished or passed drawn locked with their state, days already gone closed, and the
  weeks holding them kept in place (TRN-028). Review changes shows the server's preview (what is new,
  changed, moved or removed, every new weight, a new end date, and what stops it, such as running past the
  plan); Apply changes carries out exactly that. The owner left "draft or one sitting" to Claude: one
  sitting (ADR 0036), with the leave confirmation, the workspace-switch question and the browser's warning
  before a reload. Left for later: (1) the grid template is a copy of the builder's, adapted for locked
  sessions; both share the models, sheets and stylesheets, and a shared grid component would remove the
  copy; (2) the library's "Add to saved sessions" and "Duplicate with progression" are not offered here
  (Build next block does the progression); (3) a client is still not told when a shared week changes, as
  in P3a (R5.1); (4) week labels that carry a number ("Week 4 · Heavy") are not renumbered when weeks move, as in
  the builder; (5) a phone moves a session to another week only on a wide screen, as in the builder.
- **Session extras (from P4a, built 2026-10-07; screenshots `docs/design/p4-*.png`).** Watch demo
  (`ExerciseDemo`, a new `play` icon) sits on the builder's and Edit weeks' exercise rows (the library's
  media) and beside each exercise of a client's session sheet (the snapshot the client was given, now on
  the coach's program read); it opens the picture or video in a sheet through the usual grant. The session
  sheet's workout view takes the coach's note ("Note for Maya on this workout"), and the client's finished
  workouts list every note ("You", "Your coach"). The player already had both. The kit's modal title bar
  is no longer a `<header>`, so two stacked modals no longer make two page banners (axe). Left for later:
  (1) the Atlas demo has no exercise media, so playback was checked with mocks and the grant test, not a
  real video; (2) a client is not notified of a coach's workout note (closed in R5.1c, ADR
  0036); (3) the coach's workout view kept its older look (plain "Target:"/"Actual:" lines and
  hand-built units; rebuilt in R5.3e); (4) the client sees notes on finished workouts in Training, not on Today after the day.
- **Meal plans, left for later (from R4.4a, built 2026-10-07; screenshots `docs/design/r44a-*.png`).**
  (1) A meal's recipes are equal options the client chooses between (NUT-005), and a day counts each meal's
  options at their average ("≈ 1,792 kcal"). Since critique B5a (2026-10-29) a version keeps them in the
  coach's order, the client sees option 1 first and chosen, and the card says "Pick one of 2", numbers
  them and ends with their average calories and macros. (2) Days are numbered, not weekdays: a plan runs from the day the coach picks when assigning
  it, as many days as it holds, so a month is four weeks (Add week copies the last seven days). (3)
  Assigning a plan stays in the client's Nutrition section, which reads the same plans (rebuilt in R5.3d1). (4) Publish
  has no preview sheet: the grid with every day's total is the preview, and the checks run first, taking
  the coach to the name, the targets, the day or the meal at fault. (5) A plan cannot be archived or
  deleted, as before. (6) The recipe panel lists published recipes only; Manage opens the older Recipes
  and foods page until R4.4b. (7) The old library's meal-plan form is gone; a version it saved as a draft
  stays in the plan's Versions and is published from the builder as the next version (ADR 0033). (8) A
  recipe dragged over the meals of a day leaves a thin line, not a slot, where it would land: a full slot
  opening in each meal it passed pushed the strip under the day out from under the pointer (found in the
  live pass). Since DR1 (2026-12-24) a line is all any drag draws, in the three builders alike. (9) The Atlas
  demo has one meal plan; a second (a cut, say) would show the list better.
- **Recipes, left for later (from R4.4b, built 2026-10-07; screenshots `docs/design/r44b-*.png`).**
  Decided by Claude for the owner after looking at Everfit, Trainerize, That Clean Life and
  MyFitnessPal: a recipe is saved as a draft or published (Everfit's model, and ours already), only a
  published one goes into meal plans, and a photo is one cover per recipe. Open for the owner: (1)
  **clients do not see a recipe's ingredients, method or photo** (their day shows the name and
  numbers only); Everfit and That Clean Life show the whole recipe. It needs the assignment snapshot
  (NUT-006) to copy them, a client read and MED-014 widened to the snapshot; recommended as its own
  step before R5. (2) A meal plan keeps the recipe version it was published with: after a recipe is
  republished, the meal-plan builder could offer "Use the newest version" per recipe (today the coach
  drags it in again). (3) Recipe photos no version names (uploaded, then not saved) are kept and
  counted in the storage allowance until a retention rule is decided (MED-014). (4) No prep or cook
  time, meal categories, tags or step photos (Everfit has them); no household units (cups,
  tablespoons, pieces), since amounts are only in the food's own unit (ADR 0008, no implicit unit
  conversion). (5) No Versions list in the editor (the server keeps every version). (6) USDA search
  needs the server's data.gov key; without it the ingredient search lists the coach's own foods and
  says USDA is not available. (7) The demo's recipes have no photos (none are licensed for it).
  **Decided by Claude for the owner on 2026-10-07 (R4.4c session), after looking again at Everfit,
  Trainerize, That Clean Life, Cronometer and Discourse:** (1) yes, as its own step R4.4d right after
  R4.4c and before P4b: Everfit's meal detail shows the instructions and macros, Trainerize's the
  ingredients, instructions and macros, That Clean Life's the ingredient list, directions, prep time
  and photo. Clients get the copy made when the plan was assigned, as Everfit's client copies are
  independent of the library. (2) yes, in the builder, built with R4.4d; it changes the coach's draft
  only, never a published plan or a client's. (3) an upload no version names is removed 48 hours after
  it was uploaded (Discourse's default grace for orphan uploads), built with R4.4d. (4) prep and cook
  time join R4.4d, since the client's recipe shows them; categories and tags wait until a library
  outgrows search (a plan's meal names already say breakfast or lunch); household units come after R5
  through the food's own portion weights from USDA, which keeps ADR 0008's no implicit conversion. (5)
  not planned.
- **Foods, left for later (from R4.4c, built 2026-10-07; screenshots `docs/design/r44c-*.png`).**
  Decided by Claude for the owner: only the owner changes the nutrition settings, as on every Settings
  page; TB Gym caps each workspace's AI allowance (ADR 0035 amended: TB Gym pays the provider, and
  Everfit and Trainerize sell AI inside their plans); USDA lists basic foods first and packaged products
  on request (a plain USDA search for "chicken breast" returned only US brand-name products, out of
  21,661 matches); a USDA food is changed only as a copy of the coach's own (Cronometer's "Edit a
  copy"). **Closed in the same step on 2026-10-07, decided by Claude for the owner after looking at
  Cronometer, Everfit, FSANZ and the US and EU labelling rules:** (1) a food is archived, never deleted:
  Cronometer offers "Retire" (kept in history, gone from the list) beside a "Delete" that also wipes
  every diary entry, and Everfit's Remove says nothing of what uses the ingredient; here recipes and
  client plans name the versions, so archive it is, with Undo, a list of archived foods and Restore,
  and adding an archived USDA food again restores it. (2) A recipe line offers its food's new numbers
  ("Use its new numbers", or for all lines at once); the recipe changes only when saved, and the amount
  is kept only in the same unit. (4) USDA's capitals read in sentence case ("Greek yogurt"), like its
  basic foods' names. (6) USDA's carbs between -0.5 g and 0 per 100 g count as 0 g and the food keeps
  USDA's figure (the four raw chicken cuts with skin are -0.17 to -0.48 g; FSANZ explains these as
  measurement error in low-carb foods; EU labels may declare 0.5 g/100 g or less as 0 g, US labels
  under 0.5 g a serving); lower is refused and left out of the search (NUT-003, ADR 0008). (7) The food
  sheet asks before it closes with something typed. Imports now also keep Foundation foods' Atwater
  energy as USDA's calories, as the search showed. Left: (3) A USDA copy cannot be renamed without
  copying it. (5) No screen for a food's label photo (raw-to-cooked conversions came in audit A16b, see
  C7). (8) A ceiling per TB Gym plan, or one the platform admin sets per workspace, would replace the one
  server setting. (9) Done in audit A16b: a line weighed cooked is offered new numbers too, and stays
  weighed cooked while the newer food is still raw in grams.
  (10) A meal plan keeps the recipe version it was published with, so a food's new numbers reach a plan
  only through the recipe (R4.4d's "Use the newest version"). (11) No count of the recipes that use a
  food before it is archived, and no archiving several at once.

- **Recipes for clients, R4.4d's follow-ups (built 2026-10-08; screenshots `docs/design/r44d-*.png`).
  Decided by Claude for the owner on 2026-10-08**, after looking at Everfit (changing a portion
  rescales the recipe's ingredients and macros for the client, help article "Adjust recipe portion
  size"), ABC Trainerize (the same in its meal planner), That Clean Life (the client portal shows recipe
  photos; clients export a plan or a recipe as a PDF only when the practitioner turns on "Allow
  exports") and Nutrium (a recipe's "Print Out" prints it or saves a PDF). Built in R4.4d: (1) the sheet
  lists the ingredients for the client's portion (amount × their servings ÷ the recipe's), with "Whole
  recipe" one tap away because the method is written for it; (2) each meal card shows its recipe's
  photo, every option's asked for in one batch grant (MED-014 unchanged: only the client's own active
  plan); (3) **Print recipe** opens the browser's print dialog, which also saves a PDF; the sheet prints
  alone and always light. Not built, on purpose: (4) no share link or coach "allow exports" switch. A
  recipe is the coach's work; the client already sees every word, so a switch would protect nothing,
  and a public link would be a new kind of access for the owner to decide. (5) No "Use the newest
  version" for a food on its own: a food edit reaches a plan in two deliberate steps (the recipe's "Use
  its new numbers" and Publish, then the builder's "Use the newest version"), which keeps every recipe
  version and plan snapshot what it was (NUT-006); a shortcut in the builder would publish recipe
  versions from the meal-plan screen. Still open: (6) a client's copy keeps no allergens of its own; the
  plan's allergen review happens at assignment, as before.

- **Suggested maxes, P4b's follow-ups (built 2026-10-08; screenshots `docs/design/p4b-*.png`, from a live
  Atlas pass).** Each lift of the Training maxes panel says what the client's logged sets suggest ("Logged
  sets suggest 70.9 kg, up from 62.5 kg", naming the set), and **Review the new weights** opens the update
  sheet on that estimate, already worked out; the sheet also offers it as a third choice beside a typed
  max and week 1's weight (STR-012). Decided by Claude for the owner on 2026-10-08 (ADR 0036, "As built"):
  the latest week with a finished workout speaks; only sets logged after the max in use count; the server
  accepts only the set the rule picks now. Left: (1) **demo data**: the generator logs weights below the
  prescription, so most demo suggestions point down (Jad's squat 120 to 101.7 kg); make demo clients hit
  their numbers before showing P4b to founding coaches. (2) No "keep this max" on a suggestion: it stays
  until the coach changes that max or newer sets replace it; add one if coaches find it noisy. (3) A newer
  best set logged between the preview and Update answers with the general "This program changed since you
  opened this" message; a code of its own could name the new set. (4) Coach Today does not mention
  suggestions. **All four were built in P4c (2026-10-08; screenshots `docs/design/p4c-*.png`):** the demo
  logs honest RPEs and its only suggestion is Maya's deadlift, 77.5 to 80.75 kg; **Keep 77.5 kg** sits beside
  Review the new weights; a newer set answers `training_max_suggestion_changed` and the sheet reads the new
  estimate; Coach Today, the client's page and the client list show "Maxes to review", last, without
  making the client Needs attention, and **Review maxes** opens Training with the suggestion in view.
  Left: (5) a client between programs (the last one ended) has no Coach Today item, because only running
  or coming blocks are read; the ended program's own panel still suggests, for Build next block. (6) The
  suggestion is not sent to the coach as a notice; notifications come with R5.1. (7) The client list's
  "Needs attention" filter does not offer "Maxes to review" as a filter of its own. **All three were
  closed in P4c on 2026-10-08, decided by Claude for the owner after comparing competitors (ADR 0036,
  STR-014; screenshots `docs/design/p4c-next-*.png`):** (5) the next program starts where the last one
  ended. Everfit, TrainHeroic and TrueCoach keep one max per client, so the next program uses it; here
  Assign program fills each lift from the latest program's max in use and offers its suggestion ("Use
  80.75 kg"), and Coach Today's No program item names it and opens Assign program, rather than a Maxes to
  review item for a program that can no longer be updated. (6) No notice for a suggestion: never urgent,
  frequent, and already on Coach Today; TrainingPeaks emails its equivalent only when a coach switches it
  on per athlete. It can come back as an opt-in if founding coaches ask. (7) A **Maxes to review** chip,
  shown only while some client has one, so coaches who never program from maxes see no empty chip. Not
  built: (8) a max raised during a program is not written back to the client's recorded maxes (More
  training tools); Assign program reads the latest program instead, so nothing is lost, and the history
  stays the coach's own entries. (9) At 390 px Coach Today's suggestion line can break between a number and
  its unit ("67.82 / kg"); a no-break space in `suggestedMaxDetail`, as Assign program now uses, fixes it.
  **Both were closed in P4d on 2026-10-08** (screenshots `docs/design/p4d-*.png`). (8) was decided by Claude
  for the owner after looking at Everfit (one 1RM per lift, its history on the client's profile, set by the
  coach or raised by the app) and TrainHeroic (one working max per athlete): the history now lists every
  program's training maxes beside the recorded ones ("Lean & Strong · Phase 2, from week 1, typed"), each
  fact stored once (STR-015, ADR 0036); copying them into the recorded maxes would have stored them twice and
  offered them to Assign program as saved maxes. Recorded rows say "Recorded by a coach", "Tested" or
  "Estimated (Epley)" instead of a method code, and the column is "Where from". (9) is the no-break space.
  The history itself became the Strength history card in R5.3d2. **The suggestions went on the owner's word of
  7 Nov 2026** (decision 19's note; notes plan N10a to N10c, ADR 0036's last section): no screen of the app says
  that logged sets suggest a max, nor, since N10c, does the homepage. Coach Today, a client's page,
  Messages and Clients lost maxes to review, with Review maxes and the chip; the Training maxes panel lost the
  suggestion, Review the new weights, Keep and the kept line; the update sheet lost its estimate from logged
  sets and Assign program its "Use …". The max history (8) and the next program starting where the last one
  ended (5) stay.

- **Plans you sell, R5.1a (built 2026-10-08; screenshots `docs/design/r51a-*.png`). Decided by Claude for
  the owner on 2026-10-08**, after looking at Everfit (a teammate manages only the clients they are added
  to; packages are set up once and sold many times) and ADR 0026: (1) **a Coach's counts are their own
  clients**, the Owner's every client still coached here, never a released one, so the page agrees with
  each person's client list (SUB-015). (2) **On a plan** means a plan neither cancelled nor expired that
  has not ended: "now" when it runs today, "starting" when booked for later, each client once, so a booked
  renewal does not count twice. (3) **Stop selling has Undo and no confirmation**: it never touches a
  client already on the plan (SUB-002), as archiving a food does. (4) Words follow §6: a product is a plan
  you sell, an offer a price option; the sidebar keeps "Products". (5) What a plan includes is shown once
  when all its options for sale agree, else per option. Not built: (a) money per plan (what it brought in
  this month) needs a payment read of its own; (b) the counts are not yet links to the client list filtered
  by plan; (c) a length in days, built in audit A16b (the sheets count a length in weeks or days);
  (d) choosing per feature whether two plans may overlap (`allowsConcurrentCoverage`) stays off screen, as
  before; (e) a plan's cover photo, a public page or a checkout link would be a new way to sell, an owner
  decision. Amended 2026-10-20 (audit A7): after Change price the option for sale also counts the clients
  of the old prices it replaced (COACH-2), an old price says "2 clients still on this price", and a new or
  renamed plan, or one sold again, cannot take the name of another plan for sale (BILL-7). Amended 2026-12-13
  (trainee fix plan CX47c1): on a narrow card (under 16rem inside: a phone at large text, never at 100% text from
  360 px) an option keeps its price and length on the first line, its clients' count goes under them from the start
  and its menu to that line's end, and a length breaks inside a word only when the word alone is wider than its line.

- **Exercise library, R5.1b (built 2026-10-09; screenshots `docs/design/r51b-*.png`). Decided by Claude for
  the owner on 2026-10-09**, after looking at TrueCoach (Add New Exercise asks for a name and a video URL or
  an upload, then Save) and Everfit (its library filters by modality, muscle group and movement pattern;
  equipment sits under advanced settings): (1) **quick add asks for the name and a video link first**, then
  type, main muscle, pattern and equipment, starting from the filters in use; everything else is under More
  details. (2) **Four filter chips** (muscle, pattern, type, equipment) and Archived too, applied at once and
  kept in the address, replace the three selects and Apply. (3) **A video link added twice is one asset**
  (MED-015): coaches reuse one demo across variations, and the server answered 500 before. (4) **Archive has
  Undo, no confirmation**: programs already built keep the exercise, as before. (5) **No YouTube or Vimeo
  pictures** on cards: the app's pages allow images from TB Gym only (nginx `img-src 'self'`), and loading
  them would send every coach's library view to Google; a link shows a play tile. Not built: (a) the demo
  still has no exercise media (licensed footage only, see "Demo data gaps"), so its cards are lettered
  tiles; (b) exercise pictures have no thumbnail of their own (only progress and recipe photos do), so a
  card loads the full picture; (c) choosing the order of an exercise's media (the first is its card's); (d)
  "Show more" pages by 48; a library of thousands would want a count per chip.
- **Notifications, R5.1c (built 2026-10-09; screenshots `docs/design/r51c-*.png`). Decided by Claude for
  the owner on 2026-10-09**, after looking at Trainerize (clients are told only when a program is added;
  its users ask for phase and workout notices, and complain that a coach's reply to a comment sends no
  alert), Everfit (a Notification Center with categories and an "Only show unread" toggle), TrueCoach and
  QuickCoach (the coach is notified of a client's workout comment): (1) **the coach hears of a client's
  note on a workout**, by the client's name, opening that session; not of finished workouts, check-ins or
  weigh-ins, which Coach Today already lists. (2) **A notice says only what the client can see now**: a
  week shared before its day says nothing, and a change to weeks still hidden says nothing. (3) **The note
  notice gives no day** (NOT-006 keeps dates out of wording; it opens the workout instead). (4) **All and
  Unread, no categories**: TB Gym makes a handful of kinds, so Everfit's category menu would be empty
  rooms. (5) **One notice per change**, not merged: changes are deliberate applies, never autosaves. Not
  built: (a) push or email for training notices (in-app only, ADR 0036; a phone push needs a service
  worker and consent, a later decision); (b) no notice when a coach cancels or completes a program; (c) a
  client's plan notices (payment, ending soon) open nothing, as there is no client plan page yet, and
  their wording still says "workspace" (see "Backend words"); (d) a coach's note on a workout still in
  progress opens Training without marking it, as only finished workouts are listed there; (e) the badge
  is read on a timer, not pushed: the notification Worker has no realtime hub; (f) on the live demo every
  coach note reads the same in the client's inbox ("Your coach left a note on a workout"): Claude recommends
  naming the session ("on Upper B"), an owner decision because NOT-006 keeps typed text out of wording.
  Since audit A12 (2026-10-21, the owner's approved Batch 12): (c) the plan notices speak of "your plan"
  and open the client's Today, and every team notice leads somewhere; (f) a note's notice names the
  workout ("on Upper B"), never the note's text, and under All the days older than yesterday fold under
  their heading with what they hold ("Thursday, 3 notifications, 1 unread"); Unread folds nothing.
  The demo now delivers its notices as it is built and has everyone read them three days before today, so
  only recent ones are new; checked live with the Worker running (a coach's note and a shared week each
  reached the client in seconds and opened the right place).
  Since critique B10a the client has a plan page, My plan (`/plan`, the first row of Me's Account group);
  since critique B14 the plan notices open it, Ask to renew lives there as on Today, and "Your plan has
  started" stays on Today.
  Since critique B10c a pack's card on My plan says what is left ("7 of 10 sessions with Karim left, until 9
  January") and Sessions so far lists each session held or charged, a charge with the coach's reason, the newest
  five and the rest on request. Today's Also today gains "1-on-1 sessions", the same sentence for the pack a session
  goes on next, opening My plan; it reads nothing for a client with no pack. A pack hears the plan notices in its own
  words.

- **Settings, Team, Billing, R5.2a (built 2026-10-09; screenshots `docs/design/r52a-*.png`). Decided by Claude
  for the owner on 2026-10-09**, after looking at Everfit (personal settings, timezone included, for everyone
  from the avatar; Team settings with the team's name, timezone, billing and teammates for owners and admins
  only; an invitation can be resent or revoked while pending), TrueCoach (a coach's invoices are PDFs carrying
  the issuer's details and an invoice number, offered in four countries only) and Lebanon's tax rules (a
  VAT-registered issuer's tax number belongs on every invoice): (1) **one Settings for all staff**, the coaching
  space's pages for the owner alone as their APIs are, and Your account for every coach; TB Gym has no admin
  role (ADR 0026). (2) **No printable or PDF invoice yet**: a formal invoice needs TB Gym's legal name, address
  and Ministry of Finance number, which are not set, and wording TB Gym does not invent; the page shows each
  invoice's reference, month, lines, total and payment, and copies the Whish number and the reference. (3)
  **New plans are priced in US dollars or Lebanese pounds first, any ISO code under Another**: services in
  Lebanon are billed more and more in dollars, the pound has held near 89,500 to the dollar since mid-2023, and
  a coach with Gulf clients may sell in AED. (4) **The language is not offered**: emails and invitations exist
  in English only (`NotificationTemplateCatalog`), so an Arabic choice would change nothing; the stored value is
  kept on save. Amended 2026-10-22 (audit A16b, INV-8, the owner's choice): Name and region offers English or
  Arabic for notices and emails, and says that Arabic ones are not written yet, so they go out in English.
  (5) **Sign out everywhere asks first**, since it signs this device out too. (6) **Faces are
  initials**: no profile photo exists yet. Not built: (a) a profile photo for staff (Everfit and Trainerize
  coaches have one, shown to clients; it needs the media pipeline and a consent line); (b) an admin role between
  owner and coach (Everfit's Admin manages every client and all settings): an authorization change for the
  owner to decide; (c) the server accepts any three letters as a currency, the screen checks the browser's ISO
  list; (d) an invitation whose link ran out can only be cancelled (the server refuses a resend), so the owner
  invites again; (e) the platform admin screen is R5.2b.

- **Platform billing, R5.2b (built 2026-10-10; screenshots `docs/design/r52b-*.png`). Decided by Claude for the
  owner on 2026-10-10**, after looking at Chargebee (Record payment takes a reference number, a comment and a
  date that may be in the past; its amount may be partial), Stripe (an invoice list filtered by chips with a
  "Past due" badge and an accounts-receivable aging report; only an open or uncollectible invoice can be voided,
  and a voided one keeps its paper trail), TrueCoach and FITR (a coach's client keeps access when a payment
  fails; FITR waits 7 days) and the W3C and GOV.UK guidance on date fields: (1) **the list is triage, not a
  table**: read-only first, then overdue, owing, a trial ending within 7 days, paid up, other trials, each with
  what it owes and what happens next ("Was due Oct 5, read-only from Oct 12"), four tiles above it, and a
  search and chips in the address. The list read gained each space's earliest due day and read-only day. (2) **A
  payment is dated the day the money arrived** (default today; from the invoice's day to today, UTC days, PBL-007),
  as Chargebee's date: a Whish transfer is often recorded a day later and an append-only record can never be
  corrected afterwards. The amount is shown, not typed, because partial payments stay unsupported (ADR 0028).
  (3) **Voiding offers a corrected invoice by default** and says first what it does: it counts again as of today
  at the voided invoice's plan, is due after the plan's payment days, and is emailed to the owner. A paid invoice
  has no Void. (4) **Discounts have no preset offers**: the old form started at "30%, Founding coach", an offer
  the owner has deferred; the sheet offers only lengths (3 months, 6 months, a year) and says, before asking the
  server, when a discount would overlap one in force. (5) **A price plan version is published after the list of
  what changes** ("Price per seat $15.00 → $20.00"); a new trial length is said to apply only to spaces created
  after it. (6) **The kit gained its date field** (`ui/date-field.ts`, with `ui/calendar.ts`): a button that says
  the day in words and opens a month calendar in the flow of the page, so a sheet can never clip it; the W3C date
  picker's keys (arrows, Home and End, Page Up and Down, with Shift a year, Escape closes the calendar before the
  sheet); days outside the range greyed; right-to-left arrows. A typed day, which GOV.UK prefers for dates a
  person knows by heart such as a birth date, came in R5.3a as the kit's `DateInput`. Not built: partial
  payments, refunds and credit (they need a ledger design), a trial extension, MRR figures, CSV export, an
  invoice PDF (no legal details yet), a reminder to chase an owner. Seen, not fixed: six other screens still
  use the browser's date input (check-in clients, Start a plan and Record payment for a client, Assign
  program, program block dialogs); swapping each for the kit's date field is its own step
  (the weigh-in, measurement and photo sheets took it in R5.3c, the nutrition sheets and Record a max in R5.3d).
  The initial bundle is 543.08 kB (R5.2a: 542.60; two routes and two icons) and `platform-space.scss` is 5.45 kB, 453
  bytes over its 5 kB warning budget. Checked with `/ui-review`: touch-action, a hover on Today and Clear, the
  textareas' autocomplete, a scroll margin so the sheet's sticky bar never covers a field, and the owner's email
  left untranslated were fixed; the spaces list is not virtualized (fine below about 200 spaces).

- **Invitations, R5.3a (built 2026-10-10; screenshots `docs/design/r53a-*.png`). Decided by Claude for the owner
  on 2026-10-10**, after looking at TrueCoach (an invitation email goes out at once; a coach can copy the invite
  link to send it by hand, or resend), Everfit (Invite sends the email at once; the link can be copied and sent
  by text; a Resend Invitation icon sits beside a client who has not set up yet; also a public invite link and
  adding several clients at once) and the GOV.UK date input (three labelled boxes in one group for a date a
  person knows by heart, such as a birth date): (1) **the page is a to-do list**: Waiting to join first, each
  row with what is true now and what happens next ("Sent once · the newest link works until Oct 16") and Send
  again and Cancel one press away; everyone else sits behind a closed "Earlier invitations (n)" with the plain
  words Joined, Link ran out and Cancelled, and Invite again fills in the same name and email. The old page was
  a table of every invitation ever, with "Sent 2 time(s)" and the server's status words. (2) **Send again says
  what it did, not what it might do**: a new link replaces every earlier one, so the press carries the version
  the coach was shown (a stale list conflicts instead of killing a link they did not know about) and the answer
  reads "A new link was sent to … The earlier link no longer works." Cancel asks first. (3) **The birth date is
  typed in three boxes** (day, month, year), refused in words before anything is sent when it is not a real day,
  under 18 or over 120 years ago; the server still decides who is an adult. (4) **The phone number no longer
  promises more than is true**: "So you can reach them. Only your coaching space's staff see it." (5) **A refusal
  stays in the sheet in the server's own words** with what was typed kept, and is scrolled into view above the
  Send bar (found in the live pass: on a short phone it sat below the bar, out of sight). Not built: (a) **Copy
  invite link**, which TrueCoach and Everfit both offer and which WhatsApp, the main channel in Lebanon, would
  use: the API never gives the link out except by email (and to the development build), so it needs a
  server-side "show the link once to staff, and record it" rule, which Claude recommends and the owner decides;
  (b) inviting several clients at once and a public invite link (Everfit); the second needs a consent and
  abuse design first; (c) whether the email arrived: the page says "We will email … shortly" and shows no
  delivery result, as the invitation read holds none. The sticky Send bar of this sheet and of the platform
  billing sheets now sits flush with the sheet's foot (`inset-block-end: -1.5rem`), as the Plans you sell,
  exercise and food sheets already did: with `0` the next field showed through a 24 px strip beneath it. Still
  `0` in four older sheets (the client's plan sheets, Assign program, Update maxes, Build next block): to check
  in R5.3f whether the strip shows there too.

- **My profile and the intake, R5.3b (built 2026-10-10; screenshots `docs/design/r53b-*.png`). Decided by Claude
  for the owner on 2026-10-10**, after looking at Trainerize (its intake form is meant to take a client at most
  10 minutes, and holds goals, injury history and a PAR-Q-style health screen), Everfit (a form is a task in the
  client's own app, and the coach opens the submission), W3C's guidance on multi-page forms (say how many steps
  there are, show progress on every step, group by meaning, make optional steps easy to pass) and the server's
  own rules (ADR 0004): (1) **Five short steps instead of one long form**: About you, Your goal, Your day and
  food, Your health, Where you start. Each Continue saves that step's answers only, so closing the tab loses
  nothing already passed, and a returning client starts at the first step not done. (2) **What finishes setting
  up has not changed** (ADR 0004): an adult's date of birth, a height, a goal and a starting weight. Everything
  else is optional, and the health step says so. (3) **The health step names who can read it**: "Only you, your
  coach and the owner of {coaching space} can see these answers", which is true while ADR 0004 and ADR 0026
  hold (a coach reads only their own clients) and must change with them. (4) **The starting weight** begins in
  the unit the client chose in Me and is dated today in the coaching space, never the browser's; it is written
  once, and later weigh-ins belong to Progress. (5) **A finished profile is cards of answers with an Edit on
  each** (a sheet holding that group's boxes), the same for the client and for the coach. A coach filling in
  what they know of a client who is still setting up may leave the required answers empty (CLI-004); a finished
  profile keeps its date of birth, height and goal. The coach's Finish setting up (the starting weight) opens
  only once those three are there. (6) The date of birth is typed in three boxes, and the adult cut-off now
  follows the server around 29 February: a client born on 29 February is an adult on 28 February of a common
  year. Not built: (a) a **PAR-Q-style health screen and consent**, which Trainerize's intake includes and
  insurers often ask for. It needs wording and a consent record that the owner approves (CLI-008, legal), so
  Claude recommends it as the next intake step, with the owner's or a lawyer's text; (b) changing the sign-in
  email (ADR 0004 needs a re-verification workflow); (c) a profile photo; (d) the "sex used by the formula"
  answer (CLI-006) has no field in the contract yet; (e) a reminder to a client who stopped half way (no notice
  kind exists for it). Found by the tests and the live pass, and fixed here and in R5.3a: Not now in a sheet
  skipped the question the close button asks (the invite sheet had the same hole), and a refusal could be
  brought up behind a phone's tab bar. Checked live on the real API as a new client: invited, accepted,
  answered the steps with a reload half way that resumed at step 3, finished, changed a group in a sheet, and
  the coach read and corrected the same answers.

- **Weight, measurements and photos, R5.3c (built 2026-10-10; screenshots `docs/design/r53c-*.png`). Decided by
  Claude for the owner on 2026-10-10**, after looking at Everfit (a client logs all their metrics in one
  go; photos are added in a batch of up to ten, tagged front, left, right or back, with one date; an entry
  or a photo can be deleted), Trainerize (front, side and back photos, body stats a coach can add for the
  client, an entry can be edited or deleted; its users asked to tell a coach's entries from a client's),
  TrueCoach (weight, body fat and waist, hip and chest in one Metrics tool) and the W3C and GOV.UK guidance on
  forms, file uploads and dates: (1) **measurements are logged in one sheet**, a box for each line with only
  the filled ones saved, as Everfit's "Log all metrics": a client measures them in one go, and one sheet each
  would be six. (2) **Photos are added as a set**: one day, a place for the front, side and back, each its own
  upload, so one refused (a front already saved for that day) never loses the others. (3) **Corrections stay
  append-only with a reason**, but the reason is one tap ("Typed the wrong number", "Wrong day", "Wrong
  pose", or "Something else" typed): the server keeps a reason with every correction and removal (PRG-007,
  PRG-009, PRG-011), and a blank box would make the person invent one. (4) **A removed photo frees its date and
  pose** (PRG-012, a server change): the first shot could never be retaken on the same day, because the
  one-photo-a-day index still counted it, and the server's own "Remove it before adding another" was
  untrue. A voided weigh-in already frees its day (PRG-011). (5) **Each entry says who added it**, as
  Trainerize's users asked. (6) **The number is checked in words in the unit typed**, with the server's own
  limits (20 to 500 kg, 10 to 300 cm for a girth, 1 to 75 % for body fat), and the shared unit rules now
  live in `core/units/body-units.ts`, which the intake uses too. (7) **The day is the coaching space's**, never
  the browser's, and today is left to the server. (8) **A day that already has a weight** is said before
  anything is sent, and Save becomes Correct that weight, because the server keeps one weigh-in a day.
  (9) **Photos are chosen as JPEG or PNG** (Safari turns a HEIC picked from Photos into a JPEG when JPEG is
  the first type listed), up to 15 MB. (10) **A chosen photo is not previewed before it is sent**: the app's
  pages allow images from TB Gym only (nginx `img-src 'self'`), so a preview would need `blob:` allowed
  for every page; the file's name and size are shown instead, and the saved photo appears with its
  thumbnail. Not built: (a) **deleting a weigh-in or a measurement** (Everfit and Trainerize both allow it;
  here a wrong entry is corrected or moved, never erased, and a mistaken entry on a day nothing was
  weighed can only be moved to a real day or corrected). A "Remove" that voids an entry with no replacement
  (the void record already allows it, PRG-011) would be a server operation, its tests and a say-so from the
  owner; Claude recommends it, with the same one-tap reasons; (b) more measurement types (neck, calf,
  shoulders: the type is a server list); (c) photo tags, reordering and the before/after slider on the entries
  page (the dashboard compares two photos of one pose); (d) a reminder to log a weight or to take photos
  (no notice kind exists). Review repair (2026-10-11): measurement and photo reads now carry the nearest
  earlier date under the same client/audience scope. Show earlier jumps across empty years in bounded
  windows and stops only at that boundary; a client still sees their removed photos, a coach does not.
  Its regressions ran in R5.3g, which also gave the Measurements tab its Show earlier after an empty
  year (see R5.3g below).

- **The coach's client Nutrition tab and Strength history, R5.3d (built 2026-10-10; screenshots
  `docs/design/r53d-*.png` and `r53d2-*.png`). Decided by Claude for the owner on 2026-10-10**, after
  looking at Trainerize (its smart nutrition calculator takes age, gender, height, weight and activity and
  works BMR (Mifflin-St Jeor), TDEE and a goal), Everfit (auto-calculated macro goals from Mifflin-St Jeor,
  every number editable, and a choice of all macros, calories only, or protein and calories), CoachRx
  (targets pulled from the client's profile and applied in one click), TrainHeroic (a Lift History with a
  Working Max, tested entries and an estimated-max graph), a Trainerize idea (466 votes, unresolved) for
  each client's 1RM, 3RM and 5RM history with a search, and the ISSN position stands on protein (1.4 to 2.0
  g/kg a day, more in a deficit) and on body composition.
  *Nutrition:* (1) **The calculator starts from the client's record and says where each number came from**
  (the latest weigh-in, their height, their age on today's date, their steps), as CoachRx does; **sex and
  work type are never guessed**, because the formulas depend on them and a wrong default is a wrong
  target. The engine is the existing named, versioned strategies (NUT-007 to NUT-009); the page only asks and
  words them. Since critique B8b (2026-10-30) the sheet asks what the energy model in force takes (NUT-015):
  under version 2, development's until B8c, How active they are holds four kinds of work, steps and workouts
  a week (from the program's current week), with the server's words for the multiplier and the steps under
  them as the coach types; each goal pick says its rate and share, and Or choose the multiplier yourself
  folds the coach's own; How this was worked out says the same words. (2) **The goal is a quick pick** (lose 500 or 300, hold, gain 250 or 400 kcal a day) or a
  typed number, and protein is a pick of 1.6, 1.8, 2.0 or 2.2 g/kg with fat picks beside it, as Trainerize
  and Everfit offer presets with every number editable. (3) **A deficit is derived from the goal being below
  zero**, never a separate tick that can disagree with it. (4) **Every plan carries all macros**, because the
  snapshot stores them (NUT-008); Everfit's "calories only" and "protein and calories" are not built. (5)
  **The client's allergens are read before a plan is assigned, and again before they are saved**: if
  they changed in between, the coach is told instead of overwriting them. The server still takes the last
  write. (6) **Assign checks for an overlap or a gap in words before anything is sent**, and a plan whose
  allergens were not reviewed shows the review first (the server's `allergen_review_required`).
  *Strength:* (1) **One card per lift**: the headline is the newest training max, a tested max sits
  beside it, and the change since the earlier one of the same kind and unit is said in words, never
  between kilograms and pounds. (2) **A coach records a training max or a tested one only**: the server
  refuses a typed estimate ("An estimated max requires a calculation or a workout source"), and the
  older form offered it and always failed. Since critique B7b (2026-10-30) the sheet also takes a set they
  did, weight × reps up to 10: the server's estimate shows under Reps as the coach types, and "Also set
  their training max at 90%", ticked by default, records a training max beside it (STR-017). (3) **How they have done** lists their sets newest first, the
  best estimated max and a chart of the estimates, in pages of 50. (4) **A lift is chosen from the ones
  with a max first, then by searching the library** on the server (two letters, 8 matches), so a large
  library is never loaded whole.
  Not built: (a) **nutrition reads open only once a plan has started** (the training reads open earlier,
  TRN-023), so a coach cannot work out targets for a client whose plan starts next week; (b) the calculator
  takes kilograms and centimetres only (a client's saved pounds are shown, not converted); (c) targets with
  no meal plan and carb cycling (typing the macros over the calculation, "Adjust macros", and stopping a
  plan early with a reason were built in the audit's batch A6, 2026-10-20); (d) the
  server checking that an allergen save was made from what is stored now; (e) the Strength history lists the 1,000 newest maxes
  and the search the first 8 matches; (f) a chart of a lift's maxes across kinds.
- **The leftovers, R5.3e (built 2026-10-10; screenshots `docs/design/r53e-*.png`). Decided by Claude for the
  owner on 2026-10-10**, after looking at how Everfit and Trainerize handle check-ins (Everfit sends daily
  and weekly check-in forms on a schedule through Autoflow and gives the coach one dashboard of who is on
  track; Trainerize coaches are still asking for scheduled progress forms). *Check-ins:* (1) **Assigning
  stays one check-in, one client, one due date**, as built; a schedule that repeats is Everfit's feature
  and a billing-adjacent product decision (it creates work for the client without the coach acting each
  time), so it is a follow-up, not part of a styling step. (2) **The two pages keep their layout and their
  accessibility wiring** (one assertive summary that takes focus, reasons shown only once a field is left
  or a submit refused) and change what they are made of: kit buttons, fields and selects, the kit's
  calendar for the due date (greyed before the workspace's own today, opening on its week start), and
  status labels. (3) **Coach words:** a question is a Short answer, Long answer, Choose one, Choose
  several or Number scale; a client's draft says "In progress"; "1 version" and "6 questions" are counted
  in words. *The coach's workout page:* Target and Actual are two figures per set with the status "Logged"
  or "Not logged" said once, a missing load is left out rather than shown as a dash, RIR is said only when
  no RPE was set, and a closed plan reads "Their plan has ended, so this workout is closed" (the client's
  sentence, "Your coaching plan has ended", was being shown to the coach). *The client's player* is always
  night-coloured, so it now says so (`data-mode="dark"`) and the kit's empty state and status label read
  the dark tokens; the older global `.empty-state`, `.status-badge` and `.form-error` it borrowed are gone
  from it. *The plan dialogs* of Service & access (pause, cancel, block, renew, record a payment, reassign,
  end coaching) were already the kit's sheets and dialogs with their own styles; nothing in them needed
  changing. Not done: assigning from a sheet on the client's own Check-ins (R4.3's follow-up stands), a
  schedule that repeats, comparing more than two check-ins, and the forms' layout on a phone beyond what
  the kit gives (a long builder is a long page). R5.3f deletes the global rules these pages no longer use.
- **Legacy CSS, R5.3f (2026-10-10; screenshots `docs/design/r53f-live-*.png`).** The older layout and
  form classes and pre-brand palette are gone; the kit keeps its own primitive aliases. The lint check
  reads actual Angular templates and styles, including shared constants, and has six refusal tests.
  Check-in drafts and exercise sheets ask before losing work on navigation, workspace change, sign-out
  or refresh; Browser Back keeps the exercise sheet open until the coach answers. Refused check-in
  submits focus the summary after it becomes visible, both coach pages follow dark mode, the builder
  reflows with enlarged text, and standalone empty pages have a main heading. Route arrival has a
  shared heading-focus fallback that
  preserves fields, dialogs, filters, anchors and scroll. The prototype's own colours stay under
  `--hero-*`; the reviewed kit snapshots now show its own captions and brand focus colour. No backend
  rule, API or database change; optional R6 remains outside this slice.
- **Verify and commit, R5.3g (2026-10-11).** Every regression in the review's Step 0 ran: the full
  Vitest suite, the touched Playwright specs and the full backend suite. Five of them failed on
  their first run. Two were real bugs in the repairs, fixed here: the exercise sheet's swap search
  box disappeared as soon as the coach typed (it showed only while more than eight rows were on
  screen, and a search empties them first; it now follows the size of the whole library), and Your
  entries offered no Show earlier measurements when the last year had none (photos did). Both tabs
  now say "No measurements (photos) in the last year" above Show earlier instead of "none yet" when
  older ones exist. Three were faults in the tests: the Browser Back test never started the router's
  listener and waited on a navigation its own question held (it now also checks that the address
  comes back), the intake test retyped the phone number already saved, and the history test read
  units without the suite's string-enum options. R5.3f and the repairs were then committed apart.
- **The player logs what the coach prescribed, R5.4a (built 2026-10-11; screenshots
  `docs/design/r54a-*.png`).** A set starts at the prescription and last time's numbers fill only what
  it leaves open (TRN-029); the review's live case, a 52.5 kg target logged as last time's 50 kg, now
  logs 52.5. Decided by Claude while building, written into TRN-029: a rep range starts at its lowest
  number, as it already did with no history; a swapped exercise keeps the prescribed reps but starts its
  load from last time on the new exercise (the coach's load was for another lift), and its Target line
  leaves that load out; the Previous column reads last time's set by position, as the sets do. The rest
  timer is `features/training/rest-timer.ts`: it ends on the clock, says "Rest is over" on screen and in
  a polite live region, buzzes where the phone can, and plays two short beeps where a tap allowed sound
  (silent on an iPhone's silent switch); a stale end (a phone left locked) is shown without a buzz, and
  Next exercise no longer cuts a rest short. kg/lb is the kit's segmented control, Choose workout and
  Swap exercise are kit menus (Swap lists the prescribed lift first, so a swap can be undone, and stays
  closed while a set saves; the kit menu gained `disabled`). The player route is `FULL_SCREEN`: no tab
  bar and no page margin, as in the prototype. Found and fixed on the way: a load typed before kg or lb
  was chosen was wiped by the choice; the inputs showed the target while ✓ would have sent an empty
  load; a logged set's Target line read at 2.4:1 on its dark card (axe). Not built: (1) choosing kg
  or lb still marks every set not yet logged as edited, so Finish refuses until each is logged (older
  behaviour); a unit-only change should not count as unsaved work (built in audit A4, 2026-10-20:
  TRN-029); (2) a locked phone hears nothing
  at the end of a rest, since the page's timers sleep; that needs a push from a service worker, which
  §4 rules out for now; (3) no setting to turn the beeps off; (4) `RestTimer` stays a player part, not
  yet in `ui/` and the lab (§4 lists it in the kit), so the lab's baselines are not rewritten; (5) the
  prototype's set table and pill tools (review: not in this slice).
- **One client, one mode, and honest failures, R5.4b (built 2026-10-11; screenshots
  `docs/design/r54b-*.png`).** The client's Today, Training, Check-ins (the list and each check-in) and
  the player follow the person's mode. The dark pass on the Atlas demo found one defect: a chosen
  check-in answer was drawn in the brand colour, 1.4:1 on a dark card, and now uses the accent ink (the
  theme e2e asks 3:1). A coach who opens another coach's client, or an old link, sees "This client isn't
  here" with See your clients, not a failure with Retry. A page that cannot be opened says so in the kit
  toast, "That page couldn't be opened. Check your connection and try again.", with Reload when the
  page's file could not be fetched (offline, or after a release renamed it) and Try again otherwise;
  offline, Reload says it again rather than open the browser's offline page, and the toast goes when a
  page opens. The toast's code stays out of the first download (the initial bundle grew 1.6 kB) and is
  fetched at idle once someone is signed in. Wording decided by Claude while building: "That page
  couldn't be opened. Try again." for a failure that is not the connection, and "The link may be old, or
  this client isn't in your client list." Found and fixed on the way: the kit toast squeezed its message
  to a few letters a line at 200% text; its actions now wrap under the message. Not built: (1) client
  Today's header (coach, bell, Me) scrolls sideways by 37 px at 320 px with 200% text, in both modes and
  before this step; (2) the planned-day rings in Today's week and the upcoming-session marks on Training
  are drawn in the faint line colour (about 1.3:1 in both modes): the words carry the state, but a 3:1
  ring would read at a glance; (3) the toast's dismiss button keeps the kit's English default name for
  every toast until the translation work; (4) a page that fails still logs its error to the browser
  console, as the router always did.
- **Sheet hosts on one base, and the small fixes, R5.4c (built 2026-10-11; screenshots
  `docs/design/r54c-*.png`).** Plans you sell, Service & access, the intake cards (coach and client) and
  the entry sheets (Your entries, a client's Progress, the dashboard's Log weight) open their sheets
  through `GuardedSheets`, as the strength and nutrition sheets already did, so one place keeps typed work
  through the close button, Escape, the backdrop, Not now, Browser Back, a workspace switch, sign-out and
  a reload. Each kept its own words, so its tests did not change: Plans you sell and Service & access ask
  "Close without saving?", the others "Discard what you typed?". An inbox page works out where its week
  notices lead from one read of their programs and one of their weeks, however many it holds (it was two
  reads per notice). The Strength history card reads its list again after every change the program page
  makes, so Update maxes, an assignment or a rename show at once. A max the logged sets suggest is said in
  the program's own steps: "Logged sets suggest about 80 kg, up from 77.5 kg." on the panel and "About 80
  kg, up from 77.5 kg" on Coach Today and a client's overview, with the exact estimate under a new "How it
  is worked out" and in the update sheet that applies it; nothing stored changes (STR-012). For that the
  server adds the program's rounding step (`loadIncrement`) to Coach Today's suggestions and to the
  program's Training maxes read. Also fixed: the meal-plan builder's calories field takes any whole number
  (a round figure was invalid to the browser); a check-in's weight chart no longer says "from 64.0 to
  64.0 kg"; a strength chart says "unchanged since" (or "back to … where it was on …") instead of
  "moved from 25 kg to 25 kg"; a coach's Notifications says "Check-ins and messages that need you are on
  Today", with the link. Decided by Claude while building: "about" before a rounded suggestion; the
  nearest step, halves up; the exact number wherever the coach applies it (Assign program's suggestion
  included); the inbox line for staff whenever the inbox shows, never for a client. Not built: (1) the
  base question's confirm button is named Close, like the dialog's close cross; rename it "Close without
  saving", as Plans you sell and Service & access say, in a slice that updates those hosts' tests, and
  make the three wordings of the question one in a words pass; (2) the Renew plan and Start a plan sheets
  still use the browser's date input (§2 rule 8); (3) a sign-out with a sheet open cannot be reached
  from the screen (the sheet covers the account menu), so only the unit tests exercise it.
- **Share cards of records and programs, R6.1a (built 2026-10-12; screenshots `docs/design/r61a-*.png`).
  Decided by Claude for the owner on 2026-10-12**, after looking at three things. Hevy offers a row of
  share cards after a workout (records, volume, muscles) aimed at Instagram Stories, with light, dark
  and transparent backgrounds, and past workouts can be shared from the profile. ABC Trainerize lets
  clients post personal bests and finished workouts to Facebook; its users asked on its ideas forum for
  shares that name the trainer or their company, which is not built. The Web Share API shares files from
  Safari on iOS 14+ and Chrome on Android, and a download is the way elsewhere. The decisions:
  (1) **one story-sized picture**, 1080 × 1920 (9:16), the size Instagram, WhatsApp and Facebook stories
  fill, because stories are where clients post; (2) **the card names the client by first name and the
  coach's space**, in the space's colours with its logo or initials and no TB Gym mark (§3.1), which is
  what Trainerize's users asked for; (3) **a program's records are counted as the finish summaries showed
  them**, so a record beaten twice in a program counts twice (TRN-030); (4) **the cards are offered where
  the moment is**: the finish summary (its records, and the program when that workout finished it) and
  Training's finished program; (5) **Share appears only where the device can hand a picture to its share
  sheet**, and Save image always. Also fixed on the same screen: the finish summary's "done." named a
  face the app never loads (`'Instrument Serif'`, which the app calls `TB Home Serif`), so it fell back
  to Georgia; it now reads `--tb-font-serif`. Not built:
  - (a) sharing a record later from Finished workouts, as Hevy does; the row asked for the finish summary;
  - (b) square and feed sizes, and light or transparent backgrounds;
  - (c) the coach's Instagram handle on a card, which needs a brand setting the owner decides;
  - (d) a program that ended while the next one already runs is not on Training, which describes the
    running one. Its card is offered only on the summary of a last workout that finished every
    session; a list of past programs would offer the rest;
  - (e) `progress-dashboard.scss` names `'Instrument Serif'` too, so Progress's serif moment still falls
    back to Georgia (fixed in audit A14a, 2026-10-21: Progress's title is a page title, so it is bold
    IBM Plex Sans, §3);
  - (f) the player's clock keeps counting on the finish summary (fixed in audit A4, 2026-10-20: it shows
    the time the workout took, TRN-015);
  - (g) `R25bHistoryListsFinishedWorkoutsNewestFirstWithTheRecordsEachSet` fails like R34a's when a run
    starts in the hour after midnight in Beirut before 25 Oct: whole-day steps across the clock change
    land a day short. R6.1a's tests start their clock at midday instead.
- **Share cards, before and after, R6.1b (built 2026-10-12; screenshots `docs/design/r61b-*.png`).
  Decided by Claude for the owner on 2026-10-12**, after looking at four things. FitSW, the one coaching
  tool found that makes a before-and-after image, puts the two photos side by side in one picture with each
  one's date, and asks the trainer to check the client is happy before posting. Trainerize compares paired
  photos side by side and once offered posting a pair to Facebook; Everfit compares two photos side by side
  but shares none. The UK advertising rules' advice on before-and-after pictures (CAP, June 2025) asks that
  they be genuine, unaltered and backed by dated proof, and the ASA's body-wrap ruling turned on photos that
  could not prove the eight weeks claimed between them; a client's card markets their coach, so it should
  pass that test. The decisions: (1) **side by side, the earlier first** (on the right of a right-to-left
  page), in frames of one size; (2) **each photo whole and as taken**: never cropped, covered by the card or
  retouched, so a photo of another shape keeps its shape inside the frame; (3) **the dates of both photos and
  the time between them, in whole units never rounded up** (days under two weeks, weeks under four months,
  months under two years, then years), and nothing else about the body: no weight or measurements, which the
  confirmation does not name; (4) **the export is recorded when the client confirms, before the picture is
  made**, and no picture is made if it is not: the preview can be saved from the page, so making the picture
  is the export (CLI-008); (5) **the pose's first photo and its latest to begin with**, chosen afresh each
  time and never remembered; (6) **a coach's block does not stop it** (the client's progress stays theirs,
  PRG-008), while a former client cannot (ADR 0027). Also fixed on the same panel: the Progress slider showed
  the newest photo as its before (the R4.3 follow-up above). Checked live on a fresh Atlas demo with drawn
  stand-in photos uploaded as Maya through the API: the whole flow at 390 px light and 1440 px dark, the
  export recorded before the full pictures were asked for, a photo removed from another tab while the
  confirmation showed it (refused, photos read again), 200% text, axe clean on every step, and a coach
  offered nothing. Not built:
  - (a) a read of past exports, for the client or as an audit page for the owner or the platform admin; the
    records are in the database only;
  - (b) a before-and-after made by the coach, or sent to the coach (M9: only the client makes one);
  - (c) square and feed sizes, and more than two photos (front, side and back in one picture);
  - (d) the demo still has no progress photos (R0.1's follow-up stands); a live pass uploads drawn stand-ins;
  - (e) Your entries offers the button when the year it has read holds a pose on two days; the sheet itself
    reads every year, so an older pair alone shows the button only after Show earlier photos.
- **Homepage pre-render, left for later (from R6.2a, 2026-10-12).** (1) **The initial bundle is 575 kB
  against the 520 kB warning in `angular.json`** (§4's budget): it stood at 544 kB before this step, over
  the line since R5.4c, and hydration adds 30 kB raw (10 kB compressed). Trim what the shell imports, or
  re-set the budget on purpose; the build only warns. Closed in audit A13a: 501.48 kB, and 520 kB is an
  error now. (2) Only the hero, the ribbon and the footer are in
  the built HTML: the sections below the fold stay `@defer (on idle)` and render in the browser, because
  putting them in the HTML needs incremental hydration, whose inline scripts the CSP refuses without a
  per-request nonce (nginx `sub_filter` on `$request_id`). Google renders the script, so it reads them;
  link previews need only the tags. R6.2b dropped `@defer`: the whole page is in the HTML.
  (3) Event replay is off for the same reason: a tap in the moment before the app is live is lost.
  (4) `og:image` stays relative until go-live (LAUNCH-CHECKLIST). (5) A signed-in person who opens `/index.html`
  by name, or whose browser kept the homepage from before signing in, sees the homepage for the time the
  session check takes, then their Today; nginx's `no-cache` on `/` keeps the ordinary path clear of it.
  Since audit A11b `/index.html` and every other spelling of a pre-rendered page is the shell, and a page
  that arrives pre-rendered reached a visitor only, so it no longer asks who is signed in.
- **Homepage, left for later (from R6.2b, 2026-10-12).** (1) The sign-in frame still uses the photo
  `public/images/coaching-hero.jpg` from the first homepage (2026-09-24), whose licence is not recorded
  anywhere; the rebuilt homepage no longer uses it. Record its source or replace it. (2) The Latin IBM
  Plex files are subsets without Greek and Cyrillic; a client's name in those scripts falls back to the
  system font. (3) The homepage's pictures are a build of the demo on 2026-10-12 (Maya's week, Lea's
  Today); when a screen they show changes, repeat the pass `scripts/home-screens.mjs` describes.
  (4) The hero's picture frame is where R6.2c's video goes, poster first. (5) The phone pictures are
  one size (720 px); a 480 px variant for phones would save about 20 kB on the first paint there.
  (6) A signed-out visitor's session check still logs a 401 in the console (Lighthouse best practices
  96, not 100); answering it quietly needs the API to say "nobody" with a 2xx, a backend change. Done in
  audit A11b: the API answers nobody with 200 and null, and a pre-rendered page does not ask at all.
- **Homepage, second round (2026-10-12).** The owner judged the R6.2b page boring, its feature cards
  unread and its CSS phone "AI-made", and the competitors more professional. Two research rounds
  followed: why the admired pages look premium (a real
  person or device at half the first screen, one headline at weight 300–500, dark hero and finale around
  a light body, no device ever drawn in CSS; a gap analysis; three directions), and
  which tools, connectors, services and placeholder workflow to use.
  Decisions: Jitter and GSAP (SplitText, Flip; free since 3.13) carry the motion; Rive is a later
  in-app question only (its runtime is WebAssembly, which needs `'wasm-unsafe-eval'` in the CSP);
  Spline and the dotLottie player are out; no chat bubble, booking widget, demo iframe, testimonial
  widget, Google Analytics or consent banner on the homepage; proof is product facts and a dated
  changelog, never a quote; sample people by first name only. Installed at user scope on 2026-10-12
  for the build chats: the Angular CLI MCP (read-only), the Context7 plugin (needs one sign-in) and
  GSAP's official skills. Rows R6.2d–h; the shoot brief is `docs/design/homepage-shoot-brief.md`.
---

## 1. Verdict: why the product feels "meh"

This comes from running the app with seeded data on 2026-09-28 and screenshotting every main screen
at 1440 px and 390 px. It was then compared with the App Store screens of Hevy, Everfit, Future,
Ladder and Whoop, and with the coach dashboards of TrueCoach and Hevy Coach.

**The layout is not the problem.** Hevy Coach uses almost the same layout as TB Gym (dark
sidebar, white cards, a greeting) and looks alive. The difference is what is inside the layout.

1. **Two different products.** The website and sign-in page have a real brand: cream, deep forest
   green, Instrument Serif, a lime highlight and photography. Inside the app that brand
   disappears, replaced by generic teal, grey cards and a dark admin sidebar. A visitor goes from a
   premium homepage into a plain internal tool.
2. **Screens are shaped like the database, not like the job.** Most screens are forms that expose
   every stored field. The coach's training tab shows "Assign snapshot", "Load increment",
   "Rounding", "Duplicate and transform", "RPE per week" and a raw
   `2026-09-25T10:10:38.231992+00:00` timestamp. Clients see "Estimate strategy
   BodyweightTrendEwma v2.0", "No authorized nutrition plan was found for this date" and
   "Alternative averages are never logged as consumption". The engine is excellent, but the
   screens show the engine instead of hiding it.
3. **No people, no stories, no pictures.** There are no client photos, no activity feed and no
   charts beyond one line, so numbers appear without meaning. The coach home is two counters, a
   "0", and two buttons. The competitors that feel premium are full of faces, sentences such as
   "Kaiya just finished Push Day, 7,800 kg, 3 PRs", rings, trends and photography.
4. **The phone experience is a squeezed desktop.** The workout logger is 4,530 px tall. Every set
   has four fields, including a kg/lb dropdown repeated on every set, plus its own "Log set" button.
   The client progress page is **10,574 px** tall because it lists "No observation" for every
   single day. Dates use the browser's `dd-----yyyy` picker. Messages is a list with a "Refresh"
   button, not a chat.
5. **Empty by default.** There is no demo data, so anyone shown the app sees zeros, "Choose a
   conversation" and blank panels. **This alone is enough to get a "meh".**
6. **Half migrated.** Only about half of the 56 templates use the new design pieces, and the
   most-used screens are still old markup. Those include the workout logger, messages, the program
   builder, nutrition, check-ins, progress and the clients list. Several still show the browser's
   grey default buttons ("Refresh", "Remove", "Publish and lock").

**What this means for sales:** the people we are selling to are Lebanon's top coaches. They are
Instagram-first personal brands, some with hundreds of thousands of followers. They judge software
the way their clients judge them: on how it looks and feels in the first minute. The first minute
of TB Gym today is an empty admin panel.

---

## 2. The quality bar: ten rules every screen must pass

1. **Answer "what should I do now?" before anything else.** The first thing on a screen is the
   decision or action, not a form.
2. **Speak coach, never system.** No internal words appear on screen (see the glossary in §6).
3. **People first.** Every client appears with a face (photo or initials avatar) and a name, never
   as a row of IDs.
4. **Numbers always carry context:** compared with last week, compared with the target, and in
   which direction. A bare "71.5 kg" is not allowed; "71.5 kg ↓ 0.3 this week" is.
5. **One primary action per screen.** Secondary actions go into menus, sheets or drawers.
   The client's plate (§5 M0) is navigation: off Today it does not count.
6. **Clients use phones.** Big targets, thumb reach, and at most one tap to log something done as
   prescribed.
7. **Show, don't list.** Trends are charts. History is collapsed by default. Never render a row per
   empty day.
8. **It must feel instant.** Skeletons instead of spinners, optimistic updates, live data with no
   "Refresh" buttons, and a native date picker never shown raw.
9. **Delight only at real moments:** a set done, a personal record, a week completed, a program
   finished. Nothing on ordinary taps. Small, quick feedback may answer an ordinary tap (a press, a
   tick, a ring, a rolling number; under 300 ms, never blocking, never repeating on its own); a
   celebration stays for a real moment (the owner, 2026-11-01).
10. **Empty states invite.** Every empty screen says what will appear there and offers the one
    action that fills it.

**Definition of done for a redesigned screen:** it passes all ten rules. It has been screenshotted
at 390 px and 1440 px on the demo workspace and compared side by side with the prototype (for the
screens it covers) and the reference board (§8), with no browser-default controls and no system
words left. If it looks plainer than the prototype, it is not done. It passes axe with 0 violations,
reflows at 200% text and shows no sideways scroll. Its Vitest and Playwright tests have been
updated.

---

## 3. Brand and visual system v2: one brand everywhere

The app adopts the brand the homepage already has. The Figma "Foundations" teal/grey palette is
retired.

| Role | Value | Use |
| --- | --- | --- |
| Ink | `#182d27` | Primary text |
| Forest | `#153d33` | Primary buttons, active navigation, coach sidebar |
| Deep | `#10302a` | Dark surfaces (workout player, dark theme) |
| Cream | `#fbfaf5` / soft `#f5f3ea` | App background |
| Lime | `#d9ed94` | **Signature:** achievement, active state, progress fill, highlights. Never body text. |
| Warm | `#f2b994` | Secondary accent: warnings, "ending soon" |
| Line | `#d9dfd1` | Borders and dividers |
| Muted | `#4f6057` | Secondary text |

Semantic success, warning, danger and info colours are re-tuned to sit on cream at AA contrast.

- **Typography.** IBM Plex Sans for the interface, with its Arabic sibling for RTL. Instrument
  Serif is kept for *moments* only: greetings, summaries, empty-state headlines. All metrics use
  tabular numerals. There is one type scale, with big confident display numbers for metrics
  (weights, streaks, compliance).
  - Settled in audit A14a (the owner's word of 2026-10-19). Every page title is IBM Plex Sans at
    600, the bold the build loads, at its siblings' size: a client's page `clamp(1.95rem, 7vw,
    2.4rem)`, a coach's `clamp(1.75rem, 4cqi, 2.125rem)`. A hero card's title and a check-in's
    question are bold sans too.
  - A moment sets its key word in the italic serif, as the prototype's "Morning, *Maya.*" does:
    Today's greeting for client and coach, "All caught up. *Nice.*" and a finished workout. A
    summary (a check-in sent) or an empty state's headline may stand in the serif whole.
  - The root font is IBM Plex Sans, so no page falls back to the device's own face; before A14a it
    named Inter, which nothing loads.
- **Shape and depth.** 12–16 px card radius, 10 px controls, two elevation levels and a 4 px
  spacing grid. Coach tables get a compact density.
- **Light and dark.** Every screen works in both. The workout player is always dark (gyms are dim,
  and it saves battery). Everything else follows each person's choice (§3.1).
- **Imagery.** Coach photos, client avatars, exercise media, and **cover photos on workouts and
  programs**: uploaded by the coach, or from a licensed library. Empty states get illustrations in
  one consistent style. Never AI-generated or stock "real" people presented as clients, coaches or
  testimonials.
- **Motion, in three layers:**
  - *Everyday UI:* Angular's native `animate.enter` / `animate.leave` for lists, cards, sheets and
    toasts, plus View Transitions between routes. Three durations (120 / 200 / 320 ms) and the
    homepage easing `cubic-bezier(0.22, 1, 0.36, 1)`. It costs no bundle size. Route transitions
    are turned **off** during a workspace switch or sign-out, so no previous-tenant snapshot flashes.
  - *Signature moments:* **GSAP**, lazy-loaded only on the routes that use it, for the moments
    people remember:
    - the workout card expanding into the player;
    - a set ticked, and the PR burst;
    - the rest timer;
    - the finish summary with count-ups and the share card;
    - chart draw-ins and number count-ups on Coach Today;
    - onboarding.
  - *Website:* GSAP ScrollTrigger for the homepage story, on the homepage only.
  - Everything respects reduced motion, and no animation blocks input.
  - *Built in the motion plan (W1 to W14, from 2026-11-02):* the Web Animations API
    carries the app's everyday layer and its signature moments through `core/motion` (the
    reduced-motion read, the `?motion=off` switch and `tb-motion-off` per row, `countUp`, `ring`,
    `drawLine`, `rise`, `pop`), with no GSAP in the app; GSAP stays on the homepage. Exercise demos (notes plan N9b4,
    MED-018) loop like a GIF, never without a stop: one pause holds for every clip, and a clip starts as its
    first frame for reduced motion, the switch (`N9b4` in `tb-motion-off` stops the clips alone) or Save-Data. The everyday
    press and page fade live in `_ui.scss`; Playwright runs with reduced motion by default and a
    motion spec opts in. Route view transitions wait for Angular's feature to leave developer preview.
    Coach Today hears the phone (W6): while its tab is in view it reads again quietly every 4 s (one a
    minute after fifteen idle minutes, 15 s after a failure, nothing while hidden), at once when a
    message lands, and a workout a client just finished arrives as a strip under the greeting and
    slides into the feed; the strip and the row slide on `grid-template-rows` (0fr to 1fr), never a
    height. The card opens into the player (W7): a plain tap on Today's workout link navigates inside
    a view transition that reveals the player from the card's rectangle (`clip-path`, 500 ms, the
    `.tb-player-reveal` rules in `_ui.scss`, beside the theme switch's), given up for a plain cut when
    the new page takes over 300 ms; the player's two chunks preload on idle once Today's reads settle,
    or on a press, and the player's parts rise once its read lands. A modifier click, reduced motion,
    the switch and a browser without the feature keep the plain navigation. Today's week bar (trainee fix plan
    CX14b2, the switch `CX14`): a pair done since the bar last drew in this app load fills over 320 ms, then the
    collars close with a small overshoot over 320 ms; a first draw, a reload, another day, an unchanged read and
    reduced motion draw it still. Since R7.2c the client dock's
    plate opens the workout through the same reveal (Today listens on the document; the page grows from
    the card, or the plate's box when no part of the card shows), and the plate moves in its own
    stylesheet behind the switch `R7.2` (`tb-motion-off = R7.2`): the press (0.97, 120 ms), a new look
    fading in (200 ms), and after the player the tick drawn (320 ms) with one turn (600 ms) or the arc grown
    from the last count drawn (600 ms); since the trainee fix plan's CX18 the rest day's dinner face turns over
    (600 ms) the first time it is drawn in an app load on its day and back when a look replaces it, a 200 ms
    cross-fade with reduced motion.
    Messages that move (W8): a bubble that lands live (sent from here, or a socket frame after the thread's
    first page) rises or slides in 12 px over 200 ms, the inbox row whose last line changed rises with it,
    Today's coach card rises 8 px with its Unread dot pulsing when a quiet read brings the coach's newer
    message, and the shells' unread marks tick through one rule in `_ui.scss` (the coach's pill on each
    change, the client dock's dot only when unread goes from none to some, R7.1b); the realtime sink is told
    which events are live, and a catch-up page moves nothing.
    Rings that sweep (W9): every progress ring (the kit's `app-progress-ring`, the meal plan's day rings,
    Today's week) binds its value to a custom property and the stylesheet transitions it (600 ms, `--tb-ease`,
    `@starting-style` for the first paint; Today's week through the registered `--progress`), the player's
    exercise bars are clipped to their share and grow the same way (W3 no longer scales them), and Today's
    greeting, week, card and tiles rise in as each lands, once per visit (`features/dashboard/today-moment.ts`).
    The share card in the hand (W10): on the finish summary the card's face follows the pointer (a mouse
    presses it down where it is, up to 12°, with a sheen under it; a finger or a held mouse drags it against
    a rubber band, shifting and turning it) and springs back when let go, on the Web Animations API in
    `features/share-cards/share-moment.ts`, the card itself listening since it never tilts; with reduced
    motion the card stays as it is.
    The barbell (W11): in the player, Plates in the exercise's tools row (and a tap on the target weight)
    opens the kit's sheet on the set's draft weight in the workout's unit, drawn as a bar loaded from the
    collar out on a fixed plate set (`features/training/plates.ts`, `plates-greedy-v1`, the 25 kg plate only
    where it saves a plate), the plates sliding on 60 ms apart and a leaving plate sliding off first
    (`plates-moment.ts`), with steppers to the next loadable weight, one tap to the lighter bar and the
    nearest loadable weights where none fits; a reading that changes nothing in the set, in place at once
    with reduced motion.
    Coach Today builds itself (W12): on the first successful read per app load its panels rise in reading
    order (`features/dashboard/build-moment.ts`, 18 px up, 320 ms, 40 ms apart, `power3.out`, six at most),
    once; a quiet re-read, Clients and back, and a workspace switch replay nothing, the greeting never moves
    and nothing counts; with reduced motion the page is as it was.
    Progress draws itself (W13): on the dashboard's first draw per visit the chart is revealed from the
    trend line's first day to its last (`features/progress/progress-moment.ts`, 1.4 s), the weigh-ins'
    dots appear under the edge, the averages and the soft area fade in after it, the training bars grow
    from their start (0.8 s, `power3.out`, 60 ms apart) and the weight counts up to the page's own string;
    a range tap fades the charts in over 200 ms; the plot is a slider (`ui/trend-chart.ts`) a finger, the
    mouse or the arrow keys scrub to read any day, for the client and for the coach on the client's page;
    with reduced motion the chart appears drawn and the scrub still reads.
    Coach polish (W14): Ctrl+K (Cmd+K) where the coach sidebar shows opens a palette over the page
    (`shell/command-palette.ts`, a CDK overlay loaded on the first press, no animation at all) that jumps to
    any page and, from two letters, to a client by name from the Clients read; Clients’ filter chips swap
    the rows inside a view transition that crossfades the list’s panel alone over 200 ms
    (`features/clients/rows-moment.ts`, the `.tb-rows-swap` rules in `_ui.scss`), a plain swap with reduced
    motion; a client’s row rested on for 700 ms with a mouse opens a hover card of its own week and plan
    line (`client-hover-card.ts`, 300 ms to close, hidden from readers, no pointer events).
- **Jitter** is a design tool, not app code. Use it for marketing motion: the homepage hero loop,
  Instagram reels coaches can post, and App Store preview videos. Export MP4/WebM. Pay for a month
  while making assets, then cancel.
- **The Founding coach badge** (notes plan N3b, PBL-009) is the kit's `app-status-pill` in the
  success tone reading "Founding coach", always with its line "One of the first coaches on TB Gym. Not
  a check of qualifications": no badge graphic, no motion, and never "verified", "certified" or
  "qualified" (`founding.words.spec.ts` reads the templates that draw it). It shows on the founding
  owner's Settings › Founding coach page, on their clients' Me card under Your coach while the server
  says it is earned and shown, and on the platform admin's billing pages (the Founding pill on the
  list, the Founding space panel, the badge's terms); never on Today, the sidebar, Clients or Team.

### 3.1 Theme customization (coach brand + personal mode)

Tokens are theme-ready from R1, so this costs little later.

- **Coach brand (per workspace):**
  - The coach picks a logo, a **brand colour** (sidebar, hero cards, dark surfaces) and an
    **accent** (buttons, rings, achievements).
  - They choose from curated presets, or pick any colour. The app then derives the tones,
    guarantees AA contrast (for example, dark text on a light accent), and keeps success, warning
    and danger colours fixed so meaning never changes.
  - Their clients see this brand everywhere, share cards included. The TB Gym brand stays on the
    website, sign-in and the coach's own billing.
- **Personal mode (per person):** light, dark or system, for coaches and clients alike, remembered
  on the account. Staff switch light or dark in the account menu (Dark mode, the owner's ask of
  2026-10-24): a sun eclipsed into a moon, the new mode spreading over the page from the switch (a
  view transition, none for less motion). Following the device stays in Settings › Appearance.
  After Dark mode the menu has a group headed TB Gym (notes plan N2, decision 23): "TB Gym website"
  opens the homepage inside the app at `/about`, and "What changed" opens `/changelog` inside the
  coach frame. Owners and coaches alone have this menu, so clients are not sent there.
- **Safety:**
  - Only validated colour values and a logo through the existing media pipeline (scanned,
    tenant-scoped). No custom CSS or fonts.
  - The brand is a workspace setting with the usual tenant rules and audit.
  - A preview shows the result before saving.
- **When:**
  - The tokens are built this way in R1.
  - Personal light/dark ships with the client app (R2).
  - The coach brand settings screen ships with the coach core (R3), so founding coaches see their
    own brand in the demo.
  - Built in R3.5a: Settings › Brand (`/workspace/brand`, owner only) with the four looks or the
    coach's own two colours (a swatch opens the device's picker, a field takes a typed colour), a logo
    (PNG or JPEG up to 5 MB, shown on a white tile), a preview of the sidebar and a client's Today in
    light or dark, and a note when a colour is adjusted to stay readable. Saved, the brand paints the
    whole app for staff and clients from the first frame; the logo replaces the space's initials in
    the sidebar and the coach's initials on the client's Today. Billing keeps TB Gym's colours.
    Screenshots: `docs/design/r35a-*.png`.
- **Prototype:** the live prototype (§8) already shows four coach brands, a custom colour picker,
  and light/dark.

---

## 4. Frontend foundation (senior engineering decisions)

- **Keep:** Angular 22, standalone components, Signals, lazy routes, SCSS with CSS custom
  properties, logical (RTL-safe) CSS, and the existing Playwright + axe + Vitest setup.
- **Add three packages:**
  - `@angular/cdk`, for overlays (menus, sheets, dialogs), drag-and-drop (program builder
    reordering), virtual scroll (long lists) and a11y utilities.
  - `@angular/aria`, stable in Angular 22: headless, accessible combobox, listbox, menu, tabs and
    toolbar. We style it and it handles keyboard and screen-reader behaviour.
  - `gsap` (free for commercial use, all plugins included), lazy-loaded per route for the
    signature moments in §3. About 25 KB compressed for the core. It is never in the initial
    bundle.
- **Rejected:**
  - Spartan/shadcn + Tailwind: a second styling system, a migration of all 56 templates, and the
    generic "shadcn look".
  - Angular Material / PrimeNG: heavy, and they look like every other admin panel.
  - Chart.js / ECharts: hard to brand, heavy, weak RTL control.
- **Charts:** a small in-house set of SVG chart components (sparkline, trend line with a weekly
  band, bars, progress ring, before/after slider). If the maths grows, use the tree-shakable
  `d3-scale` / `d3-shape` modules only. Every chart has a text or table equivalent for screen
  readers.
- **Component kit v2**, built once in `src/app/ui`, used everywhere, and shown in the lab:
  - Shell and navigation: `AppShell` (coach sidebar / client dock, R7.1b), `PageHeader`, `Tabs`,
    `SegmentedControl`.
  - Surfaces: `Card`, `StatTile` (value + delta + sparkline), `Sheet` (mobile bottom sheet),
    `Dialog`, `Drawer`, `Menu`, `Tooltip`, `Toast`, `Disclosure` (every fold, critique B2b).
  - Controls: `Button` set, `IconButton`, `Input`, `NumberStepper`, `Combobox`, `DatePicker` and
    `DayStrip` (never a raw `<input type="date">`), `Checkbox`, `Switch`, `FileDrop`.
  - People and status: `Avatar`, `AvatarStack`, `StatusPill`, `Badge`.
  - Data: `Table` (sortable, sticky header, turns into cards on phones), `ActivityFeed`,
    `Timeline`, `EmptyState`, `Skeleton`.
  - Charts: `ProgressRing`, `Sparkline`, `TrendChart`, `BarChart`, `PhotoCompare`.
  - Chat: `ChatThread`, `Composer`.
  - Workout: `SetRow`, `RestTimer`.
- Built in R5.2b: `DateField` (the `DatePicker` above, `ui/date-field.ts`) with its calendar maths in `ui/calendar.ts`
  (a day is a `YYYY-MM-DD` string, every step in UTC). Its value is a calendar day, never an instant. `today`,
  `min`, `max` and `firstDay` are inputs; messages come through `errors` as `app-field` takes them. Since the
  trainee fix plan's CX45b2 its button writes the day as `houseDay` does ("Wed 2 Dec", or "3 Nov 2025" in another
  year than its `today`'s), and each day of its calendar is read aloud day first ("Wednesday 2 December 2026").
- Built in R5.3a: `DateInput` (`ui/date-input.ts`), the typed date for a day a person knows by heart (a birth
  date): three labelled boxes in one `fieldset` (day, month, year; GOV.UK's pattern), numeric keypad, all three
  marked invalid with the message in words (the screen's submit then focuses the first). Its `value` is `''` or a real
  `YYYY-MM-DD`; `status` says `empty`, `incomplete`, `invalid` or `valid` so the screen decides what to do with
  a half-typed date. The browser's date input stays off every redesigned screen. Since the trainee fix plan's
  CX07a the boxes read any script's digits (Arabic-Indic, Persian, full-width; `ui/ascii-digits.ts`, which the
  time input shares) and drop anything else at once; a box moves on once it holds all it can (a day at its second
  digit or a first digit of 4 to 9, a month at 2 to 9), at a space, "/", "." or "-", and a digit that cannot follow
  goes on into the next box, so a date typed straight through on a number pad lands as typed; a box moved into
  has its digits selected, keeps them under a separator, and a digit typed in front of a full box goes on as one
  typed at its end; deleting, Tab and autofill never move. A whole date pasted into one box spreads across the three, day first. `missing` names the
  empty boxes and a short year beside `status`, and `touched` waits until the group is left.
- Built in R6.1a: `UiSheet` and `UiDialog` take `mode: 'light' | 'dark'`, which starts that mode's tokens
  on the overlay pane. A sheet over a screen that is always one mode (the workout player) then matches
  it; without the option a modal follows the person's mode.
- Built in audit A12b: `FormSummary` (`ui/form-summary.ts`), a form's one `role="alert"` summary, in the
  form from its first render, out of sight while empty, the tinted box when a submit is refused, and
  focused on a server refusal. The sheet and dialog forms of clients, nutrition, training, progress and
  intake use it, with the intake steps and Notification settings; rules in `ARCHITECTURE.md` §8.
- Built in audit A13b: `drawnTogether` (`ui/drawn-together.ts`), so a page whose parts land separately
  shows its skeleton until all have answered (or a part is 1.5 s late) and then draws them in one frame,
  rather than letting each push the others down (rule 8). The client's record, its Overview and Training
  tab, the client's Today and the Progress tab's fold use it; the launch screen draws the empty frame of the
  shell the device last showed. Rules in `ARCHITECTURE.md` §8.
- Built in audit A13c: `PagedSearch` (`ui/paged-search.ts`), a library list searched and paged on the
  server: the first page the screen read once, a search once the typing pauses for 250 ms (a chip at once),
  the rows before it kept until the newest answer lands, and Show more. The program builder's, Edit weeks'
  and the meal-plan builder's libraries use it, with "Search by name or tag…" as the exercise box's hint, as
  on the Exercises page. Rules in `ARCHITECTURE.md` §8.
- Built in audit A14a: the kit's select and time, so no screen draws a browser picker (§2 rule 8).
  - `UiSelect` (`ui/select.ts`): a field whose button names the choice and opens the options as a
    list in the page's flow, as `DateField` opens its calendar, so a sheet never clips it. It takes
    the W3C select-only combobox's keys, typed letters included on the closed button, and binds as a
    signal or a form control. A press outside closes it. With nothing to choose it stays focusable,
    marked unavailable, so a refused form can still bring focus to its reason.
  - `TimeInput` (`ui/time-input.ts`): a time typed on the 24-hour clock with a number pad. "2200",
    "7.30" and "10pm" become 22:00, 07:30 and 22:00 as soon as the box commits them (Enter, a change
    or leaving it), in any script's digits.
  - `npm run lint:styles` refuses a `<select>` and a date or time `<input>` in any template; since
    audit A14b rebuilt the two coach check-in pages, nothing is excused.
- Built in critique B2a: the modal footer and the menu overlay.
  - `ModalFooter` (`ui/modal-footer.ts`): a sheet's or dialog's actions are written once after its
    form as `<ng-template appModalFooter>`, and `ModalSurface` draws them in a footer outside the body
    that scrolls: the surface colour, a top hairline, the safe-area padding, and a soft shadow while
    there is more to scroll to. No bar covers the body's last line or runs beside its scrollbar. A
    submit button there names its form (`[attr.form]="formId"`, from `modalFormId`); outside a modal
    the actions stay where they are written. `EntryActions` and `UiConfirm` use it, as do Start and
    Renew plan, Record payment, Assign program, Update maxes, Build next block, the product,
    invitation, intake, exercise, food, legal and platform sheets, the plan and program dialogs, Leave,
    and the builders' picker and publish sheets. A sheet is as wide as the overlay, never `100vw`.
    Since the trainee fix plan's CX47c1, on a narrow surface at large text (under 17.5rem: every phone at 200%
    text, none at 100%, never a laptop) the header puts the close button on a line of its own at the end and the
    title, capped at a tenth of the surface's width, across the whole width under it, so no title word breaks.
  - `UiMenu` keeps its inputs, keys and focus and draws its list through a CDK connected overlay: a
    popover in the top layer, placed just after its button so Tab and the page's mode carry on from
    it, which no scrolling box, card or open sheet can clip. It opens below its `align` edge, else
    below its other edge, else above, 8 px from the window's edges, pushed inside them only when
    nothing fits; it follows its button when anything scrolls and closes once the button has scrolled
    out of sight. Specs find an open menu's items with `menuChoices` (`src/testing/dom.ts`).
    Since critique B9 an item with `href` is a real link to an outside page, opened in a new tab with
    `rel="noopener noreferrer"` (the exercise card's "Watch on YouTube"); the menu closes as it opens.
- Added by the trainee fix plan's T9c: `UiConfirm` takes `tone="danger"` for an answer that takes something away
  for good (Discard workout, Remove workout): the answer that acts is outlined in the danger colour, never filled,
  so neither answer looks safe; every other confirmation keeps the filled look (no kit-wide danger button, L24).
  Two dialogs before a step that cannot be undone fill the safe answer and outline the one that acts in the danger
  colour, each in its own component: closing the account (T2b) and, in TB Gym's own space, leaving TB Gym (CX03b).
- Built in critique B2b: the fold, the sidebar on short windows, and Cards / List.
  - `UiDisclosure` (`ui/disclosure.ts`), the one fold: a native `<details>` whose 44 px row holds the
    label, an optional hint and count, and the kit's chevron at its end, turned over while open (200 ms,
    none for less motion); the browser's triangle is hidden in every engine, the row has a hover fill
    and its focus ring inside it. Its content, `<ng-template appDisclosureContent>`, is made on first
    open and kept; `[(open)]` lets a screen open it when a field inside is refused. `variant="panel"`
    draws a card whose body opens under a hairline. Every fold of the app uses it (thirty in October
    2026); specs find one with `fold` and open it with `toggleFold` (`src/testing/dom.ts`).
  - The coach sidebar under 760 px of window height (nine rows, Team included, need about 741 px at full
    spacing; the plan said about 700 for eight): groups 16 px apart, rows 36 px, labels 4 px above their
    rows, the sidebar's padding and gaps 16 px, the space's name on one line; under about 640 px the
    group labels are hidden from sight only. Where it still scrolls, the bar is thin and drawn for the
    dark green, its gutter kept.
  - `SegmentedControl` options take an `icon`, drawn before the word, never instead of it. The exercise
    library's Cards / List is one, with the new `grid` and `list` glyphs.
- Built in critique B4a: `Tag` (`ui/tag.ts`, `app-tag`), a reason with its count in the warning tone, "2
  check-ins to review": with a `link` a link with a 24 px target and the kit's focus ring, without one the same
  look where the reason is only named. A state that is not a reason to act stays a `StatusPill`.
- Built in notes plan N5 (decision 19, option 4E): the `Button` set's fifth look, `variant="link"` on a button
  or a link: the text look's ink (`--tb-accent-ink`), underlined at 0.2em, the stronger ink on hover and press and
  never a fill, and words that wrap start beside a leading icon rather than centred; the 40 px height, the focus
  ring and the disabled look stay. "How these statuses work" (the new `info` glyph before its words, outside its
  name), "See this month and last" and the feed's "Show all" take it; the app's other text buttons keep the text
  look.
- Built in the trainee fix plan's CX13b1: `WeekBar` (`ui/week-bar.ts`, `app-week-bar`), the week's barbell, named so
  because §5 M0 calls the dock "the client's bar". A plate means one session: each planned session is a pair of
  outlined plates (the accent ink, on the page's ground), one on each sleeve, at most seven; the collars stay open.
  The drawing is an `aria-hidden` SVG scaled by its viewBox; the days are text under it, each day's first letter in
  the muted ink, a chosen one circled in ink, a session's letter (A, B…) under its day. Pickable, the letters are
  buttons named by their day with `aria-pressed`, one tab stop that the arrows move (mirrored right to left), 44 px
  where seven fit and 40 px on a 320 px phone, in a row centred on the shaft where seven fit and wrapping at 200%
  text. A new pair pops in (`Motion.pop`). It reads no `window` or `dataset`, so a build-time render draws it. Shown
  in the lab, bare and pickable; CX14b extends it in place. Since CX14b2 it also takes a week's `standing` (Today's):
  each pair planned (the control line), today's (the accent ink, its letter underlined) or done (filled), the collars
  shut once the standing is reached, a line and a hidden list of the days under it, and projected content beside the
  line (Today's options menu); its styles moved to `week-bar.scss`.
- Built in R6.2a: two more packages, `@angular/platform-server` and `@angular/ssr`, pinned to the
  installed Angular version, for one thing only: the production build renders the homepage as finished
  HTML (`index.html`) and keeps the plain shell as `index.csr.html`; there is no Node server. nginx serves
  the homepage for `/` alone, and the shell when the sign-in cookie is present, so a deep link never
  shows the homepage first. The browser hydrates the page in place (incremental hydration and event
  replay off: their inline scripts would break the CSP). `ng serve` renders `/` on request the same
  way, without nginx's cookie rule; the `built` Playwright project checks a real build and those rules.
  Details in `ARCHITECTURE.md` §8.
- Built in R6.2b: the homepage is one week of coaching told from both sides with the real app on the
  Atlas demo. `features/home/`
  is the page: `home-week` (the hero, the seven chapters and the stage of two screens), `home-inside`
  and `home-closing`. The stage stays beside the chapters only on a wide screen for a reader who has
  not asked for less motion (`$wide-story` in `_home-shared.scss`, the same query `HomeWeekMotion` asks
  the browser), and only then is GSAP loaded, as its own chunk, for ScrollTrigger to time the chapters;
  everywhere else the chapters stack with their own pictures and the stylesheet's scroll timelines
  reveal them. The whole page is in the built HTML (no `@defer` left). The pictures are AVIF with a
  WebP fallback, made by `scripts/home-screens.mjs` from demo screenshots (sharp, installed outside
  the repository). For the first paint on a phone: the two Latin IBM Plex files are subsets
  (`public/fonts/ibm-plex/README.md`), `scripts/inline-home-styles.mjs` puts the global stylesheet inside
  the built homepage, on a phone the hero's copy owns the first screen and every picture waits for the
  reader, and `public/robots.txt` answers crawlers instead of the shell.
- Built in R6.2f: the premium homepage from the R6.2d mockups. `features/home/` is `home` (root),
  `home-header` (sticky, takes the tone of the section under it, a menu on phones), `home-hero`,
  `home-week` (four stages, the Mon–Sun strip as chapter label, a panel of two slots keyed on
  `data-stage`), `home-rows`, `home-who`, `home-finale`, with the words in `home-content.ts` and the
  pictures in `home-pictures.ts`. `HomeMotion` loads GSAP with ScrollTrigger, Flip and SplitText as
  one chunk under `WIDE_STORY` only: one pinned panel for the week, Flip between compositions,
  masked line reveals after the fonts load; phones and reduced motion get the finished page from the
  stylesheet. `/changelog` is the second pre-rendered route, read from `src/content/changelog.md`
  at build time (`angular.json` `loader`); the homepage prints its newest date. Three faces were
  added as Latin subsets: Plex Medium (headlines at weight 500), Plex Mono Medium (eyebrows,
  captions, the day strip) and the upright Instrument Serif (numerals). `scripts/home-screens.mjs`
  (R6.2b) is gone; `scripts/home-pictures.mjs` (R6.2d) makes every picture. Details in
  `ARCHITECTURE.md` §8.
- Built in R6.2g: `home-talk`, the Talk-to-us form between the audience split and the finale (the
  hero's and finale's quiet links and the gym story's button lead to it), on a new backend module,
  `TB.Gym.Modules.Website` (ADR 0037). `core/website/` holds `WebsiteSettingsStore` (the WhatsApp
  link and the analytics script, asked for once per visit in the browser by the homepage and, for a
  visitor, the changelog, the sign-up page, `/train` and its form) and `WebsiteAnalytics` (Plausible
  from this origin, through nginx's `/stats/`, no inline script, for a visitor alone, counting the
  website's own pages alone: those three since notes plans N1 and N2, and `/train` with its form since
  the trainee fix plan's CX23b). The pre-rendered homepage holds the form and never the script; `check-prerender.mjs`
  and the `built` project check both.
- **Retire:** the pre-foundation palette and globals in `styles.scss`, the `--accent/--surface`
  legacy variables, and every browser-default button. The migration is finished when a lint check
  finds no legacy variable and no unstyled `<button>`.
- **Budgets:** initial bundle under 520 kB. New libraries load only on the route that uses them.
  Images are AVIF/WebP, with no layout shift.
- **Installable app (R2):** a web app manifest, icons, a splash screen and an install prompt for
  clients, so TB Gym opens from the home screen without browser chrome. People see it as an app,
  not a website. Wrapping it for the App Store and Google Play with Capacitor is a later,
  separate decision.
- Built in R2.5c: `manifest.webmanifest` (standalone, starts at sign-in, cream launch colours), the
  "TB." icons (standard, maskable and iPhone) and a branded favicon, all made by
  `scripts/make-app-icons.mjs`. An installed app draws a launch screen from `index.html` until the
  script arrives, and the app draws the same one until the session answers, instead of a bar saying
  "Checking session" (since audit A13b, for a person signed in on the device before, the empty frame of
  the shell it last showed). `InstallPrompt` is created at start-up, because Chrome announces an
  installable page once and only to a listener already there. It feeds an install card on Me and a dismissible
  banner on Today (gone for a month after "Not now"): an Install button where Chrome offers one,
  Share-menu steps on an iPhone or iPad, nothing inside the installed app. Since the trainee fix plan's CX29b2 the
  banner is a coach's client's alone (at Today's foot); TB Gym's own space offers the app once, at a trainee's first
  finish (M2). Every card's iPhone steps are iOS 26 and 27's, one set for every iPhone since a page cannot read the iOS
  version reliably: "Tap ⋯, then Share" (the ⋯ and Share marks beside the words, ⋯ heard as "More"), "Choose Add to
  Home Screen", "Keep Open as Web App on", "Tap Add", and under them, quieter, "If you see a Share button in the bar,
  tap it instead of ⋯." (the Bottom and Top tab layouts). On a card under 18rem (200% text on a phone) the heading
  stays beside the icon and the steps run the card's width.
- **No service worker, on purpose.** Chromium reports the page installable without one (checked with
  its own installability errors), and nothing is cached, so a client's health data and a coach's
  client list never sit in an offline cache. Nothing about a person is kept in browser storage either but by the phone
  rule (CLI-019, trainee fix plan CX08b): kept under the account, past the browser only for a trainee who stays signed
  in (and the sets waiting for a signal, for anyone who stays signed in, CX34b1, sets added or removed in a workout of
  one's own among them since CX34b3), and wiped at sign-out. A trainee's password page offers "Keep me signed in on this phone", ticked, with "Not your
  phone? Untick this." under it; sign-in's "Keep me signed in" starts ticked, with the same line, on a phone that holds
  the mark, and its button reads "Getting ready…" until the app is live. At `/` such a phone, with nobody signed in, is
  greeted once the app is live by a "Welcome back." bar floating over the window's foot ("Open my week →" to sign-in, since CX14b,
  Hide), and the reset page reads its link ("Checking your link…") before it asks a password. Not built: iPhone startup images (iOS shows its own
  launch screen until the page paints; not tested without a device), push and opening the app with no signal. Pages and
  reads are still never cached; the one thing the phone keeps until TB Gym has it is the sets logged and not yet received
  (TRN-059, ADR 0050, CX34b1), sent from any page once one loads (CX34b2).

---

## 5. Screen-by-screen specification

Each screen gets its **job**, what it **shows**, and what gets **removed**. Where new data is
needed, the backend work is named. It follows `AGENTS.md`: it is read-only, tenant-scoped, and
limited to the coach's assigned clients.

### Coach (desktop first, works on tablet and phone)

**C0. The coach's dock: alive, folding, and a phone without a Close button (R9)**
- The owner, 2026-11-25, on the canvas "TB Gym screens" (https://claude.ai/artifact/AeZBifCtxWZqg7zRexgU5t, the
  row "Coach: alive, folding, no Close button"): the coach's sidebar should come alive like the client's dock,
  fold instead of standing still, and the phone should lose its Close button. Of the frames shown, the owner
  took ("ok yea do it") the laptop dock floating, phone option A (a dock of the coach's own) and the dock
  folded by default below 1280 px. Options B (the plate fans the places out) and C (the menu button turns into
  the fold mark) were not taken. The two frames' source, with every size, colour and drawing, is committed as
  `docs/design/r9-coach-sidebar.dc.html` and `docs/design/r9-coach-phone-dock.dc.html` (the canvas's format:
  read them for values; they play only on the canvas).
- **Where the shell lives.** `app.ts` imports `CoachShell`, so the whole coach chrome is in the first download
  (515.45 kB of the 520 kB limit since R8.1a). It becomes a lazy file of its own, as the client's bar did in
  R7.1a: `@defer (on immediate)`, the launch frame (`.frame-sidebar`, `.frame-topbar`) as its placeholder, the
  same frame with "The menu couldn’t be loaded." and Reload as its error, and its file fetched early when this
  device last drew the coach shell. Everything R9 adds lives in that file or in later ones.
- **The laptop dock (1024 px and wider).** The sidebar floats: a night dock (`--tb-night`) 12 px in from the
  window's inline-start, top and bottom edges, radius 24, with the client dock's hairline edge in dark mode and a
  soft shadow in light. It is night in every coaching space, as the client's is; the space's own colour stays in
  its tile and its accent. The brand row (tile, name, "on TB Gym") stays at its top and the identity at its foot;
  on a short window only the places between them scroll, as now (critique B2b).
- **The places, drawn.** Each place has a 24 px drawing in the client dock's hand, with one part in the accent:
  Training, Nutrition and Messages are the dock's own; Clients (two people, the second in accent), Check-ins (a
  board with an accent tick), Products (a tag with an accent hole), Team (three people, the middle one in accent)
  and Settings (two sliders, one accent knob) are new and drawn the same way (the frames hold the paths).
  `app-icon` leaves the sidebar. Today is not a row: it is the plate. The three group headings stay.
- **The current mark.** A 3 × 22 px accent bar on the dock's inline-start edge beside the current row (beside
  the plate on Today), sliding to the new one when a navigation ends (300 ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`;
  it jumps under reduced motion). The current row's label is white on a faint accent ground; the others are
  `--tb-on-brand-soft`. `aria-current` keeps today's rule (`page`, or `true` for a section).
- **The coach's plate.** At the top of the dock, under the brand: a lime disc, 60 px open and 44 px folded,
  holding the number of clients who need the coach today, Coach Today's own count (the distinct clients in its
  queue, `needsCount`). Beside it, open: "4 clients need you" and "Next: Maya’s check-in" (the queue's first row:
  whose and what, in Today's own words for that kind). At zero: the tick on night, "All clear" and "Nobody is
  waiting on you"; when the count reaches zero while the coach watches, the tick draws and turns once (the client
  plate's moves; none under reduced motion). While the count is not known, or its read failed, the plate is
  bare: never a stale or a made-up number. It links to Today (`/`) and is named "Today: 4 clients need you" or
  "Today: all clear".
- **Live marks.** Messages keeps its unread count and W8's tick. Check-ins shows how many check-ins wait for a
  review: the sum of the queue's `CheckInToReview` counts (an item with no count is one). Open, both are the
  count chip at the row's end; folded, a 10 px dot on the drawing, with the number in words for a screen reader.
- **Folding.** A 28 px round button (a 44 px target) on the dock's inline-end edge, centred top to bottom, with a
  chevron that turns, folds the dock into a 72 px rail: drawings only, the plate as its number, chips as dots,
  headings as short rules, the identity as its avatar. A folded place shows its name, and its count, in a night
  tag beside it on hover and on keyboard focus. `[` folds and opens the dock while focus is not in a field, with
  no modifier key, and not while a dialog or the palette is open. The width moves over 320 ms on the same curve
  (at once under reduced motion) and the page's column follows. The choice is kept on this device
  (`localStorage`, read and written in try/catch, never needed for a page to work); with nothing kept, the dock is
  folded below 1280 px wide and open from 1280 px. The button says "Fold the sidebar" or "Open the sidebar" and
  carries `aria-expanded`.
- **The phone (below 1024 px): a dock of the coach's own.** The Menu button and its dialog, Close button and all,
  go. A floating night dock stands at the foot of every coach page, shaped like the client's (R7.1b: 12 px in from
  the sides, 14 px above the edge plus the safe area, 66 px tall, radius 24; a sticky see-through host that
  publishes its height): Clients, Check-ins, the plate (Today, rising above the dock as the client's does),
  Messages and More, each with its drawing, the client dock's accent bar under the current one, and the dots as
  above. More carries a dot while notifications are unread.
- **More.** More grows the dock upward into a sheet (380 ms; at once under reduced motion): a handle, then tiles
  for Training, Nutrition, Products, Team (the owner's), Settings and Notifications (with its count), then the
  coaching space (switch, for a person in more than one) and the account (password and security, dark mode, the
  TB Gym website, What changed, the platform admin's pages, sign out): everything the top bar's two menus held.
  More's three dots turn into a chevron. The sheet folds back by More again, by the page behind, by the handle,
  by Escape and by Back, never by a Close button. While open it is a modal sheet: focus moves into it and stays
  there, the page behind is inert, and focus returns to More when it folds. With More in place the phone's top
  bar goes; a laptop keeps its top bar (coaching space, notifications, account).
- **The coach's day in one place.** `CoachDayStore` in `core/`, per coaching space and session, built like the
  client's day store (R7.2a): on Today the page hands it what it drew, in the frame it is drawn, and the store
  reads nothing; elsewhere, once the plate asks, it reads `GET /api/coach-today` itself and maps it with Today's
  own functions; then again by Today's quiet rules (shown again more than a minute after the last read, and
  Today's live timer while shown) and when a navigation ends more than 30 seconds after its last read, so a review
  or a reply made elsewhere shows on the plate within half a minute. It is forgotten in the turn the space
  changes or the session ends, a late reply is dropped, and nothing is kept on the device. No endpoint is added.
- **What stays.** Every destination, its route, guard and selection rule (`coach-navigation.ts`), the owner's
  Team row, a coach's Settings link, Ctrl+K's palette on a laptop, the skip link, the top bar on a laptop, and
  every authorization on the server (the shell is presentation only).

**C1. Coach Home, renamed "Today"**
- Job: "Who needs me right now?"
- Shows:
  - A greeting with the date.
  - An **attention queue** ranked by urgency, each row with a one-tap action: check-ins waiting
    for review, unread messages, renewal requests, plans ending within 14 days, weeks not shared,
    clients who missed two or more sessions, and new clients with no program.
  - An **activity feed** in human sentences, with face, time and PR badges.
  - A **this-week completion** bar chart.
  - Three stat tiles: active clients, completion this week, and plans ending soon.
- Removes: the "0" counters and the static "Build a training block" cards.
- Backend: an attention-and-activity read endpoint.
- Built in R3.1 as `GET /api/coach-today` (CLI-018, TRN-021): the ranked queue, each item with its
  client, coach and what its action needs (the check-in's assignment, the conversation, the
  enrollment, the program block); the newest 20 finished workouts with their PRs and sent check-ins
  of the last 7 days; this week's sessions done and scheduled per day; and the counts for the tiles.
  Numbers come as counts with dates, so the screen phrases "26 of 49 so far" itself.
- Built in R3.2 at `/` for staff (the sidebar's first entry is now "Today"):
  - The greeting, by the workspace's hour and date, says how many clients need the coach. "Find a
    client" and "Invite client" sit beside it.
  - Three tiles: Clients (with the faces waiting), sessions done this week ("10 of 27", "15 were due
    by today") and plans ending in 14 days.
  - The queue keeps the server's order, one row per item: face, sentence, tag and one action. Only
    the first action is filled. Review opens the client's check-ins, Reply opens that conversation
    (`/messages?conversation=`), Renew plan opens Service with `?renew=` and the rest open the
    client's training. An Owner sees "Coached by …" on a team member's client.
  - The feed shows the newest six with "Show all".
  - The week is drawn as bars, with a hidden table for screen readers.
  - An empty workspace gets one "Invite your first client" card instead of zeros.
  - Audit A8 (the owner's decision of 2026-10-19): a new client with no plan has a row, "Rana Khalil joined ·
    Today · no plan yet" with Start a plan (Service with `?action=start`); the greeting says what it counts,
    "11 clients have something for you today, listed under Needs you".
  - Coach Today follows dark mode; the client's Today at the same route does too since its dark
    pass in R5.4b.
  - Screenshots on the Atlas demo: `docs/design/r32-coach-today-*.png`.
- Critique B4b (CLI-020; decided overnight on 2026-10-29, for the owner to
  confirm): the tiles and the week's bars are gone. From the top: Needs you as before, This month beside it
  (money received, one line per currency with its payments, "Received from your clients" for a coach and "Received
  by your coaching space" for the owner; "9 of 12 clients" with a plan running today; the owner's Coaches, You
  first), then Plans ending soon (Renew, or Record payment for an unpaid renewal; Message only where the caller may
  message) beside Ended, not renewed (Renew or Record payment, "Asked to renew on …", and the owner's End coaching
  through the release dialog), then "What your clients did · Last 7 days", five rows then Show all. Below 48rem of
  window the feed sits under Needs you in the kit's fold with its count, drawn once.
- Critique B10d (SUB-018, for the owner to confirm): **This month** at `/month` (`features/month`), opened by "See
  this month and last" at the foot of Today's This month, with Today lit in the sidebar, whose rows stay as they
  are. "Your coaching space" for the owner, "Your numbers" for a coach, "October so far": money received, one line
  per currency with its payments and last month's, then 1-on-1 sessions held, coaching plans sold, session packs sold,
  clients started and clients ended, each with last month's beside it and no percent. With someone to tell apart
  the owner has By coach: a table with a Total, one month at a time by the switch above it, each coach a small card
  under 54rem of its own width, and anyone who left the team marked, their numbers kept. "How these are counted"
  folds what each number means, and nothing is called profit.
- Notes plan N10a (CLI-018 v7; the owner's word of 7 Nov 2026, decision 19's note): maxes to review are gone from
  Needs you, a client's page, the Messages client panel and Clients, with Review maxes, the Maxes to review chip and
  its line in "How these statuses work"; for a client between programs Needs you reads "Sara Mansour has no program
  running", "Joined Sun 1 Mar" and Assign program.
- Notes plan N6d (CLI-018 v8; decision 21, the coach's weekly homework): weights to apply come last in Needs you,
  "Maya Fakhoury has 3 lifts ready to step up" ("has 2 weights to apply" when one keeps last time's weight),
  "Next workout tomorrow", the Weights tag in the share tone and Review weights, which opens the client's Training at
  Weights to apply; never Needs attention. The Clients row carries it as a tag, a client's page and the chat's panel
  as a row, and "How these statuses work" gives its line.
- Notes plan N9d2 (C8; CLI-013, CLI-020, ADR 0026 as N9d1a and N9d1b built them): an owner's Today lists the clients
  waiting for a coach first, each with Choose a coach (the client's Service & access, `?action=coach`); an item about a
  client the owner does not coach names who follows up and opens the client's page; a client the owner does not coach
  shows Overview and Service & access only, with a line on why the rest is their coach's.
- Trainee fix plan CX02b1 (D14; CLI-018 v10, CLI-020): in the house alone, a trainee's open ask for a plan joins Needs
  you. "Lina Haddad says they've paid" · "Said 2 hours ago · asked yesterday" · Book plan, first of all, with the tag
  Payment; "Omar Nassar asked for a plan" · "Asked 3 days ago · no money said sent yet" · Open ask, after a new client
  with no plan, with the tag Plan ask; both in the renewal's tone, naming no coach and never "Waiting for a coach",
  and any staff member acts on them, the Owner on a team member's trainee too. Both open Service & access at `?ask=`:
  the booking sheet once the money was said sent, else focus on that ask under Asks for a plan, and the address loses
  the parameter. The coach's plate reads "Next: Lina's payment" and "Next: Omar's plan ask"; "How these statuses
  work" gives the two lines in the house only.
- Trainee fix plan T15b (D15; CLI-020, SUB-018): in the house, This month adds "Trainees: 300 · Free 280 · Pro 15 ·
  Max 5" under Active clients, the caller's own trainees for a Coach, today's count; a tier with nobody is left out
  and a blocked trainee is in the total alone. The coaching numbers stay as they are, trainees included. `/month`
  gives the same line under its counts, not beside last month's, says how it counts, and is not the empty page
  while it holds trainees.
- Trainee fix plan CX23b (CLI-030, L34): in the house, the Owner's `/month` gives "New trainees, week by week" on a line
  of its own under the trainees' line, to First weeks at `/month/first-weeks` (Today lit, Back to This month), drawn as
  This month is: a row a house week, newest first, "Week · Joined" and six counts, "3 so far" while one still runs,
  "Fewer than 5 joined" or "Nobody joined" across a quiet week; a table while it fits and a small card a week under
  56rem of its own width; "How these are counted" folds six lines; no percentage or chart. Nobody else sees the link,
  and the address typed in another space is the not-found page.

**C2. Clients**
- Job: "How is everyone doing, and who is slipping?"
- Shows:
  - Avatar, name and goal.
  - A status pill (On track / Needs attention / Paused / Ending soon).
  - Last activity ("Trained 2 h ago").
  - A 7-day completion sparkline and the plan end date.
  - Filter chips: Needs attention, Ending soon, Paused, New. Plus search.
  - Card layout on phones.
- Removes: the phone-number column, the "Onboarding: Not started" noise and the "Open profile"
  link column (the whole row is the link).
- Backend: a client-list projection (last activity, 7-day completion, plan end, attention flags).
- Built in R3.1 as `GET /api/clients/overview`: per client the status (the four pills plus "No
  active plan" for an ended, unpaid, not started or blocked plan), the plan's state and last day,
  goal, join date and "new", the attention kinds, last activity (workout, check-in or weigh-in) and
  sessions done and scheduled for each of the last 7 days (null when training is not in the plan).
- Built in R3.3a at `/clients`, from that read alone:
  - One row per client in the server's order: face, name, goal, the status pill with why ("Check-in
    to review · Week not shared"), last activity ("Trained 2 hours ago"), a 7-day strip with "3 of 4"
    (or "Training not in plan") and the plan line ("Plan ends in 9 days" in the warm colour within
    14 days). The name's link covers the row, so a tap anywhere opens the client.
  - Columns from 960 px of content width, cards below. An Owner sees "Coached by …" on a team
    member's client.
  - Chips All, Needs attention, Ending soon (also a client whose plan ends soon but who needs
    attention for something else), Paused (the plan) and New, with counts; the chip is kept in
    `?show=`. Search covers names and goals, ignoring case and accents.
  - Former clients (`/clients/former`, Owner) use the same rows: how and when coaching ended, and why.
  - Audit A8 (the owner's decision of 2026-10-19): a client who never finished their profile carries a quiet
    "Not set up yet" chip beside the status pill; it is not a column and not an attention reason.
  - Both lists follow dark mode. Screenshots on the Atlas demo: `docs/design/r33a-clients-*.png`.
  - Critique B4a: the table. Client (name, "Age 34" for the workspace's
    today, goal); Status · last 7 days (the reasons as warning tags with their counts, each a link to where it
    is handled, an overdue check-in to the client's check-ins; the plan's own pill, On track, Plan paused, Plan
    ends soon, No active plan or, since critique B11, Access blocked beside the plan that still stands; the strip
    as ✓ done, × missed, – still due, with its legend under the head or,
    on a phone, above the list); Plan (its name as it was booked, in its own writing direction, first since
    critique B4c; what it includes, its length and exact price, its end or "Paused since … · ends …", "+1 more
    plan"); Last check-in ("Sent 2 days ago", "None sent yet", "Not in plan"); Last
    activity ("Trained Lower A · 2 hours ago"); a chevron. A phone card names each fact. The lede counts what the
    chips count, for a chosen coach too, and with a coach chosen an empty list speaks for that coach's clients
    and keeps the coach. "How these statuses work" (a sheet, beside the chips and under Today's Needs you)
    explains each reason, the pills and the marks.
  - Trainee fix plan CX02b1 (D14): in the house a trainee's open ask is a tag, "Says they've paid" or "Asked for a
    plan", opening Service & access at `?ask=`, and the chip "Asks for a plan" (`?show=asks`), after Needs attention,
    shows with its count while it holds an ask, or while it is the chip chosen, with its own empty-list headings;
    outside the house `?show=asks` reads as All. A client's page lists the same two rows and actions as Today.
  - Trainee fix plan T15b (D15, Q3): in the house, on a list that holds a trainee, a "Tier" chip beside the Coach
    chip (Everyone, Invited clients, Free, Pro, Max, as far as the rows the chosen coach keeps hold them;
    `?tier=clients|free|proplus|max`; "Tier: Pro" once chosen, "Invited clients" alone), and the lede counts them
    apart: "12 clients · 300 trainees · 9 need attention", with no "0 clients". A trainee's row has the pill Free,
    Pro or Max in place of On track (a plan's other states keep their pill beside it), "Trains on their own" off
    Max and "Coached by" on Max, no "Not set up yet" off Max, and Free's plan cell "Free" with "No end date". Off
    Max nobody named is not under the Coach chip's "Waiting for a coach"; on Max they wait as a client does. A
    blocked trainee reads "Trainee" and "Access blocked".
  - Trainee fix plan CX14e (CLI-013, the coachless plan's default 19): where a trainee's "Status · last 7 days" cell
    would read "None scheduled", it reads their week instead. To whoever coaches them, while they follow the starter,
    "{Full Body Starter} · 2 of 6 done" (the whole starter's, the name in its own direction, heard as "{Full Body
    Starter}: 2 of 6 sessions done"; the hover card drops "Last 7 days" for it); otherwise "No workouts", "1 workout"
    or "3 workouts", the column's head giving the span (heard as "3 workouts done in the last 7 days"), muted at
    none. A trainee with a program keeps the strip; a blocked trainee keeps "Training not in plan". Never a
    workout's name, a lift or a record.
- Built in R5.3a at `/invitations` (follows dark mode): **Waiting to join** with a count, then one row per
  person (face, name and email, the status pill, "Sent once · the newest link works until Oct 16", Send again
  and Cancel); **Earlier invitations (n)** closed, newest first, each Joined, Link ran out or Cancelled, the last
  two with Invite again. **Invite a client** is a sheet (first and last name, email, an optional phone number
  and a birth date typed in three boxes) that says what happens, keeps a refusal on screen in the server's
  words, and asks before it closes with typed work in it. Cancel asks first; Send again states that the earlier
  link no longer works. An empty page offers Invite your first client. In the development build a waiting
  invitation also shows "Open local link". Screenshots: `docs/design/r53a-*.png`, and `r53a-live-*.png` from the
  real API on the Atlas demo.

**C3. Client profile**
- Job: "The whole story of this client in 10 seconds."
- Shows:
  - A header with photo, name, goal, plan pill with days left, and **Message** and **Actions**.
  - **Overview** reads as a story: this week, weight trend, strength PRs, latest check-in summary
    and coach notes.
  - **Training** is a visual program timeline (weeks as columns, sessions as cards). The current
    week is highlighted, and history shows done/missed markers. Assign, reschedule, complete and
    cancel live in an Actions menu and open focused drawers, not a permanent form dump.
  - **Progress** is charts and a photo compare.
  - **Service & access** holds the plan, payments, renew, change coach and release.
- Removes: raw ISO timestamps, always-visible admin forms, and "Cancellation reason" boxes shown
  by default.
- Built in R3.3b (header, Overview and Progress; Training and Service & access are R3.4). Two coach
  reads: `GET /api/clients/{clientId}/overview`, one client's slice of what Today and Clients already
  work out (status, what needs the coach with each action's target, last activity, the workspace
  week's sessions), so the page can never disagree with the list; and `GET
  /api/training/clients/{clientProfileId}/personal-records`, the client's own list by the same rule
  (TRN-019).
  - Header: face (initials), name, goal, a plan pill with the days left ("Active · 41 days left", warm
    in the last 14), the plan line, and "Coached by …" for an owner on a team member's client.
    Message is the one filled button (hidden, with a plain line, when the plan lacks messaging).
    Actions holds Assign program, Plan and payments (Renew plan in the last 14 days) and Edit intake;
    each opens the section where the work happens until R3.4's drawers.
  - Overview, in the order a coach asks: **Needs you** (the server's items, one action each, the
    first filled; "Nothing needs you right now" when empty), **This week** (seven day marks, "2 of 4
    sessions done", the program and its week, last activity, days logged), **Weight** (latest weekly
    average, change on last week, a line), **Strength records** (the newest four), **Check-in** (the
    latest sent with its state, and the next one due or overdue; workflow facts only, CHK-012) and
    **Coach notes** (edited in place; a refresh asks before losing an unsaved note). A closed feature
    says why ("Elie's plan has ended, so their training isn't shown", "Check-ins aren't part of Karl's
    plan") instead of "could not be loaded", and a blocked client reads nothing and says so.
  - Progress: the weight trend with a range switch, measurements, photos, strength records, training
    and nutrition logging, in coach words (no "Your…", no self-service links). The entry, correction and
    photo tools sit behind one collapsed "Entries and corrections", loaded only when opened (since R5.3c
    the client's own Weight, Measurements and Photos tabs and sheets, with how the trend is worked out in
    words), and list only days with a weigh-in. The page is about 2,600 px; it was 10,400.
  - Both follow dark mode; the other sections stay light. Screenshots on the Atlas demo:
    `docs/design/r33b-profile-*.png` and `r33b-progress-*.png`.
- Built in R3.4a (Training; Service & access is R3.4b). One new coach read, `GET
  /api/training/clients/{clientProfileId}/program` (TRN-022): every program block with its weeks,
  shared or not, and the state of each session by the rule the client's own Training page uses, so the
  two never disagree about what was missed. A client whose plan has lapsed, is paused or is blocked
  gets the reason instead of blocks; before a booked plan begins the coach sees them (TRN-023).
  - Top: the running program's name, "Week 4 of 6", its dates, "11 of 24 sessions done", "1 missed",
    and one segment per week showing how much of it is done. **Manage program** holds what a coach can
    do about it (the client's own Actions stays in the page header). A finished program with nothing
    lined up shows one filled Assign program instead.
  - Timeline: weeks side by side on a wide page (the strip scrolls, and the current week comes into
    view tinted), one week under a row of week numbers on a phone. A week says its dates and how far
    it got, and has one box, "Shared with Maya", with "opens Sat 10 Oct" while it is shared but still
    locked. A session is a card: day, name, "4 exercises · 12 sets" and Done, Missed, Today, In
    progress, Upcoming, Not shared or Cancelled, each in words. A week that was never shared, or a
    cancelled program, has no Missed.
  - A trainee of TB Gym's own space (trainee fix plan CX47b, TRN-053, from the server's facts alone): a program the
    trainee stopped keeps "Cancelled" and says first "{firstName} stopped it on {day}."; a running program whose plan
    closed reads "Plan closed" (a neutral pill), says first, in the warm colour, "{firstName}'s plan for this program
    isn't running now, so its sessions are closed." and, while a workout of it is open, "Only the workout left open can
    be finished.", its sessions with no state read "Closed", and the maxes panel says "Its plan isn't running now, so
    its maxes stay as they were." where "Update maxes for the coming weeks" stood. A coach's client reads none of these.
  - A session opens a sheet: what it prescribes (equal sets told once, "3 × 8–10 reps · 60 kg · RPE
    8"), what the client did when they started it (the coach's workout view, set by set against the
    target) and, for one still to come, a swap for one of the coach's saved sessions. A lift with a last
    time + step set says where it stands under its sets, on its coming session, and under the lift in the
    logged workout it was read from, or the running one a forgotten Finish waits on (notes plan N6b,
    STR-019): "Last 15 kg × 10, 10, 10 on Tue · every set done · next time 17 kg", or a hold and why, "Same
    weight · set 3 reached 8 of 10 on Tue", what happens next in ink and the rest muted. Under it, when the
    answer moves a weight, an outlined "Apply 17 kg" (notes plan N6c, STR-020): the sheet reads the workout
    again and says what changed where the coach is ("Goblet Squat is now 9 kg today. Maya sees it on that
    workout."), and a refusal says why under the lift. The client's screens never show the step itself
    (decision 21: the coach moves it); the workout a weight was applied to says why (M2).
  - Weights to apply (notes plan N6c): first on the tab while any lift's answer moves a weight, one row per
    lift with its name, its workout and day, the line above and its Apply, and "Apply all" for two or more,
    outlined like every Apply. It goes once nothing is left to apply, and focus moves to the program's title.
    Review weights on Today, Clients, the Overview and the chat's panel open it (`?action=weights`, notes plan N6d):
    it comes into view with the focus on its heading, or, when nothing is left, the program's title with "Nothing is
    left to apply for Maya now."
  - Manage program: Assign program, Build next block, Edit weeks (P3b), Reschedule, Open every shared week now (or
    Open weeks as they start), Close program and Cancel program. What cannot be done stays in the list
    with its reason: a started program cannot move, Close program waits for every session to be done
    or for the last day to pass (the misses stay on record), and a workout in progress blocks Close and
    Cancel. Assign program is a sheet: a plan (asked only when there
    are several), a program (each at its newest version), a start date with "Runs Mon 12 Oct – Sun 22
    Nov", the training maxes the program needs (starting from the recorded ones; kilograms and pounds
    are never converted) and the load settings on one collapsed line. Build next block previews the
    new weeks before anything is added. Cancel asks why. The header's Assign program, Today's "No
    program yet" and the Overview's all open the same sheet (`?action=assign`).
  - Other programs: the ones running or coming and the earlier ones, each opening on a tap (a program
    past its last day that never closed reads "Ended"). Training max history and an exercise's history
    were the older forms behind one collapsed "More training tools" until R5.3d2 replaced them.
  - "Can see finished programs" (critique B19, TRN-031): one box in a card of its own under them, on by
    default, offered once the client has a program and while the coach's read is open. It is about the
    client, not the program in front, so it is not in Manage program, which is empty on a finished one.
    A refusal says why under the box, since the page's banner is out of view at the foot of a long page.
  - Follows dark mode. Screenshots on the Atlas demo: `docs/design/r34a-*.png`.
- Built in R3.4b (Service & access), on the existing plan, payment and access endpoints; no backend
  change.
  - Top: the plan in front (the one running, else the next, else the latest), "Current plan",
    "Starts Tue 13 Oct" or "Ended Tue 29 Sep", its name with a pill ("Active · 41 days left", warm in
    the last 14, "Waiting for payment", "Paused", "Access blocked"), its dates, length and price, how
    much is paid ("USD 150 of 330 paid", "Not paid yet", "Paid in full", "Free"), a pause or
    cancellation reason, and **What's included**. "Maya asked to renew on Thu 1 Oct" sits beside the
    plan that ran out, until a plan follows it.
  - One filled button for what needs the coach, in this order: Record payment (a plan that can still
    take one), Resume plan, Renew plan (in the last 14 days with nothing after it, over with nothing
    after it, or the plan the client asked about); Start a plan when there is none. **Manage plan**
    holds the rest (Record payment, Renew plan, Pause or Resume plan, Cancel plan, Start another plan),
    and what is not possible stays with its reason ("Possible once it is paid", "None of this plan's
    price options is offered now").
  - Payments: a paid bar and every receipt (day, method and reference, amount). Other plans: the ones
    running or coming and the earlier ones, each opening on a tap.
  - Sheets: Start or renew a plan (price options as cards, the first day with "Runs Tue 13 Oct – Mon 4
    Jan", a warning before a clash with a running plan, and when the client can use it), Record payment
    (starts at what is left, says what a part payment leaves, in the plan's own currency). Dialogs ask
    why for Pause (it still ends on its last day), Cancel plan and Block access.
  - Coach and access: the coach with Reassign coach (owner, in a team), Access with Block or Unblock,
    and End coaching (owner). A former client's record shows the same plans and payments with nothing
    to change.
  - Follows dark mode. Screenshots on the Atlas demo: `docs/design/r34b-*.png`.
- Since critique B10b (ADR 0038), "1-on-1 sessions" sits under the plan in front, for a client with a pack or a
  coach who sells one: each pack's line, its ⋯ and its folded History, Record a session and Sell sessions. Packs
  are not listed under Other plans; one stands in front only with no coaching plan running or to come, or while it
  waits for the payment of a sale just made. Since critique B10c the Clients row carries a "2 sessions left" pill
  beside the plan's while sessions are in today's plan, warm once they run out; Today's and the client page's
  Needs you say so with Renew pack or Record payment, and This month counts the 1-on-1 sessions held. Since critique
  B12 the owner's Record a session asks Who held it, under the day, for Held only, the client's coach first, with
  nobody else to name no box; a coach has none, and a pack's History says "Held by Lea Khoury · recorded by Karim
  Haddad" when the two differ.
- Built in R5.3b: **Intake** (`/clients/:clientId/intake`, from the header's Edit or View intake; follows dark
  mode): what a client answered as four cards (About, Goal, Day and food, Health), each with an Edit that opens
  that group in a sheet (the date of birth typed in three boxes, a refusal shown in the server's words, a
  question before a half-typed sheet closes). A client who has not finished gets a banner saying what is still
  needed, and Finish setting up (the starting weight) once the date of birth, height and a goal are there. A
  former client's answers are read and not edited. The client's side is **My profile** (M8, `/profile`): a new
  client's five steps (a progress bar and "Step 2 of 5", the step's name focused after each Continue, Back, each
  Continue saved), then "You're all set" with Go to Today, and afterwards the same cards with Edit. Half-typed
  work is asked about before the router, a workspace switch or a sign-out drops it. Screenshots:
  `docs/design/r53b-*.png`, and `r53b-live-*.png` from the real API on the Atlas demo.
- Trainee fix plan T15b (D15, Q3; CLI-026, SUB-019): a trainee's page. The header's pill reads "Free" with no
  days and its line "Free · no end date", Free naming the page only while no other plan or pack covers today;
  "Free and Pro have no Messages." in place of the messaging lines; the Owner's line "Trains on their own" off Max
  (none when the Owner is the named coach); on Max the coach's client's header. Off Max nobody named: the closed
  side reads "{name} trains on their own" with an outlined Choose a coach. Service & access: Free's card has the
  same pill and "Since {day} · no end date"; the panel is "TB Gym and access", with "Named coach" ("{coach} sees
  what {name} logs, books their plans, and coaches them on Max.", "You see …" to the named Owner, "Nobody is named
  yet." beside Choose a coach) and "Remove from TB Gym" (its dialog "Remove {name} from TB Gym?", Remove
  permanently). The intake has no set-up banner off Max.
- Trainee fix plan CX14e (CLI-013): off Max, the Owner's "Trains on their own" gains " · 3 workouts this week" ("No
  workouts this week", "1 workout this week"), the house's calendar week; the named coach (a Coach, or the Owner
  named), who has no coach line, reads "{Full Body Starter} · 2 of 6 done" in its place while the trainee follows
  the starter, else "3 workouts this week". A blocked trainee has neither count.
- Trainee fix plan CX13b1 (CLI-032): a trainee's coded answers on the intake, first, as one read-only card, **Their
  answers**: "Trained · Under a year", "Trains · At a gym" (only once kept), "Days · Thu, Sat" ("3 days a week" or
  "Not sure yet" when only a count or the mark is kept), "Wants · To lose fat", "Not answered yet" for a missing one,
  then "Only {first name} changes these." It is drawn for a trainee off Max and for a Max trainee whose answers are
  kept, from what the server sends, so only to whoever may coach them. Off Max the header has no set-up status and the
  lede reads "The details and answers {name} gave TB Gym. Correct any of them with Edit." A coach's client's intake is
  as before.

**C4. Program builder (full rebuild): the coach's main tool**
- Job: "Build a great program fast."
- Shows:
  - An exercise library panel on the left, with search, filter chips and media thumbnails. Drag an
    exercise into a day.
  - A week × day grid in the centre.
  - Exercise rows with inline sets × reps × load / RPE editing and drag to reorder (CDK).
  - Duplicate week and copy session.
  - Autosaved drafts with an **unsaved-changes guard**, and a clear "Publish" step with a preview
    of what the client will see.
- Removes: the empty form at the top, the checkbox-per-row bulk actions and the `<select>` to add
  an exercise.
- Built in R4.1:
  - `/training/programs` lists the programs as cards ("Ready to assign" or "Draft", weeks, last
    change) with New program. `/training/programs/:templateId` (or `new`) is the builder. One small
    read, `GET /api/training/templates/{templateId}`, reopens a program with its versions and the
    token its next save carries. In TB Gym's own space the page also holds "Programs trainees can start"; since
    the trainee fix plan's CX11b1 its Start here box's help adds that trainees start it free on any plan, each
    session a workout of their own with its sets and reps shown as a guide, a Start here row (or one followed
    before) counts "Started free {n} times", and a Start here row whose newest version needs a max warns that
    nobody can start it now. Since CX20b9 the offer sheet's note is one sentence ("A trainee's copy shows every
    week, even weeks not shared with clients."), "What trainees read about it (optional)" follows the promise (a
    text area, 600 characters, line breaks kept, no help: trainees read it on a program's page, never the
    builder's description), and an offered row, and the sheet of a listed program, warn in the row's warning
    style when the shortest Pro option on sale leaves few days to start it (the server's `startsTight`; T16b's
    words for the booking day, L240's for more days or a block longer than the plan). A note, never an error.
  - Beside the grid sits the exercise library: search, movement chips, the first picture of each
    exercise (initials otherwise) and the coach's saved sessions. Since R6.3 it starts closed as a
    rail (the word "Exercises" written downward) and opens beside the grid on a click; the choice
    is kept in the browser (`tb.program-library`).
  - Each week is a row of seven days with a name, "Shared with client" and a menu (duplicate, move,
    delete with Undo). A rest day is a thin dashed strip (R6.3) with its label written downward and
    the add button; a session is a head over a flat list, one row per exercise, whose working sets
    read once as sets × reps when they are equal ("3 × 5 · 75% of training max · RPE 7") and a line
    per run of sets that differ (critique B7a, 2026-10-30, changing R6.3's one line; Edit weeks and
    the session sheet read the same). A chart set says the chart's share after its effort ("RPE 8 ·
    81% of training max"), and the head says "Needs a training max for: …" by Assign program's rule,
    as the publish preview does. A set whose weight goes up by a step names the step and any starting
    weight ("3 × 10 · last time + 2 kg · start 5 kg", notes plan N6a). A chevron in the
    head folds a week to one line ("2 sessions · 3 exercises"); folded, it still takes a dropped
    session, on its first free day. Folds are kept per program in the browser
    (`tb.program-folds:<templateId>`, by position, since week keys are new on every load).
  - Drags: exercises from the library or another session into a session; a session to another day or
    week; a saved session onto a day; an exercise onto a rest day starts a session there. Since DR1
    (2026-12-24; Edit weeks and the meal-plan builder too) the CDK only carries the row and
    `ui/drag-board.ts` decides where it lands: nothing on the page moves until it is let go, a line
    shows the exact place, the whole card takes the drop, the page and the days scroll at their edges,
    and letting go anywhere else, or Escape, changes nothing.
  - The keyboard and phone way: + on a rest day or a session opens an add sheet, and each card's
    menu offers Edit, Copy (to the next free day), Add to saved sessions and Delete.
  - Adding without dragging (critique B5b, 2026-10-29): a + on every library row (exercises and
    saved workouts) chooses it, and every place a drop could land offers Add here (each workout, each
    rest day written downward, a folded week's first free day; any day for a saved workout); one add,
    Escape, a second press or the bar's Cancel ends the choice. Where the library has no room beside
    the grid, "Exercises" opens it in a sheet to choose from. A first-use "How adding works" fold
    above the rows closes at the first add (kept in the browser, `tb.adding-tip:program`); the rows
    lift on hover and the places a drag can land are outlined. Edit weeks has the same since critique
    B16, on the days still to come.
  - Sets × reps × load initially used the session sheet; R4.2b adds editing on the grid.
  - Save draft and Publish make a new version; Versions opens earlier ones. A save that lost a race
    says so and offers the newest version.
  - A phone shows one week at a time behind week chips.
  - Follows dark mode. Screenshots on the Atlas demo: `docs/design/r41-*.png`.
- Built in R4.2a (the owner chose a draft on the server and no Save draft; ADR 0033, TRN-024):
  - Changes keep themselves: a moment after the coach stops typing or dragging (at most 8 seconds
    behind), the program goes to their own draft on the server, which follows them to any device and
    nobody else sees. The line beside Publish says "Saving…", then "Saved at 14:32, not published
    yet" ("Saved on Sun 4 Oct, …" for an older one); "Not saved yet. Trying again…" and "Not saved"
    are the warm cases. A screen reader hears only a failure and the save that ends it.
  - Opening a program with a draft opens the draft, saying so when a version was published since.
    Publish stores anything unsent, then turns the draft into the next version; when someone published
    in between it asks first ("Publish mine as the newest" or "Discard mine"). Discard changes asks,
    then brings back the program as last published. Opening another version from Versions asks before
    discarding.
  - A new program is a draft at `/training/programs/new?draft=…` from its first change, and Programs
    lists it first as "Draft · Only you can see it until you publish it"; a program with the coach's
    changes says "Your changes are not published yet".
  - Leaving sends what is unsent first and asks only when that fails ("Leave without saving?", the kit's
    new `UiConfirm` in a Dialog that stays open on Back). A refresh or closed tab gets the browser's
    warning, a hidden tab sends at once, and a workspace switch or sign-out asks the open editor first
    (`UnsavedWork`). Another tab that saved later is named, and Reload shows its version.
  - Screenshots on the Atlas demo: `docs/design/r42a-*.png`.
- Built in R4.2b:
  - Each exercise's prescription opens inline on the grid. Sets keep their individual reps, load,
    unit, RPE/RIR, rest, tempo and notes; Add a set copies the last one, up to 20. The same editor
    and kit menus serve the session sheet. Invalid fields explain the rule, and Publish opens and
    focuses the first correction. Every edit uses the existing private-draft autosave.
  - Publish first opens a read-only week preview with every set and client note. Unshared weeks
    hide their content; the internal description stays private. Dates and calculated client loads
    wait for assignment. Only the confirmation publishes an immutable version; Back to editing
    keeps the draft, and clients already assigned keep their snapshots. Since CX20b9, while TB Gym offers the
    program to its trainees, the preview adds in ink "TB Gym offers this program to trainees. Publishing changes
    what the next trainee who starts it copies." (the house's listings read once a visit, when it first opens).
  - Screenshots on the Atlas demo: `docs/design/r42b-inline-{390,1440}.png` and
    `docs/design/r42b-preview-{390,1440}.png`.

**C5. Check-in review**
- Job: "Review and reply in under two minutes."
- Shows: answers side by side with the previous check-in (changes highlighted), a photo compare,
  the weight trend, a reply composer with saved templates, and "Mark reviewed".
- Built in R4.3, web only, on the existing check-in, progress and messaging endpoints:
  - A client's **Check-ins** section lists what needs review first, then what is not sent yet ("Due
    Tue 6 Oct", Overdue, Started), then what was reviewed ("Sent Wed 23 Sep · 1 day late · reviewed
    Thu 24 Sep"). A sent check-in opens its review; an unsent one has nothing to read (CHK-013). Assign
    a check-in opens a sheet here since audit A14b (below).
  - The review (`/clients/:clientId/checkins/:assignmentId`) keeps the client's header. Today's
    Review, the Overview's Check-in card, Needs you and the feed open it straight away when they name
    one check-in.
  - Top: the form's name, "Sent Mon 5 Oct · Due Sun 4 Oct · 1 day late", and Needs review or
    "Reviewed Mon 5 Oct by you".
  - The answers sit beside the same form's previous check-in (the server's comparison, CHK-010):
    "This time" and that day, a scale as "8 out of 10" with a meter, and a plain **Changed** on the
    ones that differ, under "5 answers are different from Sun 27 Sep". The mark is equality only: no
    arrows, amounts or good and bad colours (CHK-012). A re-worded question shows last time's wording,
    a new one says New question, and one not asked this time says so. Compare with another reads it
    beside an older one; the first check-in of a form stands alone.
  - Beside them: the weight in the 12 weeks to the day it was sent (the latest weekly average, the
    change on the week before, a line) and that period's progress photos by pose, the newest against
    the newest up to the earlier check-in, in the before/after slider. Each photo is labelled by the
    day it was taken and never called the check-in's (ADR 0016).
  - The reply goes into the coach's chat with the client, with Saved replies; a check-in has no
    comments of its own (the roadmap defers them). One filled button: Mark reviewed, which becomes
    Send and mark reviewed once a reply is written (the reply goes first, and a failed send marks
    nothing), with Send only beside it; after review it is Send reply. The header's Message is
    outlined on this page. A plan without messaging gets a line instead of the box. An unsent reply is
    asked about before leaving, a workspace switch or a sign-out (R4.2a's `UiConfirm`).
  - Closed check-ins say why and read nothing (CHK-011); a missing one says it isn't here.
  - A phone shows the cards in reading order: answers, weight, photos, reply. Both screens follow dark
    mode. Screenshots on the Atlas demo: `docs/design/r43-*.png`. The demo has no progress photos,
    so the slider is shown by the mocked Playwright run, with placeholder pictures:
    `docs/design/r43-photos-mocked-1440.png`.
- Built in audit A14b (AUTH-8, the 2026-10-11 review's U3), the last two old-shaped coach pages:
  - **Check-in forms** (`/checkins/forms`) is a card list like Programs: a line counting the forms and
    those ready to assign, New form, and a card per form (Ready to assign or Draft, its questions, its
    description, "Published Mon 5 Oct" or "Changes not published yet"); archived forms wait behind a
    closed fold. An empty library is invited to "Start with a weekly check-in", the demo's six
    questions, which the coach changes before anything is saved.
  - A form opens on its own page (`/checkins/forms/:formId`, `new`), a centred column: the version
    clients are sent reads as text with Change the questions; a draft is written question by question
    (the kit's select for the kind of answer, the hint the client reads, choices and a scale whose
    reasons sit under the box they are about), with Save as draft and Publish in a bar kept at the foot
    of the screen. The More menu holds Name and description and Versions (each sheet) and Archive form.
  - **Assign a check-in** on a client's Check-ins opens a sheet: a published form (the only one chosen
    for the coach) and the day it is due on the workspace's calendar. With none ready it says to publish
    a draft, or to write a first form. The Client check-ins page is gone, its address redirected.
- Critique B3b: Check-ins opens on **To review** (`/checkins/review`, where `/checkins` and the sidebar
  go), with Forms as the section's second page. A line says what a check-in is; one row per sent
  check-in waiting for its review, oldest first: the client's initials and name, the form, "Sent Mon
  19 Oct · 1 day late", and for the owner "Coached by …" on a team coach's client, each opening its
  review on the client's record. A name search narrows the rows; with none waiting it says "Nothing to
  review from clients with a plan". A coach reads their own clients', the owner every client's (CHK-014).

**C6. Messages**
- Job: "It's a chat."
- Shows: a conversation list with avatars, unread counts and last-message previews, a thread with
  bubbles and day separators, a composer, and live updates with no Refresh button. Voice notes and
  attachments come later.
- R2.5a built the shared screen for both sides (see M7); R3.5b adds the coach-only parts.
- Built in R3.5b, on the same list endpoint with `filter` and `search` (MSG-022), and the client
  page's read (now with the plan's name and the last workout):
  - Above the inbox: a search box (names, ignoring case and accents, over every conversation, not
    just the loaded page) and chips All and Unread with the server's counts; the chip is kept in
    `?show=`. A narrowed list that comes back empty says why ("Nothing unread", "No conversation
    matches …") with the one way back, and the open thread stays open when it leaves the filtered
    list. Critique B3b took Waiting for reply and its warm "Waiting" mark away: one Unread filter, as
    in WhatsApp, with **Mark as unread** in each read row's menu and the open chat's (which then
    closes, so reading it does not take the mark straight away); a marked chat shows a dot with no
    number and counts in Unread and the badge until it is read. The coach's **Saved replies** button
    at the inbox's head opens the sheet to manage them (list, search, Edit, New, Delete); the
    composer's button still picks one.
  - Beside the thread, when the screen has room for three columns: the client's standing ("On
    track", "Trained yesterday"), the plan with its end, the last workout with its duration and
    records, this week's sessions, what else needs the coach (messages left out: the coach is in
    them) and Open profile. Narrower, Client details in the thread header opens the same panel as a
    sheet. A client sees none of this.
  - Messages now follows dark mode, for coaches and clients. Screenshots on the Atlas demo:
    `docs/design/r35b-*.png`.
- Built in R3.5c: Saved replies under the coach's message box opens a sheet with the coach's own
  replies by title, a search over titles and text, and one tap to drop a reply into the message after
  what is already written; nothing is sent from the sheet. New saved reply (or Save what you wrote,
  which starts from the message being written), Edit and Delete (asked first) live in the same sheet;
  at 100 the sheet says to delete one first. A client sees none of it. Screenshots on the Atlas demo:
  `docs/design/r35c-*.png`.

**C7. Nutrition library and meal-plan builder**
- Recipe cards with macro bars and photos.
- A meal plan as a week grid with a daily macro target ring.
- Food search with clean results: name, brand, calories and macros. Database codes (FDC IDs, "SR
  Legacy") stay hidden behind a details toggle.
- Built in R4.4a: Nutrition opens on **Meal plans** (`/nutrition/plans`), cards with the plan's days,
  meals a day, calorie target and a protein/carbs/fat bar, the coach's new plans first; Recipes and foods
  (the older page) is the section's second link. The builder (`/nutrition/plans/:planId`, `new`) has the
  daily target (calories and grams, their shares of the calories, and a note when the grams add up to
  more or less than 5% off the calories), the published recipes beside the grid (per serving, with a macro
  bar), and the days in weeks of seven: each day with a ring and its calories against the target ("308 kcal
  under", "On target" within 5%), its meals as cards (name, each option and its servings, the meal's
  calories) and a strip under it that adds a meal. A recipe dragged onto a meal becomes another option,
  under a day a new meal (named after the day's next usual meal); meals move between days by their grip;
  every drag has a button path (the meal sheet, the recipe sheet, each card's menu), and since critique
  B5b a recipe's + chooses it so each meal and each day offers Add here (a phone chooses in the Recipes
  sheet), with a first-use "How adding works" fold (`tb.adding-tip:meal-plan`). Since critique B5c nothing
  shifts: a day's menu copies its meals to days picked in a sheet ("Copy this day to…", with Every day and
  The same day of each week), replaces them with another day's ("Replace with a copy of…") or clears them,
  and only the last day has Delete day; a week's menu (beside "Week 2") duplicates or deletes the whole
  week, so later weeks move by seven days. Each says what changed with an Undo, and Publish's refusal of
  an empty day offers "Copy a day here". A phone shows one day at a time from a row of day chips. Changes keep themselves as the coach's draft (NUT-013, as the program
  builder's do); Publish makes the next version; Versions lists them. Since critique B5c2 the daily
  target has **Fill in fat and carbs** (a sheet with the calories, the protein and the fat box with the
  20 · 25 · 30 · 35 picks, the server's NUT-008 split) and **Start from a client's targets** (a sheet of
  the coach's own clients with Nutrition, the owner's every one with "Coached by …", each with their
  latest targets); under the boxes the card says "From Maya Fakhoury's targets, worked out Mon 26 Oct.",
  "Fat is 25% of the calories, 56 g, and carbs are the rest, 225 g." and the server's warnings in words,
  each with an Undo. While the targets are the server's, the boxes show them whole.
- Built in R4.4b: **Recipes** (`/nutrition/recipes`) shows the recipes as cards (a row each on a
  phone): the cover photo's thumbnail or the recipe's initials, one serving's calories, a
  protein/carbs/fat bar with the grams, the servings, the allergens its foods declare, and "Draft" or
  "Changes not published"; a server search over every recipe. The editor (`/nutrition/recipes/:id`,
  `new`) has the name, servings, ingredient lines (each line's food, source, macros, amount in the
  food's own unit and calories), a search that lists the coach's foods and then USDA's (a USDA pick is
  copied into the foods first; database codes stay hidden), the method, a cover photo, and a "One
  serving" card that adds up as amounts are typed, with the whole recipe and the allergens "as
  declared on its foods". Publish is the action (Publish changes on a published recipe, disabled
  when nothing changed); Save as draft sits in the menu beside it. A save from an editor opened
  before someone else's save is refused with Reload recipe. New recipe can start from a description
  (AI, ADR 0035): the suggestion fills the name and lines that each wait for a food, suggested grams
  carry over, and a failure is said and focused beside the button. Leaving with changes asks first.
  On a phone a bar keeps one serving's numbers in sight once its card scrolls away. The older page
  is now **Foods**, without its recipe form or AI section. Since critique B5c2 the kit's segmented
  control beside the search reads **All · Published · Drafts (n)**, filtered on the server and kept in
  the address (`?status=published`, `?status=drafts`); the lede counts the drafts of the whole library.
  Since critique B5d the editor keeps the coach's changes as they type in their own draft (NUT-014): an
  **In progress** pill beside the recipe's status, "Only you see these changes…", a "Saved at 14:02, not
  published yet" line, **Discard changes**, and the newer-version question at Publish replace Reload
  recipe; a new recipe's draft is kept in the address (`?draft=`); Save as draft makes the team's complete
  draft version. Recipes leads with the coach's new recipes in progress (under All and Drafts) and marks a
  saved recipe they are changing "In progress".
- Built in R4.4c: **Foods** (`/nutrition/foods`; the old address leads there) has one search over the
  workspace's foods and USDA's. Your foods come first, each row with its source, raw or cooked, the
  amount its numbers are for, calories, a protein/carbs/fat bar and grams, allergens, and a flag when the
  label's calories disagree with the macros or USDA left a nutrient out. From USDA follows once three
  letters are typed: basic foods, or packaged products with their brand, each with USDA's calories and
  macros per 100 g and an Add button that copies it into the foods ("In your foods" after); database
  codes show only behind the Database details switch. A food opens in a sheet with its nutrients, the
  label's or USDA's calories, what USDA left out and its allergens; the coach's own food has Edit food
  (the next version, which may rename it), a USDA food Edit a copy. New food opens the same sheet: name,
  the amount and unit the numbers are for, raw, cooked, as sold or prepared, protein, carbs and fat, then
  fibre, sugar alcohols, alcohol and label calories behind a disclosure, and allergens; the calories add
  up as they are typed, under the workspace's policy, and every check is said beside its box. The
  calculation defaults moved to **Settings › Nutrition** (owner only): how calories are counted (4/4/9,
  or as on EU labels), the label check, and the AI allowance within TB Gym's ceiling. The recipe
  ingredient search lists USDA's basic foods with their calories per 100 g. A food's sheet has Archive
  food (a toast with Undo); Archived foods, beside the list's heading, lists them on their own (no USDA
  panel), and an archived food's sheet says when it was archived and has Restore food. Closing the food
  sheet with something typed (its close button, Escape, the backdrop or Cancel) asks "Close without
  saving?" first; the kit's sheet and dialog take a `canClose` for this. In the recipe editor a line
  whose food was edited since says so with "Use its new numbers", and two or more such lines get "Use
  all the new numbers" above the list. USDA's names in capitals read in sentence case, and a USDA food
  whose carbs USDA lists just below zero shows 0 g with a line saying what USDA listed.
- Built in R4.4d: the recipe editor's Method card has **Prep time** and **Cook time** in minutes
  (optional; 0 cook reads "No cooking" to the client). The meal-plan builder says when a recipe in the
  plan was published again since ("Overnight oats was published again: 420 kcal a serving, 400 kcal
  before") and **Use the newest version** moves that recipe's options in this draft only, with Undo.
- Built in audit A16b (INV-6, the owner's choice of 2026-10-19): a recipe line of a raw food weighed in
  grams has **Weigh it cooked**, a sheet that lists the workspace's raw-to-cooked conversions (searched on
  the server, each with "100 g raw makes 290 g cooked" and where its numbers come from) or, under Add one,
  takes a new one: what it is, the cooked weight of 100 g raw, the share of protein, carbs and fat kept
  (100% unless a source says less) and where the numbers come from, said back as they are typed. The line
  then shows its amount in grams cooked, converted from the raw weight it stood for, names its conversion,
  and has Change conversion and Weigh it raw. A conversion is never changed once saved, and TB Gym offers
  no numbers of its own.

**C8. Products**
- The heading becomes "Plans you sell": cards with price, duration and icons for the included
  features, plus the number of clients on each plan.
- Removes: "Step 3B live check"-style internal descriptions from the seed.
- Since critique B10b a new plan is a coaching plan or a session pack ("What you sell"); a pack's price option
  counts sessions and how long they stay valid, and its card says Session pack.
- Built in R5.1a: each plan is a card with its clients ("9 clients", "6 clients · 1 starting"), its
  description, what it includes and its price options shortest first, each with its own clients and a
  menu (Change price, Stop selling). New plan opens a sheet with the first price option (an option left
  unnamed is called by its length); Add price option, Change price and Edit name and description open
  sheets too, and closing one with something typed asks first. Old price options and plans no longer sold
  wait behind a closed disclosure. The route follows dark mode. The demo's descriptions were already
  plain words.
- Built in audit A16b (INV-7, the owner's choice of 2026-10-19): New plan and Add price option count the
  length in weeks or days ("Length counted in"), the number kept as typed when the unit changes; the line
  under the price, an option's default name and the checks follow the unit ("Clients pay USD 90 for 30
  days."). Plans covering one feature side by side stay off screen (declined).
- Since the trainee fix plan's CX20b9, in TB Gym's own space alone, the Pro plan's card warns under its price
  options when its shortest option leaves few days to start a program the house offers (one line, for the
  program with the fewest days, in Programs' words: "With Pro, 4 weeks, a trainee can start {program} only on the
  day the plan is booked. Sell a plan at least a week longer than the block."). The house's listings are read
  beside a catalogue holding a Pro plan for sale, after the cards; a coaching space asks nothing more. Words
  only: nothing is refused.

**C9. Settings, Team, Billing**
- One settings layout with a sub-navigation.
- Team shows faces.
- Billing shows a clean invoice list.
- Built in R5.2a: `SettingsFrame` (`features/settings`) puts each Settings page's own heading beside one
  navigation in two groups: Coaching space (the owner's: Name and region `/workspace`, Brand, Nutrition, Team,
  Billing) and Your account (every member of staff: Notifications, Appearance, Password and security). From
  50 rem of page it is a sticky column; on a phone a row under the heading that scrolls sideways with the open
  page in view. A client gets no Settings section: their account pages open from Me and keep their way back.
  Every address stays as it was (emails and the billing banner link to them), and the sidebar's Settings is
  marked on all of them. **Name and region**: the name; the time zone shown as "Beirut, Asia · GMT+3 · 8:03 PM"
  with Change opening a sheet that searches every zone by city or region (the device's zone offered first); the
  week's first day and the currency new plans start in as segmented choices (US dollar, Lebanese pound, Another
  with a code checked against the browser's ISO list); the stored language was kept and not offered until
  audit A16b, which offers English or Arabic for notices and emails (see
  follow-ups). Since audit A11a the zone row and its sheet are the kit's `TimeZoneField`, and registration picks
  its zone (from the device's, the sheet light like the page) and its currency the same way, with no language
  select; Save changes, Undo changes and the leave warning. **Team**: the owner first, then each coach with
  initials for a face, the role, clients and when they joined; Invite a coach opens a sheet; who is still to
  accept sits under Waiting to join with how long the link works; Send a new link, Cancel the invitation and
  Remove from the team wait in each row's menu, removal asked first. **Billing**: where the bill stands and what
  is owed, then How to pay as three steps with Copy beside the Whish number and each reference, this month so
  far line by line, and the invoices one row each (month, reference and what happens next, total, status) that
  open a sheet with the invoice's own prices line by line, the payment, and a link between a voided invoice and
  its reissue. **Password and security**, for staff and clients: field errors in words with focus on the first,
  Sign out everywhere asked first, and leaving the coaching space in a kit dialog. Appearance and Notification
  settings sit in the same layout. All of it follows dark mode; Billing keeps TB Gym's colours.
- Built in critique B3a: **Team** leaves the owner's Settings column for a sidebar row of its own (Business:
  Products · Team · Settings) at the same address, a page with three lines on how a team works and "You and 2
  coaches · 3 seats this month" (the seats from the owner's billing read, PBL-002), and Invite a coach says each
  coach is a seat on the TB Gym bill. A coach opens a read-only Team from their Settings, after their own pages
  (the owner's choice of 2026-10-28): names, roles and since when. The owner's Clients list has a Coach filter, a
  chip with a menu (Every coach, You, each coach), kept in the address (`?coach=`).
- Built in audit A15a (INV-4): **Undelivered notices** (`/workspace/undelivered-notices`), the last of the coaching
  space's pages: the notices TB Gym gave up delivering, newest first and 25 at a time, each with what it was about
  and who such a notice is for (from its kind alone), Email or In the app, why it stopped in words ("Tried 6 times
  without getting through."), when it was due and given up on the workspace's clock, and a reference to quote to TB
  Gym. Who it was for and what it said are never shown (NOT-007), and nothing is sent again from there; with none, it
  says every notice got through.
- Built in R5.2b: the platform admin's two screens, outside any workspace (a platform admin needs none), in TB
  Gym's colours and the person's mode. **Platform billing** (`/admin/billing`): four tiles (what is owed and by how
  many spaces, read-only now, overdue, trials ending within 7 days), then the coaching spaces as faces with their
  owner, seats and clients, a status and the sentence for what happens next, what they owe and a chevron, ordered
  worst first; search by space, owner or email and the chips All, Needs payment, On trial and Paid up (`?show=`);
  then the Price plan with each term on its own line, Earlier versions closed, and Publish a new version, a sheet
  of eight terms with a "What changes" list. "Issue last month's invoices" asks first (it emails each owner).
  **A coaching space** (`/admin/billing/:tenantId`): where it stands and what it owes, its invoices (reference,
  total, when due or what became of it, what it counted; Record payment and Void on an unpaid one, the payment's
  reference and note on a paid one, a voided one struck through and linked to its replacement), this month so far
  line by line, and its discounts (running, starts later, ended, revoked) with Grant a discount and Revoke after
  asking. Closing a sheet that holds typed work asks first.
- Built in audit A16a (INV-3, CLI-010): the platform admin's **Legal documents** (`/admin/legal`, from Platform
  billing and the account menu): each document (Terms of Service, Privacy Policy, Health intake consent) with
  who is asked, its version in force (Once per person or In each coaching space), how often it was accepted
  and its sentence, Earlier versions closed, Stop asking (after a question) for one published by mistake, and
  Publish a version, a sheet taking the reviewed text, the sentence people tick and the admin's tick that a
  qualified reviewer approved both, with a preview, the version it replaces and one more question before it
  is published for good; TB Gym adds no words of its own, and English is the one language for now. A version
  is read at `/legal/:id`, open to anyone in the website's frame (inside the shell once signed in), its line
  breaks and indents as published. Registration and an invitation show a Legal documents block, one box per
  document in force with the version's own sentence and a link that opens its text in a new tab, only once
  one is published. Since trainee fix plan CX43b the page lists five kinds, Body data consent last ("Asked of people
  who train with TB Gym, at their first weigh-in, measurement or photo. Until a version is published, those are kept
  with no question."), published Once per person by default; it is asked at a trainee's first new entry (M5), never
  on joining, and the publish sheet's notice, its toast and Stop asking's question say so.
- Built in notes plan N4a (CLI-021): the platform admin's **Coaches** (`/admin/coaches`, from Platform billing,
  the account menu and Me): every owner and coach of every coaching space as faces (name, email, "Owner · Atlas
  Performance", "2 lines · 1 waiting"), searched by coach, email or space; a row opens a sheet named after the
  coach with each line as its sentence and a pill (Waiting for confirmation; once confirmed, since N4b, Shown to
  clients, Hidden by the coach, or Not shown: no longer coaching here, as the server says; Taken down and Erased
  with their day), who confirmed and who recorded it, and
  Add a line, Mark confirmed (the confirmer's name
  prefilled with the admin's), Drop, Take down and Erase on request (the day the coach asked and the 10 days it
  is met within) on top of it. Text only. The page's own words never say verified, certified, licensed,
  qualified or approved; a line is the coach's own words, from which the server refuses verified, licensed,
  qualified, approved and the physio titles (a certificate's own name may hold "certified", section 3 of the
  notes plan).
- Built in notes plan N4b (CLI-021): an owner's or a coach's own **Certificates** (`/account/certificates`, in
  Your account after Password and security), with the kicker "Your account" and the lede "What TB Gym shows your
  clients about you…": each line TB Gym recorded about them in the open space as its sentence (in a `<bdi>`) with
  a pill (Shown to clients, Hidden, Waiting for TB Gym, Taken down with its day), and on a confirmed line the
  kit's checkbox "Show to my clients", described by its sentence, saving as it is flipped; a refusal puts it back
  with "Couldn’t save your choice. Try again." under the line and reads the lines again. No lines: "No lines yet.
  Send TB Gym your certificates…". Nothing on the page adds, edits or asks for a file.
- Built in notes plan N7 (PBL-010): **Billing**'s hero names each discount TB Gym gave under the bill's state,
  during the trial too: one sentence per run of discounts that follow on, named after its first (the name in its
  own direction), "Early coach offer: free until Dec 31, 2026, then 40% off until Mar 31, 2027, then the normal
  price."; stretches in a row at one rate read as one, one still to come says from when, a gap starts a new
  sentence, and an ended or revoked one shows only on its invoices. The platform admin's Grant a discount sheet
  says under What it is for "The owner sees this as the discount’s name."
- Built in notes plan N11b (PBL-011): **Billing**'s hero says, after the discount line and during the trial too,
  "As a founding coaching space, your own seat includes 13 clients." and one sentence per grant of extra clients
  ("4 more clients included until Dec 31, 2026.", from when for one still to come); a bill's clients line says
  where its included clients came from once a founding seat or a grant counted ("30 included: 15 with your
  seats, 8 more as a founding space, 7 more granted"), a plain bill's word for word as before. The platform
  admin's space page gains **Extra included clients** after Discounts on a founding space or one with grants
  (rows like the discounts', Revoke after asking, and a Grant extra clients sheet of whole calendar months, next
  month by default, a day off a month's edge marked on its field); its Founding panel, mark and end sheets say
  what the owner's seat includes; the list's panel is **Founding terms**, its sheet with a third number, the
  clients a founding owner's seat includes (empty for none). A space neither founding nor granted is unchanged.
- Built in notes plan N8 (PBL-012): **Billing**'s hero says last, during the trial too, "Your prices are held
  until Dec 31, 2026." while a founding space's price guarantee runs, naming no plan version. The platform
  admin's space page says under Where it stands "Prices held at plan version 1 until Dec 31, 2026."; the list's
  Founding terms panel gains a line on how long a founding space keeps its plan version, its sheet a fourth
  number, "Months a founding space’s prices are held" (empty for none), the price plan sheet and its toast
  "Founding spaces keep their version until their guarantee ends." while months are published and "No guarantee
  months are published yet, so founding spaces are billed at the new version too." while none are, and the mark
  and end sheets say what a founding space keeps and that held prices end with the status from the next month.
  A space that is not founding is unchanged.

**C10. Exercise library**
- A grid/list toggle with media thumbnails, filter chips instead of three dropdowns plus an
  "Apply" button, and a quick-add drawer.
- Built in R5.1b: Exercises (`/training/exercises`, follows dark mode) shows cards with each exercise's
  first media: a picture through one batch grant per 32 cards, a play tile for a video or a link (read
  from the coach's media list, no grant needed), else a lettered tile tinted by what the pattern trains.
  On a phone the cards go two a row. The search and the chips apply at once and live in the address
  (`?q=&muscle=&pattern=&type=&equipment=&archived=1&view=list`). New exercise and Edit open one sheet;
  the legacy inline editor, its media panel and the archive dialog are gone. The kit's menu gained a
  `chip` look, a marked current choice, a scrolling list and opening from its other edge when it would
  leave the screen.

### Client (phone first)

**M0. The client's bar: the dock and the plate (R7)**

The owner, 2026-11-24, on the canvas "TB Gym screens" (https://claude.ai/artifact/AeZBifCtxWZqg7zRexgU5t;
the frame "Today, live marks" for the five places, "Today, the plate" for the plate): "loved the plate,
let's only implement the navbar". Only the client's bar is taken. Nothing else on those frames or on the
sketch page (https://claude.ai/artifact/MfjiQ8F2DKkhvsSkMfRAsM) is: not the block's bars, the week's marks,
the logbook line, the coach's side or Coach Today as a sheet. Rows R7.1a to R7.2c (§0) build it, with the
owner's look on his phone at the gate R7.2g; R7.3 is optional. Each row names the paragraphs it needs.

- **The drawing.** `docs/design/r7-dock.html` and its stills (`docs/design/r7-*.png`) are committed with
  these rows; a build chat that does not find them stops and says so. The page opens by itself (a build
  chat cannot open the canvas) and draws every look named here; for the client's bar it replaces the
  prototype as what §2 compares with. Each row is judged beside its own stills: R7.1a and R7.1b
  `r7-dock-390.png`, `r7-dock-dark-390.png`, the dock's half of `r7-dock-places.png`, `r7-dock-1440.png`,
  `r7-dock-200.png` and `r7-dock-reload.png`; R7.1c the coach's half of `r7-dock-places.png`; R7.2b and
  R7.2c `r7-plate-390.png`, `r7-plate-dark-390.png`, `r7-plate-looks.png`, `r7-plate-narrow.png`,
  `r7-plate-150.png`, `r7-plate-200.png`, `r7-plate-side.png`, `r7-plate-pinned.png`, `r7-plate-1440.png`
  and `r7-plate-trainee-390.png`. It is drawn in TB Gym's own colours: the build uses the tokens named
  below, never its hexes, and where the drawing and this section differ, this section wins.
  The plate on its 88-unit grid: the disc of radius 44; two fine rings of radius 39.5 and 13, one unit
  wide, in `--tb-on-accent` at 28 %; the hub of radius 9; the sets arc of radius 40.5, 3.5 wide with round
  ends, from the top (`rotate(-90 44 44)`), its dash 254.47 × logged ÷ sets, on a track of the same tone
  at 16 %; finished, a disc of radius 41 with a ring 5 wide and the tick `M29 45.5l10.5 10.5L60 34`, 6
  wide with round caps and joins; quiet, a rim of radius 42, 1.6 wide, dashed `3 4`, with a ring of
  radius 9, 1.6 wide; bare, a rim of radius 42, 1 wide. The flat plate's drawings, on a 24 grid: the
  plate a ring of radius 10.4, 2.3 wide, and a dot of radius 3; done a ring of radius 10.4, 2 wide, and
  the tick `M7.4 12.5l3.1 3.1 6.1-6.4`, 2.3 wide; quiet a ring of radius 10.4, 1.6 wide, dashed
  `2.2 2.47`, and a ring of radius 2.6, 1.6 wide; bare a ring of radius 10.4, 1 wide. The dinner face (trainee fix
  plan CX18): a disc of radius 43 with a 2-unit rim, a well of radius 24, 1.2 wide at half strength, and in it two
  leaves, a piece of protein and a scoop of rice (an ellipse 9 by 7.5 at 36.5, 36), each outlined 1.4 wide; flat,
  a ring of radius 10.4, 1.6 wide, the well of radius 6.2, 1.2 wide, a leaf and a dot of radius 1.8.
- **Where the build differs from the frame the owner pressed.** (1) The frame's second rim line (the
  workout's name and sets, at 6.6 px) is not built: nobody can read it, and a person's words are never set
  on a curve. (2) On the frame the dock stays over the player and counts the rest. In the app the player
  keeps the whole screen with no dock (R5.4a), so the plate leaves as the workout opens; R7.3 is the rest
  on the plate. (3) CONTINUE, TODAY, the bare plate, the flat plate, dark mode and a wide window were not
  on the frame; they are on the drawing. (4) The finished plate's disc is the night tone, not the brand's,
  so a coach's own colours keep their contrast. (5) Labels keep the kit's smallest size (12 px), not the
  frame's 11 px. (6) On the frame one press on START put the workout on screen already running, and the
  owner was told the plate says START only when a tap really starts it. In the app START opens the workout
  as Open workout does, and the player's own Start workout starts it: two taps. A program's session, once
  started, cannot be taken back, and the card says nothing is recorded until then. (7) The frame's five
  places are called live marks and the sketch page said each follows her day; the build draws them as
  fixed pictures.
- **What stays.** The element is still `app-client-tabs` after `<main>`, its nav is still named "Client
  navigation" with the class `.client-tabs`, and it still publishes `--tb-client-tabs-block-size`: dock is
  the look, not a rename. It is a part of the shell, not of the kit: no dev lab page, `ui/avatar.ts`
  untouched, and every look is drawn on the real client shell under mocks. Since R7.1a the bar loads in a
  file of its own: nothing outside the deferred block names the bar, `app.ts` names `ClientTabs` nowhere
  but in its `imports` (Angular loads a deferred part with the app once the file refers to it anywhere
  else), and nothing that starts with the app imports `shell/client-navigation`,
  `core/access/client-access.store` or the stores later rows add for the bar. The bar's own files import
  nothing under `features/` and never `core/motion/motion.ts`; what the bar shares with a page lives in
  `core/`. Nothing new is kept on the device: not the places, the coach's name, the plate's look, the
  workout's name or its counts.
- **The dock.** The host is the sticky last row of the page's column, as wide as the window; it holds the
  margins: 12 px each side, 14 px plus the phone's safe area below. Since the trainee fix plan's CX09 the
  host is the dock's ground: it paints the page's tone (`--tb-bg`) over its whole box, from the round
  plate's top (the dock's top where the plate is flat) to the window's foot, across the window, and takes
  the taps there, so nothing of a page shows or is reached beside or under the dock (a laptop's
  phone-wide dock included), a page reads as ending at the ground's top, and every control can be
  scrolled wholly above it. A tap on the ground reaches nothing; a finger or a wheel there still scrolls
  the page (nothing sets `touch-action`). The plate's shadow falls on the ground, forced colours make it
  the system's Canvas, and the client's stand-in and failed frames paint the same ground. The coach's
  phone dock (R9.3a) keeps a see-through host. So every page still ends above the dock at
  any text size, and the height the host publishes (the dock, the gap under it and the safe area; from
  R7.2b also the plate's rise while the plate is round) keeps serving its five readers, which read it as
  they do now: the page's scroll padding, the chat's composer, the wide chat's height, the check-in
  review's pinned actions and the intake summary. The rest card and sheets are not readers: the rest card
  lives only in the player, and a sheet covers the dock. Never `position: fixed`. The dock is at least
  66 px tall and grows with its labels, with 24 px corners and 6 px inside each end; at most 26rem wide
  and centred, so a laptop shows a phone-wide dock at the window's foot. Its colours are the coaching
  space's own tones and do not follow the person's light or dark mode: ground `--tb-night`, solid;
  hairline `--tb-on-brand-muted` at 28 %; no mode alias (`--color-*`, `--tb-ink`, `--tb-muted`,
  `--tb-surface`, `--tb-line`, `--tb-focus`, `--tb-accent-ink`) inside it. In dark mode the ground is about
  as dark as the page, so the hairline is what shows its edge. The focus ring is `--tb-on-brand`, inside
  the place. Under forced colours it keeps a `CanvasText` border, the current place's bar and the unread
  dot are `Highlight`, and the drawings take `currentColor`. It is not printed. Where a page pins a bar of
  its own above it (the chat's composer under 60rem, the check-in review's actions on a window taller
  than 32rem) the bar keeps its sticky offset as built (`inset-block-end:
  var(--tb-client-tabs-block-size)`) and draws the page's tone under itself: a pseudo-element from its
  foot (`inset-block-start: 100%`), the published height tall, as wide as the bar, in `--tb-bg`, and only
  while the bar is sticky. So nothing of the page shows under the dock. Not `inset-block-end: 0` with
  padding: a sticky bar cannot leave `<main>`, which ends at the host's top, so at the page's end the bar
  would stand the dock's height too high. Not the bar's own colour: the check-in's bar is white and would
  hang a white block under its card at the page's end. The host's ground meets that pseudo-element.
- **The places.** A place is a 24 px drawing over its label, at least 48 px wide, at least 52 px tall and
  never narrower than its label. Labels are the kit's metadata size in `--tb-on-brand-muted`. The current
  place has its label in `--tb-on-brand` at weight 600 with a 16 × 3 px bar in `--tb-accent` under it, and
  `aria-current` as today; every place keeps the bar's room and the width of its weight-600 label, so
  nothing shifts. The row keeps today's wrap: no label is cut or dropped from 320 px up, at any text size
  to 200 %. The five drawings (Training a rising block of weeks, Programs a clipboard with two short lines
  and its clip in the accent, Nutrition a fork beside a plate, Progress a line ending in a dot, Messages a
  speech bubble drawn for the dock in the weight of the others, since the frame drew the coach in that
  place; Today's ring went with its place in R7.2b, Today being the plate) are the dock's own inline SVG on
  a 24 px grid, hidden from screen readers: plain parts in `currentColor`, the accent part through a class
  that reads `--tb-accent`. They are pictures, not live data. Programs (the trainee fix plan's CX16b) leads
  to TB Gym's programs (`/training/house-programs`) and shows only to a trainee of TB Gym's own space whom
  Max does not coach (Free and Pro), from the profile the dock keeps (`voiceOf(ClientSelfStore.profile())`,
  never `voice()`, so a page's refresh never takes it away): a coach's client, a trainee Max coaches and a
  profile not known have none. It is not a feature, so the plan's answer never hides or shows it. It sits
  after Training. Food (the trainee fix plan's CX17b1) leads to `/food` and shows to every trainee of TB Gym's own
  space, Max too, in Nutrition's place and with Nutrition's drawing; it is not a feature either, and a dock never
  holds both. It is lit on `/food` and, for its reader, on `/nutrition` and the pages under it (Max's meal plan);
  a coach's client and a profile not known keep Nutrition by the plan, as before. So a trainee's dock is
  Training, Programs · plate · Food, Progress, and a Max trainee's Training, Food · plate · Progress, Messages
  (`visibleClientTabs(notInPlan, voice)`, each place naming the voices it shows to). The shelf and anything under
  it are Programs' pages, never Training's: where the dock has no Programs place, no place is lit there. On the
  shelf (CX19b), on Free and under Pro, the heading "*Start here.*" ("here." in the serif accent, the page's
  one) stands over the programs to start here, a gym's first, each on Today's hero gradient with its words in
  `--tb-on-brand` and, under Pro, its Start in the hero's accent; the other cards follow in the read's order,
  and on Max there is no heading. A card's fact line reads "{n} weeks · {d} days a week · about {m} minutes ·
  {level}", each part only when known, then "· at home" for a home program; "Who it's for" stands only on a
  card with no level. The shelf sorts nothing. Once the house's card settings hold TB Gym's coach's first name
  (trainee fix plan CX19c, Q2 (a)), the lede reads "Written by {name}, TB Gym's coach. Follow one at a time; your own
  workouts stay open beside it." (since CX20b6, L220; with no name "Programs written by TB Gym's coach. Follow one at a
  time; your own workouts stay open beside it."), every card reads "by {name}" under its name, and a Start here card shows the coach's 40 px round photo beside it
  when the web build holds one; with no name the shelf names nobody. Since CX11b1 each start-here card is TB Gym's
  starter's, free on Free and Pro alike, with no price and no Start: "Free" and "Start today" (a follow, then the
  first session's page); "{done} of {total} sessions done" with "Open {session}" or "Carry on", and the text button
  "Stop {program}" (asked in the kit's dialog, then a toast); "All {total} sessions done on {day}." with "Run it
  again, a little heavier"; or "You follow {program}." with no button. Its filled button is the hero's accent, and
  "Free", the lines and Stop are `--tb-on-brand`. Since CX13c2 the shelf reads the first run beside the programs (not
  on Max): while days are kept that start the follow after today, "Start today" reads "Start on {weekday}" ("Start
  on Thursday", named "Start {program} on Thursday"), which follows on that day, stays on the shelf with the card
  followed and toasts "{program} starts on Thursday."; and under the Start here cards, while a gym's program stands
  there and none at home, "No home program yet. **I want one**", which keeps the ask and then reads "Thanks. TB Gym
  has noted it.". A program's Start opens the start sheet (trainee fix plan CX20b1), "Start {program}", in place of
  CX15's question: the days a start today takes ("Your days: Thu and Sat", or "Its days if you start today: Mon and
  Wed" with "Choose which days you train, at least {n}, and it follows them."), with a text "Change" that opens the
  days question over it; the last day to start ("Start today, or any day until {day}: all {n} weeks then fit inside
  your Pro."); for a program worked out from maxes "Your best lifts", T16b's paragraph and a box a lift, each with a
  text "Work it out from a recent set" under it (CX20b2) that opens a panel in place, one at a time: "Weight" in the
  program's unit and "Reps", the server's preview once typing pauses in a polite line ("Estimated max 116.67 kg.
  Training max at 90%: 105 kg."), and an outlined "Use 105 kg" that records the pair at once, so the box holds the
  training max as saved with "Worked out today from 100 kg × 5." under it; Escape closes the panel before the sheet; "You're over
  45 and new to hard training. …" when the trainee's birth date and how long they trained say so (CX15, the coded
  answer first, CX13c2); then "Start today" (filled) and "Not now". Each changed lift is saved under its key, then
  the health self-check (§5 M2) before Start is sent. Under Pro a card worked out from maxes says "Weights worked out
  from your best lifts." as on Free and on Max, with no list of maxes and no button for them, and shows Start where
  only a max is missing. Since CX20b4 every paid card under a plan says "Start by {day}. It has to end before your
  plan does." under its Start or its refusal while that day is today or later, never on the program running's card; on
  Free each card says under its price line "With Pro for 5 weeks you have 8 days to start it." (or "… it can't start:
  the block is longer than the plan."). The plan card's running line has "Open Training" and a text "Stop this
  program" (named with the program; two rows at 360 px with 200% text) for a program started from the shelf whose plan
  runs: the kit's dialog "Stop {program}?" says only what the read shows ("Its sessions close today …", what can start
  then, "Your plan still ends on {day}.", the next block's, "No other program fits …", "This one can't start again …"),
  "Keep going" focused first; stopped, a toast, the shelf read again and the heading focused. A workout left open when
  its plan stopped is said on the plan card, drawn with a plan or without one, with an outlined "Finish that workout" to
  the player (finish-only, §5 M2); a finished program that holds its days reads "You finished {program}. It keeps its
  days until {day}." with "Open Training" and no Stop. Since CX20b7 a card has no "Week 1" fold and no description:
  after what it needs, a text link "See week 1" ("See the week" on a start-here card, in the hero's ink there; named
  "See week 1, {program}"), 44 px tall, opens the program's page. Since CX20b8 a paid card on Free gains after it the
  text link "Try {session} free" (named "Try {session} free, {program}") to the page before its first session, and a
  card a program's page links to ("Start it on Programs", the address's `#program-{listingId}`) is brought into view
  under the dock once. Since CX22c a program run to its end before (the read's `lastRun`; a stopped run is none) reads
  "Run it again, heavier" in Start's place on its card and its page's foot, heard "Run {program} again, heavier", and its
  start sheet is titled "Run {program} again": under "Your best lifts" one sentence follows the boxes as they are typed,
  "These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here
  first." while each equals the max that run used, else "Heavier than last time on {lifts}." and "Lighter than last
  time on {lifts}.", and a box that differs adds "Last time {140 kg}." to its line. TB Gym fills in and raises nothing
  (TRN-051). `ui/icon.ts` keeps its glyphs for the
  coach's sidebar and the pages that use them. A mark on the night ground is `--tb-accent`, which holds
  3.8:1 there for any colour a coach can pick: enough for a mark, never used for text.
- **Unread.** A 10 px dot in `--tb-accent` with a 2 px night edge, on the Messages drawing or the coach's
  disc. The number leaves the screen and stays in the words a screen reader hears ("3 unread messages").
  It pops, with W8's keyframes and switch, only when the count goes from none to some after its first
  answer and while the dock is on screen; drawn with the dock it is still (W8's rule as written also runs
  on a mark's first showing). The coach's sidebar keeps its number.
- **A program's page (trainee fix plan CX20b7, TRN-046).** `/training/house-programs/{listingId}`, under the shelf, so
  Programs stays lit. In order: the way back "Programs"; the head on the shelf's hero gradient in `--tb-on-brand` in
  either mode (the name as the page's heading, which takes focus as the page opens and wraps whole words; "by {Coach}"
  in the serif italic while the house names one; the promise; "Free" on a start-here program); "Who it's for" always,
  the fact line and "What you need: …"; week 1 on the kit's bar, still, a pair of plates and a letter a session on the
  weekday a start today gives it, its days circled, captioned "Your days." or "Its days if you start today." and heard as
  a list ("Saturday: Day A"), left out where it could not be drawn truly or while this program runs; "Week 1, in full"
  with the sets explained once on a tinted line, then each session as a card (its name, its note, its shared "could
  lift" line) holding `HouseSessionMoves`'s plain rows, whose names open their demos and whose "How to do it" unfolds;
  "Weeks 2 to {n}" ("Week 2") and one sentence; "From {Coach}" ("About this program" with no coach named) over the
  house's words as written, nothing while they are empty; and six closed kit folds between hairlines in a region named
  "Questions", with no visible heading. Headings run name, then the second level, each day at the third, each move at
  the fourth. Since CX20b8, after the folds, its plan's block on the page's surface with a line border (on Free the
  heading "Pro", Membership's sentence, the shelf's price line and the days to start; under Pro "Pro until {day}" and
  "Start by {day}. …"; on Max its line alone), then the foot: the page's ground over a hairline, held above the dock
  while the window is at least 40 root ems high and flowing at the page's end below that (so at 360 px with 200% text),
  its controls stacking, last by keyboard, with at most one filled control (TRN-046 says which by state); a control
  reached by keyboard above the held foot is brought clear of it. "Start this program" opens the start sheet on the
  page (the route asks before leaving a sheet with numbers typed); a Start refused after the sheet is said in the foot,
  which takes focus. Since CX22c a program run before says "You finished it on {day}." above what its foot offers,
  on Free too, but not while it runs or keeps its days. On Max no foot. Its states: the kit's skeleton; "This program couldn't be loaded." with "Try again"; Training closed, the
  heading "Training is closed for now" over the reason alone; a listing not offered, "TB Gym doesn't offer this program
  now." with an outlined "Programs"; a reader the programs are not open to, the shelf's "Programs aren't open here"
  with "Back to Training". The last two leave out the way back at the top.
- **The coach's place (R7.1c).** The Messages place shows the coach only while the client has one to write
  to: Messaging is open to the client and `GET /api/client-profile/me/coach` names one. Then it is a 24 px
  disc in `--tb-on-brand-soft` holding the coach's initials (`initialsOf`, in `--tb-brand`, at 9.5 px and weight 600, as on the frame: a mark, not a label;
  never the space's logo) over the first word of their name, on one line, in its own direction, cut with
  an ellipsis at the place's width and never widening it. A screen reader hears "Messages with {whole
  name}" and then the unread words; the name never holds "Your coach". In every other case it is the
  Messages drawing and word: a client waiting for a coach, a trainee nobody coaches, a paused, ended,
  unpaid or blocked plan, a read that failed. While the coach is read the place is already the link to
  /messages, named "Messages"; only its picture waits. The name never comes from the conversation list,
  whose newest thread can be a former coach's. One store in `core/` keeps the coach's answer for the open
  coaching space and session; the six pages that read the coach read through it, whatever the plan says
  about Messaging (one coach read a page, as audit A13b asks), and it is read again when the app returns
  to view after a minute away. The dock's place asks last and never for a trainee who trains on their
  own. The tab opens /messages as built.
- **The plate (R7.2b).** Today leaves the row and becomes the plate: one link in the dock's middle, in
  reading order between the places before it and the places after it. Round, 5.5rem wide in a 6rem slot,
  its foot 0.5rem above the dock's, so it stands about 31 px above the dock's top; always at the dock's
  centre, centred by the layout, with no transform on the link (a press or a turn would throw it
  sideways). Its picture is one hidden SVG on an 88-unit grid, word and marks included, never an HTML
  layer over an SVG one. The shadow is on the link. Four places are two and two (a trainee's with Food: Training, Programs ·
  plate · Food, Progress; a Max trainee's: Training, Food · plate · Progress, Messages, CX17b1), three are one
  and two, two are one and one, and one place sits after the plate; five (a trainee whose plan keeps Messages'
  place, as a Max that lapsed or is paused does, CX16b: Training, Programs · plate · Food, Progress, Messages,
  Food in Nutrition's place since CX17b1) are two and three with the plate drawn
  flat, since a side of three never fits half the dock; right to left, "before" is the right. Each
  side is a list of its own and shares its room by need: an ordinary label stays whole and only the
  coach's first name gives way. While the plate is round the host's box includes its rise, so the
  published height reaches the plate's top (111 px at 390 px wide) and a page's last row, the composer
  and the check-in's actions all end above it; drawn flat there is no rise and the height is the dock's
  again (80 px). The rim's word is live SVG text: one `<text text-anchor="middle">` holding
  `<textPath startOffset="50%">` on the top half-circle at radius 30 (`M 14 44 A 30 30 0 0 1 74 44`), at
  10.5 units with 3 of tracking, capitals from the stylesheet. The last letter sits in a `<tspan>` with `letter-spacing: 0`, so no tracking trails the word and every engine centres it. This form draws every letter in
  Chromium, Firefox and WebKit, left to right and right to left; the frame's own arc cuts CONTINUE. A word
  fits when the advances of its capitals at 10.5 units, plus 3 a letter, come to 88.6 units or less
  (START 47.6, TODAY 49.5, CONTINUE 77.4). The advances are a constant in `shell/today-plate.ts`, never
  measured at run time (the unit tests' DOM has no text layout, the engines' measuring calls disagree,
  and the face may not have loaded): in thousandths of the size, for the weight-600 face, A 672, B 663,
  C 642, D 689, E 600, F 577, G 712, H 719, I 423, J 545, K 678, L 521, M 816, N 719, O 712, P 641, Q 712,
  R 664, S 611, T 580, U 690, V 638, W 949, X 655, Y 632, Z 599. A word holding any other character (an
  accent, a space, a script without capitals: Safari cannot join Arabic on a path) does not fit. The rule
  is applied to the build's eleven words together (START, TODAY, CONTINUE, since the trainee fix plan's
  CX14c the seven day words MON to SUN, MON the longest at 32.6, and since CX18 the dinner face's SAHTEIN,
  66.4): if one does not fit, the plate is
  drawn flat for every look, never for one look, so the dock's height never changes with the day; the day
  words stay Latin in an Arabic build (the coachless plan's default 15). Each rim word is a
  translation unit of its own, in sentence case, with its limit in the note
  (`$localize`:plate rim|One word, A to Z only, drawn in capitals; about 8 letters:Start``; a day's
  `$localize`:plate rim, a day of the week|One word, A to Z only, drawn in capitals; about 3 letters:Thu``; SAHTEIN's
  `$localize`:plate rim|One word, A to Z only, drawn in capitals; about 8 letters. The Lebanese 'enjoy your meal'.:Sahtein``).
  SAHTEIN in Arabic script would draw every look flat, as any word that does not fit does. Colours: the
  disc `--tb-accent`; the word, the fine rings and the sets arc `--tb-on-accent`; the arc's track
  `--tb-on-accent` at 16 % (3.4:1 under the arc at worst; past 22 % it falls under 3:1); the hub
  `--tb-night`; on the night disc the ring and the tick `--tb-accent`, the quiet plate's dashes, its small
  centre ring and its word `--tb-on-brand-muted`; the dinner face's disc `--tb-on-brand-soft`, its rim, well,
  word and the food's outlines `--tb-night` (12.9:1 on the disc), the greens `--tb-accent`, the protein
  `--tb-on-brand` and the rice `--tb-on-brand-muted` (CX18); its edge is its cream against the dock and a dark
  page, its rim against a light page, 3:1 or more either way. Nothing on the plate is `--tb-brand`: a coach's accent
  can fall to 1.9:1 against it. The focus ring has two tones (`--tb-on-brand` with a `--tb-night` ring
  outside it), since half the plate lies on the page. Under forced colours the plate is redrawn in
  system colours (the dinner face in Canvas and CanvasText, its food in GrayText).
- **The plate drawn flat.** The round plate is drawn where the dock is at least 20rem wide inside and the
  window is taller than 32rem: a screen of 358 px or more at ordinary text, 391 px at 110 %. The query container is the host (`container: dock /
  inline-size`), not the dock: a container query cannot restyle its own container or anything above it,
  and the rise must come and go with the round plate. So the rule is written on the host's width,
  `calc(20rem + 14px)` (the dock's 20rem and its padding and hairline), inside `@media (height > 32rem)`,
  and `.client-tabs` in the host takes the rise as top padding under the same rule. The launch frame and
  the stand-in do the same in `app.scss`: `.frame-tabs` is the container and its `::before` ground takes
  the rise as top margin. The media query's rem is the browser's own text size and does not move with the
  suite's `html { font-size: 200% }`, so the short-window case is tested by height (844 × 390). Everywhere
  else (a 320 px phone, larger text on a phone, a phone on its side, a language whose words do not fit
  the rim, five places beside it) the same link is drawn flat: a place in the dock's wrapping row, at the plate's position in the
  order, with a small plate as its drawing and a label like any place's: "Start", "Today" (a session due
  or a workout begun, on another page), "Continue", "Done", and "Today" for the quiet and the bare plate.
  Where the round plate is the accent disc (START, TODAY, CONTINUE) the place is filled with
  `--tb-accent`, and its drawing, its label (weight 600) and its focus ring are `--tb-on-accent`: the
  dock's own label and ring colours fall to 1.0:1 on the accent. Where it is not (Done, quiet, bare) it is
  an ordinary place on the dock's ground, and on Today it takes the current place's look (the label in
  `--tb-on-brand` at 600, the bar). The label is hidden from screen readers; the link's name is the round
  plate's. Flat, each side's `ul` is `display: contents`, so its places and the plate share one wrapping
  row; no `li` and no link is ever `display: contents`, and a side with no place draws no list. A screen
  reader hears two short lists with the plate between them, in every look. Nothing is cut and nothing
  lies under it.
- **Its looks.** The plate shows what Today's card and week show, in the card's own order of precedence
  (a workout of one's own in progress, then an earlier session left open, then today's first open
  session):

  | The day | The plate | A tap on Today | A tap on another page |
  | --- | --- | --- | --- |
  | A session due (the card's `scheduled`) | START on Today, TODAY elsewhere | opens the workout | goes to Today |
  | TB Gym's starter, a session placed today or still here from an earlier day of this week (`starter-due`, the trainee fix plan's CX14b, the owner's Q4 (a)) | START on Today, TODAY elsewhere; named "Start workout: {Day A}" and "Today: {Day A} is due" | opens the session's page, `/training/house-sessions/{id}`, which never starts it (its "Start Day A" does) | goes to Today |
  | A workout begun (`in-progress`, an earlier day's included, a program's that can only be finished since its plan stopped included (CX20b5, L210: no look of its own), or one's own) | CONTINUE on Today, TODAY elsewhere; on both, the sets logged of its sets as an arc from the top, where the rim's hairline was; no arc for a workout of one's own or before the first set | opens the workout | goes to Today |
  | Finished: every session of today done, a starter session done today (`starter-done`), or, with no session today, a workout of one's own finished today | a night disc with a ring and a tick in the accent | Today's own tab: it is the page, so the tap does nothing, as a tap on the current place does today | goes to Today |
  | The week done: finished on the day a trainee of TB Gym's own space reached their week (the day read's `week.weekDoneOn` is today; the trainee fix plan's CX14c, the owner's Q4 (a)) | `week`: the night disc and the tick, its accent ring drawn full at radius 39 and 10 wide, reaching the plate's edge; named "Today: week done"; flat, the done drawing with its ring 3.2 wide, "Done". The next day the plate is the day's again | Today's own tab | goes to Today |
  | A trainee's day with nothing due and a next session one to six days ahead: the starter's rest day (`starter-rest`), a program's rest day with no session still here, between programs (CX14c, the lead's call L90) | `next`: the quiet plate's night disc and centre ring with a solid rim (1.6 wide, `--tb-on-brand-muted`), and on every page the next session's weekday in capitals on the rim, in `--tb-on-brand` ("THU"); named "{Thursday}: your next session"; flat, the quiet drawing with a solid ring, labelled with the day's short name in the app's locale. The weekday is the date's own (at UTC noon), never the device's today | Today's own tab | goes to Today |
  | A trainee's rest day after a workout this week, with Food in the dock (the trainee fix plan's CX18, the owner's Q4 (a), the lead's calls L136 to L138): `starter-rest`, a program's rest day with no session still here, between programs or nothing assigned (a logger's day), the day read's `week.trainedBeforeToday` true, nothing marked done today and the week not done today; never a coach's client, whose dock has no Food | `dinner`: the dinner face, a cream plate seen from above with a night rim and well and a dish drawn in the well (greens, a piece of protein, a scoop of rice), one picture on every tier with no amounts; SAHTEIN on its rim in `--tb-night` on Today, TODAY elsewhere; named "Sahtein: open Food" on Today and "Today: rest day" elsewhere; flat, a ring with the well, a leaf and a dot, labelled "Sahtein" on Today and "Today" elsewhere. Never marked current; before the week's first workout the letters stay | opens Food (`/food`), and never logs anything; Today's reveal leaves it out | goes to Today |
  | Anything else: a rest day (a program's session still here included, CX14b), a starter's day with nothing due (`starter-rest`, which takes a workout of one's own finished as a rest day does), a week not shared, between programs, nothing assigned, a trainee's start card, Training closed or outside the plan, an ended plan, a kind a later row adds; a coach's client, a logger's start card and a next session a week or more away included | the quiet plate: a night disc with a dashed rim; no word on Today, and on another page TODAY on its rim in `--tb-on-brand-muted` | Today's own tab | goes to Today |
  | Not known yet, or the day cannot be read | the bare plate: the night disc with a 1 px rim in `--tb-on-brand-muted` (7.6:1 at worst; the dock's 28 % hairline would be under 2.1:1 on the disc, and this look lasts while the day cannot be read), no dashes, no word, nothing in the accent | Today's own tab | goes to Today |

  Away from Today the plate always leads to Today. It is the only link to Today on those pages, and a
  player opened from Training closes back to Training (trainee fix plan T5b), so a plate that opened the
  workout there would leave no way to Today, where Notifications and Me are, while a workout stays open.
  A workout is carried on from Today's plate or from Training's own link. On a day with two sessions the
  plate reads START again after the first and ticks only after the last. The plate never starts, creates
  or finishes a workout: START opens the workout as "Open workout" does, and the player's own Start
  workout starts it, so the card's hint stays true. A screen reader hears a name that begins with the
  rim's word, set as the link's `aria-label` (the picture and the flat label are hidden from it): "Start
  workout: {name}"; "Today: {name} is due"; "Continue workout: {name}, {n} of {m} sets logged" with the
  card's own plural ("1 of 1 set logged"), or "Continue workout: {name}" where no arc is drawn (a workout
  of one's own, or no set logged yet), and "Continue your workout" for a workout of one's own still named
  "Workout"; "Today: {name}, in progress" (a workout begun, on another page); "Today: workout done";
  "Today: week done"; "{Thursday}: your next session"; "Sahtein: open Food" and "Today: rest day" (CX18); and "Today" for the quiet and the bare plate. The
  look, the name and the address change together, so all three are held while the plate is pressed or
  holds focus. The name is never a live region: a change of look is not announced. Where the plate leads
  to Today and Today is the page, it carries `aria-current="page"`; where it opens the workout or Food, no place
  is marked. A finished workout of one's own is known from the player in the same visit, from the week's
  read on Today, and for a trainee of TB Gym's own space from the day read's `week.trainedToday` (the
  trainee fix plan's CX14c), so after a cold start on another page their plate shows the tick; a coach's
  client's day read carries no `week`, so theirs stays quiet until Today is opened. The day's store keeps
  the facts the two new looks read (`nextOn`, `weekDoneToday`, and `trainedBefore` for CX18's dinner
  face), from Today's hand-over and from its own read; `nextOn` only while the day read carries `week`,
  and none on a rest day with a session still here.
- **Rule 5 with the plate.** The plate is navigation and the dock's one accent. On a page other than Today
  it does not count as that page's primary action (rule 5 of §2), and every page keeps its own main
  button: Training's hero keeps Start workout and Continue workout, which open the same workout as the
  plate does on Today. On Today the plate is the day's one button, so only Today's card gives its filled
  link up (R7.2c). Between R7.2b and R7.2c Today shows the card's filled link and START together.
- **The card (R7.2c).** The card loses its filled link in three kinds only: Open workout, Continue workout
  and Carry on. The workout's name becomes the link the button was (the same address, stretched over the
  card, the card's other links above it), so a tap on the card, a keyboard and a screen reader still open
  the workout from the page, at every width. Its focus ring is `--tb-on-brand` round the name, as the
  card's other links have it (`today-card.scss`): the app's own ring is the brand in light mode, 1.0:1 on
  the hero card. The hint, the coach's note, "N more sessions today", "Also scheduled today" and a
  refusal's line stay. View workout stays on a finished day. Where the plate is drawn flat the card's
  filled link goes too: Start is then one place in the dock. A trainee's start card keeps Start a workout,
  its routines and Browse exercises: they write and say their own refusals, and the plate beside them is
  the quiet one.
- **Opening the workout (R7.2c).** The reveal (W7) stays Today's. The plate is a real link to the card's
  address (`/training/today?sessionId=…`: the session's id, or the workout's own id for a workout of one's
  own). While Today is on screen its two listeners, moved from its own element to the document, also take
  a plain left click and a press on the plate, and the page grows from the visible part of the day's own
  card (found by a mark of its own; the renewal card and the waiting shape share `.today-card`), or from
  the plate's box when no part of the card is in the window (today's sums clamp such a box to an empty
  strip), its radius given in px (half the plate's width): `revealInto` reads the element's computed
  radius, and a plate's `50%` is taken of the whole window inside `inset(... round ...)`, which opens as a
  barrel. The dock holds no reveal code. A modifier click, a browser without view transitions, reduced
  motion and `tb-motion-off = W7` get the plain link. A press on the plate preloads the player's files,
  as a press on the card does. The player's × is unchanged.
- **The day's store (R7.2a).** `ClientDayStore` in `core/`, per coaching space and session, cleared in the
  turn the space changes or the person signs out, a late reply from the space left dropped. It keeps the
  workspace's date (`localDate`) and the day on it; a read that brings another date drops everything
  kept. The dock, which knows the address, tells the store whether Today is the page (`clientTabState`),
  never Today's component being there: on a cold start the dock is drawn before Today's file arrives, and
  the router's address reads `/` until the first navigation has ended, so the store is asked to read only
  after that navigation has ended on a page that is not Today. On Today the page reads as it does now and
  the store never reads. Today hands the store what its card shows in the frame the card is drawn, as
  copies, from an effect: the reset Today runs as it is destroyed hands nothing, so the day it last drew
  stays when the person moves on. Until the card is drawn the store keeps the day it already has for this
  space and date and the plate goes on showing it, drawn as Today draws it (START, not TODAY, for a
  session due); the card's answer replaces it in one change, and from that frame the plate and the card
  cannot differ. On Today the day is "not known" only when the store keeps none, when the player has just
  told it a workout was finished or discarded, and when Today could not read the day. On any other page
  the store reads `GET /api/training/me/today` and `/upcoming` itself and decides with the same function
  as the card (it moves to `core/` with the types and the mapper it reads; the closed-access words stay
  in the feature). It reads whenever the dock is on such a page and no known day is kept for this space:
  the dock's first draw, a move away from Today before its card was drawn or after its read failed, and
  the next move after a read of its own failed. It also reads when the dock comes back after the player,
  after a write elsewhere that changes the day, and by Today's quiet rules (trainee fix plan T6). With a
  known day kept, a move between places reads nothing. A read of the store's own that is still out when
  Today hands over or the player tells it something is dropped. The day is always the answers'
  `localDate`, never the browser's date (the minute and the fifteen minutes are counted from the last
  read, as Today counts them). The player tells it what it knows as it happens: started and sets logged
  change the look at once; finished and discarded clear it and the day is read again. What the week or
  the player said of a workout of one's own finished today is kept while the reads' `localDate` is the
  same and dropped when it moves on; a read of the two never clears it. A failed quiet read keeps what is
  shown, and the plate keeps its look, its name and its address while it is pressed or holds focus. No
  endpoint is added: web only.
- **How it arrives (audit A13b).** (1) At once: the dock's ground in its place, at its final size wherever
  the places fit one row (every phone at ordinary text), and, from R7.2b, the bare plate; the launch
  frame and the stand-in draw the same, and the failed frame draws the ground with its line and Reload
  and no plate, in the stylesheet's own night tone, with nothing in the accent colour before the brand
  and the day are known. (2) Then the places, together in one frame, when the plan and the profile have
  answered (all the plan's places when the plan could not be read), or when 1.5 s have passed
  (`ui/drawn-together.ts`), changing once when a late answer differs. Since CX16b the places also wait for the profile (`ClientSelfStore.read()` once
  the first navigation has ended, so the arriving page's own read goes first and the dock shares it: the
  kept answer or the read in flight, never a new one), so a trainee's Programs
  arrives with the rest; after the 1.5 s with the profile still out they come without it, and a late
  trainee answer adds it once. (3) Then the coach's place, in one change. (4) The unread dot when its count answers.
  (5) The plate's look: with no day kept for this space and date, on Today in the frame the card is drawn
  and never before it, elsewhere when the store's answer lands; a day already kept goes on showing while
  Today's card is read and changes, if it changes, in the frame the card is drawn. After (1) nothing
  changes the dock's size where the places fit one row; where the row wraps (larger text on a phone) the
  ground grows once, when the places arrive. No place already drawn moves except in the one late change
  of (2). Whatever is drawn with the dock or arrives later is drawn still: a look, its arc and its tick at
  their final state, the unread dot without its pop. The only exceptions are after the player closes
  and the dinner face's turn (CX18; Motion). On a cold start a dinner day stays bare until the places are
  drawn, since the face needs Food's place, so the face turns over the bare plate.
- **Motion (R7.2c).** The plate's moves are its own stylesheet (transform, opacity and stroke only), under
  no-preference and `html:not([data-tb-motion=off])`, behind a class the component leaves off when
  `tb-motion-off` names `R7.2` (`rowSwitchedOff`, as the unread mark reads W8); the dock never imports
  `core/motion/motion.ts`. The press: 0.97 over 120 ms, on an inner element. A look that changes while the
  dock is on screen (START to TODAY on a move between places, a quiet read): the new picture fades in over
  200 ms. Three moves play only after the player closes, in the frame the plate's look is first known
  again (on Today the frame the card is drawn, elsewhere when the store's read answers; the plate is bare
  until then). When that look is the tick and the player told the store in this app load that this
  workout finished: the tick draws over 320 ms, with a dash longer than the tick, so nothing shows before
  it draws, while the picture's inner group makes one full turn about the plate's centre
  (`transform-origin: 44px 44px`, never `fill-box`, never the link) over 600 ms, once. A trainee who
  started from the card is included; the first of two sessions, after which the look is START, is not.
  When that look is CONTINUE again for the same workout: the arc grows over 600 ms from the count the
  plate last drew. When that look is the week done (CX14c) and the player said the same: the full ring
  closes from the top over 600 ms while the tick draws over 320 ms, with no turn. Any other look that
  arrives, a reload and a day found finished are drawn still, the arc
  and the tick simply there: the plate has no first-paint draw-in such as the week's rings have. The one
  other arrival that moves is the dinner face (CX18, the lead's call L139): the first time it is drawn in an
  app load on its day (over the bare plate on a cold start, or over another look when the day changes with
  the app open) the plate turns over on its vertical axis, half a turn over 600 ms, drawn as a squeeze of
  the picture's inner group about its centre line (`scaleX` 1 to -1; SVG takes no 3D turn in every
  engine): the look before shows until the edge (13.1 % of the time on `--tb-ease`), the face after it, and
  both are drawn only for the turn. When a look replaces a face drawn earlier in the same app load (the
  next morning's START, or a program's session after a program is started) it turns back: after a write in the
  space the face stays while the day is read again, and goes to the bare plate only if that read fails. The day is remembered in `ClientDayStore` (`firstFace`), in memory
  only, so the next app load or the next day turns again; a move between pages swaps SAHTEIN and TODAY by
  the fade. Every move eases on `--tb-ease`. The shadow and the link never turn. With reduced motion every
  look is there at once, except the face's turn, which becomes a 200 ms cross-fade; with either switch
  nothing moves.
- **The rest on the plate (R7.3, optional).** Today a rest ends silently when the client leaves the
  player. The row moves the whole clock out of the player's card into a service that outlives the player
  and loads with it: the end time, the tick, the end itself (the buzz, the tone prepared in the ✓ tap,
  "Rest is over" for six seconds), +15 s, Skip, a wake lock of its own while a rest runs off the player
  (the player keeps `keepScreenAwake` for the workout in progress), and which workout and exercise it
  belongs to. The service writes the end time, the workout and the exercise into `ClientDayStore`, and the
  dock counts down from that end time on a tick of its own, so neither the dock nor the store imports the
  service. On every page but the player the plate shows the time left (the frame's Resting look, in
  `--tb-on-accent`; the flat plate shows it as its label), and a tap opens the player on the exercise it
  was left on (a running rest is the one time the plate opens the workout away from Today). While a rest
  counts the plate's name is "Continue workout: {name}, resting", with no seconds in it; the digits are
  hidden from screen readers, tabular, and keep counting while the plate holds focus (the one exception to
  the look held under focus). At zero the plate shows the begun workout's look again. "Rest is over" is
  said once: by the card in the player, by a hidden line in the dock's own file elsewhere, which is in the
  page before the rest ends. With reduced motion the ring steps, as the rest card's does. A workout of
  one's own rests too: a coach's workout's guided set on its guide (CX11b2), any other set at a length kept
  on the phone per exercise (trainee fix plan CX12). Its plate reads "Continue your workout, resting" until
  it has a name.
  Built in R7.3 (2026-11-25): the clock is `features/training/rest-clock.ts` (`RestClock`; its own
  `TenantAsyncScope` ends a rest on a space switch, a sign-out or an ended session). The store's record
  (`ClientDayStore.rest`, `PlateRest`) also carries the rest's length and the workout's name, for the
  ring and the plate's name, and it stays through the six seconds of "Rest is over": a record gone
  before its end time was a stop, so the dock says nothing; a dock drawn after the end never saw it
  count, so it says nothing either; a card drawn after the end shows "Rest is over" without saying it.
  The dock ticks 15 ms past each second's edge and again when the app is shown again; with motion the
  ring drains between ticks (a 1 s `stroke-dashoffset` transition), otherwise it steps. The resting
  plate is a plain link on Today too (Today's reveal leaves out `[data-look="resting"]`), and its
  address names the exercise (`?exercise=`), which the player now follows for a program's workout as
  well (`landingExerciseIndex`). The drawing's screen-reader words for this look ("Resting, 45 seconds
  left, set 6 of 14") are not used: these paragraphs give the name without seconds.

**M1. Today**
- A greeting with the coach's photo (the coach is present).
- A **hero workout card** with name, duration, exercise count and the coach's note, plus one big
  button. Since R7.2c the big button is the dock's plate (§5 M0): the card's filled Open workout,
  Continue workout and Carry on are gone, and the workout's name is the card's link, stretched over it;
  View workout, a trainee's Start a workout and its routines stay.
- A **week strip** with completion rings. Since the trainee fix plan's CX14b2 a trainee of TB Gym's own space reads
  the week's bar in its place (below); a coach's client keeps the strip.
- A nutrition macro ring, a check-in-due card and the coach's latest message.
- Audit A9 (2026-10-20): the hero's kicker names the program's week ("Week 4 of 6 · Today"; the duration
  waits for a planned time, see Follow-ups); the coach card shows the coach's newest message even after
  the client replied, read again when the live channel says a conversation changed, its day judged on
  the workspace's calendar; a sent check-in reads "Sent today · Waiting for your coach", as on Check-ins.
- Trainee fix plan CX02b (2026-12-03): a self-directed trainee, Max included, reads one line under the day's card
  that opens Membership (an open ask, then a plan running or to come, by the tier's name; none once plans end, while
  one is paused or on a failed read). On Pro with no program the brand start card is followed by a plain card (the
  first run's look), "You're on Pro until {day}." with a filled "Choose a program" (`/training/house-programs`); Start
  a workout is outlined while it shows. Both are one lazy part, and what is below waits for it so nothing is pushed
  down.
- Trainee fix plan CX03b: a trainee's header has no space mark and no "Self-directed · {space}", only the bell and Me;
  in TB Gym's own space the initials carry the word "Me" under them (the link's name stays "Me: {name}") and no
  placeholder is drawn while the coach is read. A workout of one's own that nobody named reads "Your workout" on its
  card. A coach's client's header is as before.
- Trainee fix plan CX13c1 (2026-12-05): while a trainee off Max has the first run due (CLI-032), Today hands them to
  `/start` in place of its own entry before its core draws, once a visit; T4b's "Three quick questions" card is a Max
  trainee's alone. A coach's client's Today is as before.
- Trainee fix plan CX14b1 (2026-12-05): a trainee who follows TB Gym's starter and whom no program covers today reads
  the starter's card (§6 "Today is the week"): a session due is the hero, its name the card's link to its page before
  it starts, its minutes and each move with its guide's sets over its last time; one still here says its day; a session
  done, the week done, a rest day, a new week, a paused week and the day before the start each say the next session,
  its name linking to its page so it can be done early. On a day with nothing due, "At the gym today anyway?" offers a
  workout of one's own as a text button. {Coach}'s three lines stand under the card in serif italic with a light label
  from the coach card's first name. The Pro card stays beside the starter, its "Choose a program" outlined while the
  plate reads START. A rest day of a program with a session of this week still here names it, linked to Training, in
  place of "Nothing left to do today." and "View training". A coach's client's Today is as before.
- Trainee fix plan CX14b2 (2026-12-05): above a trainee's card, in place of the strip, the week is the bar (`WeekBar`
  with the week read's standing): a pair of plates per planned session, outlined in the control line, today's in the
  accent ink with its day's letter underlined, a done pair filled; the collars shut once the week's standing is
  reached; a paused week bare. Under it one centred line: "Week 1 of Full Body Starter · 1 of 2 done", "Week 3 of 3 ·
  1 session to go" in a starter's last week, "Week 1 of Full Body Starter · paused this week", a logger's "1 of 3 this
  week" or "1 workout this week" with no target; the days are said once in a hidden list. Beside the line a follower
  of the starter has "This week's options" (a 44 px "more" button, from the house week holding the start day until the
  starter is finished) with "Pause this week" or "Carry on this week"; a session still here has the text button "Move
  it to {Monday}" under its name when CX14a names a free day. Each is sent after a fresh antiforgery token; the day
  and the week are read again, and a refusal says the server's sentence (a stale version: "This week changed on
  another phone or tab. It's up to date now, so try again."). The bar is deferred and Today's core waits for it.
- Trainee fix plan CX14d (2026-12-05): a logger's start card says "**Next up** · Pull day · last done Mon 5 Oct" above
  the routines, the routine started longest ago (never started first, ties in the order saved), its start listed first
  even past the first three; Max keeps the order saved. **One ask** under the day's card in TB Gym's own space: the Pro
  card when it shows, else the install banner (moved there from the page's foot, drawn once the plan line has said
  whether the Pro card shows); later asks (CX21's offers, CX29's calendar) take this one slot, in the order those
  rows write here. A coach's client keeps the banner at the foot.
- Trainee fix plan CX38a (2026-12-05): while "I'm fasting" is on (M8), a trainee's day card that names a session today
  or tomorrow, and the start card, say "Fasting: train 1 to 2 hours before iftar, or about 3 hours after." and, in the
  first seven house days from the day it was turned on, "First week of fasting: keep your sessions lighter than
  usual." (quiet text, never an alert); a rest day whose next session is further off says nothing. The one ask's order
  is the Pro card, then the fasting ask, then the install banner. On a house day the Umm al-Qura calendar names
  Ramadan, while the switch is off and the offer was not put away this Ramadan: "Fasting this month?" / "Turn on I'm
  fasting, and Today suggests when to train around iftar." with the outlined "I'm fasting" and "Not now" (away until
  the next Ramadan). Turned on there: "I'm fasting is on. You can turn it off on Me." with the diabetes line, until
  Today is left. On, once the Ramadan holding its first day has ended: "Ramadan has ended. Still fasting?" with "Turn it
  off" and "Keep it on". An answered ask hands the focus to the day card's heading; a browser without that calendar is
  offered nothing. TB Gym's own space alone: a coach's client's Today is as before.
- Trainee fix plan CX17c (2026-12-09): after the one ask, for a trainee on Pro or Max (the own profile's `houseTier`,
  no new request), one quiet line: "Your plate: half vegetables, a quarter protein, a quarter rice or bread. **More in
  Food**", its link a 44 px target to `/food`; the same on a training day and a rest day, numbers on or off. Free, a
  coach's client and a profile not yet known show nothing there. While "I'm fasting" is on (CX38b) it reads "Your
  plate while you fast: the same plate at iftar and suhoor, with protein at both. **More in Food**", the same link.
- Trainee fix plan CX20b5 (2026-12-11, TRN-040): a program's workout left open when its plan stopped, Upcoming's first
  item marked `finishOnly`, is the card's workout begun, after a workout of one's own in progress (L212): the state line
  "Finish your workout" (L214), the session's name as the link, the sets line, then "“{session}” in {program} is still
  open. Its plan isn't running now, so nothing more can be logged. Finish it to keep what you logged in your history."
  and the text link "Open workout" to the player (L211). No coach's note, "Also scheduled today" or more sessions.
- Trainee fix plan CX20b6 (2026-12-11, TRN-045): for a trainee whom Max does not coach, a program's card of a session
  due, done or rest day ends with CX14b's text button "Start a workout of your own" (the start card's start and
  refusals), alone beside a session due and after "At the gym today anyway?" on the other two (L217, L218), in
  `--tb-on-brand` on the hero; never while a workout is in progress, on Max or for a coach's client. The card of a
  workout of one's own open says "Also scheduled today: {session}", today's first program session not finished, a text
  link to the player there (L219); the plate keeps CONTINUE for the workout of one's own and reads START for the session
  again once it is finished.
- Trainee fix plan CX21b1 (2026-12-12, TRN-047): CX02b's Pro card becomes the first of TB Gym's offers, cards in the
  one ask's slot labelled "TB Gym offer" with an outlined link and the text button "Not interested" (one PUT after a
  fresh antiforgery token; the card goes, the focus moves to the day's card and the next ask takes the slot). Pro on:
  "{Pro} is on until {Sun 24 Jan}." with "Choose your program", filled unless the plate reads START, Start a workout
  then outlined. After the starter: "After this: {Strength Base 1}.", its weeks, days and level, the shelf's price line,
  "See it" ("See {program}") and "or run the starter again, a little heavier, free.", a link to Programs only once the
  starter is finished. A stall: "Your {Bench press} has been {65 kg × 6} for three workouts." / "A program can get it
  moving again. Week 1 is free to read." with "See the programs". The server's read (CX21a) says which; Today shows one
  only beside the start card or the starter's cards, the last two only while the house's plans hold a Pro option on
  sale. The slot's order: Pro on, the fasting ask, the starter's offer or a stall, the install banner. Never "Get Pro"
  on a card; no card on Max, beside a workout in progress or for a coach's client.
- Trainee fix plan CX21b2 (2026-12-12, TRN-036): Next up ends with its routine's best set when the routines read sends
  one: "**Next up** · Pull day · last done Mon 7 Dec · best Deadlift 125 kg × 3", the lift in its own direction, the
  set as the app writes sets and kept whole when the line wraps (L273). No request is added; no best, as before.
- Trainee fix plan CX22b (2026-12-12): on the day the starter's last session is finished, Today's card reads
  "{Full Body Starter} *finished.*" over the end CX22a reads (`GET /api/training/me/starter/{followId}/end`; the card
  waits for it, and the heading stands alone if it fails): one lift's first numbers against today's ("{Goblet squat}:
  {8 kg × 10} on day 1, {14 kg × 10} today", a named day where "day 1" or "today" would not be true, L285), {Coach}'s
  "{Three} weeks ago these moves were new. Now they're yours." (L286) labelled "— {Joelle}, to everyone who finishes
  it" (unlabelled while the coach card names nobody or cannot be read), and the outlined "See {Strength Base 1}" to the
  program's page (L288). None of {Coach}'s three lines that day; the plate, the bar and its line as built. The part is
  `app-program-end` (`features/training/program-end.*`); {Coach}'s line rules are shared in `ui/_coach-line.scss`.
- Trainee fix plan CX34b2 (2026-12-13, TRN-059): while sets of the chosen space wait on this phone, one quiet line in
  the muted colour above the day's card, "{n} sets are waiting for a signal. They’re sent by themselves." (the player's
  words, "1 set is waiting… It’s sent by itself." for one), heard once on its own status line; saved, the line goes and
  "{n} sets saved." is heard once; a refusal for good that came off the player is said on the line, in ink, once. The
  card, the plate and the bar do not change. The part is `app-today-sets-waiting`, deferred, and it starts the queue.
- Trainee fix plan CX29b2 (2026-12-13, the lead's call L422): TB Gym's own Today no longer offers the install; the one
  ask's order is Pro on, the fasting ask, the starter's offer or a stall, and with none of them the slot stays empty.
  The offer moved to the first finish (M2); Me keeps its card, and a coach's client keeps the banner at Today's foot.

**The first run (`/start`)** (trainee fix plan CX13c1, 2026-12-05). A trainee off Max, full screen (no dock), each
screen a history entry with its step in the query; the page walks back through its own entries when the run ends, so
Back from Today lands on no question, and a reload at a later step opens the first screen (nothing is kept on the
phone). The first screen: the bare bar, "How do you want to *start?*" and two large rows, "Follow a program" / "Four
questions, then {Coach}'s program for you. Free." ("Three questions" while the place is not asked; "TB Gym's" while
the coach's card is not filled) and "Just log my workouts" / "No questions. Straight to the logbook.", which ends the
run with nothing and opens Today. No "Not now". The questions, one a screen, each with "← Back" and "1 of 4" at the
top, the heading with its one serif word, the bar (pickable on the days), the line under it and the answers at the
thumb (CX13b2's rows; a tap picks and moves on): "How long have you *trained?*" (then "That points to **{name}**: you
pick each weight by feel." or "…: weights worked out from your best lifts."), "Where will you *train?*" only while
asked (then Day A's moves in one quiet line), "Which days *suit you?*" ("Next" from two days, the line saying what the
days do against the program's sessions), "What do you want *most?*", whose tap opens the reveal. The reveal: "← Change
an answer", the bar with the session letters chalked under their days, "Your *week.*", the start line ("Starts
tomorrow, Thu 3 Dec"), the green card ({Coach}'s card once filled; "**{name}** · by {Coach}"; the shelf's fact line;
"Why this one: …"; "{Coach} wrote it for exactly that start."; the goal's line), Day A open with its moves (each
opening its demo) and the other days folded, the lime **Open my week** (the page's one filled action) and the text
"I'd rather log my own workouts". Refusals say the server's sentence under the button. Since CX13c2: beside a start
line that is not today, the link-look "Start today instead" reads the week again from today and then offers "Start on
{day} instead" (one button whose words change, so it keeps the focus); while the place is not asked, "Written for a
gym. No home program yet. **I want one**" stands above the actions and thanks once tapped. A pick that needs Pro shows
its own card first, with no start line and no Open my week: the bar keeps the days with no letters, the card ends with
the shelf's price line (and "Get Pro" while asks are open), and "Day A" lists its moves' names and sets to read, with
no demo; then on Free the lime "Try {session} free" (since CX20b8, L237) ends the run with the answers and opens the
page before that session, whose way back is the program's page, and the outlined "Start with {starter}, free" turns the
reveal to the free starter, whose own Open my week follows it, and on Pro the lime "See it on Programs" ends the run with the answers and opens the shelf. Your
answers (M8) gains, while the run may run again, the follow line and the outlined "Answer the questions", which opens
`/start` at its first question, Back leaving to Me. Since CX38a, while "I'm fasting" is on, the reveal's goal line
reads "Keep your strength this month" whatever the goal, so no losing-fat line shows; the goal question keeps its
choices' words, as Your answers keeps the person's own answer (`goalWords`, `features/fasting/goal-words.ts`). Since
CX47b the goal's line says "heavier" only where the reveal's own program's later weeks rise (its `laterWeeks`, as its
page says them): "Then the same moves each week." for Get stronger on the same lifts, no line where they change or none
was read, and "Then every muscle twice a week." for Build muscle; a paid pick on Free reads the pick's own answer.

**M2. Workout player (full rebuild of the logger)**
- One exercise at a time, with a swipe or Next.
- Set rows **start at the target, with last time's numbers beside them** (TRN-029). **One tap ✓** logs
  a set as prescribed, and steppers adjust load and reps. A set whose weight goes up by a step (notes
  plan N6a) starts with its reps empty, and ✓ asks for them first. The unit is chosen once per workout,
  and since the trainee fix plan's T4b once per account: the player starts on the account's chosen unit where
  nothing in the workout names one, and a first pick becomes the account's (TRN-029 v3). Since the trainee fix plan's
  CX01, ✓ on a load with no unit asks "kg or lb?" in the kit's dark dialog, with two plates drawn face on ("20 kg",
  "45 lb", `features/training/unit-plates.ts`), and never refuses; the control reads "Your gym’s plates: kg or lb".
  A weight the coach applied says why under the lift's Last time, outside the sets: "Up 2 kg · all 3 × 10
  done on Tue", or "Same weight as last time · set 1 reached 11 of 12 on Tue 3 Nov" (notes plan N6c).
  In a workout of one's own (trainee fix plan T5a) a set with nothing last time starts from the set logged above it
  and says "Same as set 1"; ✓ with nothing typed asks for the reps; a weight more than twice last time's heaviest
  (and 10 kg or 20 lb above it) is asked about first ("Is that right?", Log it or Fix it); the player opens on the
  first exercise with work left, or the one the exercise page added, and the picker lands on the first it added.
  Since CX05b2 a workout opened again while the app is open opens first on the exercise holding typed numbers;
  since CX45a, else, coming back while the app is open, on the exercise last shown, for every workout.
  Since CX36b1 (TRN-055) a set follows its exercise's way: a hold has the weight box and a Seconds box (steps of 5),
  a bodyweight one's weight box reading "Added weight" over a "Bodyweight" placeholder; cardio has one Minutes box
  (steps of 1) and no effort; Plates shows only on a set of reps whose equipment takes plates. Every player and the
  correction sheet write a set one way ("8 reps", "60 kg", "60 kg × 5", "45 s · 10 kg", "1 min 30 s", "25 min",
  "1 h 10 min"); a coach's client's player changes only there.
- The exercise ends on **one accent button** (trainee fix plan T5a): Next exercise, with Finish grey before it, or
  Finish on the last exercise; an empty workout of one's own gives the accent to Add an exercise.
- A **rest timer ring** starts automatically, keeps time while the phone is locked, and keeps the
  screen awake (Wake Lock), asked again on every arrival at a workout in progress and after the phone let it
  go (trainee fix plan T5b). In a running workout of one's own the exercise's tools start with a **rest chip**
  (the kit's chip menu, 44 px: "Rest 1:30" or "No rest timer"; No timer, 0:30 to 5:00), its length kept on the
  phone per exercise and taken from the next set (trainee fix plan CX12); a program's workout has none.
- Since T5b, on every phone: "Workout started." is heard, not drawn; a swipe changes exercise only when more
  sideways than up or down; "Finish workout?" is the kit's dialog; × goes back to Training or the exercise page
  it was opened from, else Today; a logged set's box keeps its own unit; the player's and its sheets' answers
  are 48 px (`size="touch"`), and a client's boxes on Progress's sheets take the kit field's `density="touch"`
  (16 px text, 48 px), which coaches' screens do not.
- Exercise demo media, a note to the coach, and a PR badge with a vibration on Android.
  Built in notes plan N9b4: the shown exercise's demo plays like a GIF under its name (muted, looping, small,
  with its own pause button); Watch demo still opens it bigger with the browser's controls, now looping too.
- A **finish summary**: duration, volume, PRs and completed sets, with a share card (§5 M9). After a workout of
  one's own it has no "SESSION COMPLETE", no name line for "Workout", and counts "3" sets logged, not "3 / 3" (T5a).
  Its records tile reads "1 record" or "2 records" and is gone with no record; the lines a workout started follow
  under "Your starting line" ("3 sets · best 60 kg × 8"), unmarked; a note typed at Finish is kept, and "Workout
  done." takes focus (the trainee fix plan's CX04).
  Since the trainee fix plan's CX14d, in TB Gym's own space the tiles are one line ("34 min · 8 sets · 4 moves", whole
  minutes, nothing counting up), a starter's session is headed "Day A *done.*", the starting line's heading counts it
  ("Your starting line: 4 moves, 8 sets."), a session done late adds "Back at it. That's what counts." and the server's
  next session follows: "Next: **Saturday · Day B**" (Today's day words, "Today" on the same day; a program's session
  by its name). A logger (no starter, no program, no days answered) is then asked "How many days a week do you want to
  train?" (2, 3, 4, "Not sure yet", 48 px rows; CLI-032), sent with the profile's version, a conflict read again and
  sent once more, the answer becoming one focused line. The finish's heading is held to 21vw so "Workout" stays whole
  at 200% text on a narrow phone. A coach's client's finish is as before.
  Since CX29b1 (NOT-038), a trainee's first finish (`firstWorkout`) in TB Gym's own space, Max aside, with weekdays
  answered, asks once under "Next:" (`app-finish-calendar`): "Want a reminder before **Saturday's** session?"
  ("tomorrow's" when it is), the kit's typed "Session time" box (rule 8; when the workout started, to the half hour,
  "On the 24-hour clock, such as 18:30.", "7pm" read as 19:00 as it is typed) and "Add to my
  calendar" (filled, 48 px; Google's "add event" link in a new tab on Android, a plain link to the weekly file
  everywhere else, its address following the box) beside "Not now" (text; focus to Back to Today). After the press the
  ask becomes one focused line, "Save the events in your calendar." A program's or the starter's next session on a day
  not chosen asks nothing. At 200% text the two buttons stack.
  Since CX29b2 (NOT-038, the lead's call L421), the same first finish in TB Gym's own space, Max included, then offers
  the home screen once (`app-install-card variant="finish"`, after the calendar ask and the days question, before the
  way back): once the ask is answered, or at once where none is asked. "Keep TB Gym on your home screen" (an h3) with
  "It opens straight to your week." and "Install app" where the browser installs on request, or the four iPhone steps
  and their quieter line; "Not now" (text, 48 px) puts it away, quiets a coach's space's banner for a month on that
  phone, and hands focus to Back to Today. After the ask's "Not now" focus goes to the card's heading; after "Add to my
  calendar" the line keeps it and the card comes under it. Nothing shows where the browser cannot install, in the
  installed app, at a later finish or in a coach's space.
  Since CX47c2 (the lead's call L332), a workout started on an earlier day on the house's clock (one a trainee can only
  finish, TRN-040, or one left open overnight) shows no time, in every space: the header has no clock, neither
  "Workout time" nor "Workout took", its "Started for {day}" saying enough, and its finish's summary leaves the time
  out (the house's one line starts at its sets, "8 sets · 4 moves"; a coach's space draws no time tile, the other tiles
  in their order). Today is the day the page read, so a workout started today keeps its clock past midnight until the
  page reads again. Only the number is hidden: the finish, its duration and the past workout's page keep their minutes.
  Since CX21b2 (TRN-036), on Free a quiet "Routines saved: 2 of 3" stands under "Save as a routine" while one more
  fits (L271); at the limit the sentence takes the button's place, "Free keeps 3 routines. Remove one to save another.
  Pro keeps 50.", with the shelf's price line under it ("With Pro · USD 10 for 5 weeks · paying opens soon"; "Get Pro",
  heard "Get Pro, to keep 50 routines", to Membership only while asks are open; L270, L272), read once as the limit is
  drawn and held at two lines meanwhile, so Back to Today never moves. Under a paid plan nothing before the limit and
  its own sentence at it. Neither after "Saved as a routine.".
  Since CX22b, the finish of the starter's last session (TB Gym's own space, the summary holding `programEnd` of kind
  Starter) is headed "{Full Body Starter} *finished.*", which takes focus, and Today's part for that day (M1) stands
  right under the one line; {Coach}'s card is read as the end arrives (waited for at most 1.5 s, the sentence
  unlabelled if it fails). No next session follows, and no program card is offered (M9). A coach's client's finish
  and every other finish are as before.
  Since CX22c, the finish that completes a house program (the summary holding `programEnd` of kind Program) reads
  "PROGRAM COMPLETE" over "Workout *done.*", and `app-program-end`'s program face stands under the one line: the marked
  lift's "{lift}: {first} on day 1, {last} today" (a named day where "today" would not be true), then the text links
  "Run it again, heavier" (heard "Run {program} again, heavier") and "Next: {program}" to those programs' pages. No
  {Coach}'s sentence; the records and the program's card stay as built (M9).
- **A save that hangs** (the trainee fix plan's CX05a): every request the player waits on gives up after 8 seconds. A ✓
  out for a second says "Saving…" on its set's own line in the muted colour (other writes on the page's line, held
  still, or the picker's own line while it is open). Finish names why it waits ("Set 2 of Bench Press has numbers you
  haven’t logged.", opening that exercise).
- **Sets in chalk** (the trainee fix plan's CX34b1, TRN-059): a ✓ unanswered at 8 seconds, or met by no signal, is drawn
  logged in the muted colour with a hollow tick and "Waiting for a signal. It’s sent by itself." on its line; one line
  under the header, "{n} sets are waiting for a signal. They’re sent by themselves.", heard once, with "This phone isn’t
  keeping sets, so keep this page open until they’re saved." where the browser refuses to keep them. Its rest starts
  and the next set can be logged. Sent by itself, saved late with one polite "{n} sets saved." and no moment; Finish
  and a swap wait for them and say so; a sign-out and an ended session ask with how many would be lost. Since CX34b2 a
  sign-out from Me asks from any page while sets wait, light, "Sign out with sets not saved?" ("{n} sets you logged
  haven’t reached TB Gym yet. If you sign out now, they’re lost.", "Stay" and "Sign out anyway"); over the player its
  own question asks instead, never two. An ended session's notice, and the sign-in page after it, add "{n} sets you
  logged weren’t saved."
- **Add set with no signal** (the trainee fix plan's CX34b3, TRN-060): in a workout of one's own Add set draws the empty
  set at once and says "Set added.", signal or none, and its ✓ waits on the phone as any other; Remove last set draws the
  set gone at once. Nothing new is drawn: an empty set added waits with no line of its own, and only logged sets count on
  the workout's line and at a sign-out. While anything waits, adding or removing an exercise and Discard say "Sets are
  still waiting for a signal. Try again once they’re saved." (in the picker while it is open); an add or removal TB Gym
  refuses for good says "Set {n} of {exercise} wasn’t added. The workout changed on another phone or tab." once.
- **Back closes the top one; typed numbers wait** (the trainee fix plan's CX05b1 and CX05b2): the phone's Back with
  the picker, Plates, a sheet, a question, a menu or the demo open closes that one alone, as its × does, focus going
  where the × sends it, and the player stays: each Back closes one (a demo over the picker, then the picker). With
  nothing open, Back leaves the player as it leaves any page, and after a refused Back the history stays whole on every
  page. Leaving by ×, Back or a link asks nothing: numbers typed and not logged, and the note's words, wait while the
  app is open, and the workout opened again shows them unticked, on the first exercise holding them, the note's fold
  open. A sign-out, a space switch or an ended session with the player on screen still asks "Leave without saving?";
  a reload gets the browser's question.
- **The picker at the limit of exercises of one's own** (the trainee fix plan's CX21b3, LIB-008): under the limit's
  sentence, an outlined "Manage your exercises" opens "Your exercises", dark over the picker: "{7} of {7} used", then
  each one's name and type with an outlined "Remove". "Remove" asks in the row's place, one question at a time, with
  the library page's words, "Remove exercise" in the danger colour beside "Keep it" (L276); every button waits while it
  is sent. Removed, the row goes, the count drops, "Exercise removed." is said and focus moves to the next row's
  "Remove"; a refusal is said under its row. The sheet removes and nothing else (L275), and stays open with "Done"
  (L277); closed, "Add your own exercise" is back with focus and starts with the name searched for, else focus returns
  to "Manage your exercises". Below the limit the picker is as before, and the library page manages them (L274).
- **"Search" in the picker, and the library page's own tiles at large text** (the trainee fix plan's CX47c2): the
  picker's box says "Search" (heard "Search exercises"), which 200% text no longer cuts at 360 px; the library page's
  box kept "Search by name" until CX35b1 (L330). On the library page, where its width is under 15rem (a phone at
  200% text, never at 100% from 320 px), an own tile's name and type take the tile's whole width and the letters'
  square and the 44 px menu go on the line under them, the square at the start and the menu at the end (L329); a
  refusal under a tile still takes its whole width, and the menu is still the tile's one stop.
- **Search in plain words** (the trainee fix plan's CX35b1, over CX35a's search, LIB-010): the library page's Muscle chip
  lists "Any", then "Legs" and "Arms", then the muscles; a part and a muscle are one choice (picking one clears the
  other), the chip then reads "Muscle: Legs", the address keeps `?part=`, and Clear filters takes it off with the rest;
  one's own tiles are left out under a part as under a muscle (L342). Both boxes say "Search", heard "Search
  exercises", and take `dir="auto"`, so Arabic typed runs right to left; in the picker the magnifier keeps its room on
  the page's start side whichever way the words run (L343). Nothing found reads "Try a body part, like legs, or a move,
  like squat." under the heading on the library page and under "No exercise matches “{search}”." in the picker (L344).
  An exercise's page says "Also called {names}" in the muted colour close under its name when TB Gym gave it other
  names, each in its own direction, joined by " · " (L345). The picker gains no Muscle filter; a list's row does not
  name the other name that matched.
- **Demos on a tap in the picker** (the trainee fix plan's CX35b2, MED-021): a link's play button beside a row opens
  its sheet with YouTube's or Vimeo's player already playing, no tile first, and "Demo 2" there plays the next at once
  (L346); an upload's or a picture's looping thumbnail is that same button, heard "Watch the {exercise} demo", and its
  sheet shows that demo bigger with the browser's controls (L348, L349). The focus stays in the sheet, Escape or Back
  closes it, the frame goes with it and focus returns to the button. The workout player, an exercise's page and coaches'
  demo sheets keep TB Gym's tile first (L347); the library's cards are unchanged.
- Dark theme.
- Backend: last-performance per exercise for pre-fill, and the PR rule (named, versioned,
  server-side, per `AGENTS.md`).
- **The player's small slips** (the trainee fix plan's CX45a): its confirmations ("Set saved.", a record's sentence, a
  set or an exercise added or removed, a swap, a note) are heard, not drawn, and nothing is drawn over the page: the
  status line sits in the flow under the header, with CX05a's "Saving…" for a change on a line of its own; a record
  keeps its chip, its burst and its buzz. Enter in a set's box (weight, reps and More options' three) logs it as ✓
  does, through the same checks, and the phone's key reads Done; a held Enter's repeats do nothing, on the box and on
  the Edit set it hands focus to. A focused box draws its ring inside its edge, and an effort box out of range keeps
  its red edge outside the ring. On a
  phone on its side (32rem tall or less) the top tightens, and where the body is 36rem wide in the page's own text the
  exercise sits in two columns, its first set on the first screen (`today-training-short.scss`).
- Trainee fix plan CX03b: in TB Gym's own space the set words are plain: "Weight" ("Weight (kg)", "Weight (lb)"),
  "How hard (optional)" with "RPE, 5 to 10 in half steps", and "Reps you had left (optional)", the boxes' names and
  refusals in the same words; the library, an exercise's page and the picker say "Front of thighs", "Back of
  thighs", "Inner thighs" and "Outer thighs"; a workout of one's own that nobody named is "Your workout" (the server
  keeps storing "Workout"). A coach's client and the coaches' library keep "Load", "RPE", "Reps left" and the anatomy.
- **A coach's workout** (the trainee fix plan's CX11b2, TRN-038): the player's eyebrow reads "{program} · Week {n}"
  (" · Try" for a Try); under the exercise's name its guide reads "2 × 10–12 + 1 warm-up set" and "Pick a weight you
  could lift about 14 times.", the coach's note in the note's place, and under each set "Guide: 10–12 reps · about 2
  reps left · rest 1:30" with the set's own note. A guided set's reps start at the guide's lowest (TRN-029 v4) and its
  ✓ starts the guide's rest, the dock's plate counting it; a set beyond the guide has no line and no rest. Finish asks
  for no name, and history and its page name the program as a program's workout does. The words are
  `features/training/session-guide.models.ts`, shared with the shelf's session page.
- **The health self-check** (the trainee fix plan's CX15, CLI-031): before a session TB Gym hands over starts (a
  program's session, or a coach's workout) a trainee of TB Gym's own space whom Max does not coach (Free and Pro) is
  asked three Yes-or-No questions in the kit's sheet, "Before you start", "Three questions. Only the date stays on this
  phone.": each a group of two native radios, the question in ink at the body's size, each answer 48 px; Continue is
  filled and never disabled ("Answer all three questions first." under the first one left), and after a yes the state's
  sentence takes focus with one outlined button in Continue's place, "My doctor has cleared me" or "My doctor said yes".
  Over the player the sheet is dark and stays through Back, which closes it alone, starting nothing (CX05b1). Only the
  date stays on the phone, for a year. The first such workout the player then shows in progress carries one quiet line
  above the exercise, outside its two columns on a phone on its side, `role="note"`: "Stop at once and get medical
  help if you feel chest pain, faintness, dizziness or unusual shortness of breath."
- **I'm fasting** (the trainee fix plan's CX38a): while it is on (M8), every workout in TB Gym's own space carries
  "Feel faint, shaky or confused? Stop training at once." where the self-check's stop line stands, under it when both
  show: the same quiet `role="note"` line, never a live region (`today-training-moments.scss`).
- **Finish-only** (the trainee fix plan's CX20b3, TRN-040): a program's workout left open when its plan stopped, as
  Upcoming marks it or as soon as a write to it is refused `program_plan_closed` (no read), opens with one banner first
  in the quiet lines' place, the quiet line's ink on a panel (`role="note"`, `data-finish-only`), and no stop or fasting
  line beside it. Every set's boxes and steppers, ✓, Edit set, More options' boxes, the unit switch and the swap are
  disabled where they stand, numbers typed staying in them; the note box goes, unless it holds words, kept read-only to
  copy. The exercises, logged sets, demos, How to do it, Plates and Finish stay. Finish waits only for a ✓ still on its
  way, sends no typed note, and after a 409 conflict says the server's sentence and reads the workout by its address for
  its version, opening the finish screen where that read shows it finished.
- **The share of the max** (CX20b3, STR-024): where the read sends `maxShare` and the lift was not swapped, the target
  line reads "Target: 5 reps · 97.5 kg · 70% of your 140 kg max · RPE 8 …", the phrase text after the Plates button,
  moving to the next line whole (`.max-share`, no-break spaces before "kg" and "max"); the weight holds the dot before
  it (`.target-load`, on one line), so that dot never stands alone on a line.

**M3. Training**
- The program overview (week x of y, sessions done/missed) and history with PRs.
- Built in R2.5b at `/training/program` (the Training tab; the player stays at `/training/today`):
  a brand hero with "Week 3 of 8", sessions done and missed, the end date, one segment per week and
  the one action (start or continue today's workout, else the next session). This week's sessions
  follow with Done, Missed, Today or In progress; other weeks sit behind disclosures, and a week the
  client cannot see yet says when it opens. Finished workouts list sets, volume, time and their PRs,
  four at first. States and records come from the server (TRN-019, TRN-020).
- Audit A9 (2026-10-20): the week in focus says its number and days ("Week 3 · Sun 18 Oct – Sat 24 Oct"),
  since a program's week can start on any weekday while Today's strip is the calendar week; a missed
  session of the running program offers "Do it now" (asked once, then the player), and a session done
  late reads "Done late" with the day it was done, as the coach's timeline does (TRN-020 v2).
- Critique B19 (TRN-031): a coach can keep finished programs back, and the server then sends none, so with
  nothing running or coming the page shows its empty state above Finished workouts. No word of why.
- Notes plan N9b4: a self-directed trainee's Training (and Today's start card) offers "Browse exercises",
  TB Gym's pool at `/training/pool`: a search, Muscle and Equipment chips kept in the address, cards whose demos
  loop like a GIF with one "Pause demos", and an exercise's page with its clip, its facts, "How to do it" and
  "Start a workout" ("Add to your workout" while one is unfinished). Since trainee fix plan CX36b2 its facts say
  "Logged in · Seconds" or "Logged in · Minutes" after Type for a hold or cardio, and nothing for reps and weight.
  The sheet for an exercise of one's own asks "How you log it" under Type, and in TB Gym's own space alone the staff's
  exercise editor asks "How a trainee logs it" after Type ("Seconds for a hold such as a plank; minutes for cardio
  such as a walk."), each "Reps and weight", "Seconds (a hold)" or "Minutes (cardio)"; once a set is logged on one's
  own the sheet says both, "Sets are logged on it, so its type and how it’s logged stay as they are." The staff's lift
  history writes a timed set as the player does ("45 s", "45 s · 10 kg", "25 min"), with no point on its line.
- Trainee fix plan CX11b1: the page before a session of TB Gym's program, `/training/house-sessions/:sessionId`
  (Training stays lit). A back link to Programs or Today, "{program} · Week {n}" over the session's name, "{n} moves."
  with "Pick weights you could lift about {k} times." when every move gives the same number, the session's note; each
  move with its sets, reps, rest and typed weight, its own "could lift" when the lede does not say it, its note, last
  time, its demo and "How to do it" folded; and one filled action, "Start {session}", which opens the player on a
  workout of one's own named after it. Done, a try used, the starter not followed and every other refusal are said
  before a tap, from the server's read.
- Trainee fix plan CX15: a trainee's Do it now (after its question) and Start now, and the page before a session's
  "Start {session}", ask the health self-check first (§5 M2); closed, nothing starts and the button works again.
- Trainee fix plan CX42b: in TB Gym's own space (Free, Pro and Max) Training is the logbook. A trainee with no program
  leads with "Start a workout" (filled) and "Browse exercises" alone, on day one too: no picture, heading or
  description ("Train on your own" is retired; Max keeps "No program yet"). "Finished workouts" reads "Your logbook",
  before the first workout "Each workout you finish is kept here, with its sets and any records. Your first one sets
  your starting line.", and a row whose workout started lines says "Your starting line: 3 moves, 6 sets." after its
  records, said and never marked. Every client's past workout's page lists the lines it started after its exercises,
  as the finish does ("3 sets · best 60 kg × 8"), headed "Your starting line" (with the counts in TB Gym's own space)
  and with no "Next time" line. A coach's client's Training keeps "Finished workouts" and no line.
- Trainee fix plan CX20b5 (2026-12-11): a program whose own plan stopped is told by the program's read (`planClosed`),
  no longer guessed from Upcoming. Its hero keeps the closed sentence, then "One workout is still open." with "Finish
  it" (the accent action, named "Finish it: {session}") to the player at the workout Upcoming marks finish-only, and,
  while the trainee's own profile says Pro runs, "Your plan is running." with "Choose a program" to Programs: a quiet
  link beside Finish it, the accent action without it (L213). The week under the hero stays closed; never on Max.
- Trainee fix plan CX20b6 (2026-12-11, TRN-045): a trainee whom Max does not coach keeps workouts of their own beside a
  running program. Its foot, under the weeks, reads "Start a workout of your own" (outlined) beside "Browse exercises";
  "Your routines" and the logbook's "Start from this workout" stay; the hero's Start or Continue workout is the page's
  one filled button. With no program running the foot is as before ("Start a workout", filled). Max keeps nothing
  beside their coach's program (L215), and no "TB Gym's programs" link comes back (L216).
- Trainee fix plan CX21b2 (2026-12-12, TRN-036): a past workout's page of one's own says what the finish says under
  and in "Save as a routine"'s place (M2): the count on Free before the limit, the sentence with Pro's price line at
  it; after a save the count or the limit follows.
- Trainee fix plan CX22c (2026-12-12, TRN-050, TRN-051): a trainee's finished program (Free and Pro) reads "Program
  complete" when every session was done (the program's own read; with one missed "Program finished" as before, L290).
  Once the hero is drawn it reads the end (`GET /api/training/me/programs/{programId}/end`) and adds under the weeks
  "Your first numbers against your last" with every line in the read's order, "{lift}: {first} on day 1, {last} on
  {day} · best {set}" (the best only when sent; said, never marked), then after "Share your program", still the one
  filled action, the outlined "Run it again, heavier" to the program's page and the text link "Next: {program}" (L292).
  While the read is out or if it fails the hero stands as built. Max and a coach's client read nothing new.

**M4. Nutrition day**
- A **day strip** instead of a date input.
- Macro rings, meals as cards, "Ate as planned" in one tap, swap to an alternative, and add a
  custom food. Since critique B5a (2026-10-29) a meal with options says "Choose one" and lists them as
  rows, the coach's option 1 chosen, each with its recipe; "I ate this" logs the one picked, a logged
  meal is logged again only for another option, and "Change servings" replaces "Swap or adjust".
- Friendly states, e.g. "Your coach hasn't set a meal plan yet". Never "No authorized nutrition
  plan".
- Built in R4.4d: a meal's recipe name opens the **recipe sheet**: the cover photo, prep and cook time
  and the yield as chips, "Your plan: 1 serving · 432 kcal" with its grams, the ingredients for the
  client's portion with "Amounts for: Your portion | Whole recipe" when the two differ (raw or cooked
  said beside the amount) and the method as numbered steps, then **Print recipe**. Each option's row has
  its own Recipe button (B5a). It reads the client's own copy (NUT-006). Raw or cooked is said
  after an amount ("170 g cooked") unless the food's name says it. A meal card leads with its recipe's
  photo when it has one. The day now follows the person's light or dark setting (checked in dark), so it
  and its sheet always share one mode; paper is always light.
- Trainee fix plan CX03b: a trainee on Free or Pro, whose plan holds no meal plan, reads one card, "Meal plans come
  with Max", "With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and
  Pro you train on your own." and Back to Today (`MaxFeatureCard`), with no coach's lede and no week of days. A
  closed sentence follows who reads it: "TB Gym has paused your access, so meals are closed." to a trainee, words
  that name no coach while who reads is not known, a coach's client's as before. Since CX17b1b the card leads with
  "Open Food" (`/food`, outlined) before Back to Today; Check-ins' card keeps Back to Today alone.

**Food (`/food`; trainee fix plan CX17b1, CX17b2, CX17c, CX38b)**
- A trainee of TB Gym's own space logs what they ate here, on every tier (the owner's food ladder of 3 December
  2026): Free calories, with today's total and the house's week; Pro protein, carbs and fat too; Max the coach's meal
  plan besides. A lazy section of its own (`features/food/`), its guard letting in only such a trainee: any other
  client goes to Meals, staff to Meal plans. `/nutrition` typed by such a trainee opens Food. A coach's client keeps
  Nutrition, Meals and Me as they are.
- Top to bottom (CX17b1a): "Your meal plan" with "Open your meal plan" (outlined) where the plan holds Nutrition;
  the check, or numbers off, or the day; "General guidance, not medical advice." at the foot. The day: "Today ·
  {weekday d MMM}", the total ("1,450 kcal today", or "Nothing logged yet today."), Pro's "Protein · Carbs · Fat"
  line, the entries each with its amount, kcal and Remove (no question; the toast says "Removed {name}."), then
  "Add food", or on a day Max's meal plan covers CX17a's "Your meal plan covers this day. Log it there." in its
  place. "This week": the house's seven days from its first, a letter and the day's kcal (and Pro's "P 92 g", whole grams), in one row on a phone, today
  marked, each day said whole to a screen reader. "Hide numbers" (text) last.
- The check comes before the first number on a phone: "Numbers aren't right for everyone. …" with "None of these
  apply" (filled) and "One applies" (outlined). "None" is kept on this phone for the account (CLI-019); "One
  applies" turns numbers off on the server and drops the phone's answer. Numbers off (NUT-016, NUT-017) shows
  "Numbers are off." / "What you logged is kept." with "Show numbers" (outlined), which asks the check again unless
  this phone holds "None". No number anywhere while it holds: no entry, total, week or a food's kcal in the sheet.
- Add food, a sheet: "Search TB Gym's foods" from two letters, each result with its own line ("89 kcal per 100 g"),
  then the amount in the food's unit ("Amount (g)", "Amount (ml)", "Servings"); or "Type it yourself": "What you
  ate", "Calories (kcal)" and, on Pro and Max, "Protein (g), optional", "Carbs (g), optional", "Fat (g), optional"
  (all three or none). "Day" offers today and the week's earlier days. Where TB Gym lists no food the sheet is the
  typed way alone. The browser works nothing out: every number comes back from the server.
- Nothing red: the page uses no danger tone, not for a total, a day over or a removal.
- Pro's numbers (CX17b2), on Pro and Max while numbers show, above the day: "Your *numbers.*" with protein first
  ("Protein · 92 g of 131 g") and the calories as the one number the read shows ("Calories · 1,450 kcal of 2,300
  kcal"), never a percent, a ring past full, an "over" or red. Under them the bound guard's sentence, the plan's
  "This is as low as TB Gym goes. A dietitian can set a plan for you." (or LowBmi's) with "**Get help**", and the
  week's sentence for this house week ("This week your target moved down 100 kcal, …"); Food asks for the week's
  check itself when the read says it is due. "How this was worked out", the kit's disclosure: the inputs, the parts
  with their method and version, the floor, protein and the number, in the read's order and the second person.
  "Change your answers" (outlined) and "Use my own number" (quiet text). With no target in force, "Your daily
  target" / "Answer a few questions, and TB Gym works out a starting target." with "Start" (outlined) stands in its
  place and opens the set-up sheet (sex used by the formula, the height only while missing, your kind of day, steps,
  workouts a week, your goal and pace, your weight with Progress's Log weight where none is kept), whose own button is
  "Work out my target". "Your own number", a sheet with one box and "Use this number": under the floor the server's
  sentence shows with Get help in the sheet's own tone, the number kept; once kept it reads "Your own number. TB Gym
  worked out 2,300 kcal." and "Your own number doesn't move each week.", and the set-up says "Working out your target
  replaces your own number." (the way back). On a day Max's meal plan covers, "Your meal plan's targets" (protein
  first, the plan's own numbers) alone: no app target, set-up or own number. The body-data yes opens over either
  sheet on the server's 409.
- The plate guide (CX17c), on Pro and Max (where the read says `macrosShown`): after "Hide numbers" and before the
  doors while numbers show; first, above "Numbers are off.", while numbers are off; under the check's card, with no
  numbers, while the check asks (it stands, busy, until the server turns numbers on). A lazy part of
  `features/food/` with no coach on it. "Your *plate.*" with "Use your hand to size a meal: it's always with you.", a drawn plate
  seen from above (inline SVG in the page's tokens, hidden from screen readers) beside or above its four labels as
  text ("Vegetables · half", "Protein · a quarter", "Rice, bread or potato · a quarter", "Oil, nuts or cheese · a
  little"), the hand sentence, and the goal's two lines, the reader's own first (`goalWords`; one "Keep your
  strength this month" while fasting). "Protein today": four drawn palms to tick, each a 44 px button with
  `aria-pressed`, "Protein today · 2 of 4" as a polite status and "Your palm ticks stay only on this phone. Signing
  out wipes them." (CLI-019). "Ten Lebanese dishes": a card each with "A serving: 1/2 cup (100 g)" and, while numbers
  show, "113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g" with the note on typical numbers; the credit link to
  Hoteit et al. "Lebanon's food guide": the Cedar Food Guide's seven lines under "For a 2,000-calorie day, …" (or
  "For an adult's day, …" while numbers are off), with "Read the guide" to FAO's page. Then the pregnancy and
  diabetes lines in a quiet panel. On Pro and Max the check's card ends "Your plate still works, and a doctor or
  dietitian can set yours."
- While "I'm fasting" is on (CX38b; Q14 (a)), on Pro and Max: the guide opens with a panel of its own above the plate,
  "While you fast" with "**Iftar:** break your fast, then fill your plate as usual.", "**Suhoor:** the same plate, with
  protein. Try not to miss it." and "Drink water through the evening, between iftar and suhoor.", then CX38a's
  sources, linked; no number, so it stays with numbers off and under the check. The plate, the palms and the dishes
  stay as they are; the goal's lines are one "Keep your strength this month" and the pregnancy line keeps its words
  (L141). Under Pro's target, the same number: "While you fast, split it between iftar and suhoor, with protein at
  both." (L140; not under a Max meal plan's own targets). Max, in the meal plan's card under its link: "Your coach
  doesn't see I'm fasting. Tell them in Messages, so your meal plan fits." Free's Food does not change.
- The doors (CX17b1b; default 5, prices at each Free limit), after "Hide numbers" and shown whatever stands above
  them: on Free "With Pro: protein, carbs and fat, a daily target worked out for you, and a guide to filling your
  plate." (CX17b2, CX17c) over the shelf's price line (`priceLine`, its link named "Get
  Pro"); on Free and Pro "A meal plan made for you comes with Max.", with "See Max" to Membership only while the
  plans read lists a Max plan; on Max none. Words and text links in one quiet card: "Add food" stays the one filled
  button. The foot reads "General guidance, not medical advice. **Get help**" on every tier.
- Get help (`/get-help`, CX17b1b): any client's page, in the person's light or dark with no serif word: "Get help",
  "If food or training feels out of control, you don't have to figure it out alone.", "Signs to watch for" (four),
  "If any of these sounds like you, talk to a doctor.", the National Lifeline's sentence with "Call 1564" (`tel:1564`,
  the page's one filled button), and in TB Gym's own space TB Gym's WhatsApp, "Questions about TB Gym's plans or
  paying? Message TB Gym on WhatsApp at {number} · {hours}." with the health line, where the house's plans read sends
  a contact (since CX30 to every trainee not blocked). It lights no place in the dock. Linked from Food's foot and Me.

**M5. Progress**
- A hero **weight trend chart** with a weekly-average band and a range switch (4 w / 12 w / All).
- A "Log weight" bottom sheet; its button sits in the range row. With fewer than three weigh-ins the
  chart shows the readings, the change and "Log 1 more weigh-in" instead of a trend line, and the
  weekly average is a darker dashed line (after the R2.5a audit).
- Measurement deltas.
- A photo timeline with a before/after slider.
- A strength PR list.
- The full history sits behind "All entries" and never renders empty days. Estimation method names
  are never shown to clients.
- Built in R5.3c: the dashboard's Log weight, Manage and View all lead to **Your entries** (`/progress`,
  follows dark mode, a column as wide as Today): Weight, Measurements and Photos as tabs, the one in the
  address (`?tab=`). Weight lists the days with a weigh-in, newest first, in the unit chosen (kg or lb,
  starting from Me's), each with who added it ("Added by you", "Added by your coach") and "Entered as 175.9
  lb" when it was typed in the other unit; a row's menu has Correct the weight, Wrong day and See changes.
  Measurements list each day's lines in the order a tape is taken (waist, chest, hips, thigh, arm, body fat)
  in centimetres or inches. Photos show each day's front, side and back side by side, with what the client
  removed in a closed list of their own. Each tab reads the last year and Show earlier reads the year before.
  Log weight, Log measurements (one sheet, a box for each line, only the ones with a number are saved) and
  Add photos (a place for each pose) open as sheets; a number out of range is told in words with the server's
  limits, a day cannot be in the future, and a sheet with typed work asks before it closes. Correcting and
  removing ask what was wrong with one tap (the server always keeps a reason). A line or photo the server
  refuses stays marked with its reason while the others are saved, and pressing Save again sends only what
  is still to do. A photo opens small and loads its full size only on request; removing it says who will no
  longer see it. A coach sees the same tabs inside the client's Progress, with the client named, and a short
  "How the trend is worked out" in words (method, version, settings and the days it covers) that a client
  never sees.
- Audit A9 (2026-10-20): See changes on a moved weigh-in lists "Moved from Mon 19 Oct" with its reason and the
  corrections made before the move (PRG-011); the dashboard's span ends on its last day; Manage, View all and
  the entries link, and the entries' row menus, are 44 px targets; and the client's pages keep scroll padding
  the height of the tab bar, so a control reached by keyboard stops above it (since R7.1b the dock's host:
  the dock and the gap under it).
- Trainee fix plan CX03b: a trainee's last panel reads "Meal plans" over "Meal plans come with Max, coached by TB
  Gym." (the eyebrow stays); a block of the whole platform and every other reader keep "Nutrition logging". Since
  CX42c it is one quiet line at the page's foot, and since CX17b1b it ends with the link "Open Food" (`/food`).
- Trainee fix plan CX45b2: a body weight shows to one decimal, half away from zero (PRG-001): the hero and its
  count-up, the chart's readings, its scrub and its Chart values, All entries and Your entries' rows ("78.0 kg" for
  172 lb read in kg); the chart's change is worked out from the two weights as shown, so it adds up and no sign
  stands beside "0.0". What was typed still shows as typed ("Entered as 172 lb"). Under the weight the person reads
  "Last weighed 2 Dec · 3 weigh-ins in this period"; a coach keeps "12 of 84 days recorded". All entries writes its
  days as Your entries does ("Wed 2 Dec", the year for another year), and Chart values as the app does.
  Measurements kept up to two decimals until CX42d.
- Trainee fix plan CX42c: the person's own Progress in TB Gym's own space (Free, Pro, Max, and a client the house
  invited) reads, under "Progress" and its lede: "Your lifts" first, all-time, with its ⓘ (the records list as built;
  "Your starting line" while one workout lies behind it, each lift's best set with no mark, then "Next time, these are
  the numbers to beat."; before any workout "After your first workout, each move’s starting line shows here." and Open
  Training; a refused or failed read "Your lifts couldn’t be loaded." and Try again); then the period's row (the range
  switch and Free's reach note, which set every section after it, L101); "Your workouts" only with a count; "Your
  weight line" with "+ Log weight" and "All weigh-ins" (Open Your entries) at its foot, and "Weighing in is optional.
  Once a week, at the same time of day, is enough to draw your line." with none; one "Measurements and photos" card,
  "Optional. Add them only if you want to." with Add measurements and Add photos when it holds neither; and the meal
  plans' line as one quiet line for Free and Pro (Max keeps its card). No capital labels and no footnote. A coach's
  client's own Progress and a coach's read keep the page above (L100). On every Progress the weight chart's first
  reading, its change and its last stack when the chart is narrower than 16rem (a phone at 200% text), so none runs
  past the card.
- Trainee fix plan CX42d, for every reader (L102): the trend line joins the estimates across the days between
  weigh-ins and breaks only where two lie further apart than the warm-up the view sends (PRG-007); the legend names
  "Trend estimate" only while a line is drawn. The weight card shows one change, the weekly means' beside the figure;
  the readings show their two weigh-ins with no chip between them, and the chip only while the card shows none (All,
  or one week). Measurements read to one decimal on Progress and Your entries ("80.0 cm"), each change from the two
  values as shown, "Entered as 31.5 in" as typed. On the person's own Progress in TB Gym's own space, "Hide my weight
  line" stands beside "+ Log weight" while the card shows a weight; saved on the account (PRG-016), the card then reads
  "Your weight line is hidden." with "+ Log weight" and "Show my weight line", and nothing of the weight, its span or
  All weigh-ins; the range switch stays in the period's row. The heading takes focus after each change, and a failed
  save reads "That didn’t save. Try again." under the button. A coach's client's own Progress and a coach's read show
  no switch.
- Trainee fix plan CX43b (Q9 (a), PRG-017): once the owner publishes the body-data consent, the person's own Log
  weight, Log measurements and Add photos in TB Gym's own space read whether the yes is due as they open, and while it
  is, Save first opens "Body data consent" over the sheet: the published version's sentence, "Read the Body data
  consent (version {v})" opening its page in a new tab, D6's sentence (`TB_GYM_COACH_SEES`, whatever it reads then),
  and "Not now" beside "Yes, keep them" (L107), stacked at 200% text. Yes records the acceptance, then the entry goes
  with its own toast; Not now, × or Escape keeps what was typed and nothing else, "Nothing is kept until you say yes.",
  focus back on Save; a failed yes reads "Your answer couldn’t be saved, so nothing was kept. Try again.". Log
  measurements asks once for all its lines, Add photos once before its first upload; a version replaced meanwhile is
  read and asked again, and the server's 409 opens it too. Once said, no sheet asks again. Coaches' sheets never ask:
  the house's staff read the server's sentence in the sheet's summary.
- Trainee fix plan CX37b (STR-028, L379 to L384): in TB Gym's own space a lift's name in "Your lifts" opens its page
  (`/progress/lifts/{id}`: records, its line, "Your workouts" newest first), and "Show all {n} lifts" ends a list that
  leaves lifts out; an exercise's page says "Your history" once logged, with "See your history" (back link "Exercise").

**M6. Check-in**
- A step-by-step form (one question per screen, a progress bar), photo capture, and a
  confirmation.
- Built in R2.4c: the check-ins page leads with the check-in due first (coach's face and note,
  question count, Start or Continue) and keeps sent ones collapsed. The flow saves as it goes,
  resumes where it was left, holds a required question until it is answered, and ends on a review
  with Edit on every answer. The photo step is optional and saves progress photos (see follow-ups).
  The review pins Back and Send above the tab bar with a count of answers (not on a short landscape
  window), and Edit is a touch-size button (after the R2.5a audit). Since R7.1b the pinned bar draws the
  page's tone from its foot to the window's foot, so nothing of the answers shows under the floating dock.
  Since R7.2b it ends at or above the plate's top while the plate is round (the published height has its rise).
- Trainee fix plan CX03b: a trainee whose plan holds no check-ins reads "Check-ins come with Max", Max's line and
  Back to Today on the check-ins page (no coach's lede) and in a check-in's closed card; the closed sentences
  follow who reads them, as on M4.

**M7. Messages**
- The same chat components as C6.
- Built in R2.5a: a client with one coach lands straight in that thread; a second (a former
  coach's, read-only) brings the inbox back. Messages are grouped by day ("Today", "Mon 28 Sep"),
  quick messages from one side join into a run, and a "New messages" line marks where the unread
  began and stays for the visit. Edit and remove wait behind each message's options. Enter sends
  on a desktop keyboard (Shift+Enter is a new line); on a phone the round send button does. A working
  live channel shows nothing; only reconnecting or offline earns a line, and offline offers a check.
  Phones show the inbox or a thread with the composer pinned above the tabs (since R7.1b above the
  floating dock, the page's tone under it to the window's foot; since R7.2b at or above the plate's top while
  the plate is round); wide screens show both. Since R7.1c the
  dock's Messages place is the coach (initials over the first name) where the client has one to write to.
  On a phone the thread header (back, face, name) sticks to the top, below the coach's top bar
  (`--tb-topbar-block-size`, published by `CoachShell`).
  The pieces (`ConversationList`, `ChatBubble`, `ChatComposer`, `chat-timeline.ts`) live in
  `features/messaging`, the one screen that uses them.
- Trainee fix plan CX03b: a trainee whose plan holds no Messages reads "Messages come with Max" and Max's line over
  Back to Today in place of "No messages yet"; a client's empty list waits for who reads it and the plan's answer,
  and a closed thread's sentence follows who reads it, as on M4. Staff are never asked who they are.

**M8. Me**
- Profile, units, notifications, switching workspace and sign-out.
- Built in R2.5c at `/me`, reached from the avatar on Today (Me is not a tab). A brand card holds the
  client's initials, name and email, and their coach as a pill with a face that opens the chat (plain
  text when messaging is not in the plan, left out when the coach cannot be read). Rows lead to My
  profile (rebuilt in R5.3b), Notifications (rebuilt in R5.1c) and Password and security (rebuilt in R5.2a).
  Appearance
  (Device, Light, Dark; its line reads "Device follows the light or dark setting of this phone or computer.",
  trainee fix plan CX09) and Weights (kg, lb; "Body weight" until the trainee fix plan's T4b) are inline and
  save as they are chosen, one at a time, on the account (CLI-017), so they follow the client to a new phone or
  the installed app; a refused save puts the control back and says so. Weights is the starting unit of
  weigh-ins, the Progress screens and, once chosen, the workout player where nothing names a unit (TRN-029
  v3): stored weights stay kilograms (ADR 0009) and nothing is converted. Until it is chosen neither unit shows picked
  and the line reads "Not chosen yet" ("· asked at your first weighted set" for a trainee nobody coaches; trainee fix plan CX01).
  With more than one place they train (a coach's space, TB Gym), "Where you train" switches between them.
  Me follows dark mode (marked `REDESIGNED`), and the install card sits above Sign out.
- Built in notes plan N4b (CLI-021): under Your coach and the coach's name, the certificate lines the server
  sends, each its sentence on its own row in a `<bdi>`, in quiet text and nothing else (no pill, icon or count),
  inside the card, which stays the link to Messages; with no lines the card is exactly as before.
- Trainee fix plan CX03b: a trainee's card reads their plan, "{tier} · {line}" ("Free · training with TB Gym",
  "Pro · TB Gym's programs"), or "Training with TB Gym" when no plan is named, beside TB Gym's mark or logo and over
  the who-sees sentence; a Max trainee's card stays the coach's. In TB Gym's own space Close your account reads
  "Leave TB Gym and any coach you have, and erase your details." Since CX17b1b Account ends, in TB Gym's own space
  alone (Max included), with "Get help" / "If food or training feels out of control" (the `info` icon) to
  `/get-help`, before a platform admin's rows; a coach's client's Me does not change.
- Trainee fix plan CX45b1, My profile (`/profile`): the set-up lede ends "Your answers are saved at the end of each
  step." ("A few short questions about you and your training." for a trainee; "A few short questions so your coach
  can plan for you." for a coach's client and a Max trainee), and a finished profile reads "Your details and answers.
  Change your answers with Edit." ("What your coach knows about you. …" in the coach's voice). In the intake's
  height and weight boxes, the coach's sheets too, choosing the other unit empties the box and never converts
  (focus stays on the switch; the step then holds unsaved work); Progress's sheets keep the number. A person's own
  finish with a starting weight, while the account never chose a unit, makes that weight's unit the account's
  (`AccountWeightUnit.adopt`, CLI-017); a staff sheet never does.
- Trainee fix plan CX13b2, Your answers: for a trainee off Max, Me's row reads "Your answers" / "What you told TB Gym,
  and your details", and `/profile` is Your answers (tab "Your answers | TB Gym"), never the set-up steps, whatever
  the status: a row an answer (how long they trained, where, only while the place is asked or kept, their days, what
  they want, their gym's plates), each with its use and an outlined Change opening a sheet with the question
  (`features/answers/answer-question.ts`; the days on the week's bar, two or more) or CX01's two plates, Save and Not
  now. Save sends the answers as they stand under the profile's version (a conflict re-reads and sends once more;
  a refusal stays in the sheet); the plates save on the account. About you follows with its Edit (no height box
  while none is kept and the profile is not Completed); Your goal and Your day and food show only holding an answer.
  A Max trainee and a coach's client keep My profile and its steps. Since CX17c, on Pro the goal's use line reads
  "Used to explain your program and your plate" (Food's plate guide reads the goal); Free keeps "Used to explain
  your program".
- Trainee fix plan CX38a (2026-12-05): a trainee of TB Gym's own space, Max included, has under Weights the kit's
  checkbox "I'm fasting", its hint tied to it: "Today suggests when to train around iftar, and to keep your first week
  lighter. Kept only on this phone: signing out turns it off." It saves at once on this phone (CLI-019's phone rule),
  never on the account. While it is on, under it: "Have diabetes, or take medicine for blood sugar or blood pressure?
  Ask your doctor before training while fasting.", "Feel faint, shaky or confused? Stop training at once." and
  "Sources: Aspetar's Ramadan guidelines · The British Dietetic Association", two links opening outside the app. Its
  own lazy component (`features/fasting/fasting-switch.ts`); a coach's client has none.
- Trainee fix plan CX30 (the owner's Q2 (a)): a trainee of TB Gym's own space, Max included, has in Account, right
  under Membership, a row "Questions about your plan or paying?" / "WhatsApp TB Gym at {number} · {hours}" (the
  `messages` icon, no chevron), one link opening a chat outside the app with the membership message, and "Please don't
  send health details on WhatsApp." under the row, outside the link. Its own lazy component
  (`features/account/me-whatsapp.ts`) reads the plans read once Me is drawn; its row stays hidden while the read is
  out, on a failure, or with no contact (a blocked trainee, an empty number). A coach's client has none.

**My plan and Membership (`/plan`; critique B10a, notes plan N9c2, trainee fix plan CX02b)**
- A coach's client reads My plan: each plan's brand card (its name, dates, what's included, Sessions so far for a
  pack, Ask to renew in its last days). A self-directed person of TB Gym's own space, Max included, reads the same
  page as Membership: its heading, the tab's title, Me's row, Progress's Free line and the programs page's ask line,
  named once from the own profile so it never changes under them; the route stays `/plan`.
- Membership, in order: the open ask (Whish number with Copy, "Send {price} from your own Whish account.", I've paid;
  once said sent, "TB Gym checks its Whish account by hand…"), the paid plans (a running Pro adds an outlined
  "Choose a program"; a cancelled one says TB Gym cancelled it and they are on Free), then Free as one quiet row,
  "Free · no end date · since {day}". Plans you can add follows, Pro before Max, each with "Adds to Free: …" in place
  of chips and each option's length and price on one line; Pro adds "See the programs". While asks are closed (no
  Whish number yet; trainee fix plan CX16b, the coachless plan's default 5) the plans on sale still show, each option
  with the muted "Paying opens soon" in place of its Ask for and Max with no "You can still ask" line: nothing opens or
  is sent. Max's group shows TB Gym's coach's card under the plan's name once the house's settings hold the name
  (trainee fix plan CX19c, Q2 (a); the Max application, until CX40 redraws it).
- TB Gym's WhatsApp (D11, widened by the owner's Q2 (a), trainee fix plan CX30), whenever the house sends it (every
  trainee not blocked), once on the page: on the open ask, else under the first paid plan still to end, else at the
  foot of Plans you can add, else under Free's row; "Something wrong, or it's taking long?" once the money was said
  sent, "Questions about your plan?" on the ask or under a plan, else "Questions about TB Gym's plans or paying?",
  then the hours and "Please don't send health details on WhatsApp." The number is a `wa.me` link that opens a chat
  outside the app with a ready message (paying for {plan}, the money sent for {plan}, my membership, TB Gym's plans),
  drawn by one shared line (`features/account/house-whatsapp.ts`). The "Ask for" sheet says "Questions first? Ask us on
  WhatsApp at {number} · {hours}." and the "I've paid" sheet "Questions? Ask us on WhatsApp at …", above their
  buttons, both with the paying message.
- The page reads again, quietly, when it is shown again and when a notice arrives while it is open, so a booked or
  closed ask never still offers I've paid; a quiet read that fails keeps what is shown. Since CX30 a new ask reads
  nothing more: the contact the page holds moves onto it. The trainee's part is a lazy component, downloaded by
  trainees alone.

**Notifications (coach and client, R5.1c)**
- Reached from the bell in the coach's top bar and on the client's Today. One screen for both, in
  the person's mode: notices in days, newest first, each with a small picture of what it is about,
  its title, one line of detail and the time; unread ones tinted with a dot and "unread" for screen
  readers. All and Unread (the server filters), Mark all as read while anything is unread, Settings
  top right, and "Show earlier notifications" for the next 25. A notice with somewhere to go is a
  link that marks it read on the way; one with nowhere better (a plan reminder) is a button that
  marks it read. Coming back to the tab reads the first page again, and the badge reads its count
  again then and once a minute while shown. Settings is one card per channel (in the app, always
  on; email; quiet hours, whose times appear once switched on) with Save and the leave warning.

**M9. Share cards (R6)**
- The starter has no card (trainee fix plan CX22b, the coachless plan's default 9): its last finish offers a record's
  card as any finish does, and no program card. A starter card is a new card and waits for the owner's yes. A house
  program's completing finish and its Training hero (CX22c) keep the program's card as built.
- A branded image of a PR, a finished program or a before/after. **Created only by the client,
  with explicit consent every time, and never automatic.** It markets the coach on Instagram, and
  it is how top Lebanese coaches get clients.
- Decided 2026-10-11, when the owner opened R6: consent is the client's own tap after a preview,
  asked every time and never remembered; a before-and-after first names its photos and dates. The
  image is made on the phone, and TB Gym uploads, stores and posts nothing. A photo export is
  recorded on the server (CLI-008). The words are the app's own, not a legal document.
- Built in R6.1a (records and programs): the workout's finish summary shows the prototype's tilted card
  in the coach's accent, for the program the workout finished (every session done) or else its first new
  record, with one button that names what it offers (Share your record, Share a record, Share your
  program or Share your progress). On Training, a finished program's hero offers Share your program.
  Either opens a sheet holding the picture itself: a 1080 × 1920 story PNG drawn on the device, with the
  coach's brand behind and the accent card, which mirrors on a right-to-left page. The card
  carries the kicker, the number in Instrument Serif, the lift or the program, the client's first name,
  "coached by" the coaching space, and its logo on a white tile (or its initials). The sheet has a choice
  when the workout gave several cards, Share through the phone's share sheet where the device can share
  pictures, Save image (a download named for the card), and above the buttons "Only you can share this,
  and your coach never posts for you. The picture is made on this device; TB Gym doesn't upload or keep
  it." Over the player the sheet is dark; on Training it follows the person's mode. A record's card says
  the load in the unit lifted, never converted. A program's card gives its weeks, the workouts finished in
  it and the records they set, read from the server (TRN-030).
  Since the trainee fix plan's CX47c2 (L331), the card's top row wraps: a kicker too wide beside the mark at large
  text ("PROGRAM COMPLETE", "HEAVIEST WEIGHT" at 360 px with 200% text) takes its line alone and breaks between words,
  the mark under it keeping the card's end edge; at 100% text nothing moves, and the shared picture is drawn apart.
- Built in R6.1b (before and after): Share a before and after sits under Progress's photos and beside Add
  photos on Your entries, for the client only, once a pose has photos on two days. Its sheet reads every
  year of the client's photos and starts at the pose's first photo and its latest (a choice of pose when
  several qualify); each side is changed from the pose's photos, the before always earlier than the
  after. Use these photos shows the confirmation: both photos named with their dates, the time between
  them, and "The picture is made on this device. TB Gym keeps a note that you made it, with these two
  photos and the time, but never the picture. Nothing is posted for you." Make the picture records the
  export on the server first (PRG-013), then the two photos are read at full size and the picture is made:
  the two photos whole side by side, labelled Before and After, over the tilted accent card with the time
  between them, each photo's date and "coached by" the space, in the R6.1a share sheet (Share, Save image).
  A photo removed meanwhile is refused and the photos are read again to choose from; nothing is remembered,
  and every picture made is its own record.

### Signed-out and website
- These are already the strongest part.
- Pre-render the homepage at build time for Google and link previews (R6.2a); sign-in too, so its form
  is on screen before the scripts arrive (audit A11b). An unknown address gets a not-found page in the
  signed-out frame, or in the person's own shell once signed in, never a silent trip home (A11b).
- A homepage rebuilt as one of one, after research, with a GSAP scroll story at its heart, on the
  homepage only (R6.2b); then the premium rebuild on real device pictures of the sample demo, with
  four pinned week stages, six feature rows and a build-time `/changelog` page (R6.2f). Later, when
  the owner has made it in Jitter: a real product video loop in the hero (R6.2c).
- Notes plan N10c (the owner's word of 7 Nov 2026, decision 19's note): Sunday's stage no longer
  says that logged sets suggest a max. Its second sentence says Lea reads every weight a changed
  training max moves before it lands, and its coach window, `maxes-dark`, is the Training maxes
  panel as it is now, taken again from the sample demo.
- Notes plan N2 (decision 23, 7 Nov 2026): the homepage also opens at `/about`, for someone signed
  in too, filling the window with no sidebar, top bar or tabs. Signed in, "Back to Today" stands
  where Sign in does (the header, the phone menu, the foot), and "Start your coaching space", the
  six rows' links and the clients strip's Sign in are not drawn; every link within the page stays
  on `/about`. That address says noindex, counts nothing and loads no analytics script for someone
  signed in; the sign-up page counts one visit for a visitor, as What changed does.
- Notes plan N9a2 (decision 25, 12 Nov 2026): TB Gym's own sign-up for people with no coach, `/train`
  and its form `/train/sign-up`, in the signed-out frame and TB Gym's colours, open to a visitor and to
  someone signed in (who signs up with their own account, inside their shell). It says what the server
  says: open, full for the week ("It opens again on Monday.") or closed, naming no house while closed;
  it asks search engines to leave it out while closed (the form page always). It counted nothing until
  the trainee fix plan's CX23b (R20): since then a visitor's opening of `/train` and of `/train/sign-up`
  is counted once, by its path and campaign tags alone, and nothing for someone signed in. Since
  the trainee fix plan's CX06b (Q5) the homepage's door to it is in the HTML the build writes, whatever
  sign-up's state: "Training on your own? *Start free* →" under the hero's two actions (a line, not a
  pill), "Train on your own, free" last in the phone Menu, and the facts line "Have a coach? They send
  you the invitation. No coach? Train with TB Gym, free." with its link; someone signed in on `/about`
  gets none, and the facts line's first half alone. The foot's link went.
  Since the trainee fix plan's CX06a (3 Dec 2026) `/train` is rendered ahead of time and drawn open for a
  visitor: the drawn bar, "Train with TB Gym. *Free.*", one 56px lime pill to the form ("Create my free
  account"), Sign in in the header, then Who sees what, Lebanon and a way to the coaches' homepage. Full
  reads "This week's places are taken. We open more on Monday."; closed reads "Sign-up opens soon.". The
  page stays light on a dark phone; a dark signed-out page waits for the owner. Since the trainee fix plan's CX19c
  (Q2 (a)) TB Gym's coach's card (a 72 px round photo when the web build holds one, "{name}, TB Gym's coach" and up to
  two lines) stands first below the first screen, above Who sees what, once the live read answers open or full with
  the coach's name; it is never in the pre-rendered HTML and moves nothing on the first screen.
  Since the trainee fix plan's CX13d (5 Dec 2026) the first screen speaks phase B's words: the bare week bar
  (`ui/week-bar.ts`, Monday first, a picture), "Your first week, *in a minute.*", "Sign up, answer a few questions,
  and TB Gym's coach puts a week of training on the days you choose. Free, and it stays free.", the lime pill
  "Start free", then "Only want a logbook? Start without a plan" (the same form; the first run offers "Just log my
  workouts" after the password), then "No card…" and Sign in as before. Its title and preview read "Your first
  week of training, free · TB Gym" over a new picture at the same address. Full, closed and someone signed in keep
  their states, and CX19c's card stays first below the first screen.
  Since the trainee fix plan's CX30 (the owner's Q2 (a)) TB Gym's own WhatsApp shows once the live read sends it (open
  or full, the house's number set): "Questions first? WhatsApp us at {number} · {hours}." with "Please don't send
  health details on WhatsApp.", its chat opening on the joining message, just before the clock line (the person
  training here too), and while full in place of the website's "Write to us on WhatsApp"; full with the house's number
  empty, and closed always, keep the website's link. Check your email (the form's answer, and the page `?sent=1` opens)
  ends with "Still nothing after 5 minutes? WhatsApp us at {number} · {hours}.", after Send it again, with the
  no-email message: a later rewrite of the page keeps that line last.

---

## 6. Words: the glossary

The engine keeps its precise names in code. Screens use the words on the right.

| System word (code only) | Screen word |
| --- | --- |
| Mesocycle, primary mesocycle | Program block, or just Program |
| Assign snapshot | Assign program |
| Program template version | Program (v2 shown only in history) |
| Client enrollment | Plan |
| Product offer | Price option |
| Enrollment entitlement / coverage | What's included |
| Working max | Training max |
| Duplicate and transform | Build next block |
| Estimate strategy / EWMA | *(never shown to clients; coaches see "trend" with an info tip)* |
| Authorized / entitlement errors | "Not in your plan. Ask your coach." |
| Workspace | Your coaching space (owners), or the coach's name (clients) |
| Release client | End coaching |
| Published week (a mesocycle week) | Shared with client |
| Bodyweight observation | Weigh-in |
| BodyweightTrendEwma | Smoothed average *(coaches only)* |
| Canonical food | Food |
| Training session, saved session (`TrainingSessionView`, `SavedSessionTemplate`) | Workout, saved workout *(coach screens; "session" is kept for a paid 1-on-1 hour, critique B10)* |
| Set type Normal | Working *(top, back-off, drop and failure sets are working sets too)* |
| Product offer label | Name for this price |
| Coaching product description | Description |
| Plate split (`plates-greedy-v1`, presentation only) | Plates; "Per side: 15, 1.25", "Just the bar", "Lighter than the bar" (motion plan W11) |

**A trainee's words** (trainee fix plan T3b, 18 Nov 2026). A trainee of TB Gym's own space on Free or Pro reads
TB Gym as the one acting; a Max trainee keeps a client's words. Screens pick them from `ClientSelfStore`'s voice,
and while it is not known they say what is true for anyone, never a coach's words. The full list is the plan's
appendix A.

| A coach's client reads | A trainee reads |
| --- | --- |
| Your coach, your coaching space | TB Gym; "TB Gym's coach" where a person is meant |
| Your coaching plan | Your plan |
| TB Gym's pool *(retired for everyone)* | TB Gym's exercises, the exercise library |
| Pass *(retired for everyone)* | Plan |
| Note for your coach, Send note | Note (optional), Save note: "Kept with this workout. Nobody at TB Gym is told." |
| Your coaches *(Me, for everyone)* | Where you train |
| *(no tier)* | Free, Pro, Max, from `core/i18n/house-tier-names.ts` (Q3, trainee fix plan CX03a); never "Pro+", the code's `ProPlus` |
| Ask for Pro+ *(retired)* | On the programs page, Pro's price at each card's foot: "With Pro · {price} for {length}", then "Get Pro", or " · paying opens soon" while it can't be asked for (trainee fix plan CX16b); Membership's "Paying opens soon" in place of Ask for |
| *(no health questions)* | The health self-check is "Before you start" (trainee fix plan CX15), never "the PAR-Q" |
| Not in your plan. Ask your coach. *(Meals, Check-ins, Messages)* | Meal plans, Check-ins, Messages "come with Max", with Max's line (trainee fix plan CX03b); "TB Gym has paused your access, so … closed." |
| *(the initials alone, on Today)* | The initials over "Me" *(TB Gym's own space, for everyone there; CX03b)* |
| Self-directed · {space} *(retired)* | No mark on Today; Me's card reads "Free · training with TB Gym", "Pro · TB Gym's programs" or "Training with TB Gym" |
| Leave {space} | Leave TB Gym; "Leave TB Gym?" with Stay filled *(TB Gym's own space)* |
| Load, Load (kg) *(the player)* | Weight, Weight (kg) *(TB Gym's own space; the place, not the voice)* |
| RPE (optional), Reps left (optional) | How hard (optional), "RPE, 5 to 10 in half steps"; Reps you had left (optional) |
| Quadriceps, Hamstrings, Adductors, Abductors *(the coaches' library)* | Front of thighs, Back of thighs, Inner thighs, Outer thighs *(TB Gym's library, an exercise's page, the picker)* |
| Workout *(a workout of one's own nobody named, as stored)* | Your workout |
| Finished workouts *(Training)* | Your logbook *(TB Gym's own space, Max included; trainee fix plan CX42b)* |
| Personal records, All entries *(Progress)* | Your lifts ("Your starting line" after one workout), All weigh-ins *(the person's own Progress in TB Gym's own space; CX42c)* |
| Your weight trend; Bodyweight *(Progress)* | Your weight line *(the same; CX42c)* |
| `hidesWeightLine` *(the account)* | Hide my weight line, Show my weight line, "Your weight line is hidden." *(the same; CX42d)* |
| `BodyDataConsent` *(a legal kind)*; `body_data_consent_required` | Body data consent; "Yes, keep them", "Not now", "Nothing is kept until you say yes." *(TB Gym's own space; CX43b)* |
| Target: *(a program's set, in the player)* | Guide: *(a coach's workout's set, CX11b2; the guide is never a prescription)* |
| Nutrition *(the dock's place)*; the calorie log, `FoodLogEntry` | Food *(every trainee of TB Gym's own space, Max included; CX17b1)* |
| `numbersOff` *(CX39a)*; the food check *(kept on the phone)* | Hide numbers, Show numbers, "Numbers are off."; None of these apply, One applies *(Food; CX17b1)* |
| Help, support *(no page before)* | Get help *(Food's foot and, in TB Gym's own space, Me; CX17b1b)* |
| `SelfServeTarget`, `OwnNutritionTarget` *(CX39a)*; the coach's "About {name}" | Your numbers, How this was worked out, Change your answers, Your daily target, Work out my target; Sex used by the formula, Your kind of day ("On your feet"), Steps a day, on average, Workouts a week, Your goal, Your pace *(Food; CX17b2)* |
| `PersonChosenTarget` *(CX39a)* | Use my own number, Your own number, Use this number *(Food; CX17b2)* |
| Back to Today *(Meals' closed card)*; Meal plans come with Max *(Progress's foot)* | Open Food first, then Back to Today; "… coached by TB Gym. Open Food" *(a trainee on Free or Pro; CX17b1b)* |
| `HouseContact`, `TraineeSignUpContactView`, a `wa.me` link *(D11)* | "WhatsApp us at {number}" (`/train`, Check your email), "Ask us on WhatsApp at {number}" (the plan sheets), "Message TB Gym on WhatsApp at {number}" (Membership, Get help), "WhatsApp TB Gym at {number}" (Me), each with "Please don't send health details on WhatsApp."; never a button *(trainee fix plan CX30)* |
| The plate guide, hand portions, food exchange *(the coachless plan; Hoteit et al.; the Cedar Food Guide)* | Your plate, Protein today, Ten Lebanese dishes, Lebanon's food guide *(Food on Pro and Max)*; More in Food *(Today's plate line; CX17c)* |

**The staff's words for a trainee** (trainee fix plan T15b, 3 Dec 2026). In TB Gym's own space the staff read a
trainee as one (`trainee`, on Max too), with the tier's name from `core/i18n/house-tier-names.ts` (Q3); a Max
trainee keeps a coach's client's words where a coach is meant. Staff keep their own verbs ("Book plan", "books").

| A coach's client | A trainee (TB Gym's own space) |
| --- | --- |
| On track | Free, Pro or Max; "Trainee" while blocked |
| Coached by …, Waiting for a coach | Trains on their own (Max keeps both) |
| Active · 41 days left | Free · no end date |
| Messages go through …, Messaging isn't part of this plan. | Free and Pro have no Messages. |
| Coach and access, Coach | TB Gym and access, Named coach |
| End coaching, End coaching permanently | Remove from TB Gym, Remove permanently |
| Not set up yet, Setting up is not finished | not shown off Max |
| Nobody needs attention right now, Show all clients (an empty list) | No Free trainee needs attention right now, Show every Free trainee (a tier chosen) |
| The answers {name} gave when setting up. *(the intake's lede)* | The details and answers {name} gave TB Gym. *(off Max, CX13b1)* |
| *(no coded answers)* | Their answers: Trained, Trains, Days, Wants; "Only {first name} changes these." *(CX13b1)* |
| *(no such tile)* | Asked for a home program: "Trainees who tapped I want one" *(the House page, CX13b1)* |
| Couldn’t save this set … Retry; TB Gym didn’t answer in time, so this set may not be saved … Tap the tick to try again. | Waiting for a signal. It’s sent by itself. · {n} sets are waiting for a signal. They’re sent by themselves. · {n} sets saved. *(the player, CX34b1)* |

**The answers' words** (trainee fix plan CX13b1, 5 Dec 2026). A trainee's coded answers (CLI-032) read, from
`features/answers/answers.models.ts`: "Never, or not for years", "Under a year", "One to three years", "More than
three years"; "A gym" ("At a gym" after Trains), "At home, with dumbbells", "At home, with nothing"; "Lose fat",
"Build muscle", "Get stronger", "Feel fitter" ("To lose fat"… after Wants); the days chosen in the house's week
order ("Thu, Sat", all seven "Every day"), "{n} days a week" for a count alone, "Not sure yet" for the mark, and
"Not answered yet" for none.

**The calendar ask** (trainee fix plan CX29b1, 13 Dec 2026). At a trainee's first finish: "Want a reminder before
{Saturday}'s session?" ("tomorrow's"), "Session time" with "On the 24-hour clock, such as 18:30.", "Add to my
calendar", "Not now", and after the press "Save the
events in your calendar."; the event is "Training · TB Gym". "30 minutes" is said nowhere (Google's link sets no alarm).

**The install moment** (trainee fix plan CX29b2, 13 Dec 2026). At a trainee's first finish: "Keep TB Gym on your home
screen", "It opens straight to your week.", "Install app", "Not now". On every install card on an iPhone (the finish,
Me, a coach's client's Today): "Tap ⋯, then Share" (heard "Tap More, then Share"), "Choose Add to Home Screen", "Keep
Open as Web App on", "Tap Add", and under them "If you see a Share button in the bar, tap it instead of ⋯." Me and a
coach's client's Today keep "Add TB Gym to your home screen" and "Open it like any app: full screen, one tap from your
home screen."

**Your answers** (trainee fix plan CX13b2, 5 Dec 2026). Me's row "Your answers" / "What you told TB Gym, and your
details"; the page's lede "What you told TB Gym, and what each answer is used for."; the rows "You've trained" ·
"Used to pick your program", "Where you train" · "Used to pick your program's moves", "Your days" · "Used for your
week and reminders" (since CX29b1), "You want" · "Used to explain your program", "Your gym's plates" · Me's line or "Asked at your first weighted
set"; Change, named "Change your days" and so on. The sheets are titled by their question ("How long have you
trained?", "Where will you train?", "Which days suit you?", "What do you want most?", "Your gym's plates: kg or lb");
the days add "Tap two or more. You can move them any week.", "Pick a second day: two days at least." for one and the
days' names for more, and refuse one with "Choose two days or more."; a save says "Your answer was saved."; a failed
one "Your answer wasn't saved. Try again." ("Your gym's plates weren't saved. Try again."). A change that moves the
reveal's pick off the starter followed: "Your program keeps running. {name} is on Programs for after it."

**The first run** (trainee fix plan CX13c1, 5 Dec 2026). The tab "Your first week | TB Gym"; "How do you want to
start?"; "Follow a program" / "Four questions, then {Coach}'s program for you. Free." ("Three questions…", "…then TB
Gym's program for you. Free."); "Just log my workouts" / "No questions. Straight to the logbook."; "Back", "1 of 4";
"That points to {name}: you pick each weight by feel." / "…: weights worked out from your best lifts."; "Day A: Goblet
squat and Push-up."; the days' lines ("{name} is {n} days a week. Can you find a second day?", "…another day?",
"Thursday and Saturday. Two is enough to start; you can move them any week.", "{days}. You can move them any week.",
"{name} has {n} sessions a week. Your other days can be workouts of your own."); "Next"; "Change an answer"; "Your
week."; "Starts today, Wed 2 Dec" / "Starts tomorrow, Thu 3 Dec" / "Starts Sat 5 Dec"; "· by {Coach}" ("· by TB
Gym's coach"); "Why this one: {reason}, and {days}." (the sentences in the trainee fix plan's section 3); "{Coach}
wrote it for exactly that start."; the goal's lines ("For losing fat, food matters as much as training.", "Then every
muscle twice a week, a little heavier each time.", "Then the same moves, a little heavier each week.", and since CX47b
"Then every muscle twice a week." and "Then the same moves each week." where the program's weeks do not rise); "Day A ·
Thursday"; "Open my week"; "I'd rather log my own workouts"; "TB Gym has no program to start here right now.";
"Your week couldn't be saved. Try again." ("This couldn't be saved. Try again." for "Just log my workouts"); "This
couldn't load. Try again.", "Try again", "Go to Today", "Open Today"; "This day couldn't load." Since CX13c2: "Start
today instead", "Start on {day} instead"; "Written for a gym. No home program yet." and on the shelf "No home program
yet.", each with "I want one", then "Thanks. TB Gym has noted it." ("This couldn't be saved. Try again." when not
sent); "Day A" over a paid pick's moves; "Start with {starter}, free"; "See it on Programs"; "Get Pro"; Your answers'
"Answer the questions"; the shelf's "Start on {weekday}" and its toast "{program} starts on {weekday}.". Since CX20b1
the start sheet: "Start {program}"; "Your days: {days}"; "Its days if you start today: {days}"; "Choose which days you
train, at least {n}, and it follows them."; "Change" ("Change your days"); "Start today, or any day until {day}: all
{n} weeks then fit inside your Pro." ("…: its week then fits inside your Pro." for one week); "Start today: it is the
last day all {n} weeks fit inside your Pro." ("…the last day its week fits…"); "Your best lifts"; "Your training max is
the heaviest weight you could lift once with good form on a normal day, not your best ever. The program takes a
percentage of it: with 100 kg, a set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start.
After that it holds for the whole block."; "Start today"; "Not now"; and on a card "You've started the most programs one
day holds. Start the next one tomorrow.". Gone: "Start {program}?", "It runs {n} weeks, from today until …", "Start
program", "Your maxes", "Type your maxes", "Change your maxes", "Save maxes", "Your maxes are saved." and "{lift}: not
typed yet". Since CX20b2, under each lift: "Work it out from a recent set" ("Work it out from a recent set, {lift}");
"Weight"; "Reps" with "A set of 1 to 10 reps."; "Enter 1 to 10 reps."; "Enter a weight above 0 and at most 500 kg, with
two decimals at most." (the server's sentence, in the program's unit); "Working it out…"; "Estimated max {estimate}.
Training max at {percent}%: {max}."; "Use {max}"; "Close"; "The estimate could not be worked out. Try again."; and under
the box "Worked out today from {weight} × {reps}.". Since CX20b3, in the player: the banner "This program's plan isn't
running now. You can't log more here. Finish the workout to keep what you logged." and, after a target's weight, "{percent}%
of your {max} {unit} max". Since CX20b4, on Programs: "Start by {day}. It has to end before your plan does."; on Free
"With Pro for {length} you have {n} days to start it." ("1 day") and "With Pro for {length} it can't start: the block is
longer than the plan."; "Stop this program" ("Stop this program, {program}"); the dialog "Stop {program}?" with "Its
sessions close today and can't be reopened. Everything you logged stays in your history.", "You can start another program
straight away, or this one again from week 1." (or either half alone), "Your plan still ends on {day}.", "Block {n+1} of
{run} opens only after block {n} has run to its last day.", "No other program fits the days left on this plan.", "This
one can't start again on this plan: its last day to start has passed.", "Stop program" and "Keep going"; the toast
"{program} stopped."; "Finish the workout you started first." (the server's) and "Couldn't stop it. …" (the starter's
Stop's); "Finish the workout you started in "{program}" first. Then you can start another program."; "A workout you
started in "{program}" is still open. Its plan isn't running now."; "Finish that workout"; "You finished {program}. It
keeps its days until {day}." and on a card "You finished "{program}", and it keeps its days until {day}. One program at
a time…". Gone: "Last day to start it under this plan: {day}" and the two "…its plan has ended…" sentences. Since CX20b5,
on Today's card: "Finish your workout"; "“{session}” in {program} is still open. Its plan isn't running now, so nothing
more can be logged. Finish it to keep what you logged in your history." (without a program's name "“{session}” is still
open. …"); "Open workout". On Training's closed hero: "One workout is still open."; "Finish it" ("Finish it: {session}");
"Your plan is running."; "Choose a program". Since CX20b6, beside a running program: "Start a workout of your own" (Training's
foot and Today's program card, "At the gym today anyway?" before it where nothing is due); "Also scheduled today:
{session}" on the card of a workout of one's own; the shelf's lede "… Follow one at a time; your own workouts stay open
beside it." Gone: "You follow one at a time." Since CX20b7, on a shelf card: "See week 1" ("See week 1, {program}"),
"See the week" on a start-here card (gone: the card's "Week 1" fold and "· main lift"); on a program's page: "Week 1,
in full"; "3 × 5: lift it 5 times, rest, then do that twice more." ("2 × 10: … then 10 more."; "1 × 10: lift it 10
times."; "4 × 5: … then do that 3 more times."; "8 to 10 times" for a range); "Your days." and "Its days if you start
today."; "Weeks 2 to {n}" ("Week 2") with "The same lifts, a little heavier each week.", "The same lifts." or "They are
on Training once you start it."; "From {Coach}" ("About this program"); the six questions "What if I miss a day?", "Can I
stop?", "I've never done these lifts", "What if it's too heavy?", "Can I do it at home?" and "What comes after?" with
the lead's call L221's answers; "This program couldn't be loaded."; "TB Gym doesn't offer this program now."
Since CX20b8, on a program's page: "Pro" over "Adds to Free: TB Gym's programs, one at a time." and the shelf's price
line; "Pro until {day}"; "Get Pro to start" ("Get Pro to start {program}"); "Paying opens soon"; "You asked for Pro.
Membership shows where it stands." with "Membership"; "Try {session} free" ("Try {session} free, {program}", also on a
shelf card and the reveal); "You started {session} on {day}." with "Carry on"; "You tried {session} on {day}." with
"Open workout"; "Start this program"; "{program} runs until {day}." with "Open Training"; "Finish that workout"; "Start
it on Programs"; "You're on Max, so your coach picks your program and puts it on Training." ("You're on Max. TB Gym will
give you a new coach, who picks your program."). A try's page names its program as its way back.
Since CX20b9, for the house's staff: "What trainees read about it (optional)" in the offer sheet (what trainees read on
a program's page; the builder's description stays the team's); "With {plan}, {option}, a trainee can start {program}
only on the day the plan is booked.", "… only in the plan's first {n} days." and "… can never start {program}: the block
is longer than the plan.", each followed by "Sell a plan at least a week longer than the block."; in the publish preview
"TB Gym offers this program to trainees. Publishing changes what the next trainee who starts it copies." Gone from the
offer sheet: "Trainees also read the program's description."
Since CX47b, on a trainee's Training tab: "{firstName} stopped it on {day}."; "Plan closed"; "{firstName}'s plan for this
program isn't running now, so its sessions are closed."; "Only the workout left open can be finished."; "Closed" on a
session; "Its plan isn't running now, so its maxes stay as they were."

**Today is the week** (trainee fix plan CX14b1, 5 Dec 2026). "Still here": a session of this house week planned for an
earlier day and not started, which can still be done this week; never "missed", never counted, never red (R11). The
starter's card: "Today · Day A", "about {35} minutes", "{Goblet squat} · {2 × 10}" over "last time {8 kg × 10}" or
"first time"; "{Thursday}'s session is still here."; "Day A done." with "Next: {Tuesday} · Day B"; "Week {1} done."
with "{2} of {2}. That's the whole week."; "Rest day." with "Next: {Tuesday} · Day B, about {35} minutes."; "New week."
with "Day B is {Tuesday}."; "This week is paused." with "Day B is next, on {Tuesday}."; "Tomorrow · Day A" with "about
{35} minutes · {4} moves"; "At the gym today anyway? Start a workout of your own". A day within six days is its
weekday's whole name, a later one `houseDay`'s. {Coach}'s lines, labelled "— {Coach}, to everyone starting out",
"… after session one", "… in week one" (unlabelled while the coach card names nobody). A program's rest day: "{Lower B}
is still here. Do it today; the week ends {Sunday}." ("… the week ends today."; "Do it today." without the week). The
way back's bar: "Open my week" (was "Open Today"). Since CX14b2 the bar's line: "Week {1} of {Full Body Starter} ·
{1} of {2} done"; "Week {3} of {3} · {1} session to go"; "Week {1} of {Full Body Starter} · paused this week"; a logger's "{1} of {3}
this week", or "Nothing logged this week yet", "{1} workout this week" with no target; its hidden days "{Monday}: Day
A, done", "… no session"; "This week's options", "Pause this week", "Carry on this week"; "Move it to {Monday}";
"Couldn't change this week. Try again." ("… Check your connection and try again."), "This week changed on another
phone or tab. It's up to date now, so try again.".

**TB Gym's offers** (trainee fix plan CX21b1, 12 Dec 2026). On Today, labelled "TB Gym offer", each with "Not
interested": "{Pro} is on until {Sun 24 Jan}." with "Choose your program"; "After this: {program}." over "{4} weeks ·
{2} days a week · {for people who've used a barbell}." and the shelf's price line, with "See it" ("See {program}") and
"or run the starter again, a little heavier, free."; "Your {lift} has been {65 kg × 6} for three workouts." with "A
program can get it moving again. Week 1 is free to read." and "See the programs"; "Couldn't save that. Check your
connection and try again.". Gone: "You're on Pro until {day}.", "Choose a program to follow." and the card's "Choose a
program".

**What Free keeps of routines** (trainee fix plan CX21b2, 12 Dec 2026). Under "Save as a routine" on Free: "Routines
saved: {2} of {3}". At the limit: "{Free} keeps {3} routines. Remove one to save another. {Pro} keeps {50}." ("{Free}
keeps 1 routine. Remove it to save another. {Pro} keeps {50}."), the shelf's "With {Pro} · {USD 10} for {5 weeks} ·
paying opens soon" and "Get {Pro}" (heard "Get {Pro}, to keep {50} routines"). Today's Next up: "· best {Deadlift}
{125 kg × 3}".

**Exercises of one's own at the limit** (trainee fix plan CX21b3, 12 Dec 2026). In the picker, under "You can keep {7}
exercises of your own. Remove one to add another.": "Manage your exercises", which opens "Your exercises" with "{7} of
{7} used" and, on each row, "Remove" (heard "Remove {name}"); its question, in the row's place, is the library page's:
"Remove {name}?", "Workouts you did with it stay in your history.", "Routines that have it start without it.", "Remove
exercise" and "Keep it"; then "Exercise removed." and "Done". These words live once, in `own-exercises.models.ts`.

**Search in the picker** (trainee fix plan CX47c2, 13 Dec 2026). The picker's box says "Search", heard "Search
exercises"; the exercise library page's box says "Search" too since CX35b1 (L330, L343).

**Search in plain words** (trainee fix plan CX35b1, 13 Dec 2026). The Muscle chip's "Legs" and "Arms" ("Muscle: Legs"
once chosen); nothing found: "Try a body part, like legs, or a move, like squat."; an exercise's page: "Also called
{names}", the names joined by " · ".

**Holds and cardio** (trainee fix plan CX36b1 and CX36b2, 13 Dec 2026). The player's boxes "Seconds", "Minutes" and
"Added weight" over "Bodyweight"; a set written "8 reps", "60 kg × 5", "45 s · 10 kg", "1 min 30 s", "25 min" or
"1 h 10 min"; "Type the seconds before logging this set." and "Type the minutes before logging this set.". How it is
logged: "How you log it" (one's own) and "How a trainee logs it" (the house's staff), each "Reps and weight",
"Seconds (a hold)", "Minutes (cardio)"; an exercise's page "Logged in · Seconds" or "Logged in · Minutes".

**A lift's page** (trainee fix plan CX37b, 13 Dec 2026). Progress's "Show all {n} lifts"; the page's "Your starting
line", "Your records" and "Your workouts"; its line "Your last {n} workouts · {day} to {day}", measuring "Estimated
max", "Heaviest weight", "Most reps", "Longest hold" or "Minutes"; an exercise's page "Your history" with "See your
history".

**A program's end** (trainee fix plan CX22b, 12 Dec 2026). The starter's last finish and Today that day: "{Full Body
Starter} *finished.*"; "{lift}: {first} on day 1, {last} today", each set as the app writes sets ("{8 kg × 10}",
"{12 reps}") and "on {Thu 3 Dec}" where "day 1" or "today" would not be true; {Coach}'s "{Three} weeks ago these moves
were new. Now they're yours." ("Two" to "Twelve" in words, figures beyond; "These moves were new this week. Now
they're yours."), labelled "— {Coach}, to everyone who finishes it"; "See {program}". A house program's end (CX22c): "Program
complete" on Training and "PROGRAM COMPLETE" on its completing finish; "Your first numbers against your last" over rows
"{lift}: {first} on day 1, {last} on {day}" with "· best {set}" when the read sends one; "Run it again, heavier" (heard
"Run {program} again, heavier") and "Next: {program}". A program run before: "Run it again, heavier" on its card and its
page's foot; "You finished it on {day}." above the foot; the sheet's title "Run {program} again"; "These are the maxes
you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.", "Heavier than
last time on {lifts}.", "Lighter than last time on {lifts}." and "Last time {value}." under a box that differs.

**The age and the phone** (trainee fix plan CX45b1, 4 Dec 2026). On My profile, in every voice, a date of birth under
18 reads "You have to be 18 or older."; the staff's intake sheets and Invite a client keep "Clients have to be 18 or
older.". The house's own age, on a trainee's profile, reads "TB Gym is open to people aged {N} or older.". A new or
changed phone that is no number reads "Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces
or dashes between groups." at its box (CLI-006).

**Days and weights** (trainee fix plan CX45b2, 4 Dec 2026). Every date field writes its day as the app does, "Wed 2
Dec" or "3 Nov 2025", and reads each day aloud as "Wednesday 2 December 2026". Progress shows a body weight to one
decimal and tells the person "1 weigh-in in this period" or "12 weigh-ins in this period" where a coach reads "12 of
84 days recorded". Month-first dates outside the profile and Progress wait for a later words pass (the inbox's days,
workout note times, the Meals day, billing and admin dates).

**I'm fasting** (trainee fix plan CX38a, 5 Dec 2026). The switch is "I'm fasting" on Me and on Today's offer, never
"Ramadan mode"; Ramadan is named only by the offer's question ("Fasting this month?") and its end ("Ramadan has ended.
Still fasting?"). Today's lines: "Fasting: train 1 to 2 hours before iftar, or about 3 hours after."; "First week of
fasting: keep your sessions lighter than usual."; the safety lines "Have diabetes, or take medicine for blood sugar or
blood pressure? Ask your doctor before training while fasting." and "Feel faint, shaky or confused? Stop training at
once."; "Sources: Aspetar's Ramadan guidelines · The British Dietetic Association". While it is on, a line that words
the goal reads "Keep your strength this month", never a losing-fat line; a question's own choices keep their words.
Food's words (CX38b, Pro and Max): "While you fast", "Iftar: …" and "Suhoor: …" (the meals named as people say them,
never "breakfast" or "pre-dawn meal"), the split under the target and Today's "Your plate while you fast: …".

Critique B1 (2026-10-27): coach screens say "workout", never "session", for a day's training, and
"% of training max"; the client's own screens keep their words until a later pass.

Built in R0.2 (2026-09-29): staff read "coaching space", clients read "your coach" where the
coach's name is not on screen, and history keeps its versions (check-in forms, price plans).
R2.4c: the client's check-in screens drop the form version ("v2"), because the due or sent date
already tells two check-ins apart; the coach's check-in screens keep it.

**Rules:**
- Sentences are short, active, and use you/your.
- Dates look like "Mon 28 Sep" or "in 13 days", never ISO.
- Errors say what happened and what to do next.
- Every template goes through this pass (§7, R5).

---

## 7. Build order and effort

"Session" means one Claude Code build session of the size used so far. This table is the overview;
the session-sized steps and their status are in §0.

| Phase | What | Sessions | Gate |
| --- | --- | --- | --- |
| **R0 Foundations** | The demo workspace generator (below), the reference board, the glossary pass on the existing screens | 1–2 | Demo data looks real |
| **R1 Brand + kit + direction** | Brand v2 tokens, the core of component kit v2, then **three hero screens on demo data**: Coach Today, Client Today and the Workout player | 2–3 | **Owner and partner approve the look** before any rollout |
| **R2 Client app** | M1–M8 (Today, Workout player, Progress, Nutrition day, Messages, Check-in, Training, Me), GSAP signature moments, personal light/dark, installable app | 3–4 | Screenshot review against the reference board |
| **R3 Coach core** | C1 Today (with the backend read), C2 Clients (with the projection), C3 Client profile, C6 Messages, coach brand settings (§3.1) | 4–5 | **Show the founding coaches from here** |
| **R4 Coach tools** | C4 Program builder, C5 Check-in review, C7 Nutrition builder | 4–5 | Unsaved-changes guard on every editor |
| **R5 Finish** | C8–C10, notifications, settings, billing and admin; delete the legacy CSS; the final words pass | 2–3 | No legacy variables, no default buttons |
| **R6 Premium** | Share cards, homepage pre-render, the GSAP scroll story and Jitter hero video | 2–3 | Optional before launch |
| **R7 The client's dock** | The client's bar as a floating dock, with Today as the plate in its middle (§5 M0; the owner, 2026-11-24) | 6, and 1 optional | The owner judges the built dock on his phone |
| **R8 Demo videos in the app** | A YouTube or Vimeo demo plays inside TB Gym after a press (C18; the owner, 2026-11-24) | 1 | The owner tries it on his phone |
| **R9 The coach's dock** | The coach's sidebar as a floating night dock that folds, with the coach's plate, and on a phone a dock of the coach's own whose More replaces the menu and its Close button (§5 C0; the owner, 2026-11-25) | 7 | The owner judges it on a laptop and a phone |

- **Total:** about 18–25 sessions for R0 to R6; R7 adds 6 and 1 optional, R8 adds 1, R9 adds 7.
- **Show the top coaches after R3 (about 10–14 sessions), not after everything.** The client app
  (R2) comes before the coach tools because it is what a coach shows off to their clients, and the
  "wow" moment of a demo.
- **Go-live:** the infrastructure from Phase C stays ready. Launch with the founding coaches
  after R3.

**Demo workspace generator (R0).** A development-only CLI command, next to `platform-admin grant`.
It creates "Atlas Performance" with 1 owner, 2 coaches and 12 clients, and 8–10 weeks of realistic
history:
- workouts done and missed, with PRs;
- weight trends;
- check-ins, some reviewed and some waiting;
- message threads;
- plans ending soon;
- a renewal request;
- a 10-session pack on Maya, paid, with four sessions held, the last of them today (critique B17);
- initials avatars.

It is used for development, every screenshot review and every sales demo. The rule is to never
demo an empty workspace.

Built in R0.1 as `.\scripts\demo-workspace.ps1` (`demo-workspace` on the API, Development only). It
walks a clock through the past and does every step through the real application services, so the
data obeys every business rule. Sign-ins are `karim@` (owner), `lea@` and `omar@` (coaches) at
`atlas.example`, and clients as `first.last@mail.example`, all with the password `AtlasDemo-2026!`.
Maya Fakhoury is the client with a workout waiting today. Beside either cast it builds TB Gym's own
coaching space, marked as the house (notes plan N9a2), with `nadim@` (owner) and `joelle@` (coach) at
`tbgym.example`. Since the trainee fix plan's T24a it is filled as TB Gym would fill it: a made-up platform admin,
`admin@tbgym.example`, fills its settings (sign-ups a week, then lowered so this week is full; age; routines and own
exercises on Free; a sample WhatsApp number and hours; the coach's card, no photo; the Whish number and Max's places
only while an ask needs them); Joelle builds its library, Full Body Starter (start here) and Strength Base 1 and 2,
and six dishes per 100 g from Hoteit et al. 2021's Table 2, each crediting the paper; Nadim sells Pro (5 weeks,
USD 10) and Max (5 weeks, USD 60). Trainees sign up through the public door; each with a place is past the first
run, so opens on Today: joined today, the starter's session today, its week done today (the full ring), a rest
day after a session (the dinner face), workouts of one's own with routines and both of Free's limits full, Pro in
Strength Base 1 with a target, Max with a meal plan and Strength Base 1 from Joelle (week 2's Day A today), an open
ask with the money said sent, one waiting on a full week, and earlier weeks' joiners for the first weeks' table.
Since the trainee fix plan's CX46a it also holds phase C's states, one person each: a program finished two weeks
ago with a second Pro booked and nothing started (Marwan), a program's last session today (Roula), a program
stopped yesterday (Carla), a Pro rest day (Ghadi), Pro cancelled yesterday with a workout left open (Tony), a lift
stuck for three workouts (Jana), a Day A tried yesterday (Zeina), the starter's last session today (Rawad) and the
starter finished last week (Yara). Since CX48a it holds phase G's: Layal on Free, four workouts of their own over
three weeks with Plank held in seconds (the last with 5 kg), an incline walk of their own in minutes, Back Squat a step
heavier each time and thirteen lifts with records, so Progress says "Show all 13 lifts"; and Back Squat ("Squat",
"سكوات", "skwat") and Plank ("بلانك") carry sample other names. The command's summary prints their sign-ins (`first.last@mail.example`, the same
password) and what each shows; a build on a Monday cannot show the full ring or the dinner face and says so. Every
figure is a sample or the paper's, none the owner's. `--house closed` (what `test-copy-demo.ps1` passes) then closes
the house's sign-up, empties its WhatsApp number and revokes the admin's grant, for a copy that leaves the laptop.
`.\scripts\demo-day.ps1 -LibrarySheet <sheet.csv>` (CX48a) also loads a library sheet into the house once the demo is
built, or with `-KeepDemo` into the demo as it is, through `house-library`; a sheet that does not load in full stops it
before it serves.

---

## 8. How we work so it never comes out "meh" again

- **Starting target.**
  - The **prototype** is committed at `docs/design/prototype/tb-gym-prototype.html`, with a live copy
    at https://claude.ai/artifact/RHKaDiQAVU8FBJBBTQMyn4. It is clickable and animated with GSAP. It covers the client Today, the workout player,
    the summary and share card, and Coach Today with a live feed, plus coach brands and
    light/dark.
  - R1 starts from these. The owner and partner approve or redirect them before rollout.
- **Reference board.** What to learn from each app. Third-party screenshots are not committed.
  - Hevy / Hevy Coach: feed sentences and the one-tap set log.
  - Future: coach presence and dark editorial style.
  - Ladder: bold numbers, week rings and photography.
  - Whoop: one hero number plus one sentence of meaning.
  - TrueCoach: needs attention, due soon and completion rates.
  - Everfit: macro ring, voice notes and exercise video in the logger.

  Every screen spec names the references it follows.
- **Design in code, on real data.** The approved look is built in the UI lab (`/dev/ui-lab`) on demo data
  and reviewed as screenshots. **The old Figma file is retired as the source of truth**, because it
  held accessible wireframes with no brand layer. If a designer is hired later, Figma returns as
  their tool, and code stays the source of truth.
- **Optional human designer review:** a 1–2 day critique of the R1 hero screens by a freelance
  product designer (roughly $500–1,500). It is the cheapest insurance on taste. A full engagement
  (about $1,500–4,000) is not needed if the R1 gate passes.
- **Each screen:** spec from §5, then build, then screenshots at 390 and 1440 px on demo data, then
  a side-by-side with the references, then fixes, then commit. Screens may be **restructured
  freely**. Keeping the old markup is not a goal; keeping backend behaviour is.
- **Retired process:** Figma node parity, per-slice Figma audits and fingerprint checks, and the
  frontend sections of the old audit docs.
- **Kept process:** axe, 200% text, RTL readiness, Vitest, Playwright, and every backend rule.

---

## 9. Open problems carried over from the retired audit documents

The R5.3f blanket closure claim was too broad. The six findings reconfirmed in the Phase 5 review
are repaired in code (2026-10-11): pending plan/exercise saves and media use tenant-operation ownership;
nutrition, progress, completed-intake and plan sheets register for route, workspace, sign-out and unload
exits and survive Browser Back until the decision; unread pages use a stable recipient-scoped cursor;
week shortcuts use delivered structured targets narrowed by current visibility; swaps use server search
and pagination while retaining selected rows; history reads carry an earlier date across empty years.
Historical week notices without structured targets open Training without guessing a week or rewriting
history. The review of 2026-10-11 checked five of them live in a browser; Browser Back on a sheet is
proved in Vitest. R5.3g ran every regression written for them, fixed the two bugs they found (the swap
search box and Show earlier after an empty year) and committed R5.3f and the repairs. These close the
six named findings, not every editor or access state for good. R6 began on 2026-10-12 with R6.1a.

---

## 10. Costs

- **Code and tools:** $0. That covers `@angular/cdk`, `@angular/aria`, GSAP, the in-house charts, native
  animations and View Transitions.
- **Optional:**
  - a designer critique, $500–1,500 once;
  - Jitter (about $16/month) for one month to make the homepage hero loop, reels and App Store
    previews.

  GSAP is free and already counted under code and tools.

  AI video (Higgsfield and similar) is only for marketing atmosphere, never for fake people.
- **Time:** about 18–25 build sessions, with coach demos after about 10–14.
