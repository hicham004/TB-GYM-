import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile, CurrentUser, TenantMembership } from '../../core/api/api.models';
import type { OwnCoachLineView } from '../../core/api/generated';
import { TB_GYM_COACH_SEES } from '../../core/client-self/trainee-words';
import { AuthStore } from '../../core/auth/auth.store';
import { SessionActions } from '../../core/auth/session-actions';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { WorkspaceBrandStore } from '../../core/theme/workspace-brand.store';
import { spaceMark } from '../../shell/initials';
import { click, press, settle } from '../../../testing/dom';
import { keepFasting, keptFasting } from '../../../testing/fasting';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { HOUSE_NAME } from '../../../testing/platform-admin-fixtures';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import { ClientAccount } from './client-account';
import { HousePlansApi } from './house-plans-api';
import type { HouseContact, HousePlans } from './house-plans.models';

// `/api/tenants` orders by workspace name, so the selected workspace is deliberately not the first.
const ALPHA = {
  tenantId: 'tenant-alpha',
  tenantName: 'Alpha Strength',
  role: 'Client',
} as TenantMembership;
const ATLAS = {
  tenantId: 'tenant-atlas',
  tenantName: 'Atlas Performance',
  role: 'Client',
} as TenantMembership;
/** TB Gym's own space, the house, where a trainee coaches themselves (notes plan N9a2). */
const HOUSE = {
  tenantId: 'tenant-house',
  tenantName: HOUSE_NAME,
  role: 'Client',
  isHouse: true,
} as TenantMembership;

const MAYA = {
  id: 'maya',
  displayName: 'Maya Rahman',
  email: 'maya@example.test',
  roles: [] as string[],
  preferredThemeMode: 'system',
  preferredWeightUnit: 'Kilogram',
  weightUnitChosen: false,
} as CurrentUser;

async function render(
  options: {
    memberships?: TenantMembership[];
    /** The workspace open now; Atlas Performance unless a test says otherwise. */
    selected?: string;
    roles?: string[];
    /**
     * The client's own profile: a coach's client unless a test says otherwise, or the answer a test
     * sends itself (notes plan N9a2).
     */
    self?: 'trainee' | 'max' | 'unreadable' | Subject<ClientSelfProfile> | ClientSelfProfile;
    /** 'waiting': no coach for now (N9d1b), the server's 404; 'forbidden' its 403. */
    coach?: 'Lea Haddad' | 'unreadable' | 'waiting' | 'forbidden';
    /** The server's word on the coach's Founding coach badge (notes plan N3b); left out when undefined. */
    founding?: boolean;
    /** The coach's certificate lines the server shows this client (notes plan N4b); left out when undefined. */
    lines?: readonly OwnCoachLineView[];
    messaging?: 'Granted' | 'NoEntitlement';
    /** The open space's logo, once granted (V3). */
    logoUrl?: string;
    updateWeightUnit?: (unit: CurrentUser['preferredWeightUnit']) => Promise<void>;
    updateThemeMode?: (mode: CurrentUser['preferredThemeMode']) => Promise<void>;
    /** The unit the account chose (T4a); none unless a test says so, kilograms being only the default. */
    chosenUnit?: CurrentUser['preferredWeightUnit'];
    /** The account's name; Maya Rahman unless a test says otherwise. */
    displayName?: string;
    /**
     * TB Gym's WhatsApp as the house's plans read sends it to Me's row (CX30): none unless a test says so,
     * 'fails' a read that fails, or a read a test answers itself.
     */
    houseContact?: HouseContact | null | 'fails' | Subject<HousePlans>;
  } = {},
) {
  const user = signal<CurrentUser>({
    ...MAYA,
    ...(options.displayName === undefined ? {} : { displayName: options.displayName }),
    roles: options.roles ?? [],
    ...(options.chosenUnit
      ? { preferredWeightUnit: options.chosenUnit, weightUnitChosen: true }
      : {}),
  });
  const weightUnit = computed(() => user().preferredWeightUnit);
  const auth = {
    user,
    weightUnit,
    updateWeightUnit: vi.fn(async (unit: CurrentUser['preferredWeightUnit']) => {
      await options.updateWeightUnit?.(unit);
      // The server's answer: the unit saved, and chosen from now on (T4a).
      user.update((current) => ({ ...current, preferredWeightUnit: unit, weightUnitChosen: true }));
    }),
    updateThemeMode: vi.fn(async (mode: CurrentUser['preferredThemeMode']) => {
      await options.updateThemeMode?.(mode);
      user.update((current) => ({ ...current, preferredThemeMode: mode }));
    }),
  };
  const session = { switchWorkspace: vi.fn(), signOut: vi.fn().mockResolvedValue(undefined) };
  const selectedTenantId = signal(options.selected ?? 'tenant-atlas');
  const memberships = signal(options.memberships ?? [ATLAS]);
  // The brand store as it reads the open membership: its logo and its mark (V3).
  const brand = {
    logoUrl: signal(options.logoUrl ?? null),
    mark: computed(() =>
      spaceMark(memberships().find((item) => item.tenantId === selectedTenantId())),
    ),
    logoFailed: vi.fn(),
  };
  const api = {
    // Read before the coach's, which a trainee never asks for.
    getSelfProfile: vi.fn((): Observable<ClientSelfProfile> => {
      if (options.self instanceof Subject) return options.self;
      if (typeof options.self === 'object') return of(options.self);
      if (options.self === 'max') {
        // A trainee of the house whom Max coaches (N9c5a): still the house's, coached as a coach's client.
        return of(finishedProfile({ selfDirected: true, coachedByTheHouse: true }));
      }
      return options.self === 'unreadable'
        ? throwError(() => new Error('offline'))
        : of(
            finishedProfile({
              selfDirected: options.self === 'trainee',
              healthStepOpen: options.self !== 'trainee',
              // A trainee's plan is named on their card (CX03b2): Free, as a new trainee's is.
              ...(options.self === 'trainee' ? { houseTier: 'Free' as const } : {}),
            }),
          );
    }),
    getOwnCoach: vi.fn(() =>
      options.coach === 'unreadable'
        ? throwError(() => new Error('forbidden'))
        : options.coach === 'waiting' || options.coach === 'forbidden'
          ? throwError(
              () => new HttpErrorResponse({ status: options.coach === 'waiting' ? 404 : 403 }),
            )
          : of({
              name: 'Lea Haddad',
              ...(options.founding === undefined ? {} : { foundingCoach: options.founding }),
              ...(options.lines === undefined ? {} : { lines: options.lines }),
            }),
    ),
  };
  const housePlans = {
    plans: vi.fn((): Observable<HousePlans> => {
      const contact = options.houseContact;
      if (contact instanceof Subject) return contact;
      if (contact === 'fails') return throwError(() => new HttpErrorResponse({ status: 0 }));
      return of({ contact: contact ?? null } as HousePlans);
    }),
  };
  await TestBed.configureTestingModule({
    imports: [ClientAccount],
    providers: [
      provideRouter([]),
      { provide: HousePlansApi, useValue: housePlans },
      { provide: SessionActions, useValue: session },
      { provide: AuthStore, useValue: auth },
      { provide: ApiClient, useValue: api },
      {
        provide: ClientAccessStore,
        useValue: fakeClientAccess(
          options.messaging === 'NoEntitlement' ? { Messaging: 'NoEntitlement' } : {},
        ),
      },
      {
        provide: TenantStore,
        useValue: {
          memberships,
          selectedTenantId,
        },
      },
      { provide: WorkspaceBrandStore, useValue: brand },
      // The house's day "I'm fasting" is turned on from (CX38a), a day in Ramadan 1448.
      {
        provide: WorkspaceCalendar,
        useValue: { resolveToday: () => Promise.resolve('2027-02-20') },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ClientAccount);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    session,
    auth,
    api,
    housePlans,
    selectedTenantId,
  };
}

const radio = (host: HTMLElement, value: string) =>
  host.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;
const alert = (host: HTMLElement) => host.querySelector('[role="alert"]')?.textContent?.trim();
/** The line under Appearance, the first preference. */
const themeHint = (host: HTMLElement) =>
  host.querySelectorAll('.pref-hint')[0]?.textContent?.replace(/\s+/g, ' ').trim();
/** The line under Weights, the second preference. */
const unitHint = (host: HTMLElement) =>
  host.querySelectorAll('.pref-hint')[1]?.textContent?.replace(/\s+/g, ' ').trim();

describe('ClientAccount', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('names the account and links the screens that are about it', async () => {
    const { host } = await render();

    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Me');
    expect(host.querySelector('h2')?.textContent?.trim()).toBe('Maya Rahman');
    expect(host.textContent).toContain('maya@example.test');
    expect(host.querySelector('app-avatar')?.textContent?.trim()).toBe('MR');
    const links = [...host.querySelectorAll('.rows a')].map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/plan', '/profile', '/notifications/settings', '/account/security']);
    // Words true for anyone, coach or not (T3).
    expect(host.querySelector('a[href="/notifications/settings"] small')?.textContent?.trim()).toBe(
      'Emails about your plan and quiet hours',
    );
    // The weight history is reached from Progress, not from here.
    expect(host.querySelector('a[href="/progress"]')).toBeNull();
  });

  it('shows an Arabic name at the card’s start beside the email, with its two initials apart (CX07a)', async () => {
    const { host } = await render({ displayName: 'نور خليل' });

    const name = host.querySelector('h2#me-name')!;
    // The name keeps its own reading order in a bdi; the heading itself stays in the page's direction.
    expect(name.hasAttribute('dir')).toBe(false);
    expect(Array.from(name.children, (child) => child.tagName)).toEqual(['BDI']);
    expect(name.querySelector('bdi')?.textContent?.trim()).toBe('نور خليل');
    expect(host.querySelector('.email')?.getAttribute('dir')).toBe('auto');
    // A zero-width non-joiner keeps ن and خ two letters, not the joined نخ.
    expect(host.querySelector('.face')?.textContent?.trim()).toBe('ن‌خ');
  });

  it('shows a Latin name in a bdi as well, and its initials as before', async () => {
    const { host } = await render();

    const name = host.querySelector('h2#me-name')!;
    expect(name.hasAttribute('dir')).toBe(false);
    expect(name.querySelector('bdi')?.textContent?.trim()).toBe('Maya Rahman');
    expect(host.querySelector('.face')?.textContent?.trim()).toBe('MR');
  });

  it('says only what it means: no workspace, no system words', async () => {
    const { host } = await render({ memberships: [ALPHA, ATLAS] });

    expect(host.textContent).not.toMatch(/workspace|tenant|enrollment|account menu/i);
  });

  it('shows the coach as a link to the chat when messaging is in the plan', async () => {
    const { host, api } = await render();

    expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
    const coach = host.querySelector('a.coach');
    expect(coach?.getAttribute('href')).toBe('/messages');
    expect(coach?.textContent).toContain('Your coach');
    expect(coach?.textContent).toContain('Lea Haddad');
    expect(coach?.querySelector('app-avatar')?.textContent?.trim()).toBe('LH');
  });

  it('shows the coach as plain text when messaging is not in the plan', async () => {
    const { host } = await render({ messaging: 'NoEntitlement' });

    expect(host.querySelector('a.coach')).toBeNull();
    expect(host.querySelector('.coach')?.textContent).toContain('Lea Haddad');
  });

  it('leaves the coach line out, with no error, when the coach cannot be read', async () => {
    const { host } = await render({ coach: 'unreadable' });

    expect(host.querySelector('.coach')).toBeNull();
    expect(alert(host)).toBe('');
  });

  it('says a client waits for a new coach when they have none for now (N9d1b)', async () => {
    const { host } = await render({ coach: 'waiting' });

    const card = host.querySelector('[data-waiting-coach]')!;
    expect(card.matches('div.coach')).toBe(true);
    // Nothing to write to: not a link, no face, no Message.
    expect(host.querySelector('a.coach')).toBeNull();
    expect(card.querySelector('app-avatar')).toBeNull();
    expect(card.textContent).not.toContain('Message');
    expect((card.textContent ?? '').replace(/\s+/g, ' ').trim()).toBe(
      'Your coach, Waiting for a new coach. Your coaching space will tell you when you have one.',
    );
    expect(alert(host)).toBe('');
  });

  it('leaves the coach line out on a refusal, as before (N9d1b)', async () => {
    const { host } = await render({ coach: 'forbidden' });

    expect(host.querySelector('.coach')).toBeNull();
    expect(host.querySelector('[data-waiting-coach]')).toBeNull();
  });

  it('never says a trainee waits for a coach: their coach is never asked for', async () => {
    const { host, api } = await render({ self: 'trainee', coach: 'waiting' });

    expect(api.getOwnCoach).not.toHaveBeenCalled();
    expect(host.querySelector('[data-waiting-coach]')).toBeNull();
    expect(host.querySelector('[data-self-directed]')).not.toBeNull();
  });

  it('reads the coach again for another workspace, and never shows the old one meanwhile', async () => {
    const { fixture, host, api, selectedTenantId } = await render();
    expect(host.querySelector('.coach')).not.toBeNull();

    selectedTenantId.set('tenant-alpha');
    fixture.detectChanges();
    // Only the card's place is kept while the new coach is read (audit UIQ-5), never the old name.
    expect(host.querySelector('.coach:not(.coach--waiting)')).toBeNull();
    expect(host.querySelector('.coach--waiting')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.textContent).not.toContain('Lea Haddad');
    await settle(fixture);

    expect(api.getOwnCoach).toHaveBeenCalledTimes(2);
    expect(host.querySelector('.coach:not(.coach--waiting)')).not.toBeNull();
    expect(host.querySelector('.coach--waiting')).toBeNull();
  });

  describe('the coach’s Founding coach badge (notes plan N3b)', () => {
    const NEVER = /\b(verified|certified|qualified|licensed|approved)\b/i;
    const textOf = (element: Element | null | undefined) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

    it('shows the badge after the name and its line under it, inside the Message link', async () => {
      const { host } = await render({ founding: true });

      const coach = host.querySelector('a.coach')!;
      expect(coach.getAttribute('href')).toBe('/messages');
      const name = coach.querySelector('[data-founding-coach]')!;
      expect(textOf(name.querySelector('strong'))).toBe('Lea Haddad');
      const pill = name.querySelector('app-status-pill')!;
      expect(textOf(pill)).toBe('Founding coach');
      expect(pill.classList).toContain('success');
      expect(
        name.querySelector('strong')!.compareDocumentPosition(pill) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(textOf(coach.querySelector('.coach-founding'))).toBe(
        'One of the first coaches on TB Gym. Not a check of qualifications',
      );
      // What a screen reader hears, with the commas the card already puts between its parts.
      expect(textOf(coach.querySelector('.coach-text'))).toBe(
        'Your coach, Lea Haddad, Founding coach, One of the first coaches on TB Gym. Not a check of qualifications',
      );
      expect(coach.querySelector('app-avatar')?.textContent?.trim()).toBe('LH');
      expect(textOf(coach)).not.toMatch(NEVER);
    });

    it('shows the same on the plain card when messaging is not in the plan', async () => {
      const { host } = await render({ founding: true, messaging: 'NoEntitlement' });

      expect(host.querySelector('a.coach')).toBeNull();
      const coach = host.querySelector('.coach')!;
      expect(textOf(coach.querySelector('app-status-pill'))).toBe('Founding coach');
      expect(textOf(coach.querySelector('.coach-founding'))).toBe(
        'One of the first coaches on TB Gym. Not a check of qualifications',
      );
    });

    it('draws the card exactly as before when the server says no, or says nothing', async () => {
      for (const founding of [false, undefined]) {
        const { host } = await render({ founding });
        const text = host.querySelector('a.coach .coach-text')!;
        expect(Array.from(text.children, (child) => `${child.tagName}.${child.className}`)).toEqual(
          ['SPAN.coach-label', 'SPAN.tb-visually-hidden', 'STRONG.'],
        );
        expect(host.querySelector('app-status-pill')).toBeNull();
        expect(host.querySelector('.coach-founding')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('never carries one coach’s badge to the next while it is read', async () => {
      const { fixture, host, api, selectedTenantId } = await render({ founding: true });
      expect(host.querySelector('app-status-pill')).not.toBeNull();

      api.getOwnCoach.mockReturnValue(of({ name: 'Omar Saad', foundingCoach: false }));
      selectedTenantId.set('tenant-alpha');
      fixture.detectChanges();
      expect(host.querySelector('app-status-pill')).toBeNull();
      expect(host.querySelector('.coach--waiting app-status-pill')).toBeNull();
      await settle(fixture);

      expect(textOf(host.querySelector('.coach strong'))).toBe('Omar Saad');
      expect(host.querySelector('app-status-pill')).toBeNull();
    });
  });

  describe('the coach’s certificate lines (notes plan N4b)', () => {
    const NEVER = /\b(verified|certified|qualified|licensed|approved)\b/i;
    const textOf = (element: Element | null | undefined) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
    /** What a screen reader takes from an element: its text, without what is hidden from it. */
    const heard = (element: Element) => {
      const copy = element.cloneNode(true) as Element;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
      return textOf(copy);
    };
    const childrenOf = (element: Element) =>
      Array.from(element.children, (child) => `${child.tagName}.${child.className}`);
    const linesIn = (element: ParentNode) =>
      Array.from(element.querySelectorAll('[data-coach-line]'), (line) => textOf(line));

    // The server's order, oldest first: neither by their words nor by their days shown.
    const LINES: OwnCoachLineView[] = [
      {
        text: 'Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026',
        what: 'Owns Iron House gym in Hamra',
        shownOn: '2026-10-08',
      },
      {
        text: 'BSc Sport Science, AUB, shown to TB Gym on 1 Oct 2026',
        what: 'BSc Sport Science, AUB',
        shownOn: '2026-10-01',
      },
    ];

    it('shows each line under the coach’s name in the server’s order, in quiet text and nothing else', async () => {
      const { host } = await render({ lines: LINES });

      const coach = host.querySelector('a.coach')!;
      const text = coach.querySelector('.coach-text')!;
      expect(linesIn(coach)).toEqual(LINES.map((line) => line.text));
      // A card with lines may wrap at large text; a card without them stays as it was (below).
      expect(coach.classList.contains('coach--lines')).toBe(true);
      // Each line is a row of its own after the name, with the card's commas between its parts.
      expect(childrenOf(text)).toEqual([
        'SPAN.coach-label',
        'SPAN.tb-visually-hidden',
        'STRONG.',
        'SPAN.tb-visually-hidden',
        'SMALL.coach-line',
        'SPAN.tb-visually-hidden',
        'SMALL.coach-line',
      ]);
      for (const [index, line] of Array.from(
        text.querySelectorAll('[data-coach-line]'),
      ).entries()) {
        expect(childrenOf(line)).toEqual(['BDI.']);
        expect(textOf(line.querySelector('bdi'))).toBe(LINES[index].text);
      }
      // No pill, no icon and no count: the card's only pill is the badge's, and it is not shown.
      expect(coach.querySelector('app-status-pill')).toBeNull();
      expect(text.querySelector('app-icon, app-status-pill, app-tag, img, svg')).toBeNull();
      expect(heard(text)).toBe(
        'Your coach, Lea Haddad, Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026, BSc Sport Science, AUB, shown to TB Gym on 1 Oct 2026',
      );
      expect(heard(coach)).not.toMatch(NEVER);
    });

    it('keeps the card a link to Messages, with the lines inside it and in its name', async () => {
      const { host } = await render({ lines: LINES });

      const coach = host.querySelector<HTMLAnchorElement>('a.coach')!;
      expect(coach.getAttribute('href')).toBe('/messages');
      for (const line of Array.from(host.querySelectorAll('[data-coach-line]'))) {
        expect(coach.contains(line)).toBe(true);
      }
      // One link, nothing to press inside it.
      expect(coach.querySelector('a, button')).toBeNull();
      expect(heard(coach)).toBe(
        'Your coach, Lea Haddad, Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026, BSc Sport Science, AUB, shown to TB Gym on 1 Oct 2026, Message',
      );
    });

    it('lists every line the read carries, without folding any away', async () => {
      const many: OwnCoachLineView[] = [
        ...LINES,
        {
          text: 'Six years coaching, shown to TB Gym on 10 Aug 2026',
          what: 'Six years coaching',
          shownOn: '2026-08-10',
        },
        {
          text: 'NASM CPT, 2019, shown to TB Gym on 2 Oct 2026',
          what: 'NASM CPT, 2019',
          shownOn: '2026-10-02',
        },
      ];
      const { host } = await render({ lines: many });

      expect(linesIn(host)).toEqual(many.map((line) => line.text));
      expect(host.querySelector('.coach button, .coach details')).toBeNull();
    });

    it('shows the same lines on the plain card when messaging is not in the plan', async () => {
      const { host } = await render({ lines: LINES, messaging: 'NoEntitlement' });

      expect(host.querySelector('a.coach')).toBeNull();
      const coach = host.querySelector('div.coach')!;
      expect(linesIn(coach)).toEqual(LINES.map((line) => line.text));
      expect(coach.classList.contains('coach--lines')).toBe(true);
      expect(heard(coach)).toBe(
        'Your coach, Lea Haddad, Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026, BSc Sport Science, AUB, shown to TB Gym on 1 Oct 2026',
      );
    });

    it('puts the lines after the badge’s line when the coach shows the Founding coach badge too', async () => {
      const { host } = await render({ founding: true, lines: LINES });

      const text = host.querySelector('a.coach .coach-text')!;
      expect(childrenOf(text)).toEqual([
        'SPAN.coach-label',
        'SPAN.tb-visually-hidden',
        'SPAN.coach-name',
        'SPAN.tb-visually-hidden',
        'SMALL.coach-founding',
        'SPAN.tb-visually-hidden',
        'SMALL.coach-line',
        'SPAN.tb-visually-hidden',
        'SMALL.coach-line',
      ]);
      expect(host.querySelectorAll('app-status-pill')).toHaveLength(1);
      expect(heard(text)).toBe(
        'Your coach, Lea Haddad, Founding coach, One of the first coaches on TB Gym. Not a check of qualifications, Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026, BSc Sport Science, AUB, shown to TB Gym on 1 Oct 2026',
      );
    });

    it('draws the card exactly as before when the read carries no lines, or no lines field at all', async () => {
      for (const lines of [[], undefined]) {
        for (const founding of [false, undefined]) {
          const { host } = await render({ founding, lines });
          const text = host.querySelector('a.coach .coach-text')!;
          expect(childrenOf(text)).toEqual([
            'SPAN.coach-label',
            'SPAN.tb-visually-hidden',
            'STRONG.',
          ]);
          expect(heard(text)).toBe('Your coach, Lea Haddad');
          // The coach's card only: the account's own name above it sits in a bdi of its own (CX07a).
          expect(
            host.querySelector('a.coach')!.querySelector('[data-coach-line], .coach-line, bdi'),
          ).toBeNull();
          // No class of N4b's either, so no rule of N4b's reaches the card at any text size.
          expect(Array.from(host.querySelector('a.coach')!.classList)).toEqual(['coach']);
          TestBed.resetTestingModule();
        }
        // The badge's card is N3b's, with nothing after its line.
        const { host } = await render({ founding: true, lines });
        expect(childrenOf(host.querySelector('a.coach .coach-text')!)).toEqual([
          'SPAN.coach-label',
          'SPAN.tb-visually-hidden',
          'SPAN.coach-name',
          'SPAN.tb-visually-hidden',
          'SMALL.coach-founding',
        ]);
        expect(host.querySelector('[data-coach-line]')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('never carries one coach’s lines to the next while it is read, nor past a read that fails', async () => {
      const { fixture, host, api, selectedTenantId } = await render({ lines: LINES });
      expect(linesIn(host)).toHaveLength(2);

      const omar: OwnCoachLineView = {
        text: 'Coaches at Beirut Barbell since 2021, shown to TB Gym on 5 Nov 2026',
        what: 'Coaches at Beirut Barbell since 2021',
        shownOn: '2026-11-05',
      };
      api.getOwnCoach.mockReturnValue(
        of({ name: 'Omar Saad', foundingCoach: false, lines: [omar] }),
      );
      selectedTenantId.set('tenant-alpha');
      fixture.detectChanges();
      // Only the card's place is kept while the next coach is read, and it holds no line.
      expect(host.querySelector('[data-coach-line]')).toBeNull();
      expect(host.querySelector('.coach--waiting')).not.toBeNull();
      expect(host.textContent).not.toContain('Iron House');
      await settle(fixture);
      expect(textOf(host.querySelector('.coach strong'))).toBe('Omar Saad');
      expect(linesIn(host)).toEqual([omar.text]);

      // A coach who cannot be read leaves the card out, lines and all, and says nothing.
      api.getOwnCoach.mockReturnValue(throwError(() => new Error('forbidden')));
      selectedTenantId.set('tenant-atlas');
      await settle(fixture);
      expect(host.querySelector('.coach')).toBeNull();
      expect(host.querySelector('[data-coach-line]')).toBeNull();
      expect(host.textContent).not.toContain('Beirut Barbell');
      expect(alert(host)).toBe('');

      // And the next coach read draws only their own lines, none of the first two's.
      api.getOwnCoach.mockReturnValue(of({ name: 'Lea Haddad', foundingCoach: false, lines: [] }));
      selectedTenantId.set('tenant-alpha');
      await settle(fixture);
      expect(textOf(host.querySelector('.coach strong'))).toBe('Lea Haddad');
      expect(host.querySelector('[data-coach-line]')).toBeNull();
    });
  });

  it('offers no coach list to a client with one coach', async () => {
    const { host } = await render();
    expect(host.querySelector('#me-coaches')).toBeNull();
    expect(host.textContent).not.toContain('Where you train');
  });

  it('marks the open coach and switches to another through the shared path', async () => {
    const { fixture, host, session } = await render({ memberships: [ALPHA, ATLAS] });

    // Words true for anyone: a space may be a coach's or TB Gym's own (T3).
    expect(host.querySelector('#me-coaches')?.textContent?.trim()).toBe('Where you train');

    const current = host.querySelector('[aria-current="true"]');
    expect(current?.textContent).toContain('Atlas Performance');
    expect(current?.tagName).toBe('P');
    // The name a screen reader gives the button: its text, without the decorative initials.
    const other = [...host.querySelectorAll<HTMLButtonElement>('button.row')].find(
      (row) =>
        row.querySelector('.row-text')?.textContent?.replace(/\s+/g, ' ').trim() ===
        'Switch to Alpha Strength, Client',
    );
    expect(other).toBeDefined();
    other?.click();
    await settle(fixture);

    expect(session.switchWorkspace).toHaveBeenCalledWith('tenant-alpha');
  });

  it('marks TB Gym’s own space TB among the spaces, and a coach’s by its initials (V3)', async () => {
    // A coach's space named like the house is still marked by its initials: the server marks the house.
    const lookalike = { ...ALPHA, tenantName: HOUSE_NAME };
    const { host } = await render({ memberships: [lookalike, ATLAS, HOUSE] });

    const marks = [...host.querySelectorAll('.rows app-avatar')].map((avatar) =>
      avatar.textContent?.trim(),
    );
    expect(marks).toEqual(['TS', 'AP', 'TB']);
  });

  it('signs out through the shared sequence', async () => {
    const { fixture, host, session } = await render();

    press(host, 'Sign out');
    await settle(fixture);

    expect(session.signOut).toHaveBeenCalledTimes(1);
  });

  it('ends with the way to close the account, under Sign out and never as a link row', async () => {
    const { host } = await render();

    const signOut = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Sign out',
    );
    const close = host.querySelector('app-close-account [data-close-account]');
    expect(close?.textContent?.trim()).toBe('Close your TB Gym account');
    expect(
      signOut!.compareDocumentPosition(close!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says closing leaves TB Gym in TB Gym’s own space, and every coaching space elsewhere (CX03b2)', async () => {
    const lead = (host: HTMLElement) =>
      host.querySelector('app-close-account .close-lead')?.textContent?.replace(/\s+/g, ' ').trim();

    const house = await render({ self: 'trainee', memberships: [HOUSE], selected: HOUSE.tenantId });
    expect(lead(house.host)).toBe(
      'Leave TB Gym and any coach you have, and erase your details. You can’t undo this.',
    );
    TestBed.resetTestingModule();

    // A coach's space open, though the person is TB Gym's trainee too: the open space decides.
    const coached = await render({ memberships: [ATLAS, HOUSE], selected: ATLAS.tenantId });
    expect(lead(coached.host)).toBe(
      'Leave every coaching space and erase your details from TB Gym. You can’t undo this.',
    );
  });

  it('links platform billing and the legal documents only for a platform admin', async () => {
    const admin = await render({ roles: ['PlatformAdmin'] });
    expect(admin.host.querySelector('a[href="/admin/billing"]')).not.toBeNull();
    expect(admin.host.querySelector('a[href="/admin/legal"]')?.textContent?.trim()).toBe(
      'Legal documents',
    );
    TestBed.resetTestingModule();

    const client = await render();
    expect(client.host.querySelector('a[href="/admin/billing"]')).toBeNull();
    expect(client.host.querySelector('a[href="/admin/legal"]')).toBeNull();
  });

  it('links the coaches’ certificate record, after the legal documents, only for a platform admin', async () => {
    const admin = await render({ roles: ['PlatformAdmin'] });
    const coaches = admin.host.querySelector<HTMLAnchorElement>('a[href="/admin/coaches"]');
    expect(coaches?.querySelector('.row-text')?.textContent?.trim()).toBe('Coaches');
    expect(coaches?.querySelector('.row-icon app-icon')?.getAttribute('name')).toBe('team');
    const adminRows = Array.from(admin.host.querySelectorAll('a.row'))
      .map((row) => row.getAttribute('href'))
      .filter((href) => href?.startsWith('/admin/'));
    expect(adminRows).toEqual(['/admin/billing', '/admin/legal', '/admin/coaches', '/admin/house']);
    TestBed.resetTestingModule();

    const client = await render();
    expect(client.host.querySelector('a[href="/admin/coaches"]')).toBeNull();
  });

  it('links the House last, after Coaches, only for a platform admin (notes plan N9a2)', async () => {
    const admin = await render({ roles: ['PlatformAdmin'] });
    const house = admin.host.querySelector<HTMLAnchorElement>('a.row[href="/admin/house"]');
    expect(house?.querySelector('.row-text')?.textContent?.trim()).toBe('House');
    expect(house?.querySelector('.row-icon app-icon')?.getAttribute('name')).toBe('user');
    const rows = Array.from(admin.host.querySelectorAll('a.row'), (row) =>
      row.getAttribute('href'),
    );
    expect(rows.at(-1)).toBe('/admin/house');
    expect(rows.at(-2)).toBe('/admin/coaches');
    TestBed.resetTestingModule();

    const client = await render();
    expect(client.host.querySelector('a[href="/admin/house"]')).toBeNull();
  });

  describe('a trainee of TB Gym’s own space, who coaches themselves (notes plan N9a2)', () => {
    const textOf = (element: Element | null | undefined) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const inHouse = { self: 'trainee' as const, memberships: [HOUSE], selected: HOUSE.tenantId };

    it('reads the profile again on each visit, so a Max plan that ended meanwhile never reads as waiting (T3)', async () => {
      const { fixture, api } = await render({ ...inHouse, self: 'max' });
      expect(fixture.nativeElement.querySelector('[data-self-directed]')).toBeNull();
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);

      // Max ended while the app stayed open: the server now answers the coach read with 404.
      api.getSelfProfile.mockReturnValue(of(finishedProfile({ selfDirected: true })));
      api.getOwnCoach.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      fixture.destroy();
      const again = TestBed.createComponent(ClientAccount);
      await settle(again);
      const host = again.nativeElement as HTMLElement;

      expect(api.getSelfProfile).toHaveBeenCalledTimes(2);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-self-directed]')).not.toBeNull();
      expect(host.querySelector('[data-waiting-coach]')).toBeNull();
    });

    it('names their plan, never a coach nor the space, on a card that links nowhere (CX03b2)', async () => {
      const { host, api } = await render(inHouse);

      const card = host.querySelector('.coach')!;
      expect(card.matches('div.coach[data-self-directed]')).toBe(true);
      expect(host.querySelectorAll('.coach')).toHaveLength(1);
      expect(card.querySelector('a, button')).toBeNull();
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      // The space's mark stays (V3).
      expect(card.querySelector('app-avatar')?.textContent?.trim()).toBe('TB');
      // One line, the plan's name and its line: no "Self-directed" label and no space's name.
      expect(card.querySelector('.coach-label')).toBeNull();
      const plan = card.querySelector('.coach-text strong[data-house-tier]')!;
      expect(textOf(plan)).toBe('Free · training with TB Gym');
      expect(card.querySelectorAll('strong')).toHaveLength(1);
      // What a screen reader hears: the avatar is hidden from it.
      expect(textOf(card.querySelector('.coach-text'))).toBe('Free · training with TB Gym');
      expect(textOf(card)).not.toContain('Self-directed');
      expect(textOf(card)).not.toContain(HOUSE_NAME);
      // Who at TB Gym sees what they log (D6), in the card's quiet text after the plan.
      const sees = card.querySelector('[data-who-sees]')!;
      expect(textOf(sees)).toBe(TB_GYM_COACH_SEES);
      expect(textOf(sees)).toBe(
        'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.',
      );
      expect(sees.matches('.coach-line')).toBe(true);
      expect(sees.parentElement).toBe(card);
      expect(sees.previousElementSibling?.matches('.coach-text')).toBe(true);
      // The card wraps it under the space, as a coach's card wraps their lines.
      expect(card.classList.contains('coach--lines')).toBe(true);
      expect(card.querySelector('.coach-action')).toBeNull();
      expect(textOf(card)).not.toMatch(/your coach|message/i);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('names Pro by its name and line, never Pro+ (CX03b2)', async () => {
      const { host } = await render({
        ...inHouse,
        self: finishedProfile({ selfDirected: true, houseTier: 'ProPlus' }),
      });

      expect(textOf(host.querySelector('[data-self-directed] [data-house-tier]'))).toBe(
        'Pro · TB Gym’s programs and meal plans',
      );
      expect(host.textContent).not.toMatch(/Pro\+|ProPlus/);
    });

    it('says Training with TB Gym when no plan is named, as for a blocked trainee (CX03b2)', async () => {
      const blocked = await render({
        ...inHouse,
        self: finishedProfile({ selfDirected: true, houseTier: null }),
      });
      expect(textOf(blocked.host.querySelector('[data-self-directed] [data-house-tier]'))).toBe(
        'Training with TB Gym',
      );
      expect(textOf(blocked.host.querySelector('[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
      TestBed.resetTestingModule();

      const unnamed = await render({
        ...inHouse,
        self: finishedProfile({ selfDirected: true }),
      });
      expect(textOf(unnamed.host.querySelector('[data-self-directed] [data-house-tier]'))).toBe(
        'Training with TB Gym',
      );
    });

    it('shows the space’s logo on the card when it has one, as Today does (V3)', async () => {
      const { host, fixture, api } = await render({
        ...inHouse,
        logoUrl: '/api/media/logo-house/content',
      });

      const card = host.querySelector('.coach[data-self-directed]')!;
      expect(card.querySelector('app-avatar')).toBeNull();
      const logo = card.querySelector<HTMLImageElement>('.coach-logo img')!;
      expect(logo.getAttribute('src')).toBe('/api/media/logo-house/content');
      expect(logo.getAttribute('alt')).toBe('');
      expect(card.querySelector('.coach-logo')?.getAttribute('aria-hidden')).toBe('true');
      expect(textOf(card.querySelector('.coach-text'))).toBe('Free · training with TB Gym');
      logo.dispatchEvent(new Event('error'));
      await settle(fixture);
      expect(TestBed.inject(WorkspaceBrandStore).logoFailed).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('shows no Founding coach badge and no certificate lines, which are a coach’s', async () => {
      const line: OwnCoachLineView = {
        text: 'Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026',
        what: 'Owns Iron House gym in Hamra',
        shownOn: '2026-10-08',
      };
      const { host, api } = await render({ ...inHouse, founding: true, lines: [line] });

      expect(host.querySelector('[data-self-directed]')).not.toBeNull();
      expect(host.querySelector('app-status-pill')).toBeNull();
      expect(host.querySelector('.coach-founding, [data-founding-coach]')).toBeNull();
      expect(host.querySelector('[data-coach-line]')).toBeNull();
      expect(host.textContent).not.toContain('Founding coach');
      expect(host.textContent).not.toContain('Iron House');
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('keeps the card’s place while the profile is read, then names the plan', async () => {
      const self = new Subject<ClientSelfProfile>();
      const { fixture, host, api } = await render({ ...inHouse, self });

      expect(host.querySelector('.coach--waiting')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.coach:not(.coach--waiting)')).toBeNull();

      self.next(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' }));
      self.complete();
      await settle(fixture);

      expect(host.querySelector('.coach--waiting')).toBeNull();
      expect(textOf(host.querySelector('[data-self-directed] strong'))).toBe(
        'Pro · TB Gym’s programs and meal plans',
      );
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('draws no card, says nothing and asks for no coach when the profile cannot be read', async () => {
      const { host, api } = await render({ ...inHouse, self: 'unreadable' });

      expect(host.querySelector('.coach')).toBeNull();
      expect(host.querySelector('[data-who-sees]')).toBeNull();
      expect(host.textContent).not.toContain(TB_GYM_COACH_SEES);
      expect(alert(host)).toBe('');
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('reads a coach’s client as before: their profile first, then their coach', async () => {
      const { host, api } = await render();
      expect(host.querySelector('[data-who-sees]')).toBeNull();

      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(api.getSelfProfile.mock.invocationCallOrder[0]).toBeLessThan(
        api.getOwnCoach.mock.invocationCallOrder[0],
      );
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      expect(host.querySelector('a.coach')?.getAttribute('href')).toBe('/messages');
      expect(textOf(host.querySelector('a.coach .coach-label'))).toBe('Your coach');
    });

    it('reads each space again: from the house to a coach’s space and back', async () => {
      const { fixture, host, api, selectedTenantId } = await render({
        ...inHouse,
        memberships: [ATLAS, HOUSE],
      });
      expect(textOf(host.querySelector('[data-self-directed] strong'))).toBe(
        'Free · training with TB Gym',
      );

      // To the coach's space: the plan's card goes at once, and the coach is read there.
      api.getSelfProfile.mockReturnValue(of(finishedProfile()));
      selectedTenantId.set(ATLAS.tenantId);
      fixture.detectChanges();
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      expect(host.querySelector('.coach--waiting')).not.toBeNull();
      await settle(fixture);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(textOf(host.querySelector('a.coach strong'))).toBe('Lea Haddad');
      expect(host.querySelector('[data-self-directed]')).toBeNull();

      // Back to the house, now on Pro: the coach's card goes, and no coach is asked for there.
      api.getSelfProfile.mockReturnValue(
        of(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' })),
      );
      selectedTenantId.set(HOUSE.tenantId);
      fixture.detectChanges();
      expect(host.textContent).not.toContain('Lea Haddad');
      await settle(fixture);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(3);
      expect(api.getOwnCoach).toHaveBeenCalledTimes(1);
      expect(host.querySelector('a.coach')).toBeNull();
      expect(textOf(host.querySelector('[data-self-directed] strong'))).toBe(
        'Pro · TB Gym’s programs and meal plans',
      );
      expect(host.textContent).not.toContain('Lea Haddad');
    });
  });

  describe('a trainee of the house whom Max coaches (notes plan N9c5b)', () => {
    const textOf = (element: Element | null | undefined) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const onMax = { self: 'max' as const, memberships: [HOUSE], selected: HOUSE.tenantId };
    const profileHint = (host: HTMLElement) =>
      textOf(host.querySelector('a[href="/profile"] small'));
    const profileRow = (host: HTMLElement) =>
      textOf(host.querySelector('a[href="/profile"] strong'));

    it('reads their coach as a coach’s client does: the coach’s read, and Message', async () => {
      const { host, api } = await render(onMax);

      expect(api.getSelfProfile.mock.invocationCallOrder[0]).toBeLessThan(
        api.getOwnCoach.mock.invocationCallOrder[0],
      );
      expect(host.querySelector('[data-self-directed]')).toBeNull();
      const coach = host.querySelector('a.coach')!;
      expect(coach.getAttribute('href')).toBe('/messages');
      expect(textOf(coach.querySelector('.coach-label'))).toBe('Your coach');
      expect(textOf(coach.querySelector('.coach-text strong'))).toBe('Lea Haddad');
      expect(textOf(coach.querySelector('.coach-action'))).toBe('Message');
      expect(host.textContent).not.toContain('Self-directed');
      // Their coach's card, as a coach's client's: TB Gym's line is a self-directed trainee's.
      expect(host.querySelector('[data-who-sees]')).toBeNull();
    });

    it('shows the coach as plain text when messaging is not open to them', async () => {
      const { host } = await render({ ...onMax, messaging: 'NoEntitlement' });

      expect(host.querySelector('a.coach')).toBeNull();
      expect(textOf(host.querySelector('.coach .coach-text strong'))).toBe('Lea Haddad');
      expect(host.querySelector('[data-self-directed]')).toBeNull();
    });

    it('waits for a new coach in N9d2’s words when the coach’s read answers 404', async () => {
      const { host } = await render({ ...onMax, coach: 'waiting' });

      const card = host.querySelector('[data-waiting-coach]')!;
      expect(textOf(card)).toBe(
        'Your coach, Waiting for a new coach. Your coaching space will tell you when you have one.',
      );
      expect(host.querySelector('a.coach, [data-self-directed]')).toBeNull();
    });

    it('keeps a Free trainee’s card: their plan, never a coach, and no coach read', async () => {
      const { host, api } = await render({
        self: finishedProfile({ selfDirected: true, coachedByTheHouse: false, houseTier: 'Free' }),
        memberships: [HOUSE],
        selected: HOUSE.tenantId,
      });

      expect(textOf(host.querySelector('[data-self-directed] .coach-text'))).toBe(
        'Free · training with TB Gym',
      );
      expect(api.getOwnCoach).not.toHaveBeenCalled();
    });

    it('keeps the coach’s card on Max, with no plan named on it (CX03b2)', async () => {
      const { host } = await render({
        self: finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'Max' }),
        memberships: [HOUSE],
        selected: HOUSE.tenantId,
      });

      expect(textOf(host.querySelector('a.coach .coach-text strong'))).toBe('Lea Haddad');
      expect(host.querySelector('[data-self-directed], [data-house-tier]')).toBeNull();
      expect(host.textContent).not.toContain('coached by TB Gym');
    });

    it('names the row Your answers for a trainee off Max, and My profile on Max and for a coach’s client (CX13b2)', async () => {
      const free = await render({
        self: 'trainee',
        memberships: [HOUSE],
        selected: HOUSE.tenantId,
      });
      expect(profileRow(free.host)).toBe('Your answers');
      expect(profileHint(free.host)).toBe('What you told TB Gym, and your details');
      expect(free.host.querySelector('a[href="/profile"]')).not.toBeNull();
      TestBed.resetTestingModule();

      const max = await render({
        self: finishedProfile({
          selfDirected: true,
          coachedByTheHouse: true,
          healthStepOpen: true,
        }),
        memberships: [HOUSE],
        selected: HOUSE.tenantId,
      });
      expect(profileRow(max.host)).toBe('My profile');
      expect(profileHint(max.host)).toBe('Your goals, health details and contact info');
      TestBed.resetTestingModule();

      const client = await render();
      expect(profileRow(client.host)).toBe('My profile');
      expect(profileHint(client.host)).toBe('Your goals, health details and contact info');
    });

    it('names My profile with health details while the profile is read, or when it cannot be', async () => {
      const self = new Subject<ClientSelfProfile>();
      const reading = await render({ self, memberships: [HOUSE], selected: HOUSE.tenantId });
      expect(profileRow(reading.host)).toBe('My profile');
      expect(profileHint(reading.host)).toBe('Your goals, health details and contact info');

      self.next(finishedProfile({ selfDirected: true, healthStepOpen: false }));
      self.complete();
      await settle(reading.fixture);
      expect(profileRow(reading.host)).toBe('Your answers');
      expect(profileHint(reading.host)).toBe('What you told TB Gym, and your details');
      TestBed.resetTestingModule();

      const unreadable = await render({ self: 'unreadable' });
      expect(profileRow(unreadable.host)).toBe('My profile');
      expect(profileHint(unreadable.host)).toBe('Your goals, health details and contact info');
    });

    it('names the plan page Membership for a self-directed person, Max included, and My plan otherwise (CX02b)', async () => {
      const planRow = (host: HTMLElement) =>
        host.querySelector('a[href="/plan"] strong')?.textContent?.trim();
      const trainee = await render({ self: 'trainee' });
      expect(planRow(trainee.host)).toBe('Membership');
      expect(trainee.host.querySelector('a[href="/plan"] small')?.textContent?.trim()).toBe(
        'What’s included and your dates',
      );
      TestBed.resetTestingModule();

      const max = await render({ self: 'max' });
      expect(planRow(max.host)).toBe('Membership');
      TestBed.resetTestingModule();

      const client = await render();
      expect(planRow(client.host)).toBe('My plan');
      TestBed.resetTestingModule();

      // While the profile is read, or when it cannot be, the row says what is true for anyone.
      const self = new Subject<ClientSelfProfile>();
      const reading = await render({ self });
      expect(planRow(reading.host)).toBe('My plan');
      self.next(finishedProfile({ selfDirected: true }));
      self.complete();
      await settle(reading.fixture);
      expect(planRow(reading.host)).toBe('Membership');
      TestBed.resetTestingModule();

      const unreadable = await render({ self: 'unreadable' });
      expect(planRow(unreadable.host)).toBe('My plan');
    });

    it('ends Account with Get help in TB Gym’s own space alone, before a platform admin’s rows (CX17b1)', async () => {
      const rows = (host: HTMLElement) =>
        Array.from(
          host.querySelectorAll('section[aria-labelledby="me-account"] a.row strong'),
          (row) => textOf(row),
        );
      for (const self of ['trainee', 'max'] as const) {
        const { host } = await render({
          self,
          memberships: [HOUSE],
          selected: HOUSE.tenantId,
          roles: ['PlatformAdmin'],
        });
        const help = host.querySelector<HTMLAnchorElement>('a[data-get-help]')!;
        expect(help.getAttribute('href')).toBe('/get-help');
        expect(textOf(help.querySelector('small'))).toBe(
          'If food or training feels out of control',
        );
        expect(help.querySelector('app-icon')?.getAttribute('name')).toBe('info');
        expect(rows(host).indexOf('Get help')).toBe(
          rows(host).indexOf('Password and security') + 1,
        );
        expect(rows(host).indexOf('Get help')).toBeLessThan(rows(host).indexOf('Platform billing'));
        TestBed.resetTestingModule();
      }

      // A coach's client's Me does not change, even in a space of theirs that is not the house.
      const client = await render();
      expect(client.host.querySelector('[data-get-help]')).toBeNull();
      expect(rows(client.host)).not.toContain('Get help');
    });

    it('names My profile with health details again in another space, once the house is left', async () => {
      const { fixture, host, api, selectedTenantId } = await render({
        self: 'trainee',
        memberships: [ATLAS, HOUSE],
        selected: HOUSE.tenantId,
      });
      expect(profileRow(host)).toBe('Your answers');

      api.getSelfProfile.mockReturnValue(of(finishedProfile()));
      selectedTenantId.set(ATLAS.tenantId);
      fixture.detectChanges();
      expect(profileRow(host)).toBe('My profile');
      expect(profileHint(host)).toBe('Your goals, health details and contact info');
      await settle(fixture);
      expect(profileRow(host)).toBe('My profile');
      expect(profileHint(host)).toBe('Your goals, health details and contact info');
    });
  });
});

describe('ClientAccount preferences', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows what the account has saved', async () => {
    const { host } = await render({ chosenUnit: 'Kilogram' });

    expect(radio(host, 'system').checked).toBe(true);
    expect(radio(host, 'Kilogram').checked).toBe(true);
    expect(host.querySelector('fieldset legend')?.textContent).toBe('Appearance');
    // A laptop reads it too, so it names no phone alone (trainee fix plan CX09).
    expect(themeHint(host)).toBe(
      'Device follows the light or dark setting of this phone or computer.',
    );
  });

  it('names the unit Weights and says it is where body weight and lifting weights start (T4b)', async () => {
    const { host } = await render({ chosenUnit: 'Pound' });

    const legends = Array.from(host.querySelectorAll('fieldset legend'), (legend) =>
      legend.textContent?.trim(),
    );
    expect(legends).toEqual(['Appearance', 'Weights']);
    expect(radio(host, 'Pound').checked).toBe(true);
    expect(unitHint(host)).toBe(
      'Body weight and lifting weights start in this unit. You can switch inside a workout.',
    );
    expect(host.textContent).not.toContain('Body weight:');
  });

  /** Kilograms are only the default nobody chose (T4a): Me shows neither until one is (CLI-017, CX01). */
  describe('while the account never chose a unit', () => {
    it('picks neither and says so to a coach’s client', async () => {
      const { host } = await render();

      expect(radio(host, 'Kilogram').checked).toBe(false);
      expect(radio(host, 'Pound').checked).toBe(false);
      expect(unitHint(host)).toBe('Not chosen yet');
    });

    it('tells a trainee of the house it is asked at their first weighted set', async () => {
      const { host } = await render({ self: 'trainee' });

      expect(radio(host, 'Kilogram').checked).toBe(false);
      expect(radio(host, 'Pound').checked).toBe(false);
      expect(unitHint(host)).toBe('Not chosen yet · asked at your first weighted set');
    });

    it('says only “Not chosen yet” to a trainee Max coaches, who reads as a coach’s client', async () => {
      const { host } = await render({ self: 'max' });

      expect(unitHint(host)).toBe('Not chosen yet');
    });

    it('sends a first tap on kg, which the screen used to show as picked, and then reads it as chosen', async () => {
      const { fixture, host, auth } = await render({ self: 'trainee' });

      click(host, 'input[value="Kilogram"]');
      await settle(fixture);

      expect(auth.updateWeightUnit).toHaveBeenCalledExactlyOnceWith('Kilogram');
      expect(radio(host, 'Kilogram').checked).toBe(true);
      expect(unitHint(host)).toBe(
        'Body weight and lifting weights start in this unit. You can switch inside a workout.',
      );

      // Once chosen, a tap on the unit already picked sends nothing.
      click(host, 'input[value="Kilogram"]');
      await settle(fixture);
      expect(auth.updateWeightUnit).toHaveBeenCalledTimes(1);
    });

    it('goes back to neither, and says so, when the first pick is refused', async () => {
      const { fixture, host } = await render({
        self: 'trainee',
        updateWeightUnit: () => Promise.reject(new Error('refused')),
      });

      click(host, 'input[value="Pound"]');
      await settle(fixture);

      expect(radio(host, 'Kilogram').checked).toBe(false);
      expect(radio(host, 'Pound').checked).toBe(false);
      expect(alert(host)).toBe('Couldn’t save your choice. Try again.');
      expect(unitHint(host)).toBe('Not chosen yet · asked at your first weighted set');
    });
  });

  it('saves the weight unit as it is chosen', async () => {
    const { fixture, host, auth } = await render();

    click(host, 'input[value="Pound"]');
    await settle(fixture);

    expect(auth.updateWeightUnit).toHaveBeenCalledWith('Pound');
    expect(radio(host, 'Pound').checked).toBe(true);
    expect(alert(host)).toBe('');
  });

  it('saves light or dark as it is chosen', async () => {
    const { fixture, host, auth } = await render();

    click(host, 'input[value="dark"]');
    await settle(fixture);

    expect(auth.updateThemeMode).toHaveBeenCalledWith('dark');
    expect(radio(host, 'dark').checked).toBe(true);
  });

  it('shows a choice at once, before the account has answered', async () => {
    let answer!: () => void;
    const { fixture, host } = await render({
      updateWeightUnit: () => new Promise<void>((resolve) => (answer = resolve)),
    });

    click(host, 'input[value="Pound"]');
    await settle(fixture);
    expect(radio(host, 'Pound').checked).toBe(true);

    answer();
    await settle(fixture);
    expect(radio(host, 'Pound').checked).toBe(true);
  });

  it('puts the control back where the account has it, and says so, when a save is refused', async () => {
    const { fixture, host } = await render({
      chosenUnit: 'Kilogram',
      updateWeightUnit: () => Promise.reject(new Error('refused')),
    });

    click(host, 'input[value="Pound"]');
    await settle(fixture);

    expect(radio(host, 'Kilogram').checked).toBe(true);
    expect(radio(host, 'Pound').checked).toBe(false);
    expect(alert(host)).toBe('Couldn’t save your choice. Try again.');
  });

  it('clears the message when the next save works', async () => {
    let refuse = true;
    const { fixture, host } = await render({
      updateWeightUnit: () => (refuse ? Promise.reject(new Error('refused')) : Promise.resolve()),
    });
    click(host, 'input[value="Pound"]');
    await settle(fixture);
    expect(alert(host)).not.toBe('');

    refuse = false;
    click(host, 'input[value="Pound"]');
    await settle(fixture);

    expect(alert(host)).toBe('');
    expect(radio(host, 'Pound').checked).toBe(true);
  });

  it('keeps the latest choice on screen while an earlier save of the same setting is still answering', async () => {
    const answers: (() => void)[] = [];
    const { fixture, host, auth } = await render({
      updateThemeMode: () => new Promise<void>((resolve) => answers.push(resolve)),
    });

    click(host, 'input[value="dark"]');
    await settle(fixture);
    click(host, 'input[value="light"]');
    await settle(fixture);
    expect(radio(host, 'light').checked).toBe(true);

    // The first answer lands, so the account says dark; the screen has moved on to light.
    answers[0]();
    await settle(fixture);
    expect(radio(host, 'light').checked).toBe(true);
    expect(radio(host, 'dark').checked).toBe(false);

    answers[1]();
    await settle(fixture);
    expect(radio(host, 'light').checked).toBe(true);
    expect(auth.updateThemeMode.mock.calls.map(([mode]) => mode)).toEqual(['dark', 'light']);
  });

  it('saves a choice that undoes the one before it, even though the account has not changed yet', async () => {
    const answers: (() => void)[] = [];
    const { fixture, host, auth } = await render({
      updateWeightUnit: () => new Promise<void>((resolve) => answers.push(resolve)),
    });

    click(host, 'input[value="Pound"]');
    await settle(fixture);
    click(host, 'input[value="Kilogram"]');
    await settle(fixture);

    expect(auth.updateWeightUnit.mock.calls.map(([unit]) => unit)).toEqual(['Pound', 'Kilogram']);
    answers.forEach((answer) => answer());
    await settle(fixture);
    expect(radio(host, 'Kilogram').checked).toBe(true);
  });

  it('does not let a refused save undo a later choice that is still on its way', async () => {
    const answers: { ok: () => void; fail: () => void }[] = [];
    const { fixture, host } = await render({
      updateThemeMode: () =>
        new Promise<void>((resolve, reject) =>
          answers.push({ ok: resolve, fail: () => reject(new Error('refused')) }),
        ),
    });

    click(host, 'input[value="dark"]');
    await settle(fixture);
    click(host, 'input[value="light"]');
    await settle(fixture);

    answers[0].fail();
    await settle(fixture);
    expect(radio(host, 'light').checked).toBe(true);
    expect(alert(host)).toBe('Couldn’t save your choice. Try again.');

    answers[1].ok();
    await settle(fixture);
    expect(radio(host, 'light').checked).toBe(true);
  });

  it('does not let the answer to one setting move a choice of the other that is still on its way', async () => {
    let answerTheme!: () => void;
    const { fixture, host } = await render({
      updateThemeMode: () => new Promise<void>((resolve) => (answerTheme = resolve)),
    });

    click(host, 'input[value="dark"]');
    await settle(fixture);
    click(host, 'input[value="Pound"]');
    await settle(fixture);
    // The unit is saved only after the theme answers; meanwhile the theme choice must stand.
    expect(radio(host, 'dark').checked).toBe(true);
    expect(radio(host, 'Pound').checked).toBe(true);

    answerTheme();
    await settle(fixture);
    expect(radio(host, 'dark').checked).toBe(true);
    expect(radio(host, 'Pound').checked).toBe(true);
  });
});

describe('ClientAccount: “I’m fasting” (the trainee fix plan’s CX38a item 2)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  const inHouse = { memberships: [HOUSE], selected: HOUSE.tenantId };
  const textOf = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const box = (host: HTMLElement) =>
    host.querySelector<HTMLInputElement>('app-fasting-switch input[type="checkbox"]');
  const HINT =
    'Today suggests when to train around iftar, and to keep your first week lighter. Kept only on this phone: signing out turns it off.';

  it('gives a trainee of TB Gym’s own space, Max included, the box after Weights, unticked, with its hint', async () => {
    for (const self of ['trainee', 'max'] as const) {
      const { host } = await render({ ...inHouse, self });

      const input = box(host)!;
      expect(input, self).not.toBeNull();
      expect(input.checked).toBe(false);
      const label = host.querySelector(`label[for="${input.id}"]`);
      expect(textOf(label)).toBe('I’m fasting');
      const hint = host.querySelector(`#${input.getAttribute('aria-describedby')}`);
      expect(textOf(hint)).toBe(HINT);
      // A preference of its own after Appearance and Weights, inside the preferences' card.
      const weights = host.querySelectorAll('.prefs > .pref')[1];
      const fasting = host.querySelector('app-fasting-switch')!;
      expect(fasting.parentElement!.classList).toContain('prefs');
      expect(
        weights.compareDocumentPosition(fasting) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(host.querySelector('[data-fasting-lines]')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('gives no box to a coach’s client, nor while the profile cannot be read', async () => {
    const coached = await render();
    expect(coached.host.querySelector('app-fasting-switch')).toBeNull();
    TestBed.resetTestingModule();

    const unknown = await render({ ...inHouse, self: 'unreadable' });
    expect(unknown.host.querySelector('app-fasting-switch')).toBeNull();
  });

  it('saves at once on this phone alone, then shows the two lines and the sources; unticked, they go', async () => {
    const { fixture, host, auth, api } = await render({ ...inHouse, self: 'trainee' });
    const reads = api.getSelfProfile.mock.calls.length + api.getOwnCoach.mock.calls.length;

    box(host)!.click();
    await settle(fixture);

    expect(keptFasting('maya')).toBe('2027-02-20');
    expect(box(host)!.checked).toBe(true);
    const lines = Array.from(host.querySelectorAll('[data-fasting-lines] p'), textOf);
    expect(lines).toEqual([
      'Have diabetes, or take medicine for blood sugar or blood pressure? Ask your doctor before training while fasting.',
      'Feel faint, shaky or confused? Stop training at once.',
      'Sources: Aspetar’s Ramadan guidelines (opens in a new tab) · The British Dietetic Association (opens in a new tab)',
    ]);
    const links = Array.from(host.querySelectorAll<HTMLAnchorElement>('[data-fasting-sources] a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://pubmed.ncbi.nlm.nih.gov/37682254/',
      'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    // Text, not alerts.
    expect(
      host.querySelector('[data-fasting-lines] [role], [data-fasting-lines] [aria-live]'),
    ).toBeNull();
    // Nothing goes to the account or the server.
    expect(auth.updateThemeMode).not.toHaveBeenCalled();
    expect(auth.updateWeightUnit).not.toHaveBeenCalled();
    expect(api.getSelfProfile.mock.calls.length + api.getOwnCoach.mock.calls.length).toBe(reads);

    box(host)!.click();
    await settle(fixture);
    expect(keptFasting('maya')).toBe('off');
    expect(box(host)!.checked).toBe(false);
    expect(host.querySelector('[data-fasting-lines]')).toBeNull();
  });

  it('shows the box ticked when this phone keeps it on', async () => {
    keepFasting('maya', { since: '2027-02-12' });
    const { host } = await render({ ...inHouse, self: 'max' });

    expect(box(host)!.checked).toBe(true);
    expect(host.querySelector('[data-fasting-lines]')).not.toBeNull();
  });
});

describe('ClientAccount: TB Gym’s WhatsApp (the trainee fix plan’s CX30)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const inHouse = { memberships: [HOUSE], selected: HOUSE.tenantId };
  const textOf = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const HOURS = 'Mon to Sat, 9:00 to 18:00';
  const CONTACT: HouseContact = {
    number: '+96170123456',
    href: 'https://wa.me/96170123456',
    hours: HOURS,
  };
  const MEMBERSHIP =
    'Hi TB Gym, I have a question about my membership.\n\nPlease don’t send health details on WhatsApp.';
  const item = (host: HTMLElement) => host.querySelector<HTMLLIElement>('li[data-whatsapp-item]');

  it('gives a trainee of TB Gym’s own space, Max included, a row under Membership that opens a chat', async () => {
    for (const self of ['trainee', 'max'] as const) {
      const { fixture, host, housePlans } = await render({
        ...inHouse,
        self,
        houseContact: CONTACT,
      });
      // The row is a lazy part of its own, drawn once its read answers.
      await settle(fixture);

      const li = item(host)!;
      expect(li.hidden, self).toBe(false);
      // Right under Membership, in Account's list.
      expect(li.previousElementSibling?.querySelector('a[href="/plan"]')).not.toBeNull();
      expect(li.closest('section[aria-labelledby="me-account"]')).not.toBeNull();
      const row = li.querySelector<HTMLAnchorElement>('a.row[data-whatsapp-row]')!;
      expect(textOf(row.querySelector('strong'))).toBe('Questions about your plan or paying?');
      expect(textOf(row.querySelector('small'))).toBe(`WhatsApp TB Gym at +96170123456 · ${HOURS}`);
      // Its name says it all, the new tab too.
      expect(textOf(row)).toBe(
        `Questions about your plan or paying?, WhatsApp TB Gym at +96170123456 · ${HOURS} (opens in a new tab)`,
      );
      expect(row.getAttribute('href')).toBe(
        `https://wa.me/96170123456?text=${encodeURIComponent(MEMBERSHIP)}`,
      );
      expect(row.getAttribute('target')).toBe('_blank');
      expect(row.getAttribute('rel')).toBe('noopener noreferrer');
      const number = row.querySelector('.number')!;
      expect(number.getAttribute('dir')).toBe('ltr');
      expect(number.getAttribute('translate')).toBe('no');
      expect(row.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
      // Outside the link, under the row: words, not an alert.
      expect(textOf(li.querySelector('p.row-note'))).toBe(
        'Please don’t send health details on WhatsApp.',
      );
      expect(row.contains(li.querySelector('p.row-note'))).toBe(false);
      expect(li.querySelector('[role], [aria-live]')).toBeNull();
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      TestBed.resetTestingModule();
    }
  });

  it('says the number alone when no hours are set', async () => {
    const { fixture, host } = await render({
      ...inHouse,
      self: 'trainee',
      houseContact: { ...CONTACT, hours: null },
    });
    await settle(fixture);

    expect(textOf(item(host)!.querySelector('small'))).toBe('WhatsApp TB Gym at +96170123456');
  });

  it('keeps the item hidden while the read is out, and with no contact or a failed read', async () => {
    const reading = new Subject<HousePlans>();
    const out = await render({ ...inHouse, self: 'trainee', houseContact: reading });
    expect(item(out.host)!.hidden).toBe(true);
    reading.next({ contact: CONTACT } as HousePlans);
    reading.complete();
    await settle(out.fixture);
    expect(item(out.host)!.hidden).toBe(false);
    TestBed.resetTestingModule();

    for (const houseContact of [null, 'fails'] as const) {
      const { fixture, host, housePlans } = await render({
        ...inHouse,
        self: 'trainee',
        houseContact,
      });
      await settle(fixture);
      expect(item(host)!.hidden, String(houseContact)).toBe(true);
      expect(item(host)!.querySelector('a, p'), String(houseContact)).toBeNull();
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      TestBed.resetTestingModule();
    }
  });

  it('reads nothing for a coach’s client, outside TB Gym’s own space, or while the profile cannot be read', async () => {
    for (const visit of [
      { ...inHouse, houseContact: CONTACT },
      { self: 'trainee' as const, houseContact: CONTACT },
      { ...inHouse, self: 'unreadable' as const, houseContact: CONTACT },
    ]) {
      const { fixture, host, housePlans } = await render(visit);
      await settle(fixture);
      expect(item(host)).toBeNull();
      expect(host.textContent).not.toContain('WhatsApp');
      expect(housePlans.plans).not.toHaveBeenCalled();
      TestBed.resetTestingModule();
    }
  });
});
