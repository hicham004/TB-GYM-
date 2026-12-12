import { describe, expect, it } from 'vitest';
import type { HouseProgramView } from '../../core/api/generated';
import {
  BASE_1_LISTING,
  HOUSE_TODAY,
  homeStarter,
  houseProgram,
  houseProgramPageView,
  housePlansView,
  LAST_RUN_ID,
  ranBeforeProgram,
  powerbuilding,
  programMax,
  proPass,
  proPlusAsk,
  proPlusOffer,
  runningBlock,
  secondBlock,
  starterProgram,
} from '../../../testing/house-program-fixtures';
import { toHousePlans } from '../account/house-plans.models';
import {
  freePay,
  fromCoachHeading,
  laterWeeksLine,
  nextBlock,
  pageFoot,
  pageQuestions,
  pageTry,
  pageWeekBar,
  planBlock,
  ranBeforeLine,
  starterToName,
  toHouseProgramPage,
  weekSetsLine,
  type MaxReader,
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

// ---------- the price block, the foot and the try (CX20b8) ----------

const TRY_SESSION = '00000000-0000-4000-8000-000000005001';
const TRY_WORKOUT = '00000000-0000-4000-8000-00000000fa01';
const plans = (overrides: Parameters<typeof housePlansView>[0] = {}) =>
  toHousePlans(housePlansView(overrides));
const PRO_READY = {
  pass: proPass(),
  program: houseProgram({
    maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-12' })],
    canStart: true,
    refusal: null,
    lastStartDay: '2026-11-27',
  }),
};
const foot = (
  view: Parameters<typeof houseProgramPageView>[0] = {},
  facts: { plans?: ReturnType<typeof plans> | null; max?: MaxReader | null } = {},
) => {
  const read = page(view);
  return pageFoot(
    {
      page: read,
      plans: facts.plans === undefined ? plans() : facts.plans,
      max: facts.max ?? null,
      programs: [read.program],
    },
    LOCALE,
  );
};
const block = (
  view: Parameters<typeof houseProgramPageView>[0] = {},
  facts: { plans?: ReturnType<typeof plans> | null; max?: MaxReader | null } = {},
) =>
  planBlock(
    page(view),
    facts.plans === undefined ? plans() : facts.plans,
    facts.max ?? null,
    LOCALE,
  );

describe('planBlock, the price block (CX20b8)', () => {
  it('on Free says Pro, what it adds in Membership’s words, the shelf’s price line and the days to start, naming no seller', () => {
    const read = block(
      { startDaysOfferId: proPlusOffer().offerId, program: houseProgram({ startDays: 8 }) },
      { plans: plans({ asksOpen: false }) },
    );
    expect(read).toEqual({
      kind: 'free',
      heading: 'Pro',
      adds: 'Adds to Free: TB Gym’s programs, one at a time.',
      price: 'With Pro · USD 47.50 for 4 weeks · paying opens soon',
      days: 'With Pro for 4 weeks you have 8 days to start it.',
    });
    expect(JSON.stringify(read)).not.toMatch(/sold|seller/i);
    expect(block({}, { plans: plans({ plans: [] }) })).toMatchObject({
      price: 'With Pro · not on sale yet',
      days: null,
    });
  });

  it('with the plans unread says “With Pro” and leaves the rest out', () => {
    expect(block({}, { plans: null })).toEqual({
      kind: 'free',
      heading: 'Pro',
      adds: null,
      price: 'With Pro',
      days: null,
    });
  });

  it('under a Pro plan says when it ends and the day to start by, and on the program running no start day', () => {
    expect(block(PRO_READY)).toEqual({
      kind: 'pro',
      heading: 'Pro until Fri 11 Dec',
      startBy: 'Start by Fri 27 Nov. It has to end before your plan does.',
    });
    expect(
      block({
        ...PRO_READY,
        running: runningBlock({ listingId: BASE_1_LISTING }),
      }),
    ).toEqual({ kind: 'pro', heading: 'Pro until Fri 11 Dec', startBy: null });
  });

  it('on Max says why nothing is offered, on a start-here program too; a start-here program has no block otherwise', () => {
    expect(block({}, { max: { waiting: false } })).toEqual({ kind: 'max', waiting: false });
    expect(block({ program: starterProgram() }, { max: { waiting: true } })).toEqual({
      kind: 'max',
      waiting: true,
    });
    expect(block({ program: starterProgram() })).toBeNull();
    expect(block({ program: starterProgram(), pass: proPass() })).toBeNull();
  });
});

describe('pageTry, Day A’s try in four states (Q7 (a), L233, L239)', () => {
  const tried = (overrides: Partial<NonNullable<ReturnType<typeof page>['tryDay']>> = {}) =>
    pageTry(
      {
        sessionId: TRY_SESSION,
        name: 'Day A',
        triedOn: null,
        workout: null,
        ...overrides,
      },
      'Strength Base 1',
      HOUSE_TODAY,
      LOCALE,
    );

  it('offers “Try {session} free”, named with its program after its visible words', () => {
    expect(tried()).toEqual({
      kind: 'offer',
      sessionId: TRY_SESSION,
      label: 'Try Day A free',
      name: 'Try Day A free, Strength Base 1',
    });
    expect(tried({ name: 'Lower body' })).toMatchObject({ label: 'Try Lower body free' });
  });

  it('in progress says when it started, with the way to carry on', () => {
    expect(
      tried({
        triedOn: '2026-11-13',
        workout: { workoutExecutionId: TRY_WORKOUT, status: 'InProgress', startedOn: '2026-11-13' },
      }),
    ).toEqual({
      kind: 'in-progress',
      sessionId: TRY_SESSION,
      line: 'You started Day A on Fri 13 Nov.',
    });
  });

  it('finished says the day it was tried, with its workout', () => {
    expect(
      tried({
        triedOn: '2026-11-12',
        workout: { workoutExecutionId: TRY_WORKOUT, status: 'Completed', startedOn: '2026-11-12' },
      }),
    ).toEqual({ kind: 'done', workoutId: TRY_WORKOUT, line: 'You tried Day A on Thu 12 Nov.' });
  });

  it('held with no workout in the record says the session page’s own sentence', () => {
    const used = {
      kind: 'used',
      line: 'You tried Day A of Strength Base 1 already. The whole program comes with Pro.',
    };
    expect(tried({ triedOn: '2026-11-12' })).toEqual(used);
    expect(
      tried({
        triedOn: '2026-11-12',
        workout: { workoutExecutionId: TRY_WORKOUT, status: 'Discarded', startedOn: '2026-11-12' },
      }),
    ).toEqual(used);
    expect(pageTry(null, 'Strength Base 1', HOUSE_TODAY, LOCALE)).toBeNull();
  });
});

describe('freePay, what Free’s foot says of paying', () => {
  it('is Get Pro while asks are open, paying opens soon while closed, the ask while one waits, else nothing', () => {
    expect(freePay(plans())).toEqual({ kind: 'get-pro' });
    expect(freePay(plans({ asksOpen: false }))).toEqual({ kind: 'soon' });
    expect(freePay(plans({ asks: [proPlusAsk()] }))).toEqual({ kind: 'asked', plan: 'Pro' });
    expect(freePay(plans({ asks: [proPlusAsk({ state: 'MoneySent' })], plans: [] }))).toEqual({
      kind: 'asked',
      plan: 'Pro',
    });
    expect(freePay(plans({ asks: [proPlusAsk({ state: 'Closed' })] }))).toEqual({
      kind: 'get-pro',
    });
    expect(freePay(plans({ plans: [] }))).toEqual({ kind: 'none' });
    expect(freePay(null)).toEqual({ kind: 'none' });
  });
});

describe('pageFoot, the foot by state (CX20b8)', () => {
  const offer = {
    kind: 'offer',
    sessionId: TRY_SESSION,
    label: 'Try Day A free',
    name: 'Try Day A free, Strength Base 1',
  };

  it('on Free with asks open: Get Pro to start filled, the try outlined', () => {
    expect(foot()).toEqual({
      kind: 'free',
      pay: { kind: 'get-pro' },
      tried: offer,
      tryFilled: false,
    });
  });

  it('on Free with paying not open: the try is the filled one (L232)', () => {
    expect(foot({}, { plans: plans({ asksOpen: false }) })).toEqual({
      kind: 'free',
      pay: { kind: 'soon' },
      tried: offer,
      tryFilled: true,
    });
  });

  it('on Free with an ask waiting: the ask and Membership, the try outlined', () => {
    expect(foot({}, { plans: plans({ asks: [proPlusAsk()] }) })).toMatchObject({
      pay: { kind: 'asked', plan: 'Pro' },
      tryFilled: false,
    });
  });

  it('on Free with Pro not on sale, or the plans unread: the try alone, filled; with no try, no foot', () => {
    expect(foot({}, { plans: plans({ plans: [] }) })).toMatchObject({
      pay: { kind: 'none' },
      tried: offer,
      tryFilled: true,
    });
    expect(foot({}, { plans: null })).toMatchObject({ pay: { kind: 'none' }, tryFilled: true });
    expect(foot({ tryDay: null }, { plans: null })).toBeNull();
    expect(foot({ tryDay: null })).toEqual({
      kind: 'free',
      pay: { kind: 'get-pro' },
      tried: null,
      tryFilled: false,
    });
  });

  it('under Pro: Start this program where it can start, or where only a max is missing (E25); no try', () => {
    expect(foot(PRO_READY)).toEqual({ kind: 'start' });
    expect(
      foot({
        pass: proPass(),
        program: houseProgram({ refusal: 'house_program_needs_maxes', lastStartDay: '2026-11-27' }),
      }),
    ).toEqual({ kind: 'start' });
  });

  it('under Pro: any other refusal in the card’s own words, with no button', () => {
    expect(
      foot({
        pass: proPass(),
        program: powerbuilding({ refusal: 'house_program_does_not_fit', lastStartDay: null }),
      }),
    ).toEqual({
      kind: 'refused',
      sentence: 'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
    });
    expect(
      foot({ pass: proPass(), program: houseProgram({ refusal: 'house_program_unit' }) }),
    ).toEqual({
      kind: 'refused',
      sentence:
        'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
    });
    expect(
      foot({
        pass: proPass(),
        running: runningBlock({ name: 'Powerbuilding 6', listingId: 'other' }),
        program: houseProgram({ refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
      }),
    ).toEqual({
      kind: 'refused',
      sentence: '“Powerbuilding 6” runs until Fri 27 Nov. One program at a time.',
    });
  });

  it('running this program: “runs until” with Open Training', () => {
    expect(
      foot({
        ...PRO_READY,
        running: runningBlock({ listingId: BASE_1_LISTING }),
        program: houseProgram({ refusal: 'mesocycle_overlap' }),
      }),
    ).toEqual({ kind: 'running', name: 'Strength Base 1', until: 'Fri 27 Nov' });
  });

  it('a workout left open when this program’s plan stopped: CX20b4’s sentence and its workout, on Free and Pro', () => {
    const left = (cancelled: boolean) =>
      runningBlock({
        listingId: BASE_1_LISTING,
        planEnded: true,
        planCancelled: cancelled,
        openWorkoutSessionId: TRY_WORKOUT,
      });
    expect(foot({ running: left(true) })).toEqual({
      kind: 'left-open',
      sentence:
        'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
      sessionId: TRY_WORKOUT,
    });
    expect(foot({ running: left(false), pass: proPass() })).toMatchObject({
      kind: 'left-open',
      sessionId: TRY_WORKOUT,
    });
    // On Max no foot, even so (default 20): Max's line stands in the block's place.
    expect(foot({ running: left(true) }, { max: { waiting: false } })).toBeNull();
  });

  it('a finished program that still holds its days is said as its card says it, with no button', () => {
    expect(
      foot({
        pass: proPass(),
        finished: {
          programId: 'f',
          name: 'Strength Base 1',
          endDateExclusive: '2026-11-28',
        },
        program: houseProgram({
          refusal: 'mesocycle_overlap',
          opensOn: '2026-11-28',
          lastStartDay: '2026-11-27',
        }),
      }),
    ).toEqual({
      kind: 'refused',
      sentence:
        'You finished “Strength Base 1”, and it keeps its days until Fri 27 Nov. One program at a time.',
    });
  });

  it('a program stopped or finished before reads as any other: Start this program where it can start (L234)', () => {
    expect(foot(PRO_READY)).toEqual({ kind: 'start' });
  });

  it('on Max: no foot; a start-here program: Start it on Programs', () => {
    expect(foot({}, { max: { waiting: false } })).toBeNull();
    expect(foot(PRO_READY, { max: { waiting: false } })).toBeNull();
    expect(foot({ program: starterProgram() })).toEqual({ kind: 'starter' });
    expect(foot({ program: starterProgram(), pass: proPass() })).toEqual({ kind: 'starter' });
  });
});

describe('ranBeforeLine, a program run before (the trainee fix plan’s CX22c, L294)', () => {
  it('says the day of the last run’s last workout under Pro and on Free, as the page writes its days', () => {
    expect(ranBeforeLine(page({ pass: proPass(), program: ranBeforeProgram() }), LOCALE)).toBe(
      'You finished it on Fri 23 Oct.',
    );
    expect(
      ranBeforeLine(
        page({
          program: ranBeforeProgram({ canStart: false, refusal: 'house_program_needs_pass' }),
        }),
        LOCALE,
      ),
    ).toBe('You finished it on Fri 23 Oct.');
    // A run in another year carries its year.
    expect(
      ranBeforeLine(
        page({
          pass: proPass(),
          program: ranBeforeProgram({
            lastRun: {
              programId: LAST_RUN_ID,
              startDate: '2025-12-01',
              lastWorkoutOn: '2025-12-26',
            },
          }),
        }),
        LOCALE,
      ),
    ).toBe('You finished it on Fri 26 Dec 2025.');
  });

  it('says nothing with no run that reached its end, while the program runs, or while it holds its days', () => {
    // Never run, or only stopped or cancelled: the server sends no `lastRun` (L280).
    expect(ranBeforeLine(page({ pass: proPass() }), LOCALE)).toBeNull();
    expect(
      ranBeforeLine(
        page({
          pass: proPass(),
          program: ranBeforeProgram(),
          running: runningBlock({ listingId: BASE_1_LISTING }),
        }),
        LOCALE,
      ),
    ).toBeNull();
    expect(
      ranBeforeLine(
        page({
          pass: proPass(),
          program: ranBeforeProgram({ refusal: 'mesocycle_overlap', canStart: false }),
          finished: {
            programId: LAST_RUN_ID,
            name: 'Strength Base 1',
            endDateExclusive: '2026-11-28',
          },
        }),
        LOCALE,
      ),
    ).toBeNull();
    // Another program running, or another one holding its days, leaves this one's line.
    expect(
      ranBeforeLine(
        page({
          pass: proPass(),
          program: ranBeforeProgram(),
          running: runningBlock({ listingId: 'another-listing' }),
        }),
        LOCALE,
      ),
    ).toBe('You finished it on Fri 23 Oct.');
  });

  it('leaves the foot as built: Start where it can start, its refusal where it cannot', () => {
    const foot = (overrides: Parameters<typeof houseProgramPageView>[0]) =>
      pageFoot({ page: page(overrides), plans: null, max: null, programs: [] }, LOCALE);
    expect(foot({ pass: proPass(), program: ranBeforeProgram() })).toEqual({ kind: 'start' });
    expect(
      foot({
        pass: proPass(),
        program: ranBeforeProgram({ canStart: false, refusal: 'house_program_does_not_fit' }),
      }),
    ).toMatchObject({ kind: 'refused' });
  });
});
