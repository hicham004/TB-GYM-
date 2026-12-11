import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import type {
  CoachWorkoutKind,
  HouseSessionExerciseView,
  HouseSessionView,
  PreviousExercisePerformanceView,
  SessionGuideExerciseView,
  WorkoutExecutionStatus,
} from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { programDay } from './house-programs.models';
import { startRefusalWords } from './own-workout.models';
import {
  couldLiftWords,
  guideSetsCount,
  guideWeightWords,
  restWords,
} from './session-guide.models';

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
  /** The listing the session's program is read through; a try's way back leads to its page (CX20b8, L236). */
  readonly listingId: string | null;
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

/**
 * A move's sets as its guide writes them: "2 × 8–10" ("3 sets" with no reps), then "+ 1 warm-up set", then
 * "rest 1:30" and a typed weight where every working set gives the same (the words are `session-guide.models`').
 */
export function setsLine(guide: SessionGuideExerciseView, locale: string): string {
  const parts: string[] = [];
  const count = guideSetsCount(guide);
  if (count !== null) parts.push(count);
  const rest = nullableNumber(guide.restSeconds);
  if (rest !== null) parts.push(restWords(rest));
  const weight = nullableNumber(guide.weight);
  if (weight !== null) parts.push(guideWeightWords(weight, guide.weightUnit ?? null, locale));
  return parts.join(' · ');
}

/** Last time, as the player's exercise line says it: "Last time · 26 Nov", then "60 kg × 8". */
export function lastTimeOf(
  previous: PreviousExercisePerformanceView | null | undefined,
  locale: string,
): HouseSessionLastTime | null {
  if (!previous) return null;
  const load = nullableNumber(previous.bestLoad);
  const reps = nullableNumber(previous.repetitions);
  const weight = load === null ? '—' : guideWeightWords(load, previous.unit, locale);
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

/**
 * "Pick weights you could lift about 12 times.": the lede's second sentence, when every move in use gives one number
 * (a program's page says it under each day, CX20b7); null otherwise, when each move says its own.
 */
export function sharedCouldLiftLine(exercises: readonly HouseSessionExerciseView[]): string | null {
  const shared = sharedCouldLift(exercises);
  return shared === null
    ? null
    : $localize`Pick weights you could lift about ${shared}:times: times.`;
}

/**
 * One move as the page before a session reads it, and a program's page (CX20b7) too, so a move reads the same on both:
 * its own "could lift" line only where the session's moves do not share one number (`shared`).
 */
export function toMove(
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
  return triedAlreadyLine(facts.name, facts.programName);
}

/**
 * "You tried Day A of Strength Base 1 already. The whole program comes with Pro.": a try held with no workout of it in
 * the record, said the same on the page before the session and on the program's page (CX20b8).
 */
export function triedAlreadyLine(session: string, program: string): string {
  return $localize`You tried ${session}:session: of ${program}:program: already. The whole program comes with ${houseTierName('ProPlus')}:tier:.`;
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
    listingId: view.listingId ?? null,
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

/** Where the page before a session was opened from: the shelf, a program's page or its try's other doors, or Today. */
export type SessionOpenedFrom = 'programs' | 'program' | 'today';

/** The way back at the page's top: to a try's program, to the shelf, or to Today. */
export type SessionWayBack =
  | { readonly kind: 'program'; readonly listingId: string; readonly name: string }
  | { readonly kind: 'programs' }
  | { readonly kind: 'today' };

/**
 * The page's way back (CX20b8): a try's leads to its program's page, named with the program, from the read's own
 * `listingId` whatever opened it (the lead's call L236), so a reload keeps it; a starter's session keeps the way it
 * came, the shelf or Today. Null while a session opened from a try's door is still read, so the way back never
 * changes under the reader's eyes; once read, a try with no listing, or one that could not be read, goes to the shelf.
 */
export function sessionWayBack(
  session: Pick<HouseSession, 'kind' | 'listingId' | 'programName'> | null,
  from: SessionOpenedFrom,
  reading: boolean,
): SessionWayBack | null {
  if (session?.kind === 'Try' && session.listingId) {
    return { kind: 'program', listingId: session.listingId, name: session.programName };
  }
  if (from === 'program') return reading ? null : { kind: 'programs' };
  return { kind: from };
}
