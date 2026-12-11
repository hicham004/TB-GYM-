import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import type { HousePlanOfferView, HouseProgramView } from '../../core/api/generated';
import {
  BASE_1_LISTING,
  BASE_2_LISTING,
  BENCH_ID,
  HOME_STARTER_LISTING,
  homeStarter,
  HOUSE_TODAY,
  houseProgram,
  housePlansView,
  housePrograms,
  POWER_LISTING,
  powerbuilding,
  programMax,
  proPlusAsk,
  proPlusOffer,
  runningBlock,
  secondBlock,
  SQUAT_ID,
  STARTER_LISTING,
  starterProgram,
  startedView,
  underPass,
} from '../../../testing/house-program-fixtures';
import { toHouseOffer, toHousePlans } from '../account/house-plans.models';
import type { ShelfFirstRun } from './house-programs.models';
import {
  blockBefore,
  coachedOnMax,
  daysAWeek,
  equipmentLine,
  equipmentWord,
  factsLine,
  homeAskShown,
  lastStartLine,
  laterBlock,
  levelWords,
  liftList,
  maxHelp,
  maxProblem,
  maxRefusal,
  placeWord,
  priceLine,
  programDay,
  proOfferOnSale,
  refusalWords,
  repsText,
  runKey,
  runningStranded,
  sessionLine,
  setsText,
  shelfHomeLead,
  startHerePrograms,
  startDaysLine,
  starterStartDay,
  startOffered,
  startRefusal,
  suitsShown,
  toHouseProgram,
  toHouseProgramStarted,
  toHousePrograms,
  trainingClosed,
  trainingMaxWords,
  weekdayList,
  type HouseProgram,
  type RefusalContext,
} from './house-programs.models';

const LOCALE = 'en-GB';

const program = (overrides: Partial<HouseProgramView> = {}): HouseProgram =>
  toHouseProgram(houseProgram(overrides));

/** The words beside a card under the pass, with the list the fixtures read. */
function context(overrides: Partial<RefusalContext> = {}): RefusalContext {
  const read = toHousePrograms(underPass());
  return {
    today: HOUSE_TODAY,
    locale: LOCALE,
    pass: read.pass,
    running: read.running,
    programs: read.programs,
    ...overrides,
  };
}

const conflict = (code: string, status = 409) =>
  new HttpErrorResponse({ status, error: { code, message: 'The server’s own words.' } });

describe('toHousePrograms', () => {
  it('reads the server’s numbers as numbers and the pass’s last day from its exclusive end', () => {
    const read = toHousePrograms(underPass({ running: runningBlock() }));

    expect(read.today).toBe(HOUSE_TODAY);
    expect(read.pass).toMatchObject({ name: 'Pro+ Programs', lastDay: '2026-12-11' });
    expect(read.running).toMatchObject({ name: 'Strength Base 1', lastDay: '2026-11-27' });
    const second = read.programs[1];
    expect(second).toMatchObject({ runPosition: 2, weeks: 1, canStart: false });
    expect(second.sampleWeek[1].dayOffset).toBe(3);
    expect(read.programs[0].sampleWeek[0].exercises[1]).toEqual({
      exerciseId: expect.any(String),
      name: 'Barbell row',
      isMainLift: false,
      sets: 2,
      repetitionsMinimum: 8,
      repetitionsMaximum: 12,
    });
    expect(read.programs[0].maxes[0]).toEqual({
      exerciseId: SQUAT_ID,
      exerciseName: 'Back squat',
      unit: 'Kilogram',
      value: 140,
      from: 'Typed',
      on: '2026-11-12',
    });
  });

  it('keeps each program’s equipment as the server lists it, and the read’s order', () => {
    const read = toHousePrograms(housePrograms());

    expect(read.programs.map((item) => item.listingId)).toEqual([
      STARTER_LISTING,
      BASE_1_LISTING,
      BASE_2_LISTING,
      POWER_LISTING,
    ]);
    expect(read.programs[0].equipment).toEqual(['Dumbbell', 'Bodyweight']);
    expect(read.programs[1].equipment).toEqual(['Barbell', 'Bodyweight']);
  });

  it('keeps no pass, no program running and no blank words, and never the staff’s count', () => {
    const read = toHousePrograms(
      housePrograms({ programs: [houseProgram({ description: '   ', runName: '  ' })] }),
    );

    expect(read.pass).toBeNull();
    expect(read.running).toBeNull();
    expect(read.programs[0]).toMatchObject({
      description: null,
      runName: null,
      runPosition: null,
    });
    expect(read.programs[0]).not.toHaveProperty('timesStarted');
  });

  it('reads the staff’s facts, minutes as a number and a blank promise as none (CX19b)', () => {
    expect(
      toHouseProgram(
        starterProgram({ promise: '  Your first 3 weeks. ', minutesPerSession: '45' }),
      ),
    ).toMatchObject({
      promise: 'Your first 3 weeks.',
      minutesPerSession: 45,
      level: 'NewToTheGym',
      place: 'Gym',
      startsHere: true,
    });
    expect(program({ promise: '   ' })).toMatchObject({
      promise: null,
      minutesPerSession: null,
      level: null,
      place: null,
      startsHere: false,
    });
  });

  it('keeps a refusal only where Start is refused, and names one the server left blank', () => {
    expect(program({ canStart: true, refusal: 'house_program_needs_pass' }).refusal).toBeNull();
    expect(program({ canStart: false, refusal: null }).refusal).toBe('unknown');
  });

  it('maps what Start answers', () => {
    expect(toHouseProgramStarted(startedView())).toEqual({
      programId: expect.any(String),
      listingId: expect.any(String),
      name: 'Strength Base 1',
      startDate: HOUSE_TODAY,
      endDateExclusive: '2026-11-28',
    });
  });

  it('knows a program running whose plan ended with a workout of it open, from a card refused with no day', () => {
    const stranded = (programs: HouseProgramView[], running = runningBlock()) =>
      runningStranded(toHousePrograms(underPass({ running, programs })));
    expect(stranded([powerbuilding({ refusal: 'mesocycle_overlap', opensOn: null })])).toBe(true);
    // Running to a known day: the program holds the days until then.
    expect(stranded([powerbuilding({ refusal: 'mesocycle_overlap', opensOn: '2026-11-28' })])).toBe(
      false,
    );
    // No card weighed against it (each refused before), or nothing running: nothing to say.
    expect(stranded([secondBlock({ refusal: 'house_program_block_not_open' })])).toBe(false);
    expect(
      runningStranded(
        toHousePrograms(
          underPass({ programs: [powerbuilding({ refusal: 'mesocycle_overlap', opensOn: null })] }),
        ),
      ),
    ).toBe(false);
  });

  it('speaks of Max with no Pro+ pass to a trainee Max coaches alone, never under a pass or unread (N9c5b)', () => {
    const free = toHousePrograms(housePrograms({ running: runningBlock() }));
    const passed = toHousePrograms(underPass());
    expect(coachedOnMax(free, true)).toBe(true);
    // A running Pro+ pass keeps its card: the trainee may still start under it.
    expect(coachedOnMax(passed, true)).toBe(false);
    // Not coached, or the profile not read: Free's words.
    expect(coachedOnMax(free, false)).toBe(false);
    expect(coachedOnMax(free, null)).toBe(false);
    expect(coachedOnMax(passed, null)).toBe(false);
  });

  it('says Training is closed when the server refuses the programs for that', () => {
    expect(trainingClosed(toHousePrograms(underPass()))).toBe(false);
    expect(
      trainingClosed(
        toHousePrograms(
          housePrograms({ programs: [houseProgram({ refusal: 'training_closed' })] }),
        ),
      ),
    ).toBe(true);
  });
});

describe('a card’s lines', () => {
  it('writes the house’s days with the weekday, and the year only in another year', () => {
    expect(programDay('2026-11-27', HOUSE_TODAY, LOCALE)).toBe('Fri 27 Nov');
    expect(programDay('2027-01-07', HOUSE_TODAY, LOCALE)).toBe('Thu 7 Jan 2027');
  });

  it('counts week 1’s days as its distinct days, none when it holds no session', () => {
    expect(daysAWeek(program())).toBe(2);
    expect(daysAWeek(toHouseProgram(starterProgram()))).toBe(3);
    const [dayA, dayB] = houseProgram().sampleWeek;
    // Two sessions on one day are one day.
    expect(
      daysAWeek(program({ sampleWeek: [dayA, { ...dayA, name: 'Day A, later' }, dayB] })),
    ).toBe(2);
    expect(daysAWeek(program({ sampleWeek: [] }))).toBe(0);
  });

  it('says its weeks and its days a week, in one line', () => {
    expect(factsLine(toHouseProgram(powerbuilding()))).toBe('6 weeks · 2 days a week');
    expect(factsLine(program({ ...starterProgram(), level: null, minutesPerSession: null }))).toBe(
      '3 weeks · 3 days a week',
    );
    const [dayA] = houseProgram().sampleWeek;
    expect(factsLine(toHouseProgram(secondBlock({ sampleWeek: [dayA] })))).toBe(
      '1 week · 1 day a week',
    );
    expect(factsLine(program({ sampleWeek: [] }))).toBe('2 weeks');
    expect(factsLine(toHouseProgram(secondBlock({ sampleWeek: [] })))).toBe('1 week');
    // The unit is no longer said on the card.
    expect(factsLine(toHouseProgram(secondBlock({ loadUnit: 'Pound' })))).toBe(
      '1 week · 2 days a week',
    );
  });

  it('adds about how long a session takes and whom it is for, each only when known, then at home (CX19b)', () => {
    expect(factsLine(toHouseProgram(starterProgram()))).toBe(
      '3 weeks · 3 days a week · about 45 minutes · for people new to the gym',
    );
    expect(factsLine(program({ minutesPerSession: 50, level: 'UsedABarbell', weeks: 4 }))).toBe(
      '4 weeks · 2 days a week · about 50 minutes · for people who’ve used a barbell',
    );
    // A home program says so last; its level's words stay the plan's whatever the place.
    expect(factsLine(toHouseProgram(homeStarter()))).toBe(
      '3 weeks · 3 days a week · for people new to the gym · at home',
    );
    expect(factsLine(program({ minutesPerSession: 30, sampleWeek: [] }))).toBe(
      '2 weeks · about 30 minutes',
    );
    expect(factsLine(program({ place: 'Gym', sampleWeek: [] }))).toBe('2 weeks');
    expect(factsLine(program({ place: 'Home' }))).toBe('2 weeks · 2 days a week · at home');
  });

  it('words a level and a place as the coachless plan does', () => {
    expect(levelWords('NewToTheGym')).toBe('for people new to the gym');
    expect(levelWords('UsedABarbell')).toBe('for people who’ve used a barbell');
    expect([placeWord('Home'), placeWord('Gym'), placeWord(null)]).toEqual(['at home', null, null]);
  });

  it('says whom it suits only on a card with no level, whose words would repeat it', () => {
    expect(suitsShown(program())).toBe('New to the barbell, two days a week.');
    expect(suitsShown(toHouseProgram(starterProgram()))).toBeNull();
    expect(suitsShown(program({ level: 'UsedABarbell' }))).toBeNull();
  });

  it('stands the programs to start here under Start here in the read’s order, and none on Max', () => {
    const programs = toHousePrograms(
      housePrograms({
        programs: [starterProgram(), homeStarter(), houseProgram(), powerbuilding()],
      }),
    ).programs;
    expect(startHerePrograms(programs, false).map((item) => item.listingId)).toEqual([
      STARTER_LISTING,
      HOME_STARTER_LISTING,
    ]);
    expect(startHerePrograms(programs, true)).toEqual([]);
    // It sorts nothing: the read's order stands, a home starter sent first stays first.
    const reversed = [programs[1], programs[0]];
    expect(startHerePrograms(reversed, false).map((item) => item.listingId)).toEqual([
      HOME_STARTER_LISTING,
      STARTER_LISTING,
    ]);
    // A newer version that needs a max takes it out: the read sends startsHere false.
    expect(startHerePrograms([program({ startsHere: false })], false)).toEqual([]);
  });

  it('names each kind of equipment in the reader’s words, and none for the body, nothing or other', () => {
    expect(equipmentWord('Barbell')).toBe('a barbell');
    expect(equipmentWord('Dumbbell')).toBe('dumbbells');
    expect(equipmentWord('Kettlebell')).toBe('a kettlebell');
    expect(equipmentWord('Machine')).toBe('gym machines');
    expect(equipmentWord('Cable')).toBe('a cable machine');
    expect(equipmentWord('Band')).toBe('a resistance band');
    expect(equipmentWord('SpecialtyBar')).toBe('a specialty bar');
    expect(equipmentWord('None')).toBeNull();
    expect(equipmentWord('Bodyweight')).toBeNull();
    expect(equipmentWord('Other')).toBeNull();
  });

  it('says what a program needs, joined as the lifts are, or no equipment, or nothing', () => {
    const needs = (equipment: HouseProgramView['equipment']) =>
      equipmentLine(program({ equipment }));
    expect(needs(['Barbell', 'Dumbbell', 'Machine'])).toBe(
      'What you need: a barbell, dumbbells and gym machines',
    );
    expect(needs(['Barbell', 'Bodyweight'])).toBe('What you need: a barbell');
    expect(needs(['Dumbbell', 'Other'])).toBe('What you need: dumbbells');
    expect(needs(['Cable', 'Cable'])).toBe('What you need: a cable machine');
    expect(needs(['Bodyweight'])).toBe('What you need: no equipment');
    expect(needs(['None', 'Bodyweight'])).toBe('What you need: no equipment');
    expect(needs(['Other'])).toBeNull();
    expect(needs(['None', 'Other'])).toBeNull();
    expect(needs([])).toBeNull();
  });

  it('counts a session’s day from 1', () => {
    const [dayA, dayB] = program().sampleWeek;
    expect(sessionLine(dayA)).toBe('Day 1 · Day A');
    expect(sessionLine(dayB)).toBe('Day 4 · Day B');
  });

  it('writes reps as one number, a range, or nothing', () => {
    expect(repsText(5, 5)).toBe('5');
    expect(repsText(8, 12)).toBe('8–12');
    expect(repsText(null, 10)).toBe('10');
    expect(repsText(6, null)).toBe('6');
    expect(repsText(null, null)).toBeNull();
  });

  it('writes sets × reps, and the sets alone when no reps are asked for', () => {
    const [squat, row] = program().sampleWeek[0].exercises;
    expect(setsText(squat)).toBe('3 × 5');
    expect(setsText(row)).toBe('2 × 8–12');
    expect(setsText({ ...row, repetitionsMinimum: null, repetitionsMaximum: null })).toBe('2 sets');
    expect(setsText({ ...row, sets: 1, repetitionsMinimum: null, repetitionsMaximum: null })).toBe(
      '1 set',
    );
  });

  it('says the box’s help in the same words', () => {
    const [none] = program().maxes;
    const [typed] = program({
      maxes: [programMax({ value: 140, from: 'Typed', on: HOUSE_TODAY })],
    }).maxes;
    const [carried] = program({
      maxes: [programMax({ value: 135, from: 'LastProgram', on: '2026-11-01' })],
    }).maxes;
    expect(maxHelp(none, HOUSE_TODAY, LOCALE)).toBe('Not typed yet.');
    expect(maxHelp(typed, HOUSE_TODAY, LOCALE)).toBe('Typed Sat 14 Nov.');
    expect(maxHelp(carried, HOUSE_TODAY, LOCALE)).toBe('From your last program.');
  });

  it('joins lifts as the server does', () => {
    expect(liftList(['Back squat'])).toBe('Back squat');
    expect(liftList(['Back squat', 'Bench press'])).toBe('Back squat and Bench press');
    expect(liftList(['Back squat', 'Bench press', 'Deadlift'])).toBe(
      'Back squat, Bench press and Deadlift',
    );
  });

  it('keys a run as the server does: trimmed, single-spaced, any case', () => {
    expect(runKey('  Strength   BASE ')).toBe('strength base');
    expect(runKey('   ')).toBeNull();
    expect(runKey(null)).toBeNull();
  });
});

describe('a run’s later block', () => {
  const free = () => toHousePrograms(housePrograms());

  it('finds the block before on the shelf: the same run, as the server keys it, one place earlier', () => {
    const read = free();
    const [, first, second, power] = read.programs;
    expect(blockBefore(second, read.programs)).toBe(first);
    expect(blockBefore(first, read.programs)).toBeNull();
    expect(blockBefore(power, read.programs)).toBeNull();
    expect(blockBefore(second, [second])).toBeNull();
    const spaced = toHouseProgram(secondBlock({ runName: '  strength   BASE ' }));
    expect(blockBefore(spaced, read.programs)).toBe(first);
  });

  it('is one line, always with no Pro plan, on Free and on Max', () => {
    const read = free();
    expect(laterBlock(read.programs[2], read, LOCALE)).toEqual({
      name: 'Strength Base 2',
      before: 'Strength Base 1',
      opensOn: null,
    });
    // No Pro plan: the day is not said, whatever the server sent.
    const withDay = toHousePrograms(
      housePrograms({ programs: [houseProgram(), secondBlock({ opensOn: '2026-11-28' })] }),
    );
    expect(laterBlock(withDay.programs[1], withDay, LOCALE)?.opensOn).toBeNull();
    expect(laterBlock(read.programs[1], read, LOCALE)).toBeNull();
    expect(laterBlock(read.programs[0], read, LOCALE)).toBeNull();
  });

  it('under Pro, is one line only while the server says the block before must come first', () => {
    const read = toHousePrograms(underPass());
    expect(laterBlock(read.programs[1], read, LOCALE)).toEqual({
      name: 'Strength Base 2',
      before: 'Strength Base 1',
      opensOn: null,
    });
    const opens = toHousePrograms(
      underPass({
        programs: [
          houseProgram({ refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
          secondBlock({ refusal: 'house_program_block_not_open', opensOn: '2026-11-28' }),
        ],
      }),
    );
    expect(laterBlock(opens.programs[1], opens, LOCALE)?.opensOn).toBe('Sat 28 Nov');
    for (const other of [
      secondBlock({ canStart: true, refusal: null }),
      secondBlock({ refusal: 'house_program_does_not_fit' }),
      secondBlock({ refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
    ]) {
      const pro = toHousePrograms(underPass({ programs: [houseProgram(), other] }));
      expect(laterBlock(pro.programs[1], pro, LOCALE)).toBeNull();
    }
  });
});

describe('Pro’s price at a card’s foot', () => {
  const plans = (overrides: Parameters<typeof housePlansView>[0] = {}) =>
    toHousePlans(housePlansView(overrides));
  const offer = (overrides: Partial<HousePlanOfferView>) => toHouseOffer(proPlusOffer(overrides));

  it('names the shortest Pro option on sale, then the cheapest, and none of Max', () => {
    const month = offer({ offerId: 'month', durationCount: 4, priceAmount: '50' });
    const cheap = offer({ offerId: 'cheap', durationCount: 4, priceAmount: '40' });
    const days = offer({
      offerId: 'days',
      durationCount: 27,
      durationUnit: 'Day',
      priceAmount: 99,
    });
    const eight = offer({ offerId: 'eight', durationCount: 8, priceAmount: '10' });
    const max = offer({ offerId: 'max', tier: 'Max', durationCount: 1, priceAmount: 1 });
    expect(proOfferOnSale([eight, month, cheap, max])?.offerId).toBe('cheap');
    expect(proOfferOnSale([month, days])?.offerId).toBe('days');
    // The same length and price: the server's order.
    expect(proOfferOnSale([month, offer({ offerId: 'twin', priceAmount: '50' })])?.offerId).toBe(
      'month',
    );
    expect(proOfferOnSale([max])).toBeNull();
    expect(proOfferOnSale([])).toBeNull();
  });

  it('says paying opens soon while asks are closed and none is open, with nothing to press', () => {
    expect(
      priceLine(
        plans({
          asksOpen: false,
          whishNumber: null,
          plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
        }),
        LOCALE,
      ),
    ).toEqual({ text: 'With Pro · USD 10 for 5 weeks · paying opens soon', getPro: false });
  });

  it('offers Get Pro while asks are open and none is open', () => {
    expect(priceLine(plans(), LOCALE)).toEqual({
      text: 'With Pro · USD 47.50 for 4 weeks',
      getPro: true,
    });
  });

  it('says the price and nothing more while an ask is open, asks open or closed', () => {
    for (const asksOpen of [true, false]) {
      expect(
        priceLine(plans({ asksOpen, asks: [proPlusAsk({ state: 'MoneySent' })] }), LOCALE),
      ).toEqual({ text: 'With Pro · USD 47.50 for 4 weeks', getPro: false });
    }
    // A booked or closed ask is no open one.
    expect(priceLine(plans({ asks: [proPlusAsk({ state: 'Booked' })] }), LOCALE).getPro).toBe(true);
  });

  it('says Pro isn’t on sale yet with no Pro option on sale', () => {
    expect(priceLine(plans({ plans: [] }), LOCALE)).toEqual({
      text: 'With Pro · not on sale yet',
      getPro: false,
    });
    expect(
      priceLine(plans({ asksOpen: false, plans: [proPlusOffer({ tier: 'Max' })] }), LOCALE),
    ).toEqual({ text: 'With Pro · not on sale yet', getPro: false });
  });

  it('says “With Pro” alone when the plans could not be read', () => {
    expect(priceLine(null, LOCALE)).toEqual({ text: 'With Pro', getPro: false });
  });

  it('writes a length in days, and a price with its cents', () => {
    expect(
      priceLine(
        plans({
          plans: [proPlusOffer({ durationCount: 1, durationUnit: 'Day', priceAmount: '2.5' })],
        }),
        LOCALE,
      ).text,
    ).toBe('With Pro · USD 2.50 for 1 day');
  });
});

describe('refusalWords', () => {
  const words = (code: string, overrides: Partial<HouseProgramView> = {}, more = {}) =>
    refusalWords(code, program(overrides), context(more));

  it('says nothing on a card on Free: the pass card says Pro is needed', () => {
    expect(words('house_program_needs_pass')).toBeNull();
  });

  it('says when the next block opens, once the block before has started', () => {
    expect(
      refusalWords(
        'house_program_block_not_open',
        toHouseProgram(secondBlock({ opensOn: '2026-11-28' })),
        context(),
      ),
    ).toBe('Block 2 of Strength Base opens on Sat 28 Nov, once block 1 has ended.');
  });

  it('asks for the block before first while it is offered, under any spelling of the run', () => {
    const second = toHouseProgram(secondBlock({ runName: ' strength  base ' }));
    expect(refusalWords('house_program_block_not_open', second, context())).toBe(
      'This is block 2 of strength base. Start block 1 first.',
    );
  });

  it('says the block before isn’t offered when the list has none', () => {
    const second = toHouseProgram(secondBlock());
    expect(
      refusalWords(
        'house_program_block_not_open',
        second,
        context({ programs: [second, toHouseProgram(powerbuilding())] }),
      ),
    ).toBe(
      'This is block 2 of Strength Base, and block 1 isn’t offered now, so it can’t start yet.',
    );
  });

  it('says how long the program running holds the days, and when this one can start', () => {
    const running = toHousePrograms(underPass({ running: runningBlock() })).running;
    expect(
      words(
        'mesocycle_overlap',
        { opensOn: '2026-11-28', lastStartDay: '2026-12-05' },
        { running },
      ),
    ).toBe(
      '“Strength Base 1” runs until Fri 27 Nov. One program at a time: this one can start from Sat 28 Nov.',
    );
    expect(
      words(
        'mesocycle_overlap',
        { opensOn: '2026-11-28', lastStartDay: '2026-11-20' },
        { running },
      ),
    ).toBe('“Strength Base 1” runs until Fri 27 Nov. One program at a time.');
    expect(
      words('mesocycle_overlap', { opensOn: '2026-11-28', lastStartDay: null }, { running }),
    ).toBe('“Strength Base 1” runs until Fri 27 Nov. One program at a time.');
    expect(words('mesocycle_overlap', { opensOn: '2026-11-28' }, { running: null })).toBe(
      'The program you’re on runs until Fri 27 Nov. One program at a time.',
    );
  });

  it('says a workout still open under a plan that ended holds the days, and never sends the trainee to finish it', () => {
    const running = toHousePrograms(underPass({ running: runningBlock() })).running;
    // No read lists that workout now (N9c3), so the line names no way to finish it.
    expect(words('mesocycle_overlap', { opensOn: null }, { running })).toBe(
      'A workout you started in “Strength Base 1” is still open, and its plan has ended, so another program can’t start yet.',
    );
    expect(words('mesocycle_overlap', { opensOn: null }, { running: null })).toBe(
      'A workout you started in the program you’re on is still open, and its plan has ended, so another program can’t start yet.',
    );
    expect(words('mesocycle_overlap', { opensOn: null }, { running })).not.toContain('Finish');
  });

  it('says a block that does not fit the plan, and when it no longer could, saying “plan” (T3b)', () => {
    expect(words('house_program_does_not_fit', { weeks: 2, lastStartDay: '2026-11-27' })).toBe(
      'This block runs 2 weeks and your Pro plan ends on Fri 11 Dec, so the last day to start it was Fri 27 Nov. Start it on your next plan.',
    );
    expect(words('house_program_does_not_fit', { weeks: 6, lastStartDay: null })).toBe(
      'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
    );
    expect(words('house_program_does_not_fit', { weeks: 6, lastStartDay: null })).not.toMatch(
      /\bpass\b/,
    );
  });

  it('names the lifts with no max, in the program’s unit', () => {
    expect(
      words('house_program_needs_maxes', {
        loadUnit: 'Pound',
        maxes: [
          programMax({ unit: 'Pound' }),
          programMax({ exerciseId: 'row', exerciseName: 'Barbell row', value: 90, unit: 'Pound' }),
          programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press', unit: 'Pound' }),
        ],
      }),
    ).toBe(
      'Type your max for Back squat and Bench press first, in lb: this program works its weights out from it.',
    );
  });

  it('says the rest in the house’s words', () => {
    expect(words('house_program_unit')).toBe(
      'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
    );
    expect(words('house_program_not_offered')).toBe('TB Gym no longer offers this program.');
    expect(words('training_closed')).toBe('Training isn’t available right now.');
    expect(words('unknown')).toBe('This program can’t start right now.');
  });

  it('says the day’s limit in the web’s own words, with no number (the lead’s call L188)', () => {
    expect(words('house_program_daily_limit')).toBe(
      'You’ve started the most programs one day holds. Start the next one tomorrow.',
    );
  });
});

describe('the start sheet’s words (the trainee fix plan’s CX20b1)', () => {
  it('reads CX20a6’s three facts, and a read without them as no days, not followed and none needed', () => {
    expect(
      program({
        firstWeekDays: ['2026-11-19', '2026-11-21'],
        followsOwnDays: true,
        daysNeeded: '2',
      }),
    ).toMatchObject({
      firstWeekDays: ['2026-11-19', '2026-11-21'],
      followsOwnDays: true,
      daysNeeded: 2,
    });
    const older = houseProgram() as Partial<HouseProgramView>;
    delete older.firstWeekDays;
    delete older.followsOwnDays;
    delete older.daysNeeded;
    expect(toHouseProgram(older as HouseProgramView)).toMatchObject({
      firstWeekDays: [],
      followsOwnDays: false,
      daysNeeded: null,
    });
  });

  it('names each weekday once, by its short name in the dates’ order', () => {
    expect(weekdayList(['2026-11-19', '2026-11-21'], LOCALE)).toBe('Thu and Sat');
    expect(weekdayList(['2026-11-21', '2026-11-19'], LOCALE)).toBe('Sat and Thu');
    expect(weekdayList(['2026-11-16', '2026-11-16', '2026-11-18', '2026-11-20'], LOCALE)).toBe(
      'Mon, Wed and Fri',
    );
  });

  it('says “Your days” where a start today follows the trainee’s own days, with Change', () => {
    expect(
      startDaysLine(
        { firstWeekDays: ['2026-11-19', '2026-11-21'], followsOwnDays: true, daysNeeded: 2 },
        LOCALE,
      ),
    ).toEqual({ text: 'Your days: Thu and Sat', sentence: null, change: true });
  });

  it('says the program’s own days with the days it needs, never under two, and Change', () => {
    const own = (daysNeeded: number | null) =>
      startDaysLine(
        { firstWeekDays: ['2026-11-16', '2026-11-18'], followsOwnDays: false, daysNeeded },
        LOCALE,
      );
    expect(own(3)).toEqual({
      text: 'Its days if you start today: Mon and Wed',
      sentence: 'Choose which days you train, at least 3, and it follows them.',
      change: true,
    });
    expect(own(7)?.sentence).toBe('Choose which days you train, at least 7, and it follows them.');
    expect(own(1)?.sentence).toBe('Choose which days you train, at least 2, and it follows them.');
    // No count in the read: the sentence is left out, the line and Change stay.
    expect(own(null)).toEqual({
      text: 'Its days if you start today: Mon and Wed',
      sentence: null,
      change: true,
    });
  });

  it('stands the line alone for a program needing more than seven days, which nobody’s days could place', () => {
    expect(
      startDaysLine(
        { firstWeekDays: ['2026-11-16', '2026-11-17'], followsOwnDays: false, daysNeeded: 8 },
        LOCALE,
      ),
    ).toEqual({ text: 'Its days if you start today: Mon and Tue', sentence: null, change: false });
  });

  it('says nothing with no days in the read, as for a program with no session', () => {
    expect(
      startDaysLine({ firstWeekDays: [], followsOwnDays: false, daysNeeded: 0 }, LOCALE),
    ).toBeNull();
    expect(
      startDaysLine({ firstWeekDays: [], followsOwnDays: true, daysNeeded: 2 }, LOCALE),
    ).toBeNull();
  });

  it('says the last day to start inside the plan, on the last day itself and for one week', () => {
    expect(lastStartLine({ lastStartDay: '2026-12-28', weeks: 4 }, HOUSE_TODAY, LOCALE)).toBe(
      'Start today, or any day until Mon 28 Dec: all 4 weeks then fit inside your Pro.',
    );
    expect(lastStartLine({ lastStartDay: HOUSE_TODAY, weeks: 4 }, HOUSE_TODAY, LOCALE)).toBe(
      'Start today: it is the last day all 4 weeks fit inside your Pro.',
    );
    expect(lastStartLine({ lastStartDay: '2026-11-20', weeks: 1 }, HOUSE_TODAY, LOCALE)).toBe(
      'Start today, or any day until Fri 20 Nov: its week then fits inside your Pro.',
    );
    expect(lastStartLine({ lastStartDay: HOUSE_TODAY, weeks: 1 }, HOUSE_TODAY, LOCALE)).toBe(
      'Start today: it is the last day its week fits inside your Pro.',
    );
    expect(lastStartLine({ lastStartDay: '2027-01-08', weeks: 6 }, HOUSE_TODAY, LOCALE)).toBe(
      'Start today, or any day until Fri 8 Jan 2027: all 6 weeks then fit inside your Pro.',
    );
    expect(lastStartLine({ lastStartDay: null, weeks: 4 }, HOUSE_TODAY, LOCALE)).toBeNull();
  });

  it('says T16b’s paragraph word for word, its example in the program’s unit', () => {
    expect(trainingMaxWords('Kilogram')).toBe(
      'Your training max is the heaviest weight you could lift once with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 kg, a set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start. After that it holds for the whole block.',
    );
    expect(trainingMaxWords('Pound')).toContain('with 100 lb, a set at 80% is 80 lb.');
  });

  it('offers Start where the program can start, or where a max is all that is missing (E25)', () => {
    expect(startOffered(program({ canStart: true, refusal: null }))).toBe(true);
    expect(startOffered(program({ refusal: 'house_program_needs_maxes' }))).toBe(true);
    for (const refusal of [
      'house_program_needs_pass',
      'house_program_does_not_fit',
      'house_program_daily_limit',
      'mesocycle_overlap',
    ]) {
      expect(startOffered(program({ refusal })), refusal).toBe(false);
    }
  });
});

describe('startRefusal', () => {
  const card = () => program({ canStart: true, refusal: null, lastStartDay: '2026-11-27' });

  it('reads the list again after a program changed or was withdrawn', () => {
    expect(startRefusal(conflict('house_program_changed'), card(), context())).toEqual({
      message: 'TB Gym changed this program since you read it. Read it again, then start it.',
      stale: true,
      newKey: false,
    });
    expect(startRefusal(conflict('house_program_not_offered'), card(), context())).toEqual({
      message: 'TB Gym no longer offers this program. Pick another from the list.',
      stale: true,
      newKey: false,
    });
    expect(startRefusal(new HttpErrorResponse({ status: 404 }), card(), context()).stale).toBe(
      true,
    );
  });

  it('reads the list again for a refusal whose words depend on what the server holds now', () => {
    // The card could start when read: another tab's Start, a max or the pass changed since.
    for (const code of [
      'mesocycle_overlap',
      'house_program_block_not_open',
      'house_program_does_not_fit',
      'house_program_needs_maxes',
      'house_program_daily_limit',
    ]) {
      expect(startRefusal(conflict(code), card(), context()), code).toEqual({
        message: 'Your programs changed since you read them. Here they are again.',
        stale: true,
        newKey: false,
      });
    }
  });

  it('never words an overlap from the old read: no plan ended and no workout is open', () => {
    const refused = startRefusal(conflict('mesocycle_overlap'), card(), context({ running: null }));
    expect(refused.message).not.toContain('plan has ended');
    expect(refused.message).not.toContain('workout');
  });

  it('reads the list again when the pass isn’t running now, so the pass card shows Free', () => {
    expect(startRefusal(conflict('house_program_needs_pass'), card(), context())).toEqual({
      message: 'Your Pro plan isn’t running now, so this program couldn’t start.',
      stale: true,
      newKey: false,
    });
  });

  it('says a refusal the read cannot have changed in the card’s words, and keeps the list', () => {
    expect(startRefusal(conflict('house_program_unit'), card(), context())).toEqual({
      message:
        'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
      stale: false,
      newKey: false,
    });
    expect(startRefusal(conflict('training_closed'), card(), context())).toEqual({
      message: 'Training isn’t available right now.',
      stale: false,
      newKey: false,
    });
    expect(startRefusal(conflict('something_new'), card(), context())).toEqual({
      message: 'This program can’t start right now.',
      stale: false,
      newKey: false,
    });
  });

  it('makes a new key after a key spent on another start', () => {
    expect(startRefusal(conflict('idempotency_conflict'), card(), context())).toEqual({
      message: 'Couldn’t start it. Press Start again.',
      stale: false,
      newKey: true,
    });
  });

  it('says a closed Training, a lost connection and a refused request in words', () => {
    // Closed since the read: reading again shows the page closed.
    expect(startRefusal(new HttpErrorResponse({ status: 403 }), card(), context())).toEqual({
      message: 'Training isn’t available right now.',
      stale: true,
      newKey: false,
    });
    expect(startRefusal(new HttpErrorResponse({ status: 0 }), card(), context())).toEqual({
      message: 'Couldn’t start it. Check your connection and try again.',
      stale: false,
      newKey: false,
    });
    expect(
      startRefusal(
        new HttpErrorResponse({ status: 400, error: { errors: { idempotencyKey: ['Bad.'] } } }),
        card(),
        context(),
      ).message,
    ).toBe('This program can’t start right now.');
    expect(startRefusal(new HttpErrorResponse({ status: 500 }), card(), context()).message).toBe(
      'Couldn’t start it. Try again.',
    );
  });
});

describe('typing a max', () => {
  const refused = 'Enter a max above 0 and at most 500 kg (1,100 lb), with two decimals at most.';

  it('takes a max above 0, at most 500 kg or 1,100 lb, with two decimals at most', () => {
    expect(maxProblem(140, 'Kilogram')).toBeNull();
    expect(maxProblem(102.35, 'Kilogram')).toBeNull();
    expect(maxProblem(500, 'Kilogram')).toBeNull();
    expect(maxProblem(1100, 'Pound')).toBeNull();
    expect(maxProblem(0, 'Kilogram')).toBe(refused);
    expect(maxProblem(-5, 'Kilogram')).toBe(refused);
    expect(maxProblem(500.01, 'Kilogram')).toBe(refused);
    expect(maxProblem(1100.5, 'Pound')).toBe(refused);
    expect(maxProblem(102.355, 'Kilogram')).toBe(refused);
    expect(maxProblem(Number.NaN, 'Kilogram')).toBe(refused);
  });

  it('puts the server’s words for a value under its box', () => {
    const sentence = 'Enter a max above 0 and at most 500 kg, with two decimals at most.';
    expect(
      maxRefusal(new HttpErrorResponse({ status: 400, error: { errors: { value: [sentence] } } })),
    ).toEqual({ field: sentence, message: sentence, stale: false, newKey: false });
  });

  it('says typing needs Pro, and marks the page out of date', () => {
    expect(maxRefusal(conflict('house_program_needs_pass'))).toEqual({
      field: null,
      message: 'Typing your max is for a program, which needs Pro.',
      stale: true,
      newKey: false,
    });
    expect(maxRefusal(new HttpErrorResponse({ status: 404 })).stale).toBe(true);
    expect(maxRefusal(new HttpErrorResponse({ status: 403 }))).toEqual({
      field: null,
      message: 'Training isn’t available right now.',
      stale: true,
      newKey: false,
    });
  });

  it('says a key spent on another number as a lost save, and asks for a new key (CX20a4)', () => {
    expect(maxRefusal(conflict('idempotency_conflict'))).toEqual({
      field: null,
      message: 'Your max couldn’t be saved. Try again.',
      stale: false,
      newKey: true,
    });
  });

  it('says a lost connection in the app’s words', () => {
    expect(maxRefusal(new HttpErrorResponse({ status: 0 }))).toEqual({
      field: null,
      message: 'The app couldn’t connect. Check your connection and try again.',
      stale: false,
      newKey: false,
    });
  });
});

describe('the shelf and the first run (the trainee fix plan’s CX13c2)', () => {
  const run = (overrides: Partial<ShelfFirstRun> = {}): ShelfFirstRun => ({
    today: '2026-12-02',
    startsOn: '2026-12-03',
    askPlace: false,
    answers: { days: ['Thursday', 'Saturday'] },
    ...overrides,
  });

  it('starts a start-here card on the first run’s day while days are kept and it falls after today', () => {
    expect(starterStartDay(run())).toBe('2026-12-03');
    expect(starterStartDay(run({ startsOn: '2026-12-08' }))).toBe('2026-12-08');
  });

  it('keeps “Start today” with no days kept, today chosen, or the first run not read', () => {
    expect(starterStartDay(run({ answers: { days: [] }, startsOn: null }))).toBeNull();
    expect(starterStartDay(run({ answers: { days: [] } }))).toBeNull();
    expect(starterStartDay(run({ startsOn: '2026-12-02' }))).toBeNull();
    expect(starterStartDay(run({ startsOn: null }))).toBeNull();
    expect(starterStartDay(null)).toBeNull();
  });

  it('asks for a home program while a gym’s starts here and none at home', () => {
    const gym = toHouseProgram(starterProgram());
    const home = toHouseProgram(homeStarter());
    expect(gym.place).toBe('Gym');
    expect(home.place).toBe('Home');
    expect(homeAskShown([gym], run())).toBe(true);
    expect(homeAskShown([gym], run({ askPlace: true }))).toBe(false);
    expect(homeAskShown([gym, home], run())).toBe(false);
    expect(homeAskShown([home], run())).toBe(false);
    // No start-here card (none offered, or Max), or the first run not read: no ask.
    expect(homeAskShown([], run())).toBe(false);
    expect(homeAskShown([gym], null)).toBe(false);
    expect(shelfHomeLead()).toBe('No home program yet.');
  });
});
