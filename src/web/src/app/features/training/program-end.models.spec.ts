import { describe, expect, it } from 'vitest';
import { endLine, starterEndView } from '../../../testing/program-end-fixtures';
import {
  endCoachSentence,
  endHeadline,
  endLineWords,
  endRowWords,
  mapProgramEnd,
  runAgainName,
  runAgainWords,
  type ProgramEnd,
} from './program-end.models';

/** The no-break space a set keeps inside it, so a narrow line never breaks "8 kg × 10". */
const nb = (words: string) => words.replace(/ /g, ' ');
const TODAY = '2026-09-20';

/** The trainee fix plan's CX22b: a program's end in words, on CX22a's facts (TRN-050). */
describe('a program’s end in words (CX22b)', () => {
  it('maps the end the server carries, and reads a missing or null one as none', () => {
    const end = mapProgramEnd(
      starterEndView({ weekCount: '3', sessionCount: '6', doneCount: '6', weeksTaken: '3' }),
    )!;
    expect(end).toMatchObject({
      kind: 'Starter',
      id: 'follow-1',
      name: 'Full Body Starter',
      today: TODAY,
      weekCount: 3,
      sessionCount: 6,
      doneCount: 6,
      firstWorkoutOn: '2026-09-03',
      lastWorkoutOn: TODAY,
      weeksTaken: 3,
      again: { listingId: 'listing-starter', name: 'Full Body Starter' },
      next: { listingId: 'listing-strength-base-1', name: 'Strength Base 1' },
    });
    expect(end.lines).toEqual([
      {
        key: 'goblet-squat:Kilogram',
        exerciseName: 'Goblet squat',
        unit: 'Kilogram',
        first: { on: '2026-09-03', repetitions: 10, load: 8 },
        last: { on: TODAY, repetitions: 10, load: 14 },
        best: null,
        stronger: true,
        headline: true,
      },
      {
        key: 'push-up:none',
        exerciseName: 'Push-up',
        unit: null,
        first: { on: '2026-09-03', repetitions: 8, load: null },
        last: { on: '2026-09-17', repetitions: 12, load: null },
        best: null,
        stronger: true,
        headline: false,
      },
    ]);
    const best = mapProgramEnd(
      starterEndView({
        lines: [endLine({ best: { on: '2026-09-10', repetitions: '10', load: '16.5' } })],
        weeksTaken: null,
        firstWorkoutOn: null,
        lastWorkoutOn: null,
        again: null,
        next: null,
      }),
    )!;
    expect(best.lines[0].best).toEqual({ on: '2026-09-10', repetitions: 10, load: 16.5 });
    expect(best).toMatchObject({
      weeksTaken: null,
      firstWorkoutOn: null,
      lastWorkoutOn: null,
      again: null,
      next: null,
    });
    expect(mapProgramEnd(null)).toBeNull();
    expect(mapProgramEnd(undefined)).toBeNull();
  });

  it('finds the one line the server marks, and none when no lift ended stronger', () => {
    const end = mapProgramEnd(starterEndView())!;
    expect(endHeadline(end)?.exerciseName).toBe('Goblet squat');
    const none: ProgramEnd = {
      ...end,
      lines: end.lines.map((line) => ({ ...line, headline: false })),
    };
    expect(endHeadline(none)).toBeNull();
    expect(endHeadline({ ...end, lines: [] })).toBeNull();
  });

  describe('a lift’s first numbers against its last (L285)', () => {
    const words = (
      overrides: Parameters<typeof endLine>[0] = {},
      firstWorkoutOn: string | null = '2026-09-03',
      today = TODAY,
    ) => {
      const end = mapProgramEnd(starterEndView({ lines: [endLine(overrides)], firstWorkoutOn }))!;
      return endLineWords(end.lines[0], end, today, 'en-US');
    };

    it('says “on day 1” and “today” when the first mark is the run’s first day and the last is today’s', () => {
      expect(words()).toBe(`${nb('8 kg × 10')} on ${nb('day 1')}, ${nb('14 kg × 10')} today`);
    });

    it('names the first day when the lift was first done after the run’s first workout', () => {
      expect(words({ first: { on: '2026-09-07', repetitions: 10, load: 8 } })).toBe(
        `${nb('8 kg × 10')} on ${nb('Mon 7 Sep')}, ${nb('14 kg × 10')} today`,
      );
    });

    it('names the last day when the lift was last done before today', () => {
      expect(words({ last: { on: '2026-09-17', repetitions: 10, load: 14 } })).toBe(
        `${nb('8 kg × 10')} on ${nb('day 1')}, ${nb('14 kg × 10')} on ${nb('Thu 17 Sep')}`,
      );
      expect(
        words({
          first: { on: '2026-09-07', repetitions: 10, load: 8 },
          last: { on: '2026-09-17', repetitions: 10, load: 14 },
        }),
      ).toBe(
        `${nb('8 kg × 10')} on ${nb('Mon 7 Sep')}, ${nb('14 kg × 10')} on ${nb('Thu 17 Sep')}`,
      );
      // A day of another year carries its year, as Today writes one.
      expect(
        words(
          {
            first: { on: '2025-12-30', repetitions: 10, load: 8 },
            last: { on: '2026-01-02', repetitions: 10, load: 14 },
          },
          '2025-12-29',
          '2026-01-04',
        ),
      ).toBe(
        `${nb('8 kg × 10')} on ${nb('30 Dec 2025')}, ${nb('14 kg × 10')} on ${nb('Fri 2 Jan')}`,
      );
    });

    it('says each set in the unit lifted, never converted', () => {
      expect(words({ first: { on: '2026-09-03', repetitions: 8, load: 102.5 } })).toBe(
        `${nb('102.5 kg × 8')} on ${nb('day 1')}, ${nb('14 kg × 10')} today`,
      );
      expect(
        words({
          unit: 'Pound',
          first: { on: '2026-09-03', repetitions: 10, load: '20' },
          last: { on: TODAY, repetitions: 10, load: '30' },
        }),
      ).toBe(`${nb('20 lb × 10')} on ${nb('day 1')}, ${nb('30 lb × 10')} today`);
    });

    it('says a lift with no weight by its reps', () => {
      expect(
        words({
          unit: null,
          first: { on: '2026-09-03', repetitions: 12, load: null },
          last: { on: TODAY, repetitions: 15, load: null },
        }),
      ).toBe(`${nb('12 reps')} on ${nb('day 1')}, ${nb('15 reps')} today`);
      expect(
        words({
          unit: null,
          first: { on: '2026-09-03', repetitions: 1, load: null },
          last: { on: TODAY, repetitions: 3, load: null },
        }),
      ).toBe(`${nb('1 rep')} on ${nb('day 1')}, ${nb('3 reps')} today`);
    });

    it('gives a lighter last as it is', () => {
      expect(
        words({
          last: { on: TODAY, repetitions: 10, load: 6 },
          stronger: false,
        }),
      ).toBe(`${nb('8 kg × 10')} on ${nb('day 1')}, ${nb('6 kg × 10')} today`);
    });
  });

  it('counts {Coach}’s weeks in words from two to twelve, in figures beyond, and one week as this week (L286)', () => {
    expect(endCoachSentence(1, 'en-US')).toBe('These moves were new this week. Now they’re yours.');
    expect(endCoachSentence(2, 'en-US')).toBe(
      'Two weeks ago these moves were new. Now they’re yours.',
    );
    expect(endCoachSentence(3, 'en-US')).toBe(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    expect(endCoachSentence(12, 'en-US')).toBe(
      'Twelve weeks ago these moves were new. Now they’re yours.',
    );
    expect(endCoachSentence(13, 'en-US')).toBe(
      '13 weeks ago these moves were new. Now they’re yours.',
    );
    expect(endCoachSentence(null, 'en-US')).toBeNull();
  });
});

/** The trainee fix plan's CX22c: a finished house program's rows on Training, and the way back into it. */
describe('a program’s rows and the way back into it (CX22c)', () => {
  /** The row with its no-break spaces read as spaces; the one test below pins where they stand. */
  const plain = (words: string) => words.replace(/\u00a0/g, ' ');
  const programEnd = (lines: Parameters<typeof endLine>[0][]) =>
    mapProgramEnd(
      starterEndView({
        kind: 'Program',
        name: 'Strength Base 1',
        lines: lines.map((line) => endLine(line)),
      }),
    )!;

  it('names the last day, even today’s, and keeps "on day 1" where it is true', () => {
    const end = programEnd([{}]);
    expect(plain(endRowWords(end.lines[0], end, TODAY, 'en-GB'))).toBe(
      '8 kg × 10 on day 1, 14 kg × 10 on Sun 20 Sep',
    );
    const later = programEnd([{ first: { on: '2026-09-06', repetitions: 10, load: 8 } }]);
    expect(plain(endRowWords(later.lines[0], later, TODAY, 'en-GB'))).toBe(
      '8 kg × 10 on Sun 6 Sep, 14 kg × 10 on Sun 20 Sep',
    );
  });

  it('adds the best when the server sends one, and writes a lighter last as it is', () => {
    const best = programEnd([
      {
        exerciseName: 'Back Squat',
        first: { on: '2026-09-03', repetitions: 5, load: 70 },
        last: { on: '2026-09-17', repetitions: 5, load: 65 },
        best: { on: '2026-09-14', repetitions: 5, load: 80 },
        stronger: false,
      },
    ]);
    expect(plain(endRowWords(best.lines[0], best, TODAY, 'en-GB'))).toBe(
      '70 kg × 5 on day 1, 65 kg × 5 on Thu 17 Sep · best 80 kg × 5',
    );
  });

  it('keeps each set, a day and the best whole when a narrow row wraps', () => {
    const best = programEnd([{ best: { on: '2026-09-10', repetitions: 10, load: 16 } }]);
    expect(endRowWords(best.lines[0], best, TODAY, 'en-GB')).toBe(
      `${nb('8 kg × 10')} on ${nb('day 1')}, ${nb('14 kg × 10')} on ${nb('Sun 20 Sep')} · ${nb('best 16 kg × 10')}`,
    );
  });

  it('writes each set in the unit lifted, and reps alone with no weight', () => {
    const pounds = programEnd([
      {
        unit: 'Pound',
        first: { on: '2026-09-03', repetitions: 5, load: 135 },
        last: { on: '2026-09-17', repetitions: 5, load: 155.5 },
      },
    ]);
    expect(plain(endRowWords(pounds.lines[0], pounds, TODAY, 'en-GB'))).toBe(
      '135 lb × 5 on day 1, 155.5 lb × 5 on Thu 17 Sep',
    );
    const reps = programEnd([
      {
        exerciseName: 'Push-up',
        unit: null,
        first: { on: '2026-09-03', repetitions: 8, load: null },
        last: { on: '2026-09-17', repetitions: 12, load: null },
        best: { on: '2026-09-10', repetitions: 14, load: null },
      },
    ]);
    expect(plain(endRowWords(reps.lines[0], reps, TODAY, 'en-GB'))).toBe(
      '8 reps on day 1, 12 reps on Thu 17 Sep · best 14 reps',
    );
  });

  it('words the way back, and names it with the program', () => {
    expect(runAgainWords()).toBe('Run it again, heavier');
    expect(runAgainName('Strength Base 1')).toBe('Run Strength Base 1 again, heavier');
  });
});
