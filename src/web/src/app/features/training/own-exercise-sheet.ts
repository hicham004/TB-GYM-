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
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ExerciseClassification } from '../../core/api/generated';
import { FormAttempt } from '../../core/forms/form-attempt';
import { exerciseClassificationLabel } from '../../core/i18n/display-labels';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import { selectOptions, UiSelect } from '../../ui/select';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { OwnExerciseApi } from './own-exercise-api';
import {
  mapOwnExercise,
  OWN_EXERCISE_FIRST_TYPE,
  OWN_EXERCISE_TYPES,
  ownExerciseRefusal,
  ownExerciseRefusalWords,
  ownExercisesUsedLine,
  ownNameIssues,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';
import { ownRefusal } from './own-workout.models';

/**
 * An exercise of one's own (the trainee fix plan's T11b, on T11a's routes, D4, LIB-008): "Add your own exercise"
 * gives TB Gym's library one more, private to the trainee, with a name and a type; Edit renames one and gives it
 * another type until a set is logged on it. The sheet checks what the server checks, and the server decides.
 */
@Component({
  selector: 'app-own-exercise',
  imports: [Control, EntryActions, Field, FormSummary, UiSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @if (!editing()) {
        <p class="muted" i18n>Only you can pick it. It isn’t added to TB Gym’s exercises.</p>
      }
      <app-field
        [label]="nameLabel"
        [errors]="shows('name', nameIssues()) ? nameIssues() : null"
        density="touch"
      >
        <input
          appControl
          name="name"
          type="text"
          dir="auto"
          autocomplete="off"
          autocapitalize="sentences"
          enterkeyhint="done"
          [value]="name()"
          (input)="name.set($any($event.target).value)"
          (blur)="attempt.touch('name')"
        />
      </app-field>
      @if (typeLocked(); as exercise) {
        <div class="about" data-type-locked>
          <p class="muted" i18n>Type</p>
          <p>
            <strong>{{ exercise.typeLabel }}</strong>
          </p>
          <p class="muted" i18n>Sets are logged on it, so its type stays as it is.</p>
        </div>
      } @else {
        <app-select
          [label]="typeLabel"
          [options]="typeOptions"
          [value]="type()"
          density="touch"
          size="touch"
          (valueChange)="type.set($any($event))"
        />
      }
      @if (!editing()) {
        <p class="muted" data-own-used>{{ usedLine() }}</p>
      }
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && unchanged()) {
          <ng-container i18n>That is how it is already. Change it, or cancel.</ng-container>
        } @else if (attempt.wasTried() && nameIssues().length > 0) {
          <ng-container i18n>Check the field marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="editing() ? saveChangesLabel : addLabel"
        [busyLabel]="editing() ? savingLabel : addingLabel"
        [cancelLabel]="cancelLabel"
        [busy]="busy()"
        (notNow)="closed.emit(null)"
      />
    </form>
  `,
  styles: SHEET_STYLES,
})
export class OwnExerciseSheet {
  private readonly ownExercises = inject(OwnExerciseApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild(FormSummary);
  /** A save started in one workspace is dropped, never answered into another. */
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The trainee's exercises of their own as last read: how many are kept, and the names already taken. */
  readonly list = input.required<OwnExerciseList>();
  /** The exercise to edit; null when adding one. */
  readonly exercise = input<OwnExerciseCard | null>(null);
  /** The name the box starts with when adding: what was searched for, when nothing matched it. */
  readonly suggestedName = input('');
  /** The exercise added or changed; null when the sheet was closed without one. */
  readonly closed = output<OwnExerciseCard | null>();
  /** The exercise or the list changed elsewhere, or the house switched them off: the host reads them again. */
  readonly stale = output<void>();
  /** Whether something was typed or chosen that closing would lose. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('own-exercise');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly nameLabel = $localize`Name`;
  protected readonly typeLabel = $localize`Type`;
  protected readonly addLabel = $localize`Add exercise`;
  protected readonly addingLabel = $localize`Adding…`;
  protected readonly saveChangesLabel = $localize`Save changes`;
  protected readonly savingLabel = $localize`Saving…`;
  protected readonly cancelLabel = $localize`Cancel`;
  protected readonly typeOptions = selectOptions(OWN_EXERCISE_TYPES, exerciseClassificationLabel);

  protected readonly editing = computed(() => this.exercise() !== null);
  /** The exercise being edited when a set is logged on it: its type is said, not offered. */
  protected readonly typeLocked = computed(() => {
    const exercise = this.exercise();
    return exercise?.isLogged ? exercise : null;
  });
  private readonly startingName = computed(() => this.exercise()?.name ?? this.suggestedName());
  private readonly startingType = computed(() => this.exercise()?.type ?? OWN_EXERCISE_FIRST_TYPE);
  /**
   * The boxes start from the exercise. The same exercise read again (its version moved on another phone) keeps
   * what the trainee changed and takes the fresh value of what they did not, so a try after the conflict never
   * sends back what the other phone changed; another exercise, or another search's name, starts afresh.
   */
  protected readonly name = linkedSignal<{ id: string | null; start: string }, string>({
    source: () => ({ id: this.exercise()?.id ?? null, start: this.startingName() }),
    computation: (source, previous) =>
      previous &&
      previous.source.id === source.id &&
      (source.id !== null
        ? previous.value !== previous.source.start
        : previous.source.start === source.start)
        ? previous.value
        : source.start,
  });
  protected readonly type = linkedSignal<
    { id: string | null; start: ExerciseClassification },
    ExerciseClassification
  >({
    source: () => ({ id: this.exercise()?.id ?? null, start: this.startingType() }),
    computation: (source, previous) =>
      previous && previous.source.id === source.id && previous.value !== previous.source.start
        ? previous.value
        : source.start,
  });
  private readonly trimmed = computed(() => this.name().trim());
  /** The type a change sends: only one that differs, and never once a set is logged. */
  private readonly changedType = computed(() => {
    const exercise = this.exercise();
    if (!exercise || exercise.isLogged) return null;
    return this.type() !== exercise.type ? this.type() : null;
  });
  protected readonly unchanged = computed(() => {
    const exercise = this.exercise();
    return exercise !== null && this.trimmed() === exercise.name && this.changedType() === null;
  });
  protected readonly nameIssues = computed(() =>
    ownNameIssues(this.name(), this.list().exercises, this.exercise()?.id ?? null),
  );
  protected readonly usedLine = computed(() => ownExercisesUsedLine(this.list()));

  constructor() {
    effect(() =>
      this.dirtyChange.emit(
        this.name() !== this.startingName() || this.type() !== this.startingType(),
      ),
    );
  }

  protected shows(field: string, messages: readonly string[]): boolean {
    return this.attempt.shows(field, messages);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.nameIssues().length > 0 || this.unchanged()) {
      this.refuse();
      return;
    }
    const name = this.trimmed();
    const exercise = this.exercise();
    const type = this.type();
    const changedType = this.changedType();
    await this.scope.run('own-exercise', async (owner) => {
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const saved = await owner.wait(
          firstValueFrom(
            exercise
              ? this.ownExercises.change(exercise.id, {
                  name,
                  version: exercise.version,
                  ...(changedType ? { type: changedType } : {}),
                })
              : this.ownExercises.add(name, type),
          ),
        );
        this.closed.emit(mapOwnExercise(saved));
      } catch (error) {
        if (!owner.current) return;
        this.error.set(
          ownExerciseRefusalWords(
            error,
            exercise ? 'change' : 'add',
            exercise
              ? $localize`The exercise couldn’t be saved. Try again.`
              : $localize`The exercise couldn’t be added. Try again.`,
          ),
        );
        // A name taken is the trainee's to change here; any other refusal means the list moved on.
        const refusal = ownExerciseRefusal(error);
        if (refusal !== 'name-taken' && (refusal || ownRefusal(error))) this.stale.emit();
        this.summary()?.focus();
      } finally {
        if (owner.current) this.busy.set(false);
      }
    });
  }

  /** The message shows, and the box takes focus; the summary does when the box is right. */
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
