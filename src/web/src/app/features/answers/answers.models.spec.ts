import { describe, expect, it } from 'vitest';
import type { TraineeAnswers } from '../../core/api/api.models';
import {
  answerChanged,
  anyAnswerKept,
  chosenDaysWords,
  daysAnswerWords,
  daysAWeekWords,
  EXPERIENCES,
  experienceWords,
  goalAim,
  GOALS,
  goalChoiceWords,
  notAnsweredYet,
  PLACES,
  placeWhere,
  placeWords,
  programKeepsRunning,
  questionWords,
  theirAnswerRows,
  toChangeRequest,
  toFirstRun,
  toPreviewRequest,
  withAnswer,
  yourAnswerRows,
} from './answers.models';

const LOCALE = 'en';

const NONE: TraineeAnswers = {
  experience: null,
  place: null,
  days: [],
  daysPerWeek: null,
  daysPerWeekNotSure: false,
  goal: null,
};

describe('a trainee’s answers in words (CX13b)', () => {
  it('words every code as the questions list them, in their order', () => {
    expect(EXPERIENCES.map(experienceWords)).toEqual([
      'Never, or not for years',
      'Under a year',
      'One to three years',
      'More than three years',
    ]);
    expect(PLACES.map(placeWords)).toEqual([
      'A gym',
      'At home, with dumbbells',
      'At home, with nothing',
    ]);
    expect(GOALS.map(goalChoiceWords)).toEqual([
      'Lose fat',
      'Build muscle',
      'Get stronger',
      'Feel fitter',
    ]);
  });

  it('words the place and the goal as a sentence about the person reads them', () => {
    expect(PLACES.map(placeWhere)).toEqual([
      'At a gym',
      'At home, with dumbbells',
      'At home, with nothing',
    ]);
    expect(GOALS.map(goalAim)).toEqual([
      'To lose fat',
      'To build muscle',
      'To get stronger',
      'To feel fitter',
    ]);
  });

  it('names the days chosen in the house’s week order, and all seven as Every day', () => {
    expect(chosenDaysWords(['Saturday', 'Thursday'], 'Monday', LOCALE)).toBe('Thu, Sat');
    expect(chosenDaysWords(['Monday', 'Wednesday', 'Friday'], 'Monday', LOCALE)).toBe(
      'Mon, Wed, Fri',
    );
    // A house week from Saturday puts Saturday first.
    expect(chosenDaysWords(['Monday', 'Saturday'], 'Saturday', LOCALE)).toBe('Sat, Mon');
    // Monday first when the week's first day is not known.
    expect(chosenDaysWords(['Saturday', 'Monday'], null, LOCALE)).toBe('Mon, Sat');
    expect(
      chosenDaysWords(
        ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        'Saturday',
        LOCALE,
      ),
    ).toBe('Every day');
  });

  it('reads the days a week as kept: the days, a count alone, the mark, or nothing', () => {
    expect(
      daysAnswerWords(
        { ...NONE, days: ['Thursday', 'Saturday'], daysPerWeek: 2 },
        'Monday',
        LOCALE,
      ),
    ).toBe('Thu, Sat');
    expect(daysAnswerWords({ ...NONE, daysPerWeek: 3 }, 'Monday', LOCALE)).toBe('3 days a week');
    expect(daysAnswerWords({ ...NONE, daysPerWeekNotSure: true }, 'Monday', LOCALE)).toBe(
      'Not sure yet',
    );
    expect(daysAnswerWords(NONE, 'Monday', LOCALE)).toBeNull();
    expect(daysAWeekWords(7, LOCALE)).toBe('7 days a week');
  });

  it('knows whether any answer is kept, the mark among them', () => {
    expect(anyAnswerKept(NONE)).toBe(false);
    expect(anyAnswerKept({ ...NONE, daysPerWeekNotSure: true })).toBe(true);
    expect(anyAnswerKept({ ...NONE, daysPerWeek: 4 })).toBe(true);
    expect(anyAnswerKept({ ...NONE, days: ['Monday', 'Friday'], daysPerWeek: 2 })).toBe(true);
    expect(anyAnswerKept({ ...NONE, experience: 'UnderAYear' })).toBe(true);
    expect(anyAnswerKept({ ...NONE, place: 'HomeWithNothing' })).toBe(true);
    expect(anyAnswerKept({ ...NONE, goal: 'BuildMuscle' })).toBe(true);
  });

  it('lists the staff’s rows: where they train only once kept, and nothing missing given words', () => {
    expect(
      theirAnswerRows(
        {
          experience: 'OneToThreeYears',
          place: 'HomeWithNothing',
          days: ['Tuesday', 'Friday'],
          daysPerWeek: 2,
          daysPerWeekNotSure: false,
          goal: 'BuildMuscle',
        },
        'Monday',
        LOCALE,
      ),
    ).toEqual([
      { key: 'experience', label: 'Trained', value: 'One to three years' },
      { key: 'place', label: 'Trains', value: 'At home, with nothing' },
      { key: 'days', label: 'Days', value: 'Tue, Fri' },
      { key: 'goal', label: 'Wants', value: 'To build muscle' },
    ]);
    expect(theirAnswerRows(NONE, 'Monday', LOCALE)).toEqual([
      { key: 'experience', label: 'Trained', value: null },
      { key: 'days', label: 'Days', value: null },
      { key: 'goal', label: 'Wants', value: null },
    ]);
    expect(notAnsweredYet()).toBe('Not answered yet');
  });
});

describe('Your answers (CX13b2)', () => {
  const KEPT: TraineeAnswers = {
    experience: 'UnderAYear',
    place: null,
    days: ['Thursday', 'Saturday'],
    daysPerWeek: 2,
    daysPerWeekNotSure: false,
    goal: 'LoseFat',
  };
  const OPTIONS = {
    placeAsked: false,
    unit: null,
    weekStartsOn: 'Monday',
    locale: LOCALE,
  } as const;

  it('asks each question in the coachless plan’s words, the plates in CX01’s', () => {
    expect((['experience', 'place', 'days', 'goal', 'unit'] as const).map(questionWords)).toEqual([
      'How long have you trained?',
      'Where will you train?',
      'Which days suit you?',
      'What do you want most?',
      'Your gym’s plates: kg or lb',
    ]);
  });

  it('lists each answer with its words, what it is used for and its Change, the plates last', () => {
    expect(yourAnswerRows(KEPT, { ...OPTIONS, unit: 'Kilogram' })).toEqual([
      {
        key: 'experience',
        label: 'You’ve trained',
        value: 'Under a year',
        use: 'Used to pick your program',
        changeName: 'how long you’ve trained',
      },
      {
        key: 'days',
        label: 'Your days',
        value: 'Thu, Sat',
        use: 'Used for your week and reminders',
        changeName: 'your days',
      },
      {
        key: 'goal',
        label: 'You want',
        value: 'To lose fat',
        use: 'Used to explain your program',
        changeName: 'what you want',
      },
      {
        key: 'unit',
        label: 'Your gym’s plates',
        value: 'kg',
        use: 'Body weight and lifting weights start in this unit. You can switch inside a workout.',
        changeName: 'your gym’s plates',
      },
    ]);
  });

  it('says the goal explains the plate too where Food holds the plate guide (CX17c item 10)', () => {
    const goal = (plateGuide: boolean) =>
      yourAnswerRows(KEPT, { ...OPTIONS, plateGuide }).find((row) => row.key === 'goal')?.use;
    expect(goal(true)).toBe('Used to explain your program and your plate');
    expect(goal(false)).toBe('Used to explain your program');
  });

  it('leaves what is not given empty, and says the plates are asked at the first weighted set', () => {
    const rows = yourAnswerRows(NONE, OPTIONS);
    expect(rows.map((row) => [row.key, row.value])).toEqual([
      ['experience', null],
      ['days', null],
      ['goal', null],
      ['unit', 'Not chosen yet'],
    ]);
    expect(rows[3].use).toBe('Asked at your first weighted set');
    expect(yourAnswerRows(NONE, { ...OPTIONS, unit: 'Pound' })[3].value).toBe('lb');
  });

  it('shows where they train only while it is asked or kept', () => {
    const keys = (answers: TraineeAnswers, placeAsked: boolean) =>
      yourAnswerRows(answers, { ...OPTIONS, placeAsked }).map((row) => row.key);
    expect(keys(KEPT, false)).not.toContain('place');
    expect(keys(KEPT, true)).toEqual(['experience', 'place', 'days', 'goal', 'unit']);
    const atHome = yourAnswerRows({ ...KEPT, place: 'HomeWithDumbbells' }, OPTIONS);
    expect(atHome[1]).toEqual({
      key: 'place',
      label: 'Where you train',
      value: 'At home, with dumbbells',
      use: 'Used to pick your program’s moves',
      changeName: 'where you train',
    });
    expect(yourAnswerRows({ ...KEPT, place: 'Gym' }, OPTIONS)[1].value).toBe('At a gym');
  });

  it('reads a count alone and the mark on the days’ row, each with its Change', () => {
    const days = (answers: TraineeAnswers) =>
      yourAnswerRows(answers, OPTIONS).find((row) => row.key === 'days')!;
    expect(days({ ...NONE, daysPerWeek: 3 }).value).toBe('3 days a week');
    expect(days({ ...NONE, daysPerWeekNotSure: true }).value).toBe('Not sure yet');
    expect(days({ ...NONE, daysPerWeekNotSure: true }).changeName).toBe('your days');
  });

  it('lays one answer over the rest; two days or more replace a count or the mark, fewer keep it', () => {
    const count = { ...NONE, daysPerWeek: 3, goal: 'GetStronger' as const };
    expect(withAnswer(count, 'days', { ...NONE, days: ['Monday', 'Friday'] })).toEqual({
      ...count,
      days: ['Monday', 'Friday'],
      daysPerWeek: 2,
      daysPerWeekNotSure: false,
    });
    expect(withAnswer(count, 'days', { ...NONE, days: ['Monday'] })).toBe(count);
    const mark = { ...NONE, daysPerWeekNotSure: true };
    expect(withAnswer(mark, 'days', { ...NONE, days: ['Tuesday', 'Thursday'] })).toMatchObject({
      days: ['Tuesday', 'Thursday'],
      daysPerWeekNotSure: false,
    });
    expect(withAnswer(KEPT, 'goal', { ...NONE, goal: 'BuildMuscle' })).toEqual({
      ...KEPT,
      goal: 'BuildMuscle',
    });
    expect(withAnswer(KEPT, 'experience', { ...KEPT, experience: 'MoreThanThreeYears' })).toEqual({
      ...KEPT,
      experience: 'MoreThanThreeYears',
    });
  });

  it('knows a change from the same answer, the days as a set', () => {
    expect(answerChanged(KEPT, 'goal', KEPT)).toBe(false);
    expect(answerChanged(KEPT, 'goal', { ...KEPT, goal: 'FeelFitter' })).toBe(true);
    expect(answerChanged(KEPT, 'days', { ...KEPT, days: ['Saturday', 'Thursday'] })).toBe(false);
    expect(answerChanged(KEPT, 'days', { ...KEPT, days: ['Thursday', 'Sunday'] })).toBe(true);
    expect(answerChanged({ ...NONE, daysPerWeek: 3 }, 'days', NONE)).toBe(false);
  });

  it('sends the answers as they stand: the days, else a count alone, else the mark, with the version', () => {
    expect(toChangeRequest(KEPT, 7)).toEqual({
      experience: 'UnderAYear',
      place: null,
      days: ['Thursday', 'Saturday'],
      daysPerWeek: null,
      daysPerWeekNotSure: null,
      goal: 'LoseFat',
      version: 7,
    });
    expect(toChangeRequest({ ...NONE, daysPerWeek: 4 }, 3)).toMatchObject({
      days: null,
      daysPerWeek: 4,
      daysPerWeekNotSure: null,
    });
    expect(toChangeRequest({ ...NONE, daysPerWeekNotSure: true }, 3)).toMatchObject({
      days: null,
      daysPerWeek: null,
      daysPerWeekNotSure: true,
    });
    expect(toChangeRequest(NONE, 1)).toEqual({
      experience: null,
      place: null,
      days: null,
      daysPerWeek: null,
      daysPerWeekNotSure: null,
      goal: null,
      version: 1,
    });
  });

  it('reads the reveal only with whole answers, the place while it is needed', () => {
    expect(toPreviewRequest(KEPT, false)).toEqual({
      experience: 'UnderAYear',
      place: null,
      days: ['Thursday', 'Saturday'],
      goal: 'LoseFat',
    });
    expect(toPreviewRequest(KEPT, true)).toBeNull();
    expect(toPreviewRequest({ ...KEPT, place: 'Gym' }, true)).toMatchObject({ place: 'Gym' });
    expect(toPreviewRequest({ ...KEPT, days: [], daysPerWeek: 3 }, false)).toBeNull();
    expect(toPreviewRequest({ ...KEPT, goal: null }, false)).toBeNull();
    expect(toPreviewRequest({ ...KEPT, experience: null }, false)).toBeNull();
  });

  it('names another program for after the one that keeps running', () => {
    expect(programKeepsRunning('Strength Base 1')).toBe(
      'Your program keeps running. Strength Base 1 is on Programs for after it.',
    );
  });

  it('owns the first run’s read with its numbers as numbers', () => {
    const program = {
      listingId: 'l-1',
      name: 'Full Body Starter',
      startsHere: true,
      readsMaxes: false,
      sessionsAWeek: '2',
    };
    const read = toFirstRun({
      due: false,
      mayRun: true,
      ended: true,
      following: { followId: 'f-1', listingId: 'l-1', name: 'Full Body Starter' },
      askPlace: false,
      today: '2026-10-10',
      weekStartsOn: 'Monday',
      startsOn: null,
      freeStarter: program,
      matches: [{ experience: 'UnderAYear', place: null, program }],
      rule: 'StarterMatch',
      ruleVersion: '1.0',
      version: '9',
      answers: {
        experience: 'UnderAYear',
        place: null,
        days: ['Thursday', 'Saturday'],
        daysPerWeek: '2',
        daysPerWeekNotSure: false,
        goal: null,
      },
    });
    expect(read.version).toBe(9);
    expect(read.freeStarter?.sessionsAWeek).toBe(2);
    expect(read.matches[0].program?.sessionsAWeek).toBe(2);
    expect(read.answers.daysPerWeek).toBe(2);
    expect(read.following?.listingId).toBe('l-1');
  });
});
