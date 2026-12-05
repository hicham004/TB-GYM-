import type { TrainingLoadUnit, WorkoutStartingLineView } from '../../core/api/generated';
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
  const reps = line.repetitions;
  const best =
    line.load === null
      ? reps === 1
        ? $localize`1 rep`
        : $localize`${recordFigures('MostReps', reps, null, null, locale)}:reps: reps`
      : recordFigures('StrongestSet', reps, line.load, line.unit, locale);
  return line.setCount === 1
    ? $localize`1 set · ${best}:best:`
    : $localize`${line.setCount}:sets: sets · best ${best}:best:`;
}
