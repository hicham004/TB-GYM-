import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InstallOffer } from '../../core/pwa/install-prompt';
import { InstallPrompt } from '../../core/pwa/install-prompt';
import { press, settle } from '../../../testing/dom';
import { InstallCard } from './install-card';

type Variant = 'card' | 'banner' | 'finish';

/** What a sighted reader sees: the words but for the ones only a screen reader hears. */
function seen(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('.tb-visually-hidden').forEach((part) => part.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** What a screen reader hears: the words but for the ones hidden from it. */
function heard(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((part) => part.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** iOS 26 and 27's steps (CX29b2, L423), as seen and as heard. */
const STEPS_SEEN = [
  'Tap ⋯, then Share',
  'Choose Add to Home Screen',
  'Keep Open as Web App on',
  'Tap Add',
];
const STEPS_HEARD = [
  'Tap More, then Share',
  'Choose Add to Home Screen',
  'Keep Open as Web App on',
  'Tap Add',
];

async function render(
  offers: { offer?: InstallOffer; bannerOffer?: InstallOffer },
  variant: Variant = 'card',
  install: () => Promise<unknown> = () => Promise.resolve('accepted'),
) {
  const prompt = {
    offer: signal<InstallOffer>(offers.offer ?? null),
    // An explicit null is a dismissed banner; only an omitted one follows the card's offer.
    bannerOffer: signal<InstallOffer>(
      'bannerOffer' in offers ? (offers.bannerOffer ?? null) : (offers.offer ?? null),
    ),
    install: vi.fn(install),
    dismissBanner: vi.fn(),
  };
  await TestBed.configureTestingModule({
    imports: [InstallCard],
    providers: [{ provide: InstallPrompt, useValue: prompt }],
  }).compileComponents();
  const fixture = TestBed.createComponent(InstallCard);
  fixture.componentRef.setInput('variant', variant);
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, prompt, closed };
}

describe('InstallCard', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('draws nothing where the app cannot be installed, or already is', async () => {
    const { host } = await render({ offer: null });

    expect(host.querySelector('section')).toBeNull();
    expect(host.textContent?.trim()).toBe('');
  });

  it('offers Install where the browser installs on request, named for the app and its icon', async () => {
    const { host } = await render({ offer: 'prompt' });

    const region = host.querySelector('section');
    expect(region?.getAttribute('aria-labelledby')).toBe(host.querySelector('h2')?.id);
    expect(host.querySelector('h2')?.textContent).toBe('Add TB Gym to your home screen');
    expect(host.textContent).toContain('Open it like any app');
    expect(host.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(host.querySelector('img')?.getAttribute('src')).toBe('icons/icon-192.png');
    expect(host.querySelectorAll('button')).toHaveLength(1);
  });

  it('asks the browser when Install is pressed, and shows it is working until it answers', async () => {
    let answer!: () => void;
    const { fixture, host, prompt } = await render(
      { offer: 'prompt' },
      'card',
      () => new Promise((resolve) => (answer = () => resolve('accepted'))),
    );

    press(host, 'Install app');
    await settle(fixture);

    expect(prompt.install).toHaveBeenCalledTimes(1);
    expect(host.querySelector('button')?.getAttribute('aria-disabled')).toBe('true');
    // A second press while the browser's dialog is open does nothing.
    host.querySelector('button')?.click();
    expect(prompt.install).toHaveBeenCalledTimes(1);

    answer();
    await settle(fixture);
    expect(host.querySelector('button')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('gives an iPhone iOS 26 and 27’s steps, ⋯ heard as “More” and its marks beside the words, and no button to press (CX29b2)', async () => {
    const { host } = await render({ offer: 'ios' });

    const steps = [...host.querySelectorAll('li')];
    expect(steps.map(seen)).toEqual(STEPS_SEEN);
    expect(steps.map(heard)).toEqual(STEPS_HEARD);
    // The ⋯ and Share marks sit beside the first step's words, never in their place, and are hidden from screen readers.
    const marks = [...steps[0].querySelectorAll('app-icon')];
    expect(marks.map((mark) => mark.getAttribute('name'))).toEqual(['more', 'share']);
    expect(marks.every((mark) => mark.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(steps[0].querySelector('svg path')).not.toBeNull();
    // Under the list, quieter: the bar's own Share button.
    const note = host.querySelector('.steps-note')!;
    expect(seen(note)).toBe('If you see a Share button in the bar, tap it instead of ⋯.');
    expect(heard(note)).toBe('If you see a Share button in the bar, tap it instead of More.');
    expect(host.querySelector('ol + p.steps-note')).not.toBeNull();
    expect(host.querySelector('button')).toBeNull();
  });

  it('gives the same steps on the banner and at the finish, one set for every iPhone (L424)', async () => {
    for (const variant of ['banner', 'finish'] as const) {
      const { host } = await render({ offer: 'ios' }, variant);

      const steps = [...host.querySelectorAll('li')];
      expect(steps.map(seen)).toEqual(STEPS_SEEN);
      expect(steps.map(heard)).toEqual(STEPS_HEARD);
      expect(host.querySelector('.steps-note')).not.toBeNull();
      expect([...host.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
        'Not now',
      ]);
      TestBed.resetTestingModule();
    }
  });

  it('is a card on Me: it offers even after the banner was dismissed, and cannot be dismissed', async () => {
    const { host } = await render({ offer: 'prompt', bannerOffer: null }, 'card');

    expect(host.querySelector('section')).not.toBeNull();
    expect(host.textContent).not.toContain('Not now');
  });

  it('is a banner on Today: gone once dismissed, and "Not now" dismisses it', async () => {
    const hidden = await render({ offer: 'prompt', bannerOffer: null }, 'banner');
    expect(hidden.host.querySelector('section')).toBeNull();
    TestBed.resetTestingModule();

    const { fixture, host, prompt } = await render({ offer: 'ios', bannerOffer: 'ios' }, 'banner');
    expect(host.querySelector('section')?.classList.contains('is-banner')).toBe(true);
    press(host, 'Not now');
    await settle(fixture);

    expect(prompt.dismissBanner).toHaveBeenCalledTimes(1);
  });

  it('at the first finish: “Keep TB Gym on your home screen”, “It opens straight to your week.”, Install and Not now (CX29b2)', async () => {
    const { fixture, host, prompt } = await render({ offer: 'prompt' }, 'finish');

    const heading = host.querySelector('h3')!;
    expect(host.querySelector('h2')).toBeNull();
    expect(heading.textContent?.trim()).toBe('Keep TB Gym on your home screen');
    expect(heading.querySelector('[translate="no"]')?.textContent).toBe('TB Gym');
    // A script can focus it (after the calendar ask's "Not now"); the keyboard's Tab passes it by.
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(host.querySelector('section')?.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(host.querySelector('section')?.getAttribute('data-install')).toBe('finish');
    expect(host.querySelector('.body p')?.textContent?.trim()).toBe(
      'It opens straight to your week.',
    );
    expect(host.textContent).not.toContain('Open it like any app');
    expect(host.querySelector('ol')).toBeNull();
    expect([...host.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Install app',
      'Not now',
    ]);
    expect((fixture.nativeElement as HTMLElement).classList).toContain('is-finish');

    press(host, 'Install app');
    await settle(fixture);
    expect(prompt.install).toHaveBeenCalledTimes(1);
  });

  it('at the first finish shows even after a banner was put away, and its “Not now” puts the banner away too', async () => {
    const { fixture, host, prompt, closed } = await render(
      { offer: 'ios', bannerOffer: null },
      'finish',
    );
    expect(host.querySelector('section')).not.toBeNull();

    press(host, 'Not now');
    await settle(fixture);

    expect(prompt.dismissBanner).toHaveBeenCalledTimes(1);
    expect(host.querySelector('section')).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('at the first finish draws nothing where the app cannot be installed, or already is', async () => {
    const { host } = await render({ offer: null }, 'finish');

    expect(host.querySelector('section')).toBeNull();
    expect(host.textContent?.trim()).toBe('');
  });

  it('says it is closed once the browser answered Install and nothing more is offered', async () => {
    const { fixture, host, prompt, closed } = await render({ offer: 'prompt' }, 'finish', () => {
      prompt.offer.set(null);
      return Promise.resolve('accepted');
    });

    press(host, 'Install app');
    await settle(fixture);

    expect(host.querySelector('section')).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('puts Install and Not now together on the banner', async () => {
    const { host } = await render({ offer: 'prompt' }, 'banner');

    expect([...host.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Install app',
      'Not now',
    ]);
  });
});
