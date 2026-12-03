import { DOCUMENT, isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { phoneSrcset, WINDOWS, windowSrcset } from './home-pictures';

/** The hero's phone, and the slot it is drawn in; home-hero.html draws these same two. */
export const HERO_PHONE = 'client-today';
export const HERO_PHONE_SIZES = '(min-width: 1100px) 350px, 300px';

/** From here the hero draws both screens beside its copy ($wide in _home-shared.scss). */
export const HERO_WIDE = '(min-width: 1100px)';

/**
 * The requests for the AVIF pictures the hero draws on a wide screen, the phone first, built from
 * the same srcsets and sizes as its `<source>`s, so the browser fetches the very file it draws. The
 * private pre-launch build's stand-in photograph takes the coach's side, so there the phone alone.
 */
export function heroPicturePreloads(placeholders: boolean): Record<string, string>[] {
  const phone = {
    rel: 'preload',
    as: 'image',
    type: 'image/avif',
    imagesrcset: phoneSrcset(HERO_PHONE, 'avif'),
    imagesizes: HERO_PHONE_SIZES,
    media: HERO_WIDE,
  };
  const window = {
    rel: 'preload',
    as: 'image',
    type: 'image/avif',
    imagesrcset: windowSrcset(WINDOWS.todayDark, 'avif'),
    media: HERO_WIDE,
  };
  return placeholders ? [phone] : [phone, window];
}

/**
 * Asks for the hero's pictures with the homepage's document (trainee fix plan CX06b), as
 * `preloadHomeFaces` asks for its faces: only the build-time render writes the requests, so the
 * shell, sign-in, what changed and /train never fetch a picture they do not draw (the coachless
 * review's B29), and the browser adds nothing on hydration or on a way back to the homepage. A
 * phone never fetches them: they wait for a wide screen. Call it from the hero's constructor.
 */
export function preloadHeroPictures(placeholders: boolean): void {
  if (!isPlatformServer(inject(PLATFORM_ID))) return;
  const document = inject(DOCUMENT);
  const head = document.head;
  // Ahead of the faces, the styles and the scripts: where index.html used to ask for them.
  const before = head.querySelector('link[rel="preload"], base');
  for (const attributes of heroPicturePreloads(placeholders)) {
    const asked = [...head.querySelectorAll('link[rel="preload"][as="image"]')].some(
      (link) => link.getAttribute('imagesrcset') === attributes['imagesrcset'],
    );
    if (asked) continue;
    const link = document.createElement('link');
    for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
    head.insertBefore(link, before);
  }
}
