import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { OwnPlansView } from '../../core/api/generated';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { NotificationStore } from '../../core/notifications/notification.store';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { mapRenewalStatus, type RenewalStatus } from '../dashboard/renewal.models';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { freePlan, ownPlans, type FreePlan, type OwnPlan } from './client-plan.models';
import { HouseMembership } from './house-membership';
import { OwnPlanCard } from './own-plan-card';

/**
 * My plan (critique B10a): where a client reads what they agreed with their coach, its name, what's
 * included, the dates and the coach's description, and for a pack what is left and what happened to
 * each session (B10c). Reached from Me, and from the notices about a plan (B14). Ask to renew sits
 * on the plan it is about, as on Today; no price or payment shows here.
 *
 * For a self-directed person of TB Gym's own space, Max included, the page is Membership (trainee fix plan CX02b,
 * the coachless plan's default 13): named so from their own profile, once, so the name never changes under them.
 * Their part, where they buy (N9c2), is `HouseMembership`, deferred so a coach's client downloads none of it.
 * The page reads again, quietly, when it is shown again and when a notice arrives while it is open (E10): a plan
 * booked, an ask closed or a plan cancelled reads at once, without a reload.
 */
@Component({
  selector: 'app-client-plan-page',
  imports: [Button, EmptyState, HouseMembership, Icon, OwnPlanCard, RouterLink, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-plan.html',
  styleUrl: './client-plan.scss',
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class ClientPlanPage {
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  private readonly notices = inject(NotificationStore);
  private readonly pageTitle = inject(Title);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly injector = inject(Injector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private loadedTenantId: string | null = null;
  private headingFocused = false;

  protected readonly loadingLabel = $localize`Loading your plan…`;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly plans = signal<readonly OwnPlan[]>([]);
  /** The server's answer on asking to renew, for the plan it is about. */
  protected readonly renewal = signal<RenewalStatus | null>(null);

  /** Free, which only a self-directed trainee of the house has; it makes the page's lower part theirs. */
  protected readonly free = signal<FreePlan | null>(null);
  protected readonly trainee = computed(() => this.free() !== null);
  /**
   * Whether the page is Membership (a self-directed reader, Max included) or My plan (a coach's client): null
   * until the own profile says, then kept for the visit, so neither a later read nor a failed one renames it.
   */
  protected readonly membership = signal<boolean | null>(null);
  /** Raised to have Membership's own part read the house again. */
  protected readonly refreshes = signal(0);

  constructor() {
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.plans.set([]);
      this.renewal.set(null);
      this.free.set(null);
      this.membership.set(null);
      this.state.set('loading');
    });
    // Named at once when the profile is already known, as it is from Me, Today and the inbox.
    const known = untracked(this.self.profile);
    if (known !== null && untracked(this.self.status) === 'loaded') {
      this.membership.set(known.selfDirected === true);
    }
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenantId) {
        this.loadedTenantId = tenantId;
        void this.load();
      }
    });
    // The route's title is My plan's; a self-directed reader's tab says Membership once the page knows.
    effect(() => {
      if (this.membership() === true) this.pageTitle.setTitle($localize`Membership | TB Gym`);
    });
    // The heading takes focus once it is drawn, which waits for the name when the profile was not yet read.
    effect(() => {
      const heading = this.heading()?.nativeElement;
      if (!heading || this.headingFocused) return;
      this.headingFocused = true;
      afterNextRender(() => heading.focus({ preventScroll: true }), { injector: this.injector });
    });
    // A notice arriving while the page is open may be about a plan or an ask: the page reads again.
    let seen = untracked(this.notices.unread);
    effect(() => {
      const unread = this.notices.unread();
      const rose = unread > seen;
      seen = unread;
      if (rose) untracked(() => this.reread());
    });
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const [plans, profile] = await owner.wait(
          Promise.allSettled([
            firstValueFrom(this.api.getOwnPlans()),
            this.membership() === null ? this.self.read() : Promise.resolve(null),
          ]),
        );
        // The own profile names the page, even when the plans could not be read; should it fail, Free says the
        // same, as only a trainee has it.
        if (
          this.membership() === null &&
          profile.status === 'fulfilled' &&
          profile.value !== null
        ) {
          this.membership.set(profile.value.selfDirected === true);
        }
        if (plans.status === 'rejected') throw plans.reason;
        const view = plans.value;
        if (this.membership() === null) this.membership.set(!!view.free);
        this.show(view);
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }

  protected onVisibilityChange(): void {
    if (document.visibilityState === 'visible') this.reread();
  }

  /** Membership's own part had nothing left to hold focus. */
  protected focusHeading(): void {
    this.heading()?.nativeElement.focus({ preventScroll: true });
  }

  /**
   * Reads the plans again, and has Membership's part read the house again, without the skeleton: what is shown
   * stays until the new answer replaces it, and stays if it fails. Not while the first read is on its way.
   */
  private reread(): void {
    if (this.state() !== 'ready') return;
    this.refreshes.update((count) => count + 1);
    void this.scope.run('reread', async (owner) => {
      try {
        this.show(await owner.wait(firstValueFrom(this.api.getOwnPlans())));
      } catch {
        // What the page shows stays; the next visit or notice reads again.
      }
    });
  }

  private show(view: OwnPlansView): void {
    this.plans.set(ownPlans(view, this.locale));
    this.renewal.set(view.renewal ? mapRenewalStatus(view.renewal) : null);
    this.free.set(view.free ? freePlan(view.free, view.today, this.locale) : null);
  }
}
