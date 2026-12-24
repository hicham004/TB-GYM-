import {
  CDK_DRAG_CONFIG,
  type CdkDrag,
  type CdkDragStart,
  type DragDropConfig,
} from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import {
  booleanAttribute,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injectable,
  input,
  output,
  type Provider,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { Motion } from '../core/motion/motion';

/** Something let go over a place that takes it. `index` counts the place's rows without the item itself. */
export interface Landing<Item, Target> {
  readonly item: Item;
  readonly target: Target;
  readonly index: number;
}

/** What the board needs of the grid, its types left to the directive that knows them. */
interface Grid {
  readonly element: HTMLElement;
  takes(item: unknown, target: unknown): boolean;
  land(landing: Landing<unknown, unknown>): void;
}

/** Where letting go would put it: an `index` of null is where it already stands. */
interface Spot {
  readonly place: DropPlace;
  readonly index: number | null;
  /** The line's distance from the top of the place; null where the place is taken as a whole. */
  readonly line: number | null;
}

interface Chip {
  readonly element: HTMLElement;
  readonly width: number;
  readonly height: number;
}

type Edge = 'up' | 'down' | 'left' | 'right';

/** One drag, from the moment the row leaves its list until it is home or in its new place. */
interface Carry {
  readonly drag: CdkDrag;
  readonly grid: Grid;
  readonly view: Window;
  /** Every place that takes it, outlined until it is let go. */
  readonly open: ReadonlySet<DropPlace>;
  readonly heard: Subscription;
  /** What follows the pointer, measured once: its words do not change on the way. */
  readonly chip: Chip | null;
  readonly touch: boolean;
  /** Where it was picked up, and where the pointer is now, in the window. */
  readonly from: { readonly x: number; readonly y: number };
  x: number;
  y: number;
  spot: Spot | null;
  landing: Landing<unknown, unknown> | null;
  calledOff: boolean;
  /** Out of the hand: the page is as it was, and only the chip may still be on its way home. */
  done: boolean;
  frame: number;
  /** When the last frame was drawn, and what is left over of a scroll by whole pixels. */
  at: number;
  restX: number;
  restY: number;
  /**
   * The edges that scroll, each with the seconds the pointer has been at it. One the drag began beside
   * is not in it until the pointer means it.
   */
  readonly held: Map<Edge, number>;
  /** What the bars that stay put cover of the window (the coach's bar, a phone's dock). */
  readonly cover: { readonly top: number; readonly bottom: number };
}

/** How near an edge the pointer scrolls: the page up and down, the grid sideways. */
const PAGE_ZONE = 96;
const GRID_ZONE = 64;
/** A pointer moved this far towards an edge means it, wherever it started. */
const MEANT = 24;
/** An edge comes up to speed over this many seconds, so a row let go beside one does not slip away. */
const RAMP = 0.4;
/** The space between two days or two cards belongs to the nearer one. */
const GAP = 12;
/** The chip stands this far from a mouse, and this far above a finger that would cover it. */
const BESIDE = 14;
const ABOVE_FINGER = 32;

/**
 * Dragging in the program builder, Edit weeks and the meal-plan builder (DR1 of
 * docs/BUILDERS-AND-EZ-PLAN-2026-12.md). The CDK picks a row up and carries it; the board decides where
 * it lands. The CDK's own sortable lists rebuild the page during the drag: rows of unequal height swap
 * back and forth under a still pointer, a row let go over nothing lands in the last list it crossed, and
 * only that list scrolls. So here nothing on the page moves until the row is let go. Every place that
 * takes it is outlined, the one under the pointer filled, and a line stands exactly where it would land;
 * let go anywhere else, or on Escape, it goes home and nothing changes.
 *
 * It draws by attributes (`data-drop`, `--drop-at`; builder-drag.scss) once a frame, with no change
 * detection, and works the place out again each frame, so a page scrolled under a still pointer is right
 * too. A page has one board (`provideDragBoard`), shared by its grid and the library beside it.
 */
@Injectable()
export class DragBoard {
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(Motion);
  private readonly places = new Map<Element, DropPlace>();
  private grid: Grid | null = null;
  private carry: Carry | null = null;

  useGrid(grid: Grid | null): void {
    this.grid = grid;
  }

  add(place: DropPlace): void {
    this.places.set(place.element, place);
  }

  remove(place: DropPlace): void {
    this.places.delete(place.element);
  }

  /** For `(cdkDragStarted)` on every row that can be dragged. */
  start({ source, event }: CdkDragStart): void {
    const view = this.document.defaultView;
    const grid = this.grid;
    // A second finger's row stays its own: one thing is carried at a time.
    if (!view || !grid || (this.carry && !this.carry.done)) return;
    const { x, y } = pointOf(event);
    const open = [...this.places.values()].filter(
      (place) => !place.closed() && grid.takes(source.data, place.target()),
    );
    const heard = new Subscription();
    const carry: Carry = {
      drag: source,
      grid,
      view,
      open: new Set(open),
      heard,
      chip: this.chip(),
      touch: event.type.startsWith('touch'),
      from: { x, y },
      x,
      y,
      spot: null,
      landing: null,
      calledOff: false,
      done: false,
      frame: 0,
      at: view.performance.now(),
      restX: 0,
      restY: 0,
      held: new Map(),
      cover: this.covered(grid, view),
    };
    this.carry = carry;
    for (const place of open) place.element.dataset['drop'] = 'open';
    this.document.documentElement.classList.add('tb-dragging');

    heard.add(
      source.moved.subscribe({
        next: (move) => this.moveTo(carry, move.event),
        // The row itself went, as a search answers or the page closes: nothing is left to land.
        complete: () => this.end(carry),
      }),
    );
    heard.add(source.released.subscribe((release) => this.letGo(carry, release.event)));
    heard.add(
      source.ended.subscribe(() => {
        this.end(carry);
        if (carry.landing) carry.grid.land(carry.landing);
      }),
    );
    // Ahead of the page's own Escape, which would also let a row chosen with + go.
    const onKey = (key: KeyboardEvent) => this.escaped(carry, key);
    view.addEventListener('keydown', onKey, true);
    heard.add(() => view.removeEventListener('keydown', onKey, true));

    this.draw(carry);
    this.nextFrame(carry);
  }

  private nextFrame(carry: Carry): void {
    carry.frame = carry.view.requestAnimationFrame((now) => {
      if (carry.done) return;
      // A long frame scrolls no further than a short one would have.
      const seconds = Math.min(Math.max(now - carry.at, 0), 50) / 1000;
      carry.at = now;
      this.scroll(carry, seconds);
      this.draw(carry);
      this.nextFrame(carry);
    });
  }

  /** The event's own place in the window: the CDK's is a frame behind while the page scrolls. */
  private moveTo(carry: Carry, event: MouseEvent | TouchEvent): void {
    const { x, y } = pointOf(event);
    carry.x = x;
    carry.y = y;
  }

  /** The mouse button or the finger is up. What lands is handed over once the CDK has put its page back. */
  private letGo(carry: Carry, event: MouseEvent | TouchEvent): void {
    if (event.type === 'touchcancel') carry.calledOff = true;
    if (!carry.calledOff) {
      this.moveTo(carry, event);
      const spot = this.spotAt(carry);
      if (spot && spot.index !== null) {
        carry.landing = {
          item: carry.drag.data,
          target: spot.place.target(),
          index: spot.index,
        };
      }
    }
    this.clear(carry);
    // Nothing landed: the chip goes back to where the row stands. The CDK moves it there and waits.
    if (!carry.landing && carry.chip && this.motion.allowed()) {
      carry.chip.element.classList.add('goes-home');
      carry.chip.element.style.translate = '0 0';
    }
  }

  /**
   * Escape calls the drag off. The CDK has no way to end one, so it is given the release it listens for,
   * with nothing to land.
   */
  private escaped(carry: Carry, key: KeyboardEvent): void {
    if (key.key !== 'Escape' || carry.calledOff) return;
    key.preventDefault();
    key.stopImmediatePropagation();
    carry.calledOff = true;
    this.document.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, clientX: carry.x, clientY: carry.y }),
    );
  }

  private end(carry: Carry): void {
    carry.heard.unsubscribe();
    this.clear(carry);
    if (this.carry === carry) this.carry = null;
  }

  /** The chip the CDK has just set on the page: the last one, as another may still be on its way home. */
  private chip(): Chip | null {
    const chips = this.document.querySelectorAll<HTMLElement>('app-drag-chip.cdk-drag-preview');
    const element = [...chips].at(-1);
    return element ? { element, width: element.offsetWidth, height: element.offsetHeight } : null;
  }

  /** Puts the page back as it was before the drag, once: another may have begun since. */
  private clear(carry: Carry): void {
    if (carry.done) return;
    carry.done = true;
    carry.view.cancelAnimationFrame(carry.frame);
    this.document.documentElement.classList.remove('tb-dragging');
    for (const { element } of carry.open) {
      delete element.dataset['drop'];
      element.style.removeProperty('--drop-at');
    }
  }

  // ---------- where it would land ----------

  private draw(carry: Carry): void {
    this.carryChip(carry);
    const before = carry.spot;
    const spot = carry.calledOff ? null : this.spotAt(carry);
    carry.spot = spot;
    if (before && before.place !== spot?.place) before.place.element.dataset['drop'] = 'open';
    if (!spot) return;
    const { element } = spot.place;
    const state = spot.line === null ? 'over' : 'line';
    if (element.dataset['drop'] !== state) element.dataset['drop'] = state;
    if (spot.line !== null && (before?.place !== spot.place || before.line !== spot.line)) {
      element.style.setProperty('--drop-at', `${spot.line}px`);
    }
  }

  private spotAt(carry: Carry): Spot | null {
    const place = this.placeAt(carry);
    if (!place) return null;
    const rows = place.rows() ? [...place.element.querySelectorAll<HTMLElement>(place.rows())] : [];
    if (rows.length === 0) return { place, index: 0, line: null };

    // A row is passed at its middle. The row in the air still stands in its own list, faded, and a gap
    // beside it is where it already is; so the rows next to it are passed as soon as the pointer is on
    // them, and letting go on the next one moves it past that one.
    const own = rows.indexOf(carry.drag.getPlaceholderElement());
    const boxes = rows.map((row) => row.getBoundingClientRect());
    const passedAt = ({ top, bottom }: DOMRect, at: number) =>
      own === -1 || Math.abs(at - own) !== 1 ? (top + bottom) / 2 : at > own ? top : bottom;
    const gap = place.last()
      ? rows.length
      : boxes.filter((box, at) => passedAt(box, at) < carry.y).length;
    if (own !== -1 && (gap === own || gap === own + 1)) return { place, index: null, line: null };

    const above = boxes[gap - 1]?.bottom ?? 0;
    const below = boxes[gap]?.top ?? 0;
    const middle = gap === 0 ? below - 3 : gap === rows.length ? above + 3 : (above + below) / 2;
    const top = place.element.getBoundingClientRect().top + place.element.clientTop;
    return {
      place,
      index: own !== -1 && gap > own ? gap - 1 : gap,
      line: Math.round(middle - top),
    };
  }

  /**
   * The place under the pointer: the nearest one around it that takes the row. A day that does not
   * itself, as one with workouts does not take an exercise, hands it to the nearest of its own that do.
   */
  private placeAt({ x, y, open, grid }: Carry): DropPlace | null {
    let element = this.document.elementFromPoint(x, y);
    for (; element; element = element.parentElement) {
      const place = this.places.get(element);
      if (place) {
        if (place.closed()) return null;
        if (open.has(place)) return place;
        const around = element;
        const own = [...open].filter((inner) => around.contains(inner.element));
        if (own.length > 0) return nearest(own, x, y, Number.POSITIVE_INFINITY);
      }
      if (element === grid.element) return nearest(open, x, y, GAP);
    }
    return null;
  }

  /** The chip beside the pointer, or above the finger, and always inside the window. */
  private carryChip({ chip, touch, x, y, view }: Carry): void {
    if (!chip) return;
    const { element, width, height } = chip;
    const { innerWidth, innerHeight } = view;
    let left = BESIDE;
    let top = BESIDE;
    if (touch) {
      left = Math.max(8 - x, Math.min(-width / 2, innerWidth - 8 - width - x));
      top = y - height - ABOVE_FINGER < 8 ? ABOVE_FINGER : -height - ABOVE_FINGER;
    } else {
      if (x + left + width > innerWidth - 8) left = -width - BESIDE;
      if (y + top + height > innerHeight - 8) top = -height - BESIDE;
    }
    element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    element.style.translate = `${left}px ${top}px`;
  }

  // ---------- scrolling at the edges ----------

  private scroll(carry: Carry, seconds: number): void {
    if (carry.calledOff) return;
    const { x, y, from, view, cover } = carry;
    const { element } = carry.grid;

    const pull = (edge: Edge, depth: number, towards: number, zone: number) =>
      this.pull(carry, edge, seconds, depth, towards, zone);
    const bottom = view.innerHeight - cover.bottom;
    const down =
      pull('down', y - bottom + PAGE_ZONE, y - from.y, PAGE_ZONE) -
      pull('up', cover.top + PAGE_ZONE - y, from.y - y, PAGE_ZONE);
    carry.restY += down * seconds;
    const stepY = Math.trunc(carry.restY);
    carry.restY -= stepY;
    if (stepY !== 0) view.scrollBy({ top: stepY, behavior: 'instant' });

    if (element.scrollWidth <= element.clientWidth) return;
    const box = element.getBoundingClientRect();
    // Past its edge the grid scrolls on over the bare page, but not from over the library beside it.
    const under = this.document.elementFromPoint(x, y);
    const elsewhere = !!under && !under.contains(element) && !element.contains(under);
    if (elsewhere && (x < box.left - GAP || x > box.right + GAP)) return;
    const right =
      pull('right', x - box.right + GRID_ZONE, x - from.x, GRID_ZONE) -
      pull('left', box.left + GRID_ZONE - x, from.x - x, GRID_ZONE);
    carry.restX += right * seconds;
    const stepX = Math.trunc(carry.restX);
    carry.restX -= stepX;
    if (stepX !== 0) element.scrollBy({ left: stepX, behavior: 'instant' });
  }

  /**
   * How fast an edge scrolls, in pixels a second: a crawl as the pointer enters its zone, about a
   * screen a second once it is held at the edge itself.
   */
  private pull(
    { held }: Carry,
    edge: Edge,
    seconds: number,
    depth: number,
    towards: number,
    zone: number,
  ): number {
    if (depth <= 0) {
      held.set(edge, 0);
      return 0;
    }
    if (!held.has(edge) && towards <= MEANT) return 0;
    const time = (held.get(edge) ?? 0) + seconds;
    held.set(edge, time);
    const share = Math.min(depth / zone, 1);
    return (60 + 1040 * share * share) * Math.min(time / RAMP, 1);
  }

  /**
   * What the bars that stay put cover of the grid, where nothing can be let go. A phone's dock floats a
   * little off the edge, so each edge is looked at in a few places.
   */
  private covered(grid: Grid, view: Window): Carry['cover'] {
    const { left, right } = grid.element.getBoundingClientRect();
    const x = (Math.max(left, 0) + Math.min(right, view.innerWidth)) / 2;
    const barAt = (y: number): DOMRect | null => {
      let element = this.document.elementFromPoint(x, y);
      for (; element; element = element.parentElement) {
        if (['fixed', 'sticky'].includes(view.getComputedStyle(element).position)) {
          const box = element.getBoundingClientRect();
          return box.height < view.innerHeight / 3 ? box : null;
        }
      }
      return null;
    };
    const { innerHeight: height } = view;
    const depths = [2, 20, 40];
    return {
      top: Math.max(...depths.map((depth) => barAt(depth)?.bottom ?? 0)),
      bottom: Math.max(...depths.map((depth) => height - (barAt(height - depth)?.top ?? height))),
    };
  }
}

function nearest(
  places: Iterable<DropPlace>,
  x: number,
  y: number,
  reach: number,
): DropPlace | null {
  let found: DropPlace | null = null;
  let least = reach;
  for (const place of places) {
    const box = place.element.getBoundingClientRect();
    if (box.width === 0) continue;
    const across = Math.max(box.left - x, 0, x - box.right);
    const along = Math.max(box.top - y, 0, y - box.bottom);
    const distance = Math.hypot(across, along);
    if (distance < least) {
      least = distance;
      found = place;
    }
  }
  return found;
}

function pointOf(event: MouseEvent | TouchEvent): { x: number; y: number } {
  const point = 'changedTouches' in event ? (event.touches[0] ?? event.changedTouches[0]) : event;
  return { x: point.clientX, y: point.clientY };
}

/**
 * One board for a page and the library beside it, and the CDK told to carry only: no sorting while a row
 * is in the air and no scrolling of its own.
 */
export function provideDragBoard(): Provider[] {
  const config: DragDropConfig = { sortingDisabled: true, listAutoScrollDisabled: true };
  return [DragBoard, { provide: CDK_DRAG_CONFIG, useValue: config }];
}

/** The grid the places stand in: it says what each place takes, hears what landed, and scrolls sideways. */
@Directive({ selector: '[appDropGrid]' })
export class DropGrid<Item, Target> {
  readonly takes = input.required<(item: Item, target: Target) => boolean>({
    alias: 'appDropGrid',
  });
  readonly landed = output<Landing<Item, Target>>();

  constructor() {
    const board = inject(DragBoard);
    board.useGrid({
      element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
      takes: (item, target) => this.takes()(item as Item, target as Target),
      land: (landing) => this.landed.emit(landing as Landing<Item, Target>),
    });
    inject(DestroyRef).onDestroy(() => board.useGrid(null));
  }
}

/** A place on the grid a drop can land: a workout, a day, a folded week, a meal, the strip under a day. */
@Directive({ selector: '[appDropPlace]' })
export class DropPlace {
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** What the builder is handed when something lands here. */
  readonly target = input.required<unknown>({ alias: 'appDropPlace' });
  /** The rows a line stands between; without it the place is taken as a whole. */
  readonly rows = input('', { alias: 'appDropPlaceRows' });
  /** What lands goes after the last row, wherever the pointer is: a recipe is a meal's last option. */
  readonly last = input(false, { alias: 'appDropPlaceLast', transform: booleanAttribute });
  /** It takes nothing, and hands nothing on: a day already gone. */
  readonly closed = input(false, { alias: 'appDropPlaceClosed', transform: booleanAttribute });

  constructor() {
    const board = inject(DragBoard);
    board.add(this);
    inject(DestroyRef).onDestroy(() => board.remove(this));
  }
}

/**
 * What follows the pointer: the name of what is in the air and one line about it, small enough to leave
 * the place under it in sight. The CDK sets it on <body>; the board keeps it beside the pointer.
 */
@Component({
  selector: 'app-drag-chip',
  template: `
    <span class="name" dir="auto">{{ name() }}</span>
    @if (detail(); as line) {
      <span class="detail">{{ line }}</span>
    }
  `,
  styles: `
    :host {
      background: var(--tb-surface);
      border: 1px solid var(--tb-line-strong);
      border-radius: 10px;
      box-shadow: var(--tb-shadow-overlay);
      box-sizing: border-box;
      color: var(--tb-ink);
      display: flex;
      flex-direction: column;
      inline-size: max-content;
      max-inline-size: 14rem;
      overflow: visible;
      padding: 0.5rem 0.75rem;
    }

    :host(.goes-home) {
      transition:
        transform var(--tb-duration) var(--tb-ease),
        translate var(--tb-duration) var(--tb-ease);
    }

    .name {
      font-size: 0.875rem;
      font-weight: 700;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }

    .detail {
      color: var(--tb-muted);
      font-size: 0.75rem;
    }
  `,
})
export class DragChip {
  readonly name = input.required<string>();
  readonly detail = input<string>();
}
