import { formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  StarterDay,
  StarterMoveDay,
  TrainingCard,
} from '../../core/client-day/client-day.models';
import { houseDay } from '../../core/i18n/house-dates';
import { guideSetsCount, guideWeightWords } from '../training/session-guide.models';

/**
 * The words of TB Gym's starter on Today (the trainee fix plan's CX14b, on CX14a's day read): the day a session falls
 * on, its minutes and moves, a move's guide and last time, and which of {Coach}'s lines the day shows. Pure functions
 * of the server's answer: `today` is always the day read's `localDate`, never the device's clock, and nothing here
 * counts a miss (R11).
 */

/** Whole days from `from` to `to`, two house days (`YYYY-MM-DD`); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
  return Math.round((noon(to) - noon(from)) / 86_400_000);
}

/** The day after a house day, as a house day. */
export function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * A day as the starter's card says it (CX14b item 4): "Tomorrow" where `tomorrow` allows it, a day within six days
 * either side of today by its weekday's whole name ("Saturday"), and any other as `houseDay` writes it ("Thu 10 Dec").
 */
export function starterDayWords(
  day: string,
  today: string,
  locale: string,
  tomorrow = false,
): string {
  const apart = daysBetween(today, day);
  if (tomorrow && apart === 1) return $localize`:A session's day on Today, the next day:Tomorrow`;
  if (apart !== 0 && Math.abs(apart) <= 6) return formatDate(day, 'EEEE', locale);
  return houseDay(day, locale, today);
}

/** "about 35 minutes", or null when the listing has no minutes. */
export function starterMinutesWords(minutes: number | null): string | null {
  return minutes === null ? null : $localize`about ${minutes}:minutes: minutes`;
}

/** "4 moves", "1 move". */
export function starterMovesWords(count: number): string {
  return count === 1 ? $localize`1 move` : $localize`${count}:count: moves`;
}

/**
 * The line under a session before its start day (CX14b item 4): "about 35 minutes · 4 moves", the minutes only where
 * the listing has them.
 */
export function starterSizeLine(minutes: number | null, moves: number): string {
  const time = starterMinutesWords(minutes);
  const count = starterMovesWords(moves);
  return time === null ? count : `${time} · ${count}`;
}

/** A move of the session due as Today lists it: its guide's sets ("2 × 10") and last time, or the first time. */
export interface StarterMoveLine {
  readonly key: string;
  readonly name: string;
  /** "2 × 10", "3 sets", with "+ 1 warm-up set"; null where the guide counts none. */
  readonly guide: string | null;
  /** "last time 8 kg × 10", "last time 10 reps", or "first time". */
  readonly last: string;
}

const numberOrNull = (value: null | number | string | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** Last time's best set in words (TRN-029): "8 kg × 10" in the unit it was logged in, "10 reps" with no weight. */
function lastTimeWords(move: StarterMoveDay, locale: string, today: string): string {
  const last = move.lastTime;
  if (last === null) return $localize`:A move on Today never logged before:first time`;
  const load = numberOrNull(last.bestLoad);
  const reps = numberOrNull(last.repetitions);
  if (load !== null) {
    const weight = guideWeightWords(load, last.unit, locale);
    const done = reps === null ? weight : `${weight} × ${formatNumber(reps, locale, '1.0-0')}`;
    return $localize`:A move on Today, its best set last time:last time ${done}:sets:`;
  }
  if (reps !== null) {
    return reps === 1
      ? $localize`:A move with no weight on Today, last time:last time 1 rep`
      : $localize`:A move with no weight on Today, last time:last time ${formatNumber(reps, locale, '1.0-0')}:reps: reps`;
  }
  return $localize`:A move on Today, the day it was last done:last time ${houseDay(last.date, locale, today)}:day:`;
}

/** The session due's moves in order, each with its guide's sets and last time (CX14b item 4). */
export function starterMoveLines(
  moves: readonly StarterMoveDay[],
  locale: string,
  today: string,
): StarterMoveLine[] {
  return moves.map((move, index) => ({
    key: `${index}:${move.exerciseId}`,
    name: move.name,
    guide: guideSetsCount(move.guide),
    last: lastTimeWords(move, locale, today),
  }));
}

/** Which of {Coach}'s three lines the day shows (L87); null on most days. */
export type CoachLineKind = 'starting' | 'sore' | 'week-one';

/**
 * {Coach}'s line for the starter's day (CX14b item 4): while no session was ever finished, "Twice a week is enough to
 * start."; on the rest day after the first session ever, the soreness line; on the day week 1 is done, "Week 2 is the
 * same moves, a little heavier."; never for anything but the starter's kinds, and never once the starter is finished,
 * when the end's own sentence speaks (CX22b), so a one-week starter never reads of a week 2.
 */
export function coachLineOf(card: TrainingCard | null, today: string): CoachLineKind | null {
  if (card === null) return null;
  if (card.kind !== 'starter-due' && card.kind !== 'starter-done' && card.kind !== 'starter-rest') {
    return null;
  }
  const starter: StarterDay = card.starter;
  if (starter.finished) return null;
  if (card.kind === 'starter-done' && card.weekDone && starter.programWeek === 1) return 'week-one';
  if (starter.firstDoneOn === null) return 'starting';
  if (card.kind === 'starter-rest' && dayAfter(starter.firstDoneOn) === today) return 'sore';
  return null;
}

/** A starter's day before its start day, while no session was ever finished: "Tomorrow · Day A" and its size. */
export function beforeStart(card: TrainingCard, today: string): boolean {
  return (
    card.kind === 'starter-rest' &&
    !card.everDone &&
    card.next !== null &&
    daysBetween(today, card.starter.startsOn) > 0
  );
}

/** A change of the starter's week the server refused (CX14b item 6): its words, and whether Today reads its day again. */
export interface StarterChangeRefusal {
  readonly message: string;
  /** The day and the week may have moved on: Today reads them again before it says why. */
  readonly reread: boolean;
}

/**
 * The words for a pause, its carrying on or a move the server refused (CX14b item 6): a version no longer the latest
 * (409 `concurrency_conflict`) reads the day and the week again and says so; any other refusal says the server's own
 * words ("Pick a day in the next six days with no other session.") once they are read again; a lost connection or a
 * server fault reads nothing and asks for another try.
 */
export function starterChangeRefusal(error: unknown): StarterChangeRefusal {
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return {
      message: $localize`Couldn’t change this week. Check your connection and try again.`,
      reread: false,
    };
  }
  const code = (error.error as { code?: unknown } | null)?.code;
  if (code === 'concurrency_conflict') {
    return {
      message: $localize`This week changed on another phone or tab. It’s up to date now, so try again.`,
      reread: true,
    };
  }
  if (error.status >= 500) {
    return { message: $localize`Couldn’t change this week. Try again.`, reread: false };
  }
  return {
    message: apiErrorMessage(error, $localize`Couldn’t change this week. Try again.`),
    reread: true,
  };
}
