import { Component, inject } from '@angular/core';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { ClientToday } from './client-today';
import { EmptyState } from '../../ui/empty-state';
import { CoachToday } from './coach-today';
import { NoSpace } from './no-space';

/**
 * `/` after sign-in: Coach Today for staff, the client's Today for a client, and for an account with no
 * space TB Gym's waiting screen or the "not part of a coaching space" one (`NoSpace`, trainee fix plan T1b).
 */
@Component({
  selector: 'app-dashboard',
  imports: [ClientToday, CoachToday, EmptyState, NoSpace],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  protected readonly auth = inject(AuthStore);
  protected readonly tenants = inject(TenantStore);
}
