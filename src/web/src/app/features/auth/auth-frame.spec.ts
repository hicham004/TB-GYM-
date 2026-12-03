import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Params, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BrowserBar, DARK_BAR_COLOR, LIGHT_BAR_COLOR } from '../../core/theme/browser-bar';
import { query, settle } from '../../../testing/dom';
import { AuthFrame } from './auth-frame';

@Component({
  imports: [AuthFrame],
  template: `
    @if (shown()) {
      <app-auth-frame [embedded]="embedded()"><h1>Sign in</h1></app-auth-frame>
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly embedded = signal(false);
}

/** TB Gym's own sign-up, as `/train` and its form draw the frame (notes plan N9a2). */
@Component({
  imports: [AuthFrame],
  template: `
    <app-auth-frame wide forTrainees [embedded]="embedded()"
      ><h1>Train with TB Gym.</h1></app-auth-frame
    >
  `,
})
class TraineeHost {
  readonly embedded = signal(false);
}

/** `/train` itself (CX06a): Sign in at the header's inline end, with the query the page gives it. */
@Component({
  imports: [AuthFrame],
  template: `
    <app-auth-frame wide forTrainees [embedded]="embedded()" [signIn]="signIn()"
      ><h1>Train with TB Gym. Free.</h1></app-auth-frame
    >
  `,
})
class TrainHost {
  readonly embedded = signal(false);
  readonly signIn = signal<Params | null>({ returnUrl: '/train' });
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** index.html's two bar colours, one per device scheme. */
function addThemeColors(): void {
  for (const [media, color] of [
    ['(prefers-color-scheme: light)', LIGHT_BAR_COLOR],
    ['(prefers-color-scheme: dark)', DARK_BAR_COLOR],
  ]) {
    // Attributes, as index.html writes them: jsdom's meta element has no `media` property.
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('media', media);
    meta.setAttribute('content', color);
    document.head.append(meta);
  }
}

const darkSchemeBar = () =>
  document.querySelector('meta[name="theme-color"][media*="dark"]')?.getAttribute('content');

/**
 * Audit UIQ-9: the signed-out pages stay light whatever the device's scheme (the lead's call), while
 * the browser's bar went dark under a dark scheme above a cream page. The bar now takes their cream.
 */
describe('the browser bar over the signed-out pages', () => {
  beforeEach(addThemeColors);
  afterEach(() => {
    TestBed.resetTestingModule();
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
  });

  it('takes the page’s cream under a dark scheme while a signed-out page shows, and gives it back', async () => {
    await TestBed.configureTestingModule({ providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    await settle(fixture);
    expect(darkSchemeBar()).toBe(LIGHT_BAR_COLOR);

    fixture.componentInstance.shown.set(false);
    await settle(fixture);
    expect(darkSchemeBar()).toBe(DARK_BAR_COLOR);
  });

  it('follows the app’s shell when the frame is embedded in it', async () => {
    await TestBed.configureTestingModule({ providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.embedded.set(true);
    await settle(fixture);
    expect(darkSchemeBar()).toBe(DARK_BAR_COLOR);

    fixture.componentInstance.embedded.set(false);
    await settle(fixture);
    expect(darkSchemeBar()).toBe(LIGHT_BAR_COLOR);
  });

  it('stays light while one light page hands over to the next, and lets go only once each', () => {
    const bar = TestBed.inject(BrowserBar);
    const signIn = bar.holdLight();
    const register = bar.holdLight();
    signIn();
    signIn();
    expect(darkSchemeBar()).toBe(LIGHT_BAR_COLOR);
    register();
    expect(darkSchemeBar()).toBe(DARK_BAR_COLOR);
    // The light scheme's bar is cream all along.
    expect(
      document.querySelector('meta[name="theme-color"][media*="light"]')?.getAttribute('content'),
    ).toBe(LIGHT_BAR_COLOR);
  });
});

/**
 * Notes plan N9a2: the photo panel's summary is written for coaches ("meals, check-ins and messages for
 * every client"), which a trainee on Free does not get, so TB Gym's own sign-up keeps only the photo
 * and its tagline.
 */
describe('the words over the photo', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function draw<T>(host: new () => T) {
    await TestBed.configureTestingModule({ providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(host);
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('say what TB Gym does for coaches beside sign-in: the tagline and the summary', async () => {
    const { element } = await draw(Host);

    const scene = query(element, '.auth__panel .auth__scene');
    expect(textOf(scene.querySelector('.auth__tagline'))).toBe('The work behind every win.');
    expect(textOf(scene.querySelector('.auth__summary'))).toBe(
      'Training, meals, check-ins and messages for every client, in one place.',
    );
  });

  it('keep the photo and its tagline for trainees, without the coaches’ summary', async () => {
    const { element } = await draw(TraineeHost);

    const scene = query(element, '.auth__panel .auth__scene');
    expect(textOf(scene.querySelector('.auth__tagline'))).toBe('The work behind every win.');
    expect(element.querySelector('.auth__summary')).toBeNull();
    expect(element.textContent).not.toContain('check-ins and messages');
    // The rest of the frame is drawn as before: the wordmark, the wide column and the page in it.
    expect(element.querySelector('.auth__header')).not.toBeNull();
    expect(element.querySelector('.auth--wide')).not.toBeNull();
    expect(textOf(element.querySelector('.auth__content h1'))).toBe('Train with TB Gym.');
  });

  it('are not drawn at all for trainees inside the app’s shell, which has no photo', async () => {
    const { fixture, element } = await draw(TraineeHost);
    fixture.componentInstance.embedded.set(true);
    await settle(fixture);

    expect(element.querySelector('.auth__panel')).toBeNull();
    expect(element.querySelector('.auth--embedded')).not.toBeNull();
    expect(textOf(element.querySelector('.auth__content h1'))).toBe('Train with TB Gym.');
  });
});

describe('Sign in in the header (CX06a)', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function draw<T>(host: new () => T) {
    await TestBed.configureTestingModule({ providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(host);
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  const headerLinks = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('.auth__header a')).map((link) => [
      textOf(link),
      link.getAttribute('href'),
    ]);

  it('is drawn at the header’s inline end, after the wordmark, with the query it is given', async () => {
    const { fixture, element } = await draw(TrainHost);

    expect(headerLinks(element)).toEqual([
      ['TB.TB Gym', '/'],
      ['Sign in', '/auth/sign-in?returnUrl=%2Ftrain'],
    ]);
    expect(query(element, '.auth__header').lastElementChild?.matches('a.auth__sign-in')).toBe(true);

    // An empty query: sign-in alone, which sends a person where it sends anyone.
    fixture.componentInstance.signIn.set({});
    await settle(fixture);
    expect(headerLinks(element)[1]).toEqual(['Sign in', '/auth/sign-in']);

    fixture.componentInstance.signIn.set(null);
    await settle(fixture);
    expect(headerLinks(element)).toEqual([['TB.TB Gym', '/']]);
  });

  it('is not drawn by any other page, nor inside the app’s shell, which has no header', async () => {
    for (const host of [Host, TraineeHost]) {
      const { element } = await draw(host as new () => unknown);
      expect(element.querySelector('.auth__sign-in')).toBeNull();
      TestBed.resetTestingModule();
    }
    const { fixture, element } = await draw(TrainHost);
    fixture.componentInstance.embedded.set(true);
    await settle(fixture);
    expect(element.querySelector('.auth__header')).toBeNull();
    expect(element.querySelector('.auth__sign-in')).toBeNull();
  });
});
