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
  linkedSignal,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import type { PoolExerciseView } from '../../core/api/generated';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Control, Field } from '../../ui/field';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { LIBRARY_SEARCH_PAUSE } from '../../ui/paged-search';
import { Skeleton } from '../../ui/skeleton';
import { DemoClip } from './demo-clip';
import { chosenDemo } from './demo-clips';
import { DemoClipsToggle } from './demo-clips-toggle';
import { initialsOf } from './exercise-library.models';
import { ExercisePoolApi, type PoolQuery } from './exercise-pool-api';
import {
  isPoolFiltered,
  NO_POOL_FILTERS,
  poolCard,
  poolChips,
  poolFilterParams,
  poolFiltersFrom,
  poolSummaryLine,
  withPoolFilter,
  type PoolFilterKey,
  type PoolFilters,
} from './exercise-pool.models';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnExerciseSheet } from './own-exercise-sheet';
import { OwnWorkoutApi } from './own-workout-api';
import {
  mapOwnExercises,
  matchesOwnSearch,
  ownExerciseRefusalWords,
  ownExercisesUsedLine,
  withOwnExercise,
  withoutOwnExercise,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';
import { ownRefusal, ownTrainingClosedWords } from './own-workout.models';

/** One page of the pool, as the picker reads it. */
const PAGE = 50;
/** What removing an exercise of one's own keeps (LIB-008: archived when a workout names it). */
const REMOVE_KEEPS = $localize`Workouts you did with it stay in your history.`;

type PoolState = 'loading' | 'ready' | 'error' | 'gone' | 'closed';

/**
 * TB Gym's exercise pool for a trainee of the house (notes plan N9b4, LIB-006): its exercises in name
 * order as cards, each with its demo playing like a GIF once it is near the screen, searched and
 * filtered by muscle and equipment as the coach's library is, the filters kept in the address so a
 * search can be shared, reloaded and come back to from an exercise. An exercise opens on its own page.
 * The server decides who may (a current client of the house, Training open) and answers 404 in any other
 * space, which the page says in the house's words. While the house keeps exercises of one's own on, the
 * trainee's own are listed above TB Gym's under "Your exercises" as compact tiles, searched by the same words
 * and left out under a muscle or equipment filter, none of them a link (they have no page of TB Gym's); each
 * has a menu to edit it (its name, and its type until a set is logged on it) or remove it (the trainee fix
 * plan's T11b, D4, LIB-008).
 */
@Component({
  selector: 'app-exercise-pool',
  imports: [
    Button,
    Control,
    DemoClip,
    DemoClipsToggle,
    EmptyState,
    Field,
    OwnExerciseSheet,
    RouterLink,
    Skeleton,
    UiConfirm,
    UiMenu,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './exercise-pool.html',
  styleUrls: ['./exercise-pool.scss', './exercise-pool-own.scss'],
})
export class ExercisePool extends GuardedSheets {
  private readonly pool = inject(ExercisePoolApi);
  private readonly ownExercises = inject(OwnExerciseApi);
  private readonly ownWorkouts = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly tenants = inject(TenantStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pause = inject(LIBRARY_SEARCH_PAUSE);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');
  private readonly editSheet = viewChild.required<TemplateRef<unknown>>('editSheet');
  private readonly removeQuestion = viewChild.required<TemplateRef<unknown>>('removeQuestion');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** The search this page last put in the address, so its answer never undoes what was typed since. */
  private sentQuery: string | null = null;
  /** Moves with every first page read, so a later page of an older list is dropped. */
  private listVersion = 0;

  protected readonly searchLabel = $localize`Search exercises`;
  protected readonly searchPlaceholder = $localize`Search by name`;
  protected readonly loadingLabel = $localize`Loading the exercises…`;

  private readonly params = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => Object.fromEntries(params.keys.map((key) => [key, params.get(key)]))),
    ),
    { initialValue: {} as Record<string, string | null> },
  );
  protected readonly filters = computed(() => poolFiltersFrom(this.params()));
  /** The read the filters make: the same filters in a new address read nothing again. */
  private readonly requestKey = computed(() => JSON.stringify(this.filters()));
  protected readonly chips = computed(() => poolChips(this.filters()));
  protected readonly filtered = computed(() => isPoolFiltered(this.filters()));
  /** The list's filters, carried to an exercise's page so its way back keeps them. */
  protected readonly linkParams = computed(() => poolFilterParams(this.filters()));
  /**
   * What the search box shows: what is typed, ahead of the address. The address's own search when it
   * changes otherwise (Clear filters, the browser's Back).
   */
  protected readonly searchText = linkedSignal<string, string>({
    source: () => this.filters().query,
    computation: (query, previous) =>
      previous !== undefined && query === this.sentQuery ? previous.value : query,
  });

  protected readonly state = signal<PoolState>('loading');
  /** Why Training is closed, when the pool says it is. */
  private readonly closedReason = signal('');
  private readonly items = signal<readonly PoolExerciseView[]>([]);
  /** The server's rows read so far: where the next page starts. */
  private readonly read = signal(0);
  private readonly total = signal(0);
  /** A new search is on its way; the list shown is the one before it. */
  protected readonly searching = signal(false);
  protected readonly loadingMore = signal(false);
  /** Show more could not read the next page: said beside the button, which stays to try again. */
  protected readonly moreFailed = signal(false);

  protected readonly cards = computed(() => this.items().map(poolCard));

  /**
   * The trainee's exercises of their own; null while unread, and when the house keeps them off (every route
   * answers 404) or they could not be read: the page is then TB Gym's alone, as before.
   */
  protected readonly own = signal<OwnExerciseList | null>(null);
  /**
   * Those the search holds, as tiles: none under a muscle or equipment filter, since one's own has neither.
   * The search is the one in the address, so they change with TB Gym's list.
   */
  protected readonly ownCards = computed(() => {
    const own = this.own();
    const filters = this.filters();
    if (!own || this.state() !== 'ready' || filters.muscle || filters.equipment) return [];
    return own.exercises
      .filter((exercise) => matchesOwnSearch(exercise.name, filters.query))
      .map((exercise) => ({ exercise, initials: initialsOf(exercise.name) }));
  });
  protected readonly ownUsed = computed(() => {
    const own = this.own();
    return own ? ownExercisesUsedLine(own) : '';
  });
  protected readonly ownMenu: readonly UiMenuItem[] = [
    { label: $localize`Edit`, action: 'edit' },
    { label: $localize`Remove`, action: 'remove', danger: true },
  ];
  /** The exercise being edited, or the one whose removal is asked. */
  protected readonly ownInHand = signal<OwnExerciseCard | null>(null);
  protected readonly ownWorking = signal(false);
  /** Why the last edit or removal from a tile's menu did nothing, said under that tile. */
  protected readonly ownProblem = signal<{ id: string; message: string } | null>(null);
  /**
   * A refusal whose exercise is no longer kept (removed elsewhere, or the house switched them off meanwhile): said
   * over the list. One a search or a filter only hides is said under its tile when it shows again.
   */
  protected readonly ownProblemElsewhere = computed(() => {
    const problem = this.ownProblem();
    return problem && !this.own()?.exercises.some((exercise) => exercise.id === problem.id)
      ? problem.message
      : null;
  });
  /** What removing it keeps, and, when a routine of theirs names it, that the routine starts without it. */
  protected readonly removeMessage = signal('');
  protected readonly removeConfirm = $localize`Remove exercise`;
  protected readonly removeCancel = $localize`Keep it`;
  /** A clip plays by itself only for an uploaded video: one pause for all of them then (WCAG 2.2.2). */
  protected readonly hasVideo = computed(() =>
    this.cards().some((card) => chosenDemo(card.demos)?.kind === 'Video'),
  );
  protected readonly closedWords = computed(() => ownTrainingClosedWords(this.closedReason()));
  /** Nothing in the pool at all, as opposed to nothing matching the filters. */
  protected readonly poolEmpty = computed(
    () => this.state() === 'ready' && this.cards().length === 0 && !this.filtered(),
  );
  /** Nothing matches the search or the filters: the empty state says so, and the status line too. */
  protected readonly noMatch = computed(
    () => this.state() === 'ready' && this.cards().length === 0 && this.filtered(),
  );
  /** Said of TB Gym's alone when some of one's own match, which show above it. */
  protected readonly noMatchHeading = computed(() =>
    this.ownCards().length > 0
      ? $localize`None of TB Gym’s exercises matches`
      : $localize`No exercise matches`,
  );
  protected readonly summary = computed(() => {
    if (this.state() !== 'ready') return '';
    if (this.noMatch() && this.ownCards().length > 0) {
      return $localize`None of TB Gym’s exercises matches.`;
    }
    return poolSummaryLine(this.total(), this.cards().length, this.filtered(), this.locale);
  });
  protected readonly hasMore = computed(
    () => this.state() === 'ready' && !this.searching() && this.read() < this.total(),
  );

  constructor() {
    super();
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    inject(DestroyRef).onDestroy(() => this.stopTyping());
    // Another workspace starts from nothing; the effect below reads it again.
    this.scope.onReset(() => {
      ++this.listVersion;
      this.items.set([]);
      this.read.set(0);
      this.total.set(0);
      this.closedReason.set('');
      this.state.set('loading');
      this.searching.set(false);
      this.loadingMore.set(false);
      this.moreFailed.set(false);
      this.own.set(null);
      this.ownInHand.set(null);
      this.ownProblem.set(null);
      this.ownWorking.set(false);
      this.closeSheets();
    });
    effect(() => {
      this.scope.epoch();
      this.requestKey();
      if (this.tenants.selectedTenantId()) untracked(() => void this.load());
    });
    // One's own are read once a workspace, never with each search: the search holds them on the page.
    effect(() => {
      this.scope.epoch();
      if (this.tenants.selectedTenantId()) untracked(() => void this.loadOwn());
    });
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  // ---------- the filters, in the address ----------

  /** Typing: the search goes once the typing has paused; an emptied box at once. */
  protected typed(text: string): void {
    this.searchText.set(text);
    this.stopTyping();
    const send = () => {
      this.searchTimer = null;
      this.navigate({ ...this.filters(), query: text });
    };
    if (text.trim() === '') send();
    else this.searchTimer = setTimeout(send, this.pause);
  }

  /** A chip applies at once, with what is in the search box. */
  protected setFilter(key: PoolFilterKey, value: string): void {
    this.stopTyping();
    this.navigate(withPoolFilter({ ...this.filters(), query: this.searchText() }, key, value));
  }

  /** Clear filters, or Show all exercises: the whole pool, and focus back in the search box. */
  protected clearFilters(): void {
    this.stopTyping();
    this.searchText.set('');
    this.navigate(NO_POOL_FILTERS);
    afterNextRender(() => this.searchBox()?.nativeElement.focus(), { injector: this.injector });
  }

  private stopTyping(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = null;
  }

  private navigate(filters: PoolFilters): void {
    // A refusal is said once; a search or a filter never brings it back as a new alert.
    this.ownProblem.set(null);
    const params = poolFilterParams(filters);
    this.sentQuery = (params['q'] as string | null) ?? '';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      replaceUrl: true,
    });
  }

  // ---------- reading ----------

  /** The first page of what the filters find; the list before it stays while it is on its way. */
  protected async load(): Promise<void> {
    const filters = this.filters();
    const version = ++this.listVersion;
    this.loadingMore.set(false);
    this.moreFailed.set(false);
    return this.scope.run('load', async (owner) => {
      if (this.state() === 'ready' && this.cards().length > 0) this.searching.set(true);
      else this.state.set('loading');
      try {
        const page = await owner.wait(firstValueFrom(this.pool.search(this.query(filters, 0))));
        if (version !== this.listVersion) return;
        if (!page.isAllowed) {
          this.close(page.accessReason);
          return;
        }
        this.items.set(this.append([], page.items));
        this.read.set(page.items.length);
        this.total.set(Math.max(Number(page.total), page.items.length));
        this.state.set('ready');
      } catch (error) {
        if (!owner.current || version !== this.listVersion) return;
        this.items.set([]);
        this.read.set(0);
        this.total.set(0);
        // A 404 is no failure: the pool is the house's alone (LIB-006), and this is another space.
        this.state.set(
          error instanceof HttpErrorResponse && error.status === 404 ? 'gone' : 'error',
        );
      } finally {
        if (owner.current && version === this.listVersion) this.searching.set(false);
      }
    });
  }

  /**
   * The next page; focus moves to its first exercise, so a keyboard carries on from where it was. A page
   * that could not be read is said beside the button, which keeps focus to try again.
   */
  protected async more(): Promise<void> {
    // Asked before the lane is taken: a second run in the lane would cancel the first (notes plan N9b3).
    if (this.loadingMore() || !this.hasMore()) return;
    const version = this.listVersion;
    const filters = this.filters();
    const skip = this.read();
    const before = this.cards().length;
    return this.scope.run('more', async (owner) => {
      this.loadingMore.set(true);
      this.moreFailed.set(false);
      try {
        const page = await owner.wait(firstValueFrom(this.pool.search(this.query(filters, skip))));
        if (version !== this.listVersion) return;
        if (!page.isAllowed) {
          this.close(page.accessReason);
          return;
        }
        this.items.update((items) => this.append(items, page.items));
        this.read.update((read) => read + page.items.length);
        // An empty page ends the list, whatever the count said (the pool changed meanwhile).
        this.total.set(page.items.length === 0 ? this.read() : Number(page.total));
        afterNextRender(() => this.cardLink(before)?.focus(), { injector: this.injector });
      } catch {
        if (owner.current && version === this.listVersion) this.moreFailed.set(true);
      } finally {
        if (owner.current && version === this.listVersion) this.loadingMore.set(false);
      }
    });
  }

  /** The link of the card at `index`, which names its exercise and opens it. */
  private cardLink(index: number): HTMLElement | undefined {
    return this.host.nativeElement.querySelectorAll<HTMLElement>('.exercise .name a')[index];
  }

  // ---------- one's own (T11b) ----------

  /** The trainee's own, in their lane; a 404 (switched off) or any failure lists none. */
  private async loadOwn(): Promise<void> {
    return this.scope.run('own', async (owner) => {
      try {
        const list = mapOwnExercises(await owner.wait(firstValueFrom(this.ownExercises.list())));
        if (owner.current) this.own.set(list);
      } catch {
        if (owner.current) this.own.set(null);
      }
    });
  }

  protected ownMenuLabel(exercise: OwnExerciseCard): string {
    return $localize`More for ${exercise.name}:name:`;
  }

  protected ownAction(action: string, exercise: OwnExerciseCard): void {
    if (this.ownWorking()) return;
    this.ownProblem.set(null);
    if (action === 'edit') {
      this.ownInHand.set(exercise);
      this.show(this.editSheet(), $localize`Edit exercise`);
    } else if (action === 'remove') {
      void this.requestRemove(exercise);
    }
  }

  /** Edited in its place by name, with a toast; closed as it was, it asks first when something was typed. */
  protected async ownEdited(exercise: OwnExerciseCard | null, sheet: Closable): Promise<void> {
    if (!exercise) {
      await this.closeAsking(sheet);
      return;
    }
    this.own.update((list) => (list ? withOwnExercise(list, exercise) : list));
    this.done(sheet, $localize`Exercise saved.`);
    // Its tile may have moved to keep the order of names, or left the search: focus goes back to its menu, or to
    // the list's heading, never to the page's body.
    this.focusOwn(exercise.id);
  }

  /**
   * The exercise moved on elsewhere: the list is read again under the open sheet, which then holds the
   * exercise as it stands now, so trying again can work. One the house switched off keeps the sheet's words.
   */
  protected async ownStale(): Promise<void> {
    const held = this.ownInHand();
    try {
      const list = mapOwnExercises(await firstValueFrom(this.ownExercises.list()));
      this.own.set(list);
      const fresh = held ? list.exercises.find((item) => item.id === held.id) : undefined;
      if (fresh) this.ownInHand.set(fresh);
    } catch {
      // Kept as it was, see above; the next visit reads none.
    }
  }

  /**
   * "Remove {name}?" in the danger colour: it leaves the list and the count, and frees its place (L11); the
   * server keeps it for the workouts and routines that name it, so history keeps its name.
   */
  private async requestRemove(exercise: OwnExerciseCard): Promise<void> {
    this.ownInHand.set(exercise);
    this.removeMessage.set(REMOVE_KEEPS);
    void this.sayRoutines(exercise.id);
    const dialog = this.dialogs.open<boolean>(this.removeQuestion(), {
      title: $localize`Remove ${exercise.name}:name:?`,
      closeLabel: $localize`Close`,
    });
    if ((await firstValueFrom(dialog.closed)) !== true) return;
    return this.scope.run('own-write', async (owner) => {
      this.ownWorking.set(true);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(firstValueFrom(this.ownExercises.remove(exercise.id, exercise.version)));
        this.own.update((list) => (list ? withoutOwnExercise(list, exercise.id) : list));
        this.toast.show($localize`Exercise removed.`, { tone: 'success' });
        this.focusOwn(null);
      } catch (error) {
        if (!owner.current) return;
        this.ownProblem.set({
          id: exercise.id,
          message: ownExerciseRefusalWords(
            error,
            'change',
            $localize`The exercise couldn’t be removed. Try again.`,
          ),
        });
        if (ownRefusal(error) !== null) void this.loadOwn();
      } finally {
        if (owner.current) this.ownWorking.set(false);
      }
    });
  }

  /**
   * A routine names the exercise (TRN-036): the question says it starts without it once removed, as the server
   * starts it. Asked while the question shows; routines switched off (404) or unread leave the words as they are.
   */
  private async sayRoutines(exerciseId: string): Promise<void> {
    try {
      const routines = await firstValueFrom(this.ownWorkouts.routines());
      const named = routines.routines.some((routine) =>
        routine.exercises.some((item) => item.exerciseId === exerciseId),
      );
      if (named && this.ownInHand()?.id === exerciseId) {
        this.removeMessage.set(
          `${REMOVE_KEEPS} ${$localize`Routines that have it start without it.`}`,
        );
      }
    } catch {
      // No routines to speak of.
    }
  }

  /**
   * After a change or a removal from its menu: the exercise's menu takes focus where its tile is still listed;
   * otherwise "Your exercises", or the page's heading when none is left to list.
   */
  private focusOwn(exerciseId: string | null): void {
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const menu = exerciseId
          ? host.querySelector<HTMLElement>(`[data-own-exercise="${exerciseId}"] app-menu button`)
          : null;
        (
          menu ??
          host.querySelector<HTMLElement>('#own-heading') ??
          this.heading()?.nativeElement
        )?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private query(filters: PoolFilters, skip: number): PoolQuery {
    return {
      query: filters.query,
      skip,
      take: PAGE,
      muscle: filters.muscle,
      equipment: filters.equipment,
    };
  }

  /** Training is closed: the pool lists nothing and says why, in the house's words. */
  private close(reason: string): void {
    this.items.set([]);
    this.read.set(0);
    this.total.set(0);
    this.closedReason.set(reason);
    this.state.set('closed');
  }

  /** `items` then the exercises of `page` it does not hold yet (the pool may change between pages). */
  private append(
    items: readonly PoolExerciseView[],
    page: readonly PoolExerciseView[],
  ): PoolExerciseView[] {
    const seen = new Set(items.map((item) => item.id));
    return [
      ...items,
      ...page.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      }),
    ];
  }
}
