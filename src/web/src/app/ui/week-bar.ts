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
  signal,
  untracked,
} from '@angular/core';
import { Motion } from '../core/motion/motion';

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

/** A day of 2024-01-01's week, Monday, at UTC noon: a fixed date to read a weekday's name from. */
function sample(day: Weekday): Date {
  return new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day), 12));
}

/** The most plates a sleeve holds: one a session, seven sessions at most in a week. */
const MOST_PLATES = 7;

/** The drawing's numbers, in its viewBox (480 × 48), grown from `/train`'s bare bar (CX06a). */
const PLATE = { width: 8, pitch: 11, top: 2, height: 44, inner: 88 } as const;

interface Plate {
  readonly index: number;
  readonly left: number;
  readonly right: number;
}

interface DayCell {
  readonly day: Weekday;
  /** The day's first letter in the reader's language ("T" for Thursday in English). */
  readonly letter: string;
  /** The day's whole name, which a pickable letter is named by. */
  readonly name: string;
  readonly chosen: boolean;
  /** The session's letter (A, B…) on a day that has one. */
  readonly session: string | null;
}

/**
 * The week's barbell (the trainee fix plan's CX13b; the coachless plan's 3.3, checked with TB Gym's coach): a
 * bar drawn by the rule that a plate means one session and nothing else. Each planned session is a pair of
 * outlined plates, one on each sleeve; the days are chalk letters along the shaft, a chosen day's letter
 * circled and a session's letter chalked under its day; the collars stay open.
 *
 * The drawing is decoration (`aria-hidden`), scaled by its viewBox. The letters are text, so they follow the
 * reader's text size: as buttons named by the day with `aria-pressed` when the bar is pickable (one tab stop,
 * the arrows move between them, Space picks), in a row that wraps at 200% text. A new pair pops in
 * (`Motion.pop`), simply there with reduced motion. Nothing here reads `window` or `dataset`, so a build-time
 * render draws it. CX14b extends it in place (today's underline, done and moved pairs, the collars shut).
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
      data-collars="open"
    >
      <rect class="sleeve" x="6" y="17" width="84" height="14" rx="2" />
      <rect class="sleeve" x="390" y="17" width="84" height="14" rx="2" />
      <rect class="shaft" x="108" y="21" width="264" height="6" rx="1" />
      @for (plate of plates(); track plate.index) {
        <rect
          class="plate"
          [attr.data-plate]="plate.index"
          [attr.x]="plate.left"
          [attr.y]="top"
          [attr.width]="width"
          [attr.height]="height"
          rx="2"
        />
        <rect
          class="plate"
          [attr.data-plate]="plate.index"
          [attr.x]="plate.right"
          [attr.y]="top"
          [attr.width]="width"
          [attr.height]="height"
          rx="2"
        />
      }
      <!-- Open collars: drawn, not filled. -->
      <rect class="collar" x="92.5" y="9.5" width="13" height="29" rx="3" />
      <rect class="collar" x="374.5" y="9.5" width="13" height="29" rx="3" />
    </svg>
    @if (pickable()) {
      <div class="days" role="toolbar" [attr.aria-label]="label()">
        @for (cell of cells(); track cell.day; let index = $index) {
          <div class="day">
            <button
              type="button"
              class="letter"
              [class.chosen]="cell.chosen"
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
            <span class="letter" [class.chosen]="cell.chosen" [attr.data-day]="cell.day">
              {{ cell.letter }}
            </span>
            <span class="session">{{ cell.session }}</span>
          </div>
        }
      </div>
    }
  `,
  styles: `
    // The letters' gap and size are shares of their row, each a hair short of it, so seven always fit on
    // one line where they can, sub-pixels and all.
    :host {
      --week-bar-gap: clamp(0px, calc((100% - 7 * 2.5rem) / 6 - 0.25px), 0.375rem);
      color: var(--tb-ink);
      display: block;
    }

    .drawing {
      block-size: auto;
      display: block;
      inline-size: 100%;
      max-block-size: 7.5rem;
    }

    .shaft {
      fill: var(--tb-ink);
    }

    .sleeve {
      fill: var(--tb-muted);
    }

    .collar {
      fill: none;
      stroke: var(--tb-ink);
      stroke-width: 3;
    }

    // A planned session: an outlined plate on the bar's own ground, so the sleeve passes behind it.
    .plate {
      fill: var(--week-bar-ground, var(--tb-bg));
      stroke: var(--tb-accent-ink);
      stroke-width: 2;
      transform-box: fill-box;
      transform-origin: center;
    }

    // Along the shaft (56% of the bar) where seven letters fit, as wide as seven need otherwise, and the
    // whole width once they cannot fit on one line (200% text), where the row wraps.
    .days {
      column-gap: var(--week-bar-gap);
      display: flex;
      flex-wrap: wrap;
      inline-size: clamp(min(100%, 21.5rem), 56%, 100%);
      justify-content: center;
      margin-block-start: 0.25rem;
      margin-inline: auto;
      row-gap: 0.25rem;
    }

    .day {
      align-items: center;
      display: flex;
      flex: none;
      flex-direction: column;
      inline-size: clamp(2.5rem, calc((100% - 6 * var(--week-bar-gap)) / 7 - 0.2px), 2.75rem);
    }

    .letter {
      align-items: center;
      background: none;
      block-size: 2.75rem;
      border: 0;
      border-radius: 50%;
      color: var(--tb-muted);
      display: flex;
      font: inherit;
      font-size: 0.9375rem;
      font-weight: 500;
      inline-size: 100%;
      justify-content: center;
      line-height: 1;
      margin: 0;
      padding: 0;
      position: relative;
    }

    // The chalk circle: drawn inside the letter's box, so the box keeps its size either way.
    .letter::before {
      block-size: 2.125rem;
      border: 2px solid transparent;
      border-radius: 50%;
      content: '';
      inline-size: 2.125rem;
      inset: 50% auto auto 50%;
      position: absolute;
      transform: translate(-50%, -50%);
    }

    .letter.chosen {
      color: var(--tb-ink);
      font-weight: 600;
    }

    .letter.chosen::before {
      border-color: var(--tb-ink);
    }

    button.letter {
      cursor: pointer;
      touch-action: manipulation;
    }

    button.letter:hover:not(.chosen)::before {
      border-color: var(--tb-line-strong);
    }

    button.letter:focus-visible {
      outline: var(--focus-ring-width) solid var(--tb-focus);
      outline-offset: calc(-1 * var(--focus-ring-width));
    }

    .session {
      block-size: 1.25rem;
      color: var(--tb-muted);
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.25rem;
    }

    @media (forced-colors: active) {
      .shaft,
      .sleeve {
        fill: CanvasText;
      }

      .collar,
      .plate {
        stroke: CanvasText;
      }

      .plate {
        fill: Canvas;
      }

      .letter.chosen::before {
        border-color: CanvasText;
      }

      button.letter.chosen::before {
        border-color: ButtonText;
      }
    }
  `,
})
export class WeekBar {
  private readonly locale = inject(LOCALE_ID);
  private readonly motion = inject(Motion);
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

  protected readonly top = PLATE.top;
  protected readonly width = PLATE.width;
  protected readonly height = PLATE.height;
  /** The letter the row's one tab stop is on. */
  protected readonly stop = signal(0);

  protected readonly plates = computed<Plate[]>(() => {
    const count = Math.min(MOST_PLATES, Math.max(0, Math.trunc(this.planned())));
    return Array.from({ length: count }, (_, index) => {
      // From the collar outwards: the first session's plates sit nearest the shaft.
      const left = PLATE.inner - PLATE.width - index * PLATE.pitch;
      return { index, left, right: 480 - left - PLATE.width };
    });
  });

  protected readonly cells = computed<DayCell[]>(() => {
    const letter = new Intl.DateTimeFormat(this.locale, { weekday: 'narrow', timeZone: 'UTC' });
    const name = new Intl.DateTimeFormat(this.locale, { weekday: 'long', timeZone: 'UTC' });
    const chosen = new Set(this.chosen());
    const sessions = this.sessions();
    return this.days().map((day) => ({
      day,
      letter: letter.format(sample(day)),
      name: name.format(sample(day)),
      chosen: chosen.has(day),
      session: sessions[day] ?? null,
    }));
  });

  constructor() {
    // A pair that arrives after the first drawing pops in; the first drawing is simply there.
    let drawn: number | null = null;
    effect(() => {
      const count = this.plates().length;
      const before = drawn;
      drawn = count;
      if (before === null || count <= before) return;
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
