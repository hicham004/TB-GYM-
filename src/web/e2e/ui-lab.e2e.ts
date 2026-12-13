import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import os from 'node:os';
import { chooseOption } from './kit-controls';
import { expect, expectNoHorizontalOverflow, mockSignedOut, test, waitForFonts } from './support';
import { expectWordsWhole } from './words-whole';

/**
 * Browser checks for the development-only UI lab: layout at phone, tablet and desktop widths in
 * both directions, keyboard focus, activation of disabled and loading controls, wrapping, text
 * enlargement and the automated accessibility scan. Screenshots use fixed fixtures and the bundled
 * fonts; the environment is recorded because baselines are only comparable on the same one.
 */
const ACCENT = 'rgb(21, 61, 51)';
const WIDTHS = [390, 1024, 1440] as const;
const DIRECTIONS = ['ltr', 'rtl'] as const;
const PRIMITIVES = '.tb-button, .tb-icon-button, .tb-control, .tb-checkbox-input';

async function openLab(
  page: Page,
  options: { width?: number; dir?: 'ltr' | 'rtl'; mode?: 'light' | 'dark' } = {},
) {
  await page.setViewportSize({ width: options.width ?? 1440, height: 900 });
  await mockSignedOut(page);
  const query = new URLSearchParams();
  if (options.dir === 'rtl') query.set('dir', 'rtl');
  if (options.mode) query.set('mode', options.mode);
  await page.goto(`/dev/ui-lab${query.size ? `?${query}` : ''}`);
  await expect(page.getByRole('heading', { level: 1, name: 'UI lab' })).toBeVisible();
  await waitForFonts(page);
}

for (const [width, dir] of [
  [390, 'rtl'],
  [1440, 'ltr'],
] as const) {
  test(`kit v2 at ${width}px ${dir} dark: every primitive, axe and visual`, async ({ page }) => {
    await openLab(page, { width, dir, mode: 'dark' });
    const kit = page.locator('.kit-section');
    for (const selector of [
      'app-card',
      'app-stat-tile',
      'app-avatar-stack',
      'app-status-pill',
      'app-empty-state',
      'app-skeleton',
      'app-progress-ring',
      'app-sparkline',
      'app-segmented-control',
      'app-tabs',
    ]) {
      expect(await kit.locator(selector).count(), selector).toBeGreaterThan(0);
    }
    await expectNoHorizontalOverflow(page);
    const scan = await new AxeBuilder({ page })
      .include('app-ui-lab')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);
    await expect(kit).toHaveScreenshot(`kit-${width}-${dir}-dark.png`);
  });
}

test('segmented choice and tabs work with pointer and keyboard in RTL', async ({ page }) => {
  await openLab(page, { width: 390, dir: 'rtl', mode: 'dark' });

  await page.getByRole('radio', { name: 'This month' }).click();
  await expect(page.getByRole('radio', { name: 'This month' })).toBeChecked();
  await expect(page.getByText('Selected period: month')).toBeVisible();

  const overview = page.getByRole('tab', { name: 'Overview' });
  const activity = page.getByRole('tab', { name: 'Activity' });
  await overview.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(activity).toBeFocused();
  await expect(activity).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Activity tells the story behind the numbers.')).toBeVisible();
});

test('dialog, sheet and toast keep their focus and announcement contracts', async ({ page }) => {
  await openLab(page, { width: 390, dir: 'rtl', mode: 'dark' });

  await page.getByRole('button', { name: 'Show toast' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Plan saved in this lab only.' });
  await expect(toast).toBeVisible();
  await expect(page.locator('.tb-toast')).toHaveScreenshot('toast-390-rtl-dark.png');
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(toast).toHaveCount(0);

  const dialogTrigger = page.getByRole('button', { name: 'Open dialog' });
  await dialogTrigger.click();
  const dialog = page.getByRole('dialog', { name: 'Plan changes' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Plan changes' })).toBeFocused();
  await expect(dialog).toHaveScreenshot('dialog-390-rtl-dark.png');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(dialogTrigger).toBeFocused();

  const sheetTrigger = page.getByRole('button', { name: 'Open sheet' });
  await sheetTrigger.click();
  const sheet = page.getByRole('dialog', { name: 'Quick actions' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveScreenshot('sheet-390-rtl-dark.png');
  await sheet.getByRole('button', { name: 'Close sheet' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(sheetTrigger).toBeFocused();
});

/** Where a modal's close button and title sit inside its header, and how much of the modal runs past the screen. */
function modalHeader(modal: Locator) {
  return modal.locator('.tb-modal__header').evaluate((header) => {
    const style = getComputedStyle(header);
    const box = header.getBoundingClientRect();
    const button = header.querySelector('button')!.getBoundingClientRect();
    const title = header.querySelector('.tb-modal__title')!.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    // The focus trap's anchors are hidden from sight on purpose, a pixel past the pane's edge.
    const outside = [
      ...header
        .closest('.tb-modal-pane')!
        .querySelectorAll(':not(.cdk-visually-hidden, .tb-visually-hidden)'),
    ].filter((element) => {
      const edges = element.getBoundingClientRect();
      return edges.width > 0 && (edges.left < -0.5 || edges.right > viewport + 0.5);
    });
    return {
      start: box.left + parseFloat(style.paddingLeft),
      end: box.right - parseFloat(style.paddingRight),
      button: { top: button.top, bottom: button.bottom, left: button.left, right: button.right },
      title: { top: title.top, width: title.width },
      outside: outside.map((element) => element.outerHTML.slice(0, 80)),
    };
  });
}

/** Axe on the open modal alone: the lab behind it is scanned by its own tests. */
async function expectModalAxeClean(page: Page) {
  const scan = await new AxeBuilder({ page })
    .include('.cdk-overlay-container')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(scan.violations.map((violation) => violation.id)).toEqual([]);
}

const MODALS = [
  ['Open dialog', 'Plan changes'],
  ['Open sheet', 'Quick actions'],
] as const;

// CX47c1: on a phone at 200% text the kit's title takes the header's whole width under the close button, which keeps
// a line of its own at the end, so no word of a title breaks inside itself; a laptop keeps the two side by side.
for (const [dir, mode] of [
  ['ltr', 'light'],
  ['ltr', 'dark'],
  ['rtl', 'dark'],
] as const) {
  test(`at 360px with 200% text, ${dir} ${mode}: a dialog’s and a sheet’s close button keeps a line of its own at the end, the title whole under it`, async ({
    page,
  }) => {
    await openLab(page, { width: 360, dir, mode });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    for (const [trigger, title] of MODALS) {
      const opener = page.getByRole('button', { name: trigger });
      await opener.click();
      const modal = page.getByRole('dialog', { name: title });
      const heading = modal.getByRole('heading', { name: title });
      await expect(heading).toBeFocused();

      const layout = await modalHeader(modal);
      expect(layout.button.bottom).toBeLessThanOrEqual(layout.title.top + 1);
      if (dir === 'ltr') expect(Math.abs(layout.button.right - layout.end)).toBeLessThanOrEqual(1);
      else expect(Math.abs(layout.button.left - layout.start)).toBeLessThanOrEqual(1);
      expect(Math.abs(layout.title.width - (layout.end - layout.start))).toBeLessThanOrEqual(1);
      expect(layout.outside).toEqual([]);
      await expectWordsWhole(heading);
      await expectModalAxeClean(page);
      await page.screenshot({
        path: test.info().outputPath(`cx47c1-${trigger.split(' ')[1]}-360-200-${dir}-${mode}.png`),
      });

      await page.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });
}

test('at 1440px with 200% text a dialog’s and a sheet’s close button stays beside the title, their tops level', async ({
  page,
}) => {
  await openLab(page, { width: 1440 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  for (const [trigger, title] of MODALS) {
    await page.getByRole('button', { name: trigger }).click();
    const modal = page.getByRole('dialog', { name: title });
    await expect(modal.getByRole('heading', { name: title })).toBeFocused();
    const layout = await modalHeader(modal);
    expect(Math.abs(layout.button.top - layout.title.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.button.right - layout.end)).toBeLessThanOrEqual(1);
    expect(layout.title.width).toBeLessThan(layout.end - layout.start - 44);
    await expectWordsWhole(modal.getByRole('heading', { name: title }));
    await page.screenshot({
      path: test.info().outputPath(`cx47c1-${trigger.split(' ')[1]}-1440-200.png`),
    });
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
  }
});

/** What the focused element looks like, for asserting a visible 3px accent ring at 2px. */
function focusedRing(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    return {
      name: element.getAttribute('aria-label') || element.id || element.textContent?.trim() || '',
      primitive: element.matches('.tb-button, .tb-icon-button, .tb-control, .tb-checkbox-input'),
      disabled: (element as HTMLButtonElement).disabled === true,
      insideLab: element.closest('app-ui-lab') !== null,
      outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
      offset: style.outlineOffset,
    };
  });
}

/** The element's box grown by the 5px focus reach (2px gap + 3px ring). */
async function ringBox(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('No box for the focused element.');
  return {
    top: box.y - 5,
    bottom: box.y + box.height + 5,
    left: box.x - 5,
    right: box.x + box.width + 5,
  };
}

/** The visible clip rectangle of a scroll container: its padding box. */
function clipBox(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const top = rect.top + parseFloat(style.borderTopWidth);
    const left = rect.left + parseFloat(style.borderLeftWidth);
    return { top, left, bottom: top + element.clientHeight, right: left + element.clientWidth };
  });
}

test('records the screenshot environment', async ({ browser }) => {
  const environment = `${browser.browserType().name()} ${browser.version()} · ${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`;
  test.info().annotations.push({ type: 'environment', description: environment });
  console.log(`Screenshot environment: ${environment}`);
});

/** The pickable week’s barbell’s letters: their boxes, rounded to the pixel. */
async function weekBarLetters(bar: Locator) {
  return bar.getByRole('button').evaluateAll((letters) =>
    letters.map((letter) => {
      const box = letter.getBoundingClientRect();
      return {
        left: Math.round(box.left),
        right: Math.round(box.right),
        top: Math.round(box.top),
        width: box.width,
        height: box.height,
      };
    }),
  );
}

test('the week’s barbell: seven letters in a line on a phone, wrapping at 200% text, one tab stop, axe in light and dark (CX13b)', async ({
  page,
}) => {
  await openLab(page, { width: 390 });
  const bar = page.locator('[data-week-bar="pickable"] app-week-bar');
  await expect(bar.getByRole('toolbar', { name: 'Which days suit you?' })).toBeVisible();
  await expect(bar.getByRole('button')).toHaveCount(7);

  // A 320 px phone's content box (288 px) holds seven at 40 px; a 390 px phone's (358 px) seven at 44 px.
  for (const [inside, size] of [
    [288, 40],
    [358, 44],
  ] as const) {
    await bar.evaluate((element, width) => {
      (element as HTMLElement).style.inlineSize = `${width}px`;
    }, inside);
    const letters = await weekBarLetters(bar);
    expect(new Set(letters.map((letter) => letter.top)).size, `${inside}px`).toBe(1);
    for (const letter of letters) {
      expect(letter.width, `${inside}px`).toBeGreaterThanOrEqual(size - 0.5);
      expect(letter.height, `${inside}px`).toBeGreaterThanOrEqual(43.5);
    }
    for (let index = 1; index < letters.length; index++) {
      expect(letters[index].left).toBeGreaterThanOrEqual(letters[index - 1].right);
    }
  }
  await bar.evaluate((element) => ((element as HTMLElement).style.inlineSize = ''));

  // One tab stop: the arrows move it, Space picks the day it is on and a pair arrives.
  const plates = bar.locator('.plate');
  await expect(plates).toHaveCount(2);
  await bar.getByRole('button', { name: 'Monday' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(bar.getByRole('button', { name: 'Thursday' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(bar.getByRole('button', { name: 'Thursday' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(plates).toHaveCount(4);
  await page.keyboard.press('Shift+Tab');
  await expect(bar.getByRole('button', { name: 'Thursday' })).not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(bar.getByRole('button', { name: 'Thursday' })).toBeFocused();

  const section = page.locator('[data-lab-week-bar]');
  const scan = async () =>
    (
      await new AxeBuilder({ page })
        .include('[data-lab-week-bar]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze()
    ).violations.map((violation) => violation.id);
  expect(await scan()).toEqual([]);
  await section.screenshot({ path: 'test-results/cx13b-week-bar-390.png' });

  // 200% text: the letters wrap onto more rows, none over another, nothing past the screen.
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect
    .poll(async () => new Set((await weekBarLetters(bar)).map((letter) => letter.top)).size)
    .toBeGreaterThan(1);
  const wrapped = await weekBarLetters(bar);
  for (const [index, letter] of wrapped.entries()) {
    for (const other of wrapped.slice(index + 1)) {
      const apart =
        other.left >= letter.right ||
        letter.left >= other.right ||
        other.top >= letter.top + letter.height - 0.5;
      expect(apart).toBe(true);
    }
  }
  await expectNoHorizontalOverflow(page);
  await section.screenshot({ path: 'test-results/cx13b-week-bar-390-200.png' });

  await openLab(page, { width: 390, mode: 'dark' });
  expect(await scan()).toEqual([]);
  await section.screenshot({ path: 'test-results/cx13b-week-bar-390-dark.png' });
});

for (const width of WIDTHS) {
  for (const dir of DIRECTIONS) {
    test(`at ${width}px ${dir}: no sideways scroll, no axe violations, stable rendering`, async ({
      page,
    }) => {
      await openLab(page, { width, dir });

      await expectNoHorizontalOverflow(page);
      const scan = await new AxeBuilder({ page })
        .include('app-ui-lab')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(
        scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      ).toEqual([]);
      await expect(page).toHaveScreenshot(`lab-${width}-${dir}.png`, { fullPage: true });
    });
  }
}

test('every tab stop in the lab shows the 3px accent ring and skips disabled controls', async ({
  page,
}) => {
  await openLab(page);
  await page.getByRole('heading', { level: 1, name: 'UI lab' }).click();

  const stops: Awaited<ReturnType<typeof focusedRing>>[] = [];
  for (let step = 0; step < 120; step++) {
    await page.keyboard.press('Tab');
    const ring = await focusedRing(page);
    if (!ring.insideLab) break;
    stops.push(ring);
  }

  expect(stops.length).toBeGreaterThan(30);
  expect(stops.filter((stop) => stop.disabled)).toEqual([]);
  expect(stops.map((stop) => stop.name)).not.toContain('lab-summary');
  for (const stop of stops.filter((candidate) => candidate.primitive)) {
    expect(stop.outline, stop.name).toBe(`solid 3px ${ACCENT}`);
    expect(stop.offset, stop.name).toBe('2px');
  }
});

for (const dir of DIRECTIONS) {
  test(`${dir}: focus rings at the first and last rows of a scroll region are not clipped`, async ({
    page,
  }) => {
    await openLab(page, { width: 390, dir });
    const region = page.getByRole('group', { name: 'Scrolling options' });
    const boxes = region.locator('input[type="checkbox"]');

    await page.getByRole('button', { name: 'End edge' }).focus();
    await page.keyboard.press('Tab');
    await expect(boxes.first()).toBeFocused();
    let clip = await clipBox(region);
    let ring = await ringBox(boxes.first());
    expect(ring.top).toBeGreaterThanOrEqual(clip.top);
    expect(ring.left).toBeGreaterThanOrEqual(clip.left);
    expect(ring.right).toBeLessThanOrEqual(clip.right);

    const count = await boxes.count();
    for (let index = 1; index < count; index++) await page.keyboard.press('Tab');
    await expect(boxes.last()).toBeFocused();
    clip = await clipBox(region);
    ring = await ringBox(boxes.last());
    expect(ring.bottom).toBeLessThanOrEqual(clip.bottom);
    expect(ring.left).toBeGreaterThanOrEqual(clip.left);
    expect(ring.right).toBeLessThanOrEqual(clip.right);
    // Centre the region so the shell's sticky top bar cannot overlap the capture.
    await region.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect(region).toHaveScreenshot(`edge-focus-last-${dir}.png`);
  });
}

test('a loading button ignores clicks, Enter and Space; a disabled one ignores clicks', async ({
  page,
}) => {
  await openLab(page);
  const demo = page.getByRole('button', { name: 'Save changes (loading demo)' });
  const log = page.locator('.lab-log');

  await demo.click();
  const saving = page.getByRole('button', { name: 'Saving…' });
  await expect(saving).toHaveAttribute('aria-disabled', 'true');
  await expect(saving).toBeFocused();
  const box = await saving.boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(log).toContainText('Save changes (loading demo): 1');

  await expect(page.getByRole('button', { name: 'Save changes (loading demo)' })).toBeEnabled();
  await expect(demo).not.toHaveAttribute('aria-disabled', 'true');

  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  const publishBox = await publish.boundingBox();
  await page.mouse.click(
    publishBox!.x + publishBox!.width / 2,
    publishBox!.y + publishBox!.height / 2,
  );
  await expect(log).not.toContainText('Publish');
});

test('Enter in a field cannot submit the form again while it is saving', async ({ page }) => {
  await openLab(page);
  const name = page.getByLabel('Exercise name');

  await name.fill('Barbell back squat');
  await chooseOption(page, 'Equipment', 'Barbell');
  await name.press('Enter');
  await expect(page.getByRole('button', { name: 'Saving…' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await name.press('Enter');
  await name.press('Enter');

  await expect(
    page.getByRole('status').filter({ hasText: 'Saved in this lab only' }),
  ).toBeVisible();
  await expect(page.locator('dt', { hasText: 'Saves started' }).locator('+ dd')).toHaveText('1');
});

test('reasons appear on leaving a field, and a refused submit focuses the summary', async ({
  page,
}) => {
  await openLab(page);
  const name = page.getByLabel('Exercise name');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');

  await name.focus();
  await page.keyboard.press('Tab');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  const describedBy = await name.getAttribute('aria-describedby');
  await expect(page.locator(`#${describedBy}`)).toHaveText('Enter a name for this exercise.');

  await page.getByRole('button', { name: 'Save exercise' }).click();
  const summary = page.locator('#lab-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Choose the equipment this exercise uses.');
});

test('wrapped checkbox labels keep the box on the first line; one-line rows stay centred', async ({
  page,
}) => {
  await openLab(page, { width: 390 });
  const measure = (label: string) =>
    page.locator('app-checkbox', { hasText: label }).evaluate((row) => {
      const box = row.querySelector('input')!.getBoundingClientRect();
      const text = row.querySelector('label')!.getBoundingClientRect();
      return { boxCentre: box.top + box.height / 2, rowTop: text.top, rowHeight: text.height };
    });

  const wrapped = await measure('Main lift: coaches may swap it');
  expect(wrapped.rowHeight).toBeGreaterThan(40);
  expect(Math.abs(wrapped.boxCentre - (wrapped.rowTop + 16))).toBeLessThanOrEqual(1);

  const single = await measure('Include in new programs');
  expect(single.rowHeight).toBe(32);
  expect(Math.abs(single.boxCentre - (single.rowTop + single.rowHeight / 2))).toBeLessThanOrEqual(
    1,
  );
});

test('long labels, help and multi-line errors wrap inside the field width', async ({ page }) => {
  await openLab(page, { width: 390 });
  const narrow = page.locator('app-field', { hasText: 'Minimum repetitions' });

  const layout = await narrow.evaluate((field) => {
    const label = field.querySelector('label')!;
    const error = field.querySelector('.tb-field__support--error')!;
    return {
      fieldWidth: field.getBoundingClientRect().width,
      errorWidth: error.getBoundingClientRect().width,
      labelLines: Math.round(label.getBoundingClientRect().height / 20),
      errorHeight: error.getBoundingClientRect().height,
      overflows: field.scrollWidth > field.clientWidth,
    };
  });

  expect(layout.labelLines).toBeGreaterThan(1);
  expect(layout.errorHeight).toBeGreaterThanOrEqual(32);
  expect(Math.abs(layout.errorWidth - layout.fieldWidth)).toBeLessThanOrEqual(1);
  expect(layout.overflows).toBe(false);
});

test('200% text reflows the lab at 390px without clipping any control', async ({ page }) => {
  await openLab(page, { width: 390 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  // Scoped to the lab: the legacy shell's public navigation (unchanged code, `.primary-button` is
  // nowrap) already overflows at 200% text on every route, /auth/sign-in included. That is
  // recorded as pre-existing shell work in docs/FRONTEND-DESIGN-SYSTEM.md, not hidden here.
  const outside = await page.locator('app-ui-lab').evaluate((lab) => {
    const viewport = document.documentElement.clientWidth;
    return Array.from(lab.querySelectorAll('*'))
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && (box.right > viewport + 0.5 || box.left < -0.5);
      })
      .map((element) => element.outerHTML.slice(0, 80));
  });
  expect(outside).toEqual([]);
  const clipped = await page.locator(PRIMITIVES).evaluateAll((elements) =>
    elements
      .filter((element) => {
        const style = getComputedStyle(element);
        const lineHeight = parseFloat(style.lineHeight);
        const box = element.getBoundingClientRect();
        const cropped =
          element.scrollHeight > element.clientHeight + 1 && !element.matches('textarea');
        const tooShort =
          element.matches('input:not([type="checkbox"]), select') && box.height < lineHeight;
        return cropped || tooShort;
      })
      .map((element) => element.outerHTML.slice(0, 80)),
  );
  expect(clipped).toEqual([]);
  expect(
    await page
      .getByLabel('Exercise name')
      .evaluate((input) => input.getBoundingClientRect().height),
  ).toBeGreaterThan(40);
});

test('the page reflows at 320px without sideways scrolling', async ({ page }) => {
  await openLab(page, { width: 320 });

  await expectNoHorizontalOverflow(page);
});

test('reduced motion stops the loading spinner', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await page.getByLabel('Hold the loading state').check();

  const animation = await page
    .locator('.tb-button--loading')
    .first()
    .evaluate((button) => getComputedStyle(button, '::before').animationName);
  expect(animation).toBe('none');
});

test('forced colours keep the select’s chevron and hand the checkbox back to the platform', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openLab(page);

  // The kit select's chevron is an icon in the text colour, so forced colours keep it (audit A14a).
  const drawn = await page.evaluate(() => {
    const chevron = document.querySelector('app-select button.trigger .chevron svg')!;
    return {
      chevron: getComputedStyle(chevron).display !== 'none' && chevron.getAttribute('stroke'),
      checkbox: getComputedStyle(document.querySelector('.tb-checkbox-input')!).appearance,
    };
  });
  expect(drawn).toEqual({ chevron: 'currentColor', checkbox: 'auto' });
});

test('the kit select opens, moves and chooses by keyboard, and Escape closes only the list', async ({
  page,
}) => {
  await openLab(page, { width: 390 });
  const equipment = page.getByRole('button', { name: /^Equipment/ });

  await equipment.focus();
  await page.keyboard.press('ArrowDown');
  const list = page.getByRole('listbox', { name: 'Equipment' });
  await expect(list).toBeVisible();
  await expect(equipment).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByRole('option', { name: 'Barbell' })).toBeFocused();
  await page.keyboard.press('k');
  await expect(list.getByRole('option', { name: 'Kettlebell' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(list).toBeHidden();
  await expect(equipment).toBeFocused();
  await expect(equipment).toHaveAccessibleName('Equipment Kettlebell');

  await page.keyboard.press('Enter');
  await expect(list.getByRole('option', { name: 'Kettlebell', selected: true })).toBeFocused();
  const scan = await new AxeBuilder({ page })
    .include('app-select')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(scan.violations.map((violation) => violation.id)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(equipment).toBeFocused();
  await expect(equipment).toHaveAccessibleName('Equipment Kettlebell');
});
