import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import {
  ownExerciseLimitWords,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';

/**
 * "Can't find it? Add your own exercise" at the end of the picker's list (the trainee fix plan's T11b, D4), or
 * the limit said in its place. Its own component, so it hosts the add sheet, dark over the player as the picker
 * is, which asks before something typed is lost; the picker adds what it gives to the workout.
 */
@Component({
  selector: 'app-own-exercise-offer',
  imports: [Button, OwnExerciseSheet, UiConfirm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (limitWords(); as limit) {
      <p data-own-limit>{{ limit }}</p>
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

  /** The name the sheet opened with, taken as it opens: nothing the picker reads later changes what is typed. */
  protected readonly startName = signal('');
  protected readonly limitWords = computed(() =>
    this.list().canAdd ? null : ownExerciseLimitWords(this.list()),
  );

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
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
