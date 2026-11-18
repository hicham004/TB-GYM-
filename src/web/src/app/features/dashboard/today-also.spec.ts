import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import type { CheckInAssignmentListItem, OwnPlansView } from '../../core/api/generated';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { ClientNutritionDayView } from '../../core/api/generated';
import { press, settle } from '../../../testing/dom';
import { fakeClientAccess, TODAY } from '../../../testing/today-fixtures';
import { TodayAlso } from './today-also';

/** The day as the server sends it, which the row maps itself (audit WEB-5). */
const meals = (logStatus: ClientNutritionDayView['logStatus'], selected: (string | null)[]) =>
  ({
    logStatus,
    selectedCalories: selected.filter(Boolean).length * 400,
    targetCalories: 1950,
    slots: selected.map((selectedChoiceId, order) => ({
      id: `${order}`,
      order,
      selectedChoiceId,
      choices: [],
    })),
    customFoods: [],
  }) as unknown as ClientNutritionDayView;
const assignment = (dueDate: string, response: CheckInAssignmentListItem['response'] = null) =>
  ({
    assignment: { id: 'a', formTitle: 'Weekly check-in', dueDate },
    response,
  }) as CheckInAssignmentListItem;
const list = (...items: CheckInAssignmentListItem[]) =>
  of({ clientProfileId: 'c', total: items.length, items });
const status = (code: number) => throwError(() => new HttpErrorResponse({ status: code }));
/** A pack of ten with seven left, as `GET /api/client-plan/me` sends it. */
const packView: OwnPlansView = {
  today: TODAY,
  coachName: 'Karim Haddad',
  plans: [
    {
      id: 'pack-1',
      name: 'Personal training',
      optionLabel: '10 sessions',
      description: null,
      startDate: '2026-09-01',
      lastDay: '2026-11-29',
      cancelledOn: null,
      status: 'Active',
      features: ['Sessions'],
      sessions: { count: 10, left: 7, used: 3, lapsed: 0, lapsedOn: null, sessions: [] },
    },
  ],
};

async function render(
  api: Record<string, unknown>,
  access: ReturnType<typeof fakeClientAccess> = fakeClientAccess(),
  /** Who reads Today, as Today read it: a coach's client unless told (T3b). */
  voice: ClientVoice = 'client',
) {
  const client = {
    getOwnPlans: vi.fn(() => of({ today: TODAY, plans: [], coachName: null })),
    getMyNutritionDay: vi.fn(() => of(meals('InProgress', ['a', 'b', null, null]))),
    listOwnCheckInAssignments: vi.fn(() =>
      list(
        assignment(TODAY, {
          status: 'Submitted',
          submittedDate: TODAY,
        } as CheckInAssignmentListItem['response']),
      ),
    ),
    ...api,
  };
  await TestBed.configureTestingModule({
    imports: [TodayAlso],
    providers: [
      provideRouter([]),
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
      { provide: ApiClient, useValue: client },
      { provide: ClientAccessStore, useValue: access },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TodayAlso);
  fixture.componentRef.setInput('today', TODAY);
  fixture.componentRef.setInput('voice', voice);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const row = (href: string) =>
    host.querySelector(`a[href="${href}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, host, client, row, read: () => (host.textContent ?? '').replace(/\s+/g, ' ') };
}

describe('TodayAlso', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('lists nutrition, then the check-in, each linking to its page', async () => {
    const { host, row } = await render({});

    expect(host.querySelector('h2')?.textContent?.trim()).toBe('Also today');
    expect(row('/nutrition/today')).toBe('Nutrition, 800 of 1,950 kcal, 2 of 4 meals logged');
    expect(host.querySelector('.nutrition-ring')).not.toBeNull();
    expect(row('/checkins/me')).toBe('Weekly check-in, Sent today · Waiting for your coach');
    const links = [...host.querySelectorAll('li a')].map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/nutrition/today', '/checkins/me']);
  });

  it('words every nutrition state, with plurals', async () => {
    const planned = await render({ getMyNutritionDay: vi.fn(() => of(meals(null, [null]))) });
    expect(planned.row('/nutrition/today')).toBe(
      'Nutrition, 0 of 1,950 kcal, 1 meal planned · nothing logged yet',
    );
    TestBed.resetTestingModule();

    const done = await render({
      getMyNutritionDay: vi.fn(() => of(meals('Completed', ['a', 'b', 'c']))),
    });
    expect(done.row('/nutrition/today')).toBe(
      'Nutrition, 1,200 of 1,950 kcal, Day completed · 3 of 3 meals',
    );
    TestBed.resetTestingModule();

    // No meal plan for the day: "nothing here", a 200 with null (audit AUTH-12).
    const none = await render({ getMyNutritionDay: vi.fn(() => of(null)) });
    expect(none.row('/nutrition/today')).toBe('Nutrition, No meal plan for today');
  });

  it('says why nutrition is closed, and leaves it out when it is not in the plan', async () => {
    const paused = await render(
      { getMyNutritionDay: vi.fn(() => of(null)) },
      fakeClientAccess({ Nutrition: 'Paused' }),
    );
    expect(paused.row('/nutrition/today')).toBe('Nutrition, Your coaching plan is paused');
    expect(paused.client.getMyNutritionDay).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const outside = await render(
      { getMyNutritionDay: vi.fn(() => of(null)) },
      fakeClientAccess({ Nutrition: 'NoEntitlement' }),
    );
    expect(outside.host.querySelector('a[href="/nutrition/today"]')).toBeNull();
    expect(outside.host.querySelector('a[href="/checkins/me"]')).not.toBeNull();
  });

  it('words every check-in state, and opens a due one straight into its questions', async () => {
    const draft = { status: 'Draft' } as CheckInAssignmentListItem['response'];
    const cases: [CheckInAssignmentListItem[], string, string][] = [
      [[assignment(TODAY)], '/checkins/me/a', 'Weekly check-in, Due today'],
      [
        [assignment('2026-09-22', draft)],
        '/checkins/me/a',
        'Weekly check-in, Due Tue 22 Sep · draft saved',
      ],
      [[assignment('2026-09-18')], '/checkins/me/a', 'Weekly check-in, Overdue since Fri 18 Sep'],
      [
        [
          assignment(TODAY, {
            status: 'Reviewed',
            submittedDate: TODAY,
          } as CheckInAssignmentListItem['response']),
        ],
        '/checkins/me',
        'Weekly check-in, Sent today · Reviewed by your coach',
      ],
      [[], '/checkins/me', 'Check-ins, Nothing due'],
    ];
    for (const [items, href, expected] of cases) {
      const { row } = await render({ listOwnCheckInAssignments: vi.fn(() => list(...items)) });
      expect(row(href)).toBe(expected);
      TestBed.resetTestingModule();
    }
  });

  it('marks an overdue check-in in words, with colour only as a supplement', async () => {
    const { host } = await render({
      listOwnCheckInAssignments: vi.fn(() => list(assignment('2026-09-18'))),
    });
    expect(host.querySelector('.overdue')?.textContent).toContain('Overdue since');
  });

  it('fails one row on its own and retries it without touching the other', async () => {
    const getMyNutritionDay = vi
      .fn()
      .mockReturnValueOnce(status(500))
      .mockReturnValue(of(meals('InProgress', ['a', null])));
    const { fixture, host, client, row } = await render({ getMyNutritionDay });

    expect(host.textContent).toContain('Couldn’t load nutrition');
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Couldn’t load nutrition.',
    );
    expect(row('/checkins/me')).toContain('Sent today');

    press(host, 'Retry nutrition');
    await settle(fixture);
    expect(row('/nutrition/today')).toBe('Nutrition, 400 of 1,950 kcal, 1 of 2 meals logged');
    expect(client.listOwnCheckInAssignments).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
  });

  it('never asks for a feature outside the plan', async () => {
    const { client } = await render(
      {},
      fakeClientAccess({ Nutrition: 'NoEntitlement', CheckIns: 'NoEntitlement' }),
    );

    expect(client.getMyNutritionDay).not.toHaveBeenCalled();
    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
  });

  it('waits for the access answer before reading, then reads only what is in the plan', async () => {
    const access = fakeClientAccess({}, 'loading');
    const { fixture, client, row } = await render({}, access);
    expect(client.getMyNutritionDay).not.toHaveBeenCalled();
    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();

    access.set({ CheckIns: 'NoEntitlement' });
    await settle(fixture);

    expect(client.getMyNutritionDay).toHaveBeenCalledTimes(1);
    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
    expect(row('/nutrition/today')).toBe('Nutrition, 800 of 1,950 kcal, 2 of 4 meals logged');
  });

  it('never asks for a feature the plan has closed, and says why instead', async () => {
    const { client, row } = await render(
      {},
      fakeClientAccess({ Nutrition: 'Expired', CheckIns: 'Paused' }),
    );

    expect(client.getMyNutritionDay).not.toHaveBeenCalled();
    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
    expect(row('/nutrition/today')).toBe('Nutrition, Your coaching plan has ended');
    expect(row('/checkins/me')).toBe('Check-ins, Your coaching plan is paused');
  });

  it('says why a row is closed in TB Gym’s words to a trainee, and in words for anyone while unknown (T3b)', async () => {
    const access = () =>
      fakeClientAccess({ Nutrition: 'RelationshipBlocked', CheckIns: 'MembershipInactive' });
    const trainee = await render({}, access(), 'trainee');
    expect(trainee.row('/nutrition/today')).toBe('Nutrition, TB Gym has paused your access');
    expect(trainee.row('/checkins/me')).toBe('Check-ins, You no longer train with TB Gym');
    TestBed.resetTestingModule();

    const onMax = await render({}, fakeClientAccess({ Nutrition: 'Expired' }), 'max');
    expect(onMax.row('/nutrition/today')).toBe('Nutrition, Your plan has ended');
    TestBed.resetTestingModule();

    const unknown = await render({}, access(), 'unknown');
    expect(unknown.row('/nutrition/today')).toBe('Nutrition, Your access is paused');
    expect(unknown.row('/checkins/me')).toBe('Check-ins, Your place here has ended');
  });

  it('asks about sessions too when the access answer could not be read, and stays quiet', async () => {
    const getOwnPlans = vi.fn(() => status(500));
    const { host, read } = await render({ getOwnPlans }, fakeClientAccess({}, 'failed'));

    expect(getOwnPlans).toHaveBeenCalledTimes(1);
    expect(read()).not.toContain('Couldn’t load your sessions');
    expect(host.querySelector('a[href="/plan"]')).toBeNull();
  });

  it('reads both rows when the access answer could not be read', async () => {
    const { client } = await render({}, fakeClientAccess({}, 'failed'));

    expect(client.getMyNutritionDay).toHaveBeenCalledTimes(1);
    expect(client.listOwnCheckInAssignments).toHaveBeenCalledTimes(1);
  });

  it('says what is left on a pack and opens My plan', async () => {
    const { row, client } = await render(
      { getOwnPlans: vi.fn(() => of(packView)) },
      fakeClientAccess({ Sessions: 'Granted' }),
    );

    expect(row('/plan')).toContain(
      '1-on-1 sessions, 7 of 10 sessions with Karim left, until 29 November',
    );
    expect(client.getOwnPlans).toHaveBeenCalledTimes(1);
  });

  it('never asks about sessions for a client with no pack, or one whose pack is over', async () => {
    for (const reason of ['NoEntitlement', 'Expired', 'Cancelled'] as const) {
      const getOwnPlans = vi.fn(() => of(packView));
      const { host } = await render({ getOwnPlans }, fakeClientAccess({ Sessions: reason }));

      expect(getOwnPlans).not.toHaveBeenCalled();
      expect(host.querySelector('a[href="/plan"]')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('keeps a row for a pack paused or still to come, and says so in its own words', async () => {
    const paused: OwnPlansView = {
      ...packView,
      plans: [{ ...packView.plans[0], status: 'Paused' }],
    };
    const { row } = await render(
      { getOwnPlans: vi.fn(() => of(paused)) },
      fakeClientAccess({ Sessions: 'Paused' }),
    );

    expect(row('/plan')).toContain('Paused · 7 of 10 sessions with Karim left');
  });

  it('fails the sessions row on its own and retries it', async () => {
    const getOwnPlans = vi.fn().mockReturnValueOnce(status(500)).mockReturnValue(of(packView));
    const { fixture, host, read, row } = await render(
      { getOwnPlans },
      fakeClientAccess({ Sessions: 'Granted' }),
    );

    expect(read()).toContain('Couldn’t load your sessions');
    expect(row('/nutrition/today')).toBeTruthy();

    press(host, 'Retry 1-on-1 sessions');
    await settle(fixture);

    expect(row('/plan')).toContain('7 of 10 sessions with Karim left');
  });

  it('shows the card for a pack alone, with nothing else in the plan', async () => {
    const { host, row } = await render(
      { getOwnPlans: vi.fn(() => of(packView)) },
      fakeClientAccess({
        Nutrition: 'NoEntitlement',
        CheckIns: 'NoEntitlement',
        Sessions: 'Granted',
      }),
    );

    expect(host.querySelectorAll('li')).toHaveLength(1);
    expect(row('/plan')).toContain('7 of 10 sessions with Karim left');
  });

  it('shows nothing when neither feature is in the plan', async () => {
    const { host } = await render(
      {
        getMyNutritionDay: vi.fn(() => of(null)),
        listOwnCheckInAssignments: vi.fn(() => status(403)),
      },
      fakeClientAccess({ Nutrition: 'NoEntitlement', CheckIns: 'NoEntitlement' }),
    );
    expect(host.querySelector('section')).toBeNull();
  });
});
