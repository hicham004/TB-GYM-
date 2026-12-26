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
  linkedSignal,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import type { HouseMealPlanStoppedView } from '../../core/api/generated';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { foodClosedMessage } from '../../core/client-self/closed-words';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { houseTierName, type HouseTierKey } from '../../core/i18n/house-tier-names';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { SegmentedControl, type SegmentOption } from '../../ui/segmented-control';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { PlanNotes } from '../nutrition/plan-notes';
import { priceLine } from '../training/house-programs.models';
import { addDays, dayWords } from './food-page.models';
import { FoodPlanStartSheet, type FoodPlanStartOutcome } from './food-plan-start-sheet';
import { FoodPlanStopSheet } from './food-plan-stop-sheet';
import { FoodPlansApi } from './food-plans-api';
import {
  startLines,
  toFoodPlanPage,
  toFoodShelf,
  type FoodPlanPage as PlanPageRead,
  type FoodShelf,
  type StartRefusal,
  type StopPlan,
} from './food-plans.models';

type PageState = 'loading' | 'ready' | 'failed' | 'closed' | 'gone' | 'not-offered';

/**
 * One meal plan of TB Gym's shelf (`/food/plans/:listingId`; MP4e on NUT-021), written beside Training's program page:
 * its name, how far it is from the reader's target, whom it suits, its daily target, days and meals; its notes folded as
 * the client's day folds them; the allergens its recipes declare; and what a day looks like, a day picker over the days
 * the read gives with each meal and its options as the client's day lists them, nothing to pick. At its foot Start, which
 * opens the start sheet; the door to Pro off a plan that covers Nutrition; or, while a plan of theirs runs, that plan. A
 * refused Start is said there in the server's words with its way on. Since MP4f the plan that runs is marked "Your plan",
 * a plan they picked stops from here in the stop sheet ("Stop it" beside another plan's line), and Start says "Starts
 * tomorrow" when the read does. Presentation only: the server decides who reads it, whether it may start or stop, and
 * from which day to which.
 */
@Component({
  selector: 'app-food-plan-page',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    FoodPlanStartSheet,
    FoodPlanStopSheet,
    Icon,
    PlanNotes,
    RouterLink,
    SegmentedControl,
    Skeleton,
    StatusPill,
    UiConfirm,
  ],
  templateUrl: './food-plan-page.html',
  styleUrl: './food-plans.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoodPlanPage extends GuardedSheets {
  private readonly api = inject(FoodPlansApi);
  private readonly housePlans = inject(HousePlansApi);
  private readonly access = inject(ClientAccessStore);
  private readonly selves = inject(ClientSelfStore);
  private readonly tenants = inject(TenantStore);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly startSheet = viewChild.required<TemplateRef<unknown>>('startSheet');
  private readonly stopSheet = viewChild.required<TemplateRef<unknown>>('stopSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmDialog');
  private readonly listingId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('listingId') ?? '')),
    { initialValue: '' },
  );

  protected readonly loadingLabel = $localize`Loading the meal plan…`;
  protected readonly dayLabel = $localize`:Meal plans; the day picker's label:Day`;
  protected readonly proName = houseTierName('ProPlus');

  protected readonly state = signal<PageState>('loading');
  protected readonly page = signal<PlanPageRead | null>(null);
  /** The shelf's read beside the page: the day a Start would begin, and a plan of theirs that runs. */
  protected readonly shelf = signal<FoodShelf | null>(null);
  /** The house's plans for the door's price line, read only off Nutrition; null when not read or it failed. */
  private readonly plans = signal<HousePlans | null>(null);
  /** The reader's tier, for "until your Pro ends". */
  private readonly tier = signal<HouseTierKey>('ProPlus');
  /** The last Start the server refused with a way on, said at the foot until the next Start or a fresh read. */
  protected readonly refusal = signal<StartRefusal | null>(null);
  protected readonly starting = signal(false);
  /** The plan the stop sheet is about: the running pick when it opened, kept fresh by a read of the same plan (MP4f). */
  protected readonly stopping = signal<StopPlan | null>(null);
  /** This page's plan is the one of theirs that runs (MP4f): marked "Your plan", and the foot says so. */
  protected readonly yours = computed(() => {
    const running = this.shelf()?.running;
    const plan = this.page()?.plan;
    return !!running && !!plan && running.listingId === plan.summary.listingId;
  });

  /** The day the sample shows: the first, and the same one after a quiet read that still has it. */
  protected readonly dayValue = linkedSignal<readonly { value: string }[], string>({
    source: () => this.page()?.plan?.days ?? [],
    computation: (days, previous) =>
      previous && days.some((day) => day.value === previous.value)
        ? previous.value
        : (days[0]?.value ?? ''),
  });
  protected readonly dayOptions = computed<SegmentOption[]>(() =>
    (this.page()?.plan?.days ?? []).map((day) => ({ value: day.value, label: day.value })),
  );
  protected readonly shownDay = computed(() => {
    const days = this.page()?.plan?.days ?? [];
    return days.find((day) => day.value === this.dayValue()) ?? days[0] ?? null;
  });
  protected readonly price = computed(() => priceLine(this.plans(), this.locale));
  protected readonly closedWords = computed(() => foodClosedMessage(this.selves.voice()));
  /** What stands at the foot: the plan of theirs that runs, the door to Pro, or Start. */
  protected readonly foot = computed<'running' | 'pro' | 'start'>(() => {
    if (this.shelf()?.running) return 'running';
    if (this.page()?.covered === false || this.refusal()?.way === 'pro') return 'pro';
    return 'start';
  });
  /** The start sheet's words: the first day from the shelf, the last from the reader's access to Nutrition. */
  protected readonly lines = computed(() => {
    const plan = this.page()?.plan;
    if (!plan) return null;
    return startLines(
      plan.target,
      this.shelf()?.startsOn ?? null,
      this.access.decision('Nutrition')?.accessibleUntilExclusive ?? null,
      this.tier(),
      this.locale,
    );
  });

  constructor() {
    super();
    this.scope.onReset(() => {
      this.closeSheets();
      this.page.set(null);
      this.shelf.set(null);
      this.plans.set(null);
      this.refusal.set(null);
      this.starting.set(false);
      this.stopping.set(null);
    });
    effect(() => {
      this.scope.epoch();
      this.listingId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /**
   * The page's read and the shelf's beside it, with the reader's access to Nutrition and, off Nutrition, the house's
   * plans for the door's price: drawn once all have answered. A 404 of the shelf too says the meal plans are not theirs;
   * of the page alone, that TB Gym does not offer this plan now. Quiet, after a refused Start, the page keeps what it
   * shows until the new read lands, and a read that fails for a passing reason leaves it as it was.
   */
  async load(quiet = false): Promise<void> {
    const id = this.listingId();
    if (id === '') return;
    await this.scope.run('load', async (owner) => {
      const keep = quiet && this.page() !== null;
      if (!keep) {
        this.state.set('loading');
        this.refusal.set(null);
      }
      const [pageRead, shelfRead] = await owner.wait(
        Promise.allSettled([this.api.plan(id), this.api.shelf(), this.readAccess()]),
      );
      const failed = shelfRead.status === 'rejected' ? shelfRead : pageRead;
      if (failed.status === 'rejected') {
        const status = failed.reason instanceof HttpErrorResponse ? failed.reason.status : 0;
        if (status === 403) this.state.set('closed');
        else if (status === 404) this.state.set(failed === shelfRead ? 'gone' : 'not-offered');
        else if (!keep) this.state.set('failed');
        return;
      }
      if (pageRead.status !== 'fulfilled' || shelfRead.status !== 'fulfilled') return;
      const page = toFoodPlanPage(pageRead.value, this.locale);
      const profile = await owner.wait(this.selves.read().catch(() => null));
      if (!page.covered && !page.numbersOff) this.plans.set(await this.readPlans(owner));
      this.tier.set(profile?.houseTier === 'Max' ? 'Max' : 'ProPlus');
      const shelf = toFoodShelf(shelfRead.value, this.locale);
      this.shelf.set(shelf);
      // An open stop sheet takes the same plan's new version and day; another plan's leaves it as it opened.
      const open = this.stopping();
      const fresh = shelf.running?.stop ?? null;
      if (open !== null && fresh !== null && fresh.planId === open.planId) this.stopping.set(fresh);
      this.page.set(page);
      this.state.set('ready');
    });
  }

  /** "Stop this plan", or "Stop it" beside another plan's line (MP4f): the stop sheet, titled "Stop {plan}". */
  protected openStop(plan: StopPlan): void {
    this.refusal.set(null);
    this.stopping.set(plan);
    this.show(
      this.stopSheet(),
      $localize`:Meal plans; the stop sheet's title:Stop ${plan.name}:plan:`,
    );
  }

  /**
   * The stop sheet closed. Stopped: the toast says so, the page and the shelf read again, and Start, which took the
   * place of what was pressed, takes focus. Not now: nothing changed.
   */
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
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('[data-start], [data-open-meal-plan]')
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** "Start this meal plan": the start sheet, titled "Start {plan}". */
  protected start(): void {
    const plan = this.page()?.plan;
    if (!plan || this.starting() || this.lines() === null) return;
    this.refusal.set(null);
    this.starting.set(true);
    const sheet = this.show(this.startSheet(), $localize`Start ${plan.summary.name}:plan:`);
    sheet.closed.subscribe(() => this.starting.set(false));
  }

  /**
   * The start sheet closed. Started: the toast names the plan and its last day as the server placed it, and the meals
   * open. Refused with a way on: said at the foot, the reads asked again where the refusal changed them. Turned away
   * (Food closed, the plan no longer offered, numbers off): the page reads again and says why.
   */
  protected async startClosed(
    outcome: FoodPlanStartOutcome | null,
    sheet: Closable,
  ): Promise<void> {
    if (outcome === null) {
      await this.closeAsking(sheet);
      return;
    }
    if (outcome.kind === 'started') {
      const started = outcome.started;
      const until = dayWords(addDays(started.endDateExclusive, -1), started.startDate, this.locale);
      this.done(
        sheet,
        $localize`:Meal plans; a start's toast:${started.planName}:plan: started. It runs until ${until}:day:.`,
      );
      await this.router.navigate(['/nutrition/today']);
      return;
    }
    sheet.close(null);
    if (outcome.kind === 'refused') {
      this.refusal.set(outcome.refusal);
      if (outcome.refusal.way === 'plan' || outcome.refusal.way === 'pro') void this.load(true);
      return;
    }
    void this.load(true);
  }

  /** The reader's access to Nutrition, whose end is a picked plan's last day; read again when not read yet. */
  private async readAccess(): Promise<void> {
    if (this.access.status() !== 'loaded') await this.access.load();
  }

  /** What the house sells, for the door's price line; a failure leaves it at "With Pro". */
  private async readPlans(owner: TenantOperation): Promise<HousePlans | null> {
    try {
      return await owner.wait(firstValueFrom(this.housePlans.plans()));
    } catch {
      owner.check();
      return null;
    }
  }
}
