import type { DialogRef } from '@angular/cdk/dialog';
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
import { firstValueFrom } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { newIdempotencyKey } from '../../core/security/idempotency-key';
import type { ClientInvitation, CoachRemoval, TeamMember } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { FormAttempt } from '../../core/forms/form-attempt';
import { GuardedSheets, type LeaveQuestion } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { EmailDelivery } from '../../core/system/email-delivery';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Control, Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { UiMenu } from '../../ui/menu';
import type { ModalSurface } from '../../ui/modal-surface';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { BillingApi } from '../billing/billing-api';
import { TeamApi } from './team-api';
import {
  type InvitationRow,
  invitationRows,
  type MemberRow,
  memberRows,
  teamSummary,
} from './team.models';

type InviteField = 'email' | 'firstName' | 'lastName';

interface InviteDraft {
  email: string;
  firstName: string;
  lastName: string;
}

const EMPTY_INVITE: InviteDraft = { email: '', firstName: '', lastName: '' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Settings › Team (C9, R5.2a; ADR 0026): who coaches here, each with a face, their clients and when
 * they joined; inviting a coach in a sheet, which asks before Browser Back, a workspace switch, sign-out
 * or a reload drops what was typed (audit COACH-1); who is still to accept, with a new link or a cancel
 * in each row's menu; and removing a coach, asked first because their clients then wait for a coach
 * (N9d1b), unless the owner ticks "Give them all to me" in that question (the review fix plan's F5).
 * Days are the workspace's (COACH-6).
 *
 * Presentation only. The API refuses every call here to anyone but the owner, and leaves a removed
 * coach's clients and client invitations waiting in the same transaction, or gives them to the owner
 * when ticked; Clients lists the waiting ones under Waiting for a coach, self-directed trainees
 * included (Today's list leaves them out, CLI-020).
 */
@Component({
  selector: 'app-team',
  imports: [
    Avatar,
    Button,
    Checkbox,
    Control,
    EmptyState,
    Field,
    Icon,
    Skeleton,
    StatusPill,
    UiConfirm,
    UiMenu,
  ],
  templateUrl: './team.html',
  styleUrl: './team.scss',
})
export class Team extends GuardedSheets {
  private readonly api = inject(TeamApi);
  private readonly billing = inject(BillingApi);
  private readonly auth = inject(AuthStore);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly calendar = inject(WorkspaceCalendar);
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly inviteSheet = viewChild.required<TemplateRef<unknown>>('inviteSheet');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmDialog');
  private loadedTenant: string | null = null;
  private openInvite: DialogRef<unknown, ModalSurface> | null = null;

  protected override readonly leaveQuestion: LeaveQuestion = {
    title: $localize`Close without sending?`,
    message: $localize`What you typed isn’t sent. If you close it now, it is lost.`,
    confirm: $localize`Close without sending`,
    cancel: $localize`Keep editing`,
  };
  /** This server sends no email (audit LOST-1): the invite sheet and its notices must not promise one. */
  protected readonly emailOff = inject(EmailDelivery).off;
  protected readonly loadingLabel = $localize`Loading your team…`;
  protected readonly invitedLabel = $localize`Invited`;
  protected readonly expiredLabel = $localize`Link ran out`;

  protected readonly members = signal<readonly TeamMember[]>([]);
  protected readonly invitations = signal<readonly ClientInvitation[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  /** The member or invitation a write is changing, so its menu waits. */
  protected readonly working = signal<string | null>(null);
  /** The tick's words while removing a coach who has clients asks (F5); null for every other question. */
  protected readonly takeOffer = signal<string | null>(null);
  /** Whether the owner ticked to take that coach's clients; unticked each time it asks (C8). */
  protected readonly takeClients = signal(false);

  protected readonly invite = signal<InviteDraft>(EMPTY_INVITE);
  protected readonly inviting = signal(false);
  protected readonly inviteError = signal<string | null>(null);
  protected readonly attempt = new FormAttempt();
  /** The last invitation's link, shown only by a development server (it never emails). */
  protected readonly devLink = signal<string | null>(null);

  protected readonly rows = computed(() =>
    memberRows(this.members(), this.auth.user()?.id ?? null, this.locale, this.calendar.timeZone()),
  );
  protected readonly waiting = computed(() =>
    invitationRows(this.invitations(), new Date(), this.locale, this.calendar.timeZone()),
  );
  /** Seats on this month's bill so far; null until the bill answers, or when it cannot. */
  protected readonly seats = signal<number | null>(null);
  protected readonly summary = computed(() => teamSummary(this.members(), this.seats()));
  protected readonly coachCount = computed(
    () => this.members().filter((member) => member.role === 'Coach').length,
  );
  protected readonly inviteErrors = computed(() => inviteErrors(this.invite()));

  constructor() {
    super();
    this.scope.onReset(() => {
      this.loadedTenant = null;
      this.closeSheets();
      this.members.set([]);
      this.invitations.set([]);
      this.seats.set(null);
      this.state.set('loading');
      this.working.set(null);
      this.devLink.set(null);
    });
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenant) {
        this.loadedTenant = tenantId;
        void this.load();
      }
    });
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      if (this.members().length === 0) this.state.set('loading');
      try {
        // This month's seats as the bill counts them (PBL-002); the team still shows without them.
        const seats = firstValueFrom(this.billing.getWorkspaceBilling()).then(
          (bill) => bill.currentMonth.amounts.seats,
          () => null,
        );
        // The workspace's clock dates each row; it is read once per workspace and shared.
        const [members, invitations, seatsThisMonth] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.getTeamMembers()),
            firstValueFrom(this.api.getCoachInvitations()),
            seats,
            this.calendar.resolveToday(),
          ]),
        );
        this.members.set(members);
        this.invitations.set(invitations);
        this.seats.set(seatsThisMonth);
        this.state.set('ready');
      } catch {
        if (!owner.current) return;
        // A reload after a write keeps the rows on screen; only a first load shows the failure.
        if (this.members().length === 0) this.state.set('error');
      }
    });
  }

  // ---------- inviting ----------

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  protected openInviteSheet(): void {
    this.invite.set(EMPTY_INVITE);
    this.inviteError.set(null);
    this.attempt.reset();
    const sheet = this.show(this.inviteSheet(), $localize`Invite a coach`);
    this.openInvite = sheet;
    sheet.closed.subscribe(() => {
      if (this.openInvite === sheet) this.openInvite = null;
    });
  }

  protected setInvite(change: Partial<InviteDraft>): void {
    this.invite.update((draft) => ({ ...draft, ...change }));
    this.inviteError.set(null);
    // Anything typed is work the sheet asks about before it closes (plan §9).
    const draft = this.invite();
    this.dirty = !!(draft.email.trim() || draft.firstName.trim() || draft.lastName.trim());
  }

  protected shownInviteErrors(field: InviteField): readonly string[] | null {
    const errors = this.inviteErrors()[field];
    return this.attempt.shows(field, errors) ? errors : null;
  }

  protected async cancelInvite(): Promise<void> {
    if (await this.canClose()) this.openInvite?.close();
  }

  protected async sendInvite(): Promise<void> {
    if (this.inviting()) return;
    const errors = this.inviteErrors();
    const invalid = (['email', 'firstName', 'lastName'] as const).find(
      (field) => errors[field].length > 0,
    );
    if (invalid) {
      this.attempt.attempt();
      setTimeout(() => document.getElementById(`invite-${invalid}`)?.focus());
      return;
    }

    return this.scope.run('invite', async (owner) => {
      this.inviting.set(true);
      this.inviteError.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const draft = this.invite();
        const invitation = await owner.wait(
          firstValueFrom(
            this.api.createCoachInvitation({
              email: draft.email.trim(),
              firstName: draft.firstName.trim(),
              lastName: draft.lastName.trim(),
            }),
          ),
        );
        this.invitations.update((items) => [invitation, ...items]);
        this.devLink.set(invitation.developmentActionUrl);
        this.invite.set(EMPTY_INVITE);
        this.dirty = false;
        this.openInvite?.close();
        this.toast.show(
          this.emailOff()
            ? $localize`Invitation saved. Email is off on this server, so ${invitation.email}:email: doesn’t get it yet.`
            : $localize`Invitation sent to ${invitation.email}:email:.`,
          { tone: 'success' },
        );
      } catch (error) {
        if (!owner.current) return;
        this.inviteError.set(apiErrorMessage(error, $localize`The invitation couldn’t be sent.`));
      } finally {
        if (owner.current) this.inviting.set(false);
      }
    });
  }

  // ---------- rows ----------

  protected memberChosen(row: MemberRow, action: string): void {
    if (action === 'remove') void this.remove(row.member);
  }

  protected invitationChosen(row: InvitationRow, action: string): void {
    if (action === 'resend') void this.resend(row.invitation);
    if (action === 'revoke') void this.revoke(row.invitation);
  }

  private async remove(member: TeamMember): Promise<void> {
    if (this.working()) return;
    const clients = member.assignedClientCount;
    // The owner gets a leaving coach's clients only by ticking it here, never by default (C8, F5).
    this.takeClients.set(false);
    this.takeOffer.set(
      clients === 0
        ? null
        : clients === 1
          ? $localize`Give them to me`
          : $localize`Give them all to me`,
    );
    const yes = await this.ask(
      removalQuestion(member.displayName, clients),
      $localize`Remove coach`,
      $localize`Keep them`,
      $localize`Remove ${member.displayName}:name:?`,
    );
    const takeClients = yes && this.takeOffer() !== null && this.takeClients();
    this.takeOffer.set(null);
    this.takeClients.set(false);
    if (!yes) return;

    return this.scope.run('remove', async (owner) => {
      this.working.set(member.userId);
      try {
        await owner.wait(this.csrf.refresh());
        const outcome = await owner.wait(
          firstValueFrom(this.api.removeTeamCoach(member.userId, member.version, takeClients)),
        );
        await owner.wait(this.load());
        this.toast.show(removalDone(member.displayName, outcome), { tone: 'success' });
      } catch (error) {
        if (!owner.current) return;
        this.toast.show(apiErrorMessage(error, $localize`The coach couldn’t be removed.`), {
          tone: 'error',
        });
      } finally {
        if (owner.current) this.working.set(null);
      }
    });
  }

  private async resend(invitation: ClientInvitation): Promise<void> {
    await this.invitationWrite(
      invitation,
      () => this.api.resendCoachInvitation(invitation.id, newIdempotencyKey(), invitation.version),
      this.emailOff()
        ? $localize`A new link was made for ${invitation.email}:email:, but email is off on this server, so it wasn’t sent. The one sent before no longer works.`
        : $localize`A new link went to ${invitation.email}:email:. The one sent before no longer works.`,
    );
  }

  private async revoke(invitation: ClientInvitation): Promise<void> {
    const name = `${invitation.firstName} ${invitation.lastName}`.trim();
    const yes = await this.ask(
      $localize`The link sent to ${invitation.email}:email: stops working. You can invite ${name}:name: again later.`,
      $localize`Cancel the invitation`,
      $localize`Keep it`,
      $localize`Cancel the invitation to ${name}:name:?`,
    );
    if (!yes) return;
    await this.invitationWrite(
      invitation,
      () => this.api.revokeCoachInvitation(invitation.id, invitation.version),
      $localize`The invitation to ${invitation.email}:email: is cancelled. Its link no longer works.`,
    );
  }

  private async invitationWrite(
    invitation: ClientInvitation,
    request: () => ReturnType<TeamApi['revokeCoachInvitation']>,
    done: string,
  ): Promise<void> {
    if (this.working()) return;
    return this.scope.run('invitation', async (owner) => {
      this.working.set(invitation.id);
      try {
        await owner.wait(this.csrf.refresh());
        const updated = await owner.wait(firstValueFrom(request()));
        this.invitations.update((items) =>
          items.map((item) => (item.id === updated.id ? updated : item)),
        );
        this.devLink.set(updated.status === 'Pending' ? updated.developmentActionUrl : null);
        this.toast.show(done, { tone: 'success' });
      } catch (error) {
        if (!owner.current) return;
        this.toast.show(apiErrorMessage(error, $localize`The invitation couldn’t be changed.`), {
          tone: 'error',
        });
        await owner.wait(this.load());
      } finally {
        if (owner.current) this.working.set(null);
      }
    });
  }
}

/**
 * What removing a coach does to their clients, with their own count (the review fix plan's F5): they keep
 * training, and until the owner gives each one a new coach nobody coaches them (C8, N9d1b).
 */
function removalQuestion(name: string, clients: number): string {
  return clients === 0
    ? $localize`${name}:name: has no clients.`
    : clients === 1
      ? $localize`${name}:name:’s client keeps their plan, program and meal plan and keeps training. Until you give them a new coach (you can take them yourself), nobody reviews their check-ins or answers their messages, and nobody sees their training.`
      : $localize`${name}:name:’s ${clients}:count: clients keep their plan, program and meal plan and keep training. Until you give each one a new coach (you can take them yourself), nobody reviews their check-ins or answers their messages, and nobody sees their training.`;
}

/** The toast after a removal, from the server's counts: the clients the owner took (F5), or those left waiting. */
function removalDone(name: string, outcome: CoachRemoval): string {
  const taken = outcome.takenClientCount;
  const waiting = outcome.reassignedClientCount;
  if (taken > 0) {
    return taken === 1
      ? $localize`${name}:name: was removed. Their client is yours now.`
      : $localize`${name}:name: was removed. Their ${taken}:count: clients are yours now.`;
  }
  return waiting === 0
    ? $localize`${name}:name: left the team.`
    : waiting === 1
      ? $localize`${name}:name: left the team. Their client is waiting for a coach.`
      : $localize`${name}:name: left the team. ${waiting}:count: clients are waiting for a coach.`;
}

function inviteErrors(draft: InviteDraft): Record<InviteField, readonly string[]> {
  const email = draft.email.trim();
  return {
    email:
      email.length === 0
        ? [$localize`Type the coach’s email address.`]
        : email.length > 320 || !EMAIL.test(email)
          ? [$localize`Type an email address like name@example.com.`]
          : [],
    firstName:
      draft.firstName.trim().length === 0
        ? [$localize`Type the coach’s first name.`]
        : draft.firstName.trim().length > 100
          ? [$localize`Keep it to 100 characters.`]
          : [],
    lastName:
      draft.lastName.trim().length === 0
        ? [$localize`Type the coach’s last name.`]
        : draft.lastName.trim().length > 100
          ? [$localize`Keep it to 100 characters.`]
          : [],
  };
}
