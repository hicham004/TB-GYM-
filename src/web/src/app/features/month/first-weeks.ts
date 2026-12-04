import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { FirstWeeksApi } from './first-weeks-api';
import { firstWeekMeasures, firstWeeksPage, type FirstWeeksPage } from './first-weeks.models';

/**
 * First weeks (trainee fix plan CX23b, CLI-030): the people who joined the house each week of the last twelve, and
 * what they did in their first four weeks, counts only, on the house's calendar. The house's Owner's alone (L34),
 * opened from This month and drawn as it is: a table while it fits, a small card a week below that. It names no one,
 * and a week of fewer than five shows nothing more, so nobody can be picked out.
 */
@Component({
  selector: 'app-first-weeks',
  imports: [Button, EmptyState, Icon, RouterLink, Skeleton, UiDisclosure, UiDisclosureContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './first-weeks.html',
  styleUrls: ['./first-weeks.scss', './first-weeks-table.scss'],
})
export class FirstWeeks {
  private readonly api = inject(FirstWeeksApi);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private loadedTenantId: string | null = null;

  protected readonly loadingLabel = $localize`Loading the first weeks…`;
  protected readonly columns = {
    week: $localize`:first weeks column|The house week people joined in:Week`,
    joined: $localize`:first weeks column|How many people joined that week:Joined`,
  };
  protected readonly measures = firstWeekMeasures();
  /** Pro and Max from the one source of the plans' names (Q3). */
  protected readonly proName = houseTierName('ProPlus');
  protected readonly maxName = houseTierName('Max');

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly page = signal<FirstWeeksPage | null>(null);

  constructor() {
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.page.set(null);
      this.state.set('loading');
    });
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenantId) {
        this.loadedTenantId = tenantId;
        void this.load();
      }
    });
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const view = await owner.wait(firstValueFrom(this.api.getFirstWeeks()));
        this.page.set(firstWeeksPage(view, this.locale));
        this.state.set('ready');
      } catch {
        if (owner.current) this.state.set('error');
      }
    });
  }
}
