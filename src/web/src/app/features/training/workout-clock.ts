import { dayInZone } from '../../core/i18n/house-dates';

/**
 * Whether a workout began on a day before today on the house's clock (the trainee fix plan's CX47c2, the lead's call
 * L332). Such a workout shows no time: its header has no clock, running or finished, and its finish's summary leaves
 * the time out, since a workout left open for days would read "2242:20" and its "Started for {day}" line says enough.
 * It only hides a number: the finish, its duration and the server do not change.
 *
 * `today` is the house's day the page read (the day read's `localDate`), so a workout started today keeps its clock
 * past midnight until the page is read again. `timeZone` is the house's; with none the device's clock decides. No
 * start, an unreadable one, or no today answers false.
 */
export function startedOnEarlierDay(
  startedAtUtc: string | null | undefined,
  today: string | null | undefined,
  timeZone: string | null | undefined,
): boolean {
  if (!startedAtUtc || !today || Number.isNaN(Date.parse(startedAtUtc))) return false;
  // Both are ISO calendar days, so their order is the strings' order.
  return dayInZone(startedAtUtc, timeZone ?? null) < today;
}
