import { describe, expect, it } from 'vitest';
import {
  cohortCount,
  countedWeek,
  emptyFirstWeeksView,
  fewerWeek,
  firstWeeksView,
  quietWeek,
} from '../../../testing/first-weeks-fixtures';
import { type CountedWeek, firstWeeksPage } from './first-weeks.models';

const page = (view = firstWeeksView()) => firstWeeksPage(view, 'en-US');

describe('firstWeeksPage', () => {
  it('keeps the server’s twelve weeks, newest first, each named by its first day', () => {
    const rows = page().rows;

    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row.week).slice(0, 3)).toEqual([
      'Week of Mon 30 Nov',
      'Week of Mon 23 Nov',
      'Week of Mon 16 Nov',
    ]);
    expect(rows[0].key).toBe('2026-11-30');
  });

  it('gives a week of five or more its joiners and six counts, a running one read "so far"', () => {
    const counted = page().rows[2] as CountedWeek;

    expect(counted.kind).toBe('counted');
    expect(counted.joined).toBe('8');
    expect(counted.cells.map((cell) => [cell.label, cell.value])).toEqual([
      ['Trained in week 1', '5'],
      ['Trained on 2 days in week 1', '3'],
      ['Trained in week 2', '4 so far'],
      ['Trained in each of weeks 1 to 4', '2 so far'],
      ['Asked for a plan', '1 so far'],
      ['Paid', '1 so far'],
    ]);
    expect(counted.cells.map((cell) => cell.soFar)).toEqual([false, false, true, true, true, true]);
    expect((page().rows[0] as CountedWeek).cells[0].value).toBe('2 so far');
  });

  it('says only "Fewer than 5 joined" for one to four, and "Nobody joined" for none', () => {
    const rows = page().rows;

    expect(rows[1]).toEqual({
      kind: 'fewer',
      key: '2026-11-23',
      week: 'Week of Mon 23 Nov',
      line: 'Fewer than 5 joined',
    });
    expect(rows[3]).toEqual({
      kind: 'none',
      key: '2026-11-09',
      week: 'Week of Mon 9 Nov',
      line: 'Nobody joined',
    });
  });

  it('names the year of a week in another year than the house’s today', () => {
    const view = firstWeeksView({
      today: '2027-01-02',
      weeks: [
        countedWeek('2026-12-28', '2027-01-04', 5),
        quietWeek('2027-01-04', '2027-01-11'),
        fewerWeek('2026-12-21', '2026-12-28'),
      ],
    });

    expect(page(view).rows.map((row) => row.week)).toEqual([
      'Week of 28 Dec 2026',
      'Week of Mon 4 Jan',
      'Week of 21 Dec 2026',
    ]);
  });

  it('starts a week on the house’s own first day, whatever it is', () => {
    const view = firstWeeksView({ weeks: [quietWeek('2026-11-29', '2026-12-06')] });

    expect(page(view).rows[0].week).toBe('Week of Sun 29 Nov');
  });

  it('is empty only when nobody joined in any week, a week of fewer than five included', () => {
    expect(page(emptyFirstWeeksView()).empty).toBe(true);
    expect(page().empty).toBe(false);
    const fewer = emptyFirstWeeksView();
    fewer.weeks[5] = fewerWeek(fewer.weeks[5].startsOn, fewer.weeks[5].endsOnExclusive);
    expect(page(fewer).empty).toBe(false);
  });

  it('reads counts sent as strings, and never shows a count left out as 0', () => {
    const view = firstWeeksView({
      weeks: [
        {
          ...countedWeek('2026-11-30', '2026-12-07', 12, {
            trainedWeekOne: { count: '1200' as unknown as number, soFar: false },
          }),
          joined: '12' as unknown as number,
          paid: undefined,
        },
      ],
    });
    const counted = page(view).rows[0] as CountedWeek;

    expect(counted.joined).toBe('12');
    expect(counted.cells[0].value).toBe('1,200');
    expect(counted.cells[5]).toMatchObject({ key: 'paid', value: '–', soFar: false });
  });

  it('holds counts alone: no name, email or id reaches a row', () => {
    const text = JSON.stringify(page());

    expect(text).not.toMatch(/@|userId|profileId|clientId/i);
    expect(cohortCount(3, true)).toEqual({ count: 3, soFar: true });
  });
});
