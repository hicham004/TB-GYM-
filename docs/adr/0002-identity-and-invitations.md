# ADR 0002: Identity reuse and invitations

- Status: Accepted
- Date: 2026-08-20

## Context

A user may work with multiple independent coaches. TB Gym must avoid duplicate credentials
while preventing one workspace from learning anything about another workspace's client
relationship.

## Decision

- Email is unique on the global ASP.NET Core Identity account.
- Coach owners may self-register. Their email must be verified before sign-in, and successful
  registration automatically creates their owned workspace.
- **Amended by the trainee fix plan's T2c (2026-11-18, D19, L1; CLI-029).** The registration form takes no
  password and no legal ticks, and answers every address alike (202, one body); a confirmed address's owner is
  told by a notice with no token. The password and the documents in force for an owner are chosen and accepted
  with the emailed link, once the mailbox is proven, which then signs the coach in. Every account still
  unconfirmed chooses its password there, so one typed on a form before the mailbox was proven never survives it.
- Clients do not publicly self-register in Phase 1. A client enters through a tenant-scoped,
  expiring, revocable invitation sent by an Owner or Coach.
- **Amended by ADR 0041 (2026-11-12, notes plan N9a1, decisions 24, 25 and 34).** One coaching space,
  the house, takes people with no invitation: a public sign-up into it alone, closed until the owner
  opens it. A coach's space is still joined only by invitation. The rule below stands there too: an
  email that already has an account signs in first and then gains only the membership and the profile,
  and neither space learns of the other.
- Invitation tokens use cryptographically secure random values. Only a one-way token hash is
  stored, and every send has a durable record.
- **Clarified by Phase 6B-3C (ADR 0021).** "Resending rotates the token" was written when the only
  thing that could resend was a person pressing a button. It is still exactly right for that, and it
  became wrong for the other thing that can now resend: a dispatcher retrying a transport failure. A
  retry means the first attempt may have succeeded *after* the recipient's mail server accepted it,
  so rotating on retry invalidates a link already sitting in somebody's inbox and shows them a "no
  longer valid" page for an invitation nobody revoked.
  The rule is therefore split. A **deliberate resend** advances the invitation's logical-send
  generation, which revokes every token of every earlier generation immediately — decisive, because
  that is what the person pressing it wanted. A **transport retry** stays on the same generation and
  appends a second token hash, revoking nothing — stable, because a link that reached somebody keeps
  working however many times the dispatcher tries. Acceptance recognises any unexpired, unrevoked,
  unredeemed hash of the current generation.
- Possession of a valid invitation verifies the invited email for a newly created account.
- If the email already belongs to an account, the person signs in to that account before
  accepting. Acceptance then creates only the new tenant membership and tenant-local client
  profile. **Amended by T2c (E18):** an account still unconfirmed cannot sign in, and may be a stranger's form;
  the invitation then asks to confirm it first, with the link sent again on request, and writes nothing until
  the confirmed person accepts as that account.
- Acceptance is idempotent. Revoked or expired invitations cannot create accounts,
  memberships, or profiles.
- Password reset and explicit session revocation update the Identity security stamp so old
  cookies stop authorizing requests.
- **Since audit A2 (2026-10-20, the owner's decision of 2026-10-19).** A sign-in is an 8-hour
  browser session, or lasts 30 days when "Keep me signed in" is ticked; both renew while they are
  used. The security stamp still ends either at once after Sign out everywhere, a password change
  or a reset. A locked account and a rate-limited attempt each answer 429 with their own code and
  `Retry-After` (CLI-019).
- **Since T2a2 (2026-11-17, the lead's calls L25 and L27).** Closing the account and changing the
  password count a wrong password towards the lock as sign-in does. The password rule is 12 to 128
  characters with no rule about kinds, refusing a common password (an embedded list) and one holding
  the email's name; passwords already set keep working. A change or a reset emails the account a
  notice with no token (ADR 0021).
- **Since CX08 (2026-12-04, the owner's Q8 of 2026-12-02).** Confirming a trainee's sign-up link may
  keep the person signed in for 30 days, as sign-in's box does: the link's check says whether it
  completes a sign-up into the house (`traineeSignUp`), where alone the page offers the box, and the
  confirmation carries the person's `keepSignedIn`. A coach's registration and an invitation still
  sign in for the browser session. A reset link is read without being spent
  (`POST /api/auth/reset-password/check`), and every refusal answers alike (CLI-019).

## Consequences

- An invitation lookup never reveals memberships or profiles from another tenant.
- The same identity can have multiple tenant-local client profiles without shared coaching
  data.
- A client's account can be closed (notes plan N9e, CLI-027): it is emptied and locked, never deleted, and its
  email is free for a new account, which is a new person with a new id. An accepted invitation's address is then
  replaced by a reserved one, the one change of an invitation's address the database allows; a pending
  invitation's address still never changes.
- Development captures outbound account and invitation emails for testing. The production provider
  sits behind the same seam and is configured before production launch; see ADR 0022.
- Since Phase 6B-3C the token is no longer held on the invitation at all. It is minted at
  materialization, its hash is committed before the provider is invoked, and the invitation carries
  only the generation that says which round of tokens is currently valid. See ADR 0021.

