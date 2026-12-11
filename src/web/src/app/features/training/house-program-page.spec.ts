import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { HouseProgramPageView, HouseProgramView } from '../../core/api/generated';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { settle, toggleFold } from '../../../testing/dom';
import { access } from '../../../testing/exercise-fixtures';
import {
  BASE_1_LISTING,
  houseProgram,
  houseProgramPageView,
  housePrograms,
  pageWeekOne,
  proPass,
  runningBlock,
  starterProgram,
  STARTER_LISTING,
} from '../../../testing/house-program-fixtures';
import { HouseProgramPage } from './house-program-page';
import { HouseProgramsApi } from './house-programs-api';
import { toHousePrograms, type HousePrograms } from './house-programs.models';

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
}

const refuse = (status: number) => () =>
  throwError(() => new HttpErrorResponse({ status, error: { code: 'nope' } }));
const pageOf =
  (overrides: Partial<HouseProgramPageView> = {}) =>
  () =>
    of(houseProgramPageView(overrides));

async function render(options: Options = {}) {
  const api = {
    page: vi.fn(options.page ?? pageOf()),
    programs: vi.fn(options.shelf ?? (() => of(toHousePrograms(housePrograms())))),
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
        },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/training/house-programs/${options.listingId ?? BASE_1_LISTING}`);
  await settle(harness.fixture);
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    api,
    houseCoach,
    settle: () => settle(harness.fixture),
  };
}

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

    it('reads the same on Free, under Pro and on Max: no price and no foot until CX20b8', async () => {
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
        // The demos' own buttons aside, the page offers nothing to press.
        const buttons = Array.from(host.querySelectorAll('button')).filter(
          (button) => !button.closest('app-exercise-demo'),
        );
        expect(buttons).toHaveLength(0);
        expect(host.textContent).not.toContain('With Pro');
        TestBed.resetTestingModule();
      }
    });
  });
});
