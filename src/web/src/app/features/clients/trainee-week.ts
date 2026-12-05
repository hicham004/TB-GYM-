import type { TraineeWeekStarterView } from '../../core/api/generated';

/**
 * A trainee's week in the staff's words (the trainee fix plan's CX14e, CLI-013), shared by the client list's row and a
 * trainee's page: the starter they follow, the whole starter's, to whoever coaches them, and otherwise the workouts they
 * finished, a count alone. "Workouts", not "sessions": a logger's are workouts of their own. Never a workout's name, a
 * lift or a record.
 */

/** "2 of 6 done": how far through the starter, after its name. */
export function starterProgress(starter: TraineeWeekStarterView): string {
  return $localize`${Number(starter.doneCount)}:done: of ${Number(starter.sessionCount)}:count: done`;
}

/** "Full Body Starter: 2 of 6 sessions done", for a screen reader. */
export function starterSummary(starter: TraineeWeekStarterView): string {
  return $localize`${starter.name}:starter:: ${Number(starter.doneCount)}:done: of ${Number(starter.sessionCount)}:count: sessions done`;
}

/** "No workouts", "1 workout", "3 workouts": the list's column head gives the span. */
export function workoutCount(count: number): string {
  if (count === 0) return $localize`No workouts`;
  return count === 1 ? $localize`1 workout` : $localize`${count}:count: workouts`;
}

/** The row's count for a screen reader: "3 workouts done in the last 7 days". */
export function workoutsLastSevenDays(count: number): string {
  if (count === 0) return $localize`No workouts done in the last 7 days`;
  return count === 1
    ? $localize`1 workout done in the last 7 days`
    : $localize`${count}:count: workouts done in the last 7 days`;
}

/** The page's count over the house's calendar week: "3 workouts this week". */
export function workoutsThisWeek(count: number): string {
  if (count === 0) return $localize`No workouts this week`;
  return count === 1
    ? $localize`1 workout this week`
    : $localize`${count}:count: workouts this week`;
}
