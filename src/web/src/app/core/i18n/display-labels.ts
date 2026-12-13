import { ClientOnboardingStatus, InvitationStatus } from '../api/api.models';
import type {
  ExerciseClassification,
  ExerciseEquipment,
  ExerciseLogging,
  FeatureAccessReason,
  MediaAssetStatus,
  MediaKind,
  MediaSource,
  MessageDeletionKind,
  MesocycleStatus,
  MovementPattern,
  MuscleGroup,
  StrengthMaxKind,
  TrainingLoadStrategy,
  TrainingSetType,
  WorkoutExecutionStatus,
} from '../api/generated';

export function onboardingStatusLabel(status: ClientOnboardingStatus): string {
  switch (status) {
    case 'NotStarted':
      return $localize`Not started`;
    case 'InProgress':
      return $localize`In progress`;
    case 'Completed':
      return $localize`Completed`;
  }
}

export function invitationStatusLabel(status: InvitationStatus): string {
  switch (status) {
    case 'Pending':
      return $localize`Pending`;
    case 'Accepted':
      return $localize`Accepted`;
    case 'Revoked':
      return $localize`Revoked`;
    case 'Expired':
      return $localize`Expired`;
  }
}

export function exerciseEquipmentLabel(value: ExerciseEquipment): string {
  const labels: Record<ExerciseEquipment, string> = {
    None: $localize`None`,
    Barbell: $localize`Barbell`,
    Dumbbell: $localize`Dumbbell`,
    Kettlebell: $localize`Kettlebell`,
    Machine: $localize`Machine`,
    Cable: $localize`Cable`,
    Band: $localize`Band`,
    Bodyweight: $localize`Bodyweight`,
    SpecialtyBar: $localize`Specialty bar`,
    Other: $localize`Other`,
  };
  return labels[value];
}

export function movementPatternLabel(value: MovementPattern): string {
  const labels: Record<MovementPattern, string> = {
    Squat: $localize`Squat`,
    Hinge: $localize`Hinge`,
    HorizontalPush: $localize`Horizontal push`,
    VerticalPush: $localize`Vertical push`,
    HorizontalPull: $localize`Horizontal pull`,
    VerticalPull: $localize`Vertical pull`,
    Carry: $localize`Carry`,
    Rotation: $localize`Rotation`,
    Locomotion: $localize`Locomotion`,
    Isolation: $localize`Isolation`,
    Mobility: $localize`Mobility`,
    Other: $localize`Other`,
  };
  return labels[value];
}

export function muscleGroupLabel(value: MuscleGroup): string {
  const labels: Record<MuscleGroup, string> = {
    Chest: $localize`Chest`,
    Back: $localize`Back`,
    Shoulders: $localize`Shoulders`,
    Biceps: $localize`Biceps`,
    Triceps: $localize`Triceps`,
    Forearms: $localize`Forearms`,
    Quadriceps: $localize`Quadriceps`,
    Hamstrings: $localize`Hamstrings`,
    Glutes: $localize`Glutes`,
    Calves: $localize`Calves`,
    Abdominals: $localize`Abdominals`,
    Adductors: $localize`Adductors`,
    Abductors: $localize`Abductors`,
    FullBody: $localize`Full body`,
    Other: $localize`Other`,
  };
  return labels[value];
}

export function exerciseClassificationLabel(value: ExerciseClassification): string {
  const labels: Record<ExerciseClassification, string> = {
    Strength: $localize`Strength`,
    Power: $localize`Power`,
    Conditioning: $localize`Conditioning`,
    Mobility: $localize`Mobility and flexibility`,
    Balance: $localize`Balance and coordination`,
    WarmUp: $localize`Warm-up and activation`,
    Other: $localize`Other`,
  };
  return labels[value];
}

/**
 * How an exercise is logged (TRN-054, the trainee fix plan's CX36b2), in the order both selects offer it: reps and a
 * weight first, as every exercise is logged unless told otherwise.
 */
export const EXERCISE_LOGGINGS: readonly ExerciseLogging[] = ['Reps', 'Seconds', 'Minutes'];

/** A way of logging as the trainee's sheet and the house's staff editor offer it (CX36b2, L369, L371). */
export function exerciseLoggingLabel(value: ExerciseLogging): string {
  const labels: Record<ExerciseLogging, string> = {
    Reps: $localize`Reps and weight`,
    Seconds: $localize`Seconds (a hold)`,
    Minutes: $localize`Minutes (cardio)`,
  };
  return labels[value];
}

/** What a type means, said under the Type select (critique B9). */
export function exerciseClassificationMeaning(value: ExerciseClassification): string {
  const meanings: Record<ExerciseClassification, string> = {
    Strength: $localize`A lift loaded for reps; feeds maxes and the RPE chart.`,
    Power: $localize`Force produced fast: jumps, throws and Olympic lifts.`,
    Conditioning: $localize`Work for the heart and lungs: intervals, circuits, rowing, running.`,
    Mobility: $localize`Range of motion: stretches, joint drills and positions held.`,
    Balance: $localize`Staying steady and moving well: single-leg work, balance and agility drills.`,
    WarmUp: $localize`Short drills that get the body ready to train.`,
    Other: $localize`Anything else. Give it a name of your own if you like, such as Rehab.`,
  };
  return meanings[value];
}

export function trainingSetTypeLabel(value: TrainingSetType): string {
  const labels: Record<TrainingSetType, string> = {
    WarmUp: $localize`Warm-up`,
    Normal: $localize`Working`,
    Top: $localize`Top`,
    BackOff: $localize`Back-off`,
    Drop: $localize`Drop`,
    Failure: $localize`Failure`,
  };
  return labels[value];
}

export function trainingLoadStrategyLabel(value: TrainingLoadStrategy): string {
  const labels: Record<TrainingLoadStrategy, string> = {
    None: $localize`No prescribed load`,
    Direct: $localize`Direct load`,
    PercentageWorkingMax: $localize`% of training max`,
    RpeBasedEpley: $localize`RPE · Epley curve`,
    RpeChart: $localize`RPE · RTS chart`,
    LastTimeStep: $localize`Last time + step`,
  };
  return labels[value];
}

export function strengthMaxKindLabel(value: StrengthMaxKind): string {
  const labels: Record<StrengthMaxKind, string> = {
    TestedOneRepMax: $localize`Tested 1RM`,
    EstimatedOneRepMax: $localize`Estimated 1RM`,
    CoachWorkingMax: $localize`Training max`,
  };
  return labels[value];
}

export function mesocycleStatusLabel(value: MesocycleStatus): string {
  const labels: Record<MesocycleStatus, string> = {
    Planned: $localize`Planned`,
    Active: $localize`Active`,
    Completed: $localize`Completed`,
    Cancelled: $localize`Cancelled`,
  };
  return labels[value];
}

export function workoutStatusLabel(value: WorkoutExecutionStatus): string {
  return value === 'Completed' ? $localize`Completed` : $localize`In progress`;
}

export function mediaKindLabel(value: MediaKind): string {
  return value === 'Image' ? $localize`Image` : $localize`Video`;
}

export function mediaSourceLabel(value: MediaSource): string {
  return value === 'Upload' ? $localize`Protected upload` : $localize`External embed`;
}

export function mediaStatusLabel(value: MediaAssetStatus): string {
  const labels: Record<MediaAssetStatus, string> = {
    PendingScan: $localize`Pending scan`,
    Ready: $localize`Ready`,
    Rejected: $localize`Rejected`,
    // Removed but still recoverable during retention, versus deleted for good.
    Tombstoned: $localize`Removed`,
    Purged: $localize`Deleted permanently`,
  };
  return labels[value];
}

export function trainingAccessReasonLabel(reason: string): string {
  const labels: Record<string, string> = {
    Granted: $localize`Training available`,
    MembershipInactive: $localize`No longer a client`,
    RelationshipBlocked: $localize`Access blocked by coach`,
    NoEntitlement: $localize`Training is not in the plan`,
    PaymentRequired: $localize`Payment required`,
    NotStarted: $localize`Plan not started yet`,
    Expired: $localize`Plan ended`,
    Paused: $localize`Plan paused`,
    Cancelled: $localize`Plan cancelled`,
    PlatformBlocked: $localize`Account access blocked`,
  };
  return labels[reason] ?? $localize`Training unavailable`;
}

/**
 * Why a client's figures for one feature are not shown to their coach, in a few words for a
 * summary cell. The feature's own screen gives the full explanation.
 */
export function featureUnavailableLabel(reason: FeatureAccessReason): string {
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`Not available`,
    MembershipInactive: $localize`No longer a client`,
    RelationshipBlocked: $localize`Blocked`,
    NoEntitlement: $localize`Not in their plan`,
    PaymentRequired: $localize`Plan awaiting payment`,
    NotStarted: $localize`Plan not started`,
    Expired: $localize`Plan ended`,
    Paused: $localize`Plan paused`,
    Cancelled: $localize`Plan cancelled`,
    PlatformBlocked: $localize`Account blocked`,
  };
  return labels[reason];
}

/** The same decision as the coach reads it, about one named client. */
export function clientCheckInDenialMessage(reason: FeatureAccessReason): string {
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`This client's check-ins are not available.`,
    MembershipInactive: $localize`This client is no longer with you, so their check-ins cannot be read.`,
    RelationshipBlocked: $localize`You have blocked this client, so their check-ins cannot be read until you unblock them.`,
    NoEntitlement: $localize`Check-ins are not part of this client's current plan, so theirs cannot be read.`,
    PaymentRequired: $localize`This client's plan is waiting for payment, so their check-ins cannot be read.`,
    NotStarted: $localize`This client's plan has not started yet, so their check-ins cannot be read.`,
    Expired: $localize`This client's plan has ended, so their check-ins can no longer be read.`,
    Paused: $localize`This client's plan is paused, so their check-ins cannot be read.`,
    Cancelled: $localize`This client's plan was cancelled, so their check-ins can no longer be read.`,
    PlatformBlocked: $localize`This client's account access is blocked, so their check-ins cannot be read.`,
  };
  return labels[reason];
}

/** The same decision as the coach reads it, about one client conversation. */
export function clientMessagingDenialMessage(reason: FeatureAccessReason): string {
  const labels: Record<FeatureAccessReason, string> = {
    Granted: $localize`This conversation is not available.`,
    MembershipInactive: $localize`This client is no longer with you, so this conversation is closed.`,
    RelationshipBlocked: $localize`You have blocked this client, so this conversation is closed until you unblock them.`,
    NoEntitlement: $localize`Messaging is not part of this client's current plan, so this conversation is closed.`,
    PaymentRequired: $localize`This client's plan is waiting for payment, so this conversation is closed.`,
    NotStarted: $localize`This client's plan has not started yet, so this conversation is not open yet.`,
    Expired: $localize`This client's plan has ended, so this conversation is closed. Nothing has been deleted.`,
    Paused: $localize`This client's plan is paused, so this conversation is closed.`,
    Cancelled: $localize`This client's plan was cancelled, so this conversation is closed. Nothing has been deleted.`,
    PlatformBlocked: $localize`This client's account access is blocked, so this conversation is closed.`,
  };
  return labels[reason];
}

/** How a removed message is described, without naming who removed it to the other participant. */
export function messageRemovalLabel(kind: MessageDeletionKind | null): string {
  switch (kind) {
    case 'SenderRemoved':
      return $localize`Message removed by its sender`;
    case 'CoachModerated':
      return $localize`Message removed by the coach`;
    default:
      return $localize`Message removed`;
  }
}
