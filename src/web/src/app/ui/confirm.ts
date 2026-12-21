import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button, type ButtonSize } from './button';
import { ModalFooter } from './modal-footer';

/**
 * A yes-or-no question inside a kit Dialog: one sentence of what will happen, the safe answer as
 * text and the one that acts filled, as the program dialogs already do ("Keep program" beside
 * "Cancel program"). It is the kit's leave confirmation (plan §9) and serves
 * any other "are you sure" a page asks. The page opens it in its own dialog template and passes
 * `answer` to the dialog's `close`, so the dialog resolves to true, false, or nothing when the
 * coach closes it, which counts as the safe answer. The answers sit in the dialog's footer. On a
 * client's screen they take `size="touch"`, 48 px for a thumb (T5b, X8); coaches keep the pointer size.
 * `tone="danger"` is an opt-in for an answer that takes something away (the trainee fix plan's T9c): the
 * one that acts is drawn in the danger colour, outlined as the closing dialog's is (L24), never filled, so
 * no answer looks like the safe one; every other confirmation keeps the filled look. The safe answer carries
 * `data-confirm-cancel`, so a page may open its dialog with that answer focused first (`initialFocus`).
 * Anything projected sits under the message, such as Team's "Give them all to me" tick (the review fix plan's F5).
 */
@Component({
  selector: 'app-confirm',
  imports: [Button, ModalFooter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="message" dir="auto">{{ message() }}</p>
    @if (note(); as line) {
      <p class="message note" dir="auto">{{ line }}</p>
    }
    <ng-content />
    <ng-template appModalFooter>
      <div class="actions">
        <button
          appButton
          type="button"
          variant="text"
          [size]="size()"
          (click)="answer.emit(false)"
          data-confirm-cancel
        >
          {{ cancelLabel() }}
        </button>
        <button
          appButton
          type="button"
          [variant]="tone() === 'danger' ? 'outlined' : 'filled'"
          [class.danger]="tone() === 'danger'"
          [size]="size()"
          (click)="answer.emit(true)"
        >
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

    /* The danger tokens follow the dialog's mode, so the player's dark dialogs read too. */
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
  `,
})
export class UiConfirm {
  readonly message = input.required<string>();
  readonly confirmLabel = input.required<string>();
  readonly cancelLabel = input.required<string>();
  readonly size = input<ButtonSize>('pointer');
  readonly tone = input<'default' | 'danger'>('default');
  /** An optional second line under the message, such as the over-45 line under Start (the trainee fix plan's CX15). */
  readonly note = input<string | null>(null);
  readonly answer = output<boolean>();
}
