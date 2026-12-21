import { formatDate } from '@angular/common';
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
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ClientEnrollment } from '../../core/api/api.models';
import type { ClientEnrollmentView, OfferDurationUnit } from '../../core/api/generated';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { ModalFooter, modalFormId } from '../../ui/modal-footer';
import { type SegmentOption, SegmentedControl } from '../../ui/segmented-control';
import { IntentIdempotencyKey } from '../training/training-assignment-state';
import { planPeriod, serviceWriteError } from './client-service-forms.models';
import { defaultPlanStart, shortDate } from './client-service.models';
import { FreeTimeApi } from './free-time-api';
import { SHEET_STYLES } from './plan-sheets';

/** The longest free time, as the server allows it (SUB-023): 28 days, or 4 weeks. */
const MAX_DAYS = 28;

/**
 * Give free time (the review fix plan's F11, SUB-023, ADR 0051): days or weeks of the plan's features at no charge,
 * from the day after its last day, or today once that day has passed. It says the dates back and what it does, and
 * keeps a refusal on screen in the server's words, a plan in the way among them. A retry of the same length reuses
 * its idempotency key, so a double tap gives one free time (SUB-011).
 */
@Component({
  selector: 'app-free-time-sheet',
  imports: [Button, Control, Field, FormSummary, ModalFooter, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <p class="plan-line">
        <span class="caption" i18n>Plan</span>
        <span dir="auto">{{ planLine() }}</span>
      </p>

      <app-segmented-control
        [label]="unitLabel"
        [options]="unitOptions"
        [selected]="unit()"
        (selectedChange)="setUnit($event)"
      />
      <app-field
        [label]="lengthLabel()"
        [help]="lengthHelp"
        [errors]="shows('length') ? errors()['length'] : null"
      >
        <input
          appControl
          name="length"
          autocomplete="off"
          type="number"
          inputmode="numeric"
          min="1"
          [max]="unit() === 'Week' ? 4 : 28"
          step="1"
          [value]="count() ?? ''"
          (input)="setCount($any($event.target).valueAsNumber)"
          (blur)="attempt.touch('length')"
        />
      </app-field>
      @if (run(); as text) {
        <p class="run" aria-live="polite">{{ text }}</p>
      }
      <p class="muted" dir="auto">{{ keepsLine() }}</p>
      @if (billed()) {
        <!-- ADR 0051: a client on free time stays covered, so the bill counts them; said to whoever sees it. -->
        <p class="muted" i18n>They stay one of your clients on TB Gym’s bill.</p>
      }

      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problemCount() > 0) {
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
          <ng-container i18n>Give free time</ng-container>
        }
      </button>
    </ng-template>
  `,
  styles: SHEET_STYLES,
})
export class FreeTimeSheet {
  private readonly api = inject(FreeTimeApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly locale = inject(LOCALE_ID);
  private readonly intent = new IntentIdempotencyKey();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild.required(FormSummary);

  /** The plan the free time follows: a coaching plan paid in full or free, or free time before. */
  readonly plan = input.required<ClientEnrollment>();
  readonly firstName = input.required<string>();
  /** The workspace's today, `YYYY-MM-DD`. */
  readonly today = input.required<string>();
  /** Whether the reader sees TB Gym's bill, which counts a client on free time (ADR 0051). */
  readonly billed = input(false);
  /** The free time given, or null when the coach closed the sheet without it. */
  readonly closed = output<ClientEnrollmentView | null>();
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('free-time');
  protected readonly unitLabel = $localize`Length counted in`;
  protected readonly unitOptions: readonly SegmentOption[] = [
    { value: 'Week', label: $localize`Weeks` },
    { value: 'Day', label: $localize`Days` },
  ];
  protected readonly lengthHelp = $localize`1 to 28 days, or 1 to 4 weeks.`;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /** A week, the usual case; the number stays as typed when the unit changes, and the dates say what it means. */
  protected readonly unit = signal<OfferDurationUnit>('Week');
  protected readonly count = signal<number | null>(1);

  protected readonly lengthLabel = computed(() =>
    this.unit() === 'Day' ? $localize`Length in days` : $localize`Length in weeks`,
  );

  /** The days it lasts, or null while the length is not 1 to 28 days or 1 to 4 weeks. */
  private readonly days = computed(() => {
    const count = this.count();
    if (count === null || !Number.isInteger(count) || count < 1) return null;
    const days = this.unit() === 'Week' ? count * 7 : count;
    return days <= MAX_DAYS ? days : null;
  });

  protected readonly errors = computed(() => {
    const errors: Record<string, string[]> = {};
    if (this.days() === null) errors['length'] = [$localize`Choose 1 to 28 days, or 1 to 4 weeks.`];
    return errors;
  });
  protected readonly problemCount = computed(() => Object.keys(this.errors()).length);

  protected readonly planLine = computed(() => {
    const plan = this.plan();
    return $localize`${plan.productName}:plan: · ${plan.offerLabel}:option:, until ${shortDate(plan.lastActiveDate, this.locale)}:date:`;
  });

  /** "Free from Tue 22 Dec to Mon 28 Dec": the day after the plan's last day, or today once it has passed. */
  protected readonly run = computed(() => {
    const days = this.days();
    if (days === null) return null;
    const today = this.today();
    const start = defaultPlanStart(today, this.plan());
    const { lastDay } = planPeriod(start, days);
    const year = today.slice(0, 4);
    const pattern =
      start.slice(0, 4) === year && lastDay.slice(0, 4) === year ? 'EEE d MMM' : 'EEE d MMM y';
    return $localize`Free from ${formatDate(start, pattern, this.locale)}:from: to ${formatDate(lastDay, pattern, this.locale)}:to:`;
  });

  protected readonly keepsLine = computed(
    () =>
      $localize`${this.firstName()}:name: keeps what ${this.plan().productName}:plan: opens. Nothing is charged and no sale is counted.`,
  );

  protected setUnit(unit: string): void {
    this.unit.set(unit === 'Day' ? 'Day' : 'Week');
    this.dirtyChange.emit(true);
  }

  protected setCount(value: number): void {
    this.count.set(Number.isFinite(value) ? value : null);
    this.dirtyChange.emit(true);
  }

  protected shows(field: string): boolean {
    return this.attempt.shows(field, this.errors()[field] ?? []);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    return this.scope.run('submit', async (owner) => {
      if (this.problemCount() > 0) {
        this.error.set(null);
        this.attempt.attempt();
        afterNextRender(
          () =>
            this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
          { injector: this.injector },
        );
        return;
      }
      const plan = this.plan();
      const length = { durationCount: this.count()!, durationUnit: this.unit() };
      // Bound to the plan and the length, as the server binds it (SUB-011): a retry is answered with the first.
      const idempotencyKey = this.intent.forPayload({ plan: plan.id, ...length });
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const given = await owner.wait(
          firstValueFrom(
            this.api.give(plan.id, { ...length, version: plan.version, idempotencyKey }),
          ),
        );
        this.intent.complete();
        this.closed.emit(given);
      } catch (error) {
        if (!owner.current) return;
        this.error.set(
          serviceWriteError(
            error,
            $localize`The free time could not be given. Try again.`,
            this.firstName(),
          ),
        );
        this.summary().focus();
      } finally {
        if (owner.current) {
          this.busy.set(false);
        }
      }
    });
  }
}
