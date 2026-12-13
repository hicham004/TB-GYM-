import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { field, query, settle } from '../../../testing/dom';
import type { DayOfWeek } from '../../core/api/api.models';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { FinishCalendar, type CalendarAnswer } from './finish-calendar';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/**
 * The ask on Thursday 17 December 2026 in Beirut, Tuesday, Thursday and Saturday chosen, its box at 18:30, unless a test
 * says otherwise; its answers are collected.
 */
async function render(
  options: { days?: readonly DayOfWeek[]; today?: string; time?: string } = {},
) {
  await TestBed.configureTestingModule({
    imports: [FinishCalendar],
    providers: [
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FinishCalendar);
  fixture.componentRef.setInput('days', options.days ?? ['Tuesday', 'Thursday', 'Saturday']);
  fixture.componentRef.setInput('today', options.today ?? '2026-12-17');
  fixture.componentRef.setInput('zone', 'Asia/Beirut');
  fixture.componentRef.setInput('time', options.time ?? '18:30');
  const answers: CalendarAnswer[] = [];
  fixture.componentInstance.answered.subscribe((answer) => answers.push(answer));
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  await settle(fixture);
  return { fixture, host, answers };
}

const add = (host: HTMLElement) => query<HTMLAnchorElement>(host, 'a[data-calendar-add]');

/** A press of the link, its navigation held back: jsdom follows no link. */
function follow(link: HTMLAnchorElement): void {
  link.addEventListener('click', (event) => event.preventDefault(), { once: true });
  link.click();
}

describe('FinishCalendar (the trainee fix plan’s CX29b1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('asks before the next chosen day’s session, its box filled, with the file’s link and “Not now”', async () => {
    const { host } = await render();

    const ask = query<HTMLElement>(host, '[data-calendar-ask]');
    expect(ask.getAttribute('role')).toBe('group');
    const heading = query<HTMLElement>(ask, 'h3');
    expect(words(heading)).toBe('Want a reminder before Saturday’s session?');
    expect(ask.getAttribute('aria-labelledby')).toBe(heading.id);
    const box = field(host, 'Session time');
    // The kit's typed time, never a picker the browser draws (plan §2 rule 8).
    expect(box.type).toBe('text');
    expect(box.getAttribute('inputmode')).toBe('decimal');
    expect(box.value).toBe('18:30');
    expect(words(query(host, '.tb-field__support'))).toBe('On the 24-hour clock, such as 18:30.');
    const link = add(host);
    expect(words(link)).toBe('Add to my calendar');
    expect(link.getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=18:30&tenantId=tenant-house',
    );
    // A plain link: no download, no new tab, so an iPhone hands the file to Calendar (L416).
    expect(link.hasAttribute('download')).toBe(false);
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.classList).toContain('tb-button--filled');
    expect(words(query(host, 'button[data-calendar-not-now]'))).toBe('Not now');
    // The promise is the plan's alone: no word of an alarm's minutes.
    expect(words(host)).not.toMatch(/minute/i);
  });

  it('says “tomorrow’s” when the next chosen day is tomorrow', async () => {
    const { host } = await render({ days: ['Friday', 'Monday'] });

    expect(words(query(host, 'h3'))).toBe('Want a reminder before tomorrow’s session?');
  });

  it('follows the box as it is typed, and falls back to the time it was filled with while it reads as no time', async () => {
    const { fixture, host } = await render();
    const box = field(host, 'Session time');

    box.value = '07:15';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(add(host).getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=07:15&tenantId=tenant-house',
    );

    // Read as the kit reads a typed time, before the box is left: a press straight from the box carries it.
    box.value = '7pm';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(add(host).getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=19:00&tenantId=tenant-house',
    );
    box.dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(box.value).toBe('19:00');

    box.value = 'soon';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(add(host).getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=18:30&tenantId=tenant-house',
    );

    box.value = '';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(add(host).getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=18:30&tenantId=tenant-house',
    );
  });

  it('opens Google’s “add event” link in a new tab on Android', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID);
    const { fixture, host } = await render();

    const link = add(host);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('href')).toBe(
      'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Training%20%C2%B7%20TB%20Gym' +
        '&dates=20261219T183000%2F20261219T193000&ctz=Asia%2FBeirut' +
        '&recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3DTU%2CTH%2CSA',
    );

    const box = field(host, 'Session time');
    box.value = '06:00';
    box.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(new URL(add(host).href).searchParams.get('dates')).toBe(
      '20261219T060000/20261219T070000',
    );
  });

  it('becomes one line after the press, which takes focus, and says so once', async () => {
    const { fixture, host, answers } = await render();

    const link = add(host);
    follow(link);
    // The link stays in the page while its click is handled, so it is followed.
    expect(link.isConnected).toBe(true);
    await settle(fixture);
    await settle(fixture);

    expect(host.querySelector('[data-calendar-ask]')).toBeNull();
    const line = query<HTMLElement>(host, '[data-calendar-added]');
    expect(words(line)).toBe('Save the events in your calendar.');
    expect(line.getAttribute('role')).toBe('status');
    expect(document.activeElement).toBe(line);
    expect(answers).toEqual(['added']);
  });

  it('tells the player on “Not now” and sends nothing', async () => {
    const { fixture, host, answers } = await render();

    query<HTMLButtonElement>(host, 'button[data-calendar-not-now]').click();
    await settle(fixture);

    expect(answers).toEqual(['not-now']);
    expect(host.querySelector('[data-calendar-added]')).toBeNull();
  });
});
