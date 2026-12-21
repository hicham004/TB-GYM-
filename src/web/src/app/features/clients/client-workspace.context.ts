import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter, firstValueFrom, type Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  ClientCommercialOverview,
  CoachClientDetails,
  WorkspaceDetails,
} from '../../core/api/api.models';
import type { ClientProfileOverviewView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';

/**
 * The client's coach, when that is somebody other than the signed-in person. Only a client's own
 * coach messages them, the owner included (ADR 0026, audit COACH-13), so the owner on a team
 * member's client is told who does instead of being offered a chat the API would refuse.
 */
export function otherCoachName(
  profile: CoachClientDetails | null,
  signedInUserId: string | null,
): string | null {
  return profile !== null &&
    signedInUserId !== null &&
    profile.assignedCoachUserId !== signedInUserId
    ? profile.assignedCoachName
    : null;
}

/**
 * Why the private side of a client's record (training, nutrition, check-ins, progress, the intake and
 * the coach notes) is closed to the person reading it, or null when it is open (N9d1a: only the
 * client's own coach opens it, the owner included). Said first on the Overview and in place of a
 * private tab reached by address. The server already withholds and refuses all of it.
 */
export interface ClosedSide {
  /**
   * `onOwn`: a trainee Max does not coach whom nobody is named for (T15). Like `waiting` they need a name before
   * anyone reads their side, but they wait for nobody, so choosing one is not the page's one filled action.
   */
  kind: 'coached' | 'waiting' | 'onOwn' | 'former';
  heading: string;
  text: string;
  /** Where to go about it, in the client's Service & access; `queryParams` opens a dialog there. */
  action: { label: string; queryParams: Record<string, string> | null } | null;
}

/**
 * A trainee of TB Gym's own space whom Max does not coach (CLI-026, T15): on Free or Pro, or blocked with no tier
 * granting. They train on their own, so they never wait for a coach (CLI-020).
 */
export function trainsOnTheirOwn(profile: CoachClientDetails | null): boolean {
  return profile?.trainee === true && profile.houseTier !== 'Max';
}

export function closedSide(profile: CoachClientDetails | null): ClosedSide | null {
  // A missing flag (an older answer) reads as open, as the server's default does.
  if (profile === null || profile.mayCoach !== false) return null;
  const name = profile.firstName;
  // The owner keeps a former client's whole record (ADR 0027, F10), so this is TB Gym's own space
  // alone: an owner who did not coach the trainee when they left reads none of it (CLI-013).
  if (profile.release != null) {
    return {
      kind: 'former',
      heading: $localize`Former client`,
      text: $localize`You keep ${name}:name:’s plan and payments. Their training, check-ins and progress stay closed: you did not coach them when coaching ended.`,
      action: null,
    };
  }
  // A trainee on their own is told in the named coach's words (T15): nobody waits, and Max alone coaches.
  if (profile.release == null && trainsOnTheirOwn(profile)) {
    return profile.assignedCoachUserId === null
      ? {
          kind: 'onOwn',
          heading: $localize`${name}:name: trains on their own`,
          text: $localize`Nobody sees what ${name}:name: logs until you name a coach for them, yourself included. Their plan keeps running and they can still log.`,
          action: { label: $localize`Choose a coach`, queryParams: { action: 'coach' } },
        }
      : {
          kind: 'coached',
          heading: $localize`${name}:name: trains on their own`,
          text: $localize`${profile.assignedCoachName}:coach: sees what ${name}:name: logs and books their plans. As the owner you see ${name}:name:’s plan and payments.`,
          action: { label: $localize`Service & access`, queryParams: null },
        };
  }
  if (profile.assignedCoachUserId === null) {
    return {
      kind: 'waiting',
      heading: $localize`${name}:name: is waiting for a coach`,
      text: $localize`Nobody sees ${name}:name:’s training, nutrition, check-ins and progress until you give them a coach, yourself included. Their plan keeps running and they can still log.`,
      action: { label: $localize`Choose a coach`, queryParams: { action: 'coach' } },
    };
  }
  return {
    kind: 'coached',
    heading: $localize`${profile.assignedCoachName}:coach: coaches ${name}:name:`,
    text: $localize`As the owner you see ${name}:name:’s plan, payments and sessions. Their training, nutrition, check-ins and progress open only to their coach.`,
    action: { label: $localize`Service & access`, queryParams: null },
  };
}

/**
 * What every tab of one client's record shares: the client, their plans and the workspace
 * calendar, plus the page-level messages. Provided by `ClientWorkspace`, so each record gets its
 * own instance and it is gone when the coach leaves the record. The API decides everything; this
 * only keeps the latest answers in one place so the header and the tabs never disagree.
 */
@Injectable()
export class ClientWorkspaceContext {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  readonly clientId = signal('');
  readonly profile = signal<CoachClientDetails | null>(null);
  /** Plans and feature access; null until read, or when the read was refused. */
  readonly plans = signal<ClientCommercialOverview | null>(null);
  /** The workspace's own date, week start and time zone; never the browser's. */
  readonly workspace = signal<WorkspaceDetails | null>(null);
  /**
   * The client's overview (CLI-018): what needs the coach, the Overview's Needs you, and the server's
   * flag for a plan ending soon, which the header shows (critique B4a). Null until read.
   */
  readonly overview = signal<ClientProfileOverviewView | null>(null);
  /** The record's own read of the overview is under way: the header's plan pill waits for it. */
  readonly overviewPending = signal(false);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  /**
   * The server answered that this client is not here (404): an old link, another workspace, or,
   * for a coach, another coach's client (ADR 0026). Retrying can never help, so it is not an error.
   */
  readonly missing = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  /** A former client's record (ADR 0027) is read-only; the API refuses every change regardless. */
  readonly isFormer = computed(() => this.profile()?.release != null);
  /**
   * The caller coaches this client, so the private side is theirs to read (N9d1a). Presentation
   * only: the server withholds that side and refuses its routes (404) for anyone else.
   */
  readonly mayCoach = computed(() => this.profile()?.mayCoach !== false);
  /** A trainee of TB Gym's own space (CLI-026, T15), on Max too; never in a coach's space. */
  readonly trainee = computed(() => this.profile()?.trainee === true);
  /** A trainee Max does not coach (Free, Pro, or blocked with no tier): they train on their own (T15). */
  readonly onTheirOwn = computed(() => trainsOnTheirOwn(this.profile()));
  /**
   * Nobody coaches this current client (N9d1b): only the owner reaches them, to give them one. A trainee on their own
   * never waits (CLI-020); on Max they wait as a coach's client does.
   */
  readonly waitingForCoach = computed(() => {
    const profile = this.profile();
    return (
      profile !== null &&
      profile.release == null &&
      profile.assignedCoachUserId === null &&
      !trainsOnTheirOwn(profile)
    );
  });
  /** Why the private side is closed to the caller, or null when they coach the client. */
  readonly closedSide = computed(() => closedSide(this.profile()));
  /** Presentation only: the API decides who may reassign or release a client. */
  readonly isOwner = this.tenants.isOwner;

  /** Counts the router's navigations: each one is a new page. */
  private page = 0;
  /** The latest read of the plans and the page it was made for, so a tab on that page shares it. */
  private plansRead: {
    clientId: string;
    page: number;
    request: Promise<ClientCommercialOverview | null>;
  } | null = null;
  /** The latest read of the overview and the page it was made for, shared as the plans are. */
  private overviewRead: {
    clientId: string;
    page: number;
    request: Promise<ClientProfileOverviewView>;
  } | null = null;

  constructor() {
    this.scope.onReset(() => this.reset());
    const pages = inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => ++this.page);
    inject(DestroyRef).onDestroy(() => pages.unsubscribe());
  }

  /** Reads the record and its header context. Plans and calendar are optional to the page. */
  async load(clientId: string): Promise<void> {
    return this.scope.run('load', async (owner) => {
      this.clientId.set(clientId);
      this.loading.set(true);
      this.loadError.set(null);
      this.missing.set(false);
      try {
        const [profile, plans, workspace] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.getClient(clientId)),
            this.readPlans(clientId),
            firstValueFrom(this.api.getWorkspace()).catch(() => null),
          ]),
        );
        this.profile.set(profile);
        this.plans.set(plans);
        this.workspace.set(workspace);
        // A former client has no overview (404), and a blocked one's header says so without it.
        if (!profile.release && plans?.isRelationshipBlocked !== true) {
          this.overviewPending.set(true);
          void this.overviewForPage()
            .catch(() => null)
            .finally(() => {
              if (owner.current) this.overviewPending.set(false);
            });
        }
      } catch (error) {
        if (!owner.current) return;
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.missing.set(true);
          return;
        }
        this.loadError.set(
          apiErrorMessage(error, $localize`The client profile could not be loaded.`),
        );
      } finally {
        if (owner.current) this.loading.set(false);
      }
    });
  }

  /**
   * The plans for the page on screen, read once per page (audit UIQ-8): a tab that opens with the record takes
   * the record's own read, and a tab opened later reads them afresh, so a change made elsewhere shows. Rejects
   * when they cannot be read.
   */
  async plansForPage(): Promise<ClientCommercialOverview> {
    const clientId = this.clientId();
    const read = this.plansRead;
    const shared =
      read !== null && read.clientId === clientId && read.page === this.page
        ? await read.request
        : null;
    if (shared !== null) return shared;
    const plans = await firstValueFrom(this.api.getClientCommercialOverview(clientId));
    this.plansRead = { clientId, page: this.page, request: Promise.resolve(plans) };
    return plans;
  }

  /** The plans for the header and the renewal prompt when the Overview opens: read again unless this page has them. */
  async refreshPlans(): Promise<void> {
    return this.scope.run('plans', async (owner) => {
      const clientId = this.clientId();
      if (!clientId) return;
      try {
        const plans = await owner.wait(this.plansForPage());
        if (clientId === this.clientId()) this.plans.set(plans);
      } catch {
        // The header keeps what it had; the Service & access tab reports its own failures.
      }
    });
  }

  /**
   * The client's overview for the page on screen, read once per page as the plans are: the header and
   * the Overview that opens with it share one read, and a later page reads it afresh. A failed read is
   * not kept, so Try again reads again.
   */
  async overviewForPage(): Promise<ClientProfileOverviewView> {
    const clientId = this.clientId();
    const read = this.overviewRead;
    if (read !== null && read.clientId === clientId && read.page === this.page) {
      return read.request;
    }
    const request = firstValueFrom(this.api.getClientOverview(clientId));
    const mine = { clientId, page: this.page, request };
    this.overviewRead = mine;
    try {
      const overview = await request;
      if (clientId === this.clientId()) this.overview.set(overview);
      return overview;
    } catch (error) {
      if (this.overviewRead === mine) this.overviewRead = null;
      throw error;
    }
  }

  /** An overview a tab read for itself (Service & access reads its own after a change): the header follows. */
  setOverview(overview: ClientProfileOverviewView): void {
    this.overview.set(overview);
  }

  setProfile(profile: CoachClientDetails): void {
    this.profile.set(profile);
  }

  /** The plans a change answered with: every tab sees them, and this page asks for them no more. */
  setPlans(plans: ClientCommercialOverview): void {
    this.plans.set(plans);
    this.plansRead = {
      clientId: this.clientId(),
      page: this.page,
      request: Promise.resolve(plans),
    };
  }

  /**
   * One change to the client record, with the page's busy state and messages. The request must
   * return the updated record, which replaces the old one so every tab sees the same version.
   */
  async save(request: () => Observable<CoachClientDetails>, success: string): Promise<boolean> {
    return this.scope.run(
      'save',
      async (owner) => {
        this.busy.set(true);
        this.clearMessages();
        try {
          await owner.wait(this.csrf.refresh());
          this.profile.set(await owner.wait(firstValueFrom(request())));
          this.notice.set(success);
          return true;
        } catch (error) {
          if (!owner.current) return false;
          this.error.set(apiErrorMessage(error, $localize`The client profile could not be saved.`));
          return false;
        } finally {
          if (owner.current) this.busy.set(false);
        }
      },
      false,
    );
  }

  clearMessages(): void {
    this.error.set(null);
    this.notice.set(null);
  }

  /** Reads the plans and keeps the read as this page's; a refusal is null, which the page can do without. */
  private readPlans(clientId: string): Promise<ClientCommercialOverview | null> {
    const request = firstValueFrom(this.api.getClientCommercialOverview(clientId)).catch(
      () => null,
    );
    this.plansRead = { clientId, page: this.page, request };
    return request;
  }

  private reset(): void {
    this.plansRead = null;
    this.overviewRead = null;
    this.overview.set(null);
    this.overviewPending.set(false);
    this.profile.set(null);
    this.plans.set(null);
    this.workspace.set(null);
    this.loading.set(false);
    this.loadError.set(null);
    this.missing.set(false);
    this.busy.set(false);
    this.clearMessages();
  }
}
