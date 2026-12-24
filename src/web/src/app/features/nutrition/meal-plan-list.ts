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
import { firstValueFrom } from 'rxjs';
import type { MealPlanDraftSummary, MealPlanTemplateSummary } from '../../core/api/generated';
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

/**
 * Meal plans (C7): the coach's plans as cards, each opening in the builder. The first thing on the
 * page is New meal plan (plan §2 rule 1); an empty workspace is invited to build its first one. A saved
 * plan's card has a menu with Duplicate… (MP1), which copies its newest version at a multiplier.
 */
@Component({
  selector: 'app-meal-plan-list',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    Icon,
    MealPlanDuplicate,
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
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly duplicateSheet = viewChild.required<TemplateRef<unknown>>('duplicateSheet');
  private loadedTenantId: string | null = null;

  protected readonly sections = NUTRITION_SECTIONS;
  protected readonly loadingLabel = $localize`Loading your meal plans…`;
  protected readonly cardMenu: UiMenuItem[] = [
    { label: $localize`Duplicate…`, action: 'duplicate' },
  ];
  /** The plan the Duplicate sheet copies, while it is open. */
  protected readonly duplicateFrom = signal<DuplicateSource | null>(null);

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
        const [page, drafts] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.listPlans(0, 100)),
            firstValueFrom(this.api.listDrafts()),
          ]),
        );
        this.plans.set([...page.items]);
        this.newDrafts.set(drafts.filter((draft) => !draft.mealPlanTemplateId));
        this.total.set(numeric(page.total));
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }

  /** A saved plan's menu: Duplicate… copies its newest version (MP1); a draft card has no menu. */
  protected cardAction(card: PlanCard, action: string): void {
    if (action !== 'duplicate' || !card.versionId) return;
    this.duplicateFrom.set({ kind: 'version', versionId: card.versionId, name: card.name });
    const sheet = this.sheets.open(this.duplicateSheet(), {
      title: $localize`Duplicate meal plan`,
      closeLabel: $localize`Close`,
    });
    sheet.closed.subscribe(() => this.duplicateFrom.set(null));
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
