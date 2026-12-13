import { formatNumber } from '@angular/common';
import type { ExerciseHistoryItem, SetLogging, TrainingLoadUnit } from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';
import { setFigures, timeFigures } from '../training/past-workout.models';
import { amount, unitWord, weight } from '../training/standing-words';

/**
 * A lift's page in words (the trainee fix plan's CX37b, on CX37a's read, STR-028): its workouts as rows and its line,
 * worked from the sets the server sent as they are. Kilograms and pounds are never converted, a time is never an
 * estimate, and nothing here decides what counts: the server sent the sets that do. Pure, and loaded with the lazy page.
 */

/** A lift's id from the address: anything else is no lift, and is answered without a request. */
export function liftIdFrom(value: string | null | undefined): string | null {
  return value && /^[\w-]{1,64}$/.test(value) ? value : null;
}

/** One set of the lift, as the page reads it. */
export interface LiftSet {
  readonly workoutId: string;
  /** The day its workout was done. */
  readonly date: string;
  readonly reps: number | null;
  readonly load: number | null;
  readonly unit: TrainingLoadUnit | null;
  /** A hold's or cardio's time (TRN-055); null on a set of reps. */
  readonly seconds: number | null;
  readonly loggedAs: SetLogging;
  /** `SetStrength` v1, sent only where D10 lets it show (Pro, Max, a client the house invited); never on Free. */
  readonly estimate: number | null;
}

const numberOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

export function mapLiftSet(item: ExerciseHistoryItem): LiftSet {
  const seconds = numberOrNull(item.durationSeconds);
  return {
    workoutId: item.workoutExecutionId,
    date: item.date,
    reps: numberOrNull(item.repetitions),
    load: numberOrNull(item.load),
    unit: item.loadUnit ?? null,
    seconds,
    loggedAs: item.loggedAs ?? (seconds === null ? 'Reps' : 'Seconds'),
    estimate: numberOrNull(item.estimatedOneRepMax),
  };
}

/** One row of the list: a workout that holds the lift, its day, and its sets in the player's words (L381). */
export interface LiftWorkout {
  readonly id: string;
  readonly isoDate: string;
  /** "Thu 3 Dec", with the year for another year, as the records list writes a day. */
  readonly day: string;
  /** "60 kg × 5", "8 reps", "45 s · 10 kg", "25 min": each set as the player writes it. */
  readonly sets: readonly string[];
}

/**
 * One row a workout, newest first, as the server orders the sets (the workouts newest first, a workout's sets in their
 * places). A workout a page cut in two joins its row when the next page comes.
 */
export function liftWorkouts(
  sets: readonly LiftSet[],
  today: string,
  locale: string,
): LiftWorkout[] {
  const rows = new Map<string, { id: string; isoDate: string; sets: string[] }>();
  for (const set of sets) {
    let row = rows.get(set.workoutId);
    if (!row) {
      row = { id: set.workoutId, isoDate: set.date, sets: [] };
      rows.set(set.workoutId, row);
    }
    row.sets.push(setFigures(set.reps, set.load, set.unit, locale, set.seconds));
  }
  return [...rows.values()].map((row) => ({
    ...row,
    day: houseDay(row.isoDate, locale, today),
  }));
}

/** What the line measures (L380). */
export type LiftMeasure = 'estimate' | 'heaviest' | 'reps' | 'hold' | 'minutes';

/** The line over a lift's workouts: one value a workout, oldest first, with what it measures and its spoken summary. */
export interface LiftLine {
  readonly measure: LiftMeasure;
  /** Above the line: "Estimated max", "Heaviest weight", "Most reps", "Longest hold" or "Minutes". */
  readonly label: string;
  /** Oldest first, one a workout; at least two. */
  readonly values: readonly number[];
  /** Under the line: "Your last 5 workouts · Thu 26 Nov to Thu 10 Dec". */
  readonly span: string;
  /** "Heaviest weight in your last 5 workouts, from 60 kg to 65 kg." */
  readonly summary: string;
}

/** A set that carries a weight: a load above 0 in a unit, not a time (a weighted hold is a hold). */
const weighted = (set: LiftSet): set is LiftSet & { load: number; unit: TrainingLoadUnit } =>
  set.seconds === null && set.load !== null && set.load > 0 && set.unit !== null;

/**
 * The line the page draws (L380): one value a workout, oldest first. A lift lifted with a weight draws, in the unit of
 * its newest weighted set, the highest estimate where the server sent estimates, else the heaviest weight; a lift of
 * reps alone its most reps; a hold its longest hold; cardio its minutes added up, as the newest set is logged. Sets in
 * the other unit or of another kind stay in the list and draw nothing; a workout with nothing to draw is left out.
 * Null below two workouts holding a value.
 */
export function liftLine(sets: readonly LiftSet[], today: string, locale: string): LiftLine | null {
  const newest = sets[0];
  if (!newest) return null;
  let measure: LiftMeasure;
  let unit: TrainingLoadUnit | null = null;
  let valueOf: (set: LiftSet) => number | null;
  let joined: (values: readonly number[]) => number = (values) => Math.max(...values);
  if (newest.seconds !== null) {
    const logging = newest.loggedAs;
    measure = logging === 'Minutes' ? 'minutes' : 'hold';
    valueOf = (set) =>
      set.seconds !== null && (set.loggedAs === 'Minutes') === (logging === 'Minutes')
        ? set.seconds
        : null;
    if (measure === 'minutes') joined = (values) => values.reduce((sum, value) => sum + value, 0);
  } else {
    unit = sets.find(weighted)?.unit ?? null;
    if (unit !== null) {
      const inUnit = (set: LiftSet) => weighted(set) && set.unit === unit;
      const estimates = sets.some((set) => inUnit(set) && set.estimate !== null);
      measure = estimates ? 'estimate' : 'heaviest';
      valueOf = (set) => (!inUnit(set) ? null : estimates ? set.estimate : set.load);
    } else {
      measure = 'reps';
      valueOf = (set) => (set.seconds === null ? set.reps : null);
    }
  }

  // The workouts newest first, as the sets came; reversed below.
  const byWorkout = new Map<string, { date: string; values: number[] }>();
  for (const set of sets) {
    const value = valueOf(set);
    if (value === null || !Number.isFinite(value)) continue;
    const workout = byWorkout.get(set.workoutId) ?? { date: set.date, values: [] };
    workout.values.push(value);
    byWorkout.set(set.workoutId, workout);
  }
  const points = [...byWorkout.values()]
    .reverse()
    .map((workout) => ({ date: workout.date, value: joined(workout.values) }));
  if (points.length < 2) return null;

  const first = points[0];
  const last = points.at(-1)!;
  const label = measureLabel(measure);
  const words = (value: number) => measureWords(measure, value, unit, locale);
  const count = points.length;
  return {
    measure,
    label,
    values: points.map((point) => point.value),
    span: $localize`Your last ${count}:count: workouts · ${houseDay(first.date, locale, today)}:first: to ${houseDay(last.date, locale, today)}:last:`,
    summary: $localize`${label}:measure: in your last ${count}:count: workouts, from ${words(first.value)}:first: to ${words(last.value)}:last:.`,
  };
}

/** The words above the line. */
export function measureLabel(measure: LiftMeasure): string {
  switch (measure) {
    case 'estimate':
      return $localize`:A lift's line, what it measures:Estimated max`;
    case 'heaviest':
      return $localize`:A lift's line, what it measures:Heaviest weight`;
    case 'reps':
      return $localize`:A lift's line, what it measures:Most reps`;
    case 'hold':
      return $localize`:A lift's line, what it measures:Longest hold`;
    case 'minutes':
      return $localize`:A lift's line, what it measures:Minutes`;
  }
}

/**
 * One value of the line in words: an estimate in whole units as Progress writes it ("78 kg"), a weight to the gram
 * ("62.5 kg"), reps ("12 reps"), a time as a set says it ("45 s", "25 min").
 */
export function measureWords(
  measure: LiftMeasure,
  value: number,
  unit: TrainingLoadUnit | null,
  locale: string,
): string {
  switch (measure) {
    case 'estimate':
      return `${formatNumber(value, locale, '1.0-0')} ${unitWord(unit)}`;
    case 'heaviest':
      return weight(value, unit, locale);
    case 'reps':
      return value === 1 ? $localize`1 rep` : $localize`${amount(value, locale)}:reps: reps`;
    default:
      return timeFigures(value, locale);
  }
}
