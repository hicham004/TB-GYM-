import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  FirstRunPreviewRequest,
  FirstRunView,
  HousePlansView,
  HouseProgramsView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { press, settle, toggleFold } from '../../../testing/dom';
import {
  firstRunView,
  paidChoice,
  paidPreviewView,
  previewView,
  starterChoice,
} from '../../../testing/first-run-fixtures';
import {
  homeStarter,
  houseProgram,
  housePlansView,
  houseSessionView,
  housePrograms,
  HOME_STARTER_LISTING,
  proPass,
  starterProgram,
  starterSessionId,
  STARTER_LISTING,
} from '../../../testing/house-program-fixtures';
import { keepFasting } from '../../../testing/fasting';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { fakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import { toFirstRun, toFirstRunPreview } from '../answers/answers.models';
import { HouseProgramsApi } from '../training/house-programs-api';
import { factsLine, toHousePrograms, toHouseProgram } from '../training/house-programs.models';
import { StarterApi } from '../training/starter-api';
import { FirstRunPage } from './first-run';
import { ANSWER_AGAIN, HANDED_OVER, FirstRunVisit } from './first-run-visit';

@Component({ template: '<p data-today>Today</p>' })
class TodayStub {}

@Component({ template: '<p data-before>Before</p>' })
class BeforeStub {}

@Component({ template: '<p data-shelf>Programs</p>' })
class ShelfStub {}

@Component({ template: '<p data-house-session>A session</p>' })
class SessionStub {}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const refusal = (status: number, code?: string, message = 'Refused.') =>
  new HttpErrorResponse({ status, error: code ? { code, message } : null });

interface Options {
  run?: Partial<FirstRunView>;
  firstRun?: Mock;
  preview?: Mock;
  end?: Mock;
  askForHomeProgram?: Mock;
  programs?: HouseProgramsView | 'fails';
  plans?: HousePlansView | 'fails';
  coach?: HouseCoach | null;
  /** Opened by Today's hand-off (a replaced entry with the state saying so), not from another page. */
  handedOver?: boolean;
  /** Opened by Your answers' "Answer the questions" (item 9), at its first question with the state saying so. */
  again?: boolean;
  url?: string;
}

/**
 * The page at `/start` under the app's router (computed resolution), opened from `/before` so a walk back can be
 * seen, with every read faked: the first run (Full Body Starter for newcomers, Strength Base 1 for the experienced),
 * the reveal placed from tomorrow, the programs read, and no coach's card unless one is given.
 */
async function render(options: Options = {}) {
  const firstRun =
    options.firstRun ?? vi.fn(() => Promise.resolve(toFirstRun(firstRunView(options.run))));
  const preview =
    options.preview ??
    vi.fn((request: FirstRunPreviewRequest) =>
      Promise.resolve(toFirstRunPreview(previewView(request))),
    );
  const end =
    options.end ??
    vi.fn(() => Promise.resolve(finishedProfile({ selfDirected: true, firstRunDue: false })));
  const askForHomeProgram = options.askForHomeProgram ?? vi.fn(() => Promise.resolve());
  const accept = vi.fn();
  const session = vi.fn((sessionId: string) => of(houseSessionView({ sessionId })));
  const motion = fakeMotion();
  TestBed.configureTestingModule({
    providers: [
      provideLocationMocks(),
      provideRouter(
        [
          { path: '', component: TodayStub },
          { path: 'before', component: BeforeStub },
          { path: 'start', component: FirstRunPage },
          { path: 'training/house-programs', component: ShelfStub },
          { path: 'training/house-sessions/:sessionId', component: SessionStub },
        ],
        withRouterConfig({ canceledNavigationResolution: 'computed' }),
      ),
      { provide: AnswersApi, useValue: { firstRun, preview, end, askForHomeProgram } },
      {
        provide: HousePlansApi,
        useValue: {
          plans: vi.fn(() =>
            options.plans === 'fails'
              ? throwError(() => refusal(500))
              : of(toHousePlans(options.plans ?? housePlansView())),
          ),
        },
      },
      {
        provide: HouseProgramsApi,
        useValue: {
          programs: vi.fn(() =>
            options.programs === 'fails'
              ? throwError(() => refusal(500))
              : of(toHousePrograms(options.programs ?? housePrograms())),
          ),
        },
      },
      {
        provide: HouseCoachStore,
        useValue: { read: vi.fn(() => Promise.resolve(options.coach ?? null)) },
      },
      { provide: ClientSelfStore, useValue: { accept } },
      { provide: StarterApi, useValue: { session } },
      { provide: AuthStore, useValue: { user: signal({ id: 'account-1' }) } },
      {
        provide: ApiClient,
        useValue: { createMediaAccessBatch: vi.fn(() => of({ items: [] })) },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
      provideFakeMotion(motion),
    ],
  });
  const harness = await RouterTestingHarness.create('/before');
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  if (options.handedOver) {
    await router.navigate(['/start'], { replaceUrl: true, state: { [HANDED_OVER]: true } });
  } else if (options.again) {
    await router.navigate(['/start'], {
      queryParams: { step: 'experience' },
      state: { [ANSWER_AGAIN]: true },
    });
  } else {
    await harness.navigateByUrl(options.url ?? '/start');
  }
  await turns(harness.fixture);
  const location = TestBed.inject(Location);
  const host = () => harness.routeNativeElement as HTMLElement;
  return {
    harness,
    host,
    router,
    location,
    firstRun,
    preview,
    end,
    askForHomeProgram,
    accept,
    session,
    motion,
  };
}

type Rendered = Awaited<ReturnType<typeof render>>;

/** Enough turns for a navigation, a Back the router hears a task later, and the reads after it. */
async function turns(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await settle(fixture);
}

async function tap(page: Rendered, selector: string): Promise<void> {
  const target = page.host().querySelector<HTMLButtonElement>(selector);
  if (!target) throw new Error(`Nothing matches "${selector}".`);
  target.click();
  await turns(page.harness.fixture);
}

const answer = (page: Rendered, value: string) => tap(page, `[data-choice="${value}"]`);
const day = (page: Rendered, name: string) => tap(page, `button.letter[data-day="${name}"]`);

/** "Follow a program", then the answers in order: a newcomer under a year, Thursday and Saturday, more muscle. */
async function toReveal(
  page: Rendered,
  answers: { experience?: string; place?: string; days?: string[]; goal?: string } = {},
): Promise<void> {
  await tap(page, '[data-way="follow"]');
  await answer(page, answers.experience ?? 'UnderAYear');
  if (answers.place) await answer(page, answers.place);
  for (const name of answers.days ?? ['Thursday', 'Saturday']) await day(page, name);
  await tap(page, '[data-next]');
  await answer(page, answers.goal ?? 'BuildMuscle');
}

const step = (page: Rendered) =>
  page.host().querySelector('.first-run')?.getAttribute('data-step') ?? null;

describe('FirstRunPage (CX13c)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  describe('the first screen', () => {
    it('asks how they want to start, with two ways and no Not now: three questions, TB Gym’s program', async () => {
      const page = await render();

      expect(step(page)).toBe('way');
      expect(textOf(page.host().querySelector('h1'))).toBe('How do you want to start?');
      const way = (name: string) =>
        Array.from(page.host().querySelectorAll(`[data-way="${name}"] .row-words > span`)).map(
          textOf,
        );
      expect(way('follow')).toEqual([
        'Follow a program',
        'Three questions, then TB Gym’s program for you. Free.',
      ]);
      expect(way('log')).toEqual([
        'Just log my workouts',
        'No questions. Straight to the logbook.',
      ]);
      expect(page.host().querySelectorAll('button.row')).toHaveLength(2);
      expect(page.host().textContent).not.toContain('Not now');
      expect(page.location.path()).toBe('/start');
    });

    it('says four questions while the place is asked, and names the coach on the card', async () => {
      const page = await render({
        run: { askPlace: true },
        coach: { firstName: 'Rami', lineOne: 'Twelve years coaching.', lineTwo: null },
      });

      expect(textOf(page.host().querySelector('[data-follow-line]'))).toBe(
        'Four questions, then Rami’s program for you. Free.',
      );
    });

    it('“Just log my workouts” ends the run with nothing, the version and one key, then opens Today', async () => {
      const page = await render();

      await tap(page, '[data-way="log"]');

      expect(page.end).toHaveBeenCalledTimes(1);
      expect(page.end).toHaveBeenCalledWith({
        answers: null,
        starterListingId: null,
        startsOn: null,
        version: 4,
        idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
      expect(page.accept).toHaveBeenCalledTimes(1);
      expect(page.router.url).toBe('/');
    });

    it('keeps the screen when the end could not be sent, and says so', async () => {
      const page = await render({ end: vi.fn(() => Promise.reject(refusal(0))) });

      await tap(page, '[data-way="log"]');

      expect(textOf(page.host().querySelector('[data-end-problem]'))).toBe(
        'This couldn’t be saved. Try again.',
      );
      expect(page.router.url).toBe('/start');
    });
  });

  describe('the questions', () => {
    it('asks one a screen, "1 of 3", each tap moving on; Back steps back with the answer kept', async () => {
      const page = await render();

      await tap(page, '[data-way="follow"]');
      expect(step(page)).toBe('experience');
      expect(textOf(page.host().querySelector('h1'))).toBe('How long have you trained?');
      expect(textOf(page.host().querySelector('[data-counter]'))).toBe('1 of 3');
      expect(page.location.path()).toBe('/start?step=experience');
      expect(document.activeElement).toBe(page.host().querySelector('h1'));

      await answer(page, 'UnderAYear');
      expect(step(page)).toBe('days');
      expect(textOf(page.host().querySelector('[data-counter]'))).toBe('2 of 3');
      expect(textOf(page.host().querySelector('[data-points-to]'))).toBe(
        'That points to Full Body Starter: you pick each weight by feel.',
      );

      await tap(page, '[data-back]');
      expect(step(page)).toBe('experience');
      expect(page.location.path()).toBe('/start?step=experience');
      expect(
        page.host().querySelector('[data-choice="UnderAYear"]')?.getAttribute('aria-pressed'),
      ).toBe('true');
    });

    it('points years of training at the program worked out from best lifts', async () => {
      const page = await render();

      await tap(page, '[data-way="follow"]');
      await answer(page, 'MoreThanThreeYears');

      expect(textOf(page.host().querySelector('[data-points-to]'))).toBe(
        'That points to Strength Base 1: weights worked out from your best lifts.',
      );
    });

    it('asks for another day, offers Next at two, reads three back, and opens the reveal on the goal', async () => {
      const page = await render();
      await tap(page, '[data-way="follow"]');
      await answer(page, 'UnderAYear');
      const line = () => textOf(page.host().querySelector('[data-line]'));

      expect(page.host().querySelector('[data-line]')?.getAttribute('aria-live')).toBe('polite');
      await day(page, 'Thursday');
      expect(line()).toBe('Full Body Starter is 3 days a week. Can you find a second day?');
      expect(page.host().querySelector('[data-next]')).toBeNull();

      await day(page, 'Saturday');
      expect(line()).toBe('Full Body Starter is 3 days a week. Can you find another day?');
      expect(page.host().querySelector('[data-next]')).not.toBeNull();

      await day(page, 'Monday');
      expect(line()).toBe('Monday, Thursday, and Saturday. You can move them any week.');

      await tap(page, '[data-next]');
      expect(step(page)).toBe('goal');
      expect(textOf(page.host().querySelector('[data-counter]'))).toBe('3 of 3');

      await answer(page, 'GetStronger');
      expect(step(page)).toBe('reveal');
      expect(page.location.path()).toBe('/start?step=reveal');
      expect(page.preview).toHaveBeenCalledTimes(1);
      expect(page.preview).toHaveBeenCalledWith({
        experience: 'UnderAYear',
        place: null,
        days: ['Monday', 'Thursday', 'Saturday'],
        goal: 'GetStronger',
      });
    });

    it('asks where they train only while it is asked, and Day A’s moves rise under the bar', async () => {
      const home = starterChoice({ listingId: HOME_STARTER_LISTING, name: 'Home Starter' });
      const page = await render({
        run: {
          askPlace: true,
          matches: [
            { experience: 'UnderAYear', place: 'Gym', program: starterChoice() },
            { experience: 'UnderAYear', place: 'HomeWithNothing', program: home },
          ],
        },
        programs: housePrograms({ programs: [starterProgram(), homeStarter()] }),
      });

      await tap(page, '[data-way="follow"]');
      await answer(page, 'UnderAYear');
      expect(step(page)).toBe('place');
      expect(textOf(page.host().querySelector('h1'))).toBe('Where will you train?');
      expect(textOf(page.host().querySelector('[data-counter]'))).toBe('2 of 4');
      expect(page.host().querySelector('[data-moves]')).toBeNull();

      await answer(page, 'HomeWithNothing');
      expect(step(page)).toBe('days');
      expect(textOf(page.host().querySelector('[data-points-to]'))).toContain('Home Starter');
      expect(textOf(page.host().querySelector('[data-moves]'))).toBe(
        'Day A: Goblet squat and Push-up.',
      );
      expect(page.motion.calls).toContain('rise');
    });
  });

  describe('the reveal', () => {
    it('shows the free starter from tomorrow: TB Gym’s coach, facts, why, goal, Day A open and the rest folded', async () => {
      const page = await render();
      await toReveal(page);
      const card = page.host().querySelector('[data-week-card]')!;

      expect(textOf(page.host().querySelector('h1'))).toBe('Your week.');
      expect(textOf(page.host().querySelector('[data-start-line]'))).toBe(
        'Starts tomorrow, Thu 3 Dec',
      );
      expect(card.querySelector('app-house-coach-card')).toBeNull();
      expect(textOf(card.querySelector('#first-run-program'))).toBe(
        'Full Body Starter · by TB Gym’s coach',
      );
      expect(textOf(card.querySelector('[data-facts]'))).toBe(
        factsLine(toHouseProgram(starterProgram())),
      );
      expect(textOf(card.querySelector('[data-why]'))).toBe(
        'Why this one: you’ve trained for under a year, and it’s 3 days a week, more than you chose.',
      );
      expect(textOf(card.querySelector('[data-wrote]'))).toBe(
        'TB Gym’s coach wrote it for exactly that start.',
      );
      // The starter's later weeks are the same lifts, no heavier, as its page says (CX47b, L321, L325).
      expect(textOf(card.querySelector('[data-goal-line]'))).toBe(
        'Then every muscle twice a week.',
      );

      const open = page.host().querySelector('[data-day-open]')!;
      expect(textOf(open.querySelector('h2'))).toBe('Day A · Thursday');
      expect(textOf(open)).toContain('Goblet squat');
      expect(page.session).toHaveBeenCalledTimes(1);
      expect(page.session).toHaveBeenCalledWith(starterSessionId(1, 'Day A'));
      expect(
        Array.from(page.host().querySelectorAll('[data-day-folded] summary .label')).map(textOf),
      ).toEqual(['Day B · Saturday', 'Day C · Tuesday']);
      expect(page.motion.calls).toContain('rise');

      // A folded day is read only once it is opened.
      await toggleFold(page.harness.fixture, page.host(), 'Day B · Saturday');
      await turns(page.harness.fixture);
      expect(page.session).toHaveBeenCalledTimes(2);
      expect(page.session).toHaveBeenLastCalledWith(starterSessionId(1, 'Day B'));
    });

    describe('the goal line follows the program’s later weeks (CX47b, L321)', () => {
      const goalLine = (page: Rendered) =>
        page.host().querySelector('[data-week-card] [data-goal-line]');

      it('keeps “a little heavier” where the revealed program’s weeks rise, and says the same moves where they do not', async () => {
        const rising = await render({
          programs: housePrograms({
            programs: [starterProgram({ laterWeeks: 'SameLiftsHeavier' }), houseProgram()],
          }),
        });
        await toReveal(rising);
        expect(textOf(goalLine(rising))).toBe(
          'Then every muscle twice a week, a little heavier each time.',
        );
        TestBed.resetTestingModule();

        const same = await render();
        await toReveal(same, { goal: 'GetStronger' });
        expect(textOf(goalLine(same))).toBe('Then the same moves each week.');
        TestBed.resetTestingModule();

        const changes = await render({
          programs: housePrograms({ programs: [starterProgram({ laterWeeks: 'Changes' })] }),
        });
        await toReveal(changes, { goal: 'GetStronger' });
        expect(goalLine(changes)).toBeNull();
      });

      it('reads a paid pick’s own answer on Free, not the starter’s beside it', async () => {
        const preview = vi.fn((request: FirstRunPreviewRequest) =>
          Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
        );
        const steady = await render({
          preview,
          programs: housePrograms({
            programs: [starterProgram({ laterWeeks: 'SameLiftsHeavier' }), houseProgram()],
          }),
        });
        await toReveal(steady, { experience: 'OneToThreeYears', goal: 'GetStronger' });
        expect(textOf(steady.host().querySelector('#first-run-program'))).toContain(
          'Strength Base 1',
        );
        expect(textOf(goalLine(steady))).toBe('Then the same moves each week.');
        TestBed.resetTestingModule();

        const rising = await render({
          preview,
          programs: housePrograms({
            programs: [starterProgram(), houseProgram({ laterWeeks: 'SameLiftsHeavier' })],
          }),
        });
        await toReveal(rising, { experience: 'OneToThreeYears', goal: 'GetStronger' });
        expect(textOf(goalLine(rising))).toBe('Then the same moves, a little heavier each week.');
      });

      it('shows no Get stronger line when the programs could not be read, and Build muscle without “heavier”', async () => {
        const stronger = await render({ programs: 'fails' });
        await toReveal(stronger, { goal: 'GetStronger' });
        expect(stronger.host().querySelector('[data-week-card]')).not.toBeNull();
        expect(goalLine(stronger)).toBeNull();
        TestBed.resetTestingModule();

        const muscle = await render({ programs: 'fails' });
        await toReveal(muscle);
        expect(textOf(goalLine(muscle))).toBe('Then every muscle twice a week.');
      });
    });

    it('names the coach and puts their card on top; no goal line for feeling fitter', async () => {
      const page = await render({
        coach: { firstName: 'Rami', lineOne: 'Twelve years coaching.', lineTwo: null },
      });
      await toReveal(page, { goal: 'FeelFitter' });
      const card = page.host().querySelector('[data-week-card]')!;

      expect(card.querySelector('app-house-coach-card')).not.toBeNull();
      expect(textOf(card.querySelector('[data-by]'))).toBe('· by Rami');
      expect(textOf(card.querySelector('[data-wrote]'))).toBe(
        'Rami wrote it for exactly that start.',
      );
      expect(card.querySelector('[data-goal-line]')).toBeNull();
    });

    it('“Open my week” sends one end: the answers whole, the starter on its start day, the version; then Today', async () => {
      const page = await render();
      await toReveal(page);
      const open = page.host().querySelector<HTMLButtonElement>('[data-open-week]')!;

      open.click();
      open.click();
      await turns(page.harness.fixture);

      expect(page.end).toHaveBeenCalledTimes(1);
      expect(page.end).toHaveBeenCalledWith({
        answers: {
          experience: 'UnderAYear',
          place: null,
          days: ['Thursday', 'Saturday'],
          goal: 'BuildMuscle',
        },
        starterListingId: STARTER_LISTING,
        startsOn: '2026-12-03',
        version: 4,
        idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
      expect(page.accept).toHaveBeenCalledTimes(1);
      expect(page.router.url).toBe('/');
    });

    it('“I’d rather log my own workouts” ends the run with the answers alone', async () => {
      const page = await render();
      await toReveal(page);

      await tap(page, '[data-own-workouts]');

      expect(page.end).toHaveBeenCalledWith(
        expect.objectContaining({
          answers: expect.objectContaining({ experience: 'UnderAYear' }),
          starterListingId: null,
          startsOn: null,
        }),
      );
      expect(page.router.url).toBe('/');
    });

    it('a pick that needs Pro on Free shows its card to read, its price, then the free starter beside it', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
      );
      const page = await render({ preview });
      await toReveal(page, { experience: 'MoreThanThreeYears' });
      const card = () => page.host().querySelector('[data-week-card]')!;

      // The paid program first: no start line, no Open my week, its price and Day A to read, no demo.
      expect(preview).toHaveBeenCalledTimes(1);
      expect(textOf(card().querySelector('#first-run-program strong'))).toBe(paidChoice().name);
      expect(textOf(card().querySelector('[data-why]'))).toBe(
        'Why this one: you’ve trained for more than three years, and it’s 2 days a week, as you chose.',
      );
      expect(textOf(card().querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks',
      );
      expect(card().querySelector('[data-get-pro]')?.getAttribute('aria-label')).toBe(
        'Get Pro, to start Strength Base 1',
      );
      expect(page.host().querySelector('[data-start-line]')).toBeNull();
      expect(page.host().querySelector('[data-start-toggle]')).toBeNull();
      expect(page.host().querySelector('[data-open-week]')).toBeNull();
      expect(page.host().querySelector('[data-day-open]')).toBeNull();
      const day = page.host().querySelector('[data-read-day]')!;
      expect(textOf(day.querySelector('h2'))).toBe('Day A');
      expect(Array.from(day.querySelectorAll('li')).map(textOf)).toEqual([
        'Back squat · 3 × 5',
        'Barbell row · 2 × 8–12',
      ]);
      expect(day.querySelector('button')).toBeNull();
      expect(page.session).not.toHaveBeenCalled();
      // The bar keeps the days chosen, with no letters for a week the first run cannot start.
      expect(
        Array.from(page.host().querySelectorAll('app-week-bar .session')).map(textOf).join(''),
      ).toBe('');

      // "Try Day A free" first, in the accent (CX20b8, L237); the free starter beside it, stepped back to an outline.
      const tryDay = page.host().querySelector<HTMLButtonElement>('[data-try-day]')!;
      expect(textOf(tryDay)).toBe('Try Day A free');
      expect(tryDay.classList).toContain('tb-button--accent');
      // "Start with Full Body Starter, free" turns the reveal to the starter, read by its listing.
      const startWith = page.host().querySelector<HTMLButtonElement>('[data-start-with-starter]')!;
      expect(textOf(startWith)).toBe('Start with Full Body Starter, free');
      expect(startWith.classList).toContain('tb-button--outlined');
      expect(
        tryDay.compareDocumentPosition(startWith) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(page.host().querySelectorAll('.tb-button--accent')).toHaveLength(1);
      await tap(page, '[data-start-with-starter]');
      expect(preview).toHaveBeenCalledTimes(2);
      expect(preview.mock.calls[1][0]).toEqual(
        expect.objectContaining({ listingId: STARTER_LISTING }),
      );
      expect(textOf(card().querySelector('#first-run-program strong'))).toBe('Full Body Starter');
      expect(card().querySelector('[data-price-line]')).toBeNull();
      expect(textOf(card().querySelector('[data-why]'))).toBe(
        `Why this one: it’s free, while ${paidChoice().name} comes with Pro, and it’s 3 days a week, more than you chose.`,
      );
      expect(textOf(page.host().querySelector('[data-start-line]'))).toBe(
        'Starts tomorrow, Thu 3 Dec',
      );
      expect(document.activeElement).toBe(page.host().querySelector('h1'));
      // The starter's reveal offers no try: it is free already.
      expect(page.host().querySelector('[data-try-day]')).toBeNull();

      await tap(page, '[data-open-week]');
      expect(page.end).toHaveBeenCalledWith(
        expect.objectContaining({ starterListingId: STARTER_LISTING, startsOn: '2026-12-03' }),
      );
    });

    it('“Try Day A free” ends the run with the answers alone, then opens the session’s page with the way back to it', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
      );
      const page = await render({ preview });
      await toReveal(page, { experience: 'MoreThanThreeYears' });

      await tap(page, '[data-try-day]');

      expect(page.end).toHaveBeenCalledTimes(1);
      expect(page.end).toHaveBeenCalledWith(
        expect.objectContaining({
          answers: expect.objectContaining({ experience: 'MoreThanThreeYears' }),
          starterListingId: null,
          startsOn: null,
        }),
      );
      expect(page.router.url).toBe('/training/house-sessions/00000000-0000-4000-8000-000000005001');
      // The session page reads its way back from the state: a try leads to its program's page.
      expect(page.location.getState()).toEqual(expect.objectContaining({ from: 'program' }));
      // Back from the session leaves the first run, never to a question.
      page.location.back();
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/before');
    });

    it('offers no try when paying opens soon too, and none when the program’s week can’t be read', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
      );
      const closed = await render({ preview, plans: housePlansView({ asksOpen: false }) });
      await toReveal(closed, { experience: 'OneToThreeYears' });
      // Paying not open yet: the try still stands, since the session's page asks nothing to be paid.
      expect(textOf(closed.host().querySelector('[data-try-day]'))).toBe('Try Day A free');
      TestBed.resetTestingModule();

      const unread = await render({ preview, programs: 'fails' });
      await toReveal(unread, { experience: 'OneToThreeYears' });
      expect(unread.host().querySelector('[data-try-day]')).toBeNull();
      expect(unread.host().querySelector('[data-start-with-starter]')?.classList).toContain(
        'tb-button--accent',
      );
    });

    it('a pick that needs Pro says “paying opens soon” while asks are closed, and no Get Pro', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
      );
      const page = await render({ preview, plans: housePlansView({ asksOpen: false }) });
      await toReveal(page, { experience: 'OneToThreeYears' });

      expect(textOf(page.host().querySelector('[data-price-line]'))).toBe(
        'With Pro · USD 47.50 for 4 weeks · paying opens soon',
      );
      expect(page.host().querySelector('[data-get-pro]')).toBeNull();
    });

    it('a pick that needs Pro on Pro: “See it on Programs” ends with the answers and opens the shelf', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(toFirstRunPreview(paidPreviewView(request))),
      );
      const page = await render({
        preview,
        programs: housePrograms({ pass: proPass(), programs: [starterProgram(), houseProgram()] }),
      });
      await toReveal(page, { experience: 'MoreThanThreeYears' });

      expect(page.host().querySelector('[data-price-line]')).toBeNull();
      expect(page.host().querySelector('[data-start-with-starter]')).toBeNull();
      expect(page.host().querySelector('[data-open-week]')).toBeNull();
      expect(page.host().querySelector('[data-try-day]')).toBeNull();
      await tap(page, '[data-see-programs]');

      expect(page.end).toHaveBeenCalledTimes(1);
      expect(page.end).toHaveBeenCalledWith(
        expect.objectContaining({
          answers: expect.objectContaining({ experience: 'MoreThanThreeYears' }),
          starterListingId: null,
          startsOn: null,
        }),
      );
      expect(page.router.url).toBe('/training/house-programs');
      // Back from the shelf leaves the first run, never to a question.
      page.location.back();
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/before');
    });

    it('“Start today instead” reads the week from today, then offers the first day back', async () => {
      const page = await render();
      await toReveal(page);
      const toggle = () => page.host().querySelector<HTMLButtonElement>('[data-start-toggle]');

      expect(textOf(toggle())).toBe('Start today instead');
      expect(page.host().querySelector('[data-start-line]')?.getAttribute('aria-live')).toBe(
        'polite',
      );
      const pressed = toggle()!;
      pressed.focus();
      await tap(page, '[data-start-toggle]');

      expect(page.preview).toHaveBeenCalledTimes(2);
      expect(page.preview.mock.calls[1][0]).toEqual(
        expect.objectContaining({ startsOn: '2026-12-02' }),
      );
      expect(textOf(page.host().querySelector('[data-start-line]'))).toBe(
        'Starts today, Wed 2 Dec',
      );
      expect(textOf(toggle())).toBe('Start on Thu 3 Dec instead');
      // The same button, so the focus stays on it while the week is read again.
      expect(toggle()).toBe(pressed);
      expect(document.activeElement).toBe(pressed);
      expect(textOf(page.host().querySelector('[data-day-open] h2'))).toBe('Day A · Wednesday');

      await tap(page, '[data-open-week]');
      expect(page.end).toHaveBeenCalledWith(expect.objectContaining({ startsOn: '2026-12-02' }));
    });

    it('“Start on {day} instead” reads the week again without today', async () => {
      const page = await render();
      await toReveal(page);
      await tap(page, '[data-start-toggle]');
      await tap(page, '[data-start-toggle]');

      expect(page.preview).toHaveBeenCalledTimes(3);
      expect(page.preview.mock.calls[2][0]).not.toHaveProperty('startsOn');
      expect(textOf(page.host().querySelector('[data-start-line]'))).toBe(
        'Starts tomorrow, Thu 3 Dec',
      );
      expect(textOf(page.host().querySelector('[data-start-toggle]'))).toBe('Start today instead');
    });

    it('offers no other start day while the week starts today, or today is not on offer', async () => {
      const today = await render({
        preview: vi.fn((request: FirstRunPreviewRequest) =>
          Promise.resolve(toFirstRunPreview(previewView({ ...request, startsOn: '2026-12-02' }))),
        ),
      });
      await toReveal(today, { days: ['Wednesday', 'Saturday'] });
      expect(textOf(today.host().querySelector('[data-start-line]'))).toBe(
        'Starts today, Wed 2 Dec',
      );
      expect(today.host().querySelector('[data-start-toggle]')).toBeNull();
      TestBed.resetTestingModule();

      const closed = await render({
        preview: vi.fn((request: FirstRunPreviewRequest) => {
          const view = previewView(request);
          return Promise.resolve(
            toFirstRunPreview({ ...view, week: { ...view.week!, startTodayApplies: false } }),
          );
        }),
      });
      await toReveal(closed);
      expect(closed.host().querySelector('[data-start-toggle]')).toBeNull();
    });

    it('a changed answer forgets “Start today instead”', async () => {
      const page = await render();
      await toReveal(page);
      await tap(page, '[data-start-toggle]');
      await tap(page, '[data-change-answer]');
      await answer(page, 'NeverOrNotForYears');
      await tap(page, '[data-next]');
      await answer(page, 'BuildMuscle');

      expect(page.preview.mock.lastCall![0]).not.toHaveProperty('startsOn');
      expect(textOf(page.host().querySelector('[data-start-line]'))).toBe(
        'Starts tomorrow, Thu 3 Dec',
      );
    });

    it('“I want one” keeps the home ask while the place is not asked, then thanks them', async () => {
      const page = await render();
      await toReveal(page);
      const ask = page.host().querySelector('[data-home-ask]')!;

      expect(textOf(ask)).toBe('Written for a gym. No home program yet. I want one');
      const button = ask.querySelector<HTMLButtonElement>('[data-home-ask-button]')!;
      button.click();
      button.click();
      await turns(page.harness.fixture);

      expect(page.askForHomeProgram).toHaveBeenCalledTimes(1);
      expect(textOf(page.host().querySelector('[data-home-ask]'))).toBe(
        'Written for a gym. No home program yet. Thanks. TB Gym has noted it.',
      );
      expect(document.activeElement).toBe(page.host().querySelector('[data-home-ask-thanks]'));
      expect(page.end).not.toHaveBeenCalled();
    });

    it('reads the version again after the home ask, so “Open my week” is not refused as stale', async () => {
      const firstRun = vi
        .fn()
        .mockResolvedValueOnce(toFirstRun(firstRunView()))
        .mockResolvedValueOnce(toFirstRun(firstRunView({ version: 5 })));
      const page = await render({ firstRun });
      await toReveal(page);

      await tap(page, '[data-home-ask-button]');
      await tap(page, '[data-open-week]');

      expect(firstRun).toHaveBeenCalledTimes(2);
      expect(page.end).toHaveBeenCalledTimes(1);
      expect(page.end.mock.calls[0][0].version).toBe(5);
    });

    it('says when the home ask could not be sent, with the button still there', async () => {
      const page = await render({ askForHomeProgram: vi.fn(() => Promise.reject(refusal(0))) });
      await toReveal(page);

      await tap(page, '[data-home-ask-button]');

      expect(textOf(page.host().querySelector('[data-home-ask-problem]'))).toBe(
        'This couldn’t be saved. Try again.',
      );
      expect(page.host().querySelector('[data-home-ask-button]')).not.toBeNull();
    });

    it('offers no home ask while where they train is asked', async () => {
      const home = starterChoice({ listingId: HOME_STARTER_LISTING, name: 'Home Starter' });
      const page = await render({
        run: {
          askPlace: true,
          matches: [
            { experience: 'UnderAYear', place: 'Gym', program: starterChoice() },
            { experience: 'UnderAYear', place: 'HomeWithNothing', program: home },
          ],
        },
        programs: housePrograms({ programs: [starterProgram(), homeStarter()] }),
      });
      await toReveal(page, { place: 'Gym' });

      expect(page.host().querySelector('[data-week-card]')).not.toBeNull();
      expect(page.host().querySelector('[data-home-ask]')).toBeNull();
    });

    it('says when no program starts here, and their own workouts still end the run', async () => {
      const preview = vi.fn((request: FirstRunPreviewRequest) =>
        Promise.resolve(
          toFirstRunPreview(previewView(request, { pick: null, levelFit: null, week: null })),
        ),
      );
      const page = await render({ preview });
      await toReveal(page);

      expect(textOf(page.host().querySelector('[data-no-program]'))).toBe(
        'TB Gym has no program to start here right now.',
      );
      expect(page.host().querySelector('[data-open-week]')).toBeNull();
      await tap(page, '[data-own-workouts]');
      expect(page.end).toHaveBeenCalledWith(expect.objectContaining({ starterListingId: null }));
    });

    it('reads the reveal again after a failed read', async () => {
      const preview = vi
        .fn()
        .mockRejectedValueOnce(refusal(0))
        .mockImplementation((request: FirstRunPreviewRequest) =>
          Promise.resolve(toFirstRunPreview(previewView(request))),
        );
      const page = await render({ preview });
      await toReveal(page);

      expect(textOf(page.host().querySelector('.failed [role="alert"]'))).toBe(
        'This couldn’t load. Try again.',
      );
      press(page.host(), 'Try again');
      await turns(page.harness.fixture);
      expect(page.host().querySelector('[data-week-card]')).not.toBeNull();
    });
  });

  describe('a refused end', () => {
    it('a start day passed meanwhile: says so and reads the week again', async () => {
      const end = vi
        .fn()
        .mockRejectedValueOnce(refusal(409, 'first_run_start_day', 'That day has passed.'));
      const page = await render({ end });
      await toReveal(page);

      await tap(page, '[data-open-week]');

      expect(textOf(page.host().querySelector('[data-end-problem]'))).toBe('That day has passed.');
      expect(page.preview).toHaveBeenCalledTimes(2);
      expect(page.router.url).toBe('/start?step=reveal');
    });

    it('a version changed meanwhile: reads the run again and sends once more under the same key', async () => {
      const firstRun = vi
        .fn()
        .mockResolvedValueOnce(toFirstRun(firstRunView()))
        .mockResolvedValueOnce(toFirstRun(firstRunView({ version: 5 })));
      const end = vi
        .fn()
        .mockRejectedValueOnce(refusal(409, 'concurrency_conflict'))
        .mockResolvedValueOnce(finishedProfile({ selfDirected: true, firstRunDue: false }));
      const page = await render({ firstRun, end });
      await toReveal(page);

      await tap(page, '[data-open-week]');

      expect(end).toHaveBeenCalledTimes(2);
      const [first, second] = end.mock.calls.map(([request]) => request);
      expect([first.version, second.version]).toEqual([4, 5]);
      expect(second.idempotencyKey).toBe(first.idempotencyKey);
      expect(page.router.url).toBe('/');
    });

    it('a lost connection keeps the answers; the next press sends the same key', async () => {
      const end = vi
        .fn()
        .mockRejectedValueOnce(refusal(0))
        .mockResolvedValueOnce(finishedProfile({ selfDirected: true, firstRunDue: false }));
      const page = await render({ end });
      await toReveal(page);

      await tap(page, '[data-open-week]');
      expect(textOf(page.host().querySelector('[data-end-problem]'))).toBe(
        'Your week couldn’t be saved. Try again.',
      );

      await tap(page, '[data-open-week]');
      expect(end).toHaveBeenCalledTimes(2);
      expect(end.mock.calls[1][0].idempotencyKey).toBe(end.mock.calls[0][0].idempotencyKey);
      expect(page.router.url).toBe('/');
    });

    it('ended on another phone: says so and offers Today', async () => {
      const end = vi
        .fn()
        .mockRejectedValueOnce(refusal(409, 'first_run_closed', 'Your first run has ended.'));
      const page = await render({ end });
      await toReveal(page);

      await tap(page, '[data-open-week]');
      expect(textOf(page.host().querySelector('[data-end-problem] p'))).toBe(
        'Your first run has ended.',
      );

      press(page.host(), 'Open Today');
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/');
    });
  });

  describe('history and the address', () => {
    it('walks back through its own entries as it ends, so Back from Today leaves the first run', async () => {
      const page = await render();
      await toReveal(page);

      await tap(page, '[data-open-week]');
      expect(page.location.path()).toBe('/');

      page.location.back();
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/before');
    });

    it('“Change an answer” goes back to the first question with every answer kept', async () => {
      const page = await render();
      await toReveal(page);

      await tap(page, '[data-change-answer]');

      expect(step(page)).toBe('experience');
      expect(page.location.path()).toBe('/start?step=experience');
      expect(
        page.host().querySelector('[data-choice="UnderAYear"]')?.getAttribute('aria-pressed'),
      ).toBe('true');
    });

    it('opened from Your answers, starts on the first question with their answers, and Back leaves', async () => {
      const page = await render({
        again: true,
        run: {
          due: false,
          ended: true,
          answers: {
            experience: 'UnderAYear',
            place: null,
            days: ['Thursday', 'Saturday'],
            daysPerWeek: 2,
            daysPerWeekNotSure: false,
            goal: 'LoseFat',
          },
        },
      });

      expect(step(page)).toBe('experience');
      expect(page.location.path()).toBe('/start?step=experience');
      expect(
        page.host().querySelector('[data-choice="UnderAYear"]')?.getAttribute('aria-pressed'),
      ).toBe('true');
      await tap(page, '[data-back]');
      expect(page.router.url).toBe('/before');
    });

    it('opened from Your answers, ends on Today with Back from it leaving to where they came from', async () => {
      const page = await render({ again: true });
      await answer(page, 'UnderAYear');
      for (const name of ['Thursday', 'Saturday']) await day(page, name);
      await tap(page, '[data-next]');
      await answer(page, 'BuildMuscle');
      expect(step(page)).toBe('reveal');

      await tap(page, '[data-own-workouts]');
      expect(page.router.url).toBe('/');
      page.location.back();
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/before');
    });

    it('a later step opened with nothing answered in this visit starts at the first screen', async () => {
      const page = await render({ url: '/start?step=goal' });

      expect(step(page)).toBe('way');
      expect(page.location.path()).toBe('/start');
    });

    it('a run no longer due after Today handed over opens Today, which hands over no more in this visit', async () => {
      const page = await render({ handedOver: true, run: { due: false } });

      expect(page.router.url).toBe('/');
      expect(TestBed.inject(FirstRunVisit).mayHandOver('account-1')).toBe(false);
    });

    it('a run that is no longer theirs opens Today', async () => {
      const page = await render({
        firstRun: vi.fn(() => Promise.reject(refusal(404))),
      });

      expect(page.router.url).toBe('/');
      expect(TestBed.inject(FirstRunVisit).mayHandOver('account-1')).toBe(false);
    });

    it('a failed read says so: Try again reads it again, Go to Today opens Today', async () => {
      const firstRun = vi
        .fn()
        .mockRejectedValueOnce(refusal(500))
        .mockRejectedValueOnce(refusal(500))
        .mockResolvedValue(toFirstRun(firstRunView()));
      const page = await render({ firstRun });

      expect(textOf(page.host().querySelector('[data-load-failed] [role="alert"]'))).toBe(
        'This couldn’t load. Try again.',
      );
      press(page.host(), 'Try again');
      await turns(page.harness.fixture);
      expect(firstRun).toHaveBeenCalledTimes(2);
      expect(page.host().querySelector('[data-load-failed]')).not.toBeNull();

      press(page.host(), 'Go to Today');
      await turns(page.harness.fixture);
      expect(page.router.url).toBe('/');
    });

    it('opens even when the programs could not be read, without the facts line', async () => {
      const page = await render({ programs: 'fails' });
      await toReveal(page);

      expect(page.host().querySelector('[data-week-card]')).not.toBeNull();
      expect(page.host().querySelector('[data-facts]')).toBeNull();
    });
  });
});

describe('FirstRunPage while “I’m fasting” is on (the trainee fix plan’s CX38a, L95)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    sessionStorage.clear();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('words the reveal’s goal line “Keep your strength this month” for every goal; the question keeps its choices', async () => {
    for (const goal of ['LoseFat', 'BuildMuscle', 'GetStronger', 'FeelFitter']) {
      keepFasting('account-1', { since: '2027-02-20' });
      const page = await render();
      await tap(page, '[data-way="follow"]');
      await answer(page, 'UnderAYear');
      for (const name of ['Thursday', 'Saturday']) await day(page, name);
      await tap(page, '[data-next]');

      expect(step(page)).toBe('goal');
      expect(Array.from(page.host().querySelectorAll('[data-choice]'), textOf)).toEqual([
        'Lose fat',
        'Build muscle',
        'Get stronger',
        'Feel fitter',
      ]);

      await answer(page, goal);
      const card = page.host().querySelector('[data-week-card]')!;
      expect(textOf(card.querySelector('[data-goal-line]')), goal).toBe(
        'Keep your strength this month',
      );
      expect(textOf(page.host()).toLowerCase()).not.toMatch(/lose fat|losing fat/);
      document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
      TestBed.resetTestingModule();
    }
  });

  it('keeps the Lose fat line while it is off', async () => {
    keepFasting('account-1', { since: null });
    const page = await render();
    await toReveal(page, { goal: 'LoseFat' });

    expect(textOf(page.host().querySelector('[data-goal-line]'))).toBe(
      'For losing fat, food matters as much as training.',
    );
  });
});
