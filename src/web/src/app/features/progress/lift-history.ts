import { HttpErrorResponse } from '@angular/common/http';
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
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import type { MyExerciseHistoryResult } from '../../core/api/generated';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { deviceToday } from '../../ui/calendar';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { Sparkline } from '../../ui/sparkline';
import { recordListExercises } from '../training/record-marks';
import { recordsStartingLines } from '../training/starting-lines.models';
import { LiftHistoryApi } from './lift-history-api';
import {
  liftIdFrom,
  liftLine,
  liftWorkouts,
  mapLiftSet,
  type LiftSet,
} from './lift-history.models';
import { sectionClosedWords } from './section-closed-words';

/** The sets one read asks for: the page's first, and each "Show more". */
export const LIFT_PAGE = 100;

type PageState = 'loading' | 'ready' | 'error' | 'gone' | 'closed';

/**
 * A lift's own page under Progress (the trainee fix plan's CX37b, the lead's calls L379 to L384, on CX37a's read,
 * STR-028): for a trainee of TB Gym's own space, the lift's records as Progress draws them, its line drawn one point a
 * workout, and every workout that holds it, newest first, each the workout's page. Opened from Progress's lifts and from
 * the exercise's page ("Your history"); Back returns to the one it came from. It writes nothing; the server decides who
 * reads it (a 404 outside TB Gym's own space) and what an estimate shows (D10: none on Free).
 */
@Component({
  selector: 'app-lift-history',
  imports: [Button, ButtonLink, EmptyState, Icon, RouterLink, Skeleton, Sparkline],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lift-history.html',
  styleUrl: './lift-history.scss',
})
export class LiftHistoryPage {
  private readonly api = inject(LiftHistoryApi);
  private readonly route = inject(ActivatedRoute);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());

  protected readonly exerciseId = toSignal(
    this.route.paramMap.pipe(map((params) => liftIdFrom(params.get('exerciseId')))),
    { initialValue: liftIdFrom(this.route.snapshot.paramMap.get('exerciseId')) },
  );
  /** Opened from the exercise's page (L384): Back reads "Exercise" and returns there. */
  protected readonly fromExercise = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('from') === 'exercise')),
    { initialValue: this.route.snapshot.queryParamMap.get('from') === 'exercise' },
  );

  protected readonly loadingLabel = $localize`Loading your lift…`;
  protected readonly state = signal<PageState>('loading');
  protected readonly result = signal<MyExerciseHistoryResult | null>(null);
  private readonly sets = signal<readonly LiftSet[]>([]);
  private readonly total = signal(0);
  protected readonly reading = signal(false);
  /** The last "Show more" could not be read: said under the button, which stays. */
  protected readonly moreFailed = signal(false);
  /** For a day's words alone (the year for another year), so the device's day does. */
  private readonly today = deviceToday();

  protected readonly workouts = computed(() => liftWorkouts(this.sets(), this.today, this.locale));
  protected readonly line = computed(() => liftLine(this.sets(), this.today, this.locale));
  protected readonly more = computed(() => this.sets().length < this.total());
  /** Nothing logged of it yet: the read holds no set. */
  protected readonly none = computed(() => this.state() === 'ready' && this.total() === 0);
  /**
   * One workout behind the page (CX42c's words): its records are the numbers to beat, said as its starting line with no
   * mark and no estimate, never as records. Null otherwise.
   */
  protected readonly startingLines = computed(() => {
    const result = this.result();
    if (!result?.isAllowed || this.more() || this.workouts().length !== 1) return null;
    return recordsStartingLines(result.records, this.today, this.locale);
  });
  /** The lift's records as Progress draws a lift: PR, Heaviest weight, Most reps, the estimate under a PR where sent. */
  protected readonly records = computed(() => {
    const result = this.result();
    return result?.isAllowed
      ? (recordListExercises(result.records, this.today, this.locale)[0]?.lines ?? [])
      : [];
  });
  protected readonly closedWords = computed(() =>
    sectionClosedWords(this.result()?.accessReason ?? ''),
  );

  constructor() {
    // Another workspace starts from nothing: the lift is read again there, or found missing.
    this.scope.onReset(() => this.clear());
    effect(() => {
      this.scope.epoch();
      this.exerciseId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
  }

  /** The lift's first page of sets with its records; a 404 is no failure but a lift not here. */
  protected async load(): Promise<void> {
    const id = this.exerciseId();
    return this.scope.run('load', async (owner) => {
      this.clear();
      if (id === null) {
        this.state.set('gone');
        return;
      }
      try {
        const result = await owner.wait(firstValueFrom(this.api.history(id, 0, LIFT_PAGE)));
        this.result.set(result);
        if (!result.isAllowed) {
          this.state.set('closed');
          return;
        }
        this.sets.set(result.history.items.map(mapLiftSet));
        this.total.set(Number(result.history.total));
        this.state.set('ready');
      } catch (error) {
        if (!owner.current) return;
        this.state.set(
          error instanceof HttpErrorResponse && error.status === 404 ? 'gone' : 'error',
        );
      }
    });
  }

  /**
   * The next 100 sets (L381): a workout the last page cut joins its row, and the line takes the new workouts. The focus
   * goes to the first workout added, or to the one that grew, since the button may be gone.
   */
  protected async showMore(): Promise<void> {
    const id = this.exerciseId();
    if (id === null || this.reading() || !this.more()) return;
    const before = new Set(this.workouts().map((row) => row.id));
    return this.scope.run('more', async (owner) => {
      this.reading.set(true);
      this.moreFailed.set(false);
      try {
        const result = await owner.wait(
          firstValueFrom(this.api.history(id, this.sets().length, LIFT_PAGE)),
        );
        if (!result.isAllowed) {
          // Training closed since the page was read: the page says so, as on arrival.
          this.result.set(result);
          this.state.set('closed');
          return;
        }
        this.sets.update((current) => [...current, ...result.history.items.map(mapLiftSet)]);
        this.total.set(Number(result.history.total));
        const rows = this.workouts();
        const target = rows.find((row) => !before.has(row.id)) ?? rows.at(-1);
        if (target) {
          afterNextRender(
            () =>
              Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-workout]'))
                .find((row) => row.dataset['workout'] === target.id)
                ?.focus(),
            { injector: this.injector },
          );
        }
      } catch {
        if (owner.current) this.moreFailed.set(true);
      } finally {
        if (owner.current) this.reading.set(false);
      }
    });
  }

  private clear(): void {
    this.state.set('loading');
    this.result.set(null);
    this.sets.set([]);
    this.total.set(0);
    this.reading.set(false);
    this.moreFailed.set(false);
  }
}
