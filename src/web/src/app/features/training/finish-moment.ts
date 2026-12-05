import type {
  WorkoutFinishSummaryView,
  WorkoutPersonalRecordView,
  WorkoutStartingLineView,
} from '../../core/api/generated';
import { EASE, type Motion } from '../../core/motion/motion';
import { daysBetween, starterDayWords } from '../dashboard/today-starter.models';
import {
  bestOfEachKind,
  lineKey,
  recordFigures,
  recordMark,
  spokenMark,
  type RecordKind,
} from './record-marks';
import { countLines, movesWords, setsWords, startingLineHeading } from './workout-counts';

/**
 * The finish (docs/MOTION-PLAN-2026-11.md, W4). The finish summary replaces the workout in one
 * render, complete from the server's answer, so the moment runs after that render and moves only
 * what is already there: the panel rises, its parts follow one after another with the records one
 * by one, the four numbers count up to the strings the page shows (the server's own, never
 * invented) and the share card lands last with its own spring (the summary's stylesheet sets its
 * delay, so there is one entrance, not two). Everything runs on the Web Animations API through
 * `Motion` (no GSAP), nothing blocks Back to Today or Share, and with reduced motion or the switch
 * on the summary and its numbers appear at once, as the template drew them. In TB Gym's own space the tiles are one
 * line (the trainee fix plan's CX14d): it rises with the other parts and nothing counts up.
 *
 * `planFinishCounts` reads what each number counts to (pure, tested); `playFinishMoment` plays the
 * moment on the rendered summary after the next render.
 */

/** The row of the motion plan this moment belongs to, so `tb-motion-off = W4` turns it off alone. */
export const FINISH_MOMENT = 'W4';

export interface FinishFormats {
  /** The header's clock: seconds to "m:ss". */
  readonly time: (seconds: number) => string;
  /** The page's volume: `DecimalPipe` '1.0-1' in the page's locale. */
  readonly volume: (value: number) => string;
}

export interface FinishCount {
  /** Which stat, as the template marks it with `data-stat`; volumes come in the summary's order. */
  readonly stat: 'time' | 'sets' | 'records' | 'volume';
  readonly to: number;
  /** The prototype's lengths: 0.9 s, and 1.3 s for the volume. */
  readonly duration: number;
  /** Draws a value on the way; the count ends on the string the page already shows. */
  readonly format: (value: number) => string;
}

/**
 * The sets logged, as the summary shows them: "3 / 3" for a program's workout, whose sets were set out
 * for it, and "3" for a workout of one's own, whose every set was the person's own (trainee fix plan T5a).
 */
export function finishSetsFigure(logged: number, total: number, own: boolean): string {
  return own ? String(logged) : `${logged} / ${total}`;
}

/** One line of the summary's records: "PR  Back squat  110 kg × 15". */
export interface FinishRecordLine {
  readonly key: string;
  readonly kind: RecordKind;
  readonly mark: string;
  readonly spoken: string;
  readonly exercise: string;
  readonly figures: string;
  /** The server's record, for the share card made from this line. */
  readonly record: WorkoutPersonalRecordView;
}

/**
 * The summary's records (trainee fix plan T12b item 2): for each exercise, one line a kind, the best set of that kind
 * in the workout. The summary's number counts these lines.
 */
export function finishRecordLines(
  summary: WorkoutFinishSummaryView,
  locale: string,
): FinishRecordLine[] {
  return bestOfEachKind(summary.personalRecords).map((record) => ({
    key: lineKey(record),
    kind: record.kind,
    mark: recordMark(record.kind),
    spoken: spokenMark(record.kind),
    exercise: record.exerciseName,
    figures: recordFigures(record.kind, record.repetitions, record.load, record.unit, locale),
    record,
  }));
}

/** One line the workout started (trainee fix plan CX04): "Back squat  3 sets · best 60 kg × 8". */
export interface FinishStartingLine {
  readonly key: string;
  readonly exercise: string;
  readonly figures: string;
}

/**
 * The summary's starting lines (TRN-019, CX04): each line the workout started, an exercise in one unit or with no
 * weight, with its sets and its strongest set, the number to beat next time. Said, never marked: no mark, no estimate.
 */
export function finishStartingLines(
  summary: WorkoutFinishSummaryView,
  locale: string,
): FinishStartingLine[] {
  return (summary.startingLines ?? []).map((line) => ({
    key: `${line.exerciseId}:${line.unit ?? 'none'}`,
    exercise: line.exerciseName,
    figures: startingLineFigures(line, locale),
  }));
}

/** "3 sets · best 60 kg × 8", "1 set · 60 kg × 8"; with no weight "2 sets · best 12 reps", "1 set · 12 reps". */
export function startingLineFigures(line: WorkoutStartingLineView, locale: string): string {
  const reps = Number(line.repetitions);
  const best =
    line.load === null || line.load === undefined || line.load === ''
      ? reps === 1
        ? $localize`1 rep`
        : $localize`${recordFigures('MostReps', reps, null, null, locale)}:reps: reps`
      : recordFigures('StrongestSet', reps, line.load, line.unit, locale);
  const sets = Number(line.setCount);
  return sets === 1
    ? $localize`1 set · ${best}:best:`
    : $localize`${sets}:sets: sets · best ${best}:best:`;
}

/**
 * The finish's time in words (the trainee fix plan's CX14d, the coachless plan's 5.6): "under a minute", "34 min", and
 * past an hour "1 h 12 min" or "1 h". Whole minutes, never rounded up, so a minute and a half reads "1 min".
 */
export function finishTimeWords(seconds: number | string): string {
  const minutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  if (minutes < 1) return $localize`under a minute`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return $localize`${minutes}:minutes: min`;
  return rest === 0
    ? $localize`${hours}:hours: h`
    : $localize`${hours}:hours: h ${rest}:minutes: min`;
}

/**
 * The finish's one line in TB Gym's own space (CX14d, the lead's call L91), in place of the tiles: "34 min · 8 sets ·
 * 4 moves", the sets logged and the moves with a set logged, with no volume.
 */
export function finishLine(summary: WorkoutFinishSummaryView, moves: number): string {
  return [
    finishTimeWords(summary.durationSeconds),
    setsWords(Number(summary.completedSetCount)),
    movesWords(moves),
  ].join(' · ');
}

/** The moves a workout logged a set of: each exercise once, however many rows it took. */
export function movesLogged(
  exercises: readonly {
    readonly actualExerciseId: string;
    readonly sets: readonly { readonly isCompleted: boolean }[];
  }[],
): number {
  return new Set(
    exercises
      .filter((exercise) => exercise.sets.some((set) => set.isCompleted))
      .map((exercise) => exercise.actualExerciseId),
  ).size;
}

/** The starting line's heading in TB Gym's own space (CX14d): "Your starting line: 4 moves, 8 sets." */
export function finishStartingHeading(summary: WorkoutFinishSummaryView): string {
  return startingLineHeading(countLines(summary.startingLines ?? []));
}

/** "Next: Saturday · Day B" (CX14d), its two halves: the day as Today writes it and the session. */
export interface FinishNext {
  readonly day: string;
  readonly session: string;
}

/**
 * What comes next after a finish in TB Gym's own space (CX14a's `next`): the day as Today writes it ("Today", the
 * weekday within six days, else "Thu 10 Dec"), and the starter's "Day B" or a program's session by its name.
 */
export function finishNext(
  next: WorkoutFinishSummaryView['next'],
  today: string,
  locale: string,
): FinishNext | null {
  if (!next) return null;
  const day =
    daysBetween(today, next.date) === 0
      ? $localize`:The finish's next session, on the same day:Today`
      : starterDayWords(next.date, today, locale);
  return {
    day,
    session: next.letter ? $localize`Day ${next.letter}:letter:` : next.name,
  };
}

/** What each number counts to, from the summary's fields (a number or a string on the wire). */
export function planFinishCounts(
  summary: WorkoutFinishSummaryView,
  formats: FinishFormats,
  own = false,
): FinishCount[] {
  const total = Number(summary.totalSetCount);
  return [
    {
      stat: 'time',
      to: Number(summary.durationSeconds),
      duration: 900,
      format: (value) => formats.time(Math.round(value)),
    },
    {
      stat: 'sets',
      to: Number(summary.completedSetCount),
      duration: 900,
      // One text node holds both figures, so only the first moves inside it.
      format: (value) => finishSetsFigure(Math.round(value), total, own),
    },
    {
      stat: 'records',
      // The lines the summary lists, one a kind an exercise (T12b), as its number shows.
      to: bestOfEachKind(summary.personalRecords).length,
      duration: 900,
      format: (value) => String(Math.round(value)),
    },
    ...summary.volume.map((volume): FinishCount => ({
      stat: 'volume',
      to: Number(volume.loadTimesRepetitions),
      duration: 1300,
      format: (value) => formats.volume(value),
    })),
  ];
}

/**
 * Plays the moment on the rendered summary: the panel rises from 30 px down (500 ms), its parts
 * from 18 px one after another (500 ms each, 60 ms apart, from 150 ms), the records one by one and
 * the share card left to its own landing, and each number counts up through its own text node
 * with its box held at its final size, so the two-column grid never jumps. Nothing here blocks a
 * tap: Back to Today and Share work from the first frame.
 */
export function playFinishMoment(
  host: HTMLElement,
  summary: WorkoutFinishSummaryView,
  motion: Motion,
  formats: FinishFormats,
  own = false,
): void {
  const panel = host.querySelector<HTMLElement>('.finish-summary');
  if (!panel) return;
  showFromTop(panel);
  if (!motion.allowed(FINISH_MOMENT)) return;
  panel.animate(
    [
      { opacity: 0, transform: 'translateY(30px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 500, easing: EASE.outStrong },
  );
  risingParts(panel).forEach((part, index) =>
    part.animate(
      [
        { opacity: 0, transform: 'translateY(18px)' },
        { opacity: 1, transform: 'none' },
      ],
      // Backwards: a part stays hidden through its own delay instead of flashing first.
      { duration: 500, delay: 150 + index * 60, easing: EASE.outStrong, fill: 'backwards' },
    ),
  );
  const seen = new Map<FinishCount['stat'], number>();
  for (const count of planFinishCounts(summary, formats, own)) {
    const index = seen.get(count.stat) ?? 0;
    seen.set(count.stat, index + 1);
    const number = panel.querySelectorAll<HTMLElement>(
      `.summary-stats [data-stat="${count.stat}"] strong`,
    )[index];
    if (!number) continue;
    holdSize(number, count.duration);
    motion.countUp(number, count.to, count.format, {
      moment: FINISH_MOMENT,
      duration: count.duration,
    });
  }
}

/**
 * The summary replaces the player where the page was scrolled, so it is shown from its top, as the
 * prototype opens it; the moment then plays in view, with or without motion.
 */
function showFromTop(panel: HTMLElement): void {
  for (let node = panel.parentElement; node; node = node.parentElement) {
    if (node.scrollTop > 0) node.scrollTop = 0;
  }
  const view = panel.ownerDocument.defaultView;
  if (view && view.scrollY > 0) view.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

/**
 * The summary's parts in order: a record's row each, a starting line's row each, the share teaser's
 * button but not its card (the card has its own landing).
 */
function risingParts(panel: HTMLElement): Element[] {
  const parts: Element[] = [];
  for (const part of Array.from(panel.children)) {
    if (part.matches('app-share-teaser')) {
      parts.push(...Array.from(part.children).filter((child) => !child.matches('.card')));
    } else if (part.matches('.pr-list, .start-list')) {
      parts.push(...Array.from(part.children));
    } else {
      parts.push(part);
    }
  }
  return parts;
}

/** Holds a number's box at its final size while the digits run, then lets it go. */
function holdSize(element: HTMLElement, duration: number): void {
  const { width, height } = element.getBoundingClientRect();
  if (!(width > 0 && height > 0)) return;
  element.style.minWidth = `${width}px`;
  element.style.minHeight = `${height}px`;
  setTimeout(() => {
    element.style.minWidth = '';
    element.style.minHeight = '';
  }, duration + 100);
}
