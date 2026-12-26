import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { apiErrorMessage } from '../../core/api/api-error';
import type { HouseMealPlanStartedView } from '../../core/api/generated';
import { SheetForm } from '../../core/forms/sheet-form';
import { Checkbox } from '../../ui/checkbox';
import { Control } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { FoodPlansApi } from './food-plans-api';
import { startRefusal, type StartLines, type StartRefusal } from './food-plans.models';

/** How the start sheet closed: started, refused for a reason the page says, or a status the page reads again for. */
export type FoodPlanStartOutcome =
  | { readonly kind: 'started'; readonly started: HouseMealPlanStartedView }
  | { readonly kind: 'refused'; readonly refusal: StartRefusal }
  | { readonly kind: 'reread'; readonly status: 403 | 404 | 409 };

/**
 * Start a meal plan of TB Gym's shelf, in a sheet (MP4e on NUT-021): the days it takes and why it ends then, and that
 * the plan's own daily target becomes the reader's while it runs. When the server asks for a yes to an allergen noted for
 * them, the sheet shows it with the coach's assign sheet's tick and "Start anyway". A refusal with a way on (no target,
 * under the lowest TB Gym goes, a plan that runs, no meal plans on their plan) closes it for the page to say; numbers
 * turned off, a plan no longer offered and a closed Food close it for the page to read again; anything else stays here
 * to try again. The server decides everything; nothing typed here is lost by closing.
 */
@Component({
  selector: 'app-food-plan-start',
  imports: [Checkbox, Control, EntryActions, FormSummary],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <div class="when">
        @if (lines().dates; as dates) {
          <p class="dates" data-start-dates>{{ dates }}</p>
        }
        <p class="muted" data-start-why>{{ lines().why }}</p>
      </div>
      <p data-start-target>{{ lines().target }}</p>

      @if (reviewing()) {
        <div class="review" role="status" data-review>
          <p>
            <strong i18n>Look at the recipes first.</strong>&ngsp;<span i18n
              >An allergen noted for you is in recipes of this plan. TB Gym can’t tell you a recipe
              is safe, so check them and decide.</span
            >
          </p>
          <app-checkbox [label]="reviewedLabel">
            <input
              appControl
              type="checkbox"
              name="reviewed"
              [checked]="reviewed()"
              (change)="reviewed.set($any($event.target).checked)"
            />
          </app-checkbox>
          @if (shows('reviewed', reviewIssues())) {
            <p class="problem" role="status">{{ reviewIssues()[0] }}</p>
          }
        </div>
      }

      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && reviewIssues().length > 0) {
          <ng-container i18n>Check what is marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="reviewing() ? anywayLabel : startLabel"
        [busyLabel]="startingLabel"
        [busy]="busy()"
        (notNow)="closed.emit(null)"
      />
    </form>
  `,
  styles: [
    SHEET_STYLES,
    `
      .when {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }

      .dates {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }

      .problem {
        color: var(--tb-danger);
        font-size: 0.875rem;
        margin: 0.25rem 0 0;
      }

      .review {
        background: var(--tb-warning-soft);
        border-radius: var(--tb-radius-control);
        color: var(--tb-ink);
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        padding: 0.75rem 0.875rem;
      }
    `,
  ],
})
export class FoodPlanStartSheet extends SheetForm {
  private readonly api = inject(FoodPlansApi);

  /** The plan's listing on the shelf. */
  readonly listingId = input.required<string>();
  /** The words before Start, as the page worked them out from its reads. */
  readonly lines = input.required<StartLines>();
  /** How it closed; null for Not now. */
  readonly closed = output<FoodPlanStartOutcome | null>();

  protected readonly startLabel = $localize`:Meal plans; the start sheet's button:Start`;
  protected readonly anywayLabel = $localize`:Meal plans; the start sheet's button after the allergen question:Start anyway`;
  protected readonly startingLabel = $localize`Starting…`;
  protected readonly reviewedLabel = $localize`I have looked at the recipes and want to start this plan.`;
  protected readonly reviewing = signal(false);
  protected readonly reviewed = signal(false);
  protected readonly reviewIssues = computed(() =>
    this.reviewing() && !this.reviewed()
      ? [$localize`Tick the box to say you have looked at the recipes.`]
      : [],
  );

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.reviewIssues().length > 0) {
      this.refuse();
      return;
    }
    const acknowledge = this.reviewing() && this.reviewed();
    let outcome = null as FoodPlanStartOutcome | null;
    let askedToReview = false as boolean;
    const ok = await this.send(
      async (owner) => {
        try {
          const started = await owner.wait(this.api.start(this.listingId(), acknowledge));
          outcome = { kind: 'started', started };
        } catch (error) {
          const code =
            error instanceof HttpErrorResponse
              ? ((error.error as { code?: string } | null)?.code ?? null)
              : null;
          if (code === 'allergen_review_required') {
            askedToReview = true;
            return;
          }
          const refusal = startRefusal(code, apiErrorMessage(error, ''));
          if (refusal !== null) {
            outcome = { kind: 'refused', refusal };
            return;
          }
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          if (status === 403 || status === 404 || (status === 409 && code === 'numbers_off')) {
            outcome = { kind: 'reread', status };
            return;
          }
          throw error;
        }
      },
      (error) =>
        apiErrorMessage(error, $localize`The meal plan couldn’t be started. Please try again.`),
    );
    if (ok && askedToReview) {
      this.reviewing.set(true);
      this.reviewed.set(false);
      this.reveal('[data-review]');
      return;
    }
    if (ok && outcome) this.closed.emit(outcome);
  }
}
