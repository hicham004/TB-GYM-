import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { RegistrationResponse } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { FormAttempt } from '../../core/forms/form-attempt';
import {
  chosenCurrency,
  type CurrencyChoice,
  currencyName,
  currencyReasons,
} from '../../core/i18n/currencies';
import { deviceTimeZoneId } from '../../core/i18n/time-zones';
import { CsrfService } from '../../core/security/csrf.service';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { WebsiteSettingsStore } from '../../core/website/website-settings';
import { Button, ButtonLink } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { type SegmentOption, SegmentedControl } from '../../ui/segmented-control';
import { TimeZoneField } from '../../ui/time-zone-field';
import { AuthFrame } from './auth-frame';
import { newEmailAddress, newEmailReasons } from './auth-reasons';
import { ConfirmationLinkResend } from './confirmation-link-resend';

/** The zone a new coaching space starts in when the device cannot say its own. */
const FALLBACK_TIME_ZONE = 'Asia/Beirut';

@Component({
  selector: 'app-register-coach',
  imports: [
    AuthFrame,
    Button,
    ButtonLink,
    ConfirmationLinkResend,
    Control,
    Field,
    ReactiveFormsModule,
    RouterLink,
    SegmentedControl,
    TimeZoneField,
  ],
  templateUrl: './register-coach.html',
  styleUrl: './auth.scss',
})
/**
 * A coach's registration (trainee fix plan T2c, D19): the name, the coaching space's name, the email and
 * the region, and nothing that lets a person in. The password and the documents in force for an owner are
 * chosen on the page the emailed link opens, once the mailbox is proven (L1). The server answers every
 * address alike, so the page has one answer: check your email, with "Send the link again" beside it.
 */
export class RegisterCoach {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly answer = viewChild<ElementRef<HTMLElement>>('answer');

  protected readonly attempt = new FormAttempt();

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly registration = signal<RegistrationResponse | null>(null);
  protected readonly form = this.formBuilder.nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(200)]],
    // A new account's address (CX07a, the owner's D19): a domain with a dot, as the server's rule asks.
    email: ['', [Validators.required, Validators.email, newEmailAddress]],
    workspaceName: ['', [Validators.required, Validators.maxLength(200)]],
  });

  /**
   * The region is chosen as Settings › Name and region chooses it (audit AUTH-5): the time zone by
   * city in a sheet, starting from this device's, and the currency in one tap or by its code.
   */
  protected readonly timeZoneId = signal(deviceTimeZoneId() ?? FALLBACK_TIME_ZONE);
  protected readonly currencyChoice = signal<CurrencyChoice>('USD');
  protected readonly otherCurrency = signal('');
  protected readonly currencyOptions: readonly SegmentOption[] = [
    { value: 'USD', label: $localize`US dollar` },
    { value: 'LBP', label: $localize`Lebanese pound` },
    { value: 'other', label: $localize`Another` },
  ];
  protected readonly currencyLine = computed(() => {
    if (currencyReasons(this.currencyChoice(), this.otherCurrency()).length > 0) return '';
    const code = chosenCurrency(this.currencyChoice(), this.otherCurrency());
    return $localize`New plans are priced in ${currencyName(code, this.locale)}:currency: (${code}:code:). You can change it later in Settings.`;
  });

  protected displayNameReasons(): string[] {
    const control = this.form.controls.displayName;
    if (control.hasError('required')) return [$localize`Enter your name.`];
    return control.hasError('maxlength') ? [$localize`Use 200 characters or fewer.`] : [];
  }

  protected workspaceNameReasons(): string[] {
    const control = this.form.controls.workspaceName;
    if (control.hasError('required')) return [$localize`Enter a name for your coaching space.`];
    return control.hasError('maxlength') ? [$localize`Use 200 characters or fewer.`] : [];
  }

  protected emailReasons(): string[] {
    return newEmailReasons(this.form.controls.email);
  }

  protected currencyReasons(): readonly string[] {
    return currencyReasons(this.currencyChoice(), this.otherCurrency());
  }

  constructor() {
    // The website's settings, which name the analytics script, and the visit's one count (notes plan
    // N2: the sign-up page counts as What changed does) are a visitor's alone, decided once the
    // session has answered. Only the page's path and its campaign tags are ever sent.
    const auth = inject(AuthStore);
    const settings = inject(WebsiteSettingsStore);
    const analytics = inject(WebsiteAnalytics);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      void auth.initialize().then(() => {
        if (destroyRef.destroyed || auth.user() !== null) return;
        void settings.load();
        analytics.pageview(destroyRef);
      });
    });
  }

  protected formReasons(): string[] {
    return [
      ...this.displayNameReasons(),
      ...this.workspaceNameReasons(),
      ...this.emailReasons(),
      ...this.currencyReasons(),
    ];
  }

  protected setCurrency(value: string): void {
    this.currencyChoice.set(value as CurrencyChoice);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.currencyReasons().length > 0) {
      this.form.markAllAsTouched();
      this.attempt.attempt();
      this.summary()?.nativeElement.focus();
      return;
    }

    const value = this.form.getRawValue();
    this.attempt.reset();
    this.submitting.set(true);
    this.error.set(null);
    try {
      await this.csrf.refresh();
      this.registration.set(
        await firstValueFrom(
          this.api.registerCoach({
            displayName: value.displayName,
            email: value.email,
            workspaceName: value.workspaceName,
            timeZoneId: this.timeZoneId(),
            // Emails and invitations exist in English only for now, as the page says.
            defaultCulture: 'en-LB',
            defaultCurrencyCode: chosenCurrency(this.currencyChoice(), this.otherCurrency()),
            weekStartsOn: 'Monday',
          }),
        ),
      );
      // The answer replaces the form; focus follows it, so the next words read are the answer's.
      afterNextRender(() => this.answer()?.nativeElement.focus(), { injector: this.injector });
    } catch (error) {
      this.error.set(apiErrorMessage(error, $localize`Your coaching space could not be created.`));
      this.summary()?.nativeElement.focus();
    } finally {
      this.submitting.set(false);
    }
  }
}
