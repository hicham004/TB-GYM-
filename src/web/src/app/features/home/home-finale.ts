import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID } from '@angular/core';
import { RouterLink } from '@angular/router';
import { lastChange } from './home-last-change';

/**
 * The finale (UI plan R6.2f, R6.2j): the last part of the dark ending, after Talk to us, with the
 * closing line at the hero's size, the one lime pill again, and the page's foot. On a wide screen
 * the closing line rises word by word, and for a mouse the hero's green light drifts toward the
 * pointer while the lime pill leans toward it (R6.2k, `startBelow`). While TB Gym's own sign-up is
 * not closed, a visitor's foot ends with the way to it (D7).
 */
@Component({
  selector: 'app-home-finale',
  imports: [RouterLink],
  templateUrl: './home-finale.html',
  styleUrl: './home-finale.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeFinale {
  protected readonly lastChange = lastChange(inject(LOCALE_ID));

  /** The page's own address, which the Talk-to-us link stays on (`/about` inside the app). */
  readonly page = input('/');

  /** Someone is signed in: no sign-up is offered, and the foot leads back to Today (notes plan N2). */
  readonly signedIn = input(false);

  /**
   * TB Gym's own sign-up is open or full (D7): the foot then ends with the way to it, for a visitor. The
   * page learns it once the app is live, so the build draws the foot without it.
   */
  readonly trainOpen = input(false);
}
