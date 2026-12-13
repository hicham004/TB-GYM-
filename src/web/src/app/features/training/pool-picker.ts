import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import type { PoolExerciseView } from '../../core/api/generated';
import { Button, IconButton } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ModalFooter } from '../../ui/modal-footer';
import { LIBRARY_SEARCH_PAUSE, PagedSearch, type SearchPage } from '../../ui/paged-search';
import { Skeleton } from '../../ui/skeleton';
import { DemoClip } from './demo-clip';
import { chosenDemo, type ClipDemo } from './demo-clips';
import { DemoClipsToggle } from './demo-clips-toggle';
import { ExerciseDemo } from './exercise-demo';
import { ExercisePoolApi } from './exercise-pool-api';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnExerciseOffer } from './own-exercise-offer';
import {
  mapOwnExercises,
  matchesOwnSearch,
  withOwnExercise,
  withoutOwnExercise,
  type OwnExerciseCard,
  type OwnExerciseList,
} from './own-exercises.models';
import { ownTrainingClosedWords, poolExerciseDetail } from './own-workout.models';
import { withinLimit } from './player-limit';

/** One page of the pool, as the coach's library pages its list (WEA-14). */
const PAGE = 50;

/** What a press adds: an exercise of TB Gym's pool, or one of the trainee's own, by its id and name. */
export interface PickedExercise {
  readonly id: string;
  readonly name: string;
}

/**
 * The exercise picker of a workout of one's own (notes plan N9b3): TB Gym's exercise pool in name order
 * (LIB-006), searched as the coach's library is, a page at a time, each exercise with its demo (MED-017).
 * An uploaded video loops beside its row like a GIF and a picture stays a picture (notes plan N9b4), as
 * thumbnails the list's one pause holds, and a tap opens it bigger, with the browser's controls; a YouTube
 * or Vimeo link keeps its button, whose press plays it in a sheet at once (CX35b2, MED-021). An exercise
 * with instructions has an info button beside it that opens them under its row
 * (trainee fix plan T7). A press adds the exercise; the picker stays open for the next. While the house keeps
 * exercises of one's own on, the trainee's own are listed above TB Gym's under "Your exercises", searched by
 * the same words, and "Can't find it? Add your own exercise" opens a sheet over the picker, dark as the player,
 * whose new exercise is added to the workout at once (the trainee fix plan's T11b, D4). At the limit, "Manage
 * your exercises" opens "Your exercises" over it to remove one, and the offer comes back (CX21b3). The server
 * decides what may be added (TRN-033, LIB-008).
 */
@Component({
  selector: 'app-pool-picker',
  imports: [
    Button,
    DemoClip,
    DemoClipsToggle,
    ExerciseDemo,
    Icon,
    IconButton,
    ModalFooter,
    OwnExerciseOffer,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pool-picker.html',
  styleUrls: ['./pool-picker.scss', './pool-picker-own.scss'],
})
export class PoolPicker {
  private readonly pool = inject(ExercisePoolApi);
  private readonly ownExercises = inject(OwnExerciseApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private destroyed = false;

  /** The exercises in the workout already: a second one is offered, and said to be a second. */
  readonly inWorkout = input<ReadonlySet<string>>(new Set());
  /** How many times each exercise was added since the picker opened. */
  readonly added = input<ReadonlyMap<string, number>>(new Map());
  /**
   * What the last press did, for a screen reader ("Goblet squat added."), counted so the same words
   * said again are heard again.
   */
  readonly announcement = input<{ readonly text: string; readonly version: number } | null>(null);
  /** Why the last press added nothing, said here since the player's own line is under the sheet. */
  readonly problem = input<string | null>(null);
  readonly chosen = output<PickedExercise>();
  /** Done: the sheet closes. */
  readonly done = output<void>();

  private readonly first = signal<SearchPage<PoolExerciseView> | null>(null);
  protected readonly firstFailed = signal(false);
  /** Show more could not read the next page: said beside the button, which stays to try again. */
  protected readonly moreFailed = signal(false);
  /** Why Training is closed, when the pool says it is: nothing is listed then. */
  protected readonly closedReason = signal<string | null>(null);
  protected readonly closedWords = ownTrainingClosedWords;
  /**
   * The trainee's exercises of their own; null while unread, and for good when the house keeps them off (every
   * route answers 404) or they could not be read: the picker is then TB Gym's alone.
   */
  protected readonly own = signal<OwnExerciseList | null>(null);
  protected readonly announcementLines = computed(() => {
    const said = this.announcement();
    return said ? [said] : [];
  });
  protected readonly list = new PagedSearch<PoolExerciseView, string>(
    {
      first: () => this.first(),
      isPlain: (text) => text.trim() === '',
      fetch: (text, skip) => this.page(text, skip),
      key: (exercise) => exercise.id,
      filterKey: (text) => text.trim().toLocaleLowerCase(),
      pauseMs: inject(LIBRARY_SEARCH_PAUSE),
    },
    '',
  );
  protected readonly loadingFirst = computed(() => this.first() === null && !this.firstFailed());
  /** Nothing in the pool at all, as opposed to nothing matching a search. */
  protected readonly poolEmpty = computed(() => !this.list.answered() && this.first()?.total === 0);
  /**
   * Each exercise with its demos as the pool names them, kinds kept, and the kind of the one its row
   * shows (the first video, else picture, else link): a looping thumbnail for an upload, a play mark for a
   * link, either one the button that opens that demo's sheet (MED-021).
   */
  protected readonly rows = computed(() =>
    this.list.items().map((exercise) => {
      const demos: readonly ClipDemo[] = exercise.demos.map((demo) => ({
        id: demo.mediaAssetId,
        kind: demo.kind,
      }));
      const shown = chosenDemo(demos);
      return {
        exercise,
        detail: poolExerciseDetail(exercise),
        demos,
        ids: demos.map((demo) => demo.id),
        shown: shown?.kind ?? null,
        start: shown ? demos.indexOf(shown) : 0,
        how: exercise.instructions?.trim() || null,
      };
    }),
  );
  /** The trainee's own that hold every word typed, the moment it is typed: the list is theirs, read once. */
  protected readonly ownRows = computed(() => {
    const search = this.list.filter();
    return (this.own()?.exercises ?? []).filter((exercise) =>
      matchesOwnSearch(exercise.name, search),
    );
  });
  /**
   * Where TB Gym's list ends: "Can't find it?" is offered there, or the limit said in its place; never while a
   * search is on its way, whose answer could move the end of the list under an open sheet.
   */
  protected readonly offersOwn = computed(
    () => this.own() !== null && !this.list.searching() && !this.list.hasMore(),
  );
  /** The name "Add your own exercise" starts with: what was searched for, when nothing of TB Gym's matched it. */
  protected readonly ownSuggestion = computed(() =>
    this.rows().length === 0 ? this.list.filter().trim() : '',
  );
  /**
   * Some listed row has a demo (an upload or a link): only then does every row keep its place, so a
   * list with none draws its cards to the sheet's edge (trainee fix plan T6, V1).
   */
  protected readonly hasDemos = computed(() => this.rows().some((row) => row.shown !== null));
  /**
   * Some listed row has instructions: only then does every row keep the info button's place, so the
   * cards and their marks line up with one or without (trainee fix plan T7).
   */
  protected readonly hasHow = computed(() => this.rows().some((row) => row.how !== null));
  /**
   * The exercises whose instructions are open, by id: several may be, so opening one never closes
   * another and moves the rows under the person's finger.
   */
  private readonly opened = signal<ReadonlySet<string>>(new Set());
  /** A listed row's clip loops: the list then offers the one pause its thumbnails share (WCAG 2.2.2). */
  protected readonly looping = computed(() => this.rows().some((row) => row.shown === 'Video'));
  /** Nothing of TB Gym's matches: said of TB Gym's alone when some of one's own do. */
  protected readonly noMatch = computed(() => {
    const search = this.list.filter().trim();
    return this.ownRows().length > 0
      ? $localize`None of TB Gym’s exercises matches “${search}:search:”.`
      : $localize`No exercise matches “${search}:search:”.`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.list.stop();
    });
    void this.loadFirst();
    void this.loadOwn();
  }

  protected async loadFirst(): Promise<void> {
    this.firstFailed.set(false);
    try {
      const page = await this.page('', 0);
      if (!this.destroyed && page) this.first.set(page);
    } catch {
      if (!this.destroyed) this.firstFailed.set(true);
    }
  }

  /** The trainee's own, read once as the picker opens; a 404 (switched off) or any failure shows none. */
  private async loadOwn(): Promise<void> {
    try {
      const list = mapOwnExercises(await withinLimit(this.ownExercises.list()));
      if (!this.destroyed) this.own.set(list);
    } catch {
      if (!this.destroyed) this.own.set(null);
    }
  }

  protected typed(text: string): void {
    if (text.trim() === '') this.list.choose(text);
    else this.list.type(text);
  }

  protected clear(): void {
    this.list.choose('');
    afterNextRender(() => this.host.nativeElement.querySelector('input')?.focus(), {
      injector: this.injector,
    });
  }

  /**
   * The next page; focus moves to its first row, so a keyboard carries on from where it was. A page that
   * could not be read is said beside the button, which keeps focus to try again.
   */
  protected async more(): Promise<void> {
    const before = this.list.items().length;
    this.moreFailed.set(false);
    const read = await this.list.more();
    if (this.destroyed) return;
    if (!read) {
      this.moreFailed.set(true);
      return;
    }
    afterNextRender(
      () => {
        // TB Gym's rows alone: one's own above them never count.
        const rows = this.host.nativeElement.querySelectorAll<HTMLElement>(
          '[data-library-list] button.pick',
        );
        rows[before]?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Added in the sheet, it joins the list in its place and goes into the workout at once, as a press does; its
   * row then takes focus, where the search shows it. Where it does not, and the button that opened the sheet went
   * too (the last one the number allows), the search box takes focus, so it never falls out of the picker.
   */
  protected ownAdded(exercise: OwnExerciseCard): void {
    this.own.update((list) => (list ? withOwnExercise(list, exercise) : list));
    this.chosen.emit({ id: exercise.id, name: exercise.name });
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const target =
          this.ownButton(exercise.id) ??
          (host.contains(document.activeElement) ? null : host.querySelector('input'));
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Removed in "Your exercises": it leaves the list at once, so "Your exercises" here and the offer follow, and the
   * limit gives way to "Add your own exercise", which starts with the name searched for. The sheet said it.
   */
  protected ownRemoved(exerciseId: string): void {
    this.own.update((list) => (list ? withoutOwnExercise(list, exerciseId) : list));
  }

  /**
   * The list moved on elsewhere: read again under the open sheet, whose refusal stays said. One the house
   * switched off reads nothing now; the list stays as it was until the picker opens again, so the sheet keeps
   * its words ("TB Gym has switched them off") until it is closed.
   */
  protected async ownStale(): Promise<void> {
    try {
      const list = mapOwnExercises(await withinLimit(this.ownExercises.list()));
      if (!this.destroyed) this.own.set(list);
    } catch {
      // Kept as it was, see above.
    }
  }

  private ownButton(exerciseId: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      `[data-own-list] [data-own-exercise="${exerciseId}"]`,
    );
  }

  /** "Added", or how many times when more than once, so a second add is seen as well as heard. */
  protected addedCount(exercise: PickedExercise): number {
    return this.added().get(exercise.id) ?? 0;
  }

  protected isOpen(exercise: PoolExerciseView): boolean {
    return this.opened().has(exercise.id);
  }

  protected toggleHow(exercise: PoolExerciseView): void {
    const opened = new Set(this.opened());
    const opening = !opened.delete(exercise.id);
    if (opening) opened.add(exercise.id);
    this.opened.set(opened);
    if (opening) this.showHow(exercise);
  }

  /**
   * Opened words show inside the sheet body's view, above its foot (the coachless review's B18; trainee
   * fix plan CX09): once drawn, their row is scrolled to the nearest edge, at once. Nothing moves when
   * the row and its words already show. The row's scroll margin is the search that stays above the list
   * (`--picker-top-block-size`), so where the row and its words are taller than the room under the
   * search, the row's own line stays in view just under it.
   */
  private showHow(exercise: PoolExerciseView): void {
    const host = this.host.nativeElement;
    const top = host.querySelector<HTMLElement>('.top');
    if (top) host.style.setProperty('--picker-top-block-size', `${top.offsetHeight}px`);
    afterNextRender(
      () =>
        host
          .querySelector(`[id="${this.howId(exercise)}"]`)
          ?.closest('li')
          ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' }),
      { injector: this.injector },
    );
  }

  /** "How to do Back Squat": the info button's name, which says whose instructions it opens. */
  protected howLabel(exercise: PoolExerciseView): string {
    return $localize`How to do ${exercise.name}:exercise:`;
  }

  protected howId(exercise: PoolExerciseView): string {
    return `picker-how-${exercise.id}`;
  }

  protected addLabel(exercise: PickedExercise): string {
    return this.inWorkout().has(exercise.id)
      ? $localize`Add ${exercise.name}:exercise: again`
      : $localize`Add ${exercise.name}:exercise:`;
  }

  /** An exercise of one's own as a press adds it. */
  protected picked(exercise: OwnExerciseCard): PickedExercise {
    return { id: exercise.id, name: exercise.name };
  }

  /** A page of the pool, within the player's limit (CX05a): one that runs out reads as a failed page. */
  private async page(text: string, skip: number): Promise<SearchPage<PoolExerciseView> | null> {
    const page = await withinLimit(this.pool.search({ query: text, skip, take: PAGE }));
    if (this.destroyed) return null;
    if (!page.isAllowed) {
      this.closedReason.set(page.accessReason);
      return { items: [], total: 0 };
    }
    return { items: page.items, total: Number(page.total) };
  }
}
