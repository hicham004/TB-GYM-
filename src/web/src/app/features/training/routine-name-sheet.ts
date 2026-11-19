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
import { ownRefusal } from './own-workout.models';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Control, Field } from '../../ui/field';
import { FormSummary } from '../../ui/form-summary';
import { modalFormId } from '../../ui/modal-footer';
import { EntryActions, SHEET_STYLES } from '../../ui/sheet-parts';
import { OwnWorkoutApi } from './own-workout-api';
import {
  mapRoutine,
  ROUTINE_NAME_MAX,
  routineChangeRefusalWords,
  routineRefusal,
  type RoutineCard,
} from './workout-routines.models';

/**
 * A routine's name (the trainee fix plan's T10b, on T10a's routes, D9): "Save as a routine" saves a finished
 * workout of one's own under it, and Rename gives a routine another. One name per trainee whatever its case
 * (TRN-036); the sheet checks what the server checks, and the server decides.
 */
@Component({
  selector: 'app-routine-name',
  imports: [Control, EntryActions, Field, FormSummary],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form [id]="formId" class="body" (submit)="$event.preventDefault(); submit()" novalidate>
      @if (renaming()) {
        <p class="about">
          <strong dir="auto">{{ routine()?.name }}</strong>
        </p>
      } @else {
        <p class="muted" i18n>
          Start it again from Today or Training, with the same exercises and sets, empty to fill in.
        </p>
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
          enterkeyhint="done"
          [attr.maxlength]="max"
          [value]="name()"
          (input)="name.set($any($event.target).value)"
          (blur)="attempt.touch('name')"
        />
      </app-field>
      <app-form-summary>
        @if (error(); as message) {
          {{ message }}
        } @else if (attempt.wasTried() && unchanged()) {
          <ng-container i18n>That is its name already. Change it, or cancel.</ng-container>
        } @else if (attempt.wasTried() && nameIssues().length > 0) {
          <ng-container i18n>Check the field marked above.</ng-container>
        }
      </app-form-summary>
      <app-entry-actions
        [form]="formId"
        [saveLabel]="renaming() ? renameLabel : saveLabel"
        [busyLabel]="savingLabel"
        [cancelLabel]="cancelLabel"
        [busy]="busy()"
        (notNow)="closed.emit(null)"
      />
    </form>
  `,
  styles: SHEET_STYLES,
})
export class RoutineNameSheet {
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild(FormSummary);
  /** A save started in one workspace is dropped, never answered into another. */
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The finished workout of one's own to save; null when renaming. */
  readonly fromWorkoutId = input<string | null>(null);
  /** The routine to rename; null when saving a workout. */
  readonly routine = input<RoutineCard | null>(null);
  /** The name the box starts with when saving: the workout's own, unless it is only "Workout". */
  readonly suggestedName = input('');
  /** The routine saved or renamed; null when the sheet was closed without one. */
  readonly closed = output<RoutineCard | null>();
  /** The routine or the workout changed or went elsewhere: the page reads its routines again. */
  readonly stale = output<void>();
  /** Whether something was typed that closing would lose. */
  readonly dirtyChange = output<boolean>();

  protected readonly attempt = new FormAttempt();
  protected readonly formId = modalFormId('routine-name');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly max = ROUTINE_NAME_MAX;
  protected readonly nameLabel = $localize`Name`;
  protected readonly saveLabel = $localize`Save routine`;
  protected readonly renameLabel = $localize`Rename`;
  protected readonly savingLabel = $localize`Saving…`;
  protected readonly cancelLabel = $localize`Cancel`;

  protected readonly renaming = computed(() => this.routine() !== null);
  private readonly startingName = computed(() => this.routine()?.name ?? this.suggestedName());
  /**
   * The box starts from the name; the same routine read again (its version moved on another phone) keeps what
   * was typed, and another routine, or another workout's name, starts afresh.
   */
  protected readonly name = linkedSignal<{ id: string | null; start: string }, string>({
    source: () => ({ id: this.routine()?.id ?? null, start: this.startingName() }),
    computation: (source, previous) =>
      previous &&
      previous.source.id === source.id &&
      (source.id !== null || previous.source.start === source.start)
        ? previous.value
        : source.start,
  });
  /** The name as the server compares it: its outer spaces dropped (TRN-036). */
  private readonly trimmed = computed(() => this.name().trim());
  protected readonly unchanged = computed(
    () => this.renaming() && this.trimmed() === this.routine()?.name,
  );
  protected readonly nameIssues = computed(() => {
    const name = this.trimmed();
    if (name === '') return [$localize`Give the routine a name.`];
    return name.length > ROUTINE_NAME_MAX
      ? [$localize`A routine’s name is at most ${ROUTINE_NAME_MAX}:most: characters.`]
      : [];
  });

  constructor() {
    effect(() => this.dirtyChange.emit(this.name() !== this.startingName()));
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
    const routine = this.routine();
    const fromWorkoutId = this.fromWorkoutId();
    if (!routine && !fromWorkoutId) return;
    await this.scope.run('routine-name', async (owner) => {
      this.busy.set(true);
      this.error.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const saved = await owner.wait(
          firstValueFrom(
            routine
              ? this.ownApi.changeRoutine(routine.id, { version: routine.version, name })
              : this.ownApi.saveRoutine(name, fromWorkoutId!),
          ),
        );
        this.closed.emit(mapRoutine(saved));
      } catch (error) {
        if (!owner.current) return;
        this.error.set(
          routineChangeRefusalWords(
            error,
            routine ? 'change' : 'save',
            routine
              ? $localize`The routine couldn’t be renamed. Try again.`
              : $localize`The routine couldn’t be saved. Try again.`,
          ),
        );
        // A name taken is the trainee's to change here; any other refusal means the routines moved on.
        if (
          routineRefusal(error) !== 'name-taken' &&
          (routineRefusal(error) || ownRefusal(error))
        ) {
          this.stale.emit();
        }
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
