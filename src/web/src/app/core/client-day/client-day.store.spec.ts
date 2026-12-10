import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scheduledDay, restDay, upcomingView } from '../../../testing/client-day-fixtures';
import {
  starterDayRead,
  starterDue,
  starterSession,
  starterUpcoming,
  TODAY,
} from '../../../testing/today-fixtures';
import { ApiClient } from '../api/api-client';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import { dayFactsOf, mapUpcomingTraining, trainingCard } from './client-day.models';
import {
  ClientDayStore,
  DAY_REREAD_AFTER_MS,
  DAY_REREAD_EVERY_MS,
  keptDayOf,
  type PlayerWord,
} from './client-day.store';

function setup(today: () => unknown, upcoming: () => unknown = () => of(upcomingView())) {
  const tenant = signal<string | null>('tenant-1');
  const getMyTrainingToday = vi.fn(today);
  const getMyUpcomingTraining = vi.fn(upcoming);
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: { getMyTrainingToday, getMyUpcomingTraining } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const store = TestBed.inject(ClientDayStore);
  TestBed.tick();
  return {
    store,
    tenant,
    getMyTrainingToday,
    getMyUpcomingTraining,
    context: TestBed.inject(TenantContext),
  };
}

const settle = async () => {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
};

/** UI plan R7.2a: the client's day in one place. */
describe('ClientDayStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('keeps TB Gym’s starter by the session the card names: the one due, the one done, else the next (CX14b)', () => {
    const due = trainingCard(starterDayRead({ due: starterDue() }), starterUpcoming(), false);
    expect(keptDayOf(due, TODAY, false)).toEqual({
      localDate: TODAY,
      kind: 'starter-due',
      markedDone: false,
      sessionId: 'starter-a',
      name: 'Day A',
      setsLogged: 0,
      sets: 0,
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: false,
      stillHere: false,
    });
    const done = trainingCard(
      starterDayRead({ doneToday: starterSession(), firstDoneOn: TODAY }),
      starterUpcoming(),
      false,
    );
    expect(keptDayOf(done, TODAY, false)).toMatchObject({
      kind: 'starter-done',
      sessionId: 'starter-a',
      name: 'Day A',
    });
    const next = starterSession({
      sessionId: 'starter-b',
      letter: 'B',
      name: 'Day B',
      day: '2026-09-23',
    });
    const rest = trainingCard(starterDayRead({ next }), starterUpcoming(), false);
    expect(keptDayOf(rest, TODAY, true)).toMatchObject({
      kind: 'starter-rest',
      sessionId: 'starter-b',
      name: 'Day B',
      markedDone: true,
    });
    const paused = trainingCard(starterDayRead({ paused: true }), starterUpcoming(), false);
    expect(keptDayOf(paused, TODAY, false)).toMatchObject({ sessionId: null, name: null });
  });

  it('keeps the day’s facts a trainee’s reads hold, and none for a coach’s client (CX14c)', () => {
    const week = { trainedToday: 2, trainedBeforeToday: true, weekDoneOn: '2026-11-24' };
    const next = { sessionId: 'session-2', date: '2026-11-26', name: 'Lower A', letter: null };
    const read = { ...restDay(), week };
    const later = mapUpcomingTraining({ ...upcomingView(), nextSession: next });
    expect(dayFactsOf(read, later)).toEqual({
      nextOn: '2026-11-26',
      weekDoneToday: true,
      trainedBefore: true,
      trainedToday: true,
    });
    // The week done on an earlier day is not today's; upcoming's read failing leaves no next day.
    expect(dayFactsOf({ ...read, week: { ...week, weekDoneOn: '2026-11-23' } }, null)).toEqual({
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: true,
      trainedToday: true,
    });
    // A coach's client's day read carries no `week`: no next day even with a next session, and no mark.
    expect(dayFactsOf(restDay(), later)).toEqual({
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: false,
      trainedToday: false,
    });

    const card = trainingCard(read, later, false);
    expect(keptDayOf(card, '2026-11-24', false, dayFactsOf(read, later))).toMatchObject({
      kind: 'rest-day',
      markedDone: true,
      nextOn: '2026-11-26',
      weekDoneToday: true,
      trainedBefore: true,
      stillHere: false,
    });
    // A rest day with a session of this week still here keeps no next day, and says so for the dinner face (CX18): that session is the day's to do.
    const stillHere = mapUpcomingTraining({
      ...upcomingView(),
      nextSession: next,
      stillHere: { sessionId: 'session-0', date: '2026-11-23', name: 'Upper B' },
    });
    expect(
      keptDayOf(
        trainingCard(read, stillHere, false),
        '2026-11-24',
        false,
        dayFactsOf(read, stillHere),
      ),
    ).toMatchObject({ kind: 'rest-day', nextOn: null, stillHere: true });
    // No facts handed over: none kept.
    expect(keptDayOf(card, '2026-11-24', false)).toMatchObject({
      markedDone: false,
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: false,
    });
  });

  it('keeps the facts Today hands over with its card, and those of its own read off Today (CX14c)', async () => {
    const week = { trainedToday: 0, trainedBeforeToday: true, weekDoneOn: null };
    const next = { sessionId: 'session-2', date: '2026-11-26', name: 'Lower A', letter: null };
    const read = { ...restDay(), week };
    const { store, getMyTrainingToday } = setup(
      () => of(read),
      () => of({ ...upcomingView(), nextSession: next }),
    );
    store.visit(true);
    const later = mapUpcomingTraining({ ...upcomingView(), nextSession: next });
    store.fromToday(trainingCard(read, later, false), '2026-11-24', false, dayFactsOf(read, later));
    expect(store.day()).toMatchObject({
      kind: 'rest-day',
      markedDone: false,
      nextOn: '2026-11-26',
      weekDoneToday: false,
      trainedBefore: true,
    });
    expect(getMyTrainingToday).not.toHaveBeenCalled();

    store.changed();
    store.visit(false);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
    expect(store.day()).toMatchObject({
      kind: 'rest-day',
      nextOn: '2026-11-26',
      trainedBefore: true,
    });
  });

  it('marks the day done off Today when a trainee’s day read says a workout was finished today, after a reload too (B21, CX14c)', async () => {
    // A logger finished a workout of their own today, then reloaded on Training: no word from the player.
    const read = {
      ...restDay(),
      week: { trainedToday: 1, trainedBeforeToday: false, weekDoneOn: null },
    };
    const own = setup(
      () => of(read),
      () =>
        of({ ...upcomingView(), todayCoverage: { activeBlock: null, nextBlockStartDate: null } }),
    );
    own.store.visit(false);
    await settle();
    expect(own.store.day()).toMatchObject({ kind: 'nothing-assigned', markedDone: true });
    TestBed.resetTestingModule();

    // A coach's client's day read carries no `week`: after a reload the plate stays quiet until Today is opened.
    const client = setup(() => of(restDay()));
    client.store.visit(false);
    await settle();
    expect(client.store.day()).toMatchObject({
      kind: 'rest-day',
      markedDone: false,
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: false,
    });
  });

  it('keeps what Today hands over, in the frame its card is drawn, and reads nothing on Today', async () => {
    const { store, getMyTrainingToday } = setup(() => of(scheduledDay()));
    store.visit(true);
    const card = trainingCard(scheduledDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);

    expect(store.day()).toMatchObject({
      localDate: '2026-11-24',
      kind: 'scheduled',
      sessionId: 'session-1',
      name: 'Upper A',
      setsLogged: 0,
      sets: 3,
      markedDone: false,
    });
    expect(store.status()).toBe('known');
    expect(getMyTrainingToday).not.toHaveBeenCalled();
    // Kept when Today goes: what it last drew stays for the next page.
    store.visit(false);
    expect(store.day()?.kind).toBe('scheduled');
    expect(getMyTrainingToday).not.toHaveBeenCalled();
  });

  it('reads once more when the dock is back after the player off Today, never on Today, and not over its own read', async () => {
    const { store, getMyTrainingToday } = setup(() => of(scheduledDay()));
    store.visit(false);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);

    // A day is kept: an ordinary move reads nothing, the way back from the player reads again (R7.2b).
    store.visit(false);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
    store.visit(false, true);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);

    // On Today the page reads for itself.
    store.visit(true, true);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
  });

  it('does not read twice when its own read is already out as the dock comes back', () => {
    const reply = new Subject<ReturnType<typeof scheduledDay>>();
    const { store, getMyTrainingToday } = setup(() => reply);
    store.visit(false);
    expect(store.status()).toBe('loading');
    store.visit(false, true);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
  });

  it('is not known when Today could not read the day', () => {
    const { store } = setup(() => of(scheduledDay()));
    store.visit(true);
    store.todayCouldNotRead();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('failed');
  });

  it('reads the pair itself off Today when nothing is kept, once for two askers, and not again on a move', async () => {
    const reply = new Subject<ReturnType<typeof scheduledDay>>();
    const { store, getMyTrainingToday, getMyUpcomingTraining } = setup(() => reply);
    store.visit(false);
    store.visit(false);
    expect(store.status()).toBe('loading');
    reply.next(scheduledDay());
    reply.complete();
    await settle();
    expect(store.day()?.kind).toBe('scheduled');
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
    expect(getMyUpcomingTraining).toHaveBeenCalledTimes(1);

    store.visit(false);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
  });

  it('remembers a failed read until someone asks again, and keeps a shown day on a failed quiet read', async () => {
    let calls = 0;
    const { store, getMyTrainingToday } = setup(() =>
      ++calls === 1 ? throwError(() => new Error('offline')) : of(scheduledDay()),
    );
    store.visit(false);
    await settle();
    expect(store.status()).toBe('failed');
    expect(store.day()).toBeNull();

    store.visit(false);
    await settle();
    expect(store.day()?.kind).toBe('scheduled');
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
  });

  it('drops its own read still out when Today hands over', async () => {
    const reply = new Subject<ReturnType<typeof restDay>>();
    const { store } = setup(() => reply);
    store.visit(false);
    const card = trainingCard(scheduledDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);
    reply.next(restDay());
    reply.complete();
    await settle();
    expect(store.day()?.kind).toBe('scheduled');
  });

  it('takes the player’s word: a start and sets logged at once, a finish or a discard clears and reads again', async () => {
    const { store, getMyTrainingToday } = setup(() => of(restDay()));
    store.visit(true);
    const card = trainingCard(scheduledDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);

    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      own: false,
      status: 'InProgress',
      setsLogged: 2,
      sets: 3,
    });
    expect(store.day()).toMatchObject({ kind: 'in-progress', setsLogged: 2, sets: 3 });
    // Another workout's word changes nothing kept.
    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-9',
      own: false,
      status: 'InProgress',
      setsLogged: 1,
      sets: 1,
    });
    expect(store.day()?.sessionId).toBe('session-1');

    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      own: false,
      status: 'Completed',
      setsLogged: 3,
      sets: 3,
    });
    // On Today the page reads it again itself.
    expect(store.day()).toBeNull();
    expect(getMyTrainingToday).not.toHaveBeenCalled();

    store.visit(false);
    await settle();
    expect(store.day()?.kind).toBe('rest-day');
  });

  it('keeps a workout of one’s own finished as the day’s mark across its own read, and drops it on a new date', async () => {
    let date = '2026-11-24';
    const { store } = setup(() => of(restDay(date)));
    store.visit(false);
    await settle();
    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'own-1',
      own: true,
      status: 'InProgress',
      setsLogged: 1,
      sets: 1,
    });
    store.fromToday(
      {
        kind: 'own-in-progress',
        workout: { workoutExecutionId: 'own-1', name: 'Workout' },
        summary: { exercises: 1, sets: 1, setsLogged: 1 },
        startedOn: date,
      } as never,
      date,
      false,
    );
    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'own-1',
      own: true,
      status: 'Completed',
      setsLogged: 1,
      sets: 1,
    });
    await settle();
    expect(store.day()).toMatchObject({ kind: 'rest-day', markedDone: true });

    date = '2026-11-25';
    store.changed();
    await settle();
    expect(store.day()).toMatchObject({ localDate: '2026-11-25', markedDone: false });
  });

  it('reads again by Today’s quiet rules off Today, never on Today, and never from the browser’s clock alone', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
    const { store, getMyTrainingToday } = setup(() => of(scheduledDay()));
    store.visit(false);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);

    const visible = () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      vi.setSystemTime(new Date(Date.now() + DAY_REREAD_AFTER_MS - 1000));
      visible();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
      vi.setSystemTime(new Date(Date.now() + 2000));
      visible();
      await settle();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(DAY_REREAD_EVERY_MS);
      await settle();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(3);

      // On Today the page reads; the store does not.
      store.visit(true);
      vi.advanceTimersByTime(DAY_REREAD_EVERY_MS);
      vi.setSystemTime(new Date(Date.now() + DAY_REREAD_AFTER_MS * 2));
      visible();
      await settle();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(3);
    } finally {
      delete (document as { visibilityState?: string }).visibilityState;
    }
  });

  it('forgets the day in the turn the space changes or the session ends, and drops a late reply', async () => {
    const reply = new Subject<ReturnType<typeof scheduledDay>>();
    const { store, tenant, context } = setup(() => reply);
    store.visit(false);
    tenant.set('tenant-2');
    TestBed.tick();
    reply.next(scheduledDay());
    reply.complete();
    await settle();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('idle');

    const card = trainingCard(scheduledDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);
    expect(store.day()).not.toBeNull();
    context.invalidate();
    TestBed.tick();
    expect(store.day()).toBeNull();
  });

  it('remembers the day the dinner face was first drawn, in memory, until the space changes (CX18)', () => {
    const { store, tenant } = setup(() => of(scheduledDay()));
    const card = trainingCard(restDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);
    expect(store.faceDrawn('2026-11-24')).toBe(false);
    expect(store.firstFace('2026-11-24')).toBe(true);
    expect(store.firstFace('2026-11-24')).toBe(false);
    expect(store.faceDrawn('2026-11-24')).toBe(true);
    // A write in the space (a program started) reads the day again and keeps the face it drew.
    store.changed();
    expect(store.faceDrawn('2026-11-24')).toBe(true);
    // The next morning turns it over again.
    expect(store.firstFace('2026-11-25')).toBe(true);
    expect(store.firstFace('2026-11-25')).toBe(false);
    expect(store.faceDrawn('2026-11-24')).toBe(false);
    expect(localStorage.length + sessionStorage.length).toBe(0);
    // Another space forgets it.
    tenant.set('tenant-2');
    TestBed.tick();
    expect(store.faceDrawn('2026-11-25')).toBe(false);
    store.fromToday(card, '2026-11-25', false);
    expect(store.firstFace('2026-11-25')).toBe(true);
  });

  it('reads the pair once after a move from Today before its card drew', async () => {
    const { store, getMyTrainingToday } = setup(() => of(scheduledDay()));
    store.visit(true);
    expect(getMyTrainingToday).not.toHaveBeenCalled();

    store.visit(false);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
    expect(store.day()?.kind).toBe('scheduled');
  });

  it('is not known after a discard, and reads the day again off Today', async () => {
    let calls = 0;
    const { store, getMyTrainingToday } = setup(() =>
      of(++calls === 1 ? scheduledDay() : restDay()),
    );
    store.visit(false);
    await settle();
    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      own: false,
      status: 'InProgress',
      setsLogged: 1,
      sets: 3,
    });
    expect(store.day()).toMatchObject({ kind: 'in-progress', setsLogged: 1 });

    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      own: false,
      status: 'Discarded',
      setsLogged: 0,
      sets: 0,
    });
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('loading');
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(store.day()).toMatchObject({ kind: 'rest-day', markedDone: false });
  });

  it('drops its own read still out when the player tells it something, and reads again on the next ask', async () => {
    const reply = new Subject<ReturnType<typeof scheduledDay>>();
    let calls = 0;
    const { store, getMyTrainingToday } = setup(() => (++calls === 1 ? reply : of(scheduledDay())));
    store.visit(false);
    expect(store.status()).toBe('loading');
    store.fromPlayer({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      own: false,
      status: 'InProgress',
      setsLogged: 1,
      sets: 3,
    });
    // The answer may have been given before the start: it is not kept.
    reply.next(scheduledDay());
    reply.complete();
    await settle();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('idle');

    store.visit(false);
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(store.day()?.kind).toBe('scheduled');
  });

  it('keeps the tick of a workout of one’s own across a quiet read off Today, and drops it when the date moves on', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
    let date = '2026-11-24';
    const { store, getMyTrainingToday } = setup(() => of(restDay(date)));
    store.visit(false);
    await settle();
    // Known with nothing kept for it: the mark is the player's date.
    store.fromPlayer({
      localDate: date,
      sessionId: 'own-1',
      own: true,
      status: 'Completed',
      setsLogged: 1,
      sets: 1,
    });
    await settle();
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(store.day()).toMatchObject({ kind: 'rest-day', markedDone: true });

    const visible = () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      vi.setSystemTime(new Date(Date.now() + DAY_REREAD_AFTER_MS + 1000));
      visible();
      await settle();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(3);
      expect(store.day()).toMatchObject({ localDate: '2026-11-24', markedDone: true });

      date = '2026-11-25';
      vi.advanceTimersByTime(DAY_REREAD_EVERY_MS);
      await settle();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(4);
      expect(store.day()).toMatchObject({ localDate: '2026-11-25', markedDone: false });
    } finally {
      delete (document as { visibilityState?: string }).visibilityState;
    }
  });

  it('keeps nothing on the device', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const { store } = setup(() => of(scheduledDay()));
    store.visit(false);
    await settle();
    store.fromPlayer(word({ status: 'Completed' }));
    store.drew({ localDate: '2026-11-24', sessionId: 'session-1', logged: 2 });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

/** The player's word, of session-1 on 2026-11-24 by default. */
function word(overrides: Partial<PlayerWord> = {}): PlayerWord {
  return {
    localDate: '2026-11-24',
    sessionId: 'session-1',
    own: false,
    status: 'InProgress',
    setsLogged: 1,
    sets: 3,
    ...overrides,
  };
}

/** UI plan R7.2c: what the plate's moves after the player need, kept in memory only. */
describe('ClientDayStore, for the plate’s moves', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('counts each time the day is settled: a hand-over, its own read answered or failed, Today’s failure', async () => {
    let fail = false;
    const { store } = setup(() => (fail ? throwError(() => new Error('down')) : of(restDay())));
    expect(store.answers()).toBe(0);

    store.visit(true);
    const card = trainingCard(scheduledDay(), mapUpcomingTraining(upcomingView()), false);
    store.fromToday(card, '2026-11-24', false);
    expect(store.answers()).toBe(1);
    store.todayCouldNotRead();
    expect(store.answers()).toBe(2);

    store.visit(false);
    await settle();
    expect(store.answers()).toBe(3);
    // A failed quiet read keeps the day shown, and still counts as an answer.
    fail = true;
    store.visit(false, true);
    await settle();
    expect(store.day()?.kind).toBe('rest-day');
    expect(store.answers()).toBe(4);
    // A word from the player is no answer: the day is read again.
    store.fromPlayer(word({ setsLogged: 2 }));
    expect(store.answers()).toBe(4);
  });

  it('keeps the player’s word that a workout finished until one look takes it, for that date only', () => {
    const { store } = setup(() => of(restDay()));
    store.visit(true);

    store.fromPlayer(word({ status: 'Completed' }));
    expect(store.takeFinished('2026-11-25')).toBe(false);
    // Taken by the first look, whatever it is: it does not wait for a later one.
    expect(store.takeFinished('2026-11-24')).toBe(false);

    store.fromPlayer(word({ status: 'Completed' }));
    expect(store.takeFinished('2026-11-24')).toBe(true);
    expect(store.takeFinished('2026-11-24')).toBe(false);

    // A workout of one's own finished counts too (a trainee who started from the card).
    store.fromPlayer(word({ own: true, sessionId: 'own-1', status: 'Completed' }));
    expect(store.takeFinished('2026-11-24')).toBe(true);

    // A discard, a word for a begun workout, or no look known (null) leaves nothing to turn.
    store.fromPlayer(word({ status: 'Completed' }));
    store.fromPlayer(word({ status: 'Discarded' }));
    expect(store.takeFinished('2026-11-24')).toBe(false);
    store.fromPlayer(word({ status: 'Completed' }));
    expect(store.takeFinished(null)).toBe(false);
    expect(store.takeFinished('2026-11-24')).toBe(false);
  });

  it('keeps the last count the plate drew, and forgets it and the finished word with the space or the session', () => {
    const { store, tenant, context } = setup(() => of(restDay()));
    store.visit(true);
    expect(store.lastDrawn()).toBeNull();

    store.drew({ localDate: '2026-11-24', sessionId: 'session-1', logged: 2 });
    store.drew({ localDate: '2026-11-24', sessionId: 'session-1', logged: 3 });
    expect(store.lastDrawn()).toEqual({
      localDate: '2026-11-24',
      sessionId: 'session-1',
      logged: 3,
    });

    store.fromPlayer(word({ status: 'Completed' }));
    tenant.set('tenant-2');
    TestBed.tick();
    store.visit(true);
    expect(store.lastDrawn()).toBeNull();
    expect(store.takeFinished('2026-11-24')).toBe(false);

    store.drew({ localDate: '2026-11-24', sessionId: 'session-1', logged: 1 });
    store.fromPlayer(word({ status: 'Completed' }));
    context.invalidate();
    TestBed.tick();
    store.visit(true);
    expect(store.lastDrawn()).toBeNull();
    expect(store.takeFinished('2026-11-24')).toBe(false);
  });

  /** UI plan R7.3: the rest's end time, kept for the dock in memory only. */
  it('keeps the rest the clock tells it, in memory only, and forgets it with the space or the session', () => {
    const { store, tenant, context } = setup(() => of(restDay()));
    const rest = {
      endsAt: Date.now() + 60_000,
      total: 60,
      sessionId: 'session-1',
      name: 'Upper A',
      exercise: 'exercise-performance-1',
      own: false,
    };
    sessionStorage.clear();
    localStorage.clear();
    store.resting(rest);
    expect(store.rest()).toEqual(rest);
    expect(sessionStorage.length + localStorage.length).toBe(0);
    store.resting(null);
    expect(store.rest()).toBeNull();

    // A move between days or a write elsewhere leaves a running rest alone.
    store.resting(rest);
    store.changed();
    store.fromPlayer(word({ status: 'Completed' }));
    expect(store.rest()).toEqual(rest);
    // A rest of a workout of one's own is kept as it was told (the trainee fix plan's CX12).
    const own = { ...rest, sessionId: 'own-1', name: 'Workout', own: true };
    store.resting(own);
    expect(store.rest()).toEqual(own);

    tenant.set('tenant-2');
    TestBed.tick();
    expect(store.rest()).toBeNull();

    store.resting(rest);
    context.invalidate();
    TestBed.tick();
    expect(store.rest()).toBeNull();

    // A rest told with no space open is dropped.
    tenant.set(null);
    TestBed.tick();
    store.resting(rest);
    expect(store.rest()).toBeNull();
  });
});
