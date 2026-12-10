import { signal } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import { HttpErrorResponse } from '@angular/common/http';
import type {
  HousePlanAskView,
  HousePlanOfferView,
  HousePlansView,
  OwnFreePlanView,
  OwnPlansView,
  OwnPlanView,
  OwnSessionsView,
  RenewalStatusView,
} from '../../core/api/generated';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { NotificationStore } from '../../core/notifications/notification.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { button, click, fill, formSummary, press, settle } from '../../../testing/dom';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { ClientPlanPage } from './client-plan';
import { HouseMembership } from './house-membership';
import { HousePlansApi } from './house-plans-api';
import { toHouseAsk, toHousePlans, type HouseAsk } from './house-plans.models';

const TODAY = '2026-10-15';

function plan(overrides: Partial<OwnPlanView> = {}): OwnPlanView {
  return {
    id: 'plan-1',
    name: 'Online Coaching',
    optionLabel: '12 weeks',
    description: 'Your own program.\nAsk me anything.',
    startDate: '2026-10-05',
    lastDay: '2026-12-27',
    cancelledOn: null,
    status: 'Active',
    features: ['Training', 'Nutrition'],
    ...overrides,
  };
}

const view = (...plans: OwnPlanView[]): OwnPlansView => ({
  today: TODAY,
  plans,
  coachName: 'Karim Haddad',
});

const sessions = (fields: Partial<OwnSessionsView> = {}): OwnSessionsView => ({
  count: 10,
  left: 8,
  used: 2,
  lapsed: 0,
  lapsedOn: null,
  sessions: [
    { day: '2026-10-13', outcome: 'Charged', reason: 'No-show: you didn’t come' },
    { day: '2026-10-09', outcome: 'Held', reason: null },
  ],
  ...fields,
});

const pack = (fields: Partial<OwnPlanView> = {}) =>
  plan({
    id: 'pack-1',
    name: 'Personal training',
    optionLabel: '10 sessions',
    description: null,
    lastDay: '2027-01-09',
    features: ['Sessions'],
    sessions: sessions(),
    ...fields,
  });

const renewal = (fields: Partial<RenewalStatusView> = {}): RenewalStatusView => ({
  planEnded: true,
  endedOn: '2026-10-14',
  endsOn: null,
  planId: 'plan-1',
  coachName: 'Karim Haddad',
  lastRequest: null,
  canAsk: true,
  ...fields,
});

const ending = (fields: Partial<RenewalStatusView> = {}) =>
  renewal({ planEnded: false, endedOn: null, endsOn: '2026-10-17', ...fields });

const sentRequest = {
  id: 'request-1',
  requestedOn: '2026-10-15',
  askAgainFrom: '2026-10-22',
};

/**
 * Who reads the page, as the reader's own profile says: kept already (arriving from Me or Today), read as the
 * page opens, or unreadable (then Free names the page). Unreadable unless a test says.
 */
interface Reader {
  readonly kept?: ClientSelfProfile;
  readonly read?: ClientSelfProfile | null;
  /** TB Gym's coach card as the store reads it (CX19c): none unless a test says. */
  readonly houseCoach?: HouseCoach | null;
}

async function render(
  answer: () => ReturnType<ApiClient['getOwnPlans']>,
  more: Partial<Record<'requestRenewal' | 'getOwnRenewalStatus', ReturnType<typeof vi.fn>>> = {},
  house: Partial<Record<'plans' | 'ask' | 'moneySent', ReturnType<typeof vi.fn>>> = {},
  reader: Reader = {},
) {
  const api = {
    getOwnPlans: vi.fn(answer),
    requestRenewal: vi.fn(() => of(renewal({ canAsk: false, lastRequest: sentRequest }))),
    getOwnRenewalStatus: vi.fn(() => of(renewal())),
    ...more,
  };
  // Only a trainee of the house reads what it sells; a coach's client never calls these.
  const housePlans = {
    plans: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
    ask: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
    moneySent: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
    ...house,
  };
  const csrf = { refresh: vi.fn().mockResolvedValue(undefined) };
  const toast = { show: vi.fn() };
  const selectedTenantId = signal<string | null>('tenant-atlas');
  const unread = signal(0);
  const self = {
    profile: signal<ClientSelfProfile | null>(reader.kept ?? null),
    status: signal(reader.kept ? 'loaded' : 'idle'),
    read: vi.fn(() => Promise.resolve(reader.kept ?? reader.read ?? null)),
  };
  const coachCard = signal<HouseCoach | null>(null);
  const houseCoach = {
    card: coachCard.asReadonly(),
    read: vi.fn(() => {
      coachCard.set(reader.houseCoach ?? null);
      return Promise.resolve(reader.houseCoach ?? null);
    }),
  };
  await TestBed.configureTestingModule({
    imports: [ClientPlanPage],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: HousePlansApi, useValue: housePlans },
      { provide: CsrfService, useValue: csrf },
      { provide: UiToast, useValue: toast },
      { provide: TenantStore, useValue: { selectedTenantId } },
      { provide: ClientSelfStore, useValue: self },
      { provide: NotificationStore, useValue: { unread } },
      { provide: HouseCoachStore, useValue: houseCoach },
    ],
    // A trainee's part is deferred (CX02b): drawn as in the app, once its chunk has loaded.
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
  }).compileComponents();
  const fixture = TestBed.createComponent(ClientPlanPage);
  await settle(fixture);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api,
    housePlans,
    csrf,
    toast,
    selectedTenantId,
    unread,
    self,
    houseCoach,
  };
}

const text = (host: Element) => host.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('ClientPlanPage', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads the plan: its name, its price’s name, the dates and where it stands', async () => {
    const { host } = await render(() => of(view(plan())));

    const card = host.querySelector('section.plan')!;
    expect(card.getAttribute('aria-labelledby')).toBe(
      `${card.querySelector('h2')!.id} ${card.querySelector('.plan-when')!.id}`,
    );
    expect(text(card.querySelector('h2')!)).toBe('Online Coaching');
    expect(text(card.querySelector('.plan-when')!)).toBe('12 weeks · Mon 5 Oct – Sun 27 Dec');
    expect(text(card.querySelector('app-status-pill')!)).toBe('Active · 73 days left');
  });

  it('lists what’s included and the coach’s description in the lines they wrote', async () => {
    const { host } = await render(() => of(view(plan())));

    expect([...host.querySelectorAll('h3')].map(text)).toEqual([
      'What’s included',
      'About this plan',
    ]);
    expect([...host.querySelectorAll('.includes li')].map(text)).toEqual(['Training', 'Nutrition']);
    expect(host.querySelector('.description')!.textContent).toBe(
      'Your own program.\nAsk me anything.',
    );
    expect(host.querySelector('.description')!.getAttribute('dir')).toBe('auto');
  });

  it('leaves the description’s part out when the coach wrote none', async () => {
    const { host } = await render(() => of(view(plan({ description: null }))));

    expect([...host.querySelectorAll('h3')].map(text)).toEqual(['What’s included']);
    expect(host.querySelector('.description')).toBeNull();
  });

  it('shows each plan the server sends, in its order', async () => {
    const { host } = await render(() =>
      of(
        view(
          plan(),
          plan({
            id: 'plan-2',
            name: 'Next block',
            status: 'PendingPayment',
            startDate: '2026-12-28',
          }),
        ),
      ),
    );

    expect([...host.querySelectorAll('section.plan h2')].map(text)).toEqual([
      'Online Coaching',
      'Next block',
    ]);
    expect(text(host.querySelectorAll('.plan-note')[0])).toBe(
      'It starts once your coach has your payment.',
    );
  });

  describe('Ask to renew (critique B14)', () => {
    const over = () => plan({ status: 'Expired', lastDay: '2026-10-14' });
    const withRenewal = (status: RenewalStatusView, ...plans: OwnPlanView[]) => ({
      ...view(...plans),
      renewal: status,
    });
    const ask = (host: Element) =>
      [...host.querySelectorAll<HTMLButtonElement>('app-renewal-ask button')].filter((button) =>
        button.textContent?.includes('Ask to renew'),
      );

    it('stands in for Go to Today on a plan that ran out, the same request as Today’s', async () => {
      const { fixture, host, api } = await render(() => of(withRenewal(renewal(), over())));

      expect(host.querySelector('a.plan-action')).toBeNull();
      expect(text(host.querySelector('.plan-note')!)).toBe(
        'If you’d like to keep going, ask your coach to renew it.',
      );
      expect(ask(host)).toHaveLength(1);
      expect(ask(host)[0].classList).toContain('tb-button--accent');

      ask(host)[0].click();
      await settle(fixture);

      expect(api.requestRenewal).toHaveBeenCalledTimes(1);
      expect(text(host.querySelector('app-renewal-ask [role="status"]')!)).toBe(
        'Renewal request sent on Thu 15 Oct. You can ask again from Thu 22 Oct.',
      );
      expect(ask(host)).toHaveLength(0);
      // The answer replaces the invitation, and Today is not offered in its place.
      expect(host.querySelector('.plan-note')).toBeNull();
      expect(host.querySelector('a.plan-action')).toBeNull();
    });

    it('says when the plan ends and with whom, in its last days', async () => {
      const { host } = await render(() =>
        of(withRenewal(ending(), plan({ lastDay: '2026-10-17' }))),
      );

      expect(text(host.querySelector('.plan-note')!)).toBe(
        'Your coaching plan with Karim ends on Sat 17 Oct.',
      );
      expect(host.querySelector('.plan-note bdi')?.getAttribute('dir')).toBe('auto');
      expect(ask(host)).toHaveLength(1);
    });

    it('leaves the coach out when they have no name', async () => {
      const { host } = await render(() =>
        of(withRenewal(ending({ coachName: null }), plan({ lastDay: '2026-10-17' }))),
      );

      expect(text(host.querySelector('.plan-note')!)).toBe(
        'Your coaching plan ends on Sat 17 Oct.',
      );
    });

    it('asks nothing more of a pack, whose own line says when it ends', async () => {
      const { host } = await render(() =>
        of(withRenewal(ending({ planId: 'pack-1' }), pack({ lastDay: '2026-10-17' }))),
      );

      expect(text(host.querySelector('.plan-sessions')!)).toBe(
        '8 of 10 sessions with Karim left, until 17 October',
      );
      expect(host.querySelector('.plan-note')).toBeNull();
      expect(ask(host)).toHaveLength(1);
    });

    it('sits on the plan it is about, and no other', async () => {
      const { host } = await render(() =>
        of(withRenewal(renewal(), over(), pack({ status: 'Active' }))),
      );

      const [first, second] = [...host.querySelectorAll('section.plan')];
      expect(first.querySelector('app-renewal-ask')).not.toBeNull();
      expect(second.querySelector('app-renewal-ask')).toBeNull();
    });

    it('sends nobody to Today from another ended plan while the ask is on the page', async () => {
      const { host } = await render(() =>
        of(withRenewal(renewal(), over(), pack({ status: 'Expired' }))),
      );

      expect(host.querySelector('a.plan-action')).toBeNull();
      expect(ask(host)).toHaveLength(1);
    });

    it('shows the answer in place of the button while a request stands', async () => {
      const { host } = await render(() =>
        of(withRenewal(renewal({ canAsk: false, lastRequest: sentRequest }), over())),
      );

      expect(ask(host)).toHaveLength(0);
      expect(text(host.querySelector('app-renewal-ask [role="status"]')!)).toContain(
        'You can ask again from Thu 22 Oct.',
      );
    });

    it('shows the plan as it is when the server refuses the ask', async () => {
      const { fixture, host, api } = await render(
        () => of(withRenewal(ending(), plan({ lastDay: '2026-10-17' }))),
        {
          requestRenewal: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409 }))),
          getOwnRenewalStatus: vi.fn(() =>
            of(renewal({ planEnded: false, endedOn: null, planId: null, canAsk: false })),
          ),
        },
      );

      ask(host)[0].click();
      await settle(fixture);

      expect(api.getOwnRenewalStatus).toHaveBeenCalledTimes(1);
      expect(host.querySelector('app-renewal-ask')).toBeNull();
      expect(host.querySelector('.plan-note')).toBeNull();
    });

    it('says the request failed, in words that read on the brand colour', async () => {
      const { fixture, host } = await render(() => of(withRenewal(renewal(), over())), {
        requestRenewal: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
      });

      ask(host)[0].click();
      await settle(fixture);

      expect(text(host.querySelector('app-renewal-ask [role="alert"]')!)).toBe(
        'Couldn’t send your request. Try again.',
      );
      expect(host.querySelector('app-renewal-ask')?.classList).toContain('on-brand');
      expect(ask(host)).toHaveLength(1);
    });

    it('offers nothing on a plan the server says cannot ask', async () => {
      const { host } = await render(() =>
        of({ ...view(plan()), renewal: renewal({ planId: null, canAsk: false }) }),
      );

      expect(host.querySelector('app-renewal-ask')).toBeNull();
    });
  });

  it('sends a plan that ran out on to Today where it cannot be asked about here', async () => {
    const { host } = await render(() => of(view(plan({ status: 'Expired' }))));

    expect(text(host.querySelector('.plan-note')!)).toBe(
      'If you’d like to keep going, ask your coach to renew it.',
    );
    expect(host.querySelector<HTMLAnchorElement>('a.plan-action')!.getAttribute('href')).toBe('/');
    TestBed.resetTestingModule();

    const running = await render(() => of(view(plan())));
    expect(running.host.querySelector('a.plan-action')).toBeNull();
  });

  it('says what is left on a pack, on the card, with whom and until when', async () => {
    const { host } = await render(() => of(view(pack())));

    expect(text(host.querySelector('.plan-sessions')!)).toBe(
      '8 of 10 sessions with Karim left, until 9 January',
    );
    expect(host.querySelector('.plan-head .plan-sessions')).not.toBeNull();
  });

  it('lists what happened to each session, newest first, with a charge’s reason', async () => {
    const { host } = await render(() => of(view(pack())));

    const rows = Array.from(host.querySelectorAll('.sessions li'));
    expect(rows.map(text)).toEqual([
      'Tue 13 Oct Charged No-show: you didn’t come',
      'Fri 9 Oct Held',
    ]);
    expect(rows[0].querySelector('.session-reason')?.getAttribute('dir')).toBe('auto');
    expect(host.querySelector('.sessions-toggle')).toBeNull();
    expect(text(host)).toContain('Sessions so far');
  });

  it('shows a pack’s newest five, and the rest on request', async () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      day: `2026-10-${String(14 - index).padStart(2, '0')}`,
      outcome: 'Held' as const,
      reason: null,
    }));
    const { fixture, host } = await render(() =>
      of(view(pack({ sessions: sessions({ left: 3, used: 7, sessions: many }) }))),
    );

    const list = host.querySelector('.sessions')!;
    expect(list.querySelectorAll('li')).toHaveLength(5);
    const toggle = host.querySelector<HTMLButtonElement>('.sessions-toggle')!;
    expect(text(toggle)).toBe('Show all 7');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(list.id);

    toggle.click();
    await settle(fixture);

    expect(list.querySelectorAll('li')).toHaveLength(7);
    expect(text(toggle)).toBe('Show less');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('leaves the list out until a session has counted', async () => {
    const { host } = await render(() =>
      of(view(pack({ sessions: sessions({ left: 10, used: 0, sessions: [] }) }))),
    );

    expect(text(host.querySelector('.plan-sessions')!)).toBe(
      '10 of 10 sessions with Karim left, until 9 January',
    );
    expect(host.querySelector('.sessions')).toBeNull();
    expect(text(host)).not.toContain('Sessions so far');
  });

  it('says nothing of sessions on a coaching plan or a pack waiting for payment', async () => {
    const { host } = await render(() =>
      of(
        view(
          plan({ sessions: null }),
          pack({
            status: 'PendingPayment',
            sessions: sessions({ left: 0, used: 0, sessions: [] }),
          }),
        ),
      ),
    );

    expect(host.querySelector('.plan-sessions')).toBeNull();
    expect(host.querySelector('.sessions')).toBeNull();
    expect(text(host)).toContain('It starts once your coach has your payment.');
  });

  it('says what became of a pack that is over, and keeps what happened', async () => {
    const { host } = await render(() =>
      of(
        view(
          pack({
            status: 'Expired',
            lastDay: '2026-10-14',
            sessions: sessions({ left: 8, lapsed: 8, lapsedOn: '2026-10-14' }),
          }),
        ),
      ),
    );

    expect(text(host.querySelector('.plan-sessions')!)).toBe(
      '2 of 10 sessions with Karim used, and 8 lapsed on 14 October',
    );
    expect(host.querySelectorAll('.sessions li')).toHaveLength(2);
    expect(host.querySelector('a[href="/"]')).not.toBeNull();
  });

  it('says so when there is no plan yet', async () => {
    const { host } = await render(() => of(view()));

    expect(text(host.querySelector('app-empty-state h2')!)).toBe('No plan yet');
    expect(text(host.querySelector('app-empty-state p')!)).toBe(
      'Your coach will put your plan here.',
    );
  });

  it('shows a skeleton while it reads, then the plan', async () => {
    const reply = new Subject<OwnPlansView>();
    const { fixture, host } = await render(() => reply);

    expect(host.querySelector('[aria-busy="true"] app-skeleton')).not.toBeNull();
    expect(host.querySelector('section.plan')).toBeNull();

    reply.next(view(plan()));
    reply.complete();
    await settle(fixture);
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();
    expect(host.querySelector('section.plan')).not.toBeNull();
  });

  it('says it could not be read and reads it again on Try again', async () => {
    let refused = true;
    const { fixture, host, api } = await render(() =>
      refused ? throwError(() => new Error('down')) : of(view(plan())),
    );

    expect(text(host.querySelector('[role="alert"]')!)).toBe('Your plan couldn’t be loaded.');
    refused = false;
    click(host, '.load-failed button');
    await settle(fixture);

    expect(api.getOwnPlans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('section.plan')).not.toBeNull();
  });

  it('reads the new coach’s plan after a switch and drops the late answer of the old', async () => {
    const atlas = new Subject<OwnPlansView>();
    const barbell = new Subject<OwnPlansView>();
    const replies = [atlas, barbell];
    const { fixture, host, selectedTenantId } = await render(() => replies.shift()!);

    selectedTenantId.set('tenant-barbell');
    await settle(fixture);
    atlas.next(view(plan({ name: 'From the old coach' })));
    atlas.complete();
    await settle(fixture);
    expect(text(host)).not.toContain('From the old coach');

    barbell.next(view(plan({ name: 'From the new coach' })));
    barbell.complete();
    await settle(fixture);
    expect(text(host.querySelector('section.plan h2')!)).toBe('From the new coach');
  });

  it('points back to Me', async () => {
    const { host } = await render(() => of(view()));

    expect(host.querySelector('a.back')!.getAttribute('href')).toBe('/me');
  });

  it('never reads the plans TB Gym sells for a coach’s client', async () => {
    const { host, housePlans } = await render(() => of(view(plan())));

    expect(housePlans.plans).not.toHaveBeenCalled();
    expect(text(host.querySelector('.lede')!)).toBe('What’s in your plan and the dates it runs.');
    expect(host.querySelector('[data-free], [data-open-ask], [data-plans-to-add]')).toBeNull();
  });
});

// ---------- a self-directed trainee of TB Gym's own space (notes plan N9c2) ----------

const FREE: OwnFreePlanView = {
  name: 'Free',
  since: '2026-10-01',
  status: 'Active',
  features: ['Training'],
};

const traineeView = (...plans: OwnPlanView[]): OwnPlansView => ({
  today: TODAY,
  plans,
  coachName: null,
  renewal: null,
  tier: 'Free',
  free: FREE,
});

function offerView(overrides: Partial<HousePlanOfferView> = {}): HousePlanOfferView {
  return {
    offerId: 'offer-4w',
    productId: 'pro-plus',
    tier: 'ProPlus',
    name: 'Pro+',
    description: 'A program written for you by TB Gym, changed each block.',
    optionLabel: '4 weeks',
    priceAmount: '47.5',
    priceCurrency: 'USD',
    durationCount: 4,
    durationUnit: 'Week',
    features: ['Training', 'CheckIns'],
    ...overrides,
  };
}

const EIGHT_WEEKS = offerView({
  offerId: 'offer-8w',
  optionLabel: 'Two blocks',
  priceAmount: 89.75,
  durationCount: 8,
});

function askView(overrides: Partial<HousePlanAskView> = {}): HousePlanAskView {
  return {
    id: 'ask-1',
    offerId: 'offer-8w',
    tier: 'ProPlus',
    planName: 'Pro+',
    optionLabel: 'Two blocks',
    priceAmount: 89.75,
    priceCurrency: 'USD',
    durationCount: 8,
    durationUnit: 'Week',
    askedOn: TODAY,
    state: 'Asked',
    moneySent: null,
    outcome: null,
    ...overrides,
  };
}

const houseRead = (overrides: Partial<HousePlansView> = {}) =>
  toHousePlans({
    today: TODAY,
    asksOpen: true,
    whishNumber: '+961 70 123456',
    plans: [offerView(), EIGHT_WEEKS],
    asks: [],
    ...overrides,
  });

const BOOKED = askView({
  id: 'ask-booked',
  offerId: 'offer-4w',
  optionLabel: '4 weeks',
  priceAmount: 47.5,
  durationCount: 4,
  askedOn: '2026-10-01',
  state: 'Booked',
  outcome: {
    kind: 'Booked',
    decidedOn: '2026-10-02',
    reason: null,
    enrollmentId: 'plan-1',
    planStartDate: '2026-10-02',
    planLastDay: '2026-10-29',
    decidedByName: null,
  },
});

const CLOSED = askView({
  id: 'ask-closed',
  askedOn: '2026-08-10',
  state: 'Closed',
  outcome: {
    kind: 'Closed',
    decidedOn: '2026-08-20',
    reason: 'No money came from that Whish account.',
    enrollmentId: null,
    planStartDate: null,
    planLastDay: null,
    decidedByName: null,
  },
});

/** The sheet, which the CDK draws outside the page. */
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');

async function renderTrainee(
  house: Partial<Record<'plans' | 'ask' | 'moneySent', ReturnType<typeof vi.fn>>> = {},
  ...plans: OwnPlanView[]
) {
  return renderTraineeWithCoach(null, house, ...plans);
}

/** A trainee's Membership while the house names `houseCoach` on its card (CX19c). */
async function renderTraineeWithCoach(
  houseCoach: HouseCoach | null,
  house: Partial<Record<'plans' | 'ask' | 'moneySent', ReturnType<typeof vi.fn>>> = {},
  ...plans: OwnPlanView[]
) {
  return render(
    () => of(traineeView(...plans)),
    {},
    { plans: vi.fn(() => of(houseRead())), ...house },
    { read: finishedProfile({ selfDirected: true, houseTier: 'Free' }), houseCoach },
  );
}

describe('ClientPlanPage for a self-directed trainee (notes plan N9c2)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('shows Free alone while asks are switched off and nothing is on sale, and never a coach’s words', async () => {
    const { host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asksOpen: false, whishNumber: null, plans: [] }))),
    });

    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    expect(text(host.querySelector('.lede')!)).toBe(
      'What you train on with TB Gym, and the dates each plan runs.',
    );
    // Free as one row (CX02b): its line and what it holds in a sentence, with no list and no pill.
    const free = host.querySelector('section.free[data-free]')!;
    expect(free.getAttribute('aria-labelledby')).toBe('free-line');
    expect(text(free.querySelector('h2#free-line')!)).toBe('Free · no end date · since Thu 1 Oct');
    expect(text(free.querySelector('.free-note')!)).toBe(
      'Your own workouts from TB Gym’s exercises. It keeps running beside any plan you add.',
    );
    expect(free.querySelector('.includes, app-status-pill')).toBeNull();
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
    expect(host.querySelector('[data-open-ask], [data-earlier-asks]')).toBeNull();
    expect(text(host)).not.toContain('Plans you can add');
    expect(text(host)).not.toContain('Your coach will put your plan here.');
    expect(text(host)).not.toContain('No plan yet');
  });

  it('lists the plans on sale while asks are closed, each option’s price with “Paying opens soon” and nothing to ask (CX16b)', async () => {
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asksOpen: false, whishNumber: null }))),
    });

    const section = host.querySelector('[data-plans-to-add]')!;
    expect(text(section.querySelector('h2')!)).toBe('Plans you can add');
    // Nothing can be paid yet, so no "Pay by Whish" under the heading (T24b1).
    expect(section.querySelector('.house-head .quiet')).toBeNull();
    expect(text(host)).not.toContain('Pay by Whish');
    const offers = [...section.querySelectorAll('article.offer')];
    expect(offers.map((offer) => text(offer.querySelector('h3')!))).toEqual(['Pro+']);
    const options = [...offers[0].querySelectorAll('li.option')];
    expect(options.map((option) => text(option.querySelector('.option-text')!))).toEqual([
      '4 weeks USD 47.50',
      'Two blocks 8 weeks USD 89.75',
    ]);
    // In place of each Ask for, the muted words: no button, no sheet, nothing sent.
    expect(options.map((option) => text(option.querySelector('[data-paying-soon]')!))).toEqual([
      'Paying opens soon',
      'Paying opens soon',
    ]);
    expect(options[0].querySelector('[data-paying-soon]')!.classList).toContain('quiet');
    expect(section.querySelector('button')).toBeNull();
    expect(text(host)).not.toContain('Ask for');
    // Pro's card still leads to TB Gym's programs; no Whish number shows anywhere.
    expect(offers[0].querySelector('a[data-see-programs]')).not.toBeNull();
    expect(host.querySelector('[data-copy-whish], [data-paid], [data-open-ask]')).toBeNull();
    expect(text(host)).not.toContain('+961');
    options[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(sheet()).toBeNull();
    expect(housePlans.ask).not.toHaveBeenCalled();
    expect(housePlans.moneySent).not.toHaveBeenCalled();
  });

  it('lists the plans on sale, grouped, with an Ask for on each option', async () => {
    const { host } = await renderTrainee();

    const section = host.querySelector('[data-plans-to-add]')!;
    expect(text(section.querySelector('h2')!)).toBe('Plans you can add');
    expect(text(section.querySelector('.house-head .quiet')!)).toBe(
      'Pay by Whish. A plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
    );
    const offers = [...section.querySelectorAll('article.offer')];
    expect(offers).toHaveLength(1);
    expect(text(offers[0].querySelector('h3')!)).toBe('Pro+');
    expect(text(offers[0].querySelector('.description')!)).toBe(
      'A program written for you by TB Gym, changed each block.',
    );
    // What it adds to Free in TB Gym's words, then what else every option includes (CX02b); no chips.
    expect(text(offers[0].querySelector('[data-adds]')!)).toBe(
      'Adds to Free: TB Gym’s programs, one at a time. Also includes Check-ins.',
    );
    expect(offers[0].querySelector('.includes')).toBeNull();
    expect([...offers[0].querySelectorAll('.option-text')].map(text)).toEqual([
      '4 weeks USD 47.50',
      'Two blocks 8 weeks USD 89.75',
    ]);
    // An option's length and price wrap together, never apart.
    expect([...offers[0].querySelectorAll('.option-cost')].map(text)).toEqual([
      'USD 47.50',
      '8 weeks USD 89.75',
    ]);
    // Pro's card leads to TB Gym's programs.
    expect(offers[0].querySelector('a[data-see-programs]')?.getAttribute('href')).toBe(
      '/training/house-programs',
    );
    const buttons = [...offers[0].querySelectorAll<HTMLButtonElement>('.option button')];
    expect(buttons.map(text)).toEqual(['Ask for 4 weeks', 'Ask for Two blocks']);
    // The name starts with the words on the button, so voice control finds it (WCAG 2.5.3).
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Ask for 4 weeks, Pro+',
      'Ask for Two blocks, Pro+',
    ]);
    // The order: Free, then what can be added.
    const order = [...host.querySelectorAll('[data-free], [data-plans-to-add]')];
    expect(order.map((node) => node.hasAttribute('data-free'))).toEqual([true, false]);
  });

  it('asks for an option after a confirmation, then shows the ask at the top with focus', async () => {
    const asked = toHouseAsk(askView());
    // The server's read lists the ask once it is made.
    const asks: HousePlanAskView[] = [];
    const { fixture, host, housePlans, csrf } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks }))),
      ask: vi.fn(() => {
        asks.push(askView());
        return of(asked);
      }),
    });

    press(host, 'Ask for Two blocks');
    await settle(fixture);
    const opened = sheet()!;
    expect(text(opened.querySelector('.tb-modal__title')!)).toBe('Ask for Pro+');
    expect(text(opened.querySelector('[data-ask-choice]')!)).toBe(
      'Two blocks · 8 weeks · USD 89.75',
    );
    expect(text(opened)).toContain(
      'You pay TB Gym by Whish, then tell us here. The plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
    );
    expect(text(opened)).toContain(
      'You can ask for something else once TB Gym books or closes this ask.',
    );
    // Words alone in the sheet's body, its buttons in the footer: one focusable region a keyboard scrolls.
    const words = opened.querySelector<HTMLElement>('[data-ask-words]')!;
    expect(words.getAttribute('tabindex')).toBe('0');
    expect(words.getAttribute('role')).toBe('region');
    expect(words.getAttribute('aria-label')).toBe('The plan you ask for');
    expect(words.querySelector('[data-ask-choice]')).not.toBeNull();
    expect(text(words)).toContain('Free keeps running underneath.');
    expect(words.querySelector('button, app-form-summary')).toBeNull();

    press(opened, 'Ask for it');
    await settle(fixture);

    expect(csrf.refresh).toHaveBeenCalled();
    expect(housePlans.ask).toHaveBeenCalledExactlyOnceWith('offer-8w');
    expect(sheet()).toBeNull();
    const card = host.querySelector('section.plan[data-open-ask]')!;
    expect(host.querySelector('section.plan')).toBe(card);
    expect(text(card.querySelector('h2')!)).toBe('Your ask');
    expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for your payment');
    expect(text(card.querySelector('#ask-line')!)).toBe('Pro+, Two blocks · USD 89.75 for 8 weeks');
    const news = card.querySelector<HTMLElement>('.ask-news')!;
    expect(news.getAttribute('role')).toBe('status');
    expect(text(news)).toBe('Asked. Send the money by Whish, then tell TB Gym here.');
    expect(document.activeElement).toBe(news);
    expect(text(card.querySelector('.whish .plan-note')!)).toBe(
      'Send USD 89.75 by Whish to +961 70 123456, then tell TB Gym you sent it.',
    );
    expect(text(card.querySelector('.whish [data-copy-whish]')!)).toBe('Copy the Whish number');
    expect(card.querySelector('.whish-number')!.getAttribute('dir')).toBe('ltr');
    expect(card.querySelector('.whish-number')!.getAttribute('translate')).toBe('no');
    expect(text(card)).toContain('Nothing changes until TB Gym books it. Free keeps running.');
    expect(card.querySelector('[data-paid]')!.classList).toContain('tb-button--accent');
    // One ask at a time: nothing more to ask for until TB Gym books or closes it.
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
  });

  it('asks nothing when the trainee says Not now', async () => {
    const { fixture, host, housePlans } = await renderTrainee();

    press(host, 'Ask for 4 weeks');
    await settle(fixture);
    press(sheet()!, 'Not now');
    await settle(fixture);

    expect(sheet()).toBeNull();
    expect(housePlans.ask).not.toHaveBeenCalled();
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-plans-to-add]')).not.toBeNull();
  });

  it('keeps the ask sheet open while the ask is on its way, so its answer lands in it', async () => {
    const answer = new Subject<HouseAsk>();
    const asks: HousePlanAskView[] = [];
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks }))),
      ask: vi.fn(() => answer),
    });

    press(host, 'Ask for Two blocks');
    await settle(fixture);
    press(sheet()!, 'Ask for it');
    await settle(fixture);
    expect(text(sheet()!)).toContain('Asking…');

    // A second tap, or the form sent again, asks nothing more.
    sheet()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    sheet()!
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
    expect(housePlans.ask).toHaveBeenCalledTimes(1);

    // Neither Not now, the sheet's Close nor Escape ends it while the answer is on its way.
    press(sheet()!, 'Not now');
    sheet()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    sheet()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);
    expect(sheet()).not.toBeNull();
    expect(text(sheet()!)).toContain('Asking…');

    asks.push(askView());
    answer.next(toHouseAsk(askView()));
    answer.complete();
    await settle(fixture);

    expect(sheet()).toBeNull();
    const card = host.querySelector('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for your payment');
    expect(document.activeElement).toBe(card.querySelector('.ask-news'));
  });

  it('says a refused ask in the server’s words, and reads the plans again once it closes', async () => {
    const message =
      'You already asked for Pro+, 4 weeks. TB Gym books it once your money is there, or closes the ask, before you can ask for anything else.';
    const reads = [houseRead(), houseRead({ asks: [askView({ offerId: 'offer-4w' })] })];
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(reads.shift()!)),
      ask: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({ status: 409, error: { code: 'house_plan_ask_open', message } }),
        ),
      ),
    });

    // Pressed from the keyboard: the sheet gives focus back to this button as it closes.
    const opener = button(host, 'Ask for Two blocks');
    opener.focus();
    opener.click();
    await settle(fixture);
    press(sheet()!, 'Ask for it');
    await settle(fixture);

    const summary = formSummary(sheet()!);
    expect(text(summary)).toBe(message);
    expect(document.activeElement).toBe(summary);
    expect(housePlans.plans).toHaveBeenCalledTimes(1);

    press(sheet()!, 'Not now');
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-open-ask]')).not.toBeNull();
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
    // The new read took the button away with its section; the ask's status line has nothing to say, so
    // it is hidden, and the h1 takes focus rather than the document's body.
    expect(opener.isConnected).toBe(false);
    expect(text(host.querySelector('[data-open-ask] .ask-news')!)).toBe('');
    expect(document.activeElement).toBe(host.querySelector('h1'));
  });

  it('says a failed ask in its own words and keeps the page as it was', async () => {
    const { fixture, housePlans } = await renderTrainee({
      ask: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
    });

    press(fixture.nativeElement, 'Ask for 4 weeks');
    await settle(fixture);
    press(sheet()!, 'Ask for it');
    await settle(fixture);

    expect(text(formSummary(sheet()!))).toBe('Your ask couldn’t be sent. Try again.');
    press(sheet()!, 'Not now');
    await settle(fixture);
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
  });

  it('says where to send the money and takes "I’ve paid" with the Whish details', async () => {
    const sent = toHouseAsk(
      askView({
        state: 'MoneySent',
        moneySent: { whishName: 'Rima Aboud', whishNumber: '+961 71 234567', sentOn: TODAY },
      }),
    );
    const { fixture, host, housePlans, csrf } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()] }))),
      moneySent: vi.fn(() => of(sent)),
    });

    press(host, 'I’ve paid');
    await settle(fixture);
    const opened = sheet()!;
    expect(text(opened.querySelector('.tb-modal__title')!)).toBe('I’ve paid');
    expect(text(opened)).toContain(
      'Tell TB Gym which Whish account the USD 89.75 came from, so they can find it.',
    );
    expect(text(opened)).toContain('6 to 20 digits, with a + in front if you like.');
    expect(text(opened)).toContain('You can say this once for this ask.');
    const number = opened.querySelector<HTMLInputElement>('input[name="whishNumber"]')!;
    expect(number.getAttribute('inputmode')).toBe('tel');
    expect(number.getAttribute('autocomplete')).toBe('tel');
    expect(number.getAttribute('dir')).toBe('ltr');
    expect(number.getAttribute('maxlength')).toBe('40');
    const name = opened.querySelector<HTMLInputElement>('input[name="whishName"]')!;
    expect(name.getAttribute('autocomplete')).toBe('name');
    expect(name.getAttribute('maxlength')).toBe('100');

    fill(opened, 'Name on your Whish account', '  Rima   Aboud ');
    fill(opened, 'Your Whish number', '  +961   71 234567 ');
    await settle(fixture);
    press(opened, 'Send');
    await settle(fixture);

    expect(csrf.refresh).toHaveBeenCalled();
    expect(housePlans.moneySent).toHaveBeenCalledExactlyOnceWith(
      'ask-1',
      'Rima Aboud',
      '+961 71 234567',
    );
    expect(sheet()).toBeNull();
    const card = host.querySelector('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Money sent');
    const news = card.querySelector<HTMLElement>('.ask-news')!;
    expect(text(news)).toBe('You said you sent it on Thu 15 Oct from Rima Aboud, +961 71 234567.');
    expect(document.activeElement).toBe(news);
    expect(text(card)).toContain(
      'TB Gym checks its Whish account by hand and books your plan once the money is there. You’ll get a notification when it does.',
    );
    expect(card.querySelector('[data-paid], [data-copy-whish]')).toBeNull();
  });

  it('keeps the "I’ve paid" sheet open while the word is on its way, so its answer lands in it', async () => {
    const answer = new Subject<HouseAsk>();
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()] }))),
      moneySent: vi.fn(() => answer),
    });

    press(host, 'I’ve paid');
    await settle(fixture);
    fill(sheet()!, 'Name on your Whish account', 'Rima Aboud');
    fill(sheet()!, 'Your Whish number', '+961 71 234567');
    await settle(fixture);
    press(sheet()!, 'Send');
    await settle(fixture);
    expect(text(sheet()!)).toContain('Sending…');

    sheet()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    sheet()!
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
    expect(housePlans.moneySent).toHaveBeenCalledTimes(1);

    press(sheet()!, 'Not now');
    sheet()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    sheet()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);
    expect(sheet()).not.toBeNull();
    expect(text(sheet()!)).toContain('Sending…');

    answer.next(
      toHouseAsk(
        askView({
          state: 'MoneySent',
          moneySent: { whishName: 'Rima Aboud', whishNumber: '+961 71 234567', sentOn: TODAY },
        }),
      ),
    );
    answer.complete();
    await settle(fixture);

    expect(sheet()).toBeNull();
    const card = host.querySelector('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Money sent');
    expect(document.activeElement).toBe(card.querySelector('.ask-news'));
  });

  it('checks the Whish details as the server does before sending them', async () => {
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()] }))),
    });

    press(host, 'I’ve paid');
    await settle(fixture);
    const opened = sheet()!;
    press(opened, 'Send');
    await settle(fixture);

    expect(housePlans.moneySent).not.toHaveBeenCalled();
    expect(text(formSummary(opened))).toBe('Check the fields marked above.');
    expect(text(opened)).toContain('Enter the name on the Whish account you sent the money from.');
    expect(text(opened)).toContain(
      'Enter the Whish number you sent the money from: 6 to 20 digits, with a + in front if you like.',
    );
    expect(document.activeElement).toBe(opened.querySelector('input[name="whishName"]'));

    fill(opened, 'Name on your Whish account', 'Rima Aboud');
    fill(opened, 'Your Whish number', '70-123-456');
    await settle(fixture);
    press(opened, 'Send');
    await settle(fixture);

    expect(housePlans.moneySent).not.toHaveBeenCalled();
    expect(text(opened)).not.toContain('Enter the name on the Whish account');
    expect(document.activeElement).toBe(opened.querySelector('input[name="whishNumber"]'));
  });

  it('puts the server’s refusal of a Whish detail under its field', async () => {
    const said =
      'Enter the Whish number you sent the money from: 6 to 20 digits, with a + in front if you like and spaces between groups.';
    const { fixture, host } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()] }))),
      moneySent: vi.fn(() =>
        throwError(
          () => new HttpErrorResponse({ status: 400, error: { errors: { whishNumber: [said] } } }),
        ),
      ),
    });

    press(host, 'I’ve paid');
    await settle(fixture);
    const opened = sheet()!;
    fill(opened, 'Name on your Whish account', 'Rima Aboud');
    fill(opened, 'Your Whish number', '96170123456');
    await settle(fixture);
    press(opened, 'Send');
    await settle(fixture);

    const number = opened.querySelector<HTMLInputElement>('input[name="whishNumber"]')!;
    expect(number.getAttribute('aria-invalid')).toBe('true');
    expect(text(opened.querySelector(`#${number.getAttribute('aria-describedby')}`)!)).toBe(said);
    expect(document.activeElement).toBe(number);
  });

  it('says "I’ve paid" was refused and reads the ask again once the sheet closes', async () => {
    const message =
      'You already said you sent this money, from other Whish details. TB Gym looks for it with the details you gave first.';
    const reads = [
      houseRead({ asks: [askView()] }),
      houseRead({
        asks: [
          askView({
            state: 'MoneySent',
            moneySent: { whishName: 'Rima A', whishNumber: '70123456', sentOn: TODAY },
          }),
        ],
      }),
    ];
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(reads.shift()!)),
      moneySent: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'house_plan_money_already_sent', message },
            }),
        ),
      ),
    });

    const opener = button(host, 'I’ve paid');
    opener.focus();
    opener.click();
    await settle(fixture);
    fill(sheet()!, 'Name on your Whish account', 'Rima Aboud');
    fill(sheet()!, 'Your Whish number', '+961 71 234567');
    await settle(fixture);
    press(sheet()!, 'Send');
    await settle(fixture);

    expect(text(formSummary(sheet()!))).toBe(message);
    press(sheet()!, 'Not now');
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    const news = host.querySelector<HTMLElement>('[data-open-ask] .ask-news')!;
    expect(text(news)).toBe('You said you sent it on Thu 15 Oct from Rima A, 70123456.');
    // "I've paid" went with the new read: the status line saying where the ask stands takes focus.
    expect(opener.isConnected).toBe(false);
    expect(document.activeElement).toBe(news);
  });

  it('asks only to be told when the house has no Whish number to show', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asksOpen: false, whishNumber: null, asks: [askView()] }))),
    });

    const card = host.querySelector('[data-open-ask]')!;
    expect(card.querySelector('.whish')).toBeNull();
    expect(text(card)).toContain('If you already sent the money, tell TB Gym here.');
    expect(card.querySelector('[data-paid]')).not.toBeNull();
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
  });

  it('copies the Whish number and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { fixture, host, toast } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()] }))),
    });

    press(host, 'Copy the Whish number');
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith('+961 70 123456');
    expect(toast.show).toHaveBeenCalledWith('Copied the Whish number.', { tone: 'success' });

    writeText.mockImplementationOnce(() => Promise.reject(new Error('denied')));
    press(host, 'Copy the Whish number');
    await settle(fixture);

    expect(toast.show).toHaveBeenLastCalledWith('Couldn’t copy. Select it and copy it yourself.', {
      tone: 'error',
    });
    vi.unstubAllGlobals();
  });

  it('lists the asks TB Gym booked or closed, newest first, with the reason it gave', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [BOOKED, CLOSED] }))),
    });

    const earlier = host.querySelector('[data-earlier-asks]')!;
    expect(text(earlier.querySelector('h2')!)).toBe('Earlier asks');
    const rows = [...earlier.querySelectorAll('li.earlier-ask')];
    expect(rows.map((row) => text(row.querySelector('.ask-name')!))).toEqual([
      'Pro+, 4 weeks',
      'Pro+, Two blocks',
    ]);
    expect(rows.map((row) => text(row.querySelector('app-status-pill')!))).toEqual([
      'Booked',
      'Closed',
    ]);
    expect(rows.map((row) => text(row.querySelector('.quiet')!))).toEqual([
      'USD 47.50 · asked Thu 1 Oct',
      'USD 89.75 · asked Mon 10 Aug',
    ]);
    expect(text(rows[0].querySelector('.ask-outcome')!)).toBe(
      'Booked Fri 2 Oct: runs Fri 2 Oct – Thu 29 Oct.',
    );
    expect(text(rows[1].querySelector('.ask-outcome')!)).toBe(
      'TB Gym closed this ask on Thu 20 Aug.',
    );
    expect(text(rows[1].querySelector('.ask-reason')!)).toBe(
      'No money came from that Whish account.',
    );
    expect(rows[1].querySelector('.ask-reason')!.getAttribute('dir')).toBe('auto');
    expect(rows[0].querySelector('.ask-reason')).toBeNull();
    // Asks still open again once each was booked or closed.
    expect(host.querySelector('[data-plans-to-add]')).not.toBeNull();
  });

  it('words a paid plan’s notes for a trainee, and Free still stands beside it', async () => {
    const { host } = await renderTrainee(
      {},
      plan({ id: 'pro', name: 'Pro+', status: 'Expired', lastDay: '2026-10-10' }),
      plan({ id: 'next', name: 'Pro+', status: 'PendingPayment', startDate: '2026-10-20' }),
    );

    expect(
      [...host.querySelectorAll('section.plan:not([data-free]) .plan-note')].map(text),
    ).toEqual([
      'You’re back on Free. Everything you logged stays yours.',
      'It starts once TB Gym has your payment.',
    ]);
    expect(host.querySelector('[data-free]')).not.toBeNull();
  });

  it('says Free’s access is paused when TB Gym paused it', async () => {
    const { host } = await render(
      () => of({ ...traineeView(), free: { ...FREE, status: 'Blocked' } }),
      {},
      { plans: vi.fn(() => of(houseRead({ asksOpen: false, whishNumber: null, plans: [] }))) },
    );

    const free = host.querySelector('[data-free]')!;
    expect(text(free.querySelector('h2')!)).toBe('Free · access paused');
    expect(text(free.querySelector('.free-note')!)).toBe('TB Gym has paused your access.');
  });

  it('says only the plans for sale failed to load, and reads them again on Try again', async () => {
    let refused = true;
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() =>
        refused ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(houseRead()),
      ),
    });

    const failed = host.querySelector('[data-house-failed]')!;
    expect(text(failed.querySelector('[role="alert"]')!)).toBe(
      'The plans TB Gym sells couldn’t be loaded.',
    );
    expect(host.querySelector('[data-free]')).not.toBeNull();
    expect(text(host)).not.toContain('Your plan couldn’t be loaded.');

    refused = false;
    const retry = button(failed as HTMLElement, 'Try again');
    retry.focus();
    retry.click();
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-house-failed]')).toBeNull();
    expect(host.querySelector('[data-plans-to-add]')).not.toBeNull();
    // Try again went with the failed read; focus stays on the page, at its h1.
    expect(retry.isConnected).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('h1'));
  });

  it('shows nothing of the house when the server says it is not theirs', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
    });

    expect(host.querySelector('[data-free]')).not.toBeNull();
    expect(
      host.querySelector('[data-house-failed], [data-plans-to-add], [data-open-ask]'),
    ).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });
});

// ---------- Max, TB Gym coaching the trainee, for a limited number of places (notes plan N9c5b) ----------

/** A month of Max, as the house sells it: TB Gym's four coaching features. */
const MAX_MONTH = offerView({
  offerId: 'max-month',
  productId: 'max',
  tier: 'Max',
  name: 'Max',
  description: 'TB Gym coaches you: your program, your food, a weekly check-in and messages.',
  optionLabel: 'A month',
  priceAmount: 120,
  durationCount: 4,
  features: ['Training', 'Nutrition', 'CheckIns', 'Messaging'],
  placeOpen: false,
});
const MAX_THREE = offerView({
  ...MAX_MONTH,
  offerId: 'max-three',
  optionLabel: 'Three months',
  priceAmount: 330,
  durationCount: 12,
});

/** An ask for a month of Max, waiting for its place unless a test says otherwise. */
const maxAskView = (overrides: Partial<HousePlanAskView> = {}) =>
  askView({
    offerId: 'max-month',
    tier: 'Max',
    planName: 'Max',
    optionLabel: 'A month',
    priceAmount: 120,
    durationCount: 4,
    placeOpen: false,
    ...overrides,
  });

const FULL_LINE =
  'Every place on Max is taken right now. You can still ask: your ask waits in line, and you send money only once a place opens for you.';
const NOT_OPEN =
  'A Max place isn’t open for you yet. Your ask is kept in line; don’t send money until a place opens.';
const MAX_CLOSED =
  'Max isn’t taking anyone right now. Your ask is kept; don’t send money until it opens again.';

describe('ClientPlanPage for a trainee asking for Max (notes plan N9c5b)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  const withMax = (overrides: Partial<HousePlansView> = {}) =>
    houseRead({ plans: [offerView(), EIGHT_WEEKS, MAX_MONTH, MAX_THREE], ...overrides });

  it('says under Max that every place is taken, tied to its Ask for buttons, which stay', async () => {
    const { host } = await renderTrainee({ plans: vi.fn(() => of(withMax())) });

    const offers = [...host.querySelectorAll<HTMLElement>('article.offer')];
    expect(offers.map((offer) => text(offer.querySelector('h3')!))).toEqual(['Pro+', 'Max']);
    const max = offers[1];
    const line = max.querySelector<HTMLElement>('[data-place-line]')!;
    expect(text(line)).toBe(FULL_LINE);
    expect(line.classList).toContain('quiet');
    // Under what it adds to Free, before its options.
    expect(line.previousElementSibling?.matches('p[data-adds]')).toBe(true);
    expect(text(line.previousElementSibling!)).toBe(
      'Adds to Free: coached by TB Gym, with your program, meals, check-ins and messages.',
    );
    expect(line.nextElementSibling?.matches('ul.options')).toBe(true);
    const asks = [...max.querySelectorAll<HTMLButtonElement>('.option button')];
    expect(asks.map(text)).toEqual(['Ask for A month', 'Ask for Three months']);
    expect(asks.map((ask) => ask.getAttribute('aria-describedby'))).toEqual([line.id, line.id]);
    expect(line.id).toBe('place-max');
    // The name still starts with the words on the button (WCAG 2.5.3).
    expect(asks.map((ask) => ask.getAttribute('aria-label'))).toEqual([
      'Ask for A month, Max',
      'Ask for Three months, Max',
    ]);
    // Pro+ says nothing of places.
    expect(offers[0].querySelector('[data-place-line]')).toBeNull();
    expect(offers[0].querySelector('button[aria-describedby]')).toBeNull();
  });

  it('while asks are closed, lists Max after Pro with “Paying opens soon”, and never says one can still ask', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asksOpen: false, whishNumber: null }))),
    });

    const offers = [...host.querySelectorAll<HTMLElement>('article.offer')];
    expect(offers.map((offer) => text(offer.querySelector('h3')!))).toEqual(['Pro+', 'Max']);
    expect([...offers[1].querySelectorAll('.option-text')].map((option) => text(option))).toEqual([
      'A month 4 weeks USD 120',
      'Three months 12 weeks USD 330',
    ]);
    expect([...offers[1].querySelectorAll('[data-paying-soon]')].map(text)).toEqual([
      'Paying opens soon',
      'Paying opens soon',
    ]);
    expect(host.querySelector('[data-place-line], .option button')).toBeNull();
    expect(text(host)).not.toContain('You can still ask');
  });

  it('names TB Gym’s coach under Max’s name alone, once the house names one (CX19c)', async () => {
    const rami: HouseCoach = {
      firstName: 'Rami',
      lineOne: 'Personal trainer since 2015',
      lineTwo: 'I write every block around the lifts you already know.',
    };
    const { host, houseCoach } = await renderTraineeWithCoach(rami, {
      plans: vi.fn(() => of(withMax())),
    });

    expect(houseCoach.read).toHaveBeenCalled();
    const offers = [...host.querySelectorAll<HTMLElement>('article.offer')];
    expect(offers.map((offer) => text(offer.querySelector('h3')!))).toEqual(['Pro+', 'Max']);
    const card = offers[1].querySelector<HTMLElement>('app-house-coach-card')!;
    expect(card.previousElementSibling?.tagName).toBe('H3');
    expect(text(card.querySelector('[data-coach-name]')!)).toBe('Rami, TB Gym’s coach');
    expect([...card.querySelectorAll('[data-coach-line]')].map((line) => text(line))).toEqual([
      'Personal trainer since 2015',
      'I write every block around the lifts you already know.',
    ]);
    expect(card.querySelector('img')).toBeNull();
    // One person, on Max's group alone.
    expect(host.querySelectorAll('app-house-coach-card')).toHaveLength(1);
    expect(offers[0].querySelector('app-house-coach-card')).toBeNull();
  });

  it('shows no coach card while the house names none, and reads none while Max is not on sale', async () => {
    const unnamed = await renderTraineeWithCoach(null, { plans: vi.fn(() => of(withMax())) });
    expect(unnamed.houseCoach.read).toHaveBeenCalled();
    expect(unnamed.host.querySelector('app-house-coach-card')).toBeNull();
    TestBed.resetTestingModule();

    const rami: HouseCoach = { firstName: 'Rami', lineOne: null, lineTwo: null };
    const noMax = await renderTraineeWithCoach(rami, {
      plans: vi.fn(() => of(houseRead({ plans: [offerView(), EIGHT_WEEKS] }))),
    });
    expect(noMax.host.querySelectorAll('article.offer')).toHaveLength(1);
    expect(noMax.houseCoach.read).not.toHaveBeenCalled();
    expect(noMax.host.querySelector('app-house-coach-card')).toBeNull();
    expect(text(noMax.host)).not.toContain('Rami');
  });

  it('says nothing of places while a Max place is open, or when the read does not say', async () => {
    for (const placeOpen of [true, null]) {
      const { host } = await renderTrainee({
        plans: vi.fn(() =>
          of(
            houseRead({
              plans: [
                { ...MAX_MONTH, placeOpen },
                { ...MAX_THREE, placeOpen },
              ],
            }),
          ),
        ),
      });

      expect(host.querySelector('[data-place-line]'), String(placeOpen)).toBeNull();
      expect(host.querySelector('.option button[aria-describedby]')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('asks for Max in line: the sheet says not to send money, and the card shows nothing to pay', async () => {
    const asked = toHouseAsk(maxAskView());
    const asks: HousePlanAskView[] = [];
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asks }))),
      ask: vi.fn(() => {
        asks.push(maxAskView());
        return of(asked);
      }),
    });

    press(host, 'Ask for A month');
    await settle(fixture);
    const opened = sheet()!;
    expect(text(opened.querySelector('.tb-modal__title')!)).toBe('Ask for Max');
    const words = opened.querySelector<HTMLElement>('[data-ask-words]')!;
    expect(text(words.querySelector('[data-ask-choice]')!)).toBe('A month · 4 weeks · USD 120');
    expect(text(words.querySelector('[data-ask-waits]')!)).toBe(
      'Every place on Max is taken right now, so your ask waits in line, in the order asked. Don’t send money yet: once a place opens for you, this page shows where to send it. Free keeps running underneath.',
    );
    expect(text(words)).not.toContain('You pay TB Gym by Whish');
    expect(text(words)).toContain(
      'You can ask for something else once TB Gym books or closes this ask.',
    );
    // Still one focusable region of words (axe scrollable-region-focusable at 200% text).
    expect(words.getAttribute('tabindex')).toBe('0');
    expect(words.getAttribute('role')).toBe('region');

    press(opened, 'Ask for it');
    await settle(fixture);

    expect(housePlans.ask).toHaveBeenCalledExactlyOnceWith('max-month');
    expect(sheet()).toBeNull();
    const card = host.querySelector<HTMLElement>('section.plan[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for a place');
    expect(text(card.querySelector('#ask-line')!)).toBe('Max, A month · USD 120 for 4 weeks');
    const news = card.querySelector<HTMLElement>('.ask-news')!;
    expect(text(news)).toBe(
      'Asked. You’re in line for a place on Max; don’t send money until this page says one is open.',
    );
    expect(document.activeElement).toBe(news);
    // Nothing says to send money: no Whish number, no Copy, no I've paid.
    expect(
      card.querySelector('.whish, [data-copy-whish], [data-paid], [data-place-open]'),
    ).toBeNull();
    expect(text(card)).not.toContain('If you already sent the money');
    expect(text(card)).not.toContain('+961 70 123456');
    expect(text(card)).toContain('Nothing changes until TB Gym books it. Free keeps running.');
    expect(card.querySelectorAll('button')).toHaveLength(0);
  });

  it('words a Pro+ option as before beside a full Max', async () => {
    const { fixture, host } = await renderTrainee({ plans: vi.fn(() => of(withMax())) });

    press(host, 'Ask for Two blocks');
    await settle(fixture);

    expect(sheet()!.querySelector('[data-ask-waits]')).toBeNull();
    expect(text(sheet()!)).toContain('You pay TB Gym by Whish, then tell us here.');
  });

  it('reads a waiting Max ask with the server’s sentence in its status line, and nothing to pay', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asks: [maxAskView()] }))),
    });

    const card = host.querySelector<HTMLElement>('[data-open-ask]')!;
    const pill = card.querySelector('app-status-pill')!;
    expect(text(pill)).toBe('Waiting for a place');
    expect(pill.classList).toContain('info');
    const news = card.querySelector<HTMLElement>('.ask-news')!;
    expect(news.getAttribute('role')).toBe('status');
    expect(text(news)).toBe(NOT_OPEN);
    expect(card.querySelector('.whish, [data-copy-whish], [data-paid]')).toBeNull();
    expect(text(card)).not.toContain('If you already sent the money');
    // One ask at a time, as for Pro+.
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
  });

  // "If you already sent the money" stands in for the Whish block only when the house shows no
  // Whish number, so a waiting Max ask must hide it there too. (A Pro+ ask still shows it: "asks
  // only to be told when the house has no Whish number to show" above.)
  it('asks nothing of the money for a waiting Max ask when the house has no Whish number', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asksOpen: false, whishNumber: null, asks: [maxAskView()] }))),
    });

    const card = host.querySelector<HTMLElement>('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for a place');
    expect(text(card.querySelector('.ask-news')!)).toBe(NOT_OPEN);
    expect(text(card)).not.toContain('If you already sent the money');
    expect(card.querySelector('.whish, [data-copy-whish], [data-paid]')).toBeNull();
    expect([...card.querySelectorAll('button')].map(text)).not.toContain('I’ve paid');
  });

  it('reads a Max ask whose place is open as Pro+’s, saying the place is open first', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asks: [maxAskView({ placeOpen: true })] }))),
    });

    const card = host.querySelector<HTMLElement>('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for your payment');
    const notes = [...card.querySelectorAll('.plan-note:not(.ask-news)')].map(text);
    expect(notes).toEqual([
      'A place on Max is open for you now.',
      'Send USD 120 by Whish to +961 70 123456, then tell TB Gym you sent it.',
      'Send USD 120 from your own Whish account.',
      'Nothing changes until TB Gym books it. Free keeps running.',
    ]);
    expect(text(card.querySelector('.ask-news')!)).toBe('');
    expect(card.querySelector('[data-copy-whish]')).not.toBeNull();
    expect(card.querySelector('[data-paid]')).not.toBeNull();
  });

  it('reads a Max ask said paid exactly as any ask said paid', async () => {
    const { host } = await renderTrainee({
      plans: vi.fn(() =>
        of(
          withMax({
            asks: [
              maxAskView({
                state: 'MoneySent',
                placeOpen: true,
                moneySent: {
                  whishName: 'Rima Aboud',
                  whishNumber: '+961 71 234567',
                  sentOn: TODAY,
                },
              }),
            ],
          }),
        ),
      ),
    });

    const card = host.querySelector<HTMLElement>('[data-open-ask]')!;
    expect(text(card.querySelector('app-status-pill')!)).toBe('Money sent');
    expect(text(card.querySelector('.ask-news')!)).toBe(
      'You said you sent it on Thu 15 Oct from Rima Aboud, +961 71 234567.',
    );
    expect(text(card)).toContain(
      'TB Gym checks its Whish account by hand and books your plan once the money is there. You’ll get a notification when it does.',
    );
    expect(card.querySelector('[data-place-open], [data-paid], [data-copy-whish]')).toBeNull();
  });

  for (const [code, message] of [
    ['house_max_place_not_open', NOT_OPEN],
    ['house_max_closed', MAX_CLOSED],
  ] as const) {
    it(`says "I’ve paid" refused with ${code} in the server’s words, then reads the ask again`, async () => {
      const reads = [
        withMax({ asks: [maxAskView({ placeOpen: true })] }),
        withMax({ asks: [maxAskView()] }),
      ];
      const { fixture, host, housePlans } = await renderTrainee({
        plans: vi.fn(() => of(reads.shift()!)),
        moneySent: vi.fn(() =>
          throwError(() => new HttpErrorResponse({ status: 409, error: { code, message } })),
        ),
      });

      const opener = button(host, 'I’ve paid');
      opener.focus();
      opener.click();
      await settle(fixture);
      fill(sheet()!, 'Name on your Whish account', 'Rima Aboud');
      fill(sheet()!, 'Your Whish number', '+961 71 234567');
      await settle(fixture);
      press(sheet()!, 'Send');
      await settle(fixture);

      const summary = formSummary(sheet()!);
      expect(text(summary)).toBe(message);
      expect(document.activeElement).toBe(summary);
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      press(sheet()!, 'Not now');
      await settle(fixture);

      expect(housePlans.plans).toHaveBeenCalledTimes(2);
      const card = host.querySelector<HTMLElement>('[data-open-ask]')!;
      expect(text(card.querySelector('app-status-pill')!)).toBe('Waiting for a place');
      expect(card.querySelector('[data-paid], .whish')).toBeNull();
      // "I've paid" went with the new read: the status line saying where the ask stands takes focus.
      const news = card.querySelector<HTMLElement>('.ask-news')!;
      expect(text(news)).toBe(NOT_OPEN);
      expect(opener.isConnected).toBe(false);
      expect(document.activeElement).toBe(news);
    });
  }

  it('opens no "I’ve paid" sheet for an ask waiting for its place, even when asked to', async () => {
    const { fixture, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(withMax({ asks: [maxAskView()] }))),
    });
    // The trainee's part of the page (CX02b), where the ask and its sheets live.
    const page = fixture.debugElement.query(By.directive(HouseMembership))
      .componentInstance as unknown as {
      openAsk(): { waitingForPlace: boolean } | null;
      openPaidSheet(ask: unknown): void;
    };

    expect(page.openAsk()?.waitingForPlace).toBe(true);
    page.openPaidSheet(page.openAsk());
    await settle(fixture);

    expect(sheet()).toBeNull();
    expect(housePlans.moneySent).not.toHaveBeenCalled();
  });

  it('never leaves "send the money" on an ask whose Max place went before I’ve paid', async () => {
    // As it opens, and once I've paid is refused (the place gone): asking reads nothing again (CX30).
    const reads = [withMax(), withMax({ asks: [maxAskView()] })];
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(reads.shift()!)),
      // A place was open when the trainee asked.
      ask: vi.fn(() => of(toHouseAsk(maxAskView({ placeOpen: true })))),
      moneySent: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'house_max_place_not_open', message: NOT_OPEN },
            }),
        ),
      ),
    });

    press(host, 'Ask for A month');
    await settle(fixture);
    press(sheet()!, 'Ask for it');
    await settle(fixture);
    const card = () => host.querySelector<HTMLElement>('[data-open-ask]')!;
    expect(text(card().querySelector('.ask-news')!)).toBe(
      'Asked. Send the money by Whish, then tell TB Gym here.',
    );
    expect(text(card().querySelector('[data-place-open]')!)).toBe(
      'A place on Max is open for you now.',
    );

    press(host, 'I’ve paid');
    await settle(fixture);
    fill(sheet()!, 'Name on your Whish account', 'Rima Aboud');
    fill(sheet()!, 'Your Whish number', '+961 71 234567');
    await settle(fixture);
    press(sheet()!, 'Send');
    await settle(fixture);
    press(sheet()!, 'Not now');
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    const news = card().querySelector<HTMLElement>('.ask-news')!;
    expect(text(news)).toBe(NOT_OPEN);
    expect(text(card())).not.toContain('Send the money');
    expect(card().querySelector('[data-paid], .whish, [data-place-open]')).toBeNull();
    expect(document.activeElement).toBe(news);
  });
});

// ---------- Membership (trainee fix plan CX02b, items 2: the coachless plan's default 13, D11, E10) ----------

describe('ClientPlanPage as Membership (trainee fix plan CX02b)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  const traineeProfile = finishedProfile({ selfDirected: true, houseTier: 'Free' });
  const maxProfile = finishedProfile({
    selfDirected: true,
    coachedByTheHouse: true,
    houseTier: 'Max',
  });
  const contact = (hours: string | null = null) => ({ whatsAppNumber: '+96170123456', hours });
  // The chats TB Gym's WhatsApp opens (CX30): each place's ready message, the health line after a blank line.
  const HEALTH = '\n\nPlease don’t send health details on WhatsApp.';
  const chat = (message: string) =>
    `https://wa.me/96170123456?text=${encodeURIComponent(message + HEALTH)}`;
  const PAYING_PRO = 'Hi TB Gym, I have a question about paying for Pro.';
  const SENT_PRO = 'Hi TB Gym, I sent the money for Pro, and I have a question.';
  const MEMBERSHIP = 'Hi TB Gym, I have a question about my membership.';
  const PLANS = 'Hi TB Gym, I have a question about TB Gym’s plans.';
  const PLANS_LINE =
    'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab).';
  const PRO_RUNNING = plan({
    id: 'pro',
    name: 'Pro+ Programs',
    optionLabel: '4 weeks',
    status: 'Active',
    startDate: '2026-10-10',
    lastDay: '2026-11-06',
    features: ['Training'],
    houseTier: 'ProPlus',
  });

  async function renderMembership(
    reader: Reader,
    houseView: Partial<HousePlansView> = {},
    ...plans: OwnPlanView[]
  ) {
    return render(
      () => of(traineeView(...plans)),
      {},
      { plans: vi.fn(() => of(houseRead(houseView))) },
      reader,
    );
  }

  it('is Membership to a self-directed reader, in its heading and its tab, and My plan to a coach’s client', async () => {
    const trainee = await renderMembership({ kept: traineeProfile });
    expect(text(trainee.host.querySelector('h1')!)).toBe('Membership');
    expect(TestBed.inject(Title).getTitle()).toBe('Membership | TB Gym');
    // Named from the kept profile at once: nothing read again to name it.
    expect(trainee.self.read).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const max = await renderMembership({ kept: maxProfile });
    expect(text(max.host.querySelector('h1')!)).toBe('Membership');
    TestBed.resetTestingModule();

    // The route's own title stands for a coach's client (one jsdom document serves every test).
    document.title = 'My plan | TB Gym';
    const client = await render(() => of(view(plan())), {}, {}, { kept: finishedProfile() });
    expect(text(client.host.querySelector('h1')!)).toBe('My plan');
    expect(TestBed.inject(Title).getTitle()).toBe('My plan | TB Gym');
  });

  it('names itself from the profile read as it opens, and from Free when the profile cannot be read', async () => {
    const read = await renderMembership({ read: traineeProfile });
    expect(read.self.read).toHaveBeenCalledTimes(1);
    expect(text(read.host.querySelector('h1')!)).toBe('Membership');
    expect(document.activeElement).toBe(read.host.querySelector('h1'));
    TestBed.resetTestingModule();

    // Only a trainee of the house has Free, so it names the page when the profile fails.
    const unread = await renderMembership({ read: null });
    expect(text(unread.host.querySelector('h1')!)).toBe('Membership');
    TestBed.resetTestingModule();

    const client = await render(() => of(view(plan())), {}, {}, { read: null });
    expect(text(client.host.querySelector('h1')!)).toBe('My plan');
  });

  it('never renames itself on a later read', async () => {
    const { host, fixture, unread, api } = await renderMembership({ kept: traineeProfile });
    // A later read that no longer carries Free keeps the name the page opened with.
    api.getOwnPlans.mockImplementation(() => of({ ...traineeView(), free: null }));
    unread.set(1);
    await settle(fixture);

    expect(api.getOwnPlans).toHaveBeenCalledTimes(2);
    expect(text(host.querySelector('h1')!)).toBe('Membership');
  });

  it('offers TB Gym’s programs on a running Pro plan alone', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      {},
      PRO_RUNNING,
      plan({ id: 'max-next', name: 'Max', status: 'Upcoming', houseTier: 'Max' }),
    );

    const cards = [...host.querySelectorAll<HTMLElement>('app-own-plan-card')];
    const choose = cards[0].querySelector<HTMLAnchorElement>('a[data-choose-program]')!;
    expect(text(choose)).toBe('Choose a program');
    expect(choose.getAttribute('href')).toBe('/training/house-programs');
    expect(choose.classList).toContain('tb-button--outlined');
    expect(cards[1].querySelector('[data-choose-program]')).toBeNull();
  });

  it('says TB Gym cancelled a trainee’s plan, and leaves a coach’s client the pill alone', async () => {
    const cancelled = plan({
      id: 'gone',
      status: 'Cancelled',
      cancelledOn: '2026-10-12',
      houseTier: 'ProPlus',
    });
    const trainee = await renderMembership({ kept: traineeProfile }, {}, cancelled);
    expect([...trainee.host.querySelectorAll('app-own-plan-card .plan-note')].map(text)).toEqual([
      'TB Gym cancelled this plan. You’re on Free, and everything you logged stays yours.',
    ]);
    TestBed.resetTestingModule();

    const client = await render(() => of(view(cancelled)), {}, {}, { kept: finishedProfile() });
    expect(client.host.querySelector('.plan-note')).toBeNull();
  });

  it('puts Free after the paid plans, and lists the open ask before both', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()] },
      PRO_RUNNING,
    );

    const order = [...host.querySelectorAll('[data-open-ask], app-own-plan-card, [data-free]')];
    expect(order.map((node) => node.tagName.toLowerCase())).toEqual([
      'section',
      'app-own-plan-card',
      'section',
    ]);
    expect(order[0].hasAttribute('data-open-ask')).toBe(true);
    expect(order[2].hasAttribute('data-free')).toBe(true);
  });

  it('shows TB Gym’s WhatsApp on the open ask, asking about questions before the money is said sent', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()], contact: contact() },
    );

    const lines = host.querySelectorAll('[data-contact]');
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(line.closest('[data-open-ask]')).not.toBeNull();
    expect([...line.querySelectorAll('p')].map(text)).toEqual([
      'Questions about your plan? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab).',
      'Please don’t send health details on WhatsApp.',
    ]);
    const link = line.querySelector<HTMLAnchorElement>('a.contact-number')!;
    // The chat opens on paying for the plan asked for, named by its tier (CX30).
    expect(link.getAttribute('href')).toBe(chat(PAYING_PRO));
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    const number = link.querySelector('span[dir="ltr"]')!;
    expect(number.getAttribute('translate')).toBe('no');
    // Before paying, under the Whish number and Copy: the money comes from their own account.
    expect(text(host.querySelector('[data-own-whish]')!)).toBe(
      'Send USD 89.75 from your own Whish account.',
    );
  });

  it('asks whether something went wrong once the money is said sent, with TB Gym’s hours', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      {
        asks: [
          askView({
            state: 'MoneySent',
            moneySent: { whishName: 'Lina', whishNumber: '+961 3 555 111', sentOn: TODAY },
          }),
        ],
        contact: contact('Mon to Sat, 9:00 to 18:00'),
      },
    );

    const line = host.querySelector('[data-open-ask] [data-contact]')!;
    expect(text(line.querySelector('p')!)).toBe(
      'Something wrong, or it’s taking long? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.',
    );
    expect(line.querySelector('bdi')!.getAttribute('dir')).toBe('auto');
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(SENT_PRO));
    expect(text(host.querySelector('[data-after-paid]')!)).toBe(
      'TB Gym checks its Whish account by hand and books your plan once the money is there. You’ll get a notification when it does.',
    );
  });

  it('puts TB Gym’s WhatsApp under the plan still to end when no ask is open', async () => {
    const ended = plan({
      id: 'old',
      status: 'Expired',
      lastDay: '2026-10-01',
      houseTier: 'ProPlus',
    });
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { contact: contact() },
      ended,
      PRO_RUNNING,
    );

    const line = host.querySelector('[data-contact]')!;
    expect(line.closest('[data-open-ask]')).toBeNull();
    // Right under the running plan's card, not the ended one's.
    expect(line.previousElementSibling?.querySelector('h2')?.id).toBe('plan-pro');
    expect(text(line.querySelector('p')!)).toContain('Questions about your plan?');
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(MEMBERSHIP));
    expect(host.querySelectorAll('[data-contact]')).toHaveLength(1);
  });

  it('says the third sentence at the foot of the plans to add with nothing running, whatever was asked before (CX30)', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { asks: [CLOSED], contact: contact() },
    );

    const lines = host.querySelectorAll('[data-contact]');
    expect(lines).toHaveLength(1);
    const line = lines[0];
    const toAdd = host.querySelector('section[data-plans-to-add]')!;
    expect(line.parentElement).toBe(toAdd);
    expect(line.nextElementSibling).toBeNull();
    expect([...line.querySelectorAll('p')].map(text)).toEqual([
      PLANS_LINE,
      'Please don’t send health details on WhatsApp.',
    ]);
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(PLANS));
    // Quiet text in the page's colours, not the brand card's.
    expect(line.classList).not.toContain('on-brand');
  });

  it('says the third sentence under Free when nothing is on sale, and the hours when set (CX30)', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      {
        asksOpen: false,
        whishNumber: null,
        plans: [],
        contact: contact('Mon to Sat, 9:00 to 18:00'),
      },
    );

    const line = host.querySelector('[data-contact]')!;
    expect(line.previousElementSibling?.hasAttribute('data-free')).toBe(true);
    expect(text(line.querySelector('p')!)).toBe(
      'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.',
    );
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(PLANS));
    expect(host.querySelector('[data-plans-to-add]')).toBeNull();
  });

  it('draws the open ask’s line on the brand card’s colours (CX30)', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()], contact: contact() },
    );

    expect(host.querySelector('[data-open-ask] [data-contact]')!.classList).toContain('on-brand');
  });

  it('shows no WhatsApp while the read sends none', async () => {
    const { host } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()], contact: null },
      PRO_RUNNING,
    );

    expect(host.querySelector('[data-contact]')).toBeNull();
    expect(text(host)).not.toContain('WhatsApp');
  });

  it('reads both again when the page is shown again, so a booked ask offers no I’ve paid', async () => {
    const { host, fixture, api, housePlans } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()] },
    );
    expect(host.querySelector('[data-paid]')).not.toBeNull();

    housePlans.plans.mockImplementation(() => of(houseRead({ asks: [BOOKED] })));
    api.getOwnPlans.mockImplementation(() =>
      of(traineeView(plan({ id: 'plan-1', name: 'Pro+', houseTier: 'ProPlus' }))),
    );
    // The tab's visibility through the getter every page reads, restored after (one jsdom document serves
    // every spec file).
    const visibility = vi.spyOn(Document.prototype, 'visibilityState', 'get');
    try {
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await settle(fixture);
      expect(api.getOwnPlans).toHaveBeenCalledTimes(1);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await settle(fixture);
      await settle(fixture);
    } finally {
      visibility.mockRestore();
    }

    expect(api.getOwnPlans).toHaveBeenCalledTimes(2);
    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-paid], [data-open-ask]')).toBeNull();
    expect(host.querySelector('app-own-plan-card')).not.toBeNull();
    // Read quietly: no skeleton came back.
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('reads both again when a notice arrives while it is open, and not when the count falls', async () => {
    const { fixture, api, housePlans, unread } = await renderMembership({ kept: traineeProfile });

    unread.set(2);
    await settle(fixture);
    expect(api.getOwnPlans).toHaveBeenCalledTimes(2);
    expect(housePlans.plans).toHaveBeenCalledTimes(2);

    unread.set(0);
    await settle(fixture);
    expect(api.getOwnPlans).toHaveBeenCalledTimes(2);
    expect(housePlans.plans).toHaveBeenCalledTimes(2);
  });

  it('keeps what it shows when a read again fails', async () => {
    const { host, fixture, api, unread } = await renderMembership(
      { kept: traineeProfile },
      {},
      PRO_RUNNING,
    );
    api.getOwnPlans.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    unread.set(1);
    await settle(fixture);

    expect(host.querySelector('app-own-plan-card')).not.toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the open ask, I’ve paid and the contact when the house’s read again fails', async () => {
    const { host, fixture, housePlans, unread } = await renderMembership(
      { kept: traineeProfile },
      { asks: [askView()], contact: contact() },
    );
    expect(host.querySelector('[data-paid]')).not.toBeNull();
    housePlans.plans.mockImplementation(() =>
      throwError(() => new HttpErrorResponse({ status: 502 })),
    );

    unread.set(1);
    await settle(fixture);
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-open-ask] [data-paid]')).not.toBeNull();
    expect(host.querySelector('[data-open-ask] [data-contact]')).not.toBeNull();
    expect(
      host.querySelector('[data-house-failed], [role="alert"], [aria-busy="true"]'),
    ).toBeNull();
  });

  it('leaves a failed house part as it is on a quiet read that fails, the plans and Free in place', async () => {
    let down = true;
    const { host, fixture, housePlans, unread } = await render(
      () => of(traineeView(PRO_RUNNING)),
      {},
      {
        plans: vi.fn(() =>
          down ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(houseRead()),
        ),
      },
      { kept: traineeProfile },
    );
    expect(host.querySelector('[data-house-failed]')).not.toBeNull();

    unread.set(1);
    await settle(fixture);
    await settle(fixture);
    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-house-failed]')).not.toBeNull();
    expect(host.querySelector('app-own-plan-card')).not.toBeNull();
    expect(host.querySelector('[data-free]')).not.toBeNull();
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();

    down = false;
    unread.set(2);
    await settle(fixture);
    await settle(fixture);
    expect(host.querySelector('[data-house-failed]')).toBeNull();
    expect(host.querySelector('[data-plans-to-add]')).not.toBeNull();
  });

  it('moves TB Gym’s WhatsApp onto the new ask with no read again, since the read sends it before any ask (CX30)', async () => {
    const { fixture, host, housePlans } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ contact: contact() }))),
      ask: vi.fn(() => of(toHouseAsk(askView()))),
    });
    expect(text(host.querySelector('[data-plans-to-add] [data-contact] p')!)).toBe(PLANS_LINE);

    press(host, 'Ask for Two blocks');
    await settle(fixture);
    press(sheet()!, 'Ask for it');
    await settle(fixture);
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('[data-contact]')).toHaveLength(1);
    const line = host.querySelector('[data-open-ask] [data-contact]')!;
    expect(text(line)).toContain(
      'Questions about your plan? Message TB Gym on WhatsApp at +96170123456',
    );
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(PAYING_PRO));
    // The quiet read keeps what was said of the ask, and its focus.
    const news = host.querySelector<HTMLElement>('[data-open-ask] .ask-news')!;
    expect(text(news)).toBe('Asked. Send the money by Whish, then tell TB Gym here.');
    expect(document.activeElement).toBe(news);
  });

  it('names TB Gym’s WhatsApp in the ask sheet, after its words and before its button, about paying for the plan (CX30)', async () => {
    const { fixture, host } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ contact: contact('Mon to Sat, 9:00 to 18:00') }))),
    });

    press(host, 'Ask for Two blocks');
    await settle(fixture);
    const line = sheet()!.querySelector('[data-contact]')!;
    expect([...line.querySelectorAll('p')].map(text)).toEqual([
      'Questions first? Ask us on WhatsApp at +96170123456 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.',
      'Please don’t send health details on WhatsApp.',
    ]);
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(PAYING_PRO));
    expect(line.previousElementSibling?.classList).toContain('words');
    // Before the sheet's buttons, never one of them.
    expect(
      line.compareDocumentPosition(sheet()!.querySelector('button[type="submit"]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(line.querySelector('button')).toBeNull();
  });

  it('names TB Gym’s WhatsApp in the I’ve paid sheet, and in neither sheet while the read sends none (CX30)', async () => {
    const { fixture, host } = await renderTrainee({
      plans: vi.fn(() => of(houseRead({ asks: [askView()], contact: contact() }))),
    });

    press(host, 'I’ve paid');
    await settle(fixture);
    const line = sheet()!.querySelector('[data-contact]')!;
    expect(text(line.querySelector('p')!)).toBe(
      'Questions? Ask us on WhatsApp at +96170123456 (opens in a new tab).',
    );
    expect(line.querySelector('a')!.getAttribute('href')).toBe(chat(PAYING_PRO));
    expect(line.previousElementSibling?.classList).toContain('muted');
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();

    const paid = await renderTrainee({ plans: vi.fn(() => of(houseRead({ asks: [askView()] }))) });
    press(paid.host, 'I’ve paid');
    await settle(paid.fixture);
    expect(sheet()!.querySelector('[data-contact]')).toBeNull();
    expect(text(sheet()!)).not.toContain('WhatsApp');
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();

    const asking = await renderTrainee();
    press(asking.host, 'Ask for Two blocks');
    await settle(asking.fixture);
    expect(sheet()!.querySelector('[data-contact]')).toBeNull();
  });

  it('keeps "Asked" with focus when a read held back while the ask sheet was open answers', async () => {
    const { host, fixture, housePlans, unread } = await renderTrainee({
      ask: vi.fn(() => of(toHouseAsk(askView()))),
    });

    press(host, 'Ask for Two blocks');
    await settle(fixture);
    // A notice arrives while the sheet is open: the house is read once it closes, with the ask in it.
    unread.set(1);
    await settle(fixture);
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    housePlans.plans.mockImplementation(() => of(houseRead({ asks: [askView()] })));

    press(sheet()!, 'Ask for it');
    await settle(fixture);
    await settle(fixture);

    expect(housePlans.plans).toHaveBeenCalledTimes(2);
    const news = host.querySelector<HTMLElement>('[data-open-ask] .ask-news')!;
    expect(text(news)).toBe('Asked. Send the money by Whish, then tell TB Gym here.');
    expect(document.activeElement).toBe(news);
  });

  it('is named from the profile when the plans cannot be read, and has a heading when neither can', async () => {
    const named = await render(
      () => throwError(() => new HttpErrorResponse({ status: 500 })),
      {},
      {},
      { read: traineeProfile },
    );
    expect(text(named.host.querySelector('[role="alert"]')!)).toBe('Your plan couldn’t be loaded.');
    expect(text(named.host.querySelector('h1')!)).toBe('Membership');
    expect(TestBed.inject(Title).getTitle()).toBe('Membership | TB Gym');
    expect(document.activeElement).toBe(named.host.querySelector('h1'));
    TestBed.resetTestingModule();

    const neither = await render(
      () => throwError(() => new HttpErrorResponse({ status: 500 })),
      {},
      {},
      { read: null },
    );
    const heading = neither.host.querySelector('h1')!;
    expect(text(heading)).toBe('My plan');
    expect(heading.classList).toContain('tb-visually-hidden');
    expect(document.activeElement).toBe(heading);
  });
});
