import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { EmailActionResponse } from '../../core/api/api.models';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { emailReasons } from './auth-reasons';

/**
 * `/auth/forgot-password`: one email field. The server answers every address alike and, for an account still waiting
 * for its confirmation, sends that link instead of a reset (T1a), so the page words its own answer to say both, naming
 * the address typed (CX07b); the server's sentence stays in the API.
 */
@Component({
  selector: 'app-forgot-password',
  imports: [AuthFrame, Button, Control, Field, ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './auth.scss',
})
export class ForgotPassword {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly answer = viewChild<ElementRef<HTMLElement>>('answer');

  protected readonly attempt = new FormAttempt();

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EmailActionResponse | null>(null);
  /** The address the answer names, as it was sent. */
  protected readonly sentTo = signal('');
  protected readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  protected emailReasons(): string[] {
    return emailReasons(this.form.controls.email);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.summary()?.nativeElement.focus();
      return;
    }

    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.csrf.refresh();
      const email = this.form.getRawValue().email.trim();
      const result = await firstValueFrom(this.api.forgotPassword(email));
      this.sentTo.set(email);
      this.result.set(result);
      // The answer replaces the form, focused button and all; focus follows it, so its words are read out.
      afterNextRender(() => this.answer()?.nativeElement.focus(), { injector: this.injector });
    } catch (error) {
      this.error.set(apiErrorMessage(error, $localize`The reset request could not be sent.`));
    } finally {
      this.submitting.set(false);
    }
  }
}
