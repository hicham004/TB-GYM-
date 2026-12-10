import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OwnNumbersView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Skeleton } from '../../ui/skeleton';
import { Fasting } from '../fasting/fasting';
import { BodyDataConsentApi } from '../progress/body-data-consent-api';
import { EntrySheets } from '../progress/entry-sheets';
import type { Audience } from '../progress/progress-entries.models';
import { BODY_DATA_CONSENT_REQUIRED } from '../progress/progress-entries.models';
import { FoodApi } from './food-api';
import { mealPlanTargetLines, numbersSection } from './food-numbers.models';
import { FoodOwnNumber } from './food-own-number';
import { decimal, type FoodDay } from './food-page.models';
import { FoodTargetSetup } from './food-target-setup';

type NumbersLoad = 'loading' | 'ready' | 'failed';

/**
 * "Your numbers." on Food (the trainee fix plan's CX17b2; NUT-017, NUT-018), for Pro and Max while numbers show: protein
 * first, the day's calories as one number against the day's target, the guard's and the week's sentences with Get help,
 * how the target was worked out, Change your answers and Use my own number; with no target, the set-up's card. On a day
 * a Max meal plan covers, that plan's own targets alone, since the coach's numbers win (AGENTS.md). It sends the week's
 * check once when the read says it is due (CX39b's L122). Every number is the server's; nothing red, no percent.
 * Presentation only: the server decides who may read and write, and what any target is.
 */
@Component({
  selector: 'app-food-numbers',
  imports: [
    Button,
    EntrySheets,
    FoodOwnNumber,
    FoodTargetSetup,
    RouterLink,
    Skeleton,
    UiConfirm,
    UiDisclosure,
    UiDisclosureContent,
  ],
  templateUrl: './food-numbers.html',
  styleUrl: './food-numbers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoodNumbers extends GuardedSheets {
  private readonly api = inject(FoodApi);
  private readonly consent = inject(BodyDataConsentApi);
  private readonly csrf = inject(CsrfService);
  private readonly auth = inject(AuthStore);
  private readonly fasting = inject(Fasting);
  private readonly selves = inject(ClientSelfStore);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly setupSheet = viewChild.required<TemplateRef<unknown>>('setupSheet');
  private readonly ownSheet = viewChild.required<TemplateRef<unknown>>('ownSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmDialog');
  private readonly entrySheets = viewChild(EntrySheets);

  /** Food's day as the calorie log's read gives it: its totals and its target. */
  readonly day = input.required<FoodDay>();
  /** A target was set or moved: the page reads the day again, whose target it shows. */
  readonly changed = output<void>();

  protected readonly loadingLabel = $localize`Loading your numbers…`;
  protected readonly state = signal<NumbersLoad>('loading');
  protected readonly numbers = signal<OwnNumbersView | null>(null);
  /** The body-data yes is due: read only while the target read lists the weigh-in missing. */
  protected readonly consentDue = signal(false);
  protected readonly weightUnit = this.auth.weightUnit;
  /** Progress's sheets, for Log your weight: the person's own, in their voice. */
  protected readonly audience = computed<Audience>(() => ({
    coach: false,
    firstName: null,
    locale: this.locale,
    voice: this.selves.voice(),
  }));

  /** A write landed and the day is read again: until it arrives, the reply's target stands in for the day's. */
  private readonly awaitingDay = signal(false);
  /** The week's check is sent at most once while this section is shown. */
  private weekSent = false;

  /** A day a Max meal plan covers: its own targets, or none where the read sent none; undefined on any other day. */
  protected readonly mealPlanLines = computed(() => {
    const day = this.day();
    if (!day.mealPlanDay) return undefined;
    const target = day.target;
    return target?.fromMealPlan
      ? mealPlanTargetLines(target.calories, target.protein, this.locale)
      : null;
  });

  /**
   * "I'm fasting" on this phone (CX38a): the target keeps its number and guards, and a line under it splits it between
   * iftar and suhoor (CX38b item 3, L140); the goal's words already go through `goalWords`.
   */
  protected readonly fastingOn = computed(() => this.fasting.on());

  protected readonly section = computed(() => {
    const numbers = this.numbers();
    const target = numbers?.target;
    if (!numbers || !target) return null;
    const day = this.day();
    const fromDay = !this.awaitingDay() && day.target !== null && !day.target.fromMealPlan;
    return numbersSection(
      numbers,
      {
        today: day.today,
        weekStart: day.weekStart,
        eatenCalories: day.eatenCalories,
        eatenProtein: day.eatenProtein,
        calories: fromDay ? day.target!.calories : (decimal(target.shownCalories) ?? 0),
        protein: fromDay ? day.target!.protein : decimal(target.proteinGrams),
      },
      this.weightUnit(),
      this.fasting.on(),
      this.locale,
    );
  });

  constructor() {
    super();
    let readFor: string | null = null;
    effect(() => {
      const day = this.day();
      untracked(() => {
        this.awaitingDay.set(false);
        // A meal plan's day reads no target of the app's; a day that has turned reads it again.
        if (day.mealPlanDay || readFor === day.today) return;
        readFor = day.today;
        void this.read();
      });
    });
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /** Reads the numbers: the skeleton at first, quietly once shown (a failure keeps what is shown). */
  async read(): Promise<void> {
    await this.scope.run('read', async (owner) => {
      if (this.numbers() === null) this.state.set('loading');
      try {
        const view = await owner.wait(this.api.target());
        this.numbers.set(view);
        this.state.set('ready');
        void this.readConsent(view);
        void this.weekIfDue(view);
      } catch {
        if (!owner.current) return;
        if (this.numbers() === null) this.state.set('failed');
      }
    });
  }

  protected openSetup(): void {
    if (this.numbers() === null) return;
    this.show(this.setupSheet(), $localize`Your daily target`);
  }

  protected openOwn(): void {
    if (this.section() === null) return;
    this.show(this.ownSheet(), $localize`Your own number`);
  }

  protected worked(view: OwnNumbersView, sheet: Closable): void {
    this.landed(view, sheet, $localize`Your target is ready.`);
  }

  protected chosen(view: OwnNumbersView, sheet: Closable): void {
    this.landed(view, sheet, $localize`Your own number is in use.`);
  }

  /** Log your weight: Progress's own sheet, over Food and the set-up, asking the body-data yes when it is due. */
  protected logWeight(): void {
    this.entrySheets()?.logWeight();
  }

  /** A weigh-in was kept: the read gives it to the set-up, which stays open beneath. */
  protected weightLogged(): void {
    void this.read();
  }

  /** A write was refused for a reason the numbers explain: read them, and the day, again. */
  protected stale(): void {
    void this.read();
    this.changed.emit();
  }

  /** The sheet's reply is drawn as the server sent it; the day is read again for its target. */
  private landed(view: OwnNumbersView, sheet: Closable, message: string): void {
    this.numbers.set(view);
    this.state.set('ready');
    this.awaitingDay.set(true);
    this.done(sheet, message);
    this.changed.emit();
    this.focus('#food-numbers-heading');
  }

  /**
   * The week's check (CX39b), sent once when the read says it is due, with a fresh antiforgery token. Its answer draws
   * the latest check; a failure keeps what is shown. A 409 for want of the body-data yes reads the target again and asks
   * nothing: the check is Food's own call, not the person's, and the read then says no week is due.
   */
  private async weekIfDue(view: OwnNumbersView): Promise<void> {
    if (view.weeklyCheckDue !== true || this.weekSent) return;
    this.weekSent = true;
    await this.scope.run('week', async (owner) => {
      try {
        await owner.wait(this.csrf.refresh());
        const answer = await owner.wait(this.api.weeklyCheck());
        this.numbers.set(answer);
        this.awaitingDay.set(true);
        this.changed.emit();
      } catch (error) {
        if (!owner.current) return;
        if (
          error instanceof HttpErrorResponse &&
          error.status === 409 &&
          (error.error as { code?: string } | null)?.code === BODY_DATA_CONSENT_REQUIRED
        ) {
          void this.read();
        }
      }
    });
  }

  /** Whether the yes is due, asked only while the weigh-in is missing (Progress's sheets keep their own read). */
  private async readConsent(view: OwnNumbersView): Promise<void> {
    if (!view.missing.includes('WeighIn')) {
      this.consentDue.set(false);
      return;
    }
    await this.scope.run('consent', async (owner) => {
      try {
        const read = await owner.wait(this.consent.read());
        this.consentDue.set(read.due);
      } catch {
        if (owner.current) this.consentDue.set(false);
      }
    });
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
