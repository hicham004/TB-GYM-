import { describe, expect, it } from 'vitest';
import type { TraineeAnswers } from '../../core/api/api.models';
import type { WorkoutFinishSummaryView } from '../../core/api/generated';
import {
  CALENDAR_TITLE,
  calendarAsked,
  calendarFileAddress,
  defaultSessionTime,
  firstCalendarDay,
  googleCalendarLink,
  isAndroid,
  sessionDayWords,
} from './finish-calendar.models';

/** A first finish of TB Gym's own space with nothing next, unless a test says otherwise. */
function summary(overrides: Partial<WorkoutFinishSummaryView> = {}): WorkoutFinishSummaryView {
  return {
    durationSeconds: 1800,
    completedSetCount: 3,
    totalSetCount: 3,
    volume: [],
    personalRecords: [],
    startingLines: [],
    firstWorkout: true,
    next: null,
    ...overrides,
  };
}

/** Thursday and Saturday chosen, unless a test says otherwise. */
function answers(overrides: Partial<TraineeAnswers> = {}): TraineeAnswers {
  return {
    experience: 'UnderAYear',
    place: 'Gym',
    days: ['Thursday', 'Saturday'],
    daysPerWeek: 2,
    daysPerWeekNotSure: false,
    goal: 'GetStronger',
    ...overrides,
  };
}

/** Thursday 17 December 2026, CX29a's reference day. */
const THURSDAY = '2026-12-17';

describe('calendarAsked (CX29b1, L414, L419)', () => {
  it('asks at a first finish in TB Gym’s own space, for a trainee off Max who chose weekdays, with nothing next', () => {
    expect(calendarAsked(summary(), 'trainee', answers(), true)).toBe(true);
  });

  it('never asks at a second finish, or where the finish says nothing of a first', () => {
    expect(calendarAsked(summary({ firstWorkout: false }), 'trainee', answers(), true)).toBe(false);
    expect(calendarAsked(summary({ firstWorkout: null }), 'trainee', answers(), true)).toBe(false);
    const missing = summary();
    delete missing.firstWorkout;
    expect(calendarAsked(missing, 'trainee', answers(), true)).toBe(false);
    expect(calendarAsked(null, 'trainee', answers(), true)).toBe(false);
  });

  it('never asks a trainee Max coaches, a coach’s client, or anyone outside TB Gym’s own space', () => {
    expect(calendarAsked(summary(), 'max', answers(), true)).toBe(false);
    expect(calendarAsked(summary(), 'client', answers(), false)).toBe(false);
    expect(calendarAsked(summary(), 'unknown', answers(), true)).toBe(false);
    expect(calendarAsked(summary(), 'trainee', answers(), false)).toBe(false);
  });

  it('never asks without chosen weekdays: none, a count alone or “Not sure yet”', () => {
    expect(calendarAsked(summary(), 'trainee', null, true)).toBe(false);
    expect(
      calendarAsked(summary(), 'trainee', answers({ days: [], daysPerWeek: null }), true),
    ).toBe(false);
    expect(calendarAsked(summary(), 'trainee', answers({ days: [], daysPerWeek: 3 }), true)).toBe(
      false,
    );
    expect(
      calendarAsked(
        summary(),
        'trainee',
        answers({ days: [], daysPerWeek: null, daysPerWeekNotSure: true }),
        true,
      ),
    ).toBe(false);
  });

  it('asks when the next session falls on a chosen day, never when it falls on another', () => {
    const on = (date: string) =>
      calendarAsked(
        summary({ next: { date, name: 'Full Body Starter', letter: 'B' } }),
        'trainee',
        answers(),
        true,
      );
    expect(on('2026-12-19')).toBe(true);
    expect(on('2026-12-24')).toBe(true);
    expect(on('2026-12-18')).toBe(false);
    expect(on('2026-12-21')).toBe(false);
  });
});

describe('firstCalendarDay (L410, as CX29a counts it)', () => {
  it('is the first chosen weekday after the house’s today', () => {
    expect(firstCalendarDay(['Tuesday', 'Thursday', 'Saturday'], THURSDAY)).toBe('2026-12-19');
  });

  it('passes over today when today is chosen', () => {
    expect(firstCalendarDay(['Thursday'], THURSDAY)).toBe('2026-12-24');
    expect(firstCalendarDay(['Thursday', 'Monday'], THURSDAY)).toBe('2026-12-21');
  });

  it('is tomorrow with every day chosen, across a month’s end and a year’s', () => {
    const all = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ] as const;
    expect(firstCalendarDay(all, THURSDAY)).toBe('2026-12-18');
    expect(firstCalendarDay(all, '2026-12-31')).toBe('2027-01-01');
  });

  it('refuses no weekday at all', () => {
    expect(() => firstCalendarDay([], THURSDAY)).toThrow();
  });
});

describe('sessionDayWords (L418)', () => {
  it('says “tomorrow’s” for the house’s tomorrow, else the weekday’s whole name', () => {
    expect(sessionDayWords('2026-12-18', THURSDAY, 'en-US')).toBe('tomorrow’s');
    expect(sessionDayWords('2026-12-19', THURSDAY, 'en-US')).toBe('Saturday’s');
    expect(sessionDayWords('2026-12-24', THURSDAY, 'en-US')).toBe('Thursday’s');
  });
});

describe('defaultSessionTime (L415)', () => {
  it('is when the workout started, to the nearest half hour in the house’s zone', () => {
    // Beirut is UTC+2 in December: a start at 18:12 there gives 18:00, at 18:16 gives 18:30.
    expect(defaultSessionTime('2026-12-17T16:42:00Z', 1800, 'Asia/Beirut')).toBe('18:00');
    expect(defaultSessionTime('2026-12-17T16:46:00Z', 1800, 'Asia/Beirut')).toBe('18:30');
    expect(defaultSessionTime('2026-12-17T16:45:00Z', 1800, 'Asia/Beirut')).toBe('18:30');
    // Summer time: UTC+3.
    expect(defaultSessionTime('2026-07-02T04:05:00Z', 600, 'Asia/Beirut')).toBe('07:00');
    expect(defaultSessionTime('2026-12-17T03:05:00Z', 600, 'Asia/Dubai')).toBe('07:00');
  });

  it('turns past midnight to 00:00 and never runs backwards on a negative time', () => {
    expect(defaultSessionTime('2026-12-17T22:20:00Z', 1800, 'Asia/Beirut')).toBe('00:00');
    expect(defaultSessionTime('2026-12-17T22:14:00Z', 1800, 'Asia/Beirut')).toBe('23:30');
    expect(defaultSessionTime('2026-12-17T16:12:00Z', -60, 'Asia/Beirut')).toBe('18:00');
  });
});

describe('googleCalendarLink (L416)', () => {
  it('writes CX29a’s Beirut reference case whole: the title, the hour, the zone and the weekly days, Monday first', () => {
    expect(
      googleCalendarLink(['Saturday', 'Thursday', 'Tuesday'], '18:30', '2026-12-19', 'Asia/Beirut'),
    ).toBe(
      'https://calendar.google.com/calendar/render?action=TEMPLATE' +
        '&text=Training%20%C2%B7%20TB%20Gym' +
        '&dates=20261219T183000%2F20261219T193000' +
        '&ctz=Asia%2FBeirut' +
        '&recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3DTU%2CTH%2CSA',
    );
  });

  it('writes Sunday last and ends a late hour on the next day', () => {
    const link = new URL(
      googleCalendarLink(['Sunday', 'Monday'], '23:30', '2026-12-20', 'Asia/Dubai'),
    );
    expect(link.searchParams.get('text')).toBe(CALENDAR_TITLE);
    expect(link.searchParams.get('dates')).toBe('20261220T233000/20261221T003000');
    expect(link.searchParams.get('ctz')).toBe('Asia/Dubai');
    expect(link.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,SU');
  });
});

describe('calendarFileAddress', () => {
  it('carries the time and the space, never the days', () => {
    expect(calendarFileAddress('18:30', 'tenant-1')).toBe(
      '/api/client-profile/me/training-calendar?at=18:30&tenantId=tenant-1',
    );
  });
});

describe('isAndroid', () => {
  it('knows an Android phone from an iPhone and a computer', () => {
    expect(
      isAndroid(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
    expect(
      isAndroid(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false);
    expect(
      isAndroid(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
  });
});
