import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile } from '../../core/api/api.models';
import type {
  HouseProgramPageView,
  HouseProgramView,
  OwnCoachView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { press, settle, toggleFold } from '../../../testing/dom';
import { access } from '../../../testing/exercise-fixtures';
import { fakeHealthCheck } from '../../../testing/health-check';
import {
  BASE_1_LISTING,
  houseProgram,
  houseProgramPageView,
  housePlansView,
  housePrograms,
  LAST_RUN_ID,
  pageWeekOne,
  powerbuilding,
  programMax,
  proPass,
  proPlusAsk,
  proPlusOffer,
  ranBeforeProgram,
  runningBlock,
  startedView,
  starterProgram,
  STARTER_LISTING,
} from '../../../testing/house-program-fixtures';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import { HouseProgramPage } from './house-program-page';
import { HouseProgramsApi } from './house-programs-api';
import {
  toHouseProgramStarted,
  toHousePrograms,
  type HousePrograms,
  type HouseProgramStarted,
} from './house-programs.models';

/** The shelf and Training, in place of theirs. */
@Component({ selector: 'app-shelf-stub', template: '<p>The shelf</p>' })
class ShelfStub {}
@Component({ selector: 'app-training-stub', template: '<p>Training</p>' })
class TrainingStub {}

const JOELLE: HouseCoach = { firstName: 'Joelle', lineOne: 'Coach since 2012', lineTwo: null };

interface Options {
  readonly page?: (listingId: string) => Observable<HouseProgramPageView>;
  readonly shelf?: () => Observable<HousePrograms>;
  readonly coach?: HouseCoach | null;
  readonly listingId?: string;
  /** What the house sells (CX20b8): asks open and Pro on sale unless told. */
  readonly plans?: () => Observable<HousePlans>;
  /** The trainee's own profile: a trainee of the house on Free unless told. */
  readonly self?: () => Observable<ClientSelfProfile>;
  /** Who coaches them, asked on Max alone. */
  readonly ownCoach?: () => Observable<OwnCoachView>;
  readonly start?: () => Observable<HouseProgramStarted>;
  readonly healthCheck?: ReturnType<typeof fakeHealthCheck>;
  /** The answers' write the start sheet's days question sends. */
  readonly changeAnswers?: (request: {
    days: readonly string[] | null;
    version: number;
  }) => Promise<ClientSelfProfile>;
}

const refuse = (status: number) => () =>
  throwError(() => new HttpErrorResponse({ status, error: { code: 'nope' } }));
const pageOf =
  (overrides: Partial<HouseProgramPageView> = {}) =>
  () =>
    of(houseProgramPageView(overrides));

async function render(options: Options = {}) {
  const calls: string[] = [];
  const api = {
    page: vi.fn(options.page ?? pageOf()),
    programs: vi.fn(options.shelf ?? (() => of(toHousePrograms(housePrograms())))),
    start: vi.fn(() => {
      calls.push('start');
      return (options.start ?? (() => of(toHouseProgramStarted(startedView()))))();
    }),
    recordMax: vi.fn(),
  };
  const housePlans = {
    plans: vi.fn(options.plans ?? (() => of(toHousePlans(housePlansView())))),
  };
  const health = options.healthCheck ?? fakeHealthCheck();
  const toast = { show: vi.fn() };
  const answersApi = {
    change: vi.fn(
      options.changeAnswers ??
        ((request: { days: readonly string[] | null; version: number }) =>
          Promise.resolve(
            finishedProfile({
              selfDirected: true,
              answers: { ...ANSWERS, days: [...(request.days ?? [])] as never },
              version: request.version + 1,
            }),
          )),
    ),
  };
  const coachCard = signal<HouseCoach | null>(null);
  const houseCoach = {
    card: coachCard.asReadonly(),
    read: vi.fn(() => {
      const answer = options.coach ?? null;
      coachCard.set(answer);
      return Promise.resolve(answer);
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'training/house-programs', component: ShelfStub },
        { path: 'training/house-programs/:listingId', component: HouseProgramPage },
        { path: 'training/program', component: TrainingStub },
      ]),
      { provide: HouseProgramsApi, useValue: api },
      { provide: HouseCoachStore, useValue: houseCoach },
      {
        provide: ApiClient,
        useValue: {
          createMediaAccess: vi.fn((assetId: string) =>
            of(access({ assetId, kind: 'Video', url: `/api/media/${assetId}/content` })),
          ),
          createMediaAccessBatch: vi.fn(() => of({ items: [] })),
          getSelfProfile: vi.fn(
            options.self ??
              (() => of(finishedProfile({ selfDirected: true, answers: { ...ANSWERS } }))),
          ),
          getOwnCoach: vi.fn(
            options.ownCoach ??
              (() => of({ name: 'Nadim Khoury', foundingCoach: false, lines: [] })),
          ),
        },
      },
      { provide: HousePlansApi, useValue: housePlans },
      { provide: AnswersApi, useValue: answersApi },
      {
        provide: CsrfService,
        useValue: {
          refresh: vi.fn(() => {
            calls.push('csrf');
            return Promise.resolve();
          }),
        },
      },
      { provide: UiToast, useValue: toast },
      { provide: AuthStore, useValue: { user: signal({ id: 'account-1' }) } },
      health.provider,
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  });
  if (options.healthCheck === undefined) {
    health.fake.ask.mockImplementation(() => {
      calls.push('health');
      return Promise.resolve(true);
    });
  }
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/training/house-programs/${options.listingId ?? BASE_1_LISTING}`);
  await settle(harness.fixture);
  const dayChanged = vi.spyOn(TestBed.inject(ClientDayStore), 'changed');
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    api,
    housePlans,
    answersApi,
    houseCoach,
    calls,
    toast,
    dayChanged,
    health: health.fake,
    settle: () => settle(harness.fixture),
  };
}

/** A trainee's answers with a count of days and no weekdays: only weekdays place a program (CX20b1). */
const ANSWERS = {
  experience: 'UnderAYear',
  place: null,
  days: [],
  daysPerWeek: 2,
  daysPerWeekNotSure: false,
  goal: 'BuildMuscle',
} as const;

/** The newest open dialog or sheet, which the kit draws outside the page. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const texts = (host: ParentNode, selector: string) =>
  Array.from(host.querySelectorAll(selector)).map(textOf);

/** The page's program with these fields, everything else Strength Base 1's on Free. */
const withProgram = (overrides: Partial<HouseProgramView>) =>
  pageOf({ program: houseProgram(overrides) });

describe('HouseProgramPage, a program’s page (CX20b7)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    vi.restoreAllMocks();
  });

  it('shows the kit’s skeleton while the page is read', async () => {
    const pending = new Subject<HouseProgramPageView>();
    const { host } = await render({ page: () => pending });

    expect(host.querySelector('app-skeleton')).not.toBeNull();
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(textOf(host.querySelector('[data-back]'))).toBe('Programs');
  });

  it('reads the page by its listing and the shelf beside it', async () => {
    const { api } = await render();

    expect(api.page).toHaveBeenCalledExactlyOnceWith(BASE_1_LISTING);
    expect(api.programs).toHaveBeenCalledOnce();
  });

  describe('its head', () => {
    it('names the program, its coach, its promise, and leads the way back to the shelf', async () => {
      const { host, houseCoach } = await render({
        coach: JOELLE,
        page: withProgram({ promise: 'Two days a week to a stronger squat.' }),
      });

      expect(houseCoach.read).toHaveBeenCalledOnce();
      const hero = host.querySelector('[data-hero]')!;
      const heading = hero.querySelector('h1')!;
      expect(textOf(heading)).toBe('Strength Base 1');
      expect(document.activeElement).toBe(heading);
      expect(textOf(hero.querySelector('[data-by-coach]'))).toBe('by Joelle');
      expect(textOf(hero.querySelector('[data-promise]'))).toBe(
        'Two days a week to a stronger squat.',
      );
      expect(hero.querySelector('[data-free]')).toBeNull();
      const back = host.querySelector('[data-back]')!;
      expect(textOf(back)).toBe('Programs');
      expect(back.getAttribute('href')).toBe('/training/house-programs');
      // The way back stands first.
      expect(host.querySelector('.program-page')!.firstElementChild).toBe(back);
    });

    it('names no coach while the house names none, and says “Free” on a start-here program', async () => {
      const { host } = await render({
        listingId: STARTER_LISTING,
        page: pageOf({ program: starterProgram(), tryDay: null, laterWeeks: 'SameLifts' }),
      });

      const hero = host.querySelector('[data-hero]')!;
      expect(textOf(hero.querySelector('h1'))).toBe('Full Body Starter');
      expect(hero.querySelector('[data-by-coach]')).toBeNull();
      expect(textOf(hero.querySelector('[data-promise]'))).toBe(
        'Your first 3 weeks in a gym, three days a week.',
      );
      expect(textOf(hero.querySelector('[data-free]'))).toBe('Free');
    });

    it('says whom it is for always, a level set or not, then the fact line and what it needs', async () => {
      const { host } = await render({
        page: withProgram({ level: 'UsedABarbell', minutesPerSession: 50 }),
      });

      const who = host.querySelector('[data-who]')!;
      expect(textOf(who.querySelector('h2'))).toBe('Who it’s for');
      expect(textOf(who.querySelector('[data-suits]'))).toBe(
        'New to the barbell, two days a week.',
      );
      expect(textOf(who.querySelector('[data-facts]'))).toBe(
        '2 weeks · 2 days a week · about 50 minutes · for people who’ve used a barbell',
      );
      expect(textOf(who.querySelector('[data-needs]'))).toBe('What you need: a barbell');
    });
  });

  describe('the week on the bar', () => {
    it('draws week 1 as a start today would place it, with its caption and its days for a screen reader', async () => {
      const { host } = await render();

      const week = host.querySelector('[data-week-bar]')!;
      expect(week.getAttribute('role')).toBe('group');
      expect(week.querySelector('app-week-bar svg')!.getAttribute('aria-hidden')).toBe('true');
      // Monday first: Tuesday holds B, Saturday A.
      expect(texts(week, 'app-week-bar .session')).toEqual(['', 'B', '', '', '', 'A', '']);
      expect(week.querySelectorAll('app-week-bar .plate')).toHaveLength(4);
      expect(textOf(week.querySelector('[data-week-caption]'))).toBe(
        'Its days if you start today.',
      );
      expect(texts(week, '[data-week-days] li')).toEqual(['Saturday: Day A', 'Tuesday: Day B']);
    });

    it('says “Your days.” where the program follows the trainee’s days, a start-here program’s too', async () => {
      const { host } = await render({
        listingId: STARTER_LISTING,
        page: pageOf({
          program: starterProgram({ followsOwnDays: true }),
          weekOne: [...pageWeekOne(), { ...pageWeekOne()[0], sessionId: 'day-c', name: 'Day C' }],
          tryDay: null,
        }),
      });

      expect(textOf(host.querySelector('[data-week-caption]'))).toBe('Your days.');
    });

    it('says a start-here program’s days are its own with none chosen', async () => {
      const { host } = await render({
        listingId: STARTER_LISTING,
        page: pageOf({
          program: starterProgram(),
          weekOne: [...pageWeekOne(), { ...pageWeekOne()[0], sessionId: 'day-c', name: 'Day C' }],
          tryDay: null,
        }),
      });

      expect(textOf(host.querySelector('[data-week-caption]'))).toBe(
        'Its days if you start today.',
      );
    });

    it('is left out while the reader runs this program', async () => {
      const { host } = await render({
        page: pageOf({
          pass: proPass(),
          running: runningBlock({ listingId: BASE_1_LISTING }),
        }),
      });

      expect(host.querySelector('[data-week-bar]')).toBeNull();
      expect(host.querySelector('[data-week-one]')).not.toBeNull();
    });

    it('is left out with no days, two sessions on one weekday, or dates past seven days', async () => {
      for (const firstWeekDays of [
        [],
        ['2026-11-14', '2026-11-14'],
        ['2026-11-14', '2026-11-22'],
      ]) {
        const { host } = await render({ page: withProgram({ firstWeekDays }) });
        expect(host.querySelector('[data-week-bar]')).toBeNull();
        TestBed.resetTestingModule();
      }
    });
  });

  describe('week 1, in full', () => {
    it('explains the sets once and opens every day with its note and moves', async () => {
      const { host } = await render();

      const week = host.querySelector('[data-week-one]')!;
      expect(textOf(week.querySelector('h2'))).toBe('Week 1, in full');
      expect(textOf(week.querySelector('[data-sets-explained]'))).toBe(
        '3 × 5: lift it 5 times, rest, then do that twice more.',
      );
      const days = Array.from(week.querySelectorAll('[data-program-day]'));
      expect(days.map((day) => textOf(day.querySelector('h3')))).toEqual(['Day A', 'Day B']);
      expect(days[0].querySelector('[data-day-note]')).toBeNull();
      expect(textOf(days[1].querySelector('[data-day-note]'))).toBe(
        'Same lifts, a touch heavier than Day A.',
      );
      // Day A's moves each say their own number; Day B's share one, said once under its name.
      expect(days[0].querySelector('[data-day-lede]')).toBeNull();
      expect(texts(days[0], '[data-could-lift]')).toEqual([
        'Pick a weight you could lift about 7 times.',
        'Pick a weight you could lift about 14 times.',
      ]);
      expect(textOf(days[1].querySelector('[data-day-lede]'))).toBe(
        'Pick weights you could lift about 10 times.',
      );
      expect(days[1].querySelector('[data-could-lift]')).toBeNull();
      expect(texts(days[0], '[data-sets]')).toEqual([
        '3 × 5 + 1 warm-up set · rest 3:00',
        '2 × 8–12 · rest 2:00',
      ]);
    });

    it('lets a move with a demo open it by its name, and a move with none is a plain name', async () => {
      const { host } = await render();

      const [squat, row] = Array.from(
        host.querySelectorAll('[data-program-day]')[0].querySelectorAll('[data-move]'),
      );
      const squatName = squat.querySelector('h4')!;
      expect(squatName.querySelector('app-exercise-demo')).not.toBeNull();
      expect(textOf(squatName)).toBe('Back squat');
      // Plain rows: no grey play button beside a name, and none at all on a move with no demo.
      expect(squat.querySelector('.tools app-exercise-demo')).toBeNull();
      const rowName = row.querySelector('h4')!;
      expect(rowName.querySelector('app-exercise-demo')).toBeNull();
      expect(textOf(rowName)).toBe('Barbell row');
      expect(row.querySelector('app-exercise-demo')).toBeNull();
    });

    it('unfolds “How to do it” where TB Gym has its steps', async () => {
      const page = await render();

      const [squat, row] = Array.from(
        page.host.querySelectorAll('[data-program-day]')[0].querySelectorAll('[data-move]'),
      );
      expect(row.querySelector('app-disclosure')).toBeNull();
      await toggleFold(page.harness.fixture, squat, 'How to do it');
      expect(textOf(squat.querySelector('.how-text'))).toBe(
        'Bar on your upper back. Sit down between your heels.',
      );
    });

    it('keeps its headings in order: the name, then the sections, each day, each move', async () => {
      const { host } = await render({ coach: JOELLE });

      const headings = Array.from(host.querySelectorAll('h1, h2, h3, h4')).map(
        (heading) => `${heading.tagName}:${textOf(heading)}`,
      );
      expect(headings).toEqual([
        'H1:Strength Base 1',
        'H2:Who it’s for',
        'H2:Week 1, in full',
        'H3:Day A',
        'H4:Back squat',
        'H4:Barbell row',
        'H3:Day B',
        'H4:Back squat',
        'H4:Barbell row',
        'H2:Week 2',
        'H2:From Joelle',
        // The price block, after the questions (CX20b8).
        'H2:Pro',
      ]);
    });
  });

  describe('the later weeks and the house’s words', () => {
    it('says the later weeks in one sentence, and the words the house wrote under “From {Coach}”', async () => {
      const { host } = await render({ coach: JOELLE, page: withProgram({ weeks: 4 }) });

      const later = host.querySelector('[data-later-weeks]')!;
      expect(textOf(later.querySelector('h2'))).toBe('Weeks 2 to 4');
      expect(textOf(later.querySelector('p'))).toBe('The same lifts, a little heavier each week.');
      const words = host.querySelector('[data-from-coach]')!;
      expect(textOf(words.querySelector('h2'))).toBe('From Joelle');
      expect(textOf(words.querySelector('p'))).toBe(
        'Squat and row twice a week, adding a little each week.',
      );
      expect(words.querySelector('p')!.getAttribute('dir')).toBe('auto');
    });

    it('says nothing of later weeks for a one-week program, and “About this program” with no coach', async () => {
      const { host } = await render({ page: withProgram({ weeks: 1 }) });

      expect(host.querySelector('[data-later-weeks]')).toBeNull();
      expect(textOf(host.querySelector('[data-from-coach] h2'))).toBe('About this program');
    });

    it('draws nothing of the house’s words while they are empty', async () => {
      const { host } = await render({ coach: JOELLE, page: withProgram({ description: null }) });

      expect(host.querySelector('[data-from-coach]')).toBeNull();
    });
  });

  describe('the six questions', () => {
    it('are six closed folds in a region named Questions, with no visible heading', async () => {
      const { host } = await render();

      const questions = host.querySelector('[data-questions]')!;
      expect(questions.tagName).toBe('SECTION');
      expect(questions.getAttribute('aria-label')).toBe('Questions');
      expect(questions.querySelector('h2, h3')).toBeNull();
      const folds = Array.from(questions.querySelectorAll('details'));
      expect(folds.map((fold) => textOf(fold.querySelector('summary')))).toEqual([
        'What if I miss a day?',
        'Can I stop?',
        'I’ve never done these lifts',
        'What if it’s too heavy?',
        'Can I do it at home?',
        'What comes after?',
      ]);
      expect(folds.every((fold) => !fold.open)).toBe(true);
    });

    it('name the starter and the next block once the shelf has answered', async () => {
      const page = await render();

      const questions = page.host.querySelector('[data-questions]')!;
      await toggleFold(page.harness.fixture, questions, 'I’ve never done these lifts');
      expect(textOf(questions.querySelector('[data-question="new"]'))).toContain(
        'If lifting is new to you, start with Full Body Starter: it is free.',
      );
      await toggleFold(page.harness.fixture, questions, 'What comes after?');
      expect(textOf(questions.querySelector('[data-question="after"]'))).toContain(
        'Strength Base 2, block 2 of Strength Base. It opens once this block has run to its last day.',
      );
    });

    it('leave out what names another program while the shelf is unread, and never wait for it', async () => {
      const shelf = new Subject<HousePrograms>();
      const page = await render({ shelf: () => shelf });

      // The page is drawn before the shelf answers.
      expect(page.host.querySelector('[data-hero]')).not.toBeNull();
      const questions = page.host.querySelector('[data-questions]')!;
      await toggleFold(page.harness.fixture, questions, 'I’ve never done these lifts');
      expect(textOf(questions.querySelector('[data-question="new"]'))).not.toContain('start with');
      await toggleFold(page.harness.fixture, questions, 'What comes after?');
      expect(textOf(questions.querySelector('[data-question="after"]'))).toContain(
        'You can run it again from week 1, or choose another program on Programs.',
      );
    });
  });

  describe('its other states', () => {
    it('says a page that cannot be read, and Try again reads it again', async () => {
      let fail = true;
      const page = await render({
        page: () => (fail ? refuse(500)() : of(houseProgramPageView())),
      });

      const failed = page.host.querySelector('[data-page-failed]')!;
      expect(textOf(failed.querySelector('[role="alert"]'))).toBe(
        'This program couldn’t be loaded.',
      );
      fail = false;
      failed.querySelector<HTMLButtonElement>('button')!.click();
      await page.settle();
      expect(page.api.page).toHaveBeenCalledTimes(2);
      expect(textOf(page.host.querySelector('h1'))).toBe('Strength Base 1');
    });

    it('says Training is closed in the trainee’s words, and nothing else of the page', async () => {
      const { host, houseCoach } = await render({
        page: pageOf({
          isAllowed: false,
          accessReason: 'Blocked',
          today: null,
          program: null,
          weekOne: [],
          laterWeeks: null,
          tryDay: null,
        }),
      });

      const closed = host.querySelector('[data-page-closed]')!;
      expect(textOf(closed.querySelector('h1'))).toBe('Training is closed for now');
      expect(textOf(closed.querySelector('p'))).not.toBe('');
      expect(host.querySelector('[data-hero]')).toBeNull();
      expect(host.querySelector('[data-questions]')).toBeNull();
      expect(houseCoach.read).not.toHaveBeenCalled();
    });

    it('says TB Gym doesn’t offer the program now where the shelf answers', async () => {
      const { host } = await render({ page: refuse(404) });

      const gone = host.querySelector('[data-not-offered]')!;
      expect(textOf(gone.querySelector('h1'))).toBe('TB Gym doesn’t offer this program now.');
      const link = gone.querySelector('a')!;
      expect(textOf(link)).toBe('Programs');
      expect(link.getAttribute('href')).toBe('/training/house-programs');
      expect(host.querySelector('[data-back]')).toBeNull();
    });

    it('reads the shelf’s own words to a reader the programs are not open to', async () => {
      const { host } = await render({ page: refuse(404), shelf: refuse(404) });

      const gone = host.querySelector('[data-programs-gone]')!;
      expect(textOf(gone.querySelector('h1'))).toBe('Programs aren’t open here');
      expect(textOf(gone.querySelector('p'))).toBe(
        'TB Gym’s programs are for people who train with TB Gym on their own.',
      );
      expect(gone.querySelector('a')!.getAttribute('href')).toBe('/training/program');
      expect(host.querySelector('[data-not-offered]')).toBeNull();
    });

    it('does not guess who reads it when the shelf cannot be read either', async () => {
      const { host } = await render({ page: refuse(404), shelf: refuse(500) });

      expect(textOf(host.querySelector('[data-page-failed] [role="alert"]'))).toBe(
        'This program couldn’t be loaded.',
      );
    });

    it('reads the same body on Free, under Pro and on Max; only the block and the foot differ (CX20b8)', async () => {
      for (const view of [
        houseProgramPageView(),
        houseProgramPageView({
          pass: proPass(),
          program: houseProgram({ canStart: true, refusal: null }),
        }),
        // On Max, a coach's program running, started from no listing: this page's bar still stands.
        houseProgramPageView({ running: runningBlock({ name: 'Coach’s block', listingId: null }) }),
      ]) {
        const { host } = await render({ page: () => of(view) });
        expect(textOf(host.querySelector('h1'))).toBe('Strength Base 1');
        expect(host.querySelector('[data-week-bar]')).not.toBeNull();
        expect(host.querySelector('[data-questions]')).not.toBeNull();
        expect(host.querySelector('[data-plan-block]')).not.toBeNull();
        TestBed.resetTestingModule();
      }
    });
  });
});

describe('HouseProgramPage, its price and its foot (CX20b8)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    vi.restoreAllMocks();
  });

  const TRY_SESSION = '00000000-0000-4000-8000-000000005001';
  const TRY_WORKOUT = '00000000-0000-4000-8000-00000000fa01';
  const plansOf =
    (overrides: Parameters<typeof housePlansView>[0] = {}) =>
    () =>
      of(toHousePlans(housePlansView(overrides)));
  const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
  /** Strength Base 1 under Pro, its max typed: it can start until Fri 27 Nov. */
  const proView = (overrides: Partial<HouseProgramPageView> = {}) =>
    houseProgramPageView({
      pass: proPass(),
      program: houseProgram({
        maxes: [typed],
        canStart: true,
        refusal: null,
        lastStartDay: '2026-11-27',
      }),
      ...overrides,
    });
  const maxProfile = () =>
    of(finishedProfile({ selfDirected: true, coachedByTheHouse: true, answers: { ...ANSWERS } }));
  const foot = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-program-foot]');
  const filled = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('.tb-button--filled, .tb-button--accent')).filter(
      (control) => !control.closest('app-exercise-demo'),
    );

  describe('the price block', () => {
    it('on Free says Pro, what it adds, the price and the days to start, after the questions, naming no seller', async () => {
      const { host } = await render({
        page: pageOf({
          startDaysOfferId: proPlusOffer().offerId,
          program: houseProgram({ startDays: 8 }),
        }),
        plans: plansOf({ asksOpen: false }),
      });

      const block = host.querySelector('[data-plan-block="free"]')!;
      expect(textOf(block.querySelector('h2'))).toBe('Pro');
      expect(texts(block, 'p')).toEqual([
        'Adds to Free: TB Gym’s programs, one at a time.',
        'With Pro · USD 47.50 for 4 weeks · paying opens soon',
        'With Pro for 4 weeks you have 8 days to start it.',
      ]);
      expect(textOf(block)).not.toMatch(/sold|seller/i);
      const questions = host.querySelector('[data-questions]')!;
      expect(
        questions.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('with the plans unread says “With Pro” and leaves the rest out', async () => {
      const { host } = await render({ plans: refuse(500) });

      expect(texts(host.querySelector('[data-plan-block="free"]')!, 'p')).toEqual(['With Pro']);
    });

    it('under Pro says when the plan ends and the day to start by, and reads no plans', async () => {
      const { host, housePlans } = await render({ page: () => of(proView()) });

      const block = host.querySelector('[data-plan-block="pro"]')!;
      expect(textOf(block.querySelector('h2'))).toBe('Pro until Fri 11 Dec');
      expect(texts(block, 'p')).toEqual([
        'Start by Fri 27 Nov. It has to end before your plan does.',
      ]);
      expect(housePlans.plans).not.toHaveBeenCalled();
    });

    it('on Max says the coach picks the program, or that TB Gym will give a coach, and has no foot', async () => {
      const { host } = await render({ self: maxProfile });

      expect(textOf(host.querySelector('[data-plan-block="max"]'))).toBe(
        'You’re on Max, so your coach picks your program and puts it on Training.',
      );
      expect(foot(host)).toBeNull();
      expect(host.querySelector('[data-try-day]')).toBeNull();
      TestBed.resetTestingModule();

      const waiting = await render({
        self: maxProfile,
        ownCoach: () => throwError(() => new HttpErrorResponse({ status: 404 })),
      });
      expect(textOf(waiting.host.querySelector('[data-plan-block="max"]'))).toBe(
        'You’re on Max. TB Gym will give you a new coach, who picks your program.',
      );
    });

    it('draws none on a start-here program, whose foot leads to its card on Programs (L235)', async () => {
      const { host } = await render({
        page: withProgram(starterProgram()),
        listingId: STARTER_LISTING,
      });

      expect(host.querySelector('[data-plan-block]')).toBeNull();
      const link = foot(host)!.querySelector<HTMLAnchorElement>('[data-to-card]')!;
      expect(textOf(link)).toBe('Start it on Programs');
      expect(link.getAttribute('href')).toBe(`/training/house-programs#program-${STARTER_LISTING}`);
      expect(link.classList).toContain('tb-button--filled');
      expect(host.querySelector('[data-try-day]')).toBeNull();
    });
  });

  describe('the foot on Free', () => {
    it('with asks open: Get Pro to start, filled, to Membership; the try outlined, to its session’s page', async () => {
      const { host } = await render();

      const shown = foot(host)!;
      const getPro = shown.querySelector<HTMLAnchorElement>('[data-get-pro-start]')!;
      expect(textOf(getPro)).toBe('Get Pro to start');
      expect(getPro.getAttribute('aria-label')).toBe('Get Pro to start Strength Base 1');
      expect(getPro.getAttribute('href')).toBe('/plan');
      expect(getPro.classList).toContain('tb-button--filled');
      const tryDay = shown.querySelector<HTMLAnchorElement>('[data-try-day]')!;
      expect(textOf(tryDay)).toBe('Try Day A free');
      expect(tryDay.getAttribute('aria-label')).toBe('Try Day A free, Strength Base 1');
      expect(tryDay.getAttribute('href')).toBe(`/training/house-sessions/${TRY_SESSION}`);
      expect(tryDay.classList).toContain('tb-button--outlined');
      expect(filled(host)).toEqual([getPro]);
    });

    it('with paying not open: “Paying opens soon” as a quiet line, and the try filled (L232)', async () => {
      const { host } = await render({ plans: plansOf({ asksOpen: false }) });

      const shown = foot(host)!;
      expect(textOf(shown.querySelector('[data-paying-soon]'))).toBe('Paying opens soon');
      expect(shown.querySelector('[data-get-pro-start]')).toBeNull();
      expect(filled(host)).toEqual([shown.querySelector('[data-try-day]')]);
    });

    it('with an ask waiting: says so with Membership, the try outlined, nothing filled', async () => {
      const { host } = await render({ plans: plansOf({ asks: [proPlusAsk()] }) });

      const shown = foot(host)!;
      expect(textOf(shown.querySelector('[data-asked]'))).toBe(
        'You asked for Pro. Membership shows where it stands.',
      );
      expect(shown.querySelector('[data-my-plan]')?.getAttribute('href')).toBe('/plan');
      expect(shown.querySelector('[data-try-day]')?.classList).toContain('tb-button--outlined');
      expect(filled(host)).toEqual([]);
    });

    it('with Pro not on sale: the try alone, filled', async () => {
      const { host } = await render({ plans: plansOf({ plans: [] }) });

      expect(foot(host)!.querySelector('[data-get-pro-start], [data-paying-soon]')).toBeNull();
      expect(filled(host)).toEqual([foot(host)!.querySelector('[data-try-day]')]);
    });

    it('says a try in progress with Carry on, a finished one with its workout, and one held with none', async () => {
      const at = (tryDay: HouseProgramPageView['tryDay']) =>
        render({ page: pageOf({ tryDay }), plans: plansOf({ asksOpen: false }) });
      let shown = foot(
        (
          await at({
            sessionId: TRY_SESSION,
            name: 'Day A',
            triedOn: '2026-11-14',
            workout: {
              workoutExecutionId: TRY_WORKOUT,
              status: 'InProgress',
              startedOn: '2026-11-14',
            },
          })
        ).host,
      )!;
      expect(textOf(shown.querySelector('[data-try-line]'))).toBe(
        'You started Day A on Sat 14 Nov.',
      );
      const carryOn = shown.querySelector<HTMLAnchorElement>('[data-try-carry-on]')!;
      expect(textOf(carryOn)).toBe('Carry on');
      expect(carryOn.getAttribute('href')).toBe(`/training/house-sessions/${TRY_SESSION}`);
      expect(carryOn.classList).toContain('tb-button--filled');
      TestBed.resetTestingModule();

      shown = foot(
        (
          await at({
            sessionId: TRY_SESSION,
            name: 'Day A',
            triedOn: '2026-11-12',
            workout: {
              workoutExecutionId: TRY_WORKOUT,
              status: 'Completed',
              startedOn: '2026-11-12',
            },
          })
        ).host,
      )!;
      expect(textOf(shown.querySelector('[data-try-line]'))).toBe('You tried Day A on Thu 12 Nov.');
      expect(shown.querySelector('[data-open-workout]')?.getAttribute('href')).toBe(
        `/training/workouts/${TRY_WORKOUT}`,
      );
      expect(shown.querySelector('[data-try-day]')).toBeNull();
      TestBed.resetTestingModule();

      shown = foot(
        (await at({ sessionId: TRY_SESSION, name: 'Day A', triedOn: '2026-11-12', workout: null }))
          .host,
      )!;
      expect(textOf(shown.querySelector('[data-try-line]'))).toBe(
        'You tried Day A of Strength Base 1 already. The whole program comes with Pro.',
      );
      expect(shown.querySelector('a')).toBeNull();
    });

    it('draws no try without one in the read', async () => {
      const { host } = await render({ page: pageOf({ tryDay: null }) });

      expect(host.querySelector('[data-try-day]')).toBeNull();
      expect(foot(host)!.querySelector('[data-get-pro-start]')).not.toBeNull();
    });

    it('comes last on the page, after the folds, for the keyboard', async () => {
      const { host } = await render();

      const focusable = Array.from(
        host.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), summary'),
      ).filter((control) => !control.closest('app-exercise-demo'));
      expect(focusable.slice(-2).map((control) => textOf(control))).toEqual([
        'Get Pro to start',
        'Try Day A free',
      ]);
    });
  });

  describe('the foot under Pro', () => {
    it('offers Start this program, and no try', async () => {
      const { host } = await render({ page: () => of(proView()) });

      const start = foot(host)!.querySelector<HTMLButtonElement>('[data-start-program]')!;
      expect(textOf(start)).toBe('Start this program');
      expect(filled(host)).toEqual([start]);
      expect(host.querySelector('[data-try-day]')).toBeNull();
    });

    it('opens the start sheet with the read’s week, starts under a key after the check, says so and lands on Training', async () => {
      const { host, api, calls, toast, dayChanged, settle } = await render({
        page: () => of(proView({ weekStartsOn: 'Saturday' })),
      });

      press(foot(host)!, 'Start this program');
      await settle();
      await settle();
      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Start Strength Base 1');
      expect(textOf(sheet.querySelector('[data-days-line]'))).toBe(
        'Its days if you start today: Sat and Tue',
      );
      expect(textOf(sheet.querySelector('[data-last-start-line]'))).toBe(
        'Start today, or any day until Fri 27 Nov: all 2 weeks then fit inside your Pro.',
      );
      // The days question's letters follow the house's week, from the page's read.
      press(sheet, 'Change your days');
      await settle();
      const question = dialog()!;
      expect(question).not.toBe(sheet);
      expect(question.querySelector('button.letter')?.getAttribute('data-day')).toBe('Saturday');
      question.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
      await settle();
      expect(dialog()).toBe(sheet);

      press(dialog()!, 'Start today');
      await settle();
      await settle();
      expect(calls).toEqual(['health', 'csrf', 'start']);
      const [listingId, request] = api.start.mock.calls[0] as unknown as [
        string,
        { templateVersionId: string; idempotencyKey: string },
      ];
      expect(listingId).toBe(BASE_1_LISTING);
      expect(request.templateVersionId).toBe(houseProgram().templateVersionId);
      expect(dayChanged).toHaveBeenCalled();
      expect(toast.show).toHaveBeenCalledWith(
        'Strength Base 1 started. Its sessions are on Today and Training.',
        { tone: 'success' },
      );
      expect(TestBed.inject(Router).url).toBe('/training/program');
    });

    it('offers Start where only a max is missing, and the sheet asks for it (E25)', async () => {
      const { host, settle } = await render({
        page: () =>
          of(
            houseProgramPageView({
              pass: proPass(),
              program: houseProgram({
                refusal: 'house_program_needs_maxes',
                lastStartDay: '2026-11-27',
              }),
            }),
          ),
      });

      press(foot(host)!, 'Start this program');
      await settle();
      await settle();
      expect(dialog()!.querySelector('input')).not.toBeNull();
    });

    it('reads the page again when the sheet changes the days: the sheet’s line and the bar follow', async () => {
      const page = vi
        .fn<(listingId: string) => Observable<HouseProgramPageView>>()
        .mockReturnValueOnce(of(proView()))
        .mockReturnValue(
          of(
            proView({
              program: houseProgram({
                maxes: [typed],
                canStart: true,
                refusal: null,
                lastStartDay: '2026-11-27',
                firstWeekDays: ['2026-11-19', '2026-11-21'],
                followsOwnDays: true,
              }),
            }),
          ),
        );
      const { host, api, answersApi, settle } = await render({
        page,
        self: () =>
          of(finishedProfile({ selfDirected: true, answers: { ...ANSWERS }, version: 4 })),
      });
      expect(textOf(host.querySelector('[data-week-caption]'))).toBe(
        'Its days if you start today.',
      );

      press(foot(host)!, 'Start this program');
      await settle();
      await settle();
      const sheet = dialog()!;
      press(sheet, 'Change your days');
      await settle();
      const question = dialog()!;
      question.querySelector<HTMLButtonElement>('button.letter[data-day="Thursday"]')!.click();
      question.querySelector<HTMLButtonElement>('button.letter[data-day="Saturday"]')!.click();
      await settle();
      press(question, 'Save');
      await settle();
      await settle();
      await settle();

      expect(answersApi.change).toHaveBeenCalledWith(
        expect.objectContaining({ days: ['Thursday', 'Saturday'], version: 4 }),
      );
      expect(api.page).toHaveBeenCalledTimes(2);
      // Quietly: the page stayed drawn under the sheet, which is the one open.
      expect(host.querySelector('[data-hero]')).not.toBeNull();
      expect(dialog()).toBe(sheet);
      expect(textOf(sheet.querySelector('[data-days-line]'))).toBe('Your days: Thu and Sat');
      expect(textOf(host.querySelector('[data-week-caption]'))).toBe('Your days.');
      expect(texts(host, '[data-week-bar] app-week-bar .session')).toEqual([
        '',
        '',
        '',
        'A',
        '',
        'B',
        '',
      ]);
    });

    it('says a Start refused after the sheet in the foot, the page read again', async () => {
      const { host, api, settle } = await render({
        page: () => of(proView()),
        start: () =>
          throwError(
            () =>
              new HttpErrorResponse({ status: 409, error: { code: 'house_program_daily_limit' } }),
          ),
      });

      press(foot(host)!, 'Start this program');
      await settle();
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();
      await settle();

      expect(api.page).toHaveBeenCalledTimes(2);
      const problem = foot(host)!.querySelector('[data-foot-problem]')!;
      expect(problem.getAttribute('role')).toBe('alert');
      expect(textOf(problem)).toBe(
        'Your programs changed since you read them. Here they are again.',
      );
      expect(TestBed.inject(Router).url).toBe(`/training/house-programs/${BASE_1_LISTING}`);
    });

    it('says any other refusal in the card’s words with no button', async () => {
      const { host } = await render({
        page: () =>
          of(
            houseProgramPageView({
              pass: proPass(),
              program: powerbuilding({ maxes: [typed], refusal: 'house_program_does_not_fit' }),
            }),
          ),
      });

      expect(textOf(foot(host)!.querySelector('[data-foot-refusal]'))).toBe(
        'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
      );
      expect(foot(host)!.querySelector('a, button')).toBeNull();
    });

    it('says the program running with Open Training, and a workout left open with the way to finish it', async () => {
      const { host } = await render({
        page: () =>
          of(
            proView({
              running: runningBlock({ listingId: BASE_1_LISTING }),
              program: houseProgram({ refusal: 'mesocycle_overlap' }),
            }),
          ),
      });
      expect(textOf(foot(host)!.querySelector('[data-foot-running]'))).toBe(
        'Strength Base 1 runs until Fri 27 Nov.',
      );
      expect(foot(host)!.querySelector('[data-open-training]')?.getAttribute('href')).toBe(
        '/training/program',
      );
      TestBed.resetTestingModule();

      const left = await render({
        page: pageOf({
          running: runningBlock({
            listingId: BASE_1_LISTING,
            planEnded: true,
            planCancelled: true,
            openWorkoutSessionId: TRY_WORKOUT,
          }),
        }),
      });
      expect(textOf(foot(left.host)!.querySelector('[data-left-open]'))).toBe(
        'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
      );
      expect(foot(left.host)!.querySelector('[data-finish-workout]')?.getAttribute('href')).toBe(
        `/training/today?sessionId=${TRY_WORKOUT}`,
      );
      expect(left.host.querySelector('[data-try-day]')).toBeNull();
    });
  });

  it('holds the foot above the dock only while the window is at least 40 root ems high (L238)', async () => {
    const height = Object.getOwnPropertyDescriptor(window, 'innerHeight')!;
    onTestFinished(() => {
      Object.defineProperty(window, 'innerHeight', height);
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    const { host, settle } = await render();
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(foot(host)!.classList).toContain('held');

    document.documentElement.style.fontSize = '200%';
    onTestFinished(() => {
      document.documentElement.style.fontSize = '';
    });
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(foot(host)!.classList).not.toContain('held');
  });

  describe('a program run before (the trainee fix plan’s CX22c, L289, L294)', () => {
    const ranView = (overrides: Partial<HouseProgramPageView> = {}) =>
      houseProgramPageView({ pass: proPass(), program: ranBeforeProgram(), ...overrides });

    it('under Pro says "You finished it on {day}." above "Run it again, heavier", which opens "Run {program} again"', async () => {
      const { host, settle } = await render({ page: () => of(ranView()) });

      const at = foot(host)!;
      const line = at.querySelector('[data-ran-before]')!;
      expect(textOf(line)).toBe('You finished it on Fri 23 Oct.');
      const start = at.querySelector<HTMLButtonElement>('[data-start-program]')!;
      expect(textOf(start)).toBe('Run it again, heavier');
      expect(start.getAttribute('aria-label')).toBe('Run Strength Base 1 again, heavier');
      expect(line.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(filled(host)).toEqual([start]);

      press(at, 'Run it again, heavier');
      await settle();
      await settle();
      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Run Strength Base 1 again');
      expect(textOf(sheet.querySelector('[data-last-run-words]'))).toBe(
        'These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.',
      );
    });

    it('on Free says the line above the foot’s own words, with no Start', async () => {
      const { host } = await render({
        page: pageOf({
          program: ranBeforeProgram({ canStart: false, refusal: 'house_program_needs_pass' }),
        }),
      });

      const at = foot(host)!;
      expect(at.firstElementChild?.matches('[data-ran-before]')).toBe(true);
      expect(textOf(at.querySelector('[data-ran-before]'))).toBe('You finished it on Fri 23 Oct.');
      expect(at.querySelector('[data-start-program]')).toBeNull();
      expect(at.querySelector('[data-get-pro-start]')).not.toBeNull();
    });

    it('says no line while it runs, while it holds its days, with no run that reached its end, or for a stopped one', async () => {
      const running = await render({
        page: () => of(ranView({ running: runningBlock({ listingId: BASE_1_LISTING }) })),
      });
      expect(running.host.querySelector('[data-ran-before]')).toBeNull();
      TestBed.resetTestingModule();

      const holding = await render({
        page: () =>
          of(
            ranView({
              finished: {
                programId: LAST_RUN_ID,
                name: 'Strength Base 1',
                endDateExclusive: '2026-11-28',
              },
              program: ranBeforeProgram({
                canStart: false,
                refusal: 'mesocycle_overlap',
                opensOn: '2026-11-28',
              }),
            }),
          ),
      });
      expect(holding.host.querySelector('[data-ran-before]')).toBeNull();
      expect(holding.host.querySelector('[data-start-program]')).toBeNull();
      expect(textOf(foot(holding.host)!.querySelector('[data-foot-refusal]'))).toContain(
        'You finished “Strength Base 1”, and it keeps its days until Fri 27 Nov.',
      );
      TestBed.resetTestingModule();

      // A program stopped, or never run to its end, has no `lastRun` (L280): "Start this program", like any other.
      const stopped = await render({
        page: () => of(ranView({ program: ranBeforeProgram({ lastRun: null }) })),
      });
      expect(stopped.host.querySelector('[data-ran-before]')).toBeNull();
      const start = foot(stopped.host)!.querySelector('[data-start-program]')!;
      expect(textOf(start)).toBe('Start this program');
      expect(start.hasAttribute('aria-label')).toBe(false);
    });
  });
});
