import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile } from '../../core/api/api.models';
import type {
  HouseProgramStoppedView,
  HouseProgramsView,
  OwnCoachView,
  StrengthMaxView,
} from '../../core/api/generated';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { button, fill, field, formSummary, press, settle } from '../../../testing/dom';
import {
  BASE_1_LISTING,
  BASE_2_LISTING,
  BENCH_ID,
  finishedStarter,
  followedStarter,
  followingHomeStarter,
  HOME_STARTER_LISTING,
  HOUSE_TODAY,
  homeStarter,
  houseProgram,
  housePlansView,
  housePrograms,
  LAST_RUN_ID,
  ranBeforeProgram,
  POWER_LISTING,
  powerbuilding,
  programMax,
  proPass,
  proPlusAsk,
  proPlusOffer,
  runningBlock,
  secondBlock,
  SQUAT_ID,
  STARTER_FOLLOW_ID,
  STARTER_LISTING,
  starterProgram,
  starterSessionId,
  starterView,
  startedView,
  typedMaxView,
  underPass,
} from '../../../testing/house-program-fixtures';
import { fakeHealthCheck } from '../../../testing/health-check';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { AuthStore } from '../../core/auth/auth.store';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import { toFirstRun, type FirstRun } from '../answers/answers.models';
import { firstRunView } from '../../../testing/first-run-fixtures';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HOUSE_COACH_PHOTO_SOURCE, type HouseCoachPhoto } from '../../core/house/house-coach-photo';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { HousePrograms } from './house-programs';
import { HouseProgramsApi } from './house-programs-api';
import { StarterApi } from './starter-api';
import { toStarter, type Starter } from './starter.models';
import {
  toHouseProgramStarted,
  toHousePrograms,
  type HousePrograms as HouseProgramsRead,
  type HouseProgramStarted,
} from './house-programs.models';

type Answer<T> = () => Observable<T>;

interface Answers {
  readonly programs?: Answer<HouseProgramsRead>;
  readonly plans?: Answer<HousePlans>;
  /** The trainee's own profile: a trainee of the house on Free unless told (N9c5b). */
  readonly self?: Answer<ClientSelfProfile>;
  /** Who coaches them, asked on Max alone: a coach named unless told (N9d1b). */
  readonly coach?: Answer<OwnCoachView>;
  readonly start?: (listingId: string, request: unknown) => Observable<HouseProgramStarted>;
  readonly recordMax?: (request: unknown) => Observable<StrengthMaxView>;
  /** How "Stop this program" answers (CX20b4): stopped unless told. */
  readonly stopProgram?: (
    programId: string,
    version: number,
  ) => Observable<HouseProgramStoppedView>;
  /** TB Gym's coach card as the store reads it (CX19c): none unless told, or a read that fails. */
  readonly houseCoach?: HouseCoach | null | 'fails';
  /** The photo the build carries, through its token: none unless told, never a real face. */
  readonly photo?: HouseCoachPhoto | null;
  /** The starter's read (CX11b1): no follow unless told. */
  readonly starter?: Answer<Starter>;
  readonly follow?: (listingId: string, versionId: string, startsOn: string) => Observable<Starter>;
  readonly stop?: (followId: string, version: number) => Observable<Starter>;
  /**
   * The health self-check (CX15): faked to go on unless told; 'real' runs the gate itself in TB Gym's own space, with
   * its sheet, for the account `ACCOUNT`.
   */
  readonly healthCheck?: ReturnType<typeof fakeHealthCheck> | 'real';
  /** The address's fragment the page was opened with: a program's page's "Start it on Programs" (CX20b8). */
  readonly fragment?: string;
  /** The first run's read (CX13a, read for CX13c2): refused unless told, which leaves the cards as CX11b1 drew them. */
  readonly firstRun?: () => Promise<FirstRun>;
  readonly askForHomeProgram?: () => Promise<void>;
  /** The answers' write the start sheet's days question sends (CX20b1): the profile with the days changed. */
  readonly changeAnswers?: (request: {
    days: readonly string[] | null;
    version: number;
  }) => Promise<ClientSelfProfile>;
}

/** The first run's read as the shelf meets it: ended, Tuesday and Thursday kept, so a follow starts on Tuesday 17. */
function shelfRun(overrides: Parameters<typeof firstRunView>[0] = {}): () => Promise<FirstRun> {
  return () =>
    Promise.resolve(
      toFirstRun(
        firstRunView({
          due: false,
          ended: true,
          today: HOUSE_TODAY,
          startsOn: '2026-11-17',
          answers: {
            experience: 'UnderAYear',
            place: null,
            days: ['Tuesday', 'Thursday'],
            daysPerWeek: 2,
            daysPerWeekNotSure: false,
            goal: 'BuildMuscle',
          },
          ...overrides,
        }),
      ),
    );
}

const ACCOUNT = 'account-1';

/** A trainee's answers with a count of days and no weekdays: only weekdays place a program (CX20b1). */
const SHELF_ANSWERS = {
  experience: 'UnderAYear',
  place: null,
  days: [],
  daysPerWeek: 2,
  daysPerWeekNotSure: false,
  goal: 'BuildMuscle',
} as const;
const OVER_45 =
  'You’re over 45 and new to hard training. A check with a doctor or a qualified exercise professional is wise before this program.';

/** TB Gym's coach as the card names them (CX19c); made up. */
const RAMI: HouseCoach = {
  firstName: 'Rami',
  lineOne: 'Personal trainer since 2015',
  lineTwo: null,
};
/** A stand-in for the coach's photo: a file name, never a face. */
const PHOTO: HouseCoachPhoto = { src: '/images/house/coach-test.webp', width: 288, height: 288 };

const read = (view: HouseProgramsView) => () => of(toHousePrograms(view));
const refuse =
  (status: number, error: unknown = null) =>
  () =>
    throwError(() => new HttpErrorResponse({ status, error }));
const conflict = (code: string) => refuse(409, { code, message: 'The server’s own words.' });

async function render(answers: Answers = {}) {
  const calls: string[] = [];
  const start = answers.start ?? (() => of(toHouseProgramStarted(startedView())));
  const recordMax = answers.recordMax ?? (() => of(typedMaxView()));
  const api = {
    programs: vi.fn(answers.programs ?? read(housePrograms())),
    start: vi.fn((listingId: string, request: unknown) => {
      calls.push('start');
      return start(listingId, request);
    }),
    recordMax: vi.fn((request: unknown) => {
      calls.push('max');
      return recordMax(request);
    }),
    stop: vi.fn((programId: string, version: number) => {
      calls.push('stop-program');
      return (
        answers.stopProgram ??
        (() => of({ programId, name: 'Strength Base 1', stoppedOn: HOUSE_TODAY }))
      )(programId, version);
    }),
  };
  const housePlans = {
    plans: vi.fn(answers.plans ?? (() => of(toHousePlans(housePlansView())))),
    ask: vi.fn(),
    moneySent: vi.fn(),
  };
  const profiles = {
    getSelfProfile: vi.fn(answers.self ?? (() => of(finishedProfile({ selfDirected: true })))),
    getOwnCoach: vi.fn(
      answers.coach ?? (() => of({ name: 'Nadim Khoury', foundingCoach: false, lines: [] })),
    ),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const starters = {
    starter: vi.fn(answers.starter ?? (() => of(toStarter(starterView())))),
    follow: vi.fn((listingId: string, versionId: string, startsOn: string) => {
      calls.push('follow');
      return (answers.follow ?? (() => of(toStarter(followedStarter(0)))))(
        listingId,
        versionId,
        startsOn,
      );
    }),
    stop: vi.fn((followId: string, version: number) => {
      calls.push('stop');
      return (answers.stop ?? (() => of(toStarter(starterView()))))(followId, version);
    }),
    session: vi.fn(),
  };
  const toast = { show: vi.fn() };
  const answersApi = {
    firstRun: vi.fn(
      answers.firstRun ?? (() => Promise.reject(new HttpErrorResponse({ status: 404 }))),
    ),
    askForHomeProgram: vi.fn(answers.askForHomeProgram ?? (() => Promise.resolve())),
    change: vi.fn(
      answers.changeAnswers ??
        ((request: { days: readonly string[] | null; version: number }) =>
          Promise.resolve(
            finishedProfile({
              selfDirected: true,
              answers: { ...SHELF_ANSWERS, days: [...(request.days ?? [])] as never },
              version: request.version + 1,
            }),
          )),
    ),
  };
  const gate = answers.healthCheck ?? fakeHealthCheck();
  if (answers.healthCheck === undefined && gate !== 'real') {
    gate.fake.ask.mockImplementation(() => {
      calls.push('health');
      return Promise.resolve(true);
    });
  }
  const coachCard = signal<HouseCoach | null>(null);
  const houseCoach = {
    card: coachCard.asReadonly(),
    read: vi.fn(() => {
      const answer = answers.houseCoach ?? null;
      if (answer === 'fails') {
        const failed = Promise.reject(new HttpErrorResponse({ status: 500 }));
        failed.catch(() => undefined);
        return failed;
      }
      coachCard.set(answer);
      return Promise.resolve(answer);
    }),
  };
  await TestBed.configureTestingModule({
    imports: [HousePrograms],
    providers: [
      provideRouter([]),
      { provide: HouseProgramsApi, useValue: api },
      { provide: StarterApi, useValue: starters },
      { provide: HousePlansApi, useValue: housePlans },
      { provide: AnswersApi, useValue: answersApi },
      { provide: ApiClient, useValue: profiles },
      { provide: CsrfService, useValue: csrf },
      { provide: UiToast, useValue: toast },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
      { provide: HouseCoachStore, useValue: houseCoach },
      { provide: HOUSE_COACH_PHOTO_SOURCE, useValue: answers.photo ?? null },
      { provide: AuthStore, useValue: { user: signal({ id: ACCOUNT }) } },
      ...(gate === 'real' ? [] : [gate.provider]),
    ],
  }).compileComponents();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const dayChanged = vi.spyOn(TestBed.inject(ClientDayStore), 'changed');
  if (answers.fragment) TestBed.inject(ActivatedRoute).snapshot.fragment = answers.fragment;
  const fixture = TestBed.createComponent(HousePrograms);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    api,
    housePlans,
    profiles,
    houseCoach,
    starters,
    answersApi,
    csrf,
    calls,
    toast,
    navigate,
    dayChanged,
    health: gate === 'real' ? null : gate.fake,
    settle: () => settle(fixture),
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** The newest open dialog or sheet, which the kit draws outside the page. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};
const card = (host: HTMLElement, listingId: string) =>
  host.querySelector<HTMLElement>(`[data-program="${listingId}"]`)!;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('HousePrograms', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  describe('its states', () => {
    it('shows a skeleton while the programs are on their way', async () => {
      const { host } = await render({ programs: () => new Subject<never>() });

      expect(textOf(host.querySelector('h1'))).toBe('Programs');
      expect(textOf(host.querySelector('.lede'))).toBe(
        'Programs written by TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
      );
      expect(host.querySelector('app-skeleton')).not.toBeNull();
      expect(host.querySelector('[data-program]')).toBeNull();
    });

    it('says a failed read in words and reads again on Try again', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
        .mockReturnValue(of(toHousePrograms(housePrograms())));
      const { host, api, settle } = await render({ programs });

      expect(textOf(host.querySelector('[role="alert"]'))).toBe(
        'TB Gym’s programs couldn’t be loaded.',
      );
      press(host, 'Try again');
      await settle();

      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(host.querySelectorAll('[data-program]')).toHaveLength(3);
    });

    it('says the programs aren’t open outside the house, with the way back to Training', async () => {
      const { host, housePlans, profiles } = await render({ programs: refuse(404) });

      const gone = host.querySelector('[data-programs-gone]')!;
      expect(textOf(gone)).toContain('Programs aren’t open here');
      expect(textOf(gone)).toContain(
        'TB Gym’s programs are for people who train with TB Gym on their own.',
      );
      expect(gone.querySelector('a')!.getAttribute('href')).toBe('/training/program');
      expect(housePlans.plans).not.toHaveBeenCalled();
      expect(profiles.getSelfProfile).not.toHaveBeenCalled();
    });

    it('says Training is closed, for a 403 or when the server refuses every program for it', async () => {
      const { host } = await render({ programs: refuse(403) });
      expect(textOf(host.querySelector('[data-programs-closed]'))).toContain(
        'Training isn’t available right now.',
      );

      TestBed.resetTestingModule();
      const closed = await render({
        programs: read(
          housePrograms({
            programs: [
              houseProgram({ refusal: 'training_closed' }),
              secondBlock({ refusal: 'training_closed' }),
            ],
          }),
        ),
      });
      expect(textOf(closed.host.querySelector('[data-programs-closed]'))).toContain(
        'Programs are closed for now',
      );
      expect(closed.host.querySelector('[data-program]')).toBeNull();
      expect(closed.housePlans.plans).not.toHaveBeenCalled();
      expect(closed.profiles.getSelfProfile).not.toHaveBeenCalled();
    });

    it('says when TB Gym offers no program yet', async () => {
      const { host } = await render({ programs: read(housePrograms({ programs: [] })) });

      expect(textOf(host.querySelector('[data-programs-empty]'))).toContain('No programs yet');
    });
  });

  describe('on Free', () => {
    /** Every card's foot, in the order of the cards; the starter's is no price (CX11b1). */
    const feet = (host: HTMLElement) =>
      [...host.querySelectorAll('[data-program]:not([data-starts-here])')].map((item) =>
        textOf(item.querySelector('[data-price-line]')),
      );

    it('stands nothing above the programs, and ends each card with Pro’s price and Get Pro, to Membership', async () => {
      const { host, housePlans, profiles } = await render();

      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(textOf(host)).not.toContain('Starting a program needs');
      expect(feet(host)).toEqual([
        'With Pro · USD 47.50 for 4 weeks',
        'With Pro · USD 47.50 for 4 weeks',
      ]);
      const getPro = card(host, BASE_1_LISTING).querySelector<HTMLAnchorElement>('[data-get-pro]')!;
      expect(textOf(getPro)).toBe('Get Pro');
      expect(getPro.getAttribute('href')).toBe('/plan');
      // Its name starts with the words seen, for voice control, and says the program (WCAG 2.5.3).
      expect(getPro.getAttribute('aria-label')).toBe('Get Pro, to start Strength Base 1');
      expect(
        card(host, POWER_LISTING).querySelector('[data-get-pro]')!.getAttribute('aria-label'),
      ).toBe('Get Pro, to start Powerbuilding 6');
      // The starter is free (CX11b1): no Get Pro on its card.
      expect(card(host, STARTER_LISTING).querySelector('[data-get-pro]')).toBeNull();
      // Free's shelf has no filled button: Get Pro is a text link.
      expect(getPro.classList.contains('text-link')).toBe(true);
      expect(
        host.querySelector('[data-start-program], [data-ask-pro], [data-asks-off]'),
      ).toBeNull();
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      // Read beside the plans: Max does not coach this trainee, so Free's words stand (N9c5b).
      expect(profiles.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-max-coach]')).toBeNull();
    });

    it('lists the starter first, then each program with its facts, whom it suits, what it needs and its week 1', async () => {
      const { host } = await render();

      // The read's order: the program that needs no max first, then the run, its block 2 as one line.
      expect(
        [...host.querySelectorAll('.programs > li')].map(
          (item) => item.getAttribute('data-program') ?? item.getAttribute('data-later'),
        ),
      ).toEqual([STARTER_LISTING, BASE_1_LISTING, BASE_2_LISTING, POWER_LISTING]);

      // The starter stands under Start here (CX19b): its name a level lower, its level saying whom it's for.
      const starter = card(host, STARTER_LISTING);
      expect(textOf(starter.querySelector('h3'))).toBe('Full Body Starter');
      expect(textOf(starter.querySelector('[data-facts]'))).toBe(
        '3 weeks · 3 days a week · about 45 minutes · for people new to the gym',
      );
      expect(starter.querySelector('.suits')).toBeNull();
      expect(textOf(starter.querySelector('[data-needs]'))).toBe('What you need: dumbbells');
      expect(starter.querySelector('[data-from-best], [data-maxes]')).toBeNull();

      const first = card(host, BASE_1_LISTING);
      expect(first.querySelector('.kicker')).toBeNull();
      expect(textOf(first.querySelector('h2'))).toBe('Strength Base 1');
      expect(textOf(first.querySelector('[data-facts]'))).toBe('2 weeks · 2 days a week');
      expect(textOf(first.querySelector('.suits'))).toBe(
        'Who it’s for: New to the barbell, two days a week.',
      );
      expect(first.querySelector('.suits bdi')?.getAttribute('dir')).toBe('auto');
      expect(textOf(first.querySelector('[data-needs]'))).toBe('What you need: a barbell');
      // The words the house wrote and week 1 are the program's page's (CX20b7, L226): a link to it.
      expect(first.querySelector('.description, [data-sample-week], details')).toBeNull();
      expect(textOf(first)).not.toContain('Squat and row twice a week');
      const seeWeek = first.querySelector('[data-see-week]')!;
      expect(textOf(seeWeek)).toBe('See week 1');
      expect(seeWeek.getAttribute('aria-label')).toBe('See week 1, Strength Base 1');
      expect(seeWeek.getAttribute('href')).toBe(`/training/house-programs/${BASE_1_LISTING}`);
      expect(textOf(card(host, POWER_LISTING).querySelector('[data-facts]'))).toBe(
        '6 weeks · 2 days a week',
      );
      expect(textOf(host)).not.toContain('Block 1 of');
      expect(textOf(host)).not.toContain('· kg');

      // Top to bottom: the name, the facts, whom it suits, what it needs, the page's link, the maxes.
      const order = [
        'h2',
        '[data-facts]',
        '.suits',
        '[data-needs]',
        '[data-see-week]',
        '[data-from-best]',
        '[data-price-foot]',
      ].map((selector) => first.querySelector(selector)!);
      for (let i = 1; i < order.length; i++) {
        expect(
          order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }

      // On Free the maxes are no list to type: one sentence, and never "not typed yet".
      expect(textOf(first.querySelector('[data-from-best]'))).toBe(
        'Weights worked out from your best lifts.',
      );
      expect(host.querySelector('[data-maxes]')).toBeNull();
      expect(textOf(host)).not.toContain('not typed yet');
      expect(textOf(host)).not.toContain('Works its weights out');
      // Nothing starts and nothing is typed on Free.
      expect(host.querySelector('[data-start-program], [data-type-maxes]')).toBeNull();
      expect(host.querySelector('[data-refusal], [data-start-line]')).toBeNull();
      expect(textOf(host)).not.toContain('Started');
    });

    it('stands the starter under “Start here.” on the hero, its words and Get Pro in the brand’s ink (CX19b)', async () => {
      const { host } = await render({
        programs: read(
          housePrograms({
            programs: [
              starterProgram(),
              homeStarter(),
              houseProgram(),
              secondBlock(),
              powerbuilding(),
            ],
          }),
        ),
      });

      const section = host.querySelector<HTMLElement>('[data-start-here]')!;
      const heading = section.querySelector('h2')!;
      expect(textOf(heading)).toBe('Start here.');
      // "here." in the serif accent, the page's one.
      expect(textOf(heading.querySelector('.serif'))).toBe('here.');
      expect(host.querySelectorAll('.serif')).toHaveLength(1);
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
      // A gym's first, as the read sends them; both places whatever the trainee's.
      const heroes = [...section.querySelectorAll<HTMLElement>('[data-program]')];
      expect(heroes.map((item) => item.getAttribute('data-program'))).toEqual([
        STARTER_LISTING,
        HOME_STARTER_LISTING,
      ]);
      expect(heroes.every((item) => item.classList.contains('hero'))).toBe(true);
      expect(textOf(heroes[1].querySelector('[data-facts]'))).toBe(
        '3 weeks · 3 days a week · for people new to the gym · at home',
      );
      // The other cards follow in the read's order, plain, their names a level up.
      const rest = [...host.querySelectorAll('.programs > li')].filter(
        (item) => !section.contains(item),
      );
      expect(
        rest.map((item) => item.getAttribute('data-program') ?? item.getAttribute('data-later')),
      ).toEqual([BASE_1_LISTING, BASE_2_LISTING, POWER_LISTING]);
      expect(card(host, BASE_1_LISTING).classList.contains('hero')).toBe(false);
      expect(textOf(card(host, BASE_1_LISTING).querySelector('h2'))).toBe('Strength Base 1');
      // The starter is free (CX11b1): its foot is "Free" and "Start today" in the hero's accent, no price, no
      // Start; the other cards keep Pro's price and Get Pro, and no filled button.
      for (const hero of heroes) {
        expect(
          hero.querySelector('[data-price-line], [data-get-pro], [data-start-program]'),
        ).toBeNull();
        expect(textOf(hero.querySelector('[data-free]'))).toBe('Free');
        expect(hero.querySelector('[data-follow-starter]')?.classList).toContain(
          'tb-button--accent',
        );
      }
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks',
      );
      expect(host.querySelectorAll('.tb-button--accent')).toHaveLength(2);
      expect(host.querySelector('.tb-button--filled')).toBeNull();
    });

    it('writes a card top to bottom: the name, the promise, the facts, whom it’s for with no level, what it needs (CX19b)', async () => {
      const { host } = await render({
        programs: read(
          housePrograms({
            programs: [
              starterProgram(),
              houseProgram({ promise: 'Squat and row, twice a week.', minutesPerSession: 50 }),
            ],
          }),
        ),
      });

      const starter = card(host, STARTER_LISTING);
      const order = ['h3', '[data-promise]', '[data-facts]', '[data-needs]', '[data-see-week]'].map(
        (selector) => starter.querySelector(selector)!,
      );
      for (let i = 1; i < order.length; i++) {
        expect(
          order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
      const promise = starter.querySelector('[data-promise]')!;
      expect(textOf(promise)).toBe('Your first 3 weeks in a gym, three days a week.');
      expect(promise.getAttribute('dir')).toBe('auto');
      expect(starter.querySelector('.suits')).toBeNull();

      // No level: "Who it's for" stays, after the facts.
      const first = card(host, BASE_1_LISTING);
      expect(textOf(first.querySelector('[data-promise]'))).toBe('Squat and row, twice a week.');
      expect(textOf(first.querySelector('[data-facts]'))).toBe(
        '2 weeks · 2 days a week · about 50 minutes',
      );
      expect(textOf(first.querySelector('.suits'))).toBe(
        'Who it’s for: New to the barbell, two days a week.',
      );
      expect(
        first
          .querySelector('[data-facts]')!
          .compareDocumentPosition(first.querySelector('.suits')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // No promise set: no line for it.
      expect(card(host, BASE_1_LISTING).querySelectorAll('[data-promise]')).toHaveLength(1);
    });

    it('draws no Start here heading when no program starts here', async () => {
      const { host } = await render({
        programs: read(housePrograms({ programs: [houseProgram(), powerbuilding()] })),
      });

      expect(host.querySelector('[data-start-here], .hero')).toBeNull();
      expect(textOf(host)).not.toContain('Start here.');
      expect(host.querySelectorAll('[data-program]')).toHaveLength(2);
    });

    it('draws a run’s later block as one line after its block before, never as a card', async () => {
      const { host } = await render();

      const later = host.querySelector(`[data-later="${BASE_2_LISTING}"]`)!;
      expect(textOf(later)).toBe('Strength Base 2: comes after Strength Base 1.');
      expect([...later.querySelectorAll('bdi')].map((bdi) => bdi.getAttribute('dir'))).toEqual([
        'auto',
        'auto',
      ]);
      expect(later.classList.contains('panel')).toBe(false);
      expect(card(host, BASE_2_LISTING)).toBeNull();
      expect(later.previousElementSibling?.getAttribute('data-program')).toBe(BASE_1_LISTING);

      // Its block before not on the shelf: block 2 keeps a full card.
      TestBed.resetTestingModule();
      const alone = await render({ programs: read(housePrograms({ programs: [secondBlock()] })) });
      expect(alone.host.querySelector('[data-later]')).toBeNull();
      expect(textOf(card(alone.host, BASE_2_LISTING).querySelector('h2'))).toBe('Strength Base 2');
    });

    it('sends an open ask to Membership instead of asking again, naming the plan as the house does', async () => {
      const { host } = await render({
        plans: () =>
          of(toHousePlans(housePlansView({ asks: [proPlusAsk({ state: 'MoneySent' })] }))),
      });

      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass)).toBe('You asked for Pro. Membership shows where it stands. Membership');
      expect(textOf(pass.querySelector('[data-asked]'))).toBe(
        'You asked for Pro. Membership shows where it stands.',
      );
      expect(pass.querySelector('[data-my-plan]')!.getAttribute('href')).toBe('/plan');
      expect(textOf(pass.querySelector('[data-my-plan]'))).toBe('Membership');
      // The top line says it: each foot names the price, and nothing more.
      expect(feet(host)).toEqual([
        'With Pro · USD 47.50 for 4 weeks',
        'With Pro · USD 47.50 for 4 weeks',
      ]);
      expect(host.querySelector('[data-get-pro], [data-ask-pro]')).toBeNull();
    });

    it('says paying opens soon while asks are closed, with nothing to press', async () => {
      const { host } = await render({
        plans: () => of(toHousePlans(housePlansView({ asksOpen: false, whishNumber: null }))),
      });

      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks · paying opens soon',
      );
      expect(host.querySelector('[data-get-pro], a[href="/plan"], [data-ask-pro]')).toBeNull();
    });

    it('says Pro isn’t on sale yet when no Pro option is, asks open or closed', async () => {
      for (const view of [
        housePlansView({ asksOpen: false, whishNumber: null, plans: [] }),
        housePlansView({ plans: [proPlusOffer({ tier: 'Max', name: 'Max' })] }),
      ]) {
        const { host } = await render({ plans: () => of(toHousePlans(view)) });
        expect(feet(host)).toEqual(['With Pro · not on sale yet', 'With Pro · not on sale yet']);
        expect(host.querySelector('[data-get-pro]')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('names the shortest Pro option, then the cheapest', async () => {
      const { host } = await render({
        plans: () =>
          of(
            toHousePlans(
              housePlansView({
                plans: [
                  proPlusOffer({ offerId: 'eight', durationCount: 8, priceAmount: '80' }),
                  proPlusOffer({ offerId: 'month', durationCount: 4, priceAmount: '50' }),
                  proPlusOffer({
                    offerId: 'ten-days',
                    durationCount: 10,
                    durationUnit: 'Day',
                    priceAmount: 30,
                  }),
                  proPlusOffer({ offerId: 'cheap', durationCount: 4, priceAmount: '40' }),
                ],
              }),
            ),
          ),
      });

      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 30 for 10 days',
      );
    });

    it('says “With Pro” alone when what TB Gym sells can’t be read', async () => {
      const { host } = await render({ plans: refuse(404) });

      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(feet(host)).toEqual(['With Pro', 'With Pro']);
      expect(host.querySelector('[data-get-pro]')).toBeNull();
      expect(host.querySelectorAll('[data-program]')).toHaveLength(3);
    });
  });

  describe('Try a session free (CX20b8, Q7 (a))', () => {
    const TRY_SESSION = '00000000-0000-4000-8000-000000005001';
    const tries = (host: HTMLElement) =>
      [...host.querySelectorAll<HTMLAnchorElement>('[data-try-day]')].map((link) => [
        link.closest('[data-program]')?.getAttribute('data-program'),
        textOf(link),
        link.getAttribute('aria-label'),
        link.getAttribute('href'),
      ]);

    it('offers each paid card’s first session on Free, after See week 1, a text link to its session’s page', async () => {
      const { host } = await render();

      expect(tries(host)).toEqual([
        [
          BASE_1_LISTING,
          'Try Day A free',
          'Try Day A free, Strength Base 1',
          `/training/house-sessions/${TRY_SESSION}`,
        ],
        [
          POWER_LISTING,
          'Try Day A free',
          'Try Day A free, Powerbuilding 6',
          `/training/house-sessions/${TRY_SESSION}`,
        ],
      ]);
      const first = card(host, BASE_1_LISTING);
      const seeWeek = first.querySelector('[data-see-week]')!;
      const tryDay = first.querySelector('[data-try-day]')!;
      expect(
        seeWeek.compareDocumentPosition(tryDay) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(tryDay.classList.contains('text-link')).toBe(true);
      // The starter is free already, and a run's later block is one line: neither offers a try.
      expect(card(host, STARTER_LISTING).querySelector('[data-try-day]')).toBeNull();
      expect(host.querySelector(`[data-later="${BASE_2_LISTING}"] [data-try-day]`)).toBeNull();
      // Free's shelf keeps no filled button.
      expect(host.querySelector('.tb-button--filled')).toBeNull();
    });

    it('offers no try under a Pass, on Max, or while Max’s read is pending', async () => {
      const pro = await render({
        programs: read(underPass({ programs: [houseProgram({ canStart: true, refusal: null })] })),
      });
      expect(pro.host.querySelector('[data-try-day]')).toBeNull();
      TestBed.resetTestingModule();

      const max = await render({
        self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
      });
      expect(max.host.querySelector('[data-try-day]')).toBeNull();
    });

    it('brings the card a program’s page linked to into view once, under the dock', async () => {
      const scroll = vi.fn();
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = scroll;
      onTestFinished(() => {
        Element.prototype.scrollIntoView = original;
      });

      const { host, fixture } = await render({ fragment: `program-${STARTER_LISTING}` });
      await fixture.whenStable();

      const starter = card(host, STARTER_LISTING);
      expect(starter.id).toBe(`program-${STARTER_LISTING}`);
      expect(card(host, BASE_1_LISTING).id).toBe(`program-${BASE_1_LISTING}`);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(starter);
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    });

    it('scrolls nowhere for any other fragment, or none', async () => {
      const scroll = vi.fn();
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = scroll;
      onTestFinished(() => {
        Element.prototype.scrollIntoView = original;
      });

      const elsewhere = await render({ fragment: 'top' });
      await elsewhere.fixture.whenStable();
      TestBed.resetTestingModule();
      const none = await render();
      await none.fixture.whenStable();

      expect(scroll).not.toHaveBeenCalled();
    });
  });

  describe('on Max (notes plan N9c5b)', () => {
    /** A trainee of the house whom Max coaches today. */
    const onMax = () => () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true }));
    const MAX_WORDS = 'You’re on Max, so your coach picks your program and puts it on Training.';

    it('says their coach picks their program, with the way to Training, and offers no Get Pro', async () => {
      const { host, housePlans, profiles } = await render({ self: onMax() });

      const pass = host.querySelector('[data-pass]')!;
      expect(pass.getAttribute('aria-label')).toBe('Your plan');
      const title = pass.querySelector('.pass-title')!;
      expect(title.hasAttribute('data-max-coach')).toBe(true);
      expect(textOf(title)).toBe(MAX_WORDS);
      const open = pass.querySelector<HTMLAnchorElement>('[data-open-training]')!;
      expect(textOf(open)).toBe('Open Training');
      expect(open.getAttribute('href')).toBe('/training/program');
      expect(textOf(pass)).toBe(`${MAX_WORDS} Open Training`);
      // Nothing to ask for and no line of Free's; the tab bar, not this page, leads to Messages.
      expect(pass.querySelector('[data-asked]')).toBeNull();
      expect(textOf(host)).not.toContain('With Pro');
      expect(textOf(host)).not.toContain('Get Pro');
      expect(host.querySelector('[data-price-foot], [data-start-line]')).toBeNull();
      expect(host.querySelector('a[href="/plan"], a[href="/messages"]')).toBeNull();
      expect(host.querySelector('[data-start-program], [data-type-maxes]')).toBeNull();
      expect(host.querySelectorAll('[data-program]')).toHaveLength(3);
      // On Max no Start here: the starter is a card in the read's order, as built (CX19b).
      expect(host.querySelector('[data-start-here], .hero')).toBeNull();
      expect(textOf(host)).not.toContain('Start here.');
      expect(textOf(card(host, STARTER_LISTING).querySelector('h2'))).toBe('Full Body Starter');
      expect(host.querySelector('.programs > li')?.getAttribute('data-program')).toBe(
        STARTER_LISTING,
      );
      // On Max too the maxes are one sentence, and a run's later block one line.
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-from-best]'))).toBe(
        'Weights worked out from your best lifts.',
      );
      expect(host.querySelector('[data-maxes]')).toBeNull();
      expect(textOf(host)).not.toContain('not typed yet');
      expect(textOf(host.querySelector(`[data-later="${BASE_2_LISTING}"]`))).toBe(
        'Strength Base 2: comes after Strength Base 1.',
      );
      expect(profiles.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      expect(profiles.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(pass.querySelector('[data-max-waiting]')).toBeNull();
    });

    it('names the program their coach put on Training, and the day it runs until', async () => {
      const { host } = await render({
        self: onMax(),
        programs: read(housePrograms({ running: runningBlock() })),
      });

      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass.querySelector('[data-max-coach]'))).toBe(MAX_WORDS);
      expect(textOf(pass.querySelector('[data-running]'))).toBe(
        'Strength Base 1 runs until Fri 27 Nov.',
      );
      expect(pass.querySelector('[data-running] bdi')?.getAttribute('dir')).toBe('auto');
      expect(pass.querySelector('[data-open-training]')).not.toBeNull();
      expect(pass.querySelector('[data-left-open], [data-stop-program]')).toBeNull();
      expect(textOf(pass)).not.toContain('Pro until');
      expect(textOf(pass)).not.toContain('Get Pro');
    });

    it('reads the profile beside the plans, and draws the card once both have answered', async () => {
      const self = new Subject<ClientSelfProfile>();
      const plans = new Subject<HousePlans>();
      const { host, housePlans, profiles, settle } = await render({
        self: () => self,
        plans: () => plans,
      });

      // Both asked at once, before either answers: Free waits for no second round trip.
      expect(profiles.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(host.querySelector('app-skeleton')).not.toBeNull();

      plans.next(toHousePlans(housePlansView()));
      plans.complete();
      await settle();
      // Pro's price and Get Pro never show first, to be taken away once the profile says Max.
      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(host.querySelector('[data-get-pro], [data-price-line]')).toBeNull();

      self.next(finishedProfile({ selfDirected: true, coachedByTheHouse: true }));
      self.complete();
      await settle();
      expect(textOf(host.querySelector('[data-max-coach]'))).toBe(MAX_WORDS);
      expect(host.querySelector('[data-get-pro], [data-price-line]')).toBeNull();
    });

    it('keeps the Pro card under a running Pro pass, and reads neither the profile nor the plans', async () => {
      const { host, housePlans, profiles } = await render({
        self: onMax(),
        programs: read(underPass({ running: runningBlock() })),
      });

      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass.querySelector('.pass-title'))).toBe('Pro until Fri 11 Dec');
      expect(pass.querySelector('[data-max-coach]')).toBeNull();
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-start-program]'))).toBe(
        'Start Strength Base 1',
      );
      expect(profiles.getSelfProfile).not.toHaveBeenCalled();
      expect(housePlans.plans).not.toHaveBeenCalled();
    });

    it('draws Start here under a running Pro pass on Max, the starter free with Start today in the hero’s accent (CX11b1)', async () => {
      const { host } = await render({
        self: onMax(),
        programs: read(
          underPass({
            programs: [
              starterProgram({ canStart: true, refusal: null, lastStartDay: '2026-11-21' }),
              houseProgram({ canStart: true, refusal: null }),
            ],
          }),
        ),
      });

      expect(textOf(host.querySelector('[data-start-here] h2'))).toBe('Start here.');
      const starter = card(host, STARTER_LISTING);
      expect(starter.querySelector('[data-start-program]')).toBeNull();
      const start = starter.querySelector('[data-follow-starter]')!;
      expect(start.classList.contains('tb-button--accent')).toBe(true);
    });

    it('keeps Free’s words when the profile can’t be read', async () => {
      const { host } = await render({ self: refuse(500) });

      expect(host.querySelector('[data-pass], [data-max-coach]')).toBeNull();
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks',
      );
      expect(card(host, BASE_1_LISTING).querySelector('[data-get-pro]')).not.toBeNull();
      expect(host.querySelectorAll('[data-program]')).toHaveLength(3);
    });

    it('keeps Max’s words when what TB Gym sells can’t be read', async () => {
      const { host } = await render({ self: onMax(), plans: refuse(500) });

      expect(textOf(host.querySelector('[data-pass]'))).toBe(`${MAX_WORDS} Open Training`);
      expect(host.querySelector('[data-price-line]')).toBeNull();
    });

    describe('waiting for a coach (T3b, N9d1b)', () => {
      const WAITING_WORDS =
        'You’re on Max. TB Gym will give you a new coach, who picks your program.';

      it('says TB Gym will give them a new coach when the coach’s read answers 404', async () => {
        const { host, profiles } = await render({ self: onMax(), coach: refuse(404) });

        const pass = host.querySelector('[data-pass]')!;
        const title = pass.querySelector('.pass-title')!;
        expect(title.hasAttribute('data-max-waiting')).toBe(true);
        expect(textOf(title)).toBe(WAITING_WORDS);
        expect(textOf(pass)).toBe(`${WAITING_WORDS} Open Training`);
        expect(textOf(host)).not.toContain('your coach picks');
        expect(pass.querySelector('[data-asked]')).toBeNull();
        expect(host.querySelector('[data-price-line], [data-get-pro]')).toBeNull();
        expect(host.querySelector('[data-start-program], [data-type-maxes]')).toBeNull();
        expect(profiles.getOwnCoach).toHaveBeenCalledTimes(1);
      });

      it('still names the program running while they wait', async () => {
        const { host } = await render({
          self: onMax(),
          coach: refuse(404),
          programs: read(housePrograms({ running: runningBlock() })),
        });

        const pass = host.querySelector('[data-pass]')!;
        expect(textOf(pass.querySelector('[data-max-waiting]'))).toBe(WAITING_WORDS);
        expect(textOf(pass.querySelector('[data-running]'))).toBe(
          'Strength Base 1 runs until Fri 27 Nov.',
        );
      });

      it('keeps “your coach” when the coach’s read fails any other way', async () => {
        for (const status of [403, 500, 0]) {
          const { host } = await render({ self: onMax(), coach: refuse(status) });

          const title = host.querySelector('[data-pass] .pass-title')!;
          expect(textOf(title)).toBe(MAX_WORDS);
          expect(title.hasAttribute('data-max-waiting')).toBe(false);
          TestBed.resetTestingModule();
        }
      });

      it('draws the card once the coach’s read has answered, never “your coach” first', async () => {
        const coach = new Subject<OwnCoachView>();
        const { host, profiles, settle } = await render({ self: onMax(), coach: () => coach });

        expect(profiles.getOwnCoach).toHaveBeenCalledTimes(1);
        expect(host.querySelector('[data-pass]')).toBeNull();
        expect(host.querySelector('app-skeleton')).not.toBeNull();

        coach.error(new HttpErrorResponse({ status: 404 }));
        await settle();
        expect(textOf(host.querySelector('[data-pass] .pass-title'))).toBe(WAITING_WORDS);
      });

      it('asks who coaches them on Max alone: never on Free, under a pass, or when the profile can’t be read', async () => {
        const free = await render();
        expect(free.profiles.getOwnCoach).not.toHaveBeenCalled();
        expect(free.host.querySelector('[data-max-coach]')).toBeNull();
        TestBed.resetTestingModule();

        const underPro = await render({ self: onMax(), programs: read(underPass()) });
        expect(underPro.profiles.getOwnCoach).not.toHaveBeenCalled();
        TestBed.resetTestingModule();

        const unread = await render({ self: refuse(500) });
        expect(unread.profiles.getOwnCoach).not.toHaveBeenCalled();
        expect(textOf(unread.host)).not.toMatch(/coach picks|new coach/);
        TestBed.resetTestingModule();

        // A coach's client is never a trainee, whatever else their profile says.
        const client = await render({
          self: () => of(finishedProfile({ selfDirected: false, coachedByTheHouse: true })),
        });
        expect(client.profiles.getOwnCoach).not.toHaveBeenCalled();
        expect(client.host.querySelector('[data-max-coach]')).toBeNull();
      });
    });
  });

  describe('under a pass', () => {
    it('names the pass and the program running, and never reads what TB Gym sells', async () => {
      const { host, housePlans, profiles } = await render({
        programs: read(underPass({ running: runningBlock() })),
      });

      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass.querySelector('.pass-title'))).toBe('Pro until Fri 11 Dec');
      expect(textOf(pass)).toContain('Strength Base 1 runs until Fri 27 Nov.');
      const open = pass.querySelector('[data-open-training]')!;
      expect(textOf(open)).toBe('Open Training');
      expect(open.getAttribute('href')).toBe('/training/program');
      expect(host.querySelector('[data-left-open], [data-finished]')).toBeNull();
      expect(housePlans.plans).not.toHaveBeenCalled();
      expect(profiles.getSelfProfile).not.toHaveBeenCalled();
    });

    it('stands the starter under “Start here.”, free with Start today in the hero’s accent, the others’ Start filled (CX11b1)', async () => {
      const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
      const { host, api } = await render({
        programs: read(
          underPass({
            programs: [
              starterProgram({ canStart: true, refusal: null, lastStartDay: '2026-11-21' }),
              houseProgram({ maxes: [typed], canStart: true, refusal: null }),
            ],
          }),
        ),
      });

      const section = host.querySelector('[data-start-here]')!;
      expect(textOf(section.querySelector('h2'))).toBe('Start here.');
      const hero = card(host, STARTER_LISTING);
      expect(section.contains(hero)).toBe(true);
      // The starter is followed, never started as a program under the plan: no Start, no last day.
      expect(
        hero.querySelector('[data-start-program], [data-start-by], [data-price-line]'),
      ).toBeNull();
      const start = hero.querySelector<HTMLButtonElement>('[data-follow-starter]')!;
      expect(textOf(start)).toBe('Start Full Body Starter today');
      expect(start.classList.contains('tb-button--accent')).toBe(true);
      const other = card(host, BASE_1_LISTING).querySelector('[data-start-program]')!;
      expect(other.classList.contains('tb-button--filled')).toBe(true);
      expect(host.querySelectorAll('.tb-button--accent')).toHaveLength(1);
      // The hero's week is on its page (CX20b7): "See the week", in the hero's ink, named with the program.
      const seeWeek = hero.querySelector('[data-see-week]')!;
      expect(textOf(seeWeek)).toBe('See the week');
      expect(seeWeek.getAttribute('aria-label')).toBe('See the week, Full Body Starter');
      expect(seeWeek.getAttribute('href')).toBe(`/training/house-programs/${STARTER_LISTING}`);
      expect(seeWeek.classList.contains('text-link')).toBe(true);
      expect(hero.querySelector('details, .description')).toBeNull();
      expect(api.start).not.toHaveBeenCalled();
    });

    it('never says “runs until” for a program whose plan was cancelled with a workout of it open (CX20b4)', async () => {
      const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
      const { host } = await render({
        programs: read(
          underPass({
            // A new pass, booked after the one block 1 was started under was cancelled.
            pass: proPass(),
            running: runningBlock({
              startDate: '2026-11-07',
              endDateExclusive: '2026-11-21',
              planEnded: true,
              planCancelled: true,
              openWorkoutSessionId: 'session-day-b',
              listingId: BASE_1_LISTING,
              version: 5,
            }),
            programs: [
              secondBlock({ maxes: [typed], refusal: 'house_program_block_not_open' }),
              powerbuilding({
                maxes: [typed],
                refusal: 'mesocycle_overlap',
                opensOn: null,
                lastStartDay: null,
              }),
            ],
          }),
        ),
      });

      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass.querySelector('.pass-title'))).toBe('Pro until Fri 11 Dec');
      expect(textOf(pass.querySelector('[data-left-open]'))).toBe(
        'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
      );
      const finish = pass.querySelector<HTMLAnchorElement>('[data-finish-workout]')!;
      expect(textOf(finish)).toBe('Finish that workout');
      expect(finish.getAttribute('href')).toBe('/training/today?sessionId=session-day-b');
      expect(finish.classList.contains('tb-button--outlined')).toBe(true);
      expect(textOf(pass)).not.toContain('runs until');
      expect(
        pass.querySelector('[data-running], [data-stop-program], [data-open-training]'),
      ).toBeNull();
      // Each card it holds back says the same sentence, without the link (the lead's call L206).
      const power = card(host, POWER_LISTING);
      expect(textOf(power.querySelector('[data-refusal]'))).toBe(
        'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
      );
      expect(power.querySelector('[data-finish-workout]')).toBeNull();
      expect(host.querySelectorAll('[data-finish-workout]')).toHaveLength(1);
    });

    it('offers Start with its last day, and says why the others wait', async () => {
      const { host } = await render({ programs: read(underPass()) });

      const first = card(host, BASE_1_LISTING);
      expect(textOf(first.querySelector('[data-start-program]'))).toBe('Start Strength Base 1');
      expect(textOf(first.querySelector('[data-start-by]'))).toBe(
        'Start by Fri 27 Nov. It has to end before your plan does.',
      );
      // Past its last day (none here: the block is longer than the plan), a card keeps its refusal's words alone.
      expect(card(host, POWER_LISTING).querySelector('[data-start-by]')).toBeNull();
      // Block 1 stands in block 2's way, so block 2 is one line, not a card with a refusal.
      expect(textOf(host.querySelector(`[data-later="${BASE_2_LISTING}"]`))).toBe(
        'Strength Base 2: comes after Strength Base 1.',
      );
      expect(card(host, BASE_2_LISTING)).toBeNull();
      expect(textOf(card(host, POWER_LISTING).querySelector('[data-refusal]'))).toBe(
        'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
      );
      expect(host.querySelectorAll('[data-start-program]')).toHaveLength(1);
      // Under Pro as on Free and on Max, a program worked out from maxes says so in one line: the maxes are typed in
      // the start sheet, so the card lists none and has no button for them (CX20b1), and no price stands at its foot.
      expect(textOf(first.querySelector('[data-from-best]'))).toBe(
        'Weights worked out from your best lifts.',
      );
      expect(host.querySelector('[data-maxes], [data-max], [data-type-maxes]')).toBeNull();
      expect(host.querySelector('[data-price-line], [data-get-pro]')).toBeNull();
    });

    it('says when the next block opens', async () => {
      const { host } = await render({
        programs: read(
          underPass({
            running: runningBlock(),
            programs: [
              houseProgram({
                maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-14' })],
                refusal: 'mesocycle_overlap',
                opensOn: '2026-11-28',
                lastStartDay: '2026-11-27',
              }),
              secondBlock({ refusal: 'house_program_block_not_open', opensOn: '2026-11-28' }),
            ],
          }),
        ),
      });

      expect(textOf(host.querySelector(`[data-later="${BASE_2_LISTING}"]`))).toBe(
        'Strength Base 2: comes after Strength Base 1. It opens on Sat 28 Nov.',
      );
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-refusal]'))).toBe(
        '“Strength Base 1” runs until Fri 27 Nov. One program at a time.',
      );
      expect(host.querySelector('[data-start-program]')).toBeNull();
    });

    it('keeps a full card for a later block that can start, or is refused for another reason', async () => {
      const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
      const { host } = await render({
        programs: read(
          underPass({
            programs: [
              houseProgram({ maxes: [typed], refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
              secondBlock({ maxes: [typed], refusal: 'house_program_does_not_fit' }),
            ],
          }),
        ),
      });

      expect(host.querySelector('[data-later]')).toBeNull();
      expect(textOf(card(host, BASE_2_LISTING).querySelector('h2'))).toBe('Strength Base 2');
      expect(card(host, BASE_2_LISTING).querySelector('[data-refusal]')).not.toBeNull();
    });
  });

  describe('Start', () => {
    it('opens the start sheet, then starts the version read with a key, says so and opens Training', async () => {
      const { host, api, calls, toast, navigate, settle } = await render({
        programs: read(underPass()),
      });

      press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
      await settle();
      await settle();
      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Start Strength Base 1');
      expect(textOf(sheet.querySelector('[data-days-line]'))).toBe(
        'Its days if you start today: Sat and Tue',
      );
      expect(textOf(sheet.querySelector('[data-days-sentence]'))).toBe(
        'Choose which days you train, at least 2, and it follows them.',
      );
      expect(textOf(sheet.querySelector('[data-last-start-line]'))).toBe(
        'Start today, or any day until Fri 27 Nov: all 2 weeks then fit inside your Pro.',
      );
      expect(field(sheet, 'Back squat').value).toBe('140');
      expect(sheet.querySelector('[data-over-45]')).toBeNull();
      expect(textOf(sheet)).not.toContain('One program at a time');
      press(sheet, 'Start today');
      await settle();
      await settle();

      expect(api.start).toHaveBeenCalledTimes(1);
      const [listingId, request] = api.start.mock.calls[0] as [
        string,
        { templateVersionId: string; idempotencyKey: string },
      ];
      expect(listingId).toBe(BASE_1_LISTING);
      expect(request.templateVersionId).toBe(houseProgram().templateVersionId);
      expect(request.idempotencyKey).toMatch(UUID);
      // The health self-check after the question, before anything is sent (CX15).
      expect(calls).toEqual(['health', 'csrf', 'start']);
      expect(toast.show).toHaveBeenCalledWith(
        'Strength Base 1 started. Its sessions are on Today and Training.',
        { tone: 'success' },
      );
      expect(navigate).toHaveBeenCalledWith(['/training/program']);
    });

    describe('the health self-check (CX15)', () => {
      afterEach(() => {
        localStorage.clear();
        sessionStorage.clear();
      });

      const birthday = (yearsAgo: number) =>
        `${Number(HOUSE_TODAY.slice(0, 4)) - yearsAgo}${HOUSE_TODAY.slice(4)}`;
      const newAt50 = () =>
        of(
          finishedProfile({
            selfDirected: true,
            birthDate: birthday(50),
            trainingBackground: 'New to it',
          }),
        );
      const fieldsets = () => Array.from(dialog()!.querySelectorAll('fieldset'));

      it('is asked after “Start today” and before the start is sent; closed, nothing is sent and Start works again', async () => {
        const health = fakeHealthCheck(false);
        const { host, api, csrf, settle } = await render({
          programs: read(underPass()),
          healthCheck: health,
        });

        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        expect(health.fake.ask).not.toHaveBeenCalled();
        press(dialog()!, 'Start today');
        await settle();
        await settle();
        expect(health.fake.ask).toHaveBeenCalledTimes(1);
        expect(api.start).not.toHaveBeenCalled();
        expect(csrf.refresh).not.toHaveBeenCalled();

        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        expect(textOf(dialog()!.querySelector('.tb-modal__title'))).toBe('Start Strength Base 1');
      });

      it('opens one question for two presses while the self-check is open', async () => {
        let answer!: (goOn: boolean) => void;
        const health = fakeHealthCheck(() => new Promise<boolean>((resolve) => (answer = resolve)));
        const { host, api, settle } = await render({
          programs: read(underPass()),
          healthCheck: health,
        });

        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        press(dialog()!, 'Start today');
        await settle();
        card(host, BASE_1_LISTING)
          .querySelector<HTMLButtonElement>('[data-start-program]')!
          .click();
        await settle();
        expect(dialog()).toBeNull();
        expect(health.fake.ask).toHaveBeenCalledTimes(1);

        answer(true);
        await settle();
        await settle();
        expect(api.start).toHaveBeenCalledTimes(1);
      });

      it('asks the questions in the page’s sheet; three No start the program', async () => {
        const { host, api, settle } = await render({
          programs: read(underPass()),
          healthCheck: 'real',
        });

        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        press(dialog()!, 'Start today');
        await settle();
        await settle();
        expect(textOf(dialog()!.querySelector('.tb-modal__title'))).toBe('Before you start');
        expect(api.start).not.toHaveBeenCalled();
        for (const group of fieldsets())
          group.querySelector<HTMLInputElement>('input[value="no"]')!.click();
        await settle();
        press(dialog()!, 'Continue');
        await settle();
        await settle();

        expect(api.start).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem(`tb.me:${ACCOUNT}:health-check`)).toMatch(
          /^\d{4}-\d{2}-\d{2}$/,
        );
      });

      it('goes straight on where this phone keeps a date', async () => {
        const kept = new Date();
        sessionStorage.setItem(
          `tb.me:${ACCOUNT}:health-check`,
          `${kept.getFullYear()}-${String(kept.getMonth() + 1).padStart(2, '0')}-${String(kept.getDate()).padStart(2, '0')}`,
        );
        const { host, api, settle } = await render({
          programs: read(underPass()),
          healthCheck: 'real',
        });

        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        press(dialog()!, 'Start today');
        await settle();
        await settle();
        expect(dialog()).toBeNull();
        expect(api.start).toHaveBeenCalledTimes(1);
      });

      /** Opens block 1's start sheet once the own profile is read, which "Change" stands for. */
      async function openSheet(host: HTMLElement, settle: () => Promise<void>) {
        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        await settle();
        expect(dialog()!.querySelector('[data-change-days]')).not.toBeNull();
        return dialog()!;
      }

      it('says the over-45 line in the start sheet of a program worked out from maxes, above its buttons', async () => {
        const { host, settle } = await render({ programs: read(underPass()), self: newAt50 });

        const sheet = await openSheet(host, settle);
        const line = sheet.querySelector('[data-over-45]')!;
        expect(textOf(line)).toBe(OVER_45);
        expect(
          line.compareDocumentPosition(button(sheet, 'Start today')) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });

      it('says no over-45 line for a program that needs no max, for a younger trainee or one who has trained', async () => {
        const noMax = underPass({
          programs: [
            houseProgram({ maxes: [], canStart: true, refusal: null, lastStartDay: '2026-11-27' }),
          ],
        });
        const first = await render({ programs: read(noMax), self: newAt50 });
        const typed = await openSheet(first.host, first.settle);
        expect(typed.querySelector('[data-over-45], [data-lifts]')).toBeNull();
        document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
        TestBed.resetTestingModule();

        for (const profile of [
          finishedProfile({
            selfDirected: true,
            birthDate: birthday(44),
            trainingBackground: 'New to it',
          }),
          finishedProfile({
            selfDirected: true,
            birthDate: birthday(50),
            trainingBackground: '1 to 3 years',
          }),
          finishedProfile({ selfDirected: true, birthDate: null, trainingBackground: 'New to it' }),
        ]) {
          const { host, settle } = await render({
            programs: read(underPass()),
            self: () => of(profile),
          });
          const sheet = await openSheet(host, settle);
          expect(sheet.querySelector('[data-over-45]')).toBeNull();
          document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
          TestBed.resetTestingModule();
        }
      });

      it('says no over-45 line to a trainee Max coaches, who can still start under a Pro plan', async () => {
        const { host, settle } = await render({
          programs: read(underPass()),
          self: () =>
            of(
              finishedProfile({
                selfDirected: true,
                coachedByTheHouse: true,
                birthDate: birthday(50),
                trainingBackground: 'New to it',
              }),
            ),
        });

        const sheet = await openSheet(host, settle);
        expect(sheet.querySelector('[data-over-45]')).toBeNull();
      });
    });

    it('starts nothing on Not now, and opens one question for two presses', async () => {
      const { host, api, settle } = await render({ programs: read(underPass()) });

      const start = card(host, BASE_1_LISTING).querySelector<HTMLButtonElement>(
        '[data-start-program]',
      )!;
      start.click();
      start.click();
      await settle();
      expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
      press(dialog()!, 'Not now');
      await settle();

      expect(api.start).not.toHaveBeenCalled();
      expect(dialog()).toBeNull();
    });

    it('says a refusal under the button in the card’s words, and a retry sends the same key', async () => {
      const start = vi
        .fn()
        .mockReturnValueOnce(
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: { code: 'house_program_unit', message: 'The server’s words.' },
              }),
          ),
        )
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
        .mockReturnValue(of(toHouseProgramStarted(startedView())));
      const { host, api, navigate, settle } = await render({ programs: read(underPass()), start });

      const first = card(host, BASE_1_LISTING);
      press(first, 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();
      expect(textOf(first.querySelector('[data-start-problem][role="alert"]'))).toBe(
        'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
      );
      expect(api.programs).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();

      press(first, 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();
      expect(textOf(first.querySelector('[data-start-problem]'))).toBe(
        'Couldn’t start it. Check your connection and try again.',
      );

      press(first, 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();
      const keys = api.start.mock.calls.map(
        (call) => (call[1] as { idempotencyKey: string }).idempotencyKey,
      );
      expect(new Set(keys).size).toBe(1);
      expect(navigate).toHaveBeenCalledWith(['/training/program']);
    });

    it('makes a new key after the server says the key was spent', async () => {
      const start = vi
        .fn()
        .mockReturnValueOnce(conflict('idempotency_conflict')())
        .mockReturnValue(of(toHouseProgramStarted(startedView())));
      const { host, api, settle } = await render({ programs: read(underPass()), start });

      for (let press_ = 0; press_ < 2; press_++) {
        press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
        await settle();
        press(dialog()!, 'Start today');
        await settle();
        await settle();
        if (press_ === 0) {
          expect(textOf(host.querySelector('[data-start-problem]'))).toBe(
            'Couldn’t start it. Press Start again.',
          );
        }
      }
      const [first, second] = api.start.mock.calls.map(
        (call) => (call[1] as { idempotencyKey: string }).idempotencyKey,
      );
      expect(first).not.toBe(second);
    });

    it('reads the list again when TB Gym changed the program, and says so above it with focus', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(
          of(
            toHousePrograms(
              underPass({
                programs: [
                  houseProgram({
                    templateVersionId: 'version-2',
                    maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-12' })],
                    canStart: true,
                    refusal: null,
                    lastStartDay: '2026-11-27',
                  }),
                ],
              }),
            ),
          ),
        );
      const { host, api, settle } = await render({
        programs,
        start: conflict('house_program_changed'),
      });

      press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();

      expect(api.programs).toHaveBeenCalledTimes(2);
      const notice = host.querySelector<HTMLElement>('[data-notice]')!;
      expect(textOf(notice)).toBe(
        'TB Gym changed this program since you read it. Read it again, then start it.',
      );
      expect(document.activeElement).toBe(notice);
      expect(host.querySelectorAll('[data-program]')).toHaveLength(1);
      expect(host.querySelector('[data-start-problem]')).toBeNull();
    });

    it('reads the list again when TB Gym withdrew the program', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(
          of(
            toHousePrograms(
              underPass({ programs: [powerbuilding({ refusal: 'house_program_does_not_fit' })] }),
            ),
          ),
        );
      const { host, api, settle } = await render({
        programs,
        start: conflict('house_program_not_offered'),
      });

      press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();

      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('[data-notice]'))).toBe(
        'TB Gym no longer offers this program. Pick another from the list.',
      );
      expect(card(host, BASE_1_LISTING)).toBeNull();
    });

    /** Presses Start on block 1 and confirms. */
    async function startBlock1(host: HTMLElement, settle: () => Promise<void>) {
      press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
      await settle();
      press(dialog()!, 'Start today');
      await settle();
      await settle();
    }

    it('reads the list again when another tab started a program meanwhile, and each card says its own', async () => {
      const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(
          of(
            toHousePrograms(
              underPass({
                running: runningBlock({ name: 'Powerbuilding 6', endDateExclusive: '2026-12-26' }),
                programs: [
                  houseProgram({
                    maxes: [typed],
                    refusal: 'mesocycle_overlap',
                    opensOn: '2026-12-26',
                    lastStartDay: '2026-11-27',
                  }),
                ],
              }),
            ),
          ),
        );
      const { host, api, navigate, settle } = await render({
        programs,
        start: conflict('mesocycle_overlap'),
      });

      await startBlock1(host, settle);

      expect(api.programs).toHaveBeenCalledTimes(2);
      const notice = host.querySelector<HTMLElement>('[data-notice]')!;
      expect(textOf(notice)).toBe(
        'Your programs changed since you read them. Here they are again.',
      );
      expect(document.activeElement).toBe(notice);
      const first = card(host, BASE_1_LISTING);
      expect(textOf(first.querySelector('[data-refusal]'))).toBe(
        '“Powerbuilding 6” runs until Fri 25 Dec. One program at a time.',
      );
      expect(textOf(host.querySelector('[data-pass]'))).toContain(
        'Powerbuilding 6 runs until Fri 25 Dec.',
      );
      expect(host.querySelector('[data-start-program], [data-start-problem]')).toBeNull();
      expect(textOf(host)).not.toContain('plan has ended');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('reads the list again for each refusal the server weighs from what it holds now', async () => {
      for (const code of [
        'house_program_block_not_open',
        'house_program_does_not_fit',
        'house_program_needs_maxes',
        'house_program_daily_limit',
      ]) {
        TestBed.resetTestingModule();
        const { host, api, settle } = await render({
          programs: read(underPass()),
          start: conflict(code),
        });

        await startBlock1(host, settle);

        expect(api.programs, code).toHaveBeenCalledTimes(2);
        expect(textOf(host.querySelector('[data-notice]')), code).toBe(
          'Your programs changed since you read them. Here they are again.',
        );
        expect(host.querySelector('[data-start-problem]'), code).toBeNull();
      }
    });

    it('reads the list again when the pass isn’t running now, and shows Free with Pro’s price', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(of(toHousePrograms(housePrograms())));
      const { host, api, housePlans, settle } = await render({
        programs,
        start: conflict('house_program_needs_pass'),
      });

      await startBlock1(host, settle);

      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('[data-notice]'))).toBe(
        'Your Pro plan isn’t running now, so this program couldn’t start.',
      );
      // Free now: no pass card, and each card ends with Pro's price and Get Pro.
      expect(host.querySelector('[data-pass]')).toBeNull();
      expect(textOf(host)).not.toContain('Pro until');
      expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks',
      );
      expect(card(host, BASE_1_LISTING).querySelector('[data-get-pro]')).not.toBeNull();
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-start-program], [data-start-problem]')).toBeNull();
    });

    it('reads the list again when the pass isn’t running now, and shows Max to a trainee Max coaches', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(of(toHousePrograms(housePrograms())));
      const { host, profiles, settle } = await render({
        programs,
        self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
        start: conflict('house_program_needs_pass'),
      });
      expect(profiles.getSelfProfile).not.toHaveBeenCalled();
      // A kept answer from before Max began must not stand in for the new read (T3).
      TestBed.inject(ClientSelfStore).accept(
        finishedProfile({ selfDirected: true, coachedByTheHouse: false }),
      );

      await startBlock1(host, settle);

      expect(profiles.getSelfProfile).toHaveBeenCalledTimes(1);
      const pass = host.querySelector('[data-pass]')!;
      expect(textOf(pass.querySelector('.pass-title'))).toBe(
        'You’re on Max, so your coach picks your program and puts it on Training.',
      );
      expect(pass.querySelector('[data-ask-pro]')).toBeNull();
      expect(textOf(host.querySelector('[data-notice]'))).toBe(
        'Your Pro plan isn’t running now, so this program couldn’t start.',
      );
    });

    it('reads the list again when the pass isn’t running now, and says TB Gym will give a new coach to Max waiting for one', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(of(toHousePrograms(housePrograms())));
      const { host, profiles, settle } = await render({
        programs,
        self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
        coach: refuse(404),
        start: conflict('house_program_needs_pass'),
      });
      expect(profiles.getOwnCoach).not.toHaveBeenCalled();

      await startBlock1(host, settle);

      expect(profiles.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(textOf(host.querySelector('[data-pass] .pass-title'))).toBe(
        'You’re on Max. TB Gym will give you a new coach, who picks your program.',
      );
    });

    it('reads the list again when Training closed meanwhile, and shows the page closed', async () => {
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
      const { host, api, settle } = await render({ programs, start: refuse(403) });

      await startBlock1(host, settle);

      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('[data-programs-closed]'))).toContain(
        'Training isn’t available right now.',
      );
      expect(host.querySelector('[data-program], [data-start-problem]')).toBeNull();
      expect(document.activeElement).toBe(host.querySelector('h1'));
    });
  });

  describe('the start sheet’s lifts and days (CX20b1)', () => {
    /**
     * Under the pass, Powerbuilding 6 reads Back squat (typed) and Bench press (not yet): its one refusal is the max
     * missing, so the server still sends its last day to start (E25).
     */
    const typing = (refusal = 'house_program_needs_maxes') =>
      read(
        underPass({
          programs: [
            powerbuilding({
              maxes: [
                programMax({ value: 140, from: 'Typed', on: '2026-11-12' }),
                programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press' }),
              ],
              refusal,
              lastStartDay: '2027-01-08',
            }),
          ],
          pass: proPass({ endDateExclusive: '2027-01-30' }),
        }),
      );
    const powerStarted = () =>
      of(toHouseProgramStarted(startedView({ listingId: POWER_LISTING, name: 'Powerbuilding 6' })));

    /** Opens Powerbuilding 6's start sheet. */
    async function openPower(host: HTMLElement, settle: () => Promise<void>) {
      press(card(host, POWER_LISTING), 'Start Powerbuilding 6');
      await settle();
      await settle();
      return dialog()!;
    }

    it('offers Start while only a max is missing, with its last day, and none for any other refusal', async () => {
      const { host } = await render({ programs: typing() });

      const power = card(host, POWER_LISTING);
      expect(textOf(power.querySelector('[data-start-program]'))).toBe('Start Powerbuilding 6');
      expect(textOf(power.querySelector('[data-start-by]'))).toBe(
        'Start by Fri 8 Jan 2027. It has to end before your plan does.',
      );
      expect(power.querySelector('[data-refusal]')).toBeNull();

      for (const code of [
        'house_program_does_not_fit',
        'house_program_block_not_open',
        'house_program_unit',
        'house_program_daily_limit',
      ]) {
        TestBed.resetTestingModule();
        const refused = await render({ programs: typing(code) });
        const other = card(refused.host, POWER_LISTING);
        expect(other.querySelector('[data-start-program]'), code).toBeNull();
        expect(other.querySelector('[data-refusal]'), code).not.toBeNull();
        if (code === 'house_program_daily_limit') {
          expect(textOf(other.querySelector('[data-refusal]'))).toBe(
            'You’ve started the most programs one day holds. Start the next one tomorrow.',
          );
        }
      }
    });

    it('types the missing max in the sheet, then starts: the max under a key, then the self-check and Start', async () => {
      const { host, api, calls, toast, navigate, settle } = await render({
        programs: typing(),
        start: powerStarted,
      });

      const sheet = await openPower(host, settle);
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Start Powerbuilding 6');
      expect(textOf(sheet.querySelector('[data-last-start-line]'))).toBe(
        'Start today, or any day until Fri 8 Jan 2027: all 6 weeks then fit inside your Pro.',
      );
      expect(textOf(sheet.querySelector('[data-lifts] h3'))).toBe('Your best lifts');
      fill(sheet, 'Bench press', '102.35');
      await settle();
      press(sheet, 'Start today');
      await settle();
      await settle();
      await settle();

      expect(calls).toEqual(['csrf', 'max', 'health', 'csrf', 'start']);
      expect(api.recordMax.mock.calls).toEqual([
        [
          {
            exerciseId: BENCH_ID,
            value: 102.35,
            unit: 'Kilogram',
            idempotencyKey: expect.stringMatching(UUID),
          },
        ],
      ]);
      expect(dialog()).toBeNull();
      expect(toast.show).toHaveBeenCalledWith(
        'Powerbuilding 6 started. Its sessions are on Today and Training.',
        { tone: 'success' },
      );
      expect(navigate).toHaveBeenCalledWith(['/training/program']);
    });

    it('stops on the empty box before anything is sent, and asks nothing of the self-check', async () => {
      const { host, api, calls, settle } = await render({ programs: typing() });

      const sheet = await openPower(host, settle);
      press(sheet, 'Start today');
      await settle();

      expect(textOf(formSummary(sheet))).toBe('Check the max marked above.');
      expect(document.activeElement).toBe(field(sheet, 'Bench press'));
      expect(api.recordMax).not.toHaveBeenCalled();
      expect(calls).toEqual([]);
      expect(dialog()).toBe(sheet);
    });

    it('says typing needs Pro, starts nothing, asks before Not now drops the number, then reads the list again', async () => {
      const { host, api, settle } = await render({
        programs: typing(),
        recordMax: conflict('house_program_needs_pass'),
      });

      const sheet = await openPower(host, settle);
      fill(sheet, 'Bench press', '100');
      await settle();
      press(sheet, 'Start today');
      await settle();
      await settle();

      expect(textOf(formSummary(sheet))).toBe('Typing your max is for a program, which needs Pro.');
      expect(api.start).not.toHaveBeenCalled();
      expect(api.programs).toHaveBeenCalledTimes(1);
      press(sheet, 'Not now');
      await settle();
      // What was typed would be lost: the page asks first.
      press(dialog()!, 'Discard');
      await settle();
      await settle();
      expect(dialog()).toBeNull();
      expect(api.programs).toHaveBeenCalledTimes(2);
    });

    it('keeps the sheet open while a max is on its way, then starts', async () => {
      const answer = new Subject<StrengthMaxView>();
      const { host, api, settle } = await render({
        programs: typing(),
        recordMax: () => answer,
        start: powerStarted,
      });

      const sheet = await openPower(host, settle);
      fill(sheet, 'Bench press', '100');
      await settle();
      press(sheet, 'Start today');
      await settle();
      sheet.querySelector<HTMLButtonElement>('.tb-modal__header [aria-label="Close"]')!.click();
      await settle();
      expect(dialog()).toBe(sheet);

      answer.next(typedMaxView({ exerciseId: BENCH_ID, value: 100 }));
      answer.complete();
      await settle();
      await settle();
      await settle();
      expect(dialog()).toBeNull();
      expect(api.start).toHaveBeenCalledTimes(1);
    });

    it('reads the list again quietly once the days changed, and the open sheet follows it with its number kept', async () => {
      const followed = underPass({
        programs: [
          houseProgram({
            maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-12' })],
            canStart: true,
            refusal: null,
            lastStartDay: '2026-11-27',
            firstWeekDays: ['2026-11-19', '2026-11-21', '2026-11-26'],
            followsOwnDays: true,
          }),
        ],
      });
      const programs = vi
        .fn<Answer<HouseProgramsRead>>()
        .mockReturnValueOnce(of(toHousePrograms(underPass())))
        .mockReturnValue(of(toHousePrograms(followed)));
      const { host, api, answersApi, toast, settle } = await render({
        programs,
        self: () =>
          of(finishedProfile({ selfDirected: true, answers: { ...SHELF_ANSWERS }, version: 4 })),
      });

      press(card(host, BASE_1_LISTING), 'Start Strength Base 1');
      await settle();
      await settle();
      const sheet = dialog()!;
      fill(sheet, 'Back squat', '145');
      await settle();
      press(sheet, 'Change your days');
      await settle();
      const question = dialog()!;
      expect(question).not.toBe(sheet);
      expect(textOf(question.querySelector('.tb-modal__title'))).toBe('Which days suit you?');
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
      expect(toast.show).toHaveBeenCalledWith('Your answer was saved.', { tone: 'success' });
      expect(api.programs).toHaveBeenCalledTimes(2);
      // Quietly: the list stayed drawn under the sheet, which is the one open.
      expect(host.querySelector('[data-program]')).not.toBeNull();
      expect(dialog()).toBe(sheet);
      expect(textOf(sheet.querySelector('[data-days-line]'))).toBe('Your days: Thu and Sat');
      expect(sheet.querySelector('[data-days-sentence]')).toBeNull();
      expect(field(sheet, 'Back squat').value).toBe('145');
    });

    it('offers no Start and no sheet on Free', async () => {
      const { host } = await render({ programs: read(housePrograms()) });

      expect(host.querySelector('[data-start-program], [data-type-maxes]')).toBeNull();
    });
  });

  describe('TB Gym’s starter (the trainee fix plan’s CX11b1)', () => {
    /** The shelf on Free with both start-here programs, a gym's and a home's. */
    const bothStarters = read(
      housePrograms({ programs: [starterProgram(), homeStarter(), houseProgram()] }),
    );
    const starterRead = (view: ReturnType<typeof starterView>) => () => of(toStarter(view));
    const foot = (host: HTMLElement, listingId: string) =>
      card(host, listingId).querySelector<HTMLElement>('[data-starter]')!;

    it('reads the starter beside the programs, and offers each start-here program free with Start today', async () => {
      const { host, starters } = await render({ programs: bothStarters });

      expect(starters.starter).toHaveBeenCalledTimes(1);
      for (const listingId of [STARTER_LISTING, HOME_STARTER_LISTING]) {
        const shown = foot(host, listingId);
        expect(shown.getAttribute('data-starter')).toBe('start');
        expect(textOf(shown.querySelector('[data-free]'))).toBe('Free');
        // One filled action a card, in the hero's accent; no price line and no Start.
        expect(shown.querySelectorAll('.tb-button--accent')).toHaveLength(1);
        expect(
          card(host, listingId).querySelector('[data-price-line], [data-start-program]'),
        ).toBeNull();
      }
      const start = foot(host, STARTER_LISTING).querySelector('[data-follow-starter]')!;
      // "Start today" on screen; the program's name for a screen reader.
      expect(textOf(start)).toBe('Start Full Body Starter today');
      expect(start.querySelector('.tb-visually-hidden')).not.toBeNull();
    });

    it('reads no starter while no program starts here', async () => {
      const { starters, host } = await render({
        programs: read(housePrograms({ programs: [houseProgram(), powerbuilding()] })),
      });

      expect(starters.starter).not.toHaveBeenCalled();
      expect(host.querySelector('[data-starter]')).toBeNull();
    });

    it('follows from the house’s day after a fresh antiforgery token, then opens the first session’s page', async () => {
      const { host, starters, calls, navigate, settle } = await render({ programs: bothStarters });

      press(foot(host, STARTER_LISTING), 'Start Full Body Starter today');
      await settle();
      await settle();

      expect(calls).toEqual(['csrf', 'follow']);
      expect(starters.follow).toHaveBeenCalledWith(
        STARTER_LISTING,
        starterProgram().templateVersionId,
        '2026-11-14',
      );
      expect(navigate).toHaveBeenCalledWith(
        ['/training/house-sessions', starterSessionId(1, 'Day A')],
        { state: { from: 'programs' } },
      );
    });

    it('shows a follow: the sessions done, Open for the next one, and Stop in a text button', async () => {
      const { host } = await render({
        programs: bothStarters,
        starter: starterRead(followedStarter(2)),
      });

      const shown = foot(host, STARTER_LISTING);
      expect(shown.getAttribute('data-starter')).toBe('following');
      expect(textOf(shown.querySelector('[data-starter-line]'))).toBe('2 of 9 sessions done');
      const open = shown.querySelector<HTMLAnchorElement>('[data-open-session]')!;
      expect(textOf(open)).toBe('Open Day C');
      expect(open.getAttribute('href')).toBe(
        `/training/house-sessions/${starterSessionId(1, 'Day C')}`,
      );
      expect(open.classList).toContain('tb-button--accent');
      const stop = shown.querySelector('[data-stop-starter]')!;
      expect(textOf(stop)).toBe('Stop Full Body Starter');
      expect(stop.classList).toContain('tb-button--text');
      expect(shown.querySelector('[data-free], [data-follow-starter]')).toBeNull();
      // The home starter's card says which program is followed, with no button.
      const other = foot(host, HOME_STARTER_LISTING);
      expect(other.getAttribute('data-starter')).toBe('elsewhere');
      expect(textOf(other)).toBe('You follow Full Body Starter.');
      expect(other.querySelector('button, a')).toBeNull();
    });

    it('names a later week’s session by its week, and says Carry on while its workout runs', async () => {
      const later = await render({
        programs: bothStarters,
        starter: starterRead(followedStarter(3)),
      });
      expect(textOf(foot(later.host, STARTER_LISTING).querySelector('[data-open-session]'))).toBe(
        'Open Day A of week 2',
      );
      TestBed.resetTestingModule();

      const running = await render({
        programs: bothStarters,
        starter: starterRead(followedStarter(3, { running: true })),
      });
      const shown = foot(running.host, STARTER_LISTING);
      const carryOn = shown.querySelector<HTMLAnchorElement>('[data-starter-carry-on]')!;
      expect(textOf(carryOn)).toBe('Carry on');
      expect(carryOn.getAttribute('href')).toBe(
        '/training/today?sessionId=00000000-0000-4000-8000-00000000f021',
      );
      expect(shown.querySelector('[data-open-session]')).toBeNull();
      expect(shown.querySelectorAll('.tb-button--accent')).toHaveLength(1);
    });

    it('asks before Stop, keeps going on Keep going, and stops on Stop program with a toast', async () => {
      const { host, starters, calls, toast, settle } = await render({
        programs: bothStarters,
        starter: starterRead(followedStarter(2)),
      });

      press(foot(host, STARTER_LISTING), 'Stop Full Body Starter');
      await settle();
      expect(textOf(dialog()!.querySelector('.tb-modal__title'))).toBe('Stop Full Body Starter?');
      expect(textOf(dialog())).toContain(
        'Your workouts from it stay in your history. You can start it again from week 1 whenever you like.',
      );
      press(dialog()!, 'Keep going');
      await settle();
      expect(starters.stop).not.toHaveBeenCalled();

      press(foot(host, STARTER_LISTING), 'Stop Full Body Starter');
      await settle();
      press(dialog()!, 'Stop program');
      await settle();
      await settle();

      expect(calls).toEqual(['csrf', 'stop']);
      expect(starters.stop).toHaveBeenCalledWith(STARTER_FOLLOW_ID, 4);
      expect(toast.show).toHaveBeenCalledWith('Full Body Starter stopped.', { tone: 'success' });
      expect(foot(host, STARTER_LISTING).getAttribute('data-starter')).toBe('start');
      expect(foot(host, HOME_STARTER_LISTING).getAttribute('data-starter')).toBe('start');
    });

    it('offers a finished starter again, a little heavier, as a new follow from today', async () => {
      const { host, starters, calls, settle } = await render({
        programs: bothStarters,
        starter: starterRead(finishedStarter()),
      });

      const shown = foot(host, STARTER_LISTING);
      expect(shown.getAttribute('data-starter')).toBe('finished');
      expect(textOf(shown.querySelector('[data-starter-line]'))).toBe(
        'All 9 sessions done on Fri 13 Nov.',
      );
      expect(shown.querySelector('[data-stop-starter]')).toBeNull();
      // A finished follow holds nobody back: the home starter's card offers its own start.
      expect(foot(host, HOME_STARTER_LISTING).getAttribute('data-starter')).toBe('start');

      press(shown, 'Run it again, a little heavier');
      await settle();
      await settle();
      expect(calls).toEqual(['csrf', 'follow']);
      expect(starters.follow).toHaveBeenCalledWith(
        STARTER_LISTING,
        starterProgram().templateVersionId,
        '2026-11-14',
      );
    });

    it('says the other start-here program followed, and offers it again once that one is finished', async () => {
      const { host } = await render({
        programs: bothStarters,
        starter: starterRead(followingHomeStarter()),
      });

      expect(textOf(foot(host, STARTER_LISTING))).toBe('You follow Home Starter.');
      expect(foot(host, HOME_STARTER_LISTING).getAttribute('data-starter')).toBe('following');
      TestBed.resetTestingModule();

      const finished = await render({
        programs: bothStarters,
        starter: starterRead({
          ...followingHomeStarter(),
          isFinished: true,
          finishedOn: '2026-11-13',
        }),
      });
      expect(foot(finished.host, STARTER_LISTING).getAttribute('data-starter')).toBe('start');
      expect(foot(finished.host, HOME_STARTER_LISTING).getAttribute('data-starter')).toBe(
        'finished',
      );
    });

    it('says the server’s words above the list read again when the follow is refused as already followed', async () => {
      const starter = vi
        .fn<Answer<Starter>>()
        .mockReturnValueOnce(of(toStarter(starterView())))
        .mockReturnValue(of(toStarter(followingHomeStarter())));
      const { host, api, starters, navigate, settle } = await render({
        programs: bothStarters,
        starter,
        follow: () =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: {
                  code: 'starter_followed',
                  message:
                    'You’ve started Home Starter already. Carry on with it, or stop it to start again from week 1.',
                },
              }),
          ),
      });

      press(foot(host, STARTER_LISTING), 'Start Full Body Starter today');
      await settle();
      await settle();
      await settle();

      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(starters.starter).toHaveBeenCalledTimes(2);
      const notice = host.querySelector<HTMLElement>('[data-notice]')!;
      expect(textOf(notice)).toBe(
        'You’ve started Home Starter already. Carry on with it, or stop it to start again from week 1.',
      );
      expect(document.activeElement).toBe(notice);
      expect(textOf(foot(host, STARTER_LISTING))).toBe('You follow Home Starter.');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('says a lost connection under the card, and a retry follows again', async () => {
      const follow = vi
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
        .mockReturnValue(of(toStarter(followedStarter(0))));
      const { host, api, settle } = await render({ programs: bothStarters, follow });

      press(foot(host, STARTER_LISTING), 'Start Full Body Starter today');
      await settle();
      await settle();
      expect(
        textOf(foot(host, STARTER_LISTING).querySelector('[data-start-problem][role="alert"]')),
      ).toBe('Couldn’t start it. Check your connection and try again.');
      expect(api.programs).toHaveBeenCalledTimes(1);

      press(foot(host, STARTER_LISTING), 'Start Full Body Starter today');
      await settle();
      await settle();
      expect(follow).toHaveBeenCalledTimes(2);
    });

    it('fails the page when the starter can’t be read, and Try again reads both', async () => {
      const starter = vi
        .fn<Answer<Starter>>()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
        .mockReturnValue(of(toStarter(starterView())));
      const { host, api, settle } = await render({ programs: bothStarters, starter });

      expect(textOf(host.querySelector('[role="alert"]'))).toBe(
        'TB Gym’s programs couldn’t be loaded.',
      );
      expect(host.querySelector('[data-program]')).toBeNull();
      press(host, 'Try again');
      await settle();
      expect(api.programs).toHaveBeenCalledTimes(2);
      expect(foot(host, STARTER_LISTING).getAttribute('data-starter')).toBe('start');
    });

    it('draws no starter on Max, whose coach picks the program', async () => {
      const onMax = () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true }));
      const { host } = await render({ self: onMax, programs: bothStarters });

      expect(host.querySelector('[data-start-here], [data-starter]')).toBeNull();
    });
  });

  describe('the first run on the shelf (the trainee fix plan’s CX13c2)', () => {
    const gymStarter = read(housePrograms({ programs: [starterProgram(), houseProgram()] }));
    const bothStarters = read(
      housePrograms({ programs: [starterProgram(), homeStarter(), houseProgram()] }),
    );
    const foot = (host: HTMLElement, listingId: string) =>
      card(host, listingId).querySelector<HTMLElement>('[data-starter]')!;

    it('reads the first run beside the programs: “Start on Tuesday” follows on that day and stays on the shelf', async () => {
      const { host, starters, answersApi, calls, navigate, toast, settle } = await render({
        programs: gymStarter,
        firstRun: shelfRun(),
      });

      expect(answersApi.firstRun).toHaveBeenCalledTimes(1);
      const start = foot(host, STARTER_LISTING).querySelector('[data-follow-starter]')!;
      // "Start on Tuesday" on screen; the program's name for a screen reader.
      expect(textOf(start)).toBe('Start Full Body Starter on Tuesday');
      expect(textOf(start.querySelector('.tb-visually-hidden'))).toBe('Full Body Starter');

      press(foot(host, STARTER_LISTING), 'Start Full Body Starter on Tuesday');
      await settle();
      await settle();

      expect(calls).toEqual(['csrf', 'follow']);
      expect(starters.follow).toHaveBeenCalledWith(
        STARTER_LISTING,
        starterProgram().templateVersionId,
        '2026-11-17',
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(toast.show).toHaveBeenCalledWith('Full Body Starter starts on Tuesday.', {
        tone: 'success',
      });
      expect(foot(host, STARTER_LISTING).getAttribute('data-starter')).toBe('following');
    });

    it('keeps “Start today” with no days kept, or with today chosen', async () => {
      const none = await render({
        programs: gymStarter,
        firstRun: shelfRun({
          startsOn: null,
          answers: {
            experience: null,
            place: null,
            days: [],
            daysPerWeek: null,
            daysPerWeekNotSure: false,
            goal: null,
          },
        }),
      });
      expect(textOf(foot(none.host, STARTER_LISTING).querySelector('[data-follow-starter]'))).toBe(
        'Start Full Body Starter today',
      );
      TestBed.resetTestingModule();

      const today = await render({
        programs: gymStarter,
        firstRun: shelfRun({ startsOn: HOUSE_TODAY }),
      });
      expect(textOf(foot(today.host, STARTER_LISTING).querySelector('[data-follow-starter]'))).toBe(
        'Start Full Body Starter today',
      );
      press(foot(today.host, STARTER_LISTING), 'Start Full Body Starter today');
      await today.settle();
      await today.settle();
      expect(today.starters.follow).toHaveBeenCalledWith(
        STARTER_LISTING,
        starterProgram().templateVersionId,
        HOUSE_TODAY,
      );
      expect(today.navigate).toHaveBeenCalled();
    });

    it('asks for a home program under Start here while a gym’s starts here and none at home, then thanks them', async () => {
      const { host, answersApi, fixture } = await render({
        programs: gymStarter,
        firstRun: shelfRun(),
      });

      const ask = host.querySelector('[data-start-here] [data-home-ask]')!;
      expect(textOf(ask)).toBe('No home program yet. I want one');
      // Under the Start here cards, before the other programs.
      expect(ask.closest('app-home-ask')?.previousElementSibling?.matches('ul.programs')).toBe(
        true,
      );
      const button = ask.querySelector<HTMLButtonElement>('[data-home-ask-button]')!;
      button.click();
      button.click();
      await settle(fixture);
      await settle(fixture);

      expect(answersApi.askForHomeProgram).toHaveBeenCalledTimes(1);
      expect(textOf(host.querySelector('[data-home-ask]'))).toBe(
        'No home program yet. Thanks. TB Gym has noted it.',
      );
    });

    it('asks nothing once a home program starts here, or with no start-here program at all', async () => {
      const home = await render({ programs: bothStarters, firstRun: shelfRun({ askPlace: true }) });
      expect(home.host.querySelector('[data-home-ask]')).toBeNull();
      TestBed.resetTestingModule();

      const none = await render({
        programs: read(housePrograms({ programs: [houseProgram(), powerbuilding()] })),
        firstRun: shelfRun(),
      });
      expect(none.answersApi.firstRun).not.toHaveBeenCalled();
      expect(none.host.querySelector('[data-home-ask]')).toBeNull();
    });

    it('on Max reads no first run and changes nothing', async () => {
      const { host, answersApi } = await render({
        self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
        programs: gymStarter,
        firstRun: shelfRun(),
      });

      expect(answersApi.firstRun).not.toHaveBeenCalled();
      expect(host.querySelector('[data-home-ask], [data-start-here]')).toBeNull();
    });

    it('a failed first-run read leaves the card as it was drawn, with no home ask', async () => {
      const { host, answersApi } = await render({ programs: gymStarter });

      expect(answersApi.firstRun).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-programs-error], .load-failed')).toBeNull();
      expect(textOf(foot(host, STARTER_LISTING).querySelector('[data-follow-starter]'))).toBe(
        'Start Full Body Starter today',
      );
      expect(host.querySelector('[data-home-ask]')).toBeNull();
    });
  });

  describe('TB Gym’s coach by name (the trainee fix plan’s CX19c)', () => {
    const shelf = read(
      housePrograms({
        programs: [starterProgram(), homeStarter(), houseProgram(), powerbuilding()],
      }),
    );
    /** What stands right under a card's name: its "by" line, or what the card says next. */
    const underName = (item: HTMLElement) => item.querySelector('.name')!.nextElementSibling;

    it('names the coach in the lede and under every program’s name, once the house names one', async () => {
      const { host, houseCoach } = await render({ programs: shelf, houseCoach: RAMI });

      expect(houseCoach.read).toHaveBeenCalledTimes(1);
      expect(textOf(host.querySelector('.lede'))).toBe(
        'Written by Rami, TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
      );
      expect(host.querySelector('.lede bdi')?.getAttribute('dir')).toBe('auto');
      const cards = [...host.querySelectorAll<HTMLElement>('[data-program]')];
      expect(cards).toHaveLength(4);
      for (const item of cards) {
        const by = underName(item)!;
        expect(by.hasAttribute('data-by-coach')).toBe(true);
        expect(textOf(by)).toBe('by Rami');
      }
      // One person only: no lines of the card, no tier name and no second coach on the shelf.
      expect(textOf(host)).not.toContain('Personal trainer since 2015');
    });

    it('asks no coach outside TB Gym’s own space, where the programs answer 404', async () => {
      const { host, houseCoach } = await render({ programs: refuse(404), houseCoach: RAMI });

      expect(houseCoach.read).not.toHaveBeenCalled();
      expect(textOf(host.querySelector('.lede'))).toBe(
        'Programs written by TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
      );
    });

    it('keeps the plain lede and no “by” while the house names no coach, or the read fails', async () => {
      for (const houseCoach of [null, 'fails'] as const) {
        const { host } = await render({ programs: shelf, houseCoach, photo: PHOTO });

        expect(textOf(host.querySelector('.lede'))).toBe(
          'Programs written by TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
        );
        expect(host.querySelector('[data-by-coach]')).toBeNull();
        // No name, no photo: the photo never shows on its own.
        expect(host.querySelector('img')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('shows the coach’s photo at 40 px beside “by” on Start here’s cards alone, once the build has one', async () => {
      const { host } = await render({ programs: shelf, houseCoach: RAMI, photo: PHOTO });

      const section = host.querySelector<HTMLElement>('[data-start-here]')!;
      const heroes = [...section.querySelectorAll<HTMLElement>('[data-program]')];
      expect(heroes).toHaveLength(2);
      for (const hero of heroes) {
        const face = underName(hero)!.querySelector<HTMLImageElement>('img[data-coach-photo]')!;
        expect(face.getAttribute('src')).toBe(PHOTO.src);
        expect(face.getAttribute('alt')).toBe('');
        expect(face.getAttribute('width')).toBe('40');
        expect(face.getAttribute('height')).toBe('40');
      }
      const others = [...host.querySelectorAll<HTMLElement>('[data-program]')].filter(
        (item) => !section.contains(item),
      );
      expect(others.length).toBeGreaterThan(0);
      for (const item of others) {
        expect(textOf(underName(item))).toBe('by Rami');
        expect(item.querySelector('img')).toBeNull();
      }
    });

    it('needs no photo for “by”: with none, Start here’s cards read it alone, never with initials', async () => {
      const { host } = await render({ programs: shelf, houseCoach: RAMI });

      for (const hero of host.querySelectorAll<HTMLElement>('[data-start-here] [data-program]')) {
        expect(underName(hero)!.querySelector('img')).toBeNull();
        expect(textOf(underName(hero))).toBe('by Rami');
      }
    });
  });

  describe('Programs’ lines and Stop (the trainee fix plan’s CX20b4)', () => {
    const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-12' });
    /** Strength Base 1 running, started from the list at version 5, its plan running. */
    const fromList = runningBlock({ listingId: BASE_1_LISTING, version: 5 });
    const PROGRAM_ID = fromList.programId;
    /** Under the pass with Strength Base 1 running: its card held back by it until Fri 27 Nov, and Powerbuilding 6. */
    const running = (overrides: Partial<HouseProgramsView> = {}) =>
      underPass({
        running: fromList,
        programs: [
          houseProgram({
            maxes: [typed],
            refusal: 'mesocycle_overlap',
            opensOn: '2026-11-28',
            lastStartDay: '2026-11-27',
          }),
          secondBlock({
            maxes: [typed],
            refusal: 'house_program_block_not_open',
            opensOn: '2026-11-28',
            lastStartDay: '2026-12-05',
          }),
          powerbuilding({
            maxes: [typed],
            refusal: 'mesocycle_overlap',
            opensOn: '2026-11-28',
            lastStartDay: '2026-11-20',
          }),
        ],
        ...overrides,
      });
    const stopButton = (host: HTMLElement) =>
      host.querySelector<HTMLButtonElement>('[data-stop-program]');
    async function openStop(host: HTMLElement, settle: () => Promise<void>) {
      press(host.querySelector('[data-pass]')!, 'Stop this program');
      await settle();
      await settle();
      return dialog()!;
    }

    describe('the day to start by and the days to start', () => {
      it('says the day to start by under every paid card under a plan that can start, can’t, or misses a max', async () => {
        const { host } = await render({
          programs: read(
            underPass({
              programs: [
                houseProgram({
                  maxes: [typed],
                  canStart: true,
                  refusal: null,
                  lastStartDay: '2026-11-27',
                }),
                powerbuilding({
                  maxes: [typed, programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press' })],
                  refusal: 'house_program_needs_maxes',
                  lastStartDay: HOUSE_TODAY,
                }),
                secondBlock({
                  maxes: [typed],
                  // Block 1 not on the list here, so block 2 is a card of its own with its refusal.
                  runName: 'Another run',
                  refusal: 'house_program_daily_limit',
                  lastStartDay: '2026-12-05',
                }),
              ],
            }),
          ),
        });

        expect(textOf(card(host, BASE_1_LISTING).querySelector('[data-start-by]'))).toBe(
          'Start by Fri 27 Nov. It has to end before your plan does.',
        );
        // On its last day, under Start for a max missing.
        const power = card(host, POWER_LISTING);
        expect(power.querySelector('[data-start-program]')).not.toBeNull();
        expect(textOf(power.querySelector('[data-start-by]'))).toBe(
          'Start by Sat 14 Nov. It has to end before your plan does.',
        );
        // Under the refusal of a card that can't start today.
        const second = card(host, BASE_2_LISTING);
        const lines = [...second.querySelectorAll('[data-start-line] p')].map(textOf);
        expect(lines).toEqual([
          'You’ve started the most programs one day holds. Start the next one tomorrow.',
          'Start by Sat 5 Dec. It has to end before your plan does.',
        ]);
        expect(host.querySelector('[data-last-start]')).toBeNull();
        expect(textOf(host)).not.toContain('Last day to start it under this plan');
      });

      it('says none past the day, on the program running, on a later block’s line, or on Max', async () => {
        const { host } = await render({ programs: read(running()) });

        // The program running: its card keeps its words alone (L202).
        expect(card(host, BASE_1_LISTING).querySelector('[data-start-by]')).toBeNull();
        expect(textOf(card(host, POWER_LISTING).querySelector('[data-start-by]'))).toBe(
          'Start by Fri 20 Nov. It has to end before your plan does.',
        );
        expect(host.querySelector(`[data-later="${BASE_2_LISTING}"] [data-start-by]`)).toBeNull();

        TestBed.resetTestingModule();
        const past = await render({
          programs: read(
            underPass({
              programs: [
                powerbuilding({
                  maxes: [typed],
                  refusal: 'house_program_does_not_fit',
                  lastStartDay: '2026-11-13',
                }),
              ],
            }),
          ),
        });
        expect(past.host.querySelector('[data-start-by]')).toBeNull();
        expect(past.host.querySelector('[data-refusal]')).not.toBeNull();

        TestBed.resetTestingModule();
        const max = await render({
          self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
          programs: read(
            housePrograms({ programs: [houseProgram({ lastStartDay: '2026-11-27' })] }),
          ),
        });
        expect(max.host.querySelector('[data-start-by], [data-start-days]')).toBeNull();
      });

      it('says on Free under the price line how many days the Pro option on sale leaves to start it', async () => {
        const FIVE_WEEKS = '00000000-0000-4000-8000-0000000000e5';
        const { host } = await render({
          programs: read(
            housePrograms({
              startDaysOfferId: FIVE_WEEKS,
              programs: [
                starterProgram(),
                houseProgram({ startDays: 22 }),
                secondBlock({ startDays: 1 }),
                powerbuilding({ startDays: 0 }),
              ],
            }),
          ),
          plans: () =>
            of(
              toHousePlans(
                housePlansView({
                  plans: [proPlusOffer({ offerId: FIVE_WEEKS, durationCount: 5, priceAmount: 10 })],
                }),
              ),
            ),
        });

        const foot = card(host, BASE_1_LISTING).querySelector('[data-price-foot]')!;
        expect([...foot.querySelectorAll('p')].map(textOf)).toEqual([
          'With Pro · USD 10 for 5 weeks',
          'With Pro for 5 weeks you have 22 days to start it.',
        ]);
        expect(textOf(card(host, POWER_LISTING).querySelector('[data-start-days]'))).toBe(
          'With Pro for 5 weeks it can’t start: the block is longer than the plan.',
        );
        // A later block is one line, and the starter is free: neither says it.
        expect(host.querySelector(`[data-later="${BASE_2_LISTING}"] [data-start-days]`)).toBeNull();
        expect(card(host, STARTER_LISTING).querySelector('[data-start-days]')).toBeNull();
        expect(host.querySelector('[data-start-by]')).toBeNull();
      });

      it('says none on Free with no days in the read, or when the option named is not in the plans read', async () => {
        const { host } = await render({
          programs: read(
            housePrograms({
              startDaysOfferId: '00000000-0000-4000-8000-0000000000ff',
              programs: [houseProgram({ startDays: 8 }), powerbuilding({ startDays: null })],
            }),
          ),
        });

        expect(host.querySelector('[data-price-line]')).not.toBeNull();
        expect(host.querySelector('[data-start-days]')).toBeNull();
      });
    });

    describe('Stop', () => {
      it('stands on the plan card’s running line, after Open Training, as a text button named with the program', async () => {
        const { host } = await render({ programs: read(running()) });

        const pass = host.querySelector('[data-pass]')!;
        expect(textOf(pass.querySelector('[data-running]'))).toBe(
          'Strength Base 1 runs until Fri 27 Nov.',
        );
        const actions = [...pass.querySelectorAll('.pass-actions > *')].map(textOf);
        expect(actions).toEqual(['Open Training', 'Stop this program']);
        const stop = stopButton(host)!;
        expect(stop.classList.contains('tb-button--text')).toBe(true);
        // Its name starts with the words seen, for voice control, and says the program (WCAG 2.5.3).
        expect(stop.getAttribute('aria-label')).toBe('Stop this program, Strength Base 1');
        // One filled button a page at most: Stop is text.
        expect(host.querySelectorAll('.tb-button--filled')).toHaveLength(0);
      });

      it('stands nowhere for a program not started from the list, a plan not running, or a finished program', async () => {
        for (const view of [
          running({ running: runningBlock() }),
          running({ running: { ...fromList, planEnded: true } }),
          underPass({
            finished: { programId: 'p1', name: 'Strength Base 1', endDateExclusive: '2026-11-28' },
          }),
        ]) {
          TestBed.resetTestingModule();
          const { host } = await render({ programs: read(view) });
          expect(stopButton(host)).toBeNull();
        }
        TestBed.resetTestingModule();
        // On Max the coach's program has no list entry: no Stop.
        const max = await render({
          self: () => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
          programs: read(housePrograms({ running: runningBlock() })),
        });
        expect(stopButton(max.host)).toBeNull();
        expect(max.host.querySelector('[data-open-training]')).not.toBeNull();
      });

      it('asks in the kit’s dialog what the read shows, “Keep going” first, and sends nothing on Keep going', async () => {
        const { host, api, settle } = await render({ programs: read(running()) });

        const asked = await openStop(host, settle);
        expect(textOf(asked.querySelector('.tb-modal__title'))).toBe('Stop Strength Base 1?');
        expect([...asked.querySelectorAll('app-confirm .message')].map(textOf)).toEqual([
          'Its sessions close today and can’t be reopened. Everything you logged stays in your history. You can start another program straight away, or this one again from week 1.',
          'Your plan still ends on Fri 11 Dec. Block 2 of Strength Base opens only after block 1 has run to its last day.',
        ]);
        expect(document.activeElement?.textContent?.trim()).toBe('Keep going');
        press(asked, 'Keep going');
        await settle();
        expect(api.stop).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
      });

      it('stops after a fresh token with the version read, says so, reads again, tells the day’s store and focuses the heading', async () => {
        const programs = vi
          .fn<Answer<HouseProgramsRead>>()
          .mockReturnValueOnce(of(toHousePrograms(running())))
          .mockReturnValue(of(toHousePrograms(underPass())));
        const { host, api, calls, toast, dayChanged, settle } = await render({ programs });

        press(await openStop(host, settle), 'Stop program');
        await settle();
        await settle();

        expect(calls).toEqual(['csrf', 'stop-program']);
        expect(api.stop).toHaveBeenCalledWith(PROGRAM_ID, 5);
        expect(toast.show).toHaveBeenCalledWith('Strength Base 1 stopped.', { tone: 'success' });
        expect(dayChanged).toHaveBeenCalledTimes(1);
        expect(programs).toHaveBeenCalledTimes(2);
        expect(host.querySelector('[data-running], [data-stop-program]')).toBeNull();
        expect(document.activeElement).toBe(host.querySelector('h1'));
      });

      it('sends nothing more while a stop is out, and opens no second question', async () => {
        const answer = new Subject<HouseProgramStoppedView>();
        const { host, api, settle } = await render({
          programs: read(running()),
          stopProgram: () => answer,
        });

        press(await openStop(host, settle), 'Stop program');
        await settle();
        expect(api.stop).toHaveBeenCalledTimes(1);
        expect(stopButton(host)!.getAttribute('aria-disabled')).toBe('true');
        stopButton(host)!.click();
        await settle();
        expect(dialog()).toBeNull();
        expect(api.stop).toHaveBeenCalledTimes(1);
        answer.next({ programId: PROGRAM_ID, name: 'Strength Base 1', stoppedOn: HOUSE_TODAY });
        answer.complete();
        await settle();
      });

      it('says the server’s sentence for a workout in progress under the running line, with the way to it (L208)', async () => {
        const programs = vi
          .fn<Answer<HouseProgramsRead>>()
          .mockReturnValueOnce(of(toHousePrograms(running())))
          .mockReturnValue(
            of(
              toHousePrograms(
                running({ running: { ...fromList, openWorkoutSessionId: 'session-day-a' } }),
              ),
            ),
          );
        const { host, settle } = await render({
          programs,
          stopProgram: refuse(409, {
            code: 'program_workout_open',
            message: 'Finish the workout you started first.',
          }),
        });

        press(await openStop(host, settle), 'Stop program');
        await settle();
        await settle();

        expect(programs).toHaveBeenCalledTimes(2);
        const pass = host.querySelector('[data-pass]')!;
        const problem = pass.querySelector('[data-stop-problem]')!;
        expect(textOf(problem)).toBe('Finish the workout you started first.');
        expect(problem.getAttribute('role')).toBe('alert');
        const finish = pass.querySelector<HTMLAnchorElement>('[data-finish-workout]')!;
        expect(textOf(finish)).toBe('Finish that workout');
        expect(finish.getAttribute('href')).toBe('/training/today?sessionId=session-day-a');
        expect(host.querySelector('[data-notice]')).toBeNull();
      });

      it('reads the list again under “Your programs changed …”, focused, for a program changed, a version gone, or one not theirs', async () => {
        for (const refused of [
          conflict('lifecycle_conflict'),
          conflict('concurrency_conflict'),
          refuse(404),
        ]) {
          TestBed.resetTestingModule();
          const programs = vi
            .fn<Answer<HouseProgramsRead>>()
            .mockReturnValueOnce(of(toHousePrograms(running())))
            .mockReturnValue(of(toHousePrograms(underPass())));
          const { host, settle } = await render({ programs, stopProgram: refused });

          press(await openStop(host, settle), 'Stop program');
          await settle();
          await settle();

          expect(programs).toHaveBeenCalledTimes(2);
          const notice = host.querySelector<HTMLElement>('[data-notice]')!;
          expect(textOf(notice)).toBe(
            'Your programs changed since you read them. Here they are again.',
          );
          expect(document.activeElement).toBe(notice);
          expect(host.querySelector('[data-stop-problem]')).toBeNull();
        }
      });

      it('says Training’s closed words for a 403, and the starter’s Stop’s words with no answer, under the running line', async () => {
        const closed = await render({
          programs: read(running()),
          stopProgram: refuse(403),
        });
        press(await openStop(closed.host, closed.settle), 'Stop program');
        await closed.settle();
        await closed.settle();
        expect(textOf(closed.host.querySelector('[data-notice]'))).toBe(
          'Training isn’t available right now.',
        );

        TestBed.resetTestingModule();
        const lost = await render({ programs: read(running()), stopProgram: refuse(0) });
        press(await openStop(lost.host, lost.settle), 'Stop program');
        await lost.settle();
        await lost.settle();
        expect(textOf(lost.host.querySelector('[data-stop-problem]'))).toBe(
          'Couldn’t stop it. Check your connection and try again.',
        );
        expect(lost.api.programs).toHaveBeenCalledTimes(1);
        expect(lost.host.querySelector('[data-finish-workout]')).toBeNull();
        // The stop can be asked again.
        expect(stopButton(lost.host)).not.toBeNull();
      });
    });

    describe('a workout left open and a finished program', () => {
      const leftOpen = (planCancelled: boolean) =>
        runningBlock({
          listingId: BASE_1_LISTING,
          version: 5,
          planEnded: true,
          planCancelled,
          openWorkoutSessionId: 'session-day-b',
        });

      it('draws the plan card with no plan for a workout left open under a cancelled plan, with the way to it', async () => {
        const { host } = await render({
          programs: read(housePrograms({ running: leftOpen(true) })),
        });

        const pass = host.querySelector('[data-pass]')!;
        expect(pass.querySelector('.pass-title')).toBeNull();
        expect(textOf(pass.querySelector('[data-left-open]'))).toBe(
          'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
        );
        expect(pass.querySelector('[data-finish-workout]')!.getAttribute('href')).toBe(
          '/training/today?sessionId=session-day-b',
        );
        expect(pass.querySelector('[data-stop-program], [data-open-training]')).toBeNull();
        // Free's cards keep Pro's price.
        expect(card(host, BASE_1_LISTING).querySelector('[data-price-line]')).not.toBeNull();
      });

      it('says under a paused plan that the workout is still open, and changes no card (L209)', async () => {
        const { host } = await render({
          programs: read(
            underPass({
              running: leftOpen(false),
              programs: [
                powerbuilding({
                  maxes: [typed],
                  refusal: 'mesocycle_overlap',
                  opensOn: '2026-11-21',
                  lastStartDay: '2026-11-20',
                }),
              ],
            }),
          ),
        });

        const pass = host.querySelector('[data-pass]')!;
        expect(textOf(pass.querySelector('[data-left-open]'))).toBe(
          'A workout you started in “Strength Base 1” is still open. Its plan isn’t running now.',
        );
        expect(pass.querySelector('[data-finish-workout]')!.getAttribute('href')).toBe(
          '/training/today?sessionId=session-day-b',
        );
        expect(textOf(card(host, POWER_LISTING).querySelector('[data-refusal]'))).toBe(
          '“Strength Base 1” runs until Fri 20 Nov. One program at a time.',
        );
      });

      it('says a finished program keeps its days, with Open Training and no Stop, and each card it holds back says so (L207)', async () => {
        const { host } = await render({
          programs: read(
            underPass({
              finished: {
                programId: 'p1',
                name: 'Strength Base 1',
                endDateExclusive: '2026-11-28',
              },
              programs: [
                powerbuilding({
                  maxes: [typed],
                  refusal: 'mesocycle_overlap',
                  opensOn: '2026-11-28',
                  lastStartDay: '2026-12-05',
                }),
              ],
            }),
          ),
        });

        const pass = host.querySelector('[data-pass]')!;
        expect(textOf(pass.querySelector('[data-finished]'))).toBe(
          'You finished Strength Base 1. It keeps its days until Fri 27 Nov.',
        );
        expect(pass.querySelector('[data-open-training]')).not.toBeNull();
        expect(pass.querySelector('[data-stop-program], [data-running]')).toBeNull();
        expect(textOf(card(host, POWER_LISTING).querySelector('[data-refusal]'))).toBe(
          'You finished “Strength Base 1”, and it keeps its days until Fri 27 Nov. One program at a time: this one can start from Sat 28 Nov.',
        );
      });
    });
  });

  describe('a program run before (the trainee fix plan’s CX22c, TRN-051)', () => {
    /** Strength Base 1 run to its end before (its Back squat 100 kg, as that run used it) beside the shelf under Pro. */
    const ranBefore = (overrides: Parameters<typeof ranBeforeProgram>[0] = {}) =>
      read(underPass({ programs: [ranBeforeProgram(overrides), secondBlock()] }));

    it('reads "Run it again, heavier" in Start’s place, heard with the program named, and opens "Run {program} again"', async () => {
      const { host, settle } = await render({ programs: ranBefore() });

      const start = card(host, BASE_1_LISTING).querySelector<HTMLButtonElement>(
        '[data-start-program]',
      )!;
      expect(textOf(start)).toBe('Run it again, heavier');
      expect(start.getAttribute('aria-label')).toBe('Run Strength Base 1 again, heavier');
      // A program never run to its end keeps its Start, as built.
      expect(card(host, BASE_2_LISTING).querySelector('[data-start-program]')).toBeNull();

      press(card(host, BASE_1_LISTING), 'Run it again, heavier');
      await settle();
      await settle();
      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Run Strength Base 1 again');
      expect(textOf(sheet.querySelector('[data-last-run-words]'))).toBe(
        'These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.',
      );
      expect(field(sheet, 'Back squat').value).toBe('100');
      fill(sheet, 'Back squat', '102.5');
      await settle();
      expect(textOf(sheet.querySelector('[data-last-run-words]'))).toBe(
        'Heavier than last time on Back squat.',
      );
      expect(textOf(sheet.querySelector(`[data-max="${SQUAT_ID}"] .tb-field__support`))).toBe(
        'Typed Thu 12 Nov. Last time 100 kg.',
      );
    });

    it('offers it where only a max is missing too, and keeps the refusal words of a program that cannot start', async () => {
      const missing = await render({
        programs: ranBefore({
          canStart: false,
          refusal: 'house_program_needs_maxes',
          maxes: [programMax({ lastRunValue: 100 })],
        }),
      });
      expect(textOf(card(missing.host, BASE_1_LISTING).querySelector('[data-start-program]'))).toBe(
        'Run it again, heavier',
      );
      TestBed.resetTestingModule();

      // Finished, it keeps its days (TRN-013): CX20b4's sentence and no button, until the day it can start.
      const { host } = await render({
        programs: read(
          underPass({
            finished: {
              programId: LAST_RUN_ID,
              name: 'Strength Base 1',
              endDateExclusive: '2026-11-28',
            },
            programs: [
              ranBeforeProgram({
                canStart: false,
                refusal: 'mesocycle_overlap',
                opensOn: '2026-11-28',
                lastStartDay: '2026-12-11',
              }),
            ],
          }),
        ),
      });
      const base = card(host, BASE_1_LISTING);
      expect(base.querySelector('[data-start-program]')).toBeNull();
      expect(textOf(base.querySelector('[data-refusal]'))).toBe(
        'You finished “Strength Base 1”, and it keeps its days until Fri 27 Nov. One program at a time: this one can start from Sat 28 Nov.',
      );
    });

    it('reads "Start {program}" on a program with no run that reached its end, a stopped one among them', async () => {
      const { host } = await render({ programs: ranBefore({ lastRun: null }) });
      const start = card(host, BASE_1_LISTING).querySelector('[data-start-program]')!;
      expect(textOf(start)).toBe('Start Strength Base 1');
      expect(start.hasAttribute('aria-label')).toBe(false);
    });
  });
});
