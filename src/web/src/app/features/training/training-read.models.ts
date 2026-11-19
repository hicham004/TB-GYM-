import { formatNumber } from '@angular/common';
import type {
  ClientSetView,
  ClientTrainingUpcomingView,
  ClientWorkoutView,
  CoachWorkoutDetailResult,
  LiftStandingView,
} from '../../core/api/generated';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import { lastTimeStepWords } from './step-words';

export interface DatedWorkout {
  date: string;
  timeZoneId?: string;
  workout: ClientWorkoutView;
  hasMoreNotes: boolean;
}

export interface UpcomingTraining {
  isAllowed: boolean;
  accessReason: string;
  localDate: string;
  timeZoneId?: string;
  hasAssignedProgram: boolean;
  hasVisibleSessions: boolean;
  searchThrough: string;
  nextSession: { sessionId: string; date: string; name: string } | null;
  unfinishedWorkouts: DatedWorkout[];
  nextSkip: number | null;
  todayCoverage: TodayCoverage | null;
}

/** Which block covers the workspace's today (null when training is not allowed). */
export interface TodayCoverage {
  activeBlock: {
    id: string;
    name: string;
    weekNumber: number;
    weekCount: number;
    isCurrentWeekPublished: boolean;
  } | null;
  nextBlockStartDate: string | null;
}

export interface CoachWorkoutDetail {
  isAllowed: boolean;
  accessReason: string;
  detail: DatedWorkout | null;
  nextNotesSkip: number | null;
  /** Where each lift done in the workout stands for its coming session (STR-019); none on a closed read. */
  liftStandings: readonly LiftStandingView[] | null;
}

export function mapUpcomingTraining(value: ClientTrainingUpcomingView): UpcomingTraining {
  return {
    ...value,
    nextSession: value.nextSession ? { ...value.nextSession } : null,
    unfinishedWorkouts: value.unfinishedWorkouts.map((item) => ({ ...item })),
    nextSkip: value.nextSkip == null ? null : Number(value.nextSkip),
    todayCoverage: value.todayCoverage
      ? {
          activeBlock: value.todayCoverage.activeBlock
            ? {
                ...value.todayCoverage.activeBlock,
                weekNumber: Number(value.todayCoverage.activeBlock.weekNumber),
                weekCount: Number(value.todayCoverage.activeBlock.weekCount),
              }
            : null,
          nextBlockStartDate: value.todayCoverage.nextBlockStartDate,
        }
      : null,
  };
}

export function mapCoachWorkoutDetail(value: CoachWorkoutDetailResult): CoachWorkoutDetail {
  return {
    ...value,
    detail: value.detail ? { ...value.detail } : null,
    nextNotesSkip: value.nextNotesSkip == null ? null : Number(value.nextNotesSkip),
    liftStandings: value.liftStandings ?? null,
  };
}

/**
 * Why Training is closed, in the words of who reads it (trainee fix plan T3b, appendix A): a coach's client
 * reads the coaching words; a trainee of TB Gym's own space, Max included, reads TB Gym's, which
 * `ownTrainingClosedWords` shares; and while who reads is unknown, words naming neither a coach nor TB Gym.
 */
export function trainingReadAccessLabel(reason: string, voice: ClientVoice): string {
  if (voice === 'trainee' || voice === 'max') return closedWithoutACoach(reason, true);
  if (voice === 'unknown') return closedWithoutACoach(reason, false);
  switch (reason) {
    case 'RelationshipBlocked':
      return $localize`Your coach has paused your access.`;
    case 'Expired':
      return $localize`Your coaching plan has ended. Contact your coach.`;
    case 'NotStarted':
      return $localize`Your coaching plan has not started yet.`;
    case 'NoEntitlement':
      return $localize`Training is not included in your coaching plan.`;
    case 'Paused':
      return $localize`Your coaching plan is paused.`;
    case 'Cancelled':
      return $localize`Your coaching plan has been cancelled.`;
    case 'PaymentRequired':
      return $localize`Contact your coach to activate your coaching plan.`;
    case 'PlatformBlocked':
      return $localize`Your account is blocked. Contact support.`;
    case 'MembershipInactive':
      return $localize`Your coaching has ended, so training is closed.`;
    default:
      return $localize`Training is not available. Contact your coach.`;
  }
}

/** The closed reasons without a coach: as TB Gym says them to its trainee, or true for anyone. */
function closedWithoutACoach(reason: string, house: boolean): string {
  switch (reason) {
    case 'RelationshipBlocked':
      return house ? $localize`TB Gym has paused your access.` : $localize`Your access is paused.`;
    case 'Expired':
      return house
        ? $localize`Training is closed for now. Check back soon.`
        : $localize`Your plan has ended.`;
    case 'NotStarted':
      return $localize`Your plan hasn’t started yet.`;
    case 'NoEntitlement':
      return $localize`Training isn’t part of your plan.`;
    case 'Paused':
      return $localize`Your plan is paused.`;
    case 'Cancelled':
      return $localize`Your plan was cancelled.`;
    case 'PaymentRequired':
      return house
        ? $localize`Training opens once TB Gym has your payment.`
        : $localize`Your plan is waiting for payment.`;
    case 'PlatformBlocked':
      return $localize`Your account is blocked. Contact support.`;
    case 'MembershipInactive':
      return house
        ? $localize`You no longer train with TB Gym, so training is closed.`
        : $localize`Your place here has ended, so training is closed.`;
    default:
      return $localize`Training isn’t available right now.`;
  }
}

/** When a note was left, on the workspace's calendar and in the app's locale (E15). */
export function workoutNoteTime(value: string, locale: string, timeZone = 'UTC'): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

/**
 * Why a coach cannot read a client's workout, in a coach's words. The client's own sentence
 * ("Your coaching plan has ended") would read as if it were addressed to the coach.
 */
export function coachWorkoutAccessLabel(reason: string): string {
  switch (reason) {
    case 'RelationshipBlocked':
      return $localize`Their access is paused, so this workout is closed.`;
    case 'Expired':
      return $localize`Their plan has ended, so this workout is closed.`;
    case 'NotStarted':
      return $localize`Their plan has not started yet.`;
    case 'NoEntitlement':
      return $localize`Training is not included in their plan.`;
    case 'Paused':
      return $localize`Their plan is paused, so this workout is closed.`;
    case 'Cancelled':
      return $localize`Their plan was cancelled, so this workout is closed.`;
    case 'PaymentRequired':
      return $localize`Their plan is not active yet, so this workout is closed.`;
    case 'PlatformBlocked':
      return $localize`Their account is blocked, so this workout is closed.`;
    case 'MembershipInactive':
      return $localize`Their coaching has ended, so this workout is closed.`;
    default:
      return $localize`Training is not available for this client.`;
  }
}

type Quantity = null | number | string;

function numberText(value: Quantity, locale: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? formatNumber(number, locale, '1.0-2') : null;
}

/** "6" when one number is asked for, "6–8" for a range, and nothing when no reps are set. */
function repsText(minimum: Quantity, maximum: Quantity, locale: string): string | null {
  const low = numberText(minimum, locale);
  const high = numberText(maximum, locale);
  if (low === null && high === null) return null;
  if (low === null) return $localize`up to ${high}:reps: reps`;
  if (high === null || Number(minimum) === Number(maximum)) return $localize`${low}:reps: reps`;
  return $localize`${low}:low:–${high}:high: reps`;
}

const unitText = (unit: null | string) => (unit === 'Pound' ? 'lb' : 'kg');

function loadText(load: Quantity, unit: null | string, locale: string): string | null {
  const value = numberText(load, locale);
  return value === null ? null : `${value} ${unitText(unit)}`;
}

/** A last time + step set's step in the set's unit, "last time + 2 kg" (TRN-032); null on any other. */
function stepText(set: ClientSetView, locale: string): string | null {
  if (set.loadStrategy !== 'LastTimeStep') return null;
  const step = numberText(set.loadStep, locale);
  return step === null ? null : lastTimeStepWords(step, unitText(set.prescribedLoadUnit));
}

/** RPE is the canonical effort scale; RIR is said only when no RPE was set. */
function effortText(rpe: Quantity, rir: Quantity, locale: string): string | null {
  const effort = numberText(rpe, locale);
  if (effort !== null) return `RPE ${effort}`;
  const reserve = numberText(rir, locale);
  return reserve === null ? null : `RIR ${reserve}`;
}

function joined(parts: (string | null)[]): string {
  return parts.filter((part): part is string => part !== null).join(' · ');
}

/**
 * What the coach asked for in a set, such as "6–8 reps · 60 kg · RPE 8"; a last time + step set adds
 * its step after its starting weight, "6–8 reps · 7 kg · last time + 2 kg · RPE 8". Only the coach's
 * logged workout says it: the client's player never shows the step (decision 21).
 */
export function setTargetText(set: ClientSetView, locale: string): string {
  const text = joined([
    repsText(set.prescribedRepetitionsMinimum, set.prescribedRepetitionsMaximum, locale),
    loadText(set.prescribedLoad, set.prescribedLoadUnit, locale),
    stepText(set, locale),
    effortText(set.prescribedTargetRpe, set.prescribedTargetRir, locale),
  ]);
  return text === '' ? $localize`Open` : text;
}

/**
 * What a set asked for, as the client's player says it (the trainee fix plan's T9c): reps, the coach's weight
 * unless the lift was swapped (TRN-029), and the effort; never the step of a last time + step set (decision
 * 21). Null when nothing was asked, as on a program the coach keeps back once finished (TRN-031).
 */
export function setClientTargetText(
  set: ClientSetView,
  swapped: boolean,
  locale: string,
): string | null {
  const text = joined([
    repsText(set.prescribedRepetitionsMinimum, set.prescribedRepetitionsMaximum, locale),
    swapped ? null : loadText(set.prescribedLoad, set.prescribedLoadUnit, locale),
    effortText(set.prescribedTargetRpe, set.prescribedTargetRir, locale),
  ]);
  return text === '' ? null : text;
}

/** What the client logged in a set, or a dash when nothing was entered (the status says Not logged). */
export function setActualText(set: ClientSetView, locale: string): string {
  const text = joined([
    repsText(set.actualRepetitions, set.actualRepetitions, locale),
    loadText(set.actualLoad, set.actualLoadUnit, locale),
    effortText(set.actualRpe, set.actualRir, locale),
  ]);
  return text === '' ? '—' : text;
}
