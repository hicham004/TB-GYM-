import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { trainingCard } from '../core/client-day/client-day.models';
import { keptDayOf, type KeptDay, type PlateRest } from '../core/client-day/client-day.store';
import { day, upcoming } from '../../testing/today-fixtures';
import { keptDay } from '../../testing/client-dock-fakes';
import { settle } from '../../testing/dom';
import {
  ARC_LENGTH,
  type PlateArrival,
  plateForm,
  PLATE_MOVES,
  plateMoveOf,
  plateOf,
  type PlateView,
  REST_RING,
  RIM_WORDS,
  rimFits,
  rimLength,
  TodayPlate,
} from './today-plate';

/** One row of §5 M0's table ("Its looks"): a kept day, then the plate on Today and on another page. */
interface Row {
  readonly day: string;
  readonly kept: KeptDay | null;
  readonly today: Partial<PlateView>;
  readonly elsewhere: Partial<PlateView>;
}

const TO_TODAY = { link: '/', sessionId: null } as const;

const ROWS: readonly Row[] = [
  {
    day: 'not known yet, or the day could not be read',
    kept: null,
    today: { look: 'bare', word: null, arc: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'bare', word: null, name: 'Today', ...TO_TODAY, current: false },
  },
  {
    day: 'a session due',
    kept: keptDay(),
    today: {
      look: 'start',
      word: 'start',
      arc: null,
      name: 'Start workout: Upper A',
      link: '/training/today',
      sessionId: 'session-b',
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: null,
      name: 'Today: Upper A is due',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'a workout begun with sets logged (today’s or an earlier day’s)',
    kept: keptDay({ kind: 'in-progress', setsLogged: 6 }),
    today: {
      look: 'continue',
      word: 'continue',
      arc: { logged: 6, sets: 14 },
      name: 'Continue workout: Upper A, 6 of 14 sets logged',
      link: '/training/today',
      sessionId: 'session-b',
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: { logged: 6, sets: 14 },
      name: 'Today: Upper A, in progress',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'a workout begun with its one set logged',
    kept: keptDay({ kind: 'in-progress', setsLogged: 1, sets: 1 }),
    today: { look: 'continue', name: 'Continue workout: Upper A, 1 of 1 set logged' },
    elsewhere: { look: 'today', arc: { logged: 1, sets: 1 } },
  },
  {
    day: 'a workout begun before its first set',
    kept: keptDay({ kind: 'in-progress', setsLogged: 0 }),
    today: { look: 'continue', arc: null, name: 'Continue workout: Upper A' },
    elsewhere: { look: 'today', arc: null, name: 'Today: Upper A, in progress' },
  },
  {
    day: 'a workout of one’s own still named “Workout”',
    kept: keptDay({ kind: 'own-in-progress', sessionId: 'own-1', name: 'Workout', setsLogged: 3 }),
    today: {
      look: 'continue',
      word: 'continue',
      arc: null,
      name: 'Continue your workout',
      link: '/training/today',
      sessionId: 'own-1',
    },
    elsewhere: { look: 'today', arc: null, name: 'Today: Workout, in progress', ...TO_TODAY },
  },
  {
    day: 'a workout of one’s own, named',
    kept: keptDay({ kind: 'own-in-progress', sessionId: 'own-1', name: 'Push day', setsLogged: 3 }),
    today: { look: 'continue', arc: null, name: 'Continue workout: Push day' },
    elsewhere: { look: 'today', arc: null },
  },
  {
    day: 'every session of today done',
    kept: keptDay({ kind: 'completed', setsLogged: 14, markedDone: true }),
    today: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY, current: true },
    elsewhere: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY },
  },
  {
    day: 'no session today and a workout of one’s own finished',
    kept: keptDay({ kind: 'nothing-assigned', sessionId: null, name: null, markedDone: true }),
    today: { look: 'done', current: true },
    elsewhere: { look: 'done', current: false },
  },
  {
    day: 'a rest day with a workout of one’s own finished',
    kept: keptDay({ kind: 'rest-day', sessionId: null, name: null, markedDone: true }),
    today: { look: 'done' },
    elsewhere: { look: 'done' },
  },
  {
    // The trainee fix plan's CX14b (the owner's Q4 (a)): START on Today opens the session's page, never starting it.
    day: 'TB Gym’s starter, a session due or still here',
    kept: keptDay({ kind: 'starter-due', sessionId: 'starter-a', name: 'Day A', sets: 0 }),
    today: {
      look: 'start',
      word: 'start',
      arc: null,
      name: 'Start workout: Day A',
      link: '/training/house-sessions/starter-a',
      sessionId: null,
      exercise: null,
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: null,
      name: 'Today: Day A is due',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'TB Gym’s starter, a session finished today',
    kept: keptDay({ kind: 'starter-done', sessionId: 'starter-a', name: 'Day A', sets: 0 }),
    today: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY, current: true },
    elsewhere: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY },
  },
  {
    day: 'a starter’s day with nothing due and a workout of one’s own finished',
    kept: keptDay({
      kind: 'starter-rest',
      sessionId: 'starter-b',
      name: 'Day B',
      markedDone: true,
    }),
    today: { look: 'done', current: true },
    elsewhere: { look: 'done', current: false },
  },
  {
    // A program's session still here changes the rest day's words, never its plate (CX14b, L88).
    day: 'a program’s rest day with a session of this week still here',
    kept: keptDayOf(
      trainingCard(
        day(),
        upcoming({ stillHere: { sessionId: 'lower-b', date: '2026-09-17', name: 'Lower B' } }),
        false,
      ),
      '2026-09-20',
      false,
    ),
    today: { look: 'quiet', word: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'quiet', word: 'today', name: 'Today', ...TO_TODAY, current: false },
  },
  ...(
    [
      'rest-day',
      'week-not-shared',
      'between-programs',
      'nothing-assigned',
      'hidden',
      'access-closed',
      'starter-rest',
      'a kind a later row adds',
    ] as const
  ).map((kind): Row => ({
    day: `the quiet plate: ${kind}`,
    kept: keptDay({ kind: kind as KeptDay['kind'], sessionId: null, name: null }),
    today: { look: 'quiet', word: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'quiet', word: 'today', name: 'Today', ...TO_TODAY, current: false },
  })),
  {
    day: 'Training closed, with today marked done all the same',
    kept: keptDay({ kind: 'access-closed', sessionId: null, name: null, markedDone: true }),
    today: { look: 'quiet' },
    elsewhere: { look: 'quiet' },
  },
];

describe('plateOf: the plate’s look, word, name, address and current page (UI plan R7.2b, §5 M0)', () => {
  for (const row of ROWS) {
    it(`${row.day}: on Today`, () => {
      expect(plateOf(row.kept, true)).toMatchObject(row.today);
    });
    it(`${row.day}: on another page`, () => {
      expect(plateOf(row.kept, false)).toMatchObject(row.elsewhere);
    });
  }

  it('leads to Today from every page but Today, whatever the day', () => {
    for (const row of ROWS) {
      expect(plateOf(row.kept, false)).toMatchObject(TO_TODAY);
      expect(plateOf(row.kept, false).current).toBe(false);
    }
  });

  it('opens the workout, or a starter session’s page, only on Today, and then marks no place', () => {
    for (const row of ROWS) {
      const view = plateOf(row.kept, true);
      if (view.link !== '/') expect(view.current).toBe(false);
      else expect(view.current).toBe(true);
    }
  });
});

describe('the rim’s word (§5 M0, "The plate")', () => {
  it('measures START, TODAY and CONTINUE by the face’s advances, and all three fit', () => {
    expect(rimLength('Start')).toBe(47.6);
    expect(rimLength('Today')).toBe(49.5);
    expect(rimLength('Continue')).toBe(77.4);
    expect(['Start', 'Today', 'Continue'].every(rimFits)).toBe(true);
  });

  it('does not fit a longer word, nor one holding a character outside A to Z', () => {
    expect(rimFits('Fortsetzen')).toBe(false);
    expect(rimFits('Weiter')).toBe(true);
    expect(rimFits('Début')).toBe(false);
    expect(rimFits('Go on')).toBe(false);
    expect(rimFits('ابدأ')).toBe(false);
    expect(rimFits('')).toBe(false);
  });

  it('is round with the build’s words, and flat for every look when one of them does not fit', () => {
    expect(plateForm([RIM_WORDS.start, RIM_WORDS.today, RIM_WORDS.continue])).toBe('round');
    expect(plateForm(['Start', 'Aujourd’hui', 'Continue'])).toBe('flat');
    expect(plateForm(['Los', 'Heute', 'Weiter'])).toBe('round');
    expect(plateForm(['Commencer', 'Today', 'Continue'])).toBe('flat');
  });
});

describe('TodayPlate', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function render(view: PlateView, flatOnly = false) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', view);
    fixture.componentRef.setInput('flatOnly', flatOnly);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const link = () => host.querySelector<HTMLAnchorElement>('a.plate')!;
    const set = async (next: PlateView) => {
      fixture.componentRef.setInput('plate', next);
      await settle(fixture);
    };
    return { fixture, host, link, set };
  }

  it('is one link, named in full, its picture and flat label hidden from screen readers', async () => {
    const { host, link } = await render(plateOf(keptDay(), true));

    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(link().getAttribute('aria-label')).toBe('Start workout: Upper A');
    expect(link().getAttribute('href')).toBe('/training/today?sessionId=session-b');
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(link().getAttribute('aria-live')).toBeNull();
    for (const svg of host.querySelectorAll('svg')) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
    expect(host.querySelector('.flat .label')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Start');
  });

  it('draws START as one picture: disc, fine rings, hub and the word on a path, its last letter apart', async () => {
    const { host, link } = await render(plateOf(keptDay(), true));

    expect(link().classList).toContain('accent');
    const svg = host.querySelector('.round svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 88 88');
    expect(svg.querySelector('circle.p-disc')?.getAttribute('r')).toBe('44');
    expect(
      [...svg.querySelectorAll('circle.p-fine')].map((ring) => ring.getAttribute('r')),
    ).toEqual(['39.5', '13']);
    expect(svg.querySelector('circle.p-hub')?.getAttribute('r')).toBe('9');
    const path = svg.querySelector('defs path')!;
    expect(path.getAttribute('d')).toBe('M 14 44 A 30 30 0 0 1 74 44');
    const textPath = svg.querySelector('text.p-word textPath')!;
    expect(textPath.getAttribute('href')).toBe(`#${path.id}`);
    expect(textPath.getAttribute('startOffset')).toBe('50%');
    expect(textPath.textContent).toBe('Start');
    expect(textPath.querySelector('tspan')?.textContent).toBe('t');
    expect(svg.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('draws the sets logged as an arc from the top on its track, where the rim’s hairline was', async () => {
    const { host } = await render(plateOf(keptDay({ kind: 'in-progress', setsLogged: 6 }), true));

    const arc = host.querySelector('circle.p-arc')!;
    expect(arc.getAttribute('r')).toBe('40.5');
    expect(arc.getAttribute('transform')).toBe('rotate(-90 44 44)');
    const [dash, gap] = arc.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(dash).toBeCloseTo((ARC_LENGTH * 6) / 14, 3);
    expect(gap).toBe(ARC_LENGTH);
    expect(host.querySelector('circle.p-track')).not.toBeNull();
    expect(
      [...host.querySelectorAll('circle.p-fine')].map((ring) => ring.getAttribute('r')),
    ).toEqual(['13']);
    expect(host.querySelector('textPath')?.textContent).toBe('Continue');
  });

  it('draws the finished, the quiet and the bare plate on the night disc, with nothing in the accent but the tick', async () => {
    const done = await render(plateOf(keptDay({ kind: 'completed' }), false));
    expect(done.link().classList).not.toContain('accent');
    expect(done.host.querySelector('circle.p-done')?.getAttribute('r')).toBe('41');
    expect(done.host.querySelector('path.p-tick')?.getAttribute('d')).toBe(
      'M29 45.5l10.5 10.5L60 34',
    );
    expect(done.host.querySelector('text')).toBeNull();
    expect(done.host.querySelector('.flat .label')?.textContent?.trim()).toBe('Done');
    TestBed.resetTestingModule();

    const quiet = keptDay({ kind: 'rest-day', sessionId: null, name: null });
    const onToday = await render(plateOf(quiet, true));
    expect(onToday.host.querySelector('circle.p-quiet')?.getAttribute('r')).toBe('42');
    expect(onToday.host.querySelector('circle.p-ring')?.getAttribute('r')).toBe('9');
    expect(onToday.host.querySelector('text')).toBeNull();
    expect(onToday.link().getAttribute('aria-current')).toBe('page');
    TestBed.resetTestingModule();

    const elsewhere = await render(plateOf(quiet, false));
    expect(elsewhere.host.querySelector('text.p-word.p-mute textPath')?.textContent).toBe('Today');
    expect(elsewhere.link().getAttribute('aria-current')).toBeNull();
    TestBed.resetTestingModule();

    const bare = await render(plateOf(null, false));
    expect(bare.host.querySelectorAll('.round circle')).toHaveLength(1);
    expect(bare.host.querySelector('circle.p-bare')?.getAttribute('r')).toBe('42');
    expect(bare.host.querySelector('text, .p-disc, .acc-line')).toBeNull();
    expect(bare.host.querySelector('.flat .label')?.textContent?.trim()).toBe('Today');
  });

  it('is drawn flat for every look where the build’s words do not fit the rim', async () => {
    const { host } = await render(plateOf(keptDay(), true), true);
    expect(host.classList).toContain('flat-only');
  });

  it('holds its look, name and address while pressed, and takes the new one when released', async () => {
    const { link, set } = await render(plateOf(keptDay(), true));

    link().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await set(plateOf(null, true));
    expect(link().getAttribute('data-look')).toBe('start');
    expect(link().getAttribute('aria-label')).toBe('Start workout: Upper A');
    expect(link().getAttribute('href')).toBe('/training/today?sessionId=session-b');

    document.dispatchEvent(new Event('pointerup'));
    await set(plateOf(null, true));
    expect(link().getAttribute('data-look')).toBe('bare');
    expect(link().getAttribute('href')).toBe('/');
  });

  it('holds its look, name and address while it holds focus, and takes the new one when it leaves', async () => {
    const { link, set, fixture } = await render(plateOf(keptDay(), false));

    link().focus();
    await set(plateOf(keptDay({ kind: 'in-progress', setsLogged: 2 }), false));
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A is due');
    expect(link().querySelector('.p-arc')).toBeNull();

    link().blur();
    await settle(fixture);
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A, in progress');
    expect(link().querySelector('.p-arc')).not.toBeNull();
  });

  it('draws a look that arrives over the bare plate still: no move, no style', async () => {
    const { host, set } = await render(plateOf(null, false));
    await set(plateOf(keptDay({ kind: 'completed' }), false));
    expect(host.querySelector('[class*="tb-"], [class*="m-"], [style]')).toBeNull();
    expect(host.querySelector('animate, animateTransform, animateMotion')).toBeNull();
  });
});

/** UI plan R7.2c, §5 M0 "Motion": the press, a change of look, and the arrival after the player. */
describe('TodayPlate, its moves', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('tb-motion-off');
  });

  async function render(view: PlateView, arrival: PlateArrival | null = null) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', view);
    fixture.componentRef.setInput('arrival', arrival);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const group = () => host.querySelector<SVGGElement>('.round g.turn')!;
    const flat = () => host.querySelector<HTMLElement>('.flat')!;
    const move = (element: Element = group()) =>
      [...element.classList].find((name) => name.startsWith('m-'))?.slice(2) ?? 'still';
    const set = async (next: PlateView, nextArrival: PlateArrival | null = null) => {
      fixture.componentRef.setInput('plate', next);
      fixture.componentRef.setInput('arrival', nextArrival);
      await settle(fixture);
    };
    return { fixture, host, group, flat, move, set };
  }

  it('takes still over nothing or the bare plate unless the dock names the arrival, and fades a change', () => {
    expect(plateMoveOf(null, null)).toBe('still');
    expect(plateMoveOf('bare', null)).toBe('still');
    expect(plateMoveOf('bare', { move: 'finish' })).toBe('finish');
    expect(plateMoveOf(null, { move: 'sweep', from: 2 })).toBe('sweep');
    expect(plateMoveOf('start', null)).toBe('fade');
    // An arrival is only ever over the bare plate: over another look it is a change.
    expect(plateMoveOf('today', { move: 'finish' })).toBe('fade');
  });

  it('carries the moves’ class, and leaves it off when tb-motion-off names R7.2', async () => {
    const on = await render(plateOf(keptDay(), true));
    expect(on.host.querySelector('a.plate')?.classList).toContain('moves');
    TestBed.resetTestingModule();

    localStorage.setItem('tb-motion-off', 'W7, R7.2');
    const off = await render(plateOf(keptDay(), true));
    expect(off.host.querySelector('a.plate')?.classList).not.toContain('moves');
    expect(PLATE_MOVES).toBe('R7.2');
  });

  it('fades the new picture in when what it shows changes, and redraws nothing for its name or address alone', async () => {
    const { group, flat, move, set } = await render(plateOf(keptDay(), true));
    expect(move()).toBe('still');

    // START on Today, then TODAY on another page: a new picture, faded in, round and flat alike.
    await set(plateOf(keptDay(), false));
    expect(move()).toBe('fade');
    expect(move(flat())).toBe('fade');
    const drawn = group();

    // Another workout due under the same look: the name and address change, the picture does not.
    await set(plateOf(keptDay({ sessionId: 'session-c', name: 'Lower B' }), false));
    expect(group()).toBe(drawn);
  });

  it('plays the arrival the dock names over the bare plate: the tick with its turn, or the arc swept from the last count', async () => {
    const finish = await render(plateOf(null, true));
    await finish.set(plateOf(keptDay({ kind: 'completed' }), true), { move: 'finish' });
    expect(finish.move()).toBe('finish');
    expect(finish.group().querySelector('.p-tick')).not.toBeNull();
    // Only the round picture turns; the flat place shows the tick still.
    expect(finish.move(finish.flat())).toBe('still');
    TestBed.resetTestingModule();

    const sweep = await render(plateOf(null, true));
    await sweep.set(plateOf(keptDay({ kind: 'in-progress', setsLogged: 6 }), true), {
      move: 'sweep',
      from: 2,
    });
    expect(sweep.move()).toBe('sweep');
    const arc = sweep.group().querySelector<SVGCircleElement>('.p-arc')!;
    expect(arc.style.getPropertyValue('--tb-plate-sweep-from')).toBe(
      `${Math.round(((ARC_LENGTH * 4) / 14) * 100) / 100}px`,
    );
  });

  it('rests a picture once its move has ended, so showing it again replays nothing; the tick’s own end does not count', async () => {
    const { fixture, group, move, set } = await render(plateOf(null, true));
    await set(plateOf(keptDay({ kind: 'completed' }), true), { move: 'finish' });

    group()
      .querySelector('.p-tick')!
      .dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('finish');

    group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('still');
  });
});

/** A rest left running on another page, 90 s long, as the day's store keeps it (UI plan R7.3). */
const REST: PlateRest = {
  endsAt: 0,
  total: 90,
  sessionId: 'session-b',
  name: 'Upper A',
  exercise: 'exercise-performance-2',
  own: false,
};

/** UI plan R7.3, §5 M0 "The rest on the plate". */
describe('the plate during a rest', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('comes first on every page, whatever the day, and opens the player on the exercise it was left on', () => {
    for (const row of ROWS) {
      for (const todayIsThePage of [true, false]) {
        expect(plateOf(row.kept, todayIsThePage, REST)).toEqual({
          look: 'resting',
          word: null,
          arc: null,
          name: 'Continue workout: Upper A, resting',
          link: '/training/today',
          sessionId: 'session-b',
          exercise: 'exercise-performance-2',
          current: false,
        });
      }
    }
  });

  async function render(left: number) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', plateOf(keptDay({ kind: 'in-progress' }), false, REST));
    fixture.componentRef.setInput('rest', { left, total: REST.total });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const link = () => host.querySelector<HTMLAnchorElement>('a.plate')!;
    const tick = async (next: number) => {
      fixture.componentRef.setInput('rest', { left: next, total: REST.total });
      await settle(fixture);
    };
    /** The rest ran out: the begun workout's look, on another page. */
    const over = async () => {
      fixture.componentRef.setInput('plate', plateOf(keptDay({ kind: 'in-progress' }), false));
      fixture.componentRef.setInput('rest', null);
      await settle(fixture);
    };
    return { fixture, host, link, tick, over };
  }

  it('draws the ring and the time left on the accent disc, and the time as the flat label', async () => {
    const { host, link } = await render(65);

    expect(link().getAttribute('data-look')).toBe('resting');
    expect(link().classList).toContain('accent');
    expect(link().getAttribute('href')).toBe(
      '/training/today?sessionId=session-b&exercise=exercise-performance-2',
    );
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('1:05');
    const ring = host.querySelector<SVGCircleElement>('.p-drain')!;
    expect(ring.getAttribute('r')).toBe('36');
    expect(ring.getAttribute('stroke-dasharray')).toBe(`${REST_RING} ${REST_RING}`);
    expect(Number(ring.getAttribute('stroke-dashoffset'))).toBeCloseTo(
      REST_RING * (1 - 65 / 90),
      1,
    );
    expect(host.querySelector('.p-word')).toBeNull();
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('1:05');
    expect(host.querySelector('.flat .label')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps its name while the rest counts, with no seconds in it', async () => {
    const { host, link, tick } = await render(65);
    const names = [link().getAttribute('aria-label')];
    for (const left of [64, 30, 9, 1]) {
      await tick(left);
      names.push(link().getAttribute('aria-label'));
    }
    expect(new Set(names)).toEqual(new Set(['Continue workout: Upper A, resting']));
    expect(names.join(' ')).not.toMatch(/\d/);
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('0:01');
  });

  it('is not held under focus: the time counts on, and at zero the begun workout’s look is back', async () => {
    const { host, link, tick, over } = await render(12);

    link().focus();
    await tick(11);
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('0:11');
    await over();
    expect(link().getAttribute('data-look')).toBe('today');
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A, in progress');
    expect(link().getAttribute('href')).toBe('/');
  });

  it('is not held under a press either', async () => {
    const { link, over } = await render(3);

    link().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await over();
    expect(link().getAttribute('data-look')).toBe('today');
    document.dispatchEvent(new Event('pointerup'));
  });

  // The trainee fix plan's CX12: a workout of one's own rests too, and is named as its CONTINUE names it.
  it('names a rest of one’s own still under the stored name as “Continue your workout”, a named one by its name', () => {
    const own = { ...REST, sessionId: 'own-1', name: 'Workout', own: true };
    const view = plateOf(null, false, own);

    expect(view).toMatchObject({
      look: 'resting',
      name: 'Continue your workout, resting',
      link: '/training/today',
      sessionId: 'own-1',
      exercise: 'exercise-performance-2',
    });
    expect(plateOf(null, true, { ...own, name: 'Push day' }).name).toBe(
      'Continue workout: Push day, resting',
    );
    // A program's session that happens to be called Workout keeps its name.
    expect(plateOf(null, false, { ...REST, name: 'Workout' }).name).toBe(
      'Continue workout: Workout, resting',
    );
    expect(plateOf(null, false, REST).name).toBe('Continue workout: Upper A, resting');
  });
});
