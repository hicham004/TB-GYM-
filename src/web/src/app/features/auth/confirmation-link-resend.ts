import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  viewChild,
} from '@angular/core';
import { Button } from '../../ui/button';
import { ConfirmationLinkSender } from './confirmation-link-sender';

/**
 * "Send the link again" (trainee fix plan T1b): one button and one answer line, for an account whose email
 * is not confirmed yet, named by its email or by the `userId` of a link that failed. The line is a status
 * region from the start, so its answer is read out, and takes focus when it fills; the button then rests two
 * minutes, the server's spacing, with the time left on itself, "Send it again in 1:42" (CX07b). The clock is
 * hidden from screen readers, which hear the button's name and that it is unavailable, not a number each second.
 */
@Component({
  selector: 'app-confirmation-link-resend',
  imports: [Button],
  template: `
    <button
      appButton
      type="button"
      variant="outlined"
      size="touch"
      class="resend-button"
      [loading]="sender.sending()"
      [disabled]="sender.resting()"
      (click)="send()"
    >
      <!-- One run of text, so the clock wraps with the words as one line would, never beside them. -->
      <span
        >{{ label() }}
        @if (sender.clock(); as left) {
          <span class="resend-clock" aria-hidden="true">{{ left }}</span>
        }
      </span>
    </button>
    <p
      #line
      class="resend-answer"
      [attr.data-answer]="sender.answer()?.kind ?? null"
      role="status"
      tabindex="-1"
    >
      @if (sender.answer(); as answer) {
        {{ answer.text }}
      }
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-12);
    }

    .resend-button {
      inline-size: 100%;
    }

    /* The clock's digits keep one width, so the words do not shift each second; "in 1:42" never breaks apart. */
    .resend-clock {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .resend-answer {
      border-radius: var(--radius-6);
      font-size: var(--text-compact-size);
      line-height: var(--text-compact-line-height);
      margin: 0;
      overflow-wrap: anywhere;
      padding: var(--space-12) var(--space-16);
    }

    /* Empty, it stays in the page (a status region has to be there before its answer) but takes no room. */
    .resend-answer:empty {
      margin-block-start: calc(-1 * var(--space-12));
      padding: 0;
    }

    .resend-answer:focus-visible {
      outline: var(--focus-ring-width) solid var(--color-accent);
      outline-offset: var(--focus-separation-gap);
    }

    [data-answer='sent'] {
      background-color: var(--color-success-subtle);
      color: var(--color-success);
    }

    [data-answer='email-off'] {
      background-color: var(--color-warning-subtle);
      color: var(--color-warning);
    }

    [data-answer='failed'] {
      background-color: var(--color-danger-subtle);
      color: var(--color-danger);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmationLinkResend implements OnInit {
  private readonly injector = inject(Injector);
  private readonly line = viewChild.required<ElementRef<HTMLElement>>('line');

  protected readonly sender = new ConfirmationLinkSender();

  /** The account's email, as typed or as the server knows it. */
  readonly email = input<string | null>(null);
  /** Or the account's id, from a confirmation link that failed. */
  readonly userId = input<string | null>(null);
  readonly label = input($localize`Send the link again`);
  /**
   * The page has just sent the first link (the trainee's and the coach's "Check your email", CX07b): the server
   * sends no other for two minutes, so the button rests from the start.
   */
  readonly justSent = input(false, { transform: booleanAttribute });

  ngOnInit(): void {
    if (this.justSent()) this.sender.restFromNow();
  }

  protected async send(): Promise<void> {
    const email = this.email()?.trim() || null;
    const userId = email ? null : this.userId() || null;
    if (!email && !userId) return;
    await this.sender.send({ email, userId });
    if (this.sender.destroyed) return;
    afterNextRender(() => this.line().nativeElement.focus(), { injector: this.injector });
  }
}
