import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map, type Observable } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ConfirmEmailCheckResponse } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { FormAttempt } from '../../core/forms/form-attempt';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { Button, ButtonLink } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { PasswordReveal } from '../../ui/password-reveal';
import { LegalAcceptance } from '../legal/legal-acceptance';
import { LEGAL_ACCEPTANCE_REQUIRED, LegalChoices, toLegalToAccept } from '../legal/legal.models';
import { AuthFrame } from './auth-frame';
import { newPasswordReasons, requiredReason } from './auth-reasons';
import { ConfirmEmailApi } from './confirm-email-api';
import { ConfirmationLinkResend } from './confirmation-link-resend';

/**
 * A real link's `userId` is a GUID. Anything else cannot be read by the server (400 `request_invalid`, never a spent
 * link), so the page asks nothing and offers the email page instead.
 */
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPENT_LINK = 'invalid_or_expired_token';

/**
 * `/auth/confirm-email` (trainee fix plan T2b, on T2a's API). Opening the link confirms nothing (E21): a mail
 * scanner that runs the page's scripts only reads it. The page asks the server what the link needs, spending
 * nothing, then waits for the person. Every account still unconfirmed, a trainee's sign-up or a coach's registration
 * (T2c), chooses its password here, with the documents in force, and is signed in and taken to Today (a coach's
 * Today for a new owner); a link that asks no password, of an account already confirmed, confirms with one tap and
 * goes on to sign in.
 */
@Component({
  selector: 'app-confirm-email',
  imports: [
    AuthFrame,
    Button,
    ButtonLink,
    ConfirmationLinkResend,
    Control,
    Field,
    LegalAcceptance,
    PasswordReveal,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './confirm-email.html',
  styleUrl: './auth.scss',
})
export class ConfirmEmail implements OnInit {
  private readonly api = inject(ConfirmEmailApi);
  private readonly auth = inject(AuthStore);
  private readonly csrf = inject(CsrfService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly scrubber = inject(ActionTokenScrubber);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly notice = viewChild<ElementRef<HTMLElement>>('notice');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  /**
   * Captured once, from the URL, and held only in this component for the life of the page: the check and the
   * confirmation both need the code, and the address bar is scrubbed once it has been presented for good.
   * `userId` also lets a failed link ask for a new one (T1b); only the code is a secret.
   */
  private readonly userId = this.route.snapshot.queryParamMap.get('userId');
  private readonly code = this.route.snapshot.queryParamMap.get('code');

  protected readonly attempt = new FormAttempt();
  protected readonly state = signal<'checking' | 'failed' | 'ready' | 'confirmed' | 'spent'>(
    'checking',
  );
  protected readonly checking = signal(false);
  protected readonly submitting = signal(false);
  /** Whether this link asks for a password: an account a sign-up made has none until it is chosen here. */
  protected readonly passwordNeeded = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The server's own words for a refused password (the rule, T2a2), kept under the field until it changes. */
  protected readonly serverPassword = signal<readonly string[]>([]);
  protected readonly resendUserId = computed(() =>
    this.state() === 'spent' && this.userId && ACCOUNT_ID.test(this.userId) ? this.userId : null,
  );
  /** The documents in force for the person, read from the link itself and again if they change meanwhile. */
  protected readonly legal = new LegalChoices(() =>
    this.read((check) => check.documents.map(toLegalToAccept)),
  );
  protected readonly form = this.formBuilder.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(12)]],
    confirmPassword: ['', Validators.required],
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
    void this.check();
  }

  /** Reads what the link needs. Nothing is spent, so a failure to reach the server can simply be tried again. */
  protected async check(): Promise<void> {
    if (!this.userId || !this.code) {
      this.spent($localize`This confirmation link is incomplete.`);
      if (this.userId || this.code) await this.scrubber.scrub(this.route);
      return;
    }
    if (!ACCOUNT_ID.test(this.userId)) {
      this.spent($localize`This confirmation link is invalid or expired.`);
      await this.scrubber.scrub(this.route);
      return;
    }

    // Tried again after a failure: the button that was pressed goes with the state, so focus moves on with it.
    const retried = this.state() === 'failed';
    this.checking.set(true);
    try {
      await this.csrf.refresh();
      const check = await firstValueFrom(this.read((answer) => answer));
      if (this.destroyRef.destroyed) return;
      this.passwordNeeded.set(check.passwordNeeded);
      this.legal.documents.set(check.documents.map(toLegalToAccept));
      this.error.set(null);
      this.state.set('ready');
      if (retried) this.focus(this.heading);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      if (refusedCode(error) === SPENT_LINK) {
        this.spent(
          apiErrorMessage(error, $localize`This confirmation link is invalid or expired.`),
        );
        if (retried) this.focus(this.notice);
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
    return this.passwordNeeded() ? newPasswordReasons(this.form.controls.password) : [];
  }

  protected confirmPasswordReasons(): string[] {
    return this.passwordNeeded()
      ? requiredReason(
          this.form.controls.confirmPassword,
          $localize`Enter the same password again.`,
        )
      : [];
  }

  protected formReasons(): string[] {
    return [...this.passwordReasons(), ...this.confirmPasswordReasons(), ...this.legal.missing()];
  }

  /**
   * The password field's messages: the server's words for the last one sent while they stand (the field is emptied
   * with them, so its own "at least 12" would say something untrue), else the page's own once earned.
   */
  protected passwordShown(messages: readonly string[]): readonly string[] | null {
    if (this.serverPassword().length > 0) return this.serverPassword();
    return this.attempt.shows('password', messages) ? messages : null;
  }

  protected async submit(): Promise<void> {
    if (this.state() !== 'ready' || this.submitting() || !this.userId || !this.code) return;
    if (this.formReasons().length > 0) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.focus(this.summary);
      return;
    }

    const value = this.form.getRawValue();
    if (this.passwordNeeded() && value.password !== value.confirmPassword) {
      this.error.set($localize`Passwords do not match.`);
      this.focus(this.summary);
      return;
    }

    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    this.serverPassword.set([]);
    try {
      await this.csrf.refresh();
      await firstValueFrom(
        this.api.confirm({
          userId: this.userId,
          code: this.code,
          password: this.passwordNeeded() ? value.password : null,
          legalDocumentIds: this.legal.documents().length > 0 ? this.legal.ids() : null,
        }),
      );
    } catch (error) {
      this.submitting.set(false);
      // A page already left keeps quiet: scrubbing it would navigate back to it.
      if (this.destroyRef.destroyed) return;
      await this.refused(error);
      // The code has been presented: it leaves the address bar now, as it is held here for a second try.
      await this.scrubber.scrub(this.route);
      return;
    }

    if (this.destroyRef.destroyed) return;
    this.form.reset();
    await this.scrubber.scrub(this.route);
    if (!this.destroyRef.destroyed) await this.confirmed();
  }

  /**
   * A password chosen here signs the person in (L26): the session is read again, which also refreshes the
   * antiforgery token the new session needs, and Today opens. A blocked account, and an account confirmed without
   * a password, have no session: they go on to sign in.
   */
  private async confirmed(): Promise<void> {
    if (this.passwordNeeded()) {
      await this.auth.initialize(true);
      if (this.destroyRef.destroyed) return;
      if (this.auth.user()) {
        await this.router.navigateByUrl('/', { replaceUrl: true });
        return;
      }
    }
    this.submitting.set(false);
    this.state.set('confirmed');
    this.focus(this.notice);
  }

  private async refused(error: unknown): Promise<void> {
    const code = refusedCode(error);
    if (code === SPENT_LINK) {
      this.spent(apiErrorMessage(error, $localize`This confirmation link is invalid or expired.`));
      this.focus(this.notice);
      return;
    }
    if (code === LEGAL_ACCEPTANCE_REQUIRED) {
      // A document was published or replaced while the page was open: the ones in force now.
      this.error.set(await this.legal.refused());
      this.focus(this.summary);
      return;
    }

    const password = passwordRefusals(error);
    if (password.length > 0) {
      this.form.controls.password.reset('');
      this.form.controls.confirmPassword.reset('');
      this.serverPassword.set(password);
      this.error.set(password.join(' '));
      this.focus(this.summary);
      return;
    }

    this.error.set(apiErrorMessage(error, $localize`Your email couldn’t be confirmed. Try again.`));
    this.focus(this.summary);
  }

  private spent(message: string): void {
    this.error.set(message);
    this.state.set('spent');
  }

  private read<T>(pick: (check: ConfirmEmailCheckResponse) => T): Observable<T> {
    return this.api.check({ userId: this.userId ?? '', code: this.code ?? '' }).pipe(map(pick));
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

function refusedCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const code = (error.error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

/** The rule's words for a password the server refused (400 `errors.password`). */
function passwordRefusals(error: unknown): string[] {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return [];
  const errors = (error.error as { errors?: Record<string, unknown> } | null)?.errors;
  const entry = errors
    ? Object.entries(errors).find(([key]) => key.toLowerCase() === 'password')
    : null;
  const messages = entry?.[1];
  return Array.isArray(messages)
    ? messages.filter((message): message is string => typeof message === 'string' && message !== '')
    : [];
}
