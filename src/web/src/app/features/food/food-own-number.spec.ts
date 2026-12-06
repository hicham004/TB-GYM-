import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChooseOwnTargetRequest, OwnNumbersView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  BODY_DATA_NOT_DUE,
  bodyDataDialog,
  bodyDataDue,
  removeOverlays,
} from '../../../testing/body-data-fixtures';
import { field, fill, formSummary, press, settle, toggleFold } from '../../../testing/dom';
import { refusedWith, renderNumbers } from '../../../testing/food-numbers';
import {
  maxMealPlanDay,
  ownNumbers,
  ownNumberTarget,
  proTargetDay,
  weeklyCheck,
  workedOutTarget,
} from '../../../testing/trainee-food-fixtures';
import { BodyDataConsentApi, type BodyDataConsent } from '../progress/body-data-consent-api';
import { FoodApi } from './food-api';
import { FoodOwnNumber } from './food-own-number';

const PLAN_FLOOR = 'This is as low as TB Gym goes. A dietitian can set a plan for you.';
const CALORIES = 'Calories a day (kcal)';

interface Answers {
  readonly start?: number | null;
  readonly chooseOwn?: (request: ChooseOwnTargetRequest) => Promise<OwnNumbersView>;
  readonly consent?: () => Promise<BodyDataConsent>;
}

async function render(answers: Answers = {}) {
  const calls: string[] = [];
  const sent: ChooseOwnTargetRequest[] = [];
  const api = {
    chooseOwn: vi.fn((request: ChooseOwnTargetRequest) => {
      calls.push('chooseOwn');
      sent.push(request);
      return (answers.chooseOwn ?? (() => Promise.resolve(ownNumbers())))(request);
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const consent = {
    read: vi.fn(answers.consent ?? (() => Promise.resolve(BODY_DATA_NOT_DUE))),
    accept: vi.fn(() => {
      calls.push('yes');
      return Promise.resolve();
    }),
  };
  await TestBed.configureTestingModule({
    imports: [FoodOwnNumber],
    providers: [
      provideRouter([]),
      { provide: FoodApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: BodyDataConsentApi, useValue: consent },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FoodOwnNumber);
  fixture.componentRef.setInput('start', answers.start ?? null);
  const chosen = vi.fn();
  const stale = vi.fn();
  fixture.componentInstance.chosen.subscribe(chosen);
  fixture.componentInstance.stale.subscribe(stale);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const save = async () => {
    press(host, 'Use this number');
    await settle(fixture);
  };
  return { fixture, host, api, csrf, consent, calls, sent, chosen, stale, words, save };
}

/** The trainee fix plan's CX17b2, item 9: a number of one's own (CX39a's PersonChosenTarget 1.0). */
describe('Your own number', () => {
  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  describe('its sheet', () => {
    it('sends the number with a key after a fresh antiforgery token, and hands back the numbers', async () => {
      const { host, calls, sent, chosen, save } = await render();
      fill(host, CALORIES, '2000');
      await save();

      expect(calls).toEqual(['csrf', 'chooseOwn']);
      expect(sent[0].calories).toBe(2000);
      expect(sent[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      expect(chosen).toHaveBeenCalledWith(ownNumbers());
    });

    it('starts from the own number in force', async () => {
      const { host } = await render({ start: 1900 });
      expect(field(host, CALORIES).value).toBe('1900');
    });

    it('reads digits in any script', async () => {
      const { host, sent, save } = await render();
      fill(host, CALORIES, '٢٠٠٠');
      await save();
      expect(sent[0].calories).toBe(2000);
    });

    it('checks only the box’s bounds before sending, never a floor', async () => {
      const { host, fixture, api, save, words } = await render();
      fill(host, CALORIES, '0');
      await save();
      expect(api.chooseOwn).not.toHaveBeenCalled();
      expect(words(field(host, CALORIES).closest('app-field'))).toContain(
        'Give a whole number of calories, from 1 to 20,000.',
      );

      fill(host, CALORIES, '800');
      await settle(fixture);
      await save();
      expect(api.chooseOwn).toHaveBeenCalledOnce();
    });

    it('keeps one number on a double tap', async () => {
      let answer: (view: OwnNumbersView) => void = () => undefined;
      const { host, fixture, api } = await render({
        chooseOwn: () => new Promise<OwnNumbersView>((resolve) => (answer = resolve)),
      });
      fill(host, CALORIES, '2000');
      const button = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.click();
      button.click();
      await settle(fixture);
      expect(api.chooseOwn).toHaveBeenCalledOnce();
      answer(ownNumbers());
      await settle(fixture);
    });

    it('says the plan’s floor sentence with Get help under the floor, not as a warning, and keeps the number', async () => {
      const { host, fixture, stale, chosen, save, words } = await render({
        chooseOwn: () => refusedWith(409, { code: 'own_target_under_floor', message: PLAN_FLOOR }),
      });
      fill(host, CALORIES, '1000');
      await save();

      const floor = host.querySelector<HTMLElement>('[data-own-floor]')!;
      expect(words(floor)).toBe(`${PLAN_FLOOR} Get help`);
      expect(floor.querySelector('a[data-get-help]')?.getAttribute('href')).toBe('/get-help');
      expect(floor.closest('app-form-summary')).toBeNull();
      expect(floor.className).not.toMatch(/danger|warning|error/);
      expect(words(formSummary(host))).toBe('');
      expect(field(host, CALORIES).value).toBe('1000');
      expect(stale).not.toHaveBeenCalled();
      expect(chosen).not.toHaveBeenCalled();

      // A new number takes the sentence away until the server speaks again.
      fill(host, CALORIES, '1900');
      await settle(fixture);
      expect(host.querySelector('[data-own-floor]')).toBeNull();
    });

    it('shows a 400 beside the box', async () => {
      const { host, save, words } = await render({
        chooseOwn: () =>
          refusedWith(400, {
            errors: { calories: ['Give a whole number of calories, from 1 to 20,000.'] },
          }),
      });
      fill(host, CALORIES, '2000');
      await save();
      const box = field(host, CALORIES);
      expect(box.getAttribute('aria-invalid')).toBe('true');
      expect(words(box.closest('app-field'))).toContain(
        'Give a whole number of calories, from 1 to 20,000.',
      );
    });

    it('on the server’s 409 for want of the yes, asks it and sends the same number with the same key after a yes', async () => {
      let tries = 0;
      const { host, fixture, calls, sent, chosen, save } = await render({
        consent: () => Promise.resolve(bodyDataDue()),
        chooseOwn: () =>
          tries++ === 0
            ? refusedWith(409, { code: 'body_data_consent_required', message: 'Say yes first.' })
            : Promise.resolve(ownNumbers()),
      });
      fill(host, CALORIES, '2000');
      await save();
      press(bodyDataDialog()!, 'Yes, keep them');
      await settle(fixture);
      await settle(fixture);

      expect(calls).toEqual(['csrf', 'chooseOwn', 'yes', 'csrf', 'chooseOwn']);
      expect(sent[1]).toEqual(sent[0]);
      expect(chosen).toHaveBeenCalledOnce();
    });

    it('sends nothing after Not now', async () => {
      const { host, fixture, api, save, words } = await render({
        consent: () => Promise.resolve(bodyDataDue()),
        chooseOwn: () =>
          refusedWith(409, { code: 'body_data_consent_required', message: 'Say yes first.' }),
      });
      fill(host, CALORIES, '2000');
      await save();
      press(bodyDataDialog()!, 'Not now');
      await settle(fixture);
      expect(api.chooseOwn).toHaveBeenCalledOnce();
      expect(words(formSummary(host))).toBe('Nothing is kept until you say yes.');
    });

    it('says the server’s words for a target needed or numbers off, and has the page read again', async () => {
      for (const [code, message] of [
        ['target_needed', 'Work out a target first.'],
        ['numbers_off', 'Your numbers are off. Turn them on first.'],
      ]) {
        const { host, stale, save, words } = await render({
          chooseOwn: () => refusedWith(409, { code, message }),
        });
        fill(host, CALORIES, '2000');
        await save();
        expect(words(formSummary(host))).toBe(message);
        expect(stale).toHaveBeenCalledOnce();
        removeOverlays();
        TestBed.resetTestingModule();
      }
    });
  });

  describe('on Food', () => {
    const ownDay = () =>
      proTargetDay({ target: { calories: 2000, proteinGrams: 131.2, fromMealPlan: false } });

    it('is offered beside a target in force, and not on a day a Max meal plan covers', async () => {
      const shown = await renderNumbers();
      expect(shown.host.querySelector('[data-own-number]')?.textContent?.trim()).toBe(
        'Use my own number',
      );
      removeOverlays();
      TestBed.resetTestingModule();

      const none = await renderNumbers({
        reads: [() => Promise.resolve(ownNumbers({ target: null }))],
      });
      expect(none.host.querySelector('[data-own-number]')).toBeNull();
      removeOverlays();
      TestBed.resetTestingModule();

      const plan = await renderNumbers({
        day: maxMealPlanDay({ target: { calories: 1800, proteinGrams: 120, fromMealPlan: true } }),
      });
      expect(plan.host.querySelector('[data-own-number]')).toBeNull();
    });

    it('opens its sheet from the section and draws the number kept', async () => {
      const kept = ownNumbers({ target: ownNumberTarget(2000) });
      const { host, fixture, sheet, api, changed, toast } = await renderNumbers({
        chooseOwn: () => Promise.resolve(kept),
      });
      press(host, 'Use my own number');
      await settle(fixture);
      const open = sheet()!;
      expect(open.querySelector('app-food-own-number')).not.toBeNull();
      fill(open, CALORIES, '2000');
      press(open, 'Use this number');
      await settle(fixture);

      expect(api.chooseOwn).toHaveBeenCalledOnce();
      expect(toast.show).toHaveBeenCalledWith('Your own number is in use.', { tone: 'success' });
      expect(changed).toHaveBeenCalled();
    });

    it('reads as the person’s own, with what TB Gym worked out, and does not move each week', async () => {
      const { host, words } = await renderNumbers({
        day: ownDay(),
        reads: [
          () =>
            Promise.resolve(
              ownNumbers({
                target: ownNumberTarget(2000, workedOutTarget({ guard: 'DeficitCap' })),
                latestWeeklyCheck: weeklyCheck('Moved'),
              }),
            ),
        ],
      });
      const section = host.querySelector<HTMLElement>('[data-numbers]')!;
      expect([...section.querySelectorAll('.figure')].map((each) => words(each))).toEqual([
        'Protein · 1 g of 131 g',
        'Calories · 647 kcal of 2,000 kcal',
      ]);
      expect(words(section.querySelector('[data-own]'))).toBe(
        'Your own number. TB Gym worked out 2,300 kcal.',
      );
      expect(
        [...section.querySelectorAll('[data-numbers-line]')].map((line) => words(line)),
      ).toEqual(['Your own number doesn’t move each week.']);
    });

    it('starts its sheet from the number in force', async () => {
      const { host, fixture, sheet } = await renderNumbers({
        day: ownDay(),
        reads: [() => Promise.resolve(ownNumbers({ target: ownNumberTarget(1900) }))],
      });
      press(host, 'Use my own number');
      await settle(fixture);
      expect(field(sheet()!, CALORIES).value).toBe('1900');
    });

    it('explains the target TB Gym worked out under it', async () => {
      const { host, fixture } = await renderNumbers({
        day: ownDay(),
        reads: [() => Promise.resolve(ownNumbers({ target: ownNumberTarget(2000) }))],
      });
      await toggleFold(fixture, host, 'How this was worked out');
      const target = host.querySelector('[data-how-row="target"]');
      expect((target?.textContent ?? '').replace(/\s+/g, ' ')).toContain('2,300 kcal');
      expect(host.querySelector('[data-how-row="weight"]')).not.toBeNull();
    });

    it('goes back to TB Gym’s target through Change your answers', async () => {
      const own = ownNumbers({ target: ownNumberTarget(2000) });
      const { host, fixture, sheet, api, words } = await renderNumbers({
        day: ownDay(),
        reads: [() => Promise.resolve(own), () => Promise.resolve(ownNumbers())],
        workOut: () => Promise.resolve(ownNumbers()),
      });
      press(host, 'Change your answers');
      await settle(fixture);
      const open = sheet()!;
      expect(words(open.querySelector('[data-replaces-own]'))).toBe(
        'Working out your target replaces your own number.',
      );
      press(open, 'Work out my target');
      await settle(fixture);

      expect(api.workOut).toHaveBeenCalledOnce();
      expect(host.querySelector('[data-own]')).toBeNull();
      expect(words(host.querySelector('[data-calories]'))).toBe(
        'Calories · 647 kcal of 2,300 kcal',
      );
    });
  });
});
