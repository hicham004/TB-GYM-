import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { asciiDigits } from './ascii-digits';
import { isIsoDate } from './calendar';

let nextId = 0;

/** What the three boxes hold: nothing, part of a date, a date that does not exist, or a real day. */
export type DateInputStatus = 'empty' | 'incomplete' | 'invalid' | 'valid';

/** One of the three boxes. */
export type DateInputPart = 'day' | 'month' | 'year';

/**
 * Which part a date still lacks (trainee fix plan CX07a), beside `status`: the boxes left empty, in
 * the order day, month, year, and whether the year holds one to three digits.
 */
export interface DateInputMissing {
  readonly parts: readonly DateInputPart[];
  readonly shortYear: boolean;
}

const PARTS: readonly DateInputPart[] = ['day', 'month', 'year'];
const LONGEST: Readonly<Record<DateInputPart, number>> = { day: 2, month: 2, year: 4 };
/** What ends a day or a month typed as one digit: "27 3 1990", "14/3/1996", "14.3.1996", "14-3-1996". */
const SEPARATOR = /[\s/.-]/;
/** A whole date pasted into one box, day first: "14 3 1996", "14/03/1996", "14.3.1996" or "14031996". */
const WHOLE_DATE =
  /^\s*(?:(\d{1,2})\s*[\s/.-]\s*(\d{1,2})\s*[\s/.-]\s*(\d{4})|(\d{2})(\d{2})(\d{4}))\s*$/;

function splitIso(value: string): { day: string; month: string; year: string } {
  if (!isIsoDate(value)) return { day: '', month: '', year: '' };
  const [year, month, day] = value.split('-');
  return { day: String(Number(day)), month: String(Number(month)), year: String(Number(year)) };
}

function digits(value: string, max: number): string {
  return asciiDigits(value).replace(/\D/g, '').slice(0, max);
}

/** Whether `held` (one or two digits) may still be the start of a longer day or month. */
function mayGrow(part: DateInputPart, held: string): boolean {
  if (part === 'year') return held.length < 4;
  if (held.length !== 1) return false;
  return part === 'day' ? held <= '3' : held <= '1';
}

/** Whether two digits make a day or a month that can exist: 01 to 31, 01 to 12. */
function fits(part: DateInputPart, twoDigits: string): boolean {
  const number = Number(twoDigits);
  return number >= 1 && number <= (part === 'day' ? 31 : 12);
}

/**
 * What typing `text` into empty boxes from `start` leaves in each box (CX07a): a box takes digits
 * until it is full or the next digit cannot follow, a separator ends a day or a month that holds a
 * digit, and what is left goes on into the next box. The last box keeps what it can and drops the rest.
 */
function spread(
  start: DateInputPart,
  text: string,
): { filled: Partial<Record<DateInputPart, string>>; last: DateInputPart; moved: boolean } {
  const filled: Partial<Record<DateInputPart, string>> = {};
  let index = PARTS.indexOf(start);
  let held = '';
  let moved = false;
  const moveOn = () => {
    filled[PARTS[index]] = held;
    if (index < PARTS.length - 1) {
      index++;
      held = '';
      moved = true;
    }
  };
  for (const character of asciiDigits(text)) {
    const part = PARTS[index];
    if (/\d/.test(character)) {
      if (part === 'year') {
        if (held.length < 4) held += character;
        continue;
      }
      if (held.length === 1 && fits(part, held + character)) {
        held += character;
        moveOn();
        continue;
      }
      if (held.length > 0) {
        // A full box, or a digit that cannot follow the one in it: the digit goes on into the next box.
        moveOn();
        if (PARTS[index] === 'year') {
          held += character;
          continue;
        }
      }
      held = character;
      if (!mayGrow(PARTS[index], held)) moveOn();
    } else if (SEPARATOR.test(character) && part !== 'year' && held.length > 0) {
      moveOn();
    }
  }
  // A box moved on to keeps its digits until one is carried into it: the focus selects them instead.
  if (held !== '' || !moved) filled[PARTS[index]] = held;
  return { filled, last: PARTS[index], moved };
}

/**
 * Form/Date input (R5.3a, plan §4): a day typed as three boxes (day, month, year), for the dates a person
 * knows by heart such as a birth date, where scrolling a calendar back thirty years is slower than
 * typing and GOV.UK's guidance prefers three boxes to a picker. `app-date-field` is the other choice, for
 * a day picked near today.
 *
 * Typing moves on by itself (trainee fix plan CX07a), so a date typed straight through on a phone's
 * number pad, which has no Next key and no separator, lands as typed: a box moves on once it holds all
 * it can (a day at its second digit or a first digit of 4 to 9, a month at its second digit or a first
 * digit of 2 to 9), at a space, "/", "." or "-" after a digit, and a digit that cannot follow goes on
 * into the next box. Any script's digits read as 0 to 9, and anything else is dropped at once, so a box
 * shows exactly what it keeps. A whole date pasted into one box spreads across the three, day first.
 * Deleting, Tab, Shift+Tab and the browser's autofill never move.
 *
 * `value` is a calendar day, `YYYY-MM-DD`, or `''` while the boxes hold no real date; `status` says
 * which of those it is, and `missing` which part is lacking, so a page can ask for that part without
 * guessing from an empty value. The page labels the group and shows its own messages through `errors`,
 * as `app-field` does.
 */
@Component({
  selector: 'app-date-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tb-field' },
  template: `
    <fieldset [attr.aria-describedby]="describedBy()">
      <legend class="tb-field__label">{{ label() }}</legend>
      @if (help()) {
        <p class="tb-field__support" [id]="helpId">{{ help() }}</p>
      }
      <div class="parts">
        <label class="part">
          <span>{{ dayLabel }}</span>
          <input
            #dayBox
            class="tb-control day"
            inputmode="numeric"
            [attr.autocomplete]="autocompleteFor('day')"
            [attr.aria-invalid]="showsError() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [disabled]="disabled()"
            [value]="day()"
            (input)="typed('day', $event)"
            (compositionend)="composed('day', $event)"
            (paste)="pasted($event)"
            (blur)="left($event)"
          />
        </label>
        <label class="part">
          <span>{{ monthLabel }}</span>
          <input
            #monthBox
            class="tb-control month"
            inputmode="numeric"
            [attr.autocomplete]="autocompleteFor('month')"
            [attr.aria-invalid]="showsError() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [disabled]="disabled()"
            [value]="month()"
            (input)="typed('month', $event)"
            (compositionend)="composed('month', $event)"
            (paste)="pasted($event)"
            (blur)="left($event)"
          />
        </label>
        <label class="part">
          <span>{{ yearLabel }}</span>
          <input
            #yearBox
            class="tb-control year"
            inputmode="numeric"
            [attr.autocomplete]="autocompleteFor('year')"
            [attr.aria-invalid]="showsError() ? 'true' : null"
            [attr.aria-describedby]="describedBy()"
            [disabled]="disabled()"
            [value]="year()"
            (input)="typed('year', $event)"
            (compositionend)="composed('year', $event)"
            (paste)="pasted($event)"
            (blur)="left($event)"
          />
        </label>
      </div>
      @if (showsError()) {
        <p class="tb-field__support tb-field__support--error" [id]="errorId">
          @for (message of errors() ?? []; track $index) {
            <span class="tb-field__message">{{ message }}</span>
          }
        </p>
      }
    </fieldset>
  `,
  styles: `
    :host {
      display: block;
    }

    fieldset {
      border: 0;
      display: grid;
      gap: var(--space-8);
      margin: 0;
      min-inline-size: 0;
      padding: 0;
    }

    legend {
      padding: 0;
    }

    p {
      margin: 0;
    }

    .parts {
      align-items: end;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12);
    }

    .part {
      display: grid;
      gap: var(--space-4);
    }

    .part span {
      color: var(--tb-muted);
      font-size: var(--text-metadata-size);
      font-weight: 600;
    }

    .day,
    .month {
      inline-size: 4.25rem;
    }

    .year {
      inline-size: 6rem;
    }

    input {
      font-variant-numeric: tabular-nums;
      text-align: center;
    }
  `,
})
export class DateInput {
  private readonly id = `tb-date-input-${++nextId}`;
  protected readonly helpId = `${this.id}-help`;
  protected readonly errorId = `${this.id}-error`;

  readonly label = input.required<string>();
  /** An example the boxes can be read against, such as "For example, 27 3 1988". */
  readonly help = input<string | null>(null);
  readonly errors = input<readonly string[] | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });
  /** `bday` lets the browser fill a birth date from its saved profile; leave it out for any other date. */
  readonly autocompleteName = input<'bday' | null>(null);
  /** The chosen day, `YYYY-MM-DD`, or `''` while the boxes hold no real date. */
  readonly value = model<string>('');
  readonly status = output<DateInputStatus>();
  /** Which part is lacking, said with every `status`. */
  readonly missing = output<DateInputMissing>();
  /** The group was left, not just one box for the next: the moment a page may show its messages. */
  readonly touched = output<void>();

  protected readonly dayLabel = $localize`Day`;
  protected readonly monthLabel = $localize`Month`;
  protected readonly yearLabel = $localize`Year`;

  protected readonly day = signal(splitIso(this.value()).day);
  protected readonly month = signal(splitIso(this.value()).month);
  protected readonly year = signal(splitIso(this.value()).year);
  private lastValue = this.value();
  /** True while this component moves the focus to the next box, which is not leaving the date. */
  private moving = false;

  private readonly dayBox = viewChild.required<ElementRef<HTMLInputElement>>('dayBox');
  private readonly monthBox = viewChild.required<ElementRef<HTMLInputElement>>('monthBox');
  private readonly yearBox = viewChild.required<ElementRef<HTMLInputElement>>('yearBox');

  protected autocompleteFor(part: DateInputPart): string {
    const name = this.autocompleteName();
    return name ? `${name}-${part}` : 'off';
  }

  protected readonly showsError = computed(() => (this.errors()?.length ?? 0) > 0);
  protected readonly describedBy = computed(() => {
    const ids = [this.help() ? this.helpId : null, this.showsError() ? this.errorId : null];
    return ids.filter((id) => id !== null).join(' ') || null;
  });

  constructor() {
    // A value set from outside (a form reset, a prefilled invitation) fills the boxes; one this
    // component just wrote must not, or typing a part would erase the other parts.
    effect(() => {
      const outside = this.value();
      untracked(() => {
        if (outside === this.lastValue) return;
        this.lastValue = outside;
        const parts = splitIso(outside);
        this.day.set(parts.day);
        this.month.set(parts.month);
        this.year.set(parts.year);
        this.status.emit(outside === '' ? 'empty' : 'valid');
        this.missing.emit({ parts: outside === '' ? PARTS : [], shortYear: false });
      });
    });
  }

  /**
   * A box changed. Only typing and pasting move on: autofill fills each box with its own part, and
   * deleting stays where it is (`inputType` names neither as an insert).
   */
  protected typed(part: DateInputPart, event: Event): void {
    // A keyboard still composing owns the box; what it typed is read when it ends (`composed`).
    if ((event as Partial<InputEvent>).isComposing === true) return;
    const box = event.target as HTMLInputElement;
    const kind = (event as Partial<InputEvent>).inputType ?? '';
    this.read(part, box, kind);
  }

  /** A keyboard that composed its digits (some phones' Arabic ones) typed them once it ends. */
  protected composed(part: DateInputPart, event: CompositionEvent): void {
    this.read(part, event.target as HTMLInputElement, 'insertCompositionText');
  }

  private read(part: DateInputPart, box: HTMLInputElement, kind: string): void {
    const moves =
      kind.startsWith('insert') && kind !== 'insertReplacementText' && kind !== 'insertLink';
    if (!moves) {
      this.hold({ [part]: digits(box.value, LONGEST[part]) });
      this.publish();
      return;
    }
    // A separator or a letter typed over the digits a move selected is dropped, as in an empty box:
    // the digits come back selected, so the next digit still replaces them.
    if (!/\d/.test(asciiDigits(box.value))) {
      this.hold({ [part]: this.signalFor(part)() });
      box.select();
      return;
    }
    const { filled, last, moved } = spread(part, this.insertedText(part, box));
    this.hold(filled);
    this.publish();
    if (moved) this.focusOn(last, (filled[last] ?? '') !== '');
  }

  /**
   * What a box reads as typed. A digit put in before or inside the box's digits is read after them
   * when reading it in place would carry one of the box's own digits on ("27" with "1" typed in front
   * would leave 12 and push the 7 over Month): the box keeps its digits and the typed one goes on, as
   * at the end, and a full Year keeps its four. "5" with "1" typed in front still reads 15.
   */
  private insertedText(part: DateInputPart, box: HTMLInputElement): string {
    const old = this.signalFor(part)();
    const added = box.value.length - old.length;
    const caret = box.selectionStart ?? box.value.length;
    if (old === '' || added <= 0 || caret >= box.value.length || caret < added) return box.value;
    const inPlace = spread(part, box.value).filled[part] ?? '';
    if (inPlace === asciiDigits(box.value).replace(/\D/g, '')) return box.value;
    return old + box.value.slice(caret - added, caret);
  }

  /** A whole date pasted into any box spreads across the three, day first; anything else is typed. */
  protected pasted(event: ClipboardEvent): void {
    const text = asciiDigits(event.clipboardData?.getData('text') ?? '');
    const whole = WHOLE_DATE.exec(text);
    if (whole === null) return;
    event.preventDefault();
    const [, day, month, year, eightDay, eightMonth, eightYear] = whole;
    this.hold({
      day: String(Number(day ?? eightDay)),
      month: String(Number(month ?? eightMonth)),
      year: year ?? eightYear,
    });
    this.publish();
    this.focusOn('year', true);
  }

  /** Focus moving between the three boxes is not leaving the date. */
  protected left(event: FocusEvent): void {
    if (this.moving) return;
    const next = event.relatedTarget;
    const boxes = [this.dayBox(), this.monthBox(), this.yearBox()].map((ref) => ref.nativeElement);
    if (next instanceof HTMLElement && boxes.includes(next as HTMLInputElement)) return;
    this.touched.emit();
  }

  /** Writes what each box keeps into its signal and its box, which shows exactly that. */
  private hold(filled: Partial<Record<DateInputPart, string>>): void {
    for (const part of PARTS) {
      const kept = filled[part];
      if (kept === undefined) continue;
      this.signalFor(part).set(kept);
      const box = this.boxFor(part);
      if (box.value !== kept) box.value = kept;
    }
  }

  /**
   * The next box takes the focus: with the caret after the digits carried into it, or with the digits it
   * held selected, so typing replaces them.
   */
  private focusOn(part: DateInputPart, caretAtEnd: boolean): void {
    const box = this.boxFor(part);
    this.moving = true;
    try {
      box.focus();
    } finally {
      this.moving = false;
    }
    if (caretAtEnd) box.setSelectionRange(box.value.length, box.value.length);
    else box.select();
  }

  private signalFor(part: DateInputPart) {
    return part === 'day' ? this.day : part === 'month' ? this.month : this.year;
  }

  private boxFor(part: DateInputPart): HTMLInputElement {
    const ref =
      part === 'day' ? this.dayBox() : part === 'month' ? this.monthBox() : this.yearBox();
    return ref.nativeElement;
  }

  private publish(): void {
    const day = this.day();
    const month = this.month();
    const year = this.year();
    const filled = [day, month, year].filter((part) => part !== '').length;
    let status: DateInputStatus = 'empty';
    let value = '';
    if (filled > 0 && (filled < 3 || year.length < 4)) {
      status = 'incomplete';
    } else if (filled === 3) {
      const iso = `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
      if (isIsoDate(iso)) {
        status = 'valid';
        value = iso;
      } else {
        status = 'invalid';
      }
    }
    this.lastValue = value;
    this.value.set(value);
    this.status.emit(status);
    this.missing.emit({
      parts: PARTS.filter((part) => this.signalFor(part)() === ''),
      shortYear: year.length > 0 && year.length < 4,
    });
  }
}
