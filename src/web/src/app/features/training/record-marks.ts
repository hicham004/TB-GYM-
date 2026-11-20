import { formatNumber } from '@angular/common';
import type {
  ClientPersonalRecordView,
  TrainingLoadUnit,
  WorkoutRecordKind,
} from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';
import { amount, unitWord, weight } from './standing-words';

/**
 * Records by strength on screen (trainee fix plan T12b, D10; `StrengthRecords` v2, TRN-019, ADR 0043). The server
 * marks every set that beats everything before it, of one kind each: its PR (the strongest set by an estimate of the
 * most one could lift once), its heaviest weight, or its most reps with no weight. Every screen words the marks, the
 * sets and the estimate here, so a coach and their client read the same marks and the same number. Pure, and loaded
 * only with the screens that show records, never in the first download.
 */
export type RecordKind = WorkoutRecordKind;

/** The order a lift's marks are listed in: its PR, its heaviest weight, its most reps. */
const KIND_ORDER: Readonly<Record<RecordKind, number>> = {
  StrongestSet: 0,
  HeaviestWeight: 1,
  MostReps: 2,
};

/** The mark as it shows: "PR", "Heaviest weight", "Most reps". */
export function recordMark(kind: RecordKind): string {
  switch (kind) {
    case 'HeaviestWeight':
      return $localize`Heaviest weight`;
    case 'MostReps':
      return $localize`Most reps`;
    default:
      return $localize`:A personal record, a lift's strongest set so far:PR`;
  }
}

/** The mark as a screen reader says it: "Personal record" for the two letters a sighted reader sees. */
export function spokenMark(kind: RecordKind): string {
  return kind === 'StrongestSet' ? $localize`Personal record` : recordMark(kind);
}

/**
 * The set as the mark tells it: "110 kg × 15" in the unit lifted, never converted, or "15" for most reps, where no
 * weight was lifted (the server sends none).
 */
export function recordFigures(
  kind: RecordKind,
  reps: number | string | null | undefined,
  load: number | string | null | undefined,
  unit: TrainingLoadUnit | null | undefined,
  locale: string,
): string {
  const count = amount(reps, locale);
  if (kind === 'MostReps' || load === null || load === undefined || load === '') return count;
  return `${weight(load, unit, locale)} × ${count}`;
}

/** "110 kg", the estimate in whole units: it is an estimate, never a weight to load. */
function estimateWeight(
  estimatedMax: number | string,
  unit: TrainingLoadUnit | null | undefined,
  locale: string,
) {
  return `${formatNumber(Number(estimatedMax), locale, '1.0-0')} ${unitWord(unit)}`;
}

/** "about 165 kg estimated max" under a PR; null when the server sent no estimate (a trainee on Free). */
export function estimateWords(
  estimatedMax: number | string | null | undefined,
  unit: TrainingLoadUnit | null | undefined,
  locale: string,
): string | null {
  if (estimatedMax === null || estimatedMax === undefined || estimatedMax === '') return null;
  return $localize`about ${estimateWeight(estimatedMax, unit, locale)}:estimate: estimated max`;
}

/** "About 165 kg estimated max", the same words starting a line of their own (a share card's fact). */
export function estimateLine(
  estimatedMax: number | string | null | undefined,
  unit: TrainingLoadUnit | null | undefined,
  locale: string,
): string | null {
  if (estimatedMax === null || estimatedMax === undefined || estimatedMax === '') return null;
  return $localize`About ${estimateWeight(estimatedMax, unit, locale)}:estimate: estimated max`;
}

/** What `bestOfEachKind` reads of a workout's marked set: the server's records and Coach Today's alike. */
export interface MarkedSet {
  readonly exerciseName: string;
  readonly kind: RecordKind;
  readonly load: number | string | null;
  readonly unit: string | null;
}

/**
 * A workout's marks as the finish summary and a history row list them (T12b item 2): for each exercise, one line a
 * kind, the best set of that kind in the workout. The server lists every marked set in the rule's order (exercises by
 * place, then sets by place), each line (a lift in a unit, kilograms and pounds never compared, or with no weight) on
 * its own, and a later PR or most reps on a line always beats the earlier ones, so the last of those is the best.
 *
 * The heaviest weight is read from every mark on the line, a PR's too: the set that first reached the workout's
 * heaviest load beat every load before it, so the server marked it, a PR if it was also the strongest. It is a new
 * heaviest weight for certain only once a heaviest-weight mark on the line proves the workout went past the earlier
 * heaviest; then it is listed as the heaviest weight unless the line's PR is as heavy, as the records lists leave
 * it out. (With no heaviest-weight mark the marks cannot say whether a PR was heavier than before: it is not listed.)
 *
 * The workout's records carry no exercise id, so a lift is known by its name: a trainee's own exercise named as one of
 * TB Gym's shares its lines in a workout. Exercises keep the order of their first mark; within one, the PR comes first,
 * then the heaviest weight, then the most reps.
 */
export function bestOfEachKind<T extends MarkedSet>(records: readonly T[]): T[] {
  // `${line}\u0000${kind}` to its mark, in the order each first appeared; the heaviest weight's place is kept for it.
  const marks = new Map<string, T>();
  // Each weighted line's heaviest mark: the first to reach its top load (a tie is never a record).
  const heaviest = new Map<string, T>();
  for (const record of records) {
    const line = lineOf(record);
    if (record.kind !== 'MostReps' && record.load !== null && record.load !== '') {
      const top = heaviest.get(line);
      if (!top || Number(record.load) > Number(top.load)) heaviest.set(line, record);
    }
    const key = `${line}\u0000${record.kind}`;
    // Setting a key again keeps its first place: the exercise stays where its first mark was.
    if (record.kind !== 'HeaviestWeight' || !marks.has(key)) marks.set(key, record);
  }
  const lines: T[] = [];
  for (const record of marks.values()) {
    if (record.kind !== 'HeaviestWeight') {
      lines.push(record);
      continue;
    }
    const line = lineOf(record);
    const top = heaviest.get(line)!;
    const pr = marks.get(`${line}\u0000StrongestSet`);
    if (pr && Number(pr.load) >= Number(top.load)) continue;
    // A PR the workout's later, stronger PR passed is still its heaviest weight: listed as that, with no estimate.
    lines.push(
      top.kind === 'HeaviestWeight'
        ? top
        : ({ ...top, kind: 'HeaviestWeight', estimatedMax: null } as T),
    );
  }
  const exercises = new Map<string, number>();
  for (const line of lines) {
    if (!exercises.has(line.exerciseName)) exercises.set(line.exerciseName, exercises.size);
  }
  return lines
    .map((line, index) => ({ line, index }))
    .sort(
      (a, b) =>
        exercises.get(a.line.exerciseName)! - exercises.get(b.line.exerciseName)! ||
        KIND_ORDER[a.line.kind] - KIND_ORDER[b.line.kind] ||
        a.index - b.index,
    )
    .map(({ line }) => line);
}

/** A mark's line: its lift in its unit, or its lift with no weight. */
function lineOf(record: MarkedSet): string {
  const unit = record.kind === 'MostReps' ? '' : (record.unit ?? '');
  return `${record.exerciseName}\u0000${unit}`;
}

/** A line's key: the lift, its kind, and its unit unless no weight was lifted. */
export function lineKey(record: MarkedSet): string {
  const unit = record.kind === 'MostReps' ? '' : (record.unit ?? '');
  return `${record.exerciseName}\u0000${record.kind}\u0000${unit}`;
}

/** One line of a records list: "PR · 110 kg × 15 · Sun 15 Nov", and the estimate under a PR when sent. */
export interface RecordListLine {
  readonly key: string;
  readonly kind: RecordKind;
  readonly mark: string;
  readonly spoken: string;
  readonly figures: string;
  readonly day: string;
  readonly isoDate: string;
  readonly estimate: string | null;
}

/** One exercise of a records list, its lines in the server's order. */
export interface RecordListExercise {
  readonly key: string;
  readonly exercise: string;
  readonly lines: readonly RecordListLine[];
}

/**
 * A records list (Progress's "Personal records", the coach's "Strength records", the client page; T12b item 3) as the
 * screens draw it: each exercise once, with its PR, its heaviest weight when that is another, heavier set, and its most
 * reps, as the server sends them (each exercise's lines together, PR first). `limit` keeps the first exercises whole,
 * so a PR is never shown without its heaviest weight.
 */
export function recordListExercises(
  items: readonly ClientPersonalRecordView[],
  today: string,
  locale: string,
  limit = Number.POSITIVE_INFINITY,
): RecordListExercise[] {
  const exercises: { key: string; exercise: string; lines: RecordListLine[] }[] = [];
  for (const item of items) {
    let exercise = exercises.find((entry) => entry.key === item.exerciseId);
    if (!exercise) {
      if (exercises.length >= limit) continue;
      exercise = { key: item.exerciseId, exercise: item.exerciseName, lines: [] };
      exercises.push(exercise);
    }
    exercise.lines.push({
      key: `${item.exerciseId}:${item.kind}:${item.unit ?? 'none'}`,
      kind: item.kind,
      mark: recordMark(item.kind),
      spoken: spokenMark(item.kind),
      figures: recordFigures(item.kind, item.repetitions, item.load, item.unit, locale),
      day: houseDay(item.date, locale, today),
      isoDate: item.date,
      estimate:
        item.kind === 'StrongestSet' ? estimateWords(item.estimatedMax, item.unit, locale) : null,
    });
  }
  return exercises;
}
