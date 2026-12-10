import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { firstValueFrom, type Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ClientSelfProfile, WorkspaceDetails } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import type { HoldsUnsavedWork } from '../../core/forms/leave-guard';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { deviceToday, isoWeekdayOfName } from '../../ui/calendar';
import { UiConfirm } from '../../ui/confirm';
import { UiDialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { UiToast } from '../../ui/toast';
import { AnswersApi } from '../answers/answers-api';
import type { FirstRun } from '../answers/answers.models';
import { YourAnswers } from '../answers/your-answers';
import { IntakeProfile } from '../intake/intake-profile';
import { IntakeSteps } from '../intake/intake-steps';
import {
  healthClosedRefusal,
  isHealthStepClosed,
  type IntakeOutcome,
  type IntakeSaver,
  type IntakeSubject,
} from '../intake/intake.models';

/**
 * My profile (R5.3b, M8). A new client answers a few short questions as steps, each saved at its end;
 * once those are done the page shows the answers as cards with an Edit on each. The page owns the
 * profile and every write, as its own workspace's, so a late answer never lands in another workspace.
 *
 * A trainee of TB Gym's own space whom Max does not coach reads it as Your answers (the trainee fix plan's CX13b2;
 * the coachless plan's R12): no set-up steps, whatever their status, but their answers to TB Gym's questions, each
 * with Change, and then About you as the cards draw it, holding them only to what the server holds them to.
 */
@Component({
  selector: 'app-client-profile-page',
  imports: [
    Button,
    ButtonLink,
    Icon,
    IntakeProfile,
    IntakeSteps,
    RouterLink,
    Skeleton,
    UiConfirm,
    YourAnswers,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './client-profile.html',
  styleUrl: './client-profile.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class ClientProfilePage implements HoldsUnsavedWork {
  private readonly api = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly auth = inject(AuthStore);
  private readonly units = inject(AccountWeightUnit);
  private readonly answersApi = inject(AnswersApi);
  private readonly selves = inject(ClientSelfStore);
  private readonly pageTitle = inject(Title);
  private readonly toast = inject(UiToast);
  private readonly dialogs = inject(UiDialog);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private loadedTenantId: string | null = null;

  protected readonly closeLabel = $localize`Close`;
  protected readonly loadingLabel = $localize`Loading your profile…`;
  protected readonly leaveMessage = $localize`The answers on this step aren’t saved. If you leave now, they are lost.`;
  protected readonly leaveConfirm = $localize`Leave without saving`;
  protected readonly leaveCancel = $localize`Stay`;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly profile = signal<ClientSelfProfile | null>(null);
  private readonly workspace = signal<WorkspaceDetails | null>(null);
  /** The first run's read, for Your answers (where they train asked, the starter followed); null when unread. */
  protected readonly firstRun = signal<FirstRun | null>(null);
  /** Set when the last step has just finished setting up, to say so before the answers. */
  protected readonly justFinished = signal(false);
  private readonly stepsDirty = signal(false);

  /** Today in the coaching space, never the browser's: the adult rule is decided there. */
  protected readonly today = computed(() => this.workspace()?.currentDate ?? deviceToday());
  protected readonly firstDay = computed(() => isoWeekdayOfName(this.workspace()?.weekStartsOn));
  protected readonly weekStartsOn = computed(() => this.workspace()?.weekStartsOn ?? null);
  protected readonly weightUnit = this.auth.weightUnit;
  protected readonly spaceName = computed(
    () => this.tenants.selectedMembership()?.tenantName ?? '',
  );
  protected readonly firstName = computed(() => this.profile()?.firstName ?? '');
  protected readonly settingUp = computed(
    () => this.profile() !== null && this.profile()!.onboardingStatus !== 'Completed',
  );
  /**
   * Who reads the page (T3), from the profile it reads itself, so it needs no other read: `unknown`
   * while it loads or when it fails, and then words true for anyone.
   */
  protected readonly voice = computed(() => voiceOf(this.profile()));
  /** A coach's client and a trainee Max coaches keep their coach's words. */
  protected readonly coachVoice = computed(
    () => this.voice() === 'client' || this.voice() === 'max',
  );
  /** A trainee off Max: the page is Your answers, with no set-up steps (CX13b2). */
  protected readonly ownAnswers = computed(() => this.voice() === 'trainee');
  /** The answers are the person's own, in their voice, for the steps and the sheets. */
  protected readonly subject = computed<IntakeSubject>(() => ({
    kind: 'self',
    voice: this.voice(),
  }));

  /** What the steps and the sheets save through: this page's own writes. */
  protected readonly saver: IntakeSaver = {
    save: (request) =>
      this.write(
        'save',
        () => this.api.updateSelfIntake(request),
        $localize`Your answers could not be saved. Try again.`,
      ),
    complete: async (request) => {
      const outcome = await this.write(
        'complete',
        () => this.api.completeSelfOnboarding(request),
        $localize`Setting up could not be finished. Try again.`,
        true,
      );
      // The starting weight's unit becomes the account's while none was chosen (CX45b1, as a pick in the
      // player does): only the person's own finish, only once it succeeded, never over a chosen unit. A trainee
      // off Max has no set-up, so it never reaches them (CX13b2): their unit comes from the first weighted set.
      if (outcome.ok && !this.ownAnswers()) this.units.adopt(request.initialBodyweightUnit);
      return outcome;
    },
  };

  constructor() {
    const unregister = inject(UnsavedWork).register(this);
    inject(DestroyRef).onDestroy(unregister);
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.profile.set(null);
      this.workspace.set(null);
      this.firstRun.set(null);
      this.state.set('loading');
      this.justFinished.set(false);
      this.stepsDirty.set(false);
    });
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    // The route's title is My profile's; a trainee off Max's tab says Your answers once the page knows.
    effect(() => {
      if (this.ownAnswers()) this.pageTitle.setTitle($localize`Your answers | TB Gym`);
    });
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenantId) {
        this.loadedTenantId = tenantId;
        void this.load();
      }
    });
  }

  protected setStepsDirty(dirty: boolean): void {
    this.stepsDirty.set(dirty);
  }

  /** Asks before the router, a workspace switch or a sign-out drops answers typed on a step (plan §9). */
  async canLeave(): Promise<boolean> {
    // Your answers has no steps: a Max that ended under one took them away with what was typed.
    if (!this.stepsDirty() || this.ownAnswers()) return true;
    const dialog = this.dialogs.open<boolean>(this.leaveDialog(), {
      title: $localize`Leave without saving?`,
      closeLabel: this.closeLabel,
      closeOnNavigation: false,
    });
    return (await firstValueFrom(dialog.closed)) === true;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.stepsDirty() && !this.ownAnswers()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      this.state.set('loading');
      try {
        const [profile, workspace] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.getSelfProfile()),
            // The workspace's own date and week; a client who cannot read it gets the device's.
            firstValueFrom(this.api.getWorkspace()).catch(() => null),
          ]),
        );
        // Your answers reads the first run too (where they train asked, the starter followed); a failed read
        // leaves the place row to a place kept and reads no reveal.
        const firstRun =
          voiceOf(profile) === 'trainee'
            ? await owner.wait(this.answersApi.firstRun().catch(() => null))
            : null;
        this.keep(profile);
        this.workspace.set(workspace);
        this.firstRun.set(firstRun);
        this.state.set('ready');
      } catch {
        if (!owner.current) return;
        this.state.set('error');
      }
    });
  }

  protected showAnswers(): void {
    this.justFinished.set(false);
  }

  /** Your answers' change, or the profile read again after a conflict. */
  protected acceptAnswers(profile: ClientSelfProfile): void {
    this.keep(profile);
  }

  /**
   * The profile as it now stands, here and in the store every client screen reads, so a goal changed on Your answers
   * reaches Food's plate guide at once (CX17c item 3) without another read.
   */
  private keep(profile: ClientSelfProfile): void {
    this.profile.set(profile);
    this.selves.accept(profile);
  }

  private async write(
    lane: string,
    request: () => Observable<ClientSelfProfile>,
    fallback: string,
    finishing = false,
  ): Promise<IntakeOutcome> {
    return this.scope.run<IntakeOutcome>(
      lane,
      async (owner) => {
        try {
          await owner.wait(this.csrf.refresh());
          const profile = await owner.wait(firstValueFrom(request()));
          this.keep(profile);
          if (finishing) {
            this.stepsDirty.set(false);
            this.justFinished.set(true);
          }
          return { ok: true };
        } catch (error) {
          if (!owner.current) return { ok: false, message: '' };
          if (isHealthStepClosed(error)) {
            // The Health step closed since the page read it (Max ended, N9c5a): read the profile
            // again so the step and its Edit close; a failed read keeps the page as it is.
            const fresh = await firstValueFrom(this.api.getSelfProfile()).catch(() => null);
            if (!owner.current) return { ok: false, message: '' };
            const steps = this.settingUp() && !this.ownAnswers();
            if (fresh) this.keep(fresh);
            const message = healthClosedRefusal(this.subject());
            // Max ended under a step: the page is Your answers now and the step is gone, so the toast says why.
            if (steps && this.ownAnswers()) {
              this.stepsDirty.set(false);
              this.toast.show(message);
            }
            return { ok: false, message };
          }
          return { ok: false, message: apiErrorMessage(error, fallback) };
        }
      },
      { ok: false, message: '' },
    );
  }
}
