import { formatNumber } from '@angular/common';
import type {
  CoachWorkoutSourceView,
  SessionGuideExerciseView,
  SessionGuideSetView,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { unitLabel } from './training-program.models';

/**
 * A coach's workout's guide in words (`SessionGuide` v1, TRN-038; the trainee fix plan's CX11b1 and CX11b2): the page
 * before a session and the player say a session's sets, reps, rest and weight the same way. Pure functions of the
 * server's guide: every number comes from it, and nothing is worked out here.
 */

const nullableNumber = (value: null | number | string | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** "5", "8–12": a range's two ends, or the one number given; null with neither. */
export function repsText(minimum: number | null, maximum: number | null): string | null {
  if (minimum === null && maximum === null) return null;
  if (minimum === null || maximum === null || minimum === maximum) {
    return String(minimum ?? maximum);
  }
  return `${minimum}–${maximum}`;
}

/** "rest 1:30", "rest 0:45". */
export function restWords(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const clock = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return $localize`rest ${clock}:clock:`;
}

/** A weight in its unit: "20 kg", "22.5 lb". */
export function guideWeightWords(
  weight: number,
  unit: TrainingLoadUnit | null,
  locale: string,
): string {
  const amount = formatNumber(weight, locale, '1.0-2');
  return unit ? `${amount} ${unitLabel(unit)}` : amount;
}

/**
 * A move's sets as its guide counts them: "2 × 8–10" ("3 sets" with no reps), then "+ 1 warm-up set"; null when the
 * guide counts none.
 */
export function guideSetsCount(guide: SessionGuideExerciseView): string | null {
  const working = Number(guide.workingSetCount);
  const warmUps = Number(guide.warmUpSetCount);
  const reps = repsText(
    nullableNumber(guide.repetitionsLow),
    nullableNumber(guide.repetitionsHigh),
  );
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
    return line;
  }
  if (warmUps > 0) {
    return warmUps === 1 ? $localize`1 warm-up set` : $localize`${warmUps}:warmUps: warm-up sets`;
  }
  return null;
}

/** "Pick a weight you could lift about 12 times." */
export function couldLiftWords(times: number): string {
  return $localize`Pick a weight you could lift about ${times}:times: times.`;
}

/** The reps a set leaves, in TB Gym's own words (CX03b2): "about 2 reps left", "about 1 rep left", "no reps left". */
function repsLeftWords(left: number, locale: string): string {
  if (left <= 0) return $localize`no reps left`;
  if (left === 1) return $localize`about 1 rep left`;
  return $localize`about ${formatNumber(left, locale, '1.0-1')}:repsLeft: reps left`;
}

/**
 * A guided set's line after "Guide:" (CX11b2), in a program's Target order: "warm-up", its reps ("10 reps", "8–10
 * reps"), a typed weight in words, the reps it leaves, its rest and its tempo, each where the guide gives it; null
 * when the guide gives none of them.
 */
export function guideSetWords(set: SessionGuideSetView, locale: string): string | null {
  const parts: string[] = [];
  if (set.isWarmUp) parts.push($localize`warm-up`);
  const reps = repsText(
    nullableNumber(set.repetitionsMinimum),
    nullableNumber(set.repetitionsMaximum),
  );
  if (reps !== null) parts.push(reps === '1' ? $localize`1 rep` : $localize`${reps}:reps: reps`);
  const weight = nullableNumber(set.weight);
  if (weight !== null) parts.push(guideWeightWords(weight, set.weightUnit ?? null, locale));
  const left = nullableNumber(set.repsLeft);
  if (left !== null) parts.push(repsLeftWords(left, locale));
  const rest = nullableNumber(set.restSeconds);
  if (rest !== null) parts.push(restWords(rest));
  const tempo = set.tempo?.trim();
  if (tempo) parts.push($localize`tempo ${tempo}:tempo:`);
  return parts.length ? parts.join(' · ') : null;
}

/** The player's eyebrow over a coach's workout: "Full Body Starter · Week 1", or "… · Week 1 · Try" on a try. */
export function coachWorkoutEyebrow(source: CoachWorkoutSourceView): string {
  const week = nullableNumber(source.weekNumber) ?? 1;
  return source.kind === 'Try'
    ? $localize`${source.programName}:program: · Week ${week}:week: · Try`
    : $localize`${source.programName}:program: · Week ${week}:week:`;
}
