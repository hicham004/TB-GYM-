import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { OwnWorkoutApi } from './own-workout-api';
import { OWN_WORKOUT_NAME, ownRefusal, type OwnPlayedWorkout } from './own-workout.models';
import { RoutineLimit } from './routine-limit';
import { RoutineNameSheet } from './routine-name-sheet';
import {
  differsFromRoutine,
  routineChangeRefusalWords,
  type RoutineCard,
  type RoutineList,
} from './workout-routines.models';

/**
 * The finish screen's routine (the trainee fix plan's T10b, D9), under a workout of one's own just finished:
 * "Save as a routine" with what may be kept under it (CX21b2), or the limit and on Free what Pro costs in its place;
 * for a workout started from a routine that came out different, "Update {name} to match" in one tap with no
 * question, as Hevy and Strong ask at the finish. Its own component, so the player's flat button look never reaches
 * its outlined buttons; it hosts the save sheet, dark over the player, which asks before a typed name is lost.
 */
@Component({
  selector: 'app-finish-routine',
  imports: [Button, RoutineLimit, RoutineNameSheet, UiConfirm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (source(); as routine) {
      @if (updated()) {
        <p #said class="said" role="status" tabindex="-1" data-routine-updated i18n>
          <bdi dir="auto">{{ routine.name }}</bdi> now matches this workout.
        </p>
      } @else if (differs()) {
        <button
          appButton
          type="button"
          variant="outlined"
          size="touch"
          class="routine-action"
          data-update-routine
          [loading]="busy()"
          (click)="update(routine)"
        >
          <span i18n
            >Update <bdi dir="auto">{{ routine.name }}</bdi> to match</span
          >
        </button>
      }
    } @else if (workout().exercises.length > 0) {
      @if (saved()) {
        <p #said class="said" role="status" tabindex="-1" data-routine-saved i18n>
          Saved as a routine. Start it from Today or Training.
        </p>
      } @else {
        @if (routines().canSave) {
          <button
            appButton
            type="button"
            variant="outlined"
            size="touch"
            class="routine-action"
            data-save-routine
            (click)="openSave()"
            i18n
          >
            Save as a routine
          </button>
        }
        <!-- The count under the button, or the limit (on Free with what Pro costs) where it stood (CX21b2). -->
        <app-routine-limit [list]="routines()" />
      }
    }
    @if (problem(); as text) {
      <p class="problem" role="alert">{{ text }}</p>
    }

    <ng-template #saveSheet let-sheet>
      <app-routine-name
        [fromWorkoutId]="workout().workoutExecutionId"
        [suggestedName]="suggestedName()"
        (dirtyChange)="dirty = $event"
        (stale)="stale.emit()"
        (closed)="savedFromSheet($event, sheet)"
      />
    </ng-template>

    <!-- Closing the sheet with a name typed asks first (R5.3d), dark as everything over the player. -->
    <ng-template #confirmTemplate let-dialog>
      @if (asking(); as leave) {
        <app-confirm
          size="touch"
          [message]="leave.message"
          [confirmLabel]="leave.confirm"
          [cancelLabel]="leave.cancel"
          (answer)="dialog.close($event)"
        />
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
      margin-block-start: 1.5rem;
      max-inline-size: 24rem;
    }

    :host:empty {
      display: none;
    }

    .routine-action {
      inline-size: 100%;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .said {
      color: var(--tb-muted);
      font-size: 0.9375rem;
    }

    .said:focus-visible {
      border-radius: 4px;
      outline: var(--focus-ring-width, 2px) solid var(--tb-focus);
      outline-offset: 2px;
    }

    .problem {
      background: var(--tb-danger-soft);
      border-radius: 8px;
      color: var(--tb-ink);
      font-size: 0.9375rem;
      padding: 0.5rem 0.75rem;
    }
  `,
})
export class FinishRoutine extends GuardedSheets {
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly injector = inject(Injector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly saveSheet = viewChild.required<TemplateRef<unknown>>('saveSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private readonly said = viewChild<ElementRef<HTMLElement>>('said');
  /** Over the player, which is always dark, the sheet and its question are dark too. */
  protected override readonly modalMode = 'dark' as const;

  /** The workout as it was finished, its name the one it took. */
  readonly workout = input.required<OwnPlayedWorkout>();
  readonly routines = input.required<RoutineList>();
  /** A routine changed or went elsewhere: the player reads the routines again. */
  readonly stale = output<void>();

  protected readonly busy = signal(false);
  protected readonly updated = signal(false);
  protected readonly saved = signal(false);
  protected readonly problem = signal<string | null>(null);

  /** The routine the workout was started from, while it is still saved. */
  protected readonly source = computed(() => {
    const id = this.workout().sourceRoutineId;
    return id ? (this.routines().routines.find((item) => item.id === id) ?? null) : null;
  });
  protected readonly differs = computed(() => {
    const routine = this.source();
    return routine !== null && differsFromRoutine(this.workout(), routine);
  });
  protected readonly suggestedName = computed(() => {
    const name = this.workout().name;
    return name === OWN_WORKOUT_NAME ? '' : name;
  });

  constructor() {
    super();
    this.scope.onReset(() => this.closeSheets());
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  protected openSave(): void {
    this.problem.set(null);
    this.show(this.saveSheet(), $localize`Save as a routine`);
  }

  /** Saved, the sheet closes and the screen says so where the button was; closed without one, it asks first. */
  protected async savedFromSheet(routine: RoutineCard | null, sheet: Closable): Promise<void> {
    if (!routine) {
      await this.closeAsking(sheet);
      return;
    }
    this.dirty = false;
    sheet.close(true);
    this.saved.set(true);
    this.focusSaid();
  }

  /** "Update {name} to match": the routine takes this workout's exercises and sets, and keeps its name. */
  protected async update(routine: RoutineCard): Promise<void> {
    const workoutId = this.workout().workoutExecutionId;
    if (this.busy() || !workoutId) return;
    return this.scope.run('update-routine', async (owner) => {
      this.busy.set(true);
      this.problem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(
          firstValueFrom(
            this.ownApi.changeRoutine(routine.id, {
              version: routine.version,
              fromWorkoutId: workoutId,
            }),
          ),
        );
        this.updated.set(true);
        this.focusSaid();
      } catch (error) {
        if (!owner.current) return;
        this.problem.set(
          routineChangeRefusalWords(
            error,
            'change',
            $localize`The routine couldn’t be updated. Try again.`,
          ),
        );
        if (ownRefusal(error) !== null) this.stale.emit();
      } finally {
        if (owner.current) this.busy.set(false);
      }
    });
  }

  /** The button that had focus is gone: the line that took its place takes it, and is read out. */
  private focusSaid(): void {
    afterNextRender(() => this.said()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}
