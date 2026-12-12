import { randomUUID } from 'node:crypto';
import type { Browser, Locator, Page, Response } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  checkPage,
  houseTenantId,
  LAPTOP,
  newContext,
  newTrainee,
  PHONE,
  putBackOwnWorkout,
  workoutSummary,
} from './journey-support';

/**
 * Phase C's journey 7 (the trainee fix plan's CX46b2b), walked live on CX46a's demo at 360 × 800: a program's end, on the
 * starter and on a paid program (CX22a, CX22b, CX22c), with "Run it again, heavier" and the next block.
 *
 * 1. Rawad's last starter session (week 4's Day B) finished on screen past the health self-check, a set a move a step
 *    above last time: "Full Body Starter finished.", the line naming week 1's Day B (L285), Joelle's sentence and "See
 *    Strength Base 1"; Today that day says the same with no offer under it, and Programs' starter card "All 8 sessions
 *    done on {day}.". The workout is removed from the record in a `finally` (the lead's call L308), so Rawad is as built:
 *    Day B due with the offer under it. Yara, a starter finished last week, is read only.
 * 2. The starter done in a day by a trainee the spec makes: seven sessions through the API and the eighth on screen, "These
 *    moves were new this week.", then "Run it again, a little heavier" and week 1's Day A due again on Today.
 * 3. Roula's last session of Strength Base 1, finished for good (the lead's call L305): "PROGRAM COMPLETE", the headline
 *    line, "Run it again, heavier" and "Next: Strength Base 2", the program's share card, and the finish at 200% text; then
 *    her Training, Programs and the program's page. On a demo where it is complete already only those are read.
 * 4. Marwan, a program finished two weeks ago and a new plan (the lead's call L306): Training's rows, the second run's
 *    sheet opened, a max raised and lowered and the sheet closed with "Not now" so nothing is saved (by keyboard alone
 *    too), the program's page ("You finished it on {day}.") and the next block's page.
 * 5. The staff's side at 1440 × 900: the house's Owner reads Roula's page after the finish and Rawad's after the put-back
 *    (a plan line and a count of workouts, CLI-013), the house's Coach reads Rawad's seven of eight again (the starter's
 *    count goes to the named coach alone, CX14e), and no bell holds a notice of a program's end (default 9).
 *
 * It spends one sign-up. Roula's finish is the one change to a demo person that stays; no demo person starts a program.
 */
requireLive();

test.use(PHONE);

const STARTER = 'Full Body Starter';
const PROGRAM = 'Strength Base 1';
const NEXT_PROGRAM = 'Strength Base 2';
const PROGRAMS = '/training/house-programs';
/** The house's Coach's first name on the coach card (DemoWorkspaceCast.HouseCoach). */
const COACH = 'Joelle';
/** The second run's sheet while every box holds last time's max (CX22c, L293). */
const SAME_AS_LAST_TIME =
  'These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.';
/** What the player says once a set is saved: plain, or a record's words. */
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
/** Words that would mean a program's end reached a bell (default 9: an end sends no notice). */
const END_WORDS =
  /program complete|Full Body Starter finished|Strength Base 1 (is )?(finished|complete)|Run it again|moves were new|Next: Strength Base/i;
/** {Coach}'s sentence at the starter's end opens with the weeks in words (L286). */
const WEEKS_IN_WORDS = [
  '',
  '',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
];

interface Mark {
  readonly on: string;
  readonly repetitions: number | string;
  readonly load: number | string | null;
}

interface EndLine {
  readonly exerciseName: string;
  readonly unit: 'Kilogram' | 'Pound' | null;
  readonly first: Mark;
  readonly last: Mark;
  readonly best: Mark | null;
  readonly stronger: boolean;
  readonly headline: boolean;
}

interface EndLink {
  readonly listingId: string;
  readonly name: string;
}

/** CX22a's `ProgramEndView`, as the finish carries it and the end reads answer it. */
interface ProgramEnd {
  readonly kind: 'Starter' | 'Program';
  readonly id: string;
  readonly name: string;
  readonly today: string;
  readonly sessionCount: number | string;
  readonly doneCount: number | string;
  readonly firstWorkoutOn: string | null;
  readonly lastWorkoutOn: string | null;
  readonly weeksTaken: number | string | null;
  readonly lines: readonly EndLine[];
  readonly again: EndLink | null;
  readonly next: EndLink | null;
}

interface StarterRead {
  readonly follow: { readonly followId: string } | null;
  readonly sessions: readonly {
    readonly sessionId: string;
    readonly weekNumber: number | string;
    readonly position: number | string;
    readonly name: string;
    readonly state: string;
  }[];
  readonly doneCount: number | string;
  readonly sessionCount: number | string;
  readonly isFinished: boolean;
  readonly finishedOn: string | null;
}

interface ShelfProgram {
  readonly listingId: string;
  readonly templateVersionId: string;
  readonly name: string;
  readonly refusal?: string | null;
  readonly maxes: readonly { readonly exerciseId: string; readonly exerciseName: string }[];
  readonly lastRun?: { readonly programId: string; readonly lastWorkoutOn: string } | null;
}

interface ProgramRead {
  readonly program: {
    readonly id: string;
    readonly name: string;
    readonly endDateExclusive: string;
    readonly sessionCount: number | string;
    readonly completedCount: number | string;
  } | null;
}

interface OwnRead {
  readonly own: {
    readonly version: number | string;
    readonly exercises: readonly {
      readonly exerciseName: string;
      readonly previousPerformance: {
        readonly bestLoad: number | string | null;
        readonly repetitions: number | string | null;
      } | null;
      readonly sets: readonly { readonly performanceId: string }[];
    }[];
  } | null;
}

/** The house's day in Beirut, as the server keeps it (yyyy-MM-dd). */
function houseToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());
}

/** A calendar day `days` after another. */
function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T12:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

const today = houseToday();

const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
const weekday = (date: string) => part(date, { weekday: 'short' });

/** A day as `houseDay` writes it (core/i18n/house-dates.ts): "Sat 12 Dec" this year, "12 Dec 2027" in another. */
function houseDayWords(date: string): string {
  const day = Number(date.slice(8, 10));
  const month = part(date, { month: 'short' });
  if (date.slice(0, 4) !== today.slice(0, 4)) return `${day} ${month} ${date.slice(0, 4)}`;
  return `${weekday(date)} ${day} ${month}`;
}

/** A day as `programDay` writes it (house-programs.models.ts): "Sat 12 Dec" this year, "Sat 12 Dec 2027" in another. */
function programDayWords(date: string): string {
  const words = `${weekday(date)} ${Number(date.slice(8, 10))} ${part(date, { month: 'short' })}`;
  return date.slice(0, 4) === today.slice(0, 4) ? words : `${words} ${date.slice(0, 4)}`;
}

/** A mark's set as the end's lines write it (`bestSet`): "62.5 kg × 5", "8 reps" with no weight. */
function setWords(mark: Mark, unit: EndLine['unit']): string {
  const reps = Number(mark.repetitions);
  if (mark.load === null || mark.load === '') return reps === 1 ? '1 rep' : `${reps} reps`;
  const load = Number(mark.load).toLocaleString('en-US', { maximumFractionDigits: 3 });
  return `${load} ${unit === 'Pound' ? 'lb' : 'kg'} × ${reps}`;
}

/**
 * A line as program-end.models.ts says it from the server's facts (L285, L291): "on day 1" only when the first mark is
 * on the run's first workout day, "today" only on the finish and Today, a best after the row on Training.
 */
function endWords(end: ProgramEnd, line: EndLine, place: 'finish' | 'row'): string {
  const first = setWords(line.first, line.unit);
  const last = setWords(line.last, line.unit);
  const dayOne = end.firstWorkoutOn !== null && line.first.on === end.firstWorkoutOn;
  const lastToday = place === 'finish' && line.last.on === end.today;
  const from = dayOne ? 'on day 1' : `on ${houseDayWords(line.first.on)}`;
  const to = lastToday ? 'today' : `on ${houseDayWords(line.last.on)}`;
  const words = `${line.exerciseName}: ${first} ${from}, ${last} ${to}`;
  return place === 'row' && line.best ? `${words} · best ${setWords(line.best, line.unit)}` : words;
}

/** {Coach}'s sentence at the starter's end, counted in the house weeks taken (L286). */
function coachSentence(weeks: number): string {
  return weeks === 1
    ? 'These moves were new this week. Now they’re yours.'
    : `${WEEKS_IN_WORDS[weeks] ?? String(weeks)} weeks ago these moves were new. Now they’re yours.`;
}

const normalized = (text: string | null) =>
  (text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const textOf = async (locator: Locator) => normalized(await locator.textContent());
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));

const dayHeading = (page: Page) => page.locator('#today-training-heading');
const plateOf = (page: Page) => page.locator('app-client-tabs app-today-plate a.plate');
const healthSheet = (page: Page) => page.getByRole('dialog', { name: 'Before you start' });
const offerCard = (page: Page) => page.locator('[data-offer]');
const setCards = (page: Page) => page.locator('section.workout-exercise .set-card');
const programCard = (page: Page, listingId: string) =>
  page.locator(`li[data-program="${listingId}"]`);
const isComplete = (response: Response) =>
  response.request().method() === 'POST' &&
  /\/api\/training\/me\/workouts\/[^/]+\/complete$/.test(new URL(response.url()).pathname);
const isSetSaved = (response: Response) =>
  response.request().method() === 'PUT' &&
  /\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(new URL(response.url()).pathname);
const isProgramEndRead = (response: Response) =>
  response.request().method() === 'GET' &&
  /\/api\/training\/me\/programs\/[^/]+\/end$/.test(new URL(response.url()).pathname);

/** A demo person on a phone (or the laptop), closed after `work`, with the page's console quiet throughout. */
async function asPerson<T>(
  browser: Browser,
  email: string,
  work: (page: Page) => Promise<T>,
  size: typeof PHONE | typeof LAPTOP = PHONE,
): Promise<T> {
  const context = await newContext(browser, size);
  try {
    const page = await context.newPage();
    const personErrors = watchConsoleErrors(page);
    await signIn(page, email);
    const result = await work(page);
    expect(realErrors(personErrors), `the console stayed quiet for ${email}`).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}

/** Today opened afresh, its day card and the part below it drawn. */
async function openToday(page: Page): Promise<void> {
  await page.goto('/');
  await expect(dayHeading(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.today-below')).not.toHaveClass(/today-below--waiting/, {
    timeout: 15_000,
  });
}

/** The name the focused control is heard by. */
function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const focused = document.activeElement as HTMLElement | null;
    if (!focused) return '';
    return (focused.getAttribute('aria-label') ?? focused.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  });
}

/** Tab until `target` holds focus, at most `limit` presses. */
async function tabTo(page: Page, target: Locator, limit = 40): Promise<void> {
  for (let press = 0; press < limit; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function starterRead(page: Page, tenantId: string): Promise<StarterRead> {
  const read = await api<StarterRead>(page, 'GET', '/api/training/me/starter', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

async function shelfRead(
  page: Page,
  tenantId: string,
): Promise<{ today: string; programs: ShelfProgram[] }> {
  const shelf = await api<{ today: string; programs: ShelfProgram[] }>(
    page,
    'GET',
    '/api/training/me/house-programs',
    { tenantId },
  );
  expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
  return shelf.body;
}

function onShelf(shelf: { programs: ShelfProgram[] }, name: string): ShelfProgram {
  const program = shelf.programs.find((item) => item.name === name);
  expect(program, `${name} on the shelf`).toBeDefined();
  return program!;
}

async function programRead(page: Page, tenantId: string): Promise<ProgramRead['program']> {
  const read = await api<ProgramRead>(page, 'GET', '/api/training/me/program', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body.program;
}

/** Every notice in a bell, title and body, for default 9's check. */
async function bellLines(page: Page, tenantId: string): Promise<string[]> {
  const bell = await api<{ items: { title: string; body: string }[] }>(
    page,
    'GET',
    '/api/notifications?take=50',
    { tenantId },
  );
  expect(bell.status).toBe(200);
  return bell.body.items.map((item) => `${item.title} ${item.body}`);
}

/** The health self-check, answered No three times, when this phone has not answered it yet (CX15). */
async function passHealthCheck(page: Page, started: () => Promise<boolean>): Promise<void> {
  const sheet = healthSheet(page);
  await expect
    .poll(async () => (await sheet.isVisible()) || (await started()), { timeout: 30_000 })
    .toBe(true);
  if (!(await sheet.isVisible())) return;
  await expect(sheet).toContainText('Three questions. Only the date stays on this phone.');
  for (let index = 0; index < 3; index++) {
    await sheet.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await sheet.getByRole('button', { name: 'Continue' }).click();
}

/**
 * One set logged in the player as it stands, the numbers typed first when given: the save answered, "kg or lb?"
 * answered kg when asked (CX01), and the rest skipped.
 */
async function logSet(
  page: Page,
  set: Locator,
  numbers: { weight?: string; reps?: string } = {},
): Promise<void> {
  if (numbers.weight !== undefined) {
    await set.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill(numbers.weight);
  }
  if (numbers.reps !== undefined) {
    await set
      .getByRole('spinbutton', { name: 'Actual repetitions', exact: true })
      .fill(numbers.reps);
  }
  const saved = page.waitForResponse(isSetSaved, { timeout: 30_000 });
  await set.getByRole('button', { name: 'Log set' }).click();
  const plates = page.getByRole('dialog', { name: 'kg or lb?' });
  const first = await Promise.race([
    saved.then(() => 'saved' as const),
    plates.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'plates' as const),
  ]);
  if (first === 'plates') await plates.locator('button[data-unit="Kilogram"]').click();
  expect((await saved).status()).toBe(200);
  await expect(page.locator('.save-status')).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
}

/** kg chosen when the workout's plates are not chosen yet (a coach's workout of one's own, TRN-029 v3). */
async function kilogramsIfAsked(page: Page): Promise<void> {
  const plates = page.getByRole('group', { name: 'Your gym’s plates: kg or lb' });
  if ((await plates.count()) === 0) return;
  const kg = plates.getByRole('radio', { name: 'kg' });
  if (!(await kg.isChecked())) await kg.click();
}

/** Finish workout and its question confirmed: the finish's own answer, with the end it carries. */
async function finishAndRead(page: Page): Promise<ProgramEnd | null> {
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const question = page.getByRole('dialog', { name: 'Finish workout?' });
  const [done] = await Promise.all([
    page.waitForResponse(isComplete, { timeout: 30_000 }),
    question.getByRole('button', { name: 'Confirm finish' }).click(),
  ]);
  expect(done.status()).toBe(200);
  await expect(workoutSummary(page)).toBeVisible({ timeout: 30_000 });
  const body = (await done.json()) as { finishSummary?: { programEnd?: ProgramEnd | null } };
  return body.finishSummary?.programEnd ?? null;
}

/** The program's end read Training asks for (`{ isAllowed, end }`), once it answers. */
async function endOf(read: Promise<Response>): Promise<ProgramEnd> {
  const answer = await read;
  expect(answer.status()).toBe(200);
  const body = (await answer.json()) as { isAllowed: boolean; end: ProgramEnd | null };
  expect(body.end, JSON.stringify(body)).toBeTruthy();
  return body.end!;
}

/** The end's one line to say (L281); the finish and Today say none when no lift ended stronger. */
function headlineOf(end: ProgramEnd): EndLine {
  const line = end.lines.find((each) => each.headline);
  expect(line, `a headline line among ${JSON.stringify(end.lines)}`).toBeDefined();
  return line!;
}

/** The starter's end part (CX22b) as the finish and Today draw it. */
async function expectStarterEnd(scope: Locator, end: ProgramEnd): Promise<void> {
  const line = headlineOf(end);
  expect(normalized(await scope.locator('[data-end-line]').textContent())).toBe(
    endWords(end, line, 'finish'),
  );
  await expect(scope.locator('[data-end-coach] .coach-quote')).toHaveText(
    coachSentence(Number(end.weeksTaken)),
  );
  expect(normalized(await scope.locator('[data-end-coach] figcaption').textContent())).toBe(
    `— ${COACH}, to everyone who finishes it`,
  );
  const next = scope.locator('a[data-end-next]');
  expect(normalized(await next.textContent())).toBe(`See ${PROGRAM}`);
  await expect(next).toHaveAttribute('href', `${PROGRAMS}/${end.next!.listingId}`);
}

test.describe('the starter’s end (CX22a, CX22b)', () => {
  test('Rawad’s last session finished on screen past the self-check, a set a move a step above last time: “Full Body Starter finished.”, the line naming week 1’s Day B, Joelle’s sentence and “See Strength Base 1”; Today that day and Programs say it too; then the workout is removed and Day B is due again with its offer (L285, L286, L308)', async ({
    browser,
  }) => {
    test.setTimeout(480_000);
    await asPerson(browser, ACCOUNTS.houseStarterLastDay, async (page) => {
      const tenantId = await houseTenantId(page);
      const before = await starterRead(page, tenantId);
      expect(
        before.isFinished,
        'Rawad’s starter is finished already: a put-back failed, so build the demo again',
      ).toBe(false);
      expect([Number(before.doneCount), Number(before.sessionCount)]).toEqual([7, 8]);

      // Today: week 4's Day B due, with the offer after the starter under it.
      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Today\s*·\s*Day B\s*$/);
      await expect(page.locator('section.today-week--bar [data-week-line]')).toHaveText(
        'Week 4 of 4 · 1 session to go',
      );
      await expect(page.locator('[data-offer="AfterStarter"]')).toBeVisible();
      await checkPage(page, 'j7-01-rawad-today-due');

      let workoutId: string | null = null;
      try {
        // START opens Day B's page; its Start asks the self-check, on this fresh phone, before the player.
        await plateOf(page).click();
        await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/);
        await expect(page.locator('[data-kicker]')).toHaveText(`${STARTER} · Week 4`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day B');
        await page.getByRole('button', { name: 'Start Day B', exact: true }).click();
        await passHealthCheck(page, async () => /\/training\/today\?sessionId=/.test(page.url()));
        await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
        workoutId = new URL(page.url()).searchParams.get('sessionId');
        expect(workoutId, 'the started workout’s id').toBeTruthy();

        // A set a move, a step above last time (week 3's Day B): the box holds last time's weight, + adds a step.
        const read = await api<OwnRead>(page, 'GET', `/api/training/me/workouts/${workoutId}`, {
          tenantId,
        });
        expect(read.status, JSON.stringify(read.body)).toBe(200);
        const moves = read.body.own!.exercises;
        expect(moves.length).toBe(3);
        for (const [index, move] of moves.entries()) {
          await expect(page.locator('.workout-exercise h2')).toHaveText(move.exerciseName);
          const last = move.previousPerformance;
          expect(
            last !== null && last.bestLoad !== null,
            `last time’s weight on ${move.exerciseName}`,
          ).toBe(true);
          await kilogramsIfAsked(page);
          const set = setCards(page).first();
          const weight = set.getByRole('spinbutton', { name: 'Actual weight', exact: true });
          if ((await weight.inputValue()) === '') await weight.fill(String(Number(last!.bestLoad)));
          await set.getByRole('button', { name: 'More weight' }).click();
          const stepped = Number(await weight.inputValue());
          expect(stepped, `a step above last time on ${move.exerciseName}`).toBeGreaterThan(
            Number(last!.bestLoad),
          );
          await logSet(page, set, { reps: String(Number(last!.repetitions ?? 8)) });
          if (index === 0) await checkPage(page, 'j7-02-rawad-player');
          if (index < moves.length - 1) {
            await page.getByRole('button', { name: /^Next exercise/ }).click();
          }
        }

        const end = await finishAndRead(page);
        expect(end?.kind).toBe('Starter');
        expect([end!.name, Number(end!.doneCount), Number(end!.sessionCount)]).toEqual([
          STARTER,
          8,
          8,
        ]);
        const line = headlineOf(end!);
        // The starter's two days share no lift and Day B is not its first workout: week 1's Day B is named (L285).
        expect(line.first.on, 'week 1’s Day B, not day 1').not.toBe(end!.firstWorkoutOn);
        expect(line.last.on).toBe(today);
        expect(end!.next?.name).toBe(PROGRAM);

        const summary = workoutSummary(page);
        await expect(summary.locator('[data-finish-end]')).toHaveText(
          /^\s*Full Body Starter\s*finished\.\s*$/,
        );
        await expect(summary.locator('[data-finish-program]')).toHaveCount(0);
        await expectStarterEnd(summary.locator('[data-program-end]'), end!);
        // A record's share card where a record fell; never a card for the starter (M9).
        const kickers = (await summary.locator('app-share-teaser .kicker').allTextContents()).map(
          normalized,
        );
        expect(kickers).not.toContain('Program complete');
        if ((await summary.locator('.pr-list li').count()) > 0) {
          expect(kickers.length, 'a record’s share card').toBeGreaterThan(0);
          expect(kickers[0]).toMatch(/^(New PR|Heaviest weight)$/);
        }
        await checkPage(page, 'j7-03-rawad-finish');

        // Today that day: the same words on the day's card, and no offer under it (CX21a offers nothing that day).
        await openToday(page);
        await expect(page.locator('[data-starter-finished]')).toHaveText(
          /^\s*Full Body Starter\s*finished\.\s*$/,
        );
        await expectStarterEnd(page.locator('[data-program-end]'), end!);
        await expect(offerCard(page)).toHaveCount(0);
        const offers = await api<{ offer: unknown }>(page, 'GET', '/api/training/me/offers', {
          tenantId,
        });
        expect([offers.status, offers.body.offer]).toEqual([200, null]);
        await checkPage(page, 'j7-04-rawad-today-finished');

        await page.locator('[data-program-end] a[data-end-next]').click();
        await expect(page).toHaveURL(`${PROGRAMS}/${end!.next!.listingId}`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROGRAM);
        await checkPage(page, 'j7-05-rawad-see-program');

        // Programs: the starter's card says it was all done today, with "Run it again, a little heavier" (not tapped).
        await page.goto(PROGRAMS);
        const starterCard = page.locator('[data-starter="finished"]');
        await expect(starterCard.locator('[data-starter-line]')).toHaveText(
          `All 8 sessions done on ${programDayWords(today)}.`,
          { timeout: 30_000 },
        );
        await expect(starterCard.locator('[data-run-again]')).toHaveText(
          /^\s*Run it again, a little heavier\s*$/,
        );
        await starterCard.scrollIntoViewIfNeeded();
        await checkPage(page, 'j7-06-rawad-programs');
      } finally {
        // Removed from the record (T9b), which takes the starter's end back: Rawad is as built.
        if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId);
      }

      const after = await starterRead(page, tenantId);
      expect([after.isFinished, Number(after.doneCount)]).toEqual([false, 7]);
      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Today\s*·\s*Day B\s*$/);
      await expect(page.locator('[data-offer="AfterStarter"]')).toBeVisible();
      await expect(page.locator('[data-starter-finished]')).toHaveCount(0);
      await checkPage(page, 'j7-07-rawad-put-back');
    });
  });

  test('Yara, the starter finished last week, read only: no finish words on Today, the offer with its link, and the starter’s card on Programs (CX22b, CX21b1)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await asPerson(browser, ACCOUNTS.houseStarterFinished, async (page) => {
      const tenantId = await houseTenantId(page);
      const starter = await starterRead(page, tenantId);
      expect(starter.isFinished).toBe(true);
      expect(starter.finishedOn! < today, 'finished before today').toBe(true);

      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Your workout\s*$/);
      await expect(page.locator('[data-starter-finished], [data-program-end]')).toHaveCount(0);
      const offer = page.locator('[data-offer="AfterStarter"]');
      await expect(offer.getByRole('heading', { level: 2 })).toHaveText(`After this: ${PROGRAM}.`);
      await expect(offer.locator('[data-offer-again-link]')).toHaveAttribute('href', PROGRAMS);
      await checkPage(page, 'j7-08-yara-today');

      await page.goto(PROGRAMS);
      const card = page.locator('[data-starter="finished"]');
      await expect(card.locator('[data-starter-line]')).toHaveText(
        `All 8 sessions done on ${programDayWords(starter.finishedOn!)}.`,
        { timeout: 30_000 },
      );
      await expect(card.locator('[data-run-again]')).toHaveText(
        /^\s*Run it again, a little heavier\s*$/,
      );
      await card.scrollIntoViewIfNeeded();
      await checkPage(page, 'j7-09-yara-programs');
    });
  });

  test('the starter done in a day by a new trainee on Free: seven sessions through the API and the eighth on screen, “These moves were new this week.”, then “Run it again, a little heavier” and week 1’s Day A due again on Today (L286, TRN-039)', async ({
    browser,
  }) => {
    test.setTimeout(480_000);
    const trainee = await newTrainee(browser, { firstName: 'Lina' });
    const errors = watchConsoleErrors(trainee.page);
    try {
      const { page, tenantId } = trainee;
      // The starter followed from today through the API, as the card's Start sends it.
      const shelf = await shelfRead(page, tenantId);
      const starterProgram = onShelf(shelf, STARTER);
      const followed = await api(page, 'POST', '/api/training/me/starter', {
        tenantId,
        body: {
          listingId: starterProgram.listingId,
          templateVersionId: starterProgram.templateVersionId,
          startsOn: shelf.today,
          idempotencyKey: randomUUID(),
        },
      });
      expect([200, 201], JSON.stringify(followed.body)).toContain(followed.status);
      const sessions = [...(await starterRead(page, tenantId)).sessions].sort(
        (a, b) =>
          Number(a.weekNumber) - Number(b.weekNumber) || Number(a.position) - Number(b.position),
      );
      expect(sessions.length).toBe(8);

      // Seven of them done today through the API (a self-directed trainee may do a later week's session early,
      // TRN-020), each move's first set a little heavier than the session before.
      for (const [index, session] of sessions.slice(0, 7).entries()) {
        const started = await api<{
          workoutExecutionId: string;
          version: number | string;
          exercises: { sets: { performanceId: string }[] }[];
        }>(page, 'POST', '/api/training/me/workouts', {
          tenantId,
          body: { fromHouseSessionId: session.sessionId },
        });
        expect(started.status, JSON.stringify(started.body)).toBeLessThan(300);
        let version = Number(started.body.version);
        for (const exercise of started.body.exercises) {
          const logged = await api<{ executionVersion: number | string }>(
            page,
            'PUT',
            `/api/training/me/workouts/${started.body.workoutExecutionId}/sets/${exercise.sets[0]!.performanceId}`,
            {
              tenantId,
              body: {
                repetitions: 10,
                load: 10 + 2 * index,
                loadUnit: 'Kilogram',
                rpe: null,
                rir: null,
                isCompleted: true,
                clientNote: null,
                version,
              },
            },
          );
          expect(logged.status, JSON.stringify(logged.body)).toBe(200);
          version = Number(logged.body.executionVersion);
        }
        const done = await api(
          page,
          'POST',
          `/api/training/me/workouts/${started.body.workoutExecutionId}/complete`,
          { tenantId, body: { version } },
        );
        expect(done.status, JSON.stringify(done.body)).toBe(200);
      }

      // The eighth, week 4's Day B, from its page: Start, the self-check on this phone, the player.
      const last = sessions[7]!;
      await page.goto(`/training/house-sessions/${last.sessionId}`);
      await expect(page.locator('[data-kicker]')).toHaveText(`${STARTER} · Week 4`, {
        timeout: 30_000,
      });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day B');
      await page.getByRole('button', { name: 'Start Day B', exact: true }).click();
      await passHealthCheck(page, async () => /\/training\/today\?sessionId=/.test(page.url()));
      await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
      // Day B's three moves, a set each, heavier than any the API logged.
      for (let index = 0; index < 3; index++) {
        await kilogramsIfAsked(page);
        await logSet(page, setCards(page).first(), { weight: '26', reps: '10' });
        if (index < 2) await page.getByRole('button', { name: /^Next exercise/ }).click();
      }
      const end = await finishAndRead(page);
      expect([end?.kind, Number(end?.weeksTaken)]).toEqual(['Starter', 1]);
      const summary = workoutSummary(page);
      await expect(summary.locator('[data-finish-end]')).toHaveText(
        /^\s*Full Body Starter\s*finished\.\s*$/,
      );
      await expect(summary.locator('[data-end-coach] .coach-quote')).toHaveText(
        'These moves were new this week. Now they’re yours.',
      );
      await checkPage(page, 'j7-10-new-starter-finish');

      // Programs: "Run it again, a little heavier" follows it again from today, and opens week 1's Day A.
      await page.goto(PROGRAMS);
      const card = page.locator('[data-starter="finished"]');
      await expect(card.locator('[data-starter-line]')).toHaveText(
        `All 8 sessions done on ${programDayWords(today)}.`,
        { timeout: 30_000 },
      );
      await card.scrollIntoViewIfNeeded();
      await checkPage(page, 'j7-11-new-starter-programs');
      await card.locator('[data-run-again]').click();
      await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/, { timeout: 30_000 });
      await expect(page.locator('[data-kicker]')).toHaveText(`${STARTER} · Week 1`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');

      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Today\s*·\s*Day A\s*$/);
      await expect(page.locator('section.today-week--bar [data-week-line]')).toHaveText(
        `Week 1 of ${STARTER} · 0 of 2 done`,
      );
      await expect(plateOf(page)).toHaveAttribute('data-look', 'start');
      await checkPage(page, 'j7-12-new-starter-again-today');

      // Default 9: the end sent this trainee no notice.
      for (const line of await bellLines(page, tenantId)) {
        expect(line, 'a trainee’s notice').not.toMatch(END_WORDS);
      }
      expect(realErrors(errors)).toEqual([]);
    } finally {
      await trainee.context.close();
    }
  });
});

test.describe('a paid program’s end (CX22a, CX22c)', () => {
  test('Roula’s last session finished for good: “PROGRAM COMPLETE”, the headline line naming week 1’s Day B, “Run it again, heavier” and “Next: Strength Base 2”, the program’s share card, and the finish at 200% text (L305, L281)', async ({
    browser,
  }) => {
    test.setTimeout(480_000);
    await asPerson(browser, ACCOUNTS.houseProgramLastDay, async (page) => {
      const tenantId = await houseTenantId(page);
      const program = await programRead(page, tenantId);
      expect(program?.name).toBe(PROGRAM);
      // A program's session cannot be undone (L305): on a demo where it is done, the next test reads the end alone.
      test.skip(
        Number(program!.completedCount) === Number(program!.sessionCount),
        'Roula’s program is complete already on this demo: Training, Programs and the page are read by the next test.',
      );
      expect([Number(program!.completedCount), Number(program!.sessionCount)]).toEqual([7, 8]);

      // Week 1's Day B, as she logged it: its first lift's heaviest set, which the last session goes a step above.
      const history = await api<{
        items: { workoutExecutionId: string; name: string; programName: string; date: string }[];
      }>(page, 'GET', '/api/training/me/history', { tenantId });
      expect(history.status).toBe(200);
      const firstDayB = history.body.items
        .filter((item) => item.programName === PROGRAM && item.name === 'Day B')
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      expect(firstDayB, 'week 1’s Day B in the history').toBeDefined();
      const week1 = await api<{
        program: {
          exercises: {
            actualExerciseName: string;
            sets: {
              actualLoad: number | string | null;
              actualRepetitions: number | string | null;
            }[];
          }[];
        };
      }>(page, 'GET', `/api/training/me/workouts/${firstDayB!.workoutExecutionId}`, { tenantId });
      expect(week1.status).toBe(200);
      const firstLift = week1.body.program.exercises[0]!;
      const week1Load = Math.max(...firstLift.sets.map((set) => Number(set.actualLoad ?? 0)));
      const week1Reps = Number(firstLift.sets[0]!.actualRepetitions ?? 5);

      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Day B\s*$/);
      await checkPage(page, 'j7-13-roula-today-due');
      await dayHeading(page).locator('a.today-open').click();
      await expect(page).toHaveURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
      const status = page.locator('.save-status');
      await page.getByRole('button', { name: 'Start workout', exact: true }).click();
      await passHealthCheck(page, async () =>
        /Workout started\./.test((await status.textContent()) ?? ''),
      );
      await expect(status).toHaveText('Workout started.', { timeout: 30_000 });

      // The first lift a step above week 1's on every set; the others at their targets (week 4 is the lighter week).
      await expect(page.locator('.workout-exercise h2')).toHaveText(firstLift.actualExerciseName);
      const firstSets = await setCards(page).count();
      for (let index = 0; index < firstSets; index++) {
        await logSet(page, setCards(page).nth(index), {
          weight: String(week1Load + 2.5),
          reps: String(week1Reps),
        });
      }
      await checkPage(page, 'j7-14-roula-player');
      while (
        (await page.getByRole('button', { name: /^Next exercise/ }).count()) > 0 &&
        (await page.getByRole('button', { name: /^Next exercise/ }).isVisible())
      ) {
        await page.getByRole('button', { name: /^Next exercise/ }).click();
        const count = await setCards(page).count();
        for (let index = 0; index < count; index++) {
          const set = setCards(page).nth(index);
          const reps = set.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
          await logSet(page, set, (await reps.inputValue()) === '' ? { reps: '5' } : {});
        }
      }

      const end = await finishAndRead(page);
      expect(end?.kind).toBe('Program');
      expect([end!.name, Number(end!.doneCount), Number(end!.sessionCount)]).toEqual([
        PROGRAM,
        8,
        8,
      ]);
      const line = headlineOf(end!);
      expect(line.exerciseName).toBe(firstLift.actualExerciseName);
      expect(line.first.on, 'week 1’s Day B, not day 1').not.toBe(end!.firstWorkoutOn);
      expect(line.last.on).toBe(today);

      const summary = workoutSummary(page);
      await expect(summary.locator('[data-finish-program]')).toHaveText('PROGRAM COMPLETE');
      // The heading as built for a program's session in TB Gym's own space, the session's name under it.
      await expect(summary.getByRole('heading', { level: 2 }).first()).toHaveText(
        /^\s*Workout\s*done\.\s*$/,
      );
      await expect(summary.locator('h2 + p[dir="auto"]')).toHaveText('Day B');
      const endPart = summary.locator('[data-program-end="program"]');
      expect(normalized(await endPart.locator('[data-end-line]').textContent())).toBe(
        endWords(end!, line, 'finish'),
      );
      const again = endPart.locator('a[data-end-again]');
      await expect(again).toHaveText('Run it again, heavier');
      await expect(again).toHaveAttribute('aria-label', `Run ${PROGRAM} again, heavier`);
      await expect(again).toHaveAttribute('href', `${PROGRAMS}/${end!.again!.listingId}`);
      const next = endPart.locator('a[data-end-next-program]');
      expect(normalized(await next.textContent())).toBe(`Next: ${NEXT_PROGRAM}`);
      await expect(next).toHaveAttribute('href', `${PROGRAMS}/${end!.next!.listingId}`);
      await expect(summary.locator('app-share-teaser .kicker')).toHaveText('Program complete');
      await checkPage(page, 'j7-15-roula-finish');

      // The completing finish at 200% text: every part inside the screen, no two words on each other.
      await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
      try {
        await endPart.scrollIntoViewIfNeeded();
        await checkPage(page, 'j7-16-roula-finish-200');
      } finally {
        await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
      }
    });
  });

  test('Roula’s Training says “Program complete” with her first numbers against her last, “Run it again, heavier” outlined beside Share and the next block; the program’s page says why it cannot start today; Programs says the finished program keeps its days, with no Stop (CX22c, CX20b4, L292)', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    await asPerson(browser, ACCOUNTS.houseProgramLastDay, async (page) => {
      const tenantId = await houseTenantId(page);
      const program = await programRead(page, tenantId);
      expect(
        Number(program?.completedCount),
        'Roula’s last session is finished (the test before)',
      ).toBe(Number(program?.sessionCount));

      const endRead = page.waitForResponse(isProgramEndRead, { timeout: 30_000 });
      await page.goto('/training/program');
      const end = await endOf(endRead);
      const hero = page.locator('section.hero');
      await expect(hero.locator('.hero-eyebrow')).toHaveText('Program complete');
      await expect(
        hero.getByRole('heading', { name: 'Your first numbers against your last' }),
      ).toBeVisible();
      const rows = (await hero.locator('[data-end-row]').allTextContents()).map(normalized);
      expect(rows).toEqual(end.lines.map((line) => endWords(end, line, 'row')));
      // The lighter last week ends some lift under the run's best, which the row says after it.
      expect(
        rows.some((row) => row.includes(' · best ')),
        'a row with its best',
      ).toBe(true);
      const share = hero.getByRole('button', { name: /Share your program/ });
      const again = hero.locator('a[data-run-again]');
      await expect(again).toHaveText('Run it again, heavier');
      await expect(again).toHaveClass(/tb-button--outlined/);
      await expect(share).toBeVisible();
      expect(normalized(await hero.locator('a[data-next-program]').textContent())).toBe(
        `Next: ${NEXT_PROGRAM}`,
      );
      await checkPage(page, 'j7-17-roula-training');

      // "Run it again, heavier" opens the program's page, whose foot says why it cannot start today.
      await again.click();
      await expect(page).toHaveURL(`${PROGRAMS}/${end.again!.listingId}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROGRAM);
      const foot = page.locator('[data-program-foot]');
      await expect(foot).toHaveAttribute('data-foot', 'refused');
      const refusal = await textOf(foot.locator('[data-foot-refusal]'));
      expect(refusal.length, 'the refusal’s own words').toBeGreaterThan(0);
      await checkPage(page, 'j7-18-roula-program-page');

      // Programs: the plan card says the finished program keeps its days, with Open Training and no Stop; each card
      // it holds back says its own sentence, the program's own the same as its page's foot.
      await page.goto(PROGRAMS);
      const pass = page.locator('[data-pass]');
      await expect(pass.locator('[data-finished]')).toHaveText(
        `You finished ${PROGRAM}. It keeps its days until ${programDayWords(addDays(program!.endDateExclusive, -1))}.`,
        { timeout: 30_000 },
      );
      await expect(pass.getByRole('link', { name: 'Open Training' })).toBeVisible();
      await expect(pass.locator('[data-stop-program]')).toHaveCount(0);
      const held = (await page.locator('li[data-program] [data-refusal]').allTextContents()).map(
        normalized,
      );
      expect(held.length, 'a card held back').toBeGreaterThan(0);
      for (const sentence of held) expect(sentence.length).toBeGreaterThan(0);
      expect(await textOf(programCard(page, end.again!.listingId).locator('[data-refusal]'))).toBe(
        refusal,
      );
      await checkPage(page, 'j7-19-roula-programs');
    });
  });

  test('Marwan, a program finished two weeks ago and a new plan: Training’s rows; the second run’s sheet with his days and last time’s maxes, a max raised and lowered, “Not now” and the question answered by leaving, so nothing is saved; the program’s page says when he finished it; “Next: Strength Base 2” opens its page (L306, CX20b1)', async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    await asPerson(browser, ACCOUNTS.houseProgramDone, async (page) => {
      const writes: string[] = [];
      page.on('request', (request) => {
        if (request.method() !== 'GET' && /\/api\/(strength|training)\//.test(request.url())) {
          writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
        }
      });
      const tenantId = await houseTenantId(page);
      const shelf = await shelfRead(page, tenantId);
      const base1 = onShelf(shelf, PROGRAM);
      expect(base1.lastRun, 'Strength Base 1 run before').toBeTruthy();
      const squat = base1.maxes.find((max) => max.exerciseName === 'Back Squat');
      expect(squat, 'a Back Squat max').toBeDefined();

      // Training: the finished program's rows, from the end read.
      const endRead = page.waitForResponse(isProgramEndRead, { timeout: 30_000 });
      await page.goto('/training/program');
      const end = await endOf(endRead);
      const hero = page.locator('section.hero');
      await expect(hero.locator('.hero-eyebrow')).toHaveText('Program complete');
      expect((await hero.locator('[data-end-row]').allTextContents()).map(normalized)).toEqual(
        end.lines.map((line) => endWords(end, line, 'row')),
      );
      await checkPage(page, 'j7-20-marwan-training');

      // Programs → "Run it again, heavier": the sheet with his two days and the maxes he ran it with.
      await page.goto(PROGRAMS);
      const run = programCard(page, base1.listingId).getByRole('button', {
        name: `Run ${PROGRAM} again, heavier`,
      });
      await expect(run).toHaveText('Run it again, heavier', { timeout: 30_000 });
      await run.click();
      const sheet = page.getByRole('dialog', { name: `Run ${PROGRAM} again` });
      await expect(sheet).toBeVisible();
      const [soon, later] = [weekday(addDays(today, 2)), weekday(addDays(today, 5))];
      await expect(sheet.locator('[data-days-line]')).toHaveText(
        new RegExp(`^\\s*Your days: (${soon} and ${later}|${later} and ${soon})\\s*$`),
      );
      const words = sheet.locator('[data-last-run-words]');
      await expect(words).toHaveText(SAME_AS_LAST_TIME);
      const box = sheet.getByLabel('Back Squat', { exact: true });
      await expect(box).toHaveValue('100');
      const row = sheet.locator(`[data-max="${squat!.exerciseId}"]`);
      await expect(row).not.toContainText('Last time');
      await checkPage(page, 'j7-21-marwan-sheet');

      await box.fill('102.5');
      await expect(words).toHaveText('Heavier than last time on Back Squat.');
      await expect(row).toContainText('Last time 100 kg.');
      await checkPage(page, 'j7-22-marwan-sheet-heavier');
      await box.fill('97.5');
      await expect(words).toHaveText('Lighter than last time on Back Squat.');
      await expect(row).toContainText('Last time 100 kg.');

      // "Not now" with a number typed asks first; leaving discards it.
      await sheet.getByRole('button', { name: 'Not now' }).click();
      const leave = page.getByRole('dialog', { name: 'Discard what you typed?' });
      await expect(leave).toBeVisible();
      await checkPage(page, 'j7-23-marwan-leave-question');
      await leave.getByRole('button', { name: 'Discard' }).click();
      await expect(sheet).toHaveCount(0);

      // Opened again it reads the first sentence and the max on record: nothing was saved.
      await run.click();
      await expect(words).toHaveText(SAME_AS_LAST_TIME);
      await expect(box).toHaveValue('100');
      await sheet.getByRole('button', { name: 'Not now' }).click();
      await expect(sheet).toHaveCount(0);

      // The program's page: the day of his last workout in it, above "Run it again, heavier".
      const history = await api<{ items: { programName: string; date: string }[] }>(
        page,
        'GET',
        '/api/training/me/history',
        { tenantId },
      );
      const lastDay = history.body.items
        .filter((item) => item.programName === PROGRAM)
        .map((item) => item.date)
        .sort()
        .at(-1);
      expect(base1.lastRun!.lastWorkoutOn).toBe(lastDay);
      await page.goto(`${PROGRAMS}/${base1.listingId}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROGRAM, {
        timeout: 30_000,
      });
      const ranBefore = page.locator('[data-ran-before]');
      await expect(ranBefore).toHaveText(
        `You finished it on ${programDayWords(base1.lastRun!.lastWorkoutOn)}.`,
      );
      const start = page.locator('[data-program-foot] [data-start-program]');
      await expect(start).toHaveText(/^\s*Run it again, heavier\s*$/);
      const above = await ranBefore.evaluate(
        (line, button) =>
          (line.compareDocumentPosition(button as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
        await start.elementHandle(),
      );
      expect(above, 'the day said above the button').toBe(true);
      await checkPage(page, 'j7-24-marwan-program-page');

      // Training's "Next: Strength Base 2" opens its page, which offers its Start.
      await page.goto('/training/program');
      await page.locator('section.hero a[data-next-program]').click();
      await expect(page).toHaveURL(`${PROGRAMS}/${end.next!.listingId}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(NEXT_PROGRAM);
      await expect(page.locator('[data-program-foot] [data-start-program]')).toHaveText(
        /^\s*Start this program\s*$/,
      );
      await checkPage(page, 'j7-25-marwan-next-program');

      expect(writes, 'nothing saved: no max, no start').toEqual([]);
    });
  });

  test('Marwan’s second run sheet by keyboard alone: from the card to the sheet, a max typed up and said heavier, Escape asks, and “Discard” leaves with nothing saved (default 15)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await asPerson(browser, ACCOUNTS.houseProgramDone, async (page) => {
      const writes: string[] = [];
      page.on('request', (request) => {
        if (request.method() !== 'GET' && /\/api\/(strength|training)\//.test(request.url())) {
          writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
        }
      });
      await page.goto(PROGRAMS);
      const run = page.getByRole('button', { name: `Run ${PROGRAM} again, heavier` });
      await expect(run).toBeVisible({ timeout: 30_000 });
      await page.getByRole('heading', { level: 1, name: 'Programs' }).focus();
      await tabTo(page, run, 80);
      await page.keyboard.press('Enter');
      const sheet = page.getByRole('dialog', { name: `Run ${PROGRAM} again` });
      await expect(sheet).toBeVisible();
      const box = sheet.getByLabel('Back Squat', { exact: true });
      await tabTo(page, box, 15);
      await page.keyboard.press('Control+A');
      await page.keyboard.type('102.5');
      await expect(sheet.locator('[data-last-run-words]')).toHaveText(
        'Heavier than last time on Back Squat.',
      );
      await checkPage(page, 'j7-26-marwan-sheet-keyboard');

      await page.keyboard.press('Escape');
      const leave = page.getByRole('dialog', { name: 'Discard what you typed?' });
      await expect(leave).toBeVisible();
      await tabTo(page, leave.getByRole('button', { name: 'Discard' }), 10);
      expect(await focusedName(page)).toBe('Discard');
      await page.keyboard.press('Enter');
      await expect(sheet).toHaveCount(0);
      expect(writes, 'nothing saved').toEqual([]);
    });
  });
});

test('the staff’s side at 1440 × 900: the house’s Owner reads Roula’s page after her finish and Rawad’s after the put-back by their counts alone, the house’s Coach reads Rawad’s starter seven of eight again, and no bell holds a notice of a program’s end (CLI-013, CX14e, default 9)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  await asPerson(
    browser,
    ACCOUNTS.houseOwner,
    async (owner) => {
      await expect(owner.locator('#coach-today-heading')).toContainText('Nadim', {
        timeout: 30_000,
      });
      const tenantId = await houseTenantId(owner);
      // The Owner reads the business side alone (CLI-013): each plan and the week's workouts, nothing of a program.
      const header = owner.locator('.identity-card .plan-row .plan-line');
      for (const [name, still] of [
        ['Roula Khoury', 'j7-27-owner-roula'],
        ['Rawad Assaf', 'j7-28-owner-rawad'],
      ] as const) {
        await owner.goto('/clients');
        await owner.getByLabel('Search clients').fill(name);
        await owner.getByRole('link', { name, exact: true }).first().click();
        await expect(owner.getByRole('heading', { level: 1, name, exact: true })).toBeVisible({
          timeout: 30_000,
        });
        // The week's count joins the line once the overview answers.
        await expect(header).toHaveText([
          name === 'Roula Khoury' ? /^\s*Pro · 5 weeks · until .+$/ : /^\s*Free · no end date\s*$/,
          /^\s*Trains on their own · (\d+ workouts?|No workouts) this week\s*$/,
        ]);
        await expect(owner.locator('.identity-card')).not.toContainText(/complete|finished/i);
        await checkPage(owner, still);
      }
      for (const line of await bellLines(owner, tenantId)) {
        expect(line, 'the Owner’s notice').not.toMatch(END_WORDS);
      }
    },
    LAPTOP,
  );

  // The starter's count goes to the trainee's named coach, the house's Coach (CX14e, as journey-staff reads Fadi's):
  // Rawad's reads seven of eight again once the workout is removed.
  await asPerson(
    browser,
    ACCOUNTS.houseCoach,
    async (coach) => {
      await expect(coach.locator('#coach-today-heading')).toContainText(COACH, {
        timeout: 30_000,
      });
      await coach.goto('/clients');
      await coach.getByLabel('Search clients').fill('Rawad Assaf');
      await coach.getByRole('link', { name: 'Rawad Assaf', exact: true }).first().click();
      await expect(
        coach.getByRole('heading', { level: 1, name: 'Rawad Assaf', exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(coach.locator('.identity-card [data-trainee-week]')).toHaveText(
        `${STARTER} · 7 of 8 done`,
      );
      await checkPage(coach, 'j7-29-coach-rawad');
      for (const line of await bellLines(coach, await houseTenantId(coach))) {
        expect(line, 'the Coach’s notice').not.toMatch(END_WORDS);
      }
    },
    LAPTOP,
  );

  // Each trainee's bell after the end: nothing of it (default 9).
  for (const email of [ACCOUNTS.houseProgramLastDay, ACCOUNTS.houseStarterLastDay]) {
    await asPerson(browser, email, async (page) => {
      for (const line of await bellLines(page, await houseTenantId(page))) {
        expect(line, `${email}’s notice`).not.toMatch(END_WORDS);
      }
    });
  }
});
