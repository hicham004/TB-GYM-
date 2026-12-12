import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { priceLine } from './house-programs.models';
import { routineCountLine, routineLimitWords, type RoutineList } from './workout-routines.models';

/** The house's plans read for the price: not asked yet, on its way, answered, or failed (no price then). */
type PlansRead = 'idle' | 'reading' | 'read' | 'failed';

/**
 * What a trainee may keep of routines, said where they save one (the trainee fix plan's CX21b2, TRN-036): on Free
 * while one more fits, "Routines saved: 2 of 3" (the lead's call L271); at the limit the server's sentence, which on
 * Free ends with what Pro keeps, and under it what Pro costs in the shelf's words, with "Get Pro" to Membership only
 * while asks are open (L270, L272). Under a paid plan nothing before the limit and no plans read at all. Shared by
 * the finish and a past workout's page, and loaded with their lazy chunks, never deferred.
 */
@Component({
  selector: 'app-routine-limit',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.routine-limit-none]': '!shows()' },
  template: `
    @if (count(); as line) {
      <p class="count" data-routine-count>{{ line }}</p>
    } @else if (limit(); as words) {
      <p class="limit" data-routine-limit>{{ words }}</p>
      <!-- The price's line holds its height while the plans are read, so nothing under it moves when it lands. -->
      @if (priceHeld()) {
        <div class="price" data-routine-price>
          @if (price(); as line) {
            <p class="price-line" data-price-line>{{ line.text }}</p>
            @if (line.getPro) {
              <a
                class="get-pro"
                routerLink="/plan"
                [attr.aria-label]="getProName()"
                data-get-pro
                i18n
                >Get {{ proName }}</a
              >
            }
          }
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.25rem;
      justify-items: start;
    }

    :host(.routine-limit-none) {
      display: none;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .count,
    .limit {
      color: var(--tb-muted);
    }

    .count {
      font-size: 0.875rem;
    }

    .limit,
    .price {
      font-size: 0.9375rem;
      line-height: 1.5;
    }

    // Two lines, what the price takes on a phone, held before and after it lands.
    .price {
      display: grid;
      justify-items: start;
      justify-self: stretch;
      min-block-size: 3em;
    }

    .price-line {
      color: var(--tb-ink);
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }

    .get-pro {
      align-items: center;
      color: var(--tb-accent-ink);
      display: inline-flex;
      font-weight: 600;
      // A 44 px target, its words where they stand.
      min-block-size: 2.75rem;
      text-underline-offset: 3px;
    }

    .get-pro:focus-visible {
      border-radius: 4px;
      outline: 3px solid var(--tb-focus);
      outline-offset: 2px;
    }
  `,
})
export class RoutineLimit {
  private readonly housePlans = inject(HousePlansApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The trainee's routines as the read sends them, moved on by a save. */
  readonly list = input.required<RoutineList>();

  protected readonly proName = houseTierName('ProPlus');
  private readonly plans = signal<HousePlans | null>(null);
  private readonly plansRead = signal<PlansRead>('idle');

  protected readonly count = computed(() => routineCountLine(this.list()));
  protected readonly limit = computed(() =>
    this.list().canSave ? null : routineLimitWords(this.list()),
  );
  /** Free at its limit: the one case that says what Pro costs, and the one that reads the plans. */
  private readonly wantsPrice = computed(() => !this.list().canSave && this.list().isFreeLimit);
  protected readonly priceHeld = computed(() => this.wantsPrice() && this.plansRead() !== 'failed');
  protected readonly price = computed(() => {
    const plans = this.plans();
    return this.plansRead() === 'read' && plans !== null ? priceLine(plans, this.locale) : null;
  });
  protected readonly getProName = computed(
    () =>
      $localize`Get ${this.proName}:tier:, to keep ${this.list().paidLimit}:paidLimit: routines`,
  );
  protected readonly shows = computed(() => this.count() !== null || this.limit() !== null);

  constructor() {
    // Another workspace's answer is dropped, and its plans read again if the limit still stands.
    this.scope.onReset(() => {
      this.plans.set(null);
      this.plansRead.set('idle');
    });
    // Read once, when the limit on Free is first drawn: a redraw with a moved list asks nothing more.
    effect(() => {
      if (this.wantsPrice() && this.plansRead() === 'idle') {
        untracked(() => void this.readPlans());
      }
    });
  }

  private async readPlans(): Promise<void> {
    this.plansRead.set('reading');
    const ran = await this.scope.run(
      'plans',
      async (owner) => {
        try {
          const plans = await owner.wait(firstValueFrom(this.housePlans.plans()));
          this.plans.set(plans);
          this.plansRead.set('read');
        } catch {
          // The sentence stands alone: no price, and the height it held is given back.
          if (owner.current) this.plansRead.set('failed');
        }
        return true;
      },
      false,
    );
    // No workspace to read in: nothing to hold the place for.
    if (!ran && this.plansRead() === 'reading') this.plansRead.set('failed');
  }
}
