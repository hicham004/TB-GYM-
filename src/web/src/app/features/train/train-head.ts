import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { Meta } from '@angular/platform-browser';

/** The page's title, its route's too (trainee fix plan CX06a; phase B's words since CX13d). */
export const TRAIN_TITLE = $localize`Your first week of training, free · TB Gym`;

/**
 * `/train`'s own preview (CX06a): a shared link shows the trainee's page, not the coaches' advert that
 * `index.html` gives every other page. The picture is the page's week bar on its cream page with the
 * title, made once from the page's own drawing (again in CX13d, at the same address). It stays
 * relative until a production origin exists (`docs/LAUNCH-CHECKLIST.md`), and no price is ever
 * written here.
 */
export const TRAIN_PREVIEW = {
  description: $localize`A few questions, and TB Gym’s coach puts a week of training on your days. Free.`,
  image: '/images/og-train.jpg',
  imageAlt: $localize`A barbell drawn in ink on a cream page with the seven days lettered under it, above the words Your first week of training, free.`,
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
