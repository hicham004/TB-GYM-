import { describe, expect, it } from 'vitest';
import type { ClientSetView } from '../../core/api/generated';
import {
  setClientTargetText,
  trainingReadAccessLabel,
  workoutNoteTime,
} from './training-read.models';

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

describe('what a set asked for, as the client reads it (trainee fix plan T9c)', () => {
  const set = (overrides: Partial<ClientSetView> = {}): ClientSetView => ({
    prescriptionId: 'set-1',
    performanceId: 'set-performance-1',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 6,
    prescribedRepetitionsMaximum: 8,
    prescribedLoad: 60,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'LastTimeStep',
    loadStep: 2.5,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 120,
    tempo: null,
    coachNotes: null,
    actualRepetitions: null,
    actualLoad: null,
    actualLoadUnit: null,
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
    ...overrides,
  });

  it('says reps, the weight and the effort, never a last time + step set’s step (decision 21)', () => {
    expect(setClientTargetText(set(), false, 'en-GB')).toBe('6–8 reps · 60 kg · RPE 8');
    expect(
      setClientTargetText(
        set({
          prescribedRepetitionsMinimum: 5,
          prescribedRepetitionsMaximum: 5,
          prescribedTargetRpe: null,
          prescribedTargetRir: 2,
        }),
        false,
        'en-GB',
      ),
    ).toBe('5 reps · 60 kg · RIR 2');
  });

  it('leaves out the coach’s weight on a swapped lift (TRN-029)', () => {
    expect(setClientTargetText(set(), true, 'en-GB')).toBe('6–8 reps · RPE 8');
  });

  it('says nothing where nothing was asked, as on a program kept back (TRN-031)', () => {
    expect(
      setClientTargetText(
        set({
          prescribedRepetitionsMinimum: null,
          prescribedRepetitionsMaximum: null,
          prescribedLoad: null,
          prescribedLoadUnit: null,
          loadStrategy: null,
          loadStep: null,
          prescribedTargetRpe: null,
        }),
        false,
        'en-GB',
      ),
    ).toBeNull();
  });
});
