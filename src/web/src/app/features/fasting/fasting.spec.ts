import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../core/auth/auth.store';
import { KEPT_SIGNED_IN, KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import type { TrainingCard } from '../../core/client-day/client-day.models';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { GOALS, goalAim } from '../answers/answers.models';
import {
  Fasting,
  fastingAskOn,
  fastingDayShown,
  FASTING_END_KEPT,
  FASTING_KEPT,
  FASTING_OFFER_KEPT,
  inWeekOne,
  NOTHING_KEPT,
} from './fasting';
import { goalWords } from './goal-words';
import { hijriMonthOf, ramadanEndedBy, ramadanYearOf } from './ramadan';

const MAYA = 'user-maya';
const OMAR = 'user-omar';
/** A house day in Ramadan 1448 by the Umm al-Qura calendar (8 February to 8 March 2027). */
const IN_RAMADAN = '2027-02-20';

function setUp(options: { resolveToday?: () => Promise<string> } = {}) {
  const user = signal<{ id: string } | null>({ id: MAYA });
  const calendar = {
    resolveToday: vi.fn(options.resolveToday ?? (() => Promise.resolve(IN_RAMADAN))),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { user } },
      { provide: WorkspaceCalendar, useValue: calendar },
    ],
  });
  return {
    fasting: TestBed.inject(Fasting),
    kept: TestBed.inject(KeptOnThisPhone),
    http: TestBed.inject(HttpTestingController),
    user,
    calendar,
  };
}

describe('Fasting, the switch kept on this phone (the trainee fix plan’s CX38a)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('is off until turned on, then keeps the house day it was turned on under the account, and sends nothing', async () => {
    const { fasting, http, calendar } = setUp();
    expect(fasting.on()).toBe(false);
    expect(fasting.since()).toBeNull();

    await fasting.turnOn();

    expect(calendar.resolveToday).toHaveBeenCalledOnce();
    expect(fasting.on()).toBe(true);
    expect(fasting.since()).toBe(IN_RAMADAN);
    // Without the mark the phone keeps it for one tab, under the account (CLI-019).
    expect(sessionStorage.getItem(`tb.me:${MAYA}:${FASTING_KEPT}`)).toBe(IN_RAMADAN);
    expect(localStorage.getItem(`tb.me:${MAYA}:${FASTING_KEPT}`)).toBeNull();

    fasting.turnOff();
    fasting.putOfferAway(IN_RAMADAN);
    await fasting.turnOn('2027-02-21');
    fasting.keepOn();

    expect(fasting.since()).toBe('2027-02-21');
    // Whether a person fasts can tell their faith: nothing about it reaches the server.
    http.verify();
  });

  it('takes the day the page knows, and keeps the first `since` while it stays on', async () => {
    const { fasting, calendar } = setUp();

    await fasting.turnOn('2027-02-09');
    await fasting.turnOn('2027-02-12');

    expect(fasting.since()).toBe('2027-02-09');
    expect(calendar.resolveToday).not.toHaveBeenCalled();
  });

  it('keeps it in local storage while the browser holds the mark', async () => {
    const { fasting, kept } = setUp();
    kept.signedIn(MAYA, true);

    await fasting.turnOn(IN_RAMADAN);

    expect(localStorage.getItem(KEPT_SIGNED_IN)).toBe('1');
    expect(localStorage.getItem(`tb.me:${MAYA}:${FASTING_KEPT}`)).toBe(IN_RAMADAN);
    expect(sessionStorage.length).toBe(0);
  });

  it('is off after each of the phone rule’s wipes: sign-out, Sign out everywhere, a closed account, an ended session', async () => {
    const { fasting, kept, user } = setUp();
    for (const wipe of ['sign-out', 'everywhere', 'closed', 'ended']) {
      kept.signedIn(MAYA, true);
      await fasting.turnOn(IN_RAMADAN);
      expect(fasting.on()).toBe(true);

      // Each of them wipes what is kept about the person, and the account goes from the page.
      kept.wipe();
      user.set(null);
      expect(fasting.on(), wipe).toBe(false);

      user.set({ id: MAYA });
      expect(fasting.on(), wipe).toBe(false);
    }
  });

  it('is off when the same account signs in again in this app load, though nothing read it while signed out', async () => {
    const { fasting, kept, user } = setUp();
    kept.signedIn(MAYA, true);
    await fasting.turnOn(IN_RAMADAN);
    expect(fasting.on()).toBe(true);

    // Signed out (the phone wiped) and in again as the same person, with no page reading the switch between.
    kept.wipe();
    user.set(null);
    user.set({ id: MAYA });
    expect(fasting.on()).toBe(false);
    expect(fasting.since()).toBeNull();
  });

  it('is off for another account’s sign-in, and gone once they sign in on this phone', async () => {
    const { fasting, kept, user } = setUp();
    await fasting.turnOn(IN_RAMADAN);

    user.set({ id: OMAR });
    expect(fasting.on()).toBe(false);
    kept.signedIn(OMAR, false);

    user.set({ id: MAYA });
    expect(fasting.on()).toBe(false);
  });

  it('keeps nothing with no account, and a turn off made while the day is read wins', async () => {
    const { fasting, user } = setUp();
    user.set(null);
    await fasting.turnOn(IN_RAMADAN);
    expect(sessionStorage.length).toBe(0);

    user.set({ id: MAYA });
    let answer: (day: string) => void = () => undefined;
    TestBed.inject(WorkspaceCalendar).resolveToday = vi.fn(
      () => new Promise<string>((resolve) => (answer = resolve)),
    );
    const turning = fasting.turnOn();
    fasting.turnOff();
    answer(IN_RAMADAN);
    await turning;

    expect(fasting.on()).toBe(false);
  });

  it('keeps the offer’s put-away with the Hijri year, and the end question’s with `since`', async () => {
    const { fasting } = setUp();

    fasting.putOfferAway(IN_RAMADAN);
    expect(sessionStorage.getItem(`tb.me:${MAYA}:${FASTING_OFFER_KEPT}`)).toBe('1448');
    expect(fasting.ask(IN_RAMADAN)).toBeNull();

    // Outside Ramadan nothing is put away.
    sessionStorage.clear();
    fasting.putOfferAway('2027-04-01');
    expect(sessionStorage.length).toBe(0);

    await fasting.turnOn(IN_RAMADAN);
    expect(fasting.ask('2027-03-20')).toBe('end');
    fasting.keepOn();
    expect(sessionStorage.getItem(`tb.me:${MAYA}:${FASTING_END_KEPT}`)).toBe(IN_RAMADAN);
    expect(fasting.ask('2027-03-20')).toBeNull();
    expect(fasting.on()).toBe(true);
  });

  it('counts the first week from `since`: days 1 to 7', async () => {
    const { fasting } = setUp();
    expect(fasting.weekOne('2027-02-08')).toBe(false);

    await fasting.turnOn('2027-02-08');

    expect(fasting.weekOne('2027-02-07')).toBe(false);
    expect(fasting.weekOne('2027-02-08')).toBe(true);
    expect(fasting.weekOne('2027-02-14')).toBe(true);
    expect(fasting.weekOne('2027-02-15')).toBe(false);
    expect(inWeekOne('2027-02-26', '2027-03-04')).toBe(true);
    expect(inWeekOne('2027-02-26', '2027-03-05')).toBe(false);
    expect(inWeekOne(null, '2027-03-04')).toBe(false);
    expect(inWeekOne('2027-02-26', null)).toBe(false);
  });
});

describe('The Umm al-Qura calendar on the house’s day (CX38a, L94)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names Ramadan 1448 on fixed house days, and nothing else', () => {
    expect(hijriMonthOf('2027-01-01')).toEqual({ year: 1448, month: 7 });
    expect(ramadanYearOf('2027-01-01')).toBeNull();
    expect(ramadanYearOf('2027-02-07')).toBeNull();
    expect(ramadanYearOf('2027-02-08')).toBe(1448);
    expect(ramadanYearOf(IN_RAMADAN)).toBe(1448);
    expect(ramadanYearOf('2027-03-08')).toBe(1448);
    expect(ramadanYearOf('2027-03-09')).toBeNull();
    expect(ramadanYearOf('2027-03-20')).toBeNull();
    expect(ramadanYearOf('2026-02-18')).toBe(1447);
    expect(ramadanYearOf('not a day')).toBeNull();
    expect(ramadanYearOf(null)).toBeNull();
  });

  it('reads the same day in any phone’s time zone', () => {
    for (const offset of [-720, 600, 0]) {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(offset);
      expect(ramadanYearOf('2027-02-08'), `${offset}`).toBe(1448);
      expect(ramadanYearOf('2027-02-07'), `${offset}`).toBeNull();
      expect(ramadanYearOf('2027-03-09'), `${offset}`).toBeNull();
      vi.restoreAllMocks();
    }
  });

  it('knows when that Ramadan has ended', () => {
    expect(ramadanEndedBy(1448, '2027-03-08')).toBe(false);
    expect(ramadanEndedBy(1448, '2027-03-09')).toBe(true);
    expect(ramadanEndedBy(1447, IN_RAMADAN)).toBe(true);
    expect(ramadanEndedBy(1448, '2027-01-01')).toBe(false);
  });

  it('names no day Ramadan where the browser lacks the calendar', () => {
    const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return { ...resolved.call(this), calendar: 'gregory' };
    });

    expect(ramadanYearOf(IN_RAMADAN)).toBeNull();
    expect(fastingAskOn(IN_RAMADAN, NOTHING_KEPT)).toBeNull();
  });
});

describe('What Today asks of fasting (CX38a item 5)', () => {
  it('offers the switch in Ramadan while it is off, until put away that Ramadan', () => {
    expect(fastingAskOn(IN_RAMADAN, NOTHING_KEPT)).toBe('offer');
    expect(fastingAskOn('2027-01-01', NOTHING_KEPT)).toBeNull();
    expect(fastingAskOn(IN_RAMADAN, { ...NOTHING_KEPT, offerPutAway: 1448 })).toBeNull();
    // The next Ramadan offers again.
    expect(fastingAskOn('2028-01-30', { ...NOTHING_KEPT, offerPutAway: 1448 })).toBe('offer');
    expect(fastingAskOn(null, NOTHING_KEPT)).toBeNull();
  });

  it('asks nothing while on in Ramadan, and asks once after the Ramadan that holds `since` has ended', () => {
    const on = { ...NOTHING_KEPT, since: IN_RAMADAN };
    expect(fastingAskOn('2027-02-25', on)).toBeNull();
    expect(fastingAskOn('2027-03-09', on)).toBe('end');
    expect(fastingAskOn('2027-03-09', { ...on, endPutAway: IN_RAMADAN })).toBeNull();
    // Put away for an earlier `since`: a later one is asked again.
    expect(fastingAskOn('2027-03-09', { ...on, endPutAway: '2026-02-20' })).toBe('end');
  });

  it('never asks the end question of a switch turned on outside Ramadan', () => {
    expect(fastingAskOn('2027-04-01', { ...NOTHING_KEPT, since: '2027-02-01' })).toBeNull();
  });
});

describe('Where Today’s card carries the fasting lines (CX38a item 3)', () => {
  const today = '2027-02-20';
  const tomorrow = '2027-02-21';
  const card = (value: unknown) => value as TrainingCard;

  it('shows them on a session today, a session begun and the start card', () => {
    expect(fastingDayShown(card({ kind: 'scheduled' }), false, today)).toBe(true);
    expect(fastingDayShown(card({ kind: 'in-progress' }), false, today)).toBe(true);
    expect(fastingDayShown(card({ kind: 'starter-due' }), false, today)).toBe(true);
    expect(fastingDayShown(card({ kind: 'own-in-progress' }), false, today)).toBe(true);
    expect(fastingDayShown(card({ kind: 'nothing-assigned' }), true, today)).toBe(true);
  });

  it('shows them the day before a session, and on a session still here', () => {
    const rest = (next: string | null, stillHere: object | null = null) =>
      card({ kind: 'rest-day', next: next && { date: next, name: 'Upper' }, stillHere });
    expect(fastingDayShown(rest(tomorrow), false, today)).toBe(true);
    expect(fastingDayShown(rest('2027-02-23'), false, today)).toBe(false);
    expect(fastingDayShown(rest(null), false, today)).toBe(false);
    expect(fastingDayShown(rest(null, { sessionId: 's' }), false, today)).toBe(true);
    expect(
      fastingDayShown(card({ kind: 'starter-rest', next: { day: tomorrow } }), false, today),
    ).toBe(true);
    expect(
      fastingDayShown(card({ kind: 'starter-rest', next: { day: '2027-02-24' } }), false, today),
    ).toBe(false);
    expect(
      fastingDayShown(card({ kind: 'starter-done', next: { day: tomorrow } }), false, today),
    ).toBe(true);
    expect(fastingDayShown(card({ kind: 'starter-done', next: null }), false, today)).toBe(false);
  });

  it('never shows them on a session done, a closed or empty card, or with no day', () => {
    expect(fastingDayShown(card({ kind: 'completed' }), false, today)).toBe(false);
    expect(fastingDayShown(card({ kind: 'nothing-assigned' }), false, today)).toBe(false);
    expect(fastingDayShown(card({ kind: 'access-closed' }), false, today)).toBe(false);
    expect(fastingDayShown(card({ kind: 'week-not-shared' }), false, today)).toBe(false);
    expect(fastingDayShown(card({ kind: 'between-programs' }), false, today)).toBe(false);
    expect(fastingDayShown(null, true, today)).toBe(false);
    expect(fastingDayShown(card({ kind: 'scheduled' }), false, null)).toBe(false);
  });
});

describe('goalWords, the one function that words the goal (CX38a item 6, L95)', () => {
  it('gives CX13b’s and CX13c’s words while the switch is off', () => {
    for (const goal of GOALS) {
      expect(goalWords(goal, 'aim', false)).toBe(goalAim(goal));
    }
    expect(goalWords('LoseFat', 'reveal', false)).toBe(
      'For losing fat, food matters as much as training.',
    );
    expect(goalWords('BuildMuscle', 'reveal', false, 'SameLiftsHeavier')).toBe(
      'Then every muscle twice a week, a little heavier each time.',
    );
    expect(goalWords('GetStronger', 'reveal', false, 'SameLiftsHeavier')).toBe(
      'Then the same moves, a little heavier each week.',
    );
    expect(goalWords('FeelFitter', 'reveal', false)).toBeNull();
    expect(goalWords(null, 'aim', false)).toBeNull();
  });

  it('says “heavier” on the reveal only where the program’s later weeks rise (CX47b, L321)', () => {
    const answers = ['SameLiftsHeavier', 'SameLifts', 'Changes', null] as const;
    const reveal = (goal: (typeof GOALS)[number]) =>
      answers.map((answer) => goalWords(goal, 'reveal', false, answer));

    expect(reveal('GetStronger')).toEqual([
      'Then the same moves, a little heavier each week.',
      'Then the same moves each week.',
      null,
      null,
    ]);
    expect(reveal('BuildMuscle')).toEqual([
      'Then every muscle twice a week, a little heavier each time.',
      'Then every muscle twice a week.',
      'Then every muscle twice a week.',
      'Then every muscle twice a week.',
    ]);
    expect(reveal('LoseFat')).toEqual(
      answers.map(() => 'For losing fat, food matters as much as training.'),
    );
    expect(reveal('FeelFitter')).toEqual([null, null, null, null]);
    // No answer given at all reads as none.
    expect(goalWords('GetStronger', 'reveal', false)).toBeNull();
    expect(goalWords('BuildMuscle', 'reveal', false)).toBe('Then every muscle twice a week.');
    // Fasting still wins, whatever the answer; the other lines do not read it.
    for (const goal of GOALS) {
      for (const answer of answers) {
        expect(goalWords(goal, 'reveal', true, answer)).toBe('Keep your strength this month');
      }
    }
    expect(goalWords('BuildMuscle', 'plate', false, 'SameLiftsHeavier')).toBe(
      'Building muscle? Have a palm or two of protein at every meal.',
    );
    expect(goalWords('GetStronger', 'aim', false, 'Changes')).toBe(goalAim('GetStronger'));
  });

  it('gives “Keep your strength this month” whatever the goal while it is on', () => {
    for (const goal of GOALS) {
      for (const line of ['aim', 'reveal'] as const) {
        const words = goalWords(goal, line, true);
        expect(words).toBe('Keep your strength this month');
        expect(words!.toLowerCase()).not.toMatch(/lose fat|losing fat/);
      }
    }
    expect(goalWords(null, 'reveal', true)).toBeNull();
  });

  it('words the plate guide’s goal lines off, none for the other goals, and Keep your strength while on (CX17c item 3)', () => {
    expect(goalWords('LoseFat', 'plate', false)).toBe(
      'Losing fat? Start each meal with the vegetables and the protein.',
    );
    expect(goalWords('BuildMuscle', 'plate', false)).toBe(
      'Building muscle? Have a palm or two of protein at every meal.',
    );
    expect(goalWords('GetStronger', 'plate', false)).toBeNull();
    expect(goalWords('FeelFitter', 'plate', false)).toBeNull();
    for (const goal of GOALS) {
      expect(goalWords(goal, 'plate', true)).toBe('Keep your strength this month');
    }
  });

  it('words a daily target’s Lose, Maintain and Gain off, and Keep your strength while on (CX17b2 item 7)', () => {
    expect(goalWords('Lose', 'target', false)).toBe('Lose weight');
    expect(goalWords('Maintain', 'target', false)).toBe('Keep your weight');
    expect(goalWords('Gain', 'target', false)).toBe('Gain weight');
    for (const goal of ['Lose', 'Maintain', 'Gain'] as const) {
      expect(goalWords(goal, 'target', true)).toBe('Keep your strength this month');
    }
    // A first-run goal on the target's line reads as it does after "You want".
    expect(goalWords('LoseFat', 'target', false)).toBe(goalAim('LoseFat'));
  });
});
