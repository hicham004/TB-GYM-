import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RenewalAsk } from '../dashboard/renewal-ask';
import type { RenewalStatus } from '../dashboard/renewal.models';
import { Button, ButtonLink } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { StatusPill } from '../../ui/status-pill';
import type { OwnPlan, OwnSession } from './client-plan.models';
import { firstName } from './own-sessions.models';

/**
 * One of a client's own plans on My plan or Membership (critique B10a): its name, dates and status on the brand
 * header, Ask to renew on the plan it is about, then what's included, a pack's sessions (B10c) and the coach's
 * description. A running Pro plan of a self-directed trainee offers TB Gym's programs (CX02b). Its own component
 * since CX02b, so My plan and Membership's lazy part draw it alike and each stays inside the style budget.
 */
@Component({
  selector: 'app-own-plan-card',
  imports: [Button, ButtonLink, DatePipe, Icon, RenewalAsk, RouterLink, StatusPill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './own-plan-card.html',
  styleUrl: './own-plan-card.scss',
})
export class OwnPlanCard {
  readonly plan = input.required<OwnPlan>();
  /** The server's answer on asking to renew, when it is about this plan. */
  readonly renewal = input<RenewalStatus | null>(null);
  /** Some plan of the page is being renewed: an ended one then offers no "Go to Today" of its own. */
  readonly renewing = input(false);
  readonly renewalChange = output<RenewalStatus>();

  protected readonly firstName = firstName;
  /** A pack's newest sessions; the rest on request, as Today's feed does. */
  protected readonly preview = 5;
  protected readonly opened = signal(false);

  protected shown(history: readonly OwnSession[]): readonly OwnSession[] {
    return this.opened() ? history : history.slice(0, this.preview);
  }
}
