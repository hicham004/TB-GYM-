import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Today's fasting lines inside the day's card (the trainee fix plan's CX38a item 3, UI plan M1): when to train around
 * iftar, and on the first seven house days from `since` "keep your sessions lighter" (L96). Words alone: nothing
 * changes a weight, a set or {Coach}'s guide by itself. Quiet text in the card's own ink, so it reads on the hero's
 * brand colours and on the plain card alike.
 */
@Component({
  selector: 'app-fasting-day',
  template: `<p data-fasting-time i18n>
      Fasting: train 1 to 2 hours before iftar, or about 3 hours after.
    </p>
    @if (weekOne()) {
      <p data-fasting-week-one i18n>
        First week of fasting: keep your sessions lighter than usual.
      </p>
    }`,
  styles: `
    :host {
      display: grid;
      gap: var(--space-4);
    }
    p {
      color: inherit;
      font-size: var(--text-compact-size);
      line-height: var(--text-compact-line-height);
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FastingDay {
  /** The house day is one of the first seven from `since`. */
  readonly weekOne = input(false);
}
