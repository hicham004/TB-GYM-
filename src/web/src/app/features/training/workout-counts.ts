/**
 * A workout's counts in words (the trainee fix plan's CX14d): "4 moves", "1 move", "8 sets", "1 set". One helper, so the
 * finish's line and its starting line's heading, and the logbook's lines after them (CX42b), count alike.
 */

/** "4 moves", "1 move". */
export function movesWords(count: number): string {
  return count === 1 ? $localize`1 move` : $localize`${count}:count: moves`;
}

/** "8 sets", "1 set". */
export function setsWords(count: number): string {
  return count === 1 ? $localize`1 set` : $localize`${count}:count: sets`;
}

/** What a list of lines counts: each exercise once, whatever its units, and every set of every line. */
export interface WorkoutCounts {
  readonly moves: number;
  readonly sets: number;
}

/**
 * The moves a list of lines names and their sets: a starting line is an exercise in one unit (TRN-019), so an
 * exercise logged in kg and in lb is two lines and one move.
 */
export function countLines(
  lines: readonly { readonly exerciseId: string; readonly setCount: number | string }[],
): WorkoutCounts {
  return {
    moves: new Set(lines.map((line) => line.exerciseId)).size,
    sets: lines.reduce((total, line) => total + Number(line.setCount), 0),
  };
}

/** "Your starting line: 4 moves, 8 sets." (the coachless plan's 4.1). */
export function startingLineHeading(counts: WorkoutCounts): string {
  return $localize`Your starting line: ${movesWords(counts.moves)}:moves:, ${setsWords(counts.sets)}:sets:.`;
}
