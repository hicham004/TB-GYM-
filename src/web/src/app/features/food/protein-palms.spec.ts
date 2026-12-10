import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../core/auth/auth.store';
import { KEPT_SIGNED_IN, KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { settle } from '../../../testing/dom';
import { FOOD_PALMS, palmsAfterTap, palmsKept, ProteinPalms } from './protein-palms';

const ACCOUNT = 'account-sami';
const KEY = `tb.me:${ACCOUNT}:${FOOD_PALMS}`;
const TODAY = '2026-12-03';

@Component({
  imports: [ProteinPalms],
  template: `<app-protein-palms [day]="day()" />`,
})
class Host {
  readonly day = signal(TODAY);
}

async function render() {
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { user: signal({ id: ACCOUNT }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const palms = () => [...host.querySelectorAll<HTMLButtonElement>('[data-palm]')];
  const pressed = () => palms().map((palm) => palm.getAttribute('aria-pressed'));
  const status = () => host.querySelector('[data-palms-count]')?.textContent?.trim() ?? '';
  const tap = async (palm: number) => {
    palms()[palm - 1].click();
    await settle(fixture);
  };
  return { fixture, host, palms, pressed, status, tap };
}

/** The trainee fix plan's CX17c item 4: "Protein today", four palms kept on this phone alone. */
describe('Protein today', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('is a group named “Protein today” of four palms, each named and pressed or not, none ticked at first', async () => {
    const { host, palms, pressed, status } = await render();
    const group = host.querySelector('[role="group"]')!;
    const heading = host.querySelector(`#${group.getAttribute('aria-labelledby')}`);
    expect(heading?.textContent?.trim()).toBe('Protein today');
    expect(palms().map((palm) => palm.textContent?.trim())).toEqual([
      'Palm 1',
      'Palm 2',
      'Palm 3',
      'Palm 4',
    ]);
    expect(palms().every((palm) => palm.type === 'button')).toBe(true);
    expect(pressed()).toEqual(['false', 'false', 'false', 'false']);
    expect(host.querySelector('[data-palms-count]')?.getAttribute('role')).toBe('status');
    expect(status()).toBe('Protein today · 0 of 4');
    expect(host.textContent).toContain(
      'Your palm ticks stay only on this phone. Signing out wipes them.',
    );
    // The drawings are hidden from screen readers.
    expect(
      [...host.querySelectorAll('svg')].every((svg) => svg.getAttribute('aria-hidden') === 'true'),
    ).toBe(true);
  });

  it('ticks up to a tapped palm, and a tap on the last palm ticked takes it back', async () => {
    const { pressed, status, tap } = await render();
    await tap(3);
    expect(pressed()).toEqual(['true', 'true', 'true', 'false']);
    expect(status()).toBe('Protein today · 3 of 4');
    await tap(3);
    expect(pressed()).toEqual(['true', 'true', 'false', 'false']);
    await tap(4);
    expect(status()).toBe('Protein today · 4 of 4');
    await tap(1);
    expect(status()).toBe('Protein today · 1 of 4');
    await tap(1);
    expect(status()).toBe('Protein today · 0 of 4');
  });

  it('keeps the count under the account and the house’s day, and nothing once none are ticked', async () => {
    const { tap } = await render();
    await tap(2);
    expect(sessionStorage.getItem(KEY)).toBe(`${TODAY}|2`);
    expect(localStorage.length).toBe(0);
    await tap(2);
    expect(sessionStorage.getItem(KEY)).toBe(`${TODAY}|1`);
    await tap(1);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('reads the ticks back on the same house day, and starts a new day at none', async () => {
    sessionStorage.setItem(KEY, `${TODAY}|2`);
    const first = await render();
    expect(first.status()).toBe('Protein today · 2 of 4');
    first.fixture.componentInstance.day.set('2026-12-04');
    await settle(first.fixture);
    expect(first.status()).toBe('Protein today · 0 of 4');
    expect(first.pressed()).toEqual(['false', 'false', 'false', 'false']);
  });

  it('keeps them in local storage while this browser holds a sign-in kept on this phone', async () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    const { tap } = await render();
    await tap(4);
    expect(localStorage.getItem(KEY)).toBe(`${TODAY}|4`);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('sends nothing anywhere', async () => {
    const { tap } = await render();
    await tap(2);
    await tap(4);
    TestBed.inject(HttpTestingController).verify();
  });

  it('is wiped with everything else at sign-out, through the helper', async () => {
    const { tap } = await render();
    await tap(3);
    TestBed.inject(KeptOnThisPhone).wipe();
    expect(sessionStorage.getItem(KEY)).toBeNull();
    TestBed.resetTestingModule();

    const again = await render();
    expect(again.status()).toBe('Protein today · 0 of 4');
  });

  it('works for the visit where storage throws, keeping nothing', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage refused');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage refused');
    });
    const { status, tap } = await render();
    await tap(2);
    expect(status()).toBe('Protein today · 2 of 4');
    await tap(3);
    expect(status()).toBe('Protein today · 3 of 4');
    vi.restoreAllMocks();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });
});

describe('the palms’ count', () => {
  it('reads only this day’s count, from 0 to 4', () => {
    expect(palmsKept(null, TODAY)).toBe(0);
    expect(palmsKept(`${TODAY}|3`, TODAY)).toBe(3);
    expect(palmsKept(`2026-12-02|3`, TODAY)).toBe(0);
    expect(palmsKept(`${TODAY}|5`, TODAY)).toBe(0);
    expect(palmsKept(`${TODAY}|two`, TODAY)).toBe(0);
    expect(palmsKept('nonsense', TODAY)).toBe(0);
  });

  it('ticks up to a palm, and takes the last one back', () => {
    expect(palmsAfterTap(0, 3)).toBe(3);
    expect(palmsAfterTap(4, 2)).toBe(2);
    expect(palmsAfterTap(2, 2)).toBe(1);
    expect(palmsAfterTap(1, 1)).toBe(0);
  });
});
