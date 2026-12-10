import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnTargetGuard } from '../../core/api/generated';
import { bodyDataDialog, removeOverlays } from '../../../testing/body-data-fixtures';
import { settle, toggleFold } from '../../../testing/dom';
import { refusedWith, renderNumbers } from '../../../testing/food-numbers';
import {
  maxMealPlanDay,
  ownNumbers,
  ownNumberTarget,
  proTargetDay,
  weeklyCheck,
  workedOutTarget,
} from '../../../testing/trainee-food-fixtures';
import { EntrySheets } from '../progress/entry-sheets';

const PLAN_FLOOR = 'This is as low as TB Gym goes. A dietitian can set a plan for you.';
const LOW_BMI = 'At your weight, your target keeps it steady. A dietitian can set a plan for you.';

/** A row of the fold as it reads: its name, value and method, each cell apart. */
function rowWords(row: Element): string {
  return [...row.children]
    .map((cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim())
    .join(' ');
}

/** The section's own lines, in order (the fold's rows are drawn only once it opens). */
function lines(host: HTMLElement): string[] {
  return [...host.querySelectorAll('[data-numbers-line]')].map((line) =>
    (line.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
}

/** The trainee fix plan's CX17b2: "Your numbers." on Food. */
describe('Your numbers', () => {
  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('leads with protein, then the calories as the one number the read shows, and no carbs or fat target', async () => {
    const { host, words } = await renderNumbers();
    const section = host.querySelector<HTMLElement>('[data-numbers]')!;

    expect(words(section.querySelector('h2'))).toBe('Your numbers.');
    expect(section.querySelector('h2 .serif')?.textContent?.trim()).toBe('numbers.');
    const figures = [...section.querySelectorAll('.figure')].map((each) => words(each));
    expect(figures).toEqual(['Protein · 1 g of 131 g', 'Calories · 647 kcal of 2,300 kcal']);
    expect(words(section)).not.toMatch(/carbs|fat/i);
  });

  it('reads a day past its target as any other: no percent, no “over”, nothing red', async () => {
    const { host, words } = await renderNumbers({
      day: proTargetDay({
        totals: {
          calories: 2640,
          proteinGrams: 150.4,
          carbohydrateGrams: 300,
          fatGrams: 90,
          items: 6,
          itemsWithoutMacros: 0,
        },
      }),
    });
    const section = host.querySelector<HTMLElement>('[data-numbers]')!;

    expect(words(section.querySelector('[data-protein]'))).toBe('Protein · 150 g of 131 g');
    expect(words(section.querySelector('[data-calories]'))).toBe(
      'Calories · 2,640 kcal of 2,300 kcal',
    );
    expect(words(section)).not.toMatch(/%|over|too much|exceed/i);
    expect(section.querySelector('[class*="danger"], [class*="warning"]')).toBeNull();
    expect(section.querySelector('progress, app-progress-ring')).toBeNull();
  });

  it('with no protein number at their weight, says the protein eaten and who sets the target', async () => {
    const target = workedOutTarget({ proteinGrams: null, proteinMissing: 'AdjustedWeightNeeded' });
    const { host, words } = await renderNumbers({
      day: proTargetDay({ target: { calories: 2300, proteinGrams: null, fromMealPlan: false } }),
      reads: [() => Promise.resolve(ownNumbers({ target }))],
    });

    expect(words(host.querySelector('[data-protein]'))).toBe('Protein · 1 g');
    expect(words(host.querySelector('[data-no-protein]'))).toBe(
      'No protein target at your weight yet: a dietitian sets that one.',
    );
  });

  for (const guard of ['SexFloor', 'RestingFloor', 'DeficitCap'] as OwnTargetGuard[]) {
    it(`says the plan’s floor sentence with Get help where ${guard} bound`, async () => {
      const { host } = await renderNumbers({
        reads: [() => Promise.resolve(ownNumbers({ target: workedOutTarget({ guard }) }))],
      });

      expect(lines(host)).toEqual([`${PLAN_FLOOR} Get help`]);
      const link = host.querySelector<HTMLAnchorElement>('[data-numbers-line] a[data-get-help]')!;
      expect(link.getAttribute('href')).toBe('/get-help');
    });
  }

  it('says LowBmi’s own sentence with Get help', async () => {
    const { host } = await renderNumbers({
      reads: [() => Promise.resolve(ownNumbers({ target: workedOutTarget({ guard: 'LowBmi' }) }))],
    });

    expect(lines(host)).toEqual([`${LOW_BMI} Get help`]);
  });

  it('says nothing of a guard where none bound', async () => {
    const { host } = await renderNumbers();
    expect(lines(host)).toEqual([]);
  });

  describe('the week’s move', () => {
    const cases: [string, ReturnType<typeof weeklyCheck>, string[]][] = [
      [
        'Moved down',
        weeklyCheck('Moved'),
        [
          'This week your target moved down 100 kcal, from your weigh-ins and what you logged in the two weeks before.',
        ],
      ],
      [
        'Moved up',
        weeklyCheck('Moved', { moveCalories: 150, shownCalories: 2450 }),
        [
          'This week your target moved up 150 kcal, from your weigh-ins and what you logged in the two weeks before.',
        ],
      ],
      ['Held', weeklyCheck('Held'), ['This week your target stays the same.']],
      [
        'PausedWeighIns',
        weeklyCheck('PausedWeighIns'),
        ['This week your target stays the same: it moves only with a few weigh-ins in two weeks.'],
      ],
      [
        'PausedFood',
        weeklyCheck('PausedFood'),
        ['This week your target stays the same: it moves only when most days are logged.'],
      ],
      [
        'AtFloor',
        weeklyCheck('AtFloor', { guard: 'RestingFloor' }),
        ['This week your target stays the same.', `${PLAN_FLOOR} Get help`],
      ],
      [
        'Moved, stopped at the floor',
        weeklyCheck('Moved', { moveCalories: -60, stoppedAtFloor: true, guard: 'SexFloor' }),
        [
          'This week your target moved down 60 kcal, from your weigh-ins and what you logged in the two weeks before.',
          `${PLAN_FLOOR} Get help`,
        ],
      ],
      [
        'Held by a low BMI',
        weeklyCheck('Held', { guard: 'LowBmi' }),
        ['This week your target stays the same.', `${LOW_BMI} Get help`],
      ],
    ];
    for (const [name, check, expected] of cases) {
      it(`words ${name}`, async () => {
        // The target's own guard steps aside once a week was weighed for it: the week's sentences say what holds it.
        const target = workedOutTarget({ guard: 'DeficitCap' });
        const { host } = await renderNumbers({
          reads: [() => Promise.resolve(ownNumbers({ target, latestWeeklyCheck: check }))],
        });
        expect(lines(host)).toEqual(expected);
      });
    }

    it('says nothing of a week other than this one', async () => {
      const { host } = await renderNumbers({
        reads: [
          () =>
            Promise.resolve(
              ownNumbers({ latestWeeklyCheck: weeklyCheck('Held', { weekStart: '2026-11-23' }) }),
            ),
        ],
      });
      expect(lines(host)).toEqual([]);
    });
  });

  describe('the week’s check', () => {
    it('is sent once when the read says it is due, after a fresh antiforgery token, and draws its answer', async () => {
      const { host, calls, api, changed, fixture } = await renderNumbers({
        reads: [() => Promise.resolve(ownNumbers({ weeklyCheckDue: true }))],
        weeklyCheck: () => Promise.resolve(ownNumbers({ latestWeeklyCheck: weeklyCheck('Moved') })),
      });

      expect(calls).toEqual(['target', 'csrf', 'weeklyCheck']);
      expect(lines(host)).toEqual([
        'This week your target moved down 100 kcal, from your weigh-ins and what you logged in the two weeks before.',
      ]);
      // The day is read again for its target.
      expect(changed).toHaveBeenCalledOnce();

      await fixture.componentInstance.read();
      await settle(fixture);
      expect(api.weeklyCheck).toHaveBeenCalledOnce();
    });

    it('keeps what is shown when the send fails, and sends no second one', async () => {
      const { host, api, changed, fixture } = await renderNumbers({
        reads: [
          () =>
            Promise.resolve(
              ownNumbers({ weeklyCheckDue: true, target: workedOutTarget({ guard: 'LowBmi' }) }),
            ),
        ],
        weeklyCheck: () => refusedWith(0, null),
      });

      expect(api.weeklyCheck).toHaveBeenCalledOnce();
      expect(host.querySelector('[data-calories]')).not.toBeNull();
      expect(lines(host)).toEqual([`${LOW_BMI} Get help`]);
      expect(changed).not.toHaveBeenCalled();

      await fixture.componentInstance.read();
      await settle(fixture);
      expect(api.weeklyCheck).toHaveBeenCalledOnce();
    });

    it('reads the target again on the server’s 409 for want of the body-data yes, and opens no dialog', async () => {
      const { api, consent } = await renderNumbers({
        reads: [
          () => Promise.resolve(ownNumbers({ weeklyCheckDue: true })),
          () => Promise.resolve(ownNumbers({ weeklyCheckDue: false })),
        ],
        weeklyCheck: () =>
          refusedWith(409, { code: 'body_data_consent_required', message: 'Say yes first.' }),
      });

      expect(api.target).toHaveBeenCalledTimes(2);
      expect(api.weeklyCheck).toHaveBeenCalledOnce();
      expect(consent.read).not.toHaveBeenCalled();
      expect(bodyDataDialog()).toBeNull();
    });
  });

  describe('how this was worked out', () => {
    it('lists the read’s inputs, parts with their method and version, the floor, protein and the number, in its order', async () => {
      const { host, fixture, words } = await renderNumbers();
      await toggleFold(fixture, host, 'How this was worked out');

      expect(words(host.querySelector('[data-how-from]'))).toBe(
        'From your answers of Mon 9 Nov and your weigh-in of Sun 8 Nov.',
      );
      const rows = [...host.querySelectorAll<HTMLElement>('[data-how-row]')];
      expect(rows.map((row) => row.dataset['howRow'])).toEqual([
        'weight',
        'height',
        'age',
        'sex',
        'kind',
        'steps',
        'workouts',
        'goal',
        'RestingEstimate',
        'Activity',
        'Burn',
        'GoalAdjustment',
        'floor',
        'protein',
        'target',
      ]);
      expect(rows.map(rowWords)).toEqual([
        'Your weight 82.0 kg',
        'Your height 178 cm, from your profile',
        'Your age 34 years',
        'Sex used by the formula Male',
        'Your kind of day Mixed',
        'Steps a day, on average 8,000',
        'Workouts a week 4',
        'Your goal Lose weight, 0.5% of your weight a week',
        'What your body burns at rest 1,768 kcal MifflinStJeor 1.0',
        'How active you are × 1.55 OccupationStepsPal 2.0',
        'What you burn in a day 2,740 kcal BmrTimesPal 1.0',
        'For your goal −451 kcal a day WeeklyWeightChange 1.0',
        'Your floor 1,768 kcal a day. What your body burns at rest. TB Gym never sets a target under it.',
        'Protein 1.6 g for each kg of your weight: 131 g a day',
        'Your daily target 2,300 kcal, to the nearest 50 kcal SelfServeTarget 1.0',
      ]);
      expect(words(host.querySelector('[data-how]'))).not.toMatch(/\bAI\b/);
    });

    it('shows a weight in pounds to one decimal for an account in pounds', async () => {
      const { host, fixture } = await renderNumbers({ unit: 'Pound' });
      await toggleFold(fixture, host, 'How this was worked out');
      expect(rowWords(host.querySelector('[data-how-row="weight"]')!)).toBe('Your weight 180.8 lb');
    });

    it('says “Keep your strength this month” for the goal while I’m fasting, with no pace', async () => {
      const { host, fixture } = await renderNumbers({ fasting: '2027-02-20' });
      await toggleFold(fixture, host, 'How this was worked out');
      expect(rowWords(host.querySelector('[data-how-row="goal"]')!)).toBe(
        'Your goal Keep your strength this month',
      );
    });
  });

  it('offers Change your answers outlined and Use my own number as quiet text', async () => {
    const { host } = await renderNumbers();
    const change = host.querySelector<HTMLButtonElement>('[data-change-answers]')!;
    const own = host.querySelector<HTMLButtonElement>('[data-own-number]')!;
    expect(change.className).toContain('tb-button--outlined');
    expect(own.className).toContain('tb-button--text');
  });

  it('opens the set-up from Start where no target is in force, and Progress’s Log weight from it', async () => {
    const logWeight = vi
      .spyOn(EntrySheets.prototype, 'logWeight')
      .mockImplementation(() => undefined);
    const { host, fixture, words, sheet } = await renderNumbers({
      reads: [
        () =>
          Promise.resolve(ownNumbers({ target: null, latestWeighIn: null, missing: ['WeighIn'] })),
      ],
    });

    const card = host.querySelector<HTMLElement>('[data-target-setup]')!;
    expect(words(card.querySelector('h2'))).toBe('Your daily target');
    expect(words(card.querySelector('p'))).toBe(
      'Answer a few questions, and TB Gym works out a starting target.',
    );
    expect(host.querySelector('[data-numbers]')).toBeNull();
    const start = card.querySelector<HTMLButtonElement>('[data-start-setup]')!;
    expect(start.className).toContain('tb-button--outlined');
    start.click();
    await settle(fixture);

    expect(sheet()?.querySelector('app-food-target-setup')).not.toBeNull();
    sheet()!.querySelector<HTMLButtonElement>('[data-log-weight]')!.click();
    await settle(fixture);
    expect(logWeight).toHaveBeenCalledOnce();
  });

  it('on a day a Max meal plan covers, shows that plan’s own targets, protein first, and nothing of the app’s', async () => {
    const { host, api, words } = await renderNumbers({
      day: maxMealPlanDay({ target: { calories: 1800, proteinGrams: 120, fromMealPlan: true } }),
    });

    const section = host.querySelector<HTMLElement>('[data-meal-plan-targets]')!;
    expect(words(section.querySelector('h2'))).toBe('Your meal plan’s targets');
    expect([...section.querySelectorAll('.figure')].map((each) => words(each))).toEqual([
      'Protein · 120 g',
      'Calories · 1,800 kcal',
    ]);
    expect(words(host)).not.toMatch(/ of |How this was worked out|Use my own number|Start/);
    expect(api.target).not.toHaveBeenCalled();
  });

  it('names no coach and draws no coach’s card', async () => {
    const { host, fixture, text } = await renderNumbers();
    await toggleFold(fixture, host, 'How this was worked out');
    expect(text()).not.toMatch(/coach/i);
    expect(host.querySelector('app-house-coach-card, [data-coach-card], img')).toBeNull();
  });
});

/** The trainee fix plan's CX38b: Pro's target while “I’m fasting” is on (L140). */
describe('Your numbers while fasting', () => {
  const SPLIT = 'While you fast, split it between iftar and suhoor, with protein at both.';

  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('keeps the same target and its figures, and says under it to split it between iftar and suhoor', async () => {
    const off = await renderNumbers();
    const figuresOff = [...off.host.querySelectorAll('[data-numbers] .figure')].map((each) =>
      off.words(each),
    );
    const linesOff = lines(off.host);
    expect(off.host.querySelector('[data-fasting-split]')).toBeNull();
    TestBed.resetTestingModule();

    const { host, words } = await renderNumbers({ fasting: '2027-02-20' });
    const section = host.querySelector<HTMLElement>('[data-numbers]')!;
    expect([...section.querySelectorAll('.figure')].map((each) => words(each))).toEqual(figuresOff);
    expect(figuresOff).toEqual(['Protein · 1 g of 131 g', 'Calories · 647 kcal of 2,300 kcal']);
    expect(lines(host)).toEqual(linesOff);
    const split = section.querySelector('[data-fasting-split]')!;
    expect(words(split)).toBe(SPLIT);
    // Under the target: after the figures, before the section's own lines and the fold.
    const calories = section.querySelector('[data-calories]')!;
    expect(calories.compareDocumentPosition(split) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const fold = section.querySelector('[data-how]')!;
    expect(split.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says no “lose” or “losing” anywhere in the section, the fold open, while the numbers it explains stay', async () => {
    const off = await renderNumbers();
    await toggleFold(off.fixture, off.host, 'How this was worked out');
    const rowsOff = [...off.host.querySelectorAll('[data-how-row]')]
      .filter((row) => row.getAttribute('data-how-row') !== 'goal')
      .map((row) => rowWords(row));
    TestBed.resetTestingModule();

    const { host, fixture } = await renderNumbers({ fasting: '2027-02-20' });
    await toggleFold(fixture, host, 'How this was worked out');
    const section = host.querySelector<HTMLElement>('[data-numbers]')!;
    expect((section.textContent ?? '').replace(/\s+/g, ' ')).not.toMatch(/\blos(e|ing)\b/i);
    expect(rowWords(host.querySelector('[data-how-row="goal"]')!)).toBe(
      'Your goal Keep your strength this month',
    );
    expect(
      [...host.querySelectorAll('[data-how-row]')]
        .filter((row) => row.getAttribute('data-how-row') !== 'goal')
        .map((row) => rowWords(row)),
    ).toEqual(rowsOff);
  });

  it('keeps a bound guard’s sentence as it reads off, the split standing before it', async () => {
    const guarded = () =>
      Promise.resolve(ownNumbers({ target: workedOutTarget({ guard: 'DeficitCap' }) }));
    const off = await renderNumbers({ reads: [guarded] });
    const linesOff = lines(off.host);
    expect(linesOff).toEqual([`${PLAN_FLOOR} Get help`]);
    TestBed.resetTestingModule();

    const { host } = await renderNumbers({ fasting: '2027-02-20', reads: [guarded] });
    expect(lines(host)).toEqual(linesOff);
    const split = host.querySelector('[data-fasting-split]')!;
    const guard = host.querySelector('[data-numbers-line]')!;
    expect(split.compareDocumentPosition(guard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('splits a number of one’s own too, which keeps its number', async () => {
    const { host, words } = await renderNumbers({
      fasting: '2027-02-20',
      reads: [() => Promise.resolve(ownNumbers({ target: ownNumberTarget(2000) }))],
    });
    const section = host.querySelector<HTMLElement>('[data-numbers]')!;
    expect(section.querySelector('[data-own]')).not.toBeNull();
    expect(words(section.querySelector('[data-fasting-split]'))).toBe(SPLIT);
  });

  it('adds nothing to a Max meal plan’s own targets: the coach sets those', async () => {
    const { host, words } = await renderNumbers({
      fasting: '2027-02-20',
      day: maxMealPlanDay({ target: { calories: 1800, proteinGrams: 120, fromMealPlan: true } }),
    });
    expect(host.querySelector('[data-meal-plan-targets]')).not.toBeNull();
    expect(host.querySelector('[data-fasting-split]')).toBeNull();
    expect(words(host)).not.toMatch(/iftar|suhoor/i);
  });

  it('shows no split where no target is in force yet', async () => {
    const { host } = await renderNumbers({
      fasting: '2027-02-20',
      reads: [
        () =>
          Promise.resolve(ownNumbers({ target: null, latestWeighIn: null, missing: ['WeighIn'] })),
      ],
    });
    expect(host.querySelector('[data-target-setup]')).not.toBeNull();
    expect(host.querySelector('[data-fasting-split]')).toBeNull();
  });
});
