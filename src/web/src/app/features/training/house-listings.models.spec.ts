import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { houseListing, templateSummary } from '../../../testing/program-builder-fixtures';
import {
  followedWords,
  isLaterBlock,
  listingRow,
  listingTerms,
  nothingToOffer,
  notTheHouse,
  offerableTemplates,
  offerRefusal,
  offerRequest,
  roundingHint,
  roundingLine,
  singleSpaced,
  startedWords,
  startWarning,
  termsErrors,
  tightestStartWarning,
  toHouseListing,
  withdrawRefusal,
  type ListingTerms,
} from './house-listings.models';

const terms = (overrides: Partial<ListingTerms> = {}): ListingTerms => ({
  suits: 'Beginners',
  runName: '',
  runPosition: null,
  loadIncrement: 2.5,
  loadRoundingMode: 'Nearest',
  promise: '',
  minutesPerSession: null,
  level: null,
  place: null,
  startsHere: false,
  shelfOrder: null,
  about: '',
  ...overrides,
});

/** The six facts as a new listing sends them, and nothing written for trainees (CX20b9): none set. */
const NO_FACTS = {
  promise: null,
  minutesPerSession: null,
  level: null,
  place: null,
  startsHere: false,
  shelfOrder: null,
  about: null,
};

const conflict = (code: string, message = 'Training data was changed by another request.') =>
  new HttpErrorResponse({ status: 409, error: { code, message } });

describe('TB Gym’s programs for trainees, as its staff mark them (notes plan N9c4)', () => {
  it('turns the server’s numbers, sent as text or numbers, into numbers', () => {
    const listing = toHouseListing(
      houseListing({
        weeks: '4',
        runPosition: '2',
        loadIncrement: '1.25',
        timesStarted: '7',
        version: '12',
      }),
    );
    expect([
      listing.weeks,
      listing.runPosition,
      listing.loadIncrement,
      listing.timesStarted,
      listing.version,
    ]).toEqual([4, 2, 1.25, 7, 12]);
    expect(listing.name).toBe('Strength base');
    expect(
      toHouseListing(houseListing({ weeks: null, runPosition: null, templateVersionId: null })),
    ).toMatchObject({ weeks: null, runPosition: null, templateVersionId: null });
  });

  it('reads the six facts of CX19, a blank promise as none (CX19b)', () => {
    expect(
      toHouseListing(
        houseListing({
          needsMax: true,
          promise: ' Your first 3 weeks in a gym. ',
          minutesPerSession: '45',
          level: 'NewToTheGym',
          place: 'Home',
          startsHere: true,
          shelfOrder: '3',
        }),
      ),
    ).toMatchObject({
      needsMax: true,
      promise: 'Your first 3 weeks in a gym.',
      minutesPerSession: 45,
      level: 'NewToTheGym',
      place: 'Home',
      startsHere: true,
      shelfOrder: 3,
    });
    expect(toHouseListing(houseListing({ promise: '   ' }))).toMatchObject({
      ...NO_FACTS,
      needsMax: false,
    });
  });

  it('writes a row with its pill, block, weeks and unit, rounding and starts', () => {
    const row = listingRow(toHouseListing(houseListing()), [templateSummary()]);
    expect(row).toMatchObject({
      name: 'Strength base',
      link: ['/training/programs', 'template-1'],
      offered: true,
      pill: { label: 'Offered', tone: 'success' },
      block: 'Block 1 of Foundations',
      suits: 'New to the barbell, two days a week.',
      weeks: '2 weeks · kg',
      rounding: 'Loads rounded to 2.5 kg, nearest',
      started: 'Started 2 times',
      // No Start here and never followed: no count of free starts.
      followed: null,
      archived: false,
      mixesUnits: false,
      // No fact set: nothing more on the row.
      startHerePill: null,
      order: null,
      promise: null,
      minutes: null,
      level: null,
      place: null,
      notStartingHere: null,
      // No Pro option on sale: no warning.
      startWarning: null,
      editLabel: 'Edit for trainees, Strength base',
      withdrawLabel: 'Withdraw, Strength base',
      offerAgainLabel: 'Offer again, Strength base',
    });
  });

  it('says a withdrawn, archived, never-started program on its own, in pounds, rounding up', () => {
    const row = listingRow(
      toHouseListing(
        houseListing({
          isOffered: false,
          runName: null,
          runPosition: null,
          weeks: 1,
          loadUnit: 'Pound',
          loadIncrement: 5,
          loadRoundingMode: 'Up',
          timesStarted: 0,
        }),
      ),
      [templateSummary({ isArchived: true })],
    );
    expect(row).toMatchObject({
      pill: { label: 'Withdrawn', tone: 'neutral' },
      block: null,
      weeks: '1 week · lb',
      rounding: 'Loads rounded to 5 lb, up',
      started: 'Not started yet',
      archived: true,
    });
  });

  it('leaves the unit out of a program mixing kg and lb, and says one never published', () => {
    const mixing = listingRow(
      toHouseListing(
        houseListing({ mixesUnits: true, loadUnit: null, loadRoundingMode: 'Down', weeks: 3 }),
      ),
      [],
    );
    expect([mixing.weeks, mixing.rounding, mixing.mixesUnits, mixing.archived]).toEqual([
      '3 weeks',
      'Loads rounded to 2.5, down',
      true,
      false,
    ]);
    const never = listingRow(
      toHouseListing(houseListing({ templateVersionId: null, weeks: null, loadUnit: null })),
      [],
    );
    expect(never.weeks).toBe('Not published yet');
  });

  it('writes a row’s facts: the promise, minutes, level, place, order and the Start here pill (CX19b)', () => {
    const starter = listingRow(
      toHouseListing(
        houseListing({
          runName: null,
          runPosition: null,
          promise: 'Your first 3 weeks in a gym, two days a week.',
          minutesPerSession: 45,
          level: 'NewToTheGym',
          place: 'Gym',
          startsHere: true,
          shelfOrder: 1,
        }),
      ),
      [],
    );
    expect(starter).toMatchObject({
      pill: { label: 'Offered', tone: 'success' },
      startHerePill: { label: 'Start here', tone: 'info' },
      block: null,
      order: 'Order 1',
      promise: 'Your first 3 weeks in a gym, two days a week.',
      minutes: 'about 45 minutes',
      level: 'New to the gym',
      place: 'At a gym',
      notStartingHere: null,
    });
    const lifter = listingRow(
      toHouseListing(houseListing({ level: 'UsedABarbell', place: 'Home', shelfOrder: 12 })),
      [],
    );
    expect([lifter.level, lifter.place, lifter.order, lifter.startHerePill]).toEqual([
      'Has used a barbell',
      'At home',
      'Order 12',
      null,
    ]);
  });

  it('says why an offered Start here program whose newest version needs a max is not under Start here', () => {
    const marked = { level: 'NewToTheGym', place: 'Gym', startsHere: true, runName: null } as const;
    const needing = listingRow(
      toHouseListing(houseListing({ ...marked, runPosition: null, needsMax: true })),
      [],
    );
    expect(needing.startHerePill).toEqual({ label: 'Start here', tone: 'info' });
    expect(needing.notStartingHere).toBe(
      'Its latest version works weights out from a max, so nobody can start it now. Publish a version with typed weights, or make another program the starter.',
    );
    // A max-based program that is no starter, or a withdrawn starter, says nothing of Start here.
    expect(listingRow(toHouseListing(houseListing({ needsMax: true })), []).notStartingHere).toBe(
      null,
    );
    const withdrawn = listingRow(
      toHouseListing(
        houseListing({ ...marked, runPosition: null, needsMax: true, isOffered: false }),
      ),
      [],
    );
    expect([withdrawn.startHerePill, withdrawn.notStartingHere]).toEqual([null, null]);
  });

  it('counts starts in words', () => {
    expect([0, 1, 5].map(startedWords)).toEqual([
      'Not started yet',
      'Started once',
      'Started 5 times',
    ]);
  });

  it('counts free starts of TB Gym’s starter on a Start here row, or one followed before (CX11b1)', () => {
    expect([0, 1, 3].map(followedWords)).toEqual([
      'Not started free yet',
      'Started free once',
      'Started free 3 times',
    ]);
    const marked = { level: 'NewToTheGym', place: 'Gym', startsHere: true, runName: null } as const;
    expect(
      listingRow(toHouseListing(houseListing({ ...marked, runPosition: null })), []).followed,
    ).toBe('Not started free yet');
    // No longer Start here, but followed before: the count stays on the row.
    expect(listingRow(toHouseListing(houseListing({ timesFollowed: 4 })), []).followed).toBe(
      'Started free 4 times',
    );
    expect(listingRow(toHouseListing(houseListing()), []).followed).toBeNull();
  });

  it('writes the folded rounding’s hint as Assign program does', () => {
    expect(roundingHint(2.5, 'Nearest', 'Kilogram')).toBe('kg · rounded to the nearest 2.5');
    expect(roundingHint(5, 'Down', 'Pound')).toBe('lb · rounded down 5');
    expect(roundingHint(1, 'Up', null)).toBe('rounded up 1');
    expect(roundingHint(null, 'Up', 'Kilogram')).toBe('kg');
    expect(roundingLine(1.25, 'Nearest', null)).toBe('Loads rounded to 1.25, nearest');
  });

  it('offers published programs not archived and not listed, even withdrawn', () => {
    const unpublished = templateSummary({
      id: 'template-draft',
      name: 'Draft only',
      versions: [
        {
          id: 'v',
          versionNumber: 1,
          name: 'Draft only',
          isPublished: false,
          weekCount: 1,
          createdAtUtc: '2026-10-01T09:00:00Z',
        },
      ],
    });
    const archived = templateSummary({ id: 'template-old', name: 'Old', isArchived: true });
    const free = templateSummary({ id: 'template-3', name: 'Upper lower' });
    const listed = [toHouseListing(houseListing({ isOffered: false }))];
    const templates = [templateSummary(), unpublished, archived, free];

    expect(offerableTemplates(templates, listed).map((template) => template.id)).toEqual([
      'template-3',
    ]);
    expect(nothingToOffer(templates, listed)).toBeNull();
    expect(nothingToOffer([templateSummary()], listed)).toBe(
      'Every published program is listed here already.',
    );
    expect(nothingToOffer([unpublished, archived], [])).toBe('Publish a program first.');
    expect(nothingToOffer([], [])).toBe('Publish a program first.');
  });

  it('checks the terms as the server does, in its words', () => {
    expect(termsErrors(terms())).toEqual({});
    expect(termsErrors(terms({ suits: '   ' }))).toEqual({
      suits: ['Say in one line whom this program suits.'],
    });
    expect(termsErrors(terms({ suits: 'x'.repeat(201) }))['suits']).toEqual([
      'Keep whom it suits to 200 characters or fewer.',
    ]);
    expect(termsErrors(terms({ suits: ` ${'x'.repeat(200)} ` }))).toEqual({});
    // The run's name is counted single-spaced, as the server keeps it.
    expect(
      termsErrors(terms({ runName: `${'a'.repeat(40)}    ${'b'.repeat(39)}`, runPosition: 1 })),
    ).toEqual({});
    expect(termsErrors(terms({ runName: 'r'.repeat(81), runPosition: 1 }))).toEqual({
      runName: ['Keep the run’s name to 80 characters or fewer.'],
    });
  });

  it('checks the promise and a session’s minutes as the server does (CX19b)', () => {
    expect(termsErrors(terms({ promise: ` ${'p'.repeat(120)} ` }))).toEqual({});
    expect(termsErrors(terms({ promise: 'p'.repeat(121) }))).toEqual({
      promise: ['Keep the promise to 120 characters or fewer.'],
    });
    expect(termsErrors(terms({ promise: 'Two\tdays' }))).toEqual({
      promise: ['Keep the promise to one line.'],
    });
    for (const minutes of [9, 181, 45.5, 0]) {
      expect(termsErrors(terms({ minutesPerSession: minutes }))).toEqual({
        minutesPerSession: ['A session’s minutes are a whole number from 10 to 180.'],
      });
    }
    for (const minutes of [10, 180, null]) {
      expect(termsErrors(terms({ minutesPerSession: minutes }))).toEqual({});
    }
  });

  it('checks Start here as the server does: someone new’s program, at a place, in no run (CX19b)', () => {
    const starter = { startsHere: true, level: 'NewToTheGym', place: 'Gym' } as const;
    expect(termsErrors(terms(starter))).toEqual({});
    expect(termsErrors(terms({ ...starter, level: null }))).toEqual({
      startsHere: ['A program to start here is for people new to the gym. Set its level first.'],
    });
    expect(termsErrors(terms({ ...starter, level: 'UsedABarbell' }))).toEqual({
      startsHere: ['A program to start here is for people new to the gym. Set its level first.'],
    });
    expect(termsErrors(terms({ ...starter, place: null }))).toEqual({
      startsHere: ['Say whether it is done at a gym or at home.'],
    });
    expect(termsErrors(terms({ ...starter, runName: 'Foundations', runPosition: 1 }))).toEqual({
      startsHere: ['A program to start here stands on its own. Take it out of its run first.'],
    });
    // Unmarked, a level and a place need nothing more.
    expect(termsErrors(terms({ level: 'UsedABarbell', place: 'Home' }))).toEqual({});
  });

  it('checks the order from 1 to 99, and none on a run’s later block, whose box is hidden (CX19b)', () => {
    for (const order of [0, 100, 1.5]) {
      expect(termsErrors(terms({ shelfOrder: order }))).toEqual({
        shelfOrder: ['The order is a whole number from 1 to 99.'],
      });
    }
    expect(termsErrors(terms({ shelfOrder: 1 }))).toEqual({});
    expect(termsErrors(terms({ shelfOrder: 99, runName: 'Foundations', runPosition: 1 }))).toEqual(
      {},
    );
    expect(termsErrors(terms({ shelfOrder: 100, runName: 'Foundations', runPosition: 2 }))).toEqual(
      {},
    );
    expect(isLaterBlock(terms({ runName: 'Foundations', runPosition: 2 }))).toBe(true);
    expect(isLaterBlock(terms({ runName: 'Foundations', runPosition: 1 }))).toBe(false);
    expect(isLaterBlock(terms({ runName: '  ', runPosition: 2 }))).toBe(false);
  });

  it('asks for a whole block number from 1 to 52 beside a run, and a run beside a block number', () => {
    expect(termsErrors(terms({ runName: 'Foundations' }))).toEqual({
      runPosition: ['Say which block of the run this is: 1 for the first.'],
    });
    for (const place of [0, 53, 1.5, -1]) {
      expect(termsErrors(terms({ runName: 'Foundations', runPosition: place }))).toEqual({
        runPosition: ['A block’s place in its run is a whole number from 1 to 52.'],
      });
    }
    expect(termsErrors(terms({ runName: 'Foundations', runPosition: 52 }))).toEqual({});
    expect(termsErrors(terms({ runName: '  ', runPosition: 2 }))).toEqual({
      runName: ['Name the run this block belongs to, or leave its place empty.'],
    });
  });

  it('asks for a rounding step above 0, at most 50, with two decimals at most', () => {
    const message = ['Round loads to a step above 0 and at most 50, with two decimals at most.'];
    for (const step of [null, 0, -1, 50.01, 1.255, Number.NaN]) {
      expect(termsErrors(terms({ loadIncrement: step }))).toEqual({ loadIncrement: message });
    }
    for (const step of [0.01, 1.25, 50, 2.5]) {
      expect(termsErrors(terms({ loadIncrement: step }))).toEqual({});
    }
  });

  it('sends the terms trimmed, the run single-spaced, the rounding by its name and the version', () => {
    expect(
      offerRequest(
        terms({
          suits: '  Lifters with a year behind them. ',
          runName: '  Strength   Base ',
          runPosition: 2,
          loadIncrement: 1.25,
          loadRoundingMode: 'Down',
        }),
        4,
      ),
    ).toEqual({
      suits: 'Lifters with a year behind them.',
      runName: 'Strength Base',
      runPosition: 2,
      loadIncrement: 1.25,
      loadRoundingMode: 'Down',
      version: 4,
      ...NO_FACTS,
    });
    expect(offerRequest(terms(), null)).toEqual({
      suits: 'Beginners',
      runName: null,
      runPosition: null,
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      version: null,
      ...NO_FACTS,
    });
    expect(singleSpaced('  a  b   c ')).toBe('a b c');
  });

  it('sends every fact, the promise trimmed, a blank one as none, and no order on a later block (CX19b)', () => {
    const facts = {
      promise: '  Your first 3 weeks in a gym. ',
      minutesPerSession: 45,
      level: 'NewToTheGym',
      place: 'Gym',
      startsHere: true,
      shelfOrder: 2,
    } as const;
    expect(offerRequest(terms(facts), 1)).toMatchObject({
      promise: 'Your first 3 weeks in a gym.',
      minutesPerSession: 45,
      level: 'NewToTheGym',
      place: 'Gym',
      startsHere: true,
      shelfOrder: 2,
    });
    expect(offerRequest(terms({ ...facts, promise: '   ' }), 1).promise).toBeNull();
    expect(
      offerRequest(terms({ ...facts, runName: 'Foundations', runPosition: 2 }), 1).shelfOrder,
    ).toBeNull();
    expect(
      offerRequest(terms({ ...facts, runName: 'Foundations', runPosition: 1 }), 1).shelfOrder,
    ).toBe(2);
  });

  it('starts a new listing at the defaults, and an existing one at its terms', () => {
    expect(listingTerms(null)).toEqual({
      suits: '',
      runName: '',
      runPosition: null,
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      ...NO_FACTS,
      promise: '',
      about: '',
    });
    expect(listingTerms(toHouseListing(houseListing({ loadRoundingMode: 'Up' })))).toEqual({
      suits: 'New to the barbell, two days a week.',
      runName: 'Foundations',
      runPosition: 1,
      loadIncrement: 2.5,
      loadRoundingMode: 'Up',
      ...NO_FACTS,
      promise: '',
      about: '',
    });
    expect(
      listingTerms(
        toHouseListing(
          houseListing({
            promise: 'Three weeks.',
            minutesPerSession: 30,
            level: 'NewToTheGym',
            place: 'Home',
            startsHere: true,
            shelfOrder: 4,
          }),
        ),
      ),
    ).toMatchObject({
      promise: 'Three weeks.',
      minutesPerSession: 30,
      level: 'NewToTheGym',
      place: 'Home',
      startsHere: true,
      shelfOrder: 4,
    });
  });

  it('sends what trainees read about it trimmed, its line breaks kept, a blank one as none, and starts from it (CX20b9)', () => {
    expect(offerRequest(terms({ about: '  First line.\r\nSecond line.\n\n  ' }), 1).about).toBe(
      'First line.\nSecond line.',
    );
    expect(offerRequest(terms({ about: ' \n  ' }), 1).about).toBeNull();
    expect(offerRequest(terms(), null).about).toBeNull();
    const listing = toHouseListing(houseListing({ about: 'Two days a week.\nNo max needed.' }));
    expect(listing.about).toBe('Two days a week.\nNo max needed.');
    expect(listingTerms(listing).about).toBe('Two days a week.\nNo max needed.');
    expect(toHouseListing(houseListing({ about: '   ' })).about).toBeNull();
  });

  it('keeps what trainees read about it to 600 characters, each line break one (CX20b9)', () => {
    expect(termsErrors(terms({ about: 'a'.repeat(600) }))).toEqual({});
    expect(termsErrors(terms({ about: `  ${'a'.repeat(299)}\r\n${'b'.repeat(300)}  ` }))).toEqual(
      {},
    );
    expect(termsErrors(terms({ about: 'a'.repeat(601) }))).toEqual({
      about: ['Keep what trainees read about it to 600 characters or fewer.'],
    });
  });

  it('puts a refused term under its field, in the server’s words, camel or Pascal', () => {
    for (const field of [
      'suits',
      'promise',
      'about',
      'minutesPerSession',
      'startsHere',
      'shelfOrder',
      'runName',
      'runPosition',
      'loadIncrement',
      'templateId',
    ]) {
      const error = new HttpErrorResponse({
        status: 400,
        error: { errors: { [field]: [`No ${field}.`] } },
      });
      expect(offerRefusal(error, true)).toEqual({ field, message: `No ${field}.`, stale: false });
    }
    const pascal = new HttpErrorResponse({
      status: 400,
      error: { errors: { Suits: ['Say in one line whom this program suits.'] } },
    });
    expect(offerRefusal(pascal, true).field).toBe('suits');
  });

  it('says a place already taken under Block number, in the server’s words', () => {
    const message =
      '"Upper lower" is already block 2 of Foundations. Give this one another place, or withdraw that one first.';
    expect(offerRefusal(conflict('house_program_run_position_taken', message), true)).toEqual({
      field: 'runPosition',
      message,
      stale: false,
    });
  });

  it('says Start here taken at a place under the box, in the server’s words, and a refused level in the summary (CX19b)', () => {
    const message =
      '"Full Body Starter" is already Start here at a gym. Take Start here off it first, or withdraw it.';
    expect(offerRefusal(conflict('house_program_start_here_taken', message), false)).toEqual({
      field: 'startsHere',
      message,
      stale: false,
    });
    const level = new HttpErrorResponse({
      status: 400,
      error: { errors: { level: ['Say whether it is for people new to the gym.'] } },
    });
    expect(offerRefusal(level, false)).toEqual({
      field: null,
      message: 'Say whether it is for people new to the gym.',
      stale: false,
    });
  });

  it('says a change made meanwhile in its own words and marks the list out of date', () => {
    const changed = {
      field: null,
      message: 'Someone changed this program’s terms meanwhile. Read them again.',
      stale: true,
    };
    expect(offerRefusal(conflict('concurrency_conflict'), false)).toEqual(changed);
    expect(withdrawRefusal(conflict('concurrency_conflict'))).toEqual({
      message: changed.message,
      stale: true,
    });
    const gone = new HttpErrorResponse({ status: 404 });
    expect(offerRefusal(gone, true)).toEqual({
      field: null,
      message: 'This program isn’t listed here any more. The list has been read again.',
      stale: true,
    });
    expect(withdrawRefusal(gone).stale).toBe(true);
  });

  it('says a read-only space, a lost connection and anything else', () => {
    const readOnly = new HttpErrorResponse({
      status: 403,
      error: { code: 'workspace_read_only', message: 'Read only.' },
    });
    const words =
      'Your coaching space is read-only until its TB Gym bill is paid. You can still view everything.';
    expect(offerRefusal(readOnly, true)).toEqual({ field: null, message: words, stale: false });
    expect(withdrawRefusal(readOnly)).toEqual({ message: words, stale: false });
    const offline = new HttpErrorResponse({ status: 0 });
    expect(offerRefusal(offline, true).message).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
    const broken = new HttpErrorResponse({ status: 500 });
    expect(offerRefusal(broken, true).message).toBe('The program couldn’t be offered. Try again.');
    expect(offerRefusal(broken, false).message).toBe('Your changes couldn’t be saved. Try again.');
    expect(withdrawRefusal(broken).message).toBe('The program couldn’t be withdrawn. Try again.');
  });

  it('reads a 404 of the list as another space', () => {
    expect(notTheHouse(new HttpErrorResponse({ status: 404 }))).toBe(true);
    expect(notTheHouse(new HttpErrorResponse({ status: 500 }))).toBe(false);
    expect(notTheHouse(new Error('x'))).toBe(false);
  });
});

/** A listing the shortest Pro option squeezes (SUB-022, CX20a1's facts), as the staff read it. */
function tight(days: number, overrides: Parameters<typeof houseListing>[0] = {}) {
  return toHouseListing(
    houseListing({
      startDays: days,
      startsTight: days <= 7,
      shortestPassDays: 28,
      shortestPassOfferId: 'offer-pro-4',
      shortestPassPlanName: 'Pro',
      shortestPassLabel: '4 weeks',
      ...overrides,
    }),
  );
}

describe('the days a plan leaves to start a program, in the staff’s words (trainee plan CX20b9)', () => {
  const ONE_DAY =
    'With Pro, 4 weeks, a trainee can start Strength base only on the day the plan is booked. Sell a plan at least a week longer than the block.';

  it('maps the server’s facts, numbers sent as text too, and reads a missing one as not tight', () => {
    expect(tight(3, { startDays: '3' })).toMatchObject({
      startDays: 3,
      startsTight: true,
      shortestPassOfferId: 'offer-pro-4',
      shortestPassPlanName: 'Pro',
      shortestPassLabel: '4 weeks',
    });
    const old = houseListing() as Partial<ReturnType<typeof houseListing>>;
    delete old.startsTight;
    delete old.about;
    expect(toHouseListing(old as ReturnType<typeof houseListing>)).toMatchObject({
      startsTight: false,
      about: null,
    });
  });

  it('warns for the booking day alone in T16b’s words, and for 3 and 7 days in the plan’s first days', () => {
    expect(startWarning(tight(1))).toBe(ONE_DAY);
    expect(startWarning(tight(3))).toBe(
      'With Pro, 4 weeks, a trainee can start Strength base only in the plan’s first 3 days. Sell a plan at least a week longer than the block.',
    );
    expect(startWarning(tight(7))).toBe(
      'With Pro, 4 weeks, a trainee can start Strength base only in the plan’s first 7 days. Sell a plan at least a week longer than the block.',
    );
  });

  it('says a block longer than the plan can never start, and nothing for 8 days, which are not few', () => {
    expect(startWarning(tight(0))).toBe(
      'With Pro, 4 weeks, a trainee can never start Strength base: the block is longer than the plan. Sell a plan at least a week longer than the block.',
    );
    expect(startWarning(tight(8))).toBeNull();
  });

  it('says nothing with a fact missing, or for a program to start here, which needs no plan', () => {
    expect(startWarning(tight(3, { startDays: null }))).toBeNull();
    expect(startWarning(tight(3, { shortestPassPlanName: null }))).toBeNull();
    expect(startWarning(tight(3, { shortestPassLabel: '  ' }))).toBeNull();
    expect(startWarning(tight(3, { startsHere: true }))).toBeNull();
  });

  it('writes the option as the plan’s name and the option’s label, as an ask’s line joins them', () => {
    expect(
      startWarning(tight(1, { shortestPassPlanName: 'Pro Programs', shortestPassLabel: 'Summer' })),
    ).toBe(
      'With Pro Programs, Summer, a trainee can start Strength base only on the day the plan is booked. Sell a plan at least a week longer than the block.',
    );
  });

  it('puts the warning on an offered row only', () => {
    expect(listingRow(tight(1), []).startWarning).toBe(ONE_DAY);
    expect(listingRow(tight(1, { isOffered: false }), []).startWarning).toBeNull();
    expect(listingRow(tight(9), []).startWarning).toBeNull();
  });

  it('names no program when none is tight', () => {
    expect(tightestStartWarning([])).toBeNull();
    expect(tightestStartWarning([tight(9), toHouseListing(houseListing())])).toBeNull();
  });

  it('names the one tight program with the option it counts against', () => {
    expect(tightestStartWarning([tight(9), tight(1)])).toEqual({
      offerId: 'offer-pro-4',
      words: ONE_DAY,
    });
  });

  it('names the program with the fewest days, the list’s first on a tie, and never a withdrawn one', () => {
    const named = (days: number, name: string, offered = true) =>
      tight(days, { templateName: name, isOffered: offered });
    expect(tightestStartWarning([named(5, 'Base'), named(2, 'Peak')])?.words).toContain(
      'start Peak only in the plan’s first 2 days',
    );
    expect(tightestStartWarning([named(3, 'First'), named(3, 'Second')])?.words).toContain(
      'start First only',
    );
    expect(tightestStartWarning([named(1, 'Gone', false), named(4, 'Kept')])?.words).toContain(
      'start Kept only',
    );
    expect(tightestStartWarning([named(1, 'Gone', false)])).toBeNull();
  });

  it('names a block longer than the plan first', () => {
    const line = tightestStartWarning([
      tight(1, { templateName: 'Short' }),
      tight(0, { templateName: 'Long' }),
    ]);
    expect(line).toEqual({
      offerId: 'offer-pro-4',
      words:
        'With Pro, 4 weeks, a trainee can never start Long: the block is longer than the plan. Sell a plan at least a week longer than the block.',
    });
  });
});
