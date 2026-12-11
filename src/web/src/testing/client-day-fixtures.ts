import type {
  ClientTrainingDayResult,
  ClientTrainingUpcomingView,
} from '../app/core/api/generated';
import { upcoming, workout } from './today-fixtures';

// TB Gym's offers from the log on Today (CX21b1), in a file of their own that the mocked browser checks share.
export * from './offer-fixtures';

/**
 * The client's day as the day's store reads it (UI plan R7.2a): one session due, "Upper A", three sets,
 * on 24 Nov 2026, or a rest day.
 */
export function scheduledDay(date = '2026-11-24'): ClientTrainingDayResult {
  const set = {
    isCompleted: false,
  } as ClientTrainingDayResult['workouts'][0]['exercises'][0]['sets'][0];
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: date,
    workouts: [
      workout({
        sessionId: 'session-1',
        name: 'Upper A',
        exercises: [
          { sets: [set, set, set] },
        ] as ClientTrainingDayResult['workouts'][0]['exercises'],
      }),
    ],
  };
}

export function restDay(date = '2026-11-24'): ClientTrainingDayResult {
  return { isAllowed: true, accessReason: 'Granted', localDate: date, workouts: [] };
}

/** The upcoming read as the server sends it, the week running and published. */
export function upcomingView(): ClientTrainingUpcomingView {
  return upcoming({ localDate: '2026-11-24' }) as unknown as ClientTrainingUpcomingView;
}
