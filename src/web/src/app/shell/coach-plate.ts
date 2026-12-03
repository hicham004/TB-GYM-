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
import type { CoachDay, CoachNext } from '../core/coach-day/coach-day.models';
import type { CoachDayStatus } from '../core/coach-day/coach-day.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';

/**
 * The coach's plate (UI plan R9.2b, §5 C0 "The coach's plate"): the lime disc with the number of clients
 * who need the coach today, the tick on night when nobody is waiting, and the bare plate while the day is
 * not known or could not be read, never a stale or a made-up number.
 */
export type CoachPlateLook = 'count' | 'clear' | 'bare';

/** What the plate draws, its words and its name: all change together, from the coach's day. */
export interface CoachPlateView {
  readonly look: CoachPlateLook;
  /** The clients who need the coach: Coach Today's own count; 0 when clear or bare. */
  readonly count: number;
  /** The number on the disc, as the locale writes it, "99+" past 99; empty unless counting. */
  readonly figure: string;
  /** The first line beside the disc: "4 clients need you", "All clear", or "Today" while bare. */
  readonly title: string;
  /** The second line: "Next: Maya’s check-in", "Nobody is waiting on you", or null while bare. */
  readonly next: string | null;
  /** The link's whole name: "Today: 4 clients need you", "Today: all clear", or "Today". */
  readonly name: string;
}

/** The plate's moves (§5 C0, "The coach's plate"), so `tb-motion-off = R9.2` turns them off alone. */
export const COACH_PLATE_MOVES = 'R9.2';

/**
 * The plate as the day stands. `format` writes a number as the locale does; `display` caps it as the
 * dock's counts are capped.
 */
export function coachPlateOf(
  status: CoachDayStatus,
  day: CoachDay | null,
  format: (value: number) => string,
  display: (value: number) => string = format,
): CoachPlateView {
  const today = $localize`:The coach's plate, named for where it leads, while the day is not known:Today`;
  if (status !== 'known' || day === null) {
    return { look: 'bare', count: 0, figure: '', title: today, next: null, name: today };
  }
  const count = day.needsCount;
  if (count <= 0) {
    return {
      look: 'clear',
      count: 0,
      figure: '',
      title: $localize`:The coach's plate when no client needs the coach:All clear`,
      next: $localize`:The coach's plate's second line when no client needs the coach:Nobody is waiting on you`,
      name: $localize`:The coach's plate's name when no client needs the coach:Today: all clear`,
    };
  }
  const written = format(count);
  return {
    look: 'count',
    count,
    figure: display(count),
    title:
      count === 1
        ? $localize`:The coach's plate, one client needs the coach:1 client needs you`
        : $localize`:The coach's plate, clients who need the coach:${written}:count: clients need you`,
    next: day.next === null ? null : nextLine(day.next),
    name:
      count === 1
        ? $localize`:The coach's plate's name, one client needs the coach:Today: 1 client needs you`
        : $localize`:The coach's plate's name, clients who need the coach:Today: ${written}:count: clients need you`,
  };
}

/**
 * "Next: Maya’s check-in": the queue's first row, whose and what, in Today's own words for its kind
 * (C1's queue: Review, Reply, Renew plan and the rest). The first name, as the dock has little room.
 */
export function nextLine(next: CoachNext): string {
  const name = next.firstName || next.name;
  const several = next.count > 1;
  switch (next.kind) {
    case 'CheckInToReview':
      return several
        ? $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s check-ins`
        : $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s check-in`;
    case 'UnreadMessages':
      return several
        ? $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s messages`
        : $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s message`;
    case 'RenewalRequested':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s renewal request`;
    case 'PlanEndingSoon':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s renewal`;
    case 'SessionsRunningOut':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s session pack`;
    case 'WeekNotShared':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s week to share`;
    case 'MissedSessions':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s missed workouts`;
    case 'CheckInOverdue':
      return several
        ? $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s overdue check-ins`
        : $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s overdue check-in`;
    case 'NoPlan':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s first plan`;
    case 'NoProgram':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s program`;
    case 'WeightsToApply':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s weights`;
    case 'PlanAskMoneySent':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s payment`;
    case 'PlanAskWaiting':
      return $localize`:The coach's plate, the queue's first row:Next: ${name}:name:’s plan ask`;
    default:
      // A kind a later row adds: the client alone, never a guess at what.
      return $localize`:The coach's plate, the queue's first row of a kind without words:Next: ${name}:name:`;
  }
}

/** How a picture is drawn as it comes: still, faded in over the last one, or the tick drawn and turned. */
export type CoachPlateMove = 'still' | 'fade' | 'finish';

/**
 * The move of a picture that replaces one of `before` (§5 C0, "The coach's plate"): the tick draws and
 * turns once when the count reaches zero while the plate is on screen; a look that arrives over nothing
 * or over the bare plate is drawn still (the plate never saw the count fall); any other change fades in.
 */
export function coachPlateMoveOf(
  before: CoachPlateLook | null,
  after: CoachPlateLook,
): CoachPlateMove {
  if (before === null || before === 'bare' || after === 'bare') return 'still';
  if (before === 'count' && after === 'clear') return 'finish';
  return 'fade';
}

/** One picture of the plate: drawn afresh, and moved once, each time its look changes. */
interface CoachPlatePicture {
  readonly look: CoachPlateLook;
  readonly move: CoachPlateMove;
  readonly serial: number;
}

let nextId = 0;

/**
 * Today as the coach's plate at the top of the dock (UI plan R9.2b, §5 C0): one link to Today, named in
 * full, with the disc and its two lines; folded, the disc alone, at 44 px. A picture with inputs and no
 * reads of its own: the places give it its look from the coach's day. The number changes in place; a
 * change of look draws a new picture, and the tick's moment plays once, in the frame it arrives.
 */
@Component({
  selector: 'app-coach-plate',
  imports: [RouterLink],
  templateUrl: './coach-plate.html',
  styleUrl: './coach-plate.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachPlate {
  readonly plate = input.required<CoachPlateView>();
  /** The dock folded into its rail: the disc alone, its words faded and still read. */
  readonly folded = input(false);
  /** Today is the page (`page`), or another page of its section such as This month (`section`). */
  readonly current = input<'page' | 'section' | null>(null);

  /** The second line describes the link, whose name is the first. */
  protected readonly nextId = `tb-coach-plate-next-${++nextId}`;
  /** The moves' class, left off when `tb-motion-off` names R9.2; the stylesheet asks the rest. */
  protected readonly moves = !rowSwitchedOff(inject(DOCUMENT).defaultView, COACH_PLATE_MOVES);
  /** The figure set smaller when it runs to three characters ("99+"), so it stays inside the disc. */
  protected readonly long = computed(() => this.plate().figure.length > 2);

  /** The picture, drawn afresh only when the look changes, so each move plays once. */
  private readonly picture = linkedSignal<CoachPlateLook, CoachPlatePicture>({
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
  /** The picture whose move has ended: it rests, so redrawing it (a fold) replays nothing. */
  private readonly rested = signal(0);

  protected moveOf(picture: CoachPlatePicture): CoachPlateMove {
    return this.rested() === picture.serial ? 'still' : picture.move;
  }

  /** A move has ended: the turn of the tick's picture or the fade of another. */
  protected ended(event: AnimationEvent, serial: number): void {
    const target = event.target;
    if (target instanceof Element && target.classList.contains('turn')) this.rested.set(serial);
  }
}
