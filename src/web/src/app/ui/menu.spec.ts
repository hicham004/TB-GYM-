import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { query, settle } from '../../testing/dom';
import type { IconName } from './icon';
import { UiMenu, type UiMenuItem } from './menu';

const WEEK: UiMenuItem[] = [
  { label: 'Rename week', action: 'rename' },
  { label: 'Copy to next week', hint: 'Every session and its sets', action: 'copy' },
  { label: 'Move week', hint: 'Finish the open workout first', action: 'move', disabled: true },
  { label: 'Delete week', action: 'delete', danger: true },
];

@Component({
  imports: [UiMenu],
  template: `
    <div class="row" [attr.dir]="dir()" [attr.data-mode]="mode()">
      <app-menu
        [label]="label()"
        [items]="items()"
        [icon]="icon()"
        [align]="align()"
        [variant]="variant()"
        [size]="size()"
        [selected]="selected()"
        [disabled]="disabled()"
        [busy]="busy()"
        [current]="current()"
        (chosen)="chosen($event)"
      />
      <button type="button" id="after">After</button>
    </div>
  `,
})
class Host {
  readonly label = signal('More for week 2');
  readonly items = signal<readonly UiMenuItem[]>(WEEK);
  readonly icon = signal<IconName | null>(null);
  readonly align = signal<'start' | 'end'>('end');
  readonly variant = signal<'button' | 'chip'>('button');
  readonly size = signal<'default' | 'touch'>('default');
  readonly selected = signal(false);
  readonly disabled = signal(false);
  readonly busy = signal(false);
  readonly current = signal<string | null>(null);
  readonly dir = signal<'ltr' | 'rtl' | null>(null);
  readonly mode = signal<'dark' | null>(null);
  readonly menu = viewChild.required(UiMenu);
  /** Each choice the page heard, with where focus was when it heard it. */
  readonly heard: { action: string; focus: Element | null }[] = [];

  chosen(action: string): void {
    this.heard.push({ action, focus: document.activeElement });
  }
}

async function render(setup: (host: Host) => void = () => undefined) {
  await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  setup(fixture.componentInstance);
  await settle(fixture);
  const element = fixture.nativeElement as HTMLElement;
  // What a sheet around the menu would hear: any key the menu lets through.
  const outer = vi.fn<(event: KeyboardEvent) => void>();
  query<HTMLElement>(element, '.row').addEventListener('keydown', outer);
  return { fixture, element, host: fixture.componentInstance, outer };
}

type Rendered = Awaited<ReturnType<typeof render>>;

const trigger = (element: HTMLElement) =>
  query<HTMLButtonElement>(element, 'app-menu .menu > button');
/** The overlay pane the open list is drawn in: beside the button in a browser, in the body here. */
const pane = () => document.querySelector<HTMLElement>('.tb-menu-pane');
// The list, found as a person's assistive technology finds it: through the button it belongs to.
const list = (element: HTMLElement) =>
  document.getElementById(trigger(element).getAttribute('aria-controls')!);
const items = (element: HTMLElement) =>
  Array.from(list(element)?.querySelectorAll<HTMLButtonElement>('.item') ?? []);
const item = (element: HTMLElement, label: string) => {
  const found = items(element).find(
    (candidate) => candidate.querySelector('.item-title')?.textContent?.trim() === label,
  );
  if (!found) throw new Error(`No menu item "${label}".`);
  return found;
};
const words = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();

async function open({ fixture, element }: Rendered): Promise<void> {
  trigger(element).click();
  await settle(fixture);
}

async function key({ fixture }: Rendered, name: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  await settle(fixture);
  return event;
}

describe('UiMenu', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('is a button named by its words that says whether its list is open and which list it opens', async () => {
    const view = await render();
    const button = trigger(view.element);

    expect(words(button)).toBe('More for week 2');
    expect(button.type).toBe('button');
    expect(button.classList).toContain('tb-button--outlined');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(list(view.element)).toBeNull();

    await open(view);

    const opened = list(view.element)!;
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(opened.id);
    expect(items(view.element).map((choice) => words(choice.querySelector('.item-title')))).toEqual(
      ['Rename week', 'Copy to next week', 'Move week', 'Delete week'],
    );
  });

  it('with an icon shows only the glyph and takes its label as its name', async () => {
    const view = await render((host) => host.icon.set('more'));
    const button = trigger(view.element);

    expect(button.getAttribute('aria-label')).toBe('More for week 2');
    expect(words(button)).toBe('');
    expect(button.querySelector('app-icon')).not.toBeNull();
    expect(button.classList).toContain('tb-icon-button');
    expect(button.classList).not.toContain('trigger-touch');
    expect(getComputedStyle(button).blockSize).toBe('2.25rem');
  });

  it('draws the 44 px icon button a client’s thumb needs when asked', async () => {
    const view = await render((host) => {
      host.icon.set('more');
      host.size.set('touch');
    });

    expect(trigger(view.element).classList).toContain('trigger-touch');
    expect(getComputedStyle(trigger(view.element)).blockSize).toBe('2.75rem');
    expect(getComputedStyle(trigger(view.element)).inlineSize).toBe('2.75rem');
  });

  it('draws a filter chip, filled while its filter is on', async () => {
    const view = await render((host) => host.variant.set('chip'));
    const button = trigger(view.element);

    expect(button.classList).toContain('chip');
    expect(button.classList).not.toContain('tb-button');
    expect(button.classList).not.toContain('selected');

    view.host.selected.set(true);
    await settle(view.fixture);
    expect(button.classList).toContain('selected');
  });

  it('draws a 44 px chip with 44 px choices for a client’s thumb when asked (notes plan N9b4)', async () => {
    const view = await render((host) => {
      host.variant.set('chip');
      host.size.set('touch');
    });
    const button = trigger(view.element);

    expect(button.classList).toContain('chip');
    expect(button.classList).toContain('chip-touch');
    expect(getComputedStyle(button).minBlockSize).toBe('2.75rem');
    // A long choice wraps inside the chip on a phone at 200% text, never past the screen's edge.
    expect(getComputedStyle(button).maxInlineSize).toBe('100%');

    await open(view);
    expect(list(view.element)?.classList).toContain('panel-touch');
    expect(items(view.element).map((choice) => getComputedStyle(choice).minBlockSize)).toEqual([
      '2.75rem',
      '2.75rem',
      '2.75rem',
      '2.75rem',
    ]);
  });

  it('keeps a chip and its choices at their own size without touch', async () => {
    const view = await render((host) => host.variant.set('chip'));
    const button = trigger(view.element);

    expect(button.classList).not.toContain('chip-touch');
    expect(getComputedStyle(button).minBlockSize).toBe('2.5rem');
    expect(getComputedStyle(button).maxInlineSize).not.toBe('100%');
    await open(view);
    expect(list(view.element)?.classList).not.toContain('panel-touch');
    expect(getComputedStyle(items(view.element)[0]).minBlockSize).toBe('2.5rem');
  });

  it('makes touch an icon button’s size alone, never a chip’s', async () => {
    const view = await render((host) => {
      host.icon.set('more');
      host.size.set('touch');
    });

    expect(trigger(view.element).classList).not.toContain('chip-touch');
    await open(view);
    expect(list(view.element)?.classList).not.toContain('panel-touch');
    expect(getComputedStyle(items(view.element)[0]).minBlockSize).toBe('2.5rem');
  });

  it('opens with focus on the first choice; the arrows wrap round, Home and End go to either end', async () => {
    const view = await render();
    await open(view);
    const [rename, copy, move, remove] = items(view.element);
    expect(document.activeElement).toBe(rename);

    const down = await key(view, 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(copy);
    await key(view, 'ArrowDown');
    // A choice that is not available can still be reached, so its hint can be read.
    expect(document.activeElement).toBe(move);
    await key(view, 'ArrowUp');
    await key(view, 'ArrowUp');
    expect(document.activeElement).toBe(rename);
    await key(view, 'ArrowUp');
    expect(document.activeElement).toBe(remove);
    await key(view, 'ArrowDown');
    expect(document.activeElement).toBe(rename);
    await key(view, 'End');
    expect(document.activeElement).toBe(remove);
    await key(view, 'Home');
    expect(document.activeElement).toBe(rename);
    expect(list(view.element)).not.toBeNull();
  });

  it('leaves other keys alone', async () => {
    const view = await render();
    await open(view);

    const tab = await key(view, 'Tab');
    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(items(view.element)[0]);
  });

  it('closes on Escape, gives focus back to its button and keeps that Escape from the sheet around it', async () => {
    const view = await render();
    await open(view);
    await key(view, 'ArrowDown');

    await key(view, 'Escape');

    expect(list(view.element)).toBeNull();
    expect(trigger(view.element).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger(view.element));
    expect(view.outer).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));

    // Closed, an Escape is the sheet's again.
    await key(view, 'Escape');
    expect(view.outer).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
  });

  it('closes when focus leaves it, and stays open while focus moves between its choices', async () => {
    const view = await render();
    await open(view);
    const [rename, copy] = items(view.element);

    rename.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: copy }));
    await settle(view.fixture);
    expect(list(view.element)).not.toBeNull();

    copy.dispatchEvent(
      new FocusEvent('focusout', {
        bubbles: true,
        relatedTarget: query(view.element, '#after'),
      }),
    );
    await settle(view.fixture);
    expect(list(view.element)).toBeNull();
    expect(view.host.heard).toEqual([]);
  });

  it('closes on a choice and puts focus back on its button before the page hears which', async () => {
    const view = await render();
    await open(view);

    item(view.element, 'Copy to next week').click();
    await settle(view.fixture);

    expect(view.host.heard).toEqual([{ action: 'copy', focus: trigger(view.element) }]);
    expect(list(view.element)).toBeNull();
    expect(document.activeElement).toBe(trigger(view.element));
  });

  it('makes an outside page a real link that opens in a new tab, and closes as it is followed', async () => {
    const view = await render((host) =>
      host.items.set([
        {
          label: 'Watch on YouTube',
          hint: 'Opens in a new tab',
          action: 'watch',
          href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        },
        ...WEEK,
      ]),
    );
    await open(view);
    const watch = item(view.element, 'Watch on YouTube');

    expect(watch.tagName).toBe('A');
    expect(watch.getAttribute('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(watch.getAttribute('target')).toBe('_blank');
    expect(watch.getAttribute('rel')).toBe('noopener noreferrer');
    expect(words(watch.querySelector('.item-title'))).toBe('Watch on YouTube');
    expect(words(watch.querySelector('.item-hint'))).toBe('Opens in a new tab');
    expect(document.activeElement).toBe(watch);

    // The arrows go through it like any choice; jsdom follows no link, so the press is the browser's.
    await key(view, 'ArrowDown');
    expect(document.activeElement).toBe(item(view.element, 'Rename week'));
    await key(view, 'ArrowUp');
    watch.addEventListener('click', (event) => event.preventDefault());
    watch.click();
    await settle(view.fixture);

    expect(view.host.heard).toEqual([{ action: 'watch', focus: trigger(view.element) }]);
    expect(list(view.element)).toBeNull();
  });

  it('says why a choice is not available, and choosing it does nothing', async () => {
    const view = await render();
    await open(view);
    const move = item(view.element, 'Move week');

    expect(move.getAttribute('aria-disabled')).toBe('true');
    expect(words(move.querySelector('.item-hint'))).toBe('Finish the open workout first');
    move.click();
    await settle(view.fixture);

    expect(view.host.heard).toEqual([]);
    expect(list(view.element)).not.toBeNull();
  });

  it('shows a hint under a name only where one is given, and draws a removal in the danger colour', async () => {
    const view = await render();
    await open(view);

    expect(words(item(view.element, 'Copy to next week').querySelector('.item-hint'))).toBe(
      'Every session and its sets',
    );
    expect(item(view.element, 'Rename week').querySelector('.item-hint')).toBeNull();
    expect(item(view.element, 'Delete week').classList).toContain('danger');
    expect(item(view.element, 'Rename week').classList).not.toContain('danger');
  });

  it('marks the choice in effect', async () => {
    const view = await render((host) => host.current.set('copy'));
    await open(view);

    expect(item(view.element, 'Copy to next week').getAttribute('aria-current')).toBe('true');
    expect(item(view.element, 'Copy to next week').classList).toContain('current');
    expect(item(view.element, 'Rename week').hasAttribute('aria-current')).toBe(false);
  });

  it('cannot be opened while its button is disabled', async () => {
    const view = await render((host) => host.disabled.set(true));

    expect(trigger(view.element).disabled).toBe(true);
    trigger(view.element).click();
    await settle(view.fixture);

    expect(list(view.element)).toBeNull();
  });

  it('while a chosen change is saved, turns, says it is unavailable, opens nothing and keeps focus (CX14b)', async () => {
    const view = await render((host) => {
      host.icon.set('more');
      host.busy.set(true);
    });
    const button = trigger(view.element);
    button.focus();

    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.classList).toContain('tb-icon-button--loading');
    button.click();
    await settle(view.fixture);
    expect(list(view.element)).toBeNull();
    expect(document.activeElement).toBe(button);

    view.host.busy.set(false);
    await settle(view.fixture);
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.classList).not.toContain('tb-icon-button--loading');
    button.click();
    await settle(view.fixture);
    expect(list(view.element)).not.toBeNull();
  });

  it('closes again on a second press of its button', async () => {
    const view = await render();
    await open(view);
    await open(view);

    expect(list(view.element)).toBeNull();
    expect(trigger(view.element).getAttribute('aria-expanded')).toBe('false');
  });

  it('tells its page whether it is open, and closes for the page as Escape does, nothing chosen (CX05b)', async () => {
    const view = await render();
    const menu = view.host.menu();
    expect(menu.isOpen()).toBe(false);

    await open(view);
    expect(menu.isOpen()).toBe(true);

    expect(menu.dismiss()).toBe(true);
    await settle(view.fixture);
    expect(menu.isOpen()).toBe(false);
    expect(list(view.element)).toBeNull();
    expect(pane()).toBeNull();
    expect(trigger(view.element).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger(view.element));
    expect(view.host.heard).toEqual([]);
  });

  it('does nothing when asked to close while it is closed, and leaves focus where it is', async () => {
    const view = await render();
    const after = query<HTMLButtonElement>(view.element, '#after');
    after.focus();

    expect(view.host.menu().dismiss()).toBe(false);
    expect(document.activeElement).toBe(after);
  });

  it('puts focus back on its button when the page asks, after the choice removed what had focus', async () => {
    const view = await render();
    query<HTMLButtonElement>(view.element, '#after').focus();

    view.host.menu().focus();

    expect(document.activeElement).toBe(trigger(view.element));
  });

  it('draws its list in an overlay of its own, in the mode and direction of the row it sits in', async () => {
    const view = await render((host) => {
      host.dir.set('rtl');
      host.mode.set('dark');
    });
    await open(view);

    expect(pane()).not.toBeNull();
    expect(pane()!.contains(list(view.element))).toBe(true);
    expect(pane()!.dataset['mode']).toBe('dark');
    expect(pane()!.closest('[dir]')?.getAttribute('dir')).toBe('rtl');
  });

  it('closes on a press outside it, leaving focus where the press put it', async () => {
    const view = await render();
    await open(view);
    const after = query<HTMLButtonElement>(view.element, '#after');

    after.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    after.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle(view.fixture);

    expect(list(view.element)).toBeNull();
    expect(pane()).toBeNull();
    expect(trigger(view.element).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).not.toBe(trigger(view.element));
    expect(view.host.heard).toEqual([]);
  });

  it('closes once when taking its list away blurs the item that had focus, as Chrome does', async () => {
    // Chrome tells a removed element it lost focus; jsdom does not, so this does it the same way.
    const realRemove = Element.prototype.remove;
    vi.spyOn(Element.prototype, 'remove').mockImplementation(function (this: Element) {
      const focused = document.activeElement;
      if (focused && this.contains(focused)) {
        focused.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      }
      realRemove.call(this);
    });
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render();

    await open(view);
    await key(view, 'Escape');
    expect(list(view.element)).toBeNull();
    expect(document.activeElement).toBe(trigger(view.element));

    await open(view);
    item(view.element, 'Copy to next week').click();
    await settle(view.fixture);
    expect(list(view.element)).toBeNull();
    expect(view.host.heard.map((choice) => choice.action)).toEqual(['copy']);

    // Pressed outside, the list goes with nothing else to do.
    await open(view);
    query<HTMLButtonElement>(view.element, '#after').dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await settle(view.fixture);
    expect(pane()).toBeNull();
    expect(reported).not.toHaveBeenCalled();
  });

  it('takes its list away with it when the page removes it while open', async () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await render();
    await open(view);

    view.fixture.destroy();

    expect(pane()).toBeNull();
    expect(reported).not.toHaveBeenCalled();
  });

  describe('where the list opens', () => {
    const realBox = Element.prototype.getBoundingClientRect;

    /** A phone screen 390 × 844, the button at `button`, and a list 200 × 160 once drawn. */
    function screenWith(button: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>): void {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(844);
      // The overlay measures the window without its scrollbars, as the page's own width and height.
      const page = (size: number) =>
        function (this: Element) {
          return this === document.documentElement ? size : 0;
        };
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(page(390));
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(page(844));
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const box = (rect: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>) =>
          ({
            ...rect,
            x: rect.left,
            y: rect.top,
            width: rect.right - rect.left,
            height: rect.bottom - rect.top,
          }) as DOMRect;
        if (this.matches('app-menu .menu > button')) return box(button);
        if (this.classList.contains('tb-menu-pane')) {
          return box({ top: 0, left: 0, right: 200, bottom: 160 });
        }
        return realBox.call(this);
      });
    }

    const placed = () =>
      Array.from(pane()!.classList).find((name) => name.startsWith('tb-menu-pane--'));

    it('opens below, lined up with the button’s end, or its start when asked', async () => {
      screenWith({ top: 100, bottom: 136, left: 300, right: 336 });
      const view = await render();
      await open(view);
      expect(placed()).toBe('tb-menu-pane--below-end');
      await open(view);

      view.host.align.set('start');
      await settle(view.fixture);
      screenWith({ top: 100, bottom: 136, left: 24, right: 60 });
      await open(view);
      expect(placed()).toBe('tb-menu-pane--below-start');
    });

    it('lines up with the button’s other edge when its own would run off the screen', async () => {
      screenWith({ top: 100, bottom: 136, left: 16, right: 52 });
      const view = await render();
      await open(view);

      expect(placed()).toBe('tb-menu-pane--below-start');
    });

    it('opens above the button when there is no room below it', async () => {
      screenWith({ top: 760, bottom: 796, left: 300, right: 336 });
      const view = await render();
      await open(view);
      expect(placed()).toBe('tb-menu-pane--above-end');
      await open(view);

      screenWith({ top: 760, bottom: 796, left: 16, right: 52 });
      await open(view);
      expect(placed()).toBe('tb-menu-pane--above-start');
    });

    it('reads its edges the other way round in a right-to-left row', async () => {
      // The end is the left edge there: lined up with it, the list would run off the right.
      screenWith({ top: 100, bottom: 136, left: 340, right: 376 });
      const view = await render((host) => host.dir.set('rtl'));
      await open(view);

      expect(placed()).toBe('tb-menu-pane--below-start');
    });

    it('closes once a scroll has carried its button out of sight, focus going back to it', async () => {
      screenWith({ top: 100, bottom: 136, left: 300, right: 336 });
      const view = await render();
      await open(view);
      expect(document.activeElement).toBe(items(view.element)[0]);

      screenWith({ top: -80, bottom: -44, left: 300, right: 336 });
      document.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await settle(view.fixture);

      expect(list(view.element)).toBeNull();
      expect(document.activeElement).toBe(trigger(view.element));
    });
  });
});
