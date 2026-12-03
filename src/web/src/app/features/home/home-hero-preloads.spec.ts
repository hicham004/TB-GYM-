import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { HOME_FACES, preloadHomeFaces } from './home-faces';
import { HERO_PHONE_SIZES, preloadHeroPictures } from './home-hero-preloads';

const REGULAR = '/fonts/ibm-plex/IBMPlexSans-Regular.woff2';
const PHONE =
  '/images/home/client-today-460.avif 460w, /images/home/client-today-600.avif 600w, ' +
  '/images/home/client-today-760.avif 760w, /images/home/client-today-1140.avif 1140w';
const WINDOW =
  '/images/home/today-needs-you-dark-1x.avif 1x, /images/home/today-needs-you-dark.avif 2x';

/** The pictures the document asks for with itself, in order, with what each request says. */
function pictureRequests() {
  return Array.from(document.head.querySelectorAll('link[rel="preload"][as="image"]')).map(
    (link) => ({
      srcset: link.getAttribute('imagesrcset'),
      sizes: link.getAttribute('imagesizes'),
      media: link.getAttribute('media'),
      type: link.getAttribute('type'),
    }),
  );
}

/** Everything the document asks for with itself, in order: a picture by its first file, a font by its address. */
function requests(): string[] {
  return Array.from(document.head.querySelectorAll('link[rel="preload"]')).map(
    (link) => link.getAttribute('imagesrcset')?.split(' ')[0] ?? link.getAttribute('href') ?? '',
  );
}

/** The render's own request for the regular face (core/theme/regular-face.ts), written first, then `<base>`. */
function regularFaceAndBase(): void {
  const link = document.createElement('link');
  link.setAttribute('rel', 'preload');
  link.setAttribute('href', REGULAR);
  link.setAttribute('as', 'font');
  const base = document.createElement('base');
  base.setAttribute('href', '/');
  document.head.append(link, base);
}

const onTheServer = () =>
  TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });

describe('preloadHeroPictures', () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="preload"], base').forEach((link) => link.remove());
    TestBed.resetTestingModule();
  });

  it('writes the two pictures the hero draws, as its sources name them, for a wide screen alone', () => {
    regularFaceAndBase();
    onTheServer();
    TestBed.runInInjectionContext(() => preloadHeroPictures(false));
    // A second hero in the same render asks for nothing twice.
    TestBed.runInInjectionContext(() => preloadHeroPictures(false));

    expect(pictureRequests()).toEqual([
      // The four widths the hero's <source> names, at its sizes: the browser fetches the one it draws.
      { srcset: PHONE, sizes: HERO_PHONE_SIZES, media: '(min-width: 1100px)', type: 'image/avif' },
      { srcset: WINDOW, sizes: null, media: '(min-width: 1100px)', type: 'image/avif' },
    ]);
    expect(HERO_PHONE_SIZES).toBe('(min-width: 1100px) 350px, 300px');
  });

  it('on the private build asks for the phone alone: the stand-in photograph takes the window’s place', () => {
    regularFaceAndBase();
    onTheServer();
    TestBed.runInInjectionContext(() => preloadHeroPictures(true));

    expect(pictureRequests().map((request) => request.srcset)).toEqual([PHONE]);
    expect(document.head.innerHTML).not.toContain('today-needs-you-dark');
  });

  it('puts the pictures first, then the homepage’s faces, then the regular face, all before <base>', () => {
    regularFaceAndBase();
    onTheServer();
    // As the render runs them: the page's constructor before its hero's.
    TestBed.runInInjectionContext(() => preloadHomeFaces());
    TestBed.runInInjectionContext(() => preloadHeroPictures(false));

    expect(requests()).toEqual([
      '/images/home/client-today-460.avif',
      '/images/home/today-needs-you-dark-1x.avif',
      ...HOME_FACES,
      REGULAR,
    ]);
    expect(document.head.lastElementChild?.tagName).toBe('BASE');
  });

  it('asks for nothing in the browser: hydration and a way back to the homepage add no request', () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
    TestBed.runInInjectionContext(() => preloadHeroPictures(false));

    expect(pictureRequests()).toEqual([]);
  });
});
