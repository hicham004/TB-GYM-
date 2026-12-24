import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { SheetForm } from '../../core/forms/sheet-form';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { Skeleton } from '../../ui/skeleton';
import { problemCount } from './client-nutrition.models';
import { MealPlanApi } from './meal-plan-api';
import {
  kcalText,
  type MealPlanModel,
  type PlanTargets,
  planFromVersion,
  scaledPlan,
  toDraftContent,
} from './meal-plan-builder.models';

/** What a copy is made from: a saved plan's newest version (its card), or the plan on screen (the builder). */
export type DuplicateSource =
  { kind: 'version'; versionId: string; name: string } | { kind: 'plan'; plan: MealPlanModel };

/** A copy's multiplier runs from 0.25 to 3 in steps of 0.05, with three quick picks. */
const LOWEST = 0.25;
const HIGHEST = 3;
const STEP = 0.05;
const PICKS: readonly number[] = [0.8, 1, 1.2];
/** The builder's own limit for a plan's name. */
const NAME_LIMIT = 300;

type TargetKey = Exclude<keyof PlanTargets, 'fatShare'>;

function isMultiplier(value: number | null): value is number {
  if (value === null || !Number.isFinite(value) || value < LOWEST || value > HIGHEST) return false;
  const steps = value / STEP;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

/** "Lean bulk × 1.2", or "Lean bulk (copy)" at 1, cut to fit the name's 300 characters. */
function copyName(name: string, multiplier: number, locale: string): string {
  const base = name.trim() || $localize`Untitled meal plan`;
  const named = (text: string) =>
    multiplier === 1
      ? $localize`${text}:name: (copy)`
      : $localize`${text}:name: × ${formatNumber(multiplier, locale, '1.0-2')}:multiplier:`;
  const whole = named(base);
  const over = whole.length - NAME_LIMIT;
  return over > 0 ? named(base.slice(0, base.length - over).trimEnd()) : whole;
}

/**
 * "Duplicate meal plan" (MP1): a copy of a plan at a multiplier, as the trainer makes the 1,600 and 2,400
 * kcal plans from his 2,000 one. The coach names the copy and picks 0.8, 1, 1.2 or a multiplier of their
 * own, and reads what the daily target becomes before the press. The copy is a new plan's draft (NUT-013),
 * only its maker sees it until it is published, and the page opens it in the builder.
 */
@Component({
  selector: 'app-meal-plan-duplicate',
  imports: [
    Button,
    Control,
    EntryActions,
    Field,
    FormSummary,
    FormsModule,
    SegmentedControl,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @switch (state()) {
        @case ('loading') {
          <app-skeleton [label]="loadingLabel" [lines]="4" />
        }
        @case ('error') {
          <div class="failed">
            <p role="alert" i18n>The meal plan could not be loaded.</p>
            <button appButton type="button" variant="outlined" (click)="load()" i18n>
              Try again
            </button>
          </div>
        }
        @default {
          <app-field
            [label]="nameLabel"
            [errors]="shows('name', issues().name) ? issues().name : null"
          >
            <input
              appControl
              name="name"
              autocomplete="off"
              maxlength="300"
              dir="auto"
              [ngModel]="name()"
              (ngModelChange)="typedName.set($event)"
              (blur)="attempt.touch('name')"
            />
          </app-field>
          <!-- The box first and one row of picks under it, as the fill sheet's fat share. -->
          <div class="block">
            <app-field
              [label]="multiplierLabel"
              [help]="multiplierHelp"
              [errors]="shows('multiplier', issues().multiplier) ? issues().multiplier : null"
            >
              <input
                appControl
                name="multiplier"
                type="number"
                inputmode="decimal"
                min="0.25"
                max="3"
                step="0.05"
                [ngModel]="multiplier()"
                (ngModelChange)="multiplier.set($event)"
                (blur)="attempt.touch('multiplier')"
              />
            </app-field>
            <app-segmented-control
              class="picks"
              [label]="picksLabel"
              [hideLabel]="true"
              [options]="pickOptions"
              [selected]="pickValue()"
              (selectedChange)="pick($event)"
            />
          </div>
          <div class="about" data-preview>
            <p class="preview-title" i18n>Daily target</p>
            <dl class="preview">
              @for (row of preview(); track row.label) {
                <div class="preview-row">
                  <dt>{{ row.label }}</dt>
                  <dd>
                    @if (row.after; as after) {
                      <span aria-hidden="true"
                        >{{ row.before }} → <strong>{{ after }}</strong></span
                      >
                      <span class="tb-visually-hidden">{{ row.spoken }}</span>
                    } @else {
                      {{ row.before }}
                    }
                  </dd>
                </div>
              }
            </dl>
            <p class="muted" i18n>
              Every option’s servings are multiplied too, so each ingredient of a meal changes with
              it, protein included.
            </p>
          </div>
        }
      }
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && problems() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="saveLabel"
        [busyLabel]="workingLabel"
        [busy]="busy()"
        cancelLabel="Cancel"
        i18n-cancelLabel
        (notNow)="cancelled.emit()"
      />
    </form>
  `,
  styles: [
    SHEET_STYLES,
    `
      .failed {
        align-items: flex-start;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }

      .block {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }

      .picks {
        max-inline-size: 20rem;
      }

      .about {
        gap: 0.5rem;
      }

      .preview-title {
        font-weight: 600;
      }

      .preview {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        margin: 0;
      }

      .preview-row {
        display: flex;
        flex-wrap: wrap;
        gap: 0 0.75rem;
        justify-content: space-between;
      }

      dt {
        color: var(--tb-muted);
      }

      dd {
        font-variant-numeric: tabular-nums;
        margin: 0;
      }
    `,
  ],
})
export class MealPlanDuplicate extends SheetForm implements OnInit {
  private readonly api = inject(MealPlanApi);
  private readonly locale = inject(LOCALE_ID);

  readonly source = input.required<DuplicateSource>();
  /** The copy's draft, which the page opens in the builder. */
  readonly duplicated = output<string>();
  readonly cancelled = output<void>();

  protected readonly loadingLabel = $localize`Loading the meal plan…`;
  protected readonly nameLabel = $localize`Name of the copy`;
  protected readonly multiplierLabel = $localize`Multiplier`;
  protected readonly multiplierHelp = $localize`From 0.25 to 3: 0.8 is 20% less, 1.2 is 20% more.`;
  protected readonly picksLabel = $localize`Quick picks`;
  protected readonly saveLabel = $localize`Duplicate`;
  protected readonly workingLabel = $localize`Duplicating…`;
  protected readonly pickOptions: readonly SegmentOption[] = PICKS.map((pick) => ({
    value: String(pick),
    label: $localize`× ${formatNumber(pick, this.locale, '1.0-2')}:multiplier:`,
  }));

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly plan = signal<MealPlanModel | null>(null);
  protected readonly multiplier = signal<number | null>(1);
  /** What the coach typed as the name; until then the name follows the multiplier. */
  protected readonly typedName = signal<string | null>(null);
  /** The last multiplier a copy may take, so a half-typed one leaves the name as it was. */
  private readonly lastGood = linkedSignal<number | null, number>({
    source: this.multiplier,
    computation: (value, previous) => (isMultiplier(value) ? value : (previous?.value ?? 1)),
  });
  protected readonly name = computed(() => {
    const source = this.source();
    const name = source.kind === 'version' ? source.name : source.plan.name;
    return this.typedName() ?? copyName(name, this.lastGood(), this.locale);
  });

  protected readonly issues = computed(() => ({
    name: this.name().trim() ? [] : [$localize`Give the copy a name.`],
    multiplier: isMultiplier(this.multiplier())
      ? []
      : [$localize`Enter a multiplier from 0.25 to 3, in steps of 0.05.`],
  }));
  protected readonly problems = computed(() => problemCount(this.issues()));
  protected readonly pickValue = computed(() => {
    const value = this.multiplier();
    return value !== null && PICKS.includes(value) ? String(value) : '';
  });

  /** The daily target as it is and as the copy gets it, worked out as the copy itself is. */
  protected readonly preview = computed(() => {
    const plan = this.plan();
    if (!plan) return [];
    const multiplier = this.multiplier();
    const after = isMultiplier(multiplier)
      ? scaledPlan({ ...plan, days: [] }, multiplier).targets
      : null;
    const rows: readonly [TargetKey, string][] = [
      ['calories', $localize`Calories`],
      ['protein', $localize`Protein`],
      ['carbs', $localize`Carbs`],
      ['fat', $localize`Fat`],
    ];
    return rows.map(([key, label]) => {
      const before = this.amount(key, plan.targets[key]);
      const now = after ? this.amount(key, after[key]) : null;
      return {
        label,
        before,
        after: now,
        spoken: now === null ? null : $localize`${before}:before: becomes ${now}:after:`,
      };
    });
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    const source = this.source();
    if (source.kind === 'plan') {
      this.plan.set(source.plan);
      this.state.set('ready');
      return;
    }
    await this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const view = await owner.wait(firstValueFrom(this.api.getVersion(source.versionId)));
        this.plan.set(planFromVersion(view, source.name));
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }

  protected pick(value: string): void {
    const multiplier = Number(value);
    if (PICKS.includes(multiplier)) this.multiplier.set(multiplier);
  }

  protected async submit(): Promise<void> {
    const plan = this.plan();
    const multiplier = this.multiplier();
    if (this.busy() || !plan) return;
    if (this.problems() > 0 || !isMultiplier(multiplier)) {
      this.refuse();
      return;
    }
    const content = toDraftContent({ ...scaledPlan(plan, multiplier), name: this.name().trim() });
    const made = { id: '' };
    // A new plan's draft, like the builder's first save of one; a coach with 20 already is told so.
    const sent = await this.send(
      async (owner) => {
        const saved = await owner.wait(
          firstValueFrom(
            this.api.createDraft({
              mealPlanTemplateId: null,
              sourceVersionId: null,
              templateRevision: null,
              content,
            }),
          ),
        );
        made.id = saved.id;
      },
      (error) =>
        apiErrorMessage(error, $localize`The meal plan could not be duplicated. Try again.`),
    );
    if (sent) this.duplicated.emit(made.id);
  }

  private amount(key: TargetKey, value: number | null): string {
    if (value === null) return $localize`Not set`;
    if (key === 'calories') return kcalText(value, this.locale);
    return $localize`${formatNumber(Math.round(value), this.locale, '1.0-0')}:grams: g`;
  }
}
