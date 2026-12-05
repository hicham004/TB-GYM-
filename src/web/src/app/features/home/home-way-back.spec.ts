import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { query, settle } from '../../../testing/dom';
import { KEPT_SIGNED_IN } from '../../core/auth/kept-on-this-phone';
import { HomeWayBack, WAY_BACK_BLOCK_SIZE } from './home-way-back';

/** The bar's observer, run by hand: jsdom lays nothing out and has no ResizeObserver. */
let resized: (() => void) | null = null;
const disconnect = vi.fn();

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(HomeWayBack);
  const hid: boolean[] = [];
  fixture.componentInstance.hid.subscribe((focused) => hid.push(focused));
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, hid };
}

describe('HomeWayBack (trainee fix plan CX08b, Q8)', () => {
  beforeEach(() => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    localStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      height: 64,
    } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    resized = null;
    document.documentElement.style.removeProperty(WAY_BACK_BLOCK_SIZE);
    TestBed.resetTestingModule();
  });

  it('is a region named Welcome back that says so, with Open my week to sign-in and Hide, and takes no focus', async () => {
    const before = document.activeElement;
    const { host } = await render();

    const region = query(host, 'section');
    expect(region.getAttribute('aria-label')).toBe('Welcome back');
    expect(query(region, 'p').textContent?.trim()).toBe('Welcome back.');
    const open = query<HTMLAnchorElement>(region, 'a');
    expect(open.getAttribute('href')).toBe('/auth/sign-in');
    expect(open.textContent?.replace(/\s+/g, ' ').trim()).toBe('Open my week→');
    expect(query(open, '.quiet__mark').getAttribute('aria-hidden')).toBe('true');
    expect(query<HTMLButtonElement>(region, 'button').textContent?.trim()).toBe('Hide');
    expect(query<HTMLButtonElement>(region, 'button').type).toBe('button');
    expect(document.activeElement).toBe(before);
  });

  it('publishes the room it takes at the window’s foot, follows its height, and takes it back when it goes', async () => {
    const { fixture } = await render();
    const root = document.documentElement;

    expect(root.style.getPropertyValue(WAY_BACK_BLOCK_SIZE)).toBe(
      'calc(64px + 12px + env(safe-area-inset-bottom, 0px))',
    );
    vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue({
      height: 128,
    } as DOMRect);
    resized?.();
    expect(root.style.getPropertyValue(WAY_BACK_BLOCK_SIZE)).toBe(
      'calc(128px + 12px + env(safe-area-inset-bottom, 0px))',
    );

    fixture.destroy();
    expect(root.style.getPropertyValue(WAY_BACK_BLOCK_SIZE)).toBe('');
    expect(disconnect).toHaveBeenCalled();
  });

  it('Hide removes the mark alone; what was kept moves to this tab, and the page hears whether it held the focus', async () => {
    const { host, hid } = await render();
    const hide = query<HTMLButtonElement>(host, 'button');

    hide.click();
    expect(hid).toEqual([false]);
    expect(localStorage.getItem(KEPT_SIGNED_IN)).toBeNull();
    expect(localStorage.getItem('tb.me:user-rana:first-run.not-now')).toBeNull();
    expect(sessionStorage.getItem('tb.me:user-rana:first-run.not-now')).toBe('closed');

    hide.focus();
    hide.click();
    expect(hid).toEqual([false, true]);
  });
});
