import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Motion } from '../core/motion/motion';
import { WeekBarMemory, type WeekBarDrawing } from './week-bar-memory';

/** A weekday as the API names it. */
export type Weekday =
  'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

/** The seven weekdays, Monday first (ISO 1 to 7). */
export const WEEKDAYS: readonly Weekday[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** The seven days of a week that starts on `first`, in order; Monday first when it is not a weekday. */
export function weekDays(first: string | null | undefined): Weekday[] {
  const start = Math.max(0, WEEKDAYS.indexOf(first as Weekday));
  return Array.from({ length: 7 }, (_, index) => WEEKDAYS[(start + index) % 7]);
}

/** The weekday of a house day (`YYYY-MM-DD`), read at UTC noon, so no device's clock or zone moves it. */
export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
}

/** One planned session of the week on Today's bar (the trainee fix plan's CX14b, CX14a's pairs): a pair of plates. */
export interface WeekBarPair {
  /** A, B… by its place in the week. */
  readonly letter: string;
  /** Its house day this week: the day it was done, else the day placed; null when done in an earlier week. */
  readonly day: string | null;
  readonly done: boolean;
  /** It stands on that day because the trainee moved it there. */
  readonly moved: boolean;
}

/**
 * The week a trainee of TB Gym's own space stands in, as Today's bar draws it (CX14a's `standing`): TB Gym's starter, a
 * program, or their own logging against their days a week. Nothing in it counts a miss (R11).
 */
export interface WeekBarStanding {
  readonly kind: 'starter' | 'program' | 'logger';
  /** The sessions planned, or a logger's days a week; null for a logger with none. */
  readonly target: number | null;
  /** The sessions done, or a logger's days with a finished workout. */
  readonly done: number;
  /** The house day the week's target was reached; null until it is. */
  readonly doneOn: string | null;
  readonly paused: boolean;
  readonly programName: string | null;
  readonly week: number | null;
  readonly weeks: number | null;
  readonly pairs: readonly WeekBarPair[];
}

/** Sample day of 2024-01-01's week, Monday, at UTC noon: a fixed date to read a weekday's name from. */
function sample(day: Weekday): Date {
  return new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day), 12));
}

/** The most plates a sleeve holds: one a session, seven sessions at most in a week. */
const MOST_PLATES = 7;

/** The drawing's numbers, in its viewBox (480 × 48), grown from `/train`'s bare bar (CX06a). */
const PLATE = { width: 8, pitch: 11, top: 2, height: 44, inner: 88 } as const;

/** Each collar's x, open and shut against the plates (4 units nearer the sleeve's first plate). */
const COLLAR = {
  leftOpen: 92.5,
  leftShut: 88.5,
  rightOpen: 374.5,
  rightShut: 378.5,
  slide: 4,
} as const;

/** The bar's moves' switch (`tb-motion-off = CX14`) and their timings (CX14b item 7). */
const MOVES = 'CX14';
const MOVE_MS = 320;
/** `--tb-ease`, where the page's style cannot be read. */
const EASE_FALLBACK = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** A small overshoot for the collars' slide. */
const COLLAR_EASE = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

/** How a pair is drawn on Today's bar: planned, placed today, or done. Null is the first run's planned pair. */
type PlateState = 'planned' | 'today' | 'done' | null;

interface Plate {
  readonly index: number;
  readonly left: number;
  readonly right: number;
  readonly state: PlateState;
  readonly moved: boolean;
}

interface DayCell {
  readonly day: Weekday;
  /** The day's first letter in the reader's language ("T" for Thursday in English). */
  readonly letter: string;
  /** The day's whole name, which a pickable letter is named by. */
  readonly name: string;
  readonly chosen: boolean;
  /** Today, underlined on Today's bar. */
  readonly today: boolean;
  /** The session's letter (A, B…) on a day that has one. */
  readonly session: string | null;
}

/** The one line under Today's bar, by what the week is. */
interface BarLine {
  readonly kind: 'week' | 'last' | 'paused' | 'target' | 'logged';
  readonly week: number;
  readonly weeks: number;
  readonly program: string;
  readonly done: number;
  readonly planned: number;
  readonly left: number;
}

/**
 * The week's barbell (the trainee fix plan's CX13b; the coachless plan's 3.3, checked with TB Gym's coach): a
 * bar drawn by the rule that a plate means one session and nothing else. Each planned session is a pair of
 * outlined plates, one on each sleeve; the days are chalk letters along the shaft, a chosen day's letter
 * circled and a session's letter chalked under its day; the collars stay open.
 *
 * On Today (CX14b) it draws a trainee's week from its `standing`: today's letter underlined, each pair planned
 * (outlined in the control line), placed today (outlined in the accent ink) or done (filled), a logger's done days
 * then the rest of their days a week, the collars shut against the plates from the day the week was done, and one
 * line under it ending in whatever the page projects (Today's week options). A paused week, or nothing planned, is
 * the bare bar. A screen reader hears the line, then each day and its session.
 *
 * The drawing is decoration (`aria-hidden`), scaled by its viewBox. The letters are text, so they follow the
 * reader's text size: as buttons named by the day with `aria-pressed` when the bar is pickable (one tab stop,
 * the arrows move between them, Space picks), in a row that wraps at 200% text. On the first run a new pair pops
 * in (`Motion.pop`); on Today, drawn again in the same app load, a pair turned done fills and the collars of a week
 * turned done slide shut (`tb-motion-off = CX14`), simply there with reduced motion. Nothing here reads `window` or
 * `dataset` but those moves, so a build-time render draws it.
 */
@Component({
  selector: 'app-week-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      class="drawing"
      viewBox="0 0 480 48"
      aria-hidden="true"
      focusable="false"
      [attr.data-collars]="shut() ? 'shut' : 'open'"
    >
      <rect class="sleeve" x="6" y="17" width="84" height="14" rx="2" />
      <rect class="sleeve" x="390" y="17" width="84" height="14" rx="2" />
      <rect class="shaft" x="108" y="21" width="264" height="6" rx="1" />
      @for (plate of plates(); track plate.index) {
        <rect
          class="plate"
          [class.plate--planned]="plate.state === 'planned'"
          [class.plate--today]="plate.state === 'today'"
          [class.plate--done]="plate.state === 'done'"
          [attr.data-plate]="plate.index"
          [attr.data-state]="plate.state"
          [attr.data-moved]="plate.moved ? '' : null"
          [attr.x]="plate.left"
          [attr.y]="top"
          [attr.width]="width"
          [attr.height]="height"
          rx="2"
        />
        <rect
          class="plate"
          [class.plate--planned]="plate.state === 'planned'"
          [class.plate--today]="plate.state === 'today'"
          [class.plate--done]="plate.state === 'done'"
          [attr.data-plate]="plate.index"
          [attr.data-state]="plate.state"
          [attr.data-moved]="plate.moved ? '' : null"
          [attr.x]="plate.right"
          [attr.y]="top"
          [attr.width]="width"
          [attr.height]="height"
          rx="2"
        />
      }
      <!-- Open collars are drawn, not filled; shut, they stand against the plates, filled. -->
      <rect
        class="collar"
        [class.collar--shut]="shut()"
        data-side="left"
        [attr.x]="shut() ? collar.leftShut : collar.leftOpen"
        y="9.5"
        width="13"
        height="29"
        rx="3"
      />
      <rect
        class="collar"
        [class.collar--shut]="shut()"
        data-side="right"
        [attr.x]="shut() ? collar.rightShut : collar.rightOpen"
        y="9.5"
        width="13"
        height="29"
        rx="3"
      />
    </svg>
    @if (pickable()) {
      <div class="days" role="toolbar" [attr.aria-label]="label()">
        @for (cell of cells(); track cell.day; let index = $index) {
          <div class="day">
            <button
              type="button"
              class="letter"
              [class.chosen]="cell.chosen"
              [class.today]="cell.today"
              [attr.aria-pressed]="cell.chosen"
              [attr.aria-label]="cell.name"
              [attr.data-day]="cell.day"
              [tabIndex]="index === stop() ? 0 : -1"
              (click)="pick(cell.day, index)"
              (keydown)="move($event)"
              (focus)="stop.set(index)"
            >
              <span aria-hidden="true">{{ cell.letter }}</span>
            </button>
            <span class="session" aria-hidden="true">{{ cell.session }}</span>
          </div>
        }
      </div>
    } @else {
      <div class="days" aria-hidden="true">
        @for (cell of cells(); track cell.day) {
          <div class="day">
            <span
              class="letter"
              [class.chosen]="cell.chosen"
              [class.today]="cell.today"
              [attr.data-day]="cell.day"
            >
              {{ cell.letter }}
            </span>
            <span class="session">{{ cell.session }}</span>
          </div>
        }
      </div>
    }
    @if (line(); as said) {
      <!-- Today's one line (CX14b): heard first, then the days; the page's own controls end it. -->
      <div class="foot">
        <p class="line" data-week-line>
          @switch (said.kind) {
            @case ('week') {
              <ng-container i18n
                >Week {{ said.week }} of <bdi dir="auto">{{ said.program }}</bdi> ·
                {{ said.done }} of {{ said.planned }} done</ng-container
              >
            }
            @case ('last') {
              <ng-container i18n
                >Week {{ said.week }} of {{ said.weeks }} ·
                {said.left, plural,
                  =1 {1 session to go}
                  other {{{ said.left }} sessions to go}
                }</ng-container
              >
            }
            @case ('paused') {
              <ng-container i18n
                >Week {{ said.week }} of <bdi dir="auto">{{ said.program }}</bdi> · paused this
                week</ng-container
              >
            }
            @case ('target') {
              <ng-container i18n>{{ said.done }} of {{ said.planned }} this week</ng-container>
            }
            @case ('logged') {
              <ng-container i18n>{said.done, plural,
                =0 {Nothing logged this week yet}
                =1 {1 workout this week}
                other {{{ said.done }} workouts this week}
              }</ng-container>
            }
          }
        </p>
        <ul class="tb-visually-hidden" data-week-days>
          @for (spoken of spokenDays(); track $index) {
            <li>{{ spoken }}</li>
          }
        </ul>
        <ng-content />
      </div>
    }
  `,
  styleUrl: './week-bar.scss',
})
export class WeekBar {
  private readonly locale = inject(LOCALE_ID);
  private readonly motion = inject(Motion);
  private readonly memory = inject(WeekBarMemory);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The seven days in the house's week order (`weekDays(weekStartsOn)`). */
  readonly days = input<readonly Weekday[]>(WEEKDAYS);
  /** The days chosen; a pickable bar writes them back in the week's order. */
  readonly chosen = model<readonly Weekday[]>([]);
  /** The session's letter (A, B…) of each day that has one. */
  readonly sessions = input<Partial<Record<Weekday, string>>>({});
  /** The planned sessions: a pair of plates each, at most seven. */
  readonly planned = input(0);
  /** Whether the letters are buttons that pick days. */
  readonly pickable = input(false);
  /** The pickable row's name for a screen reader. */
  readonly label = input($localize`Days`);
  /** Today's bar (CX14b): the trainee's week, which then draws the plates, the letters and the line in place of the rest. */
  readonly standing = input<WeekBarStanding | null>(null);
  /** The house's today (`YYYY-MM-DD`), underlined, and a pair placed on it drawn as today's. */
  readonly today = input<string | null>(null);
  /** The workouts finished on each day of the week, which a logger's days are said by. */
  readonly trained = input<Partial<Record<Weekday, number>>>({});
  /**
   * Where the bar's moves remember what it drew (space, session and the house's date); null draws it still. Today's
   * bar only.
   */
  readonly memoryKey = input<string | null>(null);
  /** The page holds the bar out of sight while its parts arrive: its moves wait until it is shown. */
  readonly held = input(false);
  /** The bar has been drawn once, so the page around it can draw together with it. */
  readonly drawn = output<void>();

  protected readonly top = PLATE.top;
  protected readonly width = PLATE.width;
  protected readonly height = PLATE.height;
  protected readonly collar = COLLAR;
  /** The letter the row's one tab stop is on. */
  protected readonly stop = signal(0);

  /** Each pair's look, from the shoulders outward. */
  private readonly looks = computed<{ state: PlateState; moved: boolean }[]>(() => {
    const standing = this.standing();
    if (standing === null) {
      const count = Math.min(MOST_PLATES, Math.max(0, Math.trunc(this.planned())));
      return Array.from({ length: count }, () => ({ state: null, moved: false }));
    }
    if (standing.paused) return [];
    if (standing.kind === 'logger') {
      // Their done days filled, then the rest of their days a week outlined; with no target, the done ones alone.
      const total =
        standing.target === null ? standing.done : Math.max(standing.done, standing.target);
      return Array.from({ length: Math.min(MOST_PLATES, total) }, (_, index) => ({
        state: index < standing.done ? 'done' : 'planned',
        moved: false,
      }));
    }
    const today = this.today();
    return standing.pairs.slice(0, MOST_PLATES).map((pair) => ({
      state: pair.done ? 'done' : pair.day !== null && pair.day === today ? 'today' : 'planned',
      moved: pair.moved,
    }));
  });

  protected readonly plates = computed<Plate[]>(() =>
    this.looks().map((look, index) => {
      // From the collar outwards: the first session's plates sit nearest the shaft.
      const left = PLATE.inner - PLATE.width - index * PLATE.pitch;
      return { index, left, right: 480 - left - PLATE.width, ...look };
    }),
  );

  /** The collars stand shut from the day the week was done to its end; open in a paused week. */
  protected readonly shut = computed(() => {
    const standing = this.standing();
    return standing !== null && !standing.paused && standing.doneOn !== null;
  });

  /** Each day's session letters: the first run's, or on Today the pairs' after moves. */
  private readonly lettersByDay = computed<Partial<Record<Weekday, string>>>(() => {
    const standing = this.standing();
    if (standing === null) return this.sessions();
    const letters: Partial<Record<Weekday, string>> = {};
    for (const pair of standing.pairs) {
      if (pair.day === null) continue;
      const day = weekdayOf(pair.day);
      letters[day] = letters[day] ? `${letters[day]} ${pair.letter}` : pair.letter;
    }
    return letters;
  });

  protected readonly cells = computed<DayCell[]>(() => {
    const letter = new Intl.DateTimeFormat(this.locale, { weekday: 'narrow', timeZone: 'UTC' });
    const name = new Intl.DateTimeFormat(this.locale, { weekday: 'long', timeZone: 'UTC' });
    const chosen = new Set(this.chosen());
    const sessions = this.lettersByDay();
    const today = this.today();
    const todayDay = today === null ? null : weekdayOf(today);
    return this.days().map((day) => ({
      day,
      letter: letter.format(sample(day)),
      name: name.format(sample(day)),
      chosen: chosen.has(day),
      today: day === todayDay,
      session: sessions[day] ?? null,
    }));
  });

  /** The line under Today's bar (CX14b item 3); null on the first run's. */
  protected readonly line = computed<BarLine | null>(() => {
    const standing = this.standing();
    if (standing === null) return null;
    const base = {
      week: standing.week ?? 0,
      weeks: standing.weeks ?? 0,
      program: standing.programName ?? '',
      done: standing.done,
      planned: standing.target ?? 0,
      left: Math.max(0, (standing.target ?? 0) - standing.done),
    };
    if (standing.kind === 'logger') {
      if (standing.target !== null) return { ...base, kind: 'target' };
      // Their workouts, never fewer than the days they trained on.
      const workouts = Object.values(this.trained()).reduce((sum, count) => sum + (count ?? 0), 0);
      return { ...base, kind: 'logged', done: Math.max(workouts, standing.done) };
    }
    if (standing.paused) return { ...base, kind: 'paused' };
    const lastWeek =
      standing.kind === 'starter' && standing.week !== null && standing.week === standing.weeks;
    return { ...base, kind: lastWeek && base.left > 0 ? 'last' : 'week' };
  });

  /** The days as a screen reader hears them under the line: each with its session, or a logger's workouts. */
  protected readonly spokenDays = computed<string[]>(() => {
    const standing = this.standing();
    if (standing === null) return [];
    const cells = this.cells();
    if (standing.kind === 'logger') {
      const trained = this.trained();
      return cells.map((cell) => {
        const count = trained[cell.day] ?? 0;
        if (count === 0)
          return $localize`:A day of the week, nothing done:${cell.name}:day:: no workout`;
        return count === 1
          ? $localize`:A day of the week, one workout done:${cell.name}:day:: 1 workout done`
          : $localize`:A day of the week, workouts done:${cell.name}:day:: ${count}:count: workouts done`;
      });
    }
    const byDay = new Map<Weekday, WeekBarPair[]>();
    for (const pair of standing.pairs) {
      if (pair.day === null) continue;
      const day = weekdayOf(pair.day);
      byDay.set(day, [...(byDay.get(day) ?? []), pair]);
    }
    return cells.map((cell) => {
      const pairs = byDay.get(cell.day) ?? [];
      if (pairs.length === 0)
        return $localize`:A day of the week with no session:${cell.name}:day:: no session`;
      const sessions = pairs
        .map((pair) =>
          pair.done
            ? $localize`:A session of the week, done:Day ${pair.letter}:letter:, done`
            : $localize`:A session of the week, still to do:Day ${pair.letter}:letter:, planned`,
        )
        .join('; ');
      return $localize`:A day of the week and its sessions:${cell.name}:day:: ${sessions}:sessions:`;
    });
  });

  constructor() {
    // On the first run, a pair that arrives after the first drawing pops in; the first drawing is simply there.
    let drawn: number | null = null;
    effect(() => {
      const count = this.plates().length;
      const before = drawn;
      drawn = count;
      if (this.standing() !== null || before === null || count <= before) return;
      untracked(() =>
        afterNextRender(
          () => {
            const plates = this.host.nativeElement.querySelectorAll<SVGRectElement>('.plate');
            plates.forEach((plate) => {
              if (Number(plate.getAttribute('data-plate')) >= before) this.motion.pop(plate);
            });
          },
          { injector: this.injector },
        ),
      );
    });
    // On Today, drawn again in the same app load: a pair turned done fills, and a week turned done shuts its collars.
    effect(() => {
      const key = this.memoryKey();
      if (key === null || this.held() || this.standing() === null) return;
      const now: WeekBarDrawing = {
        done: this.looks().map((look) => look.state === 'done'),
        shut: this.shut(),
      };
      const before = untracked(() => this.memory.swap(key, now));
      if (before === undefined) return;
      const filled = now.done.flatMap((done, index) =>
        done && !before.done[index] ? [index] : [],
      );
      const closed = now.shut && !before.shut;
      if (filled.length === 0 && !closed) return;
      untracked(() =>
        afterNextRender(() => this.playMoves(filled, closed), { injector: this.injector }),
      );
    });
    afterNextRender(() => this.drawn.emit());
  }

  /** The fills (320 ms on `--tb-ease`), then the collars sliding shut with a small overshoot (320 ms). */
  private playMoves(filled: readonly number[], closed: boolean): void {
    if (!this.motion.allowed(MOVES)) return;
    const host = this.host.nativeElement;
    const view = host.ownerDocument.defaultView;
    const ease = view?.getComputedStyle(host).getPropertyValue('--tb-ease').trim() || EASE_FALLBACK;
    host.querySelectorAll<SVGRectElement>('.plate').forEach((plate) => {
      if (!filled.includes(Number(plate.getAttribute('data-plate')))) return;
      plate.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: MOVE_MS, easing: ease });
    });
    if (!closed) return;
    host.querySelectorAll<SVGRectElement>('.collar').forEach((collar) => {
      const from = collar.getAttribute('data-side') === 'left' ? COLLAR.slide : -COLLAR.slide;
      collar.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        delay: filled.length > 0 ? MOVE_MS : 0,
        easing: COLLAR_EASE,
        fill: 'backwards',
      });
    });
  }

  protected pick(day: Weekday, index: number): void {
    this.stop.set(index);
    const chosen = new Set(this.chosen());
    if (chosen.has(day)) chosen.delete(day);
    else chosen.add(day);
    this.chosen.set(this.days().filter((each) => chosen.has(each)));
  }

  /** The arrows move the one tab stop along the row (mirrored right to left); Home and End go to its ends. */
  protected move(event: KeyboardEvent): void {
    const last = this.days().length - 1;
    const rtl = this.rightToLeft();
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = this.stop() + (rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        next = this.stop() + (rtl ? 1 : -1);
        break;
      case 'ArrowDown':
        next = this.stop() + 1;
        break;
      case 'ArrowUp':
        next = this.stop() - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.stop.set(Math.min(last, Math.max(0, next)));
    const letters = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button.letter');
    letters[this.stop()]?.focus();
  }

  private rightToLeft(): boolean {
    const element = this.host.nativeElement;
    const direction = element.closest('[dir]')?.getAttribute('dir') ?? element.ownerDocument.dir;
    return direction === 'rtl';
  }
}
