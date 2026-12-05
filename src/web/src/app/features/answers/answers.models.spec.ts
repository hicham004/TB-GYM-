import { describe, expect, it } from 'vitest';
import type { TraineeAnswers } from '../../core/api/api.models';
import {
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
  theirAnswerRows,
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
