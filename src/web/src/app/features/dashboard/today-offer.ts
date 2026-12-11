import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CsrfService } from '../../core/security/csrf.service';
import { Button, ButtonLink } from '../../ui/button';
import type { HousePlans } from '../account/house-plans.models';
import {
  afterStarterFacts,
  afterStarterPrice,
  proOnHeading,
  seeProgramName,
  stallSet,
  type AfterStarterOffer,
  type ProOnOffer,
  type StallOffer,
  type TodayOffer as Offer,
} from './today-offer.models';
import { TodayOffersApi } from './today-offers-api';

/** How an answer ended: kept (a 204), or the offer was no longer theirs to answer (403, 404 or 409). */
export type OfferAnswer = 'kept' | 'gone';

let nextId = 0;

/**
 * One of TB Gym's offers in Today's one ask (the trainee fix plan's CX21b1; the coachless plan's 3.4): a quiet surface
 * card as the fasting ask's, labelled "TB Gym offer", with "Not interested" at its end. Pro on asks the trainee to
 * choose a program; after the starter it names the program after it with what Pro costs; a stall names the lift and
 * the set it stood at. Nothing on it says "Get Pro" (L266): its one link leads to the program's page or the Programs
 * place. "Not interested" sends one end-state PUT after a fresh antiforgery token; its answer is the server's alone.
 */
@Component({
  selector: 'app-today-offer',
  imports: [Button, ButtonLink, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './today-offer.html',
  styleUrl: './today-offer.scss',
})
export class TodayOffer {
  private readonly api = inject(TodayOffersApi);
  private readonly csrf = inject(CsrfService);
  private readonly locale = inject(LOCALE_ID);

  readonly offer = input.required<Offer>();
  /** The house's plans, read: the starter's offer says Pro's price from them. */
  readonly plans = input<HousePlans | null>(null);
  /**
   * The plate reads START on Today (the starter's session due): it is the page's one primary action, so the Pro-on
   * card's "Choose your program" is outlined, as the Pro card's was (L89, L262); filled on the other days.
   */
  readonly outlined = input(false);
  /** "Not interested" was answered: the card leaves, and Today places the focus. */
  readonly answered = output<OfferAnswer>();

  protected readonly headingId = `today-offer-${++nextId}`;
  protected readonly sending = signal(false);
  protected readonly problem = signal<string | null>(null);
  private destroyed = false;

  protected readonly proOn = computed<ProOnOffer | null>(() => {
    const offer = this.offer();
    return offer.kind === 'ProOn' ? offer : null;
  });
  protected readonly afterStarter = computed<AfterStarterOffer | null>(() => {
    const offer = this.offer();
    return offer.kind === 'AfterStarter' ? offer : null;
  });
  protected readonly stall = computed<StallOffer | null>(() => {
    const offer = this.offer();
    return offer.kind === 'Stall' ? offer : null;
  });

  protected readonly proHeading = computed(() => {
    const offer = this.proOn();
    return offer ? proOnHeading(offer, this.locale) : '';
  });
  protected readonly facts = computed(() => {
    const offer = this.afterStarter();
    return offer ? afterStarterFacts(offer) : '';
  });
  /** Today shows the starter's offer only with a Pro option on sale in the plans read (`shownOffer`). */
  protected readonly price = computed(() => {
    const plans = this.plans();
    return plans ? afterStarterPrice(plans, this.locale) : null;
  });
  protected readonly seeName = computed(() => {
    const offer = this.afterStarter();
    return offer ? seeProgramName(offer) : '';
  });
  protected readonly set = computed(() => {
    const offer = this.stall();
    return offer ? stallSet(offer, this.locale) : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected async notInterested(): Promise<void> {
    if (this.sending()) return;
    const offer = this.offer();
    this.sending.set(true);
    this.problem.set(null);
    try {
      await this.csrf.refresh();
      await firstValueFrom(this.api.notInterested(offer.kind, offer.subjectId));
      // Told before the card leaves: Today takes it away on this answer (NG0953 otherwise).
      if (!this.destroyed) this.answered.emit('kept');
    } catch (error) {
      if (this.destroyed) return;
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      if (status === 403 || status === 404 || status === 409) {
        this.answered.emit('gone');
        return;
      }
      this.problem.set($localize`Couldn’t save that. Check your connection and try again.`);
      this.sending.set(false);
    }
  }
}
