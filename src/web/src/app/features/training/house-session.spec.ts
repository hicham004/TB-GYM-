import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { HouseSessionView } from '../../core/api/generated';
import { clientGuard } from '../../core/auth/auth.guards';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { REDESIGNED } from '../../core/theme/redesigned-route';
import { settle } from '../../../testing/dom';
import { fakeHealthCheck } from '../../../testing/health-check';
import { access } from '../../../testing/exercise-fixtures';
import {
  BASE_1_LISTING,
  houseSessionView,
  sessionMove,
  starterSessionId,
} from '../../../testing/house-program-fixtures';
import { ownWorkoutView } from '../../../testing/own-workout-fixtures';
import { HouseSessionPage, openedFrom } from './house-session';
import { OwnWorkoutApi } from './own-workout-api';
import { StarterApi } from './starter-api';
import { trainingRoutes } from './training.routes';

/** The shelf, Today, the player and a past workout, in place of theirs. */
@Component({ template: '<p>The shelf</p>' })
class ShelfStub {}
@Component({ template: '<p>Today</p>' })
class TodayStub {}
@Component({ template: '<p>The player</p>' })
class PlayerStub {}
@Component({ template: '<p>A workout</p>' })
class WorkoutStub {}

const DAY_A = starterSessionId(1, 'Day A');
type Read = (id: string) => Observable<HouseSessionView>;

interface Options {
  readonly read?: Read;
  readonly start?: (id: string) => Observable<unknown>;
  /** The navigation's state the page was opened with. */
  readonly from?: 'programs' | 'program';
  /** The health self-check (CX15): faked to go on unless told; 'real' runs the gate and its sheet in the house. */
  readonly healthCheck?: ReturnType<typeof fakeHealthCheck> | 'real';
}

async function render(options: Options = {}) {
  const calls: string[] = [];
  const starters = {
    session: vi.fn<Read>(options.read ?? (() => of(houseSessionView()))),
  };
  const ownApi = {
    startFromHouseSession: vi.fn((id: string) => {
      calls.push('start');
      return options.start
        ? options.start(id)
        : of(ownWorkoutView({ workoutExecutionId: 'own-day-a', version: 1, exercises: [] }));
    }),
  };
  const api = {
    createMediaAccess: vi.fn((assetId: string) =>
      of(access({ assetId, kind: 'Video', url: `/api/media/${assetId}/content` })),
    ),
    createMediaAccessBatch: vi.fn(() => of({ items: [] })),
  };
  const refresh = vi.fn(() => {
    calls.push('refresh');
    return Promise.resolve();
  });
  const changed = vi.fn();
  const health = options.healthCheck ?? fakeHealthCheck();
  if (options.healthCheck === undefined && health !== 'real') {
    health.fake.ask.mockImplementation(async () => {
      calls.push('health');
      return true;
    });
  }
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: '', component: TodayStub },
        { path: 'training/house-programs', component: ShelfStub },
        { path: 'training/house-programs/:listingId', component: ShelfStub },
        { path: 'training/house-sessions/:sessionId', component: HouseSessionPage },
        { path: 'training/today', component: PlayerStub },
        { path: 'training/workouts/:workoutId', component: WorkoutStub },
      ]),
      { provide: StarterApi, useValue: starters },
      { provide: OwnWorkoutApi, useValue: ownApi },
      { provide: ApiClient, useValue: api },
      { provide: CsrfService, useValue: { refresh } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
      {
        provide: AuthStore,
        useValue: { user: signal({ id: 'account-1', email: 'trainee@example.com' }) },
      },
      ...(health === 'real' ? [] : [health.provider]),
      {
        provide: ClientDayStore,
        useValue: { day: signal({ localDate: '2026-11-14' }), changed },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  if (options.from) {
    // As the shelf opens it: the way back is named in the navigation's state.
    await harness.navigateByUrl('/training/house-programs');
    await TestBed.inject(Router).navigate(['/training/house-sessions', DAY_A], {
      state: { from: options.from },
    });
  } else {
    await harness.navigateByUrl(`/training/house-sessions/${DAY_A}`);
  }
  await settle(harness.fixture);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    starters,
    ownApi,
    refresh,
    changed,
    calls,
    navigate,
    health: health === 'real' ? null : health.fake,
    settle: () => settle(harness.fixture),
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const conflict = (code: string, message = 'The server’s own words.') =>
  new HttpErrorResponse({ status: 409, error: { code, message } });

/** The foot's line and the one action it offers, by its data attribute. */
function foot(host: HTMLElement) {
  const at = host.querySelector('[data-session-foot]')!;
  const action = at.querySelector<HTMLElement>(
    '[data-start-session], [data-carry-on], [data-to-programs], [data-open-workout]',
  );
  return {
    line: at.querySelector('[data-foot-line]')
      ? textOf(at.querySelector('[data-foot-line]'))
      : null,
    action: action
      ? [Object.keys(action.dataset).find((key) => key !== 'ngDebug') ?? '', textOf(action)]
      : null,
    href: action?.getAttribute('href') ?? null,
  };
}

describe('HouseSessionPage, a session of TB Gym’s program before it starts (CX11b1)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    vi.restoreAllMocks();
  });

  it('shows the program and week, the session, its note and moves, and Start', async () => {
    const { host, starters } = await render();

    expect(starters.session).toHaveBeenCalledExactlyOnceWith(DAY_A);
    expect(textOf(host.querySelector('[data-kicker]'))).toBe('Full Body Starter · Week 1');
    const heading = host.querySelector('h1')!;
    expect(textOf(heading)).toBe('Day A');
    expect(heading.getAttribute('dir')).toBe('auto');
    expect(textOf(host.querySelector('[data-lede]'))).toBe(
      '2 moves. Pick weights you could lift about 14 times.',
    );
    expect(textOf(host.querySelector('[data-session-note]'))).toBe(
      'Easy does it: the first week teaches the moves.',
    );
    const moves = Array.from(host.querySelectorAll('[data-move]'));
    expect(moves.map((move) => textOf(move.querySelector('h2')))).toEqual([
      'Goblet squat',
      'Dumbbell row',
    ]);
    expect(textOf(moves[0].querySelector('[data-sets]'))).toBe(
      '3 × 10–12 + 1 warm-up set · rest 1:30',
    );
    expect(textOf(moves[0].querySelector('[data-move-note]'))).toBe('Sit back, chest up.');
    // The lede says the number once; no move says it again.
    expect(host.querySelector('[data-could-lift]')).toBeNull();
    expect(moves[0].querySelector('app-exercise-demo')).not.toBeNull();
    expect(textOf(moves[0].querySelector('app-disclosure'))).toContain('How to do it');
    expect(textOf(moves[1].querySelector('[data-last-time]'))).toBe(
      'Last time · 10 Nov22.5 kg × 10',
    );
    // No demo and no words: no tools at all.
    expect(moves[1].querySelector('.tools')).toBeNull();
    expect(foot(host)).toEqual({
      line: null,
      action: ['startSession', 'Start Day A'],
      href: null,
    });
    // The way back names Today when the page was opened anywhere but the shelf.
    expect(textOf(host.querySelector('[data-back]'))).toBe('Today');
    expect(host.querySelector('[data-back]')?.getAttribute('href')).toBe('/');
  });

  it('names the shelf as the way back when the shelf opened it', async () => {
    const { host } = await render({ from: 'programs' });

    expect(textOf(host.querySelector('[data-back]'))).toBe('Programs');
    expect(host.querySelector('[data-back]')?.getAttribute('href')).toBe(
      '/training/house-programs',
    );
    expect(openedFrom(null)).toBe('today');
    expect(openedFrom({ from: 'elsewhere' })).toBe('today');
  });

  describe('a try’s way back (CX20b8, L236)', () => {
    const TRY = houseSessionView({
      kind: 'Try',
      listingId: BASE_1_LISTING,
      programName: 'Strength Base 1',
      sessionId: '00000000-0000-4000-8000-000000005001',
    });

    it.each([undefined, 'programs', 'program'] as const)(
      'leads to its program’s page, named with the program, when opened from %s',
      async (from) => {
        const { host } = await render({ read: () => of(TRY), from });
        const back = host.querySelector('[data-back]')!;

        expect(back.hasAttribute('data-back-program')).toBe(true);
        expect(textOf(back)).toBe('Strength Base 1');
        expect(back.getAttribute('href')).toBe(`/training/house-programs/${BASE_1_LISTING}`);
        expect(back.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
        expect(openedFrom({ from: 'program' })).toBe('program');
      },
    );

    it('draws no way back while a try’s door waits for the read, then the program’s', async () => {
      const pending = new Subject<HouseSessionView>();
      const { host, settle } = await render({ read: () => pending, from: 'program' });
      expect(host.querySelector('[data-back]')).toBeNull();

      pending.next(TRY);
      pending.complete();
      await settle();
      expect(textOf(host.querySelector('[data-back]'))).toBe('Strength Base 1');
    });

    it('goes to the shelf from a try’s door when the session cannot be read', async () => {
      const { host } = await render({
        read: () => throwError(() => new HttpErrorResponse({ status: 500 })),
        from: 'program',
      });

      expect(textOf(host.querySelector('[data-back]'))).toBe('Programs');
    });

    it('keeps a starter’s session’s way back as it came', async () => {
      const { host } = await render({ from: 'program' });

      expect(textOf(host.querySelector('[data-back]'))).toBe('Programs');
      expect(host.querySelector('[data-back]')?.getAttribute('href')).toBe(
        '/training/house-programs',
      );
    });
  });

  it('says each move’s own number when the moves differ, and a move out of the library', async () => {
    const { host } = await render({
      read: () =>
        of(
          houseSessionView({
            exercises: [
              sessionMove(),
              sessionMove({ name: 'Push-up' }, { couldLiftAbout: 12 }),
              sessionMove({ name: 'Cable fly', inUse: false }),
            ],
          }),
        ),
    });

    expect(textOf(host.querySelector('[data-lede]'))).toBe('2 moves.');
    expect(Array.from(host.querySelectorAll('[data-could-lift]')).map(textOf)).toEqual([
      'Pick a weight you could lift about 14 times.',
      'Pick a weight you could lift about 12 times.',
    ]);
    const out = host.querySelectorAll('[data-move]')[2];
    expect(out.classList).toContain('out');
    expect(textOf(out.querySelector('[data-move-out]'))).toBe(
      'Not in TB Gym’s exercise library now, so the workout leaves it out.',
    );
    expect(out.querySelector('[data-sets]')).toBeNull();
  });

  it('starts only after the antiforgery read, tells the day, and opens the player on the new workout', async () => {
    const page = await render();

    page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.click();
    await page.settle();

    // The health self-check first, before the token and the start (CX15).
    expect(page.calls).toEqual(['health', 'refresh', 'start']);
    expect(page.ownApi.startFromHouseSession).toHaveBeenCalledExactlyOnceWith(DAY_A);
    expect(page.changed).toHaveBeenCalledOnce();
    expect(page.navigate).toHaveBeenCalledWith(['/training/today'], {
      queryParams: { sessionId: 'own-day-a' },
    });
    expect(TestBed.inject(Router).url).toBe('/training/today?sessionId=own-day-a');
  });

  describe('the health self-check (CX15)', () => {
    afterEach(() => {
      document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
      sessionStorage.clear();
      localStorage.clear();
    });

    it('closed, sends nothing, and Start works again', async () => {
      const health = fakeHealthCheck(false);
      const page = await render({ healthCheck: health });
      const start = () => page.host.querySelector<HTMLButtonElement>('[data-start-session]')!;

      start().click();
      await page.settle();
      expect(health.fake.ask).toHaveBeenCalledTimes(1);
      expect(page.calls).toEqual([]);
      expect(start().disabled).toBe(false);
      start().click();
      await page.settle();
      expect(health.fake.ask).toHaveBeenCalledTimes(2);
      expect(page.ownApi.startFromHouseSession).not.toHaveBeenCalled();
    });

    it('asks once for two quick taps', async () => {
      let answer!: (goOn: boolean) => void;
      const health = fakeHealthCheck(() => new Promise<boolean>((resolve) => (answer = resolve)));
      const page = await render({ healthCheck: health });
      const start = page.host.querySelector<HTMLButtonElement>('[data-start-session]')!;

      start.click();
      start.click();
      await page.settle();
      expect(health.fake.ask).toHaveBeenCalledTimes(1);
      answer(true);
      await page.settle();
      expect(page.ownApi.startFromHouseSession).toHaveBeenCalledOnce();
    });

    it('opens the questions for a trainee; three No open the player', async () => {
      const page = await render({ healthCheck: 'real' });
      // No profile read is faked here, so it counts as not known: asked in TB Gym's own space.
      page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.click();
      await page.settle();
      await page.settle();
      const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(textOf(sheet.querySelector('.tb-modal__title'))).toBe('Before you start');
      expect(page.ownApi.startFromHouseSession).not.toHaveBeenCalled();
      sheet
        .querySelectorAll('fieldset')
        .forEach((group) => group.querySelector<HTMLInputElement>('input[value="no"]')!.click());
      await page.settle();
      Array.from(sheet.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => textOf(button) === 'Continue')!
        .click();
      await page.settle();
      await page.settle();

      expect(page.ownApi.startFromHouseSession).toHaveBeenCalledExactlyOnceWith(DAY_A);
      expect(TestBed.inject(Router).url).toBe('/training/today?sessionId=own-day-a');
    });

    it('goes straight on where this phone keeps a date', async () => {
      const today = new Date();
      sessionStorage.setItem(
        'tb.me:account-1:health-check',
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
      );
      const page = await render({ healthCheck: 'real' });
      page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.click();
      await page.settle();
      await page.settle();

      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(page.ownApi.startFromHouseSession).toHaveBeenCalledOnce();
    });
  });

  it('sends one start for two quick taps', async () => {
    const answer = new Subject<ReturnType<typeof ownWorkoutView>>();
    const page = await render({ start: () => answer });

    const start = page.host.querySelector<HTMLButtonElement>('[data-start-session]')!;
    start.click();
    await page.settle();
    start.click();
    await page.settle();
    answer.next(ownWorkoutView({ workoutExecutionId: 'own-day-a', version: 1, exercises: [] }));
    answer.complete();
    await page.settle();

    expect(page.ownApi.startFromHouseSession).toHaveBeenCalledOnce();
  });

  it('says a refused start under the foot, then the foot the server reads now', async () => {
    let reads = 0;
    const page = await render({
      read: () =>
        of(
          ++reads === 1
            ? houseSessionView()
            : houseSessionView({
                canStart: false,
                refusal: 'own_workout_in_progress',
                workout: null,
              }),
        ),
      start: () => throwError(() => conflict('own_workout_in_progress')),
    });

    page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.click();
    await page.settle();

    expect(page.starters.session).toHaveBeenCalledTimes(2);
    expect(page.navigate).not.toHaveBeenCalled();
    // The foot says it now, so the line under it goes.
    expect(page.host.querySelector('[data-start-problem]')).toBeNull();
    expect(foot(page.host)).toEqual({
      line: 'You have a workout you haven’t finished. Carry on with it, or finish it first.',
      action: ['carryOn', 'Carry on'],
      href: '/training/today',
    });
  });

  it('keeps Start and says a lost connection where the tap was', async () => {
    const page = await render({
      start: () => throwError(() => new HttpErrorResponse({ status: 0 })),
    });

    page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.click();
    await page.settle();

    const problem = page.host.querySelector('[data-start-problem]')!;
    expect(problem.getAttribute('role')).toBe('alert');
    expect(textOf(problem)).toBe('Couldn’t start it. Check your connection and try again.');
    expect(foot(page.host).action).toEqual(['startSession', 'Start Day A']);
    expect(page.host.querySelector<HTMLButtonElement>('[data-start-session]')!.disabled).toBe(
      false,
    );
  });

  describe('its foot, said before a tap', () => {
    const workout = (status: 'InProgress' | 'Completed') => ({
      workoutExecutionId: 'workout-1',
      status,
      startedOn: '2026-11-12',
    });
    const read = (overrides: Partial<HouseSessionView>) =>
      render({ read: () => of(houseSessionView(overrides)) });

    it('carries on the session’s own workout while it runs', async () => {
      const { host } = await read({
        workout: workout('InProgress'),
        canStart: false,
        refusal: 'own_workout_in_progress',
      });
      expect(foot(host)).toEqual({
        line: null,
        action: ['carryOn', 'Carry on'],
        href: '/training/today?sessionId=workout-1',
      });
    });

    it('opens the workout that did it', async () => {
      const { host } = await read({
        workout: workout('Completed'),
        canStart: false,
        refusal: 'starter_session_done',
      });
      expect(foot(host)).toEqual({
        line: 'Done on Thu 12 Nov.',
        action: ['openWorkout', 'Open workout'],
        href: '/training/workouts/workout-1',
      });
    });

    it('sends the unfollowed starter to its card on the shelf', async () => {
      const { host } = await read({ canStart: false, refusal: 'starter_not_followed' });
      expect(foot(host)).toEqual({
        line: 'Start Full Body Starter from its card first.',
        action: ['toPrograms', 'Programs'],
        href: '/training/house-programs',
      });
    });

    it('says a try day used, and a Pro program’s try kicker', async () => {
      const { host } = await read({
        kind: 'Try',
        programName: 'Strength Base 1',
        tried: true,
        canStart: false,
        refusal: 'try_day_used',
      });
      expect(textOf(host.querySelector('[data-kicker]'))).toBe(
        'Strength Base 1 · Week 1 · Free to try once',
      );
      expect(foot(host)).toEqual({
        line: 'You tried Day A of Strength Base 1 already. The whole program comes with Pro.',
        action: null,
        href: null,
      });
    });

    it('says a session with nothing left to start, and no button', async () => {
      const { host } = await read({
        exercises: [sessionMove({ inUse: false })],
        canStart: false,
        refusal: 'house_session_empty',
      });
      expect(foot(host)).toEqual({
        line: 'None of Day A’s moves is in TB Gym’s exercise library now, so there is nothing to start.',
        action: null,
        href: null,
      });
    });
  });

  describe('when it cannot show the session', () => {
    it('says training is closed, with the reason, and no foot', async () => {
      const { host } = await render({
        read: () => of(houseSessionView({ isAllowed: false, accessReason: 'WorkspaceBlocked' })),
      });
      const closed = host.querySelector('[data-session-closed]')!;
      expect(textOf(closed.querySelector('h1'))).toBe('Training is closed for now');
      expect(textOf(closed.querySelector('p'))).not.toBe('');
      expect(host.querySelector('[data-session-foot]')).toBeNull();
    });

    it('says a failed read and reads again on Try again', async () => {
      let reads = 0;
      const page = await render({
        read: () =>
          ++reads === 1
            ? throwError(() => new HttpErrorResponse({ status: 503 }))
            : of(houseSessionView()),
      });

      expect(textOf(page.host.querySelector('[role="alert"]'))).toBe(
        'This session couldn’t be loaded.',
      );
      Array.from(page.host.querySelectorAll('button'))
        .find((candidate) => textOf(candidate) === 'Try again')!
        .click();
      await page.settle();

      expect(page.starters.session).toHaveBeenCalledTimes(2);
      expect(textOf(page.host.querySelector('h1'))).toBe('Day A');
    });

    it('shows the app’s not-found page for a session that is not the reader’s', async () => {
      const { host } = await render({
        read: () => throwError(() => new HttpErrorResponse({ status: 404 })),
      });
      expect(host.querySelector('app-not-found')).not.toBeNull();
      expect(host.querySelector('.session-page')).toBeNull();
    });
  });
});

describe('the session page’s route (CX11b1)', () => {
  it('opens lazily for a client, under the tab bar, before Training’s redirect', async () => {
    const found = trainingRoutes.find(
      (candidate) => candidate.path === 'house-sessions/:sessionId',
    ) as Route;
    expect(found.canActivate).toEqual([clientGuard]);
    // Nothing is typed on the page, so nothing is asked before it is left.
    expect(found.canDeactivate).toBeUndefined();
    expect(found.title).toBe('Session | TB Gym');
    expect(found.data).toEqual(REDESIGNED);
    expect(await found.loadComponent!()).toBe(HouseSessionPage);
    const paths = trainingRoutes.map((candidate) => candidate.path);
    expect(paths.indexOf('house-sessions/:sessionId')).toBeLessThan(paths.indexOf(''));
  });
});
