import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import {
  ACCOUNT_CLOSED_REASON,
  lostSetsWords,
  SESSION_ENDED_REASON,
  SetsLostAtEnd,
} from '../../core/auth/session-expiry';
import { FormAttempt } from '../../core/forms/form-attempt';
import { houseClientMembership } from '../../core/tenancy/house-client';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Control, Field } from '../../ui/field';
import { PasswordReveal } from '../../ui/password-reveal';
import { TrainSignUpOpen } from '../train/train-open';
import { AuthFrame } from './auth-frame';
import { emailReasons, requiredReason } from './auth-reasons';
import { ConfirmationLinkResend } from './confirmation-link-resend';

@Component({
  selector: 'app-sign-in',
  imports: [
    AuthFrame,
    Button,
    Checkbox,
    ConfirmationLinkResend,
    Control,
    Field,
    PasswordReveal,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './sign-in.html',
  styleUrl: './auth.scss',
})
export class SignIn implements OnInit {
  private readonly auth = inject(AuthStore);
  private readonly document = inject(DOCUMENT);
  private readonly formBuilder = inject(FormBuilder);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tenants = inject(TenantStore);
  private readonly trainSignUp = inject(TrainSignUpOpen);
  private readonly summary = viewChild.required<ElementRef<HTMLElement>>('summary');

  protected readonly attempt = new FormAttempt();

  /** Sent here because the session ended while the app was open (WEB-1). */
  protected readonly sessionEnded =
    this.route.snapshot.queryParamMap.get('reason') === SESSION_ENDED_REASON;
  /**
   * The sets logged and not yet sent that the ended session lost (TRN-059, the trainee fix plan's CX34b2, L401),
   * counted before its wipe and said once here, after why the person is here.
   */
  private readonly lostSets = this.sessionEnded ? inject(SetsLostAtEnd).take() : 0;
  protected readonly lostSetsLine = this.lostSets > 0 ? lostSetsWords(this.lostSets) : null;
  /** Sent here after closing their own account from Me (notes plan N9e). */
  protected readonly accountClosed =
    this.route.snapshot.queryParamMap.get('reason') === ACCOUNT_CLOSED_REASON;
  /**
   * The page arrives as finished HTML (audit UIQ-13), and until the app has taken it over the button
   * is disabled and says "Getting ready…" in the kit's loading look (CX08b): Enter or a tap then does
   * nothing, where a native submit would reload the page and lose what was typed. Once the app is live it
   * submits.
   */
  protected readonly live = signal(false);
  /**
   * This phone holds a sign-in kept by someone who trains with TB Gym (the mark, CX08b): the box starts ticked, with
   * "Not your phone? Untick this." under it. Read once the app is live, never while building, which cannot know.
   */
  protected readonly rememberedHere = signal(false);
  /**
   * From the third wrong password on this page the refusal says the lock comes at the fifth (CX08b). The page counts
   * its own refusals and asks the server nothing, so it reads alike for every address.
   */
  protected readonly lockAhead = signal(false);
  private wrongPasswords = 0;
  /**
   * TB Gym's own sign-up is open or full (D7), so the last note offers it. Asked once the app is live,
   * never while building: the page is drawn without the note, and gains it in the browser.
   */
  protected readonly trainOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly needsConfirmation = signal(false);
  /**
   * The last refusal was a wrong email or password (401): someone who has just signed up has no password until they
   * open their link (T2a1), so the page says so under it (CX07b). Never under a lock or a failed connection.
   */
  protected readonly wrongPassword = signal(false);
  /** The email a sign-in was refused for because it is not confirmed yet: "Send the link again" names it. */
  protected readonly unconfirmedEmail = signal<string | null>(null);
  protected readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    rememberMe: [false],
  });

  constructor() {
    afterNextRender(() => {
      this.live.set(true);
      this.rememberedHere.set(this.kept.marked());
      void this.trainSignUp.read().then((open) => this.trainOpen.set(open));
    });
  }

  /**
   * Starts the form from what the fields already hold. In the same pass as the form's first write
   * into them, so nothing typed into the pre-rendered page before the app took it over is lost.
   */
  ngOnInit(): void {
    const typed = typedBeforeTheApp(this.document);
    // The pre-rendered box starts unticked: the build cannot see the mark, so the box is ticked here (CX08b).
    this.form.setValue(
      { ...typed, rememberMe: typed.rememberMe || this.kept.marked() },
      { emitEvent: false },
    );
  }

  protected emailReasons(): string[] {
    return emailReasons(this.form.controls.email);
  }

  protected passwordReasons(): string[] {
    return requiredReason(this.form.controls.password, $localize`Enter your password.`);
  }

  protected formReasons(): string[] {
    return [...this.emailReasons(), ...this.passwordReasons()];
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.summary().nativeElement.focus();
      return;
    }

    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    this.wrongPassword.set(false);
    this.lockAhead.set(false);
    const value = this.form.getRawValue();
    // The same unconfirmed email again keeps its "Send the link again", with its answer and its rest.
    if (value.email !== this.unconfirmedEmail()) this.needsConfirmation.set(false);
    try {
      await this.auth.login(value.email, value.password, value.rememberMe);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      // Signing in from `/train` opens Today in the house for someone who trains with TB Gym, as `/train`'s own Open
      // Today does, one tap sooner (CX08b). A coach's client who came to sign up there goes back to it.
      const house = returnsToTrain(returnUrl)
        ? houseClientMembership(this.tenants.memberships())
        : undefined;
      if (house) {
        this.tenants.select(house.tenantId);
        await this.router.navigateByUrl('/');
        return;
      }
      await this.router.navigateByUrl(returnUrl?.startsWith('/') ? returnUrl : '/');
    } catch (error) {
      const code = error instanceof HttpErrorResponse ? error.error?.code : null;
      this.needsConfirmation.set(code === 'email_not_confirmed');
      this.unconfirmedEmail.set(code === 'email_not_confirmed' ? value.email : null);
      this.wrongPassword.set(isWrongPassword(error));
      if (isWrongPassword(error)) this.wrongPasswords++;
      this.lockAhead.set(isWrongPassword(error) && this.wrongPasswords >= 3);
      this.error.set(signInFailure(error));
    } finally {
      this.submitting.set(false);
    }
  }
}

/**
 * What was typed into the pre-rendered form before the app took the page over (audit UIQ-13). On a
 * slow connection the fields of the finished HTML take typing, or a password manager's fill, before
 * the scripts arrive; the form starts from that, as Angular would otherwise empty the fields when it
 * binds them. On any later visit the fields the page has just drawn are empty, and so is the form.
 */
function typedBeforeTheApp(document: Document): {
  email: string;
  password: string;
  rememberMe: boolean;
} {
  const field = (id: string) => document.getElementById(id) as HTMLInputElement | null;
  return {
    email: field('sign-in-email')?.value ?? '',
    password: field('sign-in-password')?.value ?? '',
    rememberMe: field('sign-in-remember')?.checked ?? false,
  };
}

/** `/train`, or an address under it, such as its sign-up form. */
function returnsToTrain(returnUrl: string | null): boolean {
  const path = returnUrl?.split(/[?#]/)[0] ?? '';
  return path === '/train' || path.startsWith('/train/');
}

/** A 401 for the email and password typed: not a lock, which answers 429, nor a connection that failed. */
function isWrongPassword(error: unknown): boolean {
  const code = error instanceof HttpErrorResponse ? error.error?.code : null;
  return (
    error instanceof HttpErrorResponse &&
    error.status === 401 &&
    code !== 'email_not_confirmed' &&
    code !== 'account_locked' &&
    code !== 'too_many_attempts'
  );
}

/**
 * What a refused sign-in says (audit AUTH-2, AUTH-15). Only a 401 means a wrong email or password; a
 * locked account and a busy network say when to try again, and a failure that never reached the
 * password check does not blame the password.
 */
function signInFailure(error: unknown): string {
  const code = error instanceof HttpErrorResponse ? error.error?.code : null;
  if (code === 'email_not_confirmed') return $localize`Confirm your email before signing in.`;
  const unreachable = $localize`You couldn’t be signed in. Check your connection and try again.`;
  if (code === 'account_locked' || code === 'too_many_attempts') {
    return apiErrorMessage(error, unreachable);
  }
  return isWrongPassword(error) ? $localize`Email or password is incorrect.` : unreachable;
}
