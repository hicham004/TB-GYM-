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
import type { OwnPlansView } from '../../core/api/generated';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { ButtonLink } from '../../ui/button';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { NO_PLAN_NEWS, todayPlanNews } from './today-plan-line.models';

/**
 * Today's word on a self-directed trainee's plan (trainee fix plan CX02b, items 3 and 4), Max included: one line
 * under the day's card that opens Membership, and on Pro with no program a card whose "Choose a program" is the
 * page's filled button. Deferred by Today and drawn only for a trainee of the house, so neither a coach's client
 * nor the first download carries it. It reads the plans and the house's plans once, as the day's card is drawn,
 * and shows nothing it could not read: the Pro card needs the plans alone, the line both.
 */
@Component({
  selector: 'app-today-plan-line',
  imports: [ButtonLink, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.today-plan-none]': '!shows()' },
  templateUrl: './today-plan-line.html',
  styleUrl: './today-plan-line.scss',
})
export class TodayPlanLine {
  private readonly api = inject(ApiClient);
  private readonly housePlans = inject(HousePlansApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /**
   * A trainee on Pro by their own profile, whose day's card is the start card or TB Gym's starter's (CX14b), not Max,
   * not unknown.
   */
  readonly proCandidate = input(false);
  /**
   * The plate reads START on Today (the starter's session due, CX14b): it is the page's one primary action (§2 rule
   * 5), so "Choose a program" is outlined; filled on the other days, as CX02b built it.
   */
  readonly outlined = input(false);
  /** Both reads have answered, or failed: Today draws what is below the day's card with this. */
  readonly settled = output<void>();
  /** Whether the Pro card shows, so Today's Start a workout steps back to an outline. */
  readonly proCard = output<boolean>();

  private readonly plans = signal<OwnPlansView | null>(null);
  private readonly house = signal<HousePlans | null>(null);

  protected readonly news = computed(() => {
    const plans = this.plans();
    return plans
      ? todayPlanNews(plans, this.house(), this.proCandidate(), this.locale)
      : NO_PLAN_NEWS;
  });
  protected readonly shows = computed(() => this.news().line !== null || this.news().pro !== null);

  constructor() {
    void this.read();
    effect(() => this.proCard.emit(this.news().pro !== null));
  }

  private async read(): Promise<void> {
    await this.scope.run('read', async (owner) => {
      const [plans, house] = await owner.wait(
        Promise.allSettled([
          firstValueFrom(this.api.getOwnPlans()),
          firstValueFrom(this.housePlans.plans()),
        ]),
      );
      if (plans.status === 'fulfilled') this.plans.set(plans.value);
      if (house.status === 'fulfilled') this.house.set(house.value);
      // Said before settling, so Today never draws the install banner in the ask's place for a frame (CX14d).
      this.proCard.emit(this.news().pro !== null);
      this.settled.emit();
    });
  }
}
