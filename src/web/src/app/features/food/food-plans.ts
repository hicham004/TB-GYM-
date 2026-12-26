import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { foodClosedMessage } from '../../core/client-self/closed-words';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { priceLine } from '../training/house-programs.models';
import { FoodPlansApi } from './food-plans-api';
import { toFoodShelf, type FoodShelf } from './food-plans.models';

type ShelfState = 'loading' | 'ready' | 'failed' | 'closed' | 'gone';

/**
 * TB Gym's meal plans for a trainee of its own space (`/food/plans`; MP4e on NUT-021), written beside Training's shelf:
 * with a target, the plan closest to it first under "Closest to your target", then the others in the staff's order,
 * each saying how far it is; with none, a line that TB Gym shows the closest once their numbers are worked out and the
 * way to them on Food; while numbers are off, no plan. Each card names the plan, whom it suits, its daily target, its
 * days and meals, and leads to its page. Off a plan that covers Nutrition (Free), the door to Pro stands above the plans.
 * The plan of theirs that runs is marked "Your plan" (MP4f). Presentation only: the server decides who reads the shelf,
 * which plans are on it, and which is closest.
 */
@Component({
  selector: 'app-food-plans',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    Icon,
    NgTemplateOutlet,
    RouterLink,
    Skeleton,
    StatusPill,
  ],
  templateUrl: './food-plans.html',
  styleUrl: './food-plans.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoodPlans {
  private readonly api = inject(FoodPlansApi);
  private readonly housePlans = inject(HousePlansApi);
  private readonly selves = inject(ClientSelfStore);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  protected readonly loadingLabel = $localize`Loading TB Gym’s meal plans…`;
  protected readonly proName = houseTierName('ProPlus');

  protected readonly state = signal<ShelfState>('loading');
  protected readonly shelf = signal<FoodShelf | null>(null);
  /** The house's plans for the door's price line, read only off Nutrition; null when not read or it failed. */
  private readonly plans = signal<HousePlans | null>(null);
  protected readonly price = computed(() => priceLine(this.plans(), this.locale));
  protected readonly closedWords = computed(() => foodClosedMessage(this.selves.voice()));
  /** The listing of the plan of theirs that runs, whose card says "Your plan"; null when none runs or it is not offered. */
  protected readonly runningListingId = computed(() => this.shelf()?.running?.listingId ?? null);

  constructor() {
    this.scope.onReset(() => {
      this.shelf.set(null);
      this.plans.set(null);
    });
    effect(() => {
      this.scope.epoch();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
  }

  /** Reads the shelf, and off Nutrition the house's plans with it, so the door's price never arrives late. */
  async load(): Promise<void> {
    await this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const view = await owner.wait(this.api.shelf());
        const shelf = toFoodShelf(view, this.locale);
        if (!shelf.covered && !shelf.numbersOff) {
          this.plans.set(
            await owner.wait(firstValueFrom(this.housePlans.plans()).catch(() => null)),
          );
        }
        this.shelf.set(shelf);
        this.state.set('ready');
      } catch (error) {
        if (!owner.current) return;
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        this.state.set(status === 403 ? 'closed' : status === 404 ? 'gone' : 'failed');
      }
    });
  }
}
