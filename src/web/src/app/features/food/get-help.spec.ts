import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { from } from 'rxjs';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { settle } from '../../../testing/dom';
import { housePlansView } from '../../../testing/house-program-fixtures';
import { HousePlansApi } from '../account/house-plans-api';
import { type HousePlans, toHousePlans } from '../account/house-plans.models';
import { GetHelpPage } from './get-help';

const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(
  options: {
    /** The open space is TB Gym's own; true unless a test says otherwise. */
    house?: boolean;
    plans?: () => Promise<HousePlans>;
  } = {},
) {
  const housePlans = {
    plans: vi.fn(() =>
      from((options.plans ?? (() => Promise.resolve(toHousePlans(housePlansView()))))()),
    ),
  };
  await TestBed.configureTestingModule({
    imports: [GetHelpPage],
    providers: [
      { provide: HousePlansApi, useValue: housePlans },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({
            tenantId: 'tenant-house',
            isHouse: options.house ?? true,
          }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(GetHelpPage);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, housePlans };
}

const withContact = (hours: string | null) => () =>
  Promise.resolve(
    toHousePlans(housePlansView({ contact: { whatsAppNumber: '+96170123456', hours } })),
  );

/** The trainee fix plan's CX17b1 item 7: Get help. */
describe('Get help', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('says where to turn, in the plan’s words, with the signs as a list', async () => {
    const { host } = await render();
    expect(words(host.querySelector('h1'))).toBe('Get help');
    expect(words(host.querySelector('.lede'))).toBe(
      'If food or training feels out of control, you don’t have to figure it out alone.',
    );
    expect(words(host.querySelector('#help-signs'))).toBe('Signs to watch for');
    expect(Array.from(host.querySelectorAll('[data-signs] li'), words)).toEqual([
      'Eating much less than you need',
      'Skipping meals to make up for food',
      'Training to burn food off',
      'Feeling out of control around food',
    ]);
    expect(host.textContent).toContain('If any of these sounds like you, talk to a doctor.');
    // It reassures: no serif word, no coach.
    expect(host.querySelector('[class*="serif"], em')).toBeNull();
    expect(host.textContent).not.toMatch(/coach/i);
  });

  it('says what the National Lifeline reaches, and Call 1564 dials it as the page’s one filled button', async () => {
    const { host } = await render();
    expect(words(host.querySelector('#help-lifeline'))).toBe(
      'The National Lifeline, 1564, is Lebanon’s line for emotional support and suicide prevention: free, confidential, 24/7.',
    );
    const call = host.querySelector<HTMLAnchorElement>('a[data-call]')!;
    expect(words(call)).toBe('Call 1564');
    expect(call.getAttribute('href')).toBe('tel:1564');
    expect(call.classList).toContain('tb-button--filled');
    expect(host.querySelectorAll('.tb-button--filled')).toHaveLength(1);
  });

  it('shows Membership’s WhatsApp sentence where the house sends a contact, with its hours, and the health line', async () => {
    const { host } = await render({ plans: withContact('Mon–Fri, 9:00–17:00') });
    const contact = host.querySelector('[data-contact]')!;
    expect(Array.from(contact.querySelectorAll('p'), words)).toEqual([
      'Questions about your plan? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab) · Mon–Fri, 9:00–17:00.',
      'Please don’t send health details on WhatsApp.',
    ]);
    const number = contact.querySelector<HTMLAnchorElement>('a.contact-number')!;
    expect(number.getAttribute('href')).toBe('https://wa.me/96170123456');
    expect(number.getAttribute('target')).toBe('_blank');
    expect(number.getAttribute('rel')).toBe('noopener noreferrer');
    const shown = number.querySelector('span[dir="ltr"]')!;
    expect(shown.getAttribute('translate')).toBe('no');
    expect(words(shown)).toBe('+96170123456');
  });

  it('shows the number alone with no hours set', async () => {
    const { host } = await render({ plans: withContact(null) });
    expect(words(host.querySelector('[data-contact] p'))).toBe(
      'Questions about your plan? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab).',
    );
  });

  it('shows no WhatsApp line when the house sends no contact, or its read fails', async () => {
    const none = await render();
    expect(none.host.querySelector('[data-contact]')).toBeNull();
    expect(none.host.textContent).not.toContain('WhatsApp');
    TestBed.resetTestingModule();

    const failed = await render({
      plans: () => Promise.reject(new HttpErrorResponse({ status: 404 })),
    });
    expect(failed.host.querySelector('[data-contact]')).toBeNull();
    expect(failed.host.querySelector('[data-call]')).not.toBeNull();
  });

  it('asks the house’s plans read only in TB Gym’s own space', async () => {
    const house = await render();
    expect(house.housePlans.plans).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();

    const coached = await render({ house: false, plans: withContact(null) });
    expect(coached.housePlans.plans).not.toHaveBeenCalled();
    expect(coached.host.querySelector('[data-contact]')).toBeNull();
    expect(words(coached.host.querySelector('h1'))).toBe('Get help');
  });
});
