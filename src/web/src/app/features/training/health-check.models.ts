import type { TraineeExperience } from '../../core/api/api.models';
import type { ClientWorkoutView } from '../../core/api/generated';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import { addYears, ageOn, isIsoDate, type IsoDate } from '../../ui/calendar';
import { coachWorkoutSource, isOwnWorkout } from './own-workout.models';

/** The name the self-check's date is kept under on this phone (CLI-019's phone rule): `tb.me:<id>:health-check`. */
export const HEALTH_CHECK_KEPT = 'health-check';

/**
 * Whether the self-check asks this reader (CLI-031, the coachless plan's default 16): a trainee of TB Gym's own space
 * whom Max does not coach (Free and Pro), and anyone there whose profile could not be read. A coach's client and a
 * trainee Max coaches are never asked, and outside TB Gym's own space nobody is.
 */
export function asksHealthCheck(inTheHouse: boolean, voice: ClientVoice): boolean {
  return inTheHouse && (voice === 'trainee' || voice === 'unknown');
}

/**
 * Whether a date kept on this phone still answers the self-check on the house's today: a real day, not after today,
 * and today before that day plus one year by the app's rule (`addYears`, so a 29 February asks again from 28 February).
 */
export function healthCheckStillAnswers(kept: string | null, today: IsoDate): boolean {
  if (!isIsoDate(kept) || !isIsoDate(today)) return false;
  return kept <= today && today < addYears(kept, 1);
}

/**
 * T4b's first-run answers that mean new to hard training, kept as their words (the server stores the words picked, in
 * English), for trainees who answered before the coded experience existed.
 */
const NEW_TO_HARD_TRAINING: readonly string[] = ['New to it', 'Under a year'];

/** The coded experiences that mean new to hard training (CX13a's `answers.experience`). */
const NEW_TO_HARD_TRAINING_CODES: readonly TraineeExperience[] = [
  'NeverOrNotForYears',
  'UnderAYear',
];

/** How long someone has trained, from the profile: the coded answer (CX13a) and T4b's words. */
export interface TrainingHistory {
  readonly experience?: TraineeExperience | null;
  readonly trainingBackground?: string | null;
}

/**
 * Whether someone is new to hard training (CX13c): the profile's coded experience first, never or not for years and
 * under a year in, one to three years and more out; with no coded answer kept, T4b's words for trainees who answered
 * before. The intake's free text or nothing: not new, since the line states it as a fact.
 */
export function newToHardTraining(history: TrainingHistory): boolean {
  if (history.experience != null) return NEW_TO_HARD_TRAINING_CODES.includes(history.experience);
  return NEW_TO_HARD_TRAINING.includes((history.trainingBackground ?? '').trim());
}

/**
 * The over-45 line (plan-final 3.10; the safety research's reading of the PAR-Q+'s 45 and over): a program worked out
 * from maxes, started by someone 45 or more on the house's today who is new to hard training (`newToHardTraining`).
 * No birth date, or not new to it: no line. The rule's one place.
 */
export function overFortyFiveLine(
  birthDate: string | null | undefined,
  history: TrainingHistory,
  today: IsoDate,
  worksFromMaxes: boolean,
): boolean {
  if (!worksFromMaxes) return false;
  const age = ageOn(birthDate, today);
  return age !== null && age >= 45 && newToHardTraining(history);
}

/** The over-45 line's words, under the Start question of a program worked out from maxes. */
export function overFortyFiveWords(): string {
  return $localize`:@@healthCheck.overFortyFive:You’re over 45 and new to hard training. A check with a doctor or a qualified exercise professional is wise before this program.`;
}

/**
 * Whether TB Gym handed this workout over (CX15): a program's session, or a coach's workout (a workout of one's own
 * started from a house session, with its `source`, CX11a2). A workout of one's own with no source is the person's.
 */
export function handedOver(workout: ClientWorkoutView): boolean {
  return !isOwnWorkout(workout) || coachWorkoutSource(workout) !== null;
}

/** The player's stop line, on the first workout TB Gym hands over after the questions (plan-final 3.10). */
export function stopLineWords(): string {
  return $localize`:@@healthCheck.stopLine:Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.`;
}
