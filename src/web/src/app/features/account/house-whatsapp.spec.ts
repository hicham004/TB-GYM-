import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { settle } from '../../../testing/dom';
import {
  HouseWhatsApp,
  messagePlan,
  whatsAppMessages,
  type HouseWhatsAppKind,
  type WhatsAppContact,
} from './house-whatsapp';

const NUMBER = '+96170123456';
const HOURS = 'Mon to Sat, 9:00 to 18:00';
const HEALTH = 'Please don’t send health details on WhatsApp.';

async function render(
  kind: HouseWhatsAppKind,
  contact: WhatsAppContact,
  message = whatsAppMessages.plans(),
  onBrand = false,
) {
  const fixture = TestBed.createComponent(HouseWhatsApp);
  fixture.componentRef.setInput('kind', kind);
  fixture.componentRef.setInput('contact', contact);
  fixture.componentRef.setInput('message', message);
  fixture.componentRef.setInput('onBrand', onBrand);
  await settle(fixture);
  return fixture.nativeElement as HTMLElement;
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Each place's opening words, which the number and its hours follow (CX30 item 6). */
const OPENINGS: Record<HouseWhatsAppKind, string> = {
  join: 'Questions first? WhatsApp us at',
  'no-email': 'Still nothing after 5 minutes? WhatsApp us at',
  trouble: 'Something wrong, or it’s taking long? Message TB Gym on WhatsApp at',
  plan: 'Questions about your plan? Message TB Gym on WhatsApp at',
  plans: 'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at',
  ask: 'Questions first? Ask us on WhatsApp at',
  paid: 'Questions? Ask us on WhatsApp at',
};

/** The trainee fix plan's CX30 (the owner's Q2 (a)): TB Gym's WhatsApp, one line drawn alike everywhere. */
describe('HouseWhatsApp', () => {
  afterEach(() => TestBed.resetTestingModule());

  for (const [kind, opening] of Object.entries(OPENINGS) as [HouseWhatsAppKind, string][]) {
    it(`says “${opening} …” with the hours after the number, then the health line (${kind})`, async () => {
      const host = await render(kind, { number: NUMBER, hours: HOURS });

      const lines = host.querySelectorAll(':scope > p');
      expect(lines.length).toBe(2);
      expect(textOf(lines[0])).toBe(`${opening} ${NUMBER} (opens in a new tab) · ${HOURS}.`);
      expect(textOf(lines[1])).toBe(HEALTH);
      expect(textOf(lines[0].querySelector('bdi[dir="auto"]'))).toBe(HOURS);
    });

    it(`says the number alone, with no hours set (${kind})`, async () => {
      const host = await render(kind, { number: NUMBER, hours: null });

      expect(textOf(host.querySelector(':scope > p'))).toBe(
        `${opening} ${NUMBER} (opens in a new tab).`,
      );
      expect(host.querySelector('bdi')).toBeNull();
      expect(host.textContent).not.toContain('·');
    });
  }

  it('links the number to a chat that opens with the message, outside the app, its name saying so', async () => {
    const message = whatsAppMessages.membership();
    const host = await render('plan', { number: '+961 70 123 456', hours: HOURS }, message);

    const links = host.querySelectorAll('a');
    expect(links.length).toBe(1);
    const link = links[0];
    expect(link.className).toBe('contact-number');
    expect(link.getAttribute('href')).toBe(
      `https://wa.me/96170123456?text=${encodeURIComponent(message)}`,
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(textOf(link)).toBe('+961 70 123 456 (opens in a new tab)');
    const number = link.querySelector('span[dir="ltr"]')!;
    expect(number.getAttribute('translate')).toBe('no');
    expect(textOf(link.querySelector('.tb-visually-hidden'))).toBe('(opens in a new tab)');
    // Quiet text, never a button.
    expect(host.querySelector('button, .tb-button')).toBeNull();
    expect(host.hasAttribute('data-contact')).toBe(true);
  });

  it('takes the brand card’s colours on the open ask alone', async () => {
    expect((await render('plan', { number: NUMBER, hours: null })).classList).not.toContain(
      'on-brand',
    );
    TestBed.resetTestingModule();
    expect(
      (await render('plan', { number: NUMBER, hours: null }, whatsAppMessages.plans(), true))
        .classList,
    ).toContain('on-brand');
  });

  it('draws nothing for a number with no wa.me address', async () => {
    const host = await render('plans', { number: '+12345', hours: HOURS });

    expect(host.querySelector('p, a')).toBeNull();
  });
});

describe('the ready messages (CX30 item 4)', () => {
  it('end, after a blank line, with the health line, and name no person, email, amount or day', () => {
    const messages = [
      whatsAppMessages.joining(),
      whatsAppMessages.noEmail(),
      whatsAppMessages.plans(),
      whatsAppMessages.paying('Pro'),
      whatsAppMessages.sent('Max'),
      whatsAppMessages.membership(),
    ];
    expect(messages).toEqual([
      `Hi TB Gym, I have a question about joining.\n\n${HEALTH}`,
      `Hi TB Gym, I signed up, but the email with my link hasn’t come.\n\n${HEALTH}`,
      `Hi TB Gym, I have a question about TB Gym’s plans.\n\n${HEALTH}`,
      `Hi TB Gym, I have a question about paying for Pro.\n\n${HEALTH}`,
      `Hi TB Gym, I sent the money for Max, and I have a question.\n\n${HEALTH}`,
      `Hi TB Gym, I have a question about my membership.\n\n${HEALTH}`,
    ]);
    for (const message of messages) {
      expect(message).not.toMatch(/@|\d|USD|LBP|\$/);
    }
  });

  it('name a plan by its tier from the one source, else by its own name', () => {
    expect(messagePlan('ProPlus', 'Pro+ Strength')).toBe('Pro');
    expect(messagePlan('Max', 'Max Coaching')).toBe('Max');
    expect(messagePlan(null, 'Strength block')).toBe('Strength block');
    expect(messagePlan(undefined, 'Strength block')).toBe('Strength block');
  });
});
