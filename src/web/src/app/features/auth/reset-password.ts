import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { FormAttempt } from '../../core/forms/form-attempt';
import { CsrfService } from '../../core/security/csrf.service';
import { Button, ButtonLink } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { PasswordReveal } from '../../ui/password-reveal';
import { AuthFrame } from './auth-frame';
import { newPasswordReasons, passwordRefusals } from './auth-reasons';

/**
 * `/auth/reset-password`: a new password, asked once with its eye (CX07b, the coachless plan's default 13). A password
 * the server refuses stays in the box, with the rule's words under it until it changes; a spent link replaces the form.
 */
@Component({
  selector: 'app-reset-password',
  imports: [
    AuthFrame,
    Button,
    ButtonLink,
    Control,
    Field,
    PasswordReveal,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './reset-password.html',
  styleUrl: './auth.scss',
})
export class ResetPassword implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly route = inject(ActivatedRoute);
  private readonly scrubber = inject(ActionTokenScrubber);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly spentNotice = viewChild<ElementRef<HTMLElement>>('spentNotice');

  protected readonly attempt = new FormAttempt();

  protected readonly submitting = signal(false);
  protected readonly complete = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The server's own words for a refused password (the rule, T2a2), kept under the field until it changes. */
  protected readonly serverPassword = signal<readonly string[]>([]);
  /**
   * The server said the link is spent or replaced (audit AUTH-7). The form could never succeed
   * again, so the page offers a new link in its place instead of leaving a dead form.
   */
  protected readonly linkSpent = signal(false);
  /**
   * Captured once, from the URL, and held only in this component instance for the life of the page.
   * Reading it again after the exchange would be reading an address bar the scrubber has already
   * emptied, and holding it anywhere durable is the thing this whole design refuses.
   */
  private readonly userId = this.route.snapshot.queryParamMap.get('userId') ?? '';
  private readonly code = this.route.snapshot.queryParamMap.get('code') ?? '';

  protected readonly validLink = Boolean(this.userId) && Boolean(this.code);
  protected readonly form = this.formBuilder.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(12)]],
  });

  constructor() {
    // A new password takes the server's refusal away, under the field and in the summary (V11).
    this.form.controls.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const refused = this.serverPassword();
      if (refused.length === 0) return;
      this.serverPassword.set([]);
      if (this.error() === refused.join(' ')) this.error.set(null);
    });
  }

  ngOnInit(): void {
    if (!this.validLink && (this.userId || this.code)) {
      void this.scrubber.scrub(this.route);
    }
  }

  protected passwordReasons(): string[] {
    return newPasswordReasons(this.form.controls.password);
  }

  protected formReasons(): string[] {
    return this.passwordReasons();
  }

  /** The server's words for the password it refused while they stand, else the page's own once earned. */
  protected passwordShown(messages: readonly string[]): readonly string[] | null {
    if (this.serverPassword().length > 0) return this.serverPassword();
    return this.attempt.shows('password', messages) ? messages : null;
  }

  protected async submit(): Promise<void> {
    if (!this.validLink || this.form.invalid) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.summary()?.nativeElement.focus();
      return;
    }

    const value = this.form.getRawValue();
    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    this.serverPassword.set([]);
    try {
      await this.csrf.refresh();
      await firstValueFrom(this.api.resetPassword(this.userId, this.code, value.password));
      this.form.reset();
      this.complete.set(true);
    } catch (error) {
      // A refused password stays in its box, with the rule's words under it until it changes (CX07b); any other
      // failure empties the box, as before.
      const password = passwordRefusals(error);
      this.serverPassword.set(password);
      if (password.length === 0) this.form.controls.password.reset('');
      this.error.set(
        password.length > 0
          ? password.join(' ')
          : apiErrorMessage(error, $localize`Your password couldn’t be updated.`),
      );
      if (error instanceof HttpErrorResponse && error.error?.code === 'invalid_or_expired_token') {
        this.form.reset();
        this.linkSpent.set(true);
        // The form and its button are gone, so the sentence that replaces them takes focus.
        afterNextRender(() => this.spentNotice()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    } finally {
      this.submitting.set(false);
      // The token is single-use and has now been presented, so it is spent whether or not the reset
      // succeeded. Leaving it in the address bar would leave a spent credential on screen and in the
      // back stack for no benefit.
      await this.scrubber.scrub(this.route);
    }
  }
}
