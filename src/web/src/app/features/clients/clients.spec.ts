import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormerClient } from '../../core/api/api.models';
import type { ClientOverviewView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { attentionItem, COACH_NOW, LEA_ID, OWNER_ID } from '../../../testing/coach-today-fixtures';
import {
  clientListView,
  houseListView,
  KARL,
  LEAS_MAYA,
  overviewRow,
  TALA,
  traineeListView,
  traineeWeekListView,
  waitingClient,
} from '../../../testing/client-list-fixtures';
import { attentionTarget } from '../dashboard/coach-today.models';
import { click, fill, menuChoices, press, query, settle, tick } from '../../../testing/dom';
import { fakeMotion, provideFakeMotion, type FakeMotion } from '../../../testing/motion-fake';
import { ClientListApi } from './client-list-api';
import { Clients } from './clients';
import { FormerClientsApi } from './former-clients-api';

const OMAR: FormerClient = {
  id: 'client-9',
  firstName: 'Omar',
  lastName: 'Nasr',
  email: 'omar@example.test',
  releasedAtUtc: '2026-09-20T10:00:00Z',
  reason: 'Followed his coach to another gym',
  departureKind: 'LeftByClient',
};

async function render(
  options: {
    url?: string;
    tenantId?: string | null;
    isOwner?: boolean;
    getOverview?: () => unknown;
    getFormerClients?: () => unknown;
    timeZone?: string;
    calendar?: unknown;
    motion?: FakeMotion;
    /** TB Gym's own space (the membership's `isHouse`), where trainees ask for plans (D14). */
    house?: boolean;
  } = {},
) {
  vi.useFakeTimers({ now: new Date(COACH_NOW), toFake: ['Date'] });
  const tenantId = signal(options.tenantId === undefined ? 'tenant-1' : options.tenantId);
  const listApi = { getOverview: vi.fn(options.getOverview ?? (() => of(clientListView()))) };
  const formerApi = { getFormerClients: vi.fn(options.getFormerClients ?? (() => of([OMAR]))) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'clients', component: Clients },
        { path: 'clients/former', component: Clients, data: { view: 'former' } },
      ]),
      { provide: ClientListApi, useValue: listApi },
      { provide: FormerClientsApi, useValue: formerApi },
      { provide: AuthStore, useValue: { user: signal({ id: OWNER_ID }) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenantId,
          isOwner: signal(options.isOwner ?? false),
          selectedMembership: signal({ isHouse: options.house ?? false }),
        },
      },
      {
        provide: WorkspaceCalendar,
        useValue: options.calendar ?? {
          timeZone: signal(options.timeZone ?? 'Asia/Beirut'),
          resolveToday: () => Promise.resolve('2026-10-01'),
        },
      },
      ...(options.motion ? [provideFakeMotion(options.motion)] : []),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/clients');
  await settle(harness.fixture);
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    listApi,
    formerApi,
    tenantId,
  };
}

function names(host: HTMLElement): string[] {
  return Array.from(host.querySelectorAll('li.client-row .name')).map(
    (link) => link.textContent?.trim() ?? '',
  );
}

function row(host: HTMLElement, name: string): HTMLElement {
  const found = Array.from(host.querySelectorAll<HTMLElement>('li.client-row')).find(
    (item) => item.querySelector('.name')?.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No row for ${name}.`);
  return found;
}

function squash(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** Each piece of text on its own, a space between them: Angular drops the spaces between elements. */
function said(host: Node): string {
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const pieces: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const piece = squash(node.textContent);
    if (piece) pieces.push(piece);
  }
  return pieces.join(' ');
}

describe('Clients', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('lists everyone with a face, age, goal, status, plan, last check-in and last activity', async () => {
    const { host } = await render();

    expect(names(host)).toHaveLength(12);
    const hiba = row(host, 'Hiba Nasser');
    expect(squash(hiba.querySelector('app-avatar')?.textContent)).toBe('HN');
    expect(squash(hiba.querySelector('.goal')?.textContent)).toBe('Age 37 · Bench 120 kg.');
    // The plan's own status, then the last 7 days with its words for screen readers.
    expect(squash(hiba.querySelector('app-status-pill')?.textContent)).toBe('On track');
    expect(hiba.querySelectorAll('.strip app-day-mark')).toHaveLength(7);
    expect(squash(hiba.querySelector('.week')?.textContent)).toContain(
      '3 of 3 workouts done in the last 7 days',
    );
    expect(squash(hiba.querySelector('.plan')?.textContent)).toBe(
      'Plan Online coaching Training, Nutrition, Check-ins, Messaging 16 weeks · USD 440 Ends 15 Jan 2027',
    );
    expect(squash(hiba.querySelector('.checkin')?.textContent)).toBe(
      'Last check-in Sent 4 days ago',
    );
    expect(squash(hiba.querySelector('.activity')?.textContent)).toBe(
      'Last activity Trained Upper B · 18 hours ago',
    );
    expect(hiba.querySelector('app-icon.chevron')).not.toBeNull();

    // A reason goes before the plan's own status. The name's link covers the row; each reason is its
    // own link above it.
    const maya = row(host, 'Maya Fakhoury');
    expect(squash(maya.querySelector('.reason-tag')?.textContent)).toBe(
      'Maya Fakhoury: 1 check-in to review',
    );
    expect(squash(maya.querySelector('app-status-pill')?.textContent)).toBe('On track');
    expect(squash(maya.querySelector('.plan')?.textContent)).toBe(
      'Plan Online coaching Training, Nutrition, Check-ins, Messaging 12 weeks · USD 330 Ends Sun 20 Dec +1 more plan',
    );
    const review = attentionTarget(
      attentionItem('CheckInToReview', LEAS_MAYA, { count: 1, subjectId: null }),
    );
    expect(Array.from(maya.querySelectorAll('a')).map((link) => link.getAttribute('href'))).toEqual(
      ['/clients/c-maya', review.link],
    );
    expect(squash(query(host, '.lede').textContent)).toBe(
      '12 clients · 6 need attention · 2 plans end soon',
    );
  });

  it('keeps off the row what the owner does not see of a client they do not coach (N9d1a)', async () => {
    const { host } = await render({ isOwner: true });

    // Lea coaches Maya: the server withholds her age, goals and activity from the owner.
    const maya = row(host, 'Maya Fakhoury');
    expect(maya.querySelector('.goal')).toBeNull();
    expect(maya.querySelector('.activity')).toBeNull();
    expect(maya.textContent).not.toContain('No activity');
    // Her plan, her week and when she last sent a check-in are the owner's to see.
    expect(squash(maya.querySelector('.coach')?.textContent)).toBe('Coached by Lea Khoury');
    expect(squash(maya.querySelector('.week')?.textContent)).toContain(
      '3 of 4 workouts done in the last 7 days',
    );
    expect(squash(maya.querySelector('.checkin')?.textContent)).toBe(
      'Last check-in Sent 18 hours ago',
    );
    // A client of the owner's own with nothing logged still says so.
    expect(squash(row(host, 'Lynn Bou Khalil').querySelector('.activity')?.textContent)).toBe(
      'Last activity No activity yet',
    );
  });

  it('heads the columns and draws the strip’s legend, which a phone shows above the list', async () => {
    const { host } = await render();

    const head = query(host, '.list-head');
    expect(head.getAttribute('aria-hidden')).toBe('true');
    expect(said(head)).toBe(
      'Client Status · last 7 days done · missed · still due Plan Last check-in Last activity',
    );
    expect(said(query(host, '.legend-line'))).toBe('Last 7 days done · missed · still due');
    expect(
      Array.from(query(host, '.legend-line').querySelectorAll('app-day-mark')).map((mark) =>
        mark.getAttribute('data-mark'),
      ),
    ).toEqual(['done', 'missed', 'due']);
  });

  it('links each reason to where it is handled, the plan’s end having its own pill', async () => {
    const { host } = await render();

    const tags = (name: string) =>
      Array.from(row(host, name).querySelectorAll<HTMLAnchorElement>('.reason-tag a')).map(
        (tag) => [squash(tag.textContent), tag.getAttribute('href')],
      );
    expect(tags('Jad Karam')).toEqual([
      ['Jad Karam: 3 missed workouts', '/clients/c-jad/training'],
      ['Jad Karam: 2 check-ins overdue', '/clients/c-jad/checkins'],
    ]);
    expect(tags('Sara Mansour')).toEqual([
      ['Sara Mansour: 2 unread messages', '/messages?conversation=conv-sara'],
    ]);
    expect(tags('Rita Daher')).toEqual([]);
    expect(squash(row(host, 'Rita Daher').querySelector('app-status-pill')?.textContent)).toBe(
      'Plan ends soon',
    );
    expect(row(host, 'Rita Daher').querySelector('.plan-end')?.classList).toContain('soon');
  });

  it('leads the plan with its name as it was booked, in its own writing direction (critique B4c)', async () => {
    const view = clientListView();
    const { host } = await render({
      getOverview: () =>
        of({
          ...view,
          clients: view.clients.map((client) =>
            client.client.firstName === 'Rita' && client.plan
              ? { ...client, plan: { ...client.plan, name: 'إعادة تأهيل بعد الولادة' } }
              : client.client.firstName === 'Lynn'
                ? { ...client, planState: 'None' as const, plan: null, planEndsOn: null }
                : client,
          ),
        }),
    });

    const lines = (name: string) =>
      Array.from(row(host, name).querySelectorAll('.plan-line')).map((line) =>
        squash(line.textContent),
      );
    expect(lines('Maya Fakhoury')).toEqual([
      'Online coaching',
      'Training, Nutrition, Check-ins, Messaging',
      '12 weeks · USD 330',
      'Ends Sun 20 Dec',
      '+1 more plan',
    ]);
    // Isolated in a <bdi>, so a name in another script keeps its order and the line its alignment.
    expect(lines('Rita Daher')[0]).toBe('إعادة تأهيل بعد الولادة');
    expect(row(host, 'Rita Daher').querySelector('.plan-name > bdi')?.textContent).toBe(
      'إعادة تأهيل بعد الولادة',
    );
    // A client with no plan has no name to show, only where they stand.
    expect(lines('Lynn Bou Khalil')).toEqual(['No plan yet']);
  });

  it('shows what is left on a pack beside the plan’s pill, warm as it runs out (critique B10c)', async () => {
    const view = clientListView({
      clients: [
        overviewRow(KARL, { sessionsLeft: 2, attention: ['SessionsRunningOut'] }),
        overviewRow(TALA, { sessionsLeft: 7 }),
      ],
    });
    const { host } = await render({ getOverview: () => of(view) });

    const pills = (name: string) => Array.from(row(host, name).querySelectorAll('app-status-pill'));
    expect(pills('Karl Saade').map((pill) => squash(pill.textContent))).toEqual([
      'On track',
      '2 sessions left',
    ]);
    expect(pills('Karl Saade')[1].classList.contains('warm')).toBe(true);
    expect(pills('Tala Rizk').map((pill) => squash(pill.textContent))).toEqual([
      'On track',
      '7 sessions left',
    ]);
    expect(pills('Tala Rizk')[1].classList.contains('warm')).toBe(false);
    expect(row(host, 'Karl Saade').querySelector('app-tag')).toBeNull();
  });

  it('shows no sessions on a client with no pack running', async () => {
    const { host } = await render();

    expect(host.querySelector('li.client-row')?.textContent).not.toContain('sessions left');
  });

  it('says why check-ins show nothing: none sent yet, or not in the plan', async () => {
    const { host } = await render();

    expect(squash(row(host, 'Lynn Bou Khalil').querySelector('.checkin')?.textContent)).toBe(
      'Last check-in None sent yet',
    );
    expect(squash(row(host, 'Rami Tabet').querySelector('.checkin')?.textContent)).toBe(
      'Last check-in Not in plan',
    );
    expect(squash(row(host, 'Karl Saade').querySelector('.plan-end')?.textContent)).toBe(
      'Paused since Sun 20 Sep · ends Sun 20 Dec',
    );
  });

  it('explains how the statuses work beside the chips (critique B4a)', async () => {
    const { host, harness } = await render();

    press(host, 'How these statuses work');
    await settle(harness.fixture);

    const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(squash(sheet?.querySelector('h2')?.textContent)).toBe('How these statuses work');
    expect(squash(sheet?.textContent)).toContain('13 days away is soon, 14 is not');
  });

  it('shows none of the old columns: phone, onboarding or an "Open profile" link', async () => {
    const { host } = await render();

    expect(host.textContent).not.toContain('Open profile');
    expect(host.textContent).not.toContain('Onboarding');
    expect(host.textContent).not.toContain('Phone');
  });

  it('says Not set up yet beside the status of a client who never finished their profile', async () => {
    const view = clientListView();
    const [first, ...rest] = view.clients;
    const { host } = await render({
      getOverview: () =>
        of({ ...view, clients: [{ ...first, onboardingStatus: 'NotStarted' }, ...rest] }),
    });

    const chips = Array.from(host.querySelectorAll('[data-not-set-up]'));
    expect(chips).toHaveLength(1);
    expect(squash(chips[0].textContent)).toBe('Not set up yet');
    // In the row's status, beside the pill (LOST-12), and not a column of its own.
    expect(chips[0].closest('.state')).not.toBeNull();
    expect(host.textContent).not.toContain('Onboarding');
  });

  it("names the coach on a team member's client only", async () => {
    const { host } = await render({ isOwner: true });

    expect(squash(row(host, 'Maya Fakhoury').querySelector('.coach')?.textContent)).toBe(
      'Coached by Lea Khoury',
    );
    expect(row(host, 'Rami Tabet').querySelector('.coach')).toBeNull();
  });

  describe('clients waiting for a coach (N9d1b)', () => {
    const dana = waitingClient('c-dana', 'Dana', 'Saab');
    const omar = waitingClient('c-omar', 'Omar', 'Nasr');
    const withWaiting = (): ClientOverviewView => {
      const view = clientListView();
      return {
        ...view,
        clients: [
          ...view.clients,
          overviewRow(dana, {
            status: 'NeedsAttention',
            attention: ['RenewalRequested'],
            attentionItems: [
              attentionItem('RenewalRequested', dana, {
                since: '2026-09-30T07:00:00Z',
                subjectId: 'e-dana',
              }),
            ],
          }),
          overviewRow(omar, { planState: 'Paused', planPausedSince: '2026-09-25' }),
        ],
      };
    };

    it('says a client waits for a coach where a coach is named, and nothing of their activity', async () => {
      const { host } = await render({ isOwner: true, getOverview: () => of(withWaiting()) });

      const row1 = row(host, 'Dana Saab');
      expect(squash(row1.querySelector('.coach')?.textContent)).toBe('Waiting for a coach');
      expect(row1.querySelector('[data-waiting]')).not.toBeNull();
      expect(row1.querySelector('.activity')).toBeNull();
      expect(row1.textContent).not.toContain('Coached by');
      // What the owner acts on still opens where it is handled.
      expect(
        Array.from(row1.querySelectorAll<HTMLAnchorElement>('.reason-tag a')).map((tag) => [
          squash(tag.textContent),
          tag.getAttribute('href'),
        ]),
      ).toEqual([['Dana Saab: Asked to renew', '/clients/c-dana/service?renew=e-dana']]);
      expect(row(host, 'Rami Tabet').querySelector('.coach')).toBeNull();
    });

    it('lists them alone from the Coach filter, after the coaches, kept in the address', async () => {
      const { host, harness } = await render({
        isOwner: true,
        getOverview: () => of(withWaiting()),
      });
      const trigger = query<HTMLButtonElement>(host, 'app-menu.coach-filter button');

      trigger.click();
      await settle(harness.fixture);
      const choices = menuChoices(trigger);
      expect(
        choices.map((choice) => squash(choice.querySelector('.item-title')?.textContent)),
      ).toEqual(['Every coach', 'You', 'Lea Khoury', 'Waiting for a coach']);
      choices[3].click();
      await settle(harness.fixture);

      expect(names(host)).toEqual(['Dana Saab', 'Omar Nasr']);
      expect(TestBed.inject(Router).url).toBe('/clients?coach=waiting');
      expect(squash(query(host, 'app-menu.coach-filter button').textContent)).toBe(
        'Waiting for a coach',
      );
      expect(squash(query(host, '.lede').textContent)).toBe('2 clients · 1 needs attention');
    });

    it('opens on them from the address, and speaks for them when none matches', async () => {
      const { host, harness } = await render({
        isOwner: true,
        url: '/clients?coach=waiting&show=ending',
        getOverview: () => of(withWaiting()),
      });

      expect(names(host)).toEqual([]);
      expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
        'Nobody waiting for a coach has a plan ending in the next 14 days',
      );
      press(host, 'Show everyone waiting for a coach');
      await settle(harness.fixture);

      expect(names(host)).toEqual(['Dana Saab', 'Omar Nasr']);
      expect(TestBed.inject(Router).url).toBe('/clients?coach=waiting');
    });

    it('narrows nothing from an address asking for them once nobody waits', async () => {
      const { host } = await render({ isOwner: true, url: '/clients?coach=waiting' });

      expect(names(host)).toHaveLength(12);
      expect(squash(query(host, 'app-menu.coach-filter button').textContent)).toBe('Coach');
    });
  });

  describe('the house’s asks for a plan (CX02b, D14)', () => {
    const chips = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.chips .chip')).map((chip) => squash(chip.textContent));

    it('offers no Asks for a plan chip while none is open', async () => {
      const { host } = await render({ house: true });

      expect(chips(host)).toEqual([
        'All 12',
        'Needs attention 6',
        'Ending soon 2',
        'Paused 1',
        'New 2',
      ]);
      expect(host.querySelector('input[value="asks"]')).toBeNull();
    });

    it('counts the asks on a chip of their own, which lists only the trainees asking', async () => {
      const { host, harness } = await render({
        house: true,
        isOwner: true,
        getOverview: () => of(houseListView()),
      });

      expect(chips(host)).toEqual([
        'All 14',
        'Needs attention 7',
        'Asks for a plan 2',
        'Ending soon 2',
        'Paused 1',
        'New 2',
      ]);
      tick(host, 'Asks for a plan');
      await settle(harness.fixture);

      expect(names(host)).toEqual(['Lina Saleh', 'Fadi Nader']);
      expect(TestBed.inject(Router).url).toBe('/clients?show=asks');
      expect(squash(query(host, '[role="status"]').textContent)).toBe('Showing 2 of 14 clients');
    });

    it('opens on the asks from the address, each tag opening Service & access at its ask', async () => {
      const { host } = await render({
        house: true,
        isOwner: true,
        url: '/clients?show=asks',
        getOverview: () => of(houseListView()),
      });

      expect(names(host)).toEqual(['Lina Saleh', 'Fadi Nader']);
      expect(query<HTMLInputElement>(host, 'input[value="asks"]').checked).toBe(true);
      const tags = (name: string) =>
        Array.from(row(host, name).querySelectorAll<HTMLAnchorElement>('.reason-tag a')).map(
          (tag) => [squash(tag.textContent), tag.getAttribute('href')],
        );
      expect(tags('Lina Saleh')).toEqual([
        ['Lina Saleh: Says they’ve paid', '/clients/c-lina/service?ask=ask-lina'],
      ]);
      expect(tags('Fadi Nader')).toEqual([
        ['Fadi Nader: Asked for a plan', '/clients/c-fadi/service?ask=ask-fadi'],
      ]);
    });

    it('keeps the chosen chip at 0 when no ask is left, says so, and drops it once left', async () => {
      const { host, harness } = await render({ house: true, url: '/clients?show=asks' });

      expect(chips(host)).toContain('Asks for a plan 0');
      const chosen = query<HTMLInputElement>(host, 'input[value="asks"]');
      expect(chosen.checked).toBe(true);
      expect(chosen.closest('.chip')?.classList).toContain('is-empty');
      expect(names(host)).toEqual([]);
      expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
        'No ask for a plan is open',
      );

      press(host, 'Show all clients');
      await settle(harness.fixture);
      expect(names(host)).toHaveLength(12);
      expect(TestBed.inject(Router).url).toBe('/clients');
      expect(host.querySelector('input[value="asks"]')).toBeNull();
    });

    it('reads ?show=asks as All in a coach’s space, where no ask is ever raised', async () => {
      const { host } = await render({ house: false, url: '/clients?show=asks' });

      expect(chips(host)).toEqual([
        'All 12',
        'Needs attention 6',
        'Ending soon 2',
        'Paused 1',
        'New 2',
      ]);
      expect(query<HTMLInputElement>(host, 'input[value="all"]').checked).toBe(true);
      expect(names(host)).toHaveLength(12);
      expect(host.querySelector('app-empty-state')).toBeNull();
    });

    it('counts the chosen coach’s asks, keeping the chosen chip for them at 0 (review of B3a)', async () => {
      const { host } = await render({
        house: true,
        isOwner: true,
        url: `/clients?coach=${LEA_ID}&show=asks`,
        getOverview: () => of(houseListView()),
      });

      expect(chips(host)).toContain('Asks for a plan 0');
      expect(query<HTMLInputElement>(host, 'input[value="asks"]').checked).toBe(true);
      expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
        'None of Lea Khoury’s clients has an ask for a plan open',
      );
      TestBed.resetTestingModule();

      // Lea's clients have no ask, so her list offers no such chip unless it is the chosen one.
      const leas = await render({
        house: true,
        isOwner: true,
        url: `/clients?coach=${LEA_ID}`,
        getOverview: () => of(houseListView()),
      });
      expect(chips(leas.host)).toEqual([
        'All 1',
        'Needs attention 1',
        'Ending soon 0',
        'Paused 0',
        'New 0',
      ]);
    });

    it('tells how the two asks work in the house alone', async () => {
      const terms = async (house: boolean) => {
        const { host, harness } = await render({ house });
        press(host, 'How these statuses work');
        await settle(harness.fixture);
        const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
        const listed = Array.from(sheet?.querySelector('.defs')?.querySelectorAll('dt') ?? []).map(
          (term) => squash(term.textContent),
        );
        document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
        TestBed.resetTestingModule();
        return listed;
      };

      const house = await terms(true);
      expect(house[0]).toBe('Says they’ve paid');
      expect(house.slice(4, 6)).toEqual(['Joined, no plan yet', 'Asked for a plan']);
      const coachSpace = await terms(false);
      expect(coachSpace).not.toContain('Says they’ve paid');
      expect(coachSpace).not.toContain('Asked for a plan');
      expect(coachSpace[0]).toBe('Check-ins to review');
    });

    describe('trainees shown as trainees (T15, D15)', () => {
      const house = (url = '/clients') =>
        render({ house: true, isOwner: true, url, getOverview: () => of(traineeListView()) });
      const pills = (item: HTMLElement) =>
        Array.from(item.querySelectorAll('app-status-pill')).map((pill) =>
          squash(pill.textContent),
        );

      it('shows each trainee by their tier and on their own, and counts them apart in the lede', async () => {
        const { host } = await house();

        expect(squash(query(host, '.lede').textContent)).toBe(
          '12 clients · 5 trainees · 6 need attention · 2 plans end soon',
        );
        const omar = row(host, 'Omar Fares');
        expect(squash(omar.querySelector('.coach')?.textContent)).toBe('Trains on their own');
        expect(pills(omar)).toEqual(['Free']);
        expect(omar.querySelector('[data-not-set-up]')).toBeNull();
        expect(squash(omar.querySelector('.plan-end')?.textContent)).toBe('No end date');
        expect(omar.textContent).not.toContain('Waiting for a coach');
        // Max keeps a coach's client's words; a blocked trainee has no tier.
        const joe = row(host, 'Joe Karam');
        expect(squash(joe.querySelector('.coach')?.textContent)).toBe('Coached by Lea Khoury');
        expect(pills(joe)).toEqual(['Max']);
        expect(joe.querySelector('[data-not-set-up]')).not.toBeNull();
        expect(squash(row(host, 'Sami Aoun').querySelector('.coach')?.textContent)).toBe(
          'Waiting for a coach',
        );
        expect(pills(row(host, 'Rana Haddad'))).toEqual(['Trainee', 'Access blocked']);
        // A client the house invited keeps On track.
        expect(pills(row(host, 'Rami Tabet'))).toContain('On track');
      });

      it('narrows the list to one tier from the Tier chip, kept in the address', async () => {
        const { host, harness } = await house();
        const trigger = query<HTMLButtonElement>(host, 'app-menu.tier-filter button');
        expect(squash(trigger.textContent)).toBe('Tier');

        trigger.click();
        await settle(harness.fixture);
        const choices = menuChoices(trigger);
        expect(
          choices.map((choice) => squash(choice.querySelector('.item-title')?.textContent)),
        ).toEqual(['Everyone', 'Invited clients', 'Free', 'Pro', 'Max']);
        choices[3].click();
        await settle(harness.fixture);

        expect(names(host)).toEqual(['Dana Saliba']);
        expect(TestBed.inject(Router).url).toBe('/clients?tier=proplus');
        expect(squash(query(host, 'app-menu.tier-filter button').textContent)).toBe('Tier: Pro');
        expect(squash(query(host, '[role="status"]').textContent)).toBe('Showing 1 of 17 clients');
        expect(squash(query(host, '.chips .chip').textContent)).toBe('All 1');
        expect(squash(query(host, '.lede').textContent)).toBe('1 trainee · nobody needs attention');
      });

      it('opens on the tier its address names, and on everyone for a tier the list does not hold', async () => {
        const max = await house('/clients?tier=max');
        expect(names(max.host)).toEqual(['Joe Karam', 'Sami Aoun']);
        expect(squash(query(max.host, '.lede').textContent)).toBe(
          '2 trainees · nobody needs attention',
        );

        TestBed.resetTestingModule();
        const unknown = await house('/clients?tier=platinum');
        expect(names(unknown.host)).toHaveLength(17);
        expect(squash(query(unknown.host, 'app-menu.tier-filter button').textContent)).toBe('Tier');
      });

      it('speaks for the chosen tier when a chip empties the list, and its action keeps the tier', async () => {
        const { host, harness } = await house('/clients?tier=free&show=attention');

        expect(names(host)).toEqual([]);
        expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
          'No Free trainee needs attention right now',
        );
        press(host, 'Show every Free trainee');
        await settle(harness.fixture);
        expect(names(host)).toEqual(['Omar Fares']);
        expect(TestBed.inject(Router).url).toBe('/clients?tier=free');
      });

      it('says a trainee’s week where None scheduled stood: the starter to their coach, else a count (CX14e)', async () => {
        const { host } = await render({
          house: true,
          isOwner: true,
          getOverview: () => of(traineeWeekListView('برنامج البداية')),
        });

        // The starter's name in its own direction, then how far through it; heard as one sentence.
        const omar = row(host, 'Omar Fares');
        const value = query(omar, '.week-value');
        expect(squash(value.textContent)).toBe('برنامج البداية · 2 of 6 done');
        expect(value.querySelector('bdi')?.textContent).toBe('برنامج البداية');
        expect(value.classList).toContain('is-starter');
        expect(value.classList).not.toContain('is-none');
        expect(squash(omar.querySelector('.week .tb-visually-hidden')?.textContent)).toBe(
          'برنامج البداية: 2 of 6 sessions done',
        );
        // A count over the column's seven days; muted at none.
        const dana = row(host, 'Dana Saliba');
        expect(squash(query(dana, '.week-value').textContent)).toBe('3 workouts');
        expect(query(dana, '.week-value').classList).not.toContain('is-none');
        expect(squash(dana.querySelector('.week .tb-visually-hidden')?.textContent)).toBe(
          '3 workouts done in the last 7 days',
        );
        const sami = query(row(host, 'Sami Aoun'), '.week-value');
        expect([squash(sami.textContent), sami.classList.contains('is-none')]).toEqual([
          'No workouts',
          true,
        ]);
        // Never a workout's name, a lift or a record; a blocked trainee keeps Training not in plan.
        expect(squash(row(host, 'Rana Haddad').querySelector('.week')?.textContent)).toBe(
          'Training not in plan',
        );
      });

      it('has no Tier chip outside the house, or on a house list with no trainee', async () => {
        const coachSpace = await render({
          isOwner: true,
          url: '/clients?tier=free',
          getOverview: () => of(traineeListView()),
        });
        expect(coachSpace.host.querySelector('app-menu.tier-filter')).toBeNull();
        expect(names(coachSpace.host)).toHaveLength(17);

        TestBed.resetTestingModule();
        const noTrainee = await render({ house: true, isOwner: true });
        expect(noTrainee.host.querySelector('app-menu.tier-filter')).toBeNull();
        expect(squash(query(noTrainee.host, '.lede').textContent)).toBe(
          '12 clients · 6 need attention · 2 plans end soon',
        );
      });
    });
  });

  it('says when training is not in the plan instead of drawing an empty week', async () => {
    const { host } = await render();

    const elie = row(host, 'Elie Azar');
    expect(elie.querySelector('.strip')).toBeNull();
    expect(squash(elie.querySelector('.week')?.textContent)).toBe('Training not in plan');
  });

  it('narrows the list with a chip, keeps it in the address and says how many show', async () => {
    const { host, harness } = await render();

    const chips = Array.from(host.querySelectorAll('.chip')).map((chip) =>
      squash(chip.textContent),
    );
    expect(chips).toEqual(['All 12', 'Needs attention 6', 'Ending soon 2', 'Paused 1', 'New 2']);

    tick(host, 'Ending soon');
    await settle(harness.fixture);

    expect(names(host)).toEqual(['Rita Daher', 'Sara Mansour']);
    expect(TestBed.inject(Router).url).toBe('/clients?show=ending');
    expect(squash(query(host, '[role="status"]').textContent)).toBe('Showing 2 of 12 clients');
  });

  it('narrows the owner’s list to one coach’s clients, kept in the address (critique B3a)', async () => {
    const { host, harness } = await render({ isOwner: true });
    const trigger = query<HTMLButtonElement>(host, 'app-menu.coach-filter button');
    expect(squash(trigger.textContent)).toBe('Coach');

    trigger.click();
    await settle(harness.fixture);
    const choices = menuChoices(trigger);
    expect(
      choices.map((choice) => squash(choice.querySelector('.item-title')?.textContent)),
    ).toEqual(['Every coach', 'You', 'Lea Khoury']);
    choices[2].click();
    await settle(harness.fixture);

    expect(names(host)).toEqual(['Maya Fakhoury']);
    expect(TestBed.inject(Router).url).toBe(`/clients?coach=${LEA_ID}`);
    expect(squash(query(host, 'app-menu.coach-filter button').textContent)).toBe(
      'Coach: Lea Khoury',
    );
    expect(squash(query(host, '[role="status"]').textContent)).toBe('Showing 1 of 12 clients');
    // Each chip counts the chosen coach's clients, not the whole list's, and so does the lede.
    expect(squash(query(host, '.chips .chip').textContent)).toBe('All 1');
    expect(squash(query(host, '.lede').textContent)).toBe('1 client · 1 needs attention');
  });

  it('speaks for the chosen coach’s clients when none of theirs matches, and keeps the coach (review of B3a)', async () => {
    const { host, harness } = await render({
      isOwner: true,
      url: `/clients?coach=${LEA_ID}&show=paused`,
    });

    // Lea's only client, Maya, is not paused; the rest of the list may well hold one.
    expect(names(host)).toEqual([]);
    expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
      'None of Lea Khoury’s clients has a paused plan',
    );
    press(host, 'Show all of Lea Khoury’s clients');
    await settle(harness.fixture);

    expect(names(host)).toEqual(['Maya Fakhoury']);
    expect(TestBed.inject(Router).url).toBe(`/clients?coach=${LEA_ID}`);
  });

  it('says “your clients” when the owner chose their own', async () => {
    const { host, harness } = await render({
      isOwner: true,
      url: `/clients?coach=${OWNER_ID}`,
    });

    fill(host, 'Search clients', 'zzz');
    await settle(harness.fixture);
    expect(squash(host.querySelector('app-empty-state h2')?.textContent)).toBe(
      'None of your clients matches “zzz”',
    );
  });

  it('opens on the coach named in the address, and narrows nothing for a coach it does not hold', async () => {
    const named = await render({ isOwner: true, url: `/clients?coach=${LEA_ID}` });
    expect(names(named.host)).toEqual(['Maya Fakhoury']);
    TestBed.resetTestingModule();

    const unknown = await render({ isOwner: true, url: '/clients?coach=someone-else' });
    expect(names(unknown.host)).toHaveLength(12);
    expect(squash(query(unknown.host, 'app-menu.coach-filter button').textContent)).toBe('Coach');
  });

  it('offers no Maxes to review chip: maxes to review went on the owner’s word (notes plan N10a)', async () => {
    const { host } = await render();

    const values = Array.from(host.querySelectorAll<HTMLInputElement>('.chips input')).map(
      (input) => input.value,
    );
    expect(values).toEqual(['all', 'attention', 'ending', 'paused', 'new']);
    expect(squash(query(host, '.chips').textContent)).not.toContain('Maxes to review');
  });

  it('opens All for an old address that asks for maxes to review, and says nothing of it (notes plan N10a)', async () => {
    const { host } = await render({ url: '/clients?show=maxes' });

    expect(query<HTMLInputElement>(host, 'input[value="all"]').checked).toBe(true);
    expect(names(host)).toHaveLength(12);
    expect(host.querySelector('app-empty-state')).toBeNull();
    expect(squash(query(host, '[role="status"]').textContent)).toBe('');
    expect(host.textContent).not.toMatch(/maxes to review|logged sets/i);
  });

  it('opens on the chip named in the address, so Back returns to the same list', async () => {
    const { host } = await render({ url: '/clients?show=paused' });

    expect(names(host)).toEqual(['Karl Saade']);
    expect(query<HTMLInputElement>(host, 'input[value="paused"]').checked).toBe(true);
  });

  it('searches names and goals within the chosen chip', async () => {
    const { host, harness } = await render({ url: '/clients?show=attention' });

    fill(host, 'Search clients', 'pull-up');
    await settle(harness.fixture);
    expect(names(host)).toEqual(['Nour Hamdan']);

    click(host, 'button[aria-label="Clear search"]');
    await settle(harness.fixture);
    expect(names(host)).toHaveLength(6);
  });

  it('offers the one action that brings rows back when nothing matches', async () => {
    const { host, harness } = await render();

    fill(host, 'Search clients', 'zzz');
    await settle(harness.fixture);
    expect(names(host)).toEqual([]);
    expect(host.querySelector('app-empty-state h2')?.textContent).toContain(
      'No client matches “zzz”',
    );
    press(host, 'Clear search');
    await settle(harness.fixture);
    expect(names(host)).toHaveLength(12);

    const view = clientListView();
    view.clients = view.clients.filter((client) => client.planState !== 'Paused');
    TestBed.resetTestingModule();
    const unpaused = await render({ url: '/clients?show=paused', getOverview: () => of(view) });
    expect(unpaused.host.querySelector('app-empty-state h2')?.textContent).toContain(
      'No plan is paused',
    );
    press(unpaused.host, 'Show all clients');
    await settle(unpaused.harness.fixture);
    expect(names(unpaused.host)).toHaveLength(11);
  });

  it('invites the first client when the coach has none', async () => {
    const { host } = await render({ getOverview: () => of(clientListView({ clients: [] })) });

    expect(host.textContent).toContain('No clients yet');
    expect(query<HTMLAnchorElement>(host, '[empty-state-action]').getAttribute('href')).toBe(
      '/invitations',
    );
    expect(host.querySelector('.chips')).toBeNull();
  });

  /** A failed load is not an empty workspace, and saying so would misreport the coach's roster. */
  it('reports a failed load and tries again on request', async () => {
    let fail = true;
    const { host, harness, listApi } = await render({
      getOverview: () =>
        fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(clientListView()),
    });

    // A server fault reads the screen's own sentence, never its title (audit UIQ-2).
    expect(squash(query(host, '[role="alert"]').textContent)).toBe(
      'Clients could not be loaded. Try again.',
    );
    expect(host.textContent).not.toContain('No clients yet');

    fail = false;
    press(host, 'Try again');
    await settle(harness.fixture);
    expect(listApi.getOverview).toHaveBeenCalledTimes(2);
    expect(names(host)).toHaveLength(12);
  });

  it('asks for nothing until a workspace is selected', async () => {
    const { listApi } = await render({ tenantId: null });

    expect(listApi.getOverview).not.toHaveBeenCalled();
  });

  /** A reply for the workspace the coach just left must never list that workspace's clients. */
  it('drops a late reply from the previous workspace and reloads for the new one', async () => {
    const late = new Subject<ClientOverviewView>();
    let calls = 0;
    const { host, harness, tenantId } = await render({
      getOverview: () => (++calls === 1 ? late : of(clientListView({ clients: [] }))),
    });

    tenantId.set('tenant-2');
    await settle(harness.fixture);
    late.next(clientListView());
    late.complete();
    await settle(harness.fixture);

    expect(names(host)).toEqual([]);
    expect(host.textContent).toContain('No clients yet');
  });

  /** ADR 0027: the owner switches between current and former clients; a coach has one list. */
  it('offers the former-clients list to the owner only', async () => {
    const { host } = await render({ isOwner: true });
    const links = Array.from(host.querySelectorAll('app-section-nav a')).map((link) => ({
      text: link.textContent?.trim(),
      href: link.getAttribute('href'),
    }));
    expect(links).toEqual([
      { text: 'Current clients', href: '/clients' },
      { text: 'Former clients', href: '/clients/former' },
    ]);

    TestBed.resetTestingModule();
    const coach = await render();
    expect(coach.host.querySelector('app-section-nav')).toBeNull();
  });

  it('lists former clients with when, how and why coaching ended', async () => {
    const { host, listApi, formerApi } = await render({ url: '/clients/former', isOwner: true });

    expect(formerApi.getFormerClients).toHaveBeenCalledTimes(1);
    expect(listApi.getOverview).not.toHaveBeenCalled();
    expect(host.querySelector('h1')?.textContent).toContain('Former clients');
    const omar = row(host, 'Omar Nasr');
    expect(squash(omar.querySelector('.goal')?.textContent)).toBe(
      'Left by client · Sun 20 Sep 2026',
    );
    expect(omar.querySelector('.reason')?.textContent).toContain(
      'Followed his coach to another gym',
    );
    expect(query<HTMLAnchorElement>(omar, 'a.name').getAttribute('href')).toBe('/clients/client-9');
    expect(host.querySelector('.chips')).toBeNull();
  });

  it('says the day coaching ended on the workspace’s calendar, not the device’s (audit WEB-17)', async () => {
    const { host } = await render({
      url: '/clients/former',
      isOwner: true,
      timeZone: 'America/Los_Angeles',
      // 03:00 UTC on Monday is still Sunday evening in the workspace.
      getFormerClients: () => of([{ ...OMAR, releasedAtUtc: '2026-09-21T03:00:00Z' }]),
    });

    expect(squash(row(host, 'Omar Nasr').querySelector('.goal')?.textContent)).toBe(
      'Left by client · Sun 20 Sep 2026',
    );
  });

  it('reads Former clients once while the workspace’s calendar is first read (review of A15a)', async () => {
    // The real calendar reads its signals before it waits, and sets them once the workspace answers.
    const resolved = signal<string | null>(null);
    const calendar = {
      timeZone: computed(() => resolved()),
      resolveToday: () => {
        resolved();
        return Promise.resolve().then(() => {
          resolved.set('Asia/Beirut');
          return '2026-10-01';
        });
      },
    };
    const { host, formerApi } = await render({ url: '/clients/former', isOwner: true, calendar });

    expect(formerApi.getFormerClients).toHaveBeenCalledTimes(1);
    expect(squash(row(host, 'Omar Nasr').querySelector('.goal')?.textContent)).toBe(
      'Left by client · Sun 20 Sep 2026',
    );
  });

  it('tells a coach who opens Former clients whose list it is, with a way back', async () => {
    const { host } = await render({
      url: '/clients/former',
      getFormerClients: () => throwError(() => new HttpErrorResponse({ status: 403, error: null })),
    });

    // It was "Clients could not be loaded. Check your connection and try again." (audit UIQ-2).
    expect(squash(query(host, '[role="alert"]').textContent)).toBe(
      'Only the owner sees former clients.',
    );
    expect(query<HTMLAnchorElement>(host, '.load-failed a').getAttribute('href')).toBe('/clients');
    expect(query(host, '.load-failed a').textContent?.trim()).toBe('See your clients');
    expect(host.querySelector('.load-failed button')).toBeNull();
  });

  describe('W14: the chips crossfade the rows', () => {
    interface Transition {
      finished: Promise<void>;
    }
    /** A browser with view transitions: the update runs at once and `finished` follows it. */
    function viewTransitions() {
      let scoped: boolean | null = null;
      const start = vi.fn((update: () => Promise<void>): Transition => {
        scoped = document.documentElement.classList.contains('tb-rows-swap');
        const done = update();
        return { finished: done };
      });
      Object.defineProperty(document, 'startViewTransition', {
        configurable: true,
        writable: true,
        value: start,
      });
      return { start, scoped: () => scoped };
    }

    afterEach(() => {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      document.documentElement.classList.remove('tb-rows-swap');
    });

    it('runs a chip inside a view transition scoped by a class on <html>, where motion is allowed', async () => {
      const browser = viewTransitions();
      const { host, harness } = await render({ motion: fakeMotion({ allowed: true }) });
      expect(host.querySelector('.panel.tb-client-rows')).not.toBeNull();

      tick(host, 'Ending soon');
      await settle(harness.fixture);

      expect(browser.start).toHaveBeenCalledTimes(1);
      expect(browser.scoped()).toBe(true);
      expect(names(host)).toEqual(['Rita Daher', 'Sara Mansour']);
      await vi.waitFor(() =>
        expect(document.documentElement.classList.contains('tb-rows-swap')).toBe(false),
      );
      // The owner's coach chip (B3a) crossfades the rows the same way.
    });

    it('swaps the rows at once where motion is not allowed, or the browser has no transitions', async () => {
      const browser = viewTransitions();
      const still = await render({ motion: fakeMotion({ allowed: false }) });
      tick(still.host, 'Ending soon');
      await settle(still.harness.fixture);
      expect(browser.start).not.toHaveBeenCalled();
      expect(names(still.host)).toEqual(['Rita Daher', 'Sara Mansour']);
      expect(document.documentElement.classList.contains('tb-rows-swap')).toBe(false);

      delete (document as { startViewTransition?: unknown }).startViewTransition;
      TestBed.resetTestingModule();
      const older = await render({ motion: fakeMotion({ allowed: true }) });
      tick(older.host, 'Paused');
      await settle(older.harness.fixture);
      expect(names(older.host)).toHaveLength(1);
    });
  });
});
