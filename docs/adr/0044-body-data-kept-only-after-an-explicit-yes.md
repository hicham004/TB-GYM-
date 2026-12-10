# ADR 0044: Body data kept only after an explicit yes

Status: accepted, 2026-12-05 (trainee fix plan CX43a; the owner's Q9 (a) of 2 Dec 2026). Changes decision 2 of
7 Nov 2026 for body data.

## Context

Decision 2 let the platform go live without a published health consent. The coachless review (its R9, Law 81 art. 91,
and its safety review's S2) found that a trainee of the house hands TB Gym their weigh-ins, measurements and photos
with no question, while D6 lets TB Gym's coach open them. On 2 December 2026 the owner chose Q9 (a): weigh-ins,
measurements and photos are kept only after the person's explicit yes at the first one, and the yes says that TB Gym's
coach sees them. The lawyer's note of the same day: no chat writes the yes's words. A legal acceptance needs an
approved published version (AGENTS.md), so the words are the owner's, published with the lawyer.

## Decision

- The yes is a fifth legal document kind, `BodyDataConsent`, published, replaced and withdrawn by the platform admin
  like any other (CLI-010) and never seeded. Like the consumer terms it is the house's alone: no sign-up, invitation or
  registration asks it, only a client of the house may accept it, and nobody else is shown it.
- One gate, `BodyDataConsentGate` in Infrastructure beside `LegalAcceptanceGate`, answers the version a trainee must
  accept, or none. It asks only of a self-directed trainee (CLI-026) and only while a version is in force (L103). Their
  own account's acceptance of that version counts, once per person or in the house; a replaced version's does not
  (L105). It costs one tagged query, and none outside the house.
- Progress's three writes (a new weigh-in, measurement, photo), on the trainee's routes and the staff's (L106), and the
  set-up's finish when it would write the first weigh-in or the start ask it after their own checks and before anything
  is stored. A photo asks before its upload reaches the media store. Refused: 409 `body_data_consent_required`, nothing
  kept, with a sentence for the trainee and one for the staff.
- Corrections, date moves, a start's correction and a photo's removal never ask, and what was kept before stays as it
  is (L104).
- `GET /api/progress/me/body-data-consent` tells the trainee's screens whether the yes is due, and which version.
  `POST /api/legal/consents` records the yes as built.
- No lock is taken with publishing. A write that read the state just before a version was published keeps that one
  entry, and the next one asks.

## Other ways

- Q9 (b): a second yes for the coach's reads alone. Left for later (CX33).
- Q9 (c): keep body data as built, with no yes.
- Refusing every new entry until a version is published. Not taken: it would close Progress's body half until the
  lawyer's text exists.
- Hiding or deleting what was kept before until the yes. Not taken: that needs the lawyer's retention list.

## Consequences

Nothing changes until the owner publishes a version. Publishing it before the house's sign-up opens to strangers means
no stranger's body data is ever kept without the yes (GO-LIVE). Withdrawing it turns the question off. Since CX43b
Progress's sheets (and Food's set-up of a target) ask the question before the entry. Until the check-in's photo step and
Max's set-up get their own question (CX40, CX41), a refused entry there shows only the server's sentence, which names
Progress. Later rows that keep a body weight (Pro's target,
CX39a and CX39b) ask the same gate. The kind is stored by name, so an older build cannot read a published version of it:
once one is published, roll forward rather than back. Taking the yes back is not built, since an acceptance is
append-only and what a withdrawal does to the rows kept is the lawyer's. What else counts as body data is on the
lawyer's list too.
