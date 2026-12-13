import type {
  ClientPersonalRecordView,
  TrainingLoadUnit,
  WorkoutStartingLineView,
} from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';
import { recordFigures } from './record-marks';

/**
 * A workout's starting lines in words (TRN-019; the trainee fix plan's CX04, moved out of the finish's moment by
 * CX42b): each line the workout started, an exercise in one unit or with no weight, with its sets and its strongest
 * set, the number to beat next time. The finish, the logbook and a past workout's page say a line here, so they say
 * it alike, and none of them pulls the player's motion code. Said, never marked: no mark, no estimate.
 */

/** One line a workout started, as the server names it (`WorkoutStartingLineView`). */
export interface StartingLine {
  readonly exerciseId: string;
  readonly exercise: string;
  /** Null when no set of the line carried a weight. */
  readonly unit: TrainingLoadUnit | null;
  readonly setCount: number;
  /** The strongest set's reps and load; the load null with no weight. */
  readonly repetitions: number;
  readonly load: number | null;
}

/** One line as a list shows it: "Back squat  3 sets · best 60 kg × 8". */
export interface StartingLineRow {
  readonly key: string;
  readonly exercise: string;
  readonly figures: string;
}

/** The server's lines, in its order; a read from before starting lines were sent has none. */
export function mapStartingLines(
  lines: readonly WorkoutStartingLineView[] | null | undefined,
): StartingLine[] {
  return (lines ?? []).map((line) => ({
    exerciseId: line.exerciseId,
    exercise: line.exerciseName,
    unit: line.unit ?? null,
    setCount: Number(line.setCount),
    repetitions: Number(line.repetitions),
    load:
      line.load === null || line.load === undefined || line.load === '' ? null : Number(line.load),
  }));
}

/** Each line with its figures, keyed by its exercise and unit (an exercise in kg and in lb is two lines). */
export function startingLineRows(
  lines: readonly StartingLine[],
  locale: string,
): StartingLineRow[] {
  return lines.map((line) => ({
    key: `${line.exerciseId}:${line.unit ?? 'none'}`,
    exercise: line.exercise,
    figures: startingLineFigures(line, locale),
  }));
}

/** "3 sets · best 60 kg × 8", "1 set · 60 kg × 8"; with no weight "2 sets · best 12 reps", "1 set · 12 reps". */
export function startingLineFigures(line: StartingLine, locale: string): string {
  const best = bestSet(line.repetitions, line.load, line.unit, locale);
  return line.setCount === 1
    ? $localize`1 set · ${best}:best:`
    : $localize`${line.setCount}:sets: sets · best ${best}:best:`;
}

/** A line's strongest set: "60 kg × 8" in the unit lifted, or with no weight "12 reps", "1 rep". */
export function bestSet(
  repetitions: number,
  load: number | string | null,
  unit: TrainingLoadUnit | null,
  locale: string,
): string {
  if (load === null || load === '') {
    return repetitions === 1
      ? $localize`1 rep`
      : $localize`${recordFigures('MostReps', repetitions, null, null, locale)}:reps: reps`;
  }
  return recordFigures('StrongestSet', repetitions, load, unit, locale);
}

/** One line of Progress's "Your starting line": "Back squat", "best 60 kg × 8 · Wed 2 Dec". */
export interface RecordsStartingLine {
  readonly key: string;
  /** The exercise, whose lift's page the name opens in TB Gym's own space (CX37b). */
  readonly exerciseId: string;
  readonly exercise: string;
  /** "best 60 kg × 8", "best 12 reps". */
  readonly figures: string;
  readonly day: string;
  readonly isoDate: string;
}

/**
 * The records list while one workout lies behind it (`startingLineOnly`, CX42a; Progress in TB Gym's own space, CX42c):
 * each exercise in each unit once, with its PR's set as the number to beat, said and never marked, so no mark, no
 * estimate and no heaviest weight. A line with no weight is its most reps.
 */
export function recordsStartingLines(
  items: readonly ClientPersonalRecordView[],
  today: string,
  locale: string,
): RecordsStartingLine[] {
  return items
    .filter((item) => item.kind !== 'HeaviestWeight')
    .map((item) => {
      const unit = item.kind === 'MostReps' ? null : (item.unit ?? null);
      const load = item.kind === 'MostReps' ? null : item.load;
      return {
        key: `${item.exerciseId}:${unit ?? 'none'}`,
        exerciseId: item.exerciseId,
        exercise: item.exerciseName,
        figures: $localize`best ${bestSet(Number(item.repetitions), load, unit, locale)}:best:`,
        day: houseDay(item.date, locale, today),
        isoDate: item.date,
      };
    });
}
