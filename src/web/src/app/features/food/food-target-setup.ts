import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  LOCALE_ID,
  OnInit,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  OccupationActivityType,
  OwnNumbersView,
  OwnTargetGoal,
  WorkOutOwnTargetRequest,
} from '../../core/api/generated';
import type { MassUnit } from '../../core/units/body-units';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { EntryActions } from '../../ui/sheet-parts';
import { BodyDataYes } from '../progress/body-data-yes';
import { FoodApi } from './food-api';
import {
  goalChoices,
  heightCentimeters,
  heightProblems,
  type HeightUnit,
  kindsOfDay,
  paceAfterGoal,
  pacesFor,
  percentWords,
  type SexAnswer,
  sexChoices,
  stepsProblems,
  weighInWords,
  workoutsProblems,
} from './food-numbers.models';
import { decimal, typedNumber } from './food-page.models';
import { FoodTargetSheet } from './food-target-sheet';

/** The request's fields the server may refuse beside a box. */
const FIELDS = [
  'sex',
  'heightCentimeters',
  'kindOfWork',
  'averageDailySteps',
  'workoutsPerWeek',
  'goal',
  'pacePercent',
] as const;

/**
 * "Your daily target"'s set-up (the trainee fix plan's CX17b2, item 3), in a sheet: the answers CX39a's SelfServeTarget
 * takes, each starting from the read's starting values, each a tap where it can be: sex used by the formula (or none),
 * the height only while the read lists it missing (centimetres or inches, sent as centimetres and never written to the
 * profile), the kind of day, steps, workouts, the goal and its pace, and the latest weigh-in, with Log your weight where
 * there is none. "Work out my target" sends them with one key, so a double tap saves once; the target comes back from
 * the server, never worked out here. Nothing it asks is kept on the phone, logged or counted.
 */
@Component({
  selector: 'app-food-target-setup',
  imports: [BodyDataYes, Button, Control, EntryActions, Field, FormSummary, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <div class="group" data-sex>
        <app-segmented-control
          [label]="sexLabel"
          [options]="sexes"
          [selected]="sex() ?? ''"
          (selectedChange)="pickSex($any($event))"
        />
        @if (boxErrors('sex', sexIssues(), 'sex'); as messages) {
          <p class="problem" role="status">{{ messages[0] }}</p>
        }
      </div>

      @if (askHeight()) {
        <app-field
          [label]="heightLabel"
          [errors]="boxErrors('height', heightIssues(), 'heightCentimeters')"
          density="touch"
        >
          <div class="value-unit" data-height>
            <input
              #heightBox
              appControl
              name="height"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              [value]="heightText()"
              (input)="setHeight($any($event.target).value)"
              (blur)="attempt.touch('height')"
            />
            <app-segmented-control
              [label]="heightUnitLabel"
              [hideLabel]="true"
              [options]="heightUnits"
              [selected]="heightUnit()"
              (selectedChange)="switchHeightUnit($any($event), heightBox)"
            />
          </div>
        </app-field>
      }

      <fieldset class="group" data-kind>
        <legend>{{ kindLabel }}</legend>
        <div class="choices">
          @for (each of kinds; track each.value) {
            <label class="choice" [class.chosen]="kind() === each.value">
              <input
                type="radio"
                name="kind"
                [value]="each.value"
                [checked]="kind() === each.value"
                [attr.aria-invalid]="kindErrors() ? 'true' : null"
                [attr.aria-describedby]="kindErrors() ? kindProblemId : null"
                (change)="pickKind(each.value)"
              />
              <span class="choice-text">
                <strong>{{ each.label }}</strong
                >&ngsp;<span class="muted">{{ each.hint }}</span>
              </span>
            </label>
          }
        </div>
        @if (kindErrors(); as messages) {
          <p class="problem" [id]="kindProblemId" role="status">{{ messages[0] }}</p>
        }
      </fieldset>

      <app-field
        [label]="stepsLabel"
        [errors]="boxErrors('steps', stepsIssues(), 'averageDailySteps')"
        density="touch"
      >
        <input
          appControl
          name="steps"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          [value]="stepsText()"
          (input)="setSteps($any($event.target).value)"
          (blur)="attempt.touch('steps')"
        />
      </app-field>

      <app-field
        [label]="workoutsLabel"
        [errors]="boxErrors('workouts', workoutsIssues(), 'workoutsPerWeek')"
        density="touch"
      >
        <input
          appControl
          name="workouts"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          [value]="workoutsText()"
          (input)="setWorkouts($any($event.target).value)"
          (blur)="attempt.touch('workouts')"
        />
      </app-field>

      <div class="group" data-goal>
        <app-segmented-control
          [label]="goalLabel"
          [options]="goals"
          [selected]="goal() ?? ''"
          (selectedChange)="pickGoal($any($event))"
        />
        @if (boxErrors('goal', goalIssues(), 'goal'); as messages) {
          <p class="problem" role="status">{{ messages[0] }}</p>
        }
      </div>

      @if (paceOptions().length > 0) {
        <div class="group" data-pace>
          <app-segmented-control
            [label]="paceLabel"
            [options]="paceOptions()"
            [selected]="paceValue()"
            (selectedChange)="pickPace($any($event))"
          />
          <p class="muted" i18n>Of your weight, each week.</p>
          @if (boxErrors('pace', paceIssues(), 'pacePercent'); as messages) {
            <p class="problem" role="status">{{ messages[0] }}</p>
          }
        </div>
      }

      <div class="group weight" role="group" aria-labelledby="food-setup-weight" data-weight>
        <p class="label" id="food-setup-weight" i18n>Your weight</p>
        @if (weighInText(); as shown) {
          <p data-weigh-in>{{ shown }}</p>
        } @else {
          @if (consentDue()) {
            <p class="muted" data-yes-line i18n>
              Your target needs your weight, and TB Gym keeps it only after your yes.
            </p>
          }
          <button
            appButton
            type="button"
            variant="outlined"
            size="touch"
            data-log-weight
            (click)="logWeight.emit()"
            i18n
          >
            Log your weight
          </button>
          @if (shows('weight', weightIssues())) {
            <p class="problem" role="status">{{ weightIssues()[0] }}</p>
          }
        }
      </div>

      @if (replacesOwn()) {
        <p class="replaces" data-replaces-own i18n>
          Working out your target replaces your own number.
        </p>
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
        [busyLabel]="busyLabel"
        [busy]="busy()"
        (notNow)="notNow.emit()"
      />
      <app-body-data-yes />
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    * {
      box-sizing: border-box;
      min-inline-size: 0;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 1.125rem;
    }
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .muted {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }
    .group {
      border: 0;
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
    }
    legend,
    .label {
      color: var(--tb-muted);
      font-size: var(--text-metadata-size);
      font-weight: 600;
      margin-block-end: 0.5rem;
      padding: 0;
    }
    .label {
      margin-block-end: 0;
    }
    .weight {
      justify-items: start;
    }
    .value-unit {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .value-unit input {
      flex: 1 1 7rem;
    }
    .value-unit app-segmented-control {
      flex: 1 1 12rem;
    }
    .choices {
      display: grid;
      gap: 0.5rem;
    }
    .choice {
      align-items: flex-start;
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      cursor: pointer;
      display: flex;
      gap: 0.625rem;
      min-block-size: 2.75rem;
      padding: 0.625rem 0.875rem;
    }
    .choice:hover {
      border-color: var(--tb-ink);
    }
    .choice.chosen {
      background: var(--tb-accent-soft);
      border-color: var(--tb-accent-ink);
    }
    .choice:has(input:focus-visible) {
      outline: 2px solid var(--tb-focus);
      outline-offset: 2px;
    }
    .choice input[type='radio'] {
      accent-color: var(--tb-accent-ink);
      block-size: 1.125rem;
      flex: none;
      inline-size: 1.125rem;
      margin: 0.125rem 0 0;
    }
    .choice-text {
      display: flex;
      flex-direction: column;
      font-weight: 400;
      gap: 0.125rem;
    }
    .choice-text strong {
      color: var(--tb-ink);
    }
    .problem {
      color: var(--tb-danger);
      font-size: 0.875rem;
    }
    .replaces {
      font-weight: 600;
    }
  `,
})
export class FoodTargetSetup extends FoodTargetSheet implements OnInit {
  private readonly api = inject(FoodApi);
  private readonly locale = inject(LOCALE_ID);

  /** The target read: its starting values, what is missing, the latest weigh-in, and whether an own number is in force. */
  readonly numbers = input.required<OwnNumbersView>();
  /** The house's today, for the weigh-in's day. */
  readonly today = input.required<string>();
  /** The account's unit, for showing the weigh-in as Progress does. */
  readonly weightUnit = input<MassUnit>('Kilogram');
  /** The body-data yes is due (read by the page only while the weigh-in is missing). */
  readonly consentDue = input(false);
  /** The numbers as they now read, once a target was worked out. */
  readonly worked = output<OwnNumbersView>();
  /** Log your weight: Progress's Log weight sheet opens over Food. */
  readonly logWeight = output<void>();

  protected readonly sexLabel = $localize`Sex used by the formula`;
  protected readonly heightLabel = $localize`Your height`;
  protected readonly heightUnitLabel = $localize`Height unit`;
  protected readonly kindLabel = $localize`Your kind of day`;
  protected readonly stepsLabel = $localize`Steps a day, on average`;
  protected readonly workoutsLabel = $localize`Workouts a week`;
  protected readonly goalLabel = $localize`Your goal`;
  protected readonly paceLabel = $localize`Your pace`;
  protected readonly saveLabel = $localize`Work out my target`;
  protected readonly busyLabel = $localize`Working out…`;
  protected readonly kindProblemId = 'food-setup-kind-problem';
  protected readonly sexes = sexChoices();
  protected readonly kinds = kindsOfDay();
  protected readonly goals = goalChoices();
  protected readonly heightUnits: readonly SegmentOption[] = [
    { value: 'Centimeter' satisfies HeightUnit, label: $localize`Centimeters` },
    { value: 'Inch' satisfies HeightUnit, label: $localize`Inches` },
  ];

  protected readonly sex = signal<SexAnswer | null>(null);
  /** Asked while the first read listed the height missing, and for the sheet's life after. */
  protected readonly askHeight = signal(false);
  protected readonly heightText = signal('');
  protected readonly heightUnit = signal<HeightUnit>('Centimeter');
  protected readonly kind = signal<OccupationActivityType | null>(null);
  protected readonly stepsText = signal('');
  protected readonly workoutsText = signal('');
  protected readonly goal = signal<OwnTargetGoal | null>(null);
  protected readonly pace = signal<number | null>(null);

  protected readonly weighInText = computed(() => {
    const weighIn = this.numbers().latestWeighIn;
    return weighIn ? weighInWords(weighIn, this.weightUnit(), this.today(), this.locale) : null;
  });
  protected readonly replacesOwn = computed(() => this.numbers().target?.kind === 'OwnNumber');
  protected readonly paceOptions = computed<readonly SegmentOption[]>(() =>
    pacesFor(this.goal()).map((value) => ({
      value: String(value),
      label: percentWords(value, this.locale),
    })),
  );
  protected readonly paceValue = computed(() => {
    const pace = this.pace();
    return pace === null ? '' : String(pace);
  });

  protected readonly sexIssues = computed(() =>
    this.sex() === null ? [$localize`Choose one, or Prefer not to say.`] : [],
  );
  protected readonly heightIssues = computed(() =>
    this.askHeight()
      ? heightProblems(typedNumber(this.heightText()), this.heightUnit(), this.locale)
      : [],
  );
  protected readonly kindIssues = computed(() =>
    this.kind() === null ? [$localize`Choose your kind of day.`] : [],
  );
  protected readonly stepsIssues = computed(() => stepsProblems(typedNumber(this.stepsText())));
  protected readonly workoutsIssues = computed(() =>
    workoutsProblems(typedNumber(this.workoutsText())),
  );
  protected readonly goalIssues = computed(() =>
    this.goal() === null ? [$localize`Choose your goal.`] : [],
  );
  protected readonly paceIssues = computed(() =>
    pacesFor(this.goal()).length > 0 && this.pace() === null ? [$localize`Choose your pace.`] : [],
  );
  protected readonly weightIssues = computed(() =>
    this.numbers().latestWeighIn ? [] : [$localize`Log your weight first.`],
  );
  protected readonly kindErrors = computed(() =>
    this.boxErrors('kind', this.kindIssues(), 'kindOfWork'),
  );
  protected readonly problems = computed(
    () =>
      this.sexIssues().length +
      this.heightIssues().length +
      this.kindIssues().length +
      this.stepsIssues().length +
      this.workoutsIssues().length +
      this.goalIssues().length +
      this.paceIssues().length +
      this.weightIssues().length,
  );

  /** The answers as they started, so the sheet asks before closing only once one changed. */
  private started = '';
  /** The idempotency key and the request it was made for: the same request sends the same key. */
  private keyed: { readonly body: string; readonly key: string } | null = null;

  constructor() {
    super();
    effect(() => {
      const now = this.signature();
      untracked(() => this.dirtyChange.emit(this.started !== '' && now !== this.started));
    });
  }

  ngOnInit(): void {
    const numbers = this.numbers();
    const start = numbers.start;
    // A target in force gave its own answers, a sex left out among them; with none, sex is asked fresh.
    this.sex.set(start.sex ?? (numbers.target ? 'none' : null));
    this.askHeight.set(numbers.missing.includes('Height'));
    const kind = start.kindOfWork;
    this.kind.set(kind && this.kinds.some((each) => each.value === kind) ? kind : null);
    const steps = decimal(start.averageDailySteps);
    this.stepsText.set(steps === null ? '' : String(steps));
    const workouts = decimal(start.workoutsPerWeek);
    this.workoutsText.set(workouts === null ? '' : String(workouts));
    this.goal.set(start.goal);
    this.pace.set(paceAfterGoal(start.goal, decimal(start.pacePercent)));
    this.started = this.signature();
  }

  protected pickSex(value: SexAnswer): void {
    this.sex.set(value);
    this.attempt.touch('sex');
    this.forget('sex');
  }

  protected setHeight(text: string): void {
    this.heightText.set(text);
    this.forget('heightCentimeters');
  }

  /** L36: a unit switch empties its box and converts nothing typed. */
  protected switchHeightUnit(unit: HeightUnit, box: HTMLInputElement): void {
    this.heightUnit.set(unit);
    this.heightText.set('');
    box.value = '';
    this.forget('heightCentimeters');
  }

  protected pickKind(value: OccupationActivityType): void {
    this.kind.set(value);
    this.attempt.touch('kind');
    this.forget('kindOfWork');
  }

  protected setSteps(text: string): void {
    this.stepsText.set(text);
    this.forget('averageDailySteps');
  }

  protected setWorkouts(text: string): void {
    this.workoutsText.set(text);
    this.forget('workoutsPerWeek');
  }

  protected pickGoal(value: OwnTargetGoal): void {
    this.goal.set(value);
    this.pace.set(paceAfterGoal(value, this.pace()));
    this.attempt.touch('goal');
    this.forget('goal');
    this.forget('pacePercent');
  }

  protected pickPace(value: string): void {
    this.pace.set(Number(value));
    this.attempt.touch('pace');
    this.forget('pacePercent');
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.problems() > 0) {
      this.refuse();
      return;
    }
    const request = this.request();
    const answer = await this.keepTarget(
      () => this.api.workOut(request),
      FIELDS,
      $localize`Your target couldn’t be worked out. Please try again.`,
    );
    if (answer !== null) {
      this.keyed = null;
      this.worked.emit(answer);
    }
  }

  /** The answers as sent, with the key made for them: a new key only when they change. */
  private request(): WorkOutOwnTargetRequest {
    const sex = this.sex();
    const height = typedNumber(this.heightText());
    const carried = this.askHeight() ? null : this.carriedHeight();
    const body: Omit<WorkOutOwnTargetRequest, 'idempotencyKey'> = {
      ...(this.askHeight() && height !== null
        ? { heightCentimeters: heightCentimeters(height, this.heightUnit()) }
        : carried !== null
          ? { heightCentimeters: carried }
          : {}),
      sex: sex === null || sex === 'none' ? null : sex,
      kindOfWork: this.kind(),
      averageDailySteps: typedNumber(this.stepsText()),
      workoutsPerWeek: typedNumber(this.workoutsText()),
      goal: this.goal(),
      pacePercent: pacesFor(this.goal()).length > 0 ? this.pace() : null,
    };
    const signature = JSON.stringify(body);
    if (this.keyed?.body !== signature) {
      this.keyed = { body: signature, key: crypto.randomUUID() };
    }
    return { idempotencyKey: this.keyed.key, ...body };
  }

  /**
   * The height given with the answers of the target in force, sent again with the next ones. CX39a's read starts the
   * set-up from that target's height and so lists none missing, while its write falls back to the profile's height
   * alone, which a trainee who gave it here never typed (never written to the profile, L117). A height the target took
   * from the profile is not sent: the server reads the profile's as it then stands.
   */
  private carriedHeight(): number | null {
    const target = this.numbers().target;
    const workedOut = target?.kind === 'OwnNumber' ? target.over : target;
    const inputs = workedOut?.working?.inputs;
    if (inputs?.heightSource !== 'Sent') return null;
    return decimal(inputs.heightCentimeters);
  }

  private signature(): string {
    return JSON.stringify([
      this.sex(),
      this.heightText().trim(),
      this.heightUnit(),
      this.kind(),
      this.stepsText().trim(),
      this.workoutsText().trim(),
      this.goal(),
      this.pace(),
    ]);
  }
}
