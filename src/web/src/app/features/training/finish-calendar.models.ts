import { formatDate } from '@angular/common';
import type { DayOfWeek, TraineeAnswers } from '../../core/api/api.models';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import type { WorkoutFinishSummaryView } from '../../core/api/generated';

/**
 * The calendar ask at a trainee's first finish (NOT-038, the trainee fix plan's CX29b1, the coachless plan's 3.4 and 3.9):
 * who is asked, the day it names, the time it starts from, and the two ways to the trainee's own calendar, CX29a's
 * weekly file and Google's "add event" link. Pure, and it imports from `core/` alone, so nothing of it reaches the first
 * download.
 */

/**
 * The event's title, as CX29a's file writes it (`TrainingCalendarFile.Title`): Google's link carries the same words, so
 * both ways add the same event. Not translated, as the file's is not.
 */
export const CALENDAR_TITLE = 'Training · TB Gym';

/** How long the event lasts, as the file has it. */
const EVENT_MINUTES = 60;

/** Sunday first, as `Date.getUTCDay()` counts. */
const BY_INDEX: readonly DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** RFC 5545's two letters, Monday first, as CX29a's file writes `BYDAY`. */
const BY_DAY: readonly (readonly [DayOfWeek, string])[] = [
  ['Monday', 'MO'],
  ['Tuesday', 'TU'],
  ['Wednesday', 'WE'],
  ['Thursday', 'TH'],
  ['Friday', 'FR'],
  ['Saturday', 'SA'],
  ['Sunday', 'SU'],
];

const DAY_MS = 86_400_000;

/** The weekday a house day (`YYYY-MM-DD`) falls on. */
function weekdayOf(day: string): DayOfWeek {
  return BY_INDEX[new Date(`${day}T12:00:00Z`).getUTCDay()];
}

/** A house day `ahead` days after `day`. */
function dayAhead(day: string, ahead: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + ahead * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Whether this finish asks (the lead's calls L414 and L419): a first finish (`firstWorkout`) in TB Gym's own space, for a
 * trainee whom Max does not coach (`voice` 'trainee'), whose answers hold chosen weekdays, with no next session or one
 * on a chosen weekday. A count alone or "Not sure yet" names no weekday, and a program or the starter whose next session
 * falls on a day the trainee did not choose keeps its own days (TRN-044), so neither is asked.
 */
export function calendarAsked(
  summary: WorkoutFinishSummaryView | null,
  voice: ClientVoice,
  answers: TraineeAnswers | null | undefined,
  house: boolean,
): boolean {
  if (!house || voice !== 'trainee' || summary?.firstWorkout !== true) return false;
  const days = answers?.days ?? [];
  if (days.length === 0) return false;
  const next = summary.next;
  return !next || days.includes(weekdayOf(next.date));
}

/** The first chosen weekday after the house's today (the lead's call L410, as CX29a's file counts it). */
export function firstCalendarDay(days: readonly DayOfWeek[], today: string): string {
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = dayAhead(today, ahead);
    if (days.includes(weekdayOf(day))) return day;
  }
  throw new Error('A calendar needs one weekday at least.');
}

/** "tomorrow’s" when the day is the house's tomorrow, else the weekday's whole name, "Saturday’s" (the lead's call L418). */
export function sessionDayWords(day: string, today: string, locale: string): string {
  if (Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`) === DAY_MS) {
    return $localize`:The calendar ask's session, the next day:tomorrow’s`;
  }
  const weekday = formatDate(`${day}T12:00:00Z`, 'EEEE', locale, 'UTC');
  return $localize`:The calendar ask's session, by its weekday:${weekday}:weekday:’s`;
}

/**
 * The box's first time (the lead's call L415): when the workout started, its finish less its time, to the nearest half
 * hour in the house's zone, as `HH:mm`; a start at 23:50 gives 00:00.
 */
export function defaultSessionTime(
  finishedAt: string,
  durationSeconds: number,
  zone: string,
): string {
  const started = Date.parse(finishedAt) - Math.max(0, durationSeconds) * 1000;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(started));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  const minutes = (Math.round((part('hour') * 60 + part('minute')) / 30) * 30) % (24 * 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** `20261219T183000`: a house day at a time, in the local form Google's `dates` takes. */
function localStamp(day: string, minutes: number): string {
  const at = dayAhead(day, Math.floor(minutes / (24 * 60)));
  const within = minutes % (24 * 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${at.replaceAll('-', '')}T${pad(Math.floor(within / 60))}${pad(within % 60)}00`;
}

/**
 * Google's "add event" link (the lead's call L416): the title, the first day's hour in local form, the house's zone and
 * a weekly rule on the chosen days, Monday first, as CX29a's file has them. Nothing else travels: no name, program or
 * session.
 */
export function googleCalendarLink(
  days: readonly DayOfWeek[],
  time: string,
  firstDay: string,
  zone: string,
): string {
  const [hours, minutes] = time.split(':').map(Number);
  const start = hours * 60 + minutes;
  const byDay = BY_DAY.filter(([day]) => days.includes(day))
    .map(([, code]) => code)
    .join(',');
  const query = [
    ['action', 'TEMPLATE'],
    ['text', CALENDAR_TITLE],
    ['dates', `${localStamp(firstDay, start)}/${localStamp(firstDay, start + EVENT_MINUTES)}`],
    ['ctz', zone],
    ['recur', `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return `https://calendar.google.com/calendar/render?${query}`;
}

/**
 * CX29a's weekly file at a time. A plain link sends no `X-Tenant-Id`, so the address names the space too, which the
 * server checks as it checks the header (NOT-037); the days are read from the profile and never travel.
 */
export function calendarFileAddress(time: string, tenantId: string): string {
  return `/api/client-profile/me/training-calendar?at=${time}&tenantId=${encodeURIComponent(tenantId)}`;
}

/** An Android phone or tablet, which gets Google's link; every other browser gets the file (the lead's call L416). */
export function isAndroid(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent);
}
