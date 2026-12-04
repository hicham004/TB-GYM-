import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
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
import { ACCOUNT_ID, newPasswordReasons, passwordRefusals } from './auth-reasons';
import { ResetPasswordApi } from './reset-password-api';

/** The reset's own sentence for a spent, replaced or made-up link (CX08a), said before any password is typed. */
const SPENT_RESET = $localize`This reset link has expired or was already used. Ask for a new one.`;

/**
 * `/auth/reset-password`: a new password, asked once with its eye (CX07b, the coachless plan's default 13). As it opens
 * the page reads the link without spending it (CX08b), so a spent or made-up link is answered at once, with no form;
 * a check that could not reach the server is tried again. A password the server refuses stays in the box, with the
 * rule's words under it until it changes; a link spent meanwhile replaces the form.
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
  private readonly links = inject(ResetPasswordApi);
  private readonly csrf = inject(CsrfService);
  private readonly route = inject(ActivatedRoute);
  private readonly scrubber = inject(ActionTokenScrubber);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly spentNotice = viewChild<ElementRef<HTMLElement>>('spentNotice');

  protected readonly attempt = new FormAttempt();

  /**
   * Where the page stands with a complete link: reading it (CX08b), the check not answered, the form, the password
   * updated, or the link spent (audit AUTH-7), whose notice offers a new link in place of a form that cannot work.
   */
  protected readonly state = signal<'checking' | 'failed' | 'ready' | 'complete' | 'spent'>(
    'checking',
  );
  protected readonly checking = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The server's own words for a refused password (the rule, T2a2), kept under the field until it changes. */
  protected readonly serverPassword = signal<readonly string[]>([]);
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
    if (!this.validLink) {
      if (this.userId || this.code) void this.scrubber.scrub(this.route);
      return;
    }
    void this.check();
  }

  /**
   * Reads the link before a password is asked (CX08b): the form for a link that would reset its account's password
   * now, else at once the spent link's notice. Nothing is spent, so a check that could not reach the server can simply
   * be tried again, and a good link's code stays in the address until the reset presents it.
   */
  protected async check(): Promise<void> {
    if (!ACCOUNT_ID.test(this.userId)) {
      this.spent();
      await this.scrubber.scrub(this.route);
      return;
    }

    // Tried again after a failure: the button that was pressed goes with the state, so focus moves on with it.
    const retried = this.state() === 'failed';
    this.checking.set(true);
    try {
      await this.csrf.refresh();
      await firstValueFrom(this.links.check({ userId: this.userId, code: this.code }), {
        defaultValue: undefined,
      });
      if (this.destroyRef.destroyed) return;
      this.error.set(null);
      this.state.set('ready');
      if (retried) this.focus(this.heading);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      if (isSpentLink(error)) {
        this.spent();
        // A refused link is the one somebody is most likely to copy out of the bar for support.
        await this.scrubber.scrub(this.route);
        return;
      }
      this.error.set(
        apiErrorMessage(
          error,
          $localize`This link couldn’t be checked. Check your connection and try again.`,
        ),
      );
      this.state.set('failed');
    } finally {
      this.checking.set(false);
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
    if (!this.validLink || this.state() !== 'ready') return;
    if (this.form.invalid) {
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
      this.state.set('complete');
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
      if (isSpentLink(error)) {
        this.form.reset();
        this.spent();
      }
    } finally {
      this.submitting.set(false);
      // The token is single-use and has now been presented, so it is spent whether or not the reset
      // succeeded. Leaving it in the address bar would leave a spent credential on screen and in the
      // back stack for no benefit.
      await this.scrubber.scrub(this.route);
    }
  }

  /** The link cannot reset a password: its notice takes the form's place, and the focus, since nothing else holds it. */
  private spent(): void {
    this.error.set(SPENT_RESET);
    this.state.set('spent');
    this.focus(this.spentNotice);
  }

  // What is about to be said renders on the next change detection; focus waits for it.
  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(
      () => {
        if (!this.destroyRef.destroyed) target()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}

function isSpentLink(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.error?.code === 'invalid_or_expired_token';
}
