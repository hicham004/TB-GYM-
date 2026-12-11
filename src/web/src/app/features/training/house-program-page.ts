import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { weekDays, WeekBar } from '../../ui/week-bar';
import { byCoach } from '../house/house-coach-card';
import { poolExerciseIdFrom } from './exercise-pool.models';
import {
  fromCoachHeading,
  laterWeeksLine,
  pageQuestions,
  pageWeekBar,
  toHouseProgramPage,
  weekSetsLine,
  type HouseProgramPage as PageRead,
} from './house-program-page.models';
import { HouseProgramsApi } from './house-programs-api';
import { equipmentLine, factsLine, type HouseProgram } from './house-programs.models';
import { HouseSessionMoves } from './house-session-moves';
import { ownTrainingClosedWords } from './own-workout.models';

/**
 * `ready`: the page. `closed`: Training is closed, said alone. `not-offered`: the page's read answered 404 while the
 * shelf answered, so TB Gym does not offer this program now. `gone`: both answered 404, so the reader is no trainee of
 * the house. `error`: the read failed, or a 404 came with the shelf unreadable: the page does not guess who reads it.
 */
type PageState = 'loading' | 'ready' | 'error' | 'closed' | 'not-offered' | 'gone';

/** The shelf's read beside the page's: its programs, `failed` when it could not be read, `gone` on a 404. */
type ShelfRead = readonly HouseProgram[] | 'failed' | 'gone';

/**
 * A program's page (TRN-046, trainee fix plan CX20b7; the coachless plan's 3.5 and 5.8; the coachless review's L14 and
 * L20): read before starting or paying, from CX20a5's read by listing. On the green hero its name, "by {Coach}" while
 * the house names one, its promise and "Free" on a start-here program; then "Who it's for" (always, L46), the fact
 * line and what it needs; week 1 on the kit's bar where a start today would place it (L225); "Week 1, in full" with
 * the sets explained once (L224) and every session open, each move with its demo and "How to do it"; the later weeks
 * in one sentence the server's rule decides (L223); the words the house wrote for trainees under "From {Coach}"
 * (L222, SR3); and six closed questions (L221, L228, L229). It starts nothing, follows nothing and writes nothing:
 * whether a program can start stays the server's verdict, and CX20b8 adds the price and the foot.
 */
@Component({
  selector: 'app-house-program-page',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    HouseSessionMoves,
    Icon,
    RouterLink,
    Skeleton,
    UiDisclosure,
    UiDisclosureContent,
    WeekBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './house-program-page.html',
  styleUrl: './house-program-page.scss',
})
export class HouseProgramPage {
  private readonly api = inject(HouseProgramsApi);
  /** TB Gym's coach card, read once per space and session (CX19c): the hero and "From {Coach}" name them. */
  private readonly houseCoach = inject(HouseCoachStore);
  private readonly route = inject(ActivatedRoute);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private destroyed = false;
  /** The page's heading took focus once, as the page opened. */
  private focused = false;

  private readonly listingId = toSignal(
    this.route.paramMap.pipe(map((params) => poolExerciseIdFrom(params.get('listingId')))),
    { initialValue: poolExerciseIdFrom(this.route.snapshot.paramMap.get('listingId')) },
  );

  protected readonly loadingLabel = $localize`Loading the program…`;
  protected readonly byCoach = byCoach;
  protected readonly state = signal<PageState>('loading');
  protected readonly page = signal<PageRead | null>(null);
  private readonly closedReason = signal('');
  protected readonly closedWords = computed(() => ownTrainingClosedWords(this.closedReason()));
  /** The shelf's programs, read beside the page's and never holding it back; null until read or when unread. */
  private readonly shelf = signal<readonly HouseProgram[] | null>(null);

  /** The coach's first name while the house names one (CX19c, Q2 (a)). */
  protected readonly coachName = computed(() => this.houseCoach.card()?.firstName ?? null);
  protected readonly program = computed(() => this.page()?.program ?? null);
  protected readonly facts = computed(() => {
    const program = this.program();
    return program ? factsLine(program) : '';
  });
  protected readonly needs = computed(() => {
    const program = this.program();
    return program ? equipmentLine(program) : null;
  });
  /** The house week's seven days in its order, which the bar draws. */
  protected readonly week = computed(() => weekDays(this.page()?.weekStartsOn ?? null));
  protected readonly bar = computed(() => {
    const page = this.page();
    return page ? pageWeekBar(page.program, page.days, page.running, this.locale) : null;
  });
  protected readonly setsLine = computed(() => weekSetsLine(this.page()?.days ?? []));
  protected readonly later = computed(() => {
    const page = this.page();
    return page ? laterWeeksLine(page.program.weeks, page.laterWeeks) : null;
  });
  protected readonly fromHeading = computed(() => fromCoachHeading(this.coachName()));
  protected readonly questions = computed(() => {
    const program = this.program();
    return program ? pageQuestions({ program, shelf: this.shelf() }) : [];
  });

  constructor() {
    this.scope.onReset(() => {
      this.state.set('loading');
      this.page.set(null);
      this.shelf.set(null);
      this.closedReason.set('');
      this.focused = false;
    });
    effect(() => {
      this.scope.epoch();
      this.listingId();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  /**
   * The page's read, and the shelf's beside it: the page is drawn once its own read lands, and the shelf's programs,
   * which name the starter and a run's next block, follow when they come. A 404 waits for the shelf to tell a program
   * not offered from a reader the programs are not open to.
   */
  protected async load(): Promise<void> {
    const id = this.listingId();
    return this.scope.run('load', async (owner) => {
      this.state.set('loading');
      this.page.set(null);
      this.shelf.set(null);
      const shelf = this.readShelf();
      void shelf.then((read) => {
        if (owner.current && typeof read !== 'string') this.shelf.set(read);
      });
      try {
        if (id === null) throw new HttpErrorResponse({ status: 404 });
        const view = await owner.wait(firstValueFrom(this.api.page(id)));
        const page = toHouseProgramPage(view, this.locale);
        if (page === null) {
          this.closedReason.set(view.accessReason);
          this.state.set('closed');
          return;
        }
        // Only a trainee of the house reads the coach's name (CX19c); it comes when it comes.
        void this.houseCoach.read().catch(() => null);
        this.page.set(page);
        this.state.set('ready');
        this.focusHeading();
      } catch (error) {
        if (!owner.current) return;
        if (!(error instanceof HttpErrorResponse && error.status === 404)) {
          this.state.set('error');
          return;
        }
        const read = await owner.wait(shelf);
        this.state.set(read === 'gone' ? 'gone' : read === 'failed' ? 'error' : 'not-offered');
      }
    });
  }

  /** The shelf's programs; `gone` on a 404, `failed` on any other failure. */
  private async readShelf(): Promise<ShelfRead> {
    try {
      return (await firstValueFrom(this.api.programs())).programs;
    } catch (error) {
      return error instanceof HttpErrorResponse && error.status === 404 ? 'gone' : 'failed';
    }
  }

  /** The page's heading takes focus once, when the page opens, as the shelf's does. */
  private focusHeading(): void {
    if (this.focused || this.destroyed) return;
    this.focused = true;
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}
