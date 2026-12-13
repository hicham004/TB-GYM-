import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile, UpdateClientIntakeRequest } from '../../core/api/api.models';
import { InstallPrompt, type InstallOffer } from '../../core/pwa/install-prompt';
import type {
  ClientTrainingDayResult,
  HouseCoachCardView,
  OwnWorkoutView,
  WorkoutRoutineBestView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { MessagingRealtimeService } from '../../core/messaging/messaging-realtime.service';
import { NotificationStore } from '../../core/notifications/notification.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceBrandStore } from '../../core/theme/workspace-brand.store';
import { OwnWorkoutApi } from '../training/own-workout-api';
import { ProgramEndApi } from '../training/program-end-api';
import { mapProgramEnd, type ProgramEnd } from '../training/program-end.models';
import { StarterApi } from '../training/starter-api';
import type { UpcomingTraining } from '../training/training-read.models';
import type { RenewalStatus } from './renewal.models';
import { DRAWN_TOGETHER_PATIENCE_MS } from '../../ui/drawn-together';
import { menuChoices, press, settle } from '../../../testing/dom';
import { keepFasting, keptFasting } from '../../../testing/fasting';
import {
  finishedProfile,
  halfwayProfile,
  newProfile,
  newTraineeProfile,
} from '../../../testing/intake-fixtures';
import { fakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { dayWithOwn, ownWorkout, trainingWeek } from '../../../testing/own-workout-day-fixtures';
import { routinesView, routineView } from '../../../testing/own-workout-fixtures';
import { HOUSE_NAME } from '../../../testing/platform-admin-fixtures';
import {
  day,
  fakeClientAccess,
  starterDayRead,
  starterDue,
  starterSession,
  starterStanding,
  starterUpcoming,
  TODAY,
  upcoming,
  workout,
} from '../../../testing/today-fixtures';
import {
  afterStarterOfferView,
  BENCH_ID,
  offersView,
  proOnOfferView,
  stallOfferView,
} from '../../../testing/client-day-fixtures';
import { housePlansView } from '../../../testing/house-program-fixtures';
import { starterEndView } from '../../../testing/program-end-fixtures';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans } from '../account/house-plans.models';
import type { HousePlansView } from '../../core/api/generated';
import { FASTING_END_KEPT, FASTING_OFFER_KEPT, Fasting } from '../fasting/fasting';
import { FirstRunVisit, HANDED_OVER } from '../first-run/first-run-visit';
import { ClientToday } from './client-today';
import { PLAYER_PRELOAD, REVEAL_CLASS } from './open-moment';
import { firstRunClosedHere } from './today-first-run';
import { toTodayOffer } from './today-offer.models';
import { TodayOffersApi } from './today-offers-api';

const running: RenewalStatus = {
  planEnded: false,
  endedOn: null,
  endsOn: null,
  planId: null,
  coachName: null,
  lastRequest: null,
  canAsk: false,
};
const ended: RenewalStatus = {
  planEnded: true,
  endedOn: '2026-10-04',
  endsOn: null,
  planId: 'plan-1',
  coachName: 'Hicham Haddad',
  lastRequest: null,
  canAsk: true,
};
const preload = vi.fn(() => Promise.resolve());
/** The house's read with asks switched off and nothing asked (CX02b's plan line). */
const NO_HOUSE_PLANS: HousePlansView = {
  today: '2026-09-21',
  asksOpen: false,
  whishNumber: null,
  plans: [],
  asks: [],
};
const asked: RenewalStatus = {
  ...ended,
  lastRequest: { id: 'request-1', requestedOn: '2026-10-05', askAgainFrom: '2026-10-12' },
  canAsk: false,
};

async function render(
  options: {
    day?: ClientTrainingDayResult;
    upcoming?: UpcomingTraining;
    access?: ReturnType<typeof fakeClientAccess>;
    api?: Record<string, unknown>;
    /** Overrides any `OwnWorkoutApi` method: a workout of one's own (notes plan N9b3). */
    ownApi?: Record<string, unknown>;
    unread?: number;
    logoUrl?: string | null;
    /** The selected space's name, as the brand store reads it from the membership. */
    spaceName?: string;
    /** The selected space's mark, as the brand store works it out from the membership (V3). */
    mark?: string;
    /** What the house sells and the trainee's asks (CX02b's plan line): asks off and none, unless said. */
    housePlans?: ReturnType<typeof vi.fn>;
    /** TB Gym's one offer from the log (CX21b1's read, mapped): none, unless said. */
    offers?: ReturnType<typeof vi.fn>;
    /** "Not interested" (CX21b1): a 204, unless said. */
    notInterested?: ReturnType<typeof vi.fn>;
    /** The open space is TB Gym's own (its membership's `isHouse`); a coach's space unless said (CX03b2). */
    house?: boolean;
    /** What `GET /api/house/coach` answers (CX14b's {Coach} lines): a card, none (a 204, the default) or a failure. */
    houseCoach?: HouseCoachCardView | null | 'fail';
    providers?: unknown[];
    /** How deferred blocks load: as in the app, unless a test drives them by hand (CX14b's bar). */
    deferBlocks?: DeferBlockBehavior;
  } = {},
) {
  const coachRead = vi.fn(() => {
    const answer = options.houseCoach ?? null;
    if (answer === 'fail') return throwError(() => new HttpErrorResponse({ status: 500 }));
    return of(
      answer === null
        ? new HttpResponse<HouseCoachCardView | null>({ status: 204, body: null })
        : new HttpResponse<HouseCoachCardView | null>({ status: 200, body: answer }),
    );
  });
  const brand = {
    logoUrl: signal(options.logoUrl ?? null),
    name: signal<string | null>(options.spaceName ?? 'Atlas Performance'),
    mark: signal(options.mark ?? 'TB'),
    logoFailed: vi.fn(),
  };
  const tenant = signal<string | null>('tenant-1');
  const house = signal(options.house ?? false);
  const api = {
    // A coach's client unless a test says otherwise; this read comes before the coach's (notes plan N9a2).
    getSelfProfile: vi.fn(() => of(finishedProfile())),
    getMyTrainingToday: vi.fn(() => of(options.day ?? day([workout()]))),
    getMyTrainingWeek: vi.fn(() =>
      of({
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-09-21',
        weekStart: '2026-09-21',
        days: [0, 1, 2, 3, 4, 5, 6].map((offset) => ({
          date: `2026-09-${21 + offset}`,
          scheduled: offset === 0 ? 1 : 0,
          completed: 0,
        })),
      }),
    ),
    getOwnCoach: vi.fn(() => of({ name: 'Hicham Haddad' })),
    getMyUpcomingTraining: vi.fn(() => of(options.upcoming ?? upcoming())),
    getWorkspace: vi.fn(() => of({ currentDate: '2026-09-21' })),
    // No meal plan: "nothing here", a 200 with null (audit AUTH-12).
    getMyNutritionDay: vi.fn(() => of(null)),
    getOwnPlans: vi.fn(() => of({ today: '2026-09-21', plans: [], coachName: null })),
    listOwnCheckInAssignments: vi.fn(() => of({ clientProfileId: 'c', total: 0, items: [] })),
    listConversations: vi.fn(() =>
      of({
        items: [],
        hasMore: false,
        nextBeforeActivityAtUtc: null,
        nextBeforeConversationId: null,
      }),
    ),
    getOwnRenewalStatus: vi.fn(() => of(running)),
    requestRenewal: vi.fn(() => of(asked)),
    ...options.api,
  };
  const offersApi = {
    offers: options.offers ?? vi.fn(() => of(null)),
    notInterested: options.notInterested ?? vi.fn(() => of(undefined)),
  };
  const ownApi = {
    // A new workout of one's own, empty, as the server starts it (TRN-033).
    start: vi.fn(() =>
      of(ownWorkout({ workoutExecutionId: 'own-new', version: 1, exercises: [] })),
    ),
    ...options.ownApi,
  };
  await TestBed.configureTestingModule({
    imports: [ClientToday],
    providers: [
      provideRouter([]),
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenant,
          selectedMembership: computed(() => ({ isHouse: house() })),
        },
      },
      { provide: WorkspaceBrandStore, useValue: brand },
      { provide: ApiClient, useValue: api },
      { provide: OwnWorkoutApi, useValue: ownApi },
      { provide: ClientAccessStore, useValue: options.access ?? fakeClientAccess() },
      { provide: CsrfService, useValue: { refresh: vi.fn().mockResolvedValue(undefined) } },
      // HouseCoachStore's one read (CX14b): the real store, over this answer.
      { provide: HttpClient, useValue: { get: coachRead } },
      {
        provide: AuthStore,
        useValue: {
          user: signal({ id: 'maya', displayName: 'Maya Rahman', email: 'maya@example.test' }),
        },
      },
      {
        provide: NotificationStore,
        useValue: { unread: signal(options.unread ?? 0), isAvailable: signal(true) },
      },
      { provide: MessagingRealtimeService, useValue: { listRefreshRequests: signal(0) } },
      {
        provide: HousePlansApi,
        useValue: { plans: options.housePlans ?? vi.fn(() => of(toHousePlans(NO_HOUSE_PLANS))) },
      },
      { provide: TodayOffersApi, useValue: offersApi },
      // The player's chunks are not loaded into these tests; the asks for them are counted (W7).
      { provide: PLAYER_PRELOAD, useValue: preload },
      ...((options.providers ?? []) as never[]),
    ],
    // A trainee's plan line is deferred (CX02b): drawn as in the app, once its chunk has loaded.
    deferBlockBehavior: options.deferBlocks ?? DeferBlockBehavior.Playthrough,
  }).compileComponents();
  const fixture = TestBed.createComponent(ClientToday);
  await settle(fixture);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    api,
    ownApi,
    offersApi,
    tenant,
    house,
    brand,
    coachRead,
    read: () => (host.textContent ?? '').replace(/\s+/g, ' '),
  };
}

const nothingAssigned = () =>
  upcoming({ todayCoverage: { activeBlock: null, nextBlockStartDate: null } });
/** A routine's best set as CX21a reads it: Deadlift 125 kg × 3 unless told. */
const deadliftBest = (overrides: Partial<WorkoutRoutineBestView> = {}): WorkoutRoutineBestView => ({
  exerciseId: 'deadlift',
  exerciseName: 'Deadlift',
  repetitions: 3,
  load: '125',
  unit: 'Kilogram',
  ...overrides,
});
/** The house's trainee (notes plan N9a2): their own profile says so, in TB Gym's own space. */
const trainee = (api: Record<string, unknown> = {}) => ({
  spaceName: HOUSE_NAME,
  house: true,
  api: { getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))), ...api },
});
/**
 * A trainee of the house whom Max coaches (notes plan N9c5b): still the house's, coached by its Coach,
 * with Max's four features and no resources.
 */
const maxTrainee = (api: Record<string, unknown> = {}) => ({
  spaceName: HOUSE_NAME,
  house: true,
  access: fakeClientAccess({ ResourceLibrary: 'NoEntitlement' }),
  api: {
    getSelfProfile: vi.fn(() =>
      of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
    ),
    getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
    ...api,
  },
});
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/**
 * The focus rings the page's styles give `element` once it has keyboard focus, in the order the styles
 * hold them, the last one drawn over the rest: jsdom matches no :focus-visible, so each such rule is
 * matched without it.
 */
function focusRings(element: Element): string[] {
  const focused = ':focus-visible';
  const matches = (selector: string) => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  };
  const rings: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (!('selectorText' in rule)) continue;
      const { selectorText, style } = rule as CSSStyleRule;
      const matched = selectorText
        .split(',')
        .map((selector) => selector.trim())
        .filter((selector) => selector.endsWith(focused))
        .some((selector) => matches(selector.slice(0, -focused.length)));
      const ring = style.getPropertyValue('outline-color') || style.getPropertyValue('outline');
      if (matched && ring) rings.push(ring);
    }
  }
  return rings;
}

describe('ClientToday', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('heads the page with the workspace date, Today, Notifications and Me', async () => {
    const { host, read } = await render({ unread: 2 });

    expect(read()).toContain('Sunday 20 September');
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Today, Maya.');
    // A greeting is a moment: the interface's face, with the name in the serif (plan §3, A14a).
    expect(host.querySelector('h1 .serif')?.textContent?.trim()).toBe('Maya.');
    // The name is isolated in its own direction and the full stop is not, so a name written right to
    // left keeps the stop at the end of the line.
    expect(host.querySelector('h1 [dir="auto"]')?.textContent).toBe('Maya');
    expect(host.querySelector('.today-coach')?.textContent).toContain('Hicham Haddad');
    expect(host.querySelectorAll('.today-week-days li')).toHaveLength(7);
    expect(read()).toContain('0 of 1 sessions done');
    expect(read()).not.toMatch(/Good (morning|afternoon|evening)/);
    const bell = host.querySelector('a[href="/notifications"]');
    expect(bell?.textContent).toContain('Notifications, 2 unread');
    expect(bell?.querySelector('.today-count')?.textContent?.trim()).toBe('2');
    const me = host.querySelector('a[href="/me"]');
    expect(me?.textContent).toContain('Me: Maya Rahman');
    expect(me?.querySelector('app-avatar')?.textContent?.trim()).toBe('MR');
    // A coach's space: the initials alone, as before (CX03b2).
    expect(me?.querySelector('.today-me-word')).toBeNull();
    expect(host.querySelector('.today-actions')?.classList).not.toContain('today-actions--house');
  });

  it('shows the coach’s logo where their initials were, and asks again when it breaks', async () => {
    const { host } = await render({ logoUrl: '/api/media/logo-1/content' });

    const coach = host.querySelector('.today-coach');
    expect(coach?.querySelector('app-avatar')).toBeNull();
    const logo = coach?.querySelector<HTMLImageElement>('.today-logo img');
    expect(logo?.getAttribute('src')).toBe('/api/media/logo-1/content');
    expect(logo?.getAttribute('alt')).toBe('');
    expect(coach?.textContent).toContain('Hicham Haddad');

    logo?.dispatchEvent(new Event('error'));
    expect(TestBed.inject(WorkspaceBrandStore).logoFailed).toHaveBeenCalledTimes(1);
  });

  it('shows the scheduled session, its name the link to the workout, with no filled action: the plate is the day’s one button', async () => {
    const { host, read } = await render();

    expect(read()).toContain('Week 4 of 8 · Today');
    expect(host.querySelector('#today-training-heading')?.textContent?.trim()).toBe(
      'Upper Body — Strength B',
    );
    expect(read()).toContain('3 exercises · 10 sets');
    expect(read()).toContain('Coach’s note: Top set first.');
    // The name is the link the button was (UI plan R7.2c), inside the heading.
    const open = host.querySelector<HTMLAnchorElement>('#today-training-heading a.today-open');
    expect(open?.textContent?.trim()).toBe('Upper Body — Strength B');
    expect(open?.getAttribute('href')).toBe('/training/today?sessionId=session-b');
    expect(read()).not.toContain('Open workout');
    expect(read()).toContain('Nothing is recorded until you start the workout.');
    expect(
      host.querySelectorAll('.today-card a.today-action, .today-card .tb-button'),
    ).toHaveLength(0);
    expect(host.querySelectorAll('.today-card a.today-open')).toHaveLength(1);
    expect(host.querySelector('.today-card')?.hasAttribute('data-day-card')).toBe(true);
  });

  it('says 1 exercise and 1 set, never "1 exercises"', async () => {
    const single = workout({
      coachNotes: null,
      exercises: [{ sets: [{ isCompleted: false }] }] as never,
    });
    const { host, read } = await render({ day: day([single]) });

    expect(read()).toContain('1 exercise · 1 set');
    expect(host.querySelector('.note')).toBeNull();
  });

  it('continues an earlier workout first and links the one scheduled today', async () => {
    const earlier = workout({
      sessionId: 'session-a',
      name: 'Lower A',
      status: 'InProgress',
      workoutExecutionId: 'x',
    });
    const { host, read } = await render({
      upcoming: upcoming({
        unfinishedWorkouts: [{ date: '2026-09-19', workout: earlier, hasMoreNotes: false }],
      }),
    });

    expect(read()).toContain('Started Sat 19 Sep');
    const carry = host.querySelector<HTMLAnchorElement>('a.today-open');
    expect(carry?.textContent?.trim()).toBe('Lower A');
    expect(carry?.getAttribute('href')).toBe('/training/today?sessionId=session-a');
    expect(read()).not.toContain('Continue workout');
    const also = host.querySelector('a[href="/training/today?sessionId=session-b"].text-link');
    expect(also?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Also scheduled today: Upper Body — Strength B',
    );
  });

  it('says a missed session started late was planned for its day and started today', async () => {
    const late = workout({
      sessionId: 'session-a',
      name: 'Lower A',
      status: 'InProgress',
      workoutExecutionId: 'x',
      // 09:00 in Beirut on the workspace's today, Sun 20 Sep.
      startedAtUtc: '2026-09-20T06:00:00.000Z',
    });
    const { read } = await render({
      day: day([]),
      upcoming: upcoming({
        timeZoneId: 'Asia/Beirut',
        unfinishedWorkouts: [{ date: '2026-09-17', workout: late, hasMoreNotes: false }],
      }),
    });

    expect(read()).toContain('Planned for Thu 17 Sep · started today');
    expect(read()).not.toContain('Started Thu 17 Sep');
  });

  it('says Scheduled today when no program week covers today', async () => {
    const { read } = await render({ upcoming: upcoming({ todayCoverage: null }) });
    expect(read()).toContain('Scheduled today');
    expect(read()).not.toContain('Week 4 of 8');
  });

  it('counts the logged sets of a session in progress today', async () => {
    const started = workout({
      status: 'InProgress',
      workoutExecutionId: 'execution-1',
      exercises: [{ sets: [{ isCompleted: true }, { isCompleted: false }] }] as never,
    });
    const { host, read } = await render({ day: day([started]) });

    expect(read()).toContain('In progress · 1 of 2 sets logged');
    expect(host.querySelector('a.today-open')?.getAttribute('href')).toBe(
      '/training/today?sessionId=session-b',
    );
    expect(host.querySelectorAll('.today-card .tb-button')).toHaveLength(0);
  });

  it('offers the completed workout outlined, with no filled action', async () => {
    const { host, read } = await render({
      day: day([workout({ status: 'Completed', workoutExecutionId: 'execution-1' })]),
    });

    expect(read()).toContain('Week 4 of 8 · Completed today');
    const view = host.querySelector('a.today-action');
    expect(view?.textContent?.trim()).toBe('View workout');
    expect(view?.classList).toContain('tb-button--outlined');
  });

  it('links the other sessions of a busy day', async () => {
    const { read } = await render({
      day: day([
        workout({ sessionId: 'a' }),
        workout({ sessionId: 'b' }),
        workout({ sessionId: 'c' }),
      ]),
    });

    expect(read()).toContain('2 more sessions today');
  });

  it('calls a shared week with no session a rest day and names the next one', async () => {
    const { host, read } = await render({
      day: day(),
      upcoming: upcoming({ nextSession: { sessionId: 'n', date: '2026-09-22', name: 'Lower B' } }),
    });

    expect(read()).toContain('Rest day');
    expect(read()).toContain('Nothing left to do today.');
    expect(read()).toContain('Next: Tue 22 Sep · Lower B');
    expect(host.querySelector('a.today-action')).toBeNull();
  });

  it('never blames the coach for a week that is not shared yet', async () => {
    const coverage = upcoming().todayCoverage!;
    const { host, read } = await render({
      day: day(),
      upcoming: upcoming({
        todayCoverage: {
          ...coverage,
          activeBlock: { ...coverage.activeBlock!, isCurrentWeekPublished: false },
        },
      }),
    });

    expect(read()).toContain('This week’s plan is on its way.');
    expect(read()).toContain('Check back soon.');
    expect(read()).not.toContain('Rest day');
    expect(read()).not.toMatch(/coach (hasn’t|has not|didn’t)/i);
    expect(host.querySelector('a.today-action')).toBeNull();
  });

  it('gives the next program’s start between programs', async () => {
    const { read } = await render({
      day: day(),
      upcoming: upcoming({
        todayCoverage: { activeBlock: null, nextBlockStartDate: '2026-10-05' },
      }),
    });

    expect(read()).toContain('Your next program starts Mon 5 Oct');
    expect(read()).not.toContain('Rest day');
  });

  it('says nothing is assigned, offering a message only while messaging is open', async () => {
    const none = upcoming({ todayCoverage: { activeBlock: null, nextBlockStartDate: null } });
    const open = await render({ day: day(), upcoming: none });
    expect(open.read()).toContain('Nothing assigned yet');
    expect(open.host.querySelector('a[href="/messages"].text-link')).not.toBeNull();
    TestBed.resetTestingModule();

    const closed = await render({
      day: day(),
      upcoming: none,
      access: fakeClientAccess({ Messaging: 'Paused' }),
    });
    expect(closed.host.querySelector('a[href="/messages"].text-link')).toBeNull();
  });

  it('explains closed training access without a filled action', async () => {
    const { host, read } = await render({ day: day([], false, 'Paused') });

    expect(read()).toContain('Training is not available');
    expect(read()).toContain('Your coaching plan is paused.');
    expect(host.querySelector('a.today-action')).toBeNull();
  });

  describe('closed Training, in the words of who reads Today (trainee fix plan T3b)', () => {
    const closedCard = (host: HTMLElement) => host.querySelector('.today-card')!;
    const contact = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.today-card a.text-link')).find(
        (link) => textOf(link) === 'Contact your coach',
      ) ?? null;

    it('keeps a coach’s client’s words and their Contact your coach', async () => {
      const { host } = await render({ day: day([], false, 'Paused') });

      expect(textOf(closedCard(host).querySelector('p'))).toBe('Your coaching plan is paused.');
      expect(contact(host)?.getAttribute('href')).toBe('/messages');
    });

    it('tells a trainee in TB Gym’s words, with no coach to contact', async () => {
      const { host } = await render({ ...trainee(), day: day([], false, 'RelationshipBlocked') });

      expect(textOf(closedCard(host).querySelector('h2'))).toBe('Training is not available');
      expect(textOf(closedCard(host).querySelector('p'))).toBe('TB Gym has paused your access.');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(contact(host)).toBeNull();
      expect(textOf(closedCard(host))).not.toMatch(/coach/i);
    });

    it('tells a trainee Max coaches in TB Gym’s words, and offers their coach while they have one', async () => {
      const coached = await render({ ...maxTrainee(), day: day([], false, 'Paused') });
      expect(textOf(closedCard(coached.host).querySelector('p'))).toBe('Your plan is paused.');
      expect(contact(coached.host)).not.toBeNull();
      TestBed.resetTestingModule();

      const waiting = await render({
        ...maxTrainee({
          getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
        }),
        day: day([], false, 'Paused'),
      });
      expect(textOf(closedCard(waiting.host).querySelector('p'))).toBe('Your plan is paused.');
      expect(contact(waiting.host)).toBeNull();
    });

    it('says what is true for anyone when the profile cannot be read, naming no coach', async () => {
      const { host } = await render({
        day: day([], false, 'RelationshipBlocked'),
        api: {
          getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
        },
      });

      expect(textOf(closedCard(host).querySelector('p'))).toBe('Your access is paused.');
      expect(contact(host)).toBeNull();
      expect(textOf(closedCard(host))).not.toMatch(/coach/i);
      expect(textOf(closedCard(host))).not.toContain('TB Gym');
    });

    it('holds the closed card until the profile answers, so a coach’s words never show first', async () => {
      const self = new Subject<ClientSelfProfile>();
      const { fixture, host, read } = await render({
        ...trainee({ getSelfProfile: vi.fn(() => self) }),
        day: day([], false, 'RelationshipBlocked'),
      });

      expect(read()).toContain('Loading your workout…');
      expect(read()).not.toContain('Training is not available');
      expect(read()).not.toContain('Your coach has paused your access.');

      self.next(finishedProfile({ selfDirected: true }));
      self.complete();
      await settle(fixture);

      expect(textOf(closedCard(host).querySelector('p'))).toBe('TB Gym has paused your access.');
    });

    it('says a closed row’s reason below in the same words', async () => {
      const { host } = await render({
        ...trainee(),
        access: fakeClientAccess({ Nutrition: 'RelationshipBlocked' }),
      });

      expect(textOf(host.querySelector('app-today-also a[href="/nutrition/today"]'))).toBe(
        'Nutrition, TB Gym has paused your access',
      );
    });
  });

  it('leaves training out for a client whose plan has no training but has nutrition', async () => {
    const { host, read } = await render({
      day: day([], false, 'NoEntitlement'),
      access: fakeClientAccess({ Training: 'NoEntitlement' }),
    });

    expect(host.querySelector('.today-card')).toBeNull();
    expect(read()).not.toContain('Nothing assigned yet');
  });

  it('tells a client on sessions alone nothing is missing from their plan (critique B10c)', async () => {
    const { host, read } = await render({
      day: day([], false, 'NoEntitlement'),
      access: fakeClientAccess({
        Training: 'NoEntitlement',
        Nutrition: 'NoEntitlement',
        CheckIns: 'NoEntitlement',
        Messaging: 'NoEntitlement',
        Sessions: 'Granted',
      }),
    });

    expect(host.querySelector('.today-card')).toBeNull();
    expect(read()).not.toContain('Nothing assigned yet');
  });

  it('never renders a rest day while loading and ignores a late reply from another workspace', async () => {
    const delayed = new Subject<ClientTrainingDayResult>();
    const { fixture, host, tenant, read } = await render({
      day: day(),
      api: { getMyTrainingToday: vi.fn().mockReturnValueOnce(delayed).mockReturnValue(of(day())) },
    });
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Loading your workout');
    expect(read()).not.toContain('Rest day');

    tenant.set('tenant-2');
    await settle(fixture);
    delayed.next(day([], false, 'Expired'));
    delayed.complete();
    await settle(fixture);

    expect(read()).toContain('Rest day');
    expect(read()).not.toContain('not available');
  });

  it('reports a failed training read, takes the date from the workspace and retries', async () => {
    const { fixture, host, api, read } = await render({
      api: {
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(throwError(() => new Error()))
          .mockReturnValue(of(day([workout()]))),
      },
    });

    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load today');
    expect(read()).toContain('Monday 21 September');
    // The other sections are unaffected by the training failure.
    expect(read()).toContain('Also today');

    press(host, 'Try again');
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(read()).toContain('Week 4 of 8 · Today');
    expect(read()).toContain('Sunday 20 September');
  });

  it('shows no date at all rather than guessing one from the browser clock', async () => {
    const { host } = await render({
      api: {
        getMyTrainingToday: vi.fn(() => throwError(() => new Error())),
        getWorkspace: vi.fn(() => throwError(() => new Error())),
      },
    });

    // The date's line stays, empty, so the heading never moves (audit UIQ-5).
    expect(host.querySelector('.today-date')?.textContent?.trim()).toBe('');
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Today, Maya.');
  });

  it('keeps using the workspace date that came with the training read', async () => {
    const { api, read } = await render();
    expect(read()).toContain('Sunday 20 September');
    expect(api.getWorkspace).not.toHaveBeenCalled();
    expect(TODAY).toBe('2026-09-20');
  });
  describe('drawn without parts pushing each other (audit UIQ-5)', () => {
    const WEEK = {
      isAllowed: true,
      accessReason: 'Granted',
      localDate: '2026-09-21',
      weekStart: '2026-09-21',
      days: [0, 1, 2, 3, 4, 5, 6].map((offset) => ({
        date: `2026-09-${21 + offset}`,
        scheduled: offset === 0 ? 1 : 0,
        completed: 0,
      })),
    };

    it('keeps the coach’s place while their name is read, so the heading beside it does not rewrap', async () => {
      const coach = new Subject<{ name: string }>();
      const { fixture, host } = await render({ api: { getOwnCoach: vi.fn(() => coach) } });

      expect(host.querySelector('.today-coach--waiting')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.today-coach:not(.today-coach--waiting)')).toBeNull();

      coach.next({ name: 'Hicham Haddad' });
      coach.complete();
      await settle(fixture);

      expect(host.querySelector('.today-coach--waiting')).toBeNull();
      expect(host.querySelector('.today-coach')?.textContent).toContain('Hicham Haddad');
    });

    it('draws the week and the day’s card together, once both have answered', async () => {
      const week = new Subject<typeof WEEK>();
      const { fixture, host } = await render({ api: { getMyTrainingWeek: vi.fn(() => week) } });

      const waiting = host.querySelector('.today-waiting');
      expect(waiting?.getAttribute('role')).toBe('status');
      expect(waiting?.textContent).toContain('Loading your workout…');
      expect(host.querySelector('section.today-week')).toBeNull();
      expect(host.querySelector('#today-training-heading')).toBeNull();

      week.next(WEEK);
      week.complete();
      await settle(fixture);

      expect(host.querySelector('.today-waiting')).toBeNull();
      expect(host.querySelector('section.today-week')).not.toBeNull();
      expect(host.querySelector('#today-training-heading')).not.toBeNull();
    });

    it('holds Also today and the coach’s message until they have answered too', async () => {
      const latest = new Subject<unknown>();
      const { fixture, host } = await render({ api: { listConversations: vi.fn(() => latest) } });

      expect(host.querySelector('#today-training-heading')).not.toBeNull();
      expect(host.querySelector('.today-below')?.classList).toContain('today-below--waiting');

      latest.next({
        items: [],
        hasMore: false,
        nextBeforeActivityAtUtc: null,
        nextBeforeConversationId: null,
      });
      latest.complete();
      await settle(fixture);

      expect(host.querySelector('.today-below')?.classList).not.toContain('today-below--waiting');
    });

    it('keeps the page drawn while Try again reads the day again', async () => {
      const today = vi
        .fn()
        .mockReturnValueOnce(throwError(() => new Error()))
        .mockReturnValueOnce(new Subject());
      const { fixture, host } = await render({ api: { getMyTrainingToday: today } });
      expect(host.querySelector('section.today-week')).not.toBeNull();

      press(host, 'Try again');
      await settle(fixture);

      // Only the card says it is loading; the week stays where it was.
      expect(host.querySelector('.today-waiting')).toBeNull();
      expect(host.querySelector('section.today-week')).not.toBeNull();
      expect(host.querySelector('.today-card .today-skeleton')).not.toBeNull();
    });
  });

  describe('waiting for a coach (N9d1b)', () => {
    /** The server's word for a coached client with no coach for now: the coach's read answers 404. */
    const waiting = (status = 404) => ({
      getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status }))),
    });

    it('says the client waits for a coach where the coach’s chip goes, and offers no chat', async () => {
      const { host, read } = await render({
        day: day(),
        upcoming: nothingAssigned(),
        api: waiting(),
      });

      const chip = host.querySelector('.today-coach')!;
      expect(chip.matches('div.today-coach.today-coach--none[data-waiting-coach]')).toBe(true);
      expect(host.querySelectorAll('.today-coach')).toHaveLength(1);
      expect(textOf(chip)).toBe('Waiting for a coach');
      // Not a link and no face: there is nobody to write to yet.
      expect(chip.closest('a')).toBeNull();
      expect(chip.querySelector('a, app-avatar, img')).toBeNull();
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Nothing assigned yet');
      expect(read()).toContain(
        'Your coaching space will give you a new coach, who will put your program here.',
      );
      expect(read()).not.toContain('Your coach will put your program here.');
      expect(host.querySelector('a[href="/messages"].text-link')).toBeNull();
      expect(read()).not.toContain('Message your coach');
    });

    it('hides Message and Contact your coach on every card while waiting', async () => {
      const between = await render({
        day: day(),
        upcoming: upcoming({
          todayCoverage: { activeBlock: null, nextBlockStartDate: '2026-10-05' },
        }),
        api: waiting(),
      });
      expect(between.read()).toContain('Your next program starts Mon 5 Oct');
      expect(between.host.querySelector('a[href="/messages"].text-link')).toBeNull();
      TestBed.resetTestingModule();

      const closed = await render({ day: day([], false, 'Paused'), api: waiting() });
      expect(closed.read()).toContain('Training is not available');
      expect(closed.read()).not.toContain('Contact your coach');
      expect(closed.host.querySelector('[data-waiting-coach]')).not.toBeNull();
    });

    it('keeps today’s behaviour on a refusal or a failure: no chip, the coach’s words', async () => {
      const refused = await render({ day: day(), upcoming: nothingAssigned(), api: waiting(403) });
      expect(refused.host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(refused.host.querySelector('.today-coach')).toBeNull();
      expect(refused.read()).toContain('Your coach will put your program here.');
      TestBed.resetTestingModule();

      const failed = await render({
        day: day(),
        upcoming: nothingAssigned(),
        api: { getOwnCoach: vi.fn(() => throwError(() => new Error('offline'))) },
      });
      expect(failed.host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(failed.read()).toContain('Your coach will put your program here.');
    });

    it('never says a trainee waits for a coach, nor a client whose profile could not be read', async () => {
      const house = await render({
        ...trainee(waiting()),
        day: day(),
        upcoming: nothingAssigned(),
      });
      expect(house.api.getOwnCoach).not.toHaveBeenCalled();
      expect(house.host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(house.host.querySelector('.today-coach')).toBeNull();
      expect(house.host.querySelector('button[data-start-own]')).not.toBeNull();
      TestBed.resetTestingModule();

      const unknown = await render({
        day: day(),
        upcoming: nothingAssigned(),
        api: { ...waiting(), getSelfProfile: vi.fn(() => throwError(() => new Error('offline'))) },
      });
      expect(unknown.host.querySelector('[data-waiting-coach]')).toBeNull();
    });

    it('names the new coach once one is given, after a workspace switch reads again', async () => {
      let coach: 'none' | 'Lea Khoury' = 'none';
      const { fixture, host, tenant } = await render({
        day: day(),
        upcoming: nothingAssigned(),
        api: {
          getOwnCoach: vi.fn(() =>
            coach === 'none'
              ? throwError(() => new HttpErrorResponse({ status: 404 }))
              : of({ name: coach }),
          ),
        },
      });
      expect(host.querySelector('[data-waiting-coach]')).not.toBeNull();

      coach = 'Lea Khoury';
      tenant.set('tenant-2');
      fixture.detectChanges();
      // The old state goes at once; only the coach's place is kept while they are read.
      expect(host.querySelector('[data-waiting-coach]')).toBeNull();
      await settle(fixture);
      expect(host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(textOf(host.querySelector('.today-coach'))).toContain('Lea Khoury');
      expect(host.querySelector('a[href="/messages"].text-link')).not.toBeNull();
    });
  });

  describe('in a plan’s last days (critique B14)', () => {
    const endsSoon: RenewalStatus = {
      ...running,
      endsOn: '2026-09-24',
      planId: 'plan-1',
      coachName: 'Hicham Haddad',
      canAsk: true,
    };

    it('keeps the workout and offers to ask under it', async () => {
      const { host, read } = await render({
        api: { getOwnRenewalStatus: vi.fn(() => of(endsSoon)) },
      });

      expect(
        host.querySelector('#today-renewal-heading')?.textContent?.replace(/\s+/g, ' ').trim(),
      ).toBe('Your coaching plan with Hicham ends on Thu 24 Sep.');
      const hero = host.querySelector('.today-card--hero');
      expect(hero).not.toBeNull();
      const card = host.querySelector('app-today-renewal');
      expect(hero!.compareDocumentPosition(card!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(read()).toContain('Ask to renew');
    });

    it('leaves the coach out when they have no name', async () => {
      const { host } = await render({
        api: { getOwnRenewalStatus: vi.fn(() => of({ ...endsSoon, coachName: null })) },
      });

      expect(
        host.querySelector('#today-renewal-heading')?.textContent?.replace(/\s+/g, ' ').trim(),
      ).toBe('Your coaching plan ends on Thu 24 Sep.');
    });

    it('asks once, says so, and the workout stays', async () => {
      const sent: RenewalStatus = {
        ...endsSoon,
        canAsk: false,
        lastRequest: asked.lastRequest,
      };
      const { fixture, host, api } = await render({
        api: {
          getOwnRenewalStatus: vi.fn(() => of(endsSoon)),
          requestRenewal: vi.fn(() => of(sent)),
        },
      });

      host.querySelector<HTMLButtonElement>('app-today-renewal button')!.click();
      await settle(fixture);

      expect(api.requestRenewal).toHaveBeenCalledTimes(1);
      expect(
        host
          .querySelector('app-today-renewal [role="status"]')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim(),
      ).toBe('Renewal request sent on Mon 5 Oct. You can ask again from Mon 12 Oct.');
      expect(host.querySelector('app-today-renewal button')).toBeNull();
      expect(host.querySelector('.today-card--hero')).not.toBeNull();
    });

    it('holds what sits under the workout until the answer is in', async () => {
      const pending = new Subject<RenewalStatus>();
      const { fixture, host } = await render({
        api: { getOwnRenewalStatus: vi.fn(() => pending) },
      });

      expect(host.querySelector('.today-below')?.classList).toContain('today-below--waiting');
      expect(host.querySelector('.today-card--hero')).not.toBeNull();

      pending.next(endsSoon);
      pending.complete();
      await settle(fixture);

      expect(host.querySelector('.today-below')?.classList).not.toContain('today-below--waiting');
      expect(host.querySelector('app-today-renewal')).not.toBeNull();
    });

    it('shows no card for a plan that is not ending', async () => {
      const { host } = await render();

      expect(host.querySelector('app-today-renewal')).toBeNull();
    });
  });

  describe('when the whole plan has run out', () => {
    const expired = () => day([], false, 'Expired');
    const statusText = (host: HTMLElement) =>
      host
        .querySelector('app-today-renewal [role="status"]')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();

    it('names the coach and the last day, and offers to ask for a renewal', async () => {
      const { host, read } = await render({
        day: expired(),
        api: { getOwnRenewalStatus: vi.fn(() => of(ended)) },
      });

      expect(
        host.querySelector('#today-renewal-heading')?.textContent?.replace(/\s+/g, ' ').trim(),
      ).toBe('Your coaching plan with Hicham Haddad ended on Sun 4 Oct.');
      expect(read()).not.toContain('Training is not available');
      expect(read()).not.toMatch(/\b(he|she|his|her|him)\b/i);
      const ask = host.querySelector<HTMLButtonElement>('app-today-renewal button');
      expect(ask?.textContent?.trim()).toBe('Ask to renew');
      expect(ask?.classList).toContain('tb-button--filled');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('offers it beside a pack that runs on, and Messaging stays closed (SES-010)', async () => {
      const { host } = await render({
        day: expired(),
        access: fakeClientAccess({
          Training: 'Expired',
          Nutrition: 'Expired',
          CheckIns: 'Expired',
          Messaging: 'Expired',
          Sessions: 'Granted',
        }),
        api: { getOwnRenewalStatus: vi.fn(() => of(ended)) },
      });

      expect(host.querySelector('app-today-renewal button')?.textContent?.trim()).toBe(
        'Ask to renew',
      );
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('asks once and then says when it was sent and when the client can ask again', async () => {
      const { fixture, host, api, read } = await render({
        day: expired(),
        api: { getOwnRenewalStatus: vi.fn(() => of(ended)) },
      });

      press(host, 'Ask to renew');
      await settle(fixture);

      expect(api.requestRenewal).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(CsrfService).refresh).toHaveBeenCalled();
      expect(statusText(host)).toBe(
        'Renewal request sent on Mon 5 Oct. You can ask again from Mon 12 Oct.',
      );
      expect(host.querySelector('app-today-renewal button')).toBeNull();
      expect(read()).toContain('Your coaching plan with Hicham Haddad ended on Sun 4 Oct.');
    });

    it('shows a request already sent in this window, with no button', async () => {
      const { host } = await render({
        day: expired(),
        api: { getOwnRenewalStatus: vi.fn(() => of(asked)) },
      });

      expect(host.querySelector('app-today-renewal button')).toBeNull();
      expect(statusText(host)).toContain('You can ask again from Mon 12 Oct.');
    });

    it('shows the plan as it is when it turned out not to have ended', async () => {
      const getOwnRenewalStatus = vi
        .fn()
        .mockReturnValueOnce(of(ended))
        .mockReturnValue(of(running));
      const { fixture, host, read } = await render({
        day: expired(),
        api: {
          getOwnRenewalStatus,
          requestRenewal: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409 }))),
        },
      });

      press(host, 'Ask to renew');
      await settle(fixture);

      expect(getOwnRenewalStatus).toHaveBeenCalledTimes(2);
      expect(host.querySelector('app-today-renewal')).toBeNull();
      expect(read()).toContain('Training is not available');
    });

    it('reports a failed request and keeps the button', async () => {
      const { fixture, host } = await render({
        day: expired(),
        api: {
          getOwnRenewalStatus: vi.fn(() => of(ended)),
          requestRenewal: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
        },
      });

      press(host, 'Ask to renew');
      await settle(fixture);

      expect(host.querySelector('app-today-renewal [role="alert"]')?.textContent).toContain(
        'Couldn’t send your request. Try again.',
      );
      expect(host.querySelector('app-today-renewal button')).not.toBeNull();
    });

    it('never flashes the closed-access card while the renewal answer is on its way', async () => {
      const pending = new Subject<RenewalStatus>();
      const { fixture, host, read } = await render({
        day: expired(),
        api: { getOwnRenewalStatus: vi.fn(() => pending) },
      });
      expect(host.querySelector('[role="status"]')?.textContent).toContain('Loading your workout');
      expect(read()).not.toContain('Training is not available');

      pending.next(ended);
      pending.complete();
      await settle(fixture);
      expect(host.querySelector('app-today-renewal')).not.toBeNull();
    });

    it('keeps the plain closed card when the renewal answer cannot be read', async () => {
      const { read } = await render({
        day: expired(),
        api: { getOwnRenewalStatus: vi.fn(() => throwError(() => new Error())) },
      });

      expect(read()).toContain('Training is not available');
      expect(read()).toContain('Your coaching plan has ended');
    });
  });

  describe('a trainee of TB Gym’s own space, who coaches themselves (notes plan N9a2)', () => {
    it('heads the page with the bell and Me alone: no chip, no mark and no coach asked for (CX03b2)', async () => {
      const { host, api, read } = await render(trainee());

      const actions = host.querySelector('.today-actions')!;
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('.today-header [data-self-directed]')).toBeNull();
      // The bell, then Me: the person's initials are the header's only face.
      expect(
        Array.from(actions.children, (child) => child.getAttribute('href') ?? child.tagName),
      ).toEqual(['/notifications', '/me']);
      expect(actions.querySelectorAll('app-avatar')).toHaveLength(1);
      expect(actions.querySelector('a.today-me app-avatar')?.textContent?.trim()).toBe('MR');
      expect(textOf(host.querySelector('.today-header'))).not.toContain('Self-directed');
      expect(textOf(host.querySelector('.today-header'))).not.toContain(HOUSE_NAME);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).not.toHaveBeenCalled();
      expect(read()).not.toContain('Coached by');
      expect(read()).not.toContain('Hicham Haddad');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('draws neither the space’s mark nor its logo in the header (CX03b2)', async () => {
      const { host } = await render({
        ...trainee(),
        mark: 'XY',
        logoUrl: '/api/media/logo-house/content',
      });

      const header = host.querySelector('.today-header')!;
      expect(header.querySelector('.today-logo, img')).toBeNull();
      expect(textOf(header)).not.toContain('XY');
    });

    it('writes Me under the initials in TB Gym’s own space, the link’s name still starting with it (CX03b2)', async () => {
      const { host } = await render(trainee());

      const me = host.querySelector<HTMLAnchorElement>('a.today-me')!;
      expect(me.getAttribute('href')).toBe('/me');
      const word = me.querySelector('.today-me-word')!;
      expect(textOf(word)).toBe('Me');
      // Hidden from a screen reader, which hears the link's name once: "Me: Maya Rahman".
      expect(word.getAttribute('aria-hidden')).toBe('true');
      expect(textOf(me.querySelector('.tb-visually-hidden'))).toBe('Me: Maya Rahman');
      // Under the initials: after them in the link, which stands as a column.
      const avatar = me.querySelector('app-avatar')!;
      expect(avatar.compareDocumentPosition(word) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The bell lines up with the initials, not with the initials and the word.
      expect(host.querySelector('.today-actions')?.classList).toContain('today-actions--house');
    });

    it('writes Me under the initials before the profile answers, since the place is known first', async () => {
      const { host } = await render(trainee({ getSelfProfile: vi.fn(() => new Subject()) }));

      expect(textOf(host.querySelector('a.today-me .today-me-word'))).toBe('Me');
    });

    it('writes Me for a client TB Gym’s own space invited too, beside their coach: the word follows the place', async () => {
      const { host } = await render({ house: true });

      expect(host.querySelector('.today-coach')?.textContent).toContain('Hicham Haddad');
      expect(textOf(host.querySelector('a.today-me .today-me-word'))).toBe('Me');
    });

    it('says No workouts yet while Training is not in their plan, with nothing to start and no line about a coach', async () => {
      const { host, read } = await render({
        ...trainee(),
        day: day([], false, 'NoEntitlement'),
        upcoming: nothingAssigned(),
        // A trainee's plan is Training alone: with it out of the plan, nothing else is in it either.
        access: fakeClientAccess({
          Training: 'NoEntitlement',
          Nutrition: 'NoEntitlement',
          CheckIns: 'NoEntitlement',
          Messaging: 'NoEntitlement',
        }),
      });

      expect(textOf(host.querySelector('#today-training-heading'))).toBe('No workouts yet');
      expect(textOf(host.querySelector('.today-card [data-self-directed]'))).toBe(
        'Your workouts will start here.',
      );
      // Nothing to start while the server would refuse it (notes plan N9b3).
      expect(host.querySelector('[data-start-own]')).toBeNull();
      expect(host.querySelector('.today-card')?.classList).not.toContain('today-card--hero');
      expect(read()).not.toContain('Nothing assigned yet');
      expect(read()).not.toContain('Your coach will put your program here.');
      expect(read()).not.toContain('Message your coach');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('holds a nothing-assigned card until the profile answers, so the coach’s line never shows first', async () => {
      const self = new Subject<ClientSelfProfile>();
      const { fixture, host, read } = await render({
        ...trainee({ getSelfProfile: vi.fn(() => self) }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(host.querySelector('.today-waiting')?.textContent).toContain('Loading your workout…');
      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(read()).not.toContain('Nothing assigned yet');
      expect(read()).not.toContain('Your coach will put your program here.');
      // No coach's place is kept in TB Gym's own space, where a trainee has no chip (CX03b2).
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      expect(host.querySelector('[data-start-own]')).toBeNull();

      self.next(finishedProfile({ selfDirected: true }));
      self.complete();
      await settle(fixture);

      // Training is open to them: the card offers a workout of their own (notes plan N9b3).
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Your workout');
      expect(host.querySelector('.today-card button[data-start-own]')).not.toBeNull();
      expect(host.querySelector('.today-coach')).toBeNull();
    });

    it('draws a scheduled workout once its patience runs out, never waiting on the profile for long', async () => {
      // The core waits for the profile, which decides whether the first run stands above the day's card
      // (T4b), but no longer than the patience: then the day's card draws without it.
      const { fixture, host } = await render(
        trainee({ getSelfProfile: vi.fn(() => new Subject()) }),
      );
      expect(host.querySelector('#today-training-heading')).toBeNull();

      await new Promise((resolve) => setTimeout(resolve, DRAWN_TOGETHER_PATIENCE_MS + 100));
      await settle(fixture);
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Upper Body — Strength B');
      // Still read, with no coach's place kept for it in TB Gym's own space (CX03b2).
      expect(host.querySelector('.today-coach')).toBeNull();
    });

    it('draws no chip and never asks for a coach when the profile cannot be read', async () => {
      const { host, api } = await render(
        trainee({
          getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
        }),
      );

      expect(host.querySelector('.today-coach')).toBeNull();
      expect(api.getOwnCoach).not.toHaveBeenCalled();
      // The rest of Today stands.
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Upper Body — Strength B');
    });

    it('says it couldn’t load today on a day with nothing assigned when the profile cannot be read, and Try again reads it again (T3)', async () => {
      let profileFails = true;
      const { fixture, host, api, tenant, house, brand, read } = await render({
        ...trainee({
          getSelfProfile: vi.fn(() =>
            profileFails
              ? throwError(() => new HttpErrorResponse({ status: 503 }))
              : of(finishedProfile()),
          ),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      // It may be a trainee: nothing is guessed, neither a coach's line nor their own workouts.
      expect(textOf(host.querySelector('.today-card [role="alert"]'))).toBe(
        'Couldn’t load today. Try again to check your workout.',
      );
      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(host.querySelector('.today-card')?.getAttribute('aria-labelledby')).toBeNull();
      expect(read()).not.toContain('No workouts yet');
      expect(read()).not.toContain('Nothing assigned yet');
      expect(read()).not.toContain('Your coach will put your program here.');
      expect(read()).not.toContain('Your workouts will start here.');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(read()).not.toContain('Message your coach');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      // Nor a workout of their own: only a trainee the profile names is offered one (notes plan N9b3).
      expect(host.querySelector('[data-start-own]')).toBeNull();
      expect(api.getOwnCoach).not.toHaveBeenCalled();

      // A coach's space whose profile reads: its client's card is the coach's again.
      profileFails = false;
      brand.name.set('Atlas Performance');
      house.set(false);
      tenant.set('tenant-2');
      await settle(fixture);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Nothing assigned yet');
      expect(read()).toContain('Your coach will put your program here.');
      expect(textOf(host.querySelector('a[href="/messages"].text-link'))).toBe(
        'Message your coach',
      );
      expect(host.querySelector('.today-coach')?.textContent).toContain('Hicham Haddad');
    });

    it('reads the profile again on each visit, so a Max plan that ended meanwhile never reads as waiting (T3)', async () => {
      const { fixture, api } = await render({
        ...maxTrainee(),
        day: day(),
        upcoming: nothingAssigned(),
      });
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);

      // Max ended while the app stayed open: the server now answers the coach read with 404.
      api.getSelfProfile.mockReturnValue(of(finishedProfile({ selfDirected: true })));
      api.getOwnCoach.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      fixture.destroy();
      const again = TestBed.createComponent(ClientToday);
      await settle(again);
      const host = again.nativeElement as HTMLElement;

      expect(api.getSelfProfile).toHaveBeenCalledTimes(2);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
    });

    it('reads the profile again on Try again after it failed, and offers what it says (T3)', async () => {
      let profileFails = true;
      const { fixture, host, api } = await render({
        ...trainee({
          getSelfProfile: vi.fn(() =>
            profileFails
              ? throwError(() => new HttpErrorResponse({ status: 503 }))
              : of(finishedProfile({ selfDirected: true })),
          ),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });
      expect(host.querySelector('[data-start-own]')).toBeNull();

      profileFails = false;
      press(host, 'Try again');
      await settle(fixture);

      expect(api.getSelfProfile).toHaveBeenCalledTimes(2);
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.today-card [role="alert"]')).toBeNull();
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
      expect(host.querySelector('.today-coach')).toBeNull();
    });

    it('leaves a coach’s client as before: their profile is read first, then their coach', async () => {
      const { host, api, read } = await render({ day: day(), upcoming: nothingAssigned() });

      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(api.getSelfProfile.mock.invocationCallOrder[0]).toBeLessThan(
        api.getOwnCoach.mock.invocationCallOrder[0],
      );
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      const chip = host.querySelector('.today-coach')!;
      expect(textOf(chip.querySelector('.tb-visually-hidden'))).toBe('Coached by');
      expect(chip.textContent).toContain('Hicham Haddad');
      expect(chip.querySelector('app-avatar')?.textContent?.trim()).toBe('HH');
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Nothing assigned yet');
      expect(read()).toContain('Your coach will put your program here.');
      expect(textOf(host.querySelector('a[href="/messages"].text-link'))).toBe(
        'Message your coach',
      );
    });

    it('reads each space again as the workspace changes: the house, a coach’s space, then the house', async () => {
      let inHouse = true;
      const { fixture, host, api, tenant, house, brand } = await render(
        trainee({ getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: inHouse }))) }),
      );
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(textOf(host.querySelector('a.today-me .today-me-word'))).toBe('Me');

      // To a coach's space: Me's word goes at once, the coach's place is kept, and the coach is read there.
      inHouse = false;
      brand.name.set('Atlas Performance');
      house.set(false);
      tenant.set('tenant-2');
      fixture.detectChanges();
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      expect(host.querySelector('.today-me-word')).toBeNull();
      expect(host.querySelector('.today-coach--waiting')).not.toBeNull();
      await settle(fixture);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.today-coach')?.textContent).toContain('Hicham Haddad');
      expect(host.querySelector('[data-self-directed]')).toBeNull();

      // Back to the house: no coach is asked for there, and the coach's name is gone.
      inHouse = true;
      brand.name.set(HOUSE_NAME);
      house.set(true);
      tenant.set('tenant-1');
      fixture.detectChanges();
      expect(host.querySelector('.today-coach')?.textContent ?? '').not.toContain('Hicham Haddad');
      await settle(fixture);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(3);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(textOf(host.querySelector('a.today-me .today-me-word'))).toBe('Me');
      expect(host.textContent).not.toContain('Hicham Haddad');
    });
  });

  describe('a trainee Max coaches (notes plan N9c5b)', () => {
    const startCard = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;

    it('names their coach where a coach’s client’s goes, read after their profile, never as Self-directed', async () => {
      const { host, api, read } = await render(maxTrainee());

      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(api.getSelfProfile.mock.invocationCallOrder[0]).toBeLessThan(
        api.getOwnCoach.mock.invocationCallOrder[0],
      );
      const chip = host.querySelector('.today-coach')!;
      expect(host.querySelectorAll('.today-coach')).toHaveLength(1);
      expect(chip.matches('div.today-coach:not([data-self-directed])')).toBe(true);
      expect(textOf(chip.querySelector('.tb-visually-hidden'))).toBe('Coached by');
      expect(chip.textContent).toContain('Nadim Khoury');
      expect(chip.querySelector('app-avatar')?.textContent?.trim()).toBe('NK');
      expect(chip.querySelector(':scope > span[dir="auto"]')?.textContent).toBe('Nadim Khoury');
      expect(read()).not.toContain('Self-directed');
      // TB Gym's own space: Me carries its word under the initials, beside the coach's chip (CX03b2).
      const me = host.querySelector('a.today-me')!;
      expect(textOf(me.querySelector('.today-me-word'))).toBe('Me');
      expect(me.querySelector('.today-me-word')?.getAttribute('aria-hidden')).toBe('true');
      expect(textOf(me.querySelector('.tb-visually-hidden'))).toBe('Me: Maya Rahman');
      expect(host.querySelector('.today-actions')?.classList).toContain('today-actions--house');
    });

    it('keeps Start a workout and Browse exercises, then says their coach will put their program here, with Message your coach', async () => {
      const { host, api } = await render({
        ...maxTrainee(),
        day: day(),
        upcoming: nothingAssigned(),
      });

      const section = startCard(host);
      expect(section.classList).toContain('today-card--hero');
      expect(textOf(section.querySelector('#today-training-heading'))).toBe('Your workout');
      expect(textOf(section.querySelector('p[data-self-directed]'))).toBe(
        'Pick exercises from TB Gym’s exercise library and log each set as you go.',
      );
      const start = section.querySelector('button[data-start-own]')!;
      expect(textOf(start)).toBe('Start a workout');
      const browse = section.querySelector('a[data-browse-pool]')!;
      expect(browse.getAttribute('href')).toBe('/training/pool');
      // The coach's line, in the hero's ink (a bare paragraph is grey on brand), after the pool's link.
      const line = section.querySelector('p[data-max-coach]')!;
      expect(textOf(line)).toBe('Your coach will put your program here.');
      expect(line.classList).toContain('hint');
      expect(browse.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // One link to write to the coach, after the line, and one action, which starts the workout.
      const messages = section.querySelectorAll<HTMLAnchorElement>('a[href="/messages"]');
      expect(messages).toHaveLength(1);
      expect(textOf(messages[0])).toBe('Message your coach');
      expect(messages[0].classList).toContain('text-link');
      expect(
        line.compareDocumentPosition(messages[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(host.querySelectorAll('a[href="/messages"].text-link')).toHaveLength(1);
      expect(section.querySelectorAll('.today-action')).toHaveLength(1);
      expect(textOf(section)).not.toContain('Nothing assigned yet');
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
    });

    it('draws Message your coach’s focus ring in the hero’s ink', async () => {
      const { host } = await render({ ...maxTrainee(), day: day(), upcoming: nothingAssigned() });

      const message = host.querySelector('a[data-max-message]')!;
      expect(message.closest('.today-card')?.classList).toContain('today-card--hero');
      expect(focusRings(message).at(-1)).toBe('var(--tb-on-brand)');
    });

    it('holds the start card until their coach answers, so the coach’s line never lands after it', async () => {
      const coach = new Subject<{ name: string }>();
      const { fixture, host } = await render({
        ...maxTrainee({ getOwnCoach: vi.fn(() => coach) }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(host.querySelector('[data-start-own]')).toBeNull();
      // TB Gym's own space keeps no place for the coach: their chip arrives without one (CX03b2).
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('[data-self-directed]')).toBeNull();

      coach.next({ name: 'Nadim Khoury' });
      coach.complete();
      await settle(fixture);

      expect(host.querySelector('.today-coach')?.textContent).toContain('Nadim Khoury');
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(textOf(host.querySelector('[data-max-coach]'))).toBe(
        'Your coach will put your program here.',
      );
      expect(host.querySelector('a[data-max-message]')).not.toBeNull();
    });

    it('offers no Message your coach while messaging is out of their plan, and keeps the line', async () => {
      const { host, read } = await render({
        ...maxTrainee(),
        access: fakeClientAccess({ Messaging: 'NoEntitlement', ResourceLibrary: 'NoEntitlement' }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(textOf(host.querySelector('[data-max-coach]'))).toBe(
        'Your coach will put your program here.',
      );
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      expect(read()).not.toContain('Message your coach');
      expect(host.querySelector('.today-coach')?.textContent).toContain('Nadim Khoury');
    });

    it('says they wait for a coach when the coach’s read answers 404, with no chat, and keeps Start a workout', async () => {
      const { host, read } = await render({
        ...maxTrainee({
          getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      const chip = host.querySelector('.today-coach')!;
      expect(chip.matches('div.today-coach.today-coach--none[data-waiting-coach]')).toBe(true);
      expect(textOf(chip)).toBe('Waiting for a coach');
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(textOf(host.querySelector('[data-max-coach]'))).toBe(
        'Your coaching space will give you a new coach, who will put your program here.',
      );
      expect(read()).not.toContain('Your coach will put your program here.');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      expect(read()).not.toContain('Message your coach');
    });

    it('names nobody on a refusal or a failure of the coach’s read, and keeps the coach’s line', async () => {
      const { host } = await render({
        ...maxTrainee({
          getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 403 }))),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('[data-waiting-coach]')).toBeNull();
      expect(textOf(host.querySelector('[data-max-coach]'))).toBe(
        'Your coach will put your program here.',
      );
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
    });

    it('counts their week in workouts of their own, as the house’s trainee', async () => {
      const { host } = await render({
        ...maxTrainee({
          getMyTrainingWeek: vi.fn(() => of(trainingWeek([{ ownCompleted: 1 }, {}]))),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(textOf(host.querySelector('.today-week-top [data-own-week]'))).toBe('1 workout done');
      expect(
        [...host.querySelectorAll('.today-week-days li .tb-visually-hidden')]
          .slice(0, 2)
          .map(textOf),
      ).toEqual(['Monday: 1 workout done', 'Tuesday: No workout']);
      expect(textOf(host.querySelector('.today-week-top'))).not.toContain('sessions done');
    });

    it('opens a scheduled session as anyone’s, with their coach named above it', async () => {
      const { host } = await render(maxTrainee());

      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Upper Body — Strength B');
      expect(host.querySelector('[data-start-own], [data-max-coach]')).toBeNull();
      expect(host.querySelector('.today-coach')?.textContent).toContain('Nadim Khoury');
    });

    it('leaves a trainee Max does not coach with no chip, no coach read and no coach’s line', async () => {
      const { host, api, read } = await render({
        ...trainee({
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: false })),
          ),
        }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(host.querySelector('.today-coach')).toBeNull();
      expect(api.getOwnCoach).not.toHaveBeenCalled();
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(host.querySelector('[data-max-coach], [data-max-message]')).toBeNull();
      expect(read()).not.toContain('Your coach will put your program here.');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('never reads Max into a coach’s client: coachedByTheHouse alone does not make a house trainee', async () => {
      const { host, read } = await render({
        api: {
          getSelfProfile: vi.fn(() => of(finishedProfile({ coachedByTheHouse: true }))),
        },
        day: day(),
        upcoming: nothingAssigned(),
      });

      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Nothing assigned yet');
      expect(host.querySelector('[data-start-own], [data-max-coach]')).toBeNull();
      expect(read()).toContain('Your coach will put your program here.');
    });

    it('reads each space again as the workspace changes: Max, a coach’s space, then the house on Free', async () => {
      let profile = finishedProfile({ selfDirected: true, coachedByTheHouse: true });
      const { fixture, host, api, tenant, house, brand } = await render({
        ...maxTrainee({ getSelfProfile: vi.fn(() => of(profile)) }),
        day: day(),
        upcoming: nothingAssigned(),
      });
      expect(host.querySelector('[data-max-coach]')).not.toBeNull();
      expect(host.querySelector('.today-coach')?.textContent).toContain('Nadim Khoury');

      // To a coach's space: the house's own screens go with it, and the coach's client's card is drawn.
      profile = finishedProfile();
      brand.name.set('Atlas Performance');
      house.set(false);
      tenant.set('tenant-2');
      fixture.detectChanges();
      expect(host.querySelector('[data-max-coach], [data-start-own]')).toBeNull();
      expect(host.textContent).not.toContain('Nadim Khoury');
      await settle(fixture);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('#today-training-heading'))).toBe('Nothing assigned yet');
      expect(host.querySelector('[data-start-own], [data-max-coach]')).toBeNull();
      expect(host.querySelector('[data-own-week]')).toBeNull();

      // Back to the house after Max stopped: no chip again, and no coach is asked for.
      profile = finishedProfile({ selfDirected: true });
      brand.name.set(HOUSE_NAME);
      house.set(true);
      tenant.set('tenant-1');
      await settle(fixture);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(3);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.today-coach')).toBeNull();
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(host.querySelector('[data-max-coach], [data-max-message]')).toBeNull();
      expect(host.textContent).not.toContain('Nadim Khoury');
    });
  });

  describe('the first run’s card for a trainee Max coaches (trainee fix plan T4b)', () => {
    afterEach(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    const firstRun = (host: HTMLElement) => host.querySelector<HTMLElement>('app-today-first-run');
    const notStarted = (overrides: Partial<ClientSelfProfile> = {}) =>
      vi.fn(() => of(newTraineeProfile(overrides)));
    /** Max coaches them: T4b's card is theirs alone since CX13c (a trainee off Max has the first run at /start). */
    const MAX = { coachedByTheHouse: true, healthStepOpen: true } as const;
    const following = (first: Node, second: Node) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    /** Picks the answer `label` to the question `legend`, as a person clicks it. */
    const answer = (host: HTMLElement, legend: string, label: string) => {
      const fieldset = Array.from(host.querySelectorAll('app-today-first-run fieldset')).find(
        (candidate) => textOf(candidate.querySelector('legend')) === legend,
      );
      const option = Array.from(fieldset?.querySelectorAll('label') ?? []).find(
        (candidate) => textOf(candidate) === label,
      );
      option?.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
    };

    it('asks a trainee Max coaches who has answered nothing three quick questions, under the week and above the day', async () => {
      const { host } = await render({
        ...maxTrainee({ getSelfProfile: notStarted(MAX) }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      const card = firstRun(host)!;
      expect(card).not.toBeNull();
      expect(textOf(card.querySelector('h2'))).toBe('Three quick questions');
      const heading = host.querySelector<HTMLElement>('#today-training-heading')!;
      expect(textOf(heading)).toBe('Your workout');
      expect(following(host.querySelector('.today-week')!, card)).toBe(true);
      expect(following(card, heading)).toBe(true);
      // Never the day's card's class: Start a workout, the press and the reveal find the day's card first.
      expect(card.querySelector('.today-card')).toBeNull();
      expect(host.querySelector('.today-card')?.contains(heading)).toBe(true);
    });

    it('asks above a session scheduled today', async () => {
      const { host } = await render(maxTrainee({ getSelfProfile: notStarted(MAX) }));

      const card = firstRun(host)!;
      expect(card).not.toBeNull();
      const heading = host.querySelector('#today-training-heading')!;
      expect(textOf(heading)).toBe('Upper Body — Strength B');
      expect(following(card, heading)).toBe(true);
    });

    it('draws the card with the session scheduled today, never after it, so the day’s card is not pushed down', async () => {
      const profile = new Subject<ClientSelfProfile>();
      const { fixture, host } = await render(maxTrainee({ getSelfProfile: vi.fn(() => profile) }));

      // The day and the week have answered; the profile has not.
      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(firstRun(host)).toBeNull();

      profile.next(newTraineeProfile(MAX));
      profile.complete();
      await settle(fixture);
      const card = firstRun(host)!;
      const heading = host.querySelector('#today-training-heading')!;
      expect(card).not.toBeNull();
      expect(textOf(heading)).toBe('Upper Body — Strength B');
      expect(following(card, heading)).toBe(true);
    });

    it('never asks a coach’s client, a trainee off Max, a trainee who started or finished setting up, or anyone whose profile can’t be read', async () => {
      const cases: [string, Parameters<typeof render>[0]][] = [
        [
          'a coach’s client not started',
          { api: { getSelfProfile: vi.fn(() => of(newProfile())) } },
        ],
        ['a trainee off Max not started', trainee({ getSelfProfile: notStarted() })],
        [
          'a Max trainee in progress',
          maxTrainee({
            getSelfProfile: vi.fn(() => of(halfwayProfile({ selfDirected: true, ...MAX }))),
          }),
        ],
        ['a Max trainee finished', maxTrainee()],
        [
          'an unread profile',
          trainee({
            getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
          }),
        ],
      ];
      for (const [who, options] of cases) {
        const { host } = await render({ ...options, day: day(), upcoming: nothingAssigned() });
        expect(firstRun(host), who).toBeNull();
        expect(textOf(host)).not.toContain('Three quick questions');
        TestBed.resetTestingModule();
      }
    });

    it('goes on Not now and stays away on this device for that account, not for another', async () => {
      const options = {
        ...maxTrainee({ getSelfProfile: notStarted(MAX) }),
        day: day(),
        upcoming: nothingAssigned(),
      };
      const first = await render(options);
      press(firstRun(first.host)!, 'Not now');
      await settle(first.fixture);
      expect(firstRun(first.host)).toBeNull();
      const heading = first.host.querySelector('#today-training-heading');
      expect(document.activeElement).toBe(heading);
      TestBed.resetTestingModule();

      const again = await render(options);
      expect(firstRun(again.host)).toBeNull();
      expect(textOf(again.host.querySelector('#today-training-heading'))).toBe('Your workout');
      TestBed.resetTestingModule();

      const someoneElse = await render({
        ...options,
        providers: [
          {
            provide: AuthStore,
            useValue: {
              user: signal({ id: 'lea', displayName: 'Lea Saad', email: 'lea@example.test' }),
            },
          },
        ],
      });
      expect(firstRun(someoneElse.host)).not.toBeNull();
    });

    it('saves the answers through the intake on the profile’s version, then goes and hands focus to the day’s card', async () => {
      const updateSelfIntake = vi.fn((request: UpdateClientIntakeRequest) =>
        of(
          newTraineeProfile({
            ...MAX,
            goals: request.goals,
            trainingBackground: request.trainingBackground,
            onboardingStatus: 'InProgress',
            version: 5,
          }),
        ),
      );
      const { fixture, host } = await render({
        ...maxTrainee({ getSelfProfile: notStarted(MAX), updateSelfIntake }),
        day: day(),
        upcoming: nothingAssigned(),
      });

      answer(host, 'What are you training for?', 'Get stronger');
      answer(host, 'How long have you trained?', '1 to 3 years');
      await settle(fixture);
      press(firstRun(host)!, 'Save');
      await settle(fixture);
      // The focus moves on the turn after the card has gone.
      await settle(fixture);

      expect(updateSelfIntake).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          goals: 'Get stronger',
          trainingBackground: '1 to 3 years',
          birthDate: '1996-04-02',
          version: 4,
        }),
      );
      expect(firstRun(host)).toBeNull();
      const heading = host.querySelector('#today-training-heading');
      expect(textOf(heading)).toBe('Your workout');
      expect(document.activeElement).toBe(heading);
      // Nothing is kept on the device: the profile's InProgress keeps it away everywhere.
      expect(firstRunClosedHere(TestBed.inject(KeptOnThisPhone), 'maya')).toBe(false);
    });
  });

  describe('the hand-off to the first run (trainee fix plan CX13c)', () => {
    const due = (overrides: Partial<ClientSelfProfile> = {}) =>
      vi.fn(() => of(finishedProfile({ selfDirected: true, firstRunDue: true, ...overrides })));
    let navigate: ReturnType<typeof vi.spyOn> | null = null;
    /** The router's answer to the hand-off: `true` once the first run has opened. */
    const handOff = (answer: boolean) => {
      navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(answer);
      return navigate;
    };
    afterEach(() => {
      navigate?.mockRestore();
      navigate = null;
    });

    it('hands a trainee off Max whose first run is due to /start, in place of Today, before the day is drawn', async () => {
      const spy = handOff(true);
      const { host } = await render({ ...trainee({ getSelfProfile: due() }), day: day() });

      expect(spy).toHaveBeenCalledExactlyOnceWith(['/start'], {
        replaceUrl: true,
        state: { [HANDED_OVER]: true },
      });
      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(host.querySelector('app-today-first-run')).toBeNull();
    });

    it('draws Today when the hand-off does not go through, and hands over no more in this visit', async () => {
      const spy = handOff(false);
      const { host } = await render({ ...trainee({ getSelfProfile: due() }), day: day() });

      expect(spy).toHaveBeenCalledTimes(1);
      expect(host.querySelector('#today-training-heading')).not.toBeNull();
      expect(TestBed.inject(FirstRunVisit).mayHandOver('maya')).toBe(false);
    });

    it('stays on Today once the first run sent the person back in this visit', async () => {
      const spy = handOff(true);
      const visit = new FirstRunVisit();
      visit.stayOnToday('maya');
      const { host } = await render({
        ...trainee({ getSelfProfile: due() }),
        day: day(),
        providers: [{ provide: FirstRunVisit, useValue: visit }],
      });

      expect(spy).not.toHaveBeenCalled();
      expect(host.querySelector('#today-training-heading')).not.toBeNull();
    });

    it('never hands over a trainee Max coaches, a coach’s client, or a trainee whose first run is not due', async () => {
      const cases: [string, Parameters<typeof render>[0]][] = [
        ['a Max trainee', maxTrainee({ getSelfProfile: due({ coachedByTheHouse: true }) })],
        [
          'a coach’s client',
          { api: { getSelfProfile: vi.fn(() => of(finishedProfile({ firstRunDue: true }))) } },
        ],
        ['a trainee not due', trainee()],
      ];
      for (const [who, options] of cases) {
        const spy = handOff(true);
        const { host } = await render({ ...options, day: day() });
        expect(spy, who).not.toHaveBeenCalledWith(['/start'], expect.anything());
        expect(host.querySelector('#today-training-heading'), who).not.toBeNull();
        spy.mockRestore();
        TestBed.resetTestingModule();
      }
    });
  });

  describe('saved routines on the start card (the trainee fix plan’s T10b, D9)', () => {
    const card = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;
    const starts = (host: HTMLElement) =>
      Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-start-routine]'));
    const navigation = () =>
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const named = (...names: string[]) =>
      routinesView(
        names.map((name, index) => routineView({ routineId: `routine-${index + 1}`, name })),
        { limit: 50, isFreeLimit: false, canSave: true },
      );
    const withRoutines = (
      list = named('Push day', 'Legs'),
      more: Record<string, unknown> = {},
    ) => ({
      ...trainee(),
      day: day(),
      upcoming: nothingAssigned(),
      ownApi: { routines: vi.fn(() => of(list)), ...more },
    });

    it('offers each routine as an outlined start by its name, under Start a workout, the one filled action', async () => {
      const { host } = await render(withRoutines());

      const section = card(host);
      expect(section.classList).toContain('today-card--hero');
      const buttons = starts(host);
      expect(buttons.map((item) => textOf(item))).toEqual(['Push day', 'Legs']);
      expect(buttons.map((item) => item.getAttribute('aria-label'))).toEqual([
        'Start Push day',
        'Start Legs',
      ]);
      for (const item of buttons) {
        expect(item.classList).toContain('tb-button--outlined');
        expect(item.classList).toContain('tb-button--touch');
        expect(item.classList).not.toContain('today-action');
        expect(item.querySelector('[dir="auto"]')).not.toBeNull();
      }
      expect(section.querySelectorAll('.today-action')).toHaveLength(1);
      const start = section.querySelector('button[data-start-own]')!;
      const browse = section.querySelector('a[data-browse-pool]')!;
      expect(
        start.compareDocumentPosition(buttons[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        buttons[1].compareDocumentPosition(browse) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(section.querySelector('[data-all-routines]')).toBeNull();
      // On the hero's brand the outlines take its ink, focus ring included.
      expect(focusRings(buttons[0]).at(-1)).toBe('var(--tb-on-brand)');
    });

    describe('Next up (the trainee fix plan’s CX14d item 3)', () => {
      const dated = (...items: [string, string | null][]) =>
        routinesView(
          items.map(([name, lastStartedOn], index) =>
            routineView({ routineId: `routine-${index + 1}`, name, lastStartedOn }),
          ),
          { limit: 50, isFreeLimit: false, canSave: true },
        );
      const nextUp = (host: HTMLElement) => host.querySelector('.today-card [data-next-up]');

      it('names the routine started longest ago above the routines, its start first, with when it was last done', async () => {
        const { host } = await render(
          withRoutines(
            dated(
              ['Push day', '2026-09-18'],
              ['Pull day', '2026-09-10'],
              ['Legs', '2026-09-20'],
              ['Core', '2026-09-15'],
            ),
          ),
        );

        expect(textOf(nextUp(host))).toBe('Next up · Pull day · last done Thu 10 Sep');
        expect(nextUp(host)!.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
        // Next up first, the others in the order saved; Start a workout keeps its place above them.
        expect(starts(host).map((item) => textOf(item))).toEqual(['Pull day', 'Push day', 'Legs']);
        expect(host.querySelector('a[data-all-routines]')).not.toBeNull();
        const start = card(host).querySelector('button[data-start-own]')!;
        expect(
          start.compareDocumentPosition(nextUp(host)!) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(
          nextUp(host)!.compareDocumentPosition(starts(host)[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });

      it('counts one never started as oldest, keeps the order saved on a tie, and reaches past the first three', async () => {
        const never = await render(
          withRoutines(dated(['A', '2026-09-18'], ['B', null], ['C', null], ['D', '2026-09-01'])),
        );
        // Never started, so no "last done"; of the two never started, the first saved.
        expect(textOf(nextUp(never.host))).toBe('Next up · B');
        expect(starts(never.host).map((item) => textOf(item))).toEqual(['B', 'A', 'C']);
        TestBed.resetTestingModule();

        const tie = await render(
          withRoutines(dated(['A', '2026-09-18'], ['B', '2026-09-10'], ['C', '2026-09-10'])),
        );
        expect(textOf(nextUp(tie.host))).toBe('Next up · B · last done Thu 10 Sep');
        expect(starts(tie.host).map((item) => textOf(item))).toEqual(['B', 'A', 'C']);
        TestBed.resetTestingModule();

        const fourth = await render(
          withRoutines(
            dated(
              ['A', '2026-09-18'],
              ['B', '2026-09-19'],
              ['C', '2026-09-20'],
              ['D', '2026-09-02'],
            ),
          ),
        );
        expect(textOf(nextUp(fourth.host))).toBe('Next up · D · last done Wed 2 Sep');
        expect(starts(fourth.host).map((item) => textOf(item))).toEqual(['D', 'A', 'B']);
      });

      it('names none for a trainee Max coaches, whose routines keep the order saved', async () => {
        const list = dated(['A', '2026-09-18'], ['B', '2026-09-10']);
        // A best on the routines changes nothing for Max (CX21b2): Today names no Next up there.
        list.routines[1] = { ...list.routines[1], best: deadliftBest() };
        const { host } = await render({
          ...maxTrainee(),
          day: day(),
          upcoming: nothingAssigned(),
          ownApi: { routines: vi.fn(() => of(list)) },
        });

        expect(starts(host).map((item) => textOf(item))).toEqual(['A', 'B']);
        expect(nextUp(host)).toBeNull();
        expect(host.querySelector('[data-next-up-best]')).toBeNull();
      });

      describe('its best set (the trainee fix plan’s CX21b2, the lead’s call L273)', () => {
        const best = (host: HTMLElement) => host.querySelector('.today-card [data-next-up-best]');
        /** `name` started on `lastStartedOn` with the best given, after a routine started later. */
        const withBest = (
          lastStartedOn: string | null,
          routineBest: ReturnType<typeof deadliftBest> | null,
        ) => {
          const list = dated(['Push day', '2026-09-18'], ['Pull day', lastStartedOn]);
          list.routines[1] = { ...list.routines[1], best: routineBest };
          return withRoutines(list);
        };

        it('ends Next up with the routine’s best, the lift by its name and the set as the app writes sets', async () => {
          const shown = withBest('2026-09-10', deadliftBest());
          const { host } = await render(shown);

          expect(textOf(nextUp(host))).toBe(
            'Next up · Pull day · last done Thu 10 Sep · best Deadlift 125 kg × 3',
          );
          const said = best(host)!;
          expect(said.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
          expect(textOf(said.querySelector('bdi'))).toBe('Deadlift');
          // The set wraps whole: its spaces do not break.
          expect(said.textContent).toContain('125\u00a0kg\u00a0×\u00a03');
          // No request is added: the best rides on the routines Today already reads.
          expect(shown.ownApi.routines).toHaveBeenCalledTimes(1);
        });

        it('says the best of a routine never started, right after its name', async () => {
          const { host } = await render(withBest(null, deadliftBest()));
          expect(textOf(nextUp(host))).toBe('Next up · Pull day · best Deadlift 125 kg × 3');
        });

        it('says a best in pounds in pounds, and a lift named in Arabic inside its own direction', async () => {
          const pounds = await render(
            withBest(
              '2026-09-10',
              deadliftBest({
                exerciseName: 'Bench press',
                load: '135',
                unit: 'Pound',
                repetitions: 5,
              }),
            ),
          );
          expect(textOf(best(pounds.host))).toBe('· best Bench press 135 lb × 5');
          TestBed.resetTestingModule();

          const arabic = await render(
            withBest('2026-09-10', deadliftBest({ exerciseName: 'رفعة مميتة' })),
          );
          const lift = best(arabic.host)!.querySelector('bdi')!;
          expect(lift.getAttribute('dir')).toBe('auto');
          expect(textOf(lift)).toBe('رفعة مميتة');
        });

        it('says Next up as built when the routine has no best', async () => {
          const { host } = await render(withBest('2026-09-10', null));
          expect(textOf(nextUp(host))).toBe('Next up · Pull day · last done Thu 10 Sep');
          expect(best(host)).toBeNull();
        });
      });
    });

    it('offers three, and past three links All routines to Training’s list', async () => {
      const { host } = await render(withRoutines(named('A', 'B', 'C', 'D')));

      expect(starts(host).map((item) => textOf(item))).toEqual(['A', 'B', 'C']);
      const all = host.querySelector<HTMLAnchorElement>('a[data-all-routines]')!;
      expect(textOf(all)).toBe('All routines');
      expect(all.getAttribute('href')).toBe('/training/program#routines');
      expect(all.classList).toContain('text-link');
    });

    it('starts a workout from a routine, the others waiting, and opens the player on it', async () => {
      const answer = new Subject<OwnWorkoutView>();
      const startFromRoutine = vi.fn(() => answer);
      const { fixture, host, ownApi } = await render(
        withRoutines(named('Push day', 'Legs'), { startFromRoutine }),
      );
      const navigate = navigation();

      starts(host)[1].click();
      await settle(fixture);
      expect(startFromRoutine).toHaveBeenCalledWith('routine-2');
      expect(ownApi.start).not.toHaveBeenCalled();
      expect(starts(host)[1].classList).toContain('tb-button--loading');
      expect(starts(host)[1].getAttribute('aria-disabled')).toBe('true');
      expect(starts(host)[0].disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>('button[data-start-own]')?.disabled).toBe(true);
      starts(host)[0].click();
      await settle(fixture);
      expect(startFromRoutine).toHaveBeenCalledTimes(1);

      answer.next(ownWorkout({ workoutExecutionId: 'own-legs', version: 1, name: 'Legs' }));
      answer.complete();
      await settle(fixture);
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-legs');
    });

    it('says on the card why a routine could not start, and drops one removed elsewhere', async () => {
      const routines = vi.fn(() => of(named('Push day', 'Legs')));
      const startFromRoutine = vi
        .fn()
        .mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 409, error: { code: 'routine_empty' } }),
          ),
        )
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      const { fixture, host } = await render({
        ...withRoutines(),
        ownApi: { routines, startFromRoutine },
      });
      const navigate = navigation();

      starts(host)[0].click();
      await settle(fixture);
      expect(textOf(host.querySelector('.today-problem'))).toBe(
        'None of this routine’s exercises is in the exercise library now, so there is nothing to start.',
      );

      routines.mockReturnValue(of(named('Push day')));
      starts(host)[1].click();
      await settle(fixture);
      expect(textOf(host.querySelector('.today-problem'))).toBe(
        'This routine isn’t saved anymore. It was removed on another phone or tab.',
      );
      expect(routines).toHaveBeenCalledTimes(2);
      expect(starts(host).map((item) => textOf(item))).toEqual(['Push day']);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('shows none while the house keeps routines switched off, and never asks a coach’s client', async () => {
      const off = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: { routines: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) },
      });
      expect(off.host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(off.host.querySelector('.today-routines')).toBeNull();
      TestBed.resetTestingModule();

      const routines = vi.fn(() => of(named('Push day')));
      const coached = await render({
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: { routines },
      });
      expect(routines).not.toHaveBeenCalled();
      expect(coached.host.querySelector('.today-routines')).toBeNull();
    });

    it('offers a trainee Max coaches their routines too', async () => {
      const routines = vi.fn(() => of(named('Push day')));
      const { host } = await render({
        ...maxTrainee(),
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: { routines },
      });

      expect(starts(host).map((item) => textOf(item))).toEqual(['Push day']);
    });

    it('draws the day’s card once the routines have answered, so no button grows it after', async () => {
      const answer = new Subject<ReturnType<typeof routinesView>>();
      const { fixture, host } = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: { routines: vi.fn(() => answer) },
      });

      expect(host.querySelector('button[data-start-own]')).toBeNull();
      answer.next(named('Push day'));
      answer.complete();
      await settle(fixture);
      expect(host.querySelector('button[data-start-own]')).not.toBeNull();
      expect(starts(host)).toHaveLength(1);
    });
  });

  describe('a workout of one’s own (notes plan N9b3, TRN-033)', () => {
    const card = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;
    const navigation = () =>
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    /** A refusal of the start route, as the server sends it: a 409 with its code and sentence. */
    const refusal = (code: string, message: string) =>
      new HttpErrorResponse({ status: 409, error: { code, message } });

    it('offers a trainee with nothing to carry on a workout of their own, as the day’s hero card', async () => {
      const { host, api } = await render({ ...trainee(), day: day(), upcoming: nothingAssigned() });

      const section = card(host);
      expect(section.classList).toContain('today-card--hero');
      expect(section.getAttribute('aria-labelledby')).toBe('today-training-heading');
      expect(textOf(section.querySelector('#today-training-heading'))).toBe('Your workout');
      expect(textOf(section.querySelector('[data-self-directed]'))).toBe(
        'Pick exercises from TB Gym’s exercise library and log each set as you go.',
      );
      const start = section.querySelector<HTMLButtonElement>('button[data-start-own]')!;
      expect(textOf(start)).toBe('Start a workout');
      expect(start.classList).toContain('today-action');
      expect(start.classList).toContain('tb-button--filled');
      expect(start.getAttribute('aria-disabled')).toBeNull();
      expect(section.querySelectorAll('.today-action')).toHaveLength(1);
      expect(section.querySelector('.today-problem')).toBeNull();
      expect(textOf(section)).not.toContain('No workouts yet');
      expect(textOf(section)).not.toContain('Nothing assigned yet');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('links TB Gym’s exercise library under Start a workout, as a plain link that never grows into the player (notes plan N9b4)', async () => {
      const { host } = await render({ ...trainee(), day: day(), upcoming: nothingAssigned() });

      const section = card(host);
      const browse = section.querySelector<HTMLAnchorElement>('a[data-browse-pool]')!;
      expect(textOf(browse)).toBe('Browse exercises');
      expect(browse.getAttribute('href')).toBe('/training/pool');
      // The card's own link look, never its one action, which grows into the player (W7).
      expect(browse.classList).toContain('text-link');
      expect(browse.classList).not.toContain('today-action');
      expect(section.querySelectorAll('.today-action')).toHaveLength(1);
      const start = section.querySelector('button[data-start-own]')!;
      expect(start.compareDocumentPosition(browse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    /**
     * The plain card's accent ring is the brand in light mode, the hero's own background: on the hero
     * the ring takes its ink, white on brand in either mode (the coach's navigation's ring on brand).
     */
    it('draws Browse exercises’ focus ring in the hero’s ink, and leaves a plain card’s ring as it was', async () => {
      const { host } = await render({ ...trainee(), day: day(), upcoming: nothingAssigned() });
      const browse = host.querySelector('a[data-browse-pool]')!;
      expect(browse.closest('.today-card')?.classList).toContain('today-card--hero');
      expect(focusRings(browse).at(-1)).toBe('var(--tb-on-brand)');
      TestBed.resetTestingModule();

      const coached = await render({ day: day(), upcoming: nothingAssigned() });
      const message = coached.host.querySelector('a[href="/messages"].text-link')!;
      expect(message.closest('.today-card')?.classList).not.toContain('today-card--hero');
      expect(focusRings(message).at(-1)).toBe('var(--focus-ring-width) solid var(--color-accent)');
      expect(focusRings(message)).not.toContain('var(--tb-on-brand)');
    });

    it('links the exercise library to nobody else: not a coach’s client, not beside a workout to carry on, not with Training closed', async () => {
      const coached = await render({ day: day(), upcoming: nothingAssigned() });
      expect(textOf(coached.host.querySelector('#today-training-heading'))).toBe(
        'Nothing assigned yet',
      );
      expect(coached.host.querySelector('[data-browse-pool]')).toBeNull();
      TestBed.resetTestingModule();

      const carrying = await render({
        ...trainee(),
        day: dayWithOwn(ownWorkout()),
        upcoming: nothingAssigned(),
      });
      expect(carrying.host.querySelector('a.today-open')?.getAttribute('href')).toBe(
        '/training/today?sessionId=own-1',
      );
      expect(carrying.host.querySelector('[data-browse-pool]')).toBeNull();
      TestBed.resetTestingModule();

      const closed = await render({
        ...trainee(),
        day: day([], false, 'NoEntitlement'),
        upcoming: nothingAssigned(),
        // A trainee's plan is Training alone: with it out of the plan, nothing else is in it either.
        access: fakeClientAccess({
          Training: 'NoEntitlement',
          Nutrition: 'NoEntitlement',
          CheckIns: 'NoEntitlement',
          Messaging: 'NoEntitlement',
        }),
      });
      expect(textOf(closed.host.querySelector('#today-training-heading'))).toBe('No workouts yet');
      expect(closed.host.querySelector('[data-browse-pool]')).toBeNull();
    });

    it('starts it with the token refreshed first, then opens the player on the new workout', async () => {
      const { fixture, host, ownApi } = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
      });
      const navigate = navigation();
      const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
      refresh.mockClear();

      press(host, 'Start a workout');
      await settle(fixture);

      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(ownApi.start).toHaveBeenCalledWith();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
        ownApi.start.mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
      expect(ownApi.start.mock.invocationCallOrder[0]).toBeLessThan(
        navigate.mock.invocationCallOrder[0],
      );
      expect(host.querySelector('.today-problem')).toBeNull();
    });

    it('starts one at a time: the button stays busy until the answer is in', async () => {
      const answer = new Subject<OwnWorkoutView>();
      const { fixture, host, ownApi } = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: { start: vi.fn(() => answer) },
      });
      const navigate = navigation();

      press(host, 'Start a workout');
      await settle(fixture);
      const start = host.querySelector<HTMLButtonElement>('button[data-start-own]')!;
      expect(start.getAttribute('aria-disabled')).toBe('true');
      expect(start.classList).toContain('tb-button--loading');
      start.click();
      await settle(fixture);
      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();

      answer.next(ownWorkout({ workoutExecutionId: 'own-new', exercises: [] }));
      answer.complete();
      await settle(fixture);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
    });

    it('says on the card why it could not start, and the next try clears it', async () => {
      let refused = true;
      const { fixture, host, api, ownApi } = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
        ownApi: {
          start: vi.fn(() =>
            refused
              ? throwError(() =>
                  refusal(
                    'own_workout_daily_limit',
                    'You have started 10 workouts today, the most one day holds. Start the next one tomorrow.',
                  ),
                )
              : of(ownWorkout({ workoutExecutionId: 'own-new', exercises: [] })),
          ),
        },
      });
      const navigate = navigation();

      press(host, 'Start a workout');
      await settle(fixture);

      const problem = card(host).querySelector('.today-problem');
      expect(problem?.getAttribute('role')).toBe('alert');
      expect(textOf(problem)).toBe(
        'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
      );
      const start = host.querySelector<HTMLButtonElement>('button[data-start-own]')!;
      // Under the button it belongs to, which can be pressed again.
      expect(
        start.compareDocumentPosition(problem!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(start.getAttribute('aria-disabled')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      // Only a workout already in progress is worth reading Today again for.
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);

      refused = false;
      press(host, 'Start a workout');
      await settle(fixture);
      expect(ownApi.start).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.today-problem')).toBeNull();
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
    });

    it('reads Today again when one is already in progress, and the card then carries it on, saying why', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(day()))
        .mockReturnValue(of(dayWithOwn(ownWorkout())));
      const { fixture, host, ownApi } = await render({
        ...trainee({ getMyTrainingToday }),
        upcoming: nothingAssigned(),
        ownApi: {
          start: vi.fn(() =>
            throwError(() =>
              refusal(
                'own_workout_in_progress',
                'You have a workout you have not finished. Carry on with it, or finish it first.',
              ),
            ),
          ),
        },
      });
      const navigate = navigation();
      // A keyboard press: focus is on the button, which the reload takes away.
      const start = host.querySelector<HTMLButtonElement>('button[data-start-own]')!;
      start.focus();

      press(host, 'Start a workout');
      await settle(fixture);
      await settle(fixture);

      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(navigate).not.toHaveBeenCalled();
      const heading = host.querySelector<HTMLElement>('#today-training-heading');
      // A workout nobody named reads "Your workout", as the start card's heading does (CX03b2).
      expect(textOf(heading)).toBe('Your workout');
      // The card carries it on through the workout's name (UI plan R7.2c): only this card has the link.
      const carryOn = card(host).querySelector('a.today-open');
      expect(textOf(carryOn)).toBe('Your workout');
      expect(carryOn?.getAttribute('href')).toBe('/training/today?sessionId=own-1');
      expect(host.querySelector('[data-start-own]')).toBeNull();
      // Why nothing started is said on the card that replaced the button, in the app's own words.
      const problem = card(host).querySelector('.today-problem');
      expect(problem?.getAttribute('role')).toBe('alert');
      expect(textOf(problem)).toBe(
        'You have a workout you haven’t finished. Carry on with it, or finish it first.',
      );
      expect(
        carryOn!.compareDocumentPosition(problem!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // The pressed button is gone: focus moves to the card's heading, never to the page.
      expect(document.activeElement).toBe(heading);
      expect(heading?.getAttribute('tabindex')).toBe('-1');
    });

    it('starts one workout when Start is pressed twice before the card redraws', async () => {
      const { fixture, host, ownApi } = await render({
        ...trainee(),
        day: day(),
        upcoming: nothingAssigned(),
      });
      const navigate = navigation();

      const start = host.querySelector<HTMLButtonElement>('button[data-start-own]')!;
      start.click();
      start.click();
      await settle(fixture);

      // The second press neither starts another nor stops the first.
      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
      expect(host.querySelector('.today-problem')).toBeNull();
    });

    it('carries on a workout of one’s own started today: what is logged, then its name into the player', async () => {
      const { host } = await render({
        ...trainee(),
        day: dayWithOwn(ownWorkout()),
        upcoming: nothingAssigned(),
      });

      const section = card(host);
      expect(section.classList).toContain('today-card--hero');
      expect(section.getAttribute('aria-labelledby')).toBe('today-training-heading');
      expect(textOf(section.querySelector('.today-state'))).toBe(
        'In progress · 1 of 2 sets logged',
      );
      expect(textOf(section.querySelector('#today-training-heading'))).toBe('Your workout');
      expect(textOf(section.querySelector('.summary'))).toBe('1 exercise · 2 sets');
      // No filled action: the plate is the day's one button, and the name is the card's link.
      expect(section.querySelectorAll('.today-action, .tb-button')).toHaveLength(0);
      const name = section.querySelector<HTMLAnchorElement>(
        '#today-training-heading a.today-open',
      )!;
      expect(textOf(name)).toBe('Your workout');
      expect(name.getAttribute('href')).toBe('/training/today?sessionId=own-1');
      expect(textOf(section)).not.toContain('Carry on');
      expect(section.querySelector('[data-start-own]')).toBeNull();
      expect(section.querySelector('[data-self-directed]')).toBeNull();
    });

    it('shows a named workout of one’s own by its name, a routine’s or the one given (CX03b2)', async () => {
      const { host } = await render({
        ...trainee(),
        day: dayWithOwn(ownWorkout({ name: 'Push day' })),
        upcoming: nothingAssigned(),
      });

      expect(textOf(card(host).querySelector('#today-training-heading a.today-open'))).toBe(
        'Push day',
      );
    });

    it('says the day it was started when that was an earlier day', async () => {
      const { host } = await render({
        ...trainee(),
        day: dayWithOwn(ownWorkout({ date: '2026-09-18' })),
        upcoming: nothingAssigned(),
      });

      expect(textOf(card(host).querySelector('.today-state'))).toBe('Started Fri 18 Sep');
      expect(textOf(card(host).querySelector('.summary'))).toBe('1 exercise · 2 sets');
      expect(card(host).querySelector('a.today-open')?.getAttribute('href')).toBe(
        '/training/today?sessionId=own-1',
      );
    });

    it('says No exercises yet for one still empty', async () => {
      const { host } = await render({
        ...trainee(),
        day: dayWithOwn(ownWorkout({ exercises: [] })),
        upcoming: nothingAssigned(),
      });

      expect(textOf(card(host).querySelector('.today-state'))).toBe(
        'In progress · nothing logged yet',
      );
      expect(textOf(card(host).querySelector('.summary'))).toBe('No exercises yet');
      expect(card(host).querySelector('a.today-open')?.getAttribute('href')).toBe(
        '/training/today?sessionId=own-1',
      );
    });

    it('waits for the profile before drawing one, so a trainee’s week never reads in sessions first', async () => {
      const profile = new Subject<ClientSelfProfile>();
      const { fixture, host } = await render({
        ...trainee({
          getSelfProfile: vi.fn(() => profile),
          getMyTrainingWeek: vi.fn(() => of(trainingWeek())),
        }),
        day: dayWithOwn(ownWorkout()),
        upcoming: nothingAssigned(),
      });

      expect(host.querySelector('#today-training-heading')).toBeNull();
      expect(host.textContent).not.toContain('sessions done');

      profile.next(finishedProfile({ selfDirected: true }));
      profile.complete();
      await settle(fixture);

      // The workout in progress, not the start card: its state line and its link to the player.
      expect(textOf(card(host).querySelector('.today-state'))).toBe(
        'In progress · 1 of 2 sets logged',
      );
      expect(textOf(card(host).querySelector('a.today-open'))).toBe('Your workout');
      expect(textOf(host.querySelector('[data-own-week]'))).toBe('No workouts yet');
      expect(host.textContent).not.toContain('sessions done');
    });

    it('carries on a workout of one’s own before the session scheduled today, whoever reads it', async () => {
      // Only TB Gym's own space holds workouts of one's own; the card names one whoever reads the day.
      const { host, api } = await render({ day: dayWithOwn(ownWorkout(), [workout()]) });

      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      const section = card(host);
      expect(section.classList).toContain('today-card--hero');
      expect(textOf(section.querySelector('#today-training-heading'))).toBe('Your workout');
      const links = section.querySelectorAll('a.today-open');
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe('/training/today?sessionId=own-1');
      expect(section.querySelectorAll('.today-action')).toHaveLength(0);
      // The session due stays due beside it, named in its "Also scheduled today" link alone (TRN-045, CX20b6).
      expect(textOf(section.querySelector('a[data-also-today]'))).toBe(
        'Also scheduled today: Upper Body — Strength B',
      );
      expect(section.querySelector('[data-start-own]')).toBeNull();
    });

    it('leaves the card to today’s session once a workout of one’s own is finished', async () => {
      const finished = ownWorkout({ status: 'Completed', completedAtUtc: '2026-09-20T07:10:00Z' });
      const { host } = await render({ day: dayWithOwn(finished, [workout()]) });

      const open = card(host).querySelector('a.today-open');
      expect(textOf(open)).toBe('Upper Body — Strength B');
      expect(open?.getAttribute('href')).toBe('/training/today?sessionId=session-b');
    });

    describe('the week strip', () => {
      const days = (host: HTMLElement) => [...host.querySelectorAll('.today-week-days li')];
      /** What a screen reader hears for each day, Monday first. */
      const heard = (host: HTMLElement) =>
        days(host).map((item) => textOf(item.querySelector('.tb-visually-hidden')));
      const ring = (host: HTMLElement, index: number) =>
        days(host)[index].querySelector<HTMLElement>('.today-week-ring')!;
      const weekOf = (counts: Parameters<typeof trainingWeek>[0]) => ({
        getMyTrainingWeek: vi.fn(() => of(trainingWeek(counts))),
      });
      const WEEKDAYS = [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ];
      /** The lines heard from Monday on: each day's whole name first, then what it holds (T6, V4). */
      const lines = (...states: string[]) =>
        states.map((state, index) => `${WEEKDAYS[index]}: ${state}`);

      it('counts a trainee’s week in workouts when nothing is scheduled: none yet, then their own done', async () => {
        const none = await render({
          ...trainee(weekOf([])),
          day: day(),
          upcoming: nothingAssigned(),
        });
        expect(textOf(none.host.querySelector('.today-week-top [data-own-week]'))).toBe(
          'No workouts yet',
        );
        expect(textOf(none.host.querySelector('.today-week-top'))).not.toContain('sessions done');
        expect(heard(none.host)).toEqual(lines(...Array<string>(7).fill('No workout')));
        TestBed.resetTestingModule();

        const two = await render({
          ...trainee(weekOf([{ ownCompleted: 1 }, {}, { ownCompleted: 1 }])),
          day: day(),
          upcoming: nothingAssigned(),
        });
        expect(textOf(two.host.querySelector('.today-week-top [data-own-week]'))).toBe(
          '2 workouts done',
        );
        expect(heard(two.host)).toEqual(
          lines(
            '1 workout done',
            'No workout',
            '1 workout done',
            'No workout',
            'No workout',
            'No workout',
            'No workout',
          ),
        );
      });

      it('draws a day with a workout of one’s own done as done, and says how many', async () => {
        const { host } = await render({
          ...trainee(weekOf([{ ownCompleted: 1 }, {}, { ownCompleted: 2 }])),
          day: day(),
          upcoming: nothingAssigned(),
        });

        expect(textOf(host.querySelector('[data-own-week]'))).toBe('3 workouts done');
        expect(heard(host).slice(0, 3)).toEqual(
          lines('1 workout done', 'No workout', '2 workouts done'),
        );
        for (const index of [0, 2]) {
          expect(ring(host, index).classList).toContain('is-done');
          expect(ring(host, index).classList).not.toContain('is-planned');
          expect(ring(host, index).querySelector('app-icon')).not.toBeNull();
          expect(ring(host, index).style.getPropertyValue('--done')).toBe('100');
        }
        expect(ring(host, 1).classList).not.toContain('is-done');
        expect(ring(host, 1).querySelector('app-icon')).toBeNull();
        expect(ring(host, 1).style.getPropertyValue('--done')).toBe('0');
      });

      it('leaves a coach’s client’s week in sessions, as before', async () => {
        const { host } = await render();

        expect(host.querySelector('[data-own-week]')).toBeNull();
        expect(textOf(host.querySelector('.today-week-top span'))).toBe('0 of 1 sessions done');
        expect(heard(host)).toEqual(
          lines(
            '0 of 1 sessions done',
            'No session',
            'No session',
            'No session',
            'No session',
            'No session',
            'No session',
          ),
        );
        expect(ring(host, 0).classList).toContain('is-planned');
        expect(ring(host, 0).classList).not.toContain('is-done');
      });

      it('counts a program’s sessions and the workouts of one’s own beside them, apart', async () => {
        const { host } = await render({
          api: weekOf([{ scheduled: 1, completed: 1, ownCompleted: 1 }, { scheduled: 1 }]),
        });

        expect(textOf(host.querySelector('.today-week-top [data-own-week]'))).toBe(
          '1 of 2 sessions done · 1 of your own',
        );
        expect(heard(host).slice(0, 3)).toEqual(
          lines(
            '1 of 1 sessions done, and 1 workout of your own',
            '0 of 1 sessions done',
            'No session',
          ),
        );
        expect(ring(host, 0).classList).toContain('is-done');
        expect(ring(host, 1).classList).toContain('is-planned');
        expect(ring(host, 1).classList).not.toContain('is-done');
        expect(ring(host, 1).style.getPropertyValue('--done')).toBe('0');
      });

      it('draws an open session beside a finished workout of one’s own as half a ring, with no tick (T6, V6)', async () => {
        const { host } = await render({
          ...trainee(
            weekOf([
              { scheduled: 1, ownCompleted: 1 },
              { scheduled: 2, completed: 1, ownCompleted: 1 },
            ]),
          ),
          day: day(),
          upcoming: nothingAssigned(),
        });

        // The day a program was started after a workout of one's own: the tick waits for the session.
        expect(ring(host, 0).classList).toContain('is-planned');
        expect(ring(host, 0).classList).not.toContain('is-done');
        expect(ring(host, 0).querySelector('app-icon')).toBeNull();
        expect(ring(host, 0).style.getPropertyValue('--done')).toBe('50');
        expect(Number(ring(host, 1).style.getPropertyValue('--done'))).toBeCloseTo(200 / 3);
        expect(heard(host).slice(0, 2)).toEqual(
          lines(
            '0 of 1 sessions done, and 1 workout of your own',
            '1 of 2 sessions done, and 1 workout of your own',
          ),
        );
      });

      it('names each day in three letters and one, hidden from a screen reader, which hears the whole name (T6, V4)', async () => {
        const { host } = await render();

        const names = days(host).map((item) =>
          item.querySelector<HTMLElement>('.today-week-name')!,
        );
        expect(names).toHaveLength(7);
        for (const name of names) expect(name.getAttribute('aria-hidden')).toBe('true');
        expect(names.map((name) => textOf(name.querySelector('.today-week-short')))).toEqual([
          'Mon',
          'Tue',
          'Wed',
          'Thu',
          'Fri',
          'Sat',
          'Sun',
        ]);
        expect(names.map((name) => textOf(name.querySelector('.today-week-letter')))).toEqual([
          'M',
          'T',
          'W',
          'T',
          'F',
          'S',
          'S',
        ]);
        expect(heard(host)[0]).toBe('Monday: 0 of 1 sessions done');
      });

      it('names a coach’s client’s own workouts in a week with no session', async () => {
        const { host } = await render({ api: weekOf([{}, { ownCompleted: 2 }]) });

        expect(textOf(host.querySelector('.today-week-top [data-own-week]'))).toBe(
          '2 workouts done',
        );
        expect(heard(host).slice(0, 2)).toEqual(lines('No session', '2 workouts done'));
        expect(ring(host, 1).classList).toContain('is-done');
      });
    });
  });
});

describe('ClientToday, the card opens into the player (W7)', () => {
  const html = () => document.documentElement;

  /** A `ViewTransition` for jsdom: the update runs on a microtask, the end is settled by hand. */
  function fakeViewTransition() {
    let settleReady!: () => void;
    let failReady!: (reason: unknown) => void;
    let settleFinished!: () => void;
    const ready = new Promise<void>((resolve, reject) => {
      settleReady = resolve;
      failReady = reject;
    });
    const finished = new Promise<void>((resolve) => {
      settleFinished = resolve;
    });
    const updateCallbackDone = Promise.resolve();
    const transition = {
      ready,
      finished,
      updateCallbackDone,
      types: new Set<string>(),
      skipTransition: vi.fn(() => failReady(new DOMException('skipped', 'AbortError'))),
    };
    const start = vi.fn((update: () => Promise<void> | void) => {
      Promise.resolve()
        .then(update)
        .then(() => settleReady());
      return transition as unknown as ViewTransition;
    });
    return { transition, start, finish: () => settleFinished() };
  }

  function withViewTransitions(start: unknown): void {
    Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true });
  }

  beforeEach(() => preload.mockClear());
  afterEach(() => {
    TestBed.resetTestingModule();
    html().classList.remove(REVEAL_CLASS);
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  /**
   * The dock's plate as Today finds it on the page (UI plan R7.2c): a link to the workout where it reads
   * START or CONTINUE. jsdom would try to follow it, so its own click is stopped after Today's listener.
   */
  function plateOnThePage(href = '/training/today?sessionId=session-b') {
    const host = document.createElement('app-today-plate');
    const link = document.createElement('a');
    link.className = 'plate';
    link.setAttribute('href', href);
    const picture = document.createElement('span');
    picture.className = 'round';
    link.append(picture);
    host.append(link);
    document.body.append(host);
    link.addEventListener('click', (event) => event.preventDefault());
    link.getBoundingClientRect = () =>
      ({ top: 650, left: 151, right: 239, bottom: 738, width: 88, height: 88 }) as DOMRect;
    return { host, link, picture };
  }

  const cardBox = () =>
    ({ top: 300, left: 16, right: 374, bottom: 640, width: 358, height: 340 }) as DOMRect;

  afterEach(() => document.querySelectorAll('app-today-plate').forEach((plate) => plate.remove()));

  it('grows the card into the player: a plain click on the workout’s name navigates once, inside a view transition', async () => {
    const { start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { host } = await render({
      providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const card = host.querySelector<HTMLElement>('.today-card')!;
    card.getBoundingClientRect = cardBox;
    const link = host.querySelector<HTMLAnchorElement>('.today-card a.today-open')!;
    expect(link.textContent?.trim()).toBe('Upper Body — Strength B');

    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));

    expect(start).toHaveBeenCalledTimes(1);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(true);
    expect(html().style.getPropertyValue('--tb-open-top')).toBe('300px');
    expect(html().style.getPropertyValue('--tb-open-left')).toBe('16px');
    await new Promise((resolve) => setTimeout(resolve, 120));
    // Once, inside the transition: RouterLink's own navigation was stopped in the capture phase.
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(link.getAttribute('href'));
    expect(link.getAttribute('href')).toMatch(/^\/training\/today\?sessionId=/);

    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
  });

  it('leaves a modifier click, and a plain click without motion, to RouterLink as before', async () => {
    const { start } = fakeViewTransition();
    withViewTransitions(start);
    const motion = fakeMotion({ allowed: true });
    const { host } = await render({ providers: [provideFakeMotion(motion)] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const link = host.querySelector<HTMLAnchorElement>('.today-card a.today-open')!;
    // jsdom would try to follow the link the browser is left to open; nothing else listens here.
    host.addEventListener('click', (event) => event.preventDefault());

    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
    );
    expect(start).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    motion.allowed.mockReturnValue(false);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(start).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
  });

  it('grows the card into the player for a workout of one’s own just started, once it is (notes plan N9b3)', async () => {
    const { start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { fixture, host, ownApi } = await render({
      ...trainee(),
      day: day(),
      upcoming: nothingAssigned(),
      providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    press(host, 'Start a workout');
    await settle(fixture);
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(ownApi.start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(ownApi.start.mock.invocationCallOrder[0]).toBeLessThan(
      start.mock.invocationCallOrder[0],
    );
    expect(html().classList.contains(REVEAL_CLASS)).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');

    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
  });

  it('grows the card into the player from a workout of one’s own carried on too (notes plan N9b3)', async () => {
    const { start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { host } = await render({
      ...trainee(),
      day: dayWithOwn(ownWorkout()),
      upcoming: nothingAssigned(),
      providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const link = host.querySelector<HTMLAnchorElement>('.today-card a.today-open')!;
    expect(textOf(link)).toBe('Your workout');

    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));

    expect(start).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-1');
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('preloads the player’s chunks when the browser is idle once the reads have settled', async () => {
    await render();

    expect(preload).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(preload).toHaveBeenCalledTimes(1);
  });

  it('preloads at once on a press on the card, and not again when idle', async () => {
    const { host } = await render();

    host
      .querySelector('.today-card .summary')!
      .dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(preload).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(preload).toHaveBeenCalledTimes(1);
  });

  describe('the plate opens the workout through the card’s reveal (UI plan R7.2c)', () => {
    it('grows the day’s card into the player from a plain click on the plate, which navigates once', async () => {
      const { start, finish } = fakeViewTransition();
      withViewTransitions(start);
      const { host } = await render({
        providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
      });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      host.querySelector<HTMLElement>('[data-day-card]')!.getBoundingClientRect = cardBox;
      const plate = plateOnThePage();

      // A tap lands on the plate's picture, inside its link.
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      plate.picture.dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(start).toHaveBeenCalledTimes(1);
      expect(html().classList.contains(REVEAL_CLASS)).toBe(true);
      // The card is in view: the page grows from it, not from the plate.
      expect(html().style.getPropertyValue('--tb-open-top')).toBe('300px');
      expect(html().style.getPropertyValue('--tb-open-left')).toBe('16px');
      expect(html().style.getPropertyValue('--tb-open-radius')).toBe('16px');
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=session-b');

      finish();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
    });

    it('grows from the plate’s own box, its radius in px, when no part of the card is in the window', async () => {
      const { start, finish } = fakeViewTransition();
      withViewTransitions(start);
      const { host } = await render({
        providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
      });
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      host.querySelector<HTMLElement>('[data-day-card]')!.getBoundingClientRect = () =>
        ({ top: -400, left: 16, right: 374, bottom: -60, width: 358, height: 340 }) as DOMRect;
      const plate = plateOnThePage();

      plate.link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      );

      expect(start).toHaveBeenCalledTimes(1);
      // jsdom's window is 1024 x 768.
      expect(html().style.getPropertyValue('--tb-open-top')).toBe('650px');
      expect(html().style.getPropertyValue('--tb-open-left')).toBe('151px');
      expect(html().style.getPropertyValue('--tb-open-right')).toBe('785px');
      expect(html().style.getPropertyValue('--tb-open-bottom')).toBe('30px');
      expect(html().style.getPropertyValue('--tb-open-radius')).toBe('44px');
      await new Promise((resolve) => setTimeout(resolve, 120));
      finish();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it('leaves the plate a plain link: a modifier click, no view transitions, reduced motion or W7 switched off', async () => {
      const { start } = fakeViewTransition();
      withViewTransitions(start);
      const motion = fakeMotion({ allowed: true });
      await render({ providers: [provideFakeMotion(motion)] });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const plate = plateOnThePage();
      const clickPlate = (init: MouseEventInit = {}) => {
        const click = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          button: 0,
          ...init,
        });
        // Registered after Today's own listener: it sees whether Today took the click.
        let leftAlone = true;
        document.addEventListener('click', (event) => (leftAlone = !event.defaultPrevented), {
          capture: true,
          once: true,
        });
        plate.link.dispatchEvent(click);
        return leftAlone;
      };

      for (const init of [
        { ctrlKey: true },
        { metaKey: true },
        { shiftKey: true },
        { button: 1 },
      ]) {
        expect(clickPlate(init)).toBe(true);
      }
      // Reduced motion and `tb-motion-off = W7` both read as the moment not allowed.
      motion.allowed.mockReturnValue(false);
      expect(clickPlate()).toBe(true);
      expect(motion.allowed).toHaveBeenCalledWith('W7');
      motion.allowed.mockReturnValue(true);
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      expect(clickPlate()).toBe(true);

      expect(start).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
    });

    it('leaves the plate alone where it leads to Today: the tick, the quiet plate, TODAY', async () => {
      const { start } = fakeViewTransition();
      withViewTransitions(start);
      await render({ providers: [provideFakeMotion(fakeMotion({ allowed: true }))] });
      const plate = plateOnThePage('/');

      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      plate.link.dispatchEvent(click);

      expect(start).not.toHaveBeenCalled();
    });

    it('preloads the player at once on a press on the plate', async () => {
      await render();
      const plate = plateOnThePage();

      plate.picture.dispatchEvent(new Event('pointerdown', { bubbles: true }));

      expect(preload).toHaveBeenCalledTimes(1);
    });

    it('stops listening once Today is gone', async () => {
      const { start } = fakeViewTransition();
      withViewTransitions(start);
      const { fixture } = await render({
        providers: [provideFakeMotion(fakeMotion({ allowed: true }))],
      });
      const plate = plateOnThePage();
      fixture.destroy();

      plate.link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      );
      plate.link.dispatchEvent(new Event('pointerdown', { bubbles: true }));

      expect(start).not.toHaveBeenCalled();
      expect(preload).not.toHaveBeenCalled();
    });
  });
});

describe('ClientToday, the first draw (W9)', () => {
  afterEach(() => TestBed.resetTestingModule());

  /** Every part asked to rise so far, in order, as tag.class. */
  function risen(motion: ReturnType<typeof fakeMotion>): string[] {
    return (motion.rise.mock.calls as unknown as [Iterable<Element>][]).flatMap(([elements]) =>
      Array.from(elements).map(
        (element) =>
          element.tagName.toLowerCase() +
          (element.className ? '.' + String(element.className).split(' ')[0] : ''),
      ),
    );
  }

  it('rises the greeting at once, then the week, the card and the tiles once drawn, and nothing on a re-read', async () => {
    const motion = fakeMotion({ allowed: true });
    const { fixture, api } = await render({ providers: [provideFakeMotion(motion)] });

    expect((motion.rise.mock.calls as unknown as [unknown, unknown][])[0]?.[1]).toEqual({
      moment: 'W9',
      from: 14,
      duration: 450,
      stagger: 50,
    });
    expect(risen(motion)).toEqual([
      'header.today-header',
      'section.today-week',
      'section.today-card',
      'app-today-also',
      'app-today-coach-message',
    ]);

    const calls = motion.rise.mock.calls.length;
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(motion.rise).toHaveBeenCalledTimes(calls);
  });

  it('rises the week, the card and the tiles again for another workspace, the greeting staying put', async () => {
    const motion = fakeMotion({ allowed: true });
    const { fixture, tenant } = await render({ providers: [provideFakeMotion(motion)] });
    const before = risen(motion);

    tenant.set('tenant-2');
    await settle(fixture);
    expect(risen(motion)).toEqual([
      ...before,
      'section.today-week',
      'section.today-card',
      'app-today-also',
      'app-today-coach-message',
    ]);
  });
});

describe('ClientToday, read again quietly (trainee fix plan T6, X5)', () => {
  const NOW = new Date('2026-09-20T07:00:00Z');
  let visibility: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(Document.prototype, 'visibilityState', 'get').mockImplementation(() => visibility);
    // Only the clock and the beat are faked: settle() still waits on a real timeout.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
  });
  afterEach(() => {
    // The page goes first, so its beat is cleared on the clock that set it.
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const pass = (ms: number) => vi.advanceTimersByTime(ms);
  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  /** How often each of Today's three reads was asked. */
  const reads = (api: Awaited<ReturnType<typeof render>>['api']) => [
    api.getMyTrainingToday.mock.calls.length,
    api.getMyUpcomingTraining.mock.calls.length,
    api.getMyTrainingWeek.mock.calls.length,
  ];
  /** Monday 21 Sep 2026's week as the server answers it: its first session already done. */
  const mondaysWeek = () => ({
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-09-21',
    weekStart: '2026-09-21',
    days: [0, 1, 2, 3, 4, 5, 6].map((offset) => ({
      date: `2026-09-${21 + offset}`,
      scheduled: offset === 0 ? 1 : 0,
      completed: offset === 0 ? 1 : 0,
    })),
  });
  /** The next day, its week and what is coming as the server answers them once the night has passed. */
  const nextDay = () => ({
    getMyTrainingToday: vi
      .fn()
      .mockReturnValueOnce(of(day([workout()])))
      .mockReturnValue(of({ ...day([workout()]), localDate: '2026-09-21' })),
    getMyUpcomingTraining: vi
      .fn()
      .mockReturnValueOnce(of(upcoming()))
      .mockReturnValue(
        of(
          upcoming({
            localDate: '2026-09-21',
            todayCoverage: {
              activeBlock: {
                id: 'block-1',
                name: 'Upper-Body Strength v3',
                weekNumber: 5,
                weekCount: 8,
                isCurrentWeekPublished: true,
              },
              nextBlockStartDate: null,
            },
          }),
        ),
      ),
    getMyTrainingWeek: vi
      .fn()
      .mockReturnValueOnce(of(trainingWeek([{}, {}, {}, {}, {}, {}, { scheduled: 1 }])))
      .mockReturnValue(of(mondaysWeek())),
  });
  const todayInWeek = (host: HTMLElement) =>
    [...host.querySelectorAll('.today-week-days li')].findIndex((item) =>
      item.classList.contains('is-today'),
    );

  it('reads the day, what is coming and the week again when the page is shown a minute after its last read', async () => {
    const { fixture, host, api, read } = await render({ api: nextDay() });
    expect(reads(api)).toEqual([1, 1, 1]);
    expect(read()).toContain('Sunday 20 September');
    expect(read()).toContain('Week 4 of 8');
    expect(todayInWeek(host)).toBe(6);
    const focused = document.activeElement;

    show('hidden');
    pass(8 * 60 * 60_000);
    // Hidden, the beat asks nothing.
    expect(reads(api)).toEqual([1, 1, 1]);
    show('visible');
    await settle(fixture);

    expect(reads(api)).toEqual([2, 2, 2]);
    expect(read()).toContain('Monday 21 September');
    expect(read()).not.toContain('Sunday 20 September');
    // What is coming and the week are drawn too: the new block week, and Monday's week with its session done.
    expect(read()).toContain('Week 5 of 8');
    expect(todayInWeek(host)).toBe(0);
    expect(host.querySelector('.today-week-top span')?.textContent?.trim()).toBe(
      '1 of 1 sessions done',
    );
    expect(host.querySelector('.today-week-days li .today-week-ring')?.classList).toContain(
      'is-done',
    );
    // Quietly: nothing drawn as loading, and focus where it was.
    expect(host.querySelector('.today-skeleton, .today-waiting')).toBeNull();
    expect(document.activeElement).toBe(focused);
  });

  it('keeps what is shown while the read is out, with no skeleton', async () => {
    const later = new Subject<ClientTrainingDayResult>();
    const { fixture, host, api } = await render({
      api: {
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(of(day([workout()])))
          .mockReturnValue(later),
      },
    });
    const card = host.querySelector('.today-card');
    const week = host.querySelector('.today-week');
    expect(card).not.toBeNull();

    pass(2 * 60_000);
    show('visible');
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(host.querySelector('.today-skeleton, .today-waiting, .today-week-skeleton')).toBeNull();
    expect(host.querySelector('.today-card')).toBe(card);
    expect(host.querySelector('.today-week')).toBe(week);

    later.next(day([workout()]));
    later.complete();
    await settle(fixture);
    expect(host.querySelector('.today-card')).toBe(card);
  });

  it('asks nothing when the page is shown again within a minute of its last read', async () => {
    const { fixture, api } = await render();

    show('hidden');
    pass(50_000);
    show('visible');
    await settle(fixture);

    expect(reads(api)).toEqual([1, 1, 1]);
  });

  it('reads again when the page comes back from the back-forward cache, never on a first show', async () => {
    const { fixture, api } = await render();
    pass(5 * 60_000);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await settle(fixture);
    expect(reads(api)).toEqual([1, 1, 1]);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await settle(fixture);
    expect(reads(api)).toEqual([2, 2, 2]);
  });

  it('reads again every 15 minutes while the page is in view, and not while it is hidden', async () => {
    const { fixture, api } = await render();

    pass(14 * 60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([1, 1, 1]);
    // On the 15th minute, not the 16th, and every 15 minutes from there.
    pass(60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([2, 2, 2]);
    pass(14 * 60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([2, 2, 2]);
    pass(60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([3, 3, 3]);

    // Hidden from here: a whole hour of beats asks nothing, however long since the last read.
    visibility = 'hidden';
    pass(60 * 60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([3, 3, 3]);
  });

  it('keeps what is shown, and says nothing, when a quiet read fails', async () => {
    const failing = () => throwError(() => new HttpErrorResponse({ status: 503 }));
    const { fixture, host, api, read } = await render({
      api: {
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(of(day([workout()])))
          .mockImplementation(failing),
        getMyTrainingWeek: vi
          .fn()
          .mockReturnValueOnce(
            of({
              isAllowed: true,
              accessReason: 'Granted',
              localDate: '2026-09-21',
              weekStart: '2026-09-21',
              days: [0, 1, 2, 3, 4, 5, 6].map((offset) => ({
                date: `2026-09-${21 + offset}`,
                scheduled: offset === 0 ? 1 : 0,
                completed: 0,
              })),
            }),
          )
          .mockImplementation(failing),
      },
    });
    const before = read();

    pass(2 * 60_000);
    show('visible');
    await settle(fixture);

    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(api.getMyTrainingWeek).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(read()).not.toContain('Couldn’t load');
    expect(host.querySelectorAll('.today-week-days li')).toHaveLength(7);
    expect(read()).toBe(before);
    // A read that failed entirely is not counted: once 15 minutes have passed since the last answer,
    // each minute's beat asks again until one comes.
    pass(12 * 60_000);
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    pass(60_000);
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(3);
    pass(60_000);
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(4);
  });

  it('never reads again while a workout of one’s own is starting', async () => {
    const answer = new Subject<OwnWorkoutView>();
    const { fixture, host, api } = await render({
      ...trainee(),
      day: day(),
      upcoming: nothingAssigned(),
      ownApi: { start: vi.fn(() => answer) },
    });
    press(host, 'Start a workout');
    await settle(fixture);
    pass(20 * 60_000);
    show('visible');
    await settle(fixture);

    expect(reads(api)).toEqual([1, 1, 1]);
    expect(host.querySelector('button[data-start-own]')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('never reads again while the card is opening into the player', async () => {
    const { fixture, api } = await render();
    document.documentElement.classList.add(REVEAL_CLASS);
    try {
      pass(20 * 60_000);
      show('visible');
      await settle(fixture);
      expect(reads(api)).toEqual([1, 1, 1]);
    } finally {
      document.documentElement.classList.remove(REVEAL_CLASS);
    }
  });

  it('leaves the card and its week as they are while focus is inside it, and reads them once focus leaves', async () => {
    const { fixture, host, api, read } = await render({ api: nextDay() });
    const link = host.querySelector<HTMLElement>('.today-card a, .today-card button')!;
    link.focus();

    pass(2 * 60_000);
    show('visible');
    await settle(fixture);

    // Read, but nothing rebuilt under the person's focus, and the strip never a day ahead of the heading.
    expect(reads(api)).toEqual([2, 2, 2]);
    expect(document.activeElement).toBe(link);
    expect(read()).toContain('Sunday 20 September');
    expect(todayInWeek(host)).toBe(6);
    // While focus stays there, the beat waits rather than ask again each minute.
    pass(30 * 60_000);
    await settle(fixture);
    expect(reads(api)).toEqual([2, 2, 2]);

    // Focus leaves the card: the held day is read again and drawn, its week with it.
    link.blur();
    await settle(fixture);
    expect(reads(api)).toEqual([3, 3, 3]);
    expect(read()).toContain('Monday 21 September');
    expect(todayInWeek(host)).toBe(0);
  });

  it('draws the new day while focus is on the card’s heading, whose new card’s heading takes focus over', async () => {
    const { fixture, host, api, read } = await render({
      api: {
        ...nextDay(),
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(of(day([workout()])))
          .mockReturnValue(of({ ...day(), localDate: '2026-09-21' })),
      },
    });
    // Where the page itself puts focus (the first run's end, Try again): never a reason to wait.
    const before = host.querySelector<HTMLElement>('#today-training-heading')!;
    before.focus();

    pass(2 * 60_000);
    show('visible');
    await settle(fixture);

    expect(reads(api)).toEqual([2, 2, 2]);
    expect(read()).toContain('Monday 21 September');
    const heading = host.querySelector<HTMLElement>('#today-training-heading')!;
    expect(heading).not.toBe(before);
    expect(heading.textContent).toContain('Rest day');
    expect(document.activeElement).toBe(heading);
  });

  it('drops a quiet read that a Try again overtook, which keeps its own answer', async () => {
    const quiet = new Subject<ClientTrainingDayResult>();
    const { fixture, host, api, read } = await render({
      api: {
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(of(day([workout()])))
          .mockReturnValueOnce(quiet)
          .mockReturnValue(of({ ...day([workout()]), localDate: '2026-09-21' })),
        getMyUpcomingTraining: vi.fn(() => of(upcoming({ localDate: '2026-09-21' }))),
      },
    });
    pass(2 * 60_000);
    show('visible');
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);

    // The day's own read runs meanwhile (as Try again or a start's re-read does), then the quiet one lands.
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    await settle(fixture);
    quiet.next(day([workout()]));
    quiet.complete();
    await settle(fixture);

    expect(read()).toContain('Monday 21 September');
    expect(host.querySelector('.today-skeleton')).toBeNull();
  });

  it('asks nothing once the page has gone', async () => {
    const { fixture, api } = await render();
    fixture.destroy();

    pass(20 * 60_000);
    show('visible');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await Promise.resolve();

    expect(reads(api)).toEqual([1, 1, 1]);
  });
});

describe('ClientToday hands its day to the day’s store (UI plan R7.2a)', () => {
  const NOW = new Date('2026-09-20T07:00:00Z');
  let visibility: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(Document.prototype, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const show = () => {
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('hands over what its card draws, in the frame the card is drawn', async () => {
    const { host } = await render();
    const days = TestBed.inject(ClientDayStore);

    expect(host.querySelector('.today-card')?.textContent).toContain('Upper Body — Strength B');
    expect(days.status()).toBe('known');
    expect(days.day()).toEqual({
      localDate: TODAY,
      kind: 'scheduled',
      sessionId: 'session-b',
      name: 'Upper Body — Strength B',
      setsLogged: 0,
      sets: 10,
      markedDone: false,
      // A coach's client's day read carries no `week`: no facts for the plate (CX14c).
      nextOn: null,
      weekDoneToday: false,
      trainedBefore: false,
      stillHere: false,
    });
  });

  it('hands over the day’s facts with a trainee’s card: the next session’s day, the week done, an earlier workout (CX14c)', async () => {
    await render({
      day: {
        ...day(),
        week: { trainedToday: 1, trainedBeforeToday: true, weekDoneOn: TODAY },
      },
      upcoming: upcoming({
        nextSession: { sessionId: 'session-c', date: '2026-09-23', name: 'Lower B' },
      }),
    });

    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      localDate: TODAY,
      kind: 'rest-day',
      nextOn: '2026-09-23',
      weekDoneToday: true,
      trainedBefore: true,
      // The day read's `trainedToday` marks the day as the week's read does (B21).
      markedDone: true,
    });
  });

  it('hands over nothing while the card is first read, then "not known" when the day could not be read', async () => {
    const reply = new Subject<ClientTrainingDayResult>();
    const { fixture } = await render({ api: { getMyTrainingToday: vi.fn(() => reply) } });
    const days = TestBed.inject(ClientDayStore);
    expect(days.day()).toBeNull();
    expect(days.status()).toBe('idle');

    reply.error(new HttpErrorResponse({ status: 500 }));
    await settle(fixture);
    expect(days.day()).toBeNull();
    expect(days.status()).toBe('failed');
  });

  it('keeps the day while the card reads it again, then takes what the card draws next', async () => {
    const later = new Subject<ClientTrainingDayResult>();
    const { fixture } = await render({
      api: {
        getMyTrainingToday: vi
          .fn()
          .mockReturnValueOnce(of(day([workout()])))
          .mockReturnValue(later),
      },
    });
    const days = TestBed.inject(ClientDayStore);

    vi.advanceTimersByTime(2 * 60_000);
    show();
    await settle(fixture);
    expect(days.day()).toMatchObject({ kind: 'scheduled', setsLogged: 0 });

    const set = (isCompleted: boolean) => ({ isCompleted });
    later.next(
      day([
        workout({
          workoutExecutionId: 'run-1',
          executionVersion: 1,
          status: 'InProgress',
          exercises: [{ sets: [set(true), set(false)] }] as never,
        }),
      ]),
    );
    later.complete();
    await settle(fixture);
    expect(days.day()).toMatchObject({
      kind: 'in-progress',
      sessionId: 'session-b',
      setsLogged: 1,
      sets: 2,
    });
  });

  it('marks the day done by the week’s read', async () => {
    await render({
      day: day([workout({ workoutExecutionId: 'run-1', status: 'Completed' })]),
      api: {
        getMyTrainingWeek: vi.fn(() =>
          of(trainingWeek([{}, {}, {}, {}, {}, {}, { scheduled: 1, completed: 1 }])),
        ),
      },
    });

    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      localDate: TODAY,
      kind: 'completed',
      markedDone: true,
    });
  });

  it('leaves what it handed over in the store when the page goes', async () => {
    const { fixture } = await render();
    fixture.destroy();

    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      kind: 'scheduled',
      sessionId: 'session-b',
    });
  });
});

/** UI plan R7.2b, §5 M0 "How it arrives": the plate's look on Today comes with the card, never before. */
describe('ClientToday and the plate’s arrival (UI plan R7.2b)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('with nothing kept, hands the store nothing until the card is drawn, then the card’s day in that frame', async () => {
    const week = new Subject<ReturnType<typeof trainingWeek>>();
    const { fixture, host } = await render({ api: { getMyTrainingWeek: vi.fn(() => week) } });
    const days = TestBed.inject(ClientDayStore);
    // The day and the upcoming read have answered; the week has not, so the card is not drawn.
    expect(host.querySelector('.today-card h2')).toBeNull();
    expect(days.day()).toBeNull();
    expect(days.status()).toBe('idle');

    week.next(trainingWeek([{}, {}, {}, {}, {}, {}, {}]));
    week.complete();
    await settle(fixture);
    expect(host.querySelector('.today-card')?.textContent).toContain('Upper Body — Strength B');
    expect(days.day()).toMatchObject({ kind: 'scheduled', sessionId: 'session-b' });
  });

  it('with a day kept, the store keeps it until the card is drawn, and the card’s day replaces it', async () => {
    const week = new Subject<ReturnType<typeof trainingWeek>>();
    const { fixture, host } = await render({
      api: { getMyTrainingWeek: vi.fn(() => week) },
    });
    const days = TestBed.inject(ClientDayStore);
    // As a move from another page leaves it: a day the store read itself, a rest day.
    days.fromToday({ kind: 'rest-day', next: null, stillHere: null }, TODAY, false);
    await settle(fixture);
    expect(host.querySelector('.today-card h2')).toBeNull();
    expect(days.day()).toMatchObject({ kind: 'rest-day' });

    week.next(trainingWeek([{}, {}, {}, {}, {}, {}, {}]));
    week.complete();
    await settle(fixture);
    expect(days.day()).toMatchObject({ kind: 'scheduled', sessionId: 'session-b' });
  });

  it('asks for the day and the upcoming week once each with the dock’s store on the page', async () => {
    const getMyTrainingToday = vi.fn(() => of(day([workout()])));
    const getMyUpcomingTraining = vi.fn(() => of(upcoming()));
    const { fixture } = await render({ api: { getMyTrainingToday, getMyUpcomingTraining } });
    // The dock tells the store Today is the page: the store reads nothing of its own.
    TestBed.inject(ClientDayStore).visit(true);
    await settle(fixture);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
    expect(getMyUpcomingTraining).toHaveBeenCalledTimes(1);
  });
});

// ---------- a self-directed trainee's plan on Today (trainee fix plan CX02b, items 3 and 4) ----------

describe('ClientToday: the plan line and the Pro card (trainee fix plan CX02b)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const ownPlan = (fields: Record<string, unknown> = {}) => ({
    id: 'pro',
    name: 'Pro+ Programs',
    optionLabel: '4 weeks',
    description: null,
    startDate: '2026-09-14',
    lastDay: '2026-10-11',
    cancelledOn: null,
    status: 'Active',
    features: ['Training'],
    houseTier: 'ProPlus',
    ...fields,
  });
  const plans = (...items: ReturnType<typeof ownPlan>[]) =>
    vi.fn(() => of({ today: '2026-09-21', plans: items, coachName: null }));
  const onPro = (api: Record<string, unknown> = {}) =>
    trainee({
      getSelfProfile: vi.fn(() =>
        of(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' })),
      ),
      ...api,
    });
  const line = (host: HTMLElement) => host.querySelector('.today-below [data-plan-line]');
  const start = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>('.today-card button[data-start-own]')!;

  it('says a trainee’s running plan in a line under the day’s card that opens Membership', async () => {
    const { host } = await render({ ...trainee({ getOwnPlans: plans(ownPlan()) }) });

    expect(textOf(line(host))).toBe('Pro runs until Sun 11 Oct.');
    expect(line(host)!.querySelector('a')!.getAttribute('href')).toBe('/plan');
    expect(host.querySelector('[data-offer]')).toBeNull();
  });

  it('says an open ask before any plan, as Membership says it', async () => {
    const asked = (state: 'Asked' | 'MoneySent', placeOpen: boolean | null = null) =>
      vi.fn(() =>
        of(
          toHousePlans({
            ...NO_HOUSE_PLANS,
            asks: [
              {
                id: 'ask-1',
                offerId: 'offer-max',
                tier: state === 'Asked' && placeOpen === false ? 'Max' : 'ProPlus',
                planName: 'Pro+ Programs',
                optionLabel: '4 weeks',
                priceAmount: 47.5,
                priceCurrency: 'USD',
                durationCount: 4,
                durationUnit: 'Week',
                askedOn: '2026-09-20',
                state,
                moneySent: null,
                outcome: null,
                placeOpen,
              },
            ],
          }),
        ),
      );
    const waiting = await render({
      ...trainee({ getOwnPlans: plans(ownPlan()) }),
      housePlans: asked('Asked'),
    });
    expect(textOf(line(waiting.host))).toBe('Your ask for Pro is waiting for your payment.');
    TestBed.resetTestingModule();

    const sent = await render({ ...trainee(), housePlans: asked('MoneySent') });
    expect(textOf(line(sent.host))).toBe(
      'You told TB Gym you paid for Pro. It’s booked once the money is there.',
    );
    TestBed.resetTestingModule();

    const inLine = await render({ ...maxTrainee(), housePlans: asked('Asked', false) });
    expect(textOf(line(inLine.host))).toBe('Your ask for Max is waiting for a place.');
  });

  it('says when the next plan starts, and nothing once the plans have ended or while one is paused', async () => {
    const next = await render({
      ...trainee({ getOwnPlans: plans(ownPlan({ status: 'Upcoming', startDate: '2026-10-02' })) }),
    });
    expect(textOf(line(next.host))).toBe('Your next plan starts Fri 2 Oct.');
    TestBed.resetTestingModule();

    const over = await render({
      ...trainee({ getOwnPlans: plans(ownPlan({ status: 'Expired', lastDay: '2026-09-10' })) }),
    });
    expect(line(over.host)).toBeNull();
    expect(over.host.querySelector('app-today-plan-line')!.classList).toContain('today-plan-none');
    TestBed.resetTestingModule();

    const paused = await render({
      ...trainee({
        getOwnPlans: plans(
          ownPlan({ status: 'Paused' }),
          ownPlan({ id: 'next', status: 'Upcoming', startDate: '2026-10-12' }),
        ),
      }),
    });
    expect(line(paused.host)).toBeNull();
  });

  it('shows nothing when a read fails', async () => {
    const { host } = await render({
      ...trainee({ getOwnPlans: plans(ownPlan()) }),
      housePlans: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
    });

    expect(line(host)).toBeNull();
    // Below the card still draws.
    expect(host.querySelector('.today-below--waiting')).toBeNull();
  });

  it('never reads any of the three for a coach’s client', async () => {
    const housePlans = vi.fn(() => of(toHousePlans(NO_HOUSE_PLANS)));
    const { host, api, offersApi } = await render({ housePlans });

    expect(host.querySelector('app-today-plan-line')).toBeNull();
    expect(housePlans).not.toHaveBeenCalled();
    expect(api.getOwnPlans).not.toHaveBeenCalled();
    expect(offersApi.offers).not.toHaveBeenCalled();
    expect(host.querySelector('[data-offer]')).toBeNull();
  });

  /** The server's Pro-on offer (CX21a), Pro until Sun 11 Oct. */
  const proOn = () => vi.fn(() => of(toTodayOffer(offersView(proOnOfferView()))));

  it('offers TB Gym’s programs on Pro with no program as the server’s Pro-on offer, holding the filled button while Start steps back (CX21b1)', async () => {
    const { host, offersApi } = await render({
      ...onPro({ getOwnPlans: plans(ownPlan()) }),
      offers: proOn(),
      day: day(),
      upcoming: nothingAssigned(),
    });

    expect(offersApi.offers).toHaveBeenCalledTimes(1);
    const card = host.querySelector('[data-offer="ProOn"]')!;
    expect(textOf(card.querySelector('.label'))).toBe('TB Gym offer');
    expect(textOf(card.querySelector('h2'))).toBe('Pro is on until Sun 11 Oct.');
    const choose = card.querySelector<HTMLAnchorElement>('a[data-offer-link]')!;
    expect(textOf(choose)).toBe('Choose your program');
    expect(choose.getAttribute('href')).toBe('/training/house-programs');
    expect(choose.classList).toContain('tb-button--filled');
    // One filled button a page: Start a workout is outlined while the card shows.
    expect(start(host).classList).toContain('tb-button--outlined');
    expect(start(host).classList).not.toContain('tb-button--filled');
    // The line names only an ask or a next plan beside the card: no "runs until".
    expect(line(host)).toBeNull();
  });

  it('names a next plan beside the Pro-on card', async () => {
    const { host } = await render({
      ...onPro({
        getOwnPlans: plans(
          ownPlan(),
          ownPlan({ id: 'max', houseTier: 'Max', status: 'Upcoming', startDate: '2026-10-12' }),
        ),
      }),
      offers: proOn(),
      day: day(),
      upcoming: nothingAssigned(),
    });

    expect(host.querySelector('[data-offer="ProOn"]')).not.toBeNull();
    expect(textOf(line(host))).toBe('Your next plan starts Mon 12 Oct.');
  });

  it('keeps Start a workout filled with no Pro-on card: no offer, on Max, or with a program', async () => {
    const free = await render({
      ...trainee({ getOwnPlans: plans() }),
      day: day(),
      upcoming: nothingAssigned(),
    });
    expect(free.host.querySelector('[data-offer]')).toBeNull();
    expect(start(free.host).classList).toContain('tb-button--filled');
    TestBed.resetTestingModule();

    // On Max the read is made as the plans are, and whatever it says, no card shows (L258).
    const max = await render({
      ...maxTrainee({
        getSelfProfile: vi.fn(() =>
          of(
            finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'ProPlus' }),
          ),
        ),
        getOwnPlans: plans(ownPlan()),
      }),
      offers: proOn(),
      day: day(),
      upcoming: nothingAssigned(),
    });
    expect(max.offersApi.offers).toHaveBeenCalledTimes(1);
    expect(max.host.querySelector('[data-offer]')).toBeNull();
    TestBed.resetTestingModule();

    // A Pro trainee with a workout to do today has no start card, so no card, and the line says the plan.
    const busy = await render({ ...onPro({ getOwnPlans: plans(ownPlan()) }), offers: proOn() });
    expect(busy.host.querySelector('[data-offer]')).toBeNull();
    expect(textOf(line(busy.host))).toBe('Pro runs until Sun 11 Oct.');
  });

  it('offers TB Gym’s programs beside the free starter too, outlined while the plate’s START holds the page (CX14b, L89)', async () => {
    const due = await render({
      ...onPro({ getOwnPlans: plans(ownPlan()) }),
      offers: proOn(),
      day: starterDayRead({ due: starterDue() }),
      upcoming: starterUpcoming(),
    });
    const choose = (host: HTMLElement) =>
      host.querySelector<HTMLAnchorElement>('[data-offer="ProOn"] a[data-offer-link]')!;
    expect(choose(due.host).classList).toContain('tb-button--outlined');
    expect(choose(due.host).classList).not.toContain('tb-button--filled');
    TestBed.resetTestingModule();

    const rest = await render({
      ...onPro({ getOwnPlans: plans(ownPlan()) }),
      offers: proOn(),
      day: starterDayRead({
        next: starterSession({ day: '2026-09-23' }),
        firstDoneOn: '2026-09-17',
      }),
      upcoming: starterUpcoming(),
    });
    expect(choose(rest.host).classList).toContain('tb-button--filled');
    TestBed.resetTestingModule();

    // Not on Free with no offer, beside the starter either.
    const free = await render({
      ...trainee({ getOwnPlans: plans() }),
      day: starterDayRead({ due: starterDue() }),
      upcoming: starterUpcoming(),
    });
    expect(free.host.querySelector('[data-offer]')).toBeNull();
  });
});

// ---------- Today is the week (trainee fix plan CX14b1) ----------

describe('ClientToday: one ask (the trainee fix plan’s CX14d item 4)', () => {
  afterEach(() => TestBed.resetTestingModule());

  /** The browser offers to install the app, as the install card's specs fake it. */
  const installable = () => ({
    provide: InstallPrompt,
    useValue: {
      offer: signal<InstallOffer>('prompt'),
      bannerOffer: signal<InstallOffer>('prompt'),
      install: vi.fn(),
      dismissBanner: vi.fn(),
    },
  });
  const proPlan = vi.fn(() =>
    of({
      today: '2026-09-21',
      plans: [
        {
          id: 'pro',
          name: 'Pro+ Programs',
          optionLabel: '4 weeks',
          description: null,
          startDate: '2026-09-14',
          lastDay: '2026-10-11',
          cancelledOn: null,
          status: 'Active',
          features: ['Training'],
          houseTier: 'ProPlus',
        },
      ],
      coachName: null,
    }),
  );
  const banner = (host: HTMLElement) => host.querySelector('app-install-card section.install');
  const start = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>('.today-card button[data-start-own]')!;
  /** The house's plans with Pro on sale (asks open): the starter's offer and a stall can say a price. */
  const onSale = () => vi.fn(() => of(toHousePlans(housePlansView())));
  /** The offers read answering this one offer (CX21a), mapped as the API maps it. */
  const offerOf = (view: Parameters<typeof offersView>[0]) =>
    vi.fn(() => of(toTodayOffer(offersView(view))));

  it('shows the Pro-on offer first, no install banner beside it, and Start a workout steps back (CX21b1, L261, CX29b2)', async () => {
    const { host } = await render({
      ...trainee({
        getSelfProfile: vi.fn(() =>
          of(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' })),
        ),
        getOwnPlans: proPlan,
      }),
      offers: offerOf(proOnOfferView()),
      day: day(),
      upcoming: nothingAssigned(),
      providers: [installable()],
    });

    expect(host.querySelector('[data-offer="ProOn"]')).not.toBeNull();
    expect(banner(host)).toBeNull();
    expect(start(host).classList).toContain('tb-button--outlined');
  });

  it('shows the starter’s offer or a stall in the ask’s place, no banner, and Start a workout stays filled', async () => {
    for (const [view, kind] of [
      [afterStarterOfferView(), 'AfterStarter'],
      [stallOfferView(), 'Stall'],
    ] as const) {
      const { host } = await render({
        ...trainee(),
        offers: offerOf(view),
        housePlans: onSale(),
        day: day(),
        upcoming: nothingAssigned(),
        providers: [installable()],
      });

      const card = host.querySelector(`[data-offer="${kind}"]`)!;
      expect(card).not.toBeNull();
      expect(banner(host)).toBeNull();
      expect(start(host).classList).toContain('tb-button--filled');
      // Under the day's card, ahead of Also today: the one ask.
      const dayCard = host.querySelector('section.today-card')!;
      expect(dayCard.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const also = host.querySelector('.today-below app-today-also')!;
      expect(card.compareDocumentPosition(also) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      TestBed.resetTestingModule();
    }
  });

  it('holds the starter’s offer and a stall back with no Pro option on sale or the plans unread: the slot stays empty (L265, CX29b2)', async () => {
    for (const housePlans of [
      vi.fn(() => of(toHousePlans(NO_HOUSE_PLANS))),
      vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
    ]) {
      const { host } = await render({
        ...trainee(),
        offers: offerOf(afterStarterOfferView()),
        housePlans,
        day: day(),
        upcoming: nothingAssigned(),
        providers: [installable()],
      });
      expect(host.querySelector('[data-offer]')).toBeNull();
      expect(banner(host)).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('takes the card away on “Not interested” and moves the focus to the day’s card; no banner takes the slot (L267, CX29b2)', async () => {
    const { fixture, host, offersApi, api } = await render({
      ...trainee(),
      offers: offerOf(stallOfferView()),
      housePlans: onSale(),
      day: day(),
      upcoming: nothingAssigned(),
      providers: [installable()],
    });

    press(host.querySelector<HTMLElement>('[data-offer="Stall"]')!, 'Not interested');
    await settle(fixture);
    await settle(fixture);
    expect(offersApi.notInterested).toHaveBeenCalledExactlyOnceWith('Stall', BENCH_ID);
    expect(host.querySelector('[data-offer]')).toBeNull();
    expect(banner(host)).toBeNull();
    expect(document.activeElement?.id).toBe('today-training-heading');
    // A 204: the day is not read again.
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
  });

  it('reads the day again when the offer was no longer theirs to answer', async () => {
    const { fixture, host, api } = await render({
      ...trainee(),
      offers: offerOf(stallOfferView()),
      notInterested: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
      housePlans: onSale(),
      day: day(),
      upcoming: nothingAssigned(),
    });

    press(host.querySelector<HTMLElement>('[data-offer="Stall"]')!, 'Not interested');
    await settle(fixture);
    await settle(fixture);
    expect(host.querySelector('[data-offer]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
  });

  it('shows no offer beside a workout in progress (L268)', async () => {
    const { host, offersApi } = await render({
      ...trainee(),
      offers: offerOf(stallOfferView()),
      housePlans: onSale(),
      day: dayWithOwn(ownWorkout()),
      upcoming: nothingAssigned(),
    });

    expect(host.querySelector('section.today-card a.today-open')).not.toBeNull();
    expect(offersApi.offers).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-offer]')).toBeNull();
  });

  it('offers no install in TB Gym’s own space, where the browser could install: it moved to the first finish (CX29b2, L422)', async () => {
    const { host } = await render({
      ...trainee({
        getOwnPlans: vi.fn(() => of({ today: '2026-09-21', plans: [], coachName: null })),
      }),
      day: day(),
      upcoming: nothingAssigned(),
      providers: [installable()],
    });

    expect(host.querySelector('[data-offer]')).toBeNull();
    expect(host.querySelector('[data-fasting-ask]')).toBeNull();
    expect(banner(host)).toBeNull();
    expect(host.querySelectorAll('app-install-card')).toHaveLength(0);
    // What follows the day's card is as built: Also today under it.
    expect(host.querySelector('.today-below app-today-also')).not.toBeNull();
  });

  it('keeps a coach’s client’s banner at the page’s foot, as before', async () => {
    const { host } = await render({ providers: [installable()] });

    const ask = banner(host)!;
    expect(ask).not.toBeNull();
    expect(host.querySelectorAll('app-install-card')).toHaveLength(1);
    expect(host.querySelector('.today-below')!.contains(ask)).toBe(false);
  });
});

describe('ClientToday: TB Gym’s starter on Today, and a program’s session still here (trainee fix plan CX14b)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const RAMI: HouseCoachCardView = { firstName: 'Rami', lineOne: null, lineTwo: null };
  const card = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;
  const heading = (host: HTMLElement) => card(host).querySelector<HTMLElement>('h2')!;
  const quote = (host: HTMLElement) => textOf(host.querySelector('[data-coach-line] blockquote'));
  const label = (host: HTMLElement) => textOf(host.querySelector('[data-coach-line] figcaption'));
  const dayB = starterSession({
    sessionId: 'starter-b',
    letter: 'B',
    name: 'Day B',
    day: '2026-09-23',
  });
  /** A trainee of the house who follows the starter, whom no program covers, on the house week of Mon 14 Sep. */
  const starterOf = (
    read: ClientTrainingDayResult,
    extra: Omit<Parameters<typeof render>[0] & object, 'day' | 'upcoming'> = {},
  ) =>
    render({
      ...trainee({ getMyTrainingWeek: vi.fn(() => of(trainingWeek())) }),
      houseCoach: RAMI,
      ...extra,
      day: read,
      upcoming: starterUpcoming(),
    });

  it('names the session due as a link to its page, with its minutes, its moves and their last time, under {Coach}’s first line', async () => {
    const { host, coachRead } = await starterOf(starterDayRead({ due: starterDue() }));

    expect(card(host).classList).toContain('today-card--hero');
    expect(textOf(heading(host))).toBe('Today · Day A');
    expect(heading(host).querySelector('a')!.getAttribute('href')).toBe(
      '/training/house-sessions/starter-a',
    );
    expect(textOf(card(host).querySelector('.summary'))).toBe('about 35 minutes');
    const moves = card(host).querySelector('ul.starter-moves')!;
    expect(moves.getAttribute('aria-label')).toBe('This session’s moves');
    expect(Array.from(moves.querySelectorAll('.starter-move')).map(textOf)).toEqual([
      'Goblet squat · 2 × 10',
      'Push-up · 2 × 6–12',
    ]);
    expect(Array.from(moves.querySelectorAll('.starter-last')).map(textOf)).toEqual([
      'last time 8 kg × 10',
      'first time',
    ]);
    expect(textOf(card(host).querySelector('.hint'))).toBe(
      'Nothing is recorded until you start the workout.',
    );
    expect(quote(host)).toBe('Twice a week is enough to start.');
    expect(label(host)).toBe('— Rami, to everyone starting out');
    expect(coachRead).toHaveBeenCalledTimes(1);
    expect(coachRead).toHaveBeenCalledWith('/api/house/coach', { observe: 'response' });
    // The plate's START is the day's one button: no own workout offered beside a session due.
    expect(host.querySelector('[data-starter-own]')).toBeNull();
    expect(card(host).querySelector('button')).toBeNull();
    // The store keeps the session the plate opens.
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      kind: 'starter-due',
      sessionId: 'starter-a',
      name: 'Day A',
    });
  });

  it('says a session still here by its day, with no count, no moves and no word of a miss (R11)', async () => {
    const { host, read } = await starterOf(
      starterDayRead({ due: starterDue({ stillHere: true, day: '2026-09-17' }) }),
    );

    expect(textOf(card(host).querySelector('[data-starter-still-here]'))).toBe(
      'Thursday’s session is still here.',
    );
    expect(textOf(heading(host))).toBe('Day A');
    expect(heading(host).querySelector('a')!.getAttribute('href')).toBe(
      '/training/house-sessions/starter-a',
    );
    expect(card(host).querySelector('.starter-moves')).toBeNull();
    expect(read()).not.toMatch(/miss|late|behind|overdue/i);
  });

  it('says a session done today and the next one, then the whole week done with {Coach}’s week-one line', async () => {
    const done = await starterOf(
      starterDayRead({
        doneToday: starterSession(),
        next: dayB,
        weekDoneCount: 1,
        doneCount: 1,
        firstDoneOn: TODAY,
      }),
    );
    expect(textOf(heading(done.host))).toBe('Day A done.');
    const next = card(done.host).querySelector('.starter-next')!;
    expect(textOf(next)).toBe('Next: Wednesday · Day B');
    expect(next.querySelector('a')!.getAttribute('href')).toBe(
      '/training/house-sessions/starter-b',
    );
    // The first session ever, today: {Coach}'s soreness line waits for tomorrow, and their card is not read.
    expect(done.host.querySelector('[data-coach-line]')).toBeNull();
    expect(done.coachRead).not.toHaveBeenCalled();
    expect(textOf(done.host.querySelector('[data-starter-own]'))).toBe(
      'At the gym today anyway? Start a workout of your own',
    );
    TestBed.resetTestingModule();

    const week = await starterOf(
      starterDayRead({
        doneToday: starterSession({ sessionId: 'starter-b', letter: 'B', name: 'Day B' }),
        weekDoneToday: true,
        weekDoneCount: 2,
        doneCount: 2,
        firstDoneOn: '2026-09-17',
        next: starterSession({ weekNumber: 2, day: '2026-09-21' }),
      }),
    );
    expect(textOf(heading(week.host))).toBe('Week 1 done.');
    expect(textOf(card(week.host).querySelector('.summary'))).toBe(
      '2 of 2. That’s the whole week.',
    );
    expect(card(week.host).querySelector('.starter-next')).toBeNull();
    expect(quote(week.host)).toBe('Week 2 is the same moves, a little heavier.');
    expect(label(week.host)).toBe('— Rami, to everyone in week one');
  });

  it('says a rest day with the next session, its day and its minutes, and {Coach}’s soreness line the day after the first', async () => {
    const rest = await starterOf(starterDayRead({ next: dayB, firstDoneOn: '2026-09-17' }));
    expect(card(rest.host).classList).not.toContain('today-card--hero');
    expect(textOf(heading(rest.host))).toBe('Rest day.');
    expect(textOf(card(rest.host).querySelector('.starter-next'))).toBe(
      'Next: Wednesday · Day B, about 35 minutes.',
    );
    expect(rest.host.querySelector('[data-coach-line]')).toBeNull();
    TestBed.resetTestingModule();

    const sore = await starterOf(starterDayRead({ next: dayB, firstDoneOn: '2026-09-19' }));
    expect(quote(sore.host)).toBe(
      'Sore today? That’s normal after a first session. It eases in two or three days. Sharp pain, joint pain or swelling isn’t soreness: rest it, and see a doctor if it stays.',
    );
    expect(label(sore.host)).toBe('— Rami, to everyone after session one');
    TestBed.resetTestingModule();

    const noMinutes = await starterOf(
      starterDayRead({ next: dayB, firstDoneOn: '2026-09-17', minutesPerSession: null }),
    );
    expect(textOf(card(noMinutes.host).querySelector('.starter-next'))).toBe(
      'Next: Wednesday · Day B.',
    );
  });

  it('says a paused week, a new week and the day before the start, each naming the next session’s page', async () => {
    const paused = await starterOf(
      starterDayRead({ next: dayB, paused: true, firstDoneOn: '2026-09-17' }),
    );
    expect(textOf(heading(paused.host))).toBe('This week is paused.');
    expect(textOf(card(paused.host).querySelector('.summary'))).toBe(
      'Day B is next, on Wednesday.',
    );
    TestBed.resetTestingModule();

    const fresh = await starterOf(
      starterDayRead({ next: dayB, newWeek: true, firstDoneOn: '2026-09-17' }),
    );
    expect(textOf(heading(fresh.host))).toBe('New week.');
    expect(textOf(card(fresh.host).querySelector('.summary'))).toBe('Day B is Wednesday.');
    TestBed.resetTestingModule();

    const before = await starterOf(
      starterDayRead({ startsOn: '2026-09-21', next: starterSession({ day: '2026-09-21' }) }),
    );
    expect(textOf(heading(before.host))).toBe('Tomorrow · Day A');
    expect(heading(before.host).querySelector('a')!.getAttribute('href')).toBe(
      '/training/house-sessions/starter-a',
    );
    expect(textOf(card(before.host).querySelector('.summary'))).toBe('about 35 minutes · 2 moves');
    expect(quote(before.host)).toBe('Twice a week is enough to start.');
  });

  it('shows {Coach}’s line unlabelled while their card names nobody or cannot be read, and never asks on other days', async () => {
    const none = await starterOf(starterDayRead({ due: starterDue() }), { houseCoach: null });
    expect(quote(none.host)).toBe('Twice a week is enough to start.');
    expect(none.host.querySelector('[data-coach-line] figcaption')).toBeNull();
    TestBed.resetTestingModule();

    const failed = await starterOf(starterDayRead({ due: starterDue() }), { houseCoach: 'fail' });
    expect(textOf(heading(failed.host))).toBe('Today · Day A');
    expect(quote(failed.host)).toBe('Twice a week is enough to start.');
    expect(failed.host.querySelector('[data-coach-line] figcaption')).toBeNull();
    TestBed.resetTestingModule();

    // A coach's client's day: no starter, no line, no read.
    const client = await render();
    expect(client.host.querySelector('[data-coach-line]')).toBeNull();
    expect(client.host.querySelector('[data-starter-own]')).toBeNull();
    expect(client.coachRead).not.toHaveBeenCalled();
  });

  it('starts a workout of one’s own from a starter’s rest day, the token refreshed first', async () => {
    const { fixture, host, ownApi } = await starterOf(
      starterDayRead({ next: dayB, firstDoneOn: '2026-09-17' }),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    refresh.mockClear();

    press(host, 'Start a workout of your own');
    await settle(fixture);

    expect(ownApi.start).toHaveBeenCalledWith();
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      ownApi.start.mock.invocationCallOrder[0],
    );
    expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
  });

  it('says a program’s session still here on a rest day, linked to Training, by the week’s last day', async () => {
    const stillHere = { sessionId: 'lower-b', date: '2026-09-17', name: 'Lower B' };
    const midweek = await render({
      ...trainee({ getMyTrainingWeek: vi.fn(() => of(trainingWeek())) }),
      day: { ...day(), localDate: '2026-09-16' },
      upcoming: upcoming({ localDate: '2026-09-16', stillHere }),
    });
    const line = (host: HTMLElement) => card(host).querySelector('[data-still-here]')!;
    expect(textOf(heading(midweek.host))).toBe('Rest day');
    expect(textOf(line(midweek.host))).toBe(
      'Lower B is still here. Do it today; the week ends Sunday.',
    );
    expect(line(midweek.host).querySelector('a')!.getAttribute('href')).toBe('/training/program');
    expect(midweek.read()).not.toContain('Nothing left to do today.');
    expect(midweek.read()).not.toContain('View training');
    TestBed.resetTestingModule();

    const lastDay = await render({
      ...trainee({ getMyTrainingWeek: vi.fn(() => of(trainingWeek())) }),
      day: day(),
      upcoming: upcoming({ stillHere }),
    });
    expect(textOf(line(lastDay.host))).toBe(
      'Lower B is still here. Do it today; the week ends today.',
    );
    TestBed.resetTestingModule();

    const noWeek = await render({
      ...trainee({ getMyTrainingWeek: vi.fn(() => throwError(() => new Error('offline'))) }),
      day: day(),
      upcoming: upcoming({ stillHere }),
    });
    expect(textOf(line(noWeek.host))).toBe('Lower B is still here. Do it today.');
    TestBed.resetTestingModule();

    // Without one, the rest day reads as before.
    const plain = await render({ day: day(), upcoming: upcoming() });
    expect(plain.read()).toContain('Nothing left to do today.');
    expect(plain.read()).toContain('View training');
  });
});

describe('ClientToday: TB Gym’s starter finished today (the trainee fix plan’s CX22b, the lead’s call L287)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const RAMI: HouseCoachCardView = { firstName: 'Rami', lineOne: null, lineTwo: null };
  const card = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;
  const heading = (host: HTMLElement) => card(host).querySelector<HTMLElement>('h2')!;
  /** The starter's last session, Day B of week 3, finished today (Sun 20 Sep): the week and the starter are done. */
  const finishedToday = () =>
    starterDayRead({
      programWeek: 3,
      doneToday: starterSession({ weekNumber: 3, letter: 'B', name: 'Day B' }),
      weekDoneToday: true,
      weekDoneCount: 2,
      doneCount: 6,
      sessionCount: 6,
      firstDoneOn: '2026-09-03',
      finished: true,
      next: null,
    });
  /** The end's read faked: the starter's end, unless the test gives another answer. */
  const endApi = (answer: () => ReturnType<ProgramEndApi['starterEnd']>) => ({
    starterEnd: vi.fn(answer),
  });
  const starterOf = (
    read: ClientTrainingDayResult,
    api: ReturnType<typeof endApi>,
    houseCoach: HouseCoachCardView | null | 'fail' = RAMI,
  ) =>
    render({
      ...trainee({ getMyTrainingWeek: vi.fn(() => of(trainingWeek())) }),
      houseCoach,
      day: read,
      upcoming: starterUpcoming(),
      providers: [{ provide: ProgramEndApi, useValue: api }],
    });
  const theEnd = (): ProgramEnd => mapProgramEnd(starterEndView())!;

  it('says the starter is finished, with a lift’s first numbers against today’s, {Coach}’s sentence and the program after it', async () => {
    const api = endApi(() => of(theEnd()));
    const { host, coachRead } = await starterOf(finishedToday(), api);

    expect(card(host).classList).toContain('today-card--hero');
    expect(textOf(heading(host))).toBe('Full Body Starter finished.');
    expect(textOf(heading(host).querySelector('em'))).toBe('finished.');
    expect(heading(host).querySelector('bdi')!.getAttribute('dir')).toBe('auto');
    expect(api.starterEnd).toHaveBeenCalledOnce();
    expect(api.starterEnd).toHaveBeenCalledWith('follow-1');
    const part = card(host).querySelector<HTMLElement>('app-program-end')!;
    expect(textOf(part.querySelector('[data-end-line]'))).toBe(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today',
    );
    expect(textOf(part.querySelector('[data-end-coach] blockquote'))).toBe(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    expect(textOf(part.querySelector('[data-end-coach] figcaption'))).toBe(
      '— Rami, to everyone who finishes it',
    );
    expect(part.querySelector('a[data-end-next]')!.getAttribute('href')).toBe(
      '/training/house-programs/listing-strength-base-1',
    );
    expect(coachRead).toHaveBeenCalledTimes(1);
    // None of {Coach}'s three lines, and not the week's words: the end speaks for the day.
    expect(host.querySelector('[data-coach-line]')).toBeNull();
    expect(textOf(card(host))).not.toMatch(/Week 3 done|That’s the whole week|Week 2 is/);
    // The plate keeps the day's tick, as on any day a starter session was done.
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({ kind: 'starter-done' });
  });

  it('holds the card until the end’s read answers, so its words arrive with it', async () => {
    const answer = new Subject<ProgramEnd | null>();
    const api = endApi(() => answer);
    const { fixture, host } = await starterOf(finishedToday(), api);

    expect(host.querySelector('#today-training-heading')).toBeNull();

    answer.next(theEnd());
    answer.complete();
    await settle(fixture);

    expect(textOf(heading(host))).toBe('Full Body Starter finished.');
    expect(card(host).querySelector('app-program-end [data-end-line]')).not.toBeNull();
  });

  it('keeps the heading alone when the read fails, and the sentence unlabelled when {Coach}’s card does', async () => {
    const failed = await starterOf(
      finishedToday(),
      endApi(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
    );
    expect(textOf(heading(failed.host))).toBe('Full Body Starter finished.');
    expect(card(failed.host).querySelector('app-program-end')).toBeNull();
    expect(failed.host.querySelector('[data-coach-line]')).toBeNull();
    TestBed.resetTestingModule();

    const unlabelled = await starterOf(
      finishedToday(),
      endApi(() => of(theEnd())),
      'fail',
    );
    expect(
      textOf(unlabelled.host.querySelector('app-program-end [data-end-coach] blockquote')),
    ).toBe('Three weeks ago these moves were new. Now they’re yours.');
    expect(unlabelled.host.querySelector('app-program-end figcaption')).toBeNull();
  });

  it('reads no end on a week done that does not finish the starter, which keeps its words', async () => {
    const api = endApi(() => of(theEnd()));
    const { host } = await starterOf(
      starterDayRead({
        doneToday: starterSession({ sessionId: 'starter-b', letter: 'B', name: 'Day B' }),
        weekDoneToday: true,
        weekDoneCount: 2,
        doneCount: 2,
        firstDoneOn: '2026-09-17',
        next: starterSession({ weekNumber: 2, day: '2026-09-21' }),
      }),
      api,
    );

    expect(textOf(heading(host))).toBe('Week 1 done.');
    expect(api.starterEnd).not.toHaveBeenCalled();
    expect(host.querySelector('app-program-end')).toBeNull();
  });
});

describe('ClientToday: the bar, Pause this week and the move (trainee fix plan CX14b2)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const OPTIONS = 'This week’s options';
  const card = (host: HTMLElement) => host.querySelector<HTMLElement>('section.today-card')!;
  const heading = (host: HTMLElement) => card(host).querySelector<HTMLElement>('h2')!;
  const barSection = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('section.today-week--bar');
  const line = (host: HTMLElement) => textOf(host.querySelector('[data-week-line]'));
  const options = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${OPTIONS}"]`);
  const weekWith = (standing = starterStanding()) => ({ ...trainingWeek(), standing });
  const dayB = starterSession({
    sessionId: 'starter-b',
    letter: 'B',
    name: 'Day B',
    day: '2026-09-22',
  });
  const fakeStarterApi = () => ({
    pauseWeek: vi.fn((): unknown => of(null)),
    carryOnWeek: vi.fn((): unknown => of(null)),
    moveSession: vi.fn((): unknown => of(null)),
  });
  interface Reads {
    today?: ReturnType<typeof vi.fn>;
    week?: ReturnType<typeof vi.fn>;
    starterApi?: ReturnType<typeof fakeStarterApi>;
    deferBlocks?: DeferBlockBehavior;
  }
  /** A follower of the starter on Sunday 20 Sep, in week 1, whose week read carries its standing. */
  async function barOf(read: ClientTrainingDayResult, reads: Reads = {}) {
    const today = reads.today ?? vi.fn(() => of(read));
    const week = reads.week ?? vi.fn(() => of(weekWith()));
    const starterApi = reads.starterApi ?? fakeStarterApi();
    const upcomingRead = vi.fn(() => of(starterUpcoming()));
    const rendered = await render({
      ...trainee({
        getMyTrainingToday: today,
        getMyTrainingWeek: week,
        getMyUpcomingTraining: upcomingRead,
      }),
      day: read,
      upcoming: starterUpcoming(),
      providers: [{ provide: StarterApi, useValue: starterApi }],
      deferBlocks: reads.deferBlocks,
    });
    return { ...rendered, today, week, upcomingRead, starterApi };
  }
  async function choose(fixture: Parameters<typeof settle>[0], host: HTMLElement, label: string) {
    const trigger = options(host)!;
    trigger.click();
    await settle(fixture);
    const choice = menuChoices(trigger).find((each) => textOf(each) === label);
    if (!choice) throw new Error(`No “${label}” in the week’s options.`);
    choice.click();
    await settle(fixture);
    await settle(fixture);
  }
  const conflict = (code: string, message = '') =>
    throwError(() => new HttpErrorResponse({ status: 409, error: { code, message } }));

  it('draws a trainee’s week as the bar in place of the strip, with its line; a coach’s client keeps the strip', async () => {
    const { host } = await barOf(starterDayRead({ due: starterDue() }));
    const section = barSection(host)!;
    expect(section.getAttribute('aria-label')).toBe('This week’s training');
    expect(section.classList).not.toContain('today-week--held');
    expect(section.querySelector('app-week-bar')).not.toBeNull();
    expect(host.querySelector('.today-week-days')).toBeNull();
    expect(line(host)).toBe('Week 1 of Full Body Starter · 1 of 2 done');
    // Today's pair is placed today, the first done; today's letter underlined.
    const states = Array.from(section.querySelectorAll('.plate'))
      .filter((_, index) => index % 2 === 0)
      .map((plate) => plate.getAttribute('data-state'));
    expect(states).toEqual(['done', 'today']);
    expect(section.querySelector('.letter.today')?.getAttribute('data-day')).toBe('Sunday');
    // The bar stands above the card.
    expect(
      section.compareDocumentPosition(card(host)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    TestBed.resetTestingModule();

    // A logger: their days a week, no options.
    const logger = await render({
      ...trainee({
        getMyTrainingWeek: vi.fn(() =>
          of(
            weekWith(
              starterStanding({
                kind: 'Logger',
                target: 3,
                done: 1,
                programName: null,
                week: null,
                weeks: null,
                pairs: [],
              }),
            ),
          ),
        ),
      }),
      day: day(),
      upcoming: nothingAssigned(),
    });
    expect(line(logger.host)).toBe('1 of 3 this week');
    expect(options(logger.host)).toBeNull();
    TestBed.resetTestingModule();

    const client = await render();
    expect(client.host.querySelector('app-week-bar')).toBeNull();
    expect(barSection(client.host)).toBeNull();
    expect(client.host.querySelector('.today-week-days')).not.toBeNull();
  });

  it('holds the week and the card until the bar is drawn, then draws them at once, not after the whole patience', async () => {
    const started = Date.now();
    const { fixture, host } = await barOf(starterDayRead({ due: starterDue() }), {
      deferBlocks: DeferBlockBehavior.Manual,
    });
    // The bar's block is in the page, held out of sight, while Today waits for it.
    expect(barSection(host)?.classList).toContain('today-week--held');
    expect(host.querySelector('.today-waiting')).not.toBeNull();
    expect(host.querySelector('#today-training-heading')).toBeNull();

    const [bar] = await fixture.getDeferBlocks();
    await bar.render(DeferBlockState.Complete);
    await settle(fixture);

    expect(host.querySelector('.today-waiting')).toBeNull();
    expect(barSection(host)?.classList).not.toContain('today-week--held');
    expect(host.querySelector('#today-training-heading')).not.toBeNull();
    expect(Date.now() - started).toBeLessThan(DRAWN_TOGETHER_PATIENCE_MS);
  });

  it('offers the week’s options to a starter’s follower from the week holding the start day, and to nobody else', async () => {
    const following = await barOf(starterDayRead({ due: starterDue() }));
    const trigger = options(following.host)!;
    expect(trigger.closest('.foot')).not.toBeNull();
    trigger.click();
    await settle(following.fixture);
    expect(menuChoices(trigger).map(textOf)).toEqual(['Pause this week']);
    TestBed.resetTestingModule();

    // Before the house week holding the start day: CX11a3 refuses a pause there.
    const before = await barOf(
      starterDayRead({ startsOn: '2026-09-21', next: starterSession({ day: '2026-09-21' }) }),
    );
    expect(options(before.host)).toBeNull();
    TestBed.resetTestingModule();

    // The last session finished.
    const finished = await barOf(
      starterDayRead({ doneToday: starterSession(), finished: true, weekDoneToday: true }),
    );
    expect(options(finished.host)).toBeNull();
    TestBed.resetTestingModule();

    // A program's week: its bar, no options.
    const program = await render({
      ...trainee({
        getMyTrainingWeek: vi.fn(() =>
          of(
            weekWith(
              starterStanding({
                kind: 'Program',
                programName: 'Upper-Body Strength v3',
                week: 4,
                weeks: 8,
              }),
            ),
          ),
        ),
      }),
      day: day(),
      upcoming: upcoming(),
    });
    expect(line(program.host)).toBe('Week 4 of Upper-Body Strength v3 · 1 of 2 done');
    expect(options(program.host)).toBeNull();
  });

  it('pauses this week only once the token is refreshed, with the version read, then reads the day and the week again', async () => {
    const paused = starterDayRead({ paused: true, next: dayB, firstDoneOn: '2026-09-17' });
    const today = vi
      .fn()
      .mockReturnValueOnce(of(starterDayRead({ due: starterDue() })))
      .mockReturnValue(of(paused));
    const week = vi
      .fn()
      .mockReturnValueOnce(of(weekWith()))
      .mockReturnValue(of(weekWith(starterStanding({ paused: true }))));
    const { fixture, host, starterApi, upcomingRead } = await barOf(
      starterDayRead({ due: starterDue() }),
      { today, week },
    );
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    refresh.mockClear();
    let resolveRefresh: () => void = () => undefined;
    refresh.mockReturnValueOnce(new Promise<void>((resolve) => (resolveRefresh = resolve)));
    const reads = { today: today.mock.calls.length, week: week.mock.calls.length };

    await choose(fixture, host, 'Pause this week');
    // Nothing is sent before the token.
    expect(starterApi.pauseWeek).not.toHaveBeenCalled();
    expect(options(host)?.getAttribute('aria-disabled')).toBe('true');
    resolveRefresh();
    await settle(fixture);
    await settle(fixture);

    expect(starterApi.pauseWeek).toHaveBeenCalledWith('follow-1', '2026-09-14', 3);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      starterApi.pauseWeek.mock.invocationCallOrder[0],
    );
    expect(today.mock.calls.length).toBe(reads.today + 1);
    expect(week.mock.calls.length).toBe(reads.week + 1);
    expect(upcomingRead.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      starterApi.pauseWeek.mock.invocationCallOrder[0],
    );
    // The card and the bar redraw from the new reads; the button is free again, now offering Carry on.
    expect(textOf(heading(host))).toBe('This week is paused.');
    expect(line(host)).toBe('Week 1 of Full Body Starter · paused this week');
    expect(options(host)?.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(options(host));
    options(host)!.click();
    await settle(fixture);
    expect(menuChoices(options(host)!).map(textOf)).toEqual(['Carry on this week']);
  });

  it('carries a paused week on, the token refreshed first, with the version read', async () => {
    const pausedDay = starterDayRead({ paused: true, next: dayB, version: 4 });
    const { fixture, host, starterApi } = await barOf(pausedDay, {
      week: vi.fn(() => of(weekWith(starterStanding({ paused: true })))),
    });
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    refresh.mockClear();

    await choose(fixture, host, 'Carry on this week');

    expect(starterApi.carryOnWeek).toHaveBeenCalledWith('follow-1', '2026-09-14', 4);
    expect(starterApi.pauseWeek).not.toHaveBeenCalled();
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      starterApi.carryOnWeek.mock.invocationCallOrder[0],
    );
  });

  it('moves a session still here to the day CX14a names, then reads the day again and puts focus on the new card', async () => {
    const stillHere = starterDayRead({
      due: starterDue({ stillHere: true, day: '2026-09-17', moveTo: '2026-09-22' }),
    });
    const moved = starterDayRead({ next: dayB, firstDoneOn: '2026-09-15' });
    const today = vi.fn().mockReturnValueOnce(of(stillHere)).mockReturnValue(of(moved));
    const { fixture, host, starterApi } = await barOf(stillHere, { today });
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    refresh.mockClear();

    const move = card(host).querySelector<HTMLButtonElement>('[data-starter-move]')!;
    expect(textOf(move)).toBe('Move it to Tuesday');
    move.click();
    await settle(fixture);
    await settle(fixture);
    await settle(fixture);

    expect(starterApi.moveSession).toHaveBeenCalledWith('follow-1', 'starter-a', '2026-09-22', 3);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      starterApi.moveSession.mock.invocationCallOrder[0],
    );
    expect(textOf(heading(host))).toBe('Rest day.');
    expect(card(host).querySelector('[data-starter-move]')).toBeNull();
    expect(document.activeElement).toBe(heading(host));
  });

  it('offers no move when no day in the next six is free', async () => {
    const { host } = await barOf(
      starterDayRead({ due: starterDue({ stillHere: true, day: '2026-09-17', moveTo: null }) }),
    );
    expect(textOf(card(host).querySelector('[data-starter-still-here]'))).toBe(
      'Thursday’s session is still here.',
    );
    expect(card(host).querySelector('[data-starter-move]')).toBeNull();
  });

  it('says a stale version once the day and the week are read again, and the server’s own words otherwise', async () => {
    const stillHere = starterDayRead({
      due: starterDue({ stillHere: true, day: '2026-09-17', moveTo: '2026-09-22' }),
    });
    const starterApi = fakeStarterApi();
    starterApi.moveSession
      .mockReturnValueOnce(conflict('concurrency_conflict'))
      .mockReturnValueOnce(
        conflict('starter_move_day', 'Pick a day in the next six days with no other session.'),
      )
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    const { fixture, host, today, week } = await barOf(stillHere, { starterApi });
    const problem = () => textOf(card(host).querySelector('.today-problem'));
    const moveOnce = async () => {
      card(host).querySelector<HTMLButtonElement>('[data-starter-move]')!.click();
      await settle(fixture);
      await settle(fixture);
    };
    let reads = today.mock.calls.length;

    await moveOnce();
    expect(problem()).toBe(
      'This week changed on another phone or tab. It’s up to date now, so try again.',
    );
    expect(today.mock.calls.length).toBe(reads + 1);
    expect(week.mock.calls.length).toBeGreaterThan(1);
    expect(card(host).querySelector('.today-problem')?.getAttribute('role')).toBe('alert');

    reads = today.mock.calls.length;
    await moveOnce();
    expect(problem()).toBe('Pick a day in the next six days with no other session.');
    expect(today.mock.calls.length).toBe(reads + 1);

    // A lost connection reads nothing again.
    reads = today.mock.calls.length;
    await moveOnce();
    expect(problem()).toBe('Couldn’t change this week. Check your connection and try again.');
    expect(today.mock.calls.length).toBe(reads);
  });

  it('says a refused pause under the bar’s line, and keeps the button busy while one is out', async () => {
    const starterApi = fakeStarterApi();
    const pending = new Subject<null>();
    starterApi.pauseWeek
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(conflict('starter_week_over', 'This week is over.'));
    const { fixture, host } = await barOf(starterDayRead({ due: starterDue() }), { starterApi });

    await choose(fixture, host, 'Pause this week');
    expect(options(host)?.getAttribute('aria-disabled')).toBe('true');
    // A second press while it is out opens nothing and sends nothing.
    options(host)!.click();
    await settle(fixture);
    expect(options(host)?.getAttribute('aria-expanded')).not.toBe('true');
    expect(starterApi.pauseWeek).toHaveBeenCalledTimes(1);
    pending.next(null);
    pending.complete();
    await settle(fixture);
    await settle(fixture);
    expect(options(host)?.getAttribute('aria-disabled')).toBeNull();

    await choose(fixture, host, 'Pause this week');
    const refused = barSection(host)!.querySelector('.today-problem');
    expect(textOf(refused)).toBe('This week is over.');
    expect(refused?.getAttribute('role')).toBe('alert');
    expect(card(host).querySelector('.today-problem')).toBeNull();
  });
});

describe('ClientToday: “I’m fasting” (the trainee fix plan’s CX38a items 3 and 5)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  /** A house day in Ramadan 1448 by the Umm al-Qura calendar, and one after it. */
  const RAMADAN_DAY = '2027-02-20';
  const AFTER_RAMADAN = '2027-03-20';
  const TIMING = 'Fasting: train 1 to 2 hours before iftar, or about 3 hours after.';
  const WEEK_ONE = 'First week of fasting: keep your sessions lighter than usual.';
  const DIABETES =
    'Have diabetes, or take medicine for blood sugar or blood pressure? Ask your doctor before training while fasting.';
  const installable = () => ({
    provide: InstallPrompt,
    useValue: {
      offer: signal<InstallOffer>('prompt'),
      bannerOffer: signal<InstallOffer>('prompt'),
      install: vi.fn(),
      dismissBanner: vi.fn(),
    },
  });
  /** The start card of a trainee with no program, on this house day. */
  const startCardOn = (localDate: string) => ({
    day: { ...day(), localDate },
    upcoming: { ...nothingAssigned(), localDate },
  });
  const lines = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('section.today-card app-fasting-day p'), textOf);
  const ask = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-fasting-ask]');
  const banner = (host: HTMLElement) => host.querySelector('app-install-card section.install');

  it('says when to train around iftar on a session today, and in the first seven days “lighter”', async () => {
    keepFasting('maya', { since: TODAY });
    const { host } = await render({ ...trainee(), day: day([workout()]) });

    expect(host.querySelector('section.today-card h2')?.textContent).toContain('Upper');
    expect(lines(host)).toEqual([TIMING, WEEK_ONE]);
    TestBed.resetTestingModule();

    // Day 8 from `since`: the timing alone.
    keepFasting('maya', { since: '2026-09-13' });
    const later = await render({ ...trainee(), day: day([workout()]) });
    expect(lines(later.host)).toEqual([TIMING]);
  });

  it('says it the day before a session and on the start card, never on a rest day whose session is further off', async () => {
    keepFasting('maya', { since: '2026-09-01' });
    const next = (date: string) =>
      upcoming({ nextSession: { sessionId: 'session-2', date, name: 'Lower Body' } });

    const before = await render({ ...trainee(), day: day(), upcoming: next('2026-09-21') });
    expect(before.host.querySelector('section.today-card h2')?.textContent).toContain('Rest day');
    expect(lines(before.host)).toEqual([TIMING]);
    TestBed.resetTestingModule();

    const further = await render({ ...trainee(), day: day(), upcoming: next('2026-09-23') });
    expect(further.host.querySelector('section.today-card h2')?.textContent).toContain('Rest day');
    expect(lines(further.host)).toEqual([]);
    TestBed.resetTestingModule();

    const start = await render({ ...trainee(), day: day(), upcoming: nothingAssigned() });
    expect(start.host.querySelector('[data-start-own]')).not.toBeNull();
    expect(lines(start.host)).toEqual([TIMING]);
  });

  it('says nothing while the switch is off', async () => {
    const { host } = await render({ ...trainee(), day: day([workout()]) });

    expect(host.querySelector('app-fasting-day')).toBeNull();
  });

  it('offers the switch in Ramadan in the ask’s place; “Not now” puts it away until the next Ramadan', async () => {
    const { fixture, host } = await render({
      ...trainee(),
      ...startCardOn(RAMADAN_DAY),
      providers: [installable()],
    });

    const offer = ask(host)!;
    expect(offer.getAttribute('data-fasting-ask')).toBe('offer');
    expect(host.querySelector('.today-below')!.contains(offer)).toBe(true);
    expect(textOf(offer.querySelector('h2'))).toBe('Fasting this month?');
    expect(textOf(offer.querySelector('p'))).toBe(
      'Turn on I’m fasting, and Today suggests when to train around iftar.',
    );
    const buttons = Array.from(offer.querySelectorAll('button'));
    expect(buttons.map(textOf)).toEqual(['I’m fasting', 'Not now']);
    expect(buttons[0].classList).toContain('tb-button--outlined');
    // The banner waits while the offer shows: one ask.
    expect(banner(host)).toBeNull();
    expect(lines(host)).toEqual([]);

    press(offer, 'Not now');
    await settle(fixture);

    expect(ask(host)).toBeNull();
    expect(keptFasting('maya', FASTING_OFFER_KEPT)).toBe('1448');
    // No install banner takes the slot in TB Gym's own space (CX29b2).
    expect(banner(host)).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('#today-training-heading'));
    TestBed.resetTestingModule();

    const again = await render({ ...trainee(), ...startCardOn('2027-03-01') });
    expect(ask(again.host)).toBeNull();
  });

  it('turns it on from the offer: on until Today is left, with the diabetes line, and the card’s lines at once', async () => {
    const { fixture, host } = await render({ ...trainee(), ...startCardOn(RAMADAN_DAY) });

    press(ask(host)!, 'I’m fasting');
    await settle(fixture);

    const on = ask(host)!;
    expect(on.getAttribute('data-fasting-ask')).toBe('on');
    const heading = on.querySelector('h2')!;
    expect(textOf(heading)).toBe('I’m fasting is on. You can turn it off on Me.');
    expect(textOf(on.querySelector('p'))).toBe(DIABETES);
    expect(on.querySelector('button')).toBeNull();
    expect(document.activeElement).toBe(heading);
    expect(keptFasting('maya')).toBe(RAMADAN_DAY);
    expect(lines(host)).toEqual([TIMING, WEEK_ONE]);
    TestBed.resetTestingModule();

    // Today left and opened again: the switch stays on, and nothing is asked.
    const back = await render({ ...trainee(), ...startCardOn(RAMADAN_DAY) });
    expect(ask(back.host)).toBeNull();
    expect(lines(back.host)).toEqual([TIMING, WEEK_ONE]);
  });

  it('asks once the Ramadan that holds `since` has ended: “Keep it on” or “Turn it off”', async () => {
    keepFasting('maya', { since: RAMADAN_DAY });
    const kept = await render({ ...trainee(), ...startCardOn(AFTER_RAMADAN) });

    const end = ask(kept.host)!;
    expect(end.getAttribute('data-fasting-ask')).toBe('end');
    expect(textOf(end.querySelector('h2'))).toBe('Ramadan has ended. Still fasting?');
    expect(Array.from(end.querySelectorAll('button'), textOf)).toEqual([
      'Turn it off',
      'Keep it on',
    ]);
    press(end, 'Keep it on');
    await settle(kept.fixture);
    expect(ask(kept.host)).toBeNull();
    expect(keptFasting('maya', FASTING_END_KEPT)).toBe(RAMADAN_DAY);
    expect(lines(kept.host)).toEqual([TIMING]);
    TestBed.resetTestingModule();

    sessionStorage.clear();
    keepFasting('maya', { since: RAMADAN_DAY });
    const off = await render({ ...trainee(), ...startCardOn(AFTER_RAMADAN) });
    press(ask(off.host)!, 'Turn it off');
    await settle(off.fixture);
    expect(ask(off.host)).toBeNull();
    expect(keptFasting('maya')).toBe('off');
    expect(lines(off.host)).toEqual([]);
  });

  it('keeps the asks’ order: Pro on, then the fasting ask, then the starter’s offer or a stall, and no install banner (CX21b1, L261, CX29b2)', async () => {
    const offerOf = (view: Parameters<typeof offersView>[0]) =>
      vi.fn(() => of(toTodayOffer(offersView(view, { today: RAMADAN_DAY }))));
    const onSale = () => vi.fn(() => of(toHousePlans(housePlansView({ today: RAMADAN_DAY }))));
    const pro = await render({
      ...trainee({
        getSelfProfile: vi.fn(() =>
          of(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' })),
        ),
      }),
      offers: offerOf(proOnOfferView('2027-03-13')),
      ...startCardOn(RAMADAN_DAY),
      providers: [installable()],
    });
    expect(pro.host.querySelector('[data-offer="ProOn"]')).not.toBeNull();
    expect(ask(pro.host)).toBeNull();
    expect(banner(pro.host)).toBeNull();
    TestBed.resetTestingModule();

    // The fasting ask holds the starter's offer back; once put away, the offer takes the slot, never the banner.
    const after = await render({
      ...trainee(),
      offers: offerOf(afterStarterOfferView()),
      housePlans: onSale(),
      ...startCardOn(RAMADAN_DAY),
      providers: [installable()],
    });
    expect(ask(after.host)).not.toBeNull();
    expect(after.host.querySelector('[data-offer]')).toBeNull();
    expect(banner(after.host)).toBeNull();
    press(ask(after.host)!, 'Not now');
    await settle(after.fixture);
    await settle(after.fixture);
    expect(ask(after.host)).toBeNull();
    expect(after.host.querySelector('[data-offer="AfterStarter"]')).not.toBeNull();
    expect(banner(after.host)).toBeNull();
    TestBed.resetTestingModule();

    // In any of its forms: "on" once turned on here holds a stall back too. "Not now" above was kept on this phone.
    localStorage.clear();
    sessionStorage.clear();
    const stalled = await render({
      ...trainee(),
      offers: offerOf(stallOfferView()),
      housePlans: onSale(),
      ...startCardOn(RAMADAN_DAY),
      providers: [installable()],
    });
    press(ask(stalled.host)!, 'I’m fasting');
    await settle(stalled.fixture);
    await settle(stalled.fixture);
    expect(ask(stalled.host)?.getAttribute('data-fasting-ask')).toBe('on');
    expect(stalled.host.querySelector('[data-offer]')).toBeNull();
    TestBed.resetTestingModule();

    localStorage.clear();
    sessionStorage.clear();
    const free = await render({
      ...trainee(),
      ...startCardOn(RAMADAN_DAY),
      providers: [installable()],
    });
    expect(ask(free.host)).not.toBeNull();
    expect(banner(free.host)).toBeNull();
    expect(free.host.querySelectorAll('.today-below > app-fasting-offer')).toHaveLength(1);
  });

  it('shows none of it outside TB Gym’s own space', async () => {
    keepFasting('maya', { since: RAMADAN_DAY });
    const { host } = await render({
      day: { ...day([workout()]), localDate: RAMADAN_DAY },
      upcoming: { ...upcoming(), localDate: RAMADAN_DAY },
      providers: [installable()],
    });

    expect(host.querySelector('section.today-card h2')?.textContent).toContain('Upper');
    expect(host.querySelector('app-fasting-day')).toBeNull();
    expect(ask(host)).toBeNull();
  });

  it('gives a trainee Max coaches the lines too', async () => {
    keepFasting('maya', { since: '2026-09-01' });
    const { host } = await render({ ...maxTrainee(), day: day([workout()]) });

    expect(lines(host)).toEqual([TIMING]);
  });
});

describe('ClientToday: the plate line (trainee fix plan CX17c)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const PLATE_LINE =
    'Your plate: half vegetables, a quarter protein, a quarter rice or bread. More in Food.';
  const onTier = (houseTier: 'Free' | 'ProPlus') =>
    trainee({
      getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, houseTier }))),
    });
  const plateLine = (host: HTMLElement) => host.querySelector('.today-below [data-plate-line]');
  const restDay = {
    day: day(),
    upcoming: upcoming({ nextSession: { sessionId: 'n', date: '2026-09-22', name: 'Lower B' } }),
  };

  it('says the plate in one quiet line under the day for a Pro trainee, “More in Food” opening Food', async () => {
    const { host, api } = await render({ ...onTier('ProPlus') });
    const line = plateLine(host)!;
    expect(textOf(line)).toBe(PLATE_LINE);
    const link = line.querySelector<HTMLAnchorElement>('a')!;
    expect(textOf(link)).toBe('More in Food');
    expect(link.getAttribute('href')).toBe('/food');
    // It reads the profile Today already reads: no request is added.
    expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
  });

  it('comes after the one ask, and before Also today', async () => {
    // A house day in Ramadan with the switch off: the fasting offer holds the one ask (CX38a).
    const { host } = await render({
      ...onTier('ProPlus'),
      day: { ...day(), localDate: '2027-02-20' },
      upcoming: { ...nothingAssigned(), localDate: '2027-02-20' },
    });
    const line = plateLine(host)!;
    const ask = host.querySelector('.today-below app-fasting-offer');
    expect(ask).not.toBeNull();
    expect(ask!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      line.compareDocumentPosition(host.querySelector('app-today-also')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says the same on a rest day, and for a Max trainee', async () => {
    const rest = await render({ ...onTier('ProPlus'), ...restDay });
    expect(rest.read()).toContain('Rest day');
    expect(textOf(plateLine(rest.host))).toBe(PLATE_LINE);
    TestBed.resetTestingModule();

    const max = await render({
      ...maxTrainee({
        getSelfProfile: vi.fn(() =>
          of(finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'Max' })),
        ),
      }),
    });
    expect(textOf(plateLine(max.host))).toBe(PLATE_LINE);
  });

  it('shows nothing there on Free, for a coach’s client, or while the profile is not known', async () => {
    const free = await render({ ...onTier('Free') });
    expect(free.read()).not.toContain('Your plate');
    expect(plateLine(free.host)).toBeNull();
    TestBed.resetTestingModule();

    const client = await render({
      api: { getSelfProfile: vi.fn(() => of(finishedProfile({ houseTier: null }))) },
    });
    expect(plateLine(client.host)).toBeNull();
    TestBed.resetTestingModule();

    const unknown = await render({
      ...trainee({
        getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      }),
    });
    expect(plateLine(unknown.host)).toBeNull();
  });
});

describe('ClientToday: the plate line while fasting (trainee fix plan CX38b)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  const PLATE_LINE =
    'Your plate: half vegetables, a quarter protein, a quarter rice or bread. More in Food.';
  const FASTING_LINE =
    'Your plate while you fast: the same plate at iftar and suhoor, with protein at both. More in Food.';
  const onTier = (houseTier: 'Free' | 'ProPlus') =>
    trainee({
      getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, houseTier }))),
    });
  const plateLine = (host: HTMLElement) => host.querySelector('.today-below [data-plate-line]');
  const restDay = {
    day: day(),
    upcoming: upcoming({ nextSession: { sessionId: 'n', date: '2026-09-22', name: 'Lower B' } }),
  };

  it('says the same plate at iftar and suhoor for a Pro trainee, “More in Food” still opening Food', async () => {
    keepFasting('maya', { since: TODAY });
    const { host, api } = await render({ ...onTier('ProPlus') });
    const line = plateLine(host)!;
    expect(textOf(line)).toBe(FASTING_LINE);
    expect(host.querySelectorAll('.today-below [data-plate-line]')).toHaveLength(1);
    const link = line.querySelector<HTMLAnchorElement>('a')!;
    expect(textOf(link)).toBe('More in Food');
    expect(link.getAttribute('href')).toBe('/food');
    expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
  });

  it('says it on a rest day, and for a Max trainee', async () => {
    keepFasting('maya', { since: TODAY });
    const rest = await render({ ...onTier('ProPlus'), ...restDay });
    expect(rest.read()).toContain('Rest day');
    expect(textOf(plateLine(rest.host))).toBe(FASTING_LINE);
    TestBed.resetTestingModule();

    const max = await render({
      ...maxTrainee({
        getSelfProfile: vi.fn(() =>
          of(finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'Max' })),
        ),
      }),
    });
    expect(textOf(plateLine(max.host))).toBe(FASTING_LINE);
  });

  it('follows the switch: the plate’s line once it is off, the fasting line once it is on again', async () => {
    keepFasting('maya', { since: TODAY });
    const { host, fixture } = await render({ ...onTier('ProPlus') });
    expect(textOf(plateLine(host))).toBe(FASTING_LINE);
    const fasting = TestBed.inject(Fasting);
    fasting.turnOff();
    await settle(fixture);
    expect(textOf(plateLine(host))).toBe(PLATE_LINE);
    await fasting.turnOn(TODAY);
    await settle(fixture);
    expect(textOf(plateLine(host))).toBe(FASTING_LINE);
  });

  it('shows nothing there on Free while fasting, nor for a coach’s client', async () => {
    keepFasting('maya', { since: TODAY });
    const free = await render({ ...onTier('Free') });
    expect(free.read()).not.toContain('Your plate');
    expect(plateLine(free.host)).toBeNull();
    TestBed.resetTestingModule();

    const client = await render({
      api: { getSelfProfile: vi.fn(() => of(finishedProfile({ houseTier: null }))) },
    });
    expect(plateLine(client.host)).toBeNull();
  });
});

// The trainee fix plan's CX20b5 (TRN-040, T16b's item 2): a program's workout left open when its plan stopped, which
// Upcoming's first page marks finish-only (CX20a2), said on Today's card with its way to the player.
describe('ClientToday: a workout left open when its plan stopped (CX20b5)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const SENTENCE =
    '“Day B” in Strength Base 1 is still open. Its plan isn’t running now, so nothing more can be logged. Finish it to keep what you logged in your history.';
  const leftOpen = workout({
    sessionId: 'session-d',
    name: 'Day B',
    status: 'InProgress',
    workoutExecutionId: 'run-d',
    startedAtUtc: '2026-09-18T07:00:00.000Z',
    exercises: [
      { sets: [{ isCompleted: true }, { isCompleted: false }, { isCompleted: false }] },
    ] as never,
  });
  const closed = (finishOnly = true, programName: string | null = 'Strength Base 1') =>
    upcoming({
      timeZoneId: 'Asia/Beirut',
      hasAssignedProgram: false,
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
      unfinishedWorkouts: [
        { date: '2026-09-18', workout: leftOpen, hasMoreNotes: false, finishOnly, programName },
      ],
    });
  const card = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-day-card]')!;

  it('reads Finish your workout, the session’s name as its link, T16b’s sentence and Open workout', async () => {
    const { host } = await render({ ...trainee(), day: day([]), upcoming: closed() });

    const today = card(host);
    expect(today.classList).toContain('today-card--hero');
    expect(textOf(today.querySelector('.today-state'))).toBe('Finish your workout');
    expect(textOf(today)).not.toContain('Started');
    const name = today.querySelector<HTMLAnchorElement>('h2 a.today-open')!;
    expect(textOf(name)).toBe('Day B');
    expect(name.getAttribute('href')).toBe('/training/today?sessionId=session-d');
    // The sets line stays, under the name.
    expect(textOf(today.querySelector('h2 + .summary'))).toBe('1 exercise · 3 sets');
    const sentence = today.querySelector('[data-finish-only]')!;
    expect(textOf(sentence)).toBe(SENTENCE);
    expect(sentence.getAttribute('role')).toBeNull();
    expect(
      [...sentence.querySelectorAll('bdi')].map((bdi) => [bdi.getAttribute('dir'), textOf(bdi)]),
    ).toEqual([
      ['auto', 'Day B'],
      ['auto', 'Strength Base 1'],
    ]);
    const open = today.querySelector<HTMLAnchorElement>('a[data-open-workout]')!;
    expect(textOf(open)).toBe('Open workout');
    expect(open.classList).toContain('text-link');
    expect(open.getAttribute('href')).toBe('/training/today?sessionId=session-d');
    // The sentence comes before its link, after the sets line.
    expect(sentence.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The coach's note (the fixture's "Top set first.") does not show, nor does any filled button.
    expect(today.querySelector('.note')).toBeNull();
    expect(textOf(today)).not.toContain('Top set first.');
    expect(today.querySelector('a[appButton], button')).toBeNull();
  });

  it('says it without a program’s name when the read gives none', async () => {
    const { host } = await render({ ...trainee(), day: day([]), upcoming: closed(true, null) });
    expect(textOf(card(host).querySelector('[data-finish-only]'))).toBe(
      '“Day B” is still open. Its plan isn’t running now, so nothing more can be logged. Finish it to keep what you logged in your history.',
    );
    expect(card(host).querySelectorAll('[data-finish-only] bdi')).toHaveLength(1);
  });

  it('offers no Also scheduled today, nor more sessions, beside it', async () => {
    const { host } = await render({
      ...trainee(),
      day: day([workout(), workout({ sessionId: 'session-c', name: 'Conditioning' })]),
      upcoming: closed(),
    });
    expect(textOf(card(host))).not.toContain('Also scheduled today');
    expect(textOf(card(host))).not.toContain('more session');
    expect(card(host).querySelectorAll('a.text-link')).toHaveLength(1);
    expect(textOf(card(host).querySelector('[data-finish-only]'))).toBe(SENTENCE);
  });

  it('hands the day’s store a workout begun, so the plate reads CONTINUE with its arc (L210)', async () => {
    await render({ ...trainee(), day: day([]), upcoming: closed() });
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      kind: 'in-progress',
      sessionId: 'session-d',
      name: 'Day B',
      setsLogged: 1,
      sets: 3,
    });
  });

  it('leaves an earlier session left open under a running plan as it was', async () => {
    const { host } = await render({
      ...trainee(),
      day: day([workout()]),
      upcoming: closed(false, null),
    });
    const today = card(host);
    expect(textOf(today.querySelector('.today-state'))).toBe('Started Fri 18 Sep');
    expect(today.querySelector('[data-finish-only], [data-open-workout]')).toBeNull();
    expect(textOf(today)).toContain('Top set first.');
    expect(textOf(today)).toContain('Also scheduled today: Upper Body — Strength B');
  });

  it('leaves a coach’s client’s earlier session as it was', async () => {
    const { host } = await render({ day: day([]), upcoming: closed(false, null) });
    const today = card(host);
    expect(textOf(today.querySelector('.today-state'))).toBe('Started Fri 18 Sep');
    expect(today.querySelector('[data-finish-only], [data-open-workout]')).toBeNull();
    expect(textOf(today)).not.toContain('Finish your workout');
  });

  it('shows the same card on Max where the read marks the workout', async () => {
    const { host } = await render({ ...maxTrainee(), day: day([]), upcoming: closed() });
    expect(textOf(card(host).querySelector('.today-state'))).toBe('Finish your workout');
    expect(textOf(card(host).querySelector('[data-finish-only]'))).toBe(SENTENCE);
  });
});

describe('ClientToday: a workout of one’s own beside a program (TRN-045, CX20b6)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const card = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-day-card]')!;
  const offer = (host: HTMLElement) => card(host).querySelector<HTMLElement>('[data-starter-own]');
  const done = workout({ status: 'Completed', workoutExecutionId: 'execution-b' });
  /** A day of the program with nothing due: its block covers today, and the next session is Tuesday's. */
  const restDay = () =>
    upcoming({ nextSession: { sessionId: 'session-c', date: '2026-09-22', name: 'Lower A' } });

  it('offers the link alone beside a session due, on the hero’s ground, and starts one through the start card’s start', async () => {
    const { fixture, host, ownApi } = await render({ ...trainee(), day: day([workout()]) });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    refresh.mockClear();

    expect(card(host).classList).toContain('today-card--hero');
    expect(textOf(card(host).querySelector('h2'))).toBe('Upper Body — Strength B');
    // Beside a session due the link stands alone (L218), a text button: the plate stays the day's one button.
    expect(textOf(offer(host))).toBe('Start a workout of your own');
    const start = offer(host)!.querySelector<HTMLButtonElement>('button')!;
    expect(start.classList).toContain('tb-button--link');
    expect(card(host).querySelectorAll('button')).toHaveLength(1);
    expect(card(host).querySelector('.tb-button--filled, .tb-button--outlined')).toBeNull();
    // After the card's own lines, the hint first.
    const hint = card(host).querySelector('.hint')!;
    expect(
      hint.compareDocumentPosition(offer(host)!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The plate keeps the session due.
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      kind: 'scheduled',
      sessionId: 'session-b',
    });

    press(host, 'Start a workout of your own');
    await settle(fixture);

    expect(ownApi.start).toHaveBeenCalledWith();
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      ownApi.start.mock.invocationCallOrder[0],
    );
    expect(navigate).toHaveBeenCalledWith('/training/today?sessionId=own-new');
  });

  it('keeps the lead-in on a session done today and on the program’s rest day', async () => {
    const completed = await render({ ...trainee(), day: day([done]) });
    expect(textOf(card(completed.host).querySelector('h2'))).toBe('Upper Body — Strength B');
    expect(textOf(offer(completed.host))).toBe(
      'At the gym today anyway? Start a workout of your own',
    );
    // View workout stays as it was, outlined.
    expect(card(completed.host).querySelector('a.today-action')?.classList).toContain(
      'tb-button--outlined',
    );
    TestBed.resetTestingModule();

    const rest = await render({ ...trainee(), day: day([]), upcoming: restDay() });
    expect(textOf(card(rest.host).querySelector('h2'))).toBe('Rest day');
    expect(card(rest.host).classList).not.toContain('today-card--hero');
    expect(textOf(offer(rest.host))).toBe('At the gym today anyway? Start a workout of your own');
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({ kind: 'rest-day' });
  });

  it('says a refused start under the link, in the page’s words', async () => {
    const { fixture, host } = await render({
      ...trainee(),
      day: day([workout()]),
      ownApi: {
        start: vi.fn(() =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: {
                  code: 'own_workout_daily_limit',
                  message:
                    'You have started 10 workouts today, the most one day holds. Start the next one tomorrow.',
                },
              }),
          ),
        ),
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    press(host, 'Start a workout of your own');
    await settle(fixture);

    const problem = offer(host)!.nextElementSibling!;
    expect(problem.getAttribute('role')).toBe('alert');
    expect(textOf(problem)).toBe(
      'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers none while a program’s workout is in progress, today’s or an earlier one (L217)', async () => {
    const today = await render({
      ...trainee(),
      day: day([workout({ status: 'InProgress', workoutExecutionId: 'execution-b' })]),
    });
    expect(textOf(card(today.host).querySelector('.today-state'))).toContain('In progress');
    expect(offer(today.host)).toBeNull();
    TestBed.resetTestingModule();

    const earlier = workout({
      sessionId: 'session-a',
      name: 'Lower A',
      status: 'InProgress',
      workoutExecutionId: 'execution-a',
      startedAtUtc: '2026-09-18T07:00:00.000Z',
    });
    const before = await render({
      ...trainee(),
      day: day([]),
      upcoming: upcoming({
        timeZoneId: 'Asia/Beirut',
        unfinishedWorkouts: [{ date: '2026-09-18', workout: earlier, hasMoreNotes: false }],
      }),
    });
    expect(textOf(card(before.host).querySelector('h2'))).toBe('Lower A');
    expect(offer(before.host)).toBeNull();
  });

  it('offers none on Max (L215), nor to a coach’s client', async () => {
    const onMax = await render({ ...maxTrainee(), day: day([workout()]) });
    expect(textOf(card(onMax.host).querySelector('h2'))).toBe('Upper Body — Strength B');
    expect(offer(onMax.host)).toBeNull();
    TestBed.resetTestingModule();

    const maxRest = await render({ ...maxTrainee(), day: day([]), upcoming: restDay() });
    expect(textOf(card(maxRest.host).querySelector('h2'))).toBe('Rest day');
    expect(offer(maxRest.host)).toBeNull();
    TestBed.resetTestingModule();

    const client = await render({ day: day([done]) });
    expect(offer(client.host)).toBeNull();
    TestBed.resetTestingModule();

    const clientRest = await render({ day: day([]), upcoming: restDay() });
    expect(offer(clientRest.host)).toBeNull();
  });

  it('names a program’s session due today on the card of a workout of one’s own, linked to the player (L219)', async () => {
    const { host } = await render({ ...trainee(), day: dayWithOwn(ownWorkout(), [workout()]) });

    const today = card(host);
    expect(textOf(today.querySelector('h2'))).toBe('Your workout');
    const also = today.querySelector<HTMLAnchorElement>('a[data-also-today]')!;
    expect(textOf(also)).toBe('Also scheduled today: Upper Body — Strength B');
    expect(also.classList).toContain('text-link');
    expect(also.getAttribute('href')).toBe('/training/today?sessionId=session-b');
    expect(also.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
    // No offer to start another beside the one open, and the plate carries on the workout of one's own.
    expect(offer(host)).toBeNull();
    expect(TestBed.inject(ClientDayStore).day()).toMatchObject({
      kind: 'own-in-progress',
      sessionId: 'own-1',
    });
  });

  it('names none once today’s sessions are done, nor on a day with none', async () => {
    const finished = await render({ ...trainee(), day: dayWithOwn(ownWorkout(), [done]) });
    expect(textOf(card(finished.host).querySelector('h2'))).toBe('Your workout');
    expect(finished.host.querySelector('[data-also-today]')).toBeNull();
    TestBed.resetTestingModule();

    const none = await render({ ...trainee(), day: dayWithOwn(ownWorkout()), upcoming: restDay() });
    expect(textOf(card(none.host).querySelector('h2'))).toBe('Your workout');
    expect(none.host.querySelector('[data-also-today]')).toBeNull();
  });
});

/**
 * Sets in chalk, everywhere (the trainee fix plan's CX34b2 item 4): Today names the chosen space's sets waiting on this
 * phone in one line above the day's card, and starts the queue as it loads. The line's states are its own spec's
 * (today-sets-waiting.spec.ts).
 */
describe('ClientToday, sets waiting on this phone (trainee fix plan CX34b2)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('names them in one line above the day’s card, another space’s not counted, and starts the queue', async () => {
    const kept = (setPerformanceId: string, tenantId = 'tenant-1') => ({
      key: `key-${setPerformanceId}-${tenantId}`,
      tenantId,
      workoutExecutionId: 'execution-1',
      sessionId: 'session-1',
      setPerformanceId,
      body: {
        repetitions: 8,
        load: 60,
        loadUnit: 'Kilogram',
        rpe: 8,
        rir: null,
        isCompleted: true,
      },
      version: 3,
      queuedAt: '2026-12-13T10:00:00.000Z',
      sent: true,
      optionsOpen: false,
    });
    sessionStorage.setItem(
      'tb.me:maya:sets-waiting',
      JSON.stringify({ v: 1, writes: [kept('set-1'), kept('set-2'), kept('set-1', 'tenant-2')] }),
    );
    // The queue reads the workout before sending a write it sent before; the read never answers here.
    const get = vi.fn(() => new Subject<never>());
    const { host } = await render({ ownApi: { get } });

    const line = host.querySelector('[data-sets-waiting]');
    expect(textOf(line)).toBe('2 sets are waiting for a signal. They’re sent by themselves.');
    const dayCard = host.querySelector('[data-day-card]')!;
    expect(line!.compareDocumentPosition(dayCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(get).toHaveBeenCalledWith('execution-1');
  });
});
