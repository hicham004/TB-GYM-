import type { Locator, Page } from '@playwright/test';
import {
  ACCOUNTS,
  api,
  expect,
  LIVE_URL,
  requireLive,
  signIn,
  test,
  watchConsoleErrors,
} from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  houseSetting,
  newTrainee,
  PHONE,
} from './journey-support';

/**
 * Journey 4 of the trainee fix plan's T24b, programs and paying, walked live on T24a's demo: a brand-new trainee at
 * 360 × 800, TB Gym's platform admin and the house's Owner at 1440 × 900, with the Worker delivering the notices.
 *
 * 1. On Free with asks closed: the dock's Programs (CX16b1), the shelf with "Start here." and the starter first, a
 *    block's facts and its price "· paying opens soon" (CX16a, CX16b2, CX19b), then Me's Membership row and Membership
 *    with "Paying opens soon" and TB Gym's WhatsApp at the foot of the plans to add (CX16b2, CX02b2, CX30).
 * 2. The platform admin fills T24a's sample Whish number on the House page (N9c2, CX02b1's House page words); the
 *    shelf's Get Pro, Membership's Ask for, the ask sheet and "I've paid", each with its WhatsApp line (CX16b2,
 *    CX02b2, CX30), and Today's one line about the money said sent (CX02b2 item 3).
 * 3. The house's Owner reads the payment under Needs you, money asks first (CX02a2, CX02b1), and books it from the
 *    row's Book plan with the exact USD 10 in the plan's currency (SUB-020, the receipt rule).
 * 4. Membership reads again without a reload once the notice arrives (E10, CX02b2), the bell counts it and the
 *    inbox holds "TB Gym booked your plan", which opens Membership (CX02a1, CX02b1), and Today shows the Pro card
 *    (CX02b2 item 4).
 * 5. The Pro card's Choose a program, the maxes typed, Strength Base 1 started past the health self-check (N9c4,
 *    CX15), and its first workout started, a set logged and finished, with the self-check's stop line (CX15).
 * 6. The same screens at 200% text.
 *
 * The parts run in order on one trainee (serial). It makes what it changes: a new trainee (the helper makes room for
 * one and puts the week's figure back, so the week is full again as T24a leaves it), the ask, the booking
 * and the program; and it fills the Whish number, which `afterAll` empties again whatever happened, so asks read
 * closed as T24a leaves them. Joe's ask (T24a, money said sent yesterday) stays in Needs you and is never touched.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

/** T24a's sample Whish number (DemoWorkspaceCast.HouseWhishNumber), filled here and emptied again at the end. */
const WHISH = '+961 70 000 000';
/** TB Gym's WhatsApp and its hours as T24a fills them (DemoWorkspaceCast.HouseSettingsFilled). */
const WHATSAPP = '+96170000000';
const WHATSAPP_HOURS = 'Every day, 9:00 to 21:00';
/** The Whish account the trainee says the money came from: a sample of 6 to 20 digits. */
const TRAINEE_WHISH = '+961 71 234567';
/** What the Owner types beside the amount: optional, kept with the receipt. */
const REFERENCE = 'WH-J4';
/** Strength Base 1's four main lifts (DemoWorkspaceCast.House.cs) and the maxes typed for them, in kg, its unit. */
const MAXES: readonly (readonly [string, number])[] = [
  ['Back Squat', 60],
  ['Bench Press', 40],
  ['Deadlift', 80],
  ['Overhead Press', 30],
];
const HEALTH_LINE = 'Please don’t send health details on WhatsApp.';
const STOP_LINE =
  'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.';
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;

/** Each place's WhatsApp sentence and the ready message its chat opens with (house-whatsapp.ts). */
const LINES = {
  plans: [
    'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at',
    'Hi TB Gym, I have a question about TB Gym’s plans.',
  ],
  askSheet: [
    'Questions first? Ask us on WhatsApp at',
    'Hi TB Gym, I have a question about paying for Pro.',
  ],
  ask: [
    'Questions about your plan? Message TB Gym on WhatsApp at',
    'Hi TB Gym, I have a question about paying for Pro.',
  ],
  paidSheet: [
    'Questions? Ask us on WhatsApp at',
    'Hi TB Gym, I have a question about paying for Pro.',
  ],
  trouble: [
    'Something wrong, or it’s taking long? Message TB Gym on WhatsApp at',
    'Hi TB Gym, I sent the money for Pro, and I have a question.',
  ],
  plan: [
    'Questions about your plan? Message TB Gym on WhatsApp at',
    'Hi TB Gym, I have a question about my membership.',
  ],
} as const;

type Trainee = Awaited<ReturnType<typeof newTrainee>>;

/** Handed from part to part (one worker, serial). */
let trainee: Trainee | undefined;
let person: { id: string; firstName: string; lastName: string } | undefined;
let askId: string | undefined;
/** Set just before the admin saves the Whish number, so `afterAll` empties it whatever happened after. */
let whishFilled = false;
let errors: string[] = [];

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
/** The dock's plate while it leads to Today (no session due on it). */
const plate = (page: Page) => dock(page).locator('a[href="/"]');
const fullName = () => `${person!.firstName} ${person!.lastName}`;
/** A name or number inside a pattern, as typed. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));

function current(): Trainee {
  if (!trainee || !person)
    throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

/** The page stayed quiet since the last look. */
function expectQuiet(): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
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

/** A shelf card by its program's name, a level-2 heading outside "Start here.". */
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  trainee = await newTrainee(browser, { firstName: 'Rayan' });
  errors = watchConsoleErrors(trainee.page);
  const own = await api<{ id: string; firstName: string; lastName: string }>(
    trainee.page,
    'GET',
    '/api/client-profile/me',
    { tenantId: trainee.tenantId },
  );
  expect(own.status, JSON.stringify(own.body)).toBe(200);
  person = { id: own.body.id, firstName: own.body.firstName, lastName: own.body.lastName };
});

test.afterAll(async ({ browser }) => {
  try {
    // As T24a leaves it: empty, so asks for a paid plan read closed and prices "paying opens soon".
    if (whishFilled) {
      await asPlatformAdmin(browser, (admin) => houseSetting(admin, 'WhishNumber', null));
    }
  } finally {
    await trainee?.context.close();
  }
});

test('on Free with asks closed, the dock’s Programs opens the shelf with the starter first and a block’s price “paying opens soon”, and Membership says Paying opens soon with TB Gym’s WhatsApp (CX16a, CX16b1, CX16b2, CX19b, CX30)', async () => {
  const { page, tenantId } = current();

  // T24a leaves asks closed: no Whish number, so nobody asks before TB Gym's Whish account exists (default 5).
  const house = await api<{
    asksOpen: boolean;
    whishNumber: string | null;
    contact: { whatsAppNumber: string; hours: string | null } | null;
  }>(page, 'GET', '/api/house-plans/me', { tenantId });
  expect(house.status).toBe(200);
  expect(house.body.asksOpen, 'a fresh demo leaves the Whish number empty (T24a)').toBe(false);
  expect(house.body.whishNumber).toBeNull();
  expect(house.body.contact).toEqual({ whatsAppNumber: WHATSAPP, hours: WHATSAPP_HOURS });

  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await checkPage(page, 'j4-01-today-free');

  // The dock (CX16b1): Training and Programs before the plate, then Food and Progress, in the keyboard's order. The
  // places wait for the plan and the profile, so their count is waited for first.
  await expect(dock(page).locator('a')).toHaveCount(5);
  expect(
    await dock(page)
      .locator('a')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(['/training/program', '/training/house-programs', '/', '/food', '/progress/dashboard']);
  const programs = dock(page).getByRole('link', { name: 'Programs', exact: true });
  await programs.click();
  await expect(page).toHaveURL(/\/training\/house-programs$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  await expect(programs).toHaveAttribute('aria-current', 'page');

  // The lede names TB Gym's coach from the coach card's settings (CX19c, T24a fills them).
  await expect(page.locator('[data-lede-coach]')).toHaveText(
    /^\s*Written by .+, TB Gym’s coach\. You follow one at a time\.\s*$/,
  );
  // Nothing above the cards on Free with no ask open.
  await expect(page.locator('[data-pass]')).toHaveCount(0);

  // Start here (CX19b): the starter first, on the hero, free on any plan (CX11b1).
  const startHere = page.locator('[data-start-here]');
  await expect(startHere.getByRole('heading', { level: 2 })).toHaveText('Start here.');
  await expect(page.locator('app-house-programs .programs > li').first()).toHaveAttribute(
    'data-starts-here',
    '',
  );
  const starter = startHere.locator('li[data-starts-here]').first();
  await expect(starter.getByRole('heading', { level: 3 })).toHaveText('Full Body Starter');
  await expect(starter.locator('[data-promise]')).toHaveText(
    'Learn six lifts and the habit of two sessions a week.',
  );
  await expect(starter.locator('[data-facts]')).toHaveText(
    '4 weeks · 2 days a week · about 45 minutes · for people new to the gym',
  );
  await expect(starter.locator('[data-needs]')).toHaveText(/^\s*What you need: /);
  await expect(starter.locator('[data-free]')).toHaveText('Free');
  await expect(
    starter.getByRole('button', { name: /^Start Full Body Starter (today|on \w+)$/ }),
  ).toBeVisible();

  // A block's card (CX16b2): its facts, weights from best lifts, and Pro's price with "paying opens soon".
  const base1 = programCard(page, 'Strength Base 1');
  await expect(base1.locator('[data-facts]')).toHaveText(
    '4 weeks · 2 days a week · about 60 minutes · for people who’ve used a barbell',
  );
  await expect(base1.locator('[data-promise]')).toHaveText(
    'Stronger on the four barbell lifts in four weeks.',
  );
  await expect(base1.locator('[data-needs]')).toHaveText(/^\s*What you need: /);
  await expect(base1.locator('[data-from-best]')).toHaveText(
    'Weights worked out from your best lifts.',
  );
  await expect(page.locator('[data-price-line]')).toHaveText([
    'With Pro · USD 10 for 5 weeks · paying opens soon',
  ]);
  // Block 2 is one line after block 1, not a card.
  await expect(page.locator('app-house-programs li.later')).toHaveText([
    'Strength Base 2: comes after Strength Base 1.',
  ]);
  await expect(programCard(page, 'Strength Base 2')).toHaveCount(0);
  // Nothing leads to paying yet, and no block starts on Free.
  await expect(page.locator('app-house-programs a[href="/plan"]')).toHaveCount(0);
  await expect(page.locator('[data-start-program], [data-type-maxes]')).toHaveCount(0);
  await checkPage(page, 'j4-02-programs-free-asks-closed');

  // Membership, through Me's row (CX02b2): Today, Me, Account.
  await plate(page).click();
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await page.locator('a.today-me').click();
  await expect(page).toHaveURL(/\/me$/);
  const account = page.getByRole('region', { name: 'Account', exact: true });
  await expect(account).toBeVisible();
  await checkPage(page, 'j4-03-me');
  await account.getByRole('link', { name: /^Membership/ }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
  await expect(page).toHaveTitle('Membership | TB Gym');

  await expect(page.getByRole('region', { name: /^Free · no end date · since / })).toBeVisible();
  const add = page.getByRole('region', { name: 'Plans you can add' });
  // Max is closed (no places), so Pro alone is on sale.
  await expect(add.getByRole('article')).toHaveCount(1);
  const pro = add.getByRole('article', { name: 'Pro', exact: true });
  await expect(pro.locator('[data-adds]')).toHaveText(
    'Adds to Free: TB Gym’s programs, one at a time.',
  );
  await expect(pro.locator('.option-text')).toHaveText(['5 weeks USD 10']);
  await expect(pro.locator('[data-paying-soon]')).toHaveText(['Paying opens soon']);
  await expect(add.getByRole('button')).toHaveCount(0);
  await expect(page.getByText(/Ask for/)).toHaveCount(0);
  // Nothing can be paid yet, so the heading has no "Pay by Whish" under it (found by T24b1, fixed there).
  await expect(add.getByText('Pay by Whish.', { exact: false })).toHaveCount(0);
  await expect(pro.getByRole('link', { name: 'See the programs' })).toHaveAttribute(
    'href',
    '/training/house-programs',
  );
  // TB Gym's WhatsApp once on the page, at the foot of the plans to add (CX30).
  await expect(page.locator('[data-contact]')).toHaveCount(1);
  await expectWhatsApp(add.locator('[data-contact]'), LINES.plans);
  await checkPage(page, 'j4-04-membership-free-asks-closed');
  expectQuiet();
});

test('the platform admin fills the Whish number on the House page, then the shelf’s Get Pro, Membership’s Ask for, the ask sheet and I’ve paid each say what comes next (CX02b1, CX02b2, CX16b2, CX30)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { page, tenantId } = current();

  // The House page at 1440 × 900 (N9c2; its words CX02b1 item 7).
  await asPlatformAdmin(browser, async (admin) => {
    await admin.goto('/admin/house');
    await expect(admin.getByRole('heading', { level: 1, name: 'House' })).toBeVisible();
    const whish = admin.locator('li[data-setting="WhishNumber"]');
    await expect(whish.locator('strong')).toHaveText('Whish number for plans');
    await expect(whish.locator('[data-value]')).toHaveText('Empty');
    await checkPage(admin, 'j4-05-house-page');

    await whish.getByRole('button', { name: 'Change the Whish number for plans' }).click();
    const sheet = admin.getByRole('dialog', {
      name: 'Change the Whish number for plans',
      exact: true,
    });
    await expect(sheet.locator('[data-in-force]')).toHaveText(/^\s*In force now: Empty · /);
    const box = sheet.getByLabel('Whish number for plans');
    await expect(box).toHaveAttribute('inputmode', 'tel');
    await box.fill(WHISH);
    await checkPage(admin, 'j4-06-house-whish-sheet');
    whishFilled = true;
    const [saved] = await Promise.all([
      admin.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' &&
          response.url().endsWith('/api/platform-admin/house/settings/WhishNumber'),
      ),
      sheet.getByRole('button', { name: 'Save' }).click(),
    ]);
    expect(saved.status()).toBe(200);
    await expect(admin.getByRole('dialog')).toHaveCount(0);
    await expect(admin.getByText(`Whish number for plans is now ${WHISH}.`)).toBeVisible();
    await expect(whish.locator('[data-value]')).toHaveText(WHISH);
    await expect(whish.locator('[data-changed]')).toHaveText(/^\s*Changed by .+ on /);
    await checkPage(admin, 'j4-07-house-whish-saved');
  });

  // The shelf reads asks open: Get Pro, a text link named for its program, leads to Membership (CX16b2).
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  const base1 = programCard(page, 'Strength Base 1');
  await expect(base1.locator('[data-price-line]')).toHaveText('With Pro · USD 10 for 5 weeks');
  const getPro = base1.getByRole('link', {
    name: 'Get Pro, to start Strength Base 1',
    exact: true,
  });
  await expect(getPro).toHaveText('Get Pro');
  await expect(getPro).toHaveAttribute('href', '/plan');
  await checkPage(page, 'j4-08-programs-free-asks-open');
  await getPro.click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();

  // Membership's Ask for (CX02b2): each option its own button, no "Paying opens soon" now.
  const add = page.getByRole('region', { name: 'Plans you can add' });
  await expect(
    add.getByText(
      'Pay by Whish. A plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
    ),
  ).toBeVisible();
  const pro = add.getByRole('article', { name: 'Pro', exact: true });
  await expect(pro.locator('[data-paying-soon]')).toHaveCount(0);
  const askFor = pro.getByRole('button', { name: 'Ask for 5 weeks, Pro', exact: true });
  await expect(askFor).toHaveText('Ask for 5 weeks');
  await checkPage(page, 'j4-09-membership-asks-open');

  // The ask sheet, with TB Gym's WhatsApp above its buttons (CX30).
  await askFor.click();
  const confirm = page.getByRole('dialog', { name: 'Ask for Pro', exact: true });
  await expect(confirm.locator('[data-ask-choice]')).toHaveText('5 weeks · USD 10');
  await expect(
    confirm.getByText(
      'You pay TB Gym by Whish, then tell us here. The plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
    ),
  ).toBeVisible();
  await expect(
    confirm.getByText('You can ask for something else once TB Gym books or closes this ask.'),
  ).toBeVisible();
  await expectWhatsApp(confirm.locator('[data-contact]'), LINES.askSheet);
  await checkPage(page, 'j4-10-ask-sheet');
  const [asked] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/house-plans/me/asks'),
    ),
    confirm.getByRole('button', { name: 'Ask for it' }).click(),
  ]);
  expect([200, 201]).toContain(asked.status());
  await expect(confirm).toHaveCount(0);

  // The open ask leads, with where to send the money; nothing else can be asked for meanwhile.
  const card = page.locator('[data-open-ask]');
  await expect(card).toHaveAccessibleName('Your ask Pro, 5 weeks · USD 10');
  await expect(card.getByText('Waiting for your payment', { exact: true })).toBeVisible();
  const news = card.getByRole('status');
  await expect(news).toHaveText('Asked. Send the money by Whish, then tell TB Gym here.');
  await expect(news).toBeFocused();
  await expect(
    card.getByText(`Send USD 10 by Whish to ${WHISH}, then tell TB Gym you sent it.`),
  ).toBeVisible();
  await expect(card.locator('[data-own-whish]')).toHaveText(
    'Send USD 10 from your own Whish account.',
  );
  await expect(
    card.getByText('Nothing changes until TB Gym books it. Free keeps running.'),
  ).toBeVisible();
  await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
  await expect(page.locator('[data-contact]')).toHaveCount(1);
  await expectWhatsApp(card.locator('[data-contact]'), LINES.ask);
  await checkPage(page, 'j4-11-membership-asked');

  const asks = await api<{ asks: { id: string; outcome: unknown }[] }>(
    page,
    'GET',
    '/api/house-plans/me',
    { tenantId },
  );
  askId = asks.body.asks.find((ask) => ask.outcome === null)?.id;
  expect(askId, 'the open ask').toBeDefined();

  // I've paid: the Whish account the money came from, and TB Gym's WhatsApp (CX30).
  await card.getByRole('button', { name: 'I’ve paid' }).click();
  const paid = page.getByRole('dialog', { name: 'I’ve paid' });
  await expect(
    paid.getByText('Tell TB Gym which Whish account the USD 10 came from, so they can find it.'),
  ).toBeVisible();
  await expect(paid.getByText('You can say this once for this ask.')).toBeVisible();
  await paid.getByLabel('Name on your Whish account').fill(fullName());
  await paid.getByLabel('Your Whish number').fill(TRAINEE_WHISH);
  await expectWhatsApp(paid.locator('[data-contact]'), LINES.paidSheet);
  await checkPage(page, 'j4-12-paid-sheet');
  const [sent] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/api/house-plans/me/asks/${askId}/money-sent`),
    ),
    paid.getByRole('button', { name: 'Send', exact: true }).click(),
  ]);
  expect(sent.status()).toBe(200);
  await expect(paid).toHaveCount(0);

  await expect(card.getByText('Money sent', { exact: true })).toBeVisible();
  await expect(news).toHaveText(
    new RegExp(
      `^\\s*You said you sent it on .+ from ${literal(fullName())}, ${literal(TRAINEE_WHISH)}\\.\\s*$`,
    ),
  );
  await expect(card.locator('[data-after-paid]')).toHaveText(
    'TB Gym checks its Whish account by hand and books your plan once the money is there. You’ll get a notification when it does.',
  );
  await expect(card.getByRole('button')).toHaveCount(0);
  await expectWhatsApp(card.locator('[data-contact]'), LINES.trouble);
  await checkPage(page, 'j4-13-membership-money-sent');

  // Today says it in one line, which opens Membership again (CX02b2 item 3).
  await plate(page).click();
  const line = page.locator('[data-plan-line]');
  await expect(line).toHaveText(
    'You told TB Gym you paid for Pro. It’s booked once the money is there.',
  );
  await expect(page.locator('[data-pro-card]')).toHaveCount(0);
  await checkPage(page, 'j4-14-today-money-sent');
  await line.getByRole('link').click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(
    page.locator('[data-open-ask]').getByText('Money sent', { exact: true }),
  ).toBeVisible();
  // Marks this document: part 4 proves Membership read again without a reload.
  await page.evaluate(() => {
    (window as unknown as { journeyFour?: boolean }).journeyFour = true;
  });
  expectQuiet();
});

test('the house’s Owner at 1440 × 900 reads the payment under Needs you, money asks first, and books it with the exact USD 10 (CX02a2, CX02b1, SUB-020)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  current();
  const context = await browser.newContext({
    baseURL: LIVE_URL,
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    reducedMotion: 'reduce',
  });
  try {
    const owner = await context.newPage();
    const ownerErrors = watchConsoleErrors(owner);
    await signIn(owner, ACCOUNTS.houseOwner);
    await expect(owner.locator('#needs-heading')).toContainText('Needs you', { timeout: 30_000 });

    // Coach attention v10: money said sent ranks first of all. Joe's (T24a, said yesterday) is older, so it may lead;
    // the new trainee's follows with nothing but money asks before it.
    const key = `PlanAskMoneySent:${person!.id}`;
    const row = owner.locator(`li.need[data-key="${key}"]`);
    await expect(row).toBeVisible();
    const order = await owner.locator('li.need').evaluateAll((rows) =>
      rows.map((item) => ({
        kind: item.getAttribute('data-kind'),
        key: item.getAttribute('data-key'),
      })),
    );
    const at = order.findIndex((item) => item.key === key);
    expect(order.slice(0, at + 1).every((item) => item.kind === 'PlanAskMoneySent')).toBe(true);
    expect(order.filter((item) => item.kind === 'PlanAskMoneySent').length).toBeGreaterThanOrEqual(
      2,
    );
    await expect(row.locator('.need-heading')).toHaveText(`${fullName()} says they’ve paid`);
    await expect(row.locator('.need-detail')).toHaveText(
      /^\s*Said .+ · asked (today|yesterday)\s*$/,
    );
    await expect(row.locator('.tag')).toHaveText('Payment');
    const book = row.getByRole('link', { name: `Book plan for ${fullName()}`, exact: true });
    await expect(book).toHaveAttribute('href', `/clients/${person!.id}/service?ask=${askId}`);
    await checkPage(owner, 'j4-15-owner-today');

    // Book plan opens the booking sheet at the ask (CX02b1 item 6), and the address forgets it.
    await book.click();
    const sheet = owner.getByRole('dialog', { name: 'Book the plan' });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(owner).toHaveURL(new RegExp(`/clients/${person!.id}/service$`));
    await expect(sheet.locator('.plan-line')).toHaveText('Pro, 5 weeks');
    await expect(sheet).toContainText(
      `Check the Whish account for USD 10 first. Booking starts ${person!.firstName}’s plan today, or the day after their current plan ends, and records the money as received by Whish today.`,
    );
    await expect(sheet.locator('.sent')).toHaveText(
      new RegExp(
        `^\\s*${literal(person!.firstName)} says they sent it from ${literal(fullName())}, ${literal(TRAINEE_WHISH)} on .+\\.\\s*$`,
      ),
    );
    // The exact price in the plan's currency, as the receipt rule takes it.
    await expect(sheet.getByLabel('Amount received')).toHaveValue('10');
    await expect(sheet.locator('.unit')).toHaveText('USD');
    await sheet.getByLabel('Reference (optional)').fill(REFERENCE);
    await checkPage(owner, 'j4-16-owner-book-sheet');
    const [booked] = await Promise.all([
      owner.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/house-plan-asks/${askId}/book`),
      ),
      sheet.getByRole('button', { name: 'Book plan', exact: true }).click(),
    ]);
    expect(booked.status()).toBe(200);
    expect(booked.request().postDataJSON()).toMatchObject({
      amount: 10,
      currencyCode: 'USD',
      reference: REFERENCE,
    });
    await expect(sheet).toBeHidden();
    await expect(owner.locator('.page-notice')).toHaveText(
      'The plan is booked and its payment recorded.',
    );
    const ask = owner.locator(`[aria-labelledby="asks-title"] li[data-ask="${askId}"]`);
    await expect(ask.locator('app-status-pill')).toHaveText('Booked');
    await expect(ask.locator('[data-decided]')).toHaveText(
      /^\s*Booked by .+ on .+: runs .+ – .+\.\s*$/,
    );
    await checkPage(owner, 'j4-17-owner-booked');
    expect(realErrors(ownerErrors)).toEqual([]);
  } finally {
    await context.close();
  }
});

test('the trainee’s Membership reads the booked plan without a reload once the notice arrives, the bell holds “TB Gym booked your plan”, and Today shows the Pro card (CX02a1, CX02b1, CX02b2)', async () => {
  // The Worker delivers the notice (every 5 s by default) and the count is read once a minute while shown.
  test.setTimeout(300_000);
  const { page, tenantId } = current();

  await expect(page.locator('[data-open-ask]')).toHaveCount(0, { timeout: 180_000 });
  expect(
    await page.evaluate(() => (window as unknown as { journeyFour?: boolean }).journeyFour),
    'Membership read again in the same document, with no reload',
  ).toBe(true);
  const plan = page.getByRole('region', { name: /^Pro 5 weeks · / });
  await expect(plan).toBeVisible();
  await expect(plan.getByRole('link', { name: 'Choose a program' })).toHaveAttribute(
    'href',
    '/training/house-programs',
  );
  // The contact moved under the plan still to end (CX02b2, CX30).
  await expect(page.locator('[data-contact]')).toHaveCount(1);
  await expectWhatsApp(page.locator('[data-contact]'), LINES.plan);
  const earlier = page.getByRole('region', { name: 'Earlier asks' });
  await expect(earlier.locator('li.earlier-ask .ask-name')).toHaveText(['Pro, 5 weeks']);
  await expect(earlier.locator('li.earlier-ask app-status-pill')).toHaveText(['Booked']);
  await expect(earlier.locator('li.earlier-ask')).toContainText(/Booked .+: runs .+ – .+\./);
  await checkPage(page, 'j4-18-membership-booked');

  // The server agrees: a Pro plan, active from the house's today.
  const own = await api<{
    today: string;
    plans: { houseTier: string | null; status: string; startDate: string }[];
  }>(page, 'GET', '/api/client-plan/me', { tenantId });
  expect(own.status).toBe(200);
  expect(own.body.plans).toEqual([
    expect.objectContaining({ houseTier: 'ProPlus', status: 'Active', startDate: own.body.today }),
  ]);

  // Today: the bell counts the notice, and the Pro card holds the page's filled button (CX02b2 item 4).
  await plate(page).click();
  const bell = page.locator('a.today-bell');
  await expect(bell).toHaveAccessibleName(/^Notifications, \d+ unread$/);
  const pro = page.locator('[data-pro-card]');
  await expect(pro.getByRole('heading', { level: 2 })).toHaveText(
    /^\s*You’re on Pro until .+\.\s*$/,
  );
  await expect(pro).toContainText('Choose a program to follow.');
  await expect(pro.getByRole('link', { name: 'Choose a program' })).toHaveClass(
    /tb-button--filled/,
  );
  await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--outlined/);
  await expect(page.locator('[data-plan-line]')).toHaveCount(0);
  await checkPage(page, 'j4-19-today-pro');

  // The bell's inbox: TB Gym's words, opening Membership (CX02a1, CX02b1 item 5).
  await bell.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Notifications', exact: true }),
  ).toBeVisible();
  const notice = page.getByRole('link', { name: /TB Gym booked your plan/ });
  await expect(notice).toHaveAttribute('href', '/plan');
  await expect(notice).toContainText(
    'Your payment is recorded. Open Membership to see the days it runs.',
  );
  await checkPage(page, 'j4-20-notifications');
  await notice.click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('region', { name: /^Pro 5 weeks · / })).toBeVisible();

  await plate(page).click();
  await expect(page.locator('[data-pro-card]')).toBeVisible();
  expectQuiet();
});

test('under Pro the trainee types their maxes, starts Strength Base 1 past the health self-check and does its first workout (N9c4, CX15, CX16b2)', async () => {
  test.setTimeout(240_000);
  const { page } = current();

  // In-app from here to the player: the self-check's stop line is owed in memory until the app reloads (CX15).
  await page.locator('[data-pro-card]').getByRole('link', { name: 'Choose a program' }).click();
  await expect(page).toHaveURL(/\/training\/house-programs$/);
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /);
  const base1 = programCard(page, 'Strength Base 1');
  // Under Pro the maxes are a list, and no price shows.
  for (const [lift] of MAXES) {
    await expect(base1.locator('[data-max]').filter({ hasText: lift })).toHaveText(
      `${lift}: not typed yet`,
    );
  }
  await expect(page.locator('[data-price-line], [data-from-best]')).toHaveCount(0);
  await expect(base1.locator('[data-start-program]')).toHaveCount(0);
  await checkPage(page, 'j4-21-programs-pro');

  await base1.getByRole('button', { name: 'Type your maxes, for Strength Base 1' }).click();
  const sheet = page.getByRole('dialog', { name: 'Your maxes' });
  await expect(sheet).toContainText(
    'Your training max: the weight the program’s percentages read. In kg for this program.',
  );
  for (const [lift, kilograms] of MAXES) {
    await sheet.getByLabel(lift, { exact: true }).fill(String(kilograms));
  }
  await checkPage(page, 'j4-22-maxes-sheet');
  await sheet.getByRole('button', { name: 'Save maxes' }).click();
  await expect(sheet).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText('Your maxes are saved.')).toBeVisible();
  for (const [lift, kilograms] of MAXES) {
    await expect(base1.locator('[data-max]').filter({ hasText: lift })).toHaveText(
      new RegExp(`^\\s*${lift}: ${kilograms} kg, typed `),
    );
  }
  const start = base1.getByRole('button', { name: 'Start Strength Base 1' });
  await expect(start).toBeVisible();
  await expect(base1.locator('[data-last-start]')).toHaveText(
    /^\s*Last day to start it under this plan: /,
  );
  await checkPage(page, 'j4-23-programs-pro-maxes-typed');

  await start.click();
  const question = page.getByRole('dialog', { name: 'Start Strength Base 1?' });
  await expect(question).toContainText(
    /It runs 4 weeks, from today until .+\. One program at a time: TB Gym’s other programs wait until it ends\./,
  );
  await checkPage(page, 'j4-24-start-question');
  await question.getByRole('button', { name: 'Start program' }).click();

  // A new phone answers the self-check before TB Gym's program starts (CX15).
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect(health).toContainText('Three questions. Only the date stays on this phone.');
  await expect(health.locator('fieldset')).toHaveCount(3);
  for (let index = 0; index < 3; index++) {
    await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await checkPage(page, 'j4-25-health-check');
  const [started] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/training\/me\/house-programs\/[^/]+\/start$/.test(new URL(response.url()).pathname),
    ),
    health.getByRole('button', { name: 'Continue' }).click(),
  ]);
  expect(started.status()).toBe(200);
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Training' })).toBeVisible();
  await expect(
    page.getByText('Strength Base 1 started. Its sessions are on Today and Training.'),
  ).toBeVisible();
  // Its first day is today: Day A.
  const hero = page.locator('section.hero');
  await expect(hero.locator('.hero-today')).toHaveText(/^\s*Today:\s*Day A\s*$/);
  await checkPage(page, 'j4-26-training-started');

  // Its first workout: the player, Start workout (the self-check kept, nothing asked), a set, Finish.
  await hero.getByRole('link', { name: 'Start workout', exact: true }).click();
  await expect(page).toHaveURL(/\/training\/today\?sessionId=/);
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Before you start' })).toHaveCount(0);
  const status = page.locator('.save-status');
  await expect(status).toHaveText('Workout started.');
  await expect(page.locator('[data-stop-line]')).toHaveText(STOP_LINE);
  await expect(page.locator('.workout-exercise h2')).toHaveText('Back Squat');
  const firstSet = page.locator('.set-card').first();
  // Worked out from the typed max: a weight is there before anything is typed.
  await expect(
    firstSet.getByRole('spinbutton', { name: 'Actual weight', exact: true }),
  ).toHaveValue(/\d/);
  await checkPage(page, 'j4-27-player');
  await firstSet.getByRole('button', { name: 'Log set' }).click();
  // A load naming no unit asks kg or lb (CX01); a percentage of a kg max names kg, so this is a guard only.
  const plates = page.getByRole('dialog', { name: 'kg or lb?' });
  await expect
    .poll(
      async () => (await plates.isVisible()) || SET_SAVED.test((await status.textContent()) ?? ''),
    )
    .toBe(true);
  if (await plates.isVisible()) {
    await plates.locator('button[data-unit="Kilogram"]').click();
  }
  await expect(status).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);

  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const finish = page.getByRole('dialog', { name: 'Finish workout?' });
  await finish.getByRole('button', { name: 'Confirm finish' }).click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary).toContainText('SESSION COMPLETE');
  await checkPage(page, 'j4-28-finished');
  expectQuiet();
});

test('at 200% text, the shelf under Pro, Membership and Today stay on the screen', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await biggerText(page);

  await page.goto('/training/house-programs');
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /);
  await expect(page.locator('[data-pass] [data-running]')).toHaveText(
    /^\s*Strength Base 1 runs until .+\.\s*$/,
  );
  await checkPage(page, 'j4-29-programs-pro-200');

  await page.goto('/plan');
  await expect(page.getByRole('region', { name: /^Pro 5 weeks · / })).toBeVisible();
  await expect(page.locator('[data-contact]')).toHaveCount(1);
  await checkPage(page, 'j4-30-membership-pro-200');

  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  // A program runs, so the Pro card has gone (CX02b2 item 4: Pro with no program only).
  await expect(page.locator('[data-pro-card]')).toHaveCount(0);
  await checkPage(page, 'j4-31-today-pro-200');
  expectQuiet();
});
