import { DOCUMENT, isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';

/** The face every page writes its words in (`styles.scss`: Notebook Plex, 400). */
export const REGULAR_FACE = '/fonts/ibm-plex/IBMPlexSans-Regular.woff2';

/**
 * Asks for the regular face with each document the build renders ahead of time (the homepage, what
 * changed, sign-in and /train), so their first words, drawn before any script, swap to it sooner.
 * The shell every other page starts from asks for none (the trainee fix plan's CX06b, the coachless
 * review's B29): its words wait for the scripts, by which time the stylesheet has asked for the face
 * itself, and on a second full load in the same tab Chrome hands the cached stylesheet the face the
 * page before loaded, so the shell's own request went unused and Chrome warned. Only the build-time
 * render writes it (`app.config.server.ts`); the browser adds nothing.
 */
export function preloadRegularFace(): void {
  if (!isPlatformServer(inject(PLATFORM_ID))) return;
  const document = inject(DOCUMENT);
  const head = document.head;
  if (head.querySelector(`link[rel="preload"][href="${REGULAR_FACE}"]`)) return;
  const link = document.createElement('link');
  link.setAttribute('rel', 'preload');
  link.setAttribute('href', REGULAR_FACE);
  link.setAttribute('as', 'font');
  link.setAttribute('type', 'font/woff2');
  link.setAttribute('crossorigin', '');
  // Where index.html used to ask for it: ahead of <base>, the styles and the scripts.
  head.insertBefore(link, head.querySelector('base'));
}
