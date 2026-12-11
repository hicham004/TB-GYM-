import { describe, expect, it } from 'vitest';
import type { HouseProgramView } from '../../core/api/generated';
import {
  HOUSE_TODAY,
  homeStarter,
  houseProgram,
  houseProgramPageView,
  powerbuilding,
  secondBlock,
  starterProgram,
} from '../../../testing/house-program-fixtures';
import {
  fromCoachHeading,
  laterWeeksLine,
  nextBlock,
  pageQuestions,
  pageWeekBar,
  starterToName,
  toHouseProgramPage,
  weekSetsLine,
  type QuestionFacts,
} from './house-program-page.models';
import { toHouseProgram } from './house-programs.models';

const LOCALE = 'en-GB';
const page = (overrides: Parameters<typeof houseProgramPageView>[0] = {}) =>
  toHouseProgramPage(houseProgramPageView(overrides), LOCALE)!;
const program = (overrides: Partial<HouseProgramView> = {}) =>
  toHouseProgram(houseProgram(overrides));

/** The six answers for a program, the shelf as told: unread unless given. */
const answers = (
  facts: Partial<Omit<QuestionFacts, 'program'>> & { program?: Partial<HouseProgramView> } = {},
) => {
  const questions = pageQuestions({
    program: program(facts.program ?? {}),
    shelf: facts.shelf ?? null,
  });
  return Object.fromEntries(questions.map((question) => [question.key, question]));
};

describe('a program’s page read (CX20b7, on CX20a5’s read)', () => {
  it('maps the shelf’s item, the house’s day and week 1 in full', () => {
    const read = page();
    expect(read.today).toBe(HOUSE_TODAY);
    expect(read.weekStartsOn).toBe('Monday');
    expect(read.program.name).toBe('Strength Base 1');
    expect(read.program.firstWeekDays).toEqual([HOUSE_TODAY, '2026-11-17']);
    expect(read.days.map((day) => day.name)).toEqual(['Day A', 'Day B']);
    expect(read.days[1].note).toBe('Same lifts, a touch heavier than Day A.');
    expect(read.laterWeeks).toBe('SameLiftsHeavier');
    expect(read.tryDay).toMatchObject({ name: 'Day A', triedOn: null, workout: null });
  });

  it('reads each move as the page before a session does', () => {
    const [squat, row] = page().days[0].moves;
    expect(squat).toMatchObject({
      name: 'Back squat',
      sets: '3 × 5 + 1 warm-up set · rest 3:00',
      couldLift: 'Pick a weight you could lift about 7 times.',
      mediaAssetIds: ['00000000-0000-4000-8000-00000000ad11'],
      instructions: 'Bar on your upper back.\nSit down between your heels.',
    });
    expect(row).toMatchObject({ name: 'Barbell row', mediaAssetIds: [], instructions: null });
  });

  it('says one “could lift” line under a day whose moves share one number, and none on each move', () => {
    const [dayA, dayB] = page().days;
    expect(dayA.lede).toBeNull();
    expect(dayB.lede).toBe('Pick weights you could lift about 10 times.');
    expect(dayB.moves.map((move) => move.couldLift)).toEqual([null, null]);
  });

  it('explains the first move in use’s sets once', () => {
    expect(weekSetsLine(page().days)).toBe(
      '3 × 5: lift it 5 times, rest, then do that twice more.',
    );
    const out = houseProgramPageView();
    out.weekOne[0].exercises[0] = { ...out.weekOne[0].exercises[0], inUse: false };
    expect(weekSetsLine(toHouseProgramPage(out, LOCALE)!.days)).toBe(
      '2 × 8–12: lift it 8 to 12 times, rest, then 8 to 12 more.',
    );
    const noReps = houseProgramPageView();
    noReps.weekOne[0].exercises[0].guide.repetitionsLow = null;
    noReps.weekOne[0].exercises[0].guide.repetitionsHigh = null;
    expect(weekSetsLine(toHouseProgramPage(noReps, LOCALE)!.days)).toBeNull();
    expect(weekSetsLine([])).toBeNull();
  });

  it('is null while Training is closed', () => {
    expect(
      toHouseProgramPage(
        houseProgramPageView({
          isAllowed: false,
          accessReason: 'Blocked',
          today: null,
          program: null,
          weekOne: [],
          tryDay: null,
        }),
        LOCALE,
      ),
    ).toBeNull();
  });
});

describe('the later weeks (L223)', () => {
  it('says each answer under “Weeks 2 to {n}”', () => {
    expect(laterWeeksLine(4, 'SameLiftsHeavier')).toEqual({
      heading: 'Weeks 2 to 4',
      sentence: 'The same lifts, a little heavier each week.',
    });
    expect(laterWeeksLine(6, 'SameLifts')).toEqual({
      heading: 'Weeks 2 to 6',
      sentence: 'The same lifts.',
    });
    expect(laterWeeksLine(3, 'Changes')).toEqual({
      heading: 'Weeks 2 to 3',
      sentence: 'They are on Training once you start it.',
    });
    expect(laterWeeksLine(5, null)?.sentence).toBe('They are on Training once you start it.');
  });

  it('says “Week 2” for two weeks, and nothing for one', () => {
    expect(laterWeeksLine(2, 'SameLifts')?.heading).toBe('Week 2');
    expect(laterWeeksLine(1, null)).toBeNull();
    expect(laterWeeksLine(1, 'SameLifts')).toBeNull();
  });
});

describe('the week on the bar (L225)', () => {
  const days = [{ name: 'Day A' }, { name: 'Day B' }];

  it('puts each session’s letter on the weekday its date falls on, with its caption', () => {
    const bar = pageWeekBar(program(), days, null, LOCALE)!;
    // Sat 14 and Tue 17 Nov.
    expect(bar.sessions).toEqual({ Saturday: 'A', Tuesday: 'B' });
    expect(bar.chosen).toEqual(['Saturday', 'Tuesday']);
    expect(bar.planned).toBe(2);
    expect(bar.caption).toBe('Its days if you start today.');
    expect(bar.spoken).toEqual(['Saturday: Day A', 'Tuesday: Day B']);
    expect(pageWeekBar(program({ followsOwnDays: true }), days, null, LOCALE)?.caption).toBe(
      'Your days.',
    );
  });

  it('reads a start-here program’s caption from the same field', () => {
    const starter = toHouseProgram(starterProgram({ followsOwnDays: true }));
    const three = [{ name: 'Day A' }, { name: 'Day B' }, { name: 'Day C' }];
    expect(pageWeekBar(starter, three, null, LOCALE)?.caption).toBe('Your days.');
    expect(pageWeekBar(toHouseProgram(starterProgram()), three, null, LOCALE)?.caption).toBe(
      'Its days if you start today.',
    );
  });

  it('is left out where it could not draw the week truly', () => {
    // No days in the read.
    expect(pageWeekBar(program({ firstWeekDays: [] }), days, null, LOCALE)).toBeNull();
    // Two sessions on one weekday (a program with two sessions on one day).
    expect(
      pageWeekBar(program({ firstWeekDays: [HOUSE_TODAY, HOUSE_TODAY] }), days, null, LOCALE),
    ).toBeNull();
    // A week later, on the same weekday.
    expect(
      pageWeekBar(program({ firstWeekDays: [HOUSE_TODAY, '2026-11-21'] }), days, null, LOCALE),
    ).toBeNull();
    // Dates that run past seven days (a starter's last sessions waiting for the next week).
    expect(
      pageWeekBar(program({ firstWeekDays: [HOUSE_TODAY, '2026-11-22'] }), days, null, LOCALE),
    ).toBeNull();
    // Not one date a session.
    expect(pageWeekBar(program(), [{ name: 'Day A' }], null, LOCALE)).toBeNull();
  });

  it('is left out while the reader runs this program, and drawn while they run another', () => {
    const base = program();
    expect(pageWeekBar(base, days, { listingId: base.listingId }, LOCALE)).toBeNull();
    expect(pageWeekBar(base, days, { listingId: 'another' }, LOCALE)).not.toBeNull();
    expect(pageWeekBar(base, days, { listingId: null }, LOCALE)).not.toBeNull();
  });
});

describe('the words the house wrote (L222)', () => {
  it('stand under “From {Coach}”, or “About this program” with no coach named', () => {
    expect(fromCoachHeading('Joelle')).toBe('From Joelle');
    expect(fromCoachHeading(null)).toBe('About this program');
  });
});

describe('the six questions (L221)', () => {
  it('asks six, in the plan’s order, the third in the lead’s words (L229)', () => {
    const questions = pageQuestions({
      program: toHouseProgram(starterProgram()),
      shelf: null,
    });
    expect(questions.map((question) => question.title)).toEqual([
      'What if I miss a day?',
      'Can I stop?',
      'I’ve never done these lifts',
      'What if it’s too heavy?',
      'Can I do it at home?',
      'What comes after?',
    ]);
  });

  it('answers a missed day and a stop by the program’s kind', () => {
    const paid = answers();
    expect(paid['miss'].answer).toEqual([
      'Nothing locks. A session you missed stays on Training with “Do it now” until the program’s last day. The program still ends on the day it was set to end.',
    ]);
    expect(paid['stop'].answer).toEqual([
      'Yes. “Stop this program” is on Programs. Its sessions close that day and can’t be reopened, and everything you logged stays in your history. You can then start another program, or this one again from week 1, if it still fits the days left on your plan.',
    ]);
    const starter = answers({ program: starterProgram() });
    expect(starter['miss'].answer).toEqual([
      'Nothing locks. A session you miss stays on Today, and you can move it to another day.',
    ]);
    expect(starter['stop'].answer).toEqual([
      'Yes, from its card on Programs. Your workouts from it stay in your history, and you can start it again from week 1.',
    ]);
  });

  it('names the free starter to someone new, where the shelf holds one and this is not it', () => {
    const shelf = [starterProgram(), houseProgram(), secondBlock()].map(toHouseProgram);
    const first =
      'Week 1 above shows each move. Its name opens its demo and “How to do it” gives its steps, wherever TB Gym has them.';
    expect(answers({ shelf })['new'].answer).toEqual([
      first,
      'If lifting is new to you, start with Full Body Starter: it is free.',
    ]);
    // The starter itself, a shelf with none, and the shelf unread: the first sentence alone.
    expect(answers({ program: starterProgram(), shelf })['new'].answer).toEqual([first]);
    expect(
      answers({ shelf: [houseProgram(), powerbuilding()].map(toHouseProgram) })['new'].answer,
    ).toEqual([first]);
    expect(answers()['new'].answer).toEqual([first]);
  });

  it('names the starter at this program’s place where the shelf has one there', () => {
    const shelf = [starterProgram(), homeStarter(), houseProgram()].map(toHouseProgram);
    expect(starterToName({ program: program({ place: 'Home' }), shelf })).toBe('Home Starter');
    expect(starterToName({ program: program({ place: 'Gym' }), shelf })).toBe('Full Body Starter');
    expect(starterToName({ program: program({ place: null }), shelf })).toBe('Full Body Starter');
  });

  it('says a program with maxes can be typed lighter, and every program can be lifted lighter', () => {
    const lighter =
      'You log the weight you lifted, whatever the target says. If a set feels too heavy, go lighter.';
    expect(answers()['heavy'].answer).toEqual([
      'Its weights are worked out from the max you type, so type a little less if you aren’t sure.',
      lighter,
    ]);
    expect(answers({ program: { maxes: [] } })['heavy'].answer).toEqual([lighter]);
  });

  it('answers home by the listing’s place, then what it needs, and is left out with neither', () => {
    expect(
      answers({ program: { place: 'Home', equipment: ['Bodyweight'] } })['home'].answer,
    ).toEqual(['Yes, it is written for home.', 'What you need: no equipment']);
    expect(answers({ program: { place: 'Gym' } })['home'].answer).toEqual([
      'It is written for a gym.',
      'What you need: a barbell',
    ]);
    expect(answers({ program: { place: null } })['home'].answer).toEqual([
      'What you need: a barbell',
    ]);
    expect(answers({ program: { place: 'Gym', equipment: [] } })['home'].answer).toEqual([
      'It is written for a gym.',
    ]);
    expect(answers({ program: { place: null, equipment: [] } })['home']).toBeUndefined();
    expect(answers({ program: { place: null, equipment: ['Other'] } })['home']).toBeUndefined();
  });

  it('names the run’s next block where the shelf holds it', () => {
    const shelf = [houseProgram(), secondBlock()].map(toHouseProgram);
    expect(answers({ shelf })['after'].answer).toEqual([
      'Strength Base 2, block 2 of Strength Base. It opens once this block has run to its last day.',
    ]);
    expect(nextBlock({ program: program(), shelf })).toEqual({
      name: 'Strength Base 2',
      position: 2,
      run: 'Strength Base',
    });
  });

  it('else says it can run again, and a paid program’s start has to fit inside the plan', () => {
    const again = 'You can run it again from week 1, or choose another program on Programs.';
    const fit = 'Like every start, it has to fit inside your plan.';
    // The last block, a program in no run, and the shelf unread.
    const shelf = [houseProgram(), secondBlock()].map(toHouseProgram);
    expect(pageQuestions({ program: toHouseProgram(secondBlock()), shelf }).at(-1)?.answer).toEqual(
      [again, fit],
    );
    expect(
      answers({ program: { runName: null, runPosition: null }, shelf })['after'].answer,
    ).toEqual([again, fit]);
    expect(answers()['after'].answer).toEqual([again, fit]);
    expect(answers({ program: starterProgram() })['after'].answer).toEqual([again]);
  });
});
