import { formatDate } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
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
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type {
  CoachClientProgramView,
  FeatureAccessReason,
  LiftStandingView,
  TrainingMesocycleView,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Control } from '../../ui/field';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { Skeleton } from '../../ui/skeleton';
import { StatusPill } from '../../ui/status-pill';
import { UiDialog } from '../../ui/dialog';
import { UiSheet } from '../../ui/sheet';
import { ClientActions } from './client-actions';
import {
  freeAloneLine,
  onFreeAlone,
  planChoices,
  planPaid,
  programWriteError,
  type ClientSees,
} from './client-program-forms.models';
import { ClientProgramApi } from './client-program-api';
import {
  blockCard,
  focusBlockId,
  otherBlocks,
  programMenu,
  type BlockCard,
  type ProgramContext,
  type SessionCard,
  type WeekColumn,
} from './client-program.models';
import { trainingClosed } from './client-profile.models';
import { ClientStrength } from './client-strength';
import { ClientWorkspaceContext } from './client-workspace.context';
import { ProgramAssign } from './program-assign';
import {
  ProgramCancel,
  ProgramClientSees,
  ProgramComplete,
  ProgramRename,
  ProgramReschedule,
} from './program-block-dialogs';
import { type FirstMaxes, maxesKey, ProgramMaxes } from './program-maxes';
import { ProgramMaxesUpdate } from './program-maxes-update';
import { ProgramNextBlock } from './program-next-block';
import { ProgramSession } from './program-session';
import { ProgramWeights } from './program-weights';
import {
  applyError,
  appliedNotice,
  canApply,
  LiftWeightApplier,
  nothingToApplyNotice,
} from './lift-weights';

/**
 * A client's Training (C3): the program as a timeline, weeks side by side with their sessions, the
 * current week in front. The server decides which program is running, what state each session is in
 * (TRN-020, TRN-022) and whether the plan lets the coach see any of it; this draws that and offers
 * what a coach can do about the program, behind one Actions menu (plan §2 rule 5).
 */
@Component({
  selector: 'app-client-program',
  imports: [
    Button,
    ButtonLink,
    Checkbox,
    ClientActions,
    ClientStrength,
    Control,
    EmptyState,
    ProgramAssign,
    ProgramCancel,
    ProgramClientSees,
    ProgramComplete,
    ProgramMaxes,
    ProgramMaxesUpdate,
    ProgramNextBlock,
    ProgramRename,
    ProgramReschedule,
    ProgramSession,
    ProgramWeights,
    RouterLink,
    Skeleton,
    StatusPill,
    UiDisclosure,
    UiDisclosureContent,
  ],
  templateUrl: './client-program.html',
  styleUrls: ['./client-program.scss', './client-program-history.scss'],
})
export class ClientProgram {
  private readonly api = inject(ApiClient);
  private readonly programApi = inject(ClientProgramApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sheets = inject(UiSheet);
  private readonly dialogs = inject(UiDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly applier = new LiftWeightApplier();
  private readonly locale = inject(LOCALE_ID);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private loadedKey: string | null = null;
  private focusedKey: string | null = null;

  protected readonly context = inject(ClientWorkspaceContext);
  protected readonly read = signal<CoachClientProgramView | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  /** The shown program's maxes, read before the page first draws; the panel reads them itself after that. */
  protected readonly maxesFirst = signal<FirstMaxes | null>(null);
  /** The program the coach picked from the list; otherwise the one the page opens on. */
  private readonly picked = signal<string | null>(null);
  /** The week a phone shows; null until one is chosen, then the program's own opening week. */
  private readonly pickedWeek = signal<number | null>(null);
  protected readonly sharing = signal(false);
  protected readonly active = signal<{ week: WeekColumn; session: SessionCard } | null>(null);
  /**
   * How many changes this page has made. Each may add or rename a program's training max, which the
   * strength history below lists (STR-015), so the card reads its list again after each one.
   */
  protected readonly changes = signal(0);

  protected readonly assignSheet = viewChild.required<TemplateRef<unknown>>('assignSheet');
  protected readonly nextSheet = viewChild.required<TemplateRef<unknown>>('nextSheet');
  protected readonly maxesSheet = viewChild.required<TemplateRef<unknown>>('maxesSheet');
  protected readonly renameDialog = viewChild.required<TemplateRef<unknown>>('renameDialog');
  protected readonly clientSeesDialog =
    viewChild.required<TemplateRef<unknown>>('clientSeesDialog');
  protected readonly sessionSheet = viewChild.required<TemplateRef<unknown>>('sessionSheet');
  protected readonly rescheduleDialog =
    viewChild.required<TemplateRef<unknown>>('rescheduleDialog');
  protected readonly completeDialog = viewChild.required<TemplateRef<unknown>>('completeDialog');
  protected readonly cancelDialog = viewChild.required<TemplateRef<unknown>>('cancelDialog');
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  protected readonly loadingLabel = $localize`Loading the program…`;
  // Not "Actions": the client's header above already has an Actions menu of its own.
  protected readonly actionsLabel = $localize`Manage program`;
  protected readonly closeLabel = $localize`Close`;
  protected readonly emptyHeading = $localize`No program yet`;

  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly firstName = computed(() => this.context.profile()?.firstName ?? '');

  /**
   * Every lift whose standing moves a weight in its next workout (N6c, STR-020), from the program read: the
   * coach's weekly homework for this client. A former client's record is read-only (ADR 0027), so none.
   */
  protected readonly weightsToApply = computed(() =>
    this.context.isFormer() ? [] : (this.read()?.liftStandings ?? []).filter(canApply),
  );
  /** The label of every week's share box; each box also names its week for assistive technology. */
  protected readonly shareText = computed(() => $localize`Shared with ${this.firstName()}:name:`);
  protected readonly emptyDescription = computed(() => {
    const name = this.firstName();
    if (this.context.isFormer()) return $localize`${name}:name: had no program here.`;
    // Free covers a trainee's own workouts, never a program (N9c5a): nothing to assign until a plan is.
    if (!this.canAssign() && onFreeAlone(this.context.plans()?.enrollments ?? [])) {
      return freeAloneLine(name);
    }
    const starts = this.bookedStart();
    return starts
      ? $localize`${name}:name:’s plan starts ${starts}:date:. Assign a program now and ${name}:name: sees it from that day.`
      : $localize`Assign a program and ${name}:name: sees it as soon as its first week opens.`;
  });
  protected readonly today = computed(
    () => this.read()?.localDate ?? this.context.workspace()?.currentDate ?? '',
  );
  private readonly programContext = computed<ProgramContext>(() => ({
    locale: this.locale,
    today: this.today(),
    firstName: this.firstName(),
    timeZone: this.context.workspace()?.timeZoneId ?? null,
  }));

  private readonly blocks = computed(() => this.read()?.blocks ?? []);
  private readonly openId = computed(() => {
    const picked = this.picked();
    return picked && this.blocks().some((block) => block.id === picked)
      ? picked
      : focusBlockId(this.blocks());
  });

  /** The program in front of the coach, as its header and timeline. */
  protected readonly card = computed<BlockCard | null>(() => {
    const block = this.blocks().find((item) => item.id === this.openId());
    return block ? blockCard(block, this.programContext()) : null;
  });
  protected readonly others = computed(() =>
    otherBlocks(this.blocks(), this.openId(), this.programContext()),
  );
  protected readonly hasOthers = computed(
    () => this.others().coming.length + this.others().earlier.length > 0,
  );

  /**
   * "Can see finished programs" (TRN-031); the read leaves it out while training is closed, and a former client's
   * record is read-only (ADR 0027, F10), so it is not offered there.
   */
  protected readonly finishedPrograms = computed(() =>
    this.context.isFormer() ? null : (this.read()?.finishedPrograms ?? null),
  );
  /** Why the last change was refused, said under the box: the page's banner is far above it. */
  protected readonly finishedProblem = signal<string | null>(null);
  protected readonly finishedProgramsHelp = computed(
    () =>
      $localize`Turn this off and ${this.firstName()}:name: no longer sees finished programs on Training. Their running and next programs, logged workouts, records and progress stay.`,
  );

  /** The week a phone shows; every week shows on a wide screen. */
  protected readonly shownWeek = computed(() => this.pickedWeek() ?? this.card()?.openWeek ?? 1);

  /**
   * A program can be assigned under a plan that includes training and is neither cancelled nor over, never on a
   * former client's record, which the owner reads with no action (ADR 0027, F10).
   */
  protected readonly canAssign = computed(() => {
    if (this.context.isFormer()) return false;
    const plans = this.context.plans();
    return plans ? planChoices(plans.enrollments, this.locale).length > 0 : true;
  });

  protected readonly menu = computed(() =>
    this.context.isFormer()
      ? []
      : programMenu(this.card(), this.canAssign(), this.programContext()),
  );

  /**
   * The one filled button on the page, only when the coach has nothing running or coming to look
   * after: the program in front of them is over and no other is lined up.
   */
  protected readonly needsProgram = computed(() => {
    const card = this.card();
    return card !== null && card.terminal && this.others().coming.length === 0 && this.canAssign();
  });

  protected readonly closedReason = computed(() => {
    const view = this.read();
    return view && !view.isAllowed ? (view.accessReason as FeatureAccessReason) : null;
  });

  /** Why training is not shown, in a sentence. */
  protected readonly closedLine = computed(() => {
    const reason = this.closedReason();
    return reason === null ? '' : trainingClosed(reason, this.firstName());
  });

  /**
   * The day a booked plan begins, while the coach can already read its training and the client cannot
   * (TRN-023); null while the plan runs.
   */
  private readonly bookedStart = computed(() => {
    const view = this.read();
    if (!view?.isAllowed || view.accessReason === 'Granted') return null;
    const from = this.context
      .plans()
      ?.featureAccess.find((item) => item.feature === 'Training')?.accessibleFrom;
    return from ? formatDate(from, 'EEE d MMM', this.locale) : null;
  });

  /** Whether the plan the program in front of the coach sits under is paid, for the dialog's words. */
  protected readonly cardPlanPaid = computed(() => {
    const id = this.blocks().find((block) => block.id === this.openId())?.enrollmentId;
    return planPaid(this.context.plans()?.enrollments.find((plan) => plan.id === id));
  });

  /**
   * Beside the program: the client does not see it yet, and from when they will. A program the coach
   * shows Now says so among its own facts instead.
   */
  protected readonly bookedLine = computed(() => {
    const view = this.read();
    if (!view?.isAllowed || view.accessReason === 'Granted') return '';
    const card = this.card();
    if (card?.status === 'Planned' && card.revealAll) return '';
    const name = this.firstName();
    const starts = this.bookedStart();
    if (view.accessReason === 'PaymentRequired') {
      return starts
        ? $localize`${name}:name: sees it from ${starts}:date:, once the plan is paid`
        : $localize`${name}:name: sees it once the next plan is paid and starts`;
    }
    return starts
      ? $localize`${name}:name: sees it from ${starts}:date:, when the plan starts`
      : $localize`${name}:name: sees it once the plan starts`;
  });

  /** There is nothing to open on the service page when the person has simply left. */
  protected readonly canOpenService = computed(() => this.closedReason() !== 'MembershipInactive');

  constructor() {
    this.scope.onReset(() => this.reset());
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      const clientId = this.context.clientId();
      const workspace = this.context.workspace();
      const key = tenantId && clientId && workspace ? `${tenantId}:${clientId}` : null;
      if (key && key !== this.loadedKey) {
        this.loadedKey = key;
        void this.load(true);
      }
    });

    // "Assign program" from the header or Today arrives as `?action=assign`: open it once the page
    // has loaded, then take the word out of the address so Back and a reload do not reopen it.
    effect(() => {
      if (this.query().get('action') !== 'assign' || this.state() !== 'ready') return;
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      if (this.canAssign()) this.openAssign();
    });

    // Review weights from Today, Clients, the Overview or the chat's panel arrives as `?action=weights` (notes plan
    // N6d): once the program has loaded, Weights to apply comes into view with the coach's focus on its heading, or,
    // when nothing is left to apply, the program's title with a line saying so. The word leaves the address, without
    // the router scrolling back up, so Back and a reload do not do it again.
    effect(() => {
      if (this.query().get('action') !== 'weights' || this.state() !== 'ready') return;
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
        scroll: 'manual',
      });
      untracked(() => {
        if (this.weightsToApply().length === 0 && this.read()?.isAllowed) {
          this.context.notice.set(nothingToApplyNotice(this.firstName()));
        }
        afterNextRender(
          () => {
            const root = this.host.nativeElement;
            const target =
              root.querySelector<HTMLElement>('#weights-title') ??
              root.querySelector<HTMLElement>('#program-title');
            target?.scrollIntoView?.({ block: 'center' });
            target?.focus({ preventScroll: true });
          },
          { injector: this.injector },
        );
      });
    });

    // A client's note on a workout links here as `?session=<id>` (R5.1c): that session's sheet opens
    // once the program has loaded, and the word leaves the address so Back does not reopen it.
    effect(() => {
      const sessionId = this.query().get('session');
      if (!sessionId || this.state() !== 'ready') return;
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { session: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      untracked(() => {
        for (const week of this.card()?.weeks ?? []) {
          const session = week.sessions.find((item) => item.id === sessionId);
          if (session) {
            this.openSession(week, session);
            return;
          }
        }
      });
    });

    // On a wide screen the weeks overflow sideways; bring the current one into view, once per program.
    effect(() => {
      const card = this.card();
      if (!card || this.focusedKey === card.id) return;
      this.focusedKey = card.id;
      afterNextRender(() => this.centreCurrentWeek(), { injector: this.injector });
    });
  }

  protected load(first = false): Promise<void> {
    return this.scope.run('load', async (owner) => {
      const drawing = first || this.read() === null;
      if (drawing) this.state.set('loading');
      try {
        const read = await owner.wait(
          firstValueFrom(this.programApi.getProgram(this.context.clientId())),
        );
        // The program's maxes come with its first drawing, so the page is laid out once, with the maxes
        // beside it or without them, instead of moving when they arrive (audit UIQ-5).
        if (drawing) this.maxesFirst.set(await owner.wait(this.readFirstMaxes(read)));
        this.read.set(read);
        this.state.set('ready');
      } catch {
        if (!owner.current) return;
        if (this.read() !== null && !first) {
          // A reread after a change failed: keep what is on screen rather than blanking it.
          this.context.error.set(
            $localize`The program could not be refreshed. Reload the page to see it as it is now.`,
          );
        } else {
          this.state.set('error');
        }
      }
    });
  }

  /** The maxes of the program the page opens on; null when there is none, or they cannot be read yet. */
  private async readFirstMaxes(read: CoachClientProgramView): Promise<FirstMaxes | null> {
    if (!read.isAllowed) return null;
    const picked = this.picked();
    const id =
      picked && read.blocks.some((block) => block.id === picked)
        ? picked
        : focusBlockId(read.blocks);
    const block = read.blocks.find((item) => item.id === id);
    if (!block) return null;
    try {
      const view = await firstValueFrom(this.programApi.getTrainingMaxes(block.id));
      return { key: maxesKey(block.id, Number(block.version)), view };
    } catch {
      // The panel reads them itself and says so if it cannot.
      return null;
    }
  }

  protected openBlock(id: string): void {
    // Another program's maxes, and this one's again later, are read by the panel itself.
    this.maxesFirst.set(null);
    this.picked.set(id);
    this.pickedWeek.set(null);
    this.focusedKey = null;
    this.finishedProblem.set(null);
    this.context.clearMessages();
  }

  protected chooseWeek(number: number): void {
    this.pickedWeek.set(number);
  }

  // ---------- the Actions menu ----------

  protected onAction(action: string): void {
    const name = this.card()?.name ?? '';
    switch (action) {
      case 'assign':
        return this.openAssign();
      case 'rename':
        return this.open(
          this.dialogs,
          this.renameDialog(),
          $localize`Rename program`,
          () => $localize`The program was renamed.`,
        );
      case 'next-block':
        return this.open(
          this.sheets,
          this.nextSheet(),
          $localize`Build next block`,
          () => $localize`The new weeks are added to ${name}:program:.`,
        );
      case 'edit-weeks': {
        const id = this.card()?.id;
        if (id) void this.router.navigate([id, 'edit'], { relativeTo: this.route });
        return;
      }
      case 'reschedule':
        return this.open(
          this.dialogs,
          this.rescheduleDialog(),
          $localize`Reschedule`,
          () => $localize`${name}:program: is moved.`,
        );
      case 'complete':
        return this.open(
          this.dialogs,
          this.completeDialog(),
          $localize`Close program`,
          () => $localize`${name}:program: is closed.`,
        );
      case 'cancel':
        return this.open(
          this.dialogs,
          this.cancelDialog(),
          $localize`Cancel program`,
          () => $localize`${name}:program: is cancelled.`,
        );
      case 'client-sees':
        return this.openClientSees();
      case 'reveal-all':
        return void this.setReveal(true);
      case 'reveal-weekly':
        return void this.setReveal(false);
      case 'ask-effort':
        return void this.setAskEffort(true);
      case 'stop-effort':
        return void this.setAskEffort(false);
    }
  }

  protected openAssign(): void {
    const ref = this.sheets.open<TrainingMesocycleView | null>(this.assignSheet(), {
      title: $localize`Assign program`,
      closeLabel: this.closeLabel,
    });
    ref.closed.subscribe((assigned) => {
      if (!assigned) return;
      this.done(
        $localize`${assigned.name}:program: is assigned to ${this.firstName()}:name:. It starts ${formatDate(assigned.startDate, 'EEE d MMM', this.locale)}:date:.`,
      );
    });
  }

  /** "The client sees it" (TRN-023): the dialog answers with the choice it saved, or null. */
  private openClientSees(): void {
    const name = this.card()?.name ?? '';
    const firstName = this.firstName();
    const paid = this.cardPlanPaid();
    const ref = this.dialogs.open<ClientSees | null>(this.clientSeesDialog(), {
      title: $localize`The client sees it`,
      closeLabel: this.closeLabel,
    });
    ref.closed.subscribe((sees) => {
      if (!sees) return;
      this.done(
        sees === 'firstDay'
          ? $localize`${firstName}:name: sees ${name}:program: from its first day.`
          : paid
            ? $localize`${firstName}:name: can read ${name}:program: now.`
            : $localize`${firstName}:name: can read ${name}:program: once the plan is paid.`,
      );
    });
  }

  /** Change the program's training maxes for the coming weeks (P2). */
  protected openMaxesUpdate(): void {
    this.open(
      this.sheets,
      this.maxesSheet(),
      $localize`Update training maxes`,
      () => $localize`Training maxes updated. The weeks still to come follow them.`,
    );
  }

  protected openSession(week: WeekColumn, session: SessionCard): void {
    this.active.set({ week, session });
    const ref = this.sheets.open<boolean>(this.sessionSheet(), {
      title: session.name,
      closeLabel: this.closeLabel,
    });
    ref.closed.subscribe((swapped) => {
      if (swapped) this.done($localize`${session.name}:session: was swapped.`);
    });
  }

  /** Opens a sheet or dialog on a template; a `true` result means the program changed. */
  private open(
    surface: UiSheet | UiDialog,
    template: TemplateRef<unknown>,
    title: string,
    notice: () => string,
  ): void {
    const ref = surface.open<boolean>(template, { title, closeLabel: this.closeLabel });
    ref.closed.subscribe((changed) => {
      if (changed) this.done(notice());
    });
  }

  /**
   * The panel's apply (N6c): the page writes, says what happened in its notice or its alert (both outlive the
   * panel, which goes once nothing is left), reads the program again, and keeps the coach where they were: on the
   * panel while it lists more, else on the program's title.
   */
  protected readonly applyFromPanel = async (views: readonly LiftStandingView[]): Promise<void> => {
    try {
      await this.applyAndRead(views);
    } catch (error) {
      this.context.notice.set(null);
      this.context.error.set(applyError(error, this.firstName()));
      await this.load();
    }
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        (
          root.querySelector<HTMLElement>('#weights-title') ??
          root.querySelector<HTMLElement>('#program-title')
        )?.focus();
      },
      { injector: this.injector },
    );
  };

  /**
   * A session sheet's apply: the page writes and reads the program behind the sheet, whether or not the sheet is
   * still open when the answer comes; the sheet says what happened where the coach is.
   */
  protected readonly applyFromSheet = async (
    views: readonly LiftStandingView[],
  ): Promise<string> => {
    try {
      return await this.applyAndRead(views);
    } catch (error) {
      void this.load();
      throw error;
    }
  };

  private async applyAndRead(views: readonly LiftStandingView[]): Promise<string> {
    const applied = await this.applier.apply(this.context.clientId(), views);
    const notice = appliedNotice(applied, views, this.firstName(), this.locale);
    this.context.error.set(null);
    this.context.notice.set(notice);
    this.changes.update((count) => count + 1);
    await this.load();
    return notice;
  }

  /** A change was made: say so, and read the program and the strength history again. */
  private done(notice: string): void {
    this.context.error.set(null);
    this.context.notice.set(notice);
    this.changes.update((count) => count + 1);
    void this.load();
  }

  // ---------- sharing a week ----------

  protected async toggleShare(week: WeekColumn, input: HTMLInputElement): Promise<void> {
    const card = this.card();
    if (!card || card.terminal || this.sharing()) {
      input.checked = week.share !== 'unshared';
      return;
    }
    const shared = input.checked;
    this.sharing.set(true);
    this.context.clearMessages();
    try {
      await this.csrf.refresh();
      await firstValueFrom(
        this.api.setMesocycleWeekPublished(card.id, week.id, {
          isPublished: shared,
          version: card.version,
        }),
      );
      this.context.notice.set(
        shared
          ? $localize`${week.title}:week: is shared with ${this.firstName()}:name:.`
          : $localize`${week.title}:week: is no longer shared with ${this.firstName()}:name:.`,
      );
    } catch (error) {
      // The box was ticked by hand; put it back to what the server still holds.
      input.checked = !shared;
      this.context.error.set(
        programWriteError(error, $localize`The week could not be changed.`, this.firstName()),
      );
    } finally {
      // The next change must carry the version this one produced, so the boxes stay disabled until
      // the program has been read again.
      await this.load();
      this.sharing.set(false);
    }
  }

  private async setReveal(all: boolean): Promise<void> {
    const card = this.card();
    if (!card || this.sharing()) return;
    this.sharing.set(true);
    this.context.clearMessages();
    try {
      await this.csrf.refresh();
      await firstValueFrom(
        this.api.updateMesocycleVisibility(card.id, { revealAllWeeks: all, version: card.version }),
      );
      this.context.notice.set(
        all
          ? $localize`${this.firstName()}:name: now sees every shared week.`
          : $localize`Shared weeks now open as they start.`,
      );
    } catch (error) {
      this.context.error.set(
        programWriteError(error, $localize`The setting could not be changed.`, this.firstName()),
      );
    } finally {
      await this.load();
      this.sharing.set(false);
    }
  }

  /** "Ask how hard each set felt" (TRN-023, review plan F7), changed as the visibility above is. */
  private async setAskEffort(ask: boolean): Promise<void> {
    const card = this.card();
    if (!card || this.sharing()) return;
    this.sharing.set(true);
    this.context.clearMessages();
    try {
      await this.csrf.refresh();
      await firstValueFrom(
        this.api.updateMesocycleSetEffort(card.id, { askSetEffort: ask, version: card.version }),
      );
      this.context.notice.set(
        ask
          ? $localize`${this.firstName()}:name: is asked how hard each set felt.`
          : $localize`${this.firstName()}:name: is no longer asked how hard each set felt.`,
      );
    } catch (error) {
      this.context.error.set(
        programWriteError(error, $localize`The setting could not be changed.`, this.firstName()),
      );
    } finally {
      await this.load();
      this.sharing.set(false);
    }
  }

  // ---------- finished programs ----------

  /**
   * The server keeps them from the client's Training page (TRN-031); this only says which way. The box
   * is never disabled, so keyboard focus stays on it through the save: a press meanwhile is put back.
   */
  protected async toggleFinishedPrograms(input: HTMLInputElement): Promise<void> {
    const finished = this.finishedPrograms();
    if (!finished || this.sharing()) {
      input.checked = finished?.canSeeFinishedPrograms ?? true;
      return;
    }
    const canSee = input.checked;
    const name = this.firstName();
    this.sharing.set(true);
    this.finishedProblem.set(null);
    this.context.clearMessages();
    try {
      await this.csrf.refresh();
      await firstValueFrom(
        this.programApi.setFinishedPrograms(this.context.clientId(), {
          canSeeFinishedPrograms: canSee,
          version: finished.version,
        }),
      );
      this.context.notice.set(
        canSee
          ? $localize`${name}:name: can see finished programs.`
          : $localize`${name}:name: no longer sees finished programs.`,
      );
    } catch (error) {
      // The box was ticked by hand; put it back to what the server still holds.
      input.checked = !canSee;
      this.finishedProblem.set(
        programWriteError(error, $localize`The setting could not be changed. Try again.`, name),
      );
    } finally {
      await this.load();
      this.sharing.set(false);
    }
  }

  // ---------- the timeline ----------

  /** Scrolls the week strip, not the page, so the current week sits in the middle of the strip. */
  private centreCurrentWeek(): void {
    const strip = this.scroller()?.nativeElement;
    const current = strip?.querySelector<HTMLElement>('.week.current');
    if (!strip || !current || strip.scrollWidth <= strip.clientWidth) return;
    const inner = strip.getBoundingClientRect();
    const week = current.getBoundingClientRect();
    strip.scrollLeft += week.left - inner.left - (inner.width - week.width) / 2;
  }

  private reset(): void {
    this.loadedKey = null;
    this.focusedKey = null;
    this.read.set(null);
    this.maxesFirst.set(null);
    this.state.set('loading');
    this.picked.set(null);
    this.pickedWeek.set(null);
    this.sharing.set(false);
    this.finishedProblem.set(null);
    this.active.set(null);
  }
}
