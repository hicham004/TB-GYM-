import { computed, inject, Injectable, Injector, signal } from '@angular/core';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import type { TrainingCard } from '../../core/client-day/client-day.models';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { addDays, isIsoDate, type IsoDate } from '../../ui/calendar';
import { ramadanEndedBy, ramadanYearOf } from './ramadan';

/** The name the switch is kept under on this phone (CLI-019's phone rule): the house day it was turned on, or off. */
export const FASTING_KEPT = 'fasting';
/** The Hijri year whose Ramadan offer was put away with "Not now". */
export const FASTING_OFFER_KEPT = 'fasting.offer';
/** The `since` whose "Ramadan has ended. Still fasting?" was answered with "Keep it on". */
export const FASTING_END_KEPT = 'fasting.end';
/** What the phone keeps once the switch is turned off: `KeptOnThisPhone` removes nothing by name. */
const OFF = 'off';
/** "Week 1 lighter" lasts the first seven house days from `since` (L96). */
export const FASTING_WEEK_ONE_DAYS = 7;

/** Aspetar's Ramadan guidelines (CC BY-NC-ND: linked, never adapted): Me's switch and Food's iftar and suhoor part. */
export const ASPETAR_RAMADAN = 'https://pubmed.ncbi.nlm.nih.gov/37682254/';
/** The British Dietetic Association on sport and exercise during Ramadan, linked beside Aspetar's. */
export const BDA_RAMADAN = 'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html';

/**
 * What Today's ask slot shows of fasting (L94): the offer in Ramadan, "I'm fasting is on" once turned on there (until
 * Today is left), and the question once the Ramadan that holds `since` has ended.
 */
export type FastingAsk = 'offer' | 'on' | 'end';

/** What this phone keeps about one account's switch and its put-aways. */
export interface KeptFasting {
  /** The house day the switch was turned on; null while it is off. */
  readonly since: IsoDate | null;
  /** The Hijri year whose offer was put away. */
  readonly offerPutAway: number | null;
  /** The `since` whose end question was put away. */
  readonly endPutAway: IsoDate | null;
}

export const NOTHING_KEPT: KeptFasting = { since: null, offerPutAway: null, endPutAway: null };

/**
 * The ask on this house day (L94): off in Ramadan and not put away this Ramadan, the offer; on, with `since` inside a
 * Ramadan that has ended by the same calendar and not put away for that `since`, the end question; else none. A
 * browser without the Umm al-Qura calendar is never asked. The switch never turns itself on or off.
 */
export function fastingAskOn(today: IsoDate | null, kept: KeptFasting): 'offer' | 'end' | null {
  if (!isIsoDate(today)) return null;
  if (kept.since === null) {
    const year = ramadanYearOf(today);
    return year !== null && kept.offerPutAway !== year ? 'offer' : null;
  }
  const began = ramadanYearOf(kept.since);
  return began !== null && ramadanEndedBy(began, today) && kept.endPutAway !== kept.since
    ? 'end'
    : null;
}

/** Whether the house day is one of the first seven from `since` (day 1 is `since` itself). */
export function inWeekOne(since: IsoDate | null, today: IsoDate | null): boolean {
  if (!isIsoDate(since) || !isIsoDate(today)) return false;
  return since <= today && today < addDays(since, FASTING_WEEK_ONE_DAYS);
}

/**
 * Whether the day's card carries the fasting lines (CX38a item 3): a card that names a session today (one due, begun or
 * still here, a workout of one's own begun) or tomorrow (a rest day's or the starter's next), and the start card of a
 * person with no program. Not a rest day whose next session is further off, and not a session already done today
 * whose next one is.
 */
export function fastingDayShown(
  card: TrainingCard | null,
  startCard: boolean,
  today: IsoDate | null,
): boolean {
  if (card === null || !isIsoDate(today)) return false;
  const tomorrow = addDays(today, 1);
  switch (card.kind) {
    case 'scheduled':
    case 'in-progress':
    case 'starter-due':
    case 'own-in-progress':
      return true;
    case 'rest-day':
      return Boolean(card.stillHere) || card.next?.date === tomorrow;
    case 'starter-done':
    case 'starter-rest':
      return card.next?.day === tomorrow;
    case 'nothing-assigned':
      return startCard;
    default:
      return false;
  }
}

function keptDay(value: string | null): IsoDate | null {
  return isIsoDate(value) ? value : null;
}

function keptYear(value: string | null): number | null {
  const year = Number(value);
  return value !== null && Number.isInteger(year) ? year : null;
}

/**
 * "I'm fasting" (the trainee fix plan's CX38a, the owner's Q14 (a)): a person's opt-in switch, on or off with `since`,
 * the house day it was turned on, and the Ramadan offer's put-aways. All of it is kept on this phone alone through
 * `KeptOnThisPhone` (CLI-019) under the signed-in account, so each of its wipes (sign-out, Sign out everywhere, a
 * closed account, an ended session, another account's sign-in) turns it off; without the mark it lasts one tab. It is
 * never sent to the server, logged, counted or put in a notice: whether a person fasts can tell their faith (the
 * coachless plan's 3.10). What it changes shows in TB Gym's own space only (L97); its readers check that.
 *
 * Provided in root from this lazy file, imported by lazy files alone, so the first download never carries it.
 */
@Injectable({ providedIn: 'root' })
export class Fasting {
  private readonly kept = inject(KeptOnThisPhone);
  private readonly auth = inject(AuthStore);
  /** The workspace's day is read only when a page turns the switch on without one (Me). */
  private readonly injector = inject(Injector);
  /** Moves at each write, so the reads below look at the phone again; a new account or a sign-out moves them too. */
  private readonly changes = signal(0);
  /** Counts the turns on and off, so a turn on that waited for the day loses to a turn off made meanwhile. */
  private turns = 0;
  private readonly account = computed(() => this.auth.user()?.id ?? null);

  private readonly keptNow = computed<KeptFasting>(() => {
    this.changes();
    // On the user itself, not its id: the same person signing out (the phone wiped) and in again in one app load keeps
    // the same id, so a read keyed on the id alone kept the switch on when nothing read it while signed out.
    const account = this.auth.user()?.id ?? null;
    if (account === null) return NOTHING_KEPT;
    return {
      since: keptDay(this.kept.read(account, FASTING_KEPT)),
      offerPutAway: keptYear(this.kept.read(account, FASTING_OFFER_KEPT)),
      endPutAway: keptDay(this.kept.read(account, FASTING_END_KEPT)),
    };
  });

  /** The house day the switch was turned on; null while it is off. */
  readonly since = computed(() => this.keptNow().since);
  readonly on = computed(() => this.since() !== null);

  /** Whether this house day is in the first week of fasting (L96). */
  weekOne(today: IsoDate | null): boolean {
    return inWeekOne(this.since(), today);
  }

  /** Today's ask on this house day, from what this phone keeps. */
  ask(today: IsoDate | null): 'offer' | 'end' | null {
    return fastingAskOn(today, this.keptNow());
  }

  /**
   * Turns the switch on from `day`, the house day the page knows, else the workspace's day read for it (the browser's
   * date only when the workspace cannot be read). Already on, `since` stays.
   */
  async turnOn(day?: IsoDate | null): Promise<void> {
    const account = this.account();
    if (account === null || this.on()) return;
    const turn = ++this.turns;
    const since = isIsoDate(day) ? day : await this.injector.get(WorkspaceCalendar).resolveToday();
    // Turned off, or someone else signed in, meanwhile: nothing is kept for this turn.
    if (turn !== this.turns || this.account() !== account) return;
    this.kept.keep(account, FASTING_KEPT, since);
    this.changes.update((count) => count + 1);
  }

  turnOff(): void {
    this.turns++;
    const account = this.account();
    if (account === null) return;
    this.kept.keep(account, FASTING_KEPT, OFF);
    this.changes.update((count) => count + 1);
  }

  /** "Not now" on the offer: away until the next Ramadan by the calendar. */
  putOfferAway(today: IsoDate | null): void {
    const account = this.account();
    const year = ramadanYearOf(today);
    if (account === null || year === null) return;
    this.kept.keep(account, FASTING_OFFER_KEPT, String(year));
    this.changes.update((count) => count + 1);
  }

  /** "Keep it on" after Ramadan: the end question is not asked again for this `since`. */
  keepOn(): void {
    const account = this.account();
    const since = this.since();
    if (account === null || since === null) return;
    this.kept.keep(account, FASTING_END_KEPT, since);
    this.changes.update((count) => count + 1);
  }
}
