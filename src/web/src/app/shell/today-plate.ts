import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import type { KeptDay, PlateRest } from '../core/client-day/client-day.store';
import { rowSwitchedOff } from '../core/motion/motion-switch';

/**
 * The plate's looks (UI plan R7.2b, §5 M0 "Its looks"): START, TODAY and CONTINUE on the accent disc,
 * the finished tick on the night disc, the quiet dashed plate, and the bare plate while the day is not
 * known. Since R7.3 also the rest's time left, on the accent disc, while a rest runs off the player.
 */
export type PlateLook = 'start' | 'today' | 'continue' | 'done' | 'quiet' | 'bare' | 'resting';

/** The rest's seconds left of its whole length, as the dock counts them on its own tick (R7.3). */
export interface PlateRestLeft {
  readonly left: number;
  readonly total: number;
}

/** The rim's word, by key; the words themselves are `RIM_WORDS`. */
export type RimWord = 'start' | 'today' | 'continue';

/** What the plate draws, its name for a screen reader and where it leads: all three change together. */
export interface PlateView {
  readonly look: PlateLook;
  /** The word on the rim; null on the quiet plate on Today, the finished and the bare plate. */
  readonly word: RimWord | null;
  /** The sets logged of the workout's sets, drawn as an arc from the top; null where none is drawn. */
  readonly arc: { readonly logged: number; readonly sets: number } | null;
  /** The link's whole name (its `aria-label`); the picture and the flat label are hidden. */
  readonly name: string;
  /**
   * Today (`/`), or the workout's address on Today for START and CONTINUE; for TB Gym's starter's session due, START
   * opens its page before it starts (the trainee fix plan's CX14b), which never starts it.
   */
  readonly link: '/' | '/training/today' | `/training/house-sessions/${string}`;
  readonly sessionId: string | null;
  /** The exercise the player opens on: during a rest, the one it was left on (R7.3). */
  readonly exercise: string | null;
  /** `aria-current="page"`: the plate leads to Today and Today is the page. */
  readonly current: boolean;
}

/** The rim's three words, each a translation unit with its limit in the note. */
export const RIM_WORDS: Readonly<Record<RimWord, string>> = {
  start: $localize`:plate rim|One word, A to Z only, drawn in capitals; about 8 letters:Start`,
  today: $localize`:plate rim|One word, A to Z only, drawn in capitals; about 8 letters:Today`,
  continue: $localize`:plate rim|One word, A to Z only, drawn in capitals; about 8 letters:Continue`,
};

/**
 * The plate drawn flat: its label, like any place's (hidden from screen readers; the link is named).
 * While a rest runs the label is its time left instead (R7.3).
 */
const FLAT_LABELS: Readonly<Record<Exclude<PlateLook, 'resting'>, string>> = {
  start: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Start`,
  today: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Today`,
  continue: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Continue`,
  done: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Done`,
  quiet: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Today`,
  bare: $localize`:The client dock's Today plate drawn flat, as a place's label; about 8 characters:Today`,
};

/**
 * The advances of the capitals A to Z in the weight-600 face (IBM Plex Sans), in thousandths of the
 * size (§5 M0, "The plate"). A constant, never measured at run time: the unit tests' DOM lays out no
 * text, the engines' measuring calls disagree, and the face may not have loaded.
 */
export const ADVANCES: Readonly<Record<string, number>> = {
  A: 672,
  B: 663,
  C: 642,
  D: 689,
  E: 600,
  F: 577,
  G: 712,
  H: 719,
  I: 423,
  J: 545,
  K: 678,
  L: 521,
  M: 816,
  N: 719,
  O: 712,
  P: 641,
  Q: 712,
  R: 664,
  S: 611,
  T: 580,
  U: 690,
  V: 638,
  W: 949,
  X: 655,
  Y: 632,
  Z: 599,
};
/** The rim's word size and tracking, in the plate's 88 units, and the room on its top half-circle. */
const RIM_SIZE = 10.5;
const RIM_TRACKING = 3;
const RIM_ROOM = 88.6;

/**
 * How long a word runs on the rim, in the plate's units: its capitals' advances at 10.5 units plus 3 a
 * letter; null when it holds a character outside A to Z (an accent, a space, a script without
 * capitals: Safari cannot join Arabic on a path).
 */
export function rimLength(word: string): number | null {
  if (!/^[A-Za-z]+$/.test(word)) return null;
  let length = 0;
  for (const letter of word.toUpperCase()) {
    length += (ADVANCES[letter] * RIM_SIZE) / 1000 + RIM_TRACKING;
  }
  return Math.round(length * 10) / 10;
}

/** A word fits the rim when it runs 88.6 units or less (START 47.6, TODAY 49.5, CONTINUE 77.4). */
export function rimFits(word: string): boolean {
  const length = rimLength(word);
  return length !== null && length <= RIM_ROOM;
}

/**
 * Round only when every one of the build's words fits: one that does not draws the plate flat for
 * every look, so the dock's height never changes with the day.
 */
export function plateForm(words: readonly string[]): 'round' | 'flat' {
  return words.every(rimFits) ? 'round' : 'flat';
}

/** The day's card kinds on which today is marked done when a workout was finished (the week or the player). */
const MARKED_DONE_KINDS: readonly string[] = [
  'rest-day',
  'week-not-shared',
  'between-programs',
  'nothing-assigned',
  // A day of TB Gym's starter with nothing due (CX14b): a workout of one's own finished on it ticks the plate.
  'starter-rest',
];

/**
 * The name a workout of one's own reads under until it is named (the server's rule, `OwnWorkouts.Name`); the plate
 * keeps its own check, since `shell/` imports nothing under `features/`.
 */
const OWN_WORKOUT_NAME = 'Workout';

/**
 * The plate as the day stands (§5 M0, "Its looks"), in the card's own order of precedence. `day` is null
 * while it is not known (the bare plate). On Today START and CONTINUE open the workout's address; every
 * other look, and every look on another page, leads to Today. A rest still counting (`rest`, R7.3) comes
 * first, on every page: its look opens the player on the exercise it was left on, and its name holds no
 * seconds, so it never changes while the rest counts.
 */
export function plateOf(
  day: KeptDay | null,
  todayIsThePage: boolean,
  rest: PlateRest | null = null,
): PlateView {
  if (rest !== null) {
    return {
      look: 'resting',
      word: null,
      arc: null,
      name: restingName(rest),
      link: '/training/today',
      sessionId: rest.sessionId,
      exercise: rest.exercise,
      current: false,
    };
  }
  const toToday = (look: PlateLook, word: RimWord | null, name: string, arc: PlateView['arc']) => ({
    look,
    word,
    arc,
    name,
    link: '/' as const,
    sessionId: null,
    exercise: null,
    current: todayIsThePage,
  });
  const today = $localize`:The client dock's Today plate, named for where it leads:Today`;
  if (day === null) return toToday('bare', null, today, null);
  const name = day.name ?? '';
  switch (day.kind) {
    case 'scheduled':
      return todayIsThePage && day.sessionId !== null
        ? {
            look: 'start',
            word: 'start',
            arc: null,
            name: $localize`:The client dock's plate opening today's workout:Start workout: ${name}:name:`,
            link: '/training/today',
            sessionId: day.sessionId,
            exercise: null,
            current: false,
          }
        : toToday(
            'today',
            'today',
            $localize`:The client dock's plate on another page, a session due:Today: ${name}:name: is due`,
            null,
          );
    case 'starter-due':
      // TB Gym's starter (CX14b, the owner's Q4 (a)): START on Today, for a session due or still here, opens the
      // session's page, whose own button starts it; elsewhere TODAY leads to Today, as for a program's session.
      return todayIsThePage && day.sessionId !== null
        ? {
            look: 'start',
            word: 'start',
            arc: null,
            name: $localize`:The client dock's plate opening today's workout:Start workout: ${name}:name:`,
            link: `/training/house-sessions/${encodeURIComponent(day.sessionId)}`,
            sessionId: null,
            exercise: null,
            current: false,
          }
        : toToday(
            'today',
            'today',
            $localize`:The client dock's plate on another page, a session due:Today: ${name}:name: is due`,
            null,
          );
    case 'in-progress':
    case 'own-in-progress': {
      const own = day.kind === 'own-in-progress';
      // No arc for a workout of one's own, or before the first set: the rim keeps its hairline.
      const arc =
        !own && day.setsLogged > 0 && day.sets > 0
          ? { logged: Math.min(day.setsLogged, day.sets), sets: day.sets }
          : null;
      if (!todayIsThePage || day.sessionId === null) {
        return toToday(
          'today',
          'today',
          $localize`:The client dock's plate on another page, a workout begun:Today: ${name}:name:, in progress`,
          arc,
        );
      }
      return {
        look: 'continue',
        word: 'continue',
        arc,
        name: continueName(name, own, arc),
        link: '/training/today',
        sessionId: day.sessionId,
        exercise: null,
        current: false,
      };
    }
    case 'completed':
    case 'starter-done':
      return toToday('done', null, doneName(), null);
    default: {
      if (day.markedDone && MARKED_DONE_KINDS.includes(day.kind)) {
        return toToday('done', null, doneName(), null);
      }
      // Anything else, a kind a later row adds included: the quiet plate, its word only off Today.
      return toToday('quiet', todayIsThePage ? null : 'today', today, null);
    }
  }
}

function doneName(): string {
  return $localize`:The client dock's plate when today's training is done:Today: workout done`;
}

/**
 * The plate's name while a rest counts, with no seconds in it: a workout of one's own still under the stored name reads
 * as its CONTINUE does (the trainee fix plan's CX12), any other workout under its name.
 */
function restingName(rest: PlateRest): string {
  if (rest.own && rest.name === OWN_WORKOUT_NAME) {
    return $localize`:The client dock's plate while a rest between sets of a workout of one's own still unnamed counts; no seconds in it:Continue your workout, resting`;
  }
  return $localize`:The client dock's plate while a rest between sets counts; no seconds in it:Continue workout: ${rest.name}:name:, resting`;
}

function continueName(name: string, own: boolean, arc: PlateView['arc']): string {
  if (own && name === OWN_WORKOUT_NAME) {
    return $localize`:The client dock's plate opening a workout of one's own still unnamed:Continue your workout`;
  }
  if (arc === null) {
    return $localize`:The client dock's plate opening a workout begun:Continue workout: ${name}:name:`;
  }
  // The card's own plural: "1 of 1 set logged", "6 of 14 sets logged".
  return arc.sets === 1
    ? $localize`:The client dock's plate opening a workout begun, with one set:Continue workout: ${name}:name:, ${arc.logged}:logged: of 1 set logged`
    : $localize`:The client dock's plate opening a workout begun, with its sets:Continue workout: ${name}:name:, ${arc.logged}:logged: of ${arc.sets}:sets: sets logged`;
}

/** The sets arc's circumference at radius 40.5, in the plate's units. */
export const ARC_LENGTH = 254.47;
/** The rest's ring's circumference at radius 36, in the plate's units (R7.3). */
export const REST_RING = 226.19;

/** "1:05": the rest's time left, as the card writes it. */
export function restClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** The plate's moves (§5 M0, "Motion"), so `tb-motion-off = R7.2` turns them off alone. */
export const PLATE_MOVES = 'R7.2';

/**
 * How the plate's look arrives in the frame it is first known again after the workout player closes
 * (UI plan R7.2c, §5 M0 "Motion"): the tick drawn with one turn, or the arc grown from the count the
 * plate last drew. The dock decides it; any other arrival is drawn still.
 */
export type PlateArrival =
  { readonly move: 'finish' } | { readonly move: 'sweep'; readonly from: number };

/** How a picture is drawn as it comes: still, faded in over the last one, finished, or swept. */
export type PlateMove = 'still' | 'fade' | 'finish' | 'sweep';

/** One picture of the plate: drawn afresh, and moved once, each time what it shows changes. */
interface PlatePicture {
  readonly key: string;
  readonly view: PlateView;
  readonly move: PlateMove;
  /** Where the arc's sweep starts, in the plate's units of its circumference. */
  readonly from: number | null;
  readonly serial: number;
}

/** What a picture shows: its look, its word and its arc. The name and the address are not drawn. */
function pictureKey(view: PlateView): string {
  return `${view.look}|${view.word ?? ''}|${view.arc ? `${view.arc.logged}/${view.arc.sets}` : ''}`;
}

/**
 * The move of a picture that replaces `before` (§5 M0, "How it arrives", "Motion"): the first picture and
 * any look that arrives over the bare plate are drawn still, unless it is the arrival after the player
 * the dock names; a look that changes while the dock is on screen fades in.
 */
export function plateMoveOf(before: PlateLook | null, arrival: PlateArrival | null): PlateMove {
  if (before === null || before === 'bare') return arrival?.move ?? 'still';
  return 'fade';
}

let nextRim = 0;

/**
 * Today as the plate in the dock's middle (UI plan R7.2b, §5 M0 "The plate"): one link, drawn round
 * where the dock has room and flat elsewhere, each with its name for a screen reader. A picture with
 * inputs and no reads of its own: the dock gives it its look from the day's store. The look, the name
 * and the address are held while the plate is pressed or holds focus, so a tap never lands on a
 * changed link; the resting look is the one not held (R7.3): its time keeps counting, and at zero
 * the begun workout's look comes back.
 */
@Component({
  selector: 'app-today-plate',
  imports: [RouterLink],
  templateUrl: './today-plate.html',
  styleUrl: './today-plate.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.flat-only]': 'flatOnly()' },
})
export class TodayPlate {
  readonly plate = input.required<PlateView>();
  /** One of the build's rim words does not fit: the plate is drawn flat for every look. */
  readonly flatOnly = input(false);
  /** The look's arrival after the workout player closes, for the frame it is first known (R7.2c). */
  readonly arrival = input<PlateArrival | null>(null);
  /** A rest's seconds left of its length while the resting look shows, from the dock's own tick (R7.3). */
  readonly rest = input<PlateRestLeft | null>(null);

  /** The rim's path: one id a plate, as the text on it refers to it. */
  protected readonly rimId = `tb-plate-rim-${++nextRim}`;
  protected readonly words = RIM_WORDS;
  protected readonly arcLength = ARC_LENGTH;
  protected readonly restRing = REST_RING;
  /** The time left, tabular, hidden from screen readers like the rest of the picture. */
  protected readonly restTime = computed(() => restClock(this.rest()?.left ?? 0));
  /** The rest's ring: whole at the start, drained as it counts, stepping once a second. */
  protected readonly restOffset = computed(() => {
    const rest = this.rest();
    if (rest === null || !(rest.total > 0)) return REST_RING;
    const left = Math.max(0, Math.min(rest.left, rest.total));
    return Math.round(REST_RING * (1 - left / rest.total) * 100) / 100;
  });
  /** The moves' class, left off when `tb-motion-off` names R7.2; the stylesheet asks the rest. */
  protected readonly moves = !rowSwitchedOff(inject(DOCUMENT).defaultView, PLATE_MOVES);

  private readonly held = signal<PlateView | null>(null);
  private pressed = false;
  private focused = false;
  /** What is held under a press or focus, except a rest: its look comes and goes as the rest does. */
  protected readonly shown = computed(() => {
    const live = this.plate();
    const held = this.held();
    return held === null || live.look === 'resting' || held.look === 'resting' ? live : held;
  });
  protected readonly accent = computed(() => {
    const look = this.shown().look;
    return look === 'start' || look === 'today' || look === 'continue' || look === 'resting';
  });
  /**
   * The picture, drawn afresh only when what it shows changes, so each move plays once, in the frame
   * the picture arrives; a change of name or address alone redraws nothing.
   */
  private readonly picture = linkedSignal<
    { view: PlateView; arrival: PlateArrival | null },
    PlatePicture
  >({
    source: () => ({ view: this.shown(), arrival: this.arrival() }),
    computation: ({ view, arrival }, previous) => {
      const before = previous?.value;
      const key = pictureKey(view);
      if (before !== undefined && before.key === key) return before;
      const move = plateMoveOf(before?.view.look ?? null, arrival);
      return {
        key,
        view,
        move,
        from:
          move === 'sweep' && arrival?.move === 'sweep' && view.arc
            ? this.sweepFrom(view, arrival.from)
            : null,
        serial: (before?.serial ?? 0) + 1,
      };
    },
  });
  /** One picture at a time, keyed by its serial so a new one is drawn afresh. */
  protected readonly pictures = computed(() => [this.picture()]);
  /** The picture whose move has ended: it rests, so showing it again (a turn of the phone) replays nothing. */
  private readonly rested = signal(0);
  /** The rim's word split before its last letter, which carries no tracking after it. */
  protected readonly rim = computed(() => {
    const view = this.picture().view;
    if (view.word === null) return null;
    const word = this.words[view.word];
    return { head: word.slice(0, -1), last: word.slice(-1) };
  });

  /** The flat plate's label: the look's word, or the time left while a rest counts (R7.3). */
  protected flatLabel(look: PlateLook): string {
    return look === 'resting' ? this.restTime() : FLAT_LABELS[look];
  }

  /** The picture's move while it plays; still once it has ended. */
  protected moveOf(picture: PlatePicture): PlateMove {
    return this.rested() === picture.serial ? 'still' : picture.move;
  }

  /** A move has ended: the group's turn or fade, the arc's sweep or the flat place's fade. */
  protected ended(event: AnimationEvent, serial: number): void {
    const target = event.target;
    if (
      target instanceof Element &&
      (target.classList.contains('turn') ||
        target.classList.contains('p-arc') ||
        target.classList.contains('flat'))
    ) {
      this.rested.set(serial);
    }
  }

  /** The dash offset the arc's sweep starts from: the arc drawn at `from` of its sets. */
  private sweepFrom(view: PlateView, from: number): number {
    const arc = view.arc!;
    const now = (ARC_LENGTH * arc.logged) / arc.sets;
    const before = (ARC_LENGTH * Math.max(0, Math.min(from, arc.logged))) / arc.sets;
    return Math.round((now - before) * 100) / 100;
  }

  constructor() {
    const document = inject(DOCUMENT);
    // A press ends wherever the finger or the pointer is lifted, not only on the plate.
    const released = () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.release();
    };
    document.addEventListener('pointerup', released, true);
    document.addEventListener('pointercancel', released, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('pointerup', released, true);
      document.removeEventListener('pointercancel', released, true);
    });
  }

  protected press(): void {
    this.pressed = true;
    this.hold();
  }

  protected focus(): void {
    this.focused = true;
    this.hold();
  }

  protected blur(): void {
    this.focused = false;
    this.release();
  }

  private hold(): void {
    if (this.held() === null) this.held.set(this.plate());
  }

  private release(): void {
    if (!this.pressed && !this.focused) this.held.set(null);
  }
}
