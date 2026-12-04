import { formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import type {
  CoachWorkoutKind,
  HouseSessionExerciseView,
  HouseSessionView,
  PreviousExercisePerformanceView,
  SessionGuideExerciseView,
  TrainingLoadUnit,
  WorkoutExecutionStatus,
} from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { programDay, repsText } from './house-programs.models';
import { startRefusalWords } from './own-workout.models';
import { unitLabel } from './training-program.models';

/**
 * A session of TB Gym's program read before it starts (TRN-038, trainee fix plan CX11b1, on CX11a3's read; the
 * coachless review's L29): its moves in order, each with the sets, reps, rest and weight its guide gives
 * (`SessionGuide`), last time, its demo and how it is done, and the one thing its foot offers. Pure functions of
 * the server's answer: every number comes from the guide, nothing is worked out here, and `today` is the house's.
 */

export interface HouseSessionLastTime {
  /** "Last time · 26 Nov", as the player's exercise line says it. */
  readonly day: string;
  /** "60 kg × 8", "— × 10". */
  readonly line: string;
}

export interface HouseSessionMove {
  readonly key: string;
  readonly name: string;
  /** Still in TB Gym's exercise library: a start leaves a move that is not out. */
  readonly inUse: boolean;
  /** "2 × 8–10", "3 sets", with "+ 1 warm-up set" and "rest 1:30" and a typed weight where the guide gives them. */
  readonly sets: string;
  /** "Pick a weight you could lift about 12 times.", where the lede does not say it. */
  readonly couldLift: string | null;
  readonly note: string | null;
  readonly lastTime: HouseSessionLastTime | null;
  readonly mediaAssetIds: readonly string[];
  readonly instructions: string | null;
}

/** What the foot of the page offers: one filled action at most. */
export type HouseSessionFootKind =
  | 'start'
  | 'carry-on'
  | 'done'
  | 'tried'
  | 'follow-first'
  /** Refused for another reason: its words, with "Carry on" for the workout already open. */
  | 'refused';

export interface HouseSessionFoot {
  readonly kind: HouseSessionFootKind;
  /** The sentence above the action: "Done on Thu 26 Nov.", "Start {program} from its card first.". */
  readonly line: string | null;
  /** The workout "Carry on" or "Open workout" leads to; null where none is known. */
  readonly workoutId: string | null;
  /** "Carry on" to the player, on the workout already open. */
  readonly carryOn: boolean;
}

const foot = (
  kind: HouseSessionFootKind,
  line: string | null = null,
  workoutId: string | null = null,
  carryOn = false,
): HouseSessionFoot => ({ kind, line, workoutId, carryOn });

export interface HouseSession {
  readonly sessionId: string;
  readonly kind: CoachWorkoutKind;
  /** "Full Body Starter · Week 1", or "… · Week 1 · Free to try once" on a try. */
  readonly kicker: string;
  readonly name: string;
  readonly programName: string;
  /** "3 moves. Pick weights you could lift about 12 times." */
  readonly lede: string;
  readonly note: string | null;
  readonly moves: readonly HouseSessionMove[];
  readonly foot: HouseSessionFoot;
}

const nullableNumber = (value: null | number | string | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** "rest 1:30", "rest 0:45". */
export function restWords(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const clock = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return $localize`rest ${clock}:clock:`;
}

/** A weight in its unit: "20 kg", "22.5 lb". */
function weightWords(weight: number, unit: TrainingLoadUnit | null, locale: string): string {
  const amount = formatNumber(weight, locale, '1.0-2');
  return unit ? `${amount} ${unitLabel(unit)}` : amount;
}

/**
 * A move's sets as its guide writes them: "2 × 8–10" ("3 sets" with no reps), then "+ 1 warm-up set", then
 * "rest 1:30" and a typed weight where every working set gives the same.
 */
export function setsLine(guide: SessionGuideExerciseView, locale: string): string {
  const working = Number(guide.workingSetCount);
  const warmUps = Number(guide.warmUpSetCount);
  const reps = repsText(
    nullableNumber(guide.repetitionsLow),
    nullableNumber(guide.repetitionsHigh),
  );
  const parts: string[] = [];
  if (working > 0) {
    let line =
      reps !== null
        ? `${working} × ${reps}`
        : working === 1
          ? $localize`1 set`
          : $localize`${working}:sets: sets`;
    if (warmUps > 0) {
      line +=
        warmUps === 1
          ? $localize` + 1 warm-up set`
          : $localize` + ${warmUps}:warmUps: warm-up sets`;
    }
    parts.push(line);
  } else if (warmUps > 0) {
    parts.push(
      warmUps === 1 ? $localize`1 warm-up set` : $localize`${warmUps}:warmUps: warm-up sets`,
    );
  }
  const rest = nullableNumber(guide.restSeconds);
  if (rest !== null) parts.push(restWords(rest));
  const weight = nullableNumber(guide.weight);
  if (weight !== null) parts.push(weightWords(weight, guide.weightUnit ?? null, locale));
  return parts.join(' · ');
}

/** "Pick a weight you could lift about 12 times." */
export function couldLiftWords(times: number): string {
  return $localize`Pick a weight you could lift about ${times}:times: times.`;
}

/** Last time, as the player's exercise line says it: "Last time · 26 Nov", then "60 kg × 8". */
export function lastTimeOf(
  previous: PreviousExercisePerformanceView | null | undefined,
  locale: string,
): HouseSessionLastTime | null {
  if (!previous) return null;
  const load = nullableNumber(previous.bestLoad);
  const reps = nullableNumber(previous.repetitions);
  const weight = load === null ? '—' : weightWords(load, previous.unit, locale);
  return {
    day: $localize`Last time · ${formatDate(`${previous.date}T12:00:00`, 'd MMM', locale)}:day:`,
    line: `${weight} × ${reps ?? '—'}`,
  };
}

/** The one "could lift" number every move in use gives, or null when they differ or one gives none. */
export function sharedCouldLift(exercises: readonly HouseSessionExerciseView[]): number | null {
  const used = exercises.filter((exercise) => exercise.inUse);
  if (used.length === 0) return null;
  const numbers = used.map((exercise) => nullableNumber(exercise.guide.couldLiftAbout));
  const first = numbers[0];
  return first !== null && numbers.every((value) => value === first) ? first : null;
}

/** "3 moves." ("1 move."), then "Pick weights you could lift about 12 times." when every move gives one number. */
export function sessionLede(exercises: readonly HouseSessionExerciseView[]): string {
  const count = exercises.filter((exercise) => exercise.inUse).length;
  const moves = count === 1 ? $localize`1 move.` : $localize`${count}:count: moves.`;
  const shared = sharedCouldLift(exercises);
  return shared === null
    ? moves
    : $localize`${moves}:moves: Pick weights you could lift about ${shared}:times: times.`;
}

function toMove(
  exercise: HouseSessionExerciseView,
  index: number,
  shared: number | null,
  locale: string,
): HouseSessionMove {
  const couldLift = nullableNumber(exercise.guide.couldLiftAbout);
  return {
    key: `${index}:${exercise.exerciseId}`,
    name: exercise.name,
    inUse: exercise.inUse,
    sets: setsLine(exercise.guide, locale),
    couldLift: couldLift !== null && shared === null ? couldLiftWords(couldLift) : null,
    note: exercise.guide.note?.trim() || null,
    lastTime: lastTimeOf(exercise.previousPerformance, locale),
    mediaAssetIds: exercise.mediaAssetIds,
    instructions: exercise.instructions?.trim() || null,
  };
}

interface FootFacts {
  readonly kind: CoachWorkoutKind;
  readonly name: string;
  readonly programName: string;
  readonly workout: {
    readonly workoutExecutionId: string;
    readonly status: WorkoutExecutionStatus;
    readonly startedOn: string;
  } | null;
  readonly tried: boolean;
  readonly canStart: boolean;
  readonly refusal: string | null;
}

/**
 * The foot (CX11b1): "Start {session}" when a start would go through; "Carry on" while its workout runs; "Done on
 * {day}." with "Open workout" once done; on a try used, "You tried it on {day}." with "Open workout" while it is in
 * the record; the unfollowed starter, "Start {program} from its card first."; any other refusal in its own words.
 */
export function sessionFoot(
  facts: FootFacts,
  today: string | null,
  locale: string,
): HouseSessionFoot {
  const workout = facts.workout;
  if (workout?.status === 'InProgress') {
    return foot('carry-on', null, workout.workoutExecutionId, true);
  }
  // The house's day decides whether the year is said; with none known, a day reads without its year.
  const day = (date: string) => programDay(date, today ?? date, locale);
  if (facts.kind === 'Try' && facts.tried) {
    return workout?.status === 'Completed'
      ? foot(
          'tried',
          $localize`You tried it on ${day(workout.startedOn)}:day:.`,
          workout.workoutExecutionId,
        )
      : foot('tried', triedLine(facts));
  }
  if (workout?.status === 'Completed') {
    return foot(
      'done',
      $localize`Done on ${day(workout.startedOn)}:day:.`,
      workout.workoutExecutionId,
    );
  }
  if (facts.canStart) return foot('start');
  return refusedFoot(facts.refusal, facts);
}

/** A try already held, with no workout of it in the record: the server's words. */
function triedLine(facts: FootFacts): string {
  return $localize`You tried ${facts.name}:session: of ${facts.programName}:program: already. The whole program comes with ${houseTierName('ProPlus')}:tier:.`;
}

function refusedFoot(code: string | null, facts: FootFacts): HouseSessionFoot {
  switch (code) {
    case 'starter_not_followed':
      return foot(
        'follow-first',
        $localize`Start ${facts.programName}:program: from its card first.`,
      );
    case 'starter_session_done':
      return foot('refused', $localize`You did ${facts.name}:session: already.`);
    case 'try_day_used':
      return foot('tried', triedLine(facts));
    case 'house_session_empty':
      return foot(
        'refused',
        $localize`None of ${facts.name}:session:’s moves is in TB Gym’s exercise library now, so there is nothing to start.`,
      );
    default:
      return foot('refused', refusalLine(code), null, code === 'own_workout_in_progress');
  }
}

/** The start's own checks (TRN-033) in the player's words, from the code alone. */
function refusalLine(code: string | null): string {
  return startRefusalWords(
    new HttpErrorResponse({ status: 409, error: { code: code ?? 'unknown' } }),
  );
}

export function toHouseSession(
  view: HouseSessionView,
  today: string | null,
  locale: string,
): HouseSession {
  const kind = view.kind ?? 'Starter';
  const programName = view.programName ?? '';
  const name = view.name ?? '';
  const week = nullableNumber(view.weekNumber) ?? 1;
  const shared = sharedCouldLift(view.exercises);
  return {
    sessionId: view.sessionId ?? '',
    kind,
    kicker:
      kind === 'Try'
        ? $localize`${programName}:program: · Week ${week}:week: · Free to try once`
        : $localize`${programName}:program: · Week ${week}:week:`,
    name,
    programName,
    lede: sessionLede(view.exercises),
    note: view.note?.trim() || null,
    moves: view.exercises.map((exercise, index) => toMove(exercise, index, shared, locale)),
    foot: sessionFoot(
      {
        kind,
        name,
        programName,
        workout: view.workout
          ? {
              workoutExecutionId: view.workout.workoutExecutionId,
              status: view.workout.status,
              startedOn: view.workout.startedOn,
            }
          : null,
        tried: view.tried,
        canStart: view.canStart,
        refusal: view.refusal,
      },
      today,
      locale,
    ),
  };
}
