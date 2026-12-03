import { afterNextRender, Component, ElementRef, inject, Injector, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FormAttempt } from '../../core/forms/form-attempt';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { emailReasons } from './auth-reasons';
import { ConfirmationLinkSender } from './confirmation-link-sender';

/**
 * `/auth/confirmation-link` (trainee fix plan T1b): one email field, as Forgot password has, to ask for a
 * new confirmation link. The answer is the same for every address and stays under the form, so a mistyped
 * address can be corrected; the button rests two minutes after each answer, counting them down (CX07b).
 */
@Component({
  selector: 'app-confirmation-link',
  imports: [AuthFrame, Button, Control, Field, ReactiveFormsModule, RouterLink],
  templateUrl: './confirmation-link.html',
  styleUrl: './auth.scss',
})
export class ConfirmationLink {
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');

  protected readonly attempt = new FormAttempt();
  protected readonly sender = new ConfirmationLinkSender();
  protected readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  protected emailReasons(): string[] {
    return emailReasons(this.form.controls.email);
  }

  protected async submit(): Promise<void> {
    if (this.sender.sending() || this.sender.resting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.summary()?.nativeElement.focus();
      return;
    }

    this.attempt.reset();
    await this.sender.send({ email: this.form.getRawValue().email.trim(), userId: null });
    if (this.sender.destroyed) return;
    afterNextRender(() => this.line()?.nativeElement.focus(), { injector: this.injector });
  }
}
