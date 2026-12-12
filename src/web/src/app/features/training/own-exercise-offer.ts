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
  output,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { Button } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { OwnExerciseSheet } from './own-exercise-sheet';
import { OwnExercisesSheet } from './own-exercises-sheet';
import {
  ownExerciseLimitWords,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';

/**
 * "Can't find it? Add your own exercise" at the end of the picker's list (the trainee fix plan's T11b, D4), or
 * the limit said in its place with "Manage your exercises" under it (CX21b3, L274), which opens "Your exercises"
 * to remove one without leaving the workout. Its own component, so it hosts both sheets, dark over the player as
 * the picker is; the add sheet asks before something typed is lost, and the picker adds what it gives to the
 * workout and drops what the other removed.
 */
@Component({
  selector: 'app-own-exercise-offer',
  imports: [Button, OwnExerciseSheet, OwnExercisesSheet, UiConfirm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (limitWords(); as limit) {
      <p data-own-limit>{{ limit }}</p>
      <button
        appButton
        type="button"
        variant="outlined"
        size="touch"
        aria-haspopup="dialog"
        data-manage-own
        (click)="manage()"
        i18n
      >
        Manage your exercises
      </button>
    } @else {
      <p i18n>Can’t find it?</p>
      <button
        appButton
        type="button"
        variant="outlined"
        size="touch"
        aria-haspopup="dialog"
        data-add-own
        (click)="open()"
        i18n
      >
        Add your own exercise
      </button>
    }

    <ng-template #ownSheet let-sheet>
      <app-own-exercise
        [list]="list()"
        [suggestedName]="startName()"
        (dirtyChange)="dirty = $event"
        (stale)="stale.emit()"
        (closed)="closed($event, sheet)"
      />
    </ng-template>

    <ng-template #manageSheet let-sheet>
      <app-own-exercises
        [list]="list()"
        (removed)="removed.emit($event)"
        (stale)="stale.emit()"
        (busyChange)="removing = $event"
        (closed)="sheet.close()"
      />
    </ng-template>

    <!-- Closing the sheet with something typed asks first (R5.3d), dark as everything over the player. -->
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
      align-items: flex-start;
      border-block-start: 1px solid var(--tb-line);
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-block-start: 0.25rem;
      padding-block-start: 0.75rem;
    }

    p {
      color: var(--tb-muted);
      font-size: 0.9375rem;
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class OwnExerciseOffer extends GuardedSheets {
  private readonly ownSheet = viewChild.required<TemplateRef<unknown>>('ownSheet');
  private readonly manageSheet = viewChild.required<TemplateRef<unknown>>('manageSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  /** Over the player, which is always dark, the sheet and its question are dark too. */
  protected override readonly modalMode = 'dark' as const;

  /** The trainee's exercises of their own as last read. */
  readonly list = input.required<OwnExerciseList>();
  /** The name the sheet starts with: what was searched for, when nothing of TB Gym's matched it. */
  readonly suggestedName = input('');
  /** The exercise added: the picker lists it and adds it to the workout. */
  readonly added = output<OwnExerciseCard>();
  /** The list moved on elsewhere: the picker reads it again. */
  readonly stale = output<void>();
  /** One removed in "Your exercises", by its id: the picker drops it, and its place is free again (L11). */
  readonly removed = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** A removal is on its way in "Your exercises": the sheet stays until it is answered (within the player's limit). */
  protected removing = false;

  /** The name the sheet opened with, taken as it opens: nothing the picker reads later changes what is typed. */
  protected readonly startName = signal('');
  protected readonly limitWords = computed(() =>
    this.list().canAdd ? null : ownExerciseLimitWords(this.list()),
  );

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /** While a removal is on its way the sheet's every button waits, its own close and Escape too. */
  protected override canClose(): boolean | Promise<boolean> {
    return this.removing ? false : super.canClose();
  }

  /**
   * "Your exercises" over the picker. Closed, focus goes to "Add your own exercise" once a place is free, else back
   * to "Manage your exercises", so it never falls out of the picker.
   */
  protected manage(): void {
    this.removing = false;
    const sheet = this.show(this.manageSheet(), $localize`Your exercises`);
    sheet.closed.subscribe(() => {
      this.removing = false;
      // Closed because the picker went: nothing is left to focus.
      if (this.destroyRef.destroyed) return;
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLElement>('[data-add-own], [data-manage-own]')
            ?.focus(),
        { injector: this.injector },
      );
    });
  }

  protected open(): void {
    this.startName.set(this.suggestedName());
    this.show(this.ownSheet(), $localize`Add your own exercise`);
  }

  /** Added, the sheet closes and the picker takes it; closed without one, it asks first when something was typed. */
  protected async closed(exercise: OwnExerciseCard | null, sheet: Closable): Promise<void> {
    if (!exercise) {
      await this.closeAsking(sheet);
      return;
    }
    this.dirty = false;
    sheet.close(true);
    this.added.emit(exercise);
  }
}
