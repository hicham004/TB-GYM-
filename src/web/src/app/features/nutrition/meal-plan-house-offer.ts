import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SheetForm } from '../../core/forms/sheet-form';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { MealPlanApi } from './meal-plan-api';
import {
  type HouseMealPlanOffer,
  OFFER_LIMITS,
  offerRefusal,
  offerTermsErrors,
  toHouseMealPlanOffer,
} from './meal-plan-house.models';

/** The plan an offer is about, as its card shows it. */
export interface OfferedPlan {
  readonly id: string;
  readonly name: string;
  readonly facts: string;
}

/** A box's value from its stored term, kept as typed until that stored term itself changes. */
function kept<T>(stored: () => T) {
  return linkedSignal<T, T>({
    source: stored,
    computation: (value, previous) =>
      previous && Object.is(previous.source, value) ? previous.value : value,
  });
}

/**
 * "Offer to trainees" and "Change the offer" (MP4a, NUT-020), as Training's offer sheet: whom a meal plan suits, in
 * one line, and an optional order. An offer that exists, withdrawn too, sends its version; a new one sends none. The
 * server checks both again; its words go under their field, and a refusal about the plan itself (not published, a
 * daily target missing) in the summary.
 */
@Component({
  selector: 'app-meal-plan-house-offer',
  imports: [Control, EntryActions, Field, FormSummary],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <p class="plan-line">
        <bdi dir="auto">{{ plan().name }}</bdi
        >&ngsp;<span class="facts">{{ plan().facts }}</span>
      </p>
      <div class="suits">
        <app-field
          [label]="suitsLabel"
          [help]="suitsHelp"
          [errors]="shows('suits') ? errors()['suits'] : null"
        >
          <input
            appControl
            name="suits"
            type="text"
            autocomplete="off"
            dir="auto"
            [attr.maxlength]="limits.suits"
            [value]="stored().suits"
            (input)="setSuits($any($event.target).value)"
            (blur)="attempt.touch('suits')"
          />
        </app-field>
        <p class="count" role="status">{{ suitsCount() }}</p>
      </div>
      <app-field
        [label]="orderLabel"
        [help]="orderHelp"
        [errors]="shows('shelfOrder') ? errors()['shelfOrder'] : null"
      >
        <input
          appControl
          name="shelfOrder"
          type="number"
          inputmode="numeric"
          min="1"
          [attr.max]="limits.maxShelfOrder"
          step="1"
          [value]="stored().shelfOrder ?? ''"
          (input)="setOrder($any($event.target).valueAsNumber)"
          (blur)="attempt.touch('shelfOrder')"
        />
      </app-field>
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problemCount() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="saveLabel()"
        [busyLabel]="busyLabel()"
        [busy]="busy()"
        (notNow)="notNow()"
      />
    </form>
  `,
  styles: [
    SHEET_STYLES,
    `
      .plan-line {
        display: flex;
        flex-wrap: wrap;
        font-weight: 600;
        gap: 0.25rem 0.75rem;
      }

      .facts {
        color: var(--tb-muted);
        font-weight: 400;
      }

      .suits {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }

      .count {
        color: var(--tb-muted);
        font-size: 0.8125rem;
        font-variant-numeric: tabular-nums;
      }
    `,
  ],
})
export class MealPlanHouseOffer extends SheetForm {
  private readonly api = inject(MealPlanApi);
  private readonly locale = inject(LOCALE_ID);

  readonly plan = input.required<OfferedPlan>();
  /** Its offer as last read, offered or withdrawn; null for a plan never offered. */
  readonly offer = input<HouseMealPlanOffer | null>(null);
  /** The offer as saved, or null when the sheet was closed without saving. */
  readonly closed = output<HouseMealPlanOffer | null>();
  /** The offer changed or went meanwhile: the page reads the offers again. */
  readonly stale = output<void>();

  protected readonly limits = OFFER_LIMITS;
  protected readonly suitsLabel = $localize`Whom it suits`;
  protected readonly suitsHelp = $localize`For example: Busy people who cook once a day and want plenty of protein.`;
  protected readonly orderLabel = $localize`Order (optional)`;
  protected readonly orderHelp = $localize`1 comes first; plans with no number come after the numbered ones.`;

  /** Offering it now (new, or withdrawn): the PUT offers it either way. */
  private readonly offering = computed(() => !this.offer()?.isOffered);
  protected readonly saveLabel = computed(() =>
    this.offering() ? $localize`Offer to trainees` : $localize`Save`,
  );
  protected readonly busyLabel = computed(() =>
    this.offering() ? $localize`Offering…` : $localize`Saving…`,
  );

  /** What the boxes start from: the offer as stored, or empty. */
  protected readonly stored = computed(() => ({
    suits: this.offer()?.suits ?? '',
    shelfOrder: this.offer()?.shelfOrder ?? null,
  }));
  private readonly suits = kept(() => this.stored().suits);
  private readonly order = kept(() => this.stored().shelfOrder);
  /** The server's word on a field, shown under it until that field is changed. */
  private readonly refused = signal<Record<string, string[]>>({});

  protected readonly errors = computed<Record<string, readonly string[]>>(() => ({
    ...this.refused(),
    ...offerTermsErrors(this.suits(), this.order()),
  }));
  protected readonly problemCount = computed(() => Object.keys(this.errors()).length);
  /** What is left of the line once the end is near; empty before. */
  protected readonly suitsCount = computed(() => {
    const left = OFFER_LIMITS.suits - this.suits().length;
    if (left > OFFER_LIMITS.suitsNearEnd) return '';
    return $localize`${formatNumber(Math.max(left, 0), this.locale, '1.0-0')}:left: of ${OFFER_LIMITS.suits}:limit: characters left.`;
  });

  constructor() {
    super();
    effect(() => {
      const stored = this.stored();
      this.dirtyChange.emit(this.suits() !== stored.suits || this.order() !== stored.shelfOrder);
    });
  }

  protected override shows(field: string): boolean {
    return super.shows(field, this.errors()[field] ?? []);
  }

  protected setSuits(value: string): void {
    this.suits.set(value);
    this.forget('suits');
  }

  protected setOrder(value: number): void {
    this.order.set(Number.isFinite(value) ? value : null);
    this.forget('shelfOrder');
  }

  protected notNow(): void {
    if (!this.busy()) this.closed.emit(null);
  }

  private forget(field: string): void {
    if (!(field in this.refused())) return;
    this.refused.update((current) => {
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.attempt.attempt();
    if (this.problemCount() > 0) {
      this.refuse();
      return;
    }
    const offering = this.offering();
    const request = {
      suits: this.suits().trim(),
      shelfOrder: this.order(),
      version: this.offer()?.version ?? null,
    };
    let saved: HouseMealPlanOffer | null = null;
    const sent = await this.send(
      async (owner) => {
        saved = toHouseMealPlanOffer(
          await owner.wait(firstValueFrom(this.api.offerToTrainees(this.plan().id, request))),
        );
      },
      (error) => {
        const refusal = offerRefusal(error, offering);
        if (refusal.stale) this.stale.emit();
        if (refusal.field) {
          this.refused.set({ [refusal.field]: [refusal.message] });
          return '';
        }
        return refusal.message;
      },
    );
    if (sent && saved) this.closed.emit(saved);
  }
}
