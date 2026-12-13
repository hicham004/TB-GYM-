import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  ExerciseClassification,
  ExercisePoolPage,
  MediaAccessView,
  OwnExercisesView,
  OwnExerciseView,
  WorkoutRoutinesView,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { LIBRARY_SEARCH_PAUSE } from '../../ui/paged-search';
import {
  button,
  chooseOption,
  field,
  fill,
  formSummary,
  press,
  query,
  selectShows,
  settle,
} from '../../../testing/dom';
import { access } from '../../../testing/exercise-fixtures';
import { fakeMotion, type FakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import {
  keptOwnExercise,
  ownExercisesList,
  POOL_BENCH_PRESS,
  POOL_GOBLET_SQUAT,
  POOL_PLANK,
  POOL_WALKING_LUNGE,
  poolExercise,
  poolPage,
  routineExerciseView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { PoolPicker } from './pool-picker';
import { ExercisePoolApi } from './exercise-pool-api';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnWorkoutApi } from './own-workout-api';

/** The house keeps exercises of one's own off: every route answers 404 (T11a). */
const OWN_OFF = () => throwError(() => new HttpErrorResponse({ status: 404 }));

const WHOLE_POOL = [POOL_BENCH_PRESS, POOL_GOBLET_SQUAT, POOL_PLANK];

/** A picture (notes plan N9b4): it stays a picture beside its row. */
const POOL_PUSH_UP = poolExercise('Push-up', {
  equipment: 'Bodyweight',
  movementPattern: 'HorizontalPush',
  muscles: [{ muscle: 'Chest', role: 'Primary' }],
  demos: [{ mediaAssetId: 'm-push-up-photo', kind: 'Picture' }],
});
/** A YouTube link: it opens on its site, from the demo button. */
const POOL_DEADLIFT = poolExercise('Romanian deadlift', {
  movementPattern: 'Hinge',
  muscles: [{ muscle: 'Hamstrings', role: 'Primary' }],
  demos: [{ mediaAssetId: 'm-deadlift-link', kind: 'VideoLink' }],
});
/** A picture first and a video after it: the row loops the video. */
const POOL_SWING = poolExercise('Kettlebell swing', {
  equipment: 'Kettlebell',
  movementPattern: 'Hinge',
  muscles: [{ muscle: 'Glutes', role: 'Primary' }],
  demos: [
    { mediaAssetId: 'm-swing-photo', kind: 'Picture' },
    { mediaAssetId: 'm-swing-video', kind: 'Video' },
  ],
});
/** Every kind of demo and none, in name order. */
const EVERY_DEMO = [
  POOL_BENCH_PRESS,
  POOL_GOBLET_SQUAT,
  POOL_SWING,
  POOL_PLANK,
  POOL_PUSH_UP,
  POOL_DEADLIFT,
];

/** The server's grant of a demo, by the kind its id names: a picture, a YouTube link or a clip. */
function grantOf(assetId: string): MediaAccessView {
  if (assetId.endsWith('-link')) {
    return access({
      assetId,
      kind: 'Video',
      source: 'ExternalEmbed',
      contentType: null,
      url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      externalProvider: 'YouTube',
      watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  }
  return assetId.endsWith('-photo')
    ? access({ assetId, url: `/api/media/${assetId}/content` })
    : access({
        assetId,
        kind: 'Video',
        contentType: 'video/webm',
        url: `/api/media/${assetId}/content`,
      });
}

/** A browser's IntersectionObserver, which jsdom lacks: the test says when a clip comes into view. */
class IntersectionObserverStub {
  static instances: IntersectionObserverStub[] = [];
  readonly observed: Element[] = [];
  constructor(private readonly callback: IntersectionObserverCallback) {
    IntersectionObserverStub.instances.push(this);
  }
  observe(element: Element): void {
    this.observed.push(element);
  }
  unobserve(): void {
    // Nothing to let go of.
  }
  disconnect(): void {
    // Nothing to let go of.
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  /** The element it watches came near the screen. */
  intersect(target: Element): void {
    this.callback(
      [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

/** Installs the observer before the picker draws; `seen` brings one element into view. */
function stubIntersections() {
  IntersectionObserverStub.instances = [];
  vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
  return {
    seen(element: Element): void {
      const watcher = IntersectionObserverStub.instances.find((observer) =>
        observer.observed.includes(element),
      );
      if (!watcher) throw new Error('Nothing watches that element.');
      watcher.intersect(element);
    },
  };
}

/** jsdom's <video> neither loads nor plays (`play()` answers undefined): it answers as a browser does. */
function stubVideo() {
  return {
    play: vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve()),
    pause: vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined),
    load: vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined),
  };
}

interface Options {
  readonly search?: ExercisePoolApi['search'];
  readonly inWorkout?: ReadonlySet<string>;
  /** How many times each exercise was added since the picker opened. */
  readonly added?: ReadonlyMap<string, number>;
  /** Motion as the fake says; without one jsdom reads as reduced motion, and the clips start paused. */
  readonly motion?: FakeMotion;
  /** The trainee's own (T11b); switched off unless told. */
  readonly own?: () => Observable<OwnExercisesView>;
  readonly addOwn?: (name: string, type: ExerciseClassification) => Observable<OwnExerciseView>;
  /** A removal in "Your exercises" (CX21b3); 204 unless told. */
  readonly removeOwn?: OwnExerciseApi['remove'];
  /** The routines "Your exercises" reads for its question (CX21b3); none unless told. */
  readonly routines?: () => Observable<WorkoutRoutinesView>;
}

async function render(options: Options = {}) {
  const pool = {
    search: vi.fn<ExercisePoolApi['search']>(options.search ?? (() => of(poolPage(WHOLE_POOL)))),
  };
  const grant = vi.fn((id: string) => of(grantOf(id)));
  // The server leaves out of a batch what it does not grant, and every link (MED-005).
  const batch = vi.fn((ids: readonly string[]) =>
    of({ items: ids.map(grantOf).filter((view) => view.source === 'Upload') }),
  );
  const refresh = vi.fn(() => Promise.resolve());
  const own = {
    list: vi.fn<OwnExerciseApi['list']>(options.own ?? OWN_OFF),
    add: vi.fn<OwnExerciseApi['add']>(
      options.addOwn ?? ((name, type, logging) => of(keptOwnExercise(name, { type, logging }))),
    ),
    change: vi.fn<OwnExerciseApi['change']>(),
    remove: vi.fn<OwnExerciseApi['remove']>(options.removeOwn ?? (() => of(undefined))),
  };
  const workouts = { routines: vi.fn(options.routines ?? (() => of(routinesView([])))) };
  TestBed.configureTestingModule({
    imports: [PoolPicker],
    providers: [
      { provide: ExercisePoolApi, useValue: pool },
      { provide: OwnExerciseApi, useValue: own },
      { provide: OwnWorkoutApi, useValue: workouts },
      { provide: TenantStore, useValue: { selectedTenantId: signal('house') } },
      // Demos ask the server for their grants (MED-017) through the app's client: a link's button
      // one at a time, the thumbnails together once seen (notes plan N9b4).
      { provide: ApiClient, useValue: { createMediaAccess: grant, createMediaAccessBatch: batch } },
      { provide: CsrfService, useValue: { refresh } },
      { provide: LIBRARY_SEARCH_PAUSE, useValue: 0 },
      ...(options.motion ? [provideFakeMotion(options.motion)] : []),
    ],
  });
  const fixture = TestBed.createComponent(PoolPicker);
  if (options.inWorkout) fixture.componentRef.setInput('inWorkout', options.inWorkout);
  if (options.added) fixture.componentRef.setInput('added', options.added);
  const chosen = vi.fn();
  const done = vi.fn();
  fixture.componentInstance.chosen.subscribe(chosen);
  fixture.componentInstance.done.subscribe(done);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    pool,
    own,
    grant,
    batch,
    refresh,
    chosen,
    done,
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** What sits beside the row named `name`, in the place every row keeps for its demo. */
function slotOf(host: HTMLElement, name: string): HTMLElement {
  const row = Array.from(host.querySelectorAll<HTMLElement>('li.row')).find(
    (item) => textOf(item.querySelector('.name')) === name,
  );
  if (!row) throw new Error(`No row is named "${name}".`);
  return query<HTMLElement>(row, ':scope > .demo-slot');
}

/** The exercises listed, each as its name and the line under it. */
function listed(host: HTMLElement): string[][] {
  return Array.from(host.querySelectorAll('li.row')).map((row) => [
    textOf(row.querySelector('.name')),
    textOf(row.querySelector('.detail')),
  ]);
}

/** The row's button, found by the name a screen reader hears ("Add Plank"). */
function pick(host: ParentNode, label: string): HTMLButtonElement {
  return query<HTMLButtonElement>(host, `button.pick[aria-label="${label}"]`);
}

describe('PoolPicker, TB Gym’s exercise library for a workout of one’s own (notes plan N9b3)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    // After the picker is gone, so the clips letting go of their videos still meet the stubs.
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists the pool’s first page in the order the server gives, each with its equipment and main muscle', async () => {
    const { host, pool } = await render();

    expect(pool.search).toHaveBeenCalledExactlyOnceWith({ query: '', skip: 0, take: 50 });
    expect(listed(host)).toEqual([
      ['Bench press', 'Barbell · Chest'],
      ['Goblet squat', 'Kettlebell · Front of thighs'],
      ['Plank', 'Abdominals'],
    ]);
    expect(
      Array.from(host.querySelectorAll('button.pick')).map((row) => row.getAttribute('aria-label')),
    ).toEqual(['Add Bench press', 'Add Goblet squat', 'Add Plank']);
    expect(host.querySelector('.problem')).toBeNull();
    expect(host.querySelector('app-skeleton')).toBeNull();
  });

  it('shows the skeleton while the first page is on its way', async () => {
    const { host } = await render({ search: () => new Subject<ExercisePoolPage>() });

    expect(textOf(query(host, 'app-skeleton'))).toBe('Loading the exercises…');
    expect(host.querySelector('li.row')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('says "Search" in its box, which keeps its whole name for a screen reader, and sets Arabic right to left (CX47c2, CX35b1)', async () => {
    const { host } = await render();

    const search = field(host, 'Search exercises');
    expect(search.placeholder).toBe('Search');
    expect(search.getAttribute('aria-label')).toBe('Search exercises');
    expect(search.getAttribute('dir')).toBe('auto');
  });

  it('searches the pool as typed and lists its answer', async () => {
    const { fixture, host, pool } = await render({
      search: (asked) => of(poolPage(asked?.query ? [POOL_GOBLET_SQUAT] : WHOLE_POOL)),
    });

    fill(host, 'Search exercises', 'squat');
    await settle(fixture);

    expect(pool.search).toHaveBeenLastCalledWith({ query: 'squat', skip: 0, take: 50 });
    expect(listed(host)).toEqual([['Goblet squat', 'Kettlebell · Front of thighs']]);
  });

  it('names a thigh in plain words, and every other muscle by its name (trainee fix plan CX03b2)', async () => {
    const machine = (name: string, muscle: 'Adductors' | 'Abductors' | 'Hamstrings') =>
      poolExercise(name, { equipment: 'Machine', muscles: [{ muscle, role: 'Primary' }] });
    const { host } = await render({
      search: () =>
        of(
          poolPage([
            machine('Hip adduction', 'Adductors'),
            machine('Hip abduction', 'Abductors'),
            machine('Leg curl', 'Hamstrings'),
            poolExercise('Cable fly', {
              equipment: 'Cable',
              muscles: [{ muscle: 'Chest', role: 'Primary' }],
            }),
            poolExercise('Hip thrust', { muscles: [{ muscle: 'Glutes', role: 'Primary' }] }),
          ]),
        ),
    });

    expect(listed(host)).toEqual([
      ['Hip adduction', 'Machine · Inner thighs'],
      ['Hip abduction', 'Machine · Outer thighs'],
      ['Leg curl', 'Machine · Back of thighs'],
      ['Cable fly', 'Cable · Chest'],
      ['Hip thrust', 'Barbell · Glutes'],
    ]);
  });

  it('says when nothing matches, and Show all exercises goes back to the whole pool', async () => {
    const { fixture, host, pool } = await render({
      search: (asked) => of(poolPage(asked?.query ? [] : WHOLE_POOL)),
    });

    fill(host, 'Search exercises', 'zercher');
    await settle(fixture);
    expect(textOf(query(host, '.note [role="status"]'))).toBe('No exercise matches “zercher”.');
    // What to try instead, in plain words (CX35b1, L344).
    expect(textOf(query(host, '.note [data-no-match-hint]'))).toBe(
      'Try a body part, like legs, or a move, like squat.',
    );
    expect(host.querySelector('li.row')).toBeNull();

    press(host, 'Show all exercises');
    await settle(fixture);

    expect(listed(host).map(([name]) => name)).toEqual(['Bench press', 'Goblet squat', 'Plank']);
    const search = field(host, 'Search exercises');
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    // The first page is the one read on opening, not read again.
    expect(pool.search).toHaveBeenCalledTimes(2);
  });

  it('says when the library holds nothing yet, never calling it the pool (T3b)', async () => {
    const { host } = await render({ search: () => of(poolPage([], 0)) });

    expect(textOf(query(host, '.note [role="status"]'))).toBe(
      'No exercises yet. TB Gym adds them, so check back soon.',
    );
    expect(host.querySelector('li.row')).toBeNull();
    expect(host.textContent).not.toContain('No exercise matches');
    expect(host.textContent).not.toMatch(/\bpool\b/i);
  });

  // Someone training in TB Gym's own space has no coach to contact: the house says why.
  it.each([
    ['MembershipInactive', 'You no longer train with TB Gym, so training is closed.'],
    ['RelationshipBlocked', 'TB Gym has paused your access.'],
    ['PlatformBlocked', 'Your account is blocked. Contact support.'],
    ['Expired', 'Training is closed for now. Check back soon.'],
  ])(
    'lists nothing while Training is closed (%s), saying why in TB Gym’s words',
    async (reason, why) => {
      const { host } = await render({
        search: () => of({ isAllowed: false, accessReason: reason, total: 0, items: [] }),
      });

      expect(textOf(query(host, '.note [role="alert"]'))).toBe('No exercise can be added now.');
      expect(Array.from(host.querySelectorAll('.note p')).map(textOf)).toEqual([
        'No exercise can be added now.',
        why,
      ]);
      expect(host.textContent).not.toMatch(/coach/i);
      expect(host.querySelector('li.row')).toBeNull();
      // The closed line stands alone: the empty library's is not said under it.
      expect(host.textContent).not.toContain('TB Gym adds them');
      expect(host.textContent).not.toMatch(/\bpool\b/i);
    },
  );

  it('offers Try again when the first page could not be read', async () => {
    const search = vi
      .fn<ExercisePoolApi['search']>()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValue(of(poolPage(WHOLE_POOL)));
    const { fixture, host } = await render({ search });

    expect(textOf(query(host, '.note [role="alert"]'))).toBe('The exercises couldn’t be loaded.');
    expect(host.querySelector('li.row')).toBeNull();
    // A thumb's size in the player's sheet (T5b, X8).
    expect(button(host, 'Try again').classList).toContain('tb-button--touch');

    press(host, 'Try again');
    await settle(fixture);

    expect(search).toHaveBeenCalledTimes(2);
    expect(listed(host)).toHaveLength(3);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('offers Try again when a search could not be read, and sends it again', async () => {
    const search = vi
      .fn<ExercisePoolApi['search']>()
      .mockReturnValueOnce(of(poolPage(WHOLE_POOL)))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockReturnValue(of(poolPage([POOL_PLANK])));
    const { fixture, host } = await render({ search });

    fill(host, 'Search exercises', 'plank');
    await settle(fixture);
    expect(textOf(query(host, '.note [role="alert"]'))).toBe('The exercises couldn’t be loaded.');

    press(host, 'Try again');
    await settle(fixture);

    expect(search).toHaveBeenLastCalledWith({ query: 'plank', skip: 0, take: 50 });
    expect(listed(host)).toEqual([['Plank', 'Abdominals']]);
  });

  it('adds the next page under the first with Show more exercises, focus on its first row', async () => {
    const { fixture, host, pool } = await render({
      search: (asked) =>
        of(
          asked?.skip
            ? poolPage([POOL_PLANK], 3)
            : poolPage([POOL_BENCH_PRESS, POOL_GOBLET_SQUAT], 3),
        ),
    });
    expect(listed(host)).toHaveLength(2);
    expect(button(host, 'Show more exercises').classList).toContain('tb-button--touch');

    press(host, 'Show more exercises');
    await settle(fixture);

    expect(pool.search).toHaveBeenLastCalledWith({ query: '', skip: 2, take: 50 });
    expect(listed(host).map(([name]) => name)).toEqual(['Bench press', 'Goblet squat', 'Plank']);
    expect(host.textContent).not.toContain('Show more exercises');
    expect(document.activeElement).toBe(pick(host, 'Add Plank'));
  });

  it('says beside Show more exercises when the next page could not be read, and the button tries again', async () => {
    const search = vi
      .fn<ExercisePoolApi['search']>()
      .mockReturnValueOnce(of(poolPage([POOL_BENCH_PRESS, POOL_GOBLET_SQUAT], 3)))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockReturnValue(of(poolPage([POOL_PLANK], 3)));
    const { fixture, host } = await render({ search });
    // A keyboard press: focus is on the button.
    const more = button(host, 'Show more exercises');
    more.focus();

    more.click();
    await settle(fixture);

    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith({ query: '', skip: 2, take: 50 });
    // The page's own line is under the sheet: the picker says it, beside the button.
    const failed = query<HTMLElement>(host, '.more p[role="alert"]');
    expect(textOf(failed)).toBe('More exercises couldn’t be loaded. Try again.');
    expect(listed(host).map(([name]) => name)).toEqual(['Bench press', 'Goblet squat']);
    // The button stays, and keeps focus, to try again.
    expect(button(host, 'Show more exercises')).toBe(more);
    expect(more.getAttribute('aria-disabled')).toBeNull();
    expect(failed.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(more);

    press(host, 'Show more exercises');
    await settle(fixture);

    expect(search).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenLastCalledWith({ query: '', skip: 2, take: 50 });
    expect(listed(host).map(([name]) => name)).toEqual(['Bench press', 'Goblet squat', 'Plank']);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).not.toContain('Show more exercises');
    expect(document.activeElement).toBe(pick(host, 'Add Plank'));
  });

  it('hands the exercise pressed to the player, and stays open for the next', async () => {
    const { fixture, host, chosen, done } = await render();

    pick(host, 'Add Goblet squat').click();
    await settle(fixture);

    expect(chosen).toHaveBeenCalledExactlyOnceWith(POOL_GOBLET_SQUAT);
    expect(done).not.toHaveBeenCalled();
    expect(listed(host)).toHaveLength(3);
  });

  it('marks what was added and what is in the workout already, which is offered again', async () => {
    const { host } = await render({
      inWorkout: new Set([POOL_BENCH_PRESS.id, POOL_GOBLET_SQUAT.id]),
      added: new Map([[POOL_BENCH_PRESS.id, 1]]),
    });

    const bench = pick(host, 'Add Bench press again');
    expect(textOf(bench.querySelector('.mark.added'))).toBe('Added');
    // The row's name says what a press does; the mark is for the eye.
    expect(bench.querySelector('.mark.added')?.getAttribute('aria-hidden')).toBe('true');
    const goblet = pick(host, 'Add Goblet squat again');
    expect(textOf(goblet.querySelector('.mark'))).toBe('In this workout');
    expect(goblet.querySelector('.mark.added')).toBeNull();
    const plank = pick(host, 'Add Plank');
    expect(plank.querySelector('.mark')).toBeNull();
    expect(plank.querySelector('.add app-icon')).not.toBeNull();
    // A second one is still offered: none of the rows is closed.
    expect([bench, goblet, plank].every((row) => !row.disabled)).toBe(true);
  });

  it('counts a second add of the same exercise on its row, so it is seen as well as heard', async () => {
    const { fixture, host } = await render({
      inWorkout: new Set([POOL_BENCH_PRESS.id]),
      added: new Map([[POOL_BENCH_PRESS.id, 1]]),
    });
    expect(textOf(pick(host, 'Add Bench press again').querySelector('.mark.added'))).toBe('Added');

    fixture.componentRef.setInput('added', new Map([[POOL_BENCH_PRESS.id, 2]]));
    await settle(fixture);
    expect(textOf(pick(host, 'Add Bench press again').querySelector('.mark.added'))).toBe(
      'Added ×2',
    );

    fixture.componentRef.setInput(
      'added',
      new Map([
        [POOL_BENCH_PRESS.id, 3],
        [POOL_PLANK.id, 1],
      ]),
    );
    fixture.componentRef.setInput('inWorkout', new Set([POOL_BENCH_PRESS.id, POOL_PLANK.id]));
    await settle(fixture);
    expect(textOf(pick(host, 'Add Bench press again').querySelector('.mark.added'))).toBe(
      'Added ×3',
    );
    expect(textOf(pick(host, 'Add Plank again').querySelector('.mark.added'))).toBe('Added');
    expect(pick(host, 'Add Goblet squat').querySelector('.mark')).toBeNull();
    // Nothing added since the picker opened: the marks go, and the workout's own mark is back.
    fixture.componentRef.setInput('added', new Map());
    await settle(fixture);
    expect(textOf(pick(host, 'Add Bench press again').querySelector('.mark'))).toBe(
      'In this workout',
    );
    expect(host.querySelector('.mark.added')).toBeNull();
  });

  describe('the demos beside the rows (notes plan N9b4)', () => {
    it('shows an uploaded video or a picture as a square thumbnail, hidden from assistive technology, asking nothing until it is seen', async () => {
      const { host, grant, batch } = await render({
        search: () => of(poolPage(EVERY_DEMO)),
      });

      // While some row has a demo, every row keeps its place after its button, so the rows line up.
      const rows = Array.from(host.querySelectorAll<HTMLElement>('li.row'));
      expect(rows).toHaveLength(6);
      for (const row of rows) {
        expect(row.lastElementChild?.classList.contains('demo-slot')).toBe(true);
        expect(query(row, 'button.pick').nextElementSibling).toBe(row.lastElementChild);
      }
      for (const name of ['Goblet squat', 'Kettlebell swing', 'Push-up']) {
        const clip = query<HTMLElement>(slotOf(host, name), 'app-demo-clip.row-clip');
        // A thumbnail in a list has no control of its own: it is its demo's button (CX35b2), which
        // names it, beside the row's button and never inside it.
        expect(clip.getAttribute('aria-hidden')).toBe('true');
        expect(clip.querySelector('button, a')).toBeNull();
        expect(clip.closest('button.pick')).toBeNull();
        const demo = query<HTMLButtonElement>(slotOf(host, name), 'app-exercise-demo button.demo');
        expect(clip.parentElement).toBe(demo);
        expect(demo.getAttribute('aria-label')).toBe(`Watch the ${name} demo`);
        expect(demo.classList).toContain('thumbnail');
        expect(demo.querySelector('app-icon')).toBeNull();
      }
      // No demo, nothing drawn; a link keeps its play mark.
      expect(slotOf(host, 'Bench press').children).toHaveLength(0);
      expect(slotOf(host, 'Plank').children).toHaveLength(0);
      expect(slotOf(host, 'Romanian deadlift').querySelector('app-demo-clip')).toBeNull();
      expect(query(slotOf(host, 'Romanian deadlift'), 'button.demo app-icon')).toBeTruthy();
      expect(host.querySelectorAll('app-exercise-demo')).toHaveLength(4);
      // jsdom never sees a clip come into view, so none asks for its grant.
      expect(batch).not.toHaveBeenCalled();
      expect(grant).not.toHaveBeenCalled();
    });

    it('keeps no demo’s place while no listed exercise has a demo, and every row’s once one does (T6, V1)', async () => {
      const { fixture, host } = await render({
        search: (asked) =>
          of(
            asked?.skip
              ? poolPage([POOL_GOBLET_SQUAT], 3)
              : poolPage([POOL_BENCH_PRESS, POOL_PLANK], 3),
          ),
      });

      // No demo in the list: each card ends on its button, so it reaches the sheet's edge.
      expect(host.querySelector('.demo-slot')).toBeNull();
      for (const row of host.querySelectorAll<HTMLElement>('li.row')) {
        expect(row.lastElementChild).toBe(query(row, 'button.pick'));
      }

      // Show more exercises brings the first demo: every row keeps the place again, and focus is kept.
      press(host, 'Show more exercises');
      await settle(fixture);
      const rows = Array.from(host.querySelectorAll<HTMLElement>('li.row'));
      expect(rows).toHaveLength(3);
      for (const row of rows) expect(row.lastElementChild?.classList).toContain('demo-slot');
      expect(slotOf(host, 'Bench press').children).toHaveLength(0);
      expect(query(slotOf(host, 'Goblet squat'), 'app-demo-clip.row-clip')).toBeTruthy();
      expect(document.activeElement).toBe(pick(host, 'Add Goblet squat'));
    });

    it('draws no demo’s place for a search whose answer has no demo', async () => {
      const { fixture, host } = await render({
        search: (asked) => of(poolPage(asked?.query ? [POOL_PLANK] : WHOLE_POOL)),
      });
      expect(host.querySelectorAll('.demo-slot')).toHaveLength(3);

      fill(host, 'Search exercises', 'plank');
      await settle(fixture);

      expect(listed(host).map(([name]) => name)).toEqual(['Plank']);
      expect(host.querySelector('.demo-slot')).toBeNull();
    });

    it('keeps the demo button for a YouTube or Vimeo link, at a thumb’s size, whose press plays it at once without adding (CX35b2)', async () => {
      const { fixture, host, grant, batch, chosen } = await render({
        search: () => of(poolPage(EVERY_DEMO)),
      });
      const demo = query<HTMLButtonElement>(
        slotOf(host, 'Romanian deadlift'),
        'app-exercise-demo button',
      );
      expect(demo.getAttribute('aria-label')).toBe('Watch the Romanian deadlift demo');
      expect(demo.classList.contains('compact')).toBe(true);
      expect(demo.classList.contains('touch')).toBe(true);
      expect(demo.classList.contains('thumbnail')).toBe(false);
      // Beside the row's button, never inside it.
      expect(demo.closest('button.pick')).toBeNull();

      demo.click();
      await settle(fixture);

      expect(grant).toHaveBeenCalledExactlyOnceWith('m-deadlift-link');
      expect(batch).not.toHaveBeenCalled();
      const sheet = query<HTMLElement>(document, '[role="dialog"]');
      expect(textOf(sheet.querySelector('h2'))).toBe('Romanian deadlift');
      // The press that opened the sheet was the press (MED-021): YouTube's player at once, no tile first.
      expect(sheet.querySelector('button[data-player-press]')).toBeNull();
      expect(query<HTMLIFrameElement>(sheet, 'iframe[data-player-frame]').getAttribute('src')).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
      );
      expect(query<HTMLAnchorElement>(sheet, '[data-watch-external]').getAttribute('href')).toBe(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      );
      expect(chosen).not.toHaveBeenCalled();

      // Closed, the player goes with the sheet, and the picker stays.
      query<HTMLButtonElement>(sheet, 'button[aria-label="Close"]').click();
      await settle(fixture);
      expect(document.querySelector('iframe')).toBeNull();
      expect(pick(host, 'Add Romanian deadlift')).toBeTruthy();
    });

    it('opens an upload’s or a picture’s sheet from a tap on its thumbnail, the demo the row shows, bigger and with the browser’s controls (CX35b2)', async () => {
      const intersections = stubIntersections();
      stubVideo();
      const { fixture, host, grant, chosen } = await render({
        search: () => of(poolPage(EVERY_DEMO)),
      });
      for (const clip of host.querySelectorAll('app-demo-clip')) intersections.seen(clip);
      await settle(fixture);

      // The swing's row loops its video, its second demo after a picture: the tap opens that video.
      const swing = query<HTMLButtonElement>(slotOf(host, 'Kettlebell swing'), 'button.demo');
      expect(query(swing, 'app-demo-clip video')).toBeTruthy();
      swing.click();
      await settle(fixture);
      expect(grant).toHaveBeenLastCalledWith('m-swing-video');
      let sheet = query<HTMLElement>(document, '[role="dialog"]');
      expect(textOf(sheet.querySelector('h2'))).toBe('Kettlebell swing');
      const video = query<HTMLVideoElement>(sheet, 'video');
      expect(video.getAttribute('src')).toBe('/api/media/m-swing-video/content');
      expect(video.controls).toBe(true);
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(
        Array.from(sheet.querySelectorAll('.pick-one')).map((item) =>
          item.getAttribute('aria-pressed'),
        ),
      ).toEqual(['false', 'true']);
      query<HTMLButtonElement>(sheet, 'button[aria-label="Close"]').click();
      await settle(fixture);
      expect(document.querySelector('[role="dialog"]')).toBeNull();

      // A picture opens the same way, as a picture.
      query<HTMLButtonElement>(slotOf(host, 'Push-up'), 'button.demo').click();
      await settle(fixture);
      expect(grant).toHaveBeenLastCalledWith('m-push-up-photo');
      sheet = query<HTMLElement>(document, '[role="dialog"]');
      expect(query<HTMLImageElement>(sheet, 'img').getAttribute('alt')).toBe('How to do Push-up');
      expect(chosen).not.toHaveBeenCalled();
      // The row's own button still adds the exercise.
      query<HTMLButtonElement>(sheet, 'button[aria-label="Close"]').click();
      await settle(fixture);
      pick(host, 'Add Push-up').click();
      expect(chosen).toHaveBeenCalledExactlyOnceWith(POOL_PUSH_UP);
    });

    it('offers one pause for the looping thumbnails, beside the search, while a video is listed', async () => {
      const { fixture, host, pool } = await render({
        search: (asked) => of(poolPage(asked?.query ? [POOL_PUSH_UP, POOL_DEADLIFT] : EVERY_DEMO)),
        motion: fakeMotion({ allowed: true }),
      });
      const find = query<HTMLElement>(host, '.top .find');
      const toggle = query<HTMLButtonElement>(find, 'button[data-clips-toggle]');
      // Outside the search landmark and after its box, which stays the first thing in reach.
      expect(toggle.closest('[role="search"]')).toBeNull();
      expect(
        query(find, '.search').compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(textOf(toggle)).toBe('Pause demos');

      press(host, 'Pause demos');
      await settle(fixture);
      expect(textOf(query(host, 'button[data-clips-toggle]'))).toBe('Play demos');

      // A picture and a link do not move: no pause is offered for them. The search asks as before.
      fill(host, 'Search exercises', 'push');
      await settle(fixture);
      expect(pool.search).toHaveBeenLastCalledWith({ query: 'push', skip: 0, take: 50 });
      expect(listed(host).map(([name]) => name)).toEqual(['Push-up', 'Romanian deadlift']);
      expect(host.querySelector('[data-clips-toggle]')).toBeNull();
    });

    it('starts the clips paused for a person who asked for reduced motion, and offers to play them', async () => {
      const { host } = await render();

      // jsdom answers no reduced-motion question, which the app reads as reduced motion.
      expect(textOf(query(host, '.top button[data-clips-toggle]'))).toBe('Play demos');
    });

    it('asks a seen thumbnail’s grant with the others’ in one request, for the demo its row shows', async () => {
      const intersections = stubIntersections();
      stubVideo();
      const { fixture, host, batch, refresh } = await render({
        search: () => of(poolPage(EVERY_DEMO)),
      });
      const clips = Array.from(host.querySelectorAll<HTMLElement>('app-demo-clip'));
      expect(clips).toHaveLength(3);
      expect(batch).not.toHaveBeenCalled();

      for (const clip of clips) intersections.seen(clip);
      await settle(fixture);

      // One antiforgery read, then one request for all three, and the swing's video, not its picture.
      expect(batch).toHaveBeenCalledTimes(1);
      expect([...batch.mock.calls[0][0]].sort()).toEqual([
        'm-goblet-video',
        'm-push-up-photo',
        'm-swing-video',
      ]);
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(batch.mock.invocationCallOrder[0]);
      const goblet = query<HTMLVideoElement>(slotOf(host, 'Goblet squat'), 'video');
      expect(goblet.getAttribute('src')).toMatch(/^\/api\/media\/m-goblet-video\/content/);
      expect(goblet.muted).toBe(true);
      expect(goblet.loop).toBe(true);
      expect(goblet.hasAttribute('controls')).toBe(false);
      expect(
        query<HTMLVideoElement>(slotOf(host, 'Kettlebell swing'), 'video').getAttribute('src'),
      ).toMatch(/^\/api\/media\/m-swing-video\/content/);
      const picture = query<HTMLImageElement>(slotOf(host, 'Push-up'), 'img');
      expect(picture.getAttribute('src')).toBe('/api/media/m-push-up-photo/content');
      expect(picture.getAttribute('alt')).toBe('');
      // Still hidden from assistive technology, with no control of its own.
      for (const clip of clips) {
        expect(clip.getAttribute('aria-hidden')).toBe('true');
        expect(clip.querySelector('button')).toBeNull();
      }
    });
  });

  it('says what the last press did, and the same words again when they are said again', async () => {
    const { fixture, host } = await render();
    const status = query<HTMLElement>(host, 'p.tb-visually-hidden[role="status"]');
    expect(textOf(status)).toBe('');

    fixture.componentRef.setInput('announcement', { text: 'Goblet squat added.', version: 1 });
    await settle(fixture);
    expect(textOf(status)).toBe('Goblet squat added.');
    const first = query<HTMLElement>(status, 'span');

    // Drawn once per count: the same sentence read again changes nothing a screen reader hears.
    fixture.componentRef.setInput('announcement', { text: 'Goblet squat added.', version: 1 });
    await settle(fixture);
    expect(query(status, 'span')).toBe(first);

    // Said again, counted anew: written into the live region afresh, so it is heard a second time.
    fixture.componentRef.setInput('announcement', { text: 'Goblet squat added.', version: 2 });
    await settle(fixture);
    expect(textOf(status)).toBe('Goblet squat added.');
    expect(status.querySelectorAll('span')).toHaveLength(1);
    expect(query(status, 'span')).not.toBe(first);
    expect(first.isConnected).toBe(false);

    fixture.componentRef.setInput('announcement', null);
    await settle(fixture);
    expect(textOf(status)).toBe('');
    expect(status.querySelector('span')).toBeNull();
  });

  it('says why a press added nothing at the top, under the search, where it stays in view', async () => {
    const { fixture, host } = await render();
    expect(host.querySelector('.problem')).toBeNull();

    fixture.componentRef.setInput('problem', 'A workout holds at most 40 exercises.');
    await settle(fixture);

    // The sheet's first block, which holds the search and stays put while the list scrolls under it.
    const top = query<HTMLElement>(host, '.top');
    expect(host.firstElementChild).toBe(top);
    const search = query<HTMLInputElement>(top, '.search input[type="search"]');
    const problem = query<HTMLElement>(top, 'p.problem[role="alert"]');
    expect(textOf(problem)).toBe('A workout holds at most 40 exercises.');
    expect(search.compareDocumentPosition(problem) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelectorAll('.problem')).toHaveLength(1);
    // Above the rows, never among them.
    expect(
      problem.compareDocumentPosition(query(host, 'ul.items')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fixture.componentRef.setInput('problem', null);
    await settle(fixture);
    expect(host.querySelector('.problem')).toBeNull();
    expect(query(host, '.top .search input')).toBe(search);
  });

  it('closes with Done, drawn where it is written outside a sheet', async () => {
    const { fixture, host, done, chosen } = await render();
    expect(button(host, 'Done').classList).toContain('tb-button--touch');

    press(host, 'Done');
    await settle(fixture);

    expect(done).toHaveBeenCalledTimes(1);
    expect(chosen).not.toHaveBeenCalled();
  });
});

/** Instructions over two lines, and no demo. */
const POOL_SPLIT_SQUAT = poolExercise('Split squat', {
  instructions: 'Front foot flat.\nBack knee to the floor.',
});

/** The info button that opens the row's instructions, by the name a screen reader hears. */
function howButton(host: ParentNode, name: string): HTMLButtonElement {
  return query<HTMLButtonElement>(host, `button.how-toggle[aria-label="How to do ${name}"]`);
}

function rowOf(host: HTMLElement, name: string): HTMLElement {
  const row = Array.from(host.querySelectorAll<HTMLElement>('li.row')).find(
    (item) => textOf(item.querySelector('.name')) === name,
  );
  if (!row) throw new Error(`No row is named "${name}".`);
  return row;
}

describe('PoolPicker, how to do each exercise (trainee fix plan T7)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('gives a row with instructions an info button beside its button, which opens them under the row, line breaks kept', async () => {
    const { fixture, host, chosen } = await render({
      search: () => of(poolPage([POOL_BENCH_PRESS, POOL_SPLIT_SQUAT])),
    });

    // One info button, the touch size, named for its exercise, closed, and never inside the row's button.
    expect(host.querySelectorAll('button.how-toggle')).toHaveLength(1);
    const info = howButton(host, 'Split squat');
    expect(info.classList).toContain('tb-icon-button--touch');
    expect(info.getAttribute('type')).toBe('button');
    expect(info.getAttribute('aria-expanded')).toBe('false');
    expect(info.getAttribute('aria-controls')).toBeNull();
    expect(info.closest('button.pick')).toBeNull();
    const row = rowOf(host, 'Split squat');
    expect(row.querySelector('.how')).toBeNull();

    info.click();
    await settle(fixture);

    const words = query<HTMLElement>(row, ':scope > p.how');
    expect(words.textContent).toBe('Front foot flat.\nBack knee to the floor.');
    expect(words.getAttribute('dir')).toBe('auto');
    expect(getComputedStyle(words).whiteSpace).toBe('pre-line');
    expect(info.getAttribute('aria-expanded')).toBe('true');
    expect(info.getAttribute('aria-controls')).toBe(words.id);
    expect(row.lastElementChild).toBe(words);
    // Opening them adds nothing to the workout.
    expect(chosen).not.toHaveBeenCalled();

    info.click();
    await settle(fixture);
    expect(row.querySelector('.how')).toBeNull();
    expect(info.getAttribute('aria-expanded')).toBe('false');
    expect(info.getAttribute('aria-controls')).toBeNull();
  });

  it('keeps the info button’s place on every row while one listed exercise has instructions, and none otherwise', async () => {
    const { fixture, host } = await render({
      search: (asked) =>
        of(
          asked?.skip
            ? poolPage([POOL_SPLIT_SQUAT], 3)
            : poolPage([POOL_BENCH_PRESS, POOL_PLANK], 3),
        ),
    });

    // No instructions listed: no place, each card still ending on its button (T6).
    expect(host.querySelector('.how-slot')).toBeNull();
    for (const item of host.querySelectorAll<HTMLElement>('li.row')) {
      expect(item.lastElementChild).toBe(query(item, 'button.pick'));
    }

    press(host, 'Show more exercises');
    await settle(fixture);
    const rows = Array.from(host.querySelectorAll<HTMLElement>('li.row'));
    expect(rows).toHaveLength(3);
    for (const item of rows) {
      expect(query(item, 'button.pick').nextElementSibling?.classList).toContain('how-slot');
    }
    expect(query(rowOf(host, 'Bench press'), ':scope > .how-slot').children).toHaveLength(0);
    expect(howButton(rowOf(host, 'Split squat'), 'Split squat')).toBeTruthy();
    // Show more still hands focus to the first new row's own button.
    expect(document.activeElement).toBe(pick(host, 'Add Split squat'));
  });

  it('puts the info button between the row’s button and its demo, and keeps several open at once', async () => {
    const { fixture, host } = await render({
      search: () => of(poolPage([POOL_SPLIT_SQUAT, POOL_WALKING_LUNGE])),
    });

    const lunge = rowOf(host, 'Walking lunge');
    expect(Array.from(lunge.children).map((child) => child.className.split(' ')[0])).toEqual([
      'pick',
      'how-slot',
      'demo-slot',
    ]);

    howButton(host, 'Split squat').click();
    howButton(host, 'Walking lunge').click();
    await settle(fixture);

    expect(textOf(query(rowOf(host, 'Split squat'), ':scope > p.how'))).toBe(
      'Front foot flat. Back knee to the floor.',
    );
    expect(query<HTMLElement>(lunge, ':scope > p.how').textContent).toBe(
      'Step forward and lower the back knee.\nPush through the front heel to stand.',
    );
    expect(lunge.lastElementChild?.classList).toContain('how');
  });

  it('scrolls a row whose words open to the sheet body’s nearest edge, at once, and not when they close (trainee fix plan CX09, B18)', async () => {
    // jsdom draws nothing, so it has no scrollIntoView: a stand-in records who asked and how.
    const scrolled = vi.fn();
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Element.prototype.scrollIntoView = function (
      this: Element,
      options?: boolean | ScrollIntoViewOptions,
    ) {
      scrolled(this, options);
    };
    onTestFinished(() => {
      if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });
    const { fixture, host } = await render({
      search: () => of(poolPage([POOL_SPLIT_SQUAT, POOL_WALKING_LUNGE])),
    });
    // The search above the list is measured as the words open: the row stops under it.
    const top = query<HTMLElement>(host, '.top');
    vi.spyOn(top, 'offsetHeight', 'get').mockReturnValue(57);

    howButton(host, 'Walking lunge').click();
    await settle(fixture);

    const lunge = rowOf(host, 'Walking lunge');
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled).toHaveBeenCalledWith(lunge, {
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
    expect(lunge.querySelector('p.how')).not.toBeNull();
    expect(host.style.getPropertyValue('--picker-top-block-size')).toBe('57px');

    // Closing asks nothing to move.
    howButton(host, 'Walking lunge').click();
    await settle(fixture);
    expect(lunge.querySelector('p.how')).toBeNull();
    expect(scrolled).toHaveBeenCalledTimes(1);

    // Another row's words bring their own row into view.
    howButton(host, 'Split squat').click();
    await settle(fixture);
    expect(scrolled).toHaveBeenCalledTimes(2);
    expect(scrolled).toHaveBeenLastCalledWith(rowOf(host, 'Split squat'), {
      block: 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
  });

  it('draws instructions as text, never as markup', async () => {
    const { fixture, host } = await render({
      search: () =>
        of(
          poolPage([
            poolExercise('Marked squat', {
              instructions: '<b>Brace</b> <img src="x" onerror="alert(1)"> then sit.',
            }),
          ]),
        ),
    });

    howButton(host, 'Marked squat').click();
    await settle(fixture);

    const words = query<HTMLElement>(host, 'p.how');
    expect(words.textContent).toBe('<b>Brace</b> <img src="x" onerror="alert(1)"> then sit.');
    expect(words.querySelector('b, img')).toBeNull();
  });
});

describe('PoolPicker, exercises of one’s own (the trainee fix plan’s T11b)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const COUCH = keptOwnExercise('Couch stretch', { type: 'Mobility' });
  const LANDMINE = keptOwnExercise('Landmine press');
  const ON = () => of(ownExercisesList([COUCH, LANDMINE]));
  /** A search finds nothing of TB Gym's; an empty one lists the whole pool. */
  const NOTHING_MATCHES: ExercisePoolApi['search'] = (asked) =>
    of(poolPage(asked?.query ? [] : WHOLE_POOL));
  const headings = (host: HTMLElement) => Array.from(host.querySelectorAll('h3')).map(textOf);
  const sheet = () => query<HTMLElement>(document, '.tb-modal-pane--sheet [role="dialog"]');
  const dialogs = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'));

  async function openSheet(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
    press(fixture.nativeElement as HTMLElement, 'Add your own exercise');
    await settle(fixture);
    return sheet();
  }

  it('is TB Gym’s alone while the house keeps them off: no heading, nothing of one’s own, nothing to add', async () => {
    const { host, own } = await render({ search: NOTHING_MATCHES });

    expect(own.list).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-own-list], [data-own-offer], h3')).toBeNull();
    expect(host.textContent).not.toContain('Your exercises');
    expect(host.textContent).not.toContain('Can’t find it?');
  });

  it('lists them above TB Gym’s, each with its type, and a press hands one to the player as TB Gym’s are', async () => {
    const { fixture, host, chosen } = await render({ own: ON });

    expect(headings(host)).toEqual(['Your exercises', 'TB Gym’s exercises']);
    expect(listed(host)).toEqual([
      ['Couch stretch', 'Mobility and flexibility'],
      ['Landmine press', 'Strength'],
      ['Bench press', 'Barbell · Chest'],
      ['Goblet squat', 'Kettlebell · Front of thighs'],
      ['Plank', 'Abdominals'],
    ]);
    expect(
      Array.from(host.querySelectorAll('[data-own-list] .name')).map((name) =>
        name.getAttribute('dir'),
      ),
    ).toEqual(['auto', 'auto']);
    // The search stays first, in reach while the list scrolls.
    expect(host.firstElementChild?.classList.contains('top')).toBe(true);

    pick(host, 'Add Landmine press').click();
    await settle(fixture);

    expect(chosen).toHaveBeenCalledExactlyOnceWith({
      id: 'own-landmine-press',
      name: 'Landmine press',
    });
  });

  it('marks one already in the workout, or added since the picker opened, as TB Gym’s are marked', async () => {
    const { host } = await render({
      own: ON,
      inWorkout: new Set(['own-couch-stretch']),
      added: new Map([['own-landmine-press', 2]]),
    });

    expect(textOf(query(host, '[data-own-exercise="own-couch-stretch"] .mark'))).toBe(
      'In this workout',
    );
    expect(textOf(query(host, '[data-own-exercise="own-landmine-press"] .mark.added'))).toBe(
      'Added ×2',
    );
    expect(pick(host, 'Add Couch stretch again')).toBeTruthy();
  });

  it('searches them by every word typed, at once, and says when only TB Gym’s have none', async () => {
    const { fixture, host } = await render({ own: ON, search: NOTHING_MATCHES });

    fill(host, 'Search exercises', 'PRESS land');
    await settle(fixture);

    expect(listed(host)).toEqual([['Landmine press', 'Strength']]);
    expect(textOf(query(host, '.note [role="status"]'))).toBe(
      'None of TB Gym’s exercises matches “PRESS land”.',
    );

    fill(host, 'Search exercises', 'zercher');
    await settle(fixture);

    expect(host.querySelector('[data-own-list]')).toBeNull();
    expect(headings(host)).toEqual([]);
    expect(textOf(query(host, '.note [role="status"]'))).toBe('No exercise matches “zercher”.');
    expect(textOf(query(host, '[data-own-offer]'))).toBe('Can’t find it? Add your own exercise');
  });

  it('offers one of one’s own at the end of TB Gym’s list, not while more of it is to come', async () => {
    const { fixture, host } = await render({
      own: ON,
      search: (asked) =>
        of((asked?.skip ?? 0) === 0 ? poolPage(WHOLE_POOL, 4) : poolPage([POOL_WALKING_LUNGE], 4)),
    });

    expect(host.querySelector('[data-own-offer]')).toBeNull();

    press(host, 'Show more exercises');
    await settle(fixture);

    expect(textOf(query(host, '[data-own-offer]'))).toBe('Can’t find it? Add your own exercise');
    expect(button(host, 'Add your own exercise').getAttribute('aria-haspopup')).toBe('dialog');
    // Below the limit the library page manages them (L274).
    expect(host.querySelector('[data-manage-own]')).toBeNull();
    // The next page's first row takes focus, never one of one's own above.
    expect(document.activeElement).toBe(pick(host, 'Add Walking lunge'));
  });

  it('says the limit in the offer’s place once as many are kept as the house allows', async () => {
    const seven = Array.from({ length: 7 }, (_, index) => keptOwnExercise(`Drill ${index + 1}`));
    const { host } = await render({ own: () => of(ownExercisesList(seven)) });

    expect(textOf(query(host, '[data-own-limit]'))).toBe(
      'You can keep 7 exercises of your own. Remove one to add another.',
    );
    expect(host.querySelector('[data-add-own]')).toBeNull();
    // Where the dead end was, a way out of it (CX21b3, L274).
    const manage = query<HTMLButtonElement>(host, '[data-manage-own]');
    expect(textOf(manage)).toBe('Manage your exercises');
    expect(manage.getAttribute('aria-haspopup')).toBe('dialog');
    expect(textOf(query(host, '[data-own-offer]'))).toBe(
      'You can keep 7 exercises of your own. Remove one to add another. Manage your exercises',
    );
  });

  it('opens a dark sheet with the name searched for, the type, who can pick it and how many are used; Add exercise adds it and hands it to the player', async () => {
    const { fixture, host, own, refresh, chosen } = await render({
      own: ON,
      search: NOTHING_MATCHES,
    });
    fill(host, 'Search exercises', 'Zercher squat');
    await settle(fixture);

    const opened = await openSheet(fixture);

    expect(textOf(query(opened, 'h2'))).toBe('Add your own exercise');
    expect(opened.closest('.tb-modal-pane')?.getAttribute('data-mode')).toBe('dark');
    expect(field(opened, 'Name').value).toBe('Zercher squat');
    expect(field(opened, 'Name').getAttribute('dir')).toBe('auto');
    expect(selectShows(opened, 'Type')).toBe('Strength');
    expect(selectShows(opened, 'How you log it')).toBe('Reps and weight');
    expect(opened.textContent).toContain(
      'Only you can pick it. It isn’t added to TB Gym’s exercises.',
    );
    expect(textOf(query(opened, '[data-own-used]'))).toBe('2 of 7 used');

    await chooseOption(fixture, opened, 'Type', 'Mobility and flexibility');
    press(opened, 'Add exercise');
    await settle(fixture);

    expect(refresh).toHaveBeenCalled();
    expect(own.add).toHaveBeenCalledExactlyOnceWith('Zercher squat', 'Mobility', 'Reps');
    expect(chosen).toHaveBeenCalledExactlyOnceWith({
      id: 'own-zercher-squat',
      name: 'Zercher squat',
    });
    expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
    // It is listed in its place, where the search shows it, and its row takes focus.
    expect(listed(host)).toEqual([['Zercher squat', 'Mobility and flexibility']]);
    expect(document.activeElement).toBe(pick(host, 'Add Zercher squat'));
  });

  it('puts focus in the search box when the one added is hidden by the search and the offer went with the number', async () => {
    const six = Array.from({ length: 6 }, (_, index) => keptOwnExercise(`Drill ${index + 1}`));
    const { fixture, host } = await render({
      own: () => of(ownExercisesList(six)),
      search: NOTHING_MATCHES,
      addOwn: (name, type) => of(keptOwnExercise('Sled push', { type })),
    });
    fill(host, 'Search exercises', 'zercher');
    await settle(fixture);
    const opened = await openSheet(fixture);

    press(opened, 'Add exercise');
    await settle(fixture);

    expect(textOf(query(host, '[data-own-limit]'))).toBe(
      'You can keep 7 exercises of your own. Remove one to add another.',
    );
    expect(button(host, 'Manage your exercises')).toBeTruthy();
    expect(document.activeElement).toBe(field(host, 'Search exercises'));
  });

  it('offers none while a search is on its way, so its answer never moves the offer under an open sheet', async () => {
    const answer = new Subject<ExercisePoolPage>();
    const { fixture, host } = await render({
      own: ON,
      search: (asked) => (asked?.query ? answer : of(poolPage(WHOLE_POOL))),
    });
    expect(host.querySelector('[data-own-offer]')).not.toBeNull();

    fill(host, 'Search exercises', 'press');
    await settle(fixture);
    expect(host.querySelector('[data-own-offer]')).toBeNull();

    answer.next(poolPage([POOL_BENCH_PRESS]));
    answer.complete();
    await settle(fixture);
    expect(host.querySelector('[data-own-offer]')).not.toBeNull();
  });

  it('starts the name empty when TB Gym’s list still shows what was searched for', async () => {
    const { fixture, host } = await render({
      own: ON,
      search: (asked) => of(poolPage(asked?.query ? [POOL_GOBLET_SQUAT] : WHOLE_POOL)),
    });
    fill(host, 'Search exercises', 'squat');
    await settle(fixture);

    const opened = await openSheet(fixture);

    expect(field(opened, 'Name').value).toBe('');
  });

  it('checks the name before it is sent: given, 2 to 80 characters, and none of their own already', async () => {
    const { fixture, own } = await render({ own: ON });
    const opened = await openSheet(fixture);

    press(opened, 'Add exercise');
    await settle(fixture);
    expect(textOf(field(opened, 'Name').closest('app-field'))).toContain(
      'Give the exercise a name.',
    );

    fill(opened, 'Name', ' landmine PRESS ');
    await settle(fixture);
    press(opened, 'Add exercise');
    await settle(fixture);
    expect(textOf(field(opened, 'Name').closest('app-field'))).toContain(
      'You already have an exercise of your own with that name.',
    );
    expect(own.add).not.toHaveBeenCalled();
  });

  it('says a refusal in the sheet, which stays open, and reads the list again when the limit was reached elsewhere', async () => {
    let reads = 0;
    const { fixture, host, own } = await render({
      own: () =>
        of(
          ++reads === 1
            ? ownExercisesList([COUCH, LANDMINE], { limit: 3 })
            : ownExercisesList([COUCH, LANDMINE, keptOwnExercise('Sled push')], {
                limit: 3,
                canAdd: false,
              }),
        ),
      addOwn: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'own_exercise_limit',
                message: 'You can keep 3 exercises of your own. Remove one to add another.',
              },
            }),
        ),
    });
    const opened = await openSheet(fixture);

    fill(opened, 'Name', 'Zercher squat');
    await settle(fixture);
    press(opened, 'Add exercise');
    await settle(fixture);

    expect(textOf(formSummary(opened))).toBe(
      'You can keep 3 exercises of your own. Remove one to add another.',
    );
    expect(sheet()).toBe(opened);
    expect(own.list).toHaveBeenCalledTimes(2);
    expect(textOf(query(host, '[data-own-limit]'))).toBe(
      'You can keep 3 exercises of your own. Remove one to add another.',
    );
    expect(button(host, 'Manage your exercises')).toBeTruthy();
  });

  it('keeps the sheet open on a name another phone took, with the words under the summary', async () => {
    const { fixture, own } = await render({
      own: ON,
      addOwn: () =>
        throwError(
          () => new HttpErrorResponse({ status: 409, error: { code: 'own_exercise_name_taken' } }),
        ),
    });
    const opened = await openSheet(fixture);

    fill(opened, 'Name', 'Sled push');
    await settle(fixture);
    press(opened, 'Add exercise');
    await settle(fixture);

    expect(textOf(formSummary(opened))).toBe(
      'You already have an exercise of your own with that name.',
    );
    // A name taken is the trainee's to change: the list is not read again for it.
    expect(own.list).toHaveBeenCalledOnce();
  });

  it('asks before the sheet closes on a name typed and not added, dark as the sheet', async () => {
    const { fixture, own } = await render({ own: ON });
    const opened = await openSheet(fixture);

    fill(opened, 'Name', 'Sled push');
    await settle(fixture);
    press(opened, 'Cancel');
    await settle(fixture);

    const question = dialogs().at(-1)!;
    expect(textOf(query(question, 'h2'))).toBe('Discard what you typed?');
    expect(question.closest('.tb-modal-pane')?.getAttribute('data-mode')).toBe('dark');
    press(question, 'Keep editing');
    await settle(fixture);
    expect(field(sheet(), 'Name').value).toBe('Sled push');
    expect(own.add).not.toHaveBeenCalled();
  });

  it('lists none of one’s own, and offers none, while Training is closed', async () => {
    const { host } = await render({
      own: ON,
      search: () => of({ isAllowed: false, accessReason: 'Expired', total: 0, items: [] }),
    });

    expect(host.querySelector('[data-own-list], [data-own-offer]')).toBeNull();
    expect(Array.from(host.querySelectorAll('.note p')).map(textOf)).toEqual([
      'No exercise can be added now.',
      'Training is closed for now. Check back soon.',
    ]);
  });

  describe('"Manage your exercises" at the limit (the trainee fix plan’s CX21b3)', () => {
    const SEVEN = [
      keptOwnExercise('Couch stretch', { type: 'Mobility', version: 2 }),
      ...Array.from({ length: 5 }, (_, index) => keptOwnExercise(`Drill ${index + 1}`)),
      keptOwnExercise('Sled push', { type: 'Conditioning', version: 3 }),
    ];
    const AT_LIMIT = () => of(ownExercisesList(SEVEN));
    const manageSheet = () =>
      dialogs().find((dialog) => textOf(dialog.querySelector('h2')) === 'Your exercises') ?? null;

    async function openManage(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
      const host = fixture.nativeElement as HTMLElement;
      const manage = query<HTMLButtonElement>(host, '[data-manage-own]');
      manage.focus();
      manage.click();
      await settle(fixture);
      return manageSheet()!;
    }

    it('opens "Your exercises" dark over the picker; a removal there frees a place, and "Add your own exercise" comes back with the name searched for', async () => {
      const { fixture, host, own } = await render({
        own: AT_LIMIT,
        search: NOTHING_MATCHES,
        routines: () =>
          of(
            routinesView([
              routineView({
                exercises: [
                  routineExerciseView({
                    exerciseId: 'own-sled-push',
                    exerciseName: 'Sled push',
                  }),
                ],
              }),
            ]),
          ),
      });
      fill(host, 'Search exercises', 'Zercher squat');
      await settle(fixture);

      const opened = await openManage(fixture);

      expect(opened.closest('.tb-modal-pane')?.getAttribute('data-mode')).toBe('dark');
      expect(textOf(query(opened, '[data-own-used]'))).toBe('7 of 7 used');
      query<HTMLButtonElement>(opened, 'button[aria-label="Remove Sled push"]').click();
      await settle(fixture);
      expect(
        Array.from(query(opened, '[data-own-question]').querySelectorAll('p')).map(textOf),
      ).toEqual([
        'Workouts you did with it stay in your history.',
        'Routines that have it start without it.',
      ]);
      query<HTMLButtonElement>(opened, '[data-own-remove-confirm]').click();
      await settle(fixture);

      expect(own.remove).toHaveBeenCalledExactlyOnceWith('own-sled-push', 3);
      expect(textOf(query(opened, '[data-own-used]'))).toBe('6 of 7 used');
      // The picker follows at once, under the sheet: the limit gives way to the offer.
      expect(host.querySelector('[data-own-limit], [data-manage-own]')).toBeNull();
      expect(textOf(query(host, '[data-own-offer]'))).toBe('Can’t find it? Add your own exercise');
      // The sheet said it; the picker says nothing more.
      expect(textOf(query(host, 'p.tb-visually-hidden[role="status"]'))).toBe('');

      press(opened, 'Done');
      await settle(fixture);

      expect(manageSheet()).toBeNull();
      expect(document.activeElement).toBe(button(host, 'Add your own exercise'));
      const adding = await openSheet(fixture);
      expect(field(adding, 'Name').value).toBe('Zercher squat');
      expect(textOf(query(adding, '[data-own-used]'))).toBe('6 of 7 used');
    });

    it('drops one removed from “Your exercises” in the picker, so it cannot be added again', async () => {
      const { fixture, host } = await render({ own: AT_LIMIT });
      expect(host.querySelector('[data-own-exercise="own-couch-stretch"]')).not.toBeNull();
      const opened = await openManage(fixture);

      query<HTMLButtonElement>(opened, 'button[aria-label="Remove Couch stretch"]').click();
      await settle(fixture);
      query<HTMLButtonElement>(opened, '[data-own-remove-confirm]').click();
      await settle(fixture);

      expect(host.querySelector('[data-own-exercise="own-couch-stretch"]')).toBeNull();
      expect(
        listed(host)
          .slice(0, 6)
          .map(([name]) => name),
      ).toEqual(['Drill 1', 'Drill 2', 'Drill 3', 'Drill 4', 'Drill 5', 'Sled push']);
    });

    it('gives focus back to “Manage your exercises” when nothing was removed', async () => {
      const { fixture, host, own } = await render({ own: AT_LIMIT });
      const opened = await openManage(fixture);

      press(opened, 'Done');
      await settle(fixture);

      expect(manageSheet()).toBeNull();
      expect(own.remove).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(query(host, '[data-manage-own]'));
    });

    it('reads the list again when a removal is refused as changed elsewhere, and shows what comes back', async () => {
      let reads = 0;
      const { fixture, own } = await render({
        own: () =>
          of(
            ++reads === 1
              ? ownExercisesList(SEVEN)
              : ownExercisesList(
                  SEVEN.map((item) =>
                    item.exerciseId === 'own-sled-push' ? { ...item, version: 4 } : item,
                  ),
                ),
          ),
        removeOwn: (id, version) =>
          version === 3
            ? throwError(
                () =>
                  new HttpErrorResponse({ status: 409, error: { code: 'concurrency_conflict' } }),
              )
            : of(undefined),
      });
      const opened = await openManage(fixture);

      query<HTMLButtonElement>(opened, 'button[aria-label="Remove Sled push"]').click();
      await settle(fixture);
      query<HTMLButtonElement>(opened, '[data-own-remove-confirm]').click();
      await settle(fixture);

      expect(textOf(query(opened, '[data-own-row="own-sled-push"] [data-own-problem]'))).toBe(
        'This exercise changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(own.list).toHaveBeenCalledTimes(2);

      // Trying again sends the version read again, and works.
      query<HTMLButtonElement>(opened, 'button[aria-label="Remove Sled push"]').click();
      await settle(fixture);
      query<HTMLButtonElement>(opened, '[data-own-remove-confirm]').click();
      await settle(fixture);
      expect(own.remove).toHaveBeenLastCalledWith('own-sled-push', 4);
      expect(textOf(query(opened, '[data-own-used]'))).toBe('6 of 7 used');
    });
  });
});
