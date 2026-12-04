import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { PublicInvitation } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { FormAttempt } from '../../core/forms/form-attempt';
import { houseMoment } from '../../core/i18n/house-dates';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { InvitationHandoff } from '../../core/security/invitation-handoff';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { AuthFrame } from '../auth/auth-frame';
import { newPasswordReasons, passwordRefusals } from '../auth/auth-reasons';
import { ConfirmationLinkResend } from '../auth/confirmation-link-resend';
import { LegalAcceptance } from '../legal/legal-acceptance';
import { LegalApi } from '../legal/legal-api';
import { LEGAL_ACCEPTANCE_REQUIRED, LegalChoices } from '../legal/legal.models';
import { Button, ButtonLink } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { PasswordReveal } from '../../ui/password-reveal';

@Component({
  selector: 'app-accept-invitation',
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
  templateUrl: './accept-invitation.html',
  styleUrls: ['../auth/auth.scss', './accept-invitation.scss'],
})
export class AcceptInvitation implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly csrf = inject(CsrfService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly handoff = inject(InvitationHandoff);
  private readonly legalApi = inject(LegalApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly scrubber = inject(ActionTokenScrubber);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly injector = inject(Injector);
  /** The page's heading, where focus goes when "I've confirmed it" opens another branch (T2c). */
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  /** The sentence asking to confirm the account first, where focus goes when a refusal opens it (T2c). */
  private readonly confirmFirst = viewChild<ElementRef<HTMLElement>>('confirmFirst');
  private readonly recheckLine = viewChild<ElementRef<HTMLElement>>('recheckLine');

  protected readonly attempt = new FormAttempt();
  /**
   * "Sun 25 Oct, 9:16 PM": when the link stops working, on the workspace's clock as its coach reads it,
   * without seconds (audit COACH-6).
   */
  protected readonly expires = computed(() => {
    const invitation = this.invitation();
    return invitation
      ? houseMoment(invitation.expiresAtUtc, this.locale, invitation.timeZoneId ?? null)
      : '';
  });

  protected readonly invitation = signal<PublicInvitation | null>(null);
  protected readonly loading = signal(true);
  /** "I've confirmed it" is reading the session and the invitation again; the page stays as it is meanwhile. */
  protected readonly checking = signal(false);
  /** What reading again found, when the account is still unconfirmed or the read failed (T2c). */
  protected readonly recheck = signal<string | null>(null);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The server's own words for a refused new password (the rule), kept under the field until it changes (CX07b). */
  protected readonly serverPassword = signal<readonly string[]>([]);
  /** Whether the load failed because the server said the link is gone, rather than transiently. */
  protected readonly spent = signal(false);
  protected readonly token = signal('');
  protected readonly signedInUser = this.auth.user;
  /** A coach invitation adds the person to the team rather than making them a client (ADR 0026). */
  protected readonly isCoachInvitation = computed(() => this.invitation()?.kind === 'Coach');
  protected readonly signedInWithInvitedEmail = computed(() => {
    const userEmail = this.signedInUser()?.email;
    const invitedEmail = this.invitation()?.email;
    return !!userEmail && !!invitedEmail && userEmail.toLowerCase() === invitedEmail.toLowerCase();
  });
  /**
   * The legal documents in force this person has not accepted (audit INV-3): a client is asked for the
   * health intake consent too, a coach is not. None while none is published.
   */
  protected readonly legal = new LegalChoices(() =>
    this.legalApi.toAccept(this.invitation()?.kind === 'Coach' ? 'Coach' : 'Client'),
  );
  /** A new account's password is asked once, with its eye (CX07b, the coachless plan's default 13). */
  protected readonly accountForm = this.formBuilder.nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(200)]],
    password: ['', [Validators.required, Validators.minLength(12)]],
  });

  constructor() {
    // A new password takes the server's refusal away, under the field and in the summary (V11).
    this.accountForm.controls.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const refused = this.serverPassword();
      if (refused.length === 0) return;
      this.serverPassword.set([]);
      if (this.error() === refused.join(' ')) this.error.set(null);
    });
  }

  async ngOnInit(): Promise<void> {
    await this.auth.initialize();
    // Back from signing in, the address holds no token: the invitation handed it over (WEB-10).
    // Taken on every visit, so a token held for one link never stands in for another later.
    const held = this.handoff.take();
    const token = this.route.snapshot.queryParamMap.get('token') ?? held ?? '';
    this.token.set(token);
    if (!token) {
      this.error.set($localize`This invitation link is incomplete.`);
      this.loading.set(false);
      return;
    }

    await this.load();
  }

  /**
   * Reads the invitation the held token names.
   *
   * Separate from `ngOnInit` because the answer depends on who is signed in — `requiresExistingAccountSignIn`
   * is decided against the caller's own session — so signing an account out has to ask again rather
   * than reuse a reply that was computed for somebody else.
   *
   * The token comes from the signal rather than the route, deliberately: the scrubber may already
   * have emptied the address bar, and this component is the only thing that still holds the value.
   */
  protected async load(options: { quiet?: boolean } = {}): Promise<void> {
    // A quiet read (T2c) keeps the page as it is, so the button pressed and the resend's own line and
    // rest stay, and only what the answer changes is drawn again.
    if (!options.quiet) this.loading.set(true);
    this.error.set(null);
    try {
      const invitation = await firstValueFrom(this.api.getPublicInvitation(this.token()));
      this.invitation.set(invitation);
      this.accountForm.controls.displayName.setValue(
        `${invitation.firstName} ${invitation.lastName}`.trim(),
      );
      if (invitation.status !== 'Pending') {
        // A terminal invitation has no usable credential left. Remove it from both the address bar
        // and this history entry as soon as the server establishes that fact.
        await this.scrubber.scrub(this.route);
      } else {
        await this.legal.load();
      }
    } catch (error) {
      // Only a server answer that the link is *gone* may spend it. A rate limit, a restarting API
      // or a dropped connection says nothing about the invitation, and scrubbing on one of those
      // destroyed the person's only copy of a link that still worked — with no way to get it back,
      // since the address bar was the only place it existed.
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.spent.set(status === 404 || status === 410);
      this.error.set(
        this.spent()
          ? $localize`This invitation link is invalid or no longer available.`
          : $localize`This invitation could not be loaded. Check your connection and try again.`,
      );
      if (this.spent()) {
        // A link found dead on a quiet read leaves the invitation it showed, for the page that says so.
        if (options.quiet) this.invitation.set(null);
        await this.scrubber.scrub(this.route);
      }
    } finally {
      if (!options.quiet) this.loading.set(false);
    }
  }

  protected displayNameReasons(): string[] {
    const control = this.accountForm.controls.displayName;
    if (control.hasError('required')) return [$localize`Enter your display name.`];
    return control.hasError('maxlength') ? [$localize`Use 200 characters or fewer.`] : [];
  }

  protected passwordReasons(): string[] {
    return newPasswordReasons(this.accountForm.controls.password);
  }

  protected formReasons(): string[] {
    return [...this.displayNameReasons(), ...this.passwordReasons(), ...this.legal.missing()];
  }

  /** The server's words for the password it refused while they stand, else the page's own once earned. */
  protected passwordShown(messages: readonly string[]): readonly string[] | null {
    if (this.serverPassword().length > 0) return this.serverPassword();
    return this.attempt.shows('password', messages) ? messages : null;
  }

  protected async accept(): Promise<void> {
    const invitation = this.invitation();
    if (!invitation || invitation.status !== 'Pending') {
      return;
    }

    const createsAccount =
      !invitation.requiresExistingAccountSignIn &&
      !invitation.requiresEmailConfirmation &&
      !this.signedInUser();
    if ((createsAccount && this.accountForm.invalid) || this.legal.missing().length > 0) {
      this.accountForm.markAllAsTouched();
      this.attempt.attempt();
      this.summary()?.nativeElement.focus();
      return;
    }

    const value = this.accountForm.getRawValue();
    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    this.serverPassword.set([]);
    try {
      await this.csrf.refresh();
      const result = await firstValueFrom(
        this.api.acceptInvitation(
          this.token(),
          createsAccount ? value.displayName : null,
          createsAccount ? value.password : null,
          this.legal.ids(),
        ),
      );
      // Acceptance is single-use, so the token in the address bar is now spent. Clearing it before
      // navigating away keeps it out of the history entry this page leaves behind.
      await this.scrubber.scrub(this.route);
      await this.auth.initialize(true);
      // A new account is signed in for the browser session: a mark another sign-in left here goes (CX08b).
      const signedIn = this.auth.user();
      if (createsAccount && signedIn) this.kept.signedIn(signedIn.id, false);
      await this.tenants.load(result.tenantId);
      // A new coach starts on the coach dashboard; a new client completes their profile.
      await this.router.navigateByUrl(result.kind === 'Coach' ? '/' : '/profile');
    } catch (error) {
      const code = error instanceof HttpErrorResponse ? error.error?.code : null;
      if (code === 'existing_account_confirmation_required') {
        // The email's account appeared while the page was open (T2c, E18): read the invitation again,
        // which then asks to confirm that account first; focus moves to that sentence with the form gone.
        this.clearCredentials();
        await this.load({ quiet: true });
        if (this.invitation()?.requiresEmailConfirmation) {
          this.focusAfterRender(this.confirmFirst);
        } else {
          this.error.set(apiErrorMessage(error, $localize`The invitation could not be accepted.`));
          this.summary()?.nativeElement.focus();
        }
        return;
      } else if (code === 'existing_account_sign_in_required') {
        this.error.set($localize`Sign in with the invited email before accepting.`);
      } else if (code === 'wrong_signed_in_account') {
        this.error.set($localize`Sign out and use the account matching the invited email.`);
      } else if (code === LEGAL_ACCEPTANCE_REQUIRED) {
        // A document was published or replaced while the page was open: show the ones in force now.
        // Only the boxes are asked again, so the password typed stays.
        this.error.set(await this.legal.refused());
        this.summary()?.nativeElement.focus();
      } else if (createsAccount && passwordRefusals(error).length > 0) {
        // A refused password stays in its box, with the rule's words under it until it changes (CX07b).
        const refused = passwordRefusals(error);
        this.serverPassword.set(refused);
        this.error.set(refused.join(' '));
        this.summary()?.nativeElement.focus();
      } else {
        this.error.set(apiErrorMessage(error, $localize`The invitation could not be accepted.`));
      }
      if (
        createsAccount &&
        code !== LEGAL_ACCEPTANCE_REQUIRED &&
        this.serverPassword().length === 0
      ) {
        this.clearCredentials();
      }
      if (error instanceof HttpErrorResponse && error.status === 410) {
        await this.scrubber.scrub(this.route);
      }
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * "Sign in to accept" opens sign-in with `/invite` to come back to, never the token (audit WEB-10):
   * the link hands the token over in memory, so no second address or history entry holds it.
   */
  protected handOverForSignIn(): void {
    this.handoff.hold(this.token());
  }

  /**
   * Signs the wrong account out and stays on the invitation.
   *
   * It deliberately does not navigate to the sign-in page. The person holding this link usually has
   * no account at all — that is the ordinary case for an invited client — and sign-in has nothing
   * for them: it cannot create a client account, and the only account it offers to create is a
   * coach workspace. Sending them there stranded them one step away from the one form that could
   * help, with the token left behind in a query parameter of the page they had just left.
   *
   * Staying put re-asks the server who this invitation is for now that nobody is signed in, which
   * is what decides between the create-account form and the sign-in prompt below it.
   */
  protected async signOut(): Promise<void> {
    this.submitting.set(true);
    try {
      await this.auth.logout();
    } catch {
      // A session the server has already dropped is the state this button was trying to reach; the
      // reinitialize below establishes what is actually true either way.
    } finally {
      this.submitting.set(false);
    }

    await this.auth.initialize(true);
    await this.load();
  }

  /**
   * "I've confirmed it" (T2c, E18): the account was confirmed on the page its emailed link opened, which
   * signs the person in, perhaps in another tab of this browser. Reads the session and the invitation again,
   * so a signed-in person is offered to accept as themselves; until then the page asks the same.
   */
  protected async checkAgain(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    this.recheck.set(null);
    try {
      await this.auth.initialize(true);
      await this.load({ quiet: true });
    } finally {
      this.checking.set(false);
    }

    if (this.invitation()?.requiresEmailConfirmation && !this.signedInUser()) {
      // Still the same branch: say so in its own line, which takes focus.
      this.recheck.set(
        this.error() ??
          $localize`It isn’t confirmed yet. Open the link in the email, or send it again.`,
      );
      this.focusAfterRender(this.recheckLine);
    } else {
      // Another branch: focus starts again from the page's heading, above what it now says.
      this.focusAfterRender(this.title);
    }
  }

  /** What is about to be said renders on the next change detection; focus waits for it. */
  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }

  private clearCredentials(): void {
    this.accountForm.controls.password.reset('');
  }
}
