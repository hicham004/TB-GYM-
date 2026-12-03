import { NgTemplateOutlet } from '@angular/common';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  CoachingFeature,
  CoachingProductView,
  ProductKind,
  ProductOfferView,
} from '../../core/api/generated';
import { FormAttempt } from '../../core/forms/form-attempt';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { CsrfService } from '../../core/security/csrf.service';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { Icon } from '../../ui/icon';
import { ModalFooter, modalFormId } from '../../ui/modal-footer';
import { type SegmentOption, SegmentedControl } from '../../ui/segmented-control';
import { IntentIdempotencyKey } from '../training/training-assignment-state';
import { ProductsApi } from './products-api';
import {
  emptyMaxOption,
  emptyOption,
  emptyPackOption,
  FEATURES,
  featureChip,
  MAX_FEATURES,
  maxFeaturesRefusal,
  type FieldMessages,
  offerLength,
  optionErrors,
  optionLength,
  optionRequest,
  type OptionValues,
  packValidity,
  planErrors,
  price,
  priceErrors,
  productWriteError,
  sessionsName,
} from './products.models';

/**
 * The sheets of Plans you sell (C8, R5.1a): a new plan with its first price option, another price
 * option, a new price, and the plan's name and description. A new plan is a coaching plan or a session
 * pack, whose options count sessions (ADR 0038). Each asks only for what the server needs, says what
 * will happen in a sentence, and keeps a refusal on screen in coach words. A price change retried with
 * the same entry reuses its idempotency key (SUB-011).
 */
export type ProductSheetMode =
  | { readonly kind: 'new' }
  | { readonly kind: 'option'; readonly product: CoachingProductView }
  | {
      readonly kind: 'price';
      readonly product: CoachingProductView;
      readonly offer: ProductOfferView;
    }
  | { readonly kind: 'details'; readonly product: CoachingProductView };

@Component({
  selector: 'app-product-sheet',
  imports: [
    Button,
    Checkbox,
    Control,
    Field,
    FormSummary,
    Icon,
    ModalFooter,
    NgTemplateOutlet,
    SegmentedControl,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @if (mode().kind === 'new') {
        <app-segmented-control
          [label]="planKindLabel"
          [options]="planKindOptions"
          [selected]="planKind()"
          (selectedChange)="setPlanKind($event)"
        />
      }

      @if (mode().kind === 'new' || mode().kind === 'details') {
        <app-field [label]="nameLabel" [errors]="shows('name') ? errors()['name'] : null">
          <input
            appControl
            name="plan-name"
            autocomplete="off"
            maxlength="160"
            [value]="name()"
            (input)="name.set($any($event.target).value); dirtyChange.emit(true)"
            (blur)="attempt.touch('name')"
          />
        </app-field>
        <!-- On a new plan what it includes comes first, and the description says it in words. -->
        @if (mode().kind === 'new') {
          <ng-container *ngTemplateOutlet="included" />
        }
        <app-field
          [label]="descriptionLabel"
          [help]="descriptionHelp()"
          [errors]="shows('description') ? errors()['description'] : null"
        >
          <textarea
            appControl
            name="plan-description"
            rows="3"
            maxlength="2000"
            [value]="description()"
            (input)="description.set($any($event.target).value); dirtyChange.emit(true)"
            (blur)="attempt.touch('description')"
          ></textarea>
        </app-field>
      }

      @if (mode().kind === 'option') {
        <p class="plan-line">
          <span class="caption" i18n>Plan</span>
          <span dir="auto">{{ productName() }}</span>
        </p>
      }

      @if (mode().kind === 'new' || mode().kind === 'option') {
        @let currencyShown = shows('currency');
        @if (mode().kind === 'new') {
          <h3 class="group-title" i18n>First price option</h3>
        }
        @if (isPack()) {
          <app-field
            [label]="sessionsLabel"
            [help]="sessionsHelp"
            [errors]="shows('sessions') ? errors()['sessions'] : null"
          >
            <input
              appControl
              name="sessions"
              autocomplete="off"
              type="number"
              inputmode="numeric"
              min="1"
              max="100"
              step="1"
              [value]="option().sessions ?? ''"
              (input)="setSessions(number($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('sessions')"
            />
          </app-field>
        }
        <!-- Weeks, or days for a plan sold by the day, such as 30 days (INV-7). -->
        <app-segmented-control
          [label]="unitLabel()"
          [options]="unitOptions"
          [selected]="option().unit"
          (selectedChange)="setUnit($event)"
        />
        <div class="pair">
          <app-field [label]="lengthLabel()" [errors]="shows('length') ? errors()['length'] : null">
            <input
              appControl
              name="length"
              autocomplete="off"
              type="number"
              inputmode="numeric"
              min="1"
              step="1"
              [value]="option().length ?? ''"
              (input)="setLength(number($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('length')"
            />
          </app-field>
          <app-field [label]="priceLabel" [errors]="shows('price') ? errors()['price'] : null">
            <div class="value-unit">
              <input
                appControl
                name="price"
                autocomplete="off"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.01"
                [value]="option().price ?? ''"
                (input)="setOption({ price: number($any($event.target).valueAsNumber) })"
                (blur)="attempt.touch('price')"
              />
              <!-- Its own control, not the Price field's: a wrong code is marked and described
                   here, and a wrong price does not mark it. -->
              <input
                class="tb-control currency"
                name="currency"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                maxlength="3"
                [attr.aria-label]="currencyLabel"
                [attr.aria-invalid]="currencyShown ? 'true' : null"
                [attr.aria-describedby]="currencyShown ? 'plan-currency-error' : null"
                [value]="option().currency"
                (input)="setOption({ currency: $any($event.target).value })"
                (blur)="attempt.touch('currency')"
              />
            </div>
          </app-field>
        </div>
        @if (currencyShown) {
          <p id="plan-currency-error" class="warn-text">{{ errors()['currency'][0] }}</p>
        }
        <!-- A first plan's one price is called by its length, so its name waits to be asked for. -->
        @if (optionNameShown()) {
          <app-field
            [label]="optionNameLabel"
            [help]="optionNameHelp()"
            [errors]="shows('label') ? errors()['label'] : null"
          >
            <input
              appControl
              name="option-name"
              autocomplete="off"
              maxlength="120"
              [value]="option().label"
              (input)="setOption({ label: $any($event.target).value })"
              (blur)="attempt.touch('label')"
            />
          </app-field>
        } @else {
          <button
            appButton
            class="name-option"
            type="button"
            variant="text"
            (click)="showOptionName()"
            i18n
          >
            Name this price option
          </button>
        }
        @if (mode().kind === 'option') {
          <ng-container *ngTemplateOutlet="included" />
        }
        <!-- In the page from the start, so its first sentence is announced like the ones after it. -->
        <p class="muted sell-line" dir="auto" aria-live="polite">
          @if (sellLine(); as text) {
            {{ text }}
          }
        </p>
      }

      @if (mode().kind === 'price') {
        <p class="plan-line">
          <span class="caption" i18n>Price option</span>
          <span dir="auto">{{ optionLine() }}</span>
        </p>
        <app-field [label]="newPriceLabel" [errors]="shows('price') ? priceProblems() : null">
          <div class="value-unit">
            <input
              appControl
              name="new-price"
              autocomplete="off"
              type="number"
              inputmode="decimal"
              min="0"
              step="0.01"
              [value]="newPrice() ?? ''"
              (input)="
                newPrice.set(number($any($event.target).valueAsNumber)); dirtyChange.emit(true)
              "
              (blur)="attempt.touch('price')"
            />
            <span class="unit">{{ currentCurrency() }}</span>
          </div>
        </app-field>
        <p class="muted" i18n>
          New plans use the new price. Clients already on this option keep their price, dates and
          payments.
        </p>
      }

      <ng-template #included>
        @let featuresProblem = shows('features') ? errors()['features'][0] : featuresRefused();
        <fieldset class="features" [attr.aria-describedby]="featuresDescribedBy(featuresProblem)">
          <legend i18n>What’s included</legend>
          @if (isPack()) {
            <app-checkbox [label]="sessionsChip.label">
              <input appControl type="checkbox" checked disabled />
            </app-checkbox>
          }
          @for (chip of featureChips; track chip.feature) {
            <app-checkbox [label]="chip.label">
              @if (isMax()) {
                <!-- A Max plan covers its four, and only them (N9c5a): ticked and locked. -->
                <input
                  appControl
                  type="checkbox"
                  [checked]="maxFeatures.includes(chip.feature)"
                  disabled
                />
              } @else {
                <input
                  appControl
                  type="checkbox"
                  [checked]="option().features.includes(chip.feature)"
                  (change)="toggleFeature(chip.feature, $any($event.target).checked)"
                />
              }
            </app-checkbox>
          }
        </fieldset>
        @if (isMax()) {
          <p id="plan-features-max" class="muted" i18n>
            A {{ maxName }} plan covers Training, Nutrition, Check-ins and Messaging, all four.
          </p>
        }
        @if (featuresProblem) {
          <p id="plan-features-error" class="warn-text" dir="auto">{{ featuresProblem }}</p>
        }
      </ng-template>

      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if ((attempt.wasTried() && problemCount() > 0) || featuresRefused()) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
    </form>
    <ng-template appModalFooter>
      <button appButton type="button" variant="text" (click)="closed.emit(null)" i18n>
        Not now
      </button>
      <button appButton type="submit" [attr.form]="formId" [loading]="busy()">
        @if (busy()) {
          <ng-container i18n>Saving…</ng-container>
        } @else {
          @switch (mode().kind) {
            @case ('new') {
              <app-icon name="plus" />
              <ng-container i18n>Create plan</ng-container>
            }
            @case ('option') {
              <ng-container i18n>Add price option</ng-container>
            }
            @case ('price') {
              <ng-container i18n>Change price</ng-container>
            }
            @default {
              <ng-container i18n>Save</ng-container>
            }
          }
        }
      </button>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    p {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .muted {
      color: var(--tb-muted);
    }

    .group-title {
      color: var(--tb-ink);
      font-size: 1rem;
      font-weight: 600;
      margin: 0.25rem 0 -0.25rem;
    }

    .plan-line {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }

    .caption {
      color: var(--tb-muted);
      font-size: 0.8125rem;
      font-weight: 600;
    }

    .pair {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
    }

    .value-unit {
      align-items: center;
      display: grid;
      gap: 0.5rem;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .currency {
      inline-size: 4.5rem;
      text-transform: uppercase;
    }

    .unit {
      color: var(--tb-muted);
      font-weight: 600;
    }

    .name-option {
      align-self: flex-start;
    }

    .features {
      border: 0;
      display: grid;
      gap: 0.25rem 1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr));
      margin: 0;
      min-inline-size: 0;
      padding: 0;
    }

    .features legend {
      color: var(--tb-ink);
      font-weight: 600;
      margin-block-end: 0.5rem;
      padding: 0;
    }

    .warn-text {
      color: var(--tb-warning);
      font-size: 0.875rem;
      margin-block-start: -0.5rem;
    }

    // Empty, the sell line is still a live region, but takes no room in the form's gap.
    .sell-line:empty {
      block-size: 1px;
      clip-path: inset(50%);
      inline-size: 1px;
      overflow: hidden;
      position: absolute;
      white-space: nowrap;
    }
  `,
})
export class ProductSheet {
  private readonly api = inject(ProductsApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly priceIntent = new IntentIdempotencyKey();
  private readonly summary = viewChild.required(FormSummary);

  readonly mode = input.required<ProductSheetMode>();
  /** The workspace's currency, for a new plan's first option. */
  readonly currency = input.required<string>();
  /** The saved plan, or null when the coach closed the sheet without saving. */
  readonly closed = output<CoachingProductView | null>();
  /** Whether anything was typed, so closing can ask first. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('product');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly featureChips = FEATURES.map(featureChip);
  protected readonly sessionsChip = featureChip('Sessions');

  protected readonly planKindLabel = $localize`What you sell`;
  protected readonly planKindOptions: readonly SegmentOption[] = [
    { value: 'CoachingPlan', label: $localize`Coaching plan` },
    { value: 'SessionPack', label: $localize`Session pack` },
  ];
  protected readonly sessionsLabel = $localize`Sessions`;
  protected readonly sessionsHelp = $localize`1 to 100. A pack of 1 is a single session.`;
  protected readonly nameLabel = $localize`Plan name`;
  protected readonly descriptionLabel = $localize`Description (optional)`;
  /** The ticks are named only where they are on the sheet, a new plan's. */
  protected readonly descriptionHelp = computed(() =>
    this.mode().kind === 'new'
      ? $localize`What you’ll do for them and what you expect, as you’d tell a new client. The ticks are what the app opens for them.`
      : $localize`What you’ll do for them and what you expect, as you’d tell a new client.`,
  );
  protected readonly unitLabel = computed(() =>
    this.isPack() ? $localize`Validity counted in` : $localize`Length counted in`,
  );
  protected readonly unitOptions: readonly SegmentOption[] = [
    { value: 'Week', label: $localize`Weeks` },
    { value: 'Day', label: $localize`Days` },
  ];
  protected readonly priceLabel = $localize`Price`;
  protected readonly currencyLabel = $localize`Currency`;
  protected readonly optionNameLabel = $localize`Name for this price (optional)`;
  protected readonly newPriceLabel = $localize`New price`;

  private readonly product = computed(() => {
    const mode = this.mode();
    return mode.kind === 'new' ? null : mode.product;
  });
  protected readonly productName = computed(() => this.product()?.name ?? '');
  protected readonly planKind = linkedSignal<ProductKind>(
    () => this.product()?.kind ?? 'CoachingPlan',
  );
  protected readonly isPack = computed(() => this.planKind() === 'SessionPack');
  /** The house's Max plan (N9c5a): its price options cover exactly its four, locked on the sheet. */
  protected readonly isMax = computed(() => this.product()?.houseTier === 'Max');
  protected readonly maxName = houseTierName('Max');
  protected readonly maxFeatures = MAX_FEATURES;
  /** The server's sentence on what a Max option includes, said under What's included until the next try. */
  protected readonly featuresRefused = signal<string | null>(null);
  /** A pack's length follows its count until the coach sets it. */
  private lengthSet = false;

  protected readonly name = linkedSignal(() => this.product()?.name ?? '');
  protected readonly description = linkedSignal(() => this.product()?.description ?? '');
  protected readonly option = linkedSignal<OptionValues>(() =>
    this.isPack()
      ? emptyPackOption(this.currency())
      : this.isMax()
        ? emptyMaxOption(this.currency())
        : emptyOption(this.currency()),
  );
  protected readonly newPrice = linkedSignal<number | null>(() => {
    const mode = this.mode();
    return mode.kind === 'price' ? Number(mode.offer.priceAmount) : null;
  });

  protected readonly currentCurrency = computed(() => {
    const mode = this.mode();
    return mode.kind === 'price' ? mode.offer.priceCurrency : '';
  });
  protected readonly optionLine = computed(() => {
    const mode = this.mode();
    return mode.kind === 'price'
      ? $localize`${mode.product.name}:plan: · ${offerLength(mode.offer)}:length:, now ${price(mode.offer.priceAmount, mode.offer.priceCurrency, this.locale)}:price:`
      : '';
  });
  protected readonly lengthLabel = computed(() => {
    const days = this.option().unit === 'Day';
    if (this.isPack()) return days ? $localize`Valid for (days)` : $localize`Valid for (weeks)`;
    return days ? $localize`Length in days` : $localize`Length in weeks`;
  });
  protected readonly optionNameHelp = computed(() => {
    if (this.isPack()) {
      const sessions = this.option().sessions;
      return sessions
        ? $localize`Your client sees this name. Left empty it’s called “${sessionsName(sessions)}:name:”. Name it when that isn’t the point, like “Student rate”.`
        : $localize`Your client sees this name. Left empty it’s called by its number of sessions. Name it when that isn’t the point, like “Student rate”.`;
    }
    const length = optionLength(this.option());
    return length
      ? $localize`Your client sees this name. Left empty it’s called by its length, “${length}:length:”. Name it when the length isn’t the point, like “Student rate”.`
      : $localize`Your client sees this name. Left empty it’s called by its length. Name it when the length isn’t the point, like “Student rate”.`;
  });
  protected readonly optionNameShown = linkedSignal(() => this.mode().kind !== 'new');

  protected readonly priceProblems = computed(() => {
    const mode = this.mode();
    return mode.kind === 'price' ? priceErrors(this.newPrice(), mode.offer.priceAmount) : [];
  });
  protected readonly errors = computed<FieldMessages>(() => {
    const kind = this.mode().kind;
    const errors: FieldMessages = {};
    if (kind === 'new' || kind === 'details') {
      Object.assign(errors, planErrors(this.name(), this.description()));
    }
    if (kind === 'new' || kind === 'option') {
      Object.assign(errors, optionErrors(this.option(), this.planKind()));
    }
    if (kind === 'price' && this.priceProblems().length > 0) errors['price'] = this.priceProblems();
    return errors;
  });
  protected readonly problemCount = computed(() => Object.keys(this.errors()).length);

  /** What a client would be sold, in one line. */
  protected readonly sellLine = computed(() => {
    const values = this.option();
    if (Object.keys(optionErrors(values, this.planKind())).length > 0) return null;
    const amount = price(values.price ?? 0, values.currency.trim().toUpperCase(), this.locale);
    const length = optionLength(values);
    if (this.isPack()) {
      const sessions = sessionsName(values.sessions ?? 0);
      return values.price === 0
        ? $localize`Clients get ${sessions}:sessions: for free, to use within ${length}:length: of its first day.`
        : $localize`Clients pay ${amount}:price: for ${sessions}:sessions:, to use within ${length}:length: of its first day. You record each payment on their profile.`;
    }
    return values.price === 0
      ? $localize`Clients get ${length}:length: for free, from the day you start their plan.`
      : $localize`Clients pay ${amount}:price: for ${length}:length:. You record each payment on their profile.`;
  });

  protected number(value: number): number | null {
    return Number.isFinite(value) ? value : null;
  }

  protected setOption(change: Partial<OptionValues>): void {
    this.option.update((values) => ({ ...values, ...change }));
    this.dirtyChange.emit(true);
  }

  /** What was typed for the price stays; the rest starts as that kind of plan starts. */
  protected setPlanKind(value: string): void {
    const { price: typedPrice, currency, label } = this.option();
    this.planKind.set(value === 'SessionPack' ? 'SessionPack' : 'CoachingPlan');
    this.lengthSet = false;
    this.setOption({ price: typedPrice, currency, label });
  }

  protected setSessions(sessions: number | null): void {
    this.setOption(this.lengthSet ? { sessions } : { sessions, length: packValidity(sessions) });
  }

  protected setLength(length: number | null): void {
    this.lengthSet = true;
    this.setOption({ length });
  }

  protected showOptionName(): void {
    this.optionNameShown.set(true);
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLInputElement>('[name="option-name"]')?.focus(),
      { injector: this.injector },
    );
  }

  /** The number stays as typed: the length line under it says what it now means. */
  protected setUnit(unit: string): void {
    this.lengthSet = true;
    this.setOption({ unit: unit === 'Day' ? 'Day' : 'Week' });
  }

  protected toggleFeature(feature: CoachingFeature, on: boolean): void {
    const features = this.option().features.filter((item) => item !== feature);
    this.setOption({ features: on ? [...features, feature] : features });
    this.attempt.touch('features');
  }

  protected shows(field: string): boolean {
    return this.attempt.shows(field, this.errors()[field] ?? []);
  }

  /** What's included points at a Max plan's line and at the reason it was refused, when either shows. */
  protected featuresDescribedBy(problem: string | null): string | null {
    const ids = [this.isMax() ? 'plan-features-max' : null, problem ? 'plan-features-error' : null];
    return ids.filter((id) => id !== null).join(' ') || null;
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    return this.scope.run('submit', async (owner) => {
      if (this.problemCount() > 0) {
        // The summary points at the marked boxes now, not at the server's last refusal.
        this.error.set(null);
        this.attempt.attempt();
        afterNextRender(
          () => {
            const wrong = this.host.nativeElement.querySelector<HTMLElement>(
              '[aria-invalid="true"], fieldset[aria-describedby~="plan-features-error"] input',
            );
            if (wrong) wrong.focus();
            else this.summary().focus();
          },
          { injector: this.injector },
        );
        return;
      }
      this.busy.set(true);
      this.error.set(null);
      this.featuresRefused.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const saved = await owner.wait(firstValueFrom(this.request()));
        this.priceIntent.complete();
        this.closed.emit(saved);
      } catch (error) {
        if (!owner.current) return;
        // A Max option refused for what it includes is said under What's included, in the server's words.
        const features = this.isMax() ? maxFeaturesRefusal(error) : null;
        this.featuresRefused.set(features);
        this.error.set(features ? null : productWriteError(error, this.planKind()));
        // At the foot of a long sheet the refusal may be scrolled out of view: focus brings it up.
        this.summary().focus();
      } finally {
        if (owner.current) {
          this.busy.set(false);
        }
      }
    });
  }

  private request() {
    const mode = this.mode();
    switch (mode.kind) {
      case 'new':
        return this.api.createProduct({
          name: this.name().trim(),
          description: this.description().trim() || null,
          initialOffer: optionRequest(this.option(), this.planKind()),
          ...(this.isPack() ? { kind: this.planKind() } : {}),
        });
      case 'option':
        return this.api.addOffer(mode.product.id, optionRequest(this.option(), this.planKind()));
      case 'details':
        return this.api.updateProduct(mode.product.id, {
          name: this.name().trim(),
          description: this.description().trim() || null,
          isActive: mode.product.isActive,
          version: mode.product.version,
        });
      case 'price': {
        const payload = {
          offerId: mode.offer.id,
          priceAmount: this.newPrice() ?? 0,
          version: Number(mode.offer.version),
        };
        return this.api.changePrice(mode.offer.id, {
          priceAmount: payload.priceAmount,
          version: payload.version,
          idempotencyKey: this.priceIntent.forPayload(payload),
        });
      }
    }
  }
}
