import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { query, settle, type } from '../../testing/dom';
import { DateInput, type DateInputMissing, type DateInputStatus } from './date-input';

@Component({
  imports: [DateInput],
  template: `
    <app-date-input
      label="Date of birth"
      help="For example, 27 3 1990"
      autocompleteName="bday"
      [errors]="errors()"
      [disabled]="disabled()"
      [(value)]="value"
      (status)="statuses.push($event)"
      (missing)="missings.push($event)"
      (touched)="touched()"
    />
    <button type="button">Continue</button>
  `,
})
class Host {
  readonly value = signal('');
  readonly errors = signal<string[] | null>(null);
  readonly disabled = signal(false);
  readonly statuses: DateInputStatus[] = [];
  readonly missings: DateInputMissing[] = [];
  readonly touched = vi.fn();
}

/** Hosts this spec put in the document itself, taken out again after each test. */
const attached: HTMLElement[] = [];

async function render() {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  const host = fixture.nativeElement as HTMLElement;
  // The focus moves between the boxes only in the document.
  if (!host.isConnected) {
    document.body.append(host);
    attached.push(host);
  }
  await settle(fixture);
  return { fixture, host, component: fixture.componentInstance };
}

type View = Awaited<ReturnType<typeof render>>;

const box = (host: HTMLElement, part: 'day' | 'month' | 'year') =>
  query<HTMLInputElement>(host, `input.${part}`);

/** What the three boxes show, day, month and year. */
const shown = (host: HTMLElement) => [
  box(host, 'day').value,
  box(host, 'month').value,
  box(host, 'year').value,
];

async function typeDate(view: View, day: string, month: string, year: string) {
  type(view.host, 'input.day', day);
  type(view.host, 'input.month', month);
  type(view.host, 'input.year', year);
  await settle(view.fixture);
}

/**
 * Types `text` key by key wherever the focus is, as a phone's keyboard does: each character goes in at
 * the caret, replacing what is selected, the box hears an `insertText` input, and the page settles
 * before the next key.
 */
async function typeKeys(view: View, text: string) {
  for (const character of text) {
    const target = document.activeElement;
    if (!(target instanceof HTMLInputElement)) {
      throw new Error(`No box holds the focus for "${character}".`);
    }
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    target.value = target.value.slice(0, start) + character + target.value.slice(end);
    target.setSelectionRange(start + character.length, start + character.length);
    target.dispatchEvent(
      new InputEvent('input', { inputType: 'insertText', data: character, bubbles: true }),
    );
    await settle(view.fixture);
  }
}

/** Backspace in the box that holds the focus: one character fewer, heard as a deletion. */
async function deleteBack(view: View) {
  const target = document.activeElement as HTMLInputElement;
  target.value = target.value.slice(0, -1);
  target.dispatchEvent(
    new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }),
  );
  await settle(view.fixture);
}

/**
 * Pastes `text` into `target`. jsdom has no `ClipboardEvent`, so this is a cancelable paste event
 * carrying the clipboard's text; the event says whether the page kept the browser from inserting it.
 */
function paste(target: HTMLInputElement, text: string): Event {
  const event = Object.assign(new Event('paste', { cancelable: true, bubbles: true }), {
    clipboardData: { getData: () => text },
  });
  target.dispatchEvent(event);
  return event;
}

/** `ascii` with its digits written as an Arabic keyboard types them: "14" becomes "١٤". */
const arabicIndic = (ascii: string) =>
  ascii.replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));

describe('DateInput', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    attached.splice(0).forEach((host) => host.remove());
  });

  it('is one group named by its label, with a box each for the day, month and year', async () => {
    const { host } = await render();

    expect(query(host, 'legend').textContent).toBe('Date of birth');
    expect(Array.from(host.querySelectorAll('.part span')).map((part) => part.textContent)).toEqual(
      ['Day', 'Month', 'Year'],
    );
    expect(box(host, 'day').getAttribute('inputmode')).toBe('numeric');
    expect(box(host, 'day').getAttribute('autocomplete')).toBe('bday-day');
    expect(box(host, 'month').getAttribute('autocomplete')).toBe('bday-month');
    expect(box(host, 'year').getAttribute('autocomplete')).toBe('bday-year');
    expect(host.textContent).toContain('For example, 27 3 1990');
  });

  it('makes a real day of three boxes, with the month and day padded', async () => {
    const view = await render();

    await typeDate(view, '7', '3', '1990');

    expect(view.component.value()).toBe('1990-03-07');
    expect(view.component.statuses.at(-1)).toBe('valid');
  });

  it('keeps only digits and no more than a box can hold', async () => {
    const view = await render();

    type(view.host, 'input.day', 'a2b7c');
    type(view.host, 'input.year', '19x90y12');
    await settle(view.fixture);

    expect(box(view.host, 'day').value).toBe('27');
    expect(box(view.host, 'year').value).toBe('1990');
  });

  it('says a date is incomplete while a part is missing or the year is short, and gives no value', async () => {
    const view = await render();

    type(view.host, 'input.day', '27');
    await settle(view.fixture);
    expect(view.component.statuses.at(-1)).toBe('incomplete');
    expect(view.component.value()).toBe('');

    await typeDate(view, '27', '3', '90');
    expect(view.component.statuses.at(-1)).toBe('incomplete');
    expect(view.component.value()).toBe('');
  });

  it('says a day that does not exist is invalid, and gives no value', async () => {
    const view = await render();

    await typeDate(view, '31', '2', '1990');

    expect(view.component.statuses.at(-1)).toBe('invalid');
    expect(view.component.value()).toBe('');
    await typeDate(view, '29', '2', '1992');
    expect(view.component.value()).toBe('1992-02-29');
  });

  it('is empty again when every box is cleared', async () => {
    const view = await render();
    await typeDate(view, '27', '3', '1990');

    await typeDate(view, '', '', '');

    expect(view.component.statuses.at(-1)).toBe('empty');
    expect(view.component.value()).toBe('');
  });

  it('fills the boxes from a value set outside, and typing a part does not erase the others', async () => {
    const view = await render();

    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    expect([
      box(view.host, 'day').value,
      box(view.host, 'month').value,
      box(view.host, 'year').value,
    ]).toEqual(['27', '3', '1988']);

    type(view.host, 'input.day', '');
    await settle(view.fixture);
    expect(view.component.statuses.at(-1)).toBe('incomplete');
    expect(box(view.host, 'month').value).toBe('3');
    expect(box(view.host, 'year').value).toBe('1988');
  });

  it('names what is wrong on every box and points them at the message', async () => {
    const view = await render();
    view.component.errors.set(['That day does not exist.']);
    await settle(view.fixture);

    for (const part of ['day', 'month', 'year'] as const) {
      expect(box(view.host, part).getAttribute('aria-invalid')).toBe('true');
      const described = box(view.host, part)
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => view.host.querySelector(`#${id}`)?.textContent?.trim());
      expect(described).toEqual(['For example, 27 3 1990', 'That day does not exist.']);
    }
  });

  it('tells the page when a box is left, and can be disabled', async () => {
    const view = await render();

    box(view.host, 'month').dispatchEvent(new Event('blur'));
    expect(view.component.touched).toHaveBeenCalledTimes(1);

    view.component.disabled.set(true);
    await settle(view.fixture);
    expect(box(view.host, 'year').disabled).toBe(true);
  });

  // Trainee fix plan CX07a: any script's digits, moving on, a pasted date spread, the part named.

  it.each([
    ['Arabic-Indic', '١٤'],
    ['Persian', '۱۴'],
    ['full-width', '１４'],
  ])('shows %s digits typed into Day as 14', async (_script, digits) => {
    const view = await render();
    box(view.host, 'day').focus();

    await typeKeys(view, digits);

    expect(box(view.host, 'day').value).toBe('14');
    expect(document.activeElement).toBe(box(view.host, 'month'));
  });

  it('shows another script’s digits filled in by the browser as 0 to 9', async () => {
    const view = await render();

    await typeDate(view, '١٤', '۳', '１９９６');

    expect(shown(view.host)).toEqual(['14', '3', '1996']);
    expect(view.component.value()).toBe('1996-03-14');
  });

  it('drops a letter at once, so a box shows only what it keeps', async () => {
    const view = await render();
    box(view.host, 'day').focus();

    await typeKeys(view, 'M');
    expect(box(view.host, 'day').value).toBe('');
    await typeKeys(view, 'a');
    expect(box(view.host, 'day').value).toBe('');
    await typeKeys(view, '1x');

    expect(box(view.host, 'day').value).toBe('1');
    expect(document.activeElement).toBe(box(view.host, 'day'));
  });

  it('moves on to Month once Day holds two digits, and to Year once Month does', async () => {
    const view = await render();
    box(view.host, 'day').focus();

    await typeKeys(view, '12');
    expect(document.activeElement).toBe(box(view.host, 'month'));
    await typeKeys(view, '11');

    expect(document.activeElement).toBe(box(view.host, 'year'));
    expect(shown(view.host)).toEqual(['12', '11', '']);
  });

  it.each(['4', '5', '6', '7', '8', '9'])(
    'moves on from Day at a first digit of %s, which starts no longer day',
    async (digit) => {
      const view = await render();
      box(view.host, 'day').focus();

      await typeKeys(view, digit);

      expect(box(view.host, 'day').value).toBe(digit);
      expect(document.activeElement).toBe(box(view.host, 'month'));
    },
  );

  it.each(['0', '1', '2', '3'])(
    'waits in Day after a first digit of %s, which may start a longer day',
    async (digit) => {
      const view = await render();
      box(view.host, 'day').focus();

      await typeKeys(view, digit);

      expect(box(view.host, 'day').value).toBe(digit);
      expect(document.activeElement).toBe(box(view.host, 'day'));
    },
  );

  it.each(['2', '3', '4', '5', '6', '7', '8', '9'])(
    'moves on from Month at a first digit of %s, which starts no longer month',
    async (digit) => {
      const view = await render();
      box(view.host, 'month').focus();

      await typeKeys(view, digit);

      expect(box(view.host, 'month').value).toBe(digit);
      expect(document.activeElement).toBe(box(view.host, 'year'));
    },
  );

  it.each(['0', '1'])(
    'waits in Month after a first digit of %s, which may start a longer month',
    async (digit) => {
      const view = await render();
      box(view.host, 'month').focus();

      await typeKeys(view, digit);

      expect(box(view.host, 'month').value).toBe(digit);
      expect(document.activeElement).toBe(box(view.host, 'month'));
    },
  );

  it.each([' ', '/', '.', '-'])(
    'moves on from Day and Month at %j after one digit, keeping that digit as typed',
    async (separator) => {
      const view = await render();
      box(view.host, 'day').focus();

      await typeKeys(view, `1${separator}`);
      expect(document.activeElement).toBe(box(view.host, 'month'));
      await typeKeys(view, `1${separator}`);

      expect(document.activeElement).toBe(box(view.host, 'year'));
      expect(shown(view.host)).toEqual(['1', '1', '']);
    },
  );

  it.each([' ', '/', '.', '-'])('does nothing at %j in an empty box', async (separator) => {
    const view = await render();

    box(view.host, 'day').focus();
    await typeKeys(view, separator);
    expect(box(view.host, 'day').value).toBe('');
    expect(document.activeElement).toBe(box(view.host, 'day'));

    box(view.host, 'month').focus();
    await typeKeys(view, separator);
    expect(box(view.host, 'month').value).toBe('');
    expect(document.activeElement).toBe(box(view.host, 'month'));
  });

  it('sends a digit that cannot follow the one in Day on into Month', async () => {
    const view = await render();
    box(view.host, 'day').focus();

    await typeKeys(view, '35');

    expect(shown(view.host)).toEqual(['3', '5', '']);
    expect(document.activeElement).toBe(box(view.host, 'year'));
  });

  it('sends a digit that cannot follow the one in Month on into Year, the caret after it', async () => {
    const view = await render();
    box(view.host, 'month').focus();

    await typeKeys(view, '13');

    expect(shown(view.host)).toEqual(['', '1', '3']);
    const year = box(view.host, 'year');
    expect(document.activeElement).toBe(year);
    expect([year.selectionStart, year.selectionEnd]).toEqual([1, 1]);
  });

  it('sends a digit typed into a full Day on into Month', async () => {
    const view = await render();
    box(view.host, 'day').focus();
    await typeKeys(view, '14');

    box(view.host, 'day').focus();
    box(view.host, 'day').setSelectionRange(2, 2);
    await typeKeys(view, '5');

    expect(shown(view.host)).toEqual(['14', '5', '']);
    expect(document.activeElement).toBe(box(view.host, 'year'));
  });

  it('keeps four digits in Year and drops anything else typed there', async () => {
    const view = await render();
    box(view.host, 'year').focus();

    await typeKeys(view, '19/9 0-5');

    expect(box(view.host, 'year').value).toBe('1990');
    expect(document.activeElement).toBe(box(view.host, 'year'));
  });

  it.each([
    ['27 3 1990', ['27', '3', '1990'], '1990-03-27'],
    ['1431996', ['14', '3', '1996'], '1996-03-14'],
    ['09052004', ['09', '05', '2004'], '2004-05-09'],
    ['14 3 1996', ['14', '3', '1996'], '1996-03-14'],
  ])(
    'lands %j typed straight through as typed, the focus ending in Year',
    async (typed, boxes, value) => {
      const view = await render();
      box(view.host, 'day').focus();

      await typeKeys(view, typed);

      expect(shown(view.host)).toEqual(boxes);
      expect(view.component.value()).toBe(value);
      expect(view.component.statuses.at(-1)).toBe('valid');
      expect(document.activeElement).toBe(box(view.host, 'year'));
    },
  );

  it.each([
    ['27 3 1990', ['27', '3', '1990'], '1990-03-27'],
    ['09052004', ['09', '05', '2004'], '2004-05-09'],
  ])(
    'lands %j typed straight through in Arabic-Indic digits, shown as 0 to 9',
    async (typed, boxes, value) => {
      const view = await render();
      box(view.host, 'day').focus();

      await typeKeys(view, arabicIndic(typed));

      expect(shown(view.host)).toEqual(boxes);
      expect(view.component.value()).toBe(value);
      expect(document.activeElement).toBe(box(view.host, 'year'));
    },
  );

  it('moves on to a box that holds digits with them selected, so the next digit replaces them', async () => {
    const view = await render();
    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    const day = box(view.host, 'day');
    day.focus();
    day.setSelectionRange(0, 2);

    await typeKeys(view, '14');

    const month = box(view.host, 'month');
    expect(document.activeElement).toBe(month);
    expect(month.value).toBe('3');
    expect([month.selectionStart, month.selectionEnd]).toEqual([0, 1]);
    await typeKeys(view, '5');
    expect(view.component.value()).toBe('1988-05-14');
    const year = box(view.host, 'year');
    expect(document.activeElement).toBe(year);
    expect([year.selectionStart, year.selectionEnd]).toEqual([0, 4]);
  });

  it('keeps the digits a move selected when a separator is typed over them', async () => {
    const view = await render();
    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    const day = box(view.host, 'day');
    day.focus();
    day.setSelectionRange(0, 2);

    await typeKeys(view, '14/');

    const month = box(view.host, 'month');
    expect(shown(view.host)).toEqual(['14', '3', '1988']);
    expect(document.activeElement).toBe(month);
    expect([month.selectionStart, month.selectionEnd]).toEqual([0, 1]);
    expect(view.component.value()).toBe('1988-03-14');
    await typeKeys(view, '3/');
    expect(box(view.host, 'year').value).toBe('1988');
    await typeKeys(view, '1990');
    expect(view.component.value()).toBe('1990-03-14');
  });

  it('lands a whole date typed with separators over a filled date as typed', async () => {
    const view = await render();
    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    const day = box(view.host, 'day');
    day.focus();
    day.setSelectionRange(0, 2);

    await typeKeys(view, '14/3/1996');

    expect(shown(view.host)).toEqual(['14', '3', '1996']);
    expect(view.component.value()).toBe('1996-03-14');
  });

  it('keeps a full Day when a digit is typed in front of it and sends only that digit on', async () => {
    const view = await render();
    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    const day = box(view.host, 'day');
    day.focus();
    day.setSelectionRange(0, 0);

    await typeKeys(view, '1');

    expect(shown(view.host)).toEqual(['27', '1', '1988']);
    expect(view.component.value()).not.toBe('1988-07-12');
    expect(document.activeElement).toBe(box(view.host, 'month'));
  });

  it('reads a digit typed in front of a one-digit Day as a day when the two make one', async () => {
    const view = await render();
    view.component.value.set('1988-03-05');
    await settle(view.fixture);
    const day = box(view.host, 'day');
    day.focus();
    day.setSelectionRange(0, 0);

    await typeKeys(view, '1');

    expect(shown(view.host)).toEqual(['15', '3', '1988']);
    expect(view.component.value()).toBe('1988-03-15');
  });

  it('keeps a full Year when a digit is typed in front of or inside it', async () => {
    const view = await render();
    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    const year = box(view.host, 'year');
    year.focus();
    year.setSelectionRange(0, 0);

    await typeKeys(view, '2');
    expect(year.value).toBe('1988');

    year.setSelectionRange(2, 2);
    await typeKeys(view, '5');
    expect(year.value).toBe('1988');
    expect(view.component.value()).toBe('1988-03-27');
  });

  it('stays in its box while deleting, even back to one digit or none', async () => {
    const view = await render();
    box(view.host, 'day').focus();
    await typeKeys(view, '2712');
    expect(document.activeElement).toBe(box(view.host, 'year'));

    box(view.host, 'month').focus();
    await deleteBack(view);
    expect(box(view.host, 'month').value).toBe('1');
    expect(document.activeElement).toBe(box(view.host, 'month'));
    await deleteBack(view);
    expect(box(view.host, 'month').value).toBe('');
    expect(document.activeElement).toBe(box(view.host, 'month'));

    box(view.host, 'day').focus();
    await deleteBack(view);
    expect(shown(view.host)).toEqual(['2', '', '']);
    expect(document.activeElement).toBe(box(view.host, 'day'));
    expect(view.component.statuses.at(-1)).toBe('incomplete');
  });

  it.each([
    ['an input that names no kind, as autofill sends', () => new Event('input')],
    [
      'a replacement',
      () => new InputEvent('input', { inputType: 'insertReplacementText', bubbles: true }),
    ],
  ])('fills only its own box from %s, and never moves', async (_kind, event) => {
    const view = await render();
    const day = box(view.host, 'day');
    day.focus();

    day.value = '1431996';
    day.dispatchEvent(event());
    await settle(view.fixture);

    expect(shown(view.host)).toEqual(['14', '', '']);
    expect(document.activeElement).toBe(day);

    const year = box(view.host, 'year');
    year.value = '1996';
    year.dispatchEvent(event());
    await settle(view.fixture);
    expect(shown(view.host)).toEqual(['14', '', '1996']);
    expect(document.activeElement).toBe(day);
  });

  it.each([
    ['14 3 1996', 'day'],
    ['14/03/1996', 'day'],
    ['14.3.1996', 'day'],
    ['14-3-1996', 'day'],
    ['14031996', 'day'],
    [arabicIndic('14/03/1996'), 'day'],
    ['14/03/1996', 'month'],
    ['14031996', 'year'],
  ] as const)('spreads %j pasted into %s across the three boxes, day first', async (text, part) => {
    const view = await render();
    box(view.host, part).focus();

    const event = paste(box(view.host, part), text);
    await settle(view.fixture);

    expect(event.defaultPrevented).toBe(true);
    expect(shown(view.host)).toEqual(['14', '3', '1996']);
    expect(view.component.value()).toBe('1996-03-14');
    const year = box(view.host, 'year');
    expect(document.activeElement).toBe(year);
    expect([year.selectionStart, year.selectionEnd]).toEqual([4, 4]);
  });

  it('reads a pasted text that is not a whole date as typed', async () => {
    const view = await render();
    const day = box(view.host, 'day');
    day.focus();

    const event = paste(day, '27 3');
    expect(event.defaultPrevented).toBe(false);
    // The browser then inserts the text and says so.
    day.value = '27 3';
    day.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
    await settle(view.fixture);

    expect(shown(view.host)).toEqual(['27', '3', '']);
    expect(document.activeElement).toBe(box(view.host, 'year'));
  });

  it('waits for a keyboard that composes its digits, then reads them as typed', async () => {
    const view = await render();
    const day = box(view.host, 'day');
    day.focus();

    day.value = '١٤';
    day.dispatchEvent(
      new InputEvent('input', {
        inputType: 'insertCompositionText',
        isComposing: true,
        bubbles: true,
      }),
    );
    await settle(view.fixture);
    expect(view.component.statuses).toEqual([]);
    expect(document.activeElement).toBe(day);

    day.dispatchEvent(new CompositionEvent('compositionend', { data: '١٤' }));
    await settle(view.fixture);
    expect(day.value).toBe('14');
    expect(document.activeElement).toBe(box(view.host, 'month'));
  });

  it('says which boxes are empty and whether the year is short, with every status', async () => {
    const view = await render();

    type(view.host, 'input.day', '14');
    await settle(view.fixture);
    expect(view.component.missings.at(-1)).toEqual({ parts: ['month', 'year'], shortYear: false });

    await typeDate(view, '14', '3', '19');
    expect(view.component.missings.at(-1)).toEqual({ parts: [], shortYear: true });

    await typeDate(view, '', '3', '19');
    expect(view.component.missings.at(-1)).toEqual({ parts: ['day'], shortYear: true });

    await typeDate(view, '14', '', '1996');
    expect(view.component.missings.at(-1)).toEqual({ parts: ['month'], shortYear: false });

    await typeDate(view, '14', '3', '1996');
    expect(view.component.missings.at(-1)).toEqual({ parts: [], shortYear: false });
    expect(view.component.missings).toHaveLength(view.component.statuses.length);
  });

  it('names every part when the boxes are cleared or emptied from outside, and none for a day set outside', async () => {
    const view = await render();
    const all = { parts: ['day', 'month', 'year'], shortYear: false };

    await typeDate(view, '27', '3', '1990');
    await typeDate(view, '', '', '');
    expect(view.component.missings.at(-1)).toEqual(all);

    view.component.value.set('1988-03-27');
    await settle(view.fixture);
    expect(view.component.missings.at(-1)).toEqual({ parts: [], shortYear: false });

    view.component.value.set('');
    await settle(view.fixture);
    expect(view.component.missings.at(-1)).toEqual(all);
    expect(view.component.missings).toHaveLength(view.component.statuses.length);
  });

  it('tells the page the date was left only when the focus leaves its three boxes', async () => {
    const view = await render();
    const [day, month, year] = (['day', 'month', 'year'] as const).map((part) =>
      box(view.host, part),
    );

    day.focus();
    month.focus();
    year.focus();
    month.focus();
    day.focus();
    await typeKeys(view, '35');
    expect(document.activeElement).toBe(year);
    expect(view.component.touched).not.toHaveBeenCalled();

    query<HTMLButtonElement>(view.host, 'button').focus();
    await settle(view.fixture);
    expect(view.component.touched).toHaveBeenCalledTimes(1);
  });
});
