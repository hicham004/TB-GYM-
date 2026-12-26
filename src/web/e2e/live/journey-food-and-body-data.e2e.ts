import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { chooseOption } from '../kit-controls';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  houseTenantId,
  newContext,
  newTrainee,
  PHONE,
  type NewTrainee,
} from './journey-support';

/**
 * Journey 5 of the trainee fix plan's T24b2, its second half: Food and the body-data yes, walked live on T24a's demo at
 * 360 × 800, with TB Gym's platform admin at 1440 × 900. The first half (words and Me) is journey-words-and-me.e2e.ts.
 *
 * 1. Food on Free, read as Rima (T24a's rest day, with Food's log): Food's check in Free's words, the day and the week
 *    as the server holds them, no protein, carbs or fat and no plate guide, the doors with Pro's price "· paying opens
 *    soon" and Max's meal plan, the foot's Get help with TB Gym's WhatsApp, and Me's Get help row (CX17a, CX17b1a,
 *    CX17b1b, CX30).
 * 2. Food on Pro, read as Sami (weigh-ins and a worked-out target): Today's plate line opens Food, the check stands with
 *    the plate guide under it and no number in it, then Your numbers from his target, How this was worked out, the add
 *    sheet's protein, carbs and fat, and the plate guide with the dishes' numbers, the Cedar guide and the palms
 *    (CX17b1a, CX17b2, CX17c, CX39a, CX39b).
 * 3. Food on Max, read as Mira (a meal plan covering today): the meal plan's card and its targets, the day logged on
 *    Meals, the plate guide and no doors; the card opens Meals under Food's place (CX17b1b, CX17b2, CX17c).
 * 4. A new trainee on Free logs a food from TB Gym's list and one typed with an Arabic name in Arabic-Indic digits,
 *    takes one back, turns numbers off and on, and finds Food again from Progress (CX17a, CX17b1a, CX17b1b).
 * 5. The rest day's dinner face, as Rima: the dock's plate says "Sahtein: open Food" on Today and opens Food (CX18).
 *    Skipped on the house week's first day, read from the server's own day, when T24a's demo cannot show it.
 * 6. With no body-data consent published, the new trainee's first weigh-in is kept with no question (CX43a, PRG-017).
 * 7. The platform admin publishes a test consent on Legal documents through the page, its words marked as a test; a
 *    second new trainee's first weigh-in asks the yes: Not now keeps nothing, then at 200% text Yes, keep them keeps
 *    it; the admin stops asking for it on the same page (CX43a, CX43b, CLI-010).
 * 8. Food's screens again at 200% text: Free's check and day, Get help, Pro's numbers and plate guide, Max's targets,
 *    and the new trainee's logged day and add sheet.
 *
 * The parts run in order on one worker (serial). What it changes: two new trainees (the helper makes room for each and
 * puts the week's figure back, so the week is full again with Tala waiting, as T24a leaves it), their food log, their
 * numbers off and on and their first weigh-ins; and one body-data consent version, which the page withdraws and
 * `afterAll` withdraws again whatever happened, so no body-data consent stays in force for the journeys after this
 * one. T24a's named trainees are only read: Food's check and the palms are kept on the phone, in a fresh context
 * each time, and nothing is sent for them.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

/** TB Gym's WhatsApp and its hours as T24a fills them (DemoWorkspaceCast.HouseSettingsFilled). */
const WHATSAPP = '+96170000000';
const WHATSAPP_HOURS = 'Every day, 9:00 to 21:00';
const HEALTH_LINE = 'Please don’t send health details on WhatsApp.';
/** Get help's WhatsApp sentence and ready message, Membership's third (house-whatsapp.ts). */
const PLANS_LINE = [
  'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at',
  'Hi TB Gym, I have a question about TB Gym’s plans.',
] as const;

/** Food's check (CX17b1 item 5): Pro and Max end on the plate guide, Free has none (food-page.models.ts). */
const CHECK_START =
  'Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers.';
const CHECK_FREE = `${CHECK_START} A doctor or dietitian can set yours.`;
const CHECK_PLATE = `${CHECK_START} Your plate still works, and a doctor or dietitian can set yours.`;
const PRO_DOOR =
  'With Pro: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate, and meal plans.';
/** Pro's price while asks are closed, as T24a leaves them (no Whish number). */
const PRO_PRICE_CLOSED = 'With Pro · USD 10 for 5 weeks · paying opens soon';
const MAX_DOOR = 'A meal plan made for you comes with Max.';
const FOOT = 'General guidance, not medical advice. Get help';
const PLATE_LINE =
  'Your plate: half vegetables, a quarter protein, a quarter rice or bread. More in Food.';

/** The plate guide (CX17c; plate-guide.html, plate-dishes.ts, goal-words.ts). */
const PLATE_LABELS = [
  'Vegetables · half',
  'Protein · a quarter',
  'Rice, bread or potato · a quarter',
  'Oil, nuts or cheese · a little',
];
const PLATE_HOW =
  'Fill half your plate with vegetables, a quarter with protein (a palm or two), a quarter with rice, bread or potato (a cupped hand or two), and add a little oil, nuts or cheese (a thumb or two). Eat until you’re comfortably full. Don’t skip meals.';
const LOSE_FAT = 'Losing fat? Start each meal with the vegetables and the protein.';
const BUILD_MUSCLE = 'Building muscle? Have a palm or two of protein at every meal.';
const DISHES = [
  'Moujadara',
  'Foul moudamas',
  'Shawarma dajaj',
  'Kafta wa batata',
  'Riz a dajaj',
  'Sayadiah',
  'Yakhnet Fassoulia',
  'Yakhnet Bamia',
  'Fattoush',
  'Tabboula',
];
const CEDAR_LINES = [
  'Low-fat milk and dairy: 3 servings',
  'Lean meats, eggs, legumes and unsalted nuts and seeds: 5 to 6.5 servings',
  'Fruit: 2 servings',
  'Vegetables: 2 to 3 servings',
  'Cereals: at least 6 servings, at least half of them whole grain',
  'Solid fats, oils, sugar and salt: limit them',
  'Safe water: around 8 to 12 cups a day',
];
const CAUTIONS = [
  'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.',
  'Have diabetes? Ask your doctor or dietitian how this plate fits your treatment.',
];

/** Get help (get-help.ts). */
const SIGNS = [
  'Eating much less than you need',
  'Skipping meals to make up for food',
  'Training to burn food off',
  'Feeling out of control around food',
];
const LIFELINE =
  'The National Lifeline, 1564, is Lebanon’s line for emotional support and suicide prevention: free, confidential, 24/7.';

/** A food typed with an Arabic name ("man'oushe with za'tar") and its calories in Arabic-Indic digits, 250. */
const ARABIC_FOOD = 'منقوشة زعتر';
const ARABIC_250 = '٢٥٠';

/** The body-data yes (CX43b): the sentence under it, and the test version this journey publishes and withdraws. */
const COACH_SEES =
  'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.';
const TEST_PREFIX = 't24b2-';
/** Unique per run: a withdrawn version stays, and a kind's version names never repeat. */
const TEST_VERSION = `${TEST_PREFIX}${Date.now().toString(36)}`;
const TEST_TEXT = 'TEST ONLY - not legal wording. T24b2 live check.';
const TEST_STATEMENT = 'TEST ONLY - not legal wording. T24b2 live check: keep my weigh-ins.';
const AUDIENCE =
  'Asked of people who train with TB Gym, at their first weigh-in, measurement or photo. Until a version is published, those are kept with no question.';
const REPLACES_NOTHING =
  'Nothing of this kind is in force yet. From now on, people who train with TB Gym are asked to accept this version at their next weigh-in, measurement or photo.';

type Decimal = number | string;

/** Food's read (FoodLogDayView), as much of it as the page shows. */
interface FoodLogDay {
  readonly date: string;
  readonly today: string;
  readonly weekStart: string;
  readonly macrosShown: boolean;
  readonly numbersOff: boolean;
  readonly entries: readonly {
    readonly id: string;
    readonly name: string;
    readonly amount: Decimal | null;
    readonly unit: string | null;
    readonly calories: Decimal;
    readonly fromList: boolean;
  }[];
  readonly totals: {
    readonly calories: Decimal;
    readonly proteinGrams: Decimal | null;
    readonly items: number;
  };
  readonly week: readonly {
    readonly date: string;
    readonly calories: Decimal;
    readonly proteinGrams: Decimal | null;
    readonly items: number;
    readonly mealPlanDay: boolean;
  }[];
  readonly target: {
    readonly calories: Decimal;
    readonly proteinGrams: Decimal | null;
    readonly fromMealPlan: boolean;
  } | null;
}

/** Pro's numbers read (OwnNumbersView), as much as How this was worked out shows. */
interface OwnNumbers {
  readonly weeklyCheckDue: boolean;
  readonly latestWeeklyCheck: unknown;
  readonly target: {
    readonly kind: string;
    readonly methodKey: string;
    readonly methodVersion: string;
    readonly effectiveOn: string;
    readonly shownCaloriesAsSet: Decimal;
    readonly guard: string | null;
    readonly working: {
      readonly goal: string;
      readonly pacePercent: Decimal | null;
      readonly inputs: {
        readonly weighInDate: string;
        readonly weightKilograms: Decimal;
        readonly heightCentimeters: Decimal;
        readonly heightSource: string;
        readonly sex: string | null;
        readonly kindOfWork: string;
        readonly averageDailySteps: number;
        readonly workoutsPerWeek: number;
      };
    } | null;
  } | null;
}

interface OwnProfile {
  readonly houseTier?: string | null;
  readonly answers?: { readonly goal?: string | null } | null;
}

interface TrainingDay {
  readonly localDate: string;
  readonly starter: {
    readonly paused: boolean;
    readonly due: unknown;
    readonly doneToday: unknown;
  } | null;
  readonly week: {
    readonly trainedToday: number;
    readonly trainedBeforeToday: boolean;
    readonly weekDoneOn: string | null;
  } | null;
}

interface BodyDataConsentRead {
  readonly due: boolean;
  readonly document: {
    readonly documentVersionId: string;
    readonly version: string;
    readonly acceptanceStatement: string;
    readonly inTheHouse: boolean;
  } | null;
}

interface LegalVersion {
  readonly id: string;
  readonly kind: string;
  readonly version: string;
  readonly publishedAtUtc: string | null;
  readonly retiredAtUtc: string | null;
}

/** A named trainee of T24a, signed in on a phone of their own for one part. */
interface Visit {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly errors: string[];
  readonly tenantId: string;
}

/** Handed from part to part (one worker, serial). */
let first: NewTrainee | undefined;
let second: NewTrainee | undefined;
let firstErrors: string[] = [];
let secondErrors: string[] = [];
/** Set just before Publish now, so `afterAll` withdraws the test version whatever happened after. */
let published = false;
let publishedId: string | undefined;

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const dockPlace = (page: Page, name: string) => dock(page).getByRole('link', { name, exact: true });
/** The dock's plate, whatever it shows. */
const plate = (page: Page) => dock(page).locator('app-today-plate a.plate');
const toast = (page: Page) => page.locator('app-toast-host');
/** A logged item's row on Food's day, by its name. */
const entryRow = (page: Page, name: string) =>
  page
    .locator('[data-entries] li.entry')
    .filter({ has: page.locator('.entry-name bdi', { hasText: name }) });
/** A name or number inside a pattern, as typed. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));

function current(which: NewTrainee | undefined): NewTrainee {
  if (!which) throw new Error('No trainee: a sign-up failed in beforeAll.');
  return which;
}

/** The page stayed quiet since the last look. */
function expectQuiet(errors: string[]): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
}

// ---------- words as the page writes them, en-US (food-page.models.ts, food-numbers.models.ts) ----------

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A house day (`YYYY-MM-DD`) at UTC noon, so its weekday is the date's own. */
const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);

function addDays(iso: string, days: number): string {
  const day = noon(iso);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** "Thursday 10 December", the week strip's spoken day. */
function longDay(iso: string): string {
  const day = noon(iso);
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}

/** "Thu 10 Dec" this year, "10 Dec 2025" in another (dayWords). */
function shortDay(iso: string, today: string): string {
  const day = noon(iso);
  const month = MONTHS[day.getUTCMonth()].slice(0, 3);
  return iso.slice(0, 4) === today.slice(0, 4)
    ? `${WEEKDAYS[day.getUTCDay()].slice(0, 3)} ${day.getUTCDate()} ${month}`
    : `${day.getUTCDate()} ${month} ${day.getUTCFullYear()}`;
}

/** "1,840 kcal" (kcalWords); the no-break spaces the page uses read as spaces in toHaveText. */
const kcal = (value: Decimal) => `${Math.round(Number(value)).toLocaleString('en-US')} kcal`;
/** "92 g" (wholeGrams). */
const wholeGrams = (value: Decimal) => `${Math.round(Number(value)).toLocaleString('en-US')} g`;
/** "5.4 g" (gramWords). */
const tenthGrams = (value: Decimal) =>
  `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 })} g`;

/** The week strip's spoken days, as weekDay() in food-page.models.ts words the read. */
function weekLabels(day: FoodLogDay): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(day.weekStart, index)).map((date) => {
    const found = day.week.find((each) => each.date === date);
    const calories = Number(found?.calories ?? 0);
    const logged = found !== undefined && (calories > 0 || Number(found.items) > 0);
    const protein =
      found !== undefined && logged && day.macrosShown && found.proteinGrams != null
        ? Number(found.proteinGrams)
        : null;
    const said = !logged
      ? `${longDay(date)}: nothing logged`
      : protein === null
        ? `${longDay(date)}: ${kcal(calories)}`
        : `${longDay(date)}: ${kcal(calories)}, ${tenthGrams(protein)} protein`;
    return date === day.today ? `${said} (today)` : said;
  });
}

// ---------- reads, for setup and facts only ----------

async function visit(browser: Browser, email: string): Promise<Visit> {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = watchConsoleErrors(page);
  await signIn(page, email);
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  return { context, page, errors, tenantId: await houseTenantId(page) };
}

async function foodDay(page: Page, tenantId: string): Promise<FoodLogDay> {
  const read = await api<FoodLogDay>(page, 'GET', '/api/nutrition/me/food-log', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

async function ownNumbers(page: Page, tenantId: string): Promise<OwnNumbers> {
  const read = await api<OwnNumbers>(page, 'GET', '/api/nutrition/me/target', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

async function ownProfile(page: Page, tenantId: string): Promise<OwnProfile> {
  const read = await api<OwnProfile>(page, 'GET', '/api/client-profile/me', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

/** Whether the house's plans read lists Max, which is when Food's door says See Max. */
async function maxListed(page: Page, tenantId: string): Promise<boolean> {
  const read = await api<{ plans: readonly { tier: string }[] }>(
    page,
    'GET',
    '/api/house-plans/me',
    { tenantId },
  );
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body.plans.some((offer) => offer.tier === 'Max');
}

/** The first weigh-in kept, or null when none is. */
async function firstWeighIn(page: Page, tenantId: string): Promise<string | null> {
  const span = await api<{ firstDate: string | null }>(page, 'GET', '/api/progress/me/span', {
    tenantId,
  });
  expect([200, 404], JSON.stringify(span.body)).toContain(span.status);
  return span.status === 200 ? span.body.firstDate : null;
}

async function bodyDataConsent(page: Page, tenantId: string): Promise<BodyDataConsentRead> {
  const read = await api<BodyDataConsentRead>(page, 'GET', '/api/progress/me/body-data-consent', {
    tenantId,
  });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

async function legalVersions(admin: Page): Promise<LegalVersion[]> {
  const read = await api<LegalVersion[]>(admin, 'GET', '/api/platform-admin/legal-documents');
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

const bodyDataInForce = (version: LegalVersion) =>
  version.kind === 'BodyDataConsent' &&
  version.publishedAtUtc !== null &&
  version.retiredAtUtc === null;

/** Withdraws every test version of this journey still in force (CLI-010); answers their names. */
async function withdrawTestVersions(admin: Page): Promise<string[]> {
  const left = (await legalVersions(admin)).filter(
    (version) =>
      bodyDataInForce(version) &&
      (version.id === publishedId || version.version.startsWith(TEST_PREFIX)),
  );
  for (const version of left) {
    const withdrawn = await api(
      admin,
      'POST',
      `/api/platform-admin/legal-documents/${version.id}/withdraw`,
    );
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);
  }
  return left.map((version) => version.version);
}

/** Whether `after` comes after `before` in the page, as the eye and the keyboard meet them. */
async function follows(page: Page, before: string, after: string): Promise<boolean> {
  return page.evaluate(
    ([a, b]) => {
      const one = document.querySelector(a);
      const two = document.querySelector(b);
      return (
        one !== null &&
        two !== null &&
        (one.compareDocumentPosition(two) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      );
    },
    [before, after] as const,
  );
}

// ---------- what Food shows ----------

/** Food from the dock, lit as the place the reader is in. */
async function openFood(page: Page): Promise<void> {
  await dockPlace(page, 'Food').click();
  await expect(page).toHaveURL(/\/food$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
  await expect(page).toHaveTitle('Food | TB Gym');
  await expect(dockPlace(page, 'Food')).toHaveAttribute('aria-current', 'page');
}

/** The check before the first number (CX17b1 item 5): nothing of the day while it stands. */
async function expectCheck(page: Page, words: string): Promise<void> {
  const check = page.locator('[data-food-check]');
  await expect(check.locator('#food-check-words')).toHaveText(words, { timeout: 30_000 });
  await expect(check.getByRole('button', { name: 'None of these apply' })).toBeVisible();
  await expect(check.getByRole('button', { name: 'One applies' })).toBeVisible();
  await expect(page.locator('[data-day], [data-week], [data-numbers]')).toHaveCount(0);
}

/** "None of these apply": kept on this phone, the day shows and its heading takes focus. */
async function noneApply(page: Page): Promise<void> {
  await page
    .locator('[data-food-check]')
    .getByRole('button', { name: 'None of these apply' })
    .click();
  await expect(page.locator('[data-food-check]')).toHaveCount(0);
  await expect(page.locator('#food-day-heading')).toBeFocused();
}

/** The day and the week as the server's read holds them (CX17a, CX17b1 items 2 and 3). */
async function expectDay(page: Page, day: FoodLogDay): Promise<void> {
  const section = page.locator('[data-day]');
  await expect(section.locator('#food-day-heading')).toHaveText(
    `Today · ${shortDay(day.date, day.today)}`,
  );
  const logged = Number(day.totals.calories) > 0 || Number(day.totals.items) > 0;
  await expect(section.locator('[data-total]')).toHaveText(
    logged ? `${kcal(day.totals.calories)} today` : 'Nothing logged yet today.',
  );
  await expect(section.locator('li.entry .entry-name')).toHaveText(
    day.entries.map((entry) => entry.name),
  );
  const strip = page.locator('[data-week] li.strip-day');
  await expect(page.locator('[data-week] h2')).toHaveText('This week');
  await expect(strip.locator('.tb-visually-hidden')).toHaveText(weekLabels(day));
  await expect(page.locator('[data-week] li.strip-day[aria-current="date"]')).toHaveCount(1);
}

/** The plate guide (CX17c): numbers only once the check is answered and numbers are on. */
async function expectPlateGuide(
  page: Page,
  { numbers, goal }: { numbers: boolean; goal: string | null },
): Promise<void> {
  const guide = page.locator('[data-plate-guide]');
  await expect(guide.getByRole('heading', { level: 2 })).toHaveText('Your plate.');
  await expect(guide.locator('p.muted').first()).toHaveText(
    'Use your hand to size a meal: it’s always with you.',
  );
  await expect(guide.locator('[data-plate-labels] li')).toHaveText(PLATE_LABELS);
  await expect(guide.locator('[data-plate-how]')).toHaveText(PLATE_HOW);
  // The goal changes the order, never an amount: building muscle first only for that goal (CX17c item 3).
  await expect(guide.locator('[data-goal-line]')).toHaveText(
    goal === 'BuildMuscle' ? [BUILD_MUSCLE, LOSE_FAT] : [LOSE_FAT, BUILD_MUSCLE],
  );

  const palms = page.locator('[data-protein-palms]');
  await expect(palms.getByRole('heading', { level: 3 })).toHaveText('Protein today');
  await expect(palms.locator('[data-palm]')).toHaveCount(4);

  const dishes = page.locator('[data-dishes] li[data-dish]');
  await expect(page.locator('[data-dishes] h3')).toHaveText('Ten Lebanese dishes');
  await expect(dishes.locator('.dish-name')).toHaveText(DISHES);
  await expect(dishes.first().locator('p.muted')).toHaveText('A serving: 1/2 cup (100 g)');
  if (numbers) {
    await expect(page.locator('[data-dish-numbers]')).toHaveCount(DISHES.length);
    await expect(dishes.first().locator('[data-dish-numbers]')).toHaveText(
      '113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g',
    );
    await expect(page.locator('[data-dishes-note]')).toHaveText(
      'Typical numbers for one serving, from dishes made in a Beirut kitchen and analysed in a laboratory. Home cooking varies.',
    );
  } else {
    await expect(page.locator('[data-dish-numbers], [data-dishes-note]')).toHaveCount(0);
  }
  const source = page.locator('[data-dishes-source]');
  await expect(source).toHaveText('From Hoteit M et al., F1000Research 2021, 10:12 (CC BY 4.0)');
  await expect(source).toHaveAttribute('href', 'https://f1000research.com/articles/10-12');

  await expect(page.locator('[data-cedar] h3')).toHaveText('Lebanon’s food guide');
  await expect(page.locator('[data-cedar-lead]')).toHaveText(
    numbers
      ? 'For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:'
      : 'For an adult’s day, Lebanon’s Cedar Food Guide suggests:',
  );
  await expect(page.locator('[data-cedar-lines] li')).toHaveText(CEDAR_LINES);
  await expect(page.locator('[data-cedar-source]')).toHaveAttribute(
    'href',
    'https://www.fao.org/nutrition/education/dietary-guidelines/regions/countries/lebanon/en/',
  );
  await expect(page.locator('[data-plate-cautions] p')).toHaveText(CAUTIONS);
}

/** TB Gym's WhatsApp line in a place: its sentence, the number as a link opening a ready chat, the health line. */
async function expectWhatsApp(
  line: Locator,
  [sentence, message]: readonly [string, string],
): Promise<void> {
  await expect(line.locator('p').first()).toHaveText(
    `${sentence} ${WHATSAPP} (opens in a new tab) · ${WHATSAPP_HOURS}.`,
  );
  await expect(line.locator('p').last()).toHaveText(HEALTH_LINE);
  const link = line.getByRole('link', { name: `${WHATSAPP} (opens in a new tab)` });
  await expect(link).toHaveAttribute(
    'href',
    `https://wa.me/96170000000?text=${encodeURIComponent(`${message}\n\n${HEALTH_LINE}`)}`,
  );
  await expect(link).toHaveAttribute('target', '_blank');
}

/** Get help (CX17b1 item 7): the signs, the Lifeline and TB Gym's WhatsApp for plans, no health question. */
async function expectGetHelp(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/get-help$/);
  await expect(page).toHaveTitle('Get help | TB Gym');
  await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
  await expect(page.locator('app-get-help .lede')).toHaveText(
    'If food or training feels out of control, you don’t have to figure it out alone.',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'Signs to watch for' })).toBeVisible();
  await expect(page.locator('[data-signs] li')).toHaveText(SIGNS);
  await expect(
    page.getByText('If any of these sounds like you, talk to a doctor.', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-lifeline] p')).toHaveText(LIFELINE);
  await expect(page.getByRole('link', { name: 'Call 1564' })).toHaveAttribute('href', 'tel:1564');
  await expectWhatsApp(page.locator('app-house-whatsapp'), PLANS_LINE);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  // A fresh T24a demo publishes no body-data consent; a test version a crashed run of this spec left is withdrawn.
  await asPlatformAdmin(browser, async (admin) => {
    await withdrawTestVersions(admin);
    expect(
      (await legalVersions(admin)).filter(bodyDataInForce).map((version) => version.version),
      'no body-data consent in force before journey 5 (T24a publishes none)',
    ).toEqual([]);
  });
  // Both before the test version is published, so neither joins under it.
  first = await newTrainee(browser, { firstName: 'Nour' });
  firstErrors = watchConsoleErrors(first.page);
  second = await newTrainee(browser, { firstName: 'Karim' });
  secondErrors = watchConsoleErrors(second.page);
});

test.afterAll(async ({ browser }) => {
  try {
    // Whatever happened: no test version stays in force, so the journeys after this one read as before (CLI-010).
    if (published) await asPlatformAdmin(browser, withdrawTestVersions);
  } finally {
    await first?.context.close();
    await second?.context.close();
  }
});

test('on Free, Rima’s Food asks the check, then shows the day and the week as the server holds them with no protein, carbs or fat, the doors with Pro’s price “paying opens soon”, and Get help with TB Gym’s WhatsApp (CX17a, CX17b1a, CX17b1b, CX30)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const rima = await visit(browser, ACCOUNTS.houseRestDay);
  try {
    const { page, tenantId } = rima;
    expect((await ownProfile(page, tenantId)).houseTier, 'T24a’s Rima is on Free').toBe('Free');
    const day = await foodDay(page, tenantId);
    expect(day.macrosShown, 'Free’s log holds calories alone').toBe(false);
    expect(day.numbersOff, 'T24a leaves numbers on').toBe(false);

    await openFood(page);
    await expectCheck(page, CHECK_FREE);
    // Free has no plate guide and no Pro's numbers, before the check or after it (CX17c item 1).
    await expect(page.locator('[data-plate-guide], app-food-numbers')).toHaveCount(0);
    const doors = page.locator('[data-food-doors]');
    await expect(doors).toBeVisible();
    await checkPage(page, 'j5-50-food-free-check');

    await noneApply(page);
    await expectDay(page, day);
    await expect(page.locator('[data-day-macros], [data-week] .protein')).toHaveCount(0);
    await expect(page.locator('[data-plate-guide], app-food-numbers')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add food' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide numbers' })).toBeVisible();
    // The doors (CX17b1 item 8): what Pro adds with its price, closed as T24a leaves asks; Max's meal plan.
    await expect(doors.locator('[data-door-pro] p').first()).toHaveText(PRO_DOOR);
    await expect(doors.locator('[data-price-line]')).toHaveText(PRO_PRICE_CLOSED);
    await expect(doors.locator('[data-get-pro]')).toHaveCount(0);
    await expect(doors.locator('[data-door-max] p')).toHaveText(MAX_DOOR);
    await expect(doors.locator('[data-see-max]')).toHaveCount(
      (await maxListed(page, tenantId)) ? 1 : 0,
    );
    await expect(page.locator('[data-food-foot]')).toHaveText(FOOT);
    await checkPage(page, 'j5-51-food-free-day');

    // Get help from Food's foot.
    await page.locator('[data-food-foot]').getByRole('link', { name: 'Get help' }).click();
    await expectGetHelp(page);
    await checkPage(page, 'j5-52-get-help');

    // And from Me's Account, in TB Gym's own space: Today, Me, Get help.
    await page.goto('/');
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    await page.locator('a.today-me').click();
    await expect(page).toHaveURL(/\/me$/);
    const account = page.getByRole('region', { name: 'Account', exact: true });
    await account.getByRole('link', { name: /^Get help/ }).click();
    await expect(page).toHaveURL(/\/get-help$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    expectQuiet(rima.errors);
  } finally {
    await rima.context.close();
  }
});

test('on Pro, Sami’s Today opens Food from its plate line; the check stands with the plate guide under it and no number, then Your numbers from his worked-out target, How this was worked out, the add sheet’s protein, carbs and fat, and the plate guide with the dishes’ numbers and the palms (CX17b1a, CX17b2, CX17c, CX39a, CX39b)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const sami = await visit(browser, ACCOUNTS.housePro);
  try {
    const { page, tenantId } = sami;
    const profile = await ownProfile(page, tenantId);
    expect(profile.houseTier, 'T24a’s Sami is on Pro').toBe('ProPlus');
    const goal = profile.answers?.goal ?? null;
    const day = await foodDay(page, tenantId);
    expect(day.macrosShown).toBe(true);
    expect(day.numbersOff).toBe(false);
    expect(day.target, 'Sami’s worked-out target').not.toBeNull();
    expect(day.target!.fromMealPlan).toBe(false);
    const numbers = await ownNumbers(page, tenantId);
    // Food weighs this house week when the read says it is due (CX39b): T24a sets Sami's target nine days before
    // the build, so none is, and reading his Food sends nothing. A demo two weeks old would weigh one here.
    expect(numbers.weeklyCheckDue, 'no week due on a fresh T24a demo').toBe(false);
    const target = numbers.target!;
    expect(target.kind).toBe('WorkedOut');
    const working = target.working!;
    // T24a's answers (DemoWorkspaceCast.HouseProBody, WorkOutOwnTargetRequest in HouseTrainees.cs).
    expect({
      height: Number(working.inputs.heightCentimeters),
      sex: working.inputs.sex,
      kind: working.inputs.kindOfWork,
      steps: Number(working.inputs.averageDailySteps),
      workouts: Number(working.inputs.workoutsPerWeek),
      goal: working.goal,
      pace: working.pacePercent,
    }).toEqual({
      height: 178,
      sex: 'Male',
      kind: 'Seated',
      steps: 7000,
      workouts: 2,
      goal: 'Maintain',
      pace: null,
    });

    // Today's plate line (CX17c item 9), Pro's and Max's, opens Food.
    const line = page.locator('[data-plate-line]');
    await expect(line).toHaveText(PLATE_LINE, { timeout: 30_000 });
    await checkPage(page, 'j5-53-today-pro');
    await line.getByRole('link', { name: 'More in Food' }).click();
    await expect(page).toHaveURL(/\/food$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
    await expect(dockPlace(page, 'Food')).toHaveAttribute('aria-current', 'page');

    // The check first, in the words that end on the plate; the guide after it with no number (CX17c items 1 and 8).
    await expectCheck(page, CHECK_PLATE);
    await expect(page.locator('[data-plate-guide]')).toBeVisible();
    expect(await follows(page, '[data-food-check]', '[data-plate-guide]')).toBe(true);
    await expectPlateGuide(page, { numbers: false, goal });
    await expect(page.locator('app-food-numbers')).toHaveCount(0);
    // Pro's doors: Max's meal plan alone; Pro adds nothing more here.
    const doors = page.locator('[data-food-doors]');
    await expect(doors.locator('[data-door-pro]')).toHaveCount(0);
    await expect(doors.locator('[data-door-max] p')).toHaveText(MAX_DOOR);
    await checkPage(page, 'j5-54-food-pro-check');

    await noneApply(page);
    // Your numbers (CX17b2, CX39a): protein first, then the calories, each of the day's target.
    const section = page.locator('[data-numbers]');
    await expect(section.getByRole('heading', { level: 2 })).toHaveText('Your numbers.');
    const eatenProtein = Number(day.totals.proteinGrams ?? 0);
    const proteinTarget = day.target!.proteinGrams;
    await expect(section.locator('[data-protein]')).toHaveText(
      proteinTarget === null
        ? `Protein · ${wholeGrams(eatenProtein)}`
        : `Protein · ${wholeGrams(eatenProtein)} of ${wholeGrams(proteinTarget)}`,
    );
    await expect(section.locator('[data-calories]')).toHaveText(
      `Calories · ${kcal(day.totals.calories)} of ${kcal(day.target!.calories)}`,
    );
    if (numbers.latestWeeklyCheck == null) {
      // No week weighed yet: only a guard that bound when the target was set adds a line.
      const guarded = ['SexFloor', 'RestingFloor', 'DeficitCap', 'LowBmi'].includes(
        target.guard ?? '',
      );
      await expect(section.locator('[data-numbers-line]')).toHaveCount(guarded ? 1 : 0);
    }
    await expect(section.getByRole('button', { name: 'Change your answers' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Use my own number' })).toBeVisible();

    // How this was worked out (CX39a): his answers, the method, nothing he did not give.
    const how = section.locator('[data-how]');
    await how.locator('summary').click();
    await expect(how.locator('[data-how-from]')).toHaveText(
      `From your answers of ${shortDay(target.effectiveOn, day.today)} and your weigh-in of ${shortDay(working.inputs.weighInDate, day.today)}.`,
    );
    const value = (key: string) => how.locator(`[data-how-row="${key}"] dd:not(.method)`);
    await expect(value('weight')).toHaveText(
      `${Number(working.inputs.weightKilograms).toFixed(1)} kg`,
    );
    await expect(value('height')).toHaveText(
      working.inputs.heightSource === 'Profile' ? '178 cm, from your profile' : '178 cm',
    );
    await expect(value('sex')).toHaveText('Male');
    await expect(value('kind')).toHaveText('Seated');
    await expect(value('steps')).toHaveText('7,000');
    await expect(value('workouts')).toHaveText('2');
    await expect(value('goal')).toHaveText('Keep your weight');
    await expect(value('target')).toHaveText(
      `${kcal(target.shownCaloriesAsSet)}, to the nearest 50 kcal`,
    );
    await expect(how.locator('[data-how-row="target"] dd.method')).toHaveText(
      `${target.methodKey} ${target.methodVersion}`,
    );
    await expect(
      how.getByText('These are estimates from your answers, not measurements.'),
    ).toBeVisible();
    await checkPage(page, 'j5-55-food-pro-numbers');

    await expectDay(page, day);
    expect(await follows(page, '[data-numbers]', '[data-day]')).toBe(true);
    expect(await follows(page, '[data-day]', '[data-plate-guide]')).toBe(true);

    // The add sheet on Pro offers protein, carbs and fat with a typed food (CX17b1 item 10). Nothing is typed, so Not
    // now closes it with no question and nothing is sent.
    await page.getByRole('button', { name: 'Add food' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add food' });
    await expect(sheet.locator('[data-search-hint]')).toHaveText('Type two letters or more.');
    await sheet.getByRole('button', { name: 'Type it yourself' }).click();
    await expect(sheet.locator('fieldset[data-macros] legend')).toHaveText(
      'Protein, carbs and fat are optional. Give all three, or leave them empty.',
    );
    for (const label of [
      'What you ate',
      'Calories (kcal)',
      'Protein (g), optional',
      'Carbs (g), optional',
      'Fat (g), optional',
    ]) {
      await expect(sheet.getByLabel(label, { exact: true })).toBeVisible();
    }
    await checkPage(page, 'j5-56-add-sheet-pro');
    await sheet.getByRole('button', { name: 'Not now' }).click();
    await expect(sheet).toBeHidden();
    expect((await foodDay(page, tenantId)).entries.length).toBe(day.entries.length);

    // The plate guide with numbers, and the palms: kept on this phone alone, never sent (CX17c items 4 to 6).
    await expectPlateGuide(page, { numbers: true, goal });
    const palms = page.locator('[data-protein-palms]');
    const palm = (n: number) => palms.getByRole('button', { name: `Palm ${n}`, exact: true });
    const count = palms.locator('[data-palms-count]');
    await expect(count).toHaveText('Protein today · 0 of 4');
    await expect(
      palms.getByText('Your palm ticks stay only on this phone. Signing out wipes them.'),
    ).toBeVisible();
    await palm(3).click();
    await expect(count).toHaveText('Protein today · 3 of 4');
    await expect(palm(3)).toHaveAttribute('aria-pressed', 'true');
    await expect(palm(4)).toHaveAttribute('aria-pressed', 'false');
    // A tap on the last palm ticked takes it back.
    await palm(3).click();
    await expect(count).toHaveText('Protein today · 2 of 4');
    await palm(1).click();
    await expect(count).toHaveText('Protein today · 1 of 4');
    await checkPage(page, 'j5-57-food-pro-guide');
    await palm(1).click();
    await expect(count).toHaveText('Protein today · 0 of 4');
    expectQuiet(sami.errors);
  } finally {
    await sami.context.close();
  }
});

test('on Max, Mira’s Food shows her meal plan’s card and targets, says the day is logged on Meals, holds the plate guide and no doors, and the card opens Meals under Food (CX17b1b, CX17b2, CX17c)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const mira = await visit(browser, ACCOUNTS.houseMax);
  try {
    const { page, tenantId } = mira;
    const profile = await ownProfile(page, tenantId);
    expect(profile.houseTier, 'T24a’s Mira is on Max').toBe('Max');
    const day = await foodDay(page, tenantId);
    expect(day.macrosShown).toBe(true);
    expect(
      day.week.find((each) => each.date === day.today)?.mealPlanDay,
      'T24a’s meal plan covers today',
    ).toBe(true);
    expect(day.target?.fromMealPlan, JSON.stringify(day.target)).toBe(true);

    await expect(page.locator('[data-plate-line]')).toHaveText(PLATE_LINE, { timeout: 30_000 });
    await openFood(page);
    const card = page.locator('[data-meal-plan]');
    await expect(card.getByRole('heading', { level: 2 })).toHaveText('Your meal plan');
    const open = card.getByRole('link', { name: 'Open your meal plan' });
    await expect(open).toHaveAttribute('href', '/nutrition/today');
    await expectCheck(page, CHECK_PLATE);
    // TB Gym coaches her: no door to a plan (doors are a trainee's whom Max does not coach).
    await expect(page.locator('[data-food-doors]')).toHaveCount(0);
    await checkPage(page, 'j5-58-food-max-check');

    await noneApply(page);
    // The meal plan's own targets (CX17b2 item 4): no eaten line, and nothing of the app's own.
    const targets = page.locator('[data-meal-plan-targets]');
    await expect(targets.getByRole('heading', { level: 2 })).toHaveText('Your meal plan’s targets');
    const protein = day.target!.proteinGrams;
    await expect(targets.locator('p.figure')).toHaveText([
      ...(protein === null ? [] : [`Protein · ${wholeGrams(protein)}`]),
      `Calories · ${kcal(day.target!.calories)}`,
    ]);
    await expect(page.locator('[data-numbers], [data-target-setup]')).toHaveCount(0);
    await expectDay(page, day);
    await expect(page.locator('[data-meal-plan-day]')).toHaveText(
      'Your meal plan covers this day. Log it there.',
    );
    await expect(page.locator('[data-add-food]')).toHaveCount(0);
    await expectPlateGuide(page, { numbers: true, goal: profile.answers?.goal ?? null });
    await expect(page.locator('[data-food-foot]')).toHaveText(FOOT);
    await checkPage(page, 'j5-59-food-max');

    // The card opens Meals, and the dock keeps Food lit there (CX17b1 item 9).
    await open.click();
    await expect(page).toHaveURL(/\/nutrition\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Meals for the day' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Choose a day' })).toBeVisible();
    // Meals lies under Food: the dock marks Food as the section it is in, not as this page.
    await expect(dockPlace(page, 'Food')).toHaveAttribute('aria-current', 'true');
    await checkPage(page, 'j5-60-meals-max');
    expectQuiet(mira.errors);
  } finally {
    await mira.context.close();
  }
});

test('a new trainee on Free logs a food from TB Gym’s list and one typed with an Arabic name in Arabic-Indic digits, takes one back, turns numbers off and on, and finds Food again from Progress (CX17a, CX17b1a, CX17b1b)', async () => {
  test.setTimeout(180_000);
  const { page, tenantId } = current(first);
  const before = await foodDay(page, tenantId);
  expect(before.macrosShown).toBe(false);
  expect(before.entries).toEqual([]);

  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await openFood(page);
  await expectCheck(page, CHECK_FREE);
  await checkPage(page, 'j5-61-food-new-check');
  await noneApply(page);
  await expectDay(page, before);

  // From TB Gym's list (CX17b1 item 10): two letters or more, each food's calories for its basis, the amount in its
  // own unit. The expected lines come from the same list read the sheet makes.
  const foods = await api<{
    items: readonly {
      name: string;
      calories: Decimal;
      basisQuantity: Decimal;
      basisUnit: string;
    }[];
  }>(page, 'GET', '/api/nutrition/me/foods?query=Mouj&take=25', { tenantId });
  expect(foods.status, JSON.stringify(foods.body)).toBe(200);
  const lineOf = (food: (typeof foods.body.items)[number]) =>
    food.basisUnit === 'Serving' && Number(food.basisQuantity) === 1
      ? `${kcal(food.calories)} per serving`
      : `${kcal(food.calories)} per ${Number(food.basisQuantity).toLocaleString('en-US')} ${food.basisUnit === 'Millilitre' ? 'ml' : food.basisUnit === 'Serving' ? 'servings' : 'g'}`;
  const moujadara = foods.body.items.find((food) => food.name === 'Moujadara');
  expect(moujadara, 'T24a’s house foods hold Moujadara').toBeDefined();
  expect(moujadara!.basisUnit).toBe('Gram');

  await page.getByRole('button', { name: 'Add food' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add food' });
  await expect(sheet.locator('[data-search-hint]')).toHaveText('Type two letters or more.');
  await sheet.getByLabel('Search TB Gym’s foods', { exact: true }).fill('Mouj');
  const results = sheet.locator('[data-results] button.pick');
  await expect(results).toHaveText(foods.body.items.map((food) => `${food.name} ${lineOf(food)}`));
  await checkPage(page, 'j5-62-add-sheet-list');
  await results.filter({ hasText: 'Moujadara' }).click();
  await expect(sheet.locator('[data-picked] bdi')).toHaveText('Moujadara');
  await expect(sheet.locator('[data-picked-line]')).toHaveText(lineOf(moujadara!));
  await sheet.getByLabel('Amount (g)', { exact: true }).fill('200');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(toast(page)).toContainText('Added to today.');
  const withList = await foodDay(page, tenantId);
  const listed = withList.entries.find((entry) => entry.name === 'Moujadara');
  expect(listed, JSON.stringify(withList.entries)).toMatchObject({ fromList: true, unit: 'Gram' });
  expect(Number(listed!.amount)).toBe(200);
  // Free's row: the amount and the calories the server worked out, no protein, carbs or fat.
  await expect(entryRow(page, 'Moujadara').locator('p.figures')).toHaveText(
    `200 g · ${kcal(listed!.calories)}`,
  );
  await expectDay(page, withList);
  await checkPage(page, 'j5-63-food-new-logged');

  // Typed (CX17b1 item 10, CX07a's digits): Free gives calories alone.
  await page.getByRole('button', { name: 'Add food' }).click();
  await sheet.getByRole('button', { name: 'Type it yourself' }).click();
  await expect(sheet.getByRole('button', { name: 'Search TB Gym’s foods' })).toBeVisible();
  await expect(sheet.locator('fieldset[data-macros]')).toHaveCount(0);
  await expect(sheet.getByLabel('Protein (g), optional', { exact: true })).toHaveCount(0);
  await sheet.getByLabel('What you ate', { exact: true }).fill(ARABIC_FOOD);
  await sheet.getByLabel('Calories (kcal)', { exact: true }).fill(ARABIC_250);
  await checkPage(page, 'j5-64-add-sheet-typed');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toBeHidden();
  const withTyped = await foodDay(page, tenantId);
  const typed = withTyped.entries.find((entry) => entry.name === ARABIC_FOOD);
  expect(typed, JSON.stringify(withTyped.entries)).toMatchObject({ fromList: false, amount: null });
  expect(Number(typed!.calories)).toBe(250);
  await expect(entryRow(page, ARABIC_FOOD).locator('p.figures')).toHaveText('250 kcal');
  await expectDay(page, withTyped);

  // Remove takes it back at once, says so and gives the day's heading the focus (CX17b1 item 2).
  await entryRow(page, ARABIC_FOOD)
    .getByRole('button', { name: `Remove ${ARABIC_FOOD}`, exact: true })
    .click();
  await expect(toast(page)).toContainText(`Removed ${ARABIC_FOOD}.`);
  await expect(entryRow(page, ARABIC_FOOD)).toHaveCount(0);
  await expect(page.locator('#food-day-heading')).toBeFocused();
  const afterRemove = await foodDay(page, tenantId);
  expect(afterRemove.entries.map((entry) => entry.name)).toEqual(['Moujadara']);
  await expectDay(page, afterRemove);

  // Numbers off and on (NUT-017): what was logged is kept; this phone answered the check, so Show numbers asks none.
  await page.getByRole('button', { name: 'Hide numbers' }).click();
  const off = page.locator('[data-numbers-off]');
  await expect(off.locator('#food-off-heading')).toBeFocused();
  await expect(off.locator('#food-off-heading')).toHaveText('Numbers are off.');
  await expect(off.locator('p')).toHaveText('What you logged is kept.');
  await expect(page.locator('[data-day], [data-week]')).toHaveCount(0);
  expect((await foodDay(page, tenantId)).numbersOff).toBe(true);
  await checkPage(page, 'j5-65-food-numbers-off');
  await off.getByRole('button', { name: 'Show numbers' }).click();
  await expect(page.locator('#food-day-heading')).toBeFocused();
  await expect(page.locator('[data-food-check]')).toHaveCount(0);
  await expect(entryRow(page, 'Moujadara')).toHaveCount(1);
  expect((await foodDay(page, tenantId)).numbersOff).toBe(false);

  // Progress points a Free trainee back to Food (CX17b1).
  await dockPlace(page, 'Progress').click();
  await expect(page).toHaveURL(/\/progress\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
  await expect(page.locator('[data-weigh-in-optional]')).toHaveText(
    'Weighing in is optional. Once a week, at the same time of day, is enough to draw your line.',
  );
  const mealPlans = page.locator('[data-meal-plans]');
  await expect(mealPlans).toHaveText('Meal plans come with Max, coached by TB Gym. Open Food');
  await checkPage(page, 'j5-66-progress-new');
  await mealPlans.getByRole('link', { name: 'Open Food' }).click();
  await expect(page).toHaveURL(/\/food$/);
  await expect(page.locator('#food-day-heading')).toBeVisible();
  expectQuiet(firstErrors);
});

test('on a rest day after a workout earlier this house week, the dock’s plate is the dinner face: “Sahtein: open Food” on Today opens Food, and from Food it says the day and leads back to Today (CX18)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const rima = await visit(browser, ACCOUNTS.houseRestDay);
  try {
    const { page, tenantId } = rima;
    // The house's own day, from the server: the runner's clock can be on another date than Beirut's late at night.
    const food = await foodDay(page, tenantId);
    test.skip(
      food.today === food.weekStart,
      `${food.today} is the house week’s first day: T24a’s Rima has Day A due today, so the dinner face is not walked today (T24a’s summary says so).`,
    );
    const read = await api<TrainingDay>(page, 'GET', '/api/training/me/today', { tenantId });
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    const { localDate, starter, week } = read.body;
    expect(localDate).toBe(food.today);
    // The dinner face's day (today-plate.ts dinnerDay): nothing due or done today, a workout earlier this week.
    expect(
      {
        due: starter?.due ?? null,
        doneToday: starter?.doneToday ?? null,
        paused: starter?.paused ?? null,
        trainedBeforeToday: week?.trainedBeforeToday ?? null,
        trainedToday: Number(week?.trainedToday ?? -1),
        weekDoneToday: week?.weekDoneOn === localDate,
      },
      'T24a’s Rima rests today after a session earlier this week, on every day but its first (a demo built on another day may not)',
    ).toEqual({
      due: null,
      doneToday: null,
      paused: false,
      trainedBeforeToday: true,
      trainedToday: 0,
      weekDoneToday: false,
    });

    const face = plate(page);
    await expect(face).toHaveAttribute('data-look', 'dinner', { timeout: 30_000 });
    await expect(face).toHaveAttribute('aria-label', 'Sahtein: open Food');
    await expect(face).toHaveAttribute('href', '/food');
    await expect(face).not.toHaveAttribute('aria-current', 'page');
    await checkPage(page, 'j5-67-today-dinner');

    await face.click();
    await expect(page).toHaveURL(/\/food$/);
    const heading = page.getByRole('heading', { level: 1, name: 'Food' });
    await expect(heading).toBeVisible();
    await expect(dockPlace(page, 'Food')).toHaveAttribute('aria-current', 'page');
    // The plate holds its look while pressed or focused; the app moves the focus to Food's heading on arrival
    // (RouteHeadingFocus), so it then says the day and leads back to Today.
    await expect(heading).toBeFocused();
    await expect(face).toHaveAttribute('aria-label', 'Today: rest day');
    await expect(face).toHaveAttribute('href', '/');
    await expect(face).toHaveAttribute('data-look', 'dinner');
    await expect(page.locator('[data-food-check]')).toBeVisible();
    await checkPage(page, 'j5-68-food-dinner');
    await face.click();
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    expectQuiet(rima.errors);
  } finally {
    await rima.context.close();
  }
});

test('with no body-data consent published, the new trainee’s first weigh-in is kept with no question (CX43a, PRG-017)', async () => {
  const { page, tenantId } = current(first);
  const consent = await bodyDataConsent(page, tenantId);
  expect(consent.due, JSON.stringify(consent)).toBe(false);
  expect(await firstWeighIn(page, tenantId)).toBeNull();
  const today = (await foodDay(page, tenantId)).today;

  await dockPlace(page, 'Progress').click();
  await expect(page).toHaveURL(/\/progress\/dashboard$/);
  const card = page.locator('[data-weight-line]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Your weight line');
  await card.getByRole('button', { name: '+ Log weight' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log weight' });
  await sheet.getByLabel('Weight', { exact: true }).fill('72.5');
  await checkPage(page, 'j5-69-log-weight');
  await sheet.getByRole('button', { name: 'Save weight' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Body data consent' })).toHaveCount(0);
  await expect(toast(page)).toContainText('Weight logged for today.');
  expect(await firstWeighIn(page, tenantId)).toBe(today);
  await expect(card.locator('[data-weigh-in-optional]')).toHaveCount(0);
  await checkPage(page, 'j5-70-progress-first-weigh-in');
  expectQuiet(firstErrors);
});

test('a test body-data consent published on Legal documents asks a new trainee’s first weigh-in: Not now keeps nothing, Yes, keep them keeps it at 200% text, and Stop asking ends it (CX43a, CX43b, CLI-010)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const { page, tenantId } = current(second);
  expect((await bodyDataConsent(page, tenantId)).due).toBe(false);
  const today = (await foodDay(page, tenantId)).today;

  // The platform admin publishes it on the page at 1440 × 900, in this throwaway database, its words marked as a test.
  await asPlatformAdmin(browser, async (admin) => {
    await admin.goto('/admin/legal');
    await expect(admin.getByRole('heading', { level: 1, name: 'Legal documents' })).toBeVisible();
    const bodyData = admin.locator('[data-legal-kind="BodyDataConsent"]');
    await expect(bodyData.getByRole('heading', { level: 2 })).toHaveText('Body data consent');
    await expect(bodyData.locator('.panel-head .quiet')).toHaveText(AUDIENCE);
    await expect(bodyData.locator('[data-unpublished]')).toHaveText(
      'Not published. Nobody is asked to accept it.',
    );
    await checkPage(admin, 'j5-71-legal-before');

    await admin.getByRole('button', { name: 'Publish a version', exact: true }).click();
    const publish = admin
      .getByRole('dialog')
      .filter({ hasText: 'Publish a legal document version' });
    await chooseOption(publish, 'Document', 'Body data consent');
    await expect(publish.getByLabel('Once per person')).toBeChecked();
    await expect(publish.locator('[data-audience]')).toHaveText(AUDIENCE);
    await expect(publish.locator('[data-replaces]')).toHaveText(REPLACES_NOTHING);
    await publish.getByLabel('Version name').fill(TEST_VERSION);
    await publish.getByLabel('The document’s text').fill(TEST_TEXT);
    await publish.getByLabel('The sentence people tick').fill(TEST_STATEMENT);
    // The form asks for the admin's statement on every version (CLI-010); here it covers a test text in a test database.
    await publish.getByLabel('A qualified reviewer approved this exact text and sentence.').check();
    await checkPage(admin, 'j5-72-legal-publish-sheet');
    await publish.getByRole('button', { name: 'Publish this version' }).click();
    await expect(publish.locator('[data-confirm]')).toHaveText(
      `Publish the Body data consent version ${TEST_VERSION}, accepted once per person? It can’t be changed or deleted afterwards; you can only replace it or stop asking for it.`,
    );
    published = true;
    const [answer] = await Promise.all([
      admin.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/platform-admin/legal-documents',
      ),
      publish.getByRole('button', { name: 'Publish now' }).click(),
    ]);
    expect(answer.status()).toBe(200);
    publishedId = ((await answer.json()) as { id: string }).id;
    await expect(toast(admin)).toContainText(
      `Body data consent version ${TEST_VERSION} is published. People who train with TB Gym are asked to accept it at their next weigh-in, measurement or photo.`,
    );
    const version = bodyData.locator(`li.version[data-version="${publishedId}"]`);
    await expect(version.locator('.what strong')).toHaveText(`Version ${TEST_VERSION}`);
    await expect(version.locator('app-status-pill')).toContainText('In force');
    await expect(version.locator('.statement')).toHaveText(`“${TEST_STATEMENT}”`);
    await expect(bodyData.locator('[data-unpublished]')).toHaveCount(0);
    await checkPage(admin, 'j5-73-legal-published');
  });

  // Asked of people who train with TB Gym, once per person: the server says so before the page does.
  const asked = await bodyDataConsent(page, tenantId);
  expect(asked.due).toBe(true);
  expect(asked.document).toMatchObject({
    documentVersionId: publishedId,
    version: TEST_VERSION,
    acceptanceStatement: TEST_STATEMENT,
    inTheHouse: false,
  });

  await dockPlace(page, 'Progress').click();
  await expect(page).toHaveURL(/\/progress\/dashboard$/);
  const card = page.locator('[data-weight-line]');
  await card.getByRole('button', { name: '+ Log weight' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log weight' });
  await sheet.getByLabel('Weight', { exact: true }).fill('68.4');
  await sheet.getByRole('button', { name: 'Save weight' }).click();

  // The yes, over the sheet (CX43b): the version's own sentence, its page in a new tab, who sees what is logged.
  const yes = page.getByRole('dialog', { name: 'Body data consent' });
  await expect(yes.locator('.statement')).toHaveText(TEST_STATEMENT);
  const read = yes.getByRole('link', {
    name: new RegExp(
      `^Read the Body data consent \\(version ${literal(TEST_VERSION)}\\) ?, opens in a new tab$`,
    ),
  });
  await expect(read).toHaveAttribute('href', `/legal/${publishedId}`);
  await expect(read).toHaveAttribute('target', '_blank');
  await expect(yes.locator('.sees')).toHaveText(COACH_SEES);
  await checkPage(page, 'j5-74-body-data-yes');

  // Not now keeps nothing, and keeps what was typed.
  await yes.getByRole('button', { name: 'Not now' }).click();
  await expect(yes).toBeHidden();
  await expect(sheet.locator('app-form-summary')).toHaveText('Nothing is kept until you say yes.');
  await expect(sheet.getByLabel('Weight', { exact: true })).toHaveValue('68.4');
  await expect(sheet.getByRole('button', { name: 'Save weight' })).toBeFocused();
  expect(await firstWeighIn(page, tenantId)).toBeNull();
  expect((await bodyDataConsent(page, tenantId)).due).toBe(true);
  await checkPage(page, 'j5-75-not-now');

  // At 200% text, Yes, keep them records the yes and keeps the weigh-in.
  await biggerText(page);
  await sheet.getByRole('button', { name: 'Save weight' }).click();
  await expect(yes.getByRole('button', { name: 'Yes, keep them' })).toBeVisible();
  await checkPage(page, 'j5-76-body-data-yes-200');
  await yes.getByRole('button', { name: 'Yes, keep them' }).click();
  await expect(sheet).toBeHidden();
  await expect(toast(page)).toContainText('Weight logged for today.');
  expect(await firstWeighIn(page, tenantId)).toBe(today);
  expect((await bodyDataConsent(page, tenantId)).due).toBe(false);
  await expect(card.locator('[data-weigh-in-optional]')).toHaveCount(0);
  await checkPage(page, 'j5-77-progress-kept-200');
  expectQuiet(secondErrors);

  // The platform admin stops asking for it on the same page (CLI-010): nobody is asked from then on.
  await asPlatformAdmin(browser, async (admin) => {
    await admin.goto('/admin/legal');
    const bodyData = admin.locator('[data-legal-kind="BodyDataConsent"]');
    const version = bodyData.locator(`li.version[data-version="${publishedId}"]`);
    await expect(version.locator('.what strong')).toHaveText(`Version ${TEST_VERSION}`);
    await version.getByRole('button', { name: /^Stop asking/ }).click();
    const ask = admin.getByRole('dialog', { name: 'Stop asking for this version?' });
    await expect(ask).toContainText(
      `Stop asking for the Body data consent version ${TEST_VERSION}? People who train with TB Gym are no longer asked to accept it, and until another version is published their weigh-ins, measurements and photos are kept with no question. Those who accepted it keep their acceptance, and the version stays readable.`,
    );
    await expect(ask.getByRole('button', { name: 'Keep it' })).toBeVisible();
    await checkPage(admin, 'j5-78-legal-stop-asking');
    const [answer] = await Promise.all([
      admin.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname ===
            `/api/platform-admin/legal-documents/${publishedId}/withdraw`,
      ),
      ask.getByRole('button', { name: 'Stop asking', exact: true }).click(),
    ]);
    expect(answer.status()).toBe(200);
    await expect(toast(admin)).toContainText(
      `Nobody is asked for the Body data consent version ${TEST_VERSION} any more.`,
    );
    await expect(bodyData.locator('[data-unpublished]')).toBeVisible();
    await expect(bodyData.locator(`li.version[data-version="${publishedId}"]`)).toHaveCount(0);
    expect((await legalVersions(admin)).filter(bodyDataInForce)).toEqual([]);
    await checkPage(admin, 'j5-79-legal-withdrawn');
  });

  // Nobody is asked any more, those who said yes or not: the journeys after this one read as before.
  expect((await bodyDataConsent(page, tenantId)).due).toBe(false);
  const other = current(first);
  expect((await bodyDataConsent(other.page, other.tenantId)).due).toBe(false);
});

test('Food’s screens again at 200% text: Free’s check and day, Get help, Pro’s numbers and plate guide, Max’s targets, and the new trainee’s logged day and add sheet', async ({
  browser,
}) => {
  test.setTimeout(360_000);

  // Rima, on Free.
  const rima = await visit(browser, ACCOUNTS.houseRestDay);
  try {
    const { page } = rima;
    await biggerText(page);
    await openFood(page);
    await expectCheck(page, CHECK_FREE);
    await checkPage(page, 'j5-80-food-free-check-200');
    await noneApply(page);
    await expect(page.locator('[data-food-doors] [data-price-line]')).toHaveText(PRO_PRICE_CLOSED);
    await checkPage(page, 'j5-81-food-free-day-200');
    await page.locator('[data-food-foot]').getByRole('link', { name: 'Get help' }).click();
    await expectGetHelp(page);
    await checkPage(page, 'j5-82-get-help-200');
    expectQuiet(rima.errors);
  } finally {
    await rima.context.close();
  }

  // Sami, on Pro: the numbers with How open, then the plate guide.
  const sami = await visit(browser, ACCOUNTS.housePro);
  try {
    const { page } = sami;
    await biggerText(page);
    await openFood(page);
    await expectCheck(page, CHECK_PLATE);
    await noneApply(page);
    const how = page.locator('[data-numbers] [data-how]');
    await how.locator('summary').click();
    await expect(how.locator('[data-how-row="target"]')).toBeVisible();
    await checkPage(page, 'j5-83-food-pro-numbers-200');
    await expect(page.locator('[data-dish-numbers]')).toHaveCount(DISHES.length);
    await page.locator('[data-protein-palms]').scrollIntoViewIfNeeded();
    await checkPage(page, 'j5-84-food-pro-guide-200');
    expectQuiet(sami.errors);
  } finally {
    await sami.context.close();
  }

  // Mira, on Max.
  const mira = await visit(browser, ACCOUNTS.houseMax);
  try {
    const { page } = mira;
    await biggerText(page);
    await openFood(page);
    await expectCheck(page, CHECK_PLATE);
    await noneApply(page);
    await expect(page.locator('[data-meal-plan-targets] p.figure').first()).toBeVisible();
    await checkPage(page, 'j5-85-food-max-200');
    expectQuiet(mira.errors);
  } finally {
    await mira.context.close();
  }

  // The new trainee: the logged day with its Remove, and the add sheet, listed and typed.
  const newcomer = current(first).page;
  await biggerText(newcomer);
  await openFood(newcomer);
  await expect(entryRow(newcomer, 'Moujadara')).toHaveCount(1);
  await checkPage(newcomer, 'j5-86-food-logged-200');
  await newcomer.getByRole('button', { name: 'Add food' }).click();
  const sheet = newcomer.getByRole('dialog', { name: 'Add food' });
  const search = sheet.getByLabel('Search TB Gym’s foods', { exact: true });
  await search.fill('Yakhnet');
  await expect(sheet.locator('[data-results] button.pick').first()).toBeVisible();
  await checkPage(newcomer, 'j5-87-add-sheet-list-200');
  // Emptied again, so the sheet holds nothing typed and Not now closes it with no question.
  await search.fill('');
  await sheet.getByRole('button', { name: 'Type it yourself' }).click();
  await expect(sheet.getByLabel('Calories (kcal)', { exact: true })).toBeVisible();
  await checkPage(newcomer, 'j5-88-add-sheet-typed-200');
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await expect(sheet).toBeHidden();
  expectQuiet(firstErrors);
});
