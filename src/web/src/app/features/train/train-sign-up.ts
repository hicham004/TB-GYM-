import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  PLATFORM_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { RegisterTraineeRequest, TraineeRegistrationResponse } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { FormAttempt } from '../../core/forms/form-attempt';
import { dayInZone } from '../../core/i18n/house-dates';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { WebsiteSettingsStore } from '../../core/website/website-settings';
import { Button, ButtonLink } from '../../ui/button';
import { type DateInputMissing, type DateInputStatus, DateInput } from '../../ui/date-input';
import { Control, Field } from '../../ui/field';
import { HouseWhatsApp, whatsAppMessages } from '../account/house-whatsapp';
import { AuthFrame } from '../auth/auth-frame';
import { newEmailAddress, newEmailReasons } from '../auth/auth-reasons';
import { ConfirmationLinkResend } from '../auth/confirmation-link-resend';
import { LegalAcceptance } from '../legal/legal-acceptance';
import { LegalApi } from '../legal/legal-api';
import { LegalChoices } from '../legal/legal.models';
import { TrainApi } from './train-api';
import {
  ageSentence,
  birthDateReasons,
  birthHelpSentence,
  CLOSED_SIGN_UP,
  fullSentence,
  houseMembership,
  refusalSentence,
  type TrainField,
  trainRefusal,
  type TrainSignUp,
} from './train.models';

/** The server refuses a form sent within three seconds of its stamp (WEB-002, CLI-024). */
const MINIMUM_FORM_MS = 3000;

/** Sign-up stopped being open while the form was on screen; the page has already changed state. */
class SignUpNoLongerOpen extends Error {}

/**
 * `/train/sign-up` (notes plan N9a2): the form on the model of the coach's registration. A visitor
 * gives a name, an email and a date of birth, and nothing more: the password and the documents are
 * chosen on the confirm page, once the mailbox is proven (trainee fix plan T2b, L1). The server answers
 * every address alike, so the page says one thing whatever it did. Someone signed in signs up with the
 * account they have, ticking the documents here, and joins at once (decision 34). Each refusal of
 * N9a1's API is said in words, and one that closes or fills sign-up turns the page into what `/train`
 * says then. Once sent, "Check your email." says where the link went and for how long it works, lets a wrong address
 * be fixed and rests "Send it again" two minutes; the page's address gains `?sent=1`, which holds no address, so a
 * reload still says a link was sent (CX07b). Last on it, once the status read names TB Gym's WhatsApp, "Still nothing
 * after 5 minutes? WhatsApp us at …" (CX30).
 */
@Component({
  selector: 'app-train-sign-up',
  imports: [
    AuthFrame,
    Button,
    ButtonLink,
    ConfirmationLinkResend,
    Control,
    DateInput,
    Field,
    HouseWhatsApp,
    LegalAcceptance,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './train-sign-up.html',
  styleUrls: ['../auth/auth.scss', './train.scss'],
})
export class TrainSignUpPage {
  private readonly api = inject(TrainApi);
  private readonly legalApi = inject(LegalApi);
  private readonly auth = inject(AuthStore);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly answer = viewChild<ElementRef<HTMLElement>>('answer');
  private readonly firstNameBox = viewChild<ElementRef<HTMLInputElement>>('firstNameBox');
  private readonly emailBox = viewChild<ElementRef<HTMLInputElement>>('emailBox');
  private stampedAt = 0;
  /** The summary's sentence a field refusal put there, which goes once no field message is left (V11). */
  private fieldSummary: string | null = null;

  protected readonly attempt = new FormAttempt();
  protected readonly state = signal<'loading' | 'failed' | 'ready'>('loading');
  protected readonly reading = signal(false);
  protected readonly signUp = signal<TrainSignUp | null>(null);
  protected readonly submitting = signal(false);
  protected readonly signingOut = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The next step a refusal names: signing in, signing out, or Today. */
  protected readonly next = signal<'sign-in' | 'sign-out' | 'today' | null>(null);
  protected readonly registration = signal<TraineeRegistrationResponse | null>(null);
  /**
   * Opened with `?sent=1` and nothing in memory, as after a reload of "Check your email" (CX07b): a link was sent to
   * an address the page no longer holds, since nothing is kept in the browser.
   */
  protected readonly sentEarlier = signal(this.route.snapshot.queryParamMap.get('sent') === '1');
  /**
   * TB Gym's WhatsApp on "Check your email." (CX30, L145), from the status read the form already makes: while
   * sign-up is open or full and the number is set; none while closed or when the read failed.
   */
  protected readonly contact = computed(() => this.signUp()?.contact ?? null);
  /** The chat opens on the link that hasn't come (CX30). */
  protected readonly noEmailMessage = whatsAppMessages.noEmail();
  /** "Check your email.": the answer to this page's own form, or the same after a reload. A visitor's alone. */
  protected readonly checkEmail = computed(
    () =>
      !this.signedIn() &&
      (this.registration()?.emailAvailable === true ||
        (this.registration() === null && this.sentEarlier())),
  );
  /** The server's own messages under a field, kept until that field changes. */
  protected readonly serverErrors = signal<Partial<Record<TrainField, readonly string[]>>>({});
  /** The honeypot's value, outside the form: a person never sees or reaches it. */
  protected readonly website = signal('');
  protected readonly birthDate = signal('');
  protected readonly birthStatus = signal<DateInputStatus>('empty');
  /** Which part of the date of birth is lacking, so the form can name it (CX07a). */
  protected readonly birthMissing = signal<DateInputMissing | null>(null);
  protected readonly birthLabel = $localize`Date of birth`;
  /** The house's age before anything is sent (T4), in the words a refusal would use. */
  protected readonly birthHelp = computed(() =>
    birthHelpSentence(this.signUp()?.minimumAge ?? null),
  );

  /** A session that ended by itself is a visitor's to the server, so the page treats it as one. */
  protected readonly signedIn = computed(() => this.auth.user() !== null && !this.auth.ended());
  protected readonly accountEmail = computed(() => this.auth.user()?.email ?? '');
  protected readonly full = computed(() =>
    fullSentence(this.signUp()?.opensAgainOn ?? null, this.locale),
  );
  /**
   * The documents in force for a trainee (CLI-010), none while none is published. Asked only of someone
   * signed in, who joins at once; a visitor accepts them on the confirm page (T2b).
   */
  protected readonly legal = new LegalChoices(() => this.legalApi.toAccept('Trainee'));
  protected readonly form = this.formBuilder.nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(100)]],
    lastName: ['', [Validators.required, Validators.maxLength(100)]],
    // A new account's address (CX07a): a domain with a dot, as the server's rule asks.
    email: ['', [Validators.required, Validators.email, newEmailAddress]],
  });

  constructor() {
    // A form page is never listed by search engines, open or not.
    const meta = inject(Meta);
    if (meta.getTag('name="robots"') === null) {
      const robots = meta.addTag({ name: 'robots', content: 'noindex' });
      this.destroyRef.onDestroy(() => robots?.remove());
    }
    // Signed in, the account's own email is sent: that field steps aside.
    effect(() => {
      const signedIn = this.signedIn();
      untracked(() => {
        const control = this.form.controls.email;
        if (signedIn) control.disable({ emitEvent: false });
        else control.enable({ emitEvent: false });
      });
    });
    for (const name of ['firstName', 'lastName', 'email'] as const) {
      this.form.controls[name].valueChanges
        .pipe(takeUntilDestroyed())
        .subscribe(() => this.forget(name));
    }
    void this.load();
    // The visit's one count (CX23b, WEB-003), a visitor's alone, decided once when the page opens and the
    // session has answered: "Sign out and continue" later makes a visitor of someone here, and adds none.
    // Only the page's path and campaign tags are sent, never `?sent=1`. Never in a server render.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const settings = inject(WebsiteSettingsStore);
      const analytics = inject(WebsiteAnalytics);
      afterNextRender(() => {
        void this.auth.initialize().then(() => {
          if (this.destroyRef.destroyed || this.auth.user() !== null) return;
          void settings.load();
          analytics.pageview(this.destroyRef);
        });
      });
    }
  }

  protected async load(): Promise<void> {
    this.reading.set(true);
    try {
      const signUp = await firstValueFrom(this.api.status());
      if (this.destroyRef.destroyed) return;
      this.stampedAt = Date.now();
      this.signUp.set(signUp);
      // ?sent=1 speaks to a visitor whose form just went. Someone signed in gets their own form, and keeps it if the
      // session later ends here: the flag goes, so the page never claims a link this form did not send.
      if (this.signedIn() && this.sentEarlier()) {
        this.sentEarlier.set(false);
        void this.markSent(false);
      }
      if (signUp.status === 'Open' && signUp.caller !== 'Joined' && this.signedIn()) {
        await this.legal.load();
      }
      this.state.set('ready');
    } catch {
      if (!this.destroyRef.destroyed && this.signUp() === null) this.state.set('failed');
    } finally {
      this.reading.set(false);
    }
  }

  protected firstNameReasons(): string[] {
    return this.nameReasons('firstName', $localize`Enter your first name.`);
  }

  protected lastNameReasons(): string[] {
    return this.nameReasons('lastName', $localize`Enter your last name.`);
  }

  protected emailReasons(): string[] {
    return newEmailReasons(this.form.controls.email);
  }

  protected birthReasons(): string[] {
    const zone = this.signUp()?.timeZoneId ?? null;
    return birthDateReasons(
      this.birthStatus(),
      this.birthDate(),
      dayInZone(new Date(), zone),
      this.birthMissing(),
    );
  }

  protected formReasons(): string[] {
    return [
      ...this.firstNameReasons(),
      ...this.lastNameReasons(),
      ...this.emailReasons(),
      ...this.birthReasons(),
      ...(this.signedIn() ? this.legal.missing() : []),
    ];
  }

  /** A field's messages on screen: the page's own once earned, else what the server said of it. */
  protected shown(field: TrainField, messages: readonly string[]): readonly string[] | null {
    if (this.attempt.shows(field, messages)) return messages;
    const server = this.serverErrors()[field];
    return server && server.length > 0 ? server : null;
  }

  protected setBirthDate(value: string): void {
    this.birthDate.set(value);
    this.forget('birthDate');
  }

  protected setWebsite(event: Event): void {
    this.website.set((event.target as HTMLInputElement).value);
  }

  protected async submit(): Promise<void> {
    const signUp = this.signUp();
    if (!signUp || signUp.status !== 'Open' || this.submitting()) return;
    if (this.formReasons().length > 0) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.focus(this.summary);
      return;
    }

    const signedIn = this.signedIn();
    const value = this.form.getRawValue();

    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    this.next.set(null);
    this.serverErrors.set({});
    this.fieldSummary = null;
    const before = new Set(this.tenants.memberships().map((membership) => membership.tenantId));
    try {
      const result = await this.send(
        {
          firstName: value.firstName,
          lastName: value.lastName,
          email: signedIn ? this.accountEmail() : value.email,
          birthDate: this.birthDate(),
          website: this.website(),
          legalDocumentIds: signedIn ? this.legal.ids() : null,
        },
        true,
      );
      // Left meanwhile (a retry waits up to three seconds): nothing more is shown or opened.
      if (this.destroyRef.destroyed) return;
      if (result.joined) {
        await this.openTheHouse(before);
        return;
      }
      // Sent as the account signed in, answered as a visitor's: the server saw no session, so nothing was
      // signed up (an account's own email stores nothing). The page says so instead of "Check your email".
      if (signedIn) {
        await this.sessionEnded();
        this.focus(this.summary);
        return;
      }
      this.registration.set(result);
      this.focus(this.answer);
      // The answer outlives a reload, without the address (CX07b): the history entry is replaced, not added.
      if (result.emailAvailable) void this.markSent(true);
    } catch (error) {
      if (!this.destroyRef.destroyed) await this.explain(error);
    } finally {
      this.submitting.set(false);
    }
  }

  /**
   * "Wrong address? Fix it" (CX07b): back to the form with everything typed kept, ready to send again, but for the
   * trap box, emptied. After a reload nothing was kept, so the form is empty. Focus goes to the box most likely wrong.
   */
  protected async fixIt(): Promise<void> {
    const kept = this.registration() !== null;
    this.registration.set(null);
    this.sentEarlier.set(false);
    this.website.set('');
    this.error.set(null);
    this.next.set(null);
    this.attempt.reset();
    await this.markSent(false);
    if (!this.destroyRef.destroyed) this.focus(kept ? this.emailBox : this.firstNameBox);
  }

  /** Adds or removes `?sent=1` in place: Back still leaves the page, as before the form was sent. */
  private async markSent(sent: boolean): Promise<void> {
    if (this.destroyRef.destroyed) return;
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sent: sent ? '1' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Signed in with another account than the one meant: sign out and stay, as a visitor now. */
  protected async signOut(): Promise<void> {
    this.signingOut.set(true);
    try {
      await this.auth.logout();
    } catch {
      // A session the server already dropped is what this button was for; the read below says.
    } finally {
      this.signingOut.set(false);
    }
    await this.auth.initialize(true);
    this.error.set(null);
    this.next.set(null);
    await this.load();
  }

  /**
   * One post, and at most one more: sent too soon, it waits out the rest of the minimum and tries
   * again; sent with a stamp the server no longer takes, it reads a fresh one and tries again.
   */
  private async send(
    request: Omit<RegisterTraineeRequest, 'formStamp'>,
    mayRetry: boolean,
  ): Promise<TraineeRegistrationResponse> {
    await this.csrf.refresh();
    try {
      return await firstValueFrom(
        this.api.register({ ...request, formStamp: this.signUp()?.formStamp ?? null }),
      );
    } catch (error) {
      const kind = trainRefusal(error).kind;
      if (!mayRetry || (kind !== 'too-fast' && kind !== 'stamp')) throw error;
      if (kind === 'stamp') await this.freshStamp();
      await this.waitOutTheMinimum();
      // Nothing was stored for the refused post, so a page left meanwhile sends no second one.
      if (this.destroyRef.destroyed) throw error;
      return this.send(request, false);
    }
  }

  private async freshStamp(): Promise<void> {
    const signUp = await firstValueFrom(this.api.status());
    this.stampedAt = Date.now();
    this.signUp.set(signUp);
    if (signUp.status !== 'Open' || signUp.caller === 'Joined') throw new SignUpNoLongerOpen();
  }

  private async waitOutTheMinimum(): Promise<void> {
    const remaining = MINIMUM_FORM_MS + 200 - (Date.now() - this.stampedAt);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  }

  private async explain(error: unknown): Promise<void> {
    if (error instanceof SignUpNoLongerOpen) {
      this.focus(this.answer);
      return;
    }
    const refusal = trainRefusal(error);
    switch (refusal.kind) {
      case 'closed':
        this.signUp.set(CLOSED_SIGN_UP);
        this.focus(this.answer);
        return;
      case 'full':
        this.signUp.update((signUp) =>
          signUp
            ? { ...signUp, status: 'Full', opensAgainOn: refusal.opensAgainOn, formStamp: null }
            : signUp,
        );
        this.focus(this.answer);
        return;
      case 'legal':
        // A document was published or replaced while the page was open: the ones in force now.
        this.error.set(await this.legal.refused());
        break;
      case 'age':
        this.serverErrors.set({ birthDate: [ageSentence(refusal.minimumAge)] });
        this.error.set(refusalSentence(refusal, this.locale));
        this.fieldSummary = this.error();
        break;
      case 'fields':
        if (this.signedIn() && refusal.errors.email) {
          await this.sessionEnded();
          break;
        }
        this.serverErrors.set(refusal.errors);
        this.error.set(refusalSentence(refusal, this.locale));
        this.fieldSummary = this.error();
        break;
      case 'wrong-account':
        this.next.set('sign-out');
        this.error.set(refusalSentence(refusal, this.locale));
        break;
      case 'already-joined':
        this.next.set('today');
        this.error.set(refusalSentence(refusal, this.locale));
        break;
      case 'other':
        this.error.set(
          apiErrorMessage(
            error,
            this.signedIn()
              ? $localize`You couldn’t be signed up. Try again.`
              : $localize`Your account could not be created. Try again.`,
          ),
        );
        break;
      default:
        this.error.set(refusalSentence(refusal, this.locale));
    }
    this.focus(this.summary);
  }

  /**
   * The signed-in form asks for no email, so a refusal of it, or a visitor's answer, means the server saw
   * no session: it ended on its own (a password changed elsewhere, the session ran out). The session is
   * read again and, signed out, the page becomes a visitor's, keeping the names and date of birth typed.
   */
  private async sessionEnded(): Promise<void> {
    await this.auth.initialize(true);
    await this.load();
    if (this.signedIn()) {
      this.error.set($localize`You couldn’t be signed up. Try again.`);
      return;
    }
    this.next.set('sign-in');
    this.error.set(
      $localize`You were signed out, so this form now creates a new account. To sign up with the account you have, sign in again.`,
    );
  }

  /**
   * Today in TB Gym's own space, chosen first: someone who is also a coach's client (decision 34) may have
   * that space selected. A click meant for a new tab is the browser's.
   */
  protected async openToday(event: MouseEvent): Promise<void> {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    try {
      if (!houseMembership(this.tenants.memberships())) await this.tenants.load();
    } catch {
      // Today opens in the space already chosen.
    }
    const house = houseMembership(this.tenants.memberships());
    if (house) this.tenants.select(house.tenantId);
    await this.router.navigateByUrl('/');
  }

  /**
   * Joined at once with the account signed in: Today opens in TB Gym's space, which the membership
   * list holds now and did not before (the answer names no workspace).
   */
  private async openTheHouse(before: ReadonlySet<string>): Promise<void> {
    try {
      await this.tenants.load();
      const clients = this.tenants
        .memberships()
        .filter((membership) => membership.role === 'Client');
      const joined = clients.filter((membership) => !before.has(membership.tenantId));
      // The house as the server marks it (T3, never by its name: a coach's space may carry it); a new
      // membership without the mark only when the list before was read (or holds one space), so an unread
      // list never sends the person to a coach's space they were in.
      const house =
        houseMembership(joined) ??
        (before.size > 0 || clients.length === 1 ? joined[0] : undefined);
      if (house) this.tenants.select(house.tenantId);
    } catch {
      // Today reads the memberships again on its own; the person has joined either way.
    }
    await this.router.navigateByUrl('/');
  }

  private nameReasons(field: 'firstName' | 'lastName', required: string): string[] {
    // Spaces alone are no name: the server refuses them too.
    const control = this.form.controls[field];
    if (control.value.trim() === '') return [required];
    return control.hasError('maxlength') ? [$localize`Use 100 characters or fewer.`] : [];
  }

  private forget(field: TrainField): void {
    if (this.serverErrors()[field] === undefined) return;
    const rest = { ...this.serverErrors() };
    delete rest[field];
    this.serverErrors.set(rest);
    // The last field the server refused is corrected: its sentence leaves the summary too, and only it.
    if (
      Object.keys(rest).length === 0 &&
      this.error() !== null &&
      this.error() === this.fieldSummary
    ) {
      this.error.set(null);
      this.fieldSummary = null;
    }
  }

  // What is about to be said renders on the next change detection; focus waits for it.
  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
