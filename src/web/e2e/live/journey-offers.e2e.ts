import type { Browser, Locator, Page } from '@playwright/test';
import {
  ACCOUNTS,
  api,
  expect,
  memberships,
  requireLive,
  signIn,
  test,
  watchConsoleErrors,
} from './support';
import {
  addExerciseAndLog,
  checkPage,
  finishOnScreen,
  houseExerciseId,
  houseTenantId,
  LAPTOP,
  newContext,
  newProTrainee,
  newTrainee,
  ownWorkoutThroughApi,
  PHONE,
  startOwnWorkoutOnScreen,
  workoutSummary,
  type NewProTrainee,
  type NewTrainee,
} from './journey-support';

/**
 * Phase C's journey 5 (the trainee fix plan's CX46b2a), walked live on CX46a's demo at 360 × 800: TB Gym's offers from
 * the log on Today (CX21a, CX21b1) and "Not interested".
 *
 * 1. The demo's people as built, read only, nothing tapped that answers: Jana's stalled bench press, Rawad under the
 *    starter's last day and Yara after it ("After this: Strength Base 1."), Marwan and Carla on Pro with no program
 *    ("Pro is on until {day}."), each the one ask on Today with no fasting ask and no install banner beside it; and no
 *    card for Sami, Ghadi, Roula, Tony and Fadi, for Mira on Max (the read answers 200 with no offer) or for Atlas's
 *    Maya (the read answers 404).
 * 2. Two trainees the spec makes (the lead's call L304): one on Free with five workouts of their own made through the
 *    API (the bench press at 62.5 kg × 6, then at 65 kg × 6 four times: L307), one on Pro (newProTrainee). Their cards
 *    by keyboard alone and at 200% text; then "Not interested" on each: the card goes for good, focus lands on the day's
 *    heading, a sixth workout at the same set brings nothing back, Pro's line comes back and Programs offers every
 *    program as before. Journey 6's last step on the Pro trainee: a finish under Pro shows "Save as a routine" with no
 *    count and no price (CX21b2).
 * 3. Default 9: after both answers the house's Owner's Needs you and bell, and each trainee's bell, say nothing of an
 *    offer or an answer.
 *
 * It spends two sign-ups, and fills the house's Whish number for the booking alone (newProTrainee puts it back). It
 * leaves those two trainees with their answers. The demo's people are not changed.
 */
requireLive();

test.use(PHONE);

const PROGRAM = 'Strength Base 1';
const PROGRAMS = '/training/house-programs';
/** Free's price line for Pro's 5 weeks while the house's Whish number is empty (default 5, T24a's Plans you sell). */
const PRO_PRICE = 'With Pro · USD 10 for 5 weeks · paying opens soon.';
const STALL_NEXT = 'A program can get it moving again. Week 1 is free to read.';
/** A day as Today's plan line and the Pro-on card write it (houseDay): "Sat 16 Jan", or "15 Jan 2027" in another year. */
const HOUSE_DAY = String.raw`(?:\w{3} \d{1,2} \w{3}|\d{1,2} \w{3} \d{4})`;
/** Words that would mean an offer or an answer reached a bell or Needs you (default 9). */
const OFFER_WORDS = /offer|interested|stall|moving again|After this/i;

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

/** A day as houseDay writes it against today: "Sat 16 Jan" this year, "15 Jan 2027" in another. */
function houseDayWords(date: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  const month = at.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  if (date.slice(0, 4) !== today.slice(0, 4))
    return `${at.getUTCDate()} ${month} ${date.slice(0, 4)}`;
  const weekday = at.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  return `${weekday} ${at.getUTCDate()} ${month}`;
}

const today = houseToday();
/** Pro's 5 weeks booked today: its last day. */
const PRO_LAST_DAY = addDays(today, 34);

const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
const offerCard = (page: Page, kind?: 'ProOn' | 'AfterStarter' | 'Stall'): Locator =>
  page.locator(kind ? `[data-offer="${kind}"]` : '[data-offer]');
const dayHeading = (page: Page) => page.locator('#today-training-heading');
const isOffersRead = (url: string) => new URL(url).pathname === '/api/training/me/offers';
const normalized = (lines: string[]) => lines.map((line) => line.replace(/\s+/g, ' ').trim());

/** Today opened afresh, its day card drawn and the offers read answered, so a card that will draw has drawn. */
async function openToday(page: Page): Promise<void> {
  const offers = page.waitForResponse((response) => isOffersRead(response.url()), {
    timeout: 30_000,
  });
  await page.goto('/');
  await expect(dayHeading(page)).toBeVisible({ timeout: 30_000 });
  expect((await offers).status()).toBe(200);
  await expect(page.locator('.today-below')).not.toHaveClass(/today-below--waiting/, {
    timeout: 15_000,
  });
}

/** One ask at a time (L261): with an offer shown, no fasting ask and no install banner beside it. */
async function expectOneAsk(page: Page): Promise<void> {
  await expect(offerCard(page)).toHaveCount(1);
  await expect(page.locator('app-fasting-offer, app-install-card')).toHaveCount(0);
}

/** The offers read, as Today asks for it. */
async function offersRead(
  page: Page,
  tenantId: string,
): Promise<{ status: number; offer: { kind: string; subjectId: string } | null }> {
  const read = await api<{ offer: { kind: string; subjectId: string } | null }>(
    page,
    'GET',
    '/api/training/me/offers',
    { tenantId },
  );
  return { status: read.status, offer: read.status === 200 ? read.body.offer : null };
}

/** Programs opened with Pro's pass drawn: the name of every program's Start, in the page's order. */
async function programStarts(page: Page): Promise<string[]> {
  await page.goto(PROGRAMS);
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-start-program]').first()).toBeVisible();
  return normalized(
    await page
      .locator('[data-start-program]')
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent ?? ''),
      ),
  );
}

/** A demo person on a phone, closed after `work`, with the page's console quiet throughout. */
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
async function tabTo(page: Page, target: Locator, limit = 30): Promise<void> {
  for (let press = 0; press < limit; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test.describe('the demo’s people as built, read only', () => {
  test('Jana: the stalled bench press, labelled “TB Gym offer”, “See the programs” opening Programs, and “Not interested” beside it (CX21b1)', async ({
    browser,
  }) => {
    await asPerson(browser, ACCOUNTS.houseStalled, async (page) => {
      await openToday(page);
      const card = offerCard(page, 'Stall');
      await expect(card.locator('.label')).toHaveText('TB Gym offer');
      await expect(card.getByRole('heading', { level: 2 })).toHaveText(
        /^\s*Your Bench Press has been 65\skg\s×\s6 for three workouts\.\s*$/,
      );
      await expect(card.locator('p:not(.label)').first()).toHaveText(STALL_NEXT);
      const see = card.getByRole('link', { name: 'See the programs', exact: true });
      await expect(see).toHaveAttribute('href', PROGRAMS);
      await expect(card.getByRole('button', { name: 'Not interested' })).toBeVisible();
      await expectOneAsk(page);
      await checkPage(page, 'j5-01-jana-stall');

      await see.click();
      await expect(page).toHaveURL(new RegExp(`${PROGRAMS}$`));
      await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
      await checkPage(page, 'j5-02-jana-programs');
    });
  });

  test('Rawad on the starter’s last day: “After this: Strength Base 1.” under the day card, its facts and Pro’s price, “See it” opening its page, and the starter again as plain words (CX21b1, L269)', async ({
    browser,
  }) => {
    await asPerson(browser, ACCOUNTS.houseStarterLastDay, async (page) => {
      await openToday(page);
      const card = offerCard(page, 'AfterStarter');
      await expect(card.locator('.label')).toHaveText('TB Gym offer');
      await expect(card.getByRole('heading', { level: 2 })).toHaveText(`After this: ${PROGRAM}.`);
      await expect(card.locator('[data-offer-facts]')).toHaveText(
        /^\s*4 weeks · 2 days a week · for people (who’ve used a barbell|new to the gym)\.\s*$/,
      );
      await expect(card.locator('[data-offer-price]')).toHaveText(PRO_PRICE);
      await expect(card.locator('[data-offer-again]')).toHaveText(
        'or run the starter again, a little heavier, free.',
      );
      await expect(card.locator('[data-offer-again-link]')).toHaveCount(0);
      // Under the starter's day card: the card above it names the session due.
      const order = await page.evaluate(() => {
        const heading = document.querySelector('#today-training-heading');
        const offer = document.querySelector('[data-offer]');
        return heading && offer
          ? heading.compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING
          : 0;
      });
      expect(order, 'the offer under the day card').toBeTruthy();
      await expectOneAsk(page);
      await checkPage(page, 'j5-03-rawad-after-starter');

      const see = card.getByRole('link', { name: `See ${PROGRAM}`, exact: true });
      await expect(see).toHaveText('See it');
      await see.click();
      await expect(page).toHaveURL(/\/training\/house-programs\/[0-9a-f-]+$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(PROGRAM);
      await checkPage(page, 'j5-04-rawad-program-page');
    });
  });

  test('Yara, the starter finished: the same card under the start card, with “run the starter again” a link to Programs, where the starter’s card has “Run it again, a little heavier” (CX21b1, L269)', async ({
    browser,
  }) => {
    await asPerson(browser, ACCOUNTS.houseStarterFinished, async (page) => {
      await openToday(page);
      await expect(dayHeading(page)).toHaveText(/^\s*Your workout\s*$/);
      const card = offerCard(page, 'AfterStarter');
      await expect(card.getByRole('heading', { level: 2 })).toHaveText(`After this: ${PROGRAM}.`);
      await expect(card.locator('[data-offer-price]')).toHaveText(PRO_PRICE);
      await expect(card.locator('[data-offer-again]')).toHaveText(
        /^\s*or run the starter again, a little heavier, free\.\s*$/,
      );
      const again = card.locator('[data-offer-again-link]');
      await expect(again).toHaveText('run the starter again');
      await expect(again).toHaveAttribute('href', PROGRAMS);
      await expectOneAsk(page);
      await checkPage(page, 'j5-05-yara-after-starter');

      await again.click();
      await expect(page).toHaveURL(new RegExp(`${PROGRAMS}$`));
      const starter = page.locator('[data-starter="finished"]');
      await expect(starter.locator('[data-run-again]')).toHaveText(
        /^\s*Run it again, a little heavier\s*$/,
        { timeout: 30_000 },
      );
      await starter.scrollIntoViewIfNeeded();
      await checkPage(page, 'j5-06-yara-programs');
    });
  });

  for (const person of [
    { name: 'Marwan', email: ACCOUNTS.houseProgramDone, still: 'j5-07-marwan-pro-on' },
    { name: 'Carla', email: ACCOUNTS.houseProgramStopped, still: 'j5-08-carla-pro-on' },
  ]) {
    test(`${person.name}, Pro with no program holding days: “Pro is on until {day}.” with “Choose your program” opening Programs, and Start a workout outlined beside it (CX21b1, L89)`, async ({
      browser,
    }) => {
      await asPerson(browser, person.email, async (page) => {
        await openToday(page);
        const card = offerCard(page, 'ProOn');
        await expect(card.locator('.label')).toHaveText('TB Gym offer');
        await expect(card.getByRole('heading', { level: 2 })).toHaveText(
          new RegExp(`^\\s*Pro is on until ${HOUSE_DAY}\\.\\s*$`),
        );
        const choose = card.getByRole('link', { name: 'Choose your program', exact: true });
        await expect(choose).toHaveAttribute('href', PROGRAMS);
        await expect(choose).toHaveClass(/tb-button--filled/);
        await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--outlined/);
        await expect(card.getByRole('button', { name: 'Not interested' })).toBeVisible();
        // The card says the plan already: the plan line names no "runs until" beside it.
        await expect(page.locator('[data-plan-line]')).toHaveCount(0);
        await expectOneAsk(page);
        await checkPage(page, person.still);

        await choose.click();
        await expect(page).toHaveURL(new RegExp(`${PROGRAMS}$`));
        await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /, {
          timeout: 30_000,
        });
      });
    });
  }

  test('no card where none is due: Sami, Ghadi and Roula (a program running), Tony (a workout left open), Fadi (the starter before its last week), Mira on Max (200, no offer) and Atlas’s Maya (404) (CX21a, default 20)', async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    for (const email of [
      ACCOUNTS.housePro,
      ACCOUNTS.houseProRestDay,
      ACCOUNTS.houseProgramLastDay,
      ACCOUNTS.houseLeftOpen,
      ACCOUNTS.houseStartsToday,
      ACCOUNTS.houseMax,
    ]) {
      await asPerson(browser, email, async (page) => {
        await openToday(page);
        await expect(offerCard(page), `no offer on ${email}’s Today`).toHaveCount(0);
        const read = await offersRead(page, await houseTenantId(page));
        expect(read, `${email}’s offers read`).toEqual({ status: 200, offer: null });
      });
    }

    // A coach's client: Atlas's Today reads no offers, and the route answers 404 in a coach's space.
    await asPerson(browser, ACCOUNTS.maya, async (page) => {
      await expect(page.locator('h1').first()).toBeVisible();
      const atlas = (await memberships(page))[0]!;
      expect((await offersRead(page, atlas.tenantId)).status).toBe(404);
      await page.goto('/');
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
      await expect(offerCard(page)).toHaveCount(0);
    });
  });
});

test.describe.serial('“Not interested”, on two trainees the spec makes (L304)', () => {
  /** On Free, with the bench press stalled at 65 kg × 6 (L307). */
  let stalled: NewTrainee | undefined;
  /** On Pro from today, with no program. */
  let pro: NewProTrainee | undefined;
  let benchPress = '';
  let errors: string[] = [];

  function both(): { stalled: NewTrainee; pro: NewProTrainee } {
    if (!stalled || !pro) throw new Error('No trainees: the sign-ups failed in beforeAll.');
    return { stalled, pro };
  }

  function expectQuiet(): void {
    expect(realErrors(errors.splice(0))).toEqual([]);
  }

  /** The bench press at a set, in one workout of one's own finished through the API. */
  const benchWorkout = (trainee: NewTrainee, load: number) =>
    ownWorkoutThroughApi(trainee.page, trainee.tenantId, [
      { exerciseId: benchPress, load, repetitions: 6 },
    ]);

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    stalled = await newTrainee(browser, { firstName: 'Nisrine' });
    errors = watchConsoleErrors(stalled.page);
    benchPress = await houseExerciseId(stalled.page, stalled.tenantId, 'Bench Press');
    // A record at 62.5 kg, a heavier one at 65 kg, then the same set three times more: the newest three hold it.
    for (const load of [62.5, 65, 65, 65, 65]) await benchWorkout(stalled, load);
    pro = await newProTrainee(browser, { firstName: 'Bassel' });
    // Both trainees' pages report to the one list.
    pro.page.on('pageerror', (error) => errors.push(error.message));
    pro.page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
  });

  test.afterAll(async () => {
    await stalled?.context.close();
    await pro?.context.close();
  });

  test('the stall card and the Pro-on card read from the server, by keyboard alone from the day’s card to the offer and “Not interested”, and at 200% text', async () => {
    test.setTimeout(180_000);
    const { stalled, pro } = both();

    const stall = await offersRead(stalled.page, stalled.tenantId);
    expect(stall.offer?.kind).toBe('Stall');
    expect(stall.offer?.subjectId).toBe(benchPress);
    expect((await offersRead(pro.page, pro.tenantId)).offer?.kind).toBe('ProOn');

    for (const { page, kind, link, label } of [
      { page: stalled.page, kind: 'Stall', link: 'See the programs', label: 'stall' },
      { page: pro.page, kind: 'ProOn', link: 'Choose your program', label: 'pro-on' },
    ] as const) {
      await openToday(page);
      const card = offerCard(page, kind);
      await expect(card).toBeVisible();
      if (kind === 'Stall') {
        await expect(card.getByRole('heading', { level: 2 })).toHaveText(
          /^\s*Your Bench Press has been 65\skg\s×\s6 for three workouts\.\s*$/,
        );
      } else {
        await expect(card.getByRole('heading', { level: 2 })).toHaveText(
          `Pro is on until ${houseDayWords(PRO_LAST_DAY)}.`,
        );
      }
      await expectOneAsk(page);

      // By keyboard: from the day's heading, Tab reaches the offer's link and then "Not interested".
      await dayHeading(page).focus();
      await tabTo(page, card.getByRole('link', { name: link, exact: true }));
      await page.keyboard.press('Tab');
      expect(await focusedName(page)).toBe('Not interested');
      await checkPage(page, `j5-09-${label}-keyboard`);

      await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
      try {
        await card.scrollIntoViewIfNeeded();
        await checkPage(page, `j5-10-${label}-200`);
      } finally {
        await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
      }
    }
    expectQuiet();
  });

  test('“Not interested” on the stall: the card goes, focus lands on the day’s heading, it stays gone after a reload, and a sixth workout at the same set brings nothing back (CX21a’s quiet days, L267)', async () => {
    test.setTimeout(180_000);
    const { stalled } = both();
    const { page, tenantId } = stalled;
    await openToday(page);
    const card = offerCard(page, 'Stall');
    const [answer] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          /\/api\/training\/me\/offers\/Stall\/[0-9a-f-]+\/not-interested$/.test(
            new URL(response.url()).pathname,
          ),
      ),
      card.getByRole('button', { name: 'Not interested' }).click(),
    ]);
    expect(answer.status()).toBe(204);
    await expect(offerCard(page)).toHaveCount(0);
    await expect(dayHeading(page)).toBeFocused();
    // The slot is free again: the fasting ask or the install banner may take it, never a second offer.
    await checkPage(page, 'j5-11-stall-answered');

    await openToday(page);
    await expect(offerCard(page)).toHaveCount(0);
    expect((await offersRead(page, tenantId)).offer).toBeNull();

    // The same set a fourth time: still a stall by the rule, and still no offer after the answer.
    await benchWorkout(stalled, 65);
    await openToday(page);
    await expect(offerCard(page)).toHaveCount(0);
    expect((await offersRead(page, tenantId)).offer).toBeNull();
    await checkPage(page, 'j5-12-stall-sixth-workout');
    expectQuiet();
  });

  test('“Not interested” on Pro-on: the card goes, the plan’s line “Pro runs until {date}.” comes back, and Programs still offers every program (CX21b1, L262)', async () => {
    test.setTimeout(180_000);
    const { pro } = both();
    const { page, tenantId } = pro;
    // What Programs offers before the answer: every program's Start, to be read again after it.
    const offered = await programStarts(page);
    expect(offered).toContain(`Start ${PROGRAM}`);
    await openToday(page);
    const card = offerCard(page, 'ProOn');
    await expect(page.locator('[data-plan-line]')).toHaveCount(0);
    const [answer] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          /\/api\/training\/me\/offers\/ProOn\/[0-9a-f-]+\/not-interested$/.test(
            new URL(response.url()).pathname,
          ),
      ),
      card.getByRole('button', { name: 'Not interested' }).click(),
    ]);
    expect(answer.status()).toBe(204);
    await expect(offerCard(page)).toHaveCount(0);
    await expect(dayHeading(page)).toBeFocused();
    await expect(page.locator('[data-plan-line]')).toHaveText(
      `Pro runs until ${houseDayWords(PRO_LAST_DAY)}.`,
    );
    // Start a workout takes the filled look back once the offer has gone.
    await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--filled/);
    await checkPage(page, 'j5-13-pro-on-answered');

    await openToday(page);
    await expect(offerCard(page)).toHaveCount(0);
    expect((await offersRead(page, tenantId)).offer).toBeNull();

    // Programs: nothing held back by the answer; every program it offered can still start.
    expect(await programStarts(page)).toEqual(offered);
    await expect(page.locator('[data-refusal]')).toHaveCount(0);
    await checkPage(page, 'j5-14-pro-programs');
    expectQuiet();
  });

  test('under Pro a finish shows “Save as a routine” with no count and no price (journey 6’s last step; CX21b2, default 12)', async () => {
    test.setTimeout(180_000);
    const { page } = both().pro;
    await startOwnWorkoutOnScreen(page);
    await addExerciseAndLog(page, 'Back Squat', '60', '5');
    await finishOnScreen(page);
    const summary = workoutSummary(page);
    await expect(summary.locator('[data-save-routine]')).toHaveText(/^\s*Save as a routine\s*$/);
    await expect(
      summary.locator('[data-routine-count], [data-routine-limit], [data-price-line]'),
    ).toHaveCount(0);
    await summary.locator('[data-save-routine]').scrollIntoViewIfNeeded();
    await checkPage(page, 'j5-15-pro-finish');
    expectQuiet();
  });

  test('default 9: after both answers the house’s Owner’s Needs you and bell, and each trainee’s bell, say nothing of an offer or an answer', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const { stalled, pro } = both();
    const names = /Nisrine|Bassel/;

    for (const trainee of [stalled, pro]) {
      const bell = await api<{ items: { title: string; body: string }[] }>(
        trainee.page,
        'GET',
        '/api/notifications?take=50',
        { tenantId: trainee.tenantId },
      );
      expect(bell.status).toBe(200);
      for (const item of bell.body.items) {
        expect(`${item.title} ${item.body}`, 'a trainee’s notice').not.toMatch(OFFER_WORDS);
      }
    }

    await asPerson(
      browser,
      ACCOUNTS.houseOwner,
      async (owner) => {
        await expect(owner.locator('#coach-today-heading')).toContainText('Nadim', {
          timeout: 30_000,
        });
        await expect(owner.locator('#needs-heading')).toContainText('Needs you');
        const rows = normalized(await owner.locator('li.need').allTextContents());
        for (const row of rows) {
          expect(row, 'a Needs you row').not.toMatch(OFFER_WORDS);
          expect(row, 'a Needs you row about the two trainees').not.toMatch(names);
        }
        const bell = await api<{ items: { title: string; body: string }[] }>(
          owner,
          'GET',
          '/api/notifications?take=50',
          { tenantId: await houseTenantId(owner) },
        );
        expect(bell.status).toBe(200);
        for (const item of bell.body.items) {
          expect(`${item.title} ${item.body}`, 'the Owner’s notice').not.toMatch(OFFER_WORDS);
        }
        await checkPage(owner, 'j5-16-owner-today');
      },
      LAPTOP,
    );
  });
});
