import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  LOCALE_ID,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import type { MealPlanDraftSummary, MealPlanTemplateSummary } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { SectionNav } from '../../ui/section-nav';
import { UiSheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { UiToast } from '../../ui/toast';
import { numeric } from '../training/training-builder.models';
import { MealPlanApi } from './meal-plan-api';
import { NUTRITION_SECTIONS } from './nutrition-sections';
import { draftPlanCard, type PlanCard, planCard } from './meal-plan-builder.models';
import { type DuplicateSource, MealPlanDuplicate } from './meal-plan-duplicate';
import { MealPlanHouseOffer, type OfferedPlan } from './meal-plan-house-offer';
import {
  type HouseMealPlanOffer,
  stopRefusal,
  toHouseMealPlanOffer,
} from './meal-plan-house.models';

/**
 * Meal plans (C7): the coach's plans as cards, each opening in the builder. The first thing on the
 * page is New meal plan (plan §2 rule 1); an empty workspace is invited to build its first one. A saved
 * plan's card has a menu with Duplicate… (MP1), which copies its newest version at a multiplier. In TB
 * Gym's own space alone the menu also offers the plan to the house's trainees (MP4a, NUT-020): Offer to
 * trainees…, or Change the offer… and Stop offering, with a pill on an offered plan's card; anywhere
 * else nothing of it is asked or shown.
 */
@Component({
  selector: 'app-meal-plan-list',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    Icon,
    MealPlanDuplicate,
    MealPlanHouseOffer,
    RouterLink,
    SectionNav,
    Skeleton,
    StatusPill,
    UiMenu,
  ],
  templateUrl: './meal-plan-list.html',
  styleUrl: './meal-plan-list.scss',
})
export class MealPlanList {
  private readonly api = inject(MealPlanApi);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly router = inject(Router);
  private readonly sheets = inject(UiSheet);
  private readonly toast = inject(UiToast);
  private readonly csrf = inject(CsrfService);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly duplicateSheet = viewChild.required<TemplateRef<unknown>>('duplicateSheet');
  private readonly offerSheet = viewChild.required<TemplateRef<unknown>>('offerSheet');
  private loadedTenantId: string | null = null;

  protected readonly sections = NUTRITION_SECTIONS;
  protected readonly loadingLabel = $localize`Loading your meal plans…`;
  private readonly plainMenu: UiMenuItem[] = [
    { label: $localize`Duplicate…`, action: 'duplicate' },
  ];
  private readonly offerMenu: UiMenuItem[] = [
    ...this.plainMenu,
    { label: $localize`Offer to trainees…`, action: 'offer' },
  ];
  private readonly offeredMenu: UiMenuItem[] = [
    ...this.plainMenu,
    { label: $localize`Change the offer…`, action: 'offer' },
    { label: $localize`Stop offering`, action: 'stop' },
  ];
  /** The plan the Duplicate sheet copies, while it is open. */
  protected readonly duplicateFrom = signal<DuplicateSource | null>(null);
  /** TB Gym's own space, where staff offer meal plans to its trainees (MP4a); nowhere else. */
  protected readonly inHouse = computed(() => this.tenants.selectedMembership()?.isHouse === true);
  /** The house's offers by plan, as last read; always empty elsewhere. */
  protected readonly offers = signal<ReadonlyMap<string, HouseMealPlanOffer>>(new Map());
  /** The plan the offer sheet is about, while it is open. */
  protected readonly offerFor = signal<OfferedPlan | null>(null);
  /** The plan a Stop offering is on its way for; one at a time. */
  private readonly stopping = signal<string | null>(null);

  private readonly plans = signal<MealPlanTemplateSummary[]>([]);
  /** The coach's new plans not published yet (NUT-013); changes to saved ones ride their card. */
  private readonly newDrafts = signal<MealPlanDraftSummary[]>([]);
  private readonly total = signal(0);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadingMore = signal(false);
  protected readonly moreFailed = signal(false);

  protected readonly cards = computed(() => [
    ...this.newDrafts().map((draft) => draftPlanCard(draft, this.locale)),
    ...this.plans().map((plan) => planCard(plan, this.locale)),
  ]);
  protected readonly hasMore = computed(() => this.plans().length < this.total());
  protected readonly summary = computed(() => {
    const count = this.total();
    if (count === 0) return '';
    const ready = this.plans().filter((plan) => plan.status === 'Published').length;
    const plans = count === 1 ? $localize`1 meal plan` : $localize`${count}:count: meal plans`;
    return this.hasMore() ? plans : $localize`${plans}:plans:, ${ready}:ready: ready to assign`;
  });

  constructor() {
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.plans.set([]);
      this.newDrafts.set([]);
      this.offers.set(new Map());
      this.stopping.set(null);
      this.total.set(0);
      this.state.set('loading');
    });
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenantId) {
        this.loadedTenantId = tenantId;
        void this.load();
      }
    });
    // The heading takes focus on arrival, so a screen reader starts at the top of the page.
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const [page, drafts, offers] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.listPlans(0, 100)),
            firstValueFrom(this.api.listDrafts()),
            firstValueFrom(this.inHouse() ? this.api.listHouseOffers() : of([])),
          ]),
        );
        this.plans.set([...page.items]);
        this.newDrafts.set(drafts.filter((draft) => !draft.mealPlanTemplateId));
        this.setOffers(offers.map(toHouseMealPlanOffer));
        this.total.set(numeric(page.total));
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }

  /**
   * A saved plan's menu: Duplicate… (MP1), and in TB Gym's own space Offer to trainees…, or Change the
   * offer… and Stop offering once it is offered (MP4a).
   */
  protected menuFor(card: PlanCard): UiMenuItem[] {
    if (!this.inHouse()) return this.plainMenu;
    return this.offers().get(card.id)?.isOffered ? this.offeredMenu : this.offerMenu;
  }

  /** A saved plan's menu: Duplicate… copies its newest version (MP1); a draft card has no menu. */
  protected cardAction(card: PlanCard, action: string): void {
    if (!card.versionId) return;
    if (action === 'offer') {
      this.openOffer(card);
      return;
    }
    if (action === 'stop') {
      void this.stopOffering(card);
      return;
    }
    if (action !== 'duplicate') return;
    this.duplicateFrom.set({ kind: 'version', versionId: card.versionId, name: card.name });
    const sheet = this.sheets.open(this.duplicateSheet(), {
      title: $localize`Duplicate meal plan`,
      closeLabel: $localize`Close`,
    });
    sheet.closed.subscribe(() => this.duplicateFrom.set(null));
  }

  /** Offer to trainees… or Change the offer… (MP4a): whom the plan suits, and its order. */
  private openOffer(card: PlanCard): void {
    if (!this.inHouse()) return;
    const offered = this.offers().get(card.id)?.isOffered === true;
    this.offerFor.set({
      id: card.id,
      name: card.name,
      facts: card.target ? `${card.days} · ${card.target}` : card.days,
    });
    const sheet = this.sheets.open(this.offerSheet(), {
      title: offered ? $localize`Change the offer` : $localize`Offer to trainees`,
      closeLabel: $localize`Close`,
    });
    sheet.closed.subscribe(() => this.offerFor.set(null));
  }

  /** The sheet saved (the offer) or was left with Not now (null). */
  protected offerClosed(saved: HouseMealPlanOffer | null, sheet: { close(): void }): void {
    sheet.close();
    if (!saved) return;
    const wasOffered = this.offers().get(saved.planId)?.isOffered === true;
    this.replaceOffer(saved);
    this.toast.show(
      wasOffered ? $localize`Saved.` : $localize`${saved.name}:plan: is offered to trainees.`,
      { tone: 'success' },
    );
  }

  /** Stop offering writes at once, with no question: Offer to trainees… is back on the menu. */
  private async stopOffering(card: PlanCard): Promise<void> {
    const offer = this.offers().get(card.id);
    if (this.stopping() || !offer?.isOffered) return;
    await this.scope.run('stop', async (owner) => {
      this.stopping.set(card.id);
      try {
        await owner.wait(this.csrf.refresh());
        const saved = toHouseMealPlanOffer(
          await owner.wait(
            firstValueFrom(this.api.stopOffering(card.id, { version: offer.version })),
          ),
        );
        this.replaceOffer(saved);
        this.toast.show(
          $localize`${saved.name}:plan: is no longer offered to trainees. Anyone who started it keeps their copy.`,
          { tone: 'success' },
        );
      } catch (error) {
        if (!owner.current) return;
        const refusal = stopRefusal(error);
        this.toast.show(refusal.message, { tone: 'error' });
        if (refusal.stale) void this.readOffers();
      } finally {
        if (owner.current) this.stopping.set(null);
      }
    });
  }

  /** The offers, read again once the server said they changed meanwhile; the cards stay. */
  protected async readOffers(): Promise<void> {
    if (!this.inHouse()) return;
    return this.scope.run('offers', async (owner) => {
      try {
        const views = await owner.wait(firstValueFrom(this.api.listHouseOffers()));
        this.setOffers(views.map(toHouseMealPlanOffer));
      } catch {
        // The offers on screen stay; the next save or stop says what the server holds.
      }
    });
  }

  private setOffers(offers: readonly HouseMealPlanOffer[]): void {
    this.offers.set(new Map(offers.map((offer) => [offer.planId, offer])));
  }

  /** The server's answer takes the plan's place at once. */
  private replaceOffer(saved: HouseMealPlanOffer): void {
    this.offers.update((current) => new Map(current).set(saved.planId, saved));
  }

  /** The copy opens in the builder, a draft only its maker sees until it is published. */
  protected openCopy(draftId: string, sheet: { close(): void }): void {
    sheet.close();
    void this.router.navigate(['/nutrition/plans', 'new'], { queryParams: { draft: draftId } });
    this.toast.show($localize`Duplicated. Only you can see the copy until you publish it.`);
  }

  protected async loadMore(): Promise<void> {
    return this.scope.run('more', async (owner) => {
      this.loadingMore.set(true);
      this.moreFailed.set(false);
      try {
        const page = await owner.wait(firstValueFrom(this.api.listPlans(this.plans().length, 100)));
        this.plans.update((items) => [...items, ...page.items]);
        this.total.set(numeric(page.total));
      } catch {
        if (owner.current) this.moreFailed.set(true);
      } finally {
        if (owner.current) this.loadingMore.set(false);
      }
    });
  }
}
