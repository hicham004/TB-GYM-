# ADR 0021: Tokenless Action-Email Materialization

Status: accepted, 2026-09-05. Implemented by Phase 6B-3C, 2026-09-05.

## Context

ADR 0018 gave a reason for leaving account confirmation, password reset and invitation delivery
outside the notification outbox, and the reason was the token. Those links carry single-use
credentials, and the outbox is a durable, replayable, operator-visible queue row that a dead-letter
view exposes and a worker may retry six times. Putting a live credential there would turn a delivery
mechanism into a credential store with a retention policy nobody has designed, against the
[OWASP forgot-password guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
that reset tokens be short-lived, single-use and unretained.

That reason was correct and it is still correct. What it did not do was say what the alternative
looks like, so "merge them later" has been a sentence rather than a design, and every phase since has
been able to defer it without anybody noticing what it would cost.

Phase 6B-3A now makes the question concrete. There is an email channel with a real delivery model
behind it: independent per-channel deliveries, claims and leases, a named retry schedule, quiet
hours, preferences, consent evidence and an owned transport seam. The obvious next thought is
"account mail should use this too", and the obvious next mistake is to reach that conclusion without
first writing down which parts of it must not apply.

This ADR was written as a design boundary for a later phase, and that phase has now happened:
**Phase 6B-3C implements it.** The section "Implementation, and what it decided" at the end records
what the implementation had to settle that this document deliberately left open. The outbox still
carries no token by construction and `CommercialNotificationPayload` is unchanged; what has gone are
`AccountEmailSender` and `CapturedInvitationDelivery`, replaced by two queues and one materializing
dispatcher.

## Decision

### The outbox queues a request, never a credential

A future action email schedules an **action request**: the kind of action, the account or invitation
it concerns, and a schema version. Identifiers and nothing else, exactly as
`CommercialNotificationPayload` already is.

It does not carry, and no durable notification row may carry:

- a token, a token hash usable as a token, or any bearer value;
- a complete action URL, or a query string containing one;
- a recipient address;
- a rendered subject or body.

The token is **minted at materialization**, from the same Identity provider that mints it today, held
in a local variable for the duration of one transport call, and dropped. This is the same rule Phase
6B-3A already applies to the recipient address, and for the same reason: a queue row that never held
a credential cannot leak one, whatever a dead-letter view, a support export, a database backup, a log
aggregator or a replay feature later does with those rows.

A consequence worth stating plainly: **a transport retry re-mints.** The token is a function of
materialization, not of scheduling, so the retry that happens six hours later mints a token whose
lifetime starts then. That is the correct behaviour for a credential and the wrong behaviour for a
link somebody may already be holding, which is what the invitation section below is about.

### Authorization and recipient are resolved at materialization

Every action email re-establishes, immediately before it renders anything:

- that the account still exists and is not platform-blocked;
- that the action is still wanted — a confirmation for an already-confirmed address is suppressed,
  a reset for an account that has since changed its password is suppressed, an invitation that was
  revoked, expired or already accepted is suppressed;
- the current address, through a narrow authorized contract of the kind
  `INotificationRecipientContacts` already is.

A committed claim is a lease on work, not durable authorization to send. Neither is a committed
`Started` attempt: authorization is checked before spending the attempt and then re-established after
that commit, immediately before token minting. This closes the transaction-boundary window in which
an account can be blocked or an invitation revoked, accepted, expired or superseded. It is the same
recheck principle Phase 6B-3A applies to commercial notifications and Phase 6B-2B applies to realtime
delivery.

### Links are built from a configured origin, never a Host header

Action URLs are constructed from an **allowlisted, configured, HTTPS public origin**. The request's
`Host`, `X-Forwarded-Host` and `Origin` headers are untrusted input and must never reach a link in an
email: a host-header injection turns a password-reset mail into a credential-harvesting mail that the
victim's own account legitimately triggered.

The Worker has no request at all, which makes this easy to get right and easy to get wrong in the
opposite direction: configuration is the only source available, so it must be present and validated
at startup rather than defaulted. `Application:PublicBaseUrl` already exists for the development
capture path; production must require it, require `https`, and refuse to start without it — the same
fail-closed treatment `Notifications:Email` receives in Phase 6B-3A.

### Uniform responses, timing and rate limits are unchanged

Account recovery endpoints keep the behaviour they have: the same response whether or not the address
is known, no enumeration through timing or status, and the existing
`RateLimitPolicies.PublicAuthentication` limit. Moving delivery behind a queue must not change what a
caller can observe, and in particular must not introduce a new latency difference between a known and
an unknown address — the queue write happens either way, or neither way.

### Action pages set referrer protections

A page reached from an action link carries the token in its URL until it is exchanged. It must send
`Referrer-Policy: no-referrer` so a subresource or an outbound click cannot carry the token to a third
party, and it should strip the token from the address bar once exchanged. This is a property of the
Angular action routes rather than of the queue, and it is recorded here because it is part of the same
credential's lifetime.

### A deliberate resend is a different fact from a transport retry

This is the substantive design problem, and it is specific to invitations.

ADR 0002 says resending an invitation **rotates the token**. That is the right behaviour for a person
clicking "Resend", and it is a bug if a transport retry does it. A retry means the first attempt may
have failed *after* the recipient's mail server accepted it — the SMTP conversation completed and the
acknowledgement was lost, the provider returned 500 after queueing, the process died between the send
and the commit. Rotating on retry invalidates a link that is already sitting in somebody's inbox, and
the recipient gets a "this invitation is no longer valid" page for an invitation nobody revoked.

So the two must be different operations on different durable state:

| | Deliberate resend | Transport retry |
| --- | --- | --- |
| Who asks | A coach or owner, over REST | The dispatcher, from its retry schedule |
| Logical send | A **new generation** | The **same generation** |
| Token | A new one; the previous generation's is revoked | Re-minted for the same generation, and the previously minted one for that generation stays valid until its own expiry |
| Outbox | A new intent | The same intent, same channel delivery |

The mechanism is a durable **logical-send generation** on the invitation, plus an append-only record
of the token hashes minted for each generation. A retry mints against the current generation and
appends; the acceptance path accepts any unexpired, unrevoked hash of the current generation. An
explicit resend increments the generation, which revokes every hash of the previous one under
documented rules: revocation is immediate, the resend is audited, and the invitation's expiry is
recalculated from the new generation rather than extended silently.

Two properties follow, and both are the point:

- a transport retry is **stable**: a link that reached somebody keeps working, however many times the
  dispatcher tries;
- a resend is **decisive**: the person who pressed it knows the old link is dead, which is what they
  wanted when they pressed it.

The same generation idea applies to confirmation and reset, where it is simpler because Identity's own
security stamp already invalidates outstanding tokens on a successful use. The invitation case needs
its own record because an invitation is not an Identity artefact.

### Global Identity mail is not tenant mail

Account confirmation and password reset belong to a **global** Identity account. They are not facts
about a workspace, they can happen before the account has any membership at all, and the account may
belong to several workspaces at once.

The tenant notification outbox requires a `TenantId` on every row, has a global query filter keyed on
it, and enforces tenant-composite foreign keys throughout. Assigning a fabricated, arbitrary or
"first available" tenant to global mail to make it fit that shape is **refused**. It would put one
workspace's operator in the dead-letter view of another person's password reset, make the row visible
to a tenant-scoped export, and quietly assert a relationship that does not exist.

If global action mail is ever queued durably it needs either its own global-scoped table or an
explicitly nullable tenant with the query filter, the write-scope guard and the dead-letter view all
taught about that shape — which is a decision of its own, not a migration.

### Service mail and marketing mail stay separate purposes

Action email is the most transactional mail this product will ever send: somebody asked for it
seconds earlier and cannot proceed without it. That makes it tempting to treat "transactional" as a
label that can be stretched over anything the business would like delivered, which is precisely the
move this design refuses.

Phase 6B-3A therefore classifies purpose explicitly on the notification rather than inferring it
from template wording, and marketing selection fails closed without its own current affirmative
consent. Marketing may never ride on the service-email preference, and no promotional message may be
reclassified as transactional to escape a consent or opt-out obligation.

Lebanon's [Law 81/2018 Article 32](https://nhrclb.org/archives/8228) constrains unsolicited
promotional messages and requires a free and accessible opt-out. The engineering consequence adopted
here is conservative: keep the two purposes structurally separate now, so that adding a marketing
path later is a new consent flow and a new unsubscribe obligation rather than a quiet reuse of a
preference somebody gave for payment reminders. Recording that reasoning is not a legal opinion —
a production marketing programme requires review by Lebanese counsel, and this ADR does not
substitute for it. See also ADR 0003.

When action email does move onto this model, it stays `ServiceTransactional` and remains outside any
unsubscribe surface: a password-reset message the user just requested is not bulk mail, and RFC 8058
one-click unsubscribe applies to the promotional path this repository does not yet have.

### What is not decided here

- Whether account mail is queued at all, or keeps sending inline. Inline sending with a synchronous
  provider call is a legitimate answer for a credential whose value decays in minutes.
- The provider. This ADR constrains what may be persisted, not who transmits.
- Bounce, complaint and suppression-list handling, which is provider-shaped work.

## References

The provider-behaviour references below informed the retry, idempotency and acknowledgement
constraints. **No provider is added because of them**, and none of them is a commitment.

- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
  — short-lived, single-use, unretained tokens; uniform responses; no enumeration.
- [ASP.NET Core account confirmation and password recovery](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/accconfirm?view=aspnetcore-10.0)
  — the token providers and lifetimes this repository already uses.
- [Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys) — a provider
  idempotency key has a **retention window**, so a retry after that window is a second message
  however stable the key is. Attempt rows already carry a stable per-intent, per-channel key; a
  provider adapter must also honour the provider's own retention limit rather than assuming the key
  is eternal.
- [Resend webhooks](https://resend.com/docs/webhooks/introduction) and
  [event types](https://resend.com/docs/webhooks/event-types) — delivery, bounce and complaint arrive
  **asynchronously and out of order**, which is why `ProviderAcceptedAtUtc` and provider
  acknowledgement are separate columns from materialization rather than the same fact.
- [Gmail sender requirements](https://support.google.com/mail/answer/81126?hl=en) and
  [bulk sender guidelines](https://support.google.com/a/answer/14229414?hl=en) — authentication,
  one-click unsubscribe for bulk mail, and complaint-rate thresholds. Relevant to a future marketing
  path and to why service mail and marketing mail are separate purposes in Phase 6B-3A.
- [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html) — one-click unsubscribe. It applies to bulk
  and promotional mail rather than to transactional action mail, which is exactly the distinction the
  `NotificationPurpose` classification exists to keep honest.

## Consequences

- The Phase 6B-3A model can absorb action email later without redesigning it: identifiers in the
  queue, credentials at materialization, and a transport seam that never sees durable state.
- Invitations gain a design problem with a written answer rather than an unwritten one. Implementing
  it means a schema change — a generation counter and an append-only token-hash record — and that
  work is deliberately not in this phase.
- Global Identity mail is explicitly out of scope for the tenant outbox, so nobody has to rediscover
  why a `TenantId` on a password reset is wrong.
- Deferred, explicitly: any migration of account confirmation, password reset or invitation delivery;
  a production email provider; webhooks; bounce, complaint and suppression-list processing;
  DKIM/SPF/DMARC automation; and unsubscribe endpoints.


## Implementation, and what it decided

Phase 6B-3C built this. Most of the document survived contact unchanged; four things it left open had
to be decided, and one thing it implied turned out to be wrong in a way worth recording.

### The open question this ADR named: is account mail queued at all?

It is. "What is not decided here" listed inline sending with a synchronous provider call as a
legitimate answer for a credential whose value decays in minutes, and it would have been — except for
enumeration. Inline sending means the known-address path performs a key derivation and an HTTPS
exchange that the unknown-address path does not, and that difference is measurable by anybody patient
enough to time it. Queuing both makes the observable work one index probe and one insert either way.

So both paths write a durable request, and the unresolved one carries no subject, no address and no
digest of one. It terminates at materialization with a stable code and spends no attempt. The cost is
that a reset link now arrives a sweep interval later than it used to; the benefit is that the endpoint
has no timing signal left to read.

### Global mail got its own table, not a nullable tenant

The ADR offered two shapes: a global-scoped table, or an explicitly nullable tenant with the query
filter, the write-scope guard and the dead-letter view all taught about it. The first was chosen, and
the reason is that the second is a rule while the first is a fact. `identity."ActionMailRequests"` has
no `TenantId` column, so there is nothing for a future join, export, filter or operator view to get
wrong — and no reviewer has to check that every one of them remembered the null case.

### Provider idempotency needed its own answer

This ADR quoted the provider's retention window as a reason a stable key is not eternal. The
implementation found the sharper problem: for action mail the key must not be stable *at all*. A
re-minted token changes the rendered payload, and a provider that remembers a key and sees different
content answers with a conflict rather than a send — so a stable per-message key would make every
durable retry fail permanently.

The key is therefore per attempt, binding the request, the attempt number and the truncated keyed
mailbox fingerprint from ADR 0022. A unique index and a shape check make reuse structurally
impossible. The consequence is stated plainly rather than hidden: the guarantee is at-least-once,
never exactly-once, and provider ambiguity may produce two valid emails.

### The invitation generation needed a database, not a counter

"A durable logical-send generation on the invitation, plus an append-only record of the token hashes
minted for each generation" is exactly what was built, with one addition the ADR did not anticipate.
The token hash is committed **before** the provider is invoked, and a trigger refuses to mark a
request materialized when the attempt that finalized it minted no token.

Account mail records the same durable mint fact before submission without retaining a hash or token;
a corrective trigger refuses a successful account attempt or materialized request without it.

That ordering is not about generations at all. It is about a lost commit acknowledgement: without it,
a process that sends and then fails to record has handed somebody a real link this system will refuse,
and the failure is invisible until a recipient complains. Making the record older than the send removes
the window. Production also refuses an unset `DataProtection:KeyPath`, because process-local key rings
would let the Worker mint links the API cannot unprotect.

### Amended by T1a: a confirmation link asked for again

17 November 2026: a confirmation link can be asked for again
(`POST /api/auth/confirmation-link`), and password recovery sends it to an account still unconfirmed. Both are
`ConfirmEmail` requests under new sources, named only for an eligible account under its limit (one every two
minutes, five a day, counted under a lock of the account's) and never materialized inline, so recovery's parity holds (NOT-029). The tokenless mail T1a
needed, "your place is open", is a workspace notice (ADR 0027), not a new account kind: the account queue's mint
guards stay exactly as they are. The link lifetime, one day, is now set in both roots instead of left to the
framework's default.

### Amended by T2a: a notice with no token on the account queue

17 November 2026: when somebody types a confirmed account's email on the house's sign-up form, the form answers as
for any address and the account's owner is told by email (`SignUpAttempted`). That fact belongs to the account, not to
a workspace, so it is the account queue's first notice rather than a workspace notice: no membership exists to send
it through, and a tenant given to it would tell the house's staff that somebody's account was targeted. It mints
nothing: the mint guards now hold for the two kinds that carry a token, and
`CK_AccountActionMailAttempts_NoticeMintsNothing` refuses a mint recorded for any other. Its one link is a page
(`/train`) with no query; it is sent only to a confirmed address nobody emptied, and a moved security stamp does not
stop it, since it carries no credential. One a day at most per account, counted under the account's lock as the
confirmation link's limit is, and never materialized inline.

### Amended by T2a2: a second notice, a password changed

17 November 2026: after a password change, and after a reset of an account that already had a password, the account
is told (`PasswordChanged`, the lead's call L27): "Your TB Gym password was changed", linking to `/auth/forgot-password`
with no query. The first password an account is given (a sign-up's confirmation, an invitation, a registration) tells
nobody. It is the same kind of notice as T2a's: nothing minted, the mint guards and
`CK_AccountActionMailAttempts_NoticeMintsNothing` unchanged, sent only to a confirmed address nobody emptied, and not
stopped by the stamp the change itself moves. One a change with no daily limit: only the account's password or its
mailbox can cause one, and both routes are rate-limited. It is queued once the password is saved, outside the
password's own write (the Identity module holds no transaction of the database), so a failure between the two loses
the notice, never the change.

### Existing delivery evidence moves; it is not reconstructed

The upgrade maps each legacy account and invitation delivery one-for-one into a request and attempt,
preserving its identifier, state, timestamps, audit fields, failure code and provider identifier. It
first proves invitation attempt numbers are contiguous and equal `SendCount`, and proves each stored
recipient still resolves to its owner; an inconsistency aborts the migration instead of inventing
history. The copied address is then discarded. The down path restores the exact mapped legacy rows,
and the apply/revert/reapply test covers queued, failed, captured and provider-delivered evidence.

### What this ADR implied that turned out to need care

"A transport retry re-mints" is true, and the document treats it as a property of the token. It is
also a property of the *message*, and that is where the provider-key problem came from. The two are
the same fact seen from two sides: a re-minted token is a new credential to the recipient and a new
payload to the provider, and a design that handles only the first will fail on the second.

### Deferred, still

Marketing campaigns and unsubscribe; WhatsApp, SMS and push; open and click tracking; attachments;
manual dead-letter replay for either queue; a suppression override surface; cross-workspace
suppression; production media infrastructure; and DNS automation. Action mail deliberately has no
dead-letter operator view of its own: exposing one is a decision about who may read that somebody
asked to reset their password, and it needs its own answer rather than a reuse of the tenant one.
