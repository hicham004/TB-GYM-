import { describe, expect, it } from 'vitest';
import { startedOnEarlierDay } from './workout-clock';

describe('startedOnEarlierDay (trainee fix plan CX47c2, the lead’s call L332)', () => {
  it('reads the start’s day on the house’s clock: 23:59 in Beirut is the day before, 00:00 is today', () => {
    // Beirut is UTC+2 in December.
    expect(startedOnEarlierDay('2026-12-09T21:59:00Z', '2026-12-10', 'Asia/Beirut')).toBe(true);
    expect(startedOnEarlierDay('2026-12-09T22:00:00Z', '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('2026-12-10T08:30:00Z', '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('2026-12-07T09:00:00Z', '2026-12-10', 'Asia/Beirut')).toBe(true);
  });

  it('lets the device’s clock decide with no zone, or with a zone this browser does not know', () => {
    const lastMinute = new Date(2026, 11, 9, 23, 59).toISOString();
    const firstMinute = new Date(2026, 11, 10, 0, 0).toISOString();
    expect(startedOnEarlierDay(lastMinute, '2026-12-10', null)).toBe(true);
    expect(startedOnEarlierDay(firstMinute, '2026-12-10', undefined)).toBe(false);
    expect(startedOnEarlierDay(lastMinute, '2026-12-10', 'Not/AZone')).toBe(true);
  });

  it('answers false with no start, an unreadable one, or no today', () => {
    expect(startedOnEarlierDay(null, '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay(undefined, '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('', '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('not a time', '2026-12-10', 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('2026-12-07T09:00:00Z', null, 'Asia/Beirut')).toBe(false);
    expect(startedOnEarlierDay('2026-12-07T09:00:00Z', undefined, 'Asia/Beirut')).toBe(false);
  });
});
