import { signal } from '@angular/core';
import { vi } from 'vitest';
import type { ClientSelfProfile } from '../app/core/api/api.models';
import type { OwnCoachView } from '../app/core/api/generated';
import type {
  ClientDayStatus,
  DrawnCount,
  KeptDay,
  PlateRest,
} from '../app/core/client-day/client-day.store';
import type { ClientCoachStatus } from '../app/core/client-self/client-coach.store';
import type { ClientSelfStatus } from '../app/core/client-self/client-self.store';

/**
 * Fakes of the two stores the client's dock reads for its coach place (UI plan R7.1c), for specs that
 * draw the real dock with no API behind it. By default a coach's client with no coach to name, so the
 * place is the plain Messages drawing.
 */
export function fakeClientSelf(
  profile: Partial<ClientSelfProfile> | null = { selfDirected: false, coachedByTheHouse: false },
  status: ClientSelfStatus = 'loaded',
) {
  const profileState = signal(profile as ClientSelfProfile | null);
  const statusState = signal<ClientSelfStatus>(status);
  return {
    profile: profileState,
    status: statusState,
    read: vi.fn(async () => (statusState() === 'loaded' ? profileState() : null)),
    refresh: vi.fn(async () => (statusState() === 'loaded' ? profileState() : null)),
  };
}

export function fakeClientCoach(name: string | null = null, status: ClientCoachStatus = 'none') {
  const coach = signal<OwnCoachView | null>(
    name === null ? null : { name, foundingCoach: false, lines: [] },
  );
  const statusState = signal<ClientCoachStatus>(status);
  const answer = async () => {
    const current = coach();
    if (statusState() === 'named' && current !== null) return current;
    throw new Error('No coach to name.');
  };
  return {
    coach,
    status: statusState,
    read: vi.fn(answer),
    refresh: vi.fn(answer),
    /** Answers as the read would: a coach, or none. */
    answer(next: string | null) {
      coach.set(next === null ? null : { name: next, foundingCoach: false, lines: [] });
      statusState.set(next === null ? 'none' : 'named');
    },
  };
}

/**
 * A fake of the day's store the dock's plate reads (UI plan R7.2b): nothing known by default, so the
 * plate is bare. `know` gives it a day, as Today's hand-over or the store's own read would.
 */
export function fakeClientDay(day: KeptDay | null = null) {
  const dayState = signal<KeptDay | null>(day);
  const statusState = signal<ClientDayStatus>(day === null ? 'idle' : 'known');
  const answers = signal(0);
  let finishedOn: string | null = null;
  let drawn: DrawnCount | null = null;
  return {
    day: dayState,
    /** The rest the clock told of (R7.3): a test sets it as the rest's clock would. */
    rest: signal<PlateRest | null>(null),
    status: statusState,
    answers: answers.asReadonly(),
    visit: vi.fn(),
    drew: vi.fn((count: DrawnCount) => {
      drawn = count;
    }),
    lastDrawn: () => drawn,
    takeFinished: vi.fn((localDate: string | null) => {
      const finished = localDate !== null && finishedOn === localDate;
      finishedOn = null;
      return finished;
    }),
    /** Gives it a day, as Today's hand-over or the store's own read would: one answer more. */
    know(next: KeptDay | null) {
      dayState.set(next);
      statusState.set(next === null ? 'failed' : 'known');
      answers.update((count) => count + 1);
    },
    /** The player said the workout it showed finished on this date (R7.2c). */
    finished(localDate: string) {
      finishedOn = localDate;
    },
  };
}

/** A day as the store keeps it, a session due by default. */
export function keptDay(overrides: Partial<KeptDay> = {}): KeptDay {
  return {
    localDate: '2026-09-20',
    kind: 'scheduled',
    sessionId: 'session-b',
    name: 'Upper A',
    setsLogged: 0,
    sets: 14,
    markedDone: false,
    ...overrides,
  };
}
