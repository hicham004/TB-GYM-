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

/** A trainee of TB Gym's own space whom Max does not coach (Free or Pro): the dock gives them Programs (CX16b). */
export const TRAINEE_PROFILE: Partial<ClientSelfProfile> = {
  selfDirected: true,
  coachedByTheHouse: false,
};

/** A trainee of TB Gym's own space whom Max coaches today: a client's dock, with no Programs (CX16b). */
export const MAX_TRAINEE_PROFILE: Partial<ClientSelfProfile> = {
  selfDirected: true,
  coachedByTheHouse: true,
};

/**
 * Fakes of the two stores the client's dock reads for its coach place (UI plan R7.1c) and its Programs
 * place (CX16b), for specs that draw the real dock with no API behind it. By default a coach's client with
 * no coach to name, so the place is the plain Messages drawing and there is no Programs place.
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
    /** Answers as the read would: a profile kept, or a failure with none. */
    answer(next: Partial<ClientSelfProfile> | null) {
      profileState.set(next as ClientSelfProfile | null);
      statusState.set(next === null ? 'failed' : 'loaded');
    },
    /** A page reads it again: the profile is kept while the read is out, as the store keeps it. */
    reading() {
      statusState.set('loading');
    },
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
  let faceOn: string | null = null;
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
    /** The dinner face drawn on this day for the first time in the app load (CX18), as the store keeps it. */
    firstFace: vi.fn((localDate: string) => {
      if (faceOn === localDate) return false;
      faceOn = localDate;
      return true;
    }),
    /** Whether the dinner face was drawn on this day in the app load, as the store keeps it (CX18). */
    faceDrawn: (localDate: string) => faceOn === localDate,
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
    /** A write in the space made it read the day again (`changed()`): nothing kept, its read out (CX18). */
    reading() {
      dayState.set(null);
      statusState.set('loading');
    },
    /** Another space or a sign-out: nothing kept, the face it drew forgotten (CX18). */
    cleared() {
      dayState.set(null);
      statusState.set('idle');
      faceOn = null;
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
    nextOn: null,
    weekDoneToday: false,
    trainedBefore: false,
    stillHere: false,
    ...overrides,
  };
}
