import { isIsoDate, type IsoDate } from '../../ui/calendar';

/** A day's month in the Umm al-Qura calendar (the trainee fix plan's CX38a, L94): its Hijri year and month, 1 to 12. */
export interface HijriMonth {
  readonly year: number;
  readonly month: number;
}

/** Ramadan is the ninth month. */
export const RAMADAN = 9;

/**
 * The month the Umm al-Qura calendar gives a house day (`YYYY-MM-DD`), read at noon UTC so no phone's time zone moves
 * it; null for a browser without that calendar (`resolvedOptions().calendar` is then something else) or for anything
 * that is not a day. One pure function of the house's day: no admin types a date, and nothing is asked of the server.
 * The calendar may start Ramadan a day before or after Lebanon's announcement; the offer only offers.
 */
export function hijriMonthOf(day: IsoDate | null | undefined): HijriMonth | null {
  if (!isIsoDate(day)) return null;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      calendar: 'islamic-umalqura',
      numberingSystem: 'latn',
      timeZone: 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    return null;
  }
  if (format.resolvedOptions().calendar !== 'islamic-umalqura') return null;
  const parts = format.formatToParts(new Date(`${day}T12:00:00Z`));
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  return Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12
    ? { year, month }
    : null;
}

/** The Hijri year whose Ramadan holds this house day, or null outside Ramadan and where the calendar is missing. */
export function ramadanYearOf(day: IsoDate | null | undefined): number | null {
  const hijri = hijriMonthOf(day);
  return hijri !== null && hijri.month === RAMADAN ? hijri.year : null;
}

/** Whether the Ramadan of Hijri `year` has ended on this house day by the same calendar. */
export function ramadanEndedBy(year: number, day: IsoDate | null | undefined): boolean {
  const hijri = hijriMonthOf(day);
  return hijri !== null && (hijri.year > year || (hijri.year === year && hijri.month > RAMADAN));
}
