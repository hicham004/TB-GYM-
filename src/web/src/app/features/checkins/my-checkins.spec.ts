import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile } from '../../core/api/api.models';
import type {
  CheckInAssignmentListItem,
  CheckInAssignmentResponseSummary,
  CheckInResponseDetail,
} from '../../core/api/generated';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { announced, button, focusedId, press, settle } from '../../../testing/dom';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import { DRAWN_TOGETHER_PATIENCE_MS } from '../../ui/drawn-together';
import { MyCheckIns } from './my-checkins';

function item(
  id: string,
  dueDate: string,
  response: Partial<CheckInAssignmentResponseSummary> | null = null,
): CheckInAssignmentListItem {
  return {
    assignment: {
      id,
      formId: 'form-1',
      formTitle: 'Weekly check-in',
      formVersionId: 'version-1',
      formVersionNumber: 2,
      clientProfileId: 'client-1',
      dueDate,
      assignedAtUtc: '2026-09-01T09:00:00Z',
      assignedByUserId: 'coach-1',
    },
    response:
      response === null
        ? null
        : {
            responseId: `r-${id}`,
            status: 'Submitted',
            submittedDate: dueDate,
            submittedAtUtc: `${dueDate}T18:00:00Z`,
            reviewedAtUtc: null,
            isLate: false,
            ...response,
          },
    isOverdue: false,
  };
}

const page = (total: number, ...items: CheckInAssignmentListItem[]) =>
  of({ clientProfileId: 'client-1', total, items });

function nextDetail(answered: number): CheckInResponseDetail {
  const questions = ['a', 'b', 'c', 'd'].map((key, index) => ({
    id: `q-${key}`,
    questionKey: key.repeat(32),
    order: index + 1,
    questionType: 'LongText' as const,
    prompt: `Question ${key}`,
    helpText: null,
    isRequired: false,
    scaleMinimum: null,
    scaleMaximum: null,
    scaleStep: null,
    goodEnd: 'Neither' as const,
    options: [],
  }));
  return {
    assignment: item('due', '2026-09-27').assignment,
    version: {
      id: 'version-1',
      formId: 'form-1',
      formTitle: 'Weekly check-in',
      formDescription: 'Takes two minutes. Be honest.',
      versionNumber: 2,
      status: 'Published',
      derivedFromVersionId: null,
      publishedAtUtc: null,
      publishedByUserId: null,
      questions,
      version: 1,
    },
    response:
      answered === 0
        ? null
        : {
            id: 'r',
            assignmentId: 'due',
            clientProfileId: 'client-1',
            status: 'Draft',
            submittedAtUtc: null,
            submittedDate: null,
            isLate: false,
            reviewedAtUtc: null,
            reviewedByUserId: null,
            version: 3,
            answers: questions.slice(0, answered).map((question) => ({
              questionId: question.id,
              questionKey: question.questionKey,
              questionType: question.questionType,
              textValue: 'yes',
              numericValue: null,
              choices: [],
            })),
          },
  };
}

/** TB Gym's own space, as the server marks a trainee's membership (T3). */
const HOUSE = { isHouse: true };
/** A trainee of TB Gym's own space whom Max does not coach (Free or Pro). */
const TRAINEE = finishedProfile({ selfDirected: true });
/** A trainee whom Max coaches today. */
const MAX_TRAINEE = finishedProfile({ selfDirected: true, coachedByTheHouse: true });

async function render(
  api: Partial<Record<keyof ApiClient, unknown>> = {},
  access = fakeClientAccess(),
  membership: { isHouse?: boolean } = {},
) {
  const selectedTenantId = signal<string | null>('tenant-1');
  const client = {
    listOwnCheckInAssignments: vi.fn(() => page(1, item('due', '2026-09-27'))),
    getOwnCheckInResponse: vi.fn(() => of(nextDetail(0))),
    getOwnCoach: vi.fn(() => of({ name: 'Lea Haddad' })),
    // Who reads closed check-ins (CX03b): a coach's client, unless a test says otherwise.
    getSelfProfile: vi.fn(() => of(finishedProfile())),
    ...api,
  };
  await TestBed.configureTestingModule({
    imports: [MyCheckIns],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: client },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId,
          selectedMembership: signal({ tenantName: 'Atlas Performance', ...membership }),
        },
      },
      { provide: ClientAccessStore, useValue: access },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(MyCheckIns);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    host,
    client,
    selectedTenantId,
    settle: () => settle(fixture),
    read: () => (host.textContent ?? '').replace(/\s+/g, ' '),
  };
}

describe('MyCheckIns', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('makes the check-in due first the one action, with its size and the coach’s note', async () => {
    const { host, read } = await render();

    const hero = host.querySelector('.hero')!;
    expect(hero.querySelector('h2')?.textContent?.trim()).toBe('Weekly check-in');
    expect(read()).toContain('Due Sun 27 Sep');
    expect(read()).toContain('4 questions');
    expect(read()).toContain('Takes two minutes. Be honest.');
    expect(read()).toContain('From Lea Haddad');
    expect(hero.querySelector('app-avatar')?.textContent?.trim()).toBe('LH');
    const start = hero.querySelector('a.hero-action')!;
    expect(start.textContent?.trim()).toBe('Start check-in');
    expect(start.getAttribute('href')).toBe('/checkins/me/due');
    // A client reads the date, not the form's version number (R2.4c words decision).
    expect(read()).not.toContain('v2');
    expect(focusedId()).toBe('');
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('holds the card until its coach and size have answered, then draws it in one go', async () => {
    const coach = new Subject<{ name: string }>();
    const { host, read, settle } = await render({ getOwnCoach: vi.fn(() => coach) });

    // The list is in, but the coach's line would push the card down as it lands (audit A14a).
    expect(host.querySelector('.hero-skeleton')).not.toBeNull();
    expect(host.querySelector('a.hero-action')).toBeNull();

    coach.next({ name: 'Lea Haddad' });
    coach.complete();
    await settle();

    expect(host.querySelector('.hero-skeleton')).toBeNull();
    expect(read()).toContain('From Lea Haddad');
    expect(read()).toContain('4 questions');
    expect(host.querySelector('a.hero-action')?.textContent?.trim()).toBe('Start check-in');
  });

  it('draws the card once the coach is 1.5 s late, keeping the late lines in place until they land', async () => {
    // The patience is timed on a fake clock that still moves, so the page's own waits run.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const coach = new Subject<{ name: string }>();
      const { host, read, settle } = await render({ getOwnCoach: vi.fn(() => coach) });
      expect(host.querySelector('.hero-skeleton')).not.toBeNull();

      await vi.advanceTimersByTimeAsync(DRAWN_TOGETHER_PATIENCE_MS);
      await settle();
      // The card and its one action are there; its two niceties are still out, their places kept.
      expect(host.querySelector('.hero-skeleton')).toBeNull();
      expect(host.querySelector('a.hero-action')?.textContent?.trim()).toBe('Start check-in');
      expect(read()).not.toContain('From Lea Haddad');
      const waiting = host.querySelectorAll('.hero-waiting');
      expect(waiting).toHaveLength(2);
      expect(waiting[0].classList).toContain('hero-from');
      expect(waiting[1].classList).toContain('hero-meta');
      expect(waiting[0].getAttribute('aria-hidden')).toBe('true');

      coach.next({ name: 'Lea Haddad' });
      coach.complete();
      await settle();
      expect(read()).toContain('From Lea Haddad');
      expect(read()).toContain('4 questions');
      expect(host.querySelectorAll('.hero-waiting')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws at once when nothing is open, with no card to wait for', async () => {
    const coach = vi.fn(() => of({ name: 'Lea Haddad' }));
    const { host } = await render({
      listOwnCheckInAssignments: vi.fn(() => page(0)),
      getOwnCoach: coach,
    });
    expect(host.querySelector('.hero-skeleton')).toBeNull();
    expect(coach).not.toHaveBeenCalled();
  });

  it('continues a started check-in and shows how far it got', async () => {
    const { host, read } = await render({
      listOwnCheckInAssignments: vi.fn(() =>
        page(1, item('due', '2026-09-27', { status: 'Draft', submittedDate: null })),
      ),
      getOwnCheckInResponse: vi.fn(() => of(nextDetail(1))),
    });

    expect(read()).toContain('Started · due Sun 27 Sep');
    expect(read()).toContain('4 questions · , 1 answered');
    expect(host.querySelector('a.hero-action')?.textContent?.trim()).toBe('Continue check-in');
    expect(host.querySelector<HTMLElement>('.hero-progress span')?.style.inlineSize).toBe('25%');
  });

  it('lists the other open check-ins after the one due first', async () => {
    const { host } = await render({
      listOwnCheckInAssignments: vi.fn(() =>
        page(2, item('later', '2026-10-04'), item('due', '2026-09-27')),
      ),
    });

    expect(host.querySelector('a.hero-action')?.getAttribute('href')).toBe('/checkins/me/due');
    const also = host.querySelector('[aria-labelledby="open-heading"] a.row')!;
    expect(also.getAttribute('href')).toBe('/checkins/me/later');
    expect(also.textContent?.replace(/\s+/g, ' ')).toContain('Due Sun 4 Oct');
  });

  it('invites rather than showing an empty list when nothing is due', async () => {
    const { host, read } = await render({
      listOwnCheckInAssignments: vi.fn(() => page(0)),
    });

    expect(read()).toContain("You're all caught up");
    expect(host.querySelector('app-empty-state a')?.getAttribute('href')).toBe('/');
  });

  it('keeps sent check-ins collapsed, with status and lateness as plain facts', async () => {
    const sent = [
      item('s1', '2026-09-20', { status: 'Submitted' }),
      item('s2', '2026-09-13', { status: 'Reviewed', isLate: true, submittedDate: '2026-09-14' }),
      item('s3', '2026-09-06', { status: 'Reviewed' }),
      item('s4', '2026-08-30', { status: 'Reviewed' }),
    ];
    const { host, read, settle } = await render({
      listOwnCheckInAssignments: vi.fn(() => page(4, ...sent)),
    });

    const rows = () => Array.from(host.querySelectorAll('[aria-labelledby="sent-heading"] a.row'));
    expect(rows()).toHaveLength(3);
    expect(rows()[0].getAttribute('href')).toBe('/checkins/me/s1');
    expect(rows()[0].textContent).toContain('Waiting for your coach');
    expect(rows()[1].textContent?.replace(/\s+/g, ' ')).toContain(
      'Sent Mon 14 Sep · , after the due date',
    );
    expect(rows()[1].textContent).toContain('Reviewed');
    expect(read()).toContain("You're all caught up");

    // Looks like a button, full width, so it reads as pressable rather than as a stray line of text.
    const more = button(host, 'Show 1 more');
    expect(more.classList.contains('tb-button--outlined')).toBe(true);
    expect(more.classList.contains('more')).toBe(true);
    press(host, 'Show 1 more');
    await settle();
    expect(rows()).toHaveLength(4);
  });

  it('loads older check-ins page by page once the history is open', async () => {
    const listOwnCheckInAssignments = vi
      .fn()
      .mockReturnValueOnce(
        page(
          5,
          item('s1', '2026-09-20', {}),
          item('s2', '2026-09-13', {}),
          item('s3', '2026-09-06', {}),
          item('s4', '2026-08-30', {}),
        ),
      )
      .mockReturnValueOnce(page(5, item('s4', '2026-08-30', {}), item('s5', '2026-08-23', {})));
    const { host, settle } = await render({ listOwnCheckInAssignments });

    press(host, 'Show 1 more');
    await settle();
    press(host, 'Show older check-ins');
    await settle();

    expect(listOwnCheckInAssignments).toHaveBeenLastCalledWith(4, 50);
    expect(host.querySelectorAll('[aria-labelledby="sent-heading"] a.row')).toHaveLength(5);
    expect(host.textContent).not.toContain('Show older check-ins');
  });

  it('says why check-ins are closed instead of showing an empty page', async () => {
    // The plan's answer could not be read, so the list is asked for and the refusal explains itself.
    const { host, read } = await render(
      {
        listOwnCheckInAssignments: vi.fn(() =>
          throwError(
            () => new HttpErrorResponse({ status: 403, error: { accessReason: 'NoEntitlement' } }),
          ),
        ),
      },
      fakeClientAccess({}, 'failed'),
    );

    expect(read()).toContain('Check-ins are closed');
    expect(read()).toContain('Check-ins are not in your plan. Ask your coach.');
    expect(host.querySelector('app-empty-state')).toBeNull();
  });

  it('says a closed plan’s reason without asking for the list the API would refuse (AUTH-12)', async () => {
    const { host, client, read } = await render(
      {},
      fakeClientAccess({ CheckIns: 'MembershipInactive' }),
    );

    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
    expect(client.getOwnCheckInResponse).not.toHaveBeenCalled();
    expect(read()).toContain('Check-ins are closed');
    expect(read()).toContain('Your coaching has ended, so check-ins are closed.');
    expect(host.querySelector('app-empty-state')).toBeNull();
  });

  it('keeps the coach’s line and words for a coach’s client whose plan holds no check-ins', async () => {
    const { host, client, read } = await render(
      {},
      fakeClientAccess({ CheckIns: 'NoEntitlement' }),
    );

    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
    expect(host.querySelector('app-max-feature-card')).toBeNull();
    expect(read()).toContain("Your coach's questions, one at a time.");
    expect(read()).toContain('Check-ins are closed');
    expect(read()).toContain('Check-ins are not in your plan. Ask your coach.');
  });

  it('shows a Free trainee whose plan holds no check-ins what Max holds, with no coach’s line (CX03b)', async () => {
    const { host, client, read } = await render(
      { getSelfProfile: vi.fn(() => of(TRAINEE)) },
      fakeClientAccess({ CheckIns: 'NoEntitlement' }),
      HOUSE,
    );

    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();
    expect(client.getOwnCheckInResponse).not.toHaveBeenCalled();
    const card = host.querySelector('app-max-feature-card')!;
    expect(card.querySelector('h2')?.textContent?.trim()).toBe('Check-ins come with Max');
    expect(card.textContent?.replace(/\s+/g, ' ')).toContain(
      'With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and Pro you train on your own.',
    );
    const back = card.querySelector('a')!;
    expect(back.textContent?.trim()).toBe('Back to Today');
    expect(back.getAttribute('href')).toBe('/');
    // Check-ins' card keeps Back to Today alone: Open Food is Meals' card's (CX17b1).
    expect(card.querySelectorAll('a')).toHaveLength(1);
    expect(card.querySelector('[data-open-food]')).toBeNull();
    expect(host.querySelector('.page-lede')).toBeNull();
    expect(read()).not.toContain("Your coach's questions");
    expect(read()).not.toContain('Check-ins are closed');
    expect(host.querySelector('.state-card')).toBeNull();
  });

  it('leaves the coach’s line out while a trainee’s profile is read, so it never comes and goes', async () => {
    const profile = new Subject<ClientSelfProfile>();
    const { host, settle } = await render(
      { getSelfProfile: vi.fn(() => profile) },
      fakeClientAccess({ CheckIns: 'NoEntitlement' }),
      HOUSE,
    );

    expect(host.querySelector('.hero-skeleton')).not.toBeNull();
    expect(host.querySelector('.page-lede')).toBeNull();

    profile.next(TRAINEE);
    profile.complete();
    await settle();
    expect(host.querySelector('app-max-feature-card')).not.toBeNull();
    expect(host.querySelector('.page-lede')).toBeNull();
  });

  it('in TB Gym’s space leaves the coach’s line out while the plan’s answer is read, and brings it in for Max', async () => {
    const access = fakeClientAccess({}, 'loading');
    const { host, settle } = await render(
      { getSelfProfile: vi.fn(() => of(MAX_TRAINEE)) },
      access,
      HOUSE,
    );

    expect(host.querySelector('.page-lede')).toBeNull();

    access.set({});
    await settle();
    expect(host.querySelector('.page-lede')).not.toBeNull();
  });

  it('never shows a trainee the coach’s line on a cold arrival, whatever closes their check-ins', async () => {
    for (const reason of ['NoEntitlement', 'RelationshipBlocked'] as const) {
      const access = fakeClientAccess({}, 'loading');
      const profile = new Subject<ClientSelfProfile>();
      const { host, settle } = await render(
        { getSelfProfile: vi.fn(() => profile) },
        access,
        HOUSE,
      );
      expect(host.querySelector('.page-lede'), reason).toBeNull();

      access.set({ CheckIns: reason });
      await settle();
      expect(host.querySelector('.page-lede'), reason).toBeNull();

      profile.next(TRAINEE);
      profile.complete();
      await settle();
      expect(host.querySelector('.page-lede'), reason).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('keeps a coach’s client’s line while the plan’s answer is read, as before', async () => {
    const { host } = await render({}, fakeClientAccess({}, 'loading'));

    expect(host.querySelector('.page-lede')).not.toBeNull();
  });

  it('tells a Max trainee whose plan holds no check-ins what a coach’s client is told', async () => {
    const { host, read } = await render(
      { getSelfProfile: vi.fn(() => of(MAX_TRAINEE)) },
      fakeClientAccess({ CheckIns: 'NoEntitlement' }),
      HOUSE,
    );

    expect(host.querySelector('app-max-feature-card')).toBeNull();
    expect(read()).toContain('Check-ins are closed');
    expect(read()).toContain('Check-ins are not in your plan. Ask your coach.');
  });

  for (const [reason, words, clientWords] of [
    [
      'RelationshipBlocked',
      'TB Gym has paused your access, so check-ins are closed.',
      'Your coach has paused your access, so check-ins are closed.',
    ],
    [
      'MembershipInactive',
      'You no longer train with TB Gym, so check-ins are closed.',
      'Your coaching has ended, so check-ins are closed.',
    ],
  ] as const) {
    it(`says in TB Gym’s words why a trainee’s check-ins are closed (${reason})`, async () => {
      const { host, read } = await render(
        { getSelfProfile: vi.fn(() => of(TRAINEE)) },
        fakeClientAccess({ CheckIns: reason }),
        HOUSE,
      );

      expect(host.querySelector('app-max-feature-card')).toBeNull();
      expect(read()).toContain('Check-ins are closed');
      expect(read()).toContain(words);
      expect(read()).not.toContain(clientWords);
    });
  }

  it('names no coach in the closed sentence when who reads it could not be read', async () => {
    const { host, read } = await render(
      { getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))) },
      fakeClientAccess({ CheckIns: 'NoEntitlement' }),
      HOUSE,
    );

    expect(host.querySelector('app-max-feature-card')).toBeNull();
    expect(read()).toContain('Check-ins are closed');
    expect(read()).toContain('Check-ins aren’t part of your plan.');
    expect(read()).not.toContain('Ask your coach');
  });

  it('waits for the plan’s answer before it asks for the list', async () => {
    const access = fakeClientAccess({}, 'loading');
    const { client, read, settle } = await render({}, access);

    expect(client.listOwnCheckInAssignments).not.toHaveBeenCalled();

    access.set({});
    await settle();
    expect(client.listOwnCheckInAssignments).toHaveBeenCalledTimes(1);
    expect(read()).toContain('Weekly check-in');
  });

  it('reports a failure as one, and retries it', async () => {
    const listOwnCheckInAssignments = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValue(page(1, item('due', '2026-09-27')));
    const { host, read, settle } = await render({ listOwnCheckInAssignments });

    expect(announced(host)).toContain('Your check-ins could not be loaded.');
    press(host, 'Try again');
    await settle();
    expect(read()).toContain('Start check-in');
  });

  it('starts over for another workspace, without the previous one’s check-ins', async () => {
    const listOwnCheckInAssignments = vi
      .fn()
      .mockReturnValueOnce(page(1, item('due', '2026-09-27')))
      .mockReturnValueOnce(page(0));
    const { selectedTenantId, read, settle } = await render({ listOwnCheckInAssignments });

    expect(read()).toContain('Start check-in');
    selectedTenantId.set('tenant-2');
    await settle();

    expect(listOwnCheckInAssignments).toHaveBeenCalledTimes(2);
    expect(read()).not.toContain('Start check-in');
    expect(read()).toContain("You're all caught up");
  });
});
