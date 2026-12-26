import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  FoodLogDayView,
  HouseMealPlanShelfView,
  HouseMealPlanStoppedView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { foodClosedMessage } from '../../core/client-self/closed-words';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { Skeleton } from '../../ui/skeleton';
import { HousePlansApi } from '../account/house-plans-api';
import { Fasting } from '../fasting/fasting';
import type { HousePlans } from '../account/house-plans.models';
import { FoodAddSheet } from './food-add-sheet';
import { FoodApi } from './food-api';
import { FoodNumbers } from './food-numbers';
import { FoodPlanStopSheet } from './food-plan-stop-sheet';
import { FoodPlansApi } from './food-plans-api';
import { mealPlanCard, type StopPlan } from './food-plans.models';
import {
  dayWords,
  decimal,
  FOOD_CHECK,
  FOOD_CHECK_NONE,
  type FoodDay,
  type FoodEntryRow,
  foodCheckWords,
  foodDoors,
  foodShows,
  toFoodDay,
} from './food-page.models';
import { PlateGuide } from './plate-guide';

/** A page away for a minute or more reads its day again when it is shown (CX17b1 item 11). */
const AWAY_MS = 60_000;

type FoodLoad = 'loading' | 'ready' | 'failed' | 'closed';

/**
 * Food (`/food`; the trainee fix plan's CX17b1, NUT-016): a trainee of TB Gym's own space logs what they ate, under the
 * owner's food ladder of 3 December 2026: calories on every tier, protein, carbs and fat on Pro and Max with a daily
 * target of the app's own (CX17b2's `FoodNumbers`) and the plate guide (CX17c's `PlateGuide`, deferred), and on Max the
 * meal plan beside it. No number shows before this phone holds an answer to the check, nor while numbers are off
 * (NUT-017). Nothing on it is ever red, and nothing from it reaches a log, analytics or a notice. Presentation only:
 * the server decides who may read and write, and every number is its own.
 */
@Component({
  selector: 'app-food-page',
  imports: [
    Button,
    ButtonLink,
    FoodAddSheet,
    FoodNumbers,
    FoodPlanStopSheet,
    PlateGuide,
    RouterLink,
    Skeleton,
    UiConfirm,
  ],
  templateUrl: './food-page.html',
  styleUrl: './food-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoodPage extends GuardedSheets {
  private readonly api = inject(FoodApi);
  private readonly plansApi = inject(FoodPlansApi);
  private readonly csrf = inject(CsrfService);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly selves = inject(ClientSelfStore);
  private readonly access = inject(ClientAccessStore);
  private readonly fasting = inject(Fasting);
  private readonly housePlans = inject(HousePlansApi);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly addSheet = viewChild.required<TemplateRef<unknown>>('addSheet');
  private readonly stopSheet = viewChild.required<TemplateRef<unknown>>('stopSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmDialog');

  protected readonly loadingLabel = $localize`Loading Food…`;
  protected readonly proName = houseTierName('ProPlus');
  protected readonly maxName = houseTierName('Max');

  protected readonly state = signal<FoodLoad>('loading');
  protected readonly day = signal<FoodDay | null>(null);
  /** This phone holds "None of these apply" for the account. */
  protected readonly checked = signal(false);
  /** "Show numbers" was tapped with no answer here: the check stands first. */
  protected readonly checking = signal(false);
  /** A change of numbers off on its way. */
  protected readonly switching = signal(false);
  /** The item a Remove is on its way for. */
  protected readonly removing = signal<string | null>(null);

  protected readonly showing = computed(() =>
    foodShows(this.day()?.numbersOff === true, this.checked(), this.checking()),
  );
  /** The check ends with "Your plate still works" where Food holds the plate guide (CX17c item 8). */
  protected readonly checkWords = computed(() => foodCheckWords(this.day()?.macrosShown === true));
  /**
   * Where the plate guide stands (CX17c item 1), for a reader whose log holds protein, carbs and fat (Pro and Max): first
   * while numbers are off, else after the day or after the check; never on Free.
   */
  protected readonly guideAt = computed<'first' | 'after' | null>(() => {
    if (this.day()?.macrosShown !== true) return null;
    return this.showing() === 'off' ? 'first' : 'after';
  });
  /**
   * Max's card (CX17b1 item 9): the reader's plan holds Nutrition, so its meal plan opens from here. A plan that holds
   * it paused or ended keeps the card, and Meals says why; one that never held it has none.
   */
  protected readonly mealPlanCard = computed(() => {
    const decision = this.access.decision('Nutrition');
    return decision !== null && decision.reason !== 'NoEntitlement';
  });
  /**
   * The shelf's read behind the card (MP4f): undefined until it is asked, null when it failed, which leaves the card as
   * MP4e drew it.
   */
  private readonly ownPlans = signal<HouseMealPlanShelfView | null | undefined>(undefined);
  /** What the card says of their meal plans: the one that runs, the one that ended last, or none (MP4f). */
  protected readonly planCard = computed(() => {
    const view = this.ownPlans();
    return view ? mealPlanCard(view, this.selves.voice() === 'max', this.locale) : null;
  });
  /** The plan the stop sheet is about: the running pick when it opened, kept fresh by a read of the same plan. */
  protected readonly stopping = signal<StopPlan | null>(null);
  /**
   * "I'm fasting" on this phone (CX38a): under Max's meal plan, a line that the coach does not see it (CX38b item 4),
   * since the switch is never sent. Max's voice alone: a trainee off Max never reads "your coach".
   */
  protected readonly fastingMealPlan = computed(
    () => this.fasting.on() && this.selves.voice() === 'max',
  );
  protected readonly closedWords = computed(() => foodClosedMessage(this.selves.voice()));
  /** The house's plans, read once for the doors' price and Max (CX17b1 item 8); null when they could not be read. */
  private readonly plans = signal<HousePlans | null>(null);
  /** The plans read has answered, or failed: the doors wait for it, so a price never arrives under the reader's eye. */
  private readonly plansAnswered = signal(false);
  /** Food's doors (CX17b1 item 8): on Free what Pro adds and its price, on Free and Pro the meal plan Max holds. */
  protected readonly doors = computed(() => {
    const day = this.day();
    if (day === null || !this.plansAnswered()) return null;
    return foodDoors(this.selves.voice(), day.macrosShown, this.plans(), this.locale);
  });

  /** Each Remove's key, kept until it lands, so a retry of the same tap removes once. */
  private readonly removeKeys = new Map<string, string>();
  /** The browser's calendar day at the last read, for the beat that notices the day has moved on. */
  private readLocalDay = '';

  constructor() {
    super();
    this.checked.set(this.kept.read(this.accountId(), FOOD_CHECK) === FOOD_CHECK_NONE);
    void this.load();
    void this.readPlans();
    void this.fetchGuide();
    // The card's plans are read with the day (load); when the plan's access answers only after it, they are read then.
    effect(() => {
      if (!this.mealPlanCard() || this.state() !== 'ready') return;
      untracked(() => {
        if (this.ownPlans() === undefined) void this.readOwnPlans();
      });
    });
    afterNextRender(() => {
      const view = this.document.defaultView;
      let hiddenAt: number | null = null;
      const changed = () => {
        if (this.document.visibilityState === 'hidden') {
          hiddenAt = Date.now();
          return;
        }
        if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) void this.load(true);
        hiddenAt = null;
      };
      // The house's day is read from the server; the browser's calendar day turning is the sign to ask again.
      const beat = () => {
        if (this.document.visibilityState === 'visible' && localDay() !== this.readLocalDay) {
          void this.load(true);
        }
      };
      this.document.addEventListener('visibilitychange', changed);
      const timer = view?.setInterval(beat, AWAY_MS);
      this.destroyRef.onDestroy(() => {
        this.document.removeEventListener('visibilitychange', changed);
        if (timer !== undefined) view?.clearInterval(timer);
      });
    });
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /**
   * Reads the day: with the skeleton at first and on Try again, quietly when shown again (a failure keeps the page). While
   * the card shows, the shelf's read comes with it (MP4f), so the card is drawn whole; a quiet read that fails keeps it.
   */
  async load(quiet = false): Promise<void> {
    await this.scope.run('read', async (owner) => {
      if (!quiet) this.state.set('loading');
      const plans = this.mealPlanCard()
        ? this.plansApi.shelf().then(
            (view) => view,
            () => null,
          )
        : null;
      try {
        const view = await owner.wait(this.api.day());
        if (plans !== null) {
          const read = await owner.wait(plans);
          if (read !== null || !quiet) this.keepOwnPlans(read);
        }
        this.draw(view);
      } catch (error) {
        if (!owner.current) return;
        if (error instanceof HttpErrorResponse && error.status === 403) {
          this.day.set(null);
          this.state.set('closed');
          return;
        }
        if (quiet && this.day() !== null) return;
        this.state.set('failed');
      }
    });
  }

  /** The card's plans alone, when the plan's access answered after the day (a failure leaves MP4e's card). */
  private async readOwnPlans(): Promise<void> {
    await this.scope.run('own-plans', async (owner) => {
      const read = await owner.wait(
        this.plansApi.shelf().then(
          (view) => view,
          () => null,
        ),
      );
      this.keepOwnPlans(read);
    });
  }

  /** The card's plans as read; an open stop sheet takes the same plan's new version and day with them. */
  private keepOwnPlans(view: HouseMealPlanShelfView | null): void {
    this.ownPlans.set(view);
    const open = this.stopping();
    const fresh = this.planCard()?.stop ?? null;
    if (open !== null && fresh !== null && fresh.planId === open.planId) this.stopping.set(fresh);
  }

  // ---------- Stop (MP4f) ----------

  /** "Stop this plan" on the card: the stop sheet, titled "Stop {plan}". */
  protected openStop(plan: StopPlan): void {
    this.stopping.set(plan);
    this.show(
      this.stopSheet(),
      $localize`:Meal plans; the stop sheet's title:Stop ${plan.name}:plan:`,
    );
  }

  /** The stop sheet closed: stopped, the toast says so and the day and the card are read again; else nothing changed. */
  protected async stopClosed(
    stopped: HouseMealPlanStoppedView | null,
    sheet: Closable,
  ): Promise<void> {
    if (stopped === null) {
      await this.closeAsking(sheet);
      return;
    }
    this.done(sheet, $localize`:Meal plans; a stop's toast:${stopped.planName}:plan: stopped.`);
    await this.load(true);
    this.focus('#food-meal-plan');
  }

  /**
   * The house's plans for the doors, read once and only for a trainee whom Max does not coach (Max has no door); the
   * guard read the profile, so this asks no second time. A failure leaves Pro's price line as "With Pro" alone.
   */
  private async readPlans(): Promise<void> {
    await this.scope.run('plans', async (owner) => {
      const profile = await owner.wait(this.selves.read().catch(() => null));
      if (voiceOf(profile) !== 'trainee') return;
      try {
        this.plans.set(await owner.wait(firstValueFrom(this.housePlans.plans())));
      } catch {
        if (!owner.current) return;
        this.plans.set(null);
      }
      this.plansAnswered.set(true);
    });
  }

  /**
   * The plate guide's file is fetched while the day is read, for a profile on Pro or Max (CX17c), so the deferred guide
   * lands with the page rather than pushing it down; the read's `macrosShown` still decides whether it is drawn.
   */
  private async fetchGuide(): Promise<void> {
    const profile = await this.selves.read().catch(() => null);
    if (profile?.houseTier === 'ProPlus' || profile?.houseTier === 'Max') {
      await import('./plate-guide').catch(() => undefined);
    }
  }

  // ---------- the check and numbers off ----------

  protected noneApply(): void {
    this.kept.keep(this.accountId(), FOOD_CHECK, FOOD_CHECK_NONE);
    this.checked.set(true);
    // With numbers off the check stands, its button busy, until the server turns them on (setNumbers), so "Numbers are
    // off." never flashes between and the plate guide does not jump to the top and back (CX17c); a refusal keeps it.
    if (this.day()?.numbersOff === true) {
      void this.setNumbers(false);
      return;
    }
    this.checking.set(false);
    this.focus('#food-day-heading');
  }

  protected oneApplies(): void {
    this.kept.forget(this.accountId(), FOOD_CHECK);
    this.checked.set(false);
    this.checking.set(false);
    if (this.day()?.numbersOff !== true) void this.setNumbers(true);
    else this.focus('#food-off-heading');
  }

  protected hideNumbers(): void {
    void this.setNumbers(true);
  }

  protected showNumbers(): void {
    if (this.checked()) {
      void this.setNumbers(false);
      return;
    }
    this.checking.set(true);
    this.focus('#food-check-words');
  }

  /** One change of the person's numbers off, with the read's version; a stale one has the page read again. */
  private async setNumbers(numbersOff: boolean): Promise<void> {
    const day = this.day();
    if (day === null || this.switching()) return;
    await this.scope.run('numbers', async (owner) => {
      this.switching.set(true);
      try {
        await owner.wait(this.csrf.refresh());
        const answer = await owner.wait(this.api.numbers(numbersOff, day.numbersOffVersion));
        this.checking.set(false);
        const current = this.day();
        if (current !== null) {
          this.day.set({
            ...current,
            numbersOff: answer.numbersOff,
            numbersOffVersion: decimal(answer.numbersOffVersion),
          });
        }
        this.focus(answer.numbersOff ? '#food-off-heading' : '#food-day-heading');
      } catch (error) {
        if (!owner.current) return;
        if (error instanceof HttpErrorResponse && error.status === 409) void this.load(true);
        this.toast.show(
          apiErrorMessage(error, $localize`Your numbers couldn’t be changed. Please try again.`),
          { tone: 'error' },
        );
      } finally {
        if (owner.current) this.switching.set(false);
      }
    });
  }

  // ---------- the day ----------

  protected openAdd(): void {
    if (this.day() === null) return;
    this.show(this.addSheet(), $localize`Add food`);
  }

  protected added(event: { view: FoodLogDayView; date: string }, sheet: Closable): void {
    const day = this.day();
    this.done(
      sheet,
      day === null || event.date === day.today
        ? $localize`Added to today.`
        : $localize`Added to ${dayWords(event.date, day.today, this.locale)}:day:.`,
    );
    this.draw(event.view);
  }

  protected async remove(entry: FoodEntryRow): Promise<void> {
    if (this.removing() !== null) return;
    const key = this.removeKeys.get(entry.id) ?? crypto.randomUUID();
    this.removeKeys.set(entry.id, key);
    await this.scope.run('remove', async (owner) => {
      this.removing.set(entry.id);
      try {
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(this.api.remove(entry.id, key));
        this.removeKeys.delete(entry.id);
        this.draw(view);
        this.toast.show($localize`Removed ${entry.name}:food:.`, { tone: 'success' });
        this.focus('#food-day-heading');
      } catch (error) {
        if (!owner.current) return;
        if (error instanceof HttpErrorResponse && error.status === 409) void this.load(true);
        this.toast.show(
          apiErrorMessage(error, $localize`That item couldn’t be removed. Please try again.`),
          { tone: 'error' },
        );
      } finally {
        if (owner.current) this.removing.set(null);
      }
    });
  }

  /**
   * A day the server answered: today's is shown; an earlier day's (an item added to an earlier day of the week, or a
   * write the house's midnight overtook) has today read again.
   */
  private draw(view: FoodLogDayView): void {
    if (view.date !== view.today) {
      void this.load(true);
      return;
    }
    this.readLocalDay = localDay();
    this.day.set(toFoodDay(view, this.locale));
    this.state.set('ready');
  }

  private accountId(): string | null {
    return this.auth.user()?.id ?? null;
  }

  /** Focus moves to what took the place of the button that was used, once it is drawn. */
  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}

function localDay(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}
