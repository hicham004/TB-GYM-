import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { NotFound } from '../not-found/not-found';
import { poolExerciseIdFrom } from './exercise-pool.models';
import { HealthCheck } from './health-check';
import { HouseSessionMoves } from './house-session-moves';
import {
  sessionWayBack,
  toHouseSession,
  type HouseSession,
  type SessionOpenedFrom,
} from './house-session.models';
import { OwnWorkoutApi } from './own-workout-api';
import { ownRefusal, ownTrainingClosedWords, startRefusalWords } from './own-workout.models';
import { StarterApi } from './starter-api';

type PageState = 'loading' | 'ready' | 'error' | 'gone' | 'closed';

export type { SessionOpenedFrom };

/**
 * The way back a navigation's state names: `{ from: 'programs' }` from the shelf's session links, `{ from: 'program' }`
 * from a try's doors (a program's page, its card, the reveal; CX20b8); Today for anything else, a reload's none.
 */
export function openedFrom(state: unknown): SessionOpenedFrom {
  const from = (state as { from?: unknown } | null)?.from;
  return from === 'programs' || from === 'program' ? from : 'today';
}

/**
 * A session of TB Gym's program before it starts (TRN-038, trainee fix plan CX11b1; the coachless review's L29): its
 * program and week, its moves in order, each with the sets, reps, rest and weight the session writes (`SessionGuide`),
 * "could lift about", its note, last time, its demo and how it is done, and one filled action at its foot: "Start
 * {session}", which opens the player on a workout of one's own named after it, or "Carry on" while it runs. Done, a
 * try used, the starter not followed and every other refusal are said before a tap, from the server's read. Nothing
 * is worked out or kept in the browser. Training stays the lit place: the page is Training's, not the shelf's.
 */
@Component({
  selector: 'app-house-session',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    HouseSessionMoves,
    Icon,
    NotFound,
    RouterLink,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './house-session.html',
  styleUrl: './house-session.scss',
})
export class HouseSessionPage {
  private readonly starters = inject(StarterApi);
  private readonly ownApi = inject(OwnWorkoutApi);
  /** The client's day in one place (UI plan R7.2a): its house day, and told when a workout starts. */
  private readonly days = inject(ClientDayStore);
  private readonly csrf = inject(CsrfService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  /** The health self-check before a coach's workout starts (CX15). */
  private readonly healthCheck = inject(HealthCheck);
  /** The self-check is open: a second press opens no second one. */
  private asking = false;
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  private readonly sessionId = toSignal(
    this.route.paramMap.pipe(map((params) => poolExerciseIdFrom(params.get('sessionId')))),
    { initialValue: poolExerciseIdFrom(this.route.snapshot.paramMap.get('sessionId')) },
  );

  /** Read once, as the page opens: a later change of address keeps the way back it came with. */
  protected readonly from = openedFrom(inject(Location).getState());
  protected readonly loadingLabel = $localize`Loading the session…`;
  protected readonly state = signal<PageState>('loading');
  protected readonly session = signal<HouseSession | null>(null);
  private readonly closedReason = signal('');
  protected readonly closedWords = computed(() => ownTrainingClosedWords(this.closedReason()));
  protected readonly working = signal(false);
  /** The way back: a try's program page from the read (CX20b8, L236), else the way it was opened from. */
  protected readonly back = computed(() =>
    sessionWayBack(this.session(), this.from, this.state() === 'loading'),
  );
  /** Why the last Start did not open the player, said under the foot. */
  protected readonly problem = signal<string | null>(null);

  constructor() {
    this.scope.onReset(() => {
      this.state.set('loading');
      this.session.set(null);
      this.closedReason.set('');
      this.working.set(false);
      this.problem.set(null);
    });
    effect(() => {
      this.scope.epoch();
      this.sessionId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
  }

  /** The session as the server reads it now; quietly after a refused Start, so the page keeps what it shows. */
  protected async load(quiet = false): Promise<void> {
    const id = this.sessionId();
    return this.scope.run('load', async (owner) => {
      if (!quiet || this.session() === null) this.state.set('loading');
      if (id === null) {
        this.state.set('gone');
        return;
      }
      try {
        const view = await owner.wait(firstValueFrom(this.starters.session(id)));
        if (!view.isAllowed) {
          this.closedReason.set(view.accessReason);
          this.session.set(null);
          this.state.set('closed');
          return;
        }
        this.session.set(toHouseSession(view, this.days.day()?.localDate ?? null, this.locale));
        this.state.set('ready');
      } catch (error) {
        if (!owner.current) return;
        // A 404 is no failure: no such session of TB Gym's programs for this reader.
        this.state.set(
          error instanceof HttpErrorResponse && error.status === 404 ? 'gone' : 'error',
        );
      }
    });
  }

  /**
   * "Start {session}": the health self-check for a trainee (CX15), one antiforgery read, the workout started from the
   * session, then the player on it. The self-check closed sends nothing, and the button works again.
   */
  protected async start(): Promise<void> {
    const session = this.session();
    // Asked before the lane is taken: a second run in the lane would cancel the first.
    if (!session || session.foot.kind !== 'start' || this.working() || this.asking) return;
    this.asking = true;
    try {
      if (!(await this.healthCheck.ask({ until: this.destroyRef }))) return;
    } finally {
      this.asking = false;
    }
    return this.scope.run('start', async (owner) => {
      this.working.set(true);
      this.problem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const started = await owner.wait(
          firstValueFrom(this.ownApi.startFromHouseSession(session.sessionId)),
        );
        this.days.changed();
        await this.router
          .navigate(['/training/today'], { queryParams: { sessionId: started.workoutExecutionId } })
          .catch(() => false);
      } catch (error) {
        if (!owner.current) return;
        this.problem.set(startProblem(error));
        // What the server holds now (another tab's start, a workout left open): the foot says it once read.
        this.working.set(false);
        await this.load(true);
        if (this.session()?.foot.kind !== 'start') this.problem.set(null);
      } finally {
        if (owner.current) this.working.set(false);
      }
    });
  }
}

/** A Start the server refused, in words: its own checks as the player says them, the rest in the server's. */
function startProblem(error: unknown): string {
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return $localize`Couldn’t start it. Check your connection and try again.`;
  }
  if (error.status >= 500) return $localize`Couldn’t start it. Try again.`;
  return ownRefusal(error) !== null
    ? startRefusalWords(error)
    : apiErrorMessage(error, $localize`The workout couldn’t be started. Try again.`);
}
