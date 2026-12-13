import type { BrowserContext, Locator, Page, Response } from '@playwright/test';
import { answerHealthCheck, healthSheet } from '../health-check';
import { api, expect, requireLive, test } from './support';
import {
  biggerText,
  checkPage,
  exercisePicker,
  newTrainee,
  PHONE,
  putBackOwnWorkout,
  startOwnWorkoutOnScreen,
} from './journey-support';

/**
 * The trainee fix plan's CX48b2a (the walk, phase G's library; CX48b2's journey 1): search in plain words
 * (CX35b1, CX35b2) walked live at 360 x 800 as a new trainee on Free, on a demo carrying CX48a's proposed sheet (the
 * lead's call L431: the trainer partner's 1,307 exercises with their `logged` column, loaded with `house-library`), so
 * the plain words are read over a real library and its holds over real names.
 *
 * The library page: "legs", "رجلين" and "ijrein" list the same exercises, each by its main muscle, and the count of
 * each is read; "belly" and "arms" the same way; "cardio" the Conditioning kind, beside what the sheet logs in minutes;
 * "treadmill" says "Try a body part, like legs, or a move, like squat."; "Legs" in the Muscle filter keeps
 * `part=Legs` in the address and "Clear filters" clears it; Arabic typed sits right to left; "سكوات" and "skwat" find
 * Back Squat, whose page says "Also called Squat · سكوات · skwat"; one of the partner's planks says "Logged in ·
 * Seconds". The library page once at 200% text with Arabic typed and by keyboard alone (the box, the filter, a result,
 * the way back), once dark. The picker in a workout of one's own: "Search", "belly" typed, a link's demo playing from
 * the one press that opens it (YouTube's address read, a stand-in answering it: the real phone is the owner's at the
 * gate, L442), and an uploaded clip's bigger view where the demo holds one. Each search's answer is timed from the
 * browser's side (request to last byte) and from the box to the count drawn, the 250 ms pause included.
 *
 * The trainee and the workout are the spec's own (one sign-up); the workout is removed in a `finally`. No demo person
 * and no exercise of the library is changed.
 */
requireLive();

test.use(PHONE);

/** The muscles of the Legs part and of the Arms part, as `PlainSearchWords` 1.0 and `BodyPart` name them (LIB-010). */
const LEG_MUSCLES = ['Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Adductors', 'Abductors'];
const ARM_MUSCLES = ['Biceps', 'Triceps', 'Forearms'];
const NO_MATCH_HINT = 'Try a body part, like legs, or a move, like squat.';
/** CX48a's sample other names on the demo's Back Squat, as CX35b1's line joins them. */
const BACK_SQUAT_ALSO_CALLED = 'Also called Squat · سكوات · skwat';
/** Rendered for YouTube's player, which the spec never reaches: a stand-in page axe reads as a whole page. */
const YOUTUBE_STAND_IN =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>YouTube stand-in</title></head><body><main><p>A stand-in for YouTube’s player.</p></main></body></html>';

interface PoolItem {
  readonly id: string;
  readonly name: string;
  readonly otherNames: readonly string[];
  readonly classification: string;
  readonly muscles: readonly { readonly muscle: string; readonly role: string }[];
  readonly demos: readonly { readonly kind: string }[];
  readonly logging: string;
}

interface PoolPage {
  readonly isAllowed: boolean;
  readonly total: number | string;
  readonly items: readonly PoolItem[];
}

/** One search as the browser saw it. */
interface Searched {
  readonly word: string;
  readonly total: number;
  readonly items: readonly PoolItem[];
  /** The pool's answer, from the request's start to its last byte. */
  readonly answerMs: number;
  /** From the box filled to the count drawn, the search's 250 ms pause included. */
  readonly drawnMs: number;
}

const poolBox = (scope: Page | Locator): Locator =>
  scope.getByRole('searchbox', { name: 'Search exercises' });
const summaryLine = (page: Page): Locator => page.locator('.results .summary');
const cardLinks = (page: Page): Locator => page.locator('li.exercise h2 a');
const mainMuscles = (item: PoolItem): string[] =>
  item.muscles.filter((muscle) => muscle.role === 'Primary').map((muscle) => muscle.muscle);
const count = (value: number) => new Intl.NumberFormat('en-US').format(value);

/** The summary line the library page draws for a search's answer (`poolSummaryLine`). */
function summaryFor(total: number, shown: number): string {
  if (shown === 0) return 'No exercise matches';
  if (shown < total) return `${count(shown)} of ${count(total)} shown`;
  return total === 1 ? '1 exercise matches' : `${count(total)} exercises match`;
}

/** The pool's first page for this search, as the library page or the picker asks it. */
function isPoolRead(response: Response, word: string): boolean {
  const url = new URL(response.url());
  return (
    url.pathname === '/api/exercise-pool' &&
    (url.searchParams.get('query') ?? '') === word &&
    url.searchParams.get('skip') === '0' &&
    response.request().method() === 'GET'
  );
}

/** Uncaught errors on the page: a real defect, whatever the console says about requests. */
function uncaught(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** The searches' counts and times, one annotation each and a table at the end. */
const searches: Searched[] = [];

function noteSearch(where: string, searched: Searched): void {
  searches.push(searched);
  test.info().annotations.push({
    type: 'search',
    description: `${where} “${searched.word}”: ${count(searched.total)} found, answered in ${searched.answerMs} ms, drawn ${searched.drawnMs} ms after the box was filled`,
  });
}

/**
 * A word typed into the library page's box (filled, or by the keyboard alone), its answer waited for and timed, and
 * the summary line read against it. Answers what the browser received.
 */
async function search(page: Page, word: string, byKeyboard = false): Promise<Searched> {
  const answer = page.waitForResponse((response) => isPoolRead(response, word));
  const box = poolBox(page);
  if (byKeyboard) {
    await expect(box).toBeFocused();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Delete');
    await page.keyboard.type(word);
  } else {
    await box.fill(word);
  }
  const filled = Date.now();
  const response = await answer;
  expect(response.status(), `the pool's answer to “${word}”`).toBe(200);
  await response.finished();
  const body = (await response.json()) as PoolPage;
  expect(body.isAllowed).toBe(true);
  const total = Number(body.total);
  await expect(summaryLine(page)).toHaveText(summaryFor(total, body.items.length));
  const searched: Searched = {
    word,
    total,
    items: body.items,
    answerMs: Math.round(response.request().timing().responseEnd),
    drawnMs: Date.now() - filled,
  };
  if (body.items.length > 0) {
    // The page lists what the server answered, in its order.
    expect((await cardLinks(page).allTextContents()).map((name) => name.trim())).toEqual(
      body.items.map((item) => item.name),
    );
  }
  expect(new URL(page.url()).searchParams.get('q')).toBe(word);
  noteSearch('library', searched);
  return searched;
}

/** Every exercise of TB Gym's library, page after page, through the pool the trainee reads. */
async function wholeLibrary(page: Page, tenantId: string): Promise<PoolItem[]> {
  const all: PoolItem[] = [];
  for (let round = 0; round < 40; round++) {
    const read = await api<PoolPage>(
      page,
      'GET',
      `/api/exercise-pool?skip=${all.length}&take=100`,
      {
        tenantId,
      },
    );
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    all.push(...read.body.items);
    if (read.body.items.length === 0 || all.length >= Number(read.body.total)) break;
  }
  return all;
}

/**
 * A body word's answer, read whole through the API: every exercise found has its main muscle among `muscles` (the lead's
 * call L333) or holds the word in its name or other names (LIB-010: a word matches a name, a body word or a kind). How many
 * came by their name alone is noted, with their names.
 */
async function byBodyOrName(
  page: Page,
  tenantId: string,
  searched: Searched,
  muscles: readonly string[],
): Promise<void> {
  const found: PoolItem[] = [];
  for (let round = 0; round < 10 && found.length < searched.total; round++) {
    const read = await api<PoolPage>(
      page,
      'GET',
      `/api/exercise-pool?query=${encodeURIComponent(searched.word)}&skip=${found.length}&take=100`,
      { tenantId },
    );
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    if (read.body.items.length === 0) break;
    found.push(...read.body.items);
  }
  expect(found.length).toBe(searched.total);
  const word = searched.word.toLowerCase();
  const named = (item: PoolItem) =>
    [item.name, ...item.otherNames].some((name) => name.toLowerCase().includes(word));
  const byMuscle = (item: PoolItem) => mainMuscles(item).some((muscle) => muscles.includes(muscle));
  for (const item of found) {
    expect(byMuscle(item) || named(item), `${item.name}: by its main muscle or its name`).toBe(
      true,
    );
  }
  const byNameAlone = found.filter((item) => !byMuscle(item));
  test.info().annotations.push({
    type: 'body-word',
    description: `“${searched.word}”: ${count(found.length)} found, ${count(found.length - byNameAlone.length)} by main muscle, ${byNameAlone.length} by name alone${byNameAlone.length > 0 ? ` (${byNameAlone.map((item) => item.name).join(', ')})` : ''}`,
  });
}

/** The pool's total for a query string, through the API. */
async function poolTotal(page: Page, tenantId: string, query: string): Promise<number> {
  const read = await api<PoolPage>(page, 'GET', `/api/exercise-pool?${query}&take=1`, { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return Number(read.body.total);
}

/** The Muscle chip opened and one of its choices taken, by pointer or by the keyboard alone from the chip. */
async function chooseMuscle(page: Page, choice: string, byKeyboard = false): Promise<void> {
  const chip = page.locator('.chips app-menu button').first();
  if (byKeyboard) {
    await expect(chip).toBeFocused();
    await page.keyboard.press('Enter');
    const panel = page.locator('ul.panel');
    await expect(panel).toBeVisible();
    const focused = () =>
      page.evaluate(() =>
        document.activeElement?.querySelector('.item-title')?.textContent?.trim(),
      );
    for (let step = 0; step < 6 && (await focused()) !== choice; step++) {
      await page.keyboard.press('ArrowDown');
    }
    expect(await focused()).toBe(choice);
    await page.keyboard.press('Enter');
  } else {
    await chip.click();
    await page.locator('ul.panel').getByRole('button', { name: choice, exact: true }).click();
  }
  await expect(page.getByRole('button', { name: `Muscle: ${choice}` })).toBeVisible();
}

/** Tab pressed until `target` has focus, at most `most` times. */
async function tabTo(page: Page, target: Locator, most = 12): Promise<void> {
  for (let step = 0; step < most; step++) {
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false))
      return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** YouTube's player answered by a stand-in for this context; answers the addresses the page asked of it. */
async function standInForYouTube(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route('https://www.youtube-nocookie.com/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: YOUTUBE_STAND_IN,
    });
  });
  return asked;
}

test('journey 1 · search in plain words over the trainer partner’s library: legs, رجلين, ijrein, belly, arms and cardio by main muscle and kind, a word that matches nothing, Legs in the address, Arabic right to left, سكوات and skwat finding Back Squat’s “Also called”, a plank in seconds, the page at 200% text by keyboard, and the picker’s “belly” with a demo playing from its one press (CX35b1, CX35b2)', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  searches.length = 0;
  const trainee = await newTrainee(browser, { firstName: 'Seeker' });
  const { page, context, tenantId } = trainee;
  const crashes = uncaught(page);
  let workoutId: string | null = null;
  try {
    const library =
      await test.step('the library the demo carries: the partner’s sheet with its logged column (L431)', async () => {
        const all = await wholeLibrary(page, tenantId);
        const by = (way: string) => all.filter((item) => item.logging === way).length;
        test.info().annotations.push({
          type: 'library',
          description: `${count(all.length)} exercises: ${count(by('Reps'))} in reps, ${count(by('Seconds'))} in seconds, ${count(by('Minutes'))} in minutes; ${all.filter((item) => item.demos.some((demo) => demo.kind === 'VideoLink')).length} with a link, ${all.filter((item) => item.demos.some((demo) => demo.kind !== 'VideoLink')).length} with an upload`,
        });
        expect(
          all.length,
          'the demo carries the partner’s 1,307 beside its own ten (L431)',
        ).toBeGreaterThan(1300);
        expect(by('Seconds'), 'the proposed sheet’s holds are loaded').toBeGreaterThan(100);
        return all;
      });

    await test.step('the library page: legs, رجلين and ijrein list the same exercises by main muscle; belly and arms; a count each', async () => {
      await page.goto('/training/pool');
      await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible({
        timeout: 30_000,
      });
      await expect(summaryLine(page)).toHaveText(`50 of ${count(library.length)} shown`);
      await expect(poolBox(page)).toHaveAttribute('placeholder', 'Search');
      await expect(poolBox(page)).toHaveAttribute('dir', 'auto');
      await checkPage(page, 'search-01-library');

      const legs = await search(page, 'legs');
      expect(legs.total).toBeGreaterThan(100);
      await byBodyOrName(page, tenantId, legs, LEG_MUSCLES);
      await checkPage(page, 'search-02-legs');
      for (const word of ['رجلين', 'ijrein']) {
        const same = await search(page, word);
        expect(same.total, `“${word}” finds what “legs” finds`).toBe(legs.total);
        expect(same.items.map((item) => item.id)).toEqual(legs.items.map((item) => item.id));
      }
      expect(await poolBox(page).evaluate((input) => getComputedStyle(input).direction)).toBe(
        'ltr',
      );

      const belly = await search(page, 'belly');
      await byBodyOrName(page, tenantId, belly, ['Abdominals']);
      const arms = await search(page, 'arms');
      await byBodyOrName(page, tenantId, arms, ARM_MUSCLES);
      await checkPage(page, 'search-03-arms');
      await page.emulateMedia({ colorScheme: 'dark' });
      await checkPage(page, 'search-04-arms-dark');
      await page.emulateMedia({ colorScheme: 'light' });
    });

    await test.step('cardio lists the Conditioning kind, beside what the sheet logs in minutes', async () => {
      const cardio = await search(page, 'cardio');
      expect(cardio.total).toBe(await poolTotal(page, tenantId, 'classification=Conditioning'));
      for (const item of cardio.items) expect(item.classification, item.name).toBe('Conditioning');
      const inMinutes = library.filter((item) => item.logging === 'Minutes');
      test.info().annotations.push({
        type: 'cardio',
        description: `“cardio”: ${cardio.items.map((item) => `${item.name} (${item.logging})`).join(', ')}; the library logs ${inMinutes.length} in minutes${inMinutes.length > 0 ? `: ${inMinutes.map((item) => `${item.name} (${item.classification})`).join(', ')}` : ' (L439: the partner’s sheet holds no walk named for how it is walked)'}`,
      });
      await checkPage(page, 'search-05-cardio');
    });

    await test.step('a word that matches nothing says what to try; Show all exercises', async () => {
      const none = await search(page, 'treadmill');
      expect(none.total).toBe(0);
      const empty = page.locator('[data-pool-no-match]');
      await expect(empty.getByRole('heading', { name: 'No exercise matches' })).toBeVisible();
      await expect(empty).toContainText(NO_MATCH_HINT);
      await checkPage(page, 'search-06-no-match');
      await empty.getByRole('button', { name: 'Show all exercises' }).click();
      await expect(summaryLine(page)).toHaveText(`50 of ${count(library.length)} shown`);
      await expect(poolBox(page)).toBeFocused();
      expect(new URL(page.url()).search).toBe('');
    });

    await test.step('Legs in the Muscle filter keeps part=Legs in the address and finds what “legs” finds; Clear filters', async () => {
      const read = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === '/api/exercise-pool' && url.searchParams.get('part') === 'Legs';
      });
      await chooseMuscle(page, 'Legs');
      const answer = await read;
      await answer.finished();
      const body = (await answer.json()) as PoolPage;
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ part: 'Legs' });
      // What the Arabic body word finds, which no name of the library holds: the main muscle alone (L333).
      expect(Number(body.total)).toBe(searches.find((item) => item.word === 'رجلين')!.total);
      await expect(summaryLine(page)).toHaveText(summaryFor(Number(body.total), body.items.length));
      test.info().annotations.push({
        type: 'search',
        description: `library Muscle: Legs: ${count(Number(body.total))} found, answered in ${Math.round(answer.request().timing().responseEnd)} ms`,
      });
      await checkPage(page, 'search-07-part-legs');
      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expect(summaryLine(page)).toHaveText(`50 of ${count(library.length)} shown`);
      expect(new URL(page.url()).search).toBe('');
      await expect(page.getByRole('button', { name: 'Muscle', exact: true })).toBeVisible();
    });

    await test.step('Arabic typed sits right to left; سكوات and skwat find Back Squat, whose page says “Also called”', async () => {
      const arabic = await search(page, 'سكوات');
      expect(await poolBox(page).evaluate((input) => getComputedStyle(input).direction)).toBe(
        'rtl',
      );
      expect(arabic.items.map((item) => item.name)).toEqual(['Back Squat']);
      await checkPage(page, 'search-08-arabic-squat');
      const latin = await search(page, 'skwat');
      expect(await poolBox(page).evaluate((input) => getComputedStyle(input).direction)).toBe(
        'ltr',
      );
      expect(latin.items.map((item) => item.name)).toEqual(['Back Squat']);

      await cardLinks(page).first().click();
      await expect(page.getByRole('heading', { level: 1, name: 'Back Squat' })).toBeVisible({
        timeout: 30_000,
      });
      const line = page.locator('[data-also-called]');
      await expect(line).toHaveText(BACK_SQUAT_ALSO_CALLED);
      expect(
        await line
          .locator('bdi')
          .evaluateAll((names) => names.map((name) => getComputedStyle(name).direction)),
      ).toEqual(['ltr', 'rtl', 'ltr']);
      await checkPage(page, 'search-09-back-squat-also-called');
      // Back to the list with the search kept.
      await page.locator('a.back').click();
      await expect(poolBox(page)).toHaveValue('skwat');
      await expect(summaryLine(page)).toHaveText('1 exercise matches');
    });

    await test.step('the partner’s holds over real names: a plank in seconds says “Logged in · Seconds”', async () => {
      const planks = await search(page, 'plank');
      const hold = planks.items.find((item) => item.name !== 'Plank' && item.logging === 'Seconds');
      expect(hold, 'one of the partner’s planks is logged in seconds').toBeDefined();
      test.info().annotations.push({
        type: 'holds',
        description: `“plank”: ${planks.items.filter((item) => item.logging === 'Seconds').length} of ${planks.items.length} listed in seconds; opened ${hold!.name}`,
      });
      await cardLinks(page).nth(planks.items.indexOf(hold!)).click();
      await expect(
        page.getByRole('heading', { level: 1, name: hold!.name, exact: true }),
      ).toBeVisible({
        timeout: 30_000,
      });
      const logged = page.locator('[data-fact="logged"]');
      await expect(logged.locator('dt')).toHaveText('Logged in');
      await expect(logged.locator('dd')).toHaveText('Seconds');
      await checkPage(page, 'search-10-partner-plank');
    });

    await test.step('the picker in a workout of one’s own: “Search”, “belly”, a link’s demo playing from its one press, an upload’s bigger view where the demo holds one', async () => {
      const asked = await standInForYouTube(context);
      workoutId = await startOwnWorkoutOnScreen(page);
      if (await healthSheet(page).isVisible()) await answerHealthCheck(page);
      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const picker = exercisePicker(page);
      await expect(picker).toBeVisible();
      const box = poolBox(picker);
      await expect(box).toHaveAttribute('placeholder', 'Search');
      await expect(box).toHaveAttribute('dir', 'auto');

      const answer = page.waitForResponse((response) => isPoolRead(response, 'belly'));
      await box.fill('belly');
      const filled = Date.now();
      const response = await answer;
      await response.finished();
      const body = (await response.json()) as PoolPage;
      const rows = picker.locator('li.row .pick .name');
      await expect(rows.first()).toHaveText(body.items[0]!.name);
      expect((await rows.allTextContents()).map((name) => name.trim())).toEqual(
        body.items.map((item) => item.name),
      );
      noteSearch('picker', {
        word: 'belly',
        total: Number(body.total),
        items: body.items,
        answerMs: Math.round(response.request().timing().responseEnd),
        drawnMs: Date.now() - filled,
      });
      expect(Number(body.total)).toBe(searches.find((item) => item.word === 'belly')!.total);
      await checkPage(page, 'search-15-picker-belly');

      // A link's demo: its one press opens the sheet with the player already asking YouTube for the video.
      const linked = body.items.find((item) =>
        item.demos.some((demo) => demo.kind === 'VideoLink'),
      );
      expect(linked, 'one of belly’s first page has a demo link').toBeDefined();
      const watch = picker.getByRole('button', {
        name: `Watch the ${linked!.name} demo`,
        exact: true,
      });
      await watch.scrollIntoViewIfNeeded();
      await watch.click();
      const sheet = page.getByRole('dialog').last();
      const frame = sheet.locator('[data-player-frame]');
      await expect(frame).toBeVisible();
      await expect(sheet.locator('[data-player-press]')).toHaveCount(0);
      const address = (await frame.getAttribute('src')) ?? '';
      expect(address).toMatch(
        /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1&playsinline=1&rel=0$/,
      );
      await expect.poll(() => asked.includes(address)).toBe(true);
      test.info().annotations.push({
        type: 'demo',
        description: `${linked!.name}: one press, the player asked ${address.replace(/embed\/[^?]+/, 'embed/…')}`,
      });
      await checkPage(page, 'search-16-picker-link-playing');
      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(frame).toHaveCount(0);
      await expect(picker).toBeVisible();

      // An upload's bigger view, where the demo holds one: the partner's sheet gives links alone.
      const uploaded = library.find((item) => item.demos.some((demo) => demo.kind === 'Video'));
      if (!uploaded) {
        test.info().annotations.push({
          type: 'upload',
          description:
            'The demo holds no uploaded clip (the partner’s sheet gives links, the demo’s ten exercises none): no bigger view to open.',
        });
      } else {
        const upload = page.waitForResponse((reply) => isPoolRead(reply, uploaded.name));
        await box.fill(uploaded.name);
        await upload;
        const thumb = picker.getByRole('button', {
          name: `Watch the ${uploaded.name} demo`,
          exact: true,
        });
        await thumb.click();
        const bigger = page.getByRole('dialog').last();
        await expect(bigger.locator('video[controls]')).toBeVisible();
        await checkPage(page, 'search-17-picker-upload-bigger');
        await bigger.getByRole('button', { name: 'Close' }).click();
        await expect(bigger.locator('video')).toHaveCount(0);
      }
      await picker.getByRole('button', { name: 'Done' }).click();
      await expect(picker).toHaveCount(0);
    });

    // Last: biggerText stays on every later page of the context.
    await test.step('at 200% text, by keyboard alone: the box with Arabic, the Muscle filter, a result and the way back', async () => {
      await page.goto('/training/pool');
      await biggerText(page);
      const heading = page.getByRole('heading', { level: 1, name: 'Exercises' });
      await expect(heading).toBeVisible({ timeout: 30_000 });
      await expect(summaryLine(page)).toHaveText(`50 of ${count(library.length)} shown`);
      await heading.focus();
      await tabTo(page, poolBox(page));
      const arabic = await search(page, 'رجلين', true);
      expect(await poolBox(page).evaluate((input) => getComputedStyle(input).direction)).toBe(
        'rtl',
      );
      await checkPage(page, 'search-11-arabic-360-200');

      await page.keyboard.press('Tab');
      await chooseMuscle(page, 'Legs', true);
      await expect(page.getByRole('button', { name: 'Muscle: Legs' })).toBeFocused();
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
        q: 'رجلين',
        part: 'Legs',
      });
      await expect(summaryLine(page)).toHaveText(summaryFor(arabic.total, arabic.items.length));
      await checkPage(page, 'search-12-legs-chip-360-200');

      const first = cardLinks(page).first();
      const name = ((await first.textContent()) ?? '').trim();
      await tabTo(page, first, 15);
      await first.scrollIntoViewIfNeeded();
      await checkPage(page, 'search-13-result-focused-360-200');
      await page.keyboard.press('Enter');
      const title = page.getByRole('heading', { level: 1, name, exact: true });
      await expect(title).toBeVisible({ timeout: 30_000 });
      await checkPage(page, 'search-14-result-page-360-200');
      // The way back is the link before the heading: Shift+Tab from the heading, then Enter.
      await title.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(page.locator('a.back')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(poolBox(page)).toHaveValue('رجلين');
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
        q: 'رجلين',
        part: 'Legs',
      });
    });

    expect(crashes, 'no uncaught error on the page').toEqual([]);
    test.info().annotations.push({
      type: 'times',
      description: searches
        .map(
          (item) => `${item.word} ${count(item.total)} · ${item.answerMs} ms · ${item.drawnMs} ms`,
        )
        .join(' | '),
    });
  } finally {
    if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId).catch(() => undefined);
    await context.close();
  }
});
