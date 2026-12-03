import { describe, expect, it } from 'vitest';
import type { FeatureAccessReason } from '../api/generated';
import type { ClientVoice } from './client-self.store';
import {
  maxFeatureHeading,
  maxFeatureLine,
  mealPlansWithMaxLine,
  ownCheckInDenialMessage,
  ownMessagingDenialMessage,
  ownNutritionDenialMessage,
  showsMaxCard,
} from './closed-words';

const REASONS: readonly FeatureAccessReason[] = [
  'Granted',
  'MembershipInactive',
  'RelationshipBlocked',
  'NoEntitlement',
  'PaymentRequired',
  'NotStarted',
  'Expired',
  'Paused',
  'Cancelled',
  'PlatformBlocked',
];
const VOICES: readonly ClientVoice[] = ['client', 'trainee', 'max', 'unknown'];
const SAYINGS = [
  { name: 'Meals', say: ownNutritionDenialMessage, closed: 'meals are closed', part: 'Meals' },
  {
    name: 'Check-ins',
    say: ownCheckInDenialMessage,
    closed: 'check-ins are closed',
    part: 'Check-ins',
  },
  {
    name: 'Messages',
    say: ownMessagingDenialMessage,
    closed: 'messaging is closed',
    part: 'Messages',
  },
] as const;

/** The closed words follow who reads them (trainee fix plan CX03b), as Training's do since T3b. */
describe('closed words', () => {
  for (const { name, say, closed, part } of SAYINGS) {
    describe(name, () => {
      it('keeps a coach’s client’s words as they were', () => {
        expect(say('RelationshipBlocked', 'client')).toContain('Your coach has paused your access');
        expect(say('MembershipInactive', 'client')).toContain('Your coaching has ended');
        expect(say('NoEntitlement', 'client')).toMatch(/ not in your plan\. Ask your coach\.$/);
      });

      it('says TB Gym paused or let go of a trainee, Max included', () => {
        for (const voice of ['trainee', 'max'] as const) {
          expect(say('RelationshipBlocked', voice)).toBe(
            `TB Gym has paused your access, so ${closed}.`,
          );
          expect(say('MembershipInactive', voice)).toBe(
            `You no longer train with TB Gym, so ${closed}.`,
          );
        }
      });

      it('says what is true for anyone while who reads is not known', () => {
        expect(say('RelationshipBlocked', 'unknown')).toBe(`Your access is paused, so ${closed}.`);
        expect(say('MembershipInactive', 'unknown')).toBe(
          `Your place here has ended, so ${closed}.`,
        );
        expect(say('NoEntitlement', 'unknown')).toBe(`${part} aren’t part of your plan.`);
      });

      it('never sends a trainee to a coach, and keeps Max’s coach', () => {
        expect(say('NoEntitlement', 'trainee')).toBe(`${part} aren’t part of your plan.`);
        expect(say('NoEntitlement', 'max')).toContain('Ask your coach.');
      });

      it('names no coach to anyone but a coach’s client and Max, whatever the reason', () => {
        for (const voice of ['trainee', 'unknown'] as const) {
          for (const reason of REASONS) {
            const words = say(reason, voice);
            expect(words, `${reason} for ${voice}`).not.toMatch(/coach/i);
            expect(words, `${reason} for ${voice}`).not.toBe('');
          }
        }
      });

      it('keeps the other reasons’ words, the same for every reader', () => {
        for (const reason of [
          'PaymentRequired',
          'NotStarted',
          'Expired',
          'Paused',
          'Cancelled',
          'PlatformBlocked',
        ] as const) {
          const words = VOICES.map((voice) => say(reason, voice));
          expect(new Set(words).size, reason).toBe(1);
        }
      });
    });
  }
});

describe('what Max holds', () => {
  it('shows only to a trainee whose plan never held the feature', () => {
    for (const voice of VOICES) {
      for (const reason of REASONS) {
        expect(showsMaxCard(voice, reason), `${voice} ${reason}`).toBe(
          voice === 'trainee' && reason === 'NoEntitlement',
        );
      }
    }
    expect(showsMaxCard('trainee', null)).toBe(false);
  });

  it('names Max, Free and Pro from the one source', () => {
    expect(maxFeatureHeading('Nutrition')).toBe('Meal plans come with Max');
    expect(maxFeatureHeading('CheckIns')).toBe('Check-ins come with Max');
    expect(maxFeatureHeading('Messaging')).toBe('Messages come with Max');
    expect(maxFeatureLine()).toBe(
      'With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and Pro you train on your own.',
    );
    expect(mealPlansWithMaxLine()).toBe('Meal plans come with Max, coached by TB Gym.');
  });
});
