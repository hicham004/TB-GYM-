import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { WorkoutRoutineView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { ModalFooter } from '../../ui/modal-footer';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnWorkoutApi } from './own-workout-api';
import {
  ownExerciseRefusalWords,
  ownExerciseRemoveTitle,
  ownExerciseRemoveWords,
  ownExercisesUsedLine,
  routineNames,
  withoutOwnExercise,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';
import { ownRefusal } from './own-workout.models';
import { isPlayerTimeout, playerTimeoutWords, withinLimit } from './player-limit';

/**
 * "Your exercises" over the picker (the trainee fix plan's CX21b3, the coachless plan's CX21, D4, LIB-008): at the
 * limit of exercises of one's own, the trainee removes one here without leaving the workout, and "Add your own
 * exercise" is offered again. It removes and does nothing else (L275): renaming and a type stay on the library
 * page. "Remove" asks in the row's place with the library page's words (L276), and the sheet stays open with
 * "Done" (L277). The server decides, through the library page's route: it archives an exercise a workout or a
 * routine names, the running workout included, and deletes one nothing names (L11).
 */
@Component({
  selector: 'app-own-exercises',
  imports: [Button, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <p class="used" data-own-used>{{ used() }}</p>
      <p class="said" role="status" data-own-said>
        @for (line of saidLines(); track line.version) {
          <span>{{ line.text }}</span>
        }
      </p>
    </div>
    @if (problemElsewhere(); as message) {
      <p class="problem" role="alert" data-own-problem>{{ message }}</p>
    }
    @if (shown().exercises.length > 0) {
      <ul class="rows" role="list">
        @for (exercise of shown().exercises; track exercise.id) {
          <li class="row" [attr.data-own-row]="exercise.id">
            @if (asking()?.id === exercise.id) {
              <div
                class="question"
                role="group"
                [attr.aria-labelledby]="'own-remove-' + exercise.id"
                data-own-question
              >
                <h3 class="title" [id]="'own-remove-' + exercise.id">
                  {{ removeTitle(exercise) }}
                </h3>
                <p>{{ words.keeps() }}</p>
                @if (named()) {
                  <p data-own-routines>{{ words.routines() }}</p>
                }
                <div class="answers">
                  <button
                    appButton
                    type="button"
                    variant="text"
                    size="touch"
                    data-own-keep
                    [attr.aria-disabled]="busy() ? 'true' : null"
                    (click)="keep(exercise)"
                  >
                    {{ words.cancel() }}
                  </button>
                  <button
                    appButton
                    type="button"
                    variant="outlined"
                    size="touch"
                    class="danger"
                    data-own-remove-confirm
                    [loading]="busy()"
                    (click)="remove(exercise)"
                  >
                    {{ words.confirm() }}
                  </button>
                </div>
              </div>
            } @else {
              <span class="text">
                <span class="name" dir="auto">{{ exercise.name }}</span>
                <span class="detail">{{ exercise.typeLabel }}</span>
              </span>
              <button
                appButton
                type="button"
                variant="outlined"
                size="touch"
                data-own-remove
                [attr.aria-label]="removeLabel(exercise)"
                [attr.aria-disabled]="busy() ? 'true' : null"
                (click)="ask(exercise)"
                i18n
              >
                Remove
              </button>
            }
            @if (problem()?.id === exercise.id) {
              <p class="problem" role="alert" data-own-problem>{{ problem()?.message }}</p>
            }
          </li>
        }
      </ul>
    }
    <ng-template appModalFooter>
      <button
        appButton
        type="button"
        size="touch"
        data-own-done
        [attr.aria-disabled]="busy() ? 'true' : null"
        (click)="finish()"
        i18n
      >
        Done
      </button>
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .used {
      color: var(--tb-muted);
      font-size: 0.9375rem;
      font-variant-numeric: tabular-nums;
    }

    .said {
      color: var(--tb-ink);
      font-size: 0.9375rem;
      font-weight: 600;
    }

    .rows {
      display: flex;
      flex-direction: column;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .row {
      align-items: center;
      border-block-end: 1px solid var(--tb-line);
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 0.75rem;
      padding-block: 0.625rem;
    }

    .row:last-child {
      border-block-end: 0;
    }

    .text {
      display: flex;
      flex: 1 1 10rem;
      flex-direction: column;
      gap: 0.125rem;
      min-inline-size: 0;
    }

    .name {
      color: var(--tb-ink);
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .detail {
      color: var(--tb-muted);
      font-size: 0.875rem;
    }

    .row > button {
      flex: none;
    }

    .question {
      background: var(--tb-surface-2);
      border-radius: var(--tb-radius-control);
      display: flex;
      flex: 1 1 100%;
      flex-direction: column;
      gap: 0.5rem;
      min-inline-size: 0;
      padding: 0.75rem 0.875rem;
    }

    .title {
      color: var(--tb-ink);
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.35;
      margin: 0;
      overflow-wrap: anywhere;
    }

    .question p {
      color: var(--tb-ink);
    }

    .answers {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: flex-end;
      margin-block-start: 0.25rem;
    }

    /* The library page's danger answer (UiConfirm's tone): outlined in the danger colour, never filled. */
    .danger {
      border-color: var(--tb-danger);
      color: var(--tb-danger);

      &:active:not(:disabled, [aria-disabled='true']) {
        background-color: var(--tb-danger-soft);
        box-shadow: inset 0 0 0 1px var(--tb-danger);
      }

      @media (hover: hover) {
        &:hover:not(:disabled, [aria-disabled='true']) {
          background-color: var(--tb-danger-soft);
        }
      }
    }

    .problem {
      background: var(--tb-danger-soft);
      border-radius: var(--tb-radius-control);
      color: var(--tb-ink);
      flex: 1 1 100%;
      font-size: 0.875rem;
      padding: 0.5rem 0.75rem;
    }

    @media (forced-colors: active) {
      .question,
      .problem {
        border: 1px solid CanvasText;
      }
    }
  `,
})
export class OwnExercisesSheet {
  private readonly ownExercises = inject(OwnExerciseApi);
  private readonly ownWorkouts = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** A removal or a read started in one workspace is dropped, never answered into another. */
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  /** The trainee's exercises of their own as the picker last read them. */
  readonly list = input.required<OwnExerciseList>();
  /** One was removed, by its id: the picker drops it, and "Add your own exercise" comes back. */
  readonly removed = output<string>();
  /** The list moved on elsewhere (changed, gone, Training closed): the host reads it again, and the sheet shows it. */
  readonly stale = output<void>();
  /** Whether a removal is on its way: while it is, the sheet is not closed under it. */
  readonly busyChange = output<boolean>();
  /** "Done": the host closes the sheet. It holds nothing typed, so closing never asks. */
  readonly closed = output<void>();

  protected readonly words = ownExerciseRemoveWords;
  /** The list as shown: the picker's, less one just removed until the picker's own follows. */
  protected readonly shown = linkedSignal(() => this.list());
  protected readonly used = computed(() => ownExercisesUsedLine(this.shown()));
  /** The exercise whose removal is asked in its row's place; one question at a time. */
  protected readonly asking = signal<OwnExerciseCard | null>(null);
  protected readonly busy = signal(false);
  /** Why the last removal did nothing, said under its row. */
  protected readonly problem = signal<{ id: string; message: string } | null>(null);
  /** A refusal whose row the list read again no longer holds (removed on another phone): said over the list. */
  protected readonly problemElsewhere = computed(() => {
    const problem = this.problem();
    return problem && !this.shown().exercises.some((exercise) => exercise.id === problem.id)
      ? problem.message
      : null;
  });
  /** The trainee's routines, read once as the sheet opens; null when switched off (404) or unread. */
  private readonly routines = signal<readonly WorkoutRoutineView[] | null>(null);
  /** A routine names the one asked about: the question says it starts without it (TRN-036). */
  protected readonly named = computed(() => {
    const asked = this.asking();
    const routines = this.routines();
    return asked !== null && routines !== null && routineNames(routines, asked.id);
  });
  /** "Exercise removed.", counted so the same words said again are heard again. */
  protected readonly saidLines = signal<readonly { text: string; version: number }[]>([]);
  private saidVersion = 0;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    void this.loadRoutines();
  }

  protected removeTitle(exercise: OwnExerciseCard): string {
    return ownExerciseRemoveTitle(exercise.name);
  }

  /** "Remove Sled push": which one the row's button removes. */
  protected removeLabel(exercise: OwnExerciseCard): string {
    return $localize`Remove ${exercise.name}:name:`;
  }

  /** "Remove": the question in the row's place, its safe answer focused, so a keyboard reads it first. */
  protected ask(exercise: OwnExerciseCard): void {
    if (this.busy()) return;
    this.problem.set(null);
    this.asking.set(exercise);
    this.focus(`[data-own-row="${exercise.id}"] [data-own-keep]`);
  }

  /** "Keep it": the row comes back, and its "Remove" takes focus. */
  protected keep(exercise: OwnExerciseCard): void {
    if (this.busy()) return;
    this.asking.set(null);
    this.focus(`[data-own-row="${exercise.id}"] [data-own-remove]`);
  }

  protected finish(): void {
    if (this.busy()) return;
    this.closed.emit();
  }

  /**
   * "Remove exercise": sent once, after a fresh antiforgery token, with the version the list holds now, within the
   * player's limit (TRN-017). Removed, the row goes and the count reads one less; focus moves to the next row's
   * "Remove" (the one before it, for the last), or to "Done" when none is left. A refusal is said under the row,
   * which stays; one that means the list moved on reads it again.
   */
  protected async remove(asked: OwnExerciseCard): Promise<void> {
    if (this.busy()) return;
    const exercise = this.shown().exercises.find((item) => item.id === asked.id) ?? asked;
    await this.scope.run('own-remove', async (owner) => {
      this.setBusy(true);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(withinLimit(this.ownExercises.remove(exercise.id, exercise.version)));
        const before = this.shown().exercises.map((item) => item.id);
        const at = before.indexOf(exercise.id);
        this.shown.set(withoutOwnExercise(this.shown(), exercise.id));
        this.asking.set(null);
        this.problem.set(null);
        this.say(this.words.done());
        this.removed.emit(exercise.id);
        const left = before.filter((id) => id !== exercise.id);
        const next = left[at] ?? left[at - 1];
        this.focus(next ? `[data-own-row="${next}"] [data-own-remove]` : null);
      } catch (error) {
        if (!owner.current) return;
        this.asking.set(null);
        this.problem.set({
          id: exercise.id,
          // A wait that ran out may have landed: "may not have gone through", never "couldn't be removed".
          message: isPlayerTimeout(error)
            ? playerTimeoutWords.change()
            : ownExerciseRefusalWords(error, 'change', this.words.failed()),
        });
        // Changed or gone elsewhere, or Training closed: the list moved on. A wait that ran out may have landed.
        if (ownRefusal(error) !== null || isPlayerTimeout(error)) this.stale.emit();
        this.focus(`[data-own-row="${exercise.id}"] [data-own-remove]`);
      } finally {
        // An answer dropped for another workspace still frees the buttons, or the sheet could never close.
        if (!this.destroyed) this.setBusy(false);
      }
    });
  }

  /** Read once as the sheet opens; routines switched off (404) or unread leave the question its first sentence. */
  private async loadRoutines(): Promise<void> {
    await this.scope.run('routines', async (owner) => {
      try {
        const view = await owner.wait(withinLimit(this.ownWorkouts.routines()));
        this.routines.set(view.routines);
      } catch {
        // No routines to speak of.
      }
    });
  }

  private setBusy(busy: boolean): void {
    this.busy.set(busy);
    this.busyChange.emit(busy);
  }

  private say(text: string): void {
    this.saidLines.set([{ text, version: ++this.saidVersion }]);
  }

  /**
   * Focus after the row it names is drawn; "Done" when it names none or that row went. "Done" is drawn in the
   * sheet's footer, outside this component, so it is found in the sheet around it.
   */
  private focus(selector: string | null): void {
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const target =
          (selector ? host.querySelector<HTMLElement>(selector) : null) ??
          (host.closest('app-modal-surface') ?? host).querySelector<HTMLElement>('[data-own-done]');
        target?.focus();
      },
      { injector: this.injector },
    );
  }
}
