import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  type DestroyRef,
  EnvironmentInjector,
  inject,
  Injectable,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { WorkspaceCalendar } from '../../core/tenancy/workspace-calendar';
import { deviceToday } from '../../ui/calendar';
import { UiSheet } from '../../ui/sheet';
import { HealthCheckSheet } from './health-check-sheet';
import { asksHealthCheck, HEALTH_CHECK_KEPT, healthCheckStillAnswers } from './health-check.models';

/** How a page asks the self-check. */
export interface HealthCheckOptions {
  /** Over the player, which is always dark (R6.1a): the sheet is drawn dark. Elsewhere it follows the page. */
  readonly mode?: 'dark';
  /**
   * False over the player, whose Back closes the top modal alone through `closeTopOnBack` (CX05b1); the kit's default
   * elsewhere, where a Back closes the sheet and the page leaves.
   */
  readonly closeOnNavigation?: boolean;
  /** Races each read the gate waits on: the player's limit (CX05a's `PlayerDeadline.settle`). */
  readonly within?: <T>(pending: Promise<T>) => Promise<T>;
  /** The asking page: when it goes, the sheet goes with it, which answers stop. */
  readonly until?: DestroyRef;
}

/** Holds the sheet's template, which the kit's sheet draws: `UiSheet.open` takes a template, not a component. */
@Component({
  selector: 'app-health-check-host',
  imports: [HealthCheckSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #content let-sheet>
      <app-health-check-sheet (done)="sheet.close(true)" />
    </ng-template>
  `,
})
class HealthCheckHost {
  readonly content = viewChild.required<TemplateRef<unknown>>('content');
}

/**
 * The health self-check's gate (CLI-031; the coachless plan's default 16 and R21). A page awaits `ask()` right before
 * the write that starts a session TB Gym hands over or one of TB Gym's programs, after its own question if it asks one
 * and before its lane is taken, holding its guard against a second press until the gate answers: the shelf's Start,
 * Training's Do it now and Start now, the player's Start workout and the page before a session's Start, which is also
 * the gate before "Try {session} free" (Q7 (a)): every door to a try (a program's page, its card, the first run's
 * reveal) leads to that page (CX20b8). It answers true to go on and false to stop.
 *
 * Only a trainee of TB Gym's own space whom Max does not coach (Free and Pro), or anyone there whose profile could not
 * be read, is asked; a coach's client and a Max trainee go on at once, and outside TB Gym's own space nothing is read
 * to decide so. Nor is anyone asked while this phone keeps a self-check date (CLI-019's phone rule) and the house's
 * today is before it plus one year. Otherwise the sheet asks: Continue, or a doctor's button, goes on and keeps the
 * house's today, and nothing else; closing it (×, Escape, a Back, a space switch, the page going) stops, keeping
 * nothing. The gate sends nothing of its own: the profile is the space's shared read and the day the workspace's kept
 * one, neither carrying an answer or the date.
 *
 * After the questions a stop line is owed, in memory, for the space and session: the next workout TB Gym hands over
 * that the player shows in progress takes it (`shown`), until the app reloads. Provided in root, it loads with the
 * lazy files that import it, never the first download.
 */
@Injectable({ providedIn: 'root' })
export class HealthCheck {
  private readonly tenants = inject(TenantStore);
  private readonly self = inject(ClientSelfStore);
  private readonly calendar = inject(WorkspaceCalendar);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly auth = inject(AuthStore);
  private readonly sheets = inject(UiSheet);
  private readonly environment = inject(EnvironmentInjector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private openSheet: { close(): void } | null = null;
  /** The questions were answered: the next workout TB Gym hands over that the player shows takes the stop line. */
  private owed = false;
  private readonly lineFor = signal<string | null>(null);

  /** The workout that took the stop line (its execution id), or null. */
  readonly stopLineFor = this.lineFor.asReadonly();

  constructor() {
    this.scope.onReset(() => {
      this.close();
      this.owed = false;
      this.lineFor.set(null);
    });
  }

  /** Asks when it must, and answers whether the start goes on. */
  async ask(options: HealthCheckOptions = {}): Promise<boolean> {
    if (this.tenants.selectedMembership()?.isHouse !== true) return true;
    const within = options.within ?? (<T>(pending: Promise<T>) => pending);
    return this.scope.run(
      'ask',
      async (owner) => {
        // A read that fails or runs out counts as failed: the profile unknown, so asked here; the day the phone's.
        const profile = await owner.wait(within(this.self.read()).catch(() => null));
        if (!asksHealthCheck(true, voiceOf(profile))) return true;
        const today = await owner.wait(
          within(this.calendar.resolveToday()).catch(() => deviceToday()),
        );
        const accountId = this.auth.user()?.id;
        if (healthCheckStillAnswers(this.kept.read(accountId, HEALTH_CHECK_KEPT), today)) {
          return true;
        }
        const goOn = await owner.wait(this.open(options));
        if (!goOn) return false;
        this.kept.keep(accountId, HEALTH_CHECK_KEPT, today);
        this.owed = true;
        return true;
      },
      false,
    );
  }

  /** The player shows this workout, one TB Gym handed over, in progress: it takes the stop line if one is owed. */
  shown(workoutId: string): void {
    if (!this.owed) return;
    this.owed = false;
    this.lineFor.set(workoutId);
  }

  /** The sheet goes, answering stop: the player going, or a space switch. */
  close(): void {
    const sheet = this.openSheet;
    this.openSheet = null;
    sheet?.close();
  }

  private open(options: HealthCheckOptions): Promise<boolean> {
    this.close();
    const host = createComponent(HealthCheckHost, { environmentInjector: this.environment });
    host.changeDetectorRef.detectChanges();
    const sheet = this.sheets.open<boolean>(host.instance.content(), {
      title: $localize`:@@healthCheck.title:Before you start`,
      closeLabel: $localize`Close`,
      closeOnNavigation: options.closeOnNavigation ?? true,
      ...(options.mode ? { mode: options.mode } : {}),
    });
    this.openSheet = sheet;
    const leave = options.until ? whenDestroyed(options.until, () => sheet.close()) : null;
    return firstValueFrom(sheet.closed, { defaultValue: undefined }).then((answer) => {
      if (this.openSheet === sheet) this.openSheet = null;
      leave?.();
      host.destroy();
      return answer === true;
    });
  }
}

/** Runs `act` when the page goes; a page already gone runs it at once. Gives back the way to stop listening. */
function whenDestroyed(ref: DestroyRef, act: () => void): () => void {
  try {
    return ref.onDestroy(act);
  } catch {
    act();
    return () => undefined;
  }
}
