import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type ClosedFeature,
  maxFeatureHeading,
  maxFeatureLine,
} from '../../core/client-self/closed-words';
import { ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';

/**
 * Where a trainee's plan (Free or Pro) holds no meal plan or check-ins, the page says what Max holds in place of a
 * closed sentence (trainee fix plan CX03b): one card, its heading, Max's line and Back to Today. No link to Max or
 * Membership while Max is switched off. Imported by those lazy pages alone; its frame is its own, so their
 * stylesheets do not grow.
 */
@Component({
  selector: 'app-max-feature-card',
  imports: [ButtonLink, EmptyState, RouterLink],
  template: `
    <app-empty-state [heading]="heading()" [description]="line">
      <a empty-state-action appButton variant="outlined" routerLink="/" i18n>Back to Today</a>
    </app-empty-state>
  `,
  styles: `
    :host {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line);
      border-radius: var(--tb-radius-card);
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MaxFeatureCard {
  readonly feature = input.required<ClosedFeature>();

  protected readonly heading = computed(() => maxFeatureHeading(this.feature()));
  protected readonly line = maxFeatureLine();
}
