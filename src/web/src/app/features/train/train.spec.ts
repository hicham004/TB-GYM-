import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser, TenantMembership } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { WebsiteSettingsStore } from '../../core/website/website-settings';
import { TB_GYM_COACH_SEES } from '../../core/client-self/trainee-words';
import { press, query, settle } from '../../../testing/dom';
import { Train } from './train';
import { TrainApi } from './train-api';
import { CLOSED_SIGN_UP, type TrainSignUp } from './train.models';

// Monday 16 November 2026, 11:00 in Beirut, which is on GMT+2 then.
const NOW = new Date('2026-11-16T09:00:00Z');

/** TB Gym's own space while sign-up is open, as the status read names it; the name is made up. */
const OPEN: TrainSignUp = {
  status: 'Open',
  workspaceName: 'Juniper Yard',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  opensAgainOn: null,
  formStamp: 'stamp-1',
  caller: null,
  waitingUntil: null,
  coach: null,
  contact: null,
};

const FULL: TrainSignUp = { ...OPEN, status: 'Full', opensAgainOn: '2026-11-23', formStamp: null };

/** TB Gym's coach as the status read names them while open or full (CX19c); made up. */
const RAMI = {
  firstName: 'Rami',
  lineOne: 'Personal trainer since 2015',
  lineTwo: 'I write every block around the lifts you already know.',
};

const MEMBER = {
  id: 'user-1',
  email: 'member@example.test',
  displayName: 'Nour Sample',
} as CurrentUser;

const membership = (tenantId: string, tenantName: string, isHouse = false): TenantMembership => ({
  tenantId,
  tenantName,
  tenantSlug: tenantId,
  role: 'Client',
  isHouse,
});

/** A coach's space the person is a client of, and the house, as the memberships read names them. */
const COACHED = membership('space-coach', 'Northside Coaching');
const HOUSE = membership('space-house', 'Juniper Yard', true);

/** The wa.me link the website's settings give for a WhatsApp number that is set. */
const WHATSAPP = 'https://wa.me/96170123456';

/** The page's words (trainee fix plan CX06a; phase B's since CX13d), as a visitor reads them. */
const TITLE = 'Your first week, in a minute.';
const LEAD =
  'Sign up, answer a few questions, and TB Gym’s coach puts a week of training on the days you choose. Free, and it stays free.';
const PILL = 'Start free';
const LOGBOOK = 'Only want a logbook? Start without a plan';
const NO_CARD = 'No card. No app store. It opens in your browser.';
/** The pill's place while a place is open, line by line: the pill, the logbook's way, the line under them. */
const OPEN_WAY = [PILL, LOGBOOK, NO_CARD];
const LEBANON = 'TB Gym’s own plans are for people who live in Lebanon.';
const COACHES = 'Coach other people? TB Gym is built for coaches too.';
const SIGN_IN_HERE = '/auth/sign-in?returnUrl=%2Ftrain';

/** A price or a currency: the page names neither (prices wait for a public read, CX24). */
const PRICE_OR_CURRENCY = /[$€£]|\b(?:USD|LBP|prices?)\b/i;

/**
 * The page as someone opens it: the status read answers `answer` (each read, unless a function says
 * otherwise), `user` is who is signed in, and the device's clock is `device` (the house's own unless said).
 * `memberships` are the person's spaces as the page finds them, `selected` the one chosen, and `after`
 * what reading them again gives. `whatsApp` is the link the website's settings give once read, and `held`
 * the one the shared store already holds on arrival (as after the homepage read it). `platform` 'server'
 * is the build-time render. The session's check answers at once unless `holdTheCheck` keeps it until
 * `session.answer` (CX23b: a visitor's count waits for it).
 */
async function render(
  answer: TrainSignUp | (() => Observable<TrainSignUp>) = OPEN,
  visit: {
    user?: CurrentUser | null;
    ended?: boolean;
    device?: string;
    memberships?: TenantMembership[];
    selected?: string | null;
    after?: TenantMembership[] | 'fails';
    whatsApp?: string | null;
    held?: string | null;
    platform?: 'browser' | 'server';
    holdTheCheck?: boolean;
  } = {},
) {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone: visit.device ?? 'Asia/Beirut',
  } as Intl.ResolvedDateTimeFormatOptions);
  const status = vi.fn(typeof answer === 'function' ? answer : () => of(answer));
  const analytics = { start: vi.fn(), pageview: vi.fn() };
  const whatsAppLink = signal<string | null>(visit.held ?? null);
  const settings = {
    whatsAppLink,
    load: vi.fn(() => Promise.resolve()),
    read: vi.fn(() => {
      whatsAppLink.set(visit.whatsApp ?? null);
      return Promise.resolve();
    }),
  };
  const user = signal<CurrentUser | null>(visit.user ?? null);
  let answerCheck: () => void = () => undefined;
  const check = visit.holdTheCheck
    ? new Promise<void>((resolve) => (answerCheck = resolve))
    : Promise.resolve();
  const auth = { user, ended: signal(visit.ended ?? false), initialize: vi.fn(() => check) };
  const memberships = signal<TenantMembership[]>(visit.memberships ?? []);
  const selected = signal<string | null>(visit.selected ?? null);
  const tenants = {
    memberships,
    selectedTenantId: selected,
    load: vi.fn(() => {
      if (visit.after === 'fails') return Promise.reject(new HttpErrorResponse({ status: 0 }));
      if (visit.after) memberships.set(visit.after);
      return Promise.resolve();
    }),
    select: vi.fn((tenantId: string | null) => selected.set(tenantId)),
  };
  await TestBed.configureTestingModule({
    imports: [Train],
    providers: [
      provideRouter([]),
      { provide: TrainApi, useValue: { status, register: vi.fn() } },
      { provide: AuthStore, useValue: auth },
      { provide: TenantStore, useValue: tenants },
      { provide: WebsiteAnalytics, useValue: analytics },
      { provide: WebsiteSettingsStore, useValue: settings },
      ...(visit.platform === 'server' ? [{ provide: PLATFORM_ID, useValue: 'server' }] : []),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(Train);
  await settle(fixture);
  const session = {
    answer: async (who: CurrentUser | null) => {
      user.set(who);
      answerCheck();
      await check;
      if (fixture.componentRef.hostView.destroyed)
        await new Promise((resolve) => setTimeout(resolve));
      else await settle(fixture);
    },
  };
  return {
    fixture,
    auth,
    session,
    host: fixture.nativeElement as HTMLElement,
    status,
    analytics,
    settings,
    tenants,
    router: TestBed.inject(Router),
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The page's own links, each by its words and where it leads; the frame's header is not the page's. */
const links = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.auth__content a')).map((link) => [
    textOf(link),
    link.getAttribute('href'),
  ]);

/** The frame's header links: the wordmark, and Sign in on a visitor's `/train`. */
const headerLinks = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.auth__header a')).map((link) => [
    textOf(link),
    link.getAttribute('href'),
  ]);

/** The robots tags in the document, which say whether search engines may list the page. */
const robots = () => Array.from(document.head.querySelectorAll('meta[name="robots"]'));

/** The description and preview tags in the document, as `index.html` and the render leave them. */
const PREVIEW = [
  'name="description"',
  'property="og:title"',
  'property="og:description"',
  'property="og:image"',
  'property="og:image:width"',
  'property="og:image:height"',
  'property="og:image:alt"',
];
const previewTags = () =>
  PREVIEW.map((selector) =>
    Array.from(document.head.querySelectorAll(`meta[${selector}]`)).map((tag) =>
      tag.getAttribute('content'),
    ),
  );

/** A click on a link as the browser sends it: a plain left click unless `init` says otherwise. */
const click = (init: MouseEventInit = {}) =>
  new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });

/** The Joined state's "Open Today". */
function openToday(host: HTMLElement): HTMLAnchorElement {
  const found = Array.from(host.querySelectorAll<HTMLAnchorElement>('.auth__content a')).find(
    (link) => textOf(link) === 'Open Today',
  );
  if (!found) throw new Error('No link reads "Open Today".');
  return found;
}

/** What the pill's place holds, line by line: the pill and its line, or the state's sentence. */
function pillPlace(host: HTMLElement): string[] {
  const way = host.querySelector('.train-way');
  if (way) return Array.from(way.children).map((line) => textOf(line));
  return [textOf(host.querySelector('[data-full], [data-closed]'))];
}

describe('Train', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    for (const tag of robots()) tag.remove();
    for (const selector of PREVIEW) {
      for (const tag of Array.from(document.head.querySelectorAll(`meta[${selector}]`)))
        tag.remove();
    }
  });

  // CX06a: the build renders a visitor's page with no API, so it is the open page before any read.
  describe('a visitor’s first screen', () => {
    it('draws the open page at once, before the status is read: the week bar, the lead, both ways to the form and Sign in twice', async () => {
      const { host, status } = await render(() => new Subject<TrainSignUp>());

      expect(status).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[role="status"]')).toBeNull();
      // The week's bar (CX13d), bare and a picture: Monday first, no day chosen, no plate, nothing to press.
      const bar = query(host, 'app-week-bar.train-bar');
      expect(bar.getAttribute('aria-hidden')).toBe('true');
      expect(query(bar, 'svg.drawing').getAttribute('viewBox')).toBe('0 0 480 48');
      expect(bar.querySelectorAll('.sleeve')).toHaveLength(2);
      expect(bar.querySelectorAll('.collar')).toHaveLength(2);
      expect(bar.querySelectorAll('.shaft')).toHaveLength(1);
      expect(bar.querySelector('.plate')).toBeNull();
      expect(
        Array.from(bar.querySelectorAll('.letter')).map((letter) => [
          letter.getAttribute('data-day'),
          textOf(letter),
        ]),
      ).toEqual([
        ['Monday', 'M'],
        ['Tuesday', 'T'],
        ['Wednesday', 'W'],
        ['Thursday', 'T'],
        ['Friday', 'F'],
        ['Saturday', 'S'],
        ['Sunday', 'S'],
      ]);
      expect(bar.querySelector('.letter.chosen')).toBeNull();
      expect(bar.querySelector('button, [tabindex]')).toBeNull();
      expect(Array.from(bar.querySelectorAll('.session')).map(textOf).join('')).toBe('');
      // Above the heading.
      expect(bar.compareDocumentPosition(query(host, 'h1'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(textOf(host.querySelector('h1 em'))).toBe('in a minute.');
      expect(textOf(host.querySelector('.auth-lead'))).toBe(LEAD);
      // The one lime pill, a plain link, so it opens the form before the app is live.
      const pill = query<HTMLElement>(host, 'a.train-start');
      expect(textOf(pill)).toBe(PILL);
      expect(pill.getAttribute('href')).toBe('/train/sign-up');
      // The logbook's way opens the same form: nothing a visitor picks travels before the email.
      const logbook = query(host, '.train-way > [data-logbook]');
      expect(textOf(logbook.querySelector('span'))).toBe('Only want a logbook?');
      expect(query(logbook, 'a').getAttribute('href')).toBe('/train/sign-up');
      expect(query(logbook, 'a').getAttribute('href')).toBe(pill.getAttribute('href'));
      expect(pillPlace(host)).toEqual(OPEN_WAY);
      expect(textOf(query(host, '.auth-stack > .auth-alt span'))).toBe('Already training with us?');
      expect(headerLinks(host)).toEqual([
        ['TB.TB Gym', '/'],
        ['Sign in', SIGN_IN_HERE],
      ]);
      expect(links(host)).toEqual([
        [PILL, '/train/sign-up'],
        ['Start without a plan', '/train/sign-up'],
        ['Sign in', SIGN_IN_HERE],
        ['See TB Gym for coaches →', '/'],
      ]);
      // Nothing read yet: no house, no clock; the eyebrow and T4's lines are gone.
      expect(host.querySelector('.auth-eyebrow')).toBeNull();
      expect(host.querySelector('[data-offer]')).toBeNull();
      expect(host.querySelector('[data-clock]')).toBeNull();
      expect(host.textContent).not.toContain('Creating an account is free.');
      expect(host.querySelector('[data-status]')).toBeNull();
    });

    it('says what is below in order: who sees what, Lebanon, the coaches’ way, then the clock once read', async () => {
      const { host } = await render(OPEN, { device: 'UTC' });

      const below = query(host, '.train-below');
      const heading = query(below, 'h2');
      expect(textOf(heading)).toBe('Who sees what');
      // Word for word (T3b, D6): the lawyer's to change.
      expect(textOf(query(below, '[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
      expect(textOf(query(below, '[data-who-sees]'))).toBe(
        'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.',
      );
      expect(textOf(query(below, '[data-lebanon]'))).toBe(LEBANON);
      const coaches = query(below, '[data-coaches]');
      expect(textOf(coaches.querySelector('span'))).toBe(COACHES);
      expect(query(coaches, 'a').getAttribute('href')).toBe('/');
      expect(query(coaches, '.train-arrow').getAttribute('aria-hidden')).toBe('true');
      const kinds = ['h2', '[data-who-sees]', '[data-lebanon]', '[data-coaches]', '.auth-notes'];
      expect(
        Array.from(below.children).map((child) => kinds.find((kind) => child.matches(kind))),
      ).toEqual(kinds);
      // The clock and its line for a device abroad end the page, together (T4).
      expect(
        Array.from(query(below, '.auth-notes').children).map((line) =>
          line.hasAttribute('data-clock')
            ? 'clock'
            : line.hasAttribute('data-abroad')
              ? 'abroad'
              : '?',
        ),
      ).toEqual(['clock', 'abroad']);
      expect(textOf(query(below, '[data-clock]'))).toBe('Training days follow Beirut time.');
      // Angular's en-US time puts a narrow no-break space before PM.
      expect(query(below, '[data-abroad]').textContent?.trim()).toMatch(
        /^On your device’s clock, a new training day starts at 10:00\sPM\.$/u,
      );
    });

    it('reads in the plan’s order from the title to the coaches’ way', async () => {
      const { host } = await render(OPEN);

      const text = textOf(query(host, '.auth__content'));
      const order = [
        TITLE,
        LEAD,
        PILL,
        LOGBOOK,
        NO_CARD,
        'Already training with us?',
        'Sign in',
        'Who sees what',
        TB_GYM_COACH_SEES,
        LEBANON,
        COACHES,
        'See TB Gym for coaches',
        'Training days follow Beirut time.',
      ].map((words) => text.indexOf(words));
      expect(order.every((at) => at >= 0)).toBe(true);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('names no plan’s name or price on the first screen, and no house, count or coach before the read', async () => {
      const { host } = await render(() => new Subject<TrainSignUp>());

      const firstScreen = ['h1', '.auth-lead', '.auth-stack']
        .map((selector) => textOf(query(host, selector)))
        .join(' ');
      expect(firstScreen).not.toMatch(/\b(?:Pro|Max)\b/);
      expect(firstScreen).not.toMatch(PRICE_OR_CURRENCY);
      expect(firstScreen).not.toMatch(/\b(?:three|four|\d)\b/i);
      expect(host.textContent).not.toContain('Juniper Yard');
      expect(host.querySelector('[data-coach-card]')).toBeNull();
    });

    it('stays as drawn when the status cannot be read, with no robots tag and no retry', async () => {
      const { host, status } = await render(() =>
        throwError(() => new HttpErrorResponse({ status: 503 })),
      );

      expect(status).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(host.textContent).not.toContain('Try again');
      expect(pillPlace(host)).toEqual(OPEN_WAY);
      expect(headerLinks(host)[1]).toEqual(['Sign in', SIGN_IN_HERE]);
      expect(host.querySelector('[data-clock]')).toBeNull();
      // A crawler that may not fetch /api/ still finds an indexable page; the form reads the status again.
      expect(robots()).toHaveLength(0);
    });

    it('treats a session that ended by itself as a visitor, as the server does', async () => {
      const { host } = await render(OPEN, { user: MEMBER, ended: true });

      expect(textOf(host.querySelector('a.train-start'))).toBe(PILL);
      expect(headerLinks(host)[1]).toEqual(['Sign in', SIGN_IN_HERE]);
      expect(host.querySelector('.auth--embedded')).toBeNull();
    });
  });

  describe('once the status is read', () => {
    it('keeps the open page as drawn, its stack marked open', async () => {
      const { host } = await render(OPEN);

      expect(query(host, '[data-status]').getAttribute('data-status')).toBe('Open');
      expect(pillPlace(host)).toEqual(OPEN_WAY);
      // The house's stored name is no longer shown: the lead says it all.
      expect(host.textContent).not.toContain('Juniper Yard');
    });

    it('while full, says when more places open in the pill’s place, keeping the words and Sign in', async () => {
      const { host } = await render(FULL, { device: 'UTC', whatsApp: WHATSAPP });

      expect(query(host, '[data-status]').getAttribute('data-status')).toBe('Full');
      expect(textOf(query(host, '[data-full]'))).toBe(
        'This week’s places are taken. We open more on Monday.',
      );
      expect(host.querySelector('a.train-start')).toBeNull();
      // The logbook's way goes with the pill: its form takes no one this week either.
      expect(host.querySelector('[data-logbook]')).toBeNull();
      expect(host.textContent).not.toContain(NO_CARD);
      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(textOf(host.querySelector('.auth-lead'))).toBe(LEAD);
      // Then the website's WhatsApp link, then the way back in for someone with an account.
      const kinds = ['[data-full]', '[data-whatsapp]', '.auth-alt'];
      expect(
        Array.from(query(host, '[data-status]').children).map((child) =>
          kinds.find((kind) => child.matches(kind)),
        ),
      ).toEqual(kinds);
      expect(links(host)).toEqual([
        ['Write to us on WhatsApp', WHATSAPP],
        ['Sign in', SIGN_IN_HERE],
        ['See TB Gym for coaches →', '/'],
      ]);
      expect(headerLinks(host)[1]).toEqual(['Sign in', SIGN_IN_HERE]);
      expect(textOf(host.querySelector('[data-clock]'))).toBe('Training days follow Beirut time.');
      expect(textOf(host.querySelector('[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
    });

    it('while closed, says sign-up opens soon in the pill’s place, names no house, and signs in as before', async () => {
      // Even an answer that named the house would not be repeated while closed.
      const { host } = await render(
        { ...CLOSED_SIGN_UP, workspaceName: 'Juniper Yard' },
        { whatsApp: WHATSAPP },
      );

      expect(textOf(query(host, '[data-closed]'))).toBe('Sign-up opens soon.');
      expect(host.querySelector('a.train-start')).toBeNull();
      expect(host.querySelector('[data-logbook]')).toBeNull();
      expect(textOf(query(host, '[data-closed] + .auth-muted'))).toBe(
        'If a coach invited you, open the link in their email instead.',
      );
      // The words above stay, and the lines below.
      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(textOf(host.querySelector('.auth-lead'))).toBe(LEAD);
      expect(textOf(host.querySelector('[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
      expect(textOf(host.querySelector('[data-lebanon]'))).toBe(LEBANON);
      expect(host.textContent).not.toContain('Juniper Yard');
      // Closed, Sign in goes where sign-in sends anyone, as it did before CX06a.
      expect(headerLinks(host)[1]).toEqual(['Sign in', '/auth/sign-in']);
      expect(links(host)).toEqual([
        ['Write to us on WhatsApp', WHATSAPP],
        ['Sign in', '/auth/sign-in'],
        ['See TB Gym for coaches →', '/'],
      ]);
      expect(host.querySelector('[data-clock]')).toBeNull();
    });

    it('moves a visitor on the pill to the sentence that takes its place, full or closed, and leaves focus alone while open', async () => {
      for (const [answer, sentence] of [
        [FULL, '[data-full]'],
        [CLOSED_SIGN_UP, '[data-closed]'],
        [OPEN, null],
      ] as const) {
        const read = new Subject<TrainSignUp>();
        const { fixture, host } = await render(() => read);
        const pill = query<HTMLElement>(host, 'a.train-start');
        pill.focus();
        expect(document.activeElement).toBe(pill);

        read.next(answer);
        read.complete();
        await settle(fixture);

        expect(document.activeElement, answer.status).toBe(
          sentence === null ? pill : query(host, sentence),
        );
        TestBed.resetTestingModule();
      }
    });

    it('leaves focus where it is when the pill did not hold it', async () => {
      const read = new Subject<TrainSignUp>();
      const { fixture, host } = await render(() => read);
      const signIn = query<HTMLElement>(host, '.auth__header a.auth__sign-in');
      signIn.focus();

      read.next(CLOSED_SIGN_UP);
      read.complete();
      await settle(fixture);

      expect(document.activeElement).toBe(signIn);
    });

    it('names no price or currency in any state', async () => {
      for (const [answer, user] of [
        [OPEN, null],
        [FULL, null],
        [CLOSED_SIGN_UP, null],
        [OPEN, MEMBER],
        [{ ...OPEN, caller: 'Joined' as const }, MEMBER],
      ] as const) {
        const { host } = await render(answer, { user, whatsApp: WHATSAPP });

        expect(textOf(query(host, '.auth__content')), answer.status).not.toMatch(PRICE_OR_CURRENCY);
        TestBed.resetTestingModule();
      }
    });
  });

  // CX06a: the build renders the page with no browser and no server behind it.
  describe('TB Gym’s coach on the card (the trainee fix plan’s CX19c)', () => {
    it('stands first under the first screen, above Who sees what, once the read names them, open or full', async () => {
      for (const answer of [OPEN, FULL]) {
        const { host } = await render({ ...answer, coach: RAMI });

        const below = query(host, '.train-below');
        const card = query(below, '[data-coach-card]');
        expect(below.firstElementChild).toBe(card);
        // Below the first screen's last line, Already training with us? (open) or the full sentence.
        expect(query(host, '.auth-stack').compareDocumentPosition(card)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
        expect(card.nextElementSibling?.tagName).toBe('H2');
        expect(textOf(card.nextElementSibling)).toBe('Who sees what');
        expect(textOf(query(card, '[data-coach-name]'))).toBe('Rami, TB Gym’s coach');
        expect(Array.from(card.querySelectorAll('[data-coach-line]')).map(textOf)).toEqual([
          RAMI.lineOne,
          RAMI.lineTwo,
        ]);
        // The build ships no photo, and no initials stand in for one.
        expect(card.querySelector('img')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('shows none while closed, while the house names no coach, or while the read fails', async () => {
      for (const answer of [
        CLOSED_SIGN_UP,
        OPEN,
        FULL,
        () => throwError(() => new HttpErrorResponse({ status: 503 })),
      ]) {
        const { host } = await render(answer);

        expect(host.querySelector('[data-coach-card]')).toBeNull();
        expect(host.textContent).not.toContain('Rami');
        TestBed.resetTestingModule();
      }
    });

    it('is never in the build’s HTML, which reads nothing', async () => {
      const { host, status } = await render({ ...OPEN, coach: RAMI }, { platform: 'server' });

      expect(status).not.toHaveBeenCalled();
      expect(host.querySelector('[data-coach-card]')).toBeNull();
    });

    it('stands under the form’s way in for someone signed in too', async () => {
      const { host } = await render({ ...OPEN, coach: RAMI }, { user: MEMBER });

      expect(query(query(host, '.train-below'), '[data-coach-card]')).toBeTruthy();
    });
  });

  describe('the build-time render', () => {
    /** The coaches' head, as index.html gives every page. */
    function coachesHead() {
      for (const [attribute, name, content] of [
        [
          'name',
          'description',
          'One coaching space for programs, meal plans, check-ins and messages.',
        ],
        ['property', 'og:title', 'TB Gym: coach both sides of the week'],
        [
          'property',
          'og:description',
          'One coaching space for programs, meal plans, check-ins and messages.',
        ],
        ['property', 'og:image', '/images/og-home.jpg'],
        ['property', 'og:image:width', '1200'],
        ['property', 'og:image:height', '630'],
        ['property', 'og:image:alt', 'TB Gym: a coach’s Today screen.'],
      ]) {
        const tag = document.createElement('meta');
        tag.setAttribute(attribute, name);
        tag.setAttribute('content', content);
        document.head.append(tag);
      }
    }

    it('reads nothing, and draws the visitor’s open page', async () => {
      const { host, status, settings, analytics } = await render(OPEN, { platform: 'server' });

      expect(status).not.toHaveBeenCalled();
      expect(settings.read).not.toHaveBeenCalled();
      // Nothing is counted at build time (CX23b).
      expect(settings.load).not.toHaveBeenCalled();
      expect(analytics.pageview).not.toHaveBeenCalled();
      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(pillPlace(host)).toEqual(OPEN_WAY);
      // The week bar draws with no browser: its seven letters are in the build's HTML.
      expect(
        Array.from(host.querySelectorAll('app-week-bar .letter')).map((letter) => textOf(letter)),
      ).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
      expect(host.querySelector('[data-status]')).toBeNull();
      expect(robots()).toHaveLength(0);
    });

    it('replaces the coaches’ description and preview with the page’s own, one of each', async () => {
      coachesHead();
      await render(OPEN, { platform: 'server' });

      expect(previewTags()).toEqual([
        ['A few questions, and TB Gym’s coach puts a week of training on your days. Free.'],
        ['Your first week of training, free · TB Gym'],
        ['A few questions, and TB Gym’s coach puts a week of training on your days. Free.'],
        ['/images/og-train.jpg'],
        ['1200'],
        ['630'],
        [
          'A barbell drawn in ink on a cream page with the seven days lettered under it, above the words Your first week of training, free.',
        ],
      ]);
    });

    it('leaves the head as the document brought it once the app is live in the browser', async () => {
      coachesHead();
      const before = previewTags();
      await render(OPEN);

      expect(previewTags()).toEqual(before);
    });
  });

  describe('someone signed in, inside the app’s shell', () => {
    it('waits for the read, saying it is checking, then offers the sign-up with the account they have', async () => {
      const answer = new Subject<TrainSignUp>();
      const { fixture, host } = await render(() => answer, { user: MEMBER });

      expect(textOf(query(host, '[role="status"]'))).toBe('Checking sign-up…');
      expect(host.querySelector('h1')).toBeNull();

      answer.next(OPEN);
      answer.complete();
      await settle(fixture);
      expect(host.querySelector('[role="status"]')).toBeNull();
      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(links(host)).toEqual([['Sign up with this account', '/train/sign-up']]);
      // Without the header's Sign in, "No card…", "Already training with us?" or the coaches' line.
      expect(host.querySelector('.auth--embedded')).not.toBeNull();
      expect(host.querySelector('.auth__header')).toBeNull();
      expect(host.querySelector('a.train-start')).toBeNull();
      expect(host.querySelector('[data-logbook]')).toBeNull();
      expect(host.textContent).not.toContain(NO_CARD);
      expect(host.textContent).not.toContain('Already training with us?');
      expect(host.querySelector('[data-coaches]')).toBeNull();
      expect(textOf(host.querySelector('[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
      expect(textOf(host.querySelector('[data-lebanon]'))).toBe(LEBANON);
      expect(textOf(host.querySelector('[data-clock]'))).toBe('Training days follow Beirut time.');
    });

    it('says so when the status cannot be read, and reads it again on Try again', async () => {
      const reads = [
        () => throwError(() => new HttpErrorResponse({ status: 0 })),
        () => throwError(() => new HttpErrorResponse({ status: 503 })),
        () => of(OPEN),
      ];
      let read = 0;
      const { fixture, host, status } = await render(() => reads[read++](), { user: MEMBER });

      expect(textOf(host.querySelector('h1'))).toBe(TITLE);
      expect(textOf(query(host, '[role="alert"]'))).toBe(
        'This page couldn’t load. Check your connection and try again.',
      );
      expect(links(host)).toEqual([]);
      expect(robots()).toHaveLength(0);

      // A retry that fails too keeps the failure on screen.
      press(host, 'Try again');
      await settle(fixture);
      expect(status).toHaveBeenCalledTimes(2);
      expect(textOf(query(host, '[role="alert"]'))).toBe(
        'This page couldn’t load. Check your connection and try again.',
      );

      press(host, 'Try again');
      await settle(fixture);
      expect(status).toHaveBeenCalledTimes(3);
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(links(host)).toEqual([['Sign up with this account', '/train/sign-up']]);
      expect(robots()).toHaveLength(0);
    });

    it('while closed, says sign-up opens soon and offers nothing to sign into', async () => {
      const { host } = await render(CLOSED_SIGN_UP, { user: MEMBER });

      expect(textOf(query(host, '[data-closed]'))).toBe('Sign-up opens soon.');
      expect(links(host)).toEqual([]);
      expect(host.querySelector('.auth__header')).toBeNull();
    });

    it('tells a trainee already in the house so, with Today, whether the week is open or full', async () => {
      for (const answer of [OPEN, FULL]) {
        const { host } = await render({ ...answer, caller: 'Joined' }, { user: MEMBER });

        expect(textOf(host.querySelector('.auth-message'))).toBe(
          'You’re already training with TB Gym.',
        );
        expect(links(host)).toEqual([['Open Today', '/']]);
        expect(host.querySelector('[data-full]')).toBeNull();
        expect(textOf(host.querySelector('[data-who-sees]'))).toBe(TB_GYM_COACH_SEES);
        TestBed.resetTestingModule();
      }
    });

    it('while full, offers someone who has not signed up neither a sign-in nor a form', async () => {
      const { host } = await render(FULL, { user: MEMBER });

      expect(textOf(query(host, '[data-full]'))).toBe(
        'This week’s places are taken. We open more on Monday.',
      );
      expect(links(host)).toEqual([]);
      expect(host.querySelector('.auth-alt')).toBeNull();
      expect(host.querySelector('[data-waiting]')).toBeNull();
    });

    it('tells someone confirmed while the week is full that their sign-up waits for a place', async () => {
      const { host } = await render({ ...FULL, caller: 'Waiting' }, { user: MEMBER });

      expect(textOf(query(host, '[data-full]'))).toBe(
        'This week’s places are taken. We open more on Monday.',
      );
      expect(textOf(query(host, '[data-waiting]'))).toBe(
        'Your email is confirmed and your sign-up is waiting for a place. TB Gym lets you in as soon as a place opens, and emails you.',
      );
      expect(links(host)).toEqual([]);
    });

    it('offers someone confirmed and waiting the end of their sign-up once a place is open', async () => {
      const { host } = await render({ ...OPEN, caller: 'Waiting' }, { user: MEMBER });

      expect(textOf(query(host, '[data-waiting]'))).toBe(
        'Your email is confirmed, and a place is open now.',
      );
      expect(links(host)).toEqual([['Finish signing up', '/train/sign-up']]);
      expect(host.textContent).not.toContain('Sign up with this account');
    });
  });

  // A coach's client may have joined the house with their account (decision 34): '/' opens Today in
  // whichever space is selected, so Open Today selects the house first.
  describe('Open Today, for someone already training in the house', () => {
    const JOINED: TrainSignUp = { ...OPEN, caller: 'Joined' };

    it('selects the house, then opens Today, though a coach’s space is the one selected', async () => {
      const { fixture, host, tenants, router } = await render(JOINED, {
        user: MEMBER,
        memberships: [COACHED, HOUSE],
        selected: 'space-coach',
      });
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const plain = click();

      openToday(host).dispatchEvent(plain);
      await settle(fixture);

      // The page opens Today itself, so the browser does not follow the link too.
      expect(plain.defaultPrevented).toBe(true);
      expect(tenants.load).not.toHaveBeenCalled();
      expect(tenants.select).toHaveBeenCalledTimes(1);
      expect(tenants.select).toHaveBeenCalledWith('space-house');
      expect(tenants.selectedTenantId()).toBe('space-house');
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/');
      expect(tenants.select.mock.invocationCallOrder[0]).toBeLessThan(
        navigate.mock.invocationCallOrder[0],
      );
    });

    it('reads the memberships once when the list does not hold the house yet, then selects it', async () => {
      // Joined in another tab: this one's list was read before.
      const { fixture, host, tenants, router } = await render(JOINED, {
        user: MEMBER,
        memberships: [COACHED],
        selected: 'space-coach',
        after: [COACHED, HOUSE],
      });
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      openToday(host).dispatchEvent(click());
      await settle(fixture);

      expect(tenants.load).toHaveBeenCalledTimes(1);
      expect(tenants.select).toHaveBeenCalledTimes(1);
      expect(tenants.select).toHaveBeenCalledWith('space-house');
      expect(navigate).toHaveBeenCalledWith('/');
      expect(tenants.load.mock.invocationCallOrder[0]).toBeLessThan(
        tenants.select.mock.invocationCallOrder[0],
      );
      expect(tenants.select.mock.invocationCallOrder[0]).toBeLessThan(
        navigate.mock.invocationCallOrder[0],
      );
    });

    it('still opens Today, in the space already chosen, when the memberships cannot be read', async () => {
      const { fixture, host, tenants, router } = await render(JOINED, {
        user: MEMBER,
        memberships: [COACHED],
        selected: 'space-coach',
        after: 'fails',
      });
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      openToday(host).dispatchEvent(click());
      await settle(fixture);

      expect(tenants.load).toHaveBeenCalledTimes(1);
      expect(tenants.select).not.toHaveBeenCalled();
      expect(tenants.selectedTenantId()).toBe('space-coach');
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('leaves a click meant for another tab or window to the browser', async () => {
      const { fixture, host, tenants, router } = await render(JOINED, {
        user: MEMBER,
        memberships: [COACHED, HOUSE],
        selected: 'space-coach',
      });
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const leftToBrowser: boolean[] = [];
      // Heard after the page's own listener; jsdom would otherwise try to follow the link itself.
      host.addEventListener('click', (event) => {
        leftToBrowser.push(!event.defaultPrevented);
        event.preventDefault();
      });

      for (const modifier of [
        { ctrlKey: true },
        { metaKey: true },
        { shiftKey: true },
        { altKey: true },
      ]) {
        openToday(host).dispatchEvent(click(modifier));
      }
      await settle(fixture);

      expect(leftToBrowser).toEqual([true, true, true, true]);
      expect(tenants.load).not.toHaveBeenCalled();
      expect(tenants.select).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('search engines and visits', () => {
    it('asks search engines to leave the page out while sign-up is closed, and takes the tag away with the page', async () => {
      const { fixture } = await render(CLOSED_SIGN_UP);

      expect(robots().map((tag) => tag.getAttribute('content'))).toEqual(['noindex']);

      fixture.destroy();
      expect(robots()).toHaveLength(0);
    });

    it('lets search engines list the page while sign-up is open or full', async () => {
      for (const answer of [OPEN, FULL, { ...OPEN, caller: 'Joined' as const }]) {
        await render(answer);
        expect(robots()).toHaveLength(0);
        TestBed.resetTestingModule();
      }
    });

    it('leaves a robots tag the document already has: no second one, and it stays when the page goes', async () => {
      const own = document.createElement('meta');
      own.setAttribute('name', 'robots');
      own.setAttribute('content', 'noindex, nofollow');
      document.head.append(own);
      const { fixture } = await render(CLOSED_SIGN_UP);

      expect(robots()).toEqual([own]);

      fixture.destroy();
      expect(robots()).toEqual([own]);
    });

    it('counts a visitor’s visit once, whatever sign-up says, and reads the settings for the link only while full or closed (CX23b)', async () => {
      for (const [answer, reads] of [
        [OPEN, 0],
        [{ ...OPEN, caller: 'Waiting' as const }, 0],
        [FULL, 1],
        [CLOSED_SIGN_UP, 1],
      ] as const) {
        const { analytics, settings } = await render(answer, { whatsApp: WHATSAPP });

        expect(settings.read, answer.status).toHaveBeenCalledTimes(reads);
        expect(settings.load, answer.status).toHaveBeenCalledTimes(1);
        expect(analytics.pageview, answer.status).toHaveBeenCalledTimes(1);
        expect(analytics.start).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
      }
    });

    it('counts nothing for someone signed in, who still gets the link while full or closed', async () => {
      for (const [answer, reads] of [
        [OPEN, 0],
        [FULL, 1],
        [CLOSED_SIGN_UP, 1],
      ] as const) {
        const { analytics, settings } = await render(answer, { user: MEMBER, whatsApp: WHATSAPP });

        expect(settings.read, answer.status).toHaveBeenCalledTimes(reads);
        expect(settings.load, answer.status).not.toHaveBeenCalled();
        expect(analytics.pageview, answer.status).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
      }
    });

    it('waits for the session’s answer before it counts, and counts nothing once the page is gone', async () => {
      const signedIn = await render(OPEN, { holdTheCheck: true });
      expect(signedIn.auth.initialize).toHaveBeenCalled();
      expect(signedIn.analytics.pageview).not.toHaveBeenCalled();
      await signedIn.session.answer(MEMBER);
      expect(signedIn.settings.load).not.toHaveBeenCalled();
      expect(signedIn.analytics.pageview).not.toHaveBeenCalled();
      TestBed.resetTestingModule();

      const visitor = await render(OPEN, { holdTheCheck: true });
      expect(visitor.analytics.pageview).not.toHaveBeenCalled();
      await visitor.session.answer(null);
      expect(visitor.settings.load).toHaveBeenCalledTimes(1);
      expect(visitor.analytics.pageview).toHaveBeenCalledTimes(1);
      TestBed.resetTestingModule();

      const gone = await render(OPEN, { holdTheCheck: true });
      gone.fixture.destroy();
      await gone.session.answer(null);
      expect(gone.settings.load).not.toHaveBeenCalled();
      expect(gone.analytics.pageview).not.toHaveBeenCalled();
    });
  });

  // Trainee fix plan T4: a way to write to TB Gym while there is no place to take.
  describe('Write to us on WhatsApp', () => {
    const whatsApp = (host: HTMLElement) =>
      host.querySelector<HTMLAnchorElement>('[data-whatsapp] a');

    it('follows the closed page’s words, opened in a new tab', async () => {
      const { host } = await render(CLOSED_SIGN_UP, { whatsApp: WHATSAPP });

      const link = whatsApp(host);
      expect(textOf(link)).toBe('Write to us on WhatsApp');
      expect(link?.getAttribute('href')).toBe(WHATSAPP);
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener');
      expect(link?.parentElement?.previousElementSibling?.textContent).toContain(
        'If a coach invited you',
      );
    });

    it('follows the full sentence, for a visitor and for someone signed in or waiting', async () => {
      for (const [user, caller] of [
        [null, null],
        [MEMBER, null],
        [MEMBER, 'Waiting'],
      ] as const) {
        const { host } = await render({ ...FULL, caller }, { user, whatsApp: WHATSAPP });

        const link = whatsApp(host);
        expect(link?.getAttribute('href'), `${user?.id} ${caller}`).toBe(WHATSAPP);
        expect(query(host, '[data-status="Full"]').contains(link)).toBe(true);
        TestBed.resetTestingModule();
      }
    });

    it('is offered nowhere while open, to someone already training with TB Gym, or with no number set', async () => {
      for (const [answer, visit] of [
        // The store may already hold the link (the homepage read it): the page's own guard keeps it away.
        [OPEN, { whatsApp: WHATSAPP, held: WHATSAPP }],
        [
          { ...OPEN, caller: 'Waiting' as const },
          { user: MEMBER, whatsApp: WHATSAPP, held: WHATSAPP },
        ],
        [
          { ...FULL, caller: 'Joined' as const },
          { user: MEMBER, whatsApp: WHATSAPP, held: WHATSAPP },
        ],
        [FULL, { whatsApp: null }],
        [CLOSED_SIGN_UP, { whatsApp: null }],
      ] as const) {
        const { host } = await render(answer, visit);

        expect(
          host.querySelector('[data-whatsapp]'),
          `${answer.status} ${answer.caller}`,
        ).toBeNull();
        expect(host.textContent).not.toContain('WhatsApp');
        TestBed.resetTestingModule();
      }
    });
  });
  // Trainee fix plan CX30 (the owner's Q2 (a)): TB Gym's own WhatsApp, from the status read, while open or full.
  describe('TB Gym’s WhatsApp', () => {
    const CONTACT = { number: '+96170123456', hours: 'Mon to Sat, 9:00 to 18:00' };
    const LINE = `Questions first? WhatsApp us at ${CONTACT.number} (opens in a new tab) · ${CONTACT.hours}.`;
    const JOINING =
      'Hi TB Gym, I have a question about joining.\n\nPlease don’t send health details on WhatsApp.';
    const houseLine = (host: HTMLElement) => host.querySelector<HTMLElement>('app-house-whatsapp');

    it('says “Questions first?” once the read sends it while open, just before the clock, with the joining message', async () => {
      const { host, settings } = await render({ ...OPEN, contact: CONTACT });

      const line = houseLine(host)!;
      expect(host.querySelectorAll('[data-contact]').length).toBe(1);
      expect(textOf(line.querySelector('p'))).toBe(LINE);
      expect(textOf(line.querySelectorAll('p')[1])).toBe(
        'Please don’t send health details on WhatsApp.',
      );
      expect(line.querySelector('a')?.getAttribute('href')).toBe(
        `https://wa.me/96170123456?text=${encodeURIComponent(JOINING)}`,
      );
      // Among the lines the read brings, just before the clock: nothing above it moves when it arrives.
      expect(line.parentElement?.classList).toContain('train-below');
      expect(line.nextElementSibling?.classList).toContain('auth-notes');
      expect(host.querySelector('[data-whatsapp]')).toBeNull();
      expect(settings.read).not.toHaveBeenCalled();
    });

    it('stands where the website’s link stood while full, for a visitor and for someone signed in or waiting, and never reads the website’s', async () => {
      for (const [user, caller] of [
        [null, null],
        [MEMBER, null],
        [MEMBER, 'Waiting'],
      ] as const) {
        const { host, settings } = await render(
          { ...FULL, caller, contact: { ...CONTACT, hours: null } },
          { user, whatsApp: WHATSAPP, held: WHATSAPP },
        );

        const line = houseLine(host)!;
        const why = `${user?.id} ${caller}`;
        expect(query(host, '[data-status="Full"]').contains(line), why).toBe(true);
        expect(line.previousElementSibling?.matches('[data-full], [data-waiting]'), why).toBe(true);
        expect(textOf(line.querySelector('p')), why).toBe(
          `Questions first? WhatsApp us at ${CONTACT.number} (opens in a new tab).`,
        );
        expect(host.querySelector('[data-whatsapp]'), why).toBeNull();
        expect(host.querySelectorAll('[data-contact]').length, why).toBe(1);
        expect(settings.read, why).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
      }
    });

    it('says it to someone already training here too, just before the clock', async () => {
      for (const status of ['Open', 'Full'] as const) {
        const { host } = await render(
          { ...OPEN, status, caller: 'Joined', contact: CONTACT },
          { user: MEMBER },
        );

        const line = houseLine(host)!;
        expect(line.parentElement?.classList, status).toContain('train-below');
        expect(line.nextElementSibling?.classList, status).toContain('auth-notes');
        TestBed.resetTestingModule();
      }
    });

    it('leaves full with the house’s number empty, and closed, to the website’s link', async () => {
      for (const answer of [FULL, CLOSED_SIGN_UP]) {
        const { host, settings } = await render(answer, { whatsApp: WHATSAPP });

        expect(houseLine(host), answer.status).toBeNull();
        expect(host.querySelector('[data-whatsapp] a')?.getAttribute('href'), answer.status).toBe(
          WHATSAPP,
        );
        expect(settings.read, answer.status).toHaveBeenCalledTimes(1);
        TestBed.resetTestingModule();
      }
    });

    it('is never in the build’s HTML, which reads nothing', async () => {
      const { host, status } = await render({ ...OPEN, contact: CONTACT }, { platform: 'server' });

      expect(status).not.toHaveBeenCalled();
      expect(houseLine(host)).toBeNull();
      expect(host.textContent).not.toContain('WhatsApp');
    });
  });
});
