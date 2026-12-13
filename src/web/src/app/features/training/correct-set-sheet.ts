import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import { formatNumber } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  ClientWorkoutDetailResult,
  CorrectWorkoutSetRequest,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { OwnWorkoutApi } from './own-workout-api';
import { ownRefusal } from './own-workout.models';
import { setFigures, type PastSet } from './past-workout.models';
import { CARDIO_MINUTES_MAX, HOLD_SECONDS_MAX } from './workout-set-drafts';

/**
 * A set's limits, which the server and the database keep too (TRN-024, TRN-055): reps 0 to 200, a weight 0 to 2,000,
 * RPE 5 to 10 in half steps, a hold 1 to 3,600 whole seconds, cardio 1 to 600 whole minutes.
 */
const REPS_MAX = 200;
const LOAD_MAX = 2000;

const UNITS: readonly SegmentOption[] = [
  { value: 'Kilogram', label: 'kg' },
  { value: 'Pound', label: 'lb' },
];

const numberOrNull = (value: number): number | null => (Number.isFinite(value) ? value : null);

/**
 * "Correct this set" (the trainee fix plan's T9c, on T9b's route, D5), modelled on Progress's "Correct this
 * weight": a logged set of a finished workout of one's own gets new numbers, the weight with its unit and the
 * reps, and the old ones stay on the server. The route replaces all five values (the time since CX36a2), so the
 * effort logged is sent back as it stands. A hold's set asks its seconds, its weight and how hard; cardio's its
 * minutes alone (CX36b1). The sheet checks what the set route checks; the server decides.
 */
@Component({
  selector: 'app-correct-set',
  imports: [Control, EntryActions, Field, FormSummary, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      <p class="about">
        <strong dir="auto">{{ exerciseName() }}</strong
        >&ngsp;<span class="muted" i18n>set {{ set().number }}</span>
        <br />
        <span data-was>{{ wasLine() }}</span>
      </p>
      <!-- By the exercise's way (TRN-055, CX36b1): a hold asks its seconds, its weight and how hard; cardio its minutes
           alone; any other set its weight and reps, as T9c built it. -->
      @if (way() === 'Minutes') {
        <app-field
          [label]="minutesLabel"
          [errors]="shows('time', timeIssues()) ? timeIssues() : null"
          density="touch"
        >
          <input
            appControl
            name="minutes"
            type="number"
            inputmode="numeric"
            step="1"
            min="1"
            [max]="minutesMax"
            [value]="minutesShown() ?? ''"
            (input)="typeMinutes($any($event.target).valueAsNumber)"
            (blur)="attempt.touch('time')"
          />
        </app-field>
      } @else {
        @if (way() === 'Seconds') {
          <app-field
            [label]="secondsLabel"
            [errors]="shows('time', timeIssues()) ? timeIssues() : null"
            density="touch"
          >
            <input
              appControl
              name="seconds"
              type="number"
              inputmode="numeric"
              step="1"
              min="1"
              [max]="secondsMax"
              [value]="duration() ?? ''"
              (input)="duration.set(numberOrNull($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('time')"
            />
          </app-field>
        }
        <app-field
          [label]="loadLabel"
          [errors]="shows('load', loadIssues()) ? loadIssues() : null"
          density="touch"
        >
          <div class="value-unit">
            <input
              appControl
              name="load"
              type="number"
              inputmode="decimal"
              step="any"
              min="0"
              [max]="loadMax"
              [value]="load() ?? ''"
              (input)="load.set(numberOrNull($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('load')"
            />
            <app-segmented-control
              [label]="unitLabel"
              [hideLabel]="true"
              [options]="units"
              [selected]="unit()"
              (selectedChange)="unit.set($any($event))"
            />
          </div>
        </app-field>
        @if (way() === 'Seconds') {
          <app-field
            [label]="rpeLabel"
            [help]="rpeHelp"
            [errors]="shows('rpe', rpeIssues()) ? rpeIssues() : null"
            density="touch"
          >
            <input
              appControl
              name="rpe"
              type="number"
              inputmode="decimal"
              step="0.5"
              min="5"
              max="10"
              [value]="rpe() ?? ''"
              (input)="rpe.set(numberOrNull($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('rpe')"
            />
          </app-field>
        } @else {
          <app-field
            [label]="repsLabel"
            [errors]="shows('reps', repsIssues()) ? repsIssues() : null"
            density="touch"
          >
            <input
              appControl
              name="reps"
              type="number"
              inputmode="numeric"
              step="1"
              min="0"
              [max]="repsMax"
              [value]="reps() ?? ''"
              (input)="reps.set(numberOrNull($any($event.target).valueAsNumber))"
              (blur)="attempt.touch('reps')"
            />
          </app-field>
        }
      }
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && unchangedIssue()) {
          <ng-container i18n
            >Those are the numbers already logged. Change one, or cancel.</ng-container
          >
        } @else if (attempt.wasTried() && problems() > 0) {
          <ng-container i18n>Check the fields marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="saveLabel"
        [busyLabel]="savingLabel"
        [cancelLabel]="cancelLabel"
        [busy]="busy()"
        (notNow)="closed.emit(null)"
      />
    </form>
  `,
  styles: SHEET_STYLES,
})
export class CorrectSet {
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly accountUnit = inject(AccountWeightUnit);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild(FormSummary);
  /** A correction started in one workspace is dropped, never answered into another. */
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  readonly workoutId = input.required<string>();
  /** The workout's version as the page last read it; a page read again brings the new one. */
  readonly version = input.required<number>();
  readonly set = input.required<PastSet>();
  readonly exerciseName = input.required<string>();
  /** The workout read again after the correction; null when the sheet was closed without one. */
  readonly closed = output<ClientWorkoutDetailResult | null>();
  /** The workout changed under the sheet: the page reads it again. */
  readonly stale = output<void>();
  /** Whether something was typed that closing would lose. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('correct-set');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  // Only a finished workout of one's own reaches this sheet, and only TB Gym's own space has those (CX03b2).
  protected readonly loadLabel = $localize`Weight`;
  protected readonly repsLabel = $localize`Reps`;
  protected readonly secondsLabel = $localize`Seconds`;
  protected readonly minutesLabel = $localize`Minutes`;
  protected readonly rpeLabel = $localize`How hard (optional)`;
  protected readonly rpeHelp = $localize`RPE, 5 to 10 in half steps`;
  protected readonly unitLabel = $localize`Unit`;
  protected readonly saveLabel = $localize`Save`;
  protected readonly savingLabel = $localize`Saving…`;
  protected readonly cancelLabel = $localize`Cancel`;
  protected readonly units = UNITS;
  protected readonly loadMax = LOAD_MAX;
  protected readonly repsMax = REPS_MAX;
  protected readonly secondsMax = HOLD_SECONDS_MAX;
  protected readonly minutesMax = CARDIO_MINUTES_MAX;
  protected readonly numberOrNull = numberOrNull;

  /**
   * The boxes start from the set. Read again after a refusal (the page passes the set as it now stands), a box
   * that was changed keeps what was typed and one left alone follows the set; another set starts afresh.
   */
  protected readonly load = linkedSignal<PastSet, number | null>({
    source: this.set,
    computation: (set, previous) => kept(set, previous, (item) => item.load),
  });
  protected readonly reps = linkedSignal<PastSet, number | null>({
    source: this.set,
    computation: (set, previous) => kept(set, previous, (item) => item.reps),
  });
  /** A hold's or cardio's time, in seconds; the minutes box shows and takes minutes. */
  protected readonly duration = linkedSignal<PastSet, number | null>({
    source: this.set,
    computation: (set, previous) => kept(set, previous, (item) => item.durationSeconds),
  });
  /** A hold's effort, asked on its sheet (CX36b1); any other set sends its effort back as it stands. */
  protected readonly rpe = linkedSignal<PastSet, number | null>({
    source: this.set,
    computation: (set, previous) => kept(set, previous, (item) => item.rpe),
  });
  /** How the set's exercise is logged: what the sheet asks for (TRN-055). */
  protected readonly way = computed(() => this.set().loggedAs);
  protected readonly minutesShown = computed(() => {
    const seconds = this.duration();
    return seconds === null ? null : seconds / 60;
  });
  /** The set's own unit; a set logged with reps alone starts in the account's (TRN-016). */
  protected readonly unit = linkedSignal<PastSet, TrainingLoadUnit>({
    source: this.set,
    computation: (set, previous) =>
      kept(set, previous, (item) => item.unit ?? this.accountUnit.chosen() ?? 'Kilogram'),
  });

  /** "Was 800 kg × 5.": what the set says now, before the correction. */
  protected readonly wasLine = computed(() => {
    const set = this.set();
    return $localize`Was ${setFigures(set.reps, set.load, set.unit, this.locale, set.durationSeconds)}:figures:.`;
  });
  protected readonly loadIssues = computed(() => {
    const load = this.load();
    if (load === null || this.way() === 'Minutes') return [];
    return load < 0 || load > LOAD_MAX
      ? [$localize`Type a weight from 0 to ${LOAD_MAX}:most:.`]
      : [];
  });
  protected readonly repsIssues = computed(() => {
    if (this.way() !== 'Reps') return [];
    const reps = this.reps();
    if (reps === null) {
      // T5a's rule: a logged set holds reps or a weight (0 counts as typed).
      return this.load() === null ? [$localize`Type your reps or a weight.`] : [];
    }
    return !Number.isInteger(reps) || reps < 0 || reps > REPS_MAX
      ? [$localize`Type whole reps from 0 to ${REPS_MAX}:most:.`]
      : [];
  });
  /**
   * A hold's seconds or cardio's minutes (TRN-055): the way's value is asked before the save ("Type the seconds
   * first."), and each is said within the server's limits.
   */
  protected readonly timeIssues = computed(() => {
    const way = this.way();
    if (way === 'Reps') return [];
    const seconds = this.duration();
    if (way === 'Seconds') {
      if (seconds === null) return [$localize`Type the seconds first.`];
      return !Number.isInteger(seconds) || seconds < 1 || seconds > HOLD_SECONDS_MAX
        ? [
            $localize`Type whole seconds from 1 to ${formatNumber(HOLD_SECONDS_MAX, this.locale)}:most:.`,
          ]
        : [];
    }
    if (seconds === null) return [$localize`Type the minutes first.`];
    const minutes = seconds / 60;
    return !Number.isInteger(minutes) || minutes < 1 || minutes > CARDIO_MINUTES_MAX
      ? [
          $localize`Type whole minutes from 1 to ${formatNumber(CARDIO_MINUTES_MAX, this.locale)}:most:.`,
        ]
      : [];
  });
  /** A hold's effort, RPE 5 to 10 in half steps (STR-004), as the player's box says. */
  protected readonly rpeIssues = computed(() => {
    const rpe = this.rpe();
    if (this.way() !== 'Seconds' || rpe === null) return [];
    return rpe < 5 || rpe > 10 || !Number.isInteger(rpe * 2)
      ? [$localize`How hard is a number from 5 to 10 in half steps, like 8 or 8.5.`]
      : [];
  });
  /** The numbers already logged: nothing to save, as Progress's sheet says. */
  private readonly unchanged = computed(() => {
    const set = this.set();
    const way = this.way();
    if (way === 'Minutes') return this.duration() === set.durationSeconds;
    const load = this.load();
    const loadSame = load === set.load && (load === null || this.unit() === set.unit);
    return way === 'Seconds'
      ? loadSame && this.duration() === set.durationSeconds && this.rpe() === set.rpe
      : loadSame && this.reps() === set.reps;
  });
  private readonly issueCount = computed(
    () =>
      this.loadIssues().length +
      this.repsIssues().length +
      this.timeIssues().length +
      this.rpeIssues().length,
  );
  /** Nothing wrong in the boxes, and nothing changed either: the summary says so. */
  protected readonly unchangedIssue = computed(() => this.issueCount() === 0 && this.unchanged());
  protected readonly problems = computed(() => this.issueCount() + (this.unchangedIssue() ? 1 : 0));

  constructor() {
    effect(() => this.dirtyChange.emit(!this.unchanged()));
  }

  protected shows(field: string, messages: readonly string[]): boolean {
    return this.attempt.shows(field, messages);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.problems() > 0) {
      this.refuse();
      return;
    }
    const set = this.set();
    if (!set.id) return;
    const setId = set.id;
    const request = this.request(set);
    await this.scope.run('correct', async (owner) => {
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const result = await owner.wait(
          firstValueFrom(this.ownApi.correctSet(this.workoutId(), setId, request)),
        );
        this.closed.emit(result);
      } catch (error) {
        if (!owner.current) return;
        this.error.set(correctionRefusalWords(error));
        // A refusal means the workout moved on, or Training closed: the page reads it again. A typing mistake
        // (400), a lost signal or a server failure leave the page as it is, and Save tries again.
        if (ownRefusal(error) !== null) this.stale.emit();
        this.summary()?.focus();
      } finally {
        if (owner.current) this.busy.set(false);
      }
    });
  }

  /**
   * What the correction sends (T9b, CX36a2): all five values are replaced, by the exercise's way. A set of reps sends
   * its weight and reps, its effort back as it stands, and no time; a hold its seconds, weight and effort, never reps;
   * cardio its minutes, as seconds, alone.
   */
  private request(set: PastSet): CorrectWorkoutSetRequest {
    const way = this.way();
    const version = this.version();
    if (way === 'Minutes') {
      const durationSeconds = this.duration();
      return {
        repetitions: null,
        load: null,
        loadUnit: null,
        rpe: null,
        rir: null,
        version,
        durationSeconds,
      };
    }
    const load = this.load();
    const loadUnit = load === null ? null : this.unit();
    if (way === 'Seconds') {
      const durationSeconds = this.duration();
      return {
        repetitions: null,
        load,
        loadUnit,
        rpe: this.rpe(),
        rir: null,
        version,
        durationSeconds,
      };
    }
    // The effort logged stays as it is.
    return { repetitions: this.reps(), load, loadUnit, rpe: set.rpe, rir: null, version };
  }

  /** The minutes box, as seconds; an empty box or one holding no number is none. */
  protected typeMinutes(minutes: number): void {
    this.duration.set(Number.isFinite(minutes) ? minutes * 60 : null);
  }

  /** Every message shows, and the first box that is wrong takes focus; the summary does when none is. */
  private refuse(): void {
    this.error.set(null);
    this.attempt.attempt();
    afterNextRender(
      () => {
        const wrong = this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (wrong) wrong.focus();
        else this.summary()?.focus();
      },
      { injector: this.injector },
    );
  }
}

/** A box's value from the set: what was typed survives a read again of the same set, as long as it was changed. */
function kept<T>(
  set: PastSet,
  previous: { source: PastSet; value: T } | undefined,
  from: (set: PastSet) => T,
): T {
  if (previous && previous.source.id === set.id && previous.value !== from(previous.source)) {
    return previous.value;
  }
  return from(set);
}

/** A refused correction in words the trainee can act on; the server's own words for a typing mistake. */
export function correctionRefusalWords(error: unknown): string {
  switch (ownRefusal(error)) {
    case 'changed':
      return $localize`This workout changed on another phone or tab. It’s up to date now, so try again.`;
    case 'gone':
      return $localize`This workout isn’t in your history anymore, so its sets can’t be corrected.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so this set can’t be corrected.`;
    default:
      return apiErrorMessage(error, $localize`The correction couldn’t be saved. Try again.`);
  }
}
