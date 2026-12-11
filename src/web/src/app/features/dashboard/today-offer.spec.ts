import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CsrfService } from '../../core/security/csrf.service';
import { settle } from '../../../testing/dom';
import {
  afterStarterOfferView,
  BASE_ONE_LISTING_ID,
  BENCH_ID,
  offersView,
  PRO_PLAN_ID,
  proOnOfferView,
  stallOfferView,
} from '../../../testing/client-day-fixtures';
import { housePlansView, proPlusOffer } from '../../../testing/house-program-fixtures';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { TodayOffer, type OfferAnswer } from './today-offer';
import { toTodayOffer, type TodayOffer as Offer } from './today-offer.models';
import { TodayOffersApi } from './today-offers-api';

/** Asks closed and Pro on sale at USD 10 for 5 weeks: paying opens soon. */
const CLOSED = toHousePlans(
  housePlansView({
    asksOpen: false,
    whishNumber: null,
    plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
  }),
);

async function render(
  offer: Offer,
  options: {
    plans?: HousePlans | null;
    outlined?: boolean;
    send?: () => Observable<void>;
  } = {},
) {
  const order: string[] = [];
  const refresh = vi.fn(() => {
    order.push('token');
    return Promise.resolve();
  });
  const notInterested = vi.fn((kind: string, subject: string) => {
    order.push(`put ${kind} ${subject}`);
    return options.send?.() ?? of(undefined);
  });
  await TestBed.configureTestingModule({
    imports: [TodayOffer],
    providers: [
      provideRouter([]),
      { provide: CsrfService, useValue: { refresh } },
      { provide: TodayOffersApi, useValue: { notInterested } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TodayOffer);
  fixture.componentRef.setInput('offer', offer);
  fixture.componentRef.setInput('plans', options.plans === undefined ? CLOSED : options.plans);
  fixture.componentRef.setInput('outlined', options.outlined ?? false);
  const answers: OfferAnswer[] = [];
  fixture.componentInstance.answered.subscribe((answer) => answers.push(answer));
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, refresh, notInterested, order, answers };
}

const offer = (view: ReturnType<typeof proOnOfferView>) => toTodayOffer(offersView(view))!;
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const link = (host: HTMLElement) => host.querySelector<HTMLAnchorElement>('a[data-offer-link]')!;
const dismiss = (host: HTMLElement) =>
  host.querySelector<HTMLButtonElement>('button[data-not-interested]')!;

describe('TodayOffer: TB Gym’s offer in Today’s one ask (the trainee fix plan’s CX21b1)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('says Pro is on with its filled "Choose your program", outlined beside the plate’s START', async () => {
    const { host } = await render(offer(proOnOfferView()));

    const card = host.querySelector('section[data-offer="ProOn"]')!;
    expect(textOf(card.querySelector('.label'))).toBe('TB Gym offer');
    const heading = card.querySelector('h2')!;
    expect(textOf(heading)).toBe('Pro is on until Sun 11 Oct.');
    expect(card.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(textOf(link(host))).toBe('Choose your program');
    expect(link(host).getAttribute('href')).toBe('/training/house-programs');
    expect(link(host).classList).toContain('tb-button--filled');
    expect(textOf(dismiss(host))).toBe('Not interested');
    TestBed.resetTestingModule();

    const beside = await render(offer(proOnOfferView()), { outlined: true });
    expect(link(beside.host).classList).toContain('tb-button--outlined');
    expect(link(beside.host).classList).not.toContain('tb-button--filled');
  });

  it('names the program after the starter, its facts and price, and "See it" to its page', async () => {
    const { host } = await render(offer(afterStarterOfferView()));

    const card = host.querySelector('section[data-offer="AfterStarter"]')!;
    expect(textOf(card.querySelector('.label'))).toBe('TB Gym offer');
    expect(textOf(card.querySelector('h2'))).toBe('After this: Strength Base 1.');
    expect(card.querySelector('h2 bdi')!.getAttribute('dir')).toBe('auto');
    expect(textOf(card.querySelector('[data-offer-facts]'))).toBe(
      '4 weeks · 2 days a week · for people who’ve used a barbell.',
    );
    expect(textOf(card.querySelector('[data-offer-price]'))).toBe(
      'With Pro · USD 10 for 5 weeks · paying opens soon.',
    );
    expect(textOf(link(host))).toBe('See it');
    expect(link(host).getAttribute('aria-label')).toBe('See Strength Base 1');
    expect(link(host).getAttribute('href')).toBe(`/training/house-programs/${BASE_ONE_LISTING_ID}`);
    expect(link(host).classList).toContain('tb-button--outlined');
    // Never a way to buy on the card (L266).
    expect(textOf(card)).not.toContain('Get Pro');
    // In the last week "run the starter again" is plain words (L269).
    expect(textOf(card.querySelector('[data-offer-again]'))).toBe(
      'or run the starter again, a little heavier, free.',
    );
    expect(card.querySelector('[data-offer-again-link]')).toBeNull();
  });

  it('links "run the starter again" to the Programs place once the starter is finished', async () => {
    const { host } = await render(offer(afterStarterOfferView({ starterFinished: true })));

    const again = host.querySelector<HTMLAnchorElement>('a[data-offer-again-link]')!;
    expect(textOf(again)).toBe('run the starter again');
    expect(again.getAttribute('href')).toBe('/training/house-programs');
    expect(textOf(host.querySelector('[data-offer-again]'))).toBe(
      'or run the starter again, a little heavier, free.',
    );
    // In the order read: See it, run the starter again, then Not interested.
    const controls = [...host.querySelectorAll('a, button')].map((element) => textOf(element));
    expect(controls).toEqual(['See it', 'run the starter again', 'Not interested']);
  });

  it('names a stalled lift and its set, with "See the programs"', async () => {
    const { host } = await render(offer(stallOfferView()));

    const card = host.querySelector('section[data-offer="Stall"]')!;
    expect(textOf(card.querySelector('.label'))).toBe('TB Gym offer');
    expect(textOf(card.querySelector('h2'))).toBe(
      'Your Bench press has been 65 kg × 6 for three workouts.',
    );
    expect(card.querySelector('h2 bdi')!.textContent).toBe('Bench press');
    expect(textOf(card.querySelector('h2 + p'))).toBe(
      'A program can get it moving again. Week 1 is free to read.',
    );
    expect(textOf(link(host))).toBe('See the programs');
    expect(link(host).getAttribute('href')).toBe('/training/house-programs');
    expect(link(host).classList).toContain('tb-button--outlined');
  });

  it('sends "Not interested" once after a fresh token, shows it loading, and tells the parent on 204', async () => {
    const answer = new Subject<void>();
    const { fixture, host, notInterested, order, answers } = await render(offer(stallOfferView()), {
      send: () => answer,
    });

    dismiss(host).click();
    dismiss(host).click();
    await settle(fixture);
    expect(order).toEqual(['token', `put Stall ${BENCH_ID}`]);
    expect(notInterested).toHaveBeenCalledTimes(1);
    expect(dismiss(host).classList).toContain('tb-button--loading');
    expect(answers).toEqual([]);

    answer.next();
    answer.complete();
    await settle(fixture);
    expect(answers).toEqual(['kept']);
  });

  it('names the plan in the PUT on Pro on', async () => {
    const { fixture, host, order } = await render(offer(proOnOfferView()));
    dismiss(host).click();
    await settle(fixture);
    expect(order).toEqual(['token', `put ProOn ${PRO_PLAN_ID}`]);
  });

  it('keeps the card with its words when the answer could not be saved, and sends again on a tap', async () => {
    let fail = true;
    const { fixture, host, notInterested, answers } = await render(offer(proOnOfferView()), {
      send: () => (fail ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(undefined)),
    });

    dismiss(host).click();
    await settle(fixture);
    const alert = host.querySelector('[role="alert"]');
    expect(textOf(alert)).toBe('Couldn’t save that. Check your connection and try again.');
    expect(answers).toEqual([]);
    expect(dismiss(host).classList).not.toContain('tb-button--loading');

    fail = false;
    dismiss(host).click();
    await settle(fixture);
    expect(notInterested).toHaveBeenCalledTimes(2);
    expect(answers).toEqual(['kept']);
  });

  it('says a server error as a lost connection', async () => {
    const { fixture, host, answers } = await render(offer(proOnOfferView()), {
      send: () => throwError(() => new HttpErrorResponse({ status: 500 })),
    });
    dismiss(host).click();
    await settle(fixture);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(answers).toEqual([]);
  });

  for (const status of [403, 404, 409]) {
    it(`tells the parent with no words when the offer is no longer theirs (${status})`, async () => {
      const { fixture, host, answers } = await render(offer(afterStarterOfferView()), {
        send: () => throwError(() => new HttpErrorResponse({ status })),
      });
      dismiss(host).click();
      await settle(fixture);
      expect(answers).toEqual(['gone']);
      expect(host.querySelector('[role="alert"]')).toBeNull();
    });
  }
});
