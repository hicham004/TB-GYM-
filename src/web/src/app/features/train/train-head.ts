import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { Meta } from '@angular/platform-browser';

/** The page's title, its route's too (trainee fix plan CX06a). */
export const TRAIN_TITLE = $localize`Train with TB Gym, free`;

/**
 * `/train`'s own preview (CX06a): a shared link shows the trainee's page, not the coaches' advert that
 * `index.html` gives every other page. The picture is the page's drawn bar on its cream page with the
 * title, made once from the page's own drawing. It stays relative until a production origin exists
 * (`docs/LAUNCH-CHECKLIST.md`), and no price is ever written here.
 */
export const TRAIN_PREVIEW = {
  description: $localize`Log your workouts and follow TB Gym’s programs.`,
  image: '/images/og-train.jpg',
  imageAlt: $localize`A barbell drawn in ink on a cream page, above the words Train with TB Gym, free.`,
} as const;

/**
 * Replaces the head's description and preview tags with the page's own, so the document holds one of
 * each. Only the build-time render writes them, as `preloadHomeFaces` writes the homepage's faces: the
 * browser keeps what the document arrived with. Call it from the page's constructor.
 */
export function writeTrainHead(): void {
  if (!isPlatformServer(inject(PLATFORM_ID))) return;
  const meta = inject(Meta);
  meta.updateTag({ name: 'description', content: TRAIN_PREVIEW.description });
  meta.updateTag({ property: 'og:title', content: TRAIN_TITLE });
  meta.updateTag({ property: 'og:description', content: TRAIN_PREVIEW.description });
  meta.updateTag({ property: 'og:image', content: TRAIN_PREVIEW.image });
  meta.updateTag({ property: 'og:image:width', content: '1200' });
  meta.updateTag({ property: 'og:image:height', content: '630' });
  meta.updateTag({ property: 'og:image:alt', content: TRAIN_PREVIEW.imageAlt });
}
