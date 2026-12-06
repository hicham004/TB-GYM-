import type { FeatureAccessReason } from '../api/generated';
import { houseTierLine, houseTierName } from '../i18n/house-tier-names';
import type { ClientVoice } from './client-self.store';

/**
 * What a client reads where Meals, Check-ins or Messages are closed to them (trainee fix plan CX03b), in the words of
 * who reads it, as Training's are since T3b (`trainingReadAccessLabel`): a coach's client reads the coaching words; a
 * trainee of TB Gym's own space, Max included, reads TB Gym as the one acting; while who reads is unknown, every
 * sentence is true for anyone and names no coach. Words only, imported by the lazy client screens alone, so they stay
 * out of the first download and out of the coaches' shared labels.
 */
export type ClosedFeature = 'Nutrition' | 'CheckIns' | 'Messaging';

/**
 * Whether the page says what Max holds in place of a closed sentence: a trainee on Free or Pro, whose plan never held
 * the feature. A Max trainee, a coach's client and an unknown reader keep the sentence; so does a trainee whose plan
 * holding it is paused, unpaid, ended or blocked, since that sentence says what happened.
 */
export function showsMaxCard(voice: ClientVoice, reason: FeatureAccessReason | null): boolean {
  return voice === 'trainee' && reason === 'NoEntitlement';
}

/** The card's heading: "Meal plans come with Max", "Check-ins come with Max", "Messages come with Max". */
export function maxFeatureHeading(feature: ClosedFeature): string {
  const max = houseTierName('Max');
  switch (feature) {
    case 'Nutrition':
      return $localize`:closed page heading|A trainee's Meals, where their plan holds no meal plan:Meal plans come with ${max}:tier:`;
    case 'CheckIns':
      return $localize`:closed page heading|A trainee's Check-ins, where their plan holds none:Check-ins come with ${max}:tier:`;
    case 'Messaging':
      return $localize`:closed page heading|A trainee's Messages, where their plan holds none:Messages come with ${max}:tier:`;
  }
}

/** Under each card: what Max holds, and that Free and Pro train on their own. */
export function maxFeatureLine(): string {
  return $localize`:closed page line|Under a card where a trainee's plan lacks a feature Max holds:With ${houseTierName('Max')}:max:, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On ${houseTierName('Free')}:free: and ${houseTierName('ProPlus')}:pro: you train on your own.`;
}

/** Progress's last panel for a trainee: "Meal plans come with Max, coached by TB Gym." */
export function mealPlansWithMaxLine(): string {
  return $localize`:progress panel line|A trainee's last Progress panel, where meal plans come from:Meal plans come with ${houseTierName('Max')}:tier:, ${houseTierLine('Max')}:line:.`;
}

/**
 * Food closed to a trainee of TB Gym's own space whose access is paused (the trainee fix plan's CX17b1): TB Gym is the
 * one acting; while who reads is unknown the sentence names no one.
 */
export function foodClosedMessage(voice: ClientVoice): string {
  return voice === 'trainee' || voice === 'max'
    ? $localize`TB Gym has paused your access, so Food is closed.`
    : $localize`Your access is paused, so Food is closed.`;
}

/**
 * Why Meals are closed. "Access is denied" and "there is nothing here" are different facts, so a refused day must
 * never fall through to an empty one.
 */
export function ownNutritionDenialMessage(reason: FeatureAccessReason, voice: ClientVoice): string {
  const house = voice === 'trainee' || voice === 'max';
  if (reason === 'RelationshipBlocked' && voice !== 'client') {
    return house
      ? $localize`TB Gym has paused your access, so meals are closed.`
      : $localize`Your access is paused, so meals are closed.`;
  }
  if (reason === 'MembershipInactive' && voice !== 'client') {
    return house
      ? $localize`You no longer train with TB Gym, so meals are closed.`
      : $localize`Your place here has ended, so meals are closed.`;
  }
  if (reason === 'NoEntitlement' && (voice === 'unknown' || voice === 'trainee')) {
    return $localize`Meals aren’t part of your plan.`;
  }
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`Your meals aren't available right now. Please try again.`,
    MembershipInactive: $localize`Your coaching has ended, so meals are closed.`,
    RelationshipBlocked: $localize`Your coach has paused your access to meals.`,
    NoEntitlement: $localize`Nutrition is not in your plan. Ask your coach.`,
    PaymentRequired: $localize`Your plan is waiting for payment, so meals are closed for now.`,
    NotStarted: $localize`Your plan hasn't started yet. Meals open when it does.`,
    Expired: $localize`Your plan has ended, so its meals are closed.`,
    Paused: $localize`Your plan is paused, so meals are closed for now.`,
    Cancelled: $localize`Your plan was cancelled, so its meals are closed.`,
    PlatformBlocked: $localize`Your account access is blocked, so meals are closed.`,
  };
  return labels[reason];
}

/**
 * Why check-ins are closed. "Access is denied" and "there is nothing here" are different facts, so a refused list
 * must never fall through to an empty one.
 */
export function ownCheckInDenialMessage(reason: FeatureAccessReason, voice: ClientVoice): string {
  const house = voice === 'trainee' || voice === 'max';
  if (reason === 'RelationshipBlocked' && voice !== 'client') {
    return house
      ? $localize`TB Gym has paused your access, so check-ins are closed.`
      : $localize`Your access is paused, so check-ins are closed.`;
  }
  if (reason === 'MembershipInactive' && voice !== 'client') {
    return house
      ? $localize`You no longer train with TB Gym, so check-ins are closed.`
      : $localize`Your place here has ended, so check-ins are closed.`;
  }
  if (reason === 'NoEntitlement' && (voice === 'unknown' || voice === 'trainee')) {
    return $localize`Check-ins aren’t part of your plan.`;
  }
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`Check-ins aren't available right now.`,
    MembershipInactive: $localize`Your coaching has ended, so check-ins are closed.`,
    RelationshipBlocked: $localize`Your coach has paused your access, so check-ins are closed.`,
    NoEntitlement: $localize`Check-ins are not in your plan. Ask your coach.`,
    PaymentRequired: $localize`Your plan is waiting for payment, so check-ins are closed for now.`,
    NotStarted: $localize`Your plan hasn't started yet. Check-ins open when it does.`,
    Expired: $localize`Your plan has ended, so its check-ins are closed, including the ones you sent.`,
    Paused: $localize`Your plan is paused, so check-ins are closed for now.`,
    Cancelled: $localize`Your plan was cancelled, so its check-ins are closed, including the ones you sent.`,
    PlatformBlocked: $localize`Your account access is blocked, so check-ins are closed.`,
  };
  return labels[reason];
}

/**
 * Why a conversation is closed. A denial and an empty thread are different facts, so a refused conversation must
 * never render as one with nothing in it.
 */
export function ownMessagingDenialMessage(reason: FeatureAccessReason, voice: ClientVoice): string {
  const house = voice === 'trainee' || voice === 'max';
  if (reason === 'RelationshipBlocked' && voice !== 'client') {
    return house
      ? $localize`TB Gym has paused your access, so messaging is closed.`
      : $localize`Your access is paused, so messaging is closed.`;
  }
  if (reason === 'MembershipInactive' && voice !== 'client') {
    return house
      ? $localize`You no longer train with TB Gym, so messaging is closed.`
      : $localize`Your place here has ended, so messaging is closed.`;
  }
  if (reason === 'NoEntitlement' && (voice === 'unknown' || voice === 'trainee')) {
    return $localize`Messages aren’t part of your plan.`;
  }
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`Messaging isn't available right now.`,
    MembershipInactive: $localize`Your coaching has ended, so messages are closed.`,
    RelationshipBlocked: $localize`Your coach has paused your access, so messaging is closed.`,
    NoEntitlement: $localize`Messaging is not in your plan. Ask your coach.`,
    PaymentRequired: $localize`Your plan is waiting for payment, so messaging is closed for now.`,
    NotStarted: $localize`Your plan hasn't started yet. Messaging opens when it does.`,
    Expired: $localize`Your plan has ended, so this conversation is closed. Nothing has been deleted.`,
    Paused: $localize`Your plan is paused, so messaging is closed for now.`,
    Cancelled: $localize`Your plan was cancelled, so this conversation is closed. Nothing has been deleted.`,
    PlatformBlocked: $localize`Your account access is blocked, so messaging is closed.`,
  };
  return labels[reason];
}
