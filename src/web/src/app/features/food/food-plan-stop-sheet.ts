import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { apiErrorMessage } from '../../core/api/api-error';
import type { HouseMealPlanStoppedView } from '../../core/api/generated';
import { SheetForm } from '../../core/forms/sheet-form';
import { FormSummary } from '../../ui/form-summary';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { FoodPlansApi } from './food-plans-api';
import type { StopPlan } from './food-plans.models';

/**
 * Stop the meal plan a trainee picked, in a sheet (MP4f on MP4d's Stop, NUT-021): two lines say what it does, the days
 * already logged staying and, from the day the server says a Stop now frees, logging on Food again; then Stop. A refusal
 * stays here in the server's words; one that says the plan changed (a newer version, none running, Food closed) also has
 * the page read again, which hands the sheet the plan as it now stands. The server decides everything.
 */
@Component({
  selector: 'app-food-plan-stop',
  imports: [EntryActions, FormSummary],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <p data-stop-kept i18n>The days you already logged stay as they are.</p>
      <p data-stop-from>{{ plan().from }}</p>
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="stopLabel"
        [busyLabel]="stoppingLabel"
        [busy]="busy()"
        [cancelLabel]="keepLabel"
        (notNow)="closed.emit(null)"
      />
    </form>
  `,
  styles: [SHEET_STYLES],
})
export class FoodPlanStopSheet extends SheetForm {
  private readonly api = inject(FoodPlansApi);

  /** The plan to stop, as the page has it now (a read of the same plan again gives it a new version). */
  readonly plan = input.required<StopPlan>();
  /** The plan as stopped, or null when the sheet was closed without stopping it. */
  readonly closed = output<HouseMealPlanStoppedView | null>();
  /** The server says the plan changed since the page read it, so the page reads it again. */
  readonly stale = output<void>();

  protected readonly stopLabel = $localize`:Meal plans; the stop sheet's button:Stop this plan`;
  protected readonly stoppingLabel = $localize`Stopping…`;
  protected readonly keepLabel = $localize`Keep it`;

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    let stopped = null as HouseMealPlanStoppedView | null;
    let changed = false as boolean;
    const ok = await this.send(
      async (owner) => {
        try {
          stopped = await owner.wait(this.api.stop(this.plan().version));
        } catch (error) {
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          if (status === 403 || status === 404 || status === 409) changed = true;
          throw error;
        }
      },
      (error) =>
        error instanceof HttpErrorResponse && error.status === 404
          ? apiErrorMessage(error, $localize`No meal plan of yours runs now.`)
          : apiErrorMessage(error, $localize`The meal plan couldn’t be stopped. Please try again.`),
    );
    if (changed) this.stale.emit();
    if (ok && stopped) this.closed.emit(stopped);
  }
}
