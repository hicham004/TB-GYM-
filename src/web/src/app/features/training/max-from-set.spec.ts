import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  MaxFromSetView,
  OneRepMaxEstimateView,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { field, fill, press, settle } from '../../../testing/dom';
import { SQUAT_ID, typedMaxView } from '../../../testing/house-program-fixtures';
import { HouseProgramsApi } from './house-programs-api';
import {
  FROM_SET_PAUSE_MS,
  fromSetSentence,
  MaxFromSet,
  wholeMax,
  workedOutLine,
  type WorkedMax,
} from './max-from-set';
import { ownTrainingClosedWords } from './own-workout.models';
import { IntentIdempotencyKey } from './training-assignment-state';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPS = 'Enter 1 to 10 reps.';
const CEILING = 'That set works out to a training max above 500 kg. Enter a lighter set.';

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The server's preview of a set: 100 kg × 5 unless told, by Epley v1 and the training max at 90%. */
function preview(
  estimate: number | string = 116.667,
  trainingMax: number | string = 105,
  unit: TrainingLoadUnit = 'Kilogram',
): OneRepMaxEstimateView {
  return {
    estimate,
    unit,
    methodKey: 'Epley',
    methodVersion: '1.0',
    qualification: 'Population-level estimate only.',
    explanation: `Epley v1: 100 kg × (1 + 5 / 30) = ${estimate} kg.`,
    trainingMax: {
      value: trainingMax,
      percent: 90,
      methodKey: 'TrainingMaxShare',
      methodVersion: '1.0',
      explanation: `TrainingMaxShare v1: 90% of ${estimate} kg = ${trainingMax} kg.`,
    },
  };
}

/** What from-set records: the estimate and the training max from it. */
function recorded(trainingMax: number | string = 105): MaxFromSetView {
  return {
    estimate: typedMaxView({ kind: 'EstimatedOneRepMax', value: 116.667, source: 'WorkoutSet' }),
    trainingMax: typedMaxView({ value: trainingMax, source: 'Calculation' }),
  };
}

const refusal = (status: number, error: unknown = null) =>
  throwError(() => new HttpErrorResponse({ status, error }));

interface Options {
  readonly unit?: TrainingLoadUnit;
  readonly preview?: (request: unknown) => Observable<OneRepMaxEstimateView>;
  readonly record?: (request: unknown) => Observable<MaxFromSetView>;
}

async function render(options: Options = {}) {
  const calls: string[] = [];
  const previewAnswer = options.preview ?? (() => of(preview()));
  const recordAnswer = options.record ?? (() => of(recorded()));
  const api = {
    previewFromSet: vi.fn((request: unknown) => {
      calls.push('preview');
      return previewAnswer(request);
    }),
    recordFromSet: vi.fn((request: unknown) => {
      calls.push('record');
      return recordAnswer(request);
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  await TestBed.configureTestingModule({
    imports: [MaxFromSet],
    providers: [
      { provide: HouseProgramsApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-house') } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(MaxFromSet);
  const key = new IntentIdempotencyKey();
  const events = {
    used: [] as WorkedMax[],
    closed: 0,
    said: [] as (string | null)[],
    stale: 0,
    busy: [] as boolean[],
  };
  const panel = fixture.componentInstance;
  panel.used.subscribe((worked) => events.used.push(worked));
  panel.closed.subscribe(() => events.closed++);
  panel.said.subscribe((words) => events.said.push(words));
  panel.stale.subscribe(() => events.stale++);
  panel.busyChange.subscribe((busy) => events.busy.push(busy));
  fixture.componentRef.setInput('lift', SQUAT_ID);
  fixture.componentRef.setInput('liftName', 'Back squat');
  fixture.componentRef.setInput('unit', options.unit ?? 'Kilogram');
  fixture.componentRef.setInput('key', key);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    api,
    csrf,
    calls,
    key,
    events,
    settle: () => settle(fixture),
    /** Waits out the pause, then lets the answer land. */
    pause: async () => {
      await new Promise((resolve) => setTimeout(resolve, FROM_SET_PAUSE_MS + 30));
      await settle(fixture);
      await settle(fixture);
    },
  };
}

/** Fills the set and waits out the pause: the answer is on screen. */
async function typeSet(view: Awaited<ReturnType<typeof render>>, load: string, reps: string) {
  fill(view.host, 'Weight', load);
  fill(view.host, 'Reps', reps);
  await view.settle();
  await view.pause();
}

const result = (host: HTMLElement) => host.querySelector('[data-from-set-result]');
const useButton = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('[data-use-max]');
const keyOf = (call: unknown[]) => (call[0] as { idempotencyKey: string }).idempotencyKey;

describe('MaxFromSet (the trainee fix plan’s CX20b2)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('names its group for the lift, gives Weight the program’s unit and Reps its help, and takes focus on Weight', async () => {
    const { host } = await render();

    expect(host.getAttribute('role')).toBe('group');
    expect(host.getAttribute('aria-label')).toBe('Work it out from a recent set, Back squat');
    const weight = field(host, 'Weight');
    expect(document.activeElement).toBe(weight);
    expect(weight.getAttribute('inputmode')).toBe('decimal');
    expect(textOf(host.querySelector('.unit'))).toBe('kg');
    expect(textOf(host)).toContain('A set of 1 to 10 reps.');
    expect(result(host)?.getAttribute('aria-live')).toBe('polite');
    expect(textOf(result(host))).toBe('');
    expect(useButton(host)).toBeNull();
  });

  it('asks nothing until both fields hold what the server takes: 0, 11 and 2.5 reps, a weight with three decimals', async () => {
    const view = await render();
    const { host, api } = view;

    fill(host, 'Weight', '100');
    await view.pause();
    expect(api.previewFromSet).not.toHaveBeenCalled();
    expect(textOf(result(host))).toBe('');

    for (const reps of ['0', '11', '2.5']) {
      fill(host, 'Reps', reps);
      await view.settle();
      await view.pause();
      expect(textOf(host)).toContain(REPS);
      expect(field(host, 'Reps').getAttribute('aria-invalid')).toBe('true');
    }
    expect(api.previewFromSet).not.toHaveBeenCalled();

    fill(host, 'Reps', '5');
    fill(host, 'Weight', '100.125');
    await view.settle();
    await view.pause();
    expect(textOf(host)).toContain(
      'Enter a weight above 0 and at most 500 kg, with two decimals at most.',
    );
    expect(textOf(host)).not.toContain(REPS);
    expect(api.previewFromSet).not.toHaveBeenCalled();
  });

  it('waits for typing to pause, then asks after a token, once, in the program’s unit', async () => {
    const view = await render();
    const { host, api, calls } = view;

    fill(host, 'Weight', '100');
    fill(host, 'Reps', '5');
    await view.settle();
    expect(api.previewFromSet).not.toHaveBeenCalled();
    expect(textOf(result(host))).toBe('Working it out…');

    await view.pause();
    expect(calls).toEqual(['csrf', 'preview']);
    expect(api.previewFromSet).toHaveBeenCalledWith({
      load: 100,
      repetitions: 5,
      unit: 'Kilogram',
    });
    expect(textOf(result(host))).toBe('Estimated max 116.67 kg. Training max at 90%: 105 kg.');
    expect(textOf(useButton(host))).toBe('Use 105 kg');
    expect(useButton(host)?.classList).toContain('tb-button--outlined');
  });

  it('says the answer’s own numbers in pounds, and a training max with three decimals whole', async () => {
    const pounds = await render({
      unit: 'Pound',
      preview: () => of(preview('256.667', '231', 'Kilogram')),
    });
    await typeSet(pounds, '220', '5');
    expect(textOf(pounds.host.querySelector('.unit'))).toBe('lb');
    expect(textOf(result(pounds.host))).toBe(
      'Estimated max 256.67 lb. Training max at 90%: 231 lb.',
    );
    expect(pounds.api.previewFromSet).toHaveBeenCalledWith({
      load: 220,
      repetitions: 5,
      unit: 'Pound',
    });

    TestBed.resetTestingModule();
    const kilos = await render({ preview: () => of(preview(119.583, 107.625)) });
    await typeSet(kilos, '102.5', '5');
    expect(textOf(result(kilos.host))).toBe(
      'Estimated max 119.58 kg. Training max at 90%: 107.625 kg.',
    );
    expect(textOf(useButton(kilos.host))).toBe('Use 107.625 kg');
  });

  it('drops a late answer for numbers since changed', async () => {
    const first = new Subject<OneRepMaxEstimateView>();
    const answers = [first.asObservable(), of(preview(140, 126))];
    const view = await render({ preview: () => answers.shift()! });
    const { host } = view;

    await typeSet(view, '100', '5');
    fill(host, 'Weight', '120');
    await view.settle();
    first.next(preview());
    first.complete();
    await view.settle();
    expect(textOf(result(host))).not.toContain('116.67');

    await view.pause();
    expect(textOf(result(host))).toBe('Estimated max 140 kg. Training max at 90%: 126 kg.');
  });

  it('records with “Use” under a key for the lift and set, gives the training max out, the same key on a second tap', async () => {
    const record = vi
      .fn()
      .mockReturnValueOnce(refusal(0))
      .mockReturnValue(of(recorded('107.625')));
    const view = await render({ preview: () => of(preview(119.583, 107.625)), record });
    const { host, api, calls, events } = view;

    await typeSet(view, '102.5', '5');
    calls.splice(0);
    press(host, 'Use 107.625 kg');
    await view.settle();

    // A lost connection: said in the sheet's summary, the panel and its numbers kept.
    expect(events.said.at(-1)).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
    expect(events.used).toEqual([]);
    expect(field(host, 'Weight').value).toBe('102.5');
    expect(useButton(host)).not.toBeNull();

    press(host, 'Use 107.625 kg');
    await view.settle();
    expect(calls).toEqual(['csrf', 'record', 'csrf', 'record']);
    expect(api.recordFromSet.mock.calls.map((call) => call[0])).toEqual([
      {
        exerciseId: SQUAT_ID,
        load: 102.5,
        repetitions: 5,
        unit: 'Kilogram',
        idempotencyKey: expect.stringMatching(UUID),
      },
      expect.objectContaining({ load: 102.5, repetitions: 5 }),
    ]);
    const [first, retry] = api.recordFromSet.mock.calls.map(keyOf);
    expect(retry).toBe(first);
    expect(events.said[0]).toBeNull();
    expect(events.used).toEqual([{ value: 107.625, load: 102.5, repetitions: 5 }]);
  });

  it('puts a refused field under it in the server’s words, with no Use', async () => {
    const view = await render({
      record: () =>
        refusal(400, {
          errors: { repetitions: ['A max from a set takes 1 to 10 reps: past 10, …'] },
        }),
    });
    const { host, events } = view;

    await typeSet(view, '100', '5');
    press(host, 'Use 105 kg');
    await view.settle();

    expect(textOf(host)).toContain('A max from a set takes 1 to 10 reps: past 10, …');
    expect(field(host, 'Reps').getAttribute('aria-invalid')).toBe('true');
    expect(useButton(host)).toBeNull();
    expect(events.used).toEqual([]);
    expect(events.said.filter((words) => words !== null)).toEqual([]);
  });

  it('says a set above what a trainee may hold under Weight, in the server’s sentence, and offers no Use', async () => {
    const view = await render({
      preview: () => refusal(400, { errors: { load: [CEILING] } }),
    });
    const { host, api } = view;

    await typeSet(view, '480', '6');

    expect(api.previewFromSet).toHaveBeenCalledTimes(1);
    expect(textOf(host.querySelector('app-field'))).toContain(CEILING);
    expect(field(host, 'Weight').getAttribute('aria-invalid')).toBe('true');
    expect(textOf(result(host))).toBe('');
    expect(useButton(host)).toBeNull();
  });

  it('says a lost plan, a closed Training and a lift gone in the summary, as typing a max does, and the read is stale', async () => {
    const cases: [HttpErrorResponse, string][] = [
      [
        new HttpErrorResponse({
          status: 409,
          error: { code: 'house_program_needs_pass', message: 'Words.' },
        }),
        'Typing your max is for a program, which needs Pro.',
      ],
      [
        new HttpErrorResponse({ status: 404 }),
        'TB Gym’s programs changed since you opened this. Close it to read them again.',
      ],
      [new HttpErrorResponse({ status: 403 }), ownTrainingClosedWords('')],
    ];
    for (const [error, words] of cases) {
      TestBed.resetTestingModule();
      const view = await render({ record: () => throwError(() => error) });
      await typeSet(view, '100', '5');
      press(view.host, 'Use 105 kg');
      await view.settle();

      expect(view.events.said.at(-1)).toBe(words);
      expect(view.events.stale).toBe(1);
      expect(view.events.used).toEqual([]);
      expect(useButton(view.host)).toBeNull();
    }

    TestBed.resetTestingModule();
    const early = await render({
      preview: () => refusal(409, { code: 'house_program_needs_pass', message: 'Words.' }),
    });
    await typeSet(early, '100', '5');
    expect(early.events.said.at(-1)).toBe('Typing your max is for a program, which needs Pro.');
    expect(early.events.stale).toBe(1);
    expect(textOf(result(early.host))).toBe('');
  });

  it('reads a key spent on another set as a lost connection, and the next tap goes under a new key', async () => {
    const record = vi
      .fn()
      .mockReturnValueOnce(refusal(409, { code: 'idempotency_conflict', message: 'Words.' }))
      .mockReturnValue(of(recorded()));
    const view = await render({ record });
    const { host, api, events } = view;

    await typeSet(view, '100', '5');
    press(host, 'Use 105 kg');
    await view.settle();
    expect(events.said.at(-1)).toBe('Your max couldn’t be saved. Try again.');
    expect(events.stale).toBe(0);

    press(host, 'Use 105 kg');
    await view.settle();
    const [spent, fresh] = api.recordFromSet.mock.calls.map(keyOf);
    expect(fresh).not.toBe(spent);
    expect(events.used).toHaveLength(1);
  });

  it('says a preview that could not be worked out in the panel, and asks again once a number is typed', async () => {
    const answers = [refusal(0), refusal(500), of(preview())];
    const view = await render({ preview: () => answers.shift()! });
    const { host } = view;

    await typeSet(view, '100', '5');
    expect(textOf(result(host))).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
    fill(host, 'Reps', '');
    fill(host, 'Reps', '5');
    await view.settle();
    await view.pause();
    expect(textOf(result(host))).toBe('The estimate could not be worked out. Try again.');
    fill(host, 'Reps', '');
    fill(host, 'Reps', '5');
    await view.settle();
    await view.pause();
    expect(textOf(result(host))).toBe('Estimated max 116.67 kg. Training max at 90%: 105 kg.');
  });

  it('closes with Close and with Escape, which goes no further; neither while Use is on its way', async () => {
    const pending = new Subject<MaxFromSetView>();
    const view = await render({ record: () => pending.asObservable() });
    const { host, events } = view;

    press(host, 'Close');
    expect(events.closed).toBe(1);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const beyond = vi.fn();
    document.body.addEventListener('keydown', beyond);
    field(host, 'Weight').dispatchEvent(escape);
    expect(events.closed).toBe(2);
    expect(escape.defaultPrevented).toBe(true);
    expect(beyond).not.toHaveBeenCalled();

    await typeSet(view, '100', '5');
    press(host, 'Use 105 kg');
    await view.settle();
    expect(events.busy.at(-1)).toBe(true);
    field(host, 'Weight').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    press(host, 'Close');
    expect(events.closed).toBe(2);
    document.body.removeEventListener('keydown', beyond);
  });

  it('keeps Enter in its fields from sending the start sheet around it', async () => {
    const { host } = await render();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    field(host, 'Reps').dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });

  it('writes its lines from the server’s numbers alone', () => {
    expect(wholeMax(107.625, 'Kilogram', 'en-GB')).toBe('107.625 kg');
    expect(wholeMax(1100, 'Pound', 'en-GB')).toBe('1,100 lb');
    expect(fromSetSentence({ ...preview(), trainingMax: null }, 'Kilogram', 'en-GB')).toBeNull();
    expect(
      fromSetSentence(
        { ...preview(116.667, 105), trainingMax: { ...preview().trainingMax!, percent: 87.5 } },
        'Kilogram',
        'en-GB',
      ),
    ).toBe('Estimated max 116.67 kg. Training max at 87.5%: 105 kg.');
    expect(workedOutLine({ value: 105, load: 100, repetitions: 5 }, 'Kilogram', 'en-GB')).toBe(
      'Worked out today from 100 kg × 5.',
    );
    expect(workedOutLine({ value: 231, load: 220.5, repetitions: 3 }, 'Pound', 'en-GB')).toBe(
      'Worked out today from 220.5 lb × 3.',
    );
  });
});
