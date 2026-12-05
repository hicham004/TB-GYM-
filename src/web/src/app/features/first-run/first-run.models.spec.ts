import { describe, expect, it } from 'vitest';
import type { TraineeExperience } from '../../core/api/api.models';
import type { FirstRunDaysFit, FirstRunLevelFit } from '../../core/api/generated';
import { firstRunView, paidChoice, starterChoice } from '../../../testing/first-run-fixtures';
import { homeStarter, starterProgram } from '../../../testing/house-program-fixtures';
import { toFirstRun } from '../answers/answers.models';
import { toHouseProgram } from '../training/house-programs.models';
import {
  byLine,
  counterWords,
  dayHeading,
  daysClause,
  daysFitOf,
  daysLine,
  endRefusalKind,
  followWords,
  goalLine,
  listingOf,
  movesLine,
  plannedPairs,
  pointedTo,
  questionsOf,
  readDayHeading,
  reasonWords,
  revealHomeLead,
  startLine,
  startToggleWords,
  startWithWords,
  stepFrom,
  stepsOf,
  weekdayOf,
  weekLetters,
  whyLine,
  wroteLine,
} from './first-run.models';

const LOCALE = 'en';
const STARTER = toFirstRun(firstRunView()).freeStarter!;
const TWO_SESSIONS = { ...STARTER, sessionsAWeek: 2 };

describe('the first run’s screens (CX13c)', () => {
  it('asks three questions while where they train is not asked, four once it is', () => {
    expect(questionsOf(false)).toEqual(['experience', 'days', 'goal']);
    expect(questionsOf(true)).toEqual(['experience', 'place', 'days', 'goal']);
    expect(stepsOf(false)).toEqual(['way', 'experience', 'days', 'goal', 'reveal']);
    expect(stepsOf(true)).toEqual(['way', 'experience', 'place', 'days', 'goal', 'reveal']);
  });

  it('reads the step from the address, the first screen for anything it does not know', () => {
    expect(stepFrom('days', false)).toBe('days');
    expect(stepFrom('reveal', true)).toBe('reveal');
    expect(stepFrom(null, false)).toBe('way');
    expect(stepFrom('nope', false)).toBe('way');
    // The place only while it is asked.
    expect(stepFrom('place', false)).toBe('way');
    expect(stepFrom('place', true)).toBe('place');
  });

  it('counts each question among them: "1 of 4", "2 of 3"', () => {
    expect(counterWords('experience', true)).toBe('1 of 4');
    expect(counterWords('goal', true)).toBe('4 of 4');
    expect(counterWords('days', false)).toBe('2 of 3');
  });

  it('says "four" or "three", with the coach’s name or TB Gym’s', () => {
    expect(followWords(true, 'Rami')).toBe('Four questions, then Rami’s program for you. Free.');
    expect(followWords(false, 'Rami')).toBe('Three questions, then Rami’s program for you. Free.');
    expect(followWords(true, null)).toBe('Four questions, then TB Gym’s program for you. Free.');
    expect(followWords(false, null)).toBe('Three questions, then TB Gym’s program for you. Free.');
  });
});

describe('what each answer changes under the bar (CX13c)', () => {
  it('points an experience at the matches’ program, a gym’s before a place is picked, the free starter where none', () => {
    const run = toFirstRun(firstRunView());
    expect(pointedTo(run, null, null)).toBeNull();
    expect(pointedTo(run, 'UnderAYear', null)?.name).toBe('Full Body Starter');
    expect(pointedTo(run, 'MoreThanThreeYears', null)?.name).toBe('Strength Base 1');

    const home = { ...starterChoice({ listingId: 'home', name: 'Home Starter' }) };
    const asked = toFirstRun(
      firstRunView({
        askPlace: true,
        matches: [
          { experience: 'UnderAYear', place: 'Gym', program: starterChoice() },
          { experience: 'UnderAYear', place: 'HomeWithNothing', program: home },
          { experience: 'UnderAYear', place: 'HomeWithDumbbells', program: null },
        ],
      }),
    );
    expect(pointedTo(asked, 'UnderAYear', null)?.name).toBe('Full Body Starter');
    expect(pointedTo(asked, 'UnderAYear', 'HomeWithNothing')?.name).toBe('Home Starter');
    expect(pointedTo(asked, 'UnderAYear', 'HomeWithDumbbells')?.name).toBe('Full Body Starter');
  });

  it('says Day A’s moves in one quiet line, from the programs read', () => {
    const programs = [toHouseProgram(starterProgram()), toHouseProgram(homeStarter())];
    expect(movesLine(listingOf(programs, starterProgram().listingId), LOCALE)).toBe(
      'Day A: Goblet squat and Push-up.',
    );
    expect(listingOf(programs, 'missing')).toBeNull();
    expect(listingOf(null, starterProgram().listingId)).toBeNull();
    expect(movesLine(null, LOCALE)).toBeNull();
    expect(movesLine(toHouseProgram(starterProgram({ sampleWeek: [] })), LOCALE)).toBeNull();
  });

  it('slides on a pair of plates a session, up to the days picked', () => {
    expect(plannedPairs(0, STARTER)).toBe(0);
    expect(plannedPairs(2, STARTER)).toBe(2);
    expect(plannedPairs(5, STARTER)).toBe(3);
    expect(plannedPairs(4, null)).toBe(4);
  });

  it('says what one, two and three days do against the program’s sessions', () => {
    expect(daysLine([], STARTER, 'Monday', LOCALE)).toBe('');
    expect(daysLine(['Thursday'], TWO_SESSIONS, 'Monday', LOCALE)).toBe(
      'Full Body Starter is 2 days a week. Can you find a second day?',
    );
    expect(daysLine(['Saturday', 'Thursday'], TWO_SESSIONS, 'Monday', LOCALE)).toBe(
      'Thursday and Saturday. Two is enough to start; you can move them any week.',
    );
    expect(daysLine(['Monday', 'Thursday', 'Saturday'], TWO_SESSIONS, 'Monday', LOCALE)).toBe(
      'Full Body Starter has 2 sessions a week. Your other days can be workouts of your own.',
    );
    // Two days for a three-session program: another day is asked for, and the house's week orders the days.
    expect(daysLine(['Thursday', 'Saturday'], STARTER, 'Monday', LOCALE)).toBe(
      'Full Body Starter is 3 days a week. Can you find another day?',
    );
    expect(daysLine(['Friday', 'Monday', 'Wednesday'], STARTER, 'Monday', LOCALE)).toBe(
      'Monday, Wednesday, and Friday. You can move them any week.',
    );
    expect(daysLine(['Monday', 'Saturday', 'Sunday'], STARTER, 'Saturday', LOCALE)).toBe(
      'Saturday, Sunday, and Monday. You can move them any week.',
    );
    // No program named: two days at least, then the days read back.
    expect(daysLine(['Monday'], null, 'Monday', LOCALE)).toBe(
      'Pick a second day: two days at least.',
    );
    expect(daysLine(['Monday', 'Friday'], null, 'Monday', LOCALE)).toBe(
      'Monday and Friday. You can move them any week.',
    );
  });
});

describe('the reveal’s words (CX13c)', () => {
  it('starts today, tomorrow or on a later day, as TB Gym writes days', () => {
    expect(startLine('2026-12-02', '2026-12-02', LOCALE)).toBe('Starts today, Wed 2 Dec');
    expect(startLine('2026-12-03', '2026-12-02', LOCALE)).toBe('Starts tomorrow, Thu 3 Dec');
    expect(startLine('2026-12-05', '2026-12-02', LOCALE)).toBe('Starts Sat 5 Dec');
    expect(startLine('2027-01-02', '2026-12-31', LOCALE)).toBe('Starts 2 Jan 2027');
  });

  it('chalks each session’s letter under its weekday and heads each day with it', () => {
    expect(weekdayOf('2026-12-03')).toBe('Thursday');
    expect(weekdayOf('2026-12-06')).toBe('Sunday');
    expect(
      weekLetters([
        { letter: 'A', date: '2026-12-03' },
        { letter: 'B', date: '2026-12-05' },
      ]),
    ).toEqual({ Thursday: 'A', Saturday: 'B' });
    expect(dayHeading('A', '2026-12-03', LOCALE)).toBe('Day A · Thursday');
  });

  it('has a reason for every experience with each level fit, each true of every answer that gives it', () => {
    const table: [TraineeExperience, FirstRunLevelFit, string][] = [
      ['NeverOrNotForYears', 'Matched', 'you’re starting fresh'],
      ['NeverOrNotForYears', 'Below', 'you’re starting fresh'],
      ['UnderAYear', 'Matched', 'you’ve trained for under a year'],
      ['UnderAYear', 'Below', 'you’ve trained for under a year'],
      ['OneToThreeYears', 'Matched', 'you’ve trained for a year or more'],
      [
        'OneToThreeYears',
        'Below',
        'you’ve trained for a year or more, and it’s the nearest TB Gym has to your level for now',
      ],
      ['MoreThanThreeYears', 'Matched', 'you’ve trained for more than three years'],
      [
        'MoreThanThreeYears',
        'Below',
        'you’ve trained for more than three years, and it’s the nearest TB Gym has to your level for now',
      ],
    ];
    for (const [experience, fit, words] of table) {
      expect(reasonWords(experience, fit), `${experience} ${fit}`).toBe(words);
    }
  });

  it('has a days clause for every days fit', () => {
    const table: [FirstRunDaysFit, number, string | null][] = [
      ['Same', 2, 'it’s 2 days a week, as you chose'],
      ['Same', 1, 'it’s 1 day a week, as you chose'],
      ['Fewer', 3, 'it’s 3 days a week, more than you chose'],
      ['More', 2, 'it leaves your other days for workouts of your own'],
      ['NotGiven', 2, null],
    ];
    for (const [fit, days, words] of table) expect(daysClause(fit, days), fit).toBe(words);
    expect(daysFitOf(2, 3)).toBe('Fewer');
    expect(daysFitOf(3, 3)).toBe('Same');
    expect(daysFitOf(4, 3)).toBe('More');
    expect(daysFitOf(0, 3)).toBe('NotGiven');
  });

  it('puts the why together, for the pick and for the free starter beside a pick that needs Pro', () => {
    expect(
      whyLine({ kind: 'pick', experience: 'NeverOrNotForYears', levelFit: 'Matched' }, 'Same', 2),
    ).toBe('Why this one: you’re starting fresh, and it’s 2 days a week, as you chose.');
    expect(
      whyLine({ kind: 'pick', experience: 'UnderAYear', levelFit: 'Matched' }, 'NotGiven', 2),
    ).toBe('Why this one: you’ve trained for under a year.');
    expect(whyLine({ kind: 'beside', pickName: paidChoice().name }, 'More', 3)).toBe(
      'Why this one: it’s free, while Strength Base 1 comes with Pro, and it leaves your other days for workouts of your own.',
    );
  });

  it('names the coach, or TB Gym’s coach while the card names nobody', () => {
    expect(byLine('Rami')).toBe('· by Rami');
    expect(byLine(null)).toBe('· by TB Gym’s coach');
    expect(wroteLine('Rami')).toBe('Rami wrote it for exactly that start.');
    expect(wroteLine(null)).toBe('TB Gym’s coach wrote it for exactly that start.');
  });

  it('has a line for each goal but feeling fitter', () => {
    expect(goalLine('LoseFat')).toBe('For losing fat, food matters as much as training.');
    expect(goalLine('BuildMuscle')).toBe(
      'Then every muscle twice a week, a little heavier each time.',
    );
    expect(goalLine('GetStronger')).toBe('Then the same moves, a little heavier each week.');
    expect(goalLine('FeelFitter')).toBeNull();
    expect(goalLine(null)).toBeNull();
  });

  it('knows the end’s refusals it answers in its own way', () => {
    expect(endRefusalKind('first_run_start_day')).toBe('start-day');
    expect(endRefusalKind('first_run_not_offered')).toBe('not-offered');
    expect(endRefusalKind('first_run_closed')).toBe('closed');
    expect(endRefusalKind('concurrency_conflict')).toBe('conflict');
    expect(endRefusalKind('idempotency_conflict')).toBe('key');
    expect(endRefusalKind('starter_followed')).toBe('other');
    expect(endRefusalKind(null)).toBe('other');
  });

  it('offers today while the week starts later and today is on offer, then the first day back (CX13c2)', () => {
    const later = { startsOn: '2026-12-03', startTodayApplies: true };
    expect(startToggleWords(later, '2026-12-02', null, LOCALE)).toBe('Start today instead');
    expect(
      startToggleWords({ ...later, startTodayApplies: false }, '2026-12-02', null, LOCALE),
    ).toBeNull();
    const today = { startsOn: '2026-12-02', startTodayApplies: false };
    expect(startToggleWords(today, '2026-12-02', '2026-12-03', LOCALE)).toBe(
      'Start on Thu 3 Dec instead',
    );
    expect(startToggleWords(today, '2026-12-02', '2026-12-05', LOCALE)).toBe(
      'Start on Sat 5 Dec instead',
    );
    // A week that starts today by the days chosen offers nothing else.
    expect(startToggleWords(today, '2026-12-02', null, LOCALE)).toBeNull();
    expect(startToggleWords(today, '2026-12-02', '2026-12-02', LOCALE)).toBeNull();
  });

  it('words the paid pick’s parts and the home ask’s line (CX13c2)', () => {
    expect(startWithWords('Full Body Starter')).toBe('Start with Full Body Starter, free');
    expect(readDayHeading('A')).toBe('Day A');
    expect(revealHomeLead()).toBe('Written for a gym. No home program yet.');
  });
});
