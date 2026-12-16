# Going live

**Cost at launch: about $10 a month, plus about $12 a year for the domain.** The server is almost
all of it; everything else starts on a free tier. Prices as listed in September 2026; confirm them
when you sign up.

| What | Where | Monthly |
| --- | --- | --- |
| Server, 8 GB memory, Ubuntu 24.04, EU | Hetzner Cloud CX33 (fallback: Vultr) | ~€7 with its IPv4 (Vultr $40) |
| Domain, DNS, support@ forwarding, photo and backup storage | Cloudflare | ~$1 (domain), rest free to 10 GB |
| Email sending | Resend | free to 100 a day, then $20 |
| Backup "missed night" alert (optional) | healthchecks.io | free |

Both Hetzner and Cloudflare need a card that works internationally. Hetzner sometimes asks for ID
or refuses a card. **If Hetzner sign-up or payment fails, use Vultr** (Frankfurt, Regular Cloud
Compute, 4 vCPU / 8 GB, about $40, also accepts PayPal). Nothing in the setup depends on the provider.
Without progress photos a 4 GB server is enough (about half the price; see `.env.production.example`).

## 1. Sign up, in this order

1. **Password manager** (Bitwarden is free). Every secret below goes in it.
2. **Cloudflare**: create an account, buy the domain (Domain Registration). DNS then lives there.
3. **Server**: on your computer run `ssh-keygen -t ed25519` and give Hetzner the `.pub` file. Create
   an Ubuntu 24.04 server with 8 GB in Germany or Finland, and a firewall that allows only TCP 22, 80
   and 443. In Cloudflare DNS add an `A` record for `app` pointing at the server's IPv4, with the
   cloud icon grey ("DNS only").
4. **Cloudflare R2** (it asks for a card even on the free tier): create two buckets with
   jurisdiction **EU**: `tbgym-media` and `tbgym-backups`. Create two API tokens, each with
   **Object Read & Write** on **one** bucket. On `tbgym-media` add one lifecycle rule: abort incomplete
   multipart uploads after 1 day, and nothing else, ever.
5. **Support inbox**: Cloudflare Email Routing, `support@yourdomain` forwards to your Gmail.
6. **Resend**: add the domain `mail.yourdomain` and copy the DNS records it shows into Cloudflare.
   Also add a TXT record `_dmarc.mail` = `v=DMARC1; p=none; rua=mailto:support@yourdomain`. Wait
   until it says Verified. Create an API key (Sending access). Under Webhooks add
   `https://app.yourdomain/api/notifications/email/provider-events` for all email events and copy the
   signing secret (`whsec_…`).
7. **Backup key, on your computer** (never on the server): `winget install FiloSottile.age`, then
   `age-keygen -o tbgym-backup-key.txt`. **Keep this file in two places: your password manager and a
   printed or USB copy at home. Lose both and every backup is unreadable.** The `age1…` public key
   inside it goes in `.env`.
8. Optional: a healthchecks.io check with period 1 day, grace 2 hours. Copy its ping URL.

## 2. Deploy

1. **Start it** (fill every value in `.env`, then copy the finished file to the password manager):

   ```sh
   ssh root@SERVER_IP
   curl -fsSL https://get.docker.com | sh
   ssh-keygen -t ed25519   # add ~/.ssh/id_ed25519.pub on GitHub: repo > Settings > Deploy keys, read-only
   git clone git@github.com:hicham004/tb-gym-.git /opt/tbgym && cd /opt/tbgym
   cp .env.production.example .env && chmod 600 .env && nano .env
   echo "alias tb='docker compose -f /opt/tbgym/compose.production.yaml'" >> ~/.bashrc && . ~/.bashrc
   tb up -d --build        # about 15 minutes the first time; photo scanning is ready ~5 minutes later
   tb ps                   # every service "healthy", and "migrate" exited 0
   ```

2. **Email**: `tb exec api dotnet TB.Gym.Api.dll send-test-email you@gmail.com` should say `Sent.`
   Reply to it and check that the reply reaches the support inbox. Then register your own account at
   `https://app.yourdomain` and confirm it from the email.
3. **Admin**: `tb exec api dotnet TB.Gym.Api.dll platform-admin grant you@example.com`.
4. **Billing**: before the first invoice (the 1st of the month after a coach's free trial), put the
   Whish number coaches pay TB Gym to in `TB_GYM_BILLING_WHISH_NUMBER` in `.env`, then
   `tb up -d api`. The Billing page shows it with each invoice's reference; without it, the page
   can only point an owner at the support inbox and WhatsApp.
5. **Before inviting anyone**: `curl -sI https://app.yourdomain` shows `strict-transport-security` and
   `content-security-policy`, and on your computer `.\scripts\edge-proof.ps1 -Url https://app.yourdomain`
   passes (each kind of answer's cache rule, security headers and CSP). As a test client, upload a
   progress photo and see it again.
6. **Backup and restore drill**: run `tb exec backup backup.sh` (it ends with `done`) and check the
   file in the `tbgym-backups` bucket. Paste your key from the password manager into
   `nano /root/key.txt`, then run
   `tb run --rm -v /root/key.txt:/key.txt:ro backup restore.sh latest tbgym_drill /key.txt`.
   The row counts it prints should match your data. Then
   `tb exec postgres dropdb -U tbgym tbgym_drill && shred -u /root/key.txt`. Repeat monthly.
7. **Video titles**, once: `tb exec api dotnet TB.Gym.Api.dll video-titles`. It asks YouTube or Vimeo for
   the title and shape (upright or wide) of every video link missing either and prints how many it filled. A new server has no links
   yet, so this matters if data came across from the test copy. A video that is gone keeps its tile,
   and running it again changes nothing.

## 3. Afterwards

Optional AI meal suggestions: set `TB_GYM_AI_ENABLED=true` and `TB_GYM_ANTHROPIC_API_KEY` in the
server's secret `.env`; keep the key out of git, browser code and logs. The API maps these to
`Nutrition__Anthropic__Enabled` and `Nutrition__Anthropic__ApiKey`. Direct deployments can use those
environment variables or the `Nutrition:Anthropic` configuration section. Defaults are
`claude-sonnet-5-5`, 2,048 output tokens, a 45-second timeout and five-minute prompt caching when
eligible. TB Gym pays for every suggestion, so also set its ceiling per workspace,
`TB_GYM_AI_MAX_MONTHLY_REQUESTS` and `TB_GYM_AI_MAX_MONTHLY_COST_USD` (for example 100 and 3; 0 keeps
AI off). Restart the API; then a workspace owner sets an allowance up to that ceiling in Settings,
Nutrition, and tests one suggestion through coach review. Leaving AI disabled displays a setup message.

Talk to us, and analytics (UI plan R6.2g). A gym that writes from the homepage is emailed to
`TB_GYM_CONTACT_EMAIL`, or to the support inbox (`TB_GYM_EMAIL_REPLY_TO`) while that is empty; the
request is also kept in the database, so nothing is lost if an email bounces. Give
`TB_GYM_WHATSAPP_NUMBER` in international form (`+961…`) to show a WhatsApp link beside the form.
For visitor counts without cookies or a banner, open a Plausible account (plausible.io, paid after a
trial), add the site under its domain, and copy the file name of the site's script from Site
settings > Site installation (it looks like `pa-AbC123.js`) into `TB_GYM_ANALYTICS_SCRIPT`; the
script and its events pass through this domain, so nothing third-party loads. The numbers are people
on the website's five pages, the homepage, What changed, the sign-up page, and `/train` with its form
`/train/sign-up`, none of them signed in: no page of the app is counted, the script is not loaded for someone signed in, no cookie is
passed on to Plausible, and the outbound-link, file and form tracking Plausible ticks for a new site stay off
in the browser. Restart the API and the
web container after changing any of the three. Write the privacy note yourself; the code holds none.

- **Update**: `cd /opt/tbgym && tb exec backup backup.sh && git pull && tb up -d --build`.
- **Server lost**: new server, point the DNS record at it, and repeat Deploy step 1 **up to
  `nano .env`** (paste `.env` from the password manager). Then start only the database,
  `tb up -d postgres`, put the key in `/root/key.txt` and restore into the empty database:
  `tb run --rm -v /root/key.txt:/key.txt:ro backup restore.sh latest tbgym /key.txt`. Finish with
  `tb up -d --build` and `shred -u /root/key.txt`. Everyone signs in again; at most a day of data is
  lost.
- **Logs**: `tb logs --tail 200 api` (or `worker`, `backup`). `docs/LAUNCH-CHECKLIST.md` Part 1 is
  the full list to tick.
- **Certificate record**: the Worker erases a taken-down certificate line's words once a day after
  `CoachCertificates:KeepMonthsAfterTakenDown` months (12, the plan's example, until the lawyer names the
  period; 1 to 120, or neither process starts). To change it, put the months in
  `TB_GYM_CERTIFICATE_KEEP_MONTHS` in `.env`, then `tb up -d api worker` (CLI-021).
- **The house** (trainees without a coach, ADR 0041): nothing opens by being deployed. Register TB Gym's
  own coaching space as a coach does, then mark it with
  `tb exec api dotnet TB.Gym.Api.dll platform-admin house set <the space's slug>` (`platform-admin house`
  says which space is marked; `house clear` takes the mark away while the house holds nobody). Marking also makes
  the house's Free plan (SUB-019) and refuses while the space sells a plan of its own called Free, until that plan is
  renamed; clearing takes Free off sale and is refused while a plan of the house's tiers is booked. Sign-up stays
  closed until the platform admin fills the house's two settings in the app, new sign-ups a week and the
  age that may sign up, and (since the trainee fix plan's T4a) while the house's library holds no exercise in use, so
  load the library (below) before sign-up can open. Fill neither before a build holding the trainee fix plan's T2a and T2b is deployed (both built by
  18 November 2026): an older web's confirmation page does not ask for the password a trainee now chooses there.
  Likewise, link the coaches' registration page publicly only from a build holding T2c (18 November 2026), where the
  coach chooses the password with the emailed link rather than on the form. Before filling them, have the house's Coach accept their team invitation: a
  trainee's record names the Coach who had joined when their email was confirmed, else nobody: the trainee
  waits for a coach, nobody opens their training, and the Owner gives each one a coach one at a time. The Worker removes a sign-up whose email was never confirmed after
  `TraineeSignUps:RemoveUnconfirmedAfterDays` days (2; 1 to 90, or neither process starts), counted from the last
  link asked for, and a confirmed one that waited for a place after `TraineeSignUps:RemoveWaitingAfterDays` days (90;
  1 to 365; change it in both processes or neither, since the API tells the person the day) (CLI-022 to CLI-025); on the same hourly tick it lets waiting sign-ups in as places open, oldest first,
  emailing each (D13), and renews each trainee's Free; `TraineeSignUps:SweepEnabled` switches off the removal alone.
  Publish the body-data consent before sign-up opens (CX10b step 10): on the platform admin's Legal documents, kind
  "Body data consent", the lawyer's words. Until one is published a trainee's weigh-ins, measurements and photos are
  kept with no question; from then on each trainee is asked their yes at their first one (PRG-017, ADR 0044).
  TB Gym's foods typed on the Foods page before sign-up opens (CX10b step 11): a trainee's Food searches the house's
  own foods alone (NUT-016), nothing is seeded, and with none listed the add sheet offers a typed food only.
- **The house's library** (LIB-007): put the sheet (`exercises.csv`, the form `HouseLibraryCommand` and `ExerciseSheet`
  describe: a first line naming name, type, equipment, movement, muscles, instructions, and clip, link or both) in one
  folder on the server with its clips, each converted to MP4 or WebM; a line names a clip, a YouTube or Vimeo link
  as staff paste one, both or neither (trainee fix plan CX10a; neither loads the exercise with no demo, the owner,
  12 December 2026). Two optional columns (the trainee fix plan's CX35a and CX36a1): `other names`, an exercise's
  other names separated by semicolons, such as its Arabic and Arabizi spellings (LIB-009), and `logged`, `reps`,
  `seconds` (a hold) or `minutes` (cardio), empty for reps (TRN-054). The trainer partner's library is one such sheet
  of links (1,307 exercises), kept out of the repository. Before strangers, the partner fills both: until then a
  search in Arabic or Arabizi finds an exercise only by a body word or "cardio" (LIB-010), and every exercise is
  logged in reps, a plank included (the proposed `logged` column,
  `artifacts/exercise-review/tbgym-library-logged-proposed.csv`, waits for the partner's check). Check it with
  `tb run --rm -v /root/library:/library:ro api house-library <the house's slug> /library/exercises.csv --dry-run`
  and load it with the same line without `--dry-run`. The dry run says what the house stores, its allowance and
  what the run would upload: fill the House page's media storage first if it would not fit. The same sheet run again
  changes nothing; a refused line says why and the rest load. A sheet with a clip needs uploads on, the photos setup
  (R2 and the ClamAV scanner, `COMPOSE_PROFILES=photos`), so it cannot load on a server set up without photos, nor on
  the test copy; a sheet of links alone needs no photos setup and loads on either.
- **The house's programs** (TRN-034): as the house's Coach, offer each published program from Programs ("Offer a
  program") with its facts: whom it suits, what it promises, its level and where it is done (the first run matches
  people by these two; a program with either not set is listed but never matched), minutes a session, the
  order trainees read and "What trainees read about it" (TRN-042, the trainee fix plan's CX20b9: empty, a program's
  page shows no words from TB Gym's coach; the template's description stays the team's). Programs and Plans you sell warn
  while the shortest Pro option on sale leaves seven days or fewer to start an offered program (SUB-022): sell Pro at
  least a week longer than the longest program, as below. Before sign-up opens, mark the starter Start here at a gym and its home version Start here at home (the
  trainee fix plan's CX19b and CX13d, CX10b's step 5): one a place, for people new to the gym, with weights picked by
  feel. With none, no trainee gets the first run, and `/train` promises a first week nobody gets.
- **TB Gym's coach card** (CLI-026, the trainee fix plan's CX19c, CX10b's step 6): only once the coach has agreed in
  writing to a public name and photo. Put the photo, a square WebP of at least 144 px, in
  `src/web/public/images/house/` and set `HOUSE_COACH_PHOTO` (`src/web/src/app/core/house/house-coach-photo.ts`) to
  its file and size, in a small commit of its own, then deploy. Then fill the House page's three card settings: the
  coach's first name and the two lines (true qualifications and years; a sentence in the coach's own words). An
  empty name shows no card, no "by {name}" and no photo anywhere; an empty line is left out.
- **The House page's other settings** (CLI-023; the trainee fix plan's CX10b lists every step and its order), each
  empty until filled: Routines on Free (3, D9) and Exercises of one's own (7, D4), each switched off while empty; how
  far back Free's Progress reaches and the house's media storage (empty: no limit, and the platform's allowance); TB
  Gym's WhatsApp number (the company's WhatsApp Business number, `+961…`) and its hours, read on `/train` while
  sign-up is open or full, on Check your email and by every trainee (empty: shown nowhere, and `/train` keeps
  `TB_GYM_WHATSAPP_NUMBER`'s link). Leave the Whish number for plans empty until the company's Whish account exists
  (asks stay closed and prices read "paying opens soon"); it is not `TB_GYM_BILLING_WHISH_NUMBER`, which coaches pay.
  Leave Trainees on Max at a time empty (Max stays closed). Until the trainee fix plan's CX27, the house's Owner makes
  the Pro plan once through the API (`POST /api/commercial/products` with `houseTier: 'ProPlus'` and the Training
  feature, named "Pro"), sold at least a week longer than the longest program (D2); without Training it sells but opens
  no program (TRN-034). Publish the consumer terms with the body-data consent. The two settings
  that open sign-up come last, after the Coach's invitation, the library, the programs, the card, these settings, the
  documents and the foods.
- **Real phones before strangers** (the trainee fix plan's CX29 and CX35b2; every build was checked in Chromium
  alone): check on a real iPhone with iOS 26 or 27 that a first finish's "Add to my calendar" from Safari (and from
  the home screen app, if it opens there) keeps the weekly events and rings their alarm 30 minutes before, that the
  install card's steps put TB Gym on the home screen, and that a link's demo plays in the picker; and on a real
  Android phone that Google's link keeps the events and "Install app" installs.

## Before launch: a test copy on Render

`render.yaml` puts a copy of the app on Render, so a few people can try it from a link. It is not
the launch and needs none of the steps above. Email, photo uploads, AI and platform invoices are
off; with the invoices goes the Worker's own check for the Founding coach badge, so there the
admin's Check now records one (PBL-009). The screens say email is off where they would promise one: someone who registers there cannot
confirm the account, so share the demo sign-ins instead; an invitation goes by a link the coach
copies (step 5); and a Talk-to-us request waits on the platform admin page. The app runs on half a CPU for $7 a month, billed by the second; its database is free, and
Render deletes it 30 days after creating it, with 14 days' grace. Render's free plan for the app
also works, but it sleeps after 15 minutes without visitors, the next visit waits about two minutes,
and pages take 4-15 seconds instead of about one.

1. Sign up at render.com with GitHub and add a card under Billing. Then New > Blueprint > this
   repository > Apply. The link is on the `tb-gym-test` service once its first deploy is live. If
   that deploy stops at "Port scan timeout", Manual Deploy > Deploy latest commit once more: the
   database changes it already made are kept.
2. With Docker running, load the demo workspace:
   `.\scripts\test-copy-demo.ps1 -DatabaseUrl '<External Database URL>'` (tb-gym-test-db > Connect >
   External). It replaces whatever the copy held, and prints the sign-in emails and their password.
   Add `-LibrarySheet <sheet.csv>` to load an exercise library sheet (LIB-007) into TB Gym's own space first, such
   as the trainer partner's sheet of links, which is kept out of the repository.
   TB Gym's own space comes with its sign-up closed and no platform admin: grant one with
   `bash /app/start.sh platform-admin grant <email>` only for someone who runs the copy. Its trainees, coach card,
   prices, maxes and numbers are samples (the trainee fix plan's T24a and CX46a), none a real person or price: show
   them as a demo, never as TB Gym's own. The demo command refuses outside Development, so a live server never holds
   them.
3. To update the copy, push to GitHub, then Manual Deploy > Deploy latest commit, and check its
   edge with `.\scripts\edge-proof.ps1 -Url <the copy's link>`. To remove it, delete the service and
   the database in Render.
4. Once it runs a build with the command, fill in the older video titles: in Render open tb-gym-test >
   Shell and run `bash /app/start.sh video-titles`. It prints how many links it filled, and a second
   run changes nothing. The script is what holds the copy's settings, so the command goes through it.
5. **Until launch, Invitations shows each waiting person's link** ("Open local link"), since the copy
   sends no email: right-click it, Copy link address, and send it on WhatsApp. Opened in the coach's own
   browser, the page asks to sign out first. A deploy or restart forgets the links: press Send again for a
   new one. Someone who joins this way never proved the email address is theirs, so this stays on the
   copy alone: before launch, delete `TestCopy__ShowInvitationLinks` from `docker/test-copy/start.sh` and
   the branch it turns on in `AddActionMail` (`src/backend/TB.Gym.Infrastructure/WorkerDependencyInjection.cs`).
