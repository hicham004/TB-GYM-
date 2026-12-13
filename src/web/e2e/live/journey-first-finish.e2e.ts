import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Browser, Locator, Page } from '@playwright/test';
import { expectWordsWhole } from '../words-whole';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  addExerciseAndLog,
  biggerText,
  checkPage,
  finishOnScreen,
  houseTenantId,
  newContext,
  newTrainee,
  PHONE,
  workoutSummary,
  type NewTrainee,
} from './journey-support';

/**
 * The trainee fix plan's CX48b2 (the walk, phase G's first finish and phase C's faults), journeys 2 to 4, walked live at
 * 360 x 800 on a fresh demo without the trainer partner's sheet, nothing mocked (CX48b2b).
 *
 * Journey 2, the calendar ask (CX29b1, NOT-038). A new trainee, on an iPhone's browser, walks the first run on screen:
 * follow, never trained, Thursday and Saturday, "Get stronger"; the reveal reads "Then the same moves each week." under
 * Full Body Starter (CX47b, journey 4's reveal). Day A is started from its page on whatever day the walk runs, past the
 * health self-check, one set logged, then finished: "Want a reminder before {day}'s session?" names the first chosen day
 * after the house's today, "Session time" filled at the start's half hour; 18:30 typed, "Add to my calendar" downloads
 * training.ics, read as text and deleted (the lead's call L432): one weekly "Training · TB Gym" on Thursdays and
 * Saturdays at 18:30 from that day, in the house's zone with its VTIMEZONE, an alarm 30 minutes before, naming nobody.
 * A second finish asks nothing; Your answers says "Used for your week and reminders". A second trainee, on an Android
 * phone, logs alone on the same days: the ask's link is Google's "add event" address with the same days, time and zone,
 * read and never followed, and "Not now" closes it.
 *
 * Journey 3, the install moment (CX29b2). The first trainee meets "Keep TB Gym on your home screen" after the ask, with
 * the four iPhone steps and the quiet line; Today shows no install banner; Me's card has the new steps. A third
 * trainee, on an iPhone, does the ask at 200% text by keyboard alone: "Not now" hands focus to the card's heading and
 * the card's "Not now" to Back to Today. Atlas's Maya, read only, keeps the banner at Today's foot and meets no
 * calendar ask (the file answers 404 for a coach's client). "Install app" stays the mocked spec's: this browser is
 * private and offers no install.
 *
 * Journey 4, phase C's faults read again on the demo's people, read only (CX47a to CX47c2): Today's bar on Mira, Ghadi
 * and Sami, each pair lettered by its session's place in its program week, the line's week that of today's session or
 * the next one this house week, its count what the bar draws, all read against the trainee's program; then at 360 px
 * with 200% text Tony's player with no time in its header and the kit's "Finish workout?" title whole (answered "Keep
 * training"), Sami's Training hero and a past workout's heading whole, and Wael's own tiles and a past workout of
 * Wael's own whole. The staff's side (Carla's stopped program, Tony's plan closed) is journey-staff's part 12 (CX47b).
 *
 * The three trainees are the spec's own sign-ups and keep what they did, as journey-door's does; no demo person is
 * changed. Nothing a file holds reaches a log line beyond the fields checked. Each journey's taps are noted on its test.
 */
requireLive();

test.use(PHONE);

/** Phones' browsers, as CX29b1's and CX29b2's checks named them. */
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
type Weekday = (typeof WEEKDAYS)[number];

/** The days every trainee here chooses, in the plan's words: Thursday and Saturday. */
const DAYS: readonly Weekday[] = ['Thursday', 'Saturday'];
const BY_DAY = 'TH,SA';

/** The time typed in "Session time" before the press. */
const SESSION_TIME = '18:30';

/** The event's title, as CX29a's file and Google's link both write it. */
const TITLE = 'Training · TB Gym';

/** The four iPhone steps after the first (whose ⋯ is heard as "More"), and the quiet line (CX29b2, L423). */
const LATER_STEPS = ['Choose Add to Home Screen', 'Keep Open as Web App on', 'Tap Add'];
const STEPS_NOTE = 'If you see a Share button in the bar, tap it instead of';

const barOf = (page: Page): Locator => page.locator('section.today-week--bar app-week-bar');
const calendarAsk = (page: Page): Locator => page.locator('app-finish-calendar');
const finishCard = (page: Page): Locator =>
  page.locator('app-install-card section[data-install="finish"]');

/**
 * Taps as live-journey.md counts them, a click, a key that acts or a box filled, noted step by step: each mark says the
 * taps since the one before. The shared helpers' own clicks (a workout of one's own, journey-support.ts) are not counted.
 */
class Taps {
  private count = 0;
  private last = 0;
  private readonly marks: string[] = [];
  async tap(target: Locator): Promise<void> {
    this.count++;
    await target.click();
  }
  async fill(target: Locator, value: string): Promise<void> {
    this.count++;
    await target.fill(value);
  }
  async key(page: Page, key: string): Promise<void> {
    if (key === 'Enter' || key === 'Space') this.count++;
    await page.keyboard.press(key);
  }
  /** A box filled by keyboard. */
  typed(): void {
    this.count++;
  }
  mark(what: string): void {
    this.marks.push(`${what}: ${this.count - this.last}`);
    this.last = this.count;
  }
  /** Taps until now are a helper's, left out of the next step. */
  skip(): void {
    this.last = this.count;
  }
  note(journey: string): void {
    test
      .info()
      .annotations.push({ type: 'taps', description: `${journey}: ${this.marks.join('; ')}` });
  }
}

const weekdayOf = (day: string): Weekday =>
  WEEKDAYS[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7];
const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The first chosen weekday after the house's today, as CX29a's file and the ask count it (L410). */
function firstChosenAfter(today: string): string {
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = addDays(today, ahead);
    if (DAYS.includes(weekdayOf(day))) return day;
  }
  throw new Error('no chosen day');
}

/** "tomorrow’s" or "Thursday’s", as the ask names the day (L418). */
function askHeading(today: string): string {
  const day = firstChosenAfter(today);
  const words = addDays(today, 1) === day ? 'tomorrow’s' : `${weekdayOf(day)}’s`;
  return `Want a reminder before ${words} session?`;
}

/** The house's today and zone, as the player reads them. */
async function houseClock(page: Page, tenantId: string): Promise<{ today: string; zone: string }> {
  const upcoming = await api<{ localDate: string; timeZoneId: string }>(
    page,
    'GET',
    '/api/training/me/upcoming',
    { tenantId },
  );
  expect(upcoming.status, JSON.stringify(upcoming.body)).toBe(200);
  return { today: upcoming.body.localDate, zone: upcoming.body.timeZoneId };
}

/** The half hours the box may start at: when the workout started, `minutes` ago or less, to the nearest half hour. */
function startHalfHours(zone: string, minutes: number): string[] {
  const seen = new Set<string>();
  for (let back = 0; back <= minutes; back++) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(Date.now() - back * 60_000));
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
    const rounded = (Math.round((part('hour') * 60 + part('minute')) / 30) * 30) % (24 * 60);
    const pad = (value: number) => String(value).padStart(2, '0');
    seen.add(`${pad(Math.floor(rounded / 60))}:${pad(rounded % 60)}`);
  }
  return [...seen];
}

/** Console errors without the browser's own "Failed to load resource" lines, which the app answers itself. */
const realErrors = (lines: readonly string[]): string[] =>
  lines.filter((line) => !/Failed to load resource/.test(line));

/**
 * A trainee who logs alone on Thursdays and Saturdays: the first run ended through its API with those answers and no
 * starter, as "Just log my workouts" after the questions ends it (CLI-032, "with the answers alone").
 */
async function loggerOnTheDays(trainee: NewTrainee): Promise<void> {
  const { page, tenantId } = trainee;
  const run = await api<{ due: boolean; version: number }>(
    page,
    'GET',
    '/api/client-profile/me/first-run',
    { tenantId },
  );
  expect(run.status, JSON.stringify(run.body)).toBe(200);
  expect(run.body.due, 'the first run is due').toBe(true);
  const ended = await api(page, 'POST', '/api/client-profile/me/first-run', {
    tenantId,
    body: {
      answers: {
        experience: 'NeverOrNotForYears',
        place: null,
        days: [...DAYS],
        goal: 'GetStronger',
      },
      starterListingId: null,
      startsOn: null,
      version: run.body.version,
      idempotencyKey: randomUUID(),
    },
  });
  expect(ended.status, JSON.stringify(ended.body)).toBe(200);
}

/** A workout of one's own from Today's "Start a workout", one set of Back Squat logged, finished on screen. */
async function ownWorkoutFinished(page: Page, taps: Taps): Promise<void> {
  await page.goto('/');
  const start = page
    .locator('section.today-card')
    .getByRole('button', { name: 'Start a workout', exact: true });
  await expect(start).toBeVisible({ timeout: 30_000 });
  await taps.tap(start);
  await page.waitForURL(
    (url) => url.pathname === '/training/today' && url.searchParams.has('sessionId'),
  );
  await addExerciseAndLog(page, 'Back Squat', '40', '8');
  await finishOnScreen(page);
}

// ---------- Journey 2 and the first half of journey 3 ----------

test('journey 2: Thursday and Saturday chosen on the first run, Day A finished, the calendar ask with the file read; journey 3: the card after it, Today without the banner, Me’s card; a second finish asks nothing (CX29b1, CX29b2, CX47b)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const taps = new Taps();
  const trainee = await newTrainee(browser, {
    firstName: 'Calendar',
    endFirstRun: false,
    userAgent: IPHONE,
  });
  const { page, tenantId, email } = trainee;
  const errors = watchConsoleErrors(page);
  try {
    // The first run on screen: follow, never trained, Thursday and Saturday, Get stronger.
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('How do you want to start?', { timeout: 30_000 });
    await taps.tap(page.locator('[data-way="follow"]'));
    await expect(heading).toHaveText('How long have you trained?');
    await taps.tap(page.getByRole('button', { name: 'Never, or not for years', exact: true }));
    await expect(heading).toHaveText(/Where will you train\?|Which days suit you\?/);
    if ((await heading.textContent())?.includes('Where')) {
      await taps.tap(page.getByRole('button', { name: 'A gym', exact: true }));
    }
    await expect(heading).toHaveText('Which days suit you?');
    for (const day of DAYS) {
      const letter = page.locator(`button.letter[data-day="${day}"]`);
      await taps.tap(letter);
      await expect(letter).toHaveAttribute('aria-pressed', 'true');
    }
    // In the house week's order, whichever day it starts on.
    await expect(page.locator('[data-line]')).toHaveText(
      /^(Thursday and Saturday|Saturday and Thursday)\. Two is enough to start; you can move them any week\.$/,
    );
    await taps.tap(page.locator('[data-next]'));
    await expect(heading).toHaveText('What do you want most?');
    await taps.tap(page.getByRole('button', { name: 'Get stronger', exact: true }));

    // The reveal: the free starter, whose later weeks are the same lifts, so no "heavier" (CX47b, L321).
    await expect(heading).toHaveText('Your week.');
    const reveal = page.locator('[data-week-card]');
    await expect(reveal).toBeVisible({ timeout: 30_000 });
    await expect(reveal.locator('#first-run-program strong')).toHaveText('Full Body Starter');
    await expect(reveal.locator('[data-goal-line]')).toHaveText('Then the same moves each week.');
    await expect(page.locator('[data-day-open] h2')).toHaveText(/^Day A · (Thursday|Saturday)$/);
    await checkPage(page, 'j2-01-reveal');
    taps.mark('the first run to the reveal');
    await taps.tap(page.locator('[data-open-week]'));
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });

    // Today: no install banner in TB Gym's own space (L422). Day A's page from the card, on whatever day this runs.
    const clock = await houseClock(page, tenantId);
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('app-install-card section')).toHaveCount(0);
    await taps.tap(page.locator('section.today-card a[href^="/training/house-sessions/"]').first());
    await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/);
    await expect(heading).toHaveText('Day A');
    await taps.tap(page.getByRole('button', { name: 'Start Day A', exact: true }));
    const health = page.getByRole('dialog', { name: 'Before you start' });
    await expect(health).toBeVisible();
    for (let index = 0; index < 3; index++) {
      await taps.tap(health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }));
    }
    await taps.tap(health.locator('[data-health-continue]'));
    await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });

    // One set: the first weighted set asks kg or lb (CX01).
    const first = page.locator('.set-card').first();
    await taps.fill(first.getByRole('spinbutton', { name: 'Actual weight', exact: true }), '8');
    await taps.tap(first.getByRole('button', { name: 'Log set' }));
    const units = page.getByRole('dialog', { name: 'kg or lb?' });
    await taps.tap(units.getByRole('button', { name: '20 kg' }));
    await expect(page.locator('.logged-set').first()).toHaveText('8 kg × 8');
    await page
      .getByRole('timer')
      .getByRole('button', { name: 'Skip' })
      .click({ timeout: 5_000 })
      .catch(() => undefined);
    await taps.tap(page.getByRole('button', { name: 'Finish workout', exact: true }));
    await taps.tap(
      page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', {
        name: 'Confirm finish',
      }),
    );
    const summary = workoutSummary(page);
    await expect(summary.locator('[data-finish-day]')).toHaveText('Day A done.', {
      timeout: 30_000,
    });
    taps.mark('Day A finished');

    // The ask: the first chosen day after the house's today, the box at the start's half hour.
    const ask = calendarAsk(page);
    await expect(ask.locator('h3')).toHaveText(askHeading(clock.today));
    const box = ask.getByRole('textbox', { name: 'Session time' });
    expect(startHalfHours(clock.zone, 15)).toContain(await box.inputValue());
    // No card until the ask is answered (L421).
    await expect(finishCard(page)).toHaveCount(0);
    await checkPage(page, 'j2-02-ask');

    await taps.fill(box, SESSION_TIME);
    const add = ask.getByRole('link', { name: 'Add to my calendar' });
    await expect(add).toHaveAttribute(
      'href',
      `/api/client-profile/me/training-calendar?at=${SESSION_TIME}&tenantId=${tenantId}`,
    );
    const downloading = page.waitForEvent('download');
    await taps.tap(add);
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('training.ics');
    const path = await download.path();
    const raw = readFileSync(path, 'utf8');
    await download.delete();
    readTheFile(raw, clock, email);
    taps.mark('the file added');

    // The line takes focus; the card follows the answered ask (L417, L421) with the four steps and the quiet line.
    const line = page.locator('[data-calendar-added]');
    await expect(line).toHaveText('Save the events in your calendar.');
    await expect(line).toBeFocused();
    const card = finishCard(page);
    await expect(card.locator('h3')).toHaveText('Keep TB Gym on your home screen');
    await expectIphoneSteps(card);
    await checkPage(page, 'j3-01-card-after-add');
    await taps.tap(card.getByRole('button', { name: 'Not now' }));
    await expect(finishCard(page)).toHaveCount(0);
    await expect(summary.locator('a.finish-home')).toBeFocused();
    await taps.tap(summary.locator('a.finish-home'));
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('#today-training-heading')).toHaveText('Day A done.', {
      timeout: 30_000,
    });
    await expect(page.locator('app-install-card section')).toHaveCount(0);
    await checkPage(page, 'j3-02-today-no-banner');
    taps.mark('back on Today');

    // A second finish asks nothing and offers no card: only the first carries firstWorkout.
    await startSecondWorkout(page, tenantId);
    await addExerciseAndLog(page, 'Back Squat', '40', '8');
    await finishOnScreen(page);
    await expect(calendarAsk(page)).toHaveCount(0);
    await expect(page.locator('app-install-card section')).toHaveCount(0);
    await checkPage(page, 'j2-03-second-finish');

    // Your answers: the days line's use; Me's card with the iPhone's steps.
    await page.goto('/profile');
    const days = page.locator('[data-answer="days"]');
    await expect(days.locator('.use')).toHaveText('Used for your week and reminders', {
      timeout: 30_000,
    });
    await expect(days).toContainText('Thu');
    await expect(days).toContainText('Sat');
    await checkPage(page, 'j2-04-your-answers');
    await page.goto('/me');
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible({
      timeout: 30_000,
    });
    const meCard = page.locator('app-install-card section[data-install="card"]');
    await expect(meCard.locator('h2')).toHaveText('Add TB Gym to your home screen');
    await expectIphoneSteps(meCard);
    await meCard.scrollIntoViewIfNeeded();
    await checkPage(page, 'j3-03-me-card');
    taps.note('journey 2, first trainee');
    expect(realErrors(errors), 'the console stayed quiet').toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('journey 2: an Android phone’s ask links to Google’s “add event” with the same days, time and zone, read and not followed, and “Not now” closes it (CX29b1, L432)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const taps = new Taps();
  const trainee = await newTrainee(browser, {
    firstName: 'Android',
    endFirstRun: false,
    userAgent: ANDROID,
  });
  const { page, tenantId } = trainee;
  const errors = watchConsoleErrors(page);
  try {
    await loggerOnTheDays(trainee);
    const clock = await houseClock(page, tenantId);
    await ownWorkoutFinished(page, taps);
    taps.skip();

    const ask = calendarAsk(page);
    await expect(ask.locator('h3')).toHaveText(askHeading(clock.today));
    const box = ask.getByRole('textbox', { name: 'Session time' });
    await taps.fill(box, SESSION_TIME);
    const add = ask.getByRole('link', { name: 'Add to my calendar' });
    await expect(add).toHaveAttribute('target', '_blank');
    await expect(add).toHaveAttribute('rel', 'noopener noreferrer');
    const address = new URL((await add.getAttribute('href')) ?? '');
    expect(`${address.origin}${address.pathname}`).toBe(
      'https://calendar.google.com/calendar/render',
    );
    const first = firstChosenAfter(clock.today).replaceAll('-', '');
    expect(Object.fromEntries(address.searchParams)).toEqual({
      action: 'TEMPLATE',
      text: TITLE,
      dates: `${first}T183000/${first}T193000`,
      ctz: clock.zone,
      recur: `RRULE:FREQ=WEEKLY;BYDAY=${BY_DAY}`,
    });
    await checkPage(page, 'j2-05-android-ask');

    // "Not now" closes the ask; this browser offers no install, so focus goes on to Back to Today.
    await taps.tap(ask.getByRole('button', { name: 'Not now' }));
    await expect(calendarAsk(page)).toHaveCount(0);
    await expect(page.locator('app-install-card section')).toHaveCount(0);
    await expect(workoutSummary(page).locator('a.finish-home')).toBeFocused();
    await checkPage(page, 'j2-06-android-not-now');
    taps.mark('the time typed, the link read and Not now');
    taps.note('journey 2, Android');
    expect(realErrors(errors), 'the console stayed quiet').toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('journey 3: on an iPhone at 200% text by keyboard alone, the ask’s box, its link and “Not now”, then the card’s heading focused with the four steps and its “Not now” to Back to Today (CX29b1, CX29b2)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const taps = new Taps();
  const trainee = await newTrainee(browser, {
    firstName: 'Keyboard',
    endFirstRun: false,
    userAgent: IPHONE,
  });
  const { page, tenantId } = trainee;
  const errors = watchConsoleErrors(page);
  try {
    await loggerOnTheDays(trainee);
    const clock = await houseClock(page, tenantId);
    await ownWorkoutFinished(page, taps);
    taps.skip();
    await biggerText(page);
    const summary = workoutSummary(page);
    const ask = calendarAsk(page);
    await expect(ask.locator('h3')).toHaveText(askHeading(clock.today));
    await expectWordsWhole(ask.locator('h3'));
    await checkPage(page, 'j3-04-ask-200');

    // By keyboard: from the finish's heading to the box, "7pm" typed, the link following it, then "Not now".
    const box = ask.getByRole('textbox', { name: 'Session time' });
    await summary.locator('h2').first().focus();
    await tabTo(page, box);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('7pm');
    taps.typed();
    const add = ask.getByRole('link', { name: 'Add to my calendar' });
    await expect(add).toHaveAttribute(
      'href',
      `/api/client-profile/me/training-calendar?at=19:00&tenantId=${tenantId}`,
    );
    await tabTo(page, add);
    await tabTo(page, ask.getByRole('button', { name: 'Not now' }));
    await taps.key(page, 'Enter');
    await expect(calendarAsk(page)).toHaveCount(0);

    // The card's heading takes focus; the steps whole at 200% text; its "Not now" hands focus to Back to Today.
    const card = finishCard(page);
    await expect(card.locator('h3')).toBeFocused();
    await expectIphoneSteps(card);
    // The first step and the quiet line hold a word heard only by a screen reader ("More"), clipped to a pixel.
    await expectWordsWhole(card.locator('h3, ol.steps > li:nth-child(n+2)'));
    await checkPage(page, 'j3-05-card-200-keyboard');
    await tabTo(page, card.getByRole('button', { name: 'Not now' }));
    await taps.key(page, 'Enter');
    await expect(finishCard(page)).toHaveCount(0);
    await expect(summary.locator('a.finish-home')).toBeFocused();
    await taps.key(page, 'Enter');
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('section.today-card')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('app-install-card section')).toHaveCount(0);
    await checkPage(page, 'j3-06-today-200');
    taps.mark('the time typed, Not now, the card’s Not now and Back to Today, by keyboard');
    taps.note('journey 3, keyboard at 200%');
    expect(realErrors(errors), 'the console stayed quiet').toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('journey 3: Atlas’s Maya on an iPhone, read only, keeps the install banner at Today’s foot with the new steps and Me’s card, and meets no calendar ask (CX29b2, NOT-037)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await newContext(browser, PHONE, IPHONE);
  try {
    const page = await context.newPage();
    const errors = watchConsoleErrors(page);
    await signIn(page, ACCOUNTS.maya);
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    const banner = page.locator('app-install-card section[data-install="banner"]');
    await expect(banner.locator('h2')).toHaveText('Add TB Gym to your home screen', {
      timeout: 30_000,
    });
    await expectIphoneSteps(banner);
    await expect(page.locator('app-finish-calendar')).toHaveCount(0);
    await banner.scrollIntoViewIfNeeded();
    await checkPage(page, 'j3-07-maya-today');
    // The weekly file is the house's alone: a coach's client's read answers 404 (NOT-037).
    const spaces = await api<{ tenantId: string; isHouse?: boolean }[]>(
      page,
      'GET',
      '/api/tenants',
    );
    const atlas = spaces.body.find((space) => space.isHouse !== true);
    expect(atlas, 'Maya’s coaching space').toBeDefined();
    const file = await api(page, 'GET', '/api/client-profile/me/training-calendar?at=18:30', {
      tenantId: atlas!.tenantId,
    });
    expect(file.status, 'no calendar file for a coach’s client').toBe(404);
    await page.goto('/me');
    const card = page.locator('app-install-card section[data-install="card"]');
    await expectIphoneSteps(card);
    await card.scrollIntoViewIfNeeded();
    await checkPage(page, 'j3-08-maya-me');
    expect(realErrors(errors), 'the console stayed quiet').toEqual([]);
  } finally {
    await context.close();
  }
});

// ---------- Journey 4 ----------

interface WeekRead {
  readonly localDate: string;
  readonly weekStart: string;
  readonly standing: {
    readonly kind: string;
    readonly programName: string | null;
    readonly paused: boolean;
  } | null;
}

interface ProgramRead {
  readonly localDate: string;
  readonly program: {
    readonly name: string;
    readonly weekCount: number;
    readonly currentWeekNumber: number | null;
    readonly weeks: readonly {
      readonly weekNumber: number;
      readonly sessions: readonly {
        readonly name: string;
        readonly scheduledDate: string;
        readonly state: string;
        readonly startedOn?: string | null;
      }[];
    }[];
  } | null;
}

/** What Today's bar should draw this house week, read from the trainee's program alone (TRN-052). */
interface ExpectedBar {
  readonly letters: Record<string, string>;
  readonly spoken: string[];
  readonly line: string;
  readonly done: number;
  readonly planned: number;
  readonly why: string;
  readonly trainingToday: { week: number; weeks: number } | null;
}

function expectedBar(week: WeekRead, read: ProgramRead): ExpectedBar {
  const program = read.program!;
  const start = week.weekStart;
  const end = addDays(start, 7);
  const today = week.localDate;
  const sessions = program.weeks.flatMap((programWeek) => {
    // Each session's place in its own program week, by its day (the house's programs name them Day A, Day B…).
    const inWeek = [...programWeek.sessions].sort((a, b) =>
      a.scheduledDate.localeCompare(b.scheduledDate),
    );
    return inWeek.map((session, index) => ({
      ...session,
      week: programWeek.weekNumber,
      letter: 'ABCDEFG'[index],
      done: session.state === 'Completed',
      day:
        session.state === 'Completed' && session.startedOn
          ? session.startedOn
          : session.scheduledDate,
    }));
  });
  const thisWeek = sessions.filter((session) => session.day >= start && session.day < end);
  for (const session of thisWeek) {
    if (/^Day [A-G]$/.test(session.name)) expect(session.name).toBe(`Day ${session.letter}`);
  }
  const letters: Record<string, string> = {};
  for (const session of thisWeek) {
    const day = weekdayOf(session.day);
    letters[day] = letters[day] ? `${letters[day]} ${session.letter}` : session.letter;
  }
  const order = Array.from({ length: 7 }, (_, index) => weekdayOf(addDays(start, index)));
  const spoken = order.map((day) => {
    const held = thisWeek.filter((session) => weekdayOf(session.day) === day);
    if (held.length === 0) return `${day}: no session`;
    return `${day}: ${held
      .map((session) => `Day ${session.letter}, ${session.done ? 'done' : 'planned'}`)
      .join('; ')}`;
  });
  const due = thisWeek.find((session) => session.scheduledDate === today);
  const next = thisWeek
    .filter((session) => session.scheduledDate > today && !session.done)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0];
  const [n, why] = due
    ? [due.week, 'today’s session']
    : next
      ? [next.week, `the next session, ${next.name} on ${weekdayOf(next.scheduledDate)}`]
      : [program.currentWeekNumber ?? 0, 'the week holding today'];
  const done = thisWeek.filter((session) => session.done).length;
  return {
    letters,
    spoken,
    done,
    planned: thisWeek.length,
    line: `Week ${n} of ${program.name} · ${done} of ${thisWeek.length} done`,
    why,
    trainingToday: due && !due.done ? { week: due.week, weeks: program.weekCount } : null,
  };
}

for (const person of [
  { key: 'mira', email: ACCOUNTS.houseMax, label: 'Mira (Max)' },
  { key: 'ghadi', email: ACCOUNTS.houseProRestDay, label: 'Ghadi (Pro, a rest day)' },
  { key: 'sami', email: ACCOUNTS.housePro, label: 'Sami (Pro)' },
] as const) {
  test(`journey 4: Today’s bar on ${person.label} letters each pair by its program week, names the week of today’s or the next session and counts what it draws (CX47a, CX47b, TRN-052)`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    await asPerson(browser, person.email, async (page) => {
      const tenantId = await houseTenantId(page);
      const week = await api<WeekRead>(page, 'GET', '/api/training/me/week', { tenantId });
      expect(week.status, JSON.stringify(week.body)).toBe(200);
      const read = await api<ProgramRead>(page, 'GET', '/api/training/me/program', { tenantId });
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body.program, `${person.label} runs a program`).not.toBeNull();
      expect(week.body.standing?.kind).toBe('Program');
      expect(week.body.standing?.paused).toBe(false);
      const expected = expectedBar(week.body, read.body);
      // Mira's Day A of week 2 is today; Ghadi rests today, so the line names the next session's week (CX46a).
      if (person.key === 'mira') expect(expected.why).toBe('today’s session');
      if (person.key === 'ghadi') expect(expected.why).not.toBe('today’s session');

      await page.goto('/');
      const bar = barOf(page);
      await expect(bar.locator('[data-week-line]')).toHaveText(expected.line, { timeout: 30_000 });
      // The count is what the bar draws: a pair of plates a session, the done ones filled.
      await expect(bar.locator('rect.plate')).toHaveCount(expected.planned * 2);
      await expect(bar.locator('rect.plate[data-state="done"]')).toHaveCount(expected.done * 2);
      const drawn = await bar
        .locator('.days .day')
        .evaluateAll((days) =>
          days.map((day) => [
            day.querySelector('.letter')?.getAttribute('data-day') ?? '',
            day.querySelector('.session')?.textContent?.trim() ?? '',
          ]),
        );
      expect(Object.fromEntries(drawn.filter(([, letter]) => letter !== ''))).toEqual(
        expected.letters,
      );
      await expect(bar.locator('[data-week-days] li')).toHaveText(expected.spoken);
      if (expected.trainingToday) {
        // On a training day the card's week is the bar's.
        await expect(page.locator('section.today-card')).toContainText(
          `Week ${expected.trainingToday.week} of ${expected.trainingToday.weeks}`,
        );
      }
      test.info().annotations.push({
        type: 'bar',
        description: `${person.label}: "${expected.line}" (the week of ${expected.why}); letters ${JSON.stringify(expected.letters)}`,
      });
      await checkPage(page, `j4-01-${person.key}-bar`);
    });
  });
}

test('journey 4: at 360 px with 200% text, Tony’s player shows no time and the kit’s “Finish workout?” title whole, answered “Keep training”; Sami’s Training hero and a past workout’s heading whole (CX47c1, CX47c2)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await asPerson(browser, ACCOUNTS.houseLeftOpen, async (tony) => {
    await biggerText(tony);
    const open = tony.locator('a[data-open-workout]');
    await expect(open).toBeVisible({ timeout: 30_000 });
    await open.click();
    await page200Player(tony);
  });

  await asPerson(browser, ACCOUNTS.housePro, async (sami) => {
    await biggerText(sami);
    const tenantId = await houseTenantId(sami);
    await sami.goto('/training/program');
    const hero = sami.locator('section.hero h2');
    await expect(hero).toBeVisible({ timeout: 30_000 });
    await expectWordsWhole(hero);
    await checkPage(sami, 'j4-04-sami-training-200');
    const history = await api<{ items: { workoutExecutionId: string }[] }>(
      sami,
      'GET',
      '/api/training/me/history',
      { tenantId },
    );
    expect(history.status, JSON.stringify(history.body)).toBe(200);
    expect(history.body.items.length, 'Sami has finished workouts').toBeGreaterThan(0);
    await sami.goto(`/training/workouts/${history.body.items[0]!.workoutExecutionId}`);
    const title = sami.locator('main h1');
    await expect(title).toBeVisible({ timeout: 30_000 });
    await expectWordsWhole(title);
    await checkPage(sami, 'j4-05-sami-past-workout-200');
  });
});

test('journey 4: at 360 px with 200% text, Wael’s own exercises on the library page keep their names whole above the square and the menu, and a past workout of Wael’s own keeps “Your workout” whole (CX47c1, CX47c2)', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  await asPerson(browser, ACCOUNTS.houseLogsAlone, async (wael) => {
    await biggerText(wael);
    const tenantId = await houseTenantId(wael);
    await wael.goto('/training/pool');
    const own = wael.locator('[data-own-exercises] li.own-exercise');
    await expect(own).toHaveCount(7, { timeout: 30_000 });
    await expectWordsWhole(own.locator('.name, .detail'));
    // The body takes the tile's width, the letters' square and the menu on the line under it (L329).
    for (const tile of await own.all()) {
      const body = await tile.locator('.body').boundingBox();
      const letters = await tile.locator('.letters').boundingBox();
      expect(
        body && letters && letters.y >= body.y + body.height - 1,
        'the square under the name',
      ).toBe(true);
    }
    await checkPage(wael, 'j4-06-wael-own-tiles-200');
    const history = await api<{ items: { workoutExecutionId: string; isOwnWorkout?: boolean }[] }>(
      wael,
      'GET',
      '/api/training/me/history',
      { tenantId },
    );
    expect(history.status, JSON.stringify(history.body)).toBe(200);
    const mine = history.body.items.find((item) => item.isOwnWorkout === true);
    expect(mine, 'a workout of Wael’s own').toBeDefined();
    await wael.goto(`/training/workouts/${mine!.workoutExecutionId}`);
    const title = wael.locator('main h1');
    await expect(title).toBeVisible({ timeout: 30_000 });
    await expectWordsWhole(title);
    await checkPage(wael, 'j4-07-wael-past-workout-200');
  });
});

// ---------- Helpers ----------

/** Tony's finish-only player at 200% text: no clock, "Started for {day}", and the kit's question read and closed. */
async function page200Player(tony: Page): Promise<void> {
  await expect(tony.locator('.player-top h1')).toBeVisible({ timeout: 30_000 });
  await expect(tony.locator('.started-date')).toHaveText(/^Started for \w{3} \d{1,2} \w{3}$/);
  await expect(tony.locator('.player-top .clock')).toHaveCount(0);
  // A logged set's line has no room at 200% text in every player (section 3's CX36b1 line, for the sweep CX48c).
  await checkPage(tony, 'j4-02-tony-player-200', { knownOverlap: '.logged-set' });
  await tony.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const question = tony.getByRole('dialog', { name: 'Finish workout?' });
  const title = question.locator('.tb-modal__title');
  await expect(title).toHaveText('Finish workout?');
  await expectWordsWhole(title);
  // On a narrow surface at large text the close button keeps a line of its own above the title (CX47c1, L326).
  const close = await question.locator('.tb-modal__header button').boundingBox();
  const heading = await title.boundingBox();
  expect(close && heading && heading.y >= close.y + close.height - 1, 'the title under ×').toBe(
    true,
  );
  await checkPage(tony, 'j4-03-tony-finish-question-200', { knownOverlap: '.logged-set' });
  await question.getByRole('button', { name: 'Keep training' }).click();
  await expect(question).toHaveCount(0);
}

/** The iPhone's four steps on an install card: Share under ⋯ first, then the three, and the quiet line under them. */
async function expectIphoneSteps(card: Locator): Promise<void> {
  const steps = card.locator('ol.steps > li');
  await expect(steps).toHaveCount(4);
  await expect(steps.first()).toContainText('Tap');
  await expect(steps.first()).toContainText('then Share');
  for (const [index, words] of LATER_STEPS.entries()) {
    await expect(steps.nth(index + 1)).toHaveText(words);
  }
  await expect(card.locator('.steps-note')).toContainText(STEPS_NOTE);
}

/**
 * The downloaded file read as text, its fields checked and nothing else logged (L432): CRLF lines, one weekly event on
 * the chosen days at the box's time from the first chosen day after the house's today, an hour long, in the house's
 * zone with its VTIMEZONE, an alarm 30 minutes before, and no name or address of the trainee's.
 */
function readTheFile(raw: string, clock: { today: string; zone: string }, email: string): void {
  expect(raw.endsWith('\r\n'), 'the file ends its last line').toBe(true);
  expect(/[^\r]\n/.test(raw), 'every line ends with CRLF').toBe(false);
  const lines = raw.replace(/\r\n[ \t]/g, '').split('\r\n');
  const first = firstChosenAfter(clock.today).replaceAll('-', '');
  expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
  expect(lines).toContain('BEGIN:VCALENDAR');
  expect(lines).toContain('VERSION:2.0');
  expect(lines).toContain(`SUMMARY:${TITLE}`);
  expect(lines).toContain(`DTSTART;TZID=${clock.zone}:${first}T183000`);
  expect(lines).toContain(`DTEND;TZID=${clock.zone}:${first}T193000`);
  expect(lines).toContain(`RRULE:FREQ=WEEKLY;BYDAY=${BY_DAY}`);
  const zone = lines.slice(lines.indexOf('BEGIN:VTIMEZONE'), lines.indexOf('END:VTIMEZONE') + 1);
  expect(zone[1]).toBe(`TZID:${clock.zone}`);
  expect(zone.some((line) => line === 'BEGIN:STANDARD')).toBe(true);
  const alarm = lines.slice(lines.indexOf('BEGIN:VALARM'), lines.indexOf('END:VALARM') + 1);
  expect(alarm).toContain('ACTION:DISPLAY');
  expect(alarm).toContain('TRIGGER:-PT30M');
  expect(raw.toLowerCase()).not.toContain(email.toLowerCase());
  expect(raw).not.toContain('Calendar Live');
  test.info().annotations.push({
    type: 'file',
    description: lines
      .filter((line) =>
        /^(SUMMARY|DTSTART|DTEND|RRULE|TRIGGER|TZID|BEGIN:(STANDARD|DAYLIGHT))/.test(line),
      )
      .join(' | '),
  });
}

/** A second workout of one's own for a starter follower, started through the player's own route and opened there. */
async function startSecondWorkout(page: Page, tenantId: string): Promise<void> {
  const started = await api<{ workoutExecutionId: string }>(
    page,
    'POST',
    '/api/training/me/workouts',
    {
      tenantId,
      body: {},
    },
  );
  expect(started.status, JSON.stringify(started.body)).toBeLessThan(300);
  await page.goto(`/training/today?sessionId=${started.body.workoutExecutionId}`);
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT', {
    timeout: 30_000,
  });
}

/** Tab forward until `target` holds focus (at most `most` presses). */
async function tabTo(page: Page, target: Locator, most = 40): Promise<void> {
  for (let press = 0; press < most; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** A demo person signed in on a fresh phone, read only; the console stays quiet. */
async function asPerson(
  browser: Browser,
  email: string,
  work: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    const errors = watchConsoleErrors(page);
    await signIn(page, email);
    await work(page);
    expect(realErrors(errors), `the console stayed quiet for ${email}`).toEqual([]);
  } finally {
    await context.close();
  }
}
