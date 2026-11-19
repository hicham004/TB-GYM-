import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { ModalFooter } from '../../ui/modal-footer';
import { ROUTINE_NAME_MAX } from './workout-routines.models';

/** "Finish workout?" answered: the name typed (empty keeps the workout's own), or null to keep training. */
export type FinishAnswer = { readonly name: string } | null;

/**
 * "Finish workout?" for a workout of one's own while the house keeps routines (the trainee fix plan's T10b, on
 * T10a's finish): the kit's question with one box more, "Name this workout (optional)", since a workout of
 * one's own takes its name only as it is finished. Left empty, the workout keeps the name it has. Closing the
 * dialog is the safe answer, as `UiConfirm`'s.
 */
@Component({
  selector: 'app-finish-question',
  imports: [Button, Control, Field, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="message" dir="auto">{{ message() }}</p>
    <app-field [label]="nameLabel" density="touch">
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
        (keydown.enter)="$event.preventDefault(); finish()"
      />
    </app-field>
    <ng-template appModalFooter>
      <div class="actions">
        <button appButton type="button" variant="text" size="touch" (click)="answer.emit(null)">
          {{ cancelLabel() }}
        </button>
        <button appButton type="button" size="touch" data-confirm-finish (click)="finish()">
          {{ confirmLabel() }}
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }

    .message {
      color: var(--tb-ink);
      margin: 0;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      justify-content: flex-end;
    }
  `,
})
export class FinishQuestion {
  readonly message = input.required<string>();
  /** The name the box starts with: the workout's own, unless it is only "Workout". */
  readonly initialName = input('');
  readonly confirmLabel = input.required<string>();
  readonly cancelLabel = input.required<string>();
  readonly answer = output<FinishAnswer>();

  protected readonly nameLabel = $localize`Name this workout (optional)`;
  protected readonly max = ROUTINE_NAME_MAX;
  protected readonly name = linkedSignal(() => this.initialName());

  protected finish(): void {
    this.answer.emit({ name: this.name().trim() });
  }
}
