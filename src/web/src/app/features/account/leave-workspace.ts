import type { DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiDialog } from '../../ui/dialog';
import { Control, Field } from '../../ui/field';
import { ModalFooter, modalFormId } from '../../ui/modal-footer';
import type { ModalSurface } from '../../ui/modal-surface';
import { mayCloseAccount } from './close-account.models';
import { LeaveWorkspaceApi } from './leave-workspace-api';

/**
 * A coach or a client leaving the selected workspace themselves (ADR 0027). The owner cannot: a
 * workspace always has one.
 *
 * Confirmed in a kit dialog that says what happens for that role; only its Leave permanently button
 * calls the API. After leaving, the workspace list is reloaded, which selects another workspace or
 * none, and the page returns home. The API is the authority on who may leave and what it closes.
 *
 * A client of TB Gym's own space reads "Leave TB Gym" in TB Gym's words, with Stay filled and leaving
 * outlined in the danger colour, as closing an account is (trainee fix plan CX03b2).
 */
@Component({
  selector: 'app-leave-workspace',
  imports: [Button, Control, Field, ModalFooter],
  templateUrl: './leave-workspace.html',
  styleUrl: './leave-workspace.scss',
})
export class LeaveWorkspace {
  private readonly api = inject(ApiClient);
  private readonly leaveApi = inject(LeaveWorkspaceApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly auth = inject(AuthStore);
  private readonly access = inject(ClientAccessStore);
  private readonly router = inject(Router);
  private readonly dialogs = inject(UiDialog);
  private readonly dialogTemplate = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  protected readonly formId = modalFormId('leave');
  private openDialog: DialogRef<unknown, ModalSurface> | null = null;

  protected readonly membership = this.tenants.selectedMembership;
  protected readonly canLeave = computed(() => {
    const role = this.membership()?.role;
    return role === 'Coach' || role === 'Client';
  });
  protected readonly isClient = computed(() => this.membership()?.role === 'Client');
  /** A trainee or client of TB Gym's own space, as the server marks it (T3): TB Gym's words. */
  protected readonly leavesHouse = computed(
    () => this.isClient() && this.membership()?.isHouse === true,
  );
  /**
   * Me offers Close your account to them (every membership a client's, not a platform admin): only then does
   * leaving TB Gym point there to erase their details too (CX03b2).
   */
  protected readonly mayClose = computed(() =>
    mayCloseAccount(this.tenants.memberships(), this.auth.user()?.roles),
  );
  /**
   * Whether they may sign up again by themselves after leaving the house: not while it blocks their access
   * (CLI-009, `trainee_sign_up_not_available`). Until their access is read, only the house's invitation is
   * promised, which is true for anyone.
   */
  protected readonly maySignUpAgain = computed(
    () =>
      this.access.status() === 'loaded' &&
      !(this.access.decisions() ?? []).some((item) => item.reason === 'RelationshipBlocked'),
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonTooLong = computed(() => this.reason().length > 500);
  protected readonly reasonTooLongMessage = $localize`Keep the reason to 500 characters.`;
  protected readonly reasonHelp = computed(() =>
    this.leavesHouse()
      ? $localize`TB Gym will see this. Up to 500 characters.`
      : $localize`The owner will see this. Up to 500 characters.`,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.openDialog?.close());
  }

  protected open(): void {
    this.reason.set('');
    this.error.set(null);
    const name = this.membership()?.tenantName ?? '';
    const dialog = this.dialogs.open(this.dialogTemplate(), {
      title: this.leavesHouse() ? $localize`Leave TB Gym?` : $localize`Leave ${name}:workspace:?`,
      closeLabel: $localize`Close`,
      // While leaving is under way, the answer must arrive with the dialog still open.
      canClose: () => !this.saving(),
    });
    this.openDialog = dialog;
    dialog.closed.subscribe(() => {
      if (this.openDialog === dialog) this.openDialog = null;
    });
  }

  protected cancel(): void {
    if (this.saving()) return;
    this.openDialog?.close();
  }

  protected async leave(): Promise<void> {
    if (this.reasonTooLong() || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    try {
      await this.csrf.refresh();
      if (this.isClient()) {
        const profile = await firstValueFrom(this.api.getSelfProfile());
        const reason = this.reason().trim();
        await firstValueFrom(this.leaveApi.leaveAsClient(reason || null, profile.version));
      } else {
        await firstValueFrom(this.leaveApi.resignFromTeam());
      }

      this.saving.set(false);
      this.openDialog?.close();
      // The left workspace is no longer a membership; reloading selects another one, or none.
      await this.tenants.load();
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.error.set(
        apiErrorMessage(error, $localize`You couldn’t leave. Reload the page and try again.`),
      );
    } finally {
      this.saving.set(false);
    }
  }
}
