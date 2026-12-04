import { InjectionToken } from '@angular/core';

/** A static square WebP of TB Gym's coach, at least 144 px, kept in `public/images/house/`. */
export interface HouseCoachPhoto {
  /** Its address from the site's root, such as `/images/house/coach.webp`. */
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

/**
 * TB Gym's coach's photo on the coach card (trainee fix plan CX19c). It ships empty: the photo is added
 * with the build only once the coach has agreed to a public photo and name, and the card then shows it.
 * With none, the card shows no face, never initials. It is a file of the web build, not an upload, so
 * the media rules for private photos do not reach it.
 */
export const HOUSE_COACH_PHOTO: HouseCoachPhoto | null = null;

/** The coach's photo the card reads, so a test can give it one without a real face. */
export const HOUSE_COACH_PHOTO_SOURCE = new InjectionToken<HouseCoachPhoto | null>(
  'HOUSE_COACH_PHOTO_SOURCE',
  { providedIn: 'root', factory: () => HOUSE_COACH_PHOTO },
);
