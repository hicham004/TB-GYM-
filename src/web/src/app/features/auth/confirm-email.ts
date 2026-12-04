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
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { FormAttempt } from '../../core/forms/form-attempt';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { Button, ButtonLink } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Control, Field } from '../../ui/field';
import { PasswordReveal } from '../../ui/password-reveal';
import { LegalAcceptance } from '../legal/legal-acceptance';
import { LEGAL_ACCEPTANCE_REQUIRED, LegalChoices, toLegalToAccept } from '../legal/legal.models';
import { AuthFrame } from './auth-frame';
import { newPasswordReasons, passwordRefusals } from './auth-reasons';
import { ConfirmEmailApi } from './confirm-email-api';
import { ConfirmationLinkResend } from './confirmation-link-resend';

/**
 * A real link's `userId` is a GUID. Anything else cannot be read by the server (400 `request_invalid`, never a spent
 * link), so the page asks nothing and offers the email page instead.
 */
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPENT_LINK = 'invalid_or_expired_token';
/** A link the server refused, or one it could never read: in the page's words, not as an error (CX07b). */
const USED_OR_OLD = $localize`This link was already used, or it’s more than a day old.`;

/**
 * `/auth/confirm-email` (trainee fix plan T2b, on T2a's API). Opening the link confirms nothing (E21): a mail
 * scanner that runs the page's scripts only reads it. The page asks the server what the link needs, spending
 * nothing, then waits for the person. Every account still unconfirmed, a trainee's sign-up or a coach's registration
 * (T2c), chooses its password here, with the documents in force, and is signed in and taken to Today (a coach's
 * Today for a new owner); a link that asks no password, of an account already confirmed, confirms with one tap and
 * goes on to sign in. The page names the account the link is for, so a password manager saves the pair, and asks the
 * password once, with its eye (CX07b, the coachless plan's default 13). A used link leads with Sign in. A trainee's
 * sign-up offers "Keep me signed in on this phone", ticked (CX08b, Q8): kept, the sign-in lasts 30 days and this phone
 * holds the mark; a coach's registration offers no box and signs in for the browser session.
 */
@Component({
  selector: 'app-confirm-email',
  imports: [
    AuthFrame,
    Button,
    ButtonLink,
    Checkbox,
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
  private readonly kept = inject(KeptOnThisPhone);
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
  /** The link completes a sign-up into the house (CX08a): the page offers to keep the person signed in. */
  protected readonly traineeSignUp = signal(false);
  /** The account's address, which the check answers for a link that checks out alone (CX07b). */
  protected readonly email = signal('');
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
    keepSignedIn: [true],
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
      this.spent(USED_OR_OLD);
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
      this.traineeSignUp.set(check.traineeSignUp === true);
      this.email.set(check.email ?? '');
      this.legal.documents.set(check.documents.map(toLegalToAccept));
      this.error.set(null);
      this.state.set('ready');
      if (retried) this.focus(this.heading);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      if (refusedCode(error) === SPENT_LINK) {
        this.spent(USED_OR_OLD);
        // The notice is a status, not an alert (CX07b), and a region drawn already filled is not read out: the focus
        // brings it to a screen reader, as it does after a refused confirmation.
        this.focus(this.notice);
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

  protected formReasons(): string[] {
    return [...this.passwordReasons(), ...this.legal.missing()];
  }

  /**
   * The password field's messages: the server's words for the one it refused, which stays in the box, until the box
   * changes (CX07b); else the page's own once earned.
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
    // Only a trainee's password page offers the box; anywhere else the sign-in lasts the browser session.
    const keepSignedIn = this.passwordNeeded() && this.traineeSignUp() && value.keepSignedIn;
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
          keepSignedIn,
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
    if (!this.destroyRef.destroyed) await this.confirmed(keepSignedIn);
  }

  /**
   * A password chosen here signs the person in (L26): the session is read again, which also refreshes the
   * antiforgery token the new session needs, and Today opens. A blocked account, and an account confirmed without
   * a password, have no session: they go on to sign in. A sign-in kept on this phone leaves the mark; any other
   * removes it (CX08b).
   */
  private async confirmed(keptSignedIn: boolean): Promise<void> {
    if (this.passwordNeeded()) {
      await this.auth.initialize(true);
      if (this.destroyRef.destroyed) return;
      const user = this.auth.user();
      if (user) {
        this.kept.signedIn(user.id, keptSignedIn);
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
      this.spent(USED_OR_OLD);
      this.focus(this.notice);
      return;
    }
    if (code === LEGAL_ACCEPTANCE_REQUIRED) {
      // A document was published or replaced while the page was open: the ones in force now.
      this.error.set(await this.legal.refused());
      this.focus(this.summary);
      return;
    }

    // A refused password stays in its box, with the rule's words under it until it changes (CX07b).
    const password = passwordRefusals(error);
    if (password.length > 0) {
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
