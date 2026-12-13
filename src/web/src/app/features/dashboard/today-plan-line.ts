import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { OwnPlansView, TraineeOfferKind } from '../../core/api/generated';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { TodayOffer, type OfferAnswer } from './today-offer';
import { shownOffer, type TodayOffer as Offer } from './today-offer.models';
import { TodayOffersApi } from './today-offers-api';
import { todayPlanNews } from './today-plan-line.models';

/**
 * Today's word on a self-directed trainee's plan (trainee fix plan CX02b, items 3 and 4), Max included: one line
 * under the day's card that opens Membership, and above it TB Gym's one offer from the trainee's log (CX21b1, in the
 * Pro card's place): Pro on, the program after the starter, or a stalled lift, labelled "TB Gym offer" with "Not
 * interested". Deferred by Today and drawn only for a trainee of the house, so neither a coach's client nor the first
 * download carries it. It reads the plans, the house's plans and the offer once, together, as the day's card is drawn,
 * and shows nothing it could not read: the offer needs its read (and for a price the house's plans), the line both plans.
 */
@Component({
  selector: 'app-today-plan-line',
  imports: [RouterLink, TodayOffer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.today-plan-none]': '!shows()' },
  templateUrl: './today-plan-line.html',
  styleUrl: './today-plan-line.scss',
})
export class TodayPlanLine {
  private readonly api = inject(ApiClient);
  private readonly housePlans = inject(HousePlansApi);
  private readonly offersApi = inject(TodayOffersApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /**
   * Today's one ask may hold an offer (L268): a trainee whom Max does not coach, whose day's card is the start card or
   * one of TB Gym's starter's; never beside a workout in progress or a program's session, never while unknown.
   */
  readonly offersOpen = input(false);
  /**
   * The fasting ask holds the slot (L261): the starter's offer and a stall wait behind it; Pro on stands first anyway.
   */
  readonly held = input(false);
  /**
   * The plate reads START on Today (the starter's session due, CX14b): it is the page's one primary action (§2 rule
   * 5), so the Pro-on card's "Choose your program" is outlined; filled on the other days.
   */
  readonly outlined = input(false);
  /** All three reads have answered, or failed: Today draws what is below the day's card with this. */
  readonly settled = output<void>();
  /** The kind of the offer showing, or null: Today keeps its one slot with it, and Start a workout outlined on Pro on. */
  readonly offer = output<TraineeOfferKind | null>();
  /** "Not interested" was answered and the card has gone: Today places the focus, and reads the day again when `gone`. */
  readonly offerAnswered = output<OfferAnswer>();

  private readonly plans = signal<OwnPlansView | null>(null);
  protected readonly house = signal<HousePlans | null>(null);
  private readonly read = signal<Offer | null>(null);
  /** The offer was answered here: it goes at once (L267), and the server offers none more after an answer. */
  private readonly answered = signal(false);

  protected readonly shown = computed(() =>
    this.answered() ? null : shownOffer(this.read(), this.offersOpen(), this.held(), this.house()),
  );
  protected readonly line = computed(() => {
    const plans = this.plans();
    return plans
      ? todayPlanNews(plans, this.house(), this.shown()?.kind === 'ProOn', this.locale).line
      : null;
  });
  protected readonly shows = computed(() => this.line() !== null || this.shown() !== null);

  constructor() {
    void this.load();
    effect(() => this.offer.emit(this.shown()?.kind ?? null));
  }

  protected answer(how: OfferAnswer): void {
    // Today is told first; the card leaves on the change below.
    this.offerAnswered.emit(how);
    this.answered.set(true);
  }

  private async load(): Promise<void> {
    await this.scope.run('read', async (owner) => {
      const [plans, house, offer] = await owner.wait(
        Promise.allSettled([
          firstValueFrom(this.api.getOwnPlans()),
          firstValueFrom(this.housePlans.plans()),
          firstValueFrom(this.offersApi.offers()),
        ]),
      );
      if (plans.status === 'fulfilled') this.plans.set(plans.value);
      if (house.status === 'fulfilled') this.house.set(house.value);
      if (offer.status === 'fulfilled') this.read.set(offer.value);
      // Said before settling, so Today never draws the fasting ask in the offer's place for a frame (CX14d, CX38a).
      this.offer.emit(this.shown()?.kind ?? null);
      this.settled.emit();
    });
  }
}
