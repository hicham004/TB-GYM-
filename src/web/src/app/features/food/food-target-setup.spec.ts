import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnNumbersView, WorkOutOwnTargetRequest } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { MassUnit } from '../../core/units/body-units';
import {
  BODY_DATA_NOT_DUE,
  bodyDataDialog,
  bodyDataDue,
  removeOverlays,
} from '../../../testing/body-data-fixtures';
import { field, fill, formSummary, press, segment, settle } from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { refusedWith } from '../../../testing/food-numbers';
import {
  FOOD_TODAY,
  noTargetNumbers,
  ownNumbers,
  ownNumberTarget,
  workedOutTarget,
} from '../../../testing/trainee-food-fixtures';
import { BodyDataConsentApi, type BodyDataConsent } from '../progress/body-data-consent-api';
import { FoodApi } from './food-api';
import { FoodTargetSetup } from './food-target-setup';

interface Answers {
  readonly numbers?: OwnNumbersView;
  readonly workOut?: (request: WorkOutOwnTargetRequest) => Promise<OwnNumbersView>;
  readonly consentDue?: boolean;
  readonly consent?: () => Promise<BodyDataConsent>;
  readonly unit?: MassUnit;
  readonly fasting?: string | null;
}

async function render(answers: Answers = {}) {
  const calls: string[] = [];
  const sent: WorkOutOwnTargetRequest[] = [];
  const api = {
    workOut: vi.fn((request: WorkOutOwnTargetRequest) => {
      calls.push('workOut');
      sent.push(request);
      return (answers.workOut ?? (() => Promise.resolve(ownNumbers())))(request);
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
    imports: [FoodTargetSetup],
    providers: [
      { provide: FoodApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: BodyDataConsentApi, useValue: consent },
      fakeFasting(answers.fasting ?? null).provider,
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FoodTargetSetup);
  fixture.componentRef.setInput('numbers', answers.numbers ?? noTargetNumbers());
  fixture.componentRef.setInput('today', FOOD_TODAY);
  fixture.componentRef.setInput('weightUnit', answers.unit ?? 'Kilogram');
  fixture.componentRef.setInput('consentDue', answers.consentDue ?? false);
  const worked = vi.fn();
  const logWeight = vi.fn();
  const stale = vi.fn();
  const dirty = vi.fn();
  fixture.componentInstance.worked.subscribe(worked);
  fixture.componentInstance.logWeight.subscribe(logWeight);
  fixture.componentInstance.stale.subscribe(stale);
  fixture.componentInstance.dirtyChange.subscribe(dirty);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const kind = (label: string) => {
    const found = [...host.querySelectorAll('[data-kind] label')].find(
      (each) => words(each.querySelector('strong')) === label,
    );
    if (!found) throw new Error(`No kind of day "${label}".`);
    return found.querySelector<HTMLInputElement>('input[type="radio"]')!;
  };
  const submit = async () => {
    press(host, 'Work out my target');
    await settle(fixture);
  };
  return {
    fixture,
    host,
    api,
    csrf,
    consent,
    calls,
    sent,
    worked,
    logWeight,
    stale,
    dirty,
    words,
    kind,
    submit,
  };
}

/** The trainee fix plan's CX17b2, item 3: the set-up of a daily target. */
describe('Your daily target’s set-up', () => {
  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('starts each answer from a target in force: its sex, kind of day, steps, workouts, goal and pace', async () => {
    const { host, kind } = await render({ numbers: ownNumbers() });

    expect(segment(host, 'Sex used by the formula', 'Male').checked).toBe(true);
    expect(kind('Mixed').checked).toBe(true);
    expect(field(host, 'Steps a day, on average').value).toBe('8000');
    expect(field(host, 'Workouts a week').value).toBe('4');
    expect(segment(host, 'Your goal', 'Lose weight').checked).toBe(true);
    expect(segment(host, 'Your pace', '0.5%').checked).toBe(true);
  });

  it('with no target, starts from the profile and the first run, and asks sex fresh', async () => {
    const { host, kind } = await render();

    for (const choice of ['Female', 'Male', 'Prefer not to say']) {
      expect(segment(host, 'Sex used by the formula', choice).checked).toBe(false);
    }
    for (const each of ['Seated', 'Mixed', 'On your feet', 'Heavy manual']) {
      expect(kind(each).checked).toBe(false);
    }
    expect(field(host, 'Steps a day, on average').value).toBe('8000');
    expect(field(host, 'Workouts a week').value).toBe('3');
    expect(segment(host, 'Your goal', 'Lose weight').checked).toBe(true);
    expect(segment(host, 'Your pace', '0.5%').checked).toBe(true);
  });

  it('reads a target worked out with no sex as Prefer not to say', async () => {
    const numbers = ownNumbers({ start: { ...ownNumbers().start, sex: null } });
    const { host } = await render({ numbers });
    expect(segment(host, 'Sex used by the formula', 'Prefer not to say').checked).toBe(true);
  });

  it('offers version 2’s four kinds of day in the second person', async () => {
    const { host, words } = await render();
    expect(
      [...host.querySelectorAll('[data-kind] .choice-text')].map((each) =>
        [...each.children].map((part) => words(part)).join(' | '),
      ),
    ).toEqual([
      'Seated | Mostly sitting: a desk, driving.',
      'Mixed | Up and about for part of the day.',
      'On your feet | Teaching, retail, nursing, serving.',
      'Heavy manual | Building, farm, moving loads.',
    ]);
    expect(words(host.querySelector('[data-kind] legend'))).toBe('Your kind of day');
  });

  it('asks the height only while the read lists it missing, and sends inches as centimetres', async () => {
    const without = await render();
    expect(without.host.querySelector('[data-height]')).toBeNull();
    TestBed.resetTestingModule();

    const numbers = noTargetNumbers({
      missing: ['Height'],
      start: { ...noTargetNumbers().start, heightCentimeters: null },
    });
    const { host, fixture, kind, sent, submit } = await render({ numbers });
    fill(host, 'Your height', '170');
    // L36: a unit switch empties its box and converts nothing typed.
    segment(host, 'Height unit', 'Inches').click();
    await settle(fixture);
    expect(field(host, 'Your height').value).toBe('');
    fill(host, 'Your height', '70');
    segment(host, 'Sex used by the formula', 'Female').click();
    kind('Seated').click();
    await submit();

    expect(sent[0].heightCentimeters).toBe(177.8);
  });

  it('sends again the height given with the target in force, and none the profile gave', async () => {
    const base = workedOutTarget();
    const given = workedOutTarget({
      working: {
        ...base.working!,
        inputs: { ...base.working!.inputs, heightCentimeters: 181, heightSource: 'Sent' },
      },
    });
    for (const [numbers, height] of [
      [ownNumbers({ target: given }), 181],
      [ownNumbers({ target: ownNumberTarget(2000, given) }), 181],
      [ownNumbers(), undefined],
    ] as const) {
      const { host, sent, submit } = await render({ numbers });
      expect(host.querySelector('[data-height]')).toBeNull();
      await submit();
      expect(sent[0].heightCentimeters).toBe(height);
      removeOverlays();
      TestBed.resetTestingModule();
    }
  });

  it('refuses steps outside 0 to 100,000 and workouts outside 0 to 7 before sending', async () => {
    const { host, fixture, kind, api, submit, words } = await render({ numbers: ownNumbers() });
    fill(host, 'Steps a day, on average', '');
    fill(host, 'Workouts a week', '8');
    await submit();

    expect(api.workOut).not.toHaveBeenCalled();
    expect(words(host)).toContain('Give your steps a day, from 0 to 100,000.');
    expect(words(host)).toContain('Give your workouts a week, from 0 to 7.');

    fill(host, 'Steps a day, on average', '100001');
    await settle(fixture);
    expect(words(host)).toContain('Give your steps a day, from 0 to 100,000.');
    fill(host, 'Steps a day, on average', '0');
    fill(host, 'Workouts a week', '0');
    kind('Mixed').click();
    await submit();
    expect(api.workOut).toHaveBeenCalledOnce();
  });

  it('asks a pace for Lose and Gain only, and sends none to keep the weight', async () => {
    const { host, fixture, sent, submit } = await render({ numbers: ownNumbers() });
    segment(host, 'Your goal', 'Gain weight').click();
    await settle(fixture);
    expect(
      [...host.querySelectorAll('[data-pace] label')].map((each) => each.textContent?.trim()),
    ).toEqual(['0.25%', '0.5%']);
    expect(segment(host, 'Your pace', '0.5%').checked).toBe(true);

    segment(host, 'Your goal', 'Keep my weight').click();
    await settle(fixture);
    expect(host.querySelector('[data-pace]')).toBeNull();
    await submit();
    expect(sent[0]).toMatchObject({ goal: 'Maintain', pacePercent: null });
  });

  it('keeps the choices’ own words while I’m fasting', async () => {
    const { host } = await render({ fasting: '2027-02-20' });
    expect(
      [...host.querySelectorAll('[data-goal] label')].map((each) => each.textContent?.trim()),
    ).toEqual(['Lose weight', 'Keep my weight', 'Gain weight']);
  });

  it('sends no sex for Prefer not to say, with the answers as given', async () => {
    const { host, kind, sent, submit, calls } = await render();
    segment(host, 'Sex used by the formula', 'Prefer not to say').click();
    kind('On your feet').click();
    await submit();

    expect(calls).toEqual(['csrf', 'workOut']);
    expect(sent[0]).toMatchObject({
      sex: null,
      kindOfWork: 'OnTheirFeet',
      averageDailySteps: 8000,
      workoutsPerWeek: 3,
      goal: 'Lose',
      pacePercent: 0.5,
    });
    expect(sent[0]).not.toHaveProperty('heightCentimeters');
    expect(sent[0]).not.toHaveProperty('proteinGramsPerKilogram');
    expect(sent[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows the latest weigh-in to one decimal with its day, in the person’s unit', async () => {
    const kilograms = await render();
    expect(kilograms.words(kilograms.host.querySelector('[data-weigh-in]'))).toBe(
      '81.4 kg · Mon 30 Nov',
    );
    TestBed.resetTestingModule();
    const pounds = await render({ unit: 'Pound' });
    expect(pounds.words(pounds.host.querySelector('[data-weigh-in]'))).toBe(
      '179.5 lb · Mon 30 Nov',
    );
  });

  it('with no weigh-in, offers Log your weight and sends nothing until one is kept', async () => {
    const numbers = noTargetNumbers({ latestWeighIn: null, missing: ['WeighIn'] });
    const { host, fixture, kind, api, logWeight, submit, words } = await render({ numbers });
    expect(host.querySelector('[data-yes-line]')).toBeNull();

    press(host, 'Log your weight');
    expect(logWeight).toHaveBeenCalledOnce();

    segment(host, 'Sex used by the formula', 'Male').click();
    kind('Mixed').click();
    await submit();
    expect(api.workOut).not.toHaveBeenCalled();
    expect(words(host)).toContain('Log your weight first.');

    // The weigh-in arrives on the next read: the sheet keeps the answers and sends.
    fixture.componentRef.setInput('numbers', {
      ...numbers,
      latestWeighIn: { date: FOOD_TODAY, kilograms: 80 },
      missing: [],
    });
    await settle(fixture);
    expect(words(host.querySelector('[data-weigh-in]'))).toBe('80.0 kg · Thu 3 Dec');
    expect(segment(host, 'Sex used by the formula', 'Male').checked).toBe(true);
    await submit();
    expect(api.workOut).toHaveBeenCalledOnce();
  });

  it('says the yes’s line only while the body-data yes is due', async () => {
    const numbers = noTargetNumbers({ latestWeighIn: null, missing: ['WeighIn'] });
    const { host, words } = await render({ numbers, consentDue: true });
    expect(words(host.querySelector('[data-yes-line]'))).toBe(
      'Your target needs your weight, and TB Gym keeps it only after your yes.',
    );
  });

  it('on the server’s 409 for want of the yes, asks it over the sheet and sends the same answers again after a yes', async () => {
    let tries = 0;
    const { host, kind, calls, sent, worked, submit, fixture } = await render({
      consent: () => Promise.resolve(bodyDataDue()),
      workOut: () =>
        tries++ === 0
          ? refusedWith(409, { code: 'body_data_consent_required', message: 'Say yes first.' })
          : Promise.resolve(ownNumbers()),
    });
    segment(host, 'Sex used by the formula', 'Female').click();
    kind('Seated').click();
    await submit();

    expect(bodyDataDialog()).not.toBeNull();
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await settle(fixture);

    expect(calls).toEqual(['csrf', 'workOut', 'yes', 'csrf', 'workOut']);
    expect(sent[1]).toEqual(sent[0]);
    expect(worked).toHaveBeenCalledWith(ownNumbers());
  });

  it('sends nothing after Not now and keeps the answers', async () => {
    const { host, kind, api, submit, fixture, words } = await render({
      consent: () => Promise.resolve(bodyDataDue()),
      workOut: () =>
        refusedWith(409, { code: 'body_data_consent_required', message: 'Say yes first.' }),
    });
    segment(host, 'Sex used by the formula', 'Female').click();
    kind('Seated').click();
    await submit();
    press(bodyDataDialog()!, 'Not now');
    await settle(fixture);

    expect(api.workOut).toHaveBeenCalledOnce();
    expect(words(formSummary(host))).toBe('Nothing is kept until you say yes.');
    expect(kind('Seated').checked).toBe(true);
  });

  it('saves once on a double tap, and a retry after a failure sends the same key', async () => {
    let answer: (view: OwnNumbersView) => void = () => undefined;
    let tries = 0;
    const { host, fixture, kind, api, sent, submit, words } = await render({
      workOut: () =>
        tries++ === 0
          ? refusedWith(0, null)
          : new Promise<OwnNumbersView>((resolve) => (answer = resolve)),
    });
    segment(host, 'Sex used by the formula', 'Male').click();
    kind('Mixed').click();
    await submit();
    expect(api.workOut).toHaveBeenCalledOnce();
    expect(words(formSummary(host))).not.toBe('');

    const save = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    save.click();
    save.click();
    await settle(fixture);
    expect(api.workOut).toHaveBeenCalledTimes(2);
    expect(sent[1].idempotencyKey).toBe(sent[0].idempotencyKey);
    answer(ownNumbers());
    await settle(fixture);
  });

  it('shows a field the server refused beside its box, and any other refusal in the summary with the page read again', async () => {
    const refusals = [
      () =>
        refusedWith(400, {
          errors: { averageDailySteps: ['Give your steps a day, from 0 to 100,000.'] },
        }),
      () =>
        refusedWith(409, {
          code: 'numbers_off',
          message: 'Your numbers are off. Turn them on first.',
        }),
    ];
    const { host, kind, stale, submit, words } = await render({
      workOut: () => refusals.shift()!(),
    });
    segment(host, 'Sex used by the formula', 'Male').click();
    kind('Mixed').click();
    await submit();

    const steps = field(host, 'Steps a day, on average');
    expect(steps.getAttribute('aria-invalid')).toBe('true');
    expect(words(steps.closest('app-field'))).toContain(
      'Give your steps a day, from 0 to 100,000.',
    );
    expect(stale).not.toHaveBeenCalled();

    await submit();
    expect(words(formSummary(host))).toBe('Your numbers are off. Turn them on first.');
    expect(stale).toHaveBeenCalledOnce();
  });

  it('with a number of one’s own in force, says that working out replaces it', async () => {
    const { host, words } = await render({
      numbers: ownNumbers({ target: ownNumberTarget(2000, workedOutTarget()) }),
    });
    expect(words(host.querySelector('[data-replaces-own]'))).toBe(
      'Working out your target replaces your own number.',
    );
  });

  it('asks before closing only once an answer changed, and names no coach', async () => {
    const { host, fixture, dirty, words } = await render({ numbers: ownNumbers() });
    expect(dirty).not.toHaveBeenLastCalledWith(true);
    fill(host, 'Workouts a week', '5');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(true);
    expect(words(host)).not.toMatch(/coach/i);
  });
});
