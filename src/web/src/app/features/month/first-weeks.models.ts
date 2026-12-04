import { formatNumber } from '@angular/common';
import type {
  TraineeCohortCountView,
  TraineeFirstWeeksView,
  TraineeFirstWeekView,
} from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';

/**
 * The house's first weeks (trainee fix plan CX23b, CLI-030) in the Owner's words: a row a house week, newest first,
 * as the server sends them. Every number and every "so far" is the server's (TraineeCohorts v1), counted on the
 * house's calendar; this only phrases them. No percentage: a few people join a week.
 */

/** The six measures, in the table's order, named as the read names them. */
export type FirstWeekMeasure =
  'trainedWeekOne' | 'twoDaysWeekOne' | 'trainedWeekTwo' | 'everyWeekOfFour' | 'asked' | 'paid';

export interface FirstWeekColumn<Key extends string = FirstWeekMeasure> {
  key: Key;
  label: string;
}

/** The table's columns after the week and its joiners, each also a card's label. */
export function firstWeekMeasures(): FirstWeekColumn[] {
  return [
    { key: 'trainedWeekOne', label: $localize`Trained in week 1` },
    { key: 'twoDaysWeekOne', label: $localize`Trained on 2 days in week 1` },
    { key: 'trainedWeekTwo', label: $localize`Trained in week 2` },
    { key: 'everyWeekOfFour', label: $localize`Trained in each of weeks 1 to 4` },
    { key: 'asked', label: $localize`Asked for a plan` },
    {
      key: 'paid',
      label: $localize`:first weeks column|Joiners who paid for Pro or Max in their first 28 days:Paid`,
    },
  ];
}

export interface FirstWeekCell extends FirstWeekColumn {
  /** "3", or "3 so far" while the number can still grow. */
  value: string;
  soFar: boolean;
}

/** A week of five joiners or more: every count. */
export interface CountedWeek {
  kind: 'counted';
  key: string;
  /** "Week of Mon 9 Nov", "Week of 30 Nov 2025" in another year. */
  week: string;
  joined: string;
  cells: FirstWeekCell[];
}

/** A week of one to four joiners, or of none: one line across its row and nothing else. */
export interface QuietWeek {
  kind: 'fewer' | 'none';
  key: string;
  week: string;
  /** "Fewer than 5 joined" or "Nobody joined". */
  line: string;
}

export type FirstWeekRow = CountedWeek | QuietWeek;

export interface FirstWeeksPage {
  rows: FirstWeekRow[];
  /** Nobody joined in any of the twelve weeks. */
  empty: boolean;
}

export function firstWeeksPage(view: TraineeFirstWeeksView, locale: string): FirstWeeksPage {
  const measures = firstWeekMeasures();
  const rows = view.weeks.map((week) => firstWeekRow(week, view.today, measures, locale));
  return { rows, empty: rows.every((row) => row.kind === 'none') };
}

function firstWeekRow(
  week: TraineeFirstWeekView,
  today: string,
  measures: readonly FirstWeekColumn[],
  locale: string,
): FirstWeekRow {
  const key = week.startsOn;
  const label = $localize`Week of ${houseDay(week.startsOn, locale, today)}:day:`;
  if (week.fewerThanFive) {
    return { kind: 'fewer', key, week: label, line: $localize`Fewer than 5 joined` };
  }
  if (week.joined === null || Number(week.joined) === 0) {
    return { kind: 'none', key, week: label, line: $localize`Nobody joined` };
  }
  return {
    kind: 'counted',
    key,
    week: label,
    joined: whole(week.joined, locale),
    cells: measures.map((measure) => cell(measure, week[measure.key], locale)),
  };
}

function cell(
  measure: FirstWeekColumn,
  count: TraineeCohortCountView | null | undefined,
  locale: string,
): FirstWeekCell {
  // The server sends all six with five joiners or more; a count it left out is shown as unknown, never as 0.
  if (!count) return { ...measure, value: '–', soFar: false };
  const value = whole(count.count, locale);
  return {
    ...measure,
    value: count.soFar ? $localize`${value}:count: so far` : value,
    soFar: count.soFar,
  };
}

function whole(value: unknown, locale: string): string {
  return formatNumber(Number(value), locale, '1.0-0');
}
