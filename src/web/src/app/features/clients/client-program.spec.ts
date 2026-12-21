import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  ClientCommercialOverview,
  ClientEnrollment,
  CoachClientDetails,
  WorkspaceDetails,
} from '../../core/api/api.models';
import type { CoachClientProgramView, TrainingMesocycleView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  cancelledBlock,
  closedProgram,
  coachProgram,
  endedBlock,
  completedBlock,
  planClosedBlock,
  plannedBlock,
  runningBlock,
} from '../../../testing/client-program-fixtures';
import {
  chooseDay,
  chooseOption,
  chosenDay,
  formSummary,
  press,
  query,
  selectField,
  settle,
  toggleFold,
  type,
} from '../../../testing/dom';
import {
  liftStanding,
  liftWeightsApplied,
  standingReason,
  standingSet,
} from '../../../testing/lift-weight-fixtures';
import { ClientProgramApi } from './client-program-api';
import { ClientProgram } from './client-program';
import { ClientWorkspaceContext } from './client-workspace.context';

const PROFILE = {
  id: 'client-1',
  firstName: 'Maya',
  lastName: 'Fakhoury',
  onboardingStatus: 'Completed',
  version: 3,
  release: null,
} as unknown as CoachClientDetails;

function plan(overrides: Partial<ClientEnrollment> = {}): ClientEnrollment {
  return {
    id: 'enrollment-1',
    productName: 'Online Coaching',
    offerLabel: '12 weeks',
    startDate: '2026-09-01',
    endDateExclusive: '2026-11-24',
    lastActiveDate: '2026-11-23',
    storedStatus: 'Active',
    effectiveStatus: 'Active',
    balanceAmount: 0,
    features: ['Training'],
    ...overrides,
  } as ClientEnrollment;
}

interface Options {
  program?: CoachClientProgramView;
  /** Replaces the program read, to fail it or to answer differently the second time. */
  getProgram?: () => Observable<CoachClientProgramView>;
  /** What the program's training maxes read answers; by default the program uses none. */
  maxes?: unknown;
  enrollments?: ClientEnrollment[];
  featureAccess?: ClientCommercialOverview['featureAccess'];
  url?: string;
  api?: Record<string, unknown>;
  programApi?: Record<string, unknown>;
}

const NO_MAXES = {
  mesocycleId: 'block-lean',
  version: 4,
  loadUnit: 'Kilogram',
  isClosed: false,
  maxes: [],
};

async function render(options: Options = {}) {
  const getProgram = options.getProgram
    ? vi.fn(options.getProgram)
    : vi.fn(() => of(options.program ?? coachProgram()));
  const programApi = {
    getProgram,
    getTrainingMaxes: vi.fn(() => of(options.maxes ?? NO_MAXES)),
    previewTrainingMaxes: vi.fn(() => of({})),
    applyTrainingMaxes: vi.fn(() => of({})),
    renameProgram: vi.fn(() => of({})),
    getPreviousMaxes: vi.fn(() =>
      of({ mesocycleId: null, programName: null, lastDay: null, loadUnit: null, maxes: [] }),
    ),
    ...options.programApi,
  };
  const api = {
    setMesocycleWeekPublished: vi.fn(() => of({})),
    updateMesocycleVisibility: vi.fn(() => of({})),
    cancelTrainingMesocycle: vi.fn(() => of({})),
    completeTrainingMesocycle: vi.fn(() => of({})),
    rescheduleMesocycle: vi.fn(() => of({})),
    getTrainingMesocycle: vi.fn(() => of(null)),
    listSavedSessions: vi.fn(() => of([])),
    listProgramTemplates: vi.fn(() => of({ items: [], total: 0 })),
    listStrengthMaxes: vi.fn(() => of({ items: [], total: 0 })),
    searchExercises: vi.fn(() => of({ items: [], total: 0 })),
    getWorkspace: vi.fn(() => of({ currentDate: '2026-10-01', weekStartsOn: 'Monday' })),
    getCoachWorkoutDetail: vi.fn(() =>
      of({ isAllowed: true, accessReason: 'Granted', detail: null, nextNotesSkip: null }),
    ),
    ...options.api,
  };
  const csrf = { refresh: vi.fn().mockResolvedValue(undefined) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'clients/:clientId/training', component: ClientProgram },
        { path: 'clients/:clientId/training/:mesocycleId/edit', children: [] },
      ]),
      ClientWorkspaceContext,
      { provide: ApiClient, useValue: api },
      { provide: ClientProgramApi, useValue: programApi },
      { provide: CsrfService, useValue: csrf },
      {
        provide: TenantStore,
        useValue: { selectedTenantId: signal('tenant-1'), isOwner: signal(true) },
      },
    ],
  });
  const context = TestBed.inject(ClientWorkspaceContext);
  context.clientId.set('client-1');
  context.profile.set(PROFILE);
  context.plans.set({
    clientProfileId: 'client-1',
    isRelationshipBlocked: false,
    featureAccess: options.featureAccess ?? [],
    enrollments: options.enrollments ?? [plan()],
  } as ClientCommercialOverview);
  context.workspace.set({ currentDate: '2026-10-01', weekStartsOn: 'Monday' } as WorkspaceDetails);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/clients/client-1/training', ClientProgram);
  await settle(harness.fixture);
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    api,
    csrf,
    context,
    getProgram,
    programApi,
    router: TestBed.inject(Router),
  };
}

const all = (host: ParentNode, selector: string) =>
  Array.from(host.querySelectorAll<HTMLElement>(selector));
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

describe('a client’s Training', () => {
  afterEach(() => {
    document.body
      .querySelectorAll('.cdk-overlay-container')
      .forEach((node) => node.replaceChildren());
    TestBed.resetTestingModule();
  });

  describe('the running program', () => {
    it('opens on it: its week, its dates, how far it has got and every week side by side', async () => {
      const { host } = await render();

      expect(textOf(host.querySelector('.eyebrow'))).toBe('Week 3 of 6');
      expect(textOf(host.querySelector('#program-title'))).toBe('Lean & Strong · Phase 2');
      expect(all(host, '.facts li').map(textOf)).toEqual([
        'Mon 14 Sep – Sun 25 Oct',
        '9 of 24 workouts done',
        '1 missed',
      ]);
      expect(all(host, '.week h3').map(textOf)).toEqual([
        'Week 1',
        'Week 2',
        'Week 3',
        'Week 4',
        'Week 5',
        'Week 6',
      ]);
      const current = host.querySelector('.week.current');
      expect(textOf(current?.querySelector('h3'))).toBe('Week 3');
      expect(textOf(current?.querySelector('.now'))).toBe('This week');
    });

    it('says first that a trainee of the house stopped it, before its dates, under “Cancelled” (TRN-053, L322)', async () => {
      const { host } = await render({
        program: coachProgram([cancelledBlock({ stoppedOn: '2026-09-30' })]),
      });

      expect(textOf(host.querySelector('.eyebrow'))).toBe('Cancelled');
      expect(all(host, '.facts li').map(textOf)).toEqual([
        'Maya stopped it on Wed 30 Sep.',
        'Mon 4 May – Sun 17 May',
        '2 of 8 workouts done',
      ]);
      expect(host.querySelector('.facts li.warm')).toBeNull();
    });

    it('says a plan-closed program is closed, in the warm colour and in order, with its sessions closed (TRN-053, L323)', async () => {
      const { host } = await render({ program: coachProgram([planClosedBlock()]) });

      expect(textOf(host.querySelector('.eyebrow'))).toBe('Plan closed');
      expect(textOf(host.querySelector('#program-title'))).toBe('Strength Base 1');
      expect(
        all(host, '.facts li').map((item) => [textOf(item), item.classList.contains('warm')]),
      ).toEqual([
        ['Maya’s plan for this program isn’t running now, so its sessions are closed.', true],
        ['Only the workout left open can be finished.', true],
        ['Mon 14 Sep – Sun 11 Oct', false],
        ['8 of 16 workouts done', false],
        ['1 missed', true],
      ]);
      const current = host.querySelector('.week.current');
      expect(textOf(current?.querySelector('h3'))).toBe('Week 3');
      expect(textOf(host)).toContain('Closed');
      expect(textOf(host)).not.toContain('Not shared');
      expect(textOf(host)).not.toContain('Upcoming');
    });

    it('marks each workout of the current week by what happened, in words', async () => {
      const { host } = await render();

      const sessions = all(host.querySelector('.week.current')!, 'button.session');

      expect(sessions.map((session) => session.getAttribute('data-mark'))).toEqual([
        'done',
        'done',
        'today',
        'upcoming',
      ]);
      expect(sessions.map((session) => textOf(session.querySelector('.s-mark')))).toEqual([
        'Done',
        'Done',
        'Today',
        'Upcoming',
      ]);
      expect(
        ['.s-day', '.s-mark', '.s-name', '.s-detail'].map((part) =>
          textOf(sessions[2].querySelector(part)),
        ),
      ).toEqual(['Thu 1 Oct', 'Today', 'Lower B', '4 exercises · 12 sets']);
    });

    it('tells a week that is shared but locked from one that is not shared', async () => {
      const { host } = await render();

      const weeks = all(host, '.week');
      const boxes = weeks.map((week) =>
        week.querySelector<HTMLInputElement>('input[type="checkbox"]')!,
      );

      expect(boxes.map((box) => box.checked)).toEqual([true, true, true, true, false, false]);
      expect(textOf(weeks[3].querySelector('.share-note'))).toBe('Shared · opens Mon 5 Oct');
      expect(weeks[4].querySelector('.share-note')).toBeNull();
      expect(
        all(weeks[4], 'button.session').map((session) => session.getAttribute('data-mark')),
      ).toEqual(Array(4).fill('unshared'));
      // Each box names its week, so a list of boxes is not six of the same.
      expect(boxes[3].getAttribute('aria-label')).toBe('Week 4: Shared with Maya');
    });

    it('speaks of programs and weeks, with no engine words and no raw dates', async () => {
      const { host } = await render({
        program: coachProgram([runningBlock(), plannedBlock(), completedBlock()]),
      });

      const text = textOf(host);

      for (const word of ['snapshot', 'mesocycle', 'enrollment', 'working max', 'transform']) {
        expect(text.toLowerCase()).not.toContain(word);
      }
      expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(text).not.toContain('Asia/Beirut');
    });

    it('shows one week at a time under a row of week numbers, starting on this week', async () => {
      const { harness, host } = await render();

      const picks = all(host, '.pick');
      expect(picks.map((pick) => pick.getAttribute('aria-pressed'))).toEqual([
        'false',
        'false',
        'true',
        'false',
        'false',
        'false',
      ]);
      expect(all(host, '.week.shown').map((week) => textOf(week.querySelector('h3')))).toEqual([
        'Week 3',
      ]);

      picks[4].click();
      await settle(harness.fixture);

      expect(all(host, '.week.shown').map((week) => textOf(week.querySelector('h3')))).toEqual([
        'Week 5',
      ]);
      expect(picks[4].getAttribute('aria-label')).toBe('Week 5, 12–18 Oct');
    });
  });

  describe('when training is not open, or nothing is assigned', () => {
    it('says why a lapsed plan hides the program, and offers the way forward', async () => {
      const { host } = await render({
        program: closedProgram('Expired'),
        enrollments: [plan({ storedStatus: 'Expired', effectiveStatus: 'Expired' })],
      });

      expect(textOf(host)).toContain('Maya’s plan has ended, so their training isn’t shown.');
      expect(host.querySelector('.timeline')).toBeNull();
      expect(host.querySelector('app-client-strength')).toBeNull();
      expect(textOf(host.querySelector('a'))).toBe('Open Service & access');
      // A plan that is over cannot take a new program, so none is offered.
      expect(host.querySelector('button.tb-button')).toBeNull();
    });

    describe('before a booked plan begins (TRN-023)', () => {
      const booked = {
        enrollments: [
          plan({
            startDate: '2026-10-12',
            endDateExclusive: '2026-12-01',
            lastActiveDate: '2026-11-30',
          }),
        ],
        featureAccess: [
          {
            feature: 'Training',
            isAllowed: false,
            reason: 'NotStarted',
            enrollmentId: 'enrollment-1',
            accessibleFrom: '2026-10-12',
            accessibleUntilExclusive: '2026-12-01',
          },
        ] as ClientCommercialOverview['featureAccess'],
      };

      it('shows the program lined up and says from when the client sees it', async () => {
        const { host } = await render({
          ...booked,
          program: coachProgram([plannedBlock({ start: '2026-10-12' })], {
            accessReason: 'NotStarted',
          }),
        });

        expect(all(host, '.facts li').map(textOf)).toContain(
          'Maya sees it from Mon 12 Oct, when the plan starts',
        );
        expect(host.querySelector('.timeline')).not.toBeNull();
      });

      it('says when a plan waiting for its payment starts', async () => {
        const { host } = await render({
          ...booked,
          featureAccess: [{ ...booked.featureAccess[0], reason: 'PaymentRequired' }],
          program: coachProgram([plannedBlock({ start: '2026-10-12' })], {
            accessReason: 'PaymentRequired',
          }),
        });

        expect(all(host, '.facts li').map(textOf)).toContain(
          'Maya sees it from Mon 12 Oct, once the plan is paid',
        );
      });

      it('invites a first program before the plan begins', async () => {
        const { host } = await render({
          ...booked,
          program: coachProgram([], { accessReason: 'NotStarted' }),
        });

        expect(textOf(host)).toContain(
          'Maya’s plan starts Mon 12 Oct. Assign a program now and Maya sees it from that day.',
        );
        expect(all(host, 'button').map(textOf)).toContain('Assign program');
      });

      it('says nothing of it beside a program that is running', async () => {
        const { host } = await render();

        expect(all(host, '.facts li').map(textOf).join(' ')).not.toContain('sees it from');
      });

      it('says nothing of it beside an earlier program that ended', async () => {
        const { host } = await render({
          ...booked,
          program: coachProgram([endedBlock()], { accessReason: 'NotStarted' }),
        });

        expect(all(host, '.facts li').map(textOf).join(' ')).not.toContain('sees it from');
      });
    });

    it('does not offer to open a plan for someone who has left', async () => {
      const { host } = await render({ program: closedProgram('MembershipInactive') });

      expect(textOf(host)).toContain('no longer with you');
      expect(host.querySelector('a')).toBeNull();
    });

    it('invites a first program when none is assigned', async () => {
      const { host } = await render({ program: coachProgram([]) });

      expect(textOf(host.querySelector('app-empty-state h2'))).toBe('No program yet');
      expect(textOf(host)).toContain('Maya sees it as soon as its first week opens.');
      expect(all(host, 'button').map(textOf)).toContain('Assign program');
      // The strength history is there for a client whose training is open.
      expect(host.querySelector('app-client-strength')).not.toBeNull();
    });

    describe('a trainee of the house (N9c5a)', () => {
      const free = plan({
        id: 'enrollment-free',
        productName: 'Free',
        offerLabel: 'Free',
        startDate: '2026-09-14',
        endDateExclusive: '2027-09-14',
        lastActiveDate: '2027-09-13',
        houseTier: 'Free',
      });

      it('says Free alone covers the trainee’s own workouts and no program, and points to Service & access', async () => {
        const { host, router } = await render({ program: coachProgram([]), enrollments: [free] });

        expect(textOf(host.querySelector('app-empty-state h2'))).toBe('No program yet');
        expect(textOf(host.querySelector('app-empty-state'))).toContain(
          'Maya is on Free alone, which covers their own workouts and no program. Assign one once a plan with training is booked on Service & access.',
        );
        expect(all(host, 'button').map(textOf)).not.toContain('Assign program');
        const link = host.querySelector<HTMLAnchorElement>('app-empty-state a')!;
        expect(textOf(link)).toBe('Open Service & access');
        expect(link.getAttribute('href')).toBe('/clients/client-1/service');
        expect(router.url).toBe('/clients/client-1/training');
      });

      it('opens no Assign program from the address for a trainee on Free alone', async () => {
        const { host, router } = await render({
          program: coachProgram([]),
          enrollments: [free],
          url: '/clients/client-1/training?action=assign',
        });

        expect(dialog()).toBeNull();
        expect(router.url).toBe('/clients/client-1/training');
        expect(textOf(host)).toContain('Maya is on Free alone');
      });

      it('offers Assign program under Max beside Free, with the words of a coach’s client', async () => {
        const { host } = await render({
          program: coachProgram([]),
          enrollments: [free, plan({ id: 'enrollment-max', houseTier: 'Max' })],
        });

        expect(textOf(host)).toContain('Maya sees it as soon as its first week opens.');
        expect(textOf(host)).not.toContain('Free alone');
        expect(all(host, 'button').map(textOf)).toContain('Assign program');
      });
    });

    it('says the program could not be loaded, and tries again', async () => {
      let attempts = 0;
      const { harness, host } = await render({
        getProgram: () =>
          ++attempts === 1 ? throwError(() => new Error('offline')) : of(coachProgram()),
      });

      expect(textOf(host.querySelector('[role="alert"]'))).toBe('The program could not be loaded.');
      expect(host.querySelector('.timeline')).toBeNull();

      press(host, 'Try again');
      await settle(harness.fixture);

      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(textOf(host.querySelector('.eyebrow'))).toBe('Week 3 of 6');
    });
  });

  describe('the other programs', () => {
    it('lists the ones running or coming and the earlier ones, and opens one on a tap', async () => {
      const program = coachProgram([
        plannedBlock(),
        runningBlock(),
        completedBlock(),
        cancelledBlock(),
      ]);
      const { harness, host } = await render({ program });

      expect(all(host, '.others .group').map(textOf)).toEqual(['Current and next', 'Earlier']);
      expect(
        all(host, '.others .row').map((row) => textOf(row.querySelector('.row-name'))),
      ).toEqual(['Strength Base', 'Foundations', 'Summer Reset']);
      const first = host.querySelector('.others .row')!;
      expect(textOf(first.querySelector('.row-meta'))).toBe('Mon 26 Oct – Sun 8 Nov · 8 workouts');
      expect(textOf(first.querySelector('app-status-pill'))).toBe('Starts Mon 26 Oct');

      all(host, '.others .row')[1].click();
      await settle(harness.fixture);

      expect(textOf(host.querySelector('#program-title'))).toBe('Foundations');
      expect(textOf(host.querySelector('.eyebrow'))).toBe('Completed');
      // The one that was open is now in the list.
      expect(all(host, '.others .row-name').map(textOf)).toContain('Lean & Strong · Phase 2');
      // Another program is running, so a finished one does not ask for a new one.
      expect(all(host, '.hero-actions button').map(textOf)).toEqual(['Manage program']);
    });

    it('keeps the program’s history in a closed fold under its header, with the cancel reason (LOST-6)', async () => {
      const lifecycle = [
        {
          id: 'e1',
          eventType: 'Assigned' as const,
          fromStatus: null,
          toStatus: 'Active' as const,
          reason: 'Assigned from a published program template.',
          occurredAtUtc: '2026-05-01T09:00:00Z',
          actorUserId: 'owner-1',
        },
        {
          id: 'e2',
          eventType: 'Cancelled' as const,
          fromStatus: 'Active' as const,
          toStatus: 'Cancelled' as const,
          reason: 'Moved to a gym program',
          occurredAtUtc: '2026-05-11T09:00:00Z',
          actorUserId: 'owner-1',
        },
      ];
      const { harness, host } = await render({
        program: coachProgram([cancelledBlock({ lifecycle })]),
      });

      const history = host.querySelector<HTMLElement>('.hero [data-program-history]')!;
      expect(history.querySelector('details')?.open).toBe(false);
      expect(textOf(history.querySelector('summary'))).toBe('History (2)');
      await toggleFold(harness.fixture, history, 'History (2)');
      expect(all(history, 'li').map(textOf)).toEqual([
        'Assigned Fri 1 May',
        'Cancelled Mon 11 May Moved to a gym program',
      ]);
    });

    it('asks for a new program when the one in front of the coach is over and none is lined up', async () => {
      const { host } = await render({ program: coachProgram([completedBlock()]) });

      expect(all(host, '.hero-actions button').map(textOf)).toEqual([
        'Assign program',
        'Manage program',
      ]);
      expect(host.querySelector('.others')).toBeNull();
    });
  });

  describe('sharing a week', () => {
    it('shares or stops sharing a week with the program’s token, then reads the program again', async () => {
      const { harness, host, api, csrf, getProgram, context } = await render();
      const week5 = all(host, '.week')[4];
      const box = week5.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

      box.checked = true;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(csrf.refresh).toHaveBeenCalled();
      expect(api['setMesocycleWeekPublished']).toHaveBeenCalledWith(
        'block-lean',
        'block-lean-week5',
        {
          isPublished: true,
          version: 4,
        },
      );
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(context.notice()).toBe('Week 5 is shared with Maya.');
    });

    it('puts the box back and says so when the week could not be changed', async () => {
      const conflict = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'concurrency_conflict',
          message: 'Training data was changed by another request.',
        },
      });
      const { harness, host, context } = await render({
        api: { setMesocycleWeekPublished: vi.fn(() => throwError(() => conflict)) },
      });
      const box = all(host, '.week')[4].querySelector<HTMLInputElement>('input[type="checkbox"]')!;

      box.checked = true;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(box.checked).toBe(false);
      expect(context.error()).toContain('changed somewhere else');
      expect(context.notice()).toBeNull();
    });

    it('keeps the program on screen, and says so, when only the re-read after a change fails', async () => {
      let reads = 0;
      const { harness, host, context } = await render({
        getProgram: () =>
          ++reads === 1 ? of(coachProgram()) : throwError(() => new Error('offline')),
      });
      const box = all(host, '.week')[4].querySelector<HTMLInputElement>('input[type="checkbox"]')!;

      box.checked = true;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(host.querySelector('.timeline')).not.toBeNull();
      expect(context.error()).toBe(
        'The program could not be refreshed. Reload the page to see it as it is now.',
      );
      // The boxes work again once the attempt is over.
      expect(box.disabled).toBe(false);
    });

    it('cannot change the weeks of a program that is over', async () => {
      const { host } = await render({ program: coachProgram([completedBlock()]) });

      expect(
        all(host, '.week input[type="checkbox"]').every(
          (box) => (box as HTMLInputElement).disabled,
        ),
      ).toBe(true);
    });
  });

  describe('can see finished programs (critique B19)', () => {
    const LABEL = 'Can see finished programs';

    function finishedBox(host: HTMLElement): HTMLInputElement | null {
      const label = all(host, 'label').find((item) => textOf(item) === LABEL);
      return label ? (label.parentElement!.querySelector('input') as HTMLInputElement) : null;
    }

    it('starts ticked and says what turning it off does, naming the client', async () => {
      const { host } = await render();
      const box = finishedBox(host)!;

      expect(box.checked).toBe(true);
      expect(box.disabled).toBe(false);
      const help = host.querySelector(`#${box.getAttribute('aria-describedby')}`);
      expect(textOf(help)).toBe(
        'Turn this off and Maya no longer sees finished programs on Training. Their running and next programs, logged workouts, records and progress stay.',
      );
    });

    it('shows the choice the coach made, with a finished program in front of them too', async () => {
      const { host } = await render({
        program: coachProgram([completedBlock()], {
          finishedPrograms: { canSeeFinishedPrograms: false, version: 12 },
        }),
      });

      expect(finishedBox(host)!.checked).toBe(false);
    });

    it('is offered only while the coach can read the client’s programs', async () => {
      const closed = await render({ program: closedProgram('Paused') });
      expect(finishedBox(closed.host)).toBeNull();
      closed.harness.fixture.destroy();
      TestBed.resetTestingModule();

      const none = await render({ program: coachProgram([]) });
      expect(finishedBox(none.host)).toBeNull();
    });

    it('saves with the read’s version, says so and reads the program again', async () => {
      const setFinishedPrograms = vi.fn(() => of({ canSeeFinishedPrograms: false, version: 13 }));
      let reads = 0;
      const { harness, host, csrf, getProgram, context } = await render({
        programApi: { setFinishedPrograms },
        getProgram: () =>
          of(
            coachProgram([runningBlock()], {
              finishedPrograms:
                ++reads === 1
                  ? { canSeeFinishedPrograms: true, version: 12 }
                  : { canSeeFinishedPrograms: false, version: 13 },
            }),
          ),
      });
      const box = finishedBox(host)!;

      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(csrf.refresh).toHaveBeenCalled();
      expect(setFinishedPrograms).toHaveBeenCalledWith('client-1', {
        canSeeFinishedPrograms: false,
        version: 12,
      });
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(context.notice()).toBe('Maya no longer sees finished programs.');
      expect(finishedBox(host)!.checked).toBe(false);

      box.checked = true;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(setFinishedPrograms).toHaveBeenLastCalledWith('client-1', {
        canSeeFinishedPrograms: true,
        version: 13,
      });
      expect(context.notice()).toBe('Maya can see finished programs.');
    });

    it('puts the box back and says why under it when the choice was changed elsewhere', async () => {
      const conflict = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'finished_programs_changed',
          message:
            'This was changed somewhere else since you opened it. It has been reloaded: check it, then try again.',
        },
      });
      const { harness, host, context, getProgram } = await render({
        programApi: { setFinishedPrograms: vi.fn(() => throwError(() => conflict)) },
      });
      const box = finishedBox(host)!;

      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(box.checked).toBe(true);
      expect(textOf(host.querySelector('.finished-problem[role="alert"]'))).toBe(
        'This was changed somewhere else since you opened it. It has been reloaded: check it, then try again.',
      );
      expect(context.error()).toBeNull();
      expect(context.notice()).toBeNull();
      expect(getProgram).toHaveBeenCalledTimes(2);
    });

    it('says what to do next when the save fails with no reason from the server', async () => {
      const setFinishedPrograms = vi
        .fn()
        .mockImplementationOnce(() => throwError(() => new Error('offline')))
        .mockImplementation(() => of({ canSeeFinishedPrograms: false, version: 1 }));
      const { harness, host, context } = await render({ programApi: { setFinishedPrograms } });
      const box = finishedBox(host)!;

      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(box.checked).toBe(true);
      expect(textOf(host.querySelector('.finished-problem'))).toBe(
        'The setting could not be changed. Try again.',
      );

      // The next try starts clean, and a saved change leaves nothing behind.
      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await settle(harness.fixture);

      expect(host.querySelector('.finished-problem')).toBeNull();
      expect(context.notice()).toBe('Maya no longer sees finished programs.');
    });

    it('holds one change at a time and stays enabled, so keyboard focus stays on it', async () => {
      const answer = new Subject<{ canSeeFinishedPrograms: boolean; version: number }>();
      const setFinishedPrograms = vi.fn(() => answer);
      const { harness, host } = await render({ programApi: { setFinishedPrograms } });
      const box = finishedBox(host)!;

      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve));
      harness.fixture.detectChanges();

      expect(box.disabled).toBe(false);
      expect(all(host, '.share input')[0].hasAttribute('disabled')).toBe(true);

      // A second press while the first is on its way changes nothing and asks for nothing.
      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve));
      expect(setFinishedPrograms).toHaveBeenCalledTimes(1);

      answer.next({ canSeeFinishedPrograms: false, version: 1 });
      answer.complete();
      await settle(harness.fixture);

      expect(setFinishedPrograms).toHaveBeenCalledTimes(1);
    });
  });

  describe('the Actions menu', () => {
    it('lists what a coach can do about a running program, and says why one is not available', async () => {
      const { harness, host } = await render();

      press(host, 'Manage program');
      await settle(harness.fixture);

      const items = all(host, 'app-client-actions .item');
      expect(items.map((item) => textOf(item.querySelector('.item-title')))).toEqual([
        'Assign program',
        'Rename program',
        'Build next block',
        'Edit weeks',
        'Reschedule',
        'Open every shared week now',
        'Ask how hard each set felt',
        'Close program',
        'Cancel program',
      ]);
      expect(items[4].getAttribute('aria-disabled')).toBe('true');
      expect(textOf(items[4])).toContain('Not possible once a workout has started');
      expect(items[7].getAttribute('aria-disabled')).toBe('true');
      expect(items[8].getAttribute('aria-disabled')).toBeNull();
    });

    it('cancels a program only with a reason, then reads it again', async () => {
      const { harness, host, api, getProgram, context } = await render();
      press(host, 'Manage program');
      await settle(harness.fixture);
      all(host, 'app-client-actions .item')[8].click();
      await settle(harness.fixture);

      const cancel = dialog()!;
      expect(textOf(cancel.querySelector('h2'))).toBe('Cancel program');
      expect(textOf(cancel)).toContain('Maya stops seeing the workouts still to come.');

      // Without a reason nothing is sent, and the field says why.
      press(cancel, 'Cancel program');
      await settle(harness.fixture);
      expect(api['cancelTrainingMesocycle']).not.toHaveBeenCalled();
      expect(textOf(cancel)).toContain('Say why, so it is on record.');

      const reason = cancel.querySelector<HTMLTextAreaElement>('textarea')!;
      reason.value = 'Client is travelling';
      reason.dispatchEvent(new Event('input'));
      await settle(harness.fixture);
      press(cancel, 'Cancel program');
      await settle(harness.fixture);

      expect(api['cancelTrainingMesocycle']).toHaveBeenCalledWith('block-lean', {
        reason: 'Client is travelling',
        version: 4,
      });
      expect(dialog()).toBeNull();
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(context.notice()).toBe('Lean & Strong · Phase 2 is cancelled.');
    });

    it('turns a refusal into a sentence in the dialog and keeps it open', async () => {
      const refused = new HttpErrorResponse({
        status: 400,
        error: {
          errors: { mesocycle: ['A mesocycle with a workout in progress cannot be cancelled.'] },
        },
      });
      const { harness, host } = await render({
        api: { cancelTrainingMesocycle: vi.fn(() => throwError(() => refused)) },
      });
      press(host, 'Manage program');
      await settle(harness.fixture);
      all(host, 'app-client-actions .item')[8].click();
      await settle(harness.fixture);
      const cancel = dialog()!;
      const reason = cancel.querySelector<HTMLTextAreaElement>('textarea')!;
      reason.value = 'Travelling';
      reason.dispatchEvent(new Event('input'));
      await settle(harness.fixture);

      press(cancel, 'Cancel program');
      await settle(harness.fixture);

      expect(dialog()).not.toBeNull();
      expect(textOf(formSummary(cancel))).toBe(
        'Maya has a workout open right now. Cancel the program once it is finished.',
      );
      expect(document.activeElement).toBe(formSummary(cancel));
    });

    it('opens the weeks still to come in the builder’s grid', async () => {
      const { harness, host, router } = await render();
      press(host, 'Manage program');
      await settle(harness.fixture);

      all(host, 'app-client-actions .item')[3].click();
      await settle(harness.fixture);

      expect(router.url).toBe('/clients/client-1/training/block-lean/edit');
    });

    it('moves a program that has not started, to the date typed', async () => {
      const { harness, host, api, context } = await render({
        program: coachProgram([plannedBlock()]),
      });
      press(host, 'Manage program');
      await settle(harness.fixture);
      const items = all(host, 'app-client-actions .item');
      expect(items[4].getAttribute('aria-disabled')).toBeNull();
      items[4].click();
      await settle(harness.fixture);

      const move = dialog()!;
      expect(await chosenDay(harness.fixture, move, 'New start date')).toBe('2026-10-26');
      expect(textOf(move)).toContain('Runs Mon 26 Oct – Sun 8 Nov');
      await chooseDay(harness.fixture, move, 'New start date', '2026-11-02');
      expect(textOf(move)).toContain('Runs Mon 2 Nov – Sun 15 Nov');
      press(move, 'Reschedule');
      await settle(harness.fixture);

      expect(api['rescheduleMesocycle']).toHaveBeenCalledWith('block-next', {
        startDate: '2026-11-02',
        version: 1,
      });
      expect(context.notice()).toBe('Strength Base is moved.');
    });

    describe('the client sees it (critique B18)', () => {
      const openDialog = async (options: Options) => {
        const rendered = await render(options);
        press(rendered.host, 'Manage program');
        await settle(rendered.harness.fixture);
        all(rendered.host, 'app-client-actions .item')
          .find((item) => textOf(item).startsWith('The client sees it'))!
          .click();
        await settle(rendered.harness.fixture);
        const dialog = document.querySelector<HTMLElement>('app-program-client-sees')!;
        return { ...rendered, dialog };
      };

      it('shows a program now, and tells the coach so', async () => {
        const { harness, api, context, dialog } = await openDialog({
          program: coachProgram([plannedBlock({ enrollmentId: 'enrollment-1' })]),
          enrollments: [plan()],
        });
        expect(dialog.querySelector<HTMLInputElement>('input[value="firstDay"]')!.checked).toBe(
          true,
        );

        dialog.querySelector<HTMLInputElement>('input[value="now"]')!.click();
        await settle(harness.fixture);
        expect(textOf(dialog)).toContain('Maya reads the shared weeks now.');
        press(dialog.closest('[role="dialog"]') as HTMLElement, 'Save');
        await settle(harness.fixture);

        expect(api['updateMesocycleVisibility']).toHaveBeenCalledWith('block-next', {
          revealAllWeeks: true,
          version: 1,
        });
        expect(context.notice()).toBe('Maya can read Strength Base now.');
      });

      it('keeps it for its first day again', async () => {
        const { harness, api, context, dialog } = await openDialog({
          program: coachProgram([
            plannedBlock({
              enrollmentId: 'enrollment-1',
              revealAllWeeks: true,
              isShownEarly: true,
            }),
          ]),
          enrollments: [plan()],
        });

        dialog.querySelector<HTMLInputElement>('input[value="firstDay"]')!.click();
        await settle(harness.fixture);
        press(dialog.closest('[role="dialog"]') as HTMLElement, 'Save');
        await settle(harness.fixture);

        expect(api['updateMesocycleVisibility']).toHaveBeenCalledWith('block-next', {
          revealAllWeeks: false,
          version: 1,
        });
        expect(context.notice()).toBe('Maya sees Strength Base from its first day.');
      });

      it('says Now waits for a plan still to be paid', async () => {
        const { harness, context, dialog } = await openDialog({
          program: coachProgram([plannedBlock({ enrollmentId: 'enrollment-1' })]),
          enrollments: [plan({ effectiveStatus: 'PendingPayment', balanceAmount: 200 })],
        });

        dialog.querySelector<HTMLInputElement>('input[value="now"]')!.click();
        await settle(harness.fixture);
        expect(textOf(dialog)).toContain('Maya reads the shared weeks once the plan is paid.');
        press(dialog.closest('[role="dialog"]') as HTMLElement, 'Save');
        await settle(harness.fixture);

        expect(context.notice()).toBe('Maya can read Strength Base once the plan is paid.');
      });

      it('sends nothing when the choice did not change', async () => {
        const { harness, api, context, dialog } = await openDialog({
          program: coachProgram([plannedBlock({ enrollmentId: 'enrollment-1' })]),
          enrollments: [plan()],
        });

        press(dialog.closest('[role="dialog"]') as HTMLElement, 'Save');
        await settle(harness.fixture);

        expect(api['updateMesocycleVisibility']).not.toHaveBeenCalled();
        expect(context.notice()).toBeNull();
      });

      it('says a refusal in the dialog and stays open', async () => {
        const { harness, dialog } = await openDialog({
          program: coachProgram([plannedBlock({ enrollmentId: 'enrollment-1' })]),
          enrollments: [plan()],
          api: {
            updateMesocycleVisibility: vi.fn(() =>
              throwError(() => new HttpErrorResponse({ status: 503 })),
            ),
          },
        });

        dialog.querySelector<HTMLInputElement>('input[value="now"]')!.click();
        await settle(harness.fixture);
        press(dialog.closest('[role="dialog"]') as HTMLElement, 'Save');
        await settle(harness.fixture);

        expect(textOf(formSummary(dialog))).toBe('The setting could not be changed.');
      });

      it('tells the coach a program shown early is read now, not from when the plan starts', async () => {
        const { host } = await render({
          program: coachProgram(
            [plannedBlock({ start: '2026-10-12', revealAllWeeks: true, isShownEarly: true })],
            { accessReason: 'NotStarted' },
          ),
          featureAccess: [
            { feature: 'Training', accessibleFrom: '2026-10-12' },
          ] as ClientCommercialOverview['featureAccess'],
        });

        const facts = all(host, '.facts li').map(textOf);
        expect(facts).toContain('Maya reads its shared weeks now');
        expect(facts.some((fact) => fact.includes('when the plan starts'))).toBe(false);
      });
    });

    it('opens every shared week now, or goes back to opening them as they start', async () => {
      const { harness, host, api, context } = await render();
      press(host, 'Manage program');
      await settle(harness.fixture);

      all(host, 'app-client-actions .item')[5].click();
      await settle(harness.fixture);

      expect(api['updateMesocycleVisibility']).toHaveBeenCalledWith('block-lean', {
        revealAllWeeks: true,
        version: 4,
      });
      expect(context.notice()).toBe('Maya now sees every shared week.');
    });
  });

  describe('the program’s training maxes (P2)', () => {
    const maxes = {
      mesocycleId: 'block-lean',
      version: 4,
      loadUnit: 'Kilogram',
      isClosed: false,
      maxes: [
        {
          exerciseId: 'squat',
          exerciseName: 'Back squat',
          current: {
            id: 'max-1',
            value: 100,
            unit: 'Kilogram',
            source: 'SavedMax',
            basis: null,
            effectiveFromWeek: 1,
            setOn: '2026-09-14',
            reason: 'Assignment training max.',
          },
          weekOneSet: { repetitions: 5, rpe: 8, load: 80 },
          earlier: [],
        },
      ],
    };
    const emptyPreview = {
      previewHash: 'hash-1',
      loadUnit: 'Kilogram',
      effectiveFromWeek: 1,
      lifts: [],
      sets: [],
      changedSetCount: 0,
      unchangedSetCount: 0,
      sessionCount: 0,
      keptSessionCount: 0,
    };

    it('shows them beside the program, and only when the program uses any', async () => {
      const { host, programApi } = await render({ maxes });

      expect(programApi.getTrainingMaxes).toHaveBeenCalledWith('block-lean');
      const panel = host.querySelector('app-program-maxes')!;
      expect(panel.hasAttribute('data-filled')).toBe(true);
      expect(textOf(panel.querySelector('.name'))).toBe('Back squat');
      expect(textOf(panel.querySelector('.value'))).toBe('100 kg');
      expect(panel.closest('.top')).not.toBeNull();
    });

    it('reads them once, before the page first draws, so it is laid out once (audit UIQ-5, UIQ-8)', async () => {
      const answer = new Subject<typeof maxes>();
      const { harness, host, programApi } = await render({
        programApi: { getTrainingMaxes: vi.fn(() => answer) },
      });

      // The program has answered; the page keeps its loading shape until its maxes have too.
      expect(host.querySelector('.program [aria-busy="true"]')).not.toBeNull();
      expect(host.querySelector('app-program-maxes')).toBeNull();

      answer.next(maxes);
      answer.complete();
      await settle(harness.fixture);

      const panel = host.querySelector('app-program-maxes')!;
      expect(panel.hasAttribute('data-filled')).toBe(true);
      expect(panel.querySelector('[aria-busy="true"]')).toBeNull();
      expect(programApi.getTrainingMaxes).toHaveBeenCalledTimes(1);
    });

    it('leaves the page at full width for a program that works out no weight from a max', async () => {
      const { host } = await render();

      expect(host.querySelector('app-program-maxes')!.hasAttribute('data-filled')).toBe(false);
      expect(host.querySelector('app-program-maxes section')).toBeNull();
    });

    it('opens the update sheet from the panel, and reads the program again once the maxes are updated', async () => {
      const { harness, host, getProgram, programApi, context, api } = await render({
        maxes,
        programApi: { previewTrainingMaxes: vi.fn(() => of(emptyPreview)) },
      });
      press(host, 'Update maxes for the coming weeks');
      await settle(harness.fixture);

      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('h2'))).toBe('Update training maxes');
      type(sheet, 'input[type="number"]', '120');
      await settle(harness.fixture);
      press(sheet, 'Show the new weights');
      await settle(harness.fixture);
      const historyReads = api.listStrengthMaxes.mock.calls.length;
      press(sheet, 'Update maxes');
      await settle(harness.fixture);
      await settle(harness.fixture);

      expect(programApi.applyTrainingMaxes).toHaveBeenCalledWith(
        'block-lean',
        expect.objectContaining({ mesocycleVersion: 4, previewHash: 'hash-1' }),
      );
      expect(dialog()).toBeNull();
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(context.notice()).toBe('Training maxes updated. The weeks still to come follow them.');
      // The strength history below lists the program's maxes too, so it reads them again (R5.4c, D6).
      expect(api.listStrengthMaxes.mock.calls.length).toBe(historyReads + 1);
    });

    it('says a plan-closed program keeps its maxes, where the update button stood (L324)', async () => {
      const { host } = await render({
        program: coachProgram([planClosedBlock({ id: 'block-lean' })]),
        maxes,
      });

      expect(textOf(host.querySelector('app-program-maxes .note'))).toBe(
        'Its plan isn’t running now, so its maxes stay as they were.',
      );
      expect(host.querySelector('app-program-maxes button')).toBeNull();
    });

    it('offers no way to change the maxes of a program that is over', async () => {
      const { host } = await render({
        program: coachProgram([cancelledBlock()]),
        maxes: { ...maxes, isClosed: true },
      });

      expect(textOf(host.querySelector('app-program-maxes .note'))).toBe(
        'This program is over, so its maxes stay as they were.',
      );
      expect(host.querySelector('app-program-maxes button')).toBeNull();
    });

    it('opens Training as usual from an old address that asked to review maxes (N10b)', async () => {
      const scrollIntoView = vi.fn();
      const original = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      try {
        const { harness, host, router } = await render({
          maxes,
          url: '/clients/client-1/training?action=maxes',
        });
        await settle(harness.fixture);

        const panel = host.querySelector('app-program-maxes')!;
        expect(panel.hasAttribute('data-filled')).toBe(true);
        expect(textOf(panel.querySelector('.value'))).toBe('100 kg');
        // Nothing opens, comes into view or takes the focus, and the word stays where it was.
        expect(dialog()).toBeNull();
        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(panel.contains(document.activeElement)).toBe(false);
        expect(document.activeElement).toBe(document.body);
        expect(router.url).toBe('/clients/client-1/training?action=maxes');
      } finally {
        // One jsdom for every spec file: never leave an own `undefined` behind.
        if (original) HTMLElement.prototype.scrollIntoView = original;
        else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
      }
    });

    it('renames the program from the Manage menu, and reads it again', async () => {
      const { harness, host, getProgram, programApi, context } = await render();
      press(host, 'Manage program');
      await settle(harness.fixture);
      all(host, 'app-client-actions .item')[1].click();
      await settle(harness.fixture);

      const rename = dialog()!;
      expect(textOf(rename.querySelector('h2'))).toBe('Rename program');
      const name = rename.querySelector<HTMLInputElement>('input[type="text"]')!;
      expect(name.value).toBe('Lean & Strong · Phase 2');
      type(rename, 'input[type="text"]', '  Peaking block  ');
      await settle(harness.fixture);
      press(rename, 'Rename program');
      await settle(harness.fixture);

      expect(programApi.renameProgram).toHaveBeenCalledWith('block-lean', {
        name: 'Peaking block',
        version: 4,
      });
      expect(dialog()).toBeNull();
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(context.notice()).toBe('The program was renamed.');
    });

    it('will not rename a program to nothing', async () => {
      const { harness, host, programApi } = await render();
      press(host, 'Manage program');
      await settle(harness.fixture);
      all(host, 'app-client-actions .item')[1].click();
      await settle(harness.fixture);

      const rename = dialog()!;
      type(rename, 'input[type="text"]', '   ');
      await settle(harness.fixture);
      press(rename, 'Rename program');
      await settle(harness.fixture);

      expect(programApi.renameProgram).not.toHaveBeenCalled();
      expect(textOf(rename)).toContain('Give the program a name.');
    });
  });

  describe('assigning a program', () => {
    it('opens the Assign program sheet from the address, once', async () => {
      const { harness, router } = await render({ url: '/clients/client-1/training?action=assign' });
      await settle(harness.fixture);

      expect(textOf(dialog()!.querySelector('h2'))).toBe('Assign program');
      // The word is taken out of the address, so Back and a reload do not open it again.
      expect(router.url).toBe('/clients/client-1/training');
    });

    it('opens the sheet from the empty state', async () => {
      const { harness, host } = await render({ program: coachProgram([]) });

      press(host, 'Assign program');
      await settle(harness.fixture);

      expect(textOf(dialog()!.querySelector('h2'))).toBe('Assign program');
    });
  });

  describe('a workout', () => {
    function blockView(): TrainingMesocycleView {
      return {
        id: 'block-lean',
        loadUnit: 'Kilogram',
        weeks: [
          {
            id: 'block-lean-week3',
            weekNumber: 3,
            sessions: [
              {
                id: 'block-lean-s33',
                name: 'Lower B',
                coachNotes: 'Brace before every rep.',
                exercises: [
                  {
                    id: 'ex-1',
                    exerciseName: 'Back squat',
                    coachNotes: null,
                    sets: [
                      {
                        repetitionsMinimum: 8,
                        repetitionsMaximum: 10,
                        prescribedLoad: 60,
                        targetRpe: 8,
                      },
                      {
                        repetitionsMinimum: 8,
                        repetitionsMaximum: 10,
                        prescribedLoad: 60,
                        targetRpe: 8,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      } as unknown as TrainingMesocycleView;
    }

    it('opens what it prescribes, and offers a swap for one still to come', async () => {
      const { harness, host, api } = await render({
        api: { getTrainingMesocycle: vi.fn(() => of(blockView())) },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);

      const sheet = dialog()!;
      expect(textOf(sheet.querySelector('h2'))).toBe('Lower B');
      expect(api['getTrainingMesocycle']).toHaveBeenCalledWith('block-lean');
      expect(textOf(sheet)).toContain('Thu 1 Oct · Week 3');
      expect(textOf(sheet)).toContain('Brace before every rep.');
      expect(textOf(sheet)).toContain('Back squat');
      expect(textOf(sheet)).toContain('2 × 8–10 reps · 60 kg · RPE 8');
      expect(sheet.querySelector('app-coach-workout')).toBeNull();
      expect(textOf(sheet.querySelector('.swap summary'))).toBe('Swap this workout');
    });

    it('reads a last time + step set as the grid does: its weight, then its step (N6a)', async () => {
      const view = blockView();
      const step = {
        repetitionsMinimum: 10,
        repetitionsMaximum: 10,
        loadStrategy: 'LastTimeStep',
        loadUnit: 'Kilogram',
        directLoad: 7,
        prescribedLoad: 7,
        percentageWorkingMax: null,
        loadStep: 2,
        targetRpe: null,
      };
      (view.weeks[0].sessions[0].exercises as unknown[]).push(
        {
          id: 'ex-2',
          exerciseName: 'Goblet squat',
          coachNotes: null,
          sets: [step, step, step],
        },
        {
          id: 'ex-3',
          exerciseName: 'Walking lunge',
          coachNotes: null,
          sets: [
            {
              ...step,
              repetitionsMinimum: 12,
              repetitionsMaximum: 12,
              directLoad: null,
              prescribedLoad: null,
              loadStep: 2.5,
            },
          ],
        },
      );
      const { harness, host } = await render({
        api: { getTrainingMesocycle: vi.fn(() => of(view)) },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);

      const sheet = dialog()!;
      expect(
        all(sheet, '.exercises > li').map((item) => [
          textOf(item.querySelector('.exercise-name')),
          all(item, '.sets li').map(textOf),
        ]),
      ).toEqual([
        ['Back squat', ['2 × 8–10 reps · 60 kg · RPE 8']],
        ['Goblet squat', ['3 × 10 reps · 7 kg · last time + 2 kg']],
        ['Walking lunge', ['12 reps · last time + 2.5 kg']],
      ]);
    });

    it('says where each lift with a step stands, under its sets, on its coming session (N6b)', async () => {
      const view = blockView();
      const step = {
        repetitionsMinimum: 10,
        repetitionsMaximum: 10,
        loadStrategy: 'LastTimeStep',
        loadUnit: 'Kilogram',
        directLoad: 7,
        prescribedLoad: 7,
        percentageWorkingMax: null,
        loadStep: 2,
        targetRpe: null,
      };
      (view.weeks[0].sessions[0].exercises as unknown[]).push({
        id: 'ex-2',
        exerciseName: 'Goblet squat',
        coachNotes: null,
        sets: [step, step, step],
      });
      const logged = (setNumber: number, weight: number, repetitions: number) => ({
        setNumber,
        setType: 'Normal',
        repetitionsAsked: 10,
        targetRpe: null,
        prescribedWeight: weight,
        prescribedUnit: 'Kilogram',
        isCompleted: true,
        repetitions,
        weight,
        unit: 'Kilogram',
        rpe: null,
      });
      // The server's answer, judged on the workspace's day: last time on Tue 29 Sep, every set done.
      (view as unknown as { liftStandings: unknown[] }).liftStandings = [
        {
          ruleKey: 'LastTimeStep',
          ruleVersion: 1,
          mesocycleId: 'block-lean',
          sessionId: 'block-lean-s33',
          sessionName: 'Lower B',
          sessionDate: '2026-10-01',
          exercisePrescriptionId: 'ex-2',
          exerciseId: 'goblet-squat',
          exerciseName: 'Goblet squat',
          occurrence: 1,
          exertionDisplay: 'Rpe',
          standing: {
            outcome: 'StepUp',
            reason: {
              kind: 'EverySetDone',
              day: '2026-09-29',
              setNumber: null,
              repetitions: null,
              repetitionsAsked: null,
              rpe: null,
              targetRpe: null,
              weight: null,
              earlierWeight: null,
              unit: null,
            },
            lastTime: {
              workoutExecutionId: 'workout-0',
              day: '2026-09-29',
              sets: [logged(1, 7, 10), logged(2, 7, 10), logged(3, 7, 11)],
            },
            sets: [1, 2, 3].map((setNumber) => ({
              setPrescriptionId: `step-${setNumber}`,
              setNumber,
              move: 'StepUp',
              weight: 9,
              currentWeight: 7,
              unit: 'Kilogram',
              step: 2,
              note: 'None',
            })),
            judgedOn: '2026-10-01',
          },
        },
      ];
      const { harness, host } = await render({
        api: { getTrainingMesocycle: vi.fn(() => of(view)) },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);

      const sheet = dialog()!;
      expect(
        all(sheet, '.exercises > li').map((item) => textOf(item.querySelector('.standing'))),
      ).toEqual(['', 'Last 7 kg × 10, 10, 11 on Tue · every set done · next time 9 kg']);
      expect(textOf(sheet.querySelector('.standing strong'))).toBe('next time 9 kg');
    });

    it('applies a lift’s weight from its session sheet and says so there (N6c)', async () => {
      const view = blockView();
      (view.weeks[0].sessions[0].exercises as unknown[]).push({
        id: 'ex-2',
        exerciseName: 'Goblet squat',
        coachNotes: null,
        sets: [1, 2].map(() => ({
          repetitionsMinimum: 10,
          repetitionsMaximum: 10,
          loadStrategy: 'LastTimeStep',
          loadUnit: 'Kilogram',
          directLoad: 7,
          prescribedLoad: 7,
          percentageWorkingMax: null,
          loadStep: 2,
          targetRpe: null,
        })),
      });
      const goblet = liftStanding(
        {
          sets: [1, 2].map((n) => standingSet(n, { weight: 9, currentWeight: 7 })),
          judgedOn: '2026-10-01',
          lastTime: {
            workoutExecutionId: 'workout-0',
            day: '2026-09-29',
            sets: [1, 2].map((n) => ({
              ...liftStanding().standing.lastTime!.sets[0],
              setNumber: n,
              weight: 7,
            })),
          },
        },
        {
          mesocycleId: 'block-lean',
          sessionId: 'block-lean-s33',
          sessionName: 'Lower B',
          sessionDate: '2026-10-01',
          exercisePrescriptionId: 'ex-2',
          exerciseName: 'Goblet squat',
        },
      );
      (view as unknown as { liftStandings: unknown[] }).liftStandings = [goblet];
      const after = blockView();
      (after as unknown as { liftStandings: unknown[] }).liftStandings = [];
      const reads = [view, after];
      const getTrainingMesocycle = vi.fn(() => of(reads.shift() ?? after));
      const applyLiftWeights = vi.fn(() => of(liftWeightsApplied([goblet])));
      const { harness, host, getProgram } = await render({
        api: { getTrainingMesocycle },
        programApi: { applyLiftWeights },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);
      const sheet = dialog()!;
      const apply = sheet.querySelector<HTMLButtonElement>('.apply button')!;
      expect(textOf(apply)).toBe('Apply 9 kg');
      expect(apply.getAttribute('aria-label')).toBe('Apply 9 kg to Goblet squat, Lower B today');

      apply.click();
      await settle(harness.fixture);
      await settle(harness.fixture);

      expect(applyLiftWeights).toHaveBeenCalledWith(
        'client-1',
        expect.objectContaining({
          lifts: [
            {
              exercisePrescriptionId: 'ex-2',
              sets: [1, 2].map((n) => ({
                setPrescriptionId: `set-${n}`,
                currentWeight: 7,
                weight: 9,
              })),
            },
          ],
        }),
      );
      // The sheet reads the workout again quietly and says what changed where the coach is; the page reads behind it.
      expect(getTrainingMesocycle).toHaveBeenCalledTimes(2);
      expect(sheet.querySelector('.apply button')).toBeNull();
      const status = sheet.querySelector<HTMLElement>('.applied')!;
      expect(textOf(status)).toBe('Goblet squat is now 9 kg today. Maya sees it on that workout.');
      expect(document.activeElement).toBe(status);
      expect(getProgram).toHaveBeenCalledTimes(2);
    });

    it('swaps a workout for a saved one on the day it already has (TRAIN-3)', async () => {
      const view = blockView();
      (view.weeks[0].sessions[0] as unknown as { dayOffset: number }).dayOffset = 3;
      const saved = {
        id: 'saved-1',
        name: 'Lower A (saved)',
        sourceTemplateVersionId: 'version-1',
        sourceTemplateSessionId: 'template-session-1',
        session: {
          id: 'template-session-1',
          name: 'Lower A',
          // Where it sat in its own program: the first day.
          dayOffset: 0,
          coachNotes: null,
          exercises: [
            {
              exerciseId: 'exercise-1',
              exerciseName: 'Back squat',
              isMainLift: false,
              modificationPolicy: 'CoachApprovedSwap',
              coachNotes: null,
              approvedAlternativeExerciseIds: [],
              sets: [
                {
                  setType: 'Normal',
                  repetitionsMinimum: 5,
                  repetitionsMaximum: 5,
                  loadStrategy: 'Direct',
                  directLoad: 100,
                  loadUnit: 'Kilogram',
                  percentageWorkingMax: null,
                  exertionDisplayPreference: 'Rpe',
                  targetRpe: 8,
                  targetRir: null,
                  restSeconds: null,
                  tempo: null,
                  coachNotes: null,
                  isManualLoadOverride: false,
                  prescribedLoad: 100,
                },
              ],
            },
          ],
        },
      };
      const replaceFutureTrainingSession = vi.fn(() => of({}));
      const { harness, host } = await render({
        api: {
          getTrainingMesocycle: vi.fn(() => of(view)),
          listSavedSessions: vi.fn(() => of([saved])),
          replaceFutureTrainingSession,
        },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);
      const sheet = dialog()!;
      const swap = sheet.querySelector<HTMLElement>('.swap')!;
      await toggleFold(harness.fixture, swap, 'Swap this workout');
      expect(textOf(swap)).toContain('It stays on Thu 1 Oct');
      await chooseOption(harness.fixture, swap, 'Saved workout', 'Lower A (saved)');
      press(sheet, 'Swap workout');
      await settle(harness.fixture);

      expect(replaceFutureTrainingSession).toHaveBeenCalledWith(
        'block-lean',
        'block-lean-s33',
        expect.objectContaining({
          session: expect.objectContaining({ name: 'Lower A', dayOffset: 3 }),
        }),
      );
    });

    it('sends a swap with nothing chosen to the list, and says a refused swap in its summary', async () => {
      const saved = {
        id: 'saved-2',
        name: 'Upper A (saved)',
        sourceTemplateVersionId: 'version-1',
        sourceTemplateSessionId: 'template-session-2',
        session: {
          id: 'template-session-2',
          name: 'Upper A',
          dayOffset: 0,
          coachNotes: null,
          exercises: [],
        },
      };
      const replaceFutureTrainingSession = vi.fn(() =>
        throwError(
          () => new HttpErrorResponse({ status: 409, error: { code: 'concurrency_conflict' } }),
        ),
      );
      const { harness, host } = await render({
        api: {
          getTrainingMesocycle: vi.fn(() => of(blockView())),
          listSavedSessions: vi.fn(() => of([saved])),
          replaceFutureTrainingSession,
        },
      });

      all(host.querySelector('.week.current')!, 'button.session')[2].click();
      await settle(harness.fixture);
      const sheet = dialog()!;
      const swap = sheet.querySelector<HTMLElement>('.swap')!;
      await toggleFold(harness.fixture, swap, 'Swap this workout');
      expect(textOf(formSummary(swap))).toBe('');

      press(sheet, 'Swap workout');
      await settle(harness.fixture);
      const select = query<HTMLButtonElement>(selectField(swap, 'Saved workout'), 'button.trigger');
      expect(textOf(swap)).toContain('Choose a saved workout.');
      expect(document.activeElement).toBe(select);
      expect(select.getAttribute('aria-invalid')).toBe('true');
      expect(replaceFutureTrainingSession).not.toHaveBeenCalled();

      await chooseOption(harness.fixture, swap, 'Saved workout', 'Upper A (saved)');
      press(sheet, 'Swap workout');
      await settle(harness.fixture);

      expect(replaceFutureTrainingSession).toHaveBeenCalledTimes(1);
      expect(dialog()).toBe(sheet);
      expect(textOf(formSummary(swap))).toBe(
        'This program was changed somewhere else since you opened it. It has been reloaded: check it, then try again.',
      );
      expect(document.activeElement).toBe(formSummary(swap));
    });

    it('opens the workout a client’s note is on when a notice links to it, once', async () => {
      const { harness, router } = await render({
        url: '/clients/client-1/training?session=block-lean-s33',
        api: { getTrainingMesocycle: vi.fn(() => of(blockView())) },
      });
      await settle(harness.fixture);

      expect(textOf(dialog()!.querySelector('h2'))).toBe('Lower B');
      // The word leaves the address, so Back and a reload do not open it again.
      expect(router.url).toBe('/clients/client-1/training');
    });

    it('shows what the client did for a finished workout, and offers no swap', async () => {
      const { harness, host } = await render({
        api: { getTrainingMesocycle: vi.fn(() => of(blockView())) },
      });

      all(host.querySelector('.week.current')!, 'button.session')[0].click();
      await settle(harness.fixture);

      const sheet = dialog()!;
      expect(textOf(sheet)).toContain('What Maya did');
      expect(sheet.querySelector('app-coach-workout')).not.toBeNull();
      expect(sheet.querySelector('.swap')).toBeNull();
    });
  });

  describe('weights to apply (N6c)', () => {
    // Where Maya's lifts stand, as the program read carries it (N6b): the leg curl steps 15 → 17 kg, and the leg
    // press holds at the weight it already has, so it moves nothing.
    const curl = liftStanding({}, { mesocycleId: 'block-lean' });
    const held = liftStanding(
      {
        outcome: 'Hold',
        reason: standingReason({
          kind: 'RepsShort',
          setNumber: 2,
          repetitions: 8,
          repetitionsAsked: 10,
        }),
        sets: [1, 2, 3].map((n) =>
          standingSet(n, { move: 'SameAsLastTime', weight: 15, currentWeight: 15 }),
        ),
      },
      {
        mesocycleId: 'block-lean',
        exercisePrescriptionId: 'prescription-2',
        exerciseName: 'Leg press',
      },
    );
    const appliedCurl = liftStanding(
      { sets: [1, 2, 3].map((n) => standingSet(n, { weight: 17, currentWeight: 17 })) },
      { mesocycleId: 'block-lean' },
    );

    it('lists the lifts that move a weight first on the tab, and applies one from there', async () => {
      const reads = [
        coachProgram(undefined, { liftStandings: [curl, held] }),
        coachProgram(undefined, { liftStandings: [appliedCurl, held] }),
      ];
      const getProgram = vi.fn(() =>
        of(reads.shift() ?? coachProgram(undefined, { liftStandings: [appliedCurl, held] })),
      );
      const applyLiftWeights = vi.fn(() => of(liftWeightsApplied([curl])));
      const { harness, host, context, csrf } = await render({
        getProgram,
        programApi: { applyLiftWeights },
      });

      // Before the program: the coach's homework for this client this week.
      const program = host.querySelector('.program')!;
      expect(program.firstElementChild?.tagName.toLowerCase()).toBe('app-program-weights');
      const panel = host.querySelector('app-program-weights')!;
      expect(all(panel, '.lift .name').map(textOf)).toEqual(['Seated Leg Curl']);
      expect(all(panel, 'button').map(textOf)).toEqual(['Apply 17 kg']);

      all(panel, 'button')[0].click();
      await settle(harness.fixture);
      await settle(harness.fixture);

      expect(csrf.refresh).toHaveBeenCalled();
      expect(applyLiftWeights).toHaveBeenCalledWith(
        'client-1',
        expect.objectContaining({
          lifts: [
            {
              exercisePrescriptionId: 'prescription-1',
              sets: [1, 2, 3].map((n) => ({
                setPrescriptionId: `set-${n}`,
                currentWeight: 15,
                weight: 17,
              })),
            },
          ],
        }),
      );
      expect(context.notice()).toBe(
        'Seated Leg Curl is now 17 kg on Thu 12 Nov. Maya sees it on that workout.',
      );
      expect(getProgram).toHaveBeenCalledTimes(2);
      // Nothing is left to apply, so the panel goes and the coach is put back on the program.
      expect(host.querySelector('app-program-weights')).toBeNull();
      expect(document.activeElement?.id).toBe('program-title');
    });

    describe('arriving from Review weights (N6d)', () => {
      const scrollIntoView = vi.fn();
      let original: typeof HTMLElement.prototype.scrollIntoView | undefined;
      beforeEach(() => {
        scrollIntoView.mockClear();
        original = HTMLElement.prototype.scrollIntoView;
        HTMLElement.prototype.scrollIntoView = scrollIntoView;
      });
      afterEach(() => {
        // One jsdom for every spec file: never leave an own `undefined` behind.
        if (original) HTMLElement.prototype.scrollIntoView = original;
        else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
      });

      it('brings Weights to apply into view with the focus on its heading, and takes the word out', async () => {
        const { harness, host, router, context } = await render({
          program: coachProgram(undefined, { liftStandings: [curl, held] }),
          url: '/clients/client-1/training?action=weights',
        });
        await settle(harness.fixture);

        const heading = host.querySelector<HTMLElement>('#weights-title');
        expect(heading).not.toBeNull();
        expect(document.activeElement).toBe(heading);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
        expect(scrollIntoView.mock.contexts).toEqual([heading]);
        expect(context.notice()).toBeNull();
        expect(router.url).toBe('/clients/client-1/training');
        expect(dialog()).toBeNull();
      });

      it('says nothing is left to apply when the weights went meanwhile, on the program’s title', async () => {
        const { harness, host, router, context } = await render({
          program: coachProgram(undefined, { liftStandings: [appliedCurl, held] }),
          url: '/clients/client-1/training?action=weights',
        });
        await settle(harness.fixture);

        expect(host.querySelector('app-program-weights')).toBeNull();
        expect(context.notice()).toBe('Nothing is left to apply for Maya now.');
        expect(document.activeElement?.id).toBe('program-title');
        expect(router.url).toBe('/clients/client-1/training');
      });

      it('does nothing from an address without the word', async () => {
        const { harness, context } = await render({
          program: coachProgram(undefined, { liftStandings: [curl] }),
        });
        await settle(harness.fixture);

        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(context.notice()).toBeNull();
        expect(document.activeElement?.id).not.toBe('weights-title');
      });
    });

    it('lists nothing when no lift moves a weight, or for a former client', async () => {
      const quiet = await render({ program: coachProgram(undefined, { liftStandings: [held] }) });
      expect(quiet.host.querySelector('app-program-weights')).toBeNull();
      TestBed.resetTestingModule();

      const former = await render({ program: coachProgram(undefined, { liftStandings: [curl] }) });
      expect(former.host.querySelector('app-program-weights')).not.toBeNull();
      former.context.profile.set({
        ...former.context.profile()!,
        release: { releasedAtUtc: '2026-10-01T08:00:00Z' },
      } as never);
      await settle(former.harness.fixture);
      expect(former.host.querySelector('app-program-weights')).toBeNull();
    });

    it('reads the program again when an apply was refused because the lift changed', async () => {
      const refused = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'lift_standing_changed',
          message: 'Where this lift stands changed since it was read.',
        },
      });
      const reads = [
        coachProgram(undefined, { liftStandings: [curl] }),
        // Read again: someone applied it meanwhile, so nothing is left and the panel goes.
        coachProgram(undefined, { liftStandings: [appliedCurl] }),
      ];
      const getProgram = vi.fn(() =>
        of(reads.shift() ?? coachProgram(undefined, { liftStandings: [] })),
      );
      const { harness, host, context } = await render({
        getProgram,
        programApi: { applyLiftWeights: vi.fn(() => throwError(() => refused)) },
      });
      document.body.append(host);

      all(host.querySelector('app-program-weights')!, 'button')[0].click();
      await settle(harness.fixture);
      await settle(harness.fixture);

      // Said on the page, which outlives the panel, and the coach is put back on the program.
      expect(context.error()).toBe(
        'Where a lift stands changed since this was read. It has been read again: check it, then apply.',
      );
      expect(context.notice()).toBeNull();
      expect(getProgram).toHaveBeenCalledTimes(2);
      expect(host.querySelector('app-program-weights')).toBeNull();
      expect(document.activeElement?.id).toBe('program-title');
      host.remove();
    });
  });

  describe('the strength history', () => {
    it('is read with the page, one history per lift: recorded maxes and every program’s (STR-015)', async () => {
      const { host, api } = await render();

      expect(host.querySelector('app-client-strength')).not.toBeNull();
      expect(api.listStrengthMaxes).toHaveBeenCalledWith('client-1', undefined, 0, 100, true);
    });
  });
});
