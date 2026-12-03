import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { CoachClientDetails } from '../../core/api/api.models';
import type { CoachTodayView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { coachDayOf } from '../../core/coach-day/coach-day.models';
import { CoachDayStore } from '../../core/coach-day/coach-day.store';
import { MessagingRealtimeService } from '../../core/messaging/messaging-realtime.service';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { installDialogSupport } from '../../../testing/dialog';
import { fill, formSummary, press, settle, toggleFold } from '../../../testing/dom';
import { provideEmailDelivery } from '../../../testing/email-delivery';
import { fakeMotion, provideFakeMotion, type FakeMotion } from '../../../testing/motion-fake';
import { EASE } from '../../core/motion/motion';
import { IDLE_AFTER_MS } from './arrival-moment';
import { resetBuildMoment } from './build-moment';
import {
  attentionItem,
  coachMonth,
  coachOwnTodayView,
  coachTodayHouseView,
  coachTodayView,
  coachTodayWaitingView,
  ELIE,
  emptyCoachTodayView,
  JAD,
  LEA_ID,
  MAYA_BUSINESS,
  OWNER_ID,
  SARA,
  waitingForCoach,
  ZIAD,
} from '../../../testing/coach-today-fixtures';
import { FormerClientsApi } from '../clients/former-clients-api';
import { ConversationStarter } from '../messaging/conversation-starter';
import { CoachToday } from './coach-today';

interface RenderOptions {
  releaseClient?: ReturnType<typeof vi.fn>;
  user?: { id: string; displayName: string };
  /** A browser that moves (W6): the moment's moves are asked for rather than landed at once. */
  motionAllowed?: boolean;
  /** TB Gym's own space (the membership's `isHouse`), where trainees ask for plans (D14). */
  house?: boolean;
}

async function render(
  getCoachToday: () => unknown = () => of(coachTodayView()),
  role: 'Owner' | 'Coach' = 'Owner',
  starter: { open: ReturnType<typeof vi.fn> } = { open: vi.fn().mockResolvedValue(true) },
  options: RenderOptions = {},
) {
  const tenant = signal<string | null>('tenant-1');
  const membership = signal({
    tenantId: 'tenant-1',
    tenantName: options.house ? 'TB Gym coaching space' : 'Atlas Performance',
    role,
    ...(options.house ? { isHouse: true } : {}),
  });
  const api = { getCoachToday: vi.fn(getCoachToday) };
  /** The chat hub's "a conversation changed" count, which bumps the quiet re-read (W6). */
  const bumps = signal(0);
  const motion = fakeMotion({ allowed: options.motionAllowed ?? false });
  const releaseClient =
    options.releaseClient ??
    vi.fn(() => of({ id: 'c-elie', firstName: 'Elie' } as CoachClientDetails));
  await TestBed.configureTestingModule({
    imports: [CoachToday],
    providers: [
      provideRouter([]),
      provideEmailDelivery(false),
      provideFakeMotion(motion),
      { provide: MessagingRealtimeService, useValue: { listRefreshRequests: bumps } },
      { provide: ApiClient, useValue: api },
      { provide: ConversationStarter, useValue: starter },
      { provide: FormerClientsApi, useValue: { releaseClient } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: { selectedTenantId: tenant, selectedMembership: membership },
      },
      {
        provide: AuthStore,
        useValue: { user: signal(options.user ?? { id: OWNER_ID, displayName: 'Karim Haddad' }) },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CoachToday);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    api,
    tenant,
    bumps,
    releaseClient,
    motion,
    read: () => (host.textContent ?? '').replace(/\s+/g, ' '),
  };
}

const squash = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

/** A browser at a phone's width, or wider; jsdom has no `matchMedia` of its own. */
function stubWidth(phone: boolean): void {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: phone && media.includes('max-width'),
    media,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

/** The page's sections from the top, each named by its heading or its fold's row, counts left out. */
function sections(host: HTMLElement): string[] {
  return [
    ...host.querySelectorAll<HTMLElement>(
      'section.panel > header h2, app-disclosure summary .label',
    ),
  ].map((name) => squash(name.textContent).replace(/\s*\d+$/, ''));
}

/** The look of each action in `selector`, in reading order: Today fills one alone (UI-REDESIGN-PLAN §2). */
function variants(host: HTMLElement, selector = 'li.need .need-action'): string[] {
  return [...host.querySelectorAll<HTMLElement>(selector)].map((action) =>
    action.classList.contains('tb-button--filled')
      ? 'filled'
      : action.classList.contains('tb-button--outlined')
        ? 'outlined'
        : 'other',
  );
}

/** A plan row's two lines, as read: the client (and their coach), then the plan and its day. */
function planLines(row: HTMLElement): string[] {
  return [...row.querySelectorAll('.plan-copy p')].map((line) => squash(line.textContent));
}

describe('CoachToday', () => {
  let uninstallDialog: () => void = () => undefined;

  beforeEach(() => {
    uninstallDialog = installDialogSupport();
  });

  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    uninstallDialog();
  });

  it('greets the coach with the workspace date and how many clients are in Needs you', async () => {
    const { host, read } = await render();

    expect(read()).toContain('Thursday 1 October');
    expect(host.querySelector('h1')?.textContent).toMatch(
      /Good (morning|afternoon|evening), Karim\./,
    );
    // It counts the queue, with plans ending and sessions running out, so it says so (COACH-4): the
    // client list's "need attention" leaves those out, and never claims everyone else is on track.
    expect(host.querySelector('.needs')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '7 clients have something for you today, listed under Needs you.',
    );
    expect(host.querySelector('a[href="/invitations"]')?.textContent).toContain('Invite client');
    expect(host.querySelector('a[href="/clients"]')?.textContent).toContain('Find a client');
  });

  it('keeps the date’s line while Today is read, and draws its buttons with the answer (audit UIQ-5)', async () => {
    const answer = new Subject<unknown>();
    const { fixture, host } = await render(() => answer);

    expect(host.querySelector('.date')?.textContent?.trim()).toBe('');
    expect(host.querySelector('.top-actions')).toBeNull();

    answer.next(coachTodayView());
    answer.complete();
    await settle(fixture);

    expect(host.querySelector('.date')?.textContent).toContain('Thursday 1 October');
    expect(host.querySelector('.top-actions a[href="/clients"]')).not.toBeNull();
  });

  it('lays Today out from the top: Needs you, This month, the plans, then the feed (critique B4b)', async () => {
    const { host } = await render();

    expect(sections(host)).toEqual([
      'Needs you',
      'This month',
      'Plans ending soon',
      'Ended, not renewed',
      'What your clients did',
    ]);
    // The tiles and the workspace week's bars are gone; nothing is folded wider than a phone.
    expect(host.querySelector('app-stat-tile')).toBeNull();
    expect(host.querySelector('.bars, .week')).toBeNull();
    expect(host.querySelector('app-disclosure')).toBeNull();
    expect(squash(host.querySelector('section.feed .panel-span')?.textContent)).toBe('Last 7 days');
    // Nobody waits for a coach: no list of them, and no word of it.
    expect(host.querySelector('section.waiting')).toBeNull();
    expect(squash(host.querySelector('.needs')?.textContent)).not.toContain('waiting');
  });

  describe('clients waiting for a coach (C8, notes plan N9d2)', () => {
    it('lists them first for the owner, since when and who coached them before, each with Choose a coach', async () => {
      const { host } = await render(() => of(coachTodayWaitingView()));

      expect(sections(host)).toEqual([
        'Waiting for a coach',
        'Needs you',
        'This month',
        'Plans ending soon',
        'Ended, not renewed',
        'What your clients did',
      ]);
      const panel = host.querySelector<HTMLElement>('section.waiting')!;
      expect(panel.nextElementSibling?.matches('.columns')).toBe(true);
      expect(squash(panel.querySelector('h2')?.textContent)).toBe('Waiting for a coach 2');
      expect(squash(panel.querySelector('.waiting-lede')?.textContent)).toBe(
        'Nobody sees their training until you give them a coach. Their plan keeps running and they can still log.',
      );
      const rows = [...panel.querySelectorAll<HTMLElement>('li.waiting-row')];
      expect(rows.map(planLines)).toEqual([
        ['Ziad Khalil', 'Since Mon 28 Sep · Coached by Rana Saad before'],
        ['Dana Aoun', 'Since Thu 1 Oct · No coach yet'],
      ]);
      expect(rows.map((row) => squash(row.querySelector('app-avatar')?.textContent))).toEqual([
        'ZK',
        'DA',
      ]);
      expect(rows[0].querySelector('.plan-name')?.getAttribute('dir')).toBe('auto');
      // One action each: the client's Service & access, where the coach dialog opens (builder C's address).
      const actions = rows.map((row) => [...row.querySelectorAll<HTMLElement>('a, button')]);
      expect(
        actions.map((list) =>
          list.map((action) => [squash(action.textContent), action.getAttribute('href')]),
        ),
      ).toEqual([
        [['Choose a coach for Ziad Khalil', '/clients/c-ziad/service?action=coach']],
        [['Choose a coach for Dana Aoun', '/clients/c-dana/service?action=coach']],
      ]);
    });

    it('says a waiting client is waiting where a team member’s client names its coach, and who follows up their check-in', async () => {
      const { host } = await render(() => of(coachTodayWaitingView()));

      const dana = host.querySelector<HTMLElement>('li.need[data-key="NoPlan:c-dana"]')!;
      expect(squash(dana.querySelector('.need-detail')?.textContent)).toBe(
        'Today · no plan yet · Waiting for a coach',
      );
      expect(dana.querySelector('a.need-action')?.getAttribute('href')).toBe(
        '/clients/c-dana/service?action=start',
      );
      const ziad = host.querySelector<HTMLElement>('li.need[data-key="CheckInOverdue:c-ziad"]')!;
      expect(squash(ziad.querySelector('.need-heading')?.textContent)).toBe(
        "Ziad Khalil's check-in is overdue",
      );
      expect(squash(ziad.querySelector('.need-detail')?.textContent)).toBe(
        'It was due Mon 28 Sep · Their new coach follows up once you choose one.',
      );
      const see = ziad.querySelector<HTMLAnchorElement>('a.need-action')!;
      expect([squash(see.textContent), see.getAttribute('href')]).toEqual([
        'See client Ziad Khalil',
        '/clients/c-ziad',
      ]);
      const ending = host.querySelectorAll<HTMLElement>('section.plan-list')[0];
      expect(planLines([...ending.querySelectorAll<HTMLElement>('li')].at(-1)!)).toEqual([
        'Ziad Khalil · Waiting for a coach',
        'Online coaching · Ends Mon 12 Oct',
      ]);
    });

    it('says how many wait after the Needs you sentence, and alone when nothing else needs the owner', async () => {
      const both = await render(() => of(coachTodayWaitingView()));
      expect(squash(both.host.querySelector('.needs')?.textContent)).toBe(
        '9 clients have something for you today, listed under Needs you. 2 clients are waiting for a coach.',
      );
      TestBed.resetTestingModule();

      const alone = await render(() =>
        of(
          coachTodayWaitingView({ attention: [], waitingForCoach: waitingForCoach().slice(0, 1) }),
        ),
      );
      const needs = alone.host.querySelector<HTMLElement>('.needs')!;
      expect(squash(needs.textContent)).toBe(
        '1 client is waiting for a coach. Give them a coach below.',
      );
      expect(squash(needs.querySelector('strong')?.textContent)).toBe(
        '1 client is waiting for a coach.',
      );
      expect(squash(needs.textContent)).not.toContain('Nothing needs you today.');
      TestBed.resetTestingModule();

      // Several, and nothing else: each one is given a coach.
      const several = await render(() => of(coachTodayWaitingView({ attention: [] })));
      const theirs = several.host.querySelector<HTMLElement>('.needs')!;
      expect(squash(theirs.textContent)).toBe(
        '2 clients are waiting for a coach. Give each one a coach below.',
      );
      expect(squash(theirs.querySelector('strong')?.textContent)).toBe(
        '2 clients are waiting for a coach.',
      );
      TestBed.resetTestingModule();

      const one = await render(() =>
        of(
          coachTodayWaitingView({
            attention: [
              attentionItem('UnreadMessages', SARA, { count: 1, since: '2026-10-01T11:00:00Z' }),
            ],
          }),
        ),
      );
      expect(squash(one.host.querySelector('.needs')?.textContent)).toBe(
        '1 client has something for you today, listed under Needs you. 2 clients are waiting for a coach.',
      );
    });

    it('draws no list for a coach, whose answer has none, nor for an owner while nobody waits', async () => {
      const coach = await render(() => of(coachOwnTodayView()), 'Coach', undefined, {
        user: { id: LEA_ID, displayName: 'Lea Khoury' },
      });
      expect(coach.host.querySelector('section.waiting')).toBeNull();
      expect(sections(coach.host)[0]).toBe('Needs you');
      TestBed.resetTestingModule();

      const owner = await render(() => of(coachTodayWaitingView({ waitingForCoach: [] })));
      expect(owner.host.querySelector('section.waiting')).toBeNull();
      expect(squash(owner.host.querySelector('.needs')?.textContent)).not.toContain('waiting');
    });

    it('adds No coach to This month’s coaches, so the rows add up to every client', async () => {
      const { host } = await render(() => of(coachTodayWaitingView()));
      const month = host.querySelector<HTMLElement>('section.month')!;

      expect(squash(month.querySelector('.month-value')?.textContent)).toBe('10 of 14 clients');
      expect(
        [...month.querySelectorAll('.staff-row')].map((row) => [
          squash(row.querySelector('app-avatar')?.textContent),
          squash(row.querySelector('.staff-copy')?.textContent),
        ]),
      ).toEqual([
        ['KH', 'You 7 of 10 clients active'],
        ['LK', 'Lea Khoury 2 of 2 clients active'],
        ['OS', 'Omar Saleh No clients yet'],
        ['', 'No coach 1 of 2 clients active'],
      ]);
      expect(month.querySelector('.staff-row.no-coach app-avatar')).toBeNull();
    });
  });

  it('shows the owner this month’s money per currency, the active clients and the team', async () => {
    const { host } = await render();
    const month = host.querySelector<HTMLElement>('section.month')!;

    expect(squash(month.querySelector('.panel-span')?.textContent)).toBe('October');
    expect(
      [...month.querySelectorAll('.money-line')].map((line) => squash(line.textContent)),
    ).toEqual(['LBP 4,500,000 1 payment', 'USD 2,340 7 payments']);
    expect(squash(month.textContent)).toContain('Received by your coaching space');
    expect(squash(month.querySelector('.month-value')?.textContent)).toBe('9 of 12 clients');
    expect(squash(month.textContent)).toContain('With a plan running today');
    expect(
      [...month.querySelectorAll('.staff-row')].map((row) => [
        squash(row.querySelector('app-avatar')?.textContent),
        squash(row.querySelector('.staff-copy')?.textContent),
      ]),
    ).toEqual([
      ['KH', 'You 7 of 10 clients active'],
      ['LK', 'Lea Khoury 2 of 2 clients active'],
      ['OS', 'Omar Saleh No clients yet'],
    ]);
    // Never one total across currencies, and never called profit or earnings (SUB-016).
    expect(squash(month.textContent)).not.toMatch(/profit|earning|total/i);
  });

  it('adds the house’s trainees by tier to This month, under the active clients they are in (D15, T15)', async () => {
    const trainees = { total: 300, free: 280, proPlus: 15, max: 5 };
    const { host } = await render(
      () => of(coachTodayView({ month: coachMonth({ trainees }) })),
      'Owner',
      undefined,
      { house: true },
    );
    const month = host.querySelector<HTMLElement>('section.month')!;

    expect(squash(month.querySelector('[data-trainees]')?.textContent)).toBe(
      'Trainees: 300 · Free 280 · Pro 15 · Max 5',
    );
    // The coaching numbers stay as they were, trainees included.
    expect(squash(month.querySelector('.month-value')?.textContent)).toBe('9 of 12 clients');

    TestBed.resetTestingModule();
    const elsewhere = await render();
    expect(elsewhere.host.querySelector('section.month [data-trainees]')).toBeNull();
  });

  it('shows a coach only their own money and active clients, with no team', async () => {
    const { host } = await render(() => of(coachOwnTodayView()), 'Coach', undefined, {
      user: { id: LEA_ID, displayName: 'Lea Khoury' },
    });
    const month = host.querySelector<HTMLElement>('section.month')!;

    expect(
      [...month.querySelectorAll('.money-line')].map((line) => squash(line.textContent)),
    ).toEqual(['USD 82.50 1 payment']);
    expect(squash(month.textContent)).toContain('Received from your clients');
    expect(squash(month.querySelector('.month-value')?.textContent)).toBe('2 of 2 clients');
    expect(month.querySelector('.staff')).toBeNull();
    expect(squash(month.textContent)).not.toContain('Coaches');
  });

  it('shows the 1-on-1 sessions held only once a coach has any to count (critique B10c)', async () => {
    const none = await render();
    expect(none.host.querySelector('.month')?.textContent).not.toContain('1-on-1 sessions held');
    TestBed.resetTestingModule();

    const { host } = await render(() =>
      of(coachTodayView({ month: coachMonth({ sessionsHeld: 12 }) })),
    );
    const parts = Array.from(host.querySelectorAll('.month-part'));
    expect(parts.map((part) => part.querySelector('.month-label')?.textContent)).toEqual([
      'Money received',
      'Active clients',
      '1-on-1 sessions held',
      'Coaches',
    ]);
    expect(parts[2].querySelector('.month-value')?.textContent).toBe('12');
    expect(parts[2].querySelector('.month-note')?.textContent).toBe('Held by your coaching space');
  });

  it('opens the page of the month from This month (critique B10d)', async () => {
    const { host } = await render();
    const link = host.querySelector<HTMLAnchorElement>('section.month .month-foot a');

    expect(squash(link?.textContent)).toBe('See this month and last');
    expect(link?.getAttribute('href')).toBe('/month');
  });

  it('says plainly when nothing has been received this month, in no currency', async () => {
    const view = coachTodayView({ month: coachMonth({ moneyReceived: [] }) });
    const { host } = await render(() => of(view));
    const month = host.querySelector<HTMLElement>('section.month')!;

    expect(month.querySelector('.money')).toBeNull();
    expect(squash(month.textContent)).toContain('Nothing received yet this month');
    expect(squash(month.textContent)).toContain(
      'Payments you record show up here on the day they arrived.',
    );
    expect(squash(month.textContent)).not.toMatch(/USD|LBP|\b0\b/);
  });

  it('lists the plans ending soon with Renew, Record payment and Message only where allowed', async () => {
    const starter = { open: vi.fn().mockResolvedValue(true) };
    const { fixture, host } = await render(undefined, 'Owner', starter);
    const rows = [
      ...host.querySelectorAll<HTMLElement>('section.plan-list')[0].querySelectorAll('li'),
    ];

    expect(rows.map(planLines)).toEqual([
      ['Rita Daher', 'Strength coaching · Ends tomorrow'],
      ['Sara Mansour', 'Online coaching · Ends Wed 7 Oct'],
      [
        'Maya Fakhoury · Coached by Lea Khoury',
        'Fat loss · 12 weeks · Paid until Fri 9 Oct · The renewal isn’t paid yet',
      ],
    ]);
    const links = (row: HTMLElement) =>
      [...row.querySelectorAll<HTMLElement>('a, button')].map((action) => [
        squash(action.textContent),
        action.getAttribute('href'),
      ]);
    expect(links(rows[0])).toEqual([
      ['Renew for Rita Daher', '/clients/c-rita/service?renew=e-rita'],
      ['Message Rita Daher', '/messages?conversation=conv-rita'],
    ]);
    expect(links(rows[1])).toEqual([
      ['Renew for Sara Mansour', '/clients/c-sara/service?renew=e-sara'],
      ['Message Sara Mansour', null],
    ]);
    // Lea coaches Maya: no Message for the owner, and the unpaid renewal's payment, not a second one.
    expect(links(rows[2])).toEqual([
      ['Record payment for Maya Fakhoury', '/clients/c-maya/service?pay=e-maya-next'],
    ]);

    // No chat with Sara yet: Message starts it, as the client page's Message does.
    press(rows[1], 'Message Sara Mansour');
    await settle(fixture);
    expect(starter.open).toHaveBeenCalledWith(SARA.clientProfileId);
  });

  it('lists the plans that ended unrenewed with Renew, and End coaching for the owner alone', async () => {
    const owner = await render();
    const ended = owner.host.querySelectorAll<HTMLElement>('section.plan-list')[1];
    const rows = [...ended.querySelectorAll<HTMLElement>(':scope > ul > li')];

    expect(rows.map(planLines)).toEqual([
      ['Elie Azar', 'Strength coaching · Ended Sun 27 Sep · Asked to renew on Tue 29 Sep'],
      [
        'Hadi Nassar · Coached by Lea Khoury',
        'Online coaching · Ended Sun 20 Sep · The next plan isn’t paid yet',
      ],
    ]);
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe(
      '/clients/c-elie/service?renew=e-elie',
    );
    expect(rows[1].querySelector('a')?.getAttribute('href')).toBe(
      '/clients/c-hadi/service?pay=e-hadi-next',
    );
    expect(
      rows.map((row) => squash(row.querySelector('app-client-release > button')?.textContent)),
    ).toEqual(['End coaching with Elie Azar', 'End coaching with Hadi Nassar']);
    expect(ended.querySelector('a[href^="/messages"]')).toBeNull();
    TestBed.resetTestingModule();

    // A coach gets Renew (or Record payment) only: ending coaching is the owner's (ADR 0027).
    const coach = await render(() => of(coachOwnTodayView()), 'Coach', undefined, {
      user: { id: LEA_ID, displayName: 'Lea Khoury' },
    });
    const theirs = coach.host.querySelectorAll<HTMLElement>('section.plan-list')[1];
    expect(theirs.querySelector('app-client-release')).toBeNull();
    expect(squash(theirs.querySelector('li a')?.textContent)).toBe(
      'Record payment for Hadi Nassar',
    );
  });

  it('asks before ending coaching, and keeps the dialog open with the reason when it is refused', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'concurrency_conflict',
        message: 'The client profile was changed by another request.',
      },
    });
    const releaseClient = vi.fn(() => throwError(() => refusal));
    const { fixture, host, api } = await render(undefined, 'Owner', undefined, { releaseClient });
    const elie = host.querySelectorAll<HTMLElement>('section.plan-list')[1].querySelector('li')!;

    press(elie, 'End coaching with Elie Azar');
    await settle(fixture);
    const dialog = elie.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    expect(squash(dialog.querySelector('h2')?.textContent)).toBe('End coaching with Elie Azar?');
    expect(releaseClient).not.toHaveBeenCalled();

    fill(dialog, 'Reason', 'Moved abroad');
    press(dialog, 'End coaching permanently');
    await settle(fixture);

    expect(releaseClient).toHaveBeenCalledWith('c-elie', 'Moved abroad', 4);
    expect(dialog.open).toBe(true);
    expect(squash(formSummary(dialog).textContent)).not.toBe('');
    // Today is not read again: nothing changed.
    expect(api.getCoachToday).toHaveBeenCalledTimes(1);
  });

  it('reads Today again once coaching has ended, and says so', async () => {
    let reads = 0;
    const { fixture, host, api } = await render(() =>
      of(++reads === 1 ? coachTodayView() : coachTodayView({ plansEndedNotRenewed: [] })),
    );
    const elie = host.querySelectorAll<HTMLElement>('section.plan-list')[1].querySelector('li')!;

    press(elie, 'End coaching with Elie Azar');
    await settle(fixture);
    fill(elie.querySelector('dialog')!, 'Reason', 'Moved abroad');
    press(elie.querySelector('dialog')!, 'End coaching permanently');
    await settle(fixture);

    expect(api.getCoachToday).toHaveBeenCalledTimes(2);
    expect(squash(document.querySelector('.tb-toast__message')?.textContent)).toBe(
      'Coaching with Elie has ended. They no longer have access, and we are emailing them.',
    );
    const ended = host.querySelectorAll<HTMLElement>('section.plan-list')[1];
    expect(squash(ended.textContent)).toContain(
      'No plan ran out in the last 30 days without a renewal.',
    );
    expect(document.activeElement).toBe(ended.querySelector('h2'));
  });

  it('says so in plain words when no plan ends soon or ended unrenewed', async () => {
    const { host } = await render(() =>
      of(coachTodayView({ plansEndingSoon: [], plansEndedNotRenewed: [] })),
    );
    const [ending, ended] = host.querySelectorAll<HTMLElement>('section.plan-list');

    expect(ending.querySelector('li')).toBeNull();
    expect(squash(ending.querySelector('h2')?.textContent)).toBe('Plans ending soon');
    expect(squash(ending.querySelector('.list-empty')?.textContent)).toBe(
      'No plan ends in the next 14 days.',
    );
    expect(ended.querySelector('li')).toBeNull();
    expect(squash(ended.querySelector('.list-empty')?.textContent)).toBe(
      'No plan ran out in the last 30 days without a renewal.',
    );
  });

  it('ranks the queue as the server did, with one filled action and links that say whose', async () => {
    const { host } = await render();

    const rows = [...host.querySelectorAll<HTMLElement>('li.need')];
    expect(rows.map((row) => row.dataset['kind'])).toEqual([
      'CheckInToReview',
      'UnreadMessages',
      'RenewalRequested',
      'PlanEndingSoon',
      'WeekNotShared',
      'MissedSessions',
      'NoProgram',
    ]);
    const actions = rows.map((row) => row.querySelector<HTMLAnchorElement>('a.need-action')!);
    // One filled action, on the first row the owner can act on: Maya's only opens her page (N9d2).
    expect(variants(host)).toEqual([
      'outlined',
      'filled',
      'outlined',
      'outlined',
      'outlined',
      'outlined',
      'outlined',
    ]);
    // Lea coaches Maya (C8): the owner reads who reviews her check-in and opens her page, never the
    // check-in the server withheld (notes plan N9d2).
    expect(squash(actions[0].textContent)).toBe('See client Maya Fakhoury');
    expect(actions[0].getAttribute('href')).toBe('/clients/c-maya');
    expect(host.querySelector('li.need a[href*="/checkins"]')).toBeNull();
    expect(actions[1].getAttribute('href')).toBe('/messages?conversation=conv-sara');
    expect(actions[2].getAttribute('href')).toBe('/clients/c-elie/service?renew=e-elie');
    // The device's clock measures "Sent … ago" here; the model's spec pins it.
    expect(squash(rows[0].querySelector('.need-detail')?.textContent)).toMatch(
      /^Sent .+ ago · Lea Khoury reviews it\.$/,
    );
    expect(rows[0].textContent).not.toContain('Coached by');
    expect(rows[1].textContent).not.toContain('Coached by');
    expect(host.querySelector('#needs-heading .badge')?.textContent?.trim()).toBe('7');
  });

  describe('one filled action (UI-REDESIGN-PLAN §2, notes plan N9d2)', () => {
    it('fills the first waiting client’s Choose a coach while anybody waits, and no Needs you action', async () => {
      const { host } = await render(() => of(coachTodayWaitingView()));

      expect(variants(host, 'li.waiting-row a')).toEqual(['filled', 'outlined']);
      expect(variants(host)).not.toContain('filled');
      // End coaching's closed dialogs hold their own filled submit, out of sight.
      const drawn = [...host.querySelectorAll('.coach-today .tb-button--filled')].filter(
        (button) => button.closest('dialog') === null,
      );
      expect(drawn.map((button) => squash(button.textContent))).toEqual([
        'Choose a coach for Ziad Khalil',
      ]);
    });

    it('passes over a row that only opens a client the owner does not coach', async () => {
      // Lea's Maya ranks first, and Ziad, who waits, is the owner's next; nobody is on the waiting list.
      const view = coachTodayView({
        attention: [
          attentionItem('CheckInToReview', MAYA_BUSINESS, {
            count: 1,
            since: '2026-10-01T10:24:00Z',
          }),
          attentionItem('CheckInOverdue', ZIAD, { count: 1, date: '2026-09-28' }),
          attentionItem('RenewalRequested', ELIE, { date: '2026-09-27', subjectId: 'e-elie' }),
        ],
      });
      const { host } = await render(() => of(view));

      expect(variants(host)).toEqual(['outlined', 'outlined', 'filled']);
      expect(squash(host.querySelector('.need-action.tb-button--filled')?.textContent)).toBe(
        'Renew plan for Elie Azar',
      );
    });

    it('keeps the first Needs you action filled when the owner can act on each row and nobody waits', async () => {
      const { host } = await render(() =>
        of(coachTodayView({ attention: coachTodayView().attention.slice(1) })),
      );

      expect(variants(host)).toEqual([
        'filled',
        'outlined',
        'outlined',
        'outlined',
        'outlined',
        'outlined',
      ]);
      expect(squash(host.querySelector('.need-action.tb-button--filled')?.textContent)).toBe(
        'Reply for Sara Mansour',
      );
    });

    it('fills a trainee’s Book plan in the house, where money said sent ranks first (D14)', async () => {
      const { host } = await render(() => of(coachTodayHouseView()), 'Owner', undefined, {
        house: true,
      });

      const rows = [...host.querySelectorAll<HTMLElement>('li.need')];
      expect(rows.map((row) => row.dataset['kind'])).toEqual([
        'PlanAskMoneySent',
        'CheckInToReview',
        'UnreadMessages',
        'RenewalRequested',
        'PlanAskWaiting',
        'PlanEndingSoon',
        'WeekNotShared',
        'MissedSessions',
        'NoProgram',
      ]);
      expect(variants(host)).toEqual(['filled', ...Array<string>(8).fill('outlined')]);
      const book = host.querySelector<HTMLAnchorElement>('a.need-action.tb-button--filled')!;
      expect(squash(book.textContent)).toBe('Book plan for Lina Saab');
      expect(book.getAttribute('href')).toBe('/clients/c-lina/service?ask=ask-lina');
      const open = rows[4].querySelector<HTMLAnchorElement>('a.need-action')!;
      expect(squash(open.textContent)).toBe('Open ask for Karl Daou');
      expect(open.getAttribute('href')).toBe('/clients/c-karl/service?ask=ask-karl');

      // The words, the tags, and no "Waiting for a coach" on a trainee's money row (CLI-026).
      const [lina, karl] = [rows[0], rows[4]];
      expect(squash(lina.querySelector('.need-heading')?.textContent)).toBe(
        'Lina Saab says they’ve paid',
      );
      // The device's clock measures "Said … ago"; the ask's day is the view's.
      expect(squash(lina.querySelector('.need-detail')?.textContent)).toMatch(
        /^Said .+ ago · asked yesterday$/,
      );
      expect(squash(karl.querySelector('.need-heading')?.textContent)).toBe(
        'Karl Daou asked for a plan',
      );
      expect(squash(karl.querySelector('.need-detail')?.textContent)).toBe(
        'Asked 3 days ago · no money said sent yet',
      );
      expect([lina, karl].map((row) => squash(row.querySelector('.tag')?.textContent))).toEqual([
        'Payment',
        'Plan ask',
      ]);
      expect(
        [lina, karl].map((row) => row.querySelector('.tag')?.getAttribute('data-tone')),
      ).toEqual(['renew', 'renew']);
      for (const row of [lina, karl]) {
        expect(row.querySelector('.need-coach')).toBeNull();
        expect(squash(row.textContent)).not.toContain('Waiting for a coach');
      }
      expect(host.querySelector('#needs-heading .badge')?.textContent?.trim()).toBe('9');
    });
  });

  it('opens the check-in itself for the client’s own coach', async () => {
    const { host } = await render(() => of(coachOwnTodayView()), 'Coach', undefined, {
      user: { id: LEA_ID, displayName: 'Lea Khoury' },
    });

    const review = host.querySelector<HTMLAnchorElement>('li.need a.need-action')!;
    expect(squash(review.textContent)).toBe('Review for Maya Fakhoury');
    expect(review.getAttribute('href')).toBe('/clients/c-maya/checkins/a-maya');
    expect(squash(host.querySelector('li.need .need-detail')?.textContent)).toMatch(
      /^Sent .+ ago$/,
    );
  });

  it('says only who follows up missed workouts of a client the owner does not coach', async () => {
    const view = coachTodayView({
      attention: [attentionItem('MissedSessions', MAYA_BUSINESS, { count: 3, date: null })],
    });
    const { host } = await render(() => of(view));
    const row = host.querySelector<HTMLElement>('li.need')!;

    expect(squash(row.querySelector('.need-heading')?.textContent)).toBe(
      'Maya Fakhoury missed 3 workouts in a row',
    );
    expect(squash(row.querySelector('.need-detail')?.textContent)).toBe('Lea Khoury follows up.');
    expect(squash(row.textContent)).not.toContain('No workout logged yet');
    expect(row.querySelector('a.need-action')?.getAttribute('href')).toBe('/clients/c-maya');
  });

  it('reminds about an overdue check-in in the coach’s own chat, starting it when there is none (critique B4a)', async () => {
    const starter = { open: vi.fn().mockResolvedValue(true) };
    const view = coachTodayView({
      attention: [
        attentionItem('CheckInOverdue', JAD, { count: 2, date: '2026-09-19', canMessage: true }),
        attentionItem('CheckInOverdue', SARA, {
          count: 1,
          date: '2026-09-28',
          canMessage: true,
          subjectId: 'conv-sara',
        }),
        attentionItem('CheckInOverdue', MAYA_BUSINESS, {
          count: 1,
          date: '2026-09-28',
          canMessage: false,
        }),
      ],
    });
    const { fixture, host } = await render(() => of(view), 'Owner', starter);
    const rows = [...host.querySelectorAll<HTMLElement>('li.need')];

    expect(squash(rows[0].querySelector('.need-heading')?.textContent)).toBe(
      'Jad Karam has 2 check-ins overdue',
    );
    expect(squash(rows[0].querySelector('.need-detail')?.textContent)).toBe(
      'The oldest was due Sat 19 Sep',
    );
    // No chat with Jad yet: Remind is a button that starts it, as the client page's Message does.
    const remind = rows[0].querySelector<HTMLButtonElement>('button.need-action')!;
    expect(squash(remind.textContent)).toBe('Remind Jad Karam');
    remind.click();
    await settle(fixture);
    expect(starter.open).toHaveBeenCalledWith(JAD.clientProfileId);
    // Sara's chat exists: Remind opens it.
    expect(rows[1].querySelector('a.need-action')?.getAttribute('href')).toBe(
      '/messages?conversation=conv-sara',
    );
    // Lea coaches Maya: her check-ins are Lea's (C8), so the owner is told who follows up and opens
    // her page, never her check-ins (notes plan N9d2).
    const maya = rows[2].querySelector('a.need-action');
    expect(squash(maya?.textContent)).toBe('See client Maya Fakhoury');
    expect(maya?.getAttribute('href')).toBe('/clients/c-maya');
    expect(squash(rows[2].querySelector('.need-detail')?.textContent)).toBe(
      'It was due Mon 28 Sep · Lea Khoury follows up.',
    );
  });

  it('says so when Remind cannot open the chat', async () => {
    const starter = { open: vi.fn().mockRejectedValue(new Error('offline')) };
    const view = coachTodayView({
      attention: [
        attentionItem('CheckInOverdue', JAD, { count: 1, date: '2026-09-28', canMessage: true }),
      ],
    });
    const { fixture, host } = await render(() => of(view), 'Owner', starter);

    press(host, 'Remind Jad Karam');
    await settle(fixture);

    expect(squash(document.querySelector('.tb-toast__message')?.textContent)).toBe(
      'Couldn’t open this conversation. Check messaging access and retry.',
    );
    // The button is pressable again.
    expect(host.querySelector('button.need-action')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('explains how the statuses work from under Needs you (critique B4a)', async () => {
    const { fixture, host } = await render();

    expect(host.querySelector('.queue app-statuses-help')).not.toBeNull();
    press(host, 'How these statuses work');
    await settle(fixture);

    const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(squash(sheet?.querySelector('h2')?.textContent)).toBe('How these statuses work');
    expect(squash(sheet?.textContent)).toContain('A check-in was due 2 to 13 days ago');
    // What an owner reads for a client they do not coach, or one waiting for a coach (C8, notes plan N9d2).
    expect(squash(sheet?.textContent)).toContain(
      'For a client you don’t coach, their coach follows up check-ins, missed workouts and overdue check-ins, or the coach you choose for a client waiting for one, so those tags open the client’s page. Week not shared, No program yet and Lifts ready to step up show only for clients you coach.',
    );
    // The house's money asks are told only in the house (D14).
    expect(squash(sheet?.textContent)).not.toContain('Says they’ve paid');
    expect(squash(sheet?.textContent)).not.toContain('Asked for a plan');
  });

  it('tells the house’s two money asks in the statuses help, in the house alone (D14)', async () => {
    const { fixture, host } = await render(() => of(coachTodayHouseView()), 'Owner', undefined, {
      house: true,
    });

    press(host, 'How these statuses work');
    await settle(fixture);

    const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
    const tags = [...(sheet?.querySelectorAll('dt') ?? [])].map((term) => squash(term.textContent));
    expect(tags).toContain('Says they’ve paid');
    expect(tags).toContain('Asked for a plan');
    expect(squash(sheet?.textContent)).toContain(
      'They asked for a plan and told TB Gym they sent the money.',
    );
  });

  it('writes the feed as sentences with records and links to the client', async () => {
    const { host } = await render();

    const events = [...host.querySelectorAll<HTMLElement>('li.event')];
    expect(events).toHaveLength(3);
    const rami = events[0];
    expect(rami.querySelector('a.event-link')?.textContent?.trim()).toBe(
      'Rami Tabet finished Lower A in 58 min',
    );
    expect(rami.querySelector('a.event-link')?.getAttribute('href')).toBe(
      '/clients/c-rami/training',
    );
    expect(rami.querySelectorAll('.record')).toHaveLength(2);
    // Each record by its kind (T12b): the pill shows the mark, a screen reader hears it in words.
    expect(
      [...rami.querySelectorAll('.record .pr')].map((pill) => pill.textContent?.trim()),
    ).toEqual(['PR', 'Heaviest weight']);
    expect(rami.querySelector('.record .pr')?.getAttribute('aria-hidden')).toBe('true');
    expect(rami.querySelector('.record')?.textContent).toContain('Personal record:');
    expect(rami.querySelectorAll('.record')[1].textContent).toContain(
      'Romanian deadlift 107.5 kg × 8',
    );
    expect(rami.textContent).toContain('and 1 more record');
    expect(rami.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-01T11:25:00Z');
  });

  it('starts the feed with the newest five, and Show all opens the rest (critique T2)', async () => {
    const base = coachTodayView();
    const activity = Array.from({ length: 9 }, (_, index) => ({
      ...base.activity[2],
      subjectId: `w-${index}`,
    }));
    const { fixture, host } = await render(() => of(coachTodayView({ activity })));

    expect(host.querySelectorAll('li.event')).toHaveLength(5);
    const toggle = host.querySelector<HTMLButtonElement>('button.feed-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('coach-activity');

    press(host, 'Show all 9');
    await settle(fixture);
    expect(host.querySelectorAll('li.event')).toHaveLength(9);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    press(host, 'Show less');
    await settle(fixture);
    expect(host.querySelectorAll('li.event')).toHaveLength(5);
  });

  it('offers no toggle when the feed already fits', async () => {
    const { host } = await render();

    expect(host.querySelector('button.feed-toggle')).toBeNull();
  });

  it('draws its three footers in the link look, the ⓘ on the help alone (notes plan N5)', async () => {
    const base = coachTodayView();
    const activity = Array.from({ length: 9 }, (_, index) => ({
      ...base.activity[2],
      subjectId: `w-${index}`,
    }));
    const { host } = await render(() => of(coachTodayView({ activity })));
    const help = host.querySelector<HTMLElement>('.queue-foot app-statuses-help button')!;
    const month = host.querySelector<HTMLElement>('section.month .month-foot a')!;
    const toggle = host.querySelector<HTMLElement>('button.feed-toggle')!;

    for (const footer of [help, month, toggle]) {
      expect(footer.classList).toContain('tb-button--link');
      expect(footer.classList).not.toContain('tb-button--text');
    }
    expect(help.querySelector('app-icon')?.getAttribute('name')).toBe('info');
    expect(month.querySelector('app-icon')).toBeNull();
    expect(toggle.querySelector('app-icon')).toBeNull();
  });

  it('folds the feed under Needs you on a phone, with its count, and opens it on request', async () => {
    stubWidth(true);
    const base = coachTodayView();
    const activity = Array.from({ length: 7 }, (_, index) => ({
      ...base.activity[2],
      subjectId: `w-${index}`,
    }));
    const { fixture, host } = await render(() => of(coachTodayView({ activity })));

    expect(sections(host)).toEqual([
      'Needs you',
      'What your clients did',
      'This month',
      'Plans ending soon',
      'Ended, not renewed',
    ]);
    // Drawn once, as the fold under Needs you: never also as the panel at the end.
    expect(host.querySelector('section.feed')).toBeNull();
    const fold = host.querySelector<HTMLElement>('app-disclosure.feed-fold')!;
    expect(fold.previousElementSibling?.matches('section.queue')).toBe(true);
    expect(squash(fold.querySelector('summary')?.textContent)).toBe(
      'What your clients did Last 7 days 7',
    );
    expect(fold.querySelector('details')?.open).toBe(false);
    expect(host.querySelector('li.event')).toBeNull();

    await toggleFold(fixture, host, 'What your clients did');
    expect(host.querySelectorAll('li.event')).toHaveLength(5);
    press(host, 'Show all 7');
    await settle(fixture);
    expect(host.querySelectorAll('app-disclosure li.event')).toHaveLength(7);
  });

  it('keeps the feed as the last panel wider than a phone', async () => {
    stubWidth(false);
    const { host } = await render();

    expect(host.querySelector('app-disclosure')).toBeNull();
    const panels = [...host.querySelectorAll('section.panel')];
    expect(panels.at(-1)?.matches('section.feed')).toBe(true);
    expect(host.querySelectorAll('section.feed li.event')).toHaveLength(3);
  });

  it('says everyone is caught up when nothing waits', async () => {
    const { host, read } = await render(() => of(coachTodayView({ attention: [] })));

    expect(host.querySelector('li.need')).toBeNull();
    expect(read()).toContain('All caught up.');
    expect(read()).toContain('Nothing needs you today.');
    expect(read()).not.toContain('on track');
  });

  it('invites the first client in an empty coaching space instead of showing zeros', async () => {
    const { host, read } = await render(() => of(emptyCoachTodayView()));

    expect(host.querySelector('section.month, section.plan-list, section.feed')).toBeNull();
    expect(read()).toContain('Your coaching space is ready');
    expect(host.querySelector('app-empty-state a[href="/invitations"]')?.textContent).toContain(
      'Invite your first client',
    );
  });

  /**
   * Audit AUTH-16: a coach who joined somebody's team was told "Your coaching space is ready", as if
   * they had made it. The space is the owner's; their clients come from their own invitations or the
   * owner's hand.
   */
  it('welcomes a coach who joined a team to it, and says where their clients come from', async () => {
    const { host, read } = await render(() => of(emptyCoachTodayView()), 'Coach');

    expect(host.querySelector('section.month')).toBeNull();
    expect(host.querySelector('app-empty-state h2')?.textContent?.trim()).toBe(
      'Welcome to the team at Atlas Performance',
    );
    expect(read()).toContain(
      'Clients you invite are yours, and the owner can assign clients to you.',
    );
    expect(read()).not.toContain('Your coaching space is ready');
    expect(host.querySelector('app-empty-state a[href="/invitations"]')?.textContent?.trim()).toBe(
      'Invite a client',
    );
  });

  it('shows placeholders while loading and a retry when the read fails', async () => {
    const pending = new Subject<CoachTodayView>();
    let attempt = 0;
    const { fixture, host, read } = await render(() =>
      ++attempt === 1
        ? pending
        : attempt === 2
          ? throwError(() => new HttpErrorResponse({ status: 503 }))
          : of(coachTodayView()),
    );

    expect(host.querySelectorAll('app-skeleton').length).toBeGreaterThan(0);
    pending.error(new HttpErrorResponse({ status: 503 }));
    await settle(fixture);
    expect(read()).toContain('Today could not be loaded.');

    press(host, 'Try again');
    await settle(fixture);
    expect(read()).toContain('Today could not be loaded.');
    press(host, 'Try again');
    await settle(fixture);
    expect(host.querySelectorAll('li.need')).toHaveLength(7);
  });

  it('drops the previous workspace and reads the new one after a switch', async () => {
    const { fixture, host, api, tenant } = await render();
    api.getCoachToday.mockImplementation(() => of(coachTodayView({ attention: [] })));

    tenant.set('tenant-2');
    await settle(fixture);

    expect(api.getCoachToday).toHaveBeenCalledTimes(2);
    expect(host.querySelector('li.need')).toBeNull();
  });

  /** UI plan R9.2a: Today hands the coach's day store what it drew, and the store reads nothing while it is the page. */
  describe('hands its day to the coach’s day store (R9.2a)', () => {
    it('hands over what it drew, in the frame it is drawn', async () => {
      const reply = new Subject<CoachTodayView>();
      const { fixture, host } = await render(() => reply);
      const days = TestBed.inject(CoachDayStore);
      expect(days.day()).toBeNull();
      expect(days.status()).toBe('idle');

      reply.next(coachTodayView());
      reply.complete();
      for (let turn = 0; turn < 4; turn++) await Promise.resolve();
      // The answer is in, nothing drawn yet: nor is anything handed over.
      expect(host.querySelector('.needs')).toBeNull();
      expect(days.day()).toBeNull();

      fixture.detectChanges();
      expect(squash(host.querySelector('.needs')?.textContent)).toContain(
        '7 clients have something for you',
      );
      expect(host.querySelector('li.need')?.textContent).toContain('Maya Fakhoury');
      expect(days.status()).toBe('known');
      expect(days.day()).toEqual(coachDayOf(coachTodayView()));
      expect(days.day()?.needsCount).toBe(7);
      expect(days.day()?.next?.name).toBe('Maya Fakhoury');
    });

    it('hands nothing over while it first reads, says the day is not known when the read fails, and hands over Try again', async () => {
      const pending = new Subject<CoachTodayView>();
      let attempt = 0;
      const { fixture, host, api } = await render(() =>
        ++attempt === 1 ? pending : of(coachOwnTodayView()),
      );
      const days = TestBed.inject(CoachDayStore);
      expect(days.status()).toBe('idle');

      pending.error(new HttpErrorResponse({ status: 503 }));
      await settle(fixture);
      expect(days.day()).toBeNull();
      expect(days.status()).toBe('failed');

      press(host, 'Try again');
      await settle(fixture);
      expect(days.status()).toBe('known');
      expect(days.day()?.needsCount).toBe(1);
      expect(days.day()?.checkInsToReview).toBe(1);
      // Today read twice; the store, asked by nothing, read nothing.
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
    });

    it('leaves the store its day while a new Today reads, then hands over what that one draws', async () => {
      const { fixture, api } = await render();
      const days = TestBed.inject(CoachDayStore);
      expect(days.day()?.needsCount).toBe(7);
      fixture.destroy();
      expect(days.day()?.needsCount).toBe(7);

      const pending = new Subject<CoachTodayView>();
      api.getCoachToday.mockImplementation(() => pending);
      const again = TestBed.createComponent(CoachToday);
      await settle(again);
      expect(again.nativeElement.querySelector('app-skeleton')).not.toBeNull();
      expect(days.day()?.needsCount).toBe(7);

      pending.next(coachOwnTodayView());
      pending.complete();
      await settle(again);
      expect(days.day()?.needsCount).toBe(1);
    });

    it('is forgotten with the workspace it was read in', async () => {
      const { fixture, api, tenant } = await render();
      const days = TestBed.inject(CoachDayStore);
      expect(days.day()?.needsCount).toBe(7);
      const pending = new Subject<CoachTodayView>();
      api.getCoachToday.mockImplementation(() => pending);

      tenant.set('tenant-2');
      await settle(fixture);
      expect(days.day()).toBeNull();
      pending.next(coachTodayView({ attention: [] }));
      pending.complete();
      await settle(fixture);
      expect(days.day()?.needsCount).toBe(0);
      expect(days.day()?.next).toBeNull();
    });
  });

  /**
   * Coach Today hears the phone (motion plan W6): a quiet re-read every 4 s while the tab is in
   * view, a workout a client just finished as a strip under the greeting and a highlighted row in
   * the feed, a message bumping the read at once. jsdom moves nothing, so every state is at once.
   * Today is rendered with the tab hidden (no timer armed on the real clock), then brought into
   * view on the faked one.
   */
  describe('hears the phone (W6)', () => {
    let visibility: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      visibility = vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('hidden');
    });

    afterEach(() => {
      vi.useRealTimers();
      visibility.mockRestore();
    });

    /** `milliseconds` pass on the faked clock, and what they trigger settles. */
    async function pass(fixture: { detectChanges(): void }, milliseconds: number): Promise<void> {
      await vi.advanceTimersByTimeAsync(milliseconds);
      fixture.detectChanges();
      for (let index = 0; index < 4; index++) await Promise.resolve();
      fixture.detectChanges();
    }

    /** The tab comes into view on the faked clock: Today reads at once and starts its beat. */
    async function listen(fixture: { detectChanges(): void }): Promise<void> {
      vi.useFakeTimers();
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await pass(fixture, 0);
    }

    /** A workout Sara finished half a minute ago, as the feed's newest row. */
    function justFinished() {
      const base = coachTodayView();
      return coachTodayView({
        activity: [
          {
            ...base.activity[0],
            client: SARA,
            subjectId: 'w-sara-now',
            title: 'Lower A',
            durationSeconds: 2520,
            occurredAtUtc: new Date(Date.now() - 30_000).toISOString(),
            personalRecords: [base.activity[0].personalRecords[0]],
          },
          ...base.activity,
        ],
      });
    }

    it('reads Today again every 4 seconds while in view, quietly, and animates nothing on a first read', async () => {
      const { fixture, host, api } = await render();
      expect(api.getCoachToday).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.live-dot')).toBeNull();

      await listen(fixture);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
      expect(host.querySelector('.live-dot')).not.toBeNull();
      expect(host.querySelector('.arrival')).toBeNull();

      await pass(fixture, 3999);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
      await pass(fixture, 1);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      await pass(fixture, 4000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(4);
      // The view stayed: no placeholder, no failure, and the known rows raised no strip.
      expect(host.querySelector('app-skeleton')).toBeNull();
      expect(host.querySelector('.arrival')).toBeNull();
      expect(host.querySelectorAll('li.need')).toHaveLength(7);
      expect(host.querySelector('li.event.arrived')).toBeNull();
    });

    it('lands a workout finished on the phone as a strip under the greeting and a row in the feed, once', async () => {
      let reads = 0;
      const { fixture, host, api } = await render(() =>
        of(++reads >= 3 ? justFinished() : coachTodayView()),
      );
      await listen(fixture);
      expect(host.querySelector('.arrival')).toBeNull();

      await pass(fixture, 4000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      const strip = host.querySelector<HTMLElement>('.arrival')!;
      expect(strip).not.toBeNull();
      expect(strip.previousElementSibling?.matches('[role="status"]')).toBe(true);
      expect(squash(strip.querySelector('app-avatar')?.textContent)).toBe('SM');
      expect(squash(strip.querySelector('.arrival-copy')?.textContent)).toBe(
        'Just now: Sara Mansour finished Lower A in 42 min · 1 record',
      );
      expect(strip.querySelector('a.arrival-link')?.getAttribute('href')).toBe(
        '/clients/c-sara/training',
      );
      expect(strip.querySelector('button.arrival-dismiss')?.getAttribute('aria-label')).toBe(
        'Dismiss',
      );
      expect(squash(host.querySelector('[role="status"]')?.textContent)).toBe(
        'Sara Mansour finished Lower A in 42 min · 1 record',
      );
      const row = host.querySelector<HTMLElement>('li.event')!;
      expect(row.dataset['key']).toBe('WorkoutCompleted:w-sara-now');
      expect(row.classList).toContain('arrived');
      expect(squash(row.textContent)).toContain('Sara Mansour finished Lower A in 42 min');

      // The next read knows the row: nothing is raised again.
      await pass(fixture, 4000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(4);
      expect(host.querySelectorAll('.arrival')).toHaveLength(1);
      expect(host.querySelectorAll('li.event.arrived')).toHaveLength(1);

      // Dismiss takes the strip away at once here (no motion), and clears the live region.
      strip.querySelector<HTMLButtonElement>('button.arrival-dismiss')!.click();
      fixture.detectChanges();
      expect(host.querySelector('.arrival')).toBeNull();
      expect(squash(host.querySelector('[role="status"]')?.textContent)).toBe('');
    });

    it('takes the strip away on its own after a minute', async () => {
      let reads = 0;
      const { fixture, host } = await render(() =>
        of(++reads >= 3 ? justFinished() : coachTodayView()),
      );
      await listen(fixture);
      await pass(fixture, 4000);
      expect(host.querySelector('.arrival')).not.toBeNull();

      await pass(fixture, 59_000);
      expect(host.querySelector('.arrival')).not.toBeNull();
      await pass(fixture, 1000);
      expect(host.querySelector('.arrival')).toBeNull();
    });

    it('keeps the view when a quiet read fails, and tries again after 15 seconds', async () => {
      let reads = 0;
      const { fixture, host, api, read } = await render(() =>
        ++reads === 3
          ? throwError(() => new HttpErrorResponse({ status: 503 }))
          : of(coachTodayView()),
      );
      await listen(fixture);

      await pass(fixture, 4000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      expect(host.querySelectorAll('li.need')).toHaveLength(7);
      expect(read()).not.toContain('Today could not be loaded.');
      expect(host.querySelector('.live-dot')).toBeNull();

      await pass(fixture, 14_999);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      await pass(fixture, 1);
      expect(api.getCoachToday).toHaveBeenCalledTimes(4);
      expect(host.querySelector('.live-dot')).not.toBeNull();
    });

    it('hands each quiet read to the coach’s day store, which keeps its day over a failed one (R9.2a)', async () => {
      let reads = 0;
      const { fixture, api } = await render(() =>
        ++reads === 3
          ? throwError(() => new HttpErrorResponse({ status: 503 }))
          : reads === 2
            ? of(coachOwnTodayView())
            : of(coachTodayView()),
      );
      const days = TestBed.inject(CoachDayStore);
      expect(days.day()?.needsCount).toBe(7);

      await listen(fixture);
      expect(days.day()?.needsCount).toBe(1);
      await pass(fixture, 4000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      expect(days.status()).toBe('known');
      expect(days.day()?.needsCount).toBe(1);
      await pass(fixture, 15_000);
      expect(days.day()?.needsCount).toBe(7);
      // Every read was Today's own: the store reads nothing while Today is the page.
      expect(api.getCoachToday).toHaveBeenCalledTimes(4);
    });

    it('stops reading while the tab is hidden, and reads at once when it is back', async () => {
      const { fixture, host, api } = await render();
      await listen(fixture);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);

      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(host.querySelector('.live-dot')).toBeNull();
      await pass(fixture, 30_000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await pass(fixture, 0);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      expect(host.querySelector('.live-dot')).not.toBeNull();
    });

    it('reads at once when a message lands, and slows to a minute after fifteen quiet minutes', async () => {
      const { fixture, api, bumps } = await render();
      await listen(fixture);

      await pass(fixture, 1000);
      bumps.set(1);
      fixture.detectChanges();
      await pass(fixture, 0);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);

      // Nothing touched for fifteen minutes: the beat becomes one a minute (two reads in the next
      // two minutes, against thirty at the 4 s beat).
      await pass(fixture, IDLE_AFTER_MS + 8000);
      const idle = api.getCoachToday.mock.calls.length;
      await pass(fixture, 120_000);
      expect(api.getCoachToday.mock.calls.length - idle).toBeGreaterThanOrEqual(1);
      expect(api.getCoachToday.mock.calls.length - idle).toBeLessThanOrEqual(3);

      // A key press brings the 4 s beat back from the next read on.
      document.dispatchEvent(new Event('keydown'));
      await pass(fixture, 60_000);
      const awake = api.getCoachToday.mock.calls.length;
      await pass(fixture, 20_000);
      expect(api.getCoachToday.mock.calls.length - awake).toBeGreaterThanOrEqual(4);
    });

    it('keeps a resolved Needs-you row in place, leaving, until its slide out has ended', async () => {
      // A browser that moves: Element.animate hands back a clock the test settles by hand.
      const settles: (() => void)[] = [];
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: vi.fn(() => {
          let settle: () => void = () => undefined;
          const finished = new Promise<void>((resolve) => {
            settle = resolve;
          });
          settles.push(settle);
          return { finished, cancel: vi.fn() };
        }),
      });
      try {
        let reads = 0;
        const base = coachTodayView();
        const { fixture, host } = await render(
          () => of(++reads >= 3 ? coachTodayView({ attention: base.attention.slice(1) }) : base),
          'Owner',
          undefined,
          { motionAllowed: true },
        );
        await listen(fixture);
        expect(host.querySelectorAll('li.need')).toHaveLength(7);

        // The third read has no check-in from Maya any more: her row stays, leaving, first.
        await pass(fixture, 4000);
        const rows = host.querySelectorAll<HTMLElement>('li.need');
        expect(rows).toHaveLength(7);
        expect(rows[0].classList).toContain('leaving');
        expect(rows[0].dataset['kind']).toBe('CheckInToReview');
        expect(host.querySelector('#needs-heading .badge')?.textContent?.trim()).toBe('6');
        expect(settles).toHaveLength(1);

        // The slide ends, the collapse runs, and only then does the list close over it.
        settles[0]();
        await pass(fixture, 0);
        expect(settles).toHaveLength(2);
        expect(host.querySelectorAll('li.need')).toHaveLength(7);
        settles[1]();
        await pass(fixture, 0);
        expect(host.querySelectorAll('li.need')).toHaveLength(6);
        expect(host.querySelector('li.need.leaving')).toBeNull();
        expect(host.querySelector<HTMLElement>('li.need')?.dataset['kind']).toBe('UnreadMessages');
      } finally {
        delete (Element.prototype as { animate?: unknown }).animate;
      }
    });

    it('hands the filled action to the next row while a resolved one slides out (N9d2)', async () => {
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: vi.fn(() => ({ finished: new Promise<void>(() => undefined), cancel: vi.fn() })),
      });
      try {
        let reads = 0;
        const mine = coachTodayView().attention.slice(1);
        const { fixture, host } = await render(
          () => of(coachTodayView({ attention: ++reads >= 3 ? mine.slice(1) : mine })),
          'Owner',
          undefined,
          { motionAllowed: true },
        );
        await listen(fixture);
        expect(variants(host)[0]).toBe('filled');

        // Sara's messages were read: her row leaves, outlined, and Elie's renewal takes the fill.
        await pass(fixture, 4000);
        const rows = host.querySelectorAll<HTMLElement>('li.need');
        expect(rows[0].classList).toContain('leaving');
        expect(rows[0].dataset['kind']).toBe('UnreadMessages');
        expect(variants(host).slice(0, 3)).toEqual(['outlined', 'filled', 'outlined']);
      } finally {
        delete (Element.prototype as { animate?: unknown }).animate;
      }
    });

    it('closes the list over a resolved row at once where motion is not allowed', async () => {
      let reads = 0;
      const base = coachTodayView();
      const { fixture, host } = await render(() =>
        of(++reads >= 3 ? coachTodayView({ attention: base.attention.slice(1) }) : base),
      );
      await listen(fixture);
      await pass(fixture, 4000);
      expect(host.querySelectorAll('li.need')).toHaveLength(6);
      expect(host.querySelector('li.need.leaving')).toBeNull();
    });

    it('stops hearing the phone when it is destroyed', async () => {
      const { fixture, api } = await render();
      await listen(fixture);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
      fixture.destroy();

      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
    });
  });

  /**
   * Coach Today builds itself (motion plan W12): on the first successful read per app load the
   * panels rise in reading order, once; a re-read, a second view and a workspace switch replay
   * nothing. The flag lasts the module, so each case starts it over.
   */
  describe('builds itself (W12)', () => {
    beforeEach(() => resetBuildMoment());

    /** What each rise was asked to move, as the tag and its classes in order. */
    function risen(motion: FakeMotion): string[][] {
      const calls = motion.rise.mock.calls as unknown as [NodeListOf<Element>, unknown][];
      return calls.map(([parts]) =>
        Array.from(
          parts,
          (element) =>
            element.tagName.toLowerCase() + '.' + [...element.classList].sort().join('.'),
        ),
      );
    }

    it('rises the panels in reading order once the first read has drawn them, and never again in the same app load', async () => {
      const { fixture, api, bumps, motion } = await render(undefined, 'Owner', undefined, {
        motionAllowed: true,
      });
      expect(risen(motion)).toEqual([
        [
          'section.panel.queue',
          'section.month.panel',
          'section.panel.plan-list',
          'section.panel.plan-list',
          'section.feed.panel',
        ],
      ]);
      expect((motion.rise.mock.calls as unknown as [unknown, unknown][])[0][1]).toEqual({
        moment: 'W12',
        from: 18,
        duration: 320,
        stagger: 40,
        easing: EASE.outStrong,
      });

      // A message bumps a quiet re-read: the view is swapped in place and nothing rises.
      bumps.set(1);
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 10));
      await settle(fixture);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
      expect(motion.rise).toHaveBeenCalledTimes(1);

      // Clients and back: a second Today in the same app load is in place at once.
      fixture.destroy();
      const second = TestBed.createComponent(CoachToday);
      await settle(second);
      expect(api.getCoachToday).toHaveBeenCalledTimes(3);
      expect((second.nativeElement as HTMLElement).querySelectorAll('section.panel')).toHaveLength(
        5,
      );
      expect(motion.rise).toHaveBeenCalledTimes(1);
      second.destroy();
    });

    it('draws a switched workspace in place: the build is once per app load, not per workspace', async () => {
      const { fixture, api, tenant, motion } = await render(undefined, 'Owner', undefined, {
        motionAllowed: true,
      });
      expect(motion.rise).toHaveBeenCalledTimes(1);
      api.getCoachToday.mockImplementation(() => of(coachTodayView({ attention: [] })));

      tenant.set('tenant-2');
      await settle(fixture);
      expect(api.getCoachToday).toHaveBeenCalledTimes(2);
      expect(motion.rise).toHaveBeenCalledTimes(1);
    });

    it('builds on Try again when the first read failed, and on a phone rises the feed’s fold in its place', async () => {
      stubWidth(true);
      let reads = 0;
      const { fixture, host, motion } = await render(
        () =>
          ++reads === 1
            ? throwError(() => new HttpErrorResponse({ status: 503 }))
            : of(coachTodayView()),
        'Owner',
        undefined,
        { motionAllowed: true },
      );
      expect(motion.rise).not.toHaveBeenCalled();

      press(host, 'Try again');
      await settle(fixture);
      expect(risen(motion)).toEqual([
        [
          'section.panel.queue',
          'app-disclosure.feed-fold.panel',
          'section.month.panel',
          'section.panel.plan-list',
          'section.panel.plan-list',
        ],
      ]);
    });

    it('rises the clients waiting for a coach first, the six parts of a wide screen and a phone (N9d2)', async () => {
      const wide = await render(() => of(coachTodayWaitingView()), 'Owner', undefined, {
        motionAllowed: true,
      });
      expect(risen(wide.motion)).toEqual([
        [
          'section.panel.waiting',
          'section.panel.queue',
          'section.month.panel',
          'section.panel.plan-list',
          'section.panel.plan-list',
          'section.feed.panel',
        ],
      ]);
      TestBed.resetTestingModule();
      resetBuildMoment();

      stubWidth(true);
      const phone = await render(() => of(coachTodayWaitingView()), 'Owner', undefined, {
        motionAllowed: true,
      });
      expect(risen(phone.motion)).toEqual([
        [
          'section.panel.waiting',
          'section.panel.queue',
          'app-disclosure.feed-fold.panel',
          'section.month.panel',
          'section.panel.plan-list',
          'section.panel.plan-list',
        ],
      ]);
    });
  });
});
