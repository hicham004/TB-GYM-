import { describe, expect, it } from 'vitest';
import { trainingReadAccessLabel, workoutNoteTime } from './training-read.models';

const REASONS = [
  'RelationshipBlocked',
  'Expired',
  'NotStarted',
  'NoEntitlement',
  'Paused',
  'Cancelled',
  'PaymentRequired',
  'PlatformBlocked',
  'MembershipInactive',
  'Unknown',
];

describe('why Training is closed, in the words of who reads it (trainee fix plan T3b)', () => {
  it('keeps a coach’s client’s coaching words', () => {
    expect(trainingReadAccessLabel('RelationshipBlocked', 'client')).toBe(
      'Your coach has paused your access.',
    );
    expect(trainingReadAccessLabel('Expired', 'client')).toBe(
      'Your coaching plan has ended. Contact your coach.',
    );
    expect(trainingReadAccessLabel('PaymentRequired', 'client')).toBe(
      'Contact your coach to activate your coaching plan.',
    );
    expect(trainingReadAccessLabel('Unknown', 'client')).toBe(
      'Training is not available. Contact your coach.',
    );
  });

  it('tells a trainee of TB Gym’s own space in TB Gym’s words, and a trainee Max coaches the same', () => {
    for (const voice of ['trainee', 'max'] as const) {
      expect(trainingReadAccessLabel('RelationshipBlocked', voice)).toBe(
        'TB Gym has paused your access.',
      );
      expect(trainingReadAccessLabel('Expired', voice)).toBe(
        'Training is closed for now. Check back soon.',
      );
      expect(trainingReadAccessLabel('PaymentRequired', voice)).toBe(
        'Training opens once TB Gym has your payment.',
      );
      expect(trainingReadAccessLabel('MembershipInactive', voice)).toBe(
        'You no longer train with TB Gym, so training is closed.',
      );
      expect(trainingReadAccessLabel('PlatformBlocked', voice)).toBe(
        'Your account is blocked. Contact support.',
      );
      expect(trainingReadAccessLabel('Unknown', voice)).toBe('Training isn’t available right now.');
      for (const reason of REASONS) {
        const words = trainingReadAccessLabel(reason, voice);
        expect(words).not.toMatch(/coach/i);
        expect(words, reason).toBe(trainingReadAccessLabel(reason, 'trainee'));
      }
    }
  });

  it('says what is true for anyone while who reads is unknown, naming neither a coach nor TB Gym', () => {
    expect(trainingReadAccessLabel('RelationshipBlocked', 'unknown')).toBe(
      'Your access is paused.',
    );
    expect(trainingReadAccessLabel('Expired', 'unknown')).toBe('Your plan has ended.');
    expect(trainingReadAccessLabel('Unknown', 'unknown')).toBe(
      'Training isn’t available right now.',
    );
    for (const reason of REASONS) {
      const words = trainingReadAccessLabel(reason, 'unknown');
      expect(words, reason).not.toMatch(/coach/i);
      expect(words, reason).not.toContain('TB Gym');
    }
  });
});

describe('when a note was left (E15)', () => {
  const at = '2026-09-28T18:00:00Z';

  it('follows the app’s locale rather than a fixed one', () => {
    const british = workoutNoteTime(at, 'en-GB', 'UTC');
    const american = workoutNoteTime(at, 'en-US', 'UTC');
    expect(british).toMatch(/^28 Sep/);
    expect(british).toContain('18:00');
    expect(american).toMatch(/^Sep 28/);
    expect(american).not.toBe(british);
  });

  it('reads the day and time on the workspace’s calendar, and on UTC when none is given', () => {
    expect(workoutNoteTime(at, 'en-GB', 'Asia/Beirut')).toContain('21:00');
    expect(workoutNoteTime(at, 'en-GB')).toBe(workoutNoteTime(at, 'en-GB', 'UTC'));
  });
});
