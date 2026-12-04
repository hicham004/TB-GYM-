import { describe, expect, it } from 'vitest';
import type { ClientWorkoutView } from '../../core/api/generated';
import {
  asksHealthCheck,
  handedOver,
  healthCheckStillAnswers,
  overFortyFiveLine,
  overFortyFiveWords,
} from './health-check.models';

describe('the health self-check’s rules (the trainee fix plan’s CX15)', () => {
  it('asks a trainee, and a reader not known, in TB Gym’s own space alone', () => {
    expect(asksHealthCheck(true, 'trainee')).toBe(true);
    expect(asksHealthCheck(true, 'unknown')).toBe(true);
    expect(asksHealthCheck(true, 'max')).toBe(false);
    expect(asksHealthCheck(true, 'client')).toBe(false);
    expect(asksHealthCheck(false, 'trainee')).toBe(false);
    expect(asksHealthCheck(false, 'unknown')).toBe(false);
  });

  it('keeps a date for a year by the app’s rule', () => {
    expect(healthCheckStillAnswers('2025-11-21', '2026-11-20')).toBe(true);
    expect(healthCheckStillAnswers('2025-11-20', '2026-11-20')).toBe(false);
    expect(healthCheckStillAnswers('2026-11-20', '2026-11-20')).toBe(true);
    expect(healthCheckStillAnswers('2026-11-21', '2026-11-20')).toBe(false);
    expect(healthCheckStillAnswers('2028-02-29', '2029-02-27')).toBe(true);
    expect(healthCheckStillAnswers('2028-02-29', '2029-02-28')).toBe(false);
    expect(healthCheckStillAnswers('2026-02-30', '2026-11-20')).toBe(false);
    expect(healthCheckStillAnswers(null, '2026-11-20')).toBe(false);
    expect(healthCheckStillAnswers('', '2026-11-20')).toBe(false);
  });

  describe('the over-45 line', () => {
    const today = '2026-11-20';

    it('shows from the 45th birthday, not the day before', () => {
      expect(overFortyFiveLine('1981-11-20', 'New to it', today, true)).toBe(true);
      expect(overFortyFiveLine('1981-11-21', 'New to it', today, true)).toBe(false);
      expect(overFortyFiveLine('1950-01-01', 'Under a year', today, true)).toBe(true);
    });

    it('counts a birth on 29 February to the 28th in a common year', () => {
      expect(overFortyFiveLine('1980-02-29', 'New to it', '2025-02-28', true)).toBe(true);
      expect(overFortyFiveLine('1980-02-29', 'New to it', '2025-02-27', true)).toBe(false);
    });

    it('shows for “New to it” and “Under a year” alone', () => {
      expect(overFortyFiveLine('1970-05-01', 'New to it', today, true)).toBe(true);
      expect(overFortyFiveLine('1970-05-01', 'Under a year', today, true)).toBe(true);
      expect(overFortyFiveLine('1970-05-01', '1 to 3 years', today, true)).toBe(false);
      expect(overFortyFiveLine('1970-05-01', 'More than 3 years', today, true)).toBe(false);
      expect(
        overFortyFiveLine('1970-05-01', 'Ran on and off for years. New to it', today, true),
      ).toBe(false);
      expect(overFortyFiveLine('1970-05-01', null, today, true)).toBe(false);
      expect(overFortyFiveLine('1970-05-01', '', today, true)).toBe(false);
    });

    it('needs a birth date and a program worked out from maxes', () => {
      expect(overFortyFiveLine(null, 'New to it', today, true)).toBe(false);
      expect(overFortyFiveLine('not a day', 'New to it', today, true)).toBe(false);
      expect(overFortyFiveLine('1970-05-01', 'New to it', today, false)).toBe(false);
    });

    it('says plan-final’s words', () => {
      expect(overFortyFiveWords()).toBe(
        'You’re over 45 and new to hard training. A check with a doctor or a qualified exercise professional is wise before this program.',
      );
    });
  });

  it('tells a workout TB Gym handed over from one of one’s own', () => {
    const program = { own: undefined } as unknown as ClientWorkoutView;
    const coach = { own: true, source: { sessionId: 's' } } as unknown as ClientWorkoutView;
    const own = { own: true, source: null } as unknown as ClientWorkoutView;
    expect(handedOver(program)).toBe(true);
    expect(handedOver(coach)).toBe(true);
    expect(handedOver(own)).toBe(false);
  });
});
