import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { rowSwitchedOff } from '../core/motion/motion-switch';
import {
  COACH_PLATE_MOVES,
  type CoachPlateLook,
  type CoachPlateMove,
  coachPlateMoveOf,
  type CoachPlateView,
} from './coach-plate';
import { ADVANCES } from './today-plate';

/** A space's advance in the weight-600 face, in thousandths of the size: about a quarter of the size. */
const SPACE_ADVANCE = 260;

/**
 * How long capitals run at `size` units, `tracking` units after every character but the last; null when
 * the words hold a character outside A to Z and single spaces (an accent, a script without capitals).
 */
export function capitalsRun(words: string, size: number, tracking: number): number | null {
  if (!/^[A-Za-z]+( [A-Za-z]+)*$/.test(words)) return null;
  const capitals = words.toUpperCase();
  let run = tracking * (capitals.length - 1);
  for (const letter of capitals) {
    run += ((letter === ' ' ? SPACE_ADVANCE : ADVANCES[letter]) * size) / 1000;
  }
  return Math.round(run * 10) / 10;
}

/**
 * The rim's two lines (§5 C0, "The phone"; the frame's plate): NEED YOU over the number and TODAY under it,
 * each a translation unit with its limit in the note.
 */
export const COACH_RIM = {
  over: $localize`:coach plate rim|Over the number of clients who need the coach. A to Z and spaces only, drawn in capitals; about 8 letters:Need you`,
  under: $localize`:coach plate rim|Under the number of clients who need the coach. A to Z only, drawn in capitals; about 6 letters:Today`,
} as const;

/** The rim's sizes, tracking and room, in the plate's 88 units: the frame's two arcs. */
const OVER = { size: 8, tracking: 2, room: 55.9 } as const;
const UNDER = { size: 7, tracking: 1.6, room: 71.7 } as const;

/** Both lines fit their arcs, or neither is drawn: the number alone, and the link's name says the rest. */
export function rimFits(over: string, under: string): boolean {
  const overRun = capitalsRun(over, OVER.size, OVER.tracking);
  const underRun = capitalsRun(under, UNDER.size, UNDER.tracking);
  return overRun !== null && overRun <= OVER.room && underRun !== null && underRun <= UNDER.room;
}

/** The build's rim words are drawn when they fit, for every count. */
const RIM_DRAWN = rimFits(COACH_RIM.over, COACH_RIM.under);

/** One picture of the plate: drawn afresh, and moved once, each time its look changes. */
interface DockPlatePicture {
  readonly look: CoachPlateLook;
  readonly move: CoachPlateMove;
  readonly serial: number;
}

let nextId = 0;

/**
 * Today as the coach's plate in the phone dock (UI plan R9.3a, §5 C0 "The phone"): round where the dock
 * has room, rising above it as the client's plate does (shell/today-plate), the lime disc with the number
 * of clients who need the coach and NEED YOU and TODAY on its rim, the tick on the night when nobody is
 * waiting, and the bare plate while the day is not known; flat elsewhere, a place in the dock's row with a
 * small disc and its label. One link to Today, named in full. A picture with inputs, as the laptop dock's
 * plate is (shell/coach-plate): the dock gives it its look from the coach's day, and its moves are that
 * plate's, under the same switch.
 */
@Component({
  selector: 'app-coach-dock-plate',
  imports: [RouterLink],
  templateUrl: './coach-dock-plate.html',
  styleUrl: './coach-dock-plate.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDockPlate {
  readonly plate = input.required<CoachPlateView>();
  /** Today is the page (`page`), or another page of its section such as This month (`section`). */
  readonly current = input<'page' | 'section' | null>(null);
  /** While More is open, following the plate replaces the sheet's history entry instead of adding one. */
  readonly replaceUrl = input(false);

  protected readonly rim = RIM_DRAWN
    ? { over: split(COACH_RIM.over), under: split(COACH_RIM.under) }
    : null;
  protected readonly overId = `tb-coach-rim-over-${++nextId}`;
  protected readonly underId = `tb-coach-rim-under-${nextId}`;
  /** The moves' class, left off when `tb-motion-off` names R9.2; the stylesheet asks the rest. */
  protected readonly moves = !rowSwitchedOff(inject(DOCUMENT).defaultView, COACH_PLATE_MOVES);
  /** The figure set smaller when it runs to three characters ("99+"), so it stays inside the disc. */
  protected readonly long = computed(() => this.plate().figure.length > 2);
  /** The flat plate's label: where it leads. */
  protected readonly label = $localize`:The coach's phone dock, the plate drawn flat, as a place's label; about 8 characters:Today`;

  private readonly picture = linkedSignal<CoachPlateLook, DockPlatePicture>({
    source: () => this.plate().look,
    computation: (look, previous) => {
      const before = previous?.value;
      // The source re-reads the whole view: a new number alone keeps the picture, and its move.
      if (before !== undefined && before.look === look) return before;
      return {
        look,
        move: coachPlateMoveOf(before?.look ?? null, look),
        serial: (before?.serial ?? 0) + 1,
      };
    },
  });
  /** One picture at a time, keyed by its serial so a new one is drawn afresh. */
  protected readonly pictures = computed(() => [this.picture()]);
  /** The picture whose move has ended: it rests, so drawing it again (a turn of the phone) replays nothing. */
  private readonly rested = signal(0);

  protected moveOf(picture: DockPlatePicture): CoachPlateMove {
    return this.rested() === picture.serial ? 'still' : picture.move;
  }

  /** A move has ended: the turn of the tick's picture, or the fade of another. */
  protected ended(event: AnimationEvent, serial: number): void {
    const target = event.target;
    if (target instanceof Element && target.classList.contains('turn')) this.rested.set(serial);
  }
}

/** A rim line split before its last letter, which carries no tracking after it, so every engine centres it. */
function split(words: string): { head: string; last: string } {
  return { head: words.slice(0, -1), last: words.slice(-1) };
}
