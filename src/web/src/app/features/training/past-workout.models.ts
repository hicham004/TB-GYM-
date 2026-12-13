import type {
  ClientSetView,
  ClientWorkoutDetailResult,
  OwnWorkoutSetView,
  SetLogging,
  TrainingLoadUnit,
  WorkoutNoteView,
} from '../../core/api/generated';
import type { RecordKind } from './record-marks';
import { mapStartingLines, type StartingLine } from './starting-lines.models';
import { amount, weight } from './standing-words';
import { setClientTargetText } from './training-read.models';

/**
 * A past workout's page (the trainee fix plan's T9c, on T9a's read): any workout of the client's, a program's
 * or their own, drawn as it was done. A workout of one's own finished may be removed and its logged sets
 * corrected (T9b, D5); a program's workout only reads. Nothing here decides what may be done: the read's
 * `actions` say it, and the server refuses whatever they do not allow.
 */

/** One set as the page lists it: "1 · 80 kg × 5", its marks, and the numbers a correction starts from. */
export interface PastSet {
  /** The set's row: what a correction names. */
  readonly id: string | null;
  /** Its number in the exercise, from 1. */
  readonly number: number;
  readonly logged: boolean;
  /** "80 kg × 5 · RPE 8", "12 reps", "80 kg", "45 s · 10 kg", "25 min" or "Done"; null while it is not logged. */
  readonly line: string | null;
  /** What a program's set asked for; null on one's own workout or a program kept back (TRN-031). */
  readonly target: string | null;
  readonly note: string | null;
  /** The record this set made, as the server marks it (T12b): a PR, a heaviest weight, most reps, or none. */
  readonly record: RecordKind | null;
  /** Corrected after the workout was finished (T9b): the old numbers stay on the server. */
  readonly isCorrected: boolean;
  readonly reps: number | null;
  readonly load: number | null;
  readonly unit: TrainingLoadUnit | null;
  /** The effort logged, sent back with a correction so it stays (T9b replaces all four values). */
  readonly rpe: number | null;
  /** A hold's or cardio's time in seconds (TRN-055, CX36b1); null on a set of reps. */
  readonly durationSeconds: number | null;
  /** How its exercise is logged (TRN-055): what a correction asks for. A program's sets are always reps. */
  readonly loggedAs: SetLogging;
}

export interface PastExercise {
  readonly id: string;
  readonly name: string;
  readonly sets: readonly PastSet[];
}

export interface PastNote {
  readonly id: string;
  readonly fromCoach: boolean;
  readonly text: string;
}

export interface PastWorkoutActions {
  readonly canRemove: boolean;
  readonly canCorrect: boolean;
}

export interface PastWorkoutView {
  readonly id: string;
  readonly own: boolean;
  /** Still running: the page says so and opens the player. */
  readonly running: boolean;
  readonly name: string;
  /** A program's name, for the kicker; null on one's own workout, but a coach's workout's (CX11b2). */
  readonly programName: string | null;
  /** The day it was done (T8's `startedOn`). */
  readonly doneOn: string | null;
  /** A program's session day, when it differs from the day it was done (T8, T9a). */
  readonly plannedFor: string | null;
  /** Whole minutes from start to finish; null under one minute and while it runs, as history says it. */
  readonly minutes: number | null;
  /** The version a remove or a correction sends. */
  readonly version: number;
  /** The player's key for a running one: its own id, or its program session's. */
  readonly sessionId: string;
  readonly exercises: readonly PastExercise[];
  /**
   * The lines the workout started, as its finish named them (TRN-019, CX04); empty when it started none, while it
   * runs, and from a read from before they were sent.
   */
  readonly startingLines: readonly StartingLine[];
  readonly notes: readonly PastNote[];
  readonly actions: PastWorkoutActions;
}

export type PastWorkoutRead =
  | { readonly allowed: false; readonly reason: string }
  | { readonly allowed: true; readonly workout: PastWorkoutView };

const numberOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** A workout's id from the address: anything else is no workout, and is answered without a request. */
export function pastWorkoutIdFrom(value: string | null): string | null {
  return value && /^[\w-]{1,64}$/.test(value) ? value : null;
}

/**
 * One way of writing a set (the lead's call L366, CX36b1), wherever the player or this page writes one: "80 kg × 5",
 * "12 reps", "80 kg", a time ("45 s", "1 min 30 s", "25 min", "1 h 10 min"), a weighted hold ("45 s · 10 kg"), or
 * "Done" for a set ticked with nothing typed; no effort.
 */
export function setFigures(
  reps: number | null,
  load: number | null,
  unit: TrainingLoadUnit | null,
  locale: string,
  durationSeconds: number | null = null,
): string {
  const lifted = load === null ? null : weight(load, unit, locale);
  if (durationSeconds !== null) {
    const time = timeFigures(durationSeconds, locale);
    return lifted === null ? time : `${time} · ${lifted}`;
  }
  const count = reps === null ? null : amount(reps, locale);
  if (lifted !== null && count !== null) return `${lifted} × ${count}`;
  if (count !== null) return reps === 1 ? $localize`1 rep` : $localize`${count}:reps: reps`;
  return lifted ?? $localize`Done`;
}

/**
 * A time as a set says it (CX36b1): under a minute "45 s"; under an hour "1 min 30 s", or "25 min" on the minute; from
 * an hour "1 h 10 min", or "1 h" on the hour. Each number in the locale's digits.
 */
export function timeFigures(seconds: number, locale: string): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  if (hours > 0) {
    return minutes > 0
      ? $localize`:a set's time|An hour and minutes:${amount(hours, locale)}:hours: h ${amount(minutes, locale)}:minutes: min`
      : $localize`:a set's time|Whole hours:${amount(hours, locale)}:hours: h`;
  }
  if (minutes > 0) {
    return rest > 0
      ? $localize`:a set's time|Minutes and seconds:${amount(minutes, locale)}:minutes: min ${amount(rest, locale)}:seconds: s`
      : $localize`:a set's time|Whole minutes:${amount(minutes, locale)}:minutes: min`;
  }
  return $localize`:a set's time|Seconds:${amount(rest, locale)}:seconds: s`;
}

function effort(rpe: number | null, rir: number | null, locale: string): string | null {
  if (rpe !== null) return `RPE ${amount(rpe, locale)}`;
  return rir === null ? null : `RIR ${amount(rir, locale)}`;
}

function loggedLine(
  reps: number | null,
  load: number | null,
  unit: TrainingLoadUnit | null,
  rpe: number | null,
  rir: number | null,
  locale: string,
  durationSeconds: number | null,
): string {
  const effortWords = effort(rpe, rir, locale);
  const figures = setFigures(reps, load, unit, locale, durationSeconds);
  return effortWords ? `${figures} · ${effortWords}` : figures;
}

function pastSet(
  set: ClientSetView | OwnWorkoutSetView,
  index: number,
  records: ReadonlyMap<string, RecordKind>,
  target: string | null,
  locale: string,
  loggedAs: SetLogging = 'Reps',
): PastSet {
  const reps = numberOrNull(set.actualRepetitions);
  const load = numberOrNull(set.actualLoad);
  const unit = set.actualLoadUnit ?? null;
  const rpe = numberOrNull(set.actualRpe);
  const rir = numberOrNull(set.actualRir);
  const durationSeconds = numberOrNull(set.actualDurationSeconds);
  const id = set.performanceId ?? null;
  return {
    id,
    number: index + 1,
    logged: set.isCompleted,
    line: set.isCompleted ? loggedLine(reps, load, unit, rpe, rir, locale, durationSeconds) : null,
    target,
    note: set.clientNote?.trim() || null,
    record: (id === null ? undefined : records.get(id)) ?? null,
    isCorrected: 'isCorrected' in set && set.isCorrected === true,
    reps,
    load,
    unit,
    rpe,
    durationSeconds,
    loggedAs,
  };
}

function pastNotes(notes: readonly WorkoutNoteView[]): PastNote[] {
  return notes.map((note) => ({
    id: note.id,
    fromCoach: note.authorRole === 'Coach',
    text: note.text,
  }));
}

/**
 * T9a's read as the page draws it; null when it holds no workout though Training is open, which the page
 * answers as a workout not there.
 */
export function mapPastWorkout(
  result: ClientWorkoutDetailResult,
  locale: string,
): PastWorkoutRead | null {
  if (!result.isAllowed) return { allowed: false, reason: result.accessReason };
  // One mark a set: every set the server marked, of its kind.
  const records = new Map(
    (result.summary?.personalRecords ?? []).map((record) => [record.setPerformanceId, record.kind]),
  );
  const seconds = numberOrNull(result.summary?.durationSeconds);
  const actions: PastWorkoutActions = {
    canRemove: result.actions.canRemove,
    canCorrect: result.actions.canCorrect,
  };
  const doneOn = result.startedOn ?? null;
  const startingLines = mapStartingLines(result.summary?.startingLines);
  const own = result.own;
  if (own) {
    const running = own.status === 'InProgress';
    return {
      allowed: true,
      workout: {
        id: own.workoutExecutionId,
        own: true,
        running,
        name: own.name,
        // A coach's workout names the program its session came from, as a program's does (TRN-038, CX11b2).
        programName: own.source?.programName || null,
        doneOn: doneOn ?? own.date,
        plannedFor: null,
        minutes: !running && seconds !== null && seconds >= 60 ? Math.round(seconds / 60) : null,
        version: Number(own.version),
        sessionId: own.workoutExecutionId,
        exercises: own.exercises.map((exercise) => ({
          id: exercise.performanceId,
          name: exercise.exerciseName,
          sets: exercise.sets.map((set, index) =>
            pastSet(set, index, records, null, locale, exercise.loggedAs ?? 'Reps'),
          ),
        })),
        startingLines,
        notes: pastNotes(own.notes),
        actions,
      },
    };
  }
  const program = result.program;
  if (!program?.workoutExecutionId) return null;
  const running = program.status === 'InProgress';
  const plannedOn = result.plannedOn ?? null;
  return {
    allowed: true,
    workout: {
      id: program.workoutExecutionId,
      own: false,
      running,
      name: program.name,
      programName: result.programName ?? null,
      doneOn,
      plannedFor: plannedOn !== null && plannedOn !== doneOn ? plannedOn : null,
      minutes: !running && seconds !== null && seconds >= 60 ? Math.round(seconds / 60) : null,
      version: Number(program.executionVersion ?? 0),
      sessionId: program.sessionId,
      exercises: program.exercises.map((exercise) => ({
        id: exercise.performanceId ?? exercise.prescriptionId,
        name: exercise.actualExerciseName,
        sets: exercise.sets.map((set, index) =>
          pastSet(
            set,
            index,
            records,
            setClientTargetText(set, exercise.wasSubstituted, locale),
            locale,
          ),
        ),
      })),
      startingLines,
      notes: pastNotes(program.notes),
      actions,
    },
  };
}
