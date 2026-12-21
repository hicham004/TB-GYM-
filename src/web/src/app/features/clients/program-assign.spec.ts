import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ClientEnrollment } from '../../core/api/api.models';
import type { TrainingMesocycleView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  chooseDay,
  chooseOption,
  field,
  fill,
  fold,
  formSummary,
  press,
  query,
  selectField,
  selectOptionsOf,
  selectShows,
  settle,
  tick,
  toggleFold,
} from '../../../testing/dom';
import { ClientProgramApi } from './client-program-api';
import { ProgramAssign } from './program-assign';

function plan(overrides: Partial<ClientEnrollment> = {}): ClientEnrollment {
  return {
    id: 'enrollment-1',
    productName: 'Online Coaching',
    offerLabel: '12 weeks',
    startDate: '2026-09-01',
    endDateExclusive: '2026-11-24',
    lastActiveDate: '2026-11-23',
    storedStatus: 'Active',
    effectiveStatus: 'Active',
    balanceAmount: 0,
    features: ['Training'],
    ...overrides,
  } as ClientEnrollment;
}

const templates = {
  total: 3,
  items: [
    {
      id: 'template-1',
      name: 'Full Body Reset',
      isArchived: false,
      versions: [
        { id: 'fbr-1', versionNumber: 1, isPublished: true, weekCount: 4 },
        { id: 'fbr-2', versionNumber: 2, isPublished: true, weekCount: 6 },
      ],
    },
    {
      id: 'template-2',
      name: 'Hypertrophy',
      isArchived: false,
      versions: [{ id: 'hyp-1', versionNumber: 1, isPublished: true, weekCount: 8 }],
    },
    {
      id: 'template-3',
      name: 'Old plan',
      isArchived: true,
      versions: [{ id: 'old-1', versionNumber: 1, isPublished: true, weekCount: 4 }],
    },
  ],
};

/** Back squat is worked out from a training max; the leg curl has its own weight. */
const version = {
  id: 'fbr-2',
  weeks: [
    {
      sessions: [
        {
          exercises: [
            {
              exerciseId: 'squat',
              exerciseName: 'Back squat',
              sets: [{ loadStrategy: 'PercentageWorkingMax' }],
            },
            { exerciseId: 'curl', exerciseName: 'Leg curl', sets: [{ loadStrategy: 'Direct' }] },
          ],
        },
      ],
    },
  ],
};

/** The same program with the squat on the RTS chart: week 1's first working set is 5 reps at RPE 7. */
const chartVersion = {
  id: 'fbr-2',
  weeks: [
    {
      weekNumber: 1,
      sessions: [
        {
          dayOffset: 0,
          exercises: [
            {
              exerciseId: 'squat',
              exerciseName: 'Back squat',
              position: 1,
              sets: [
                {
                  position: 1,
                  setType: 'Normal',
                  loadStrategy: 'RpeChart',
                  repetitionsMaximum: 5,
                  targetRpe: 7,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const worked = {
  value: 139.949,
  unit: 'Kilogram',
  percent: 78.6,
  methodKey: 'RpeChart',
  methodVersion: '1.0',
  explanation:
    'RTS RPE chart v1: 5 reps at RPE 7 is 78.6% of the max, so 110 kg / 78.6% = 139.949 kg.',
};

const recorded = {
  total: 1,
  items: [
    {
      id: 'max-1',
      exerciseId: 'squat',
      exerciseName: 'Back squat',
      kind: 'CoachWorkingMax',
      value: 100,
      unit: 'Kilogram',
    },
  ],
};

/** The client's latest program left the squat at 105 kg, set on 20 Sep. */
const previousMaxes = {
  mesocycleId: 'block-old',
  programName: 'Phase 1',
  lastDay: '2026-09-30',
  loadUnit: 'Kilogram',
  maxes: [
    {
      exerciseId: 'squat',
      exerciseName: 'Back squat',
      maxId: 'snap-1',
      value: 105,
      unit: 'Kilogram',
      setOn: '2026-09-20',
    },
  ],
};

/**
 * The same read from a server before N10b, which still sent what that program's logged sets suggested
 * (90 kg for 5 at RPE 8, about 110.97 kg). Removed on the owner's word: Assign program offers nothing
 * from it and carries the 105 kg as before.
 */
const previousMaxesBeforeN10b = {
  ...previousMaxes,
  maxes: [
    {
      ...previousMaxes.maxes[0],
      suggestion: {
        value: 110.974,
        unit: 'Kilogram',
        basis: {
          load: 90,
          repetitions: 5,
          rpe: 8,
          methodKey: 'BestLoggedSet',
          methodVersion: '1.0',
          loggedSet: {
            setPerformanceId: 'set-9',
            weekNumber: 4,
            performedOn: '2026-09-28',
            sessionName: 'Lower A',
          },
        },
        explanation: 'Best logged set v1.',
      },
    },
  ],
};

const noPreviousProgram = {
  mesocycleId: null,
  programName: null,
  lastDay: null,
  loadUnit: null,
  maxes: [],
};

const assigned = {
  id: 'block-new',
  name: 'Full Body Reset',
  startDate: '2026-10-01',
} as TrainingMesocycleView;

interface Options {
  enrollments?: ClientEnrollment[];
  api?: Record<string, unknown>;
  programApi?: Record<string, unknown>;
  /** The program's published version, when a test needs sets the chart covers. */
  version?: unknown;
  today?: string;
}

async function render(options: Options = {}) {
  const api = {
    listProgramTemplates: vi.fn(() => of(templates)),
    listStrengthMaxes: vi.fn(() => of(recorded)),
    getProgramTemplateVersion: vi.fn(() => of(options.version ?? version)),
    assignClientMesocycle: vi.fn(() => of(assigned)),
    ...options.api,
  };
  const programApi = {
    estimateMaxFromRpeChart: vi.fn(() => of(worked)),
    getPreviousMaxes: vi.fn(() => of(noPreviousProgram)),
    ...options.programApi,
  };
  const csrf = { refresh: vi.fn().mockResolvedValue(undefined) };
  TestBed.configureTestingModule({
    imports: [ProgramAssign],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: ClientProgramApi, useValue: programApi },
      { provide: CsrfService, useValue: csrf },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
    ],
  });
  const fixture = TestBed.createComponent(ProgramAssign);
  fixture.componentRef.setInput('clientId', 'client-1');
  fixture.componentRef.setInput('firstName', 'Maya');
  fixture.componentRef.setInput('today', options.today ?? '2026-10-01');
  fixture.componentRef.setInput('enrollments', options.enrollments ?? [plan()]);
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, api, programApi, csrf, closed };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('Assign program', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    TestBed.resetTestingModule();
  });

  it('offers each program once at its newest version, with the plan it goes under', async () => {
    const { fixture, host } = await render();

    expect(selectShows(host, 'Program')).toBe('Choose a program…');
    expect(await selectOptionsOf(fixture, host, 'Program')).toEqual([
      'Full Body Reset · 6 weeks',
      'Hypertrophy · 8 weeks',
    ]);
    // One plan needs no choosing: it is told, not asked.
    expect(textOf(host.querySelector('.plan-caption'))).toBe('Plan');
    expect(textOf(host.querySelector('.plan-line span:last-child'))).toBe(
      'Online Coaching · 12 weeks · 1 Sep – 23 Nov 2026',
    );
    expect(host.querySelectorAll('app-select')).toHaveLength(1);
  });

  it('starts today, and keeps the settings most coaches never touch on one line', async () => {
    const { host } = await render();

    expect(textOf(query(host, 'app-date-field .value'))).toBe('Thu 1 Oct');
    const loads = fold(host, 'Load settings');
    expect(textOf(loads.querySelector('.hint'))).toBe('kg · rounded to the nearest 2.5');
    expect(loads.open).toBe(false);
  });

  it('starts on the day a plan that has not begun starts', async () => {
    const { host } = await render({ enrollments: [plan({ startDate: '2026-10-12' })] });

    expect(textOf(query(host, 'app-date-field .value'))).toBe('Mon 12 Oct');
  });

  it('asks which plan when there are several that include training', async () => {
    const { fixture, host } = await render({
      enrollments: [
        plan(),
        plan({
          id: 'enrollment-2',
          startDate: '2026-11-24',
          endDateExclusive: '2027-02-16',
          lastActiveDate: '2027-02-15',
        }),
      ],
    });

    expect(host.querySelectorAll('app-select')).toHaveLength(2);
    expect(await selectOptionsOf(fixture, host, 'Plan')).toEqual([
      'Online Coaching · 12 weeks · 1 Sep – 23 Nov 2026',
      'Online Coaching · 12 weeks · 24 Nov – 15 Feb 2027',
    ]);
    // The one running today is chosen already.
    expect(selectShows(host, 'Plan')).toBe('Online Coaching · 12 weeks · 1 Sep – 23 Nov 2026');
  });

  it('puts the program under the plan chosen from the list', async () => {
    const { fixture, host, api } = await render({
      enrollments: [
        plan(),
        plan({
          id: 'enrollment-2',
          startDate: '2026-11-24',
          endDateExclusive: '2027-02-16',
          lastActiveDate: '2027-02-15',
        }),
      ],
    });

    await chooseOption(fixture, host, 'Plan', 'Online Coaching · 12 weeks · 24 Nov – 15 Feb 2027');
    await chooseOption(fixture, host, 'Program', 'Hypertrophy · 8 weeks');
    await chooseDay(fixture, host, 'Start date', '2026-11-24');
    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).toHaveBeenCalledWith(
      'client-1',
      expect.objectContaining({ enrollmentId: 'enrollment-2', startDate: '2026-11-24' }),
    );
  });

  it('asks for the training max of each exercise worked out from one, starting from the recorded max', async () => {
    const { fixture, host, api } = await render();

    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    expect(api['getProgramTemplateVersion']).toHaveBeenCalledWith('fbr-2');
    // Recorded maxes only: a program's max in the history has no id the server takes as a saved max.
    expect(api['listStrengthMaxes']).toHaveBeenCalledWith(expect.any(String));
    const fieldset = query<HTMLElement>(host, 'fieldset.maxes');
    expect(textOf(fieldset.querySelector('legend'))).toBe('Training maxes');
    expect(textOf(fieldset.querySelector('.muted'))).toBe(
      'This program works its weights out from these and keeps them as its own; you update them from its Training maxes. Each starts from the max you recorded, when there is one. Type a true 1RM or a lighter training max, often about 90% of it.',
    );
    // A filled row folds to the lift and its number, and says why it is listed (critique B7a).
    const squat = fold(host, 'Back squat · 100 kg');
    expect(squat.open).toBe(false);
    expect(textOf(squat.querySelector('summary .hint'))).toBe(
      '1 set uses % of training max in week 1',
    );
    await toggleFold(fixture, host, 'Back squat · 100 kg');
    expect(Array.from(fieldset.querySelectorAll('label')).map(textOf)).toEqual(['Back squat']);
    expect(query<HTMLInputElement>(fieldset, 'input').value).toBe('100');
    expect(textOf(fieldset)).toContain('Your recorded training max');
    // Typing a number of their own says so.
    fill(host, 'Back squat', '105');
    await settle(fixture);
    expect(textOf(fieldset)).toContain('Entered now');
    // A row with nothing yet says that, rather than "entered".
    fill(host, 'Back squat', '');
    await settle(fixture);
    expect(textOf(fieldset)).toContain('Nothing recorded yet');
    expect(textOf(fieldset)).not.toContain('Entered now');
  });

  it('starts each max where the latest program left it, unless a newer one was recorded (STR-014)', async () => {
    const { fixture, host, api, programApi } = await render({
      api: {
        listStrengthMaxes: vi.fn(() =>
          of({ ...recorded, items: [{ ...recorded.items[0], effectiveDate: '2026-09-01' }] }),
        ),
      },
      programApi: { getPreviousMaxes: vi.fn(() => of(previousMaxes)) },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    expect(programApi['getPreviousMaxes']).toHaveBeenCalledWith('client-1');
    const fieldset = query<HTMLElement>(host, 'fieldset.maxes');
    expect(textOf(fieldset.querySelector('.muted'))).toBe(
      'This program works its weights out from these and keeps them as its own; you update them from its Training maxes. Each starts where Maya’s last program left the lift, or from a max you recorded since. Type a true 1RM or a lighter training max, often about 90% of it.',
    );
    // A filled row folds to the lift and the number it carries (critique B7a); nothing suggests another (N10b).
    expect(fold(host, 'Back squat · 105 kg').open).toBe(false);
    await toggleFold(fixture, host, 'Back squat · 105 kg');
    expect(query<HTMLInputElement>(fieldset, 'input').value).toBe('105');
    expect(textOf(fieldset)).toContain('Where Phase 1 left it, set Sun 20 Sep');
    expect(Array.from(fieldset.querySelectorAll('button')).map(textOf)).toEqual([]);
    expect(textOf(fieldset)).not.toMatch(/logged sets|suggest/);

    press(host, 'Assign program');
    await settle(fixture);
    const request = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(request.workingMaxes).toEqual([
      {
        exerciseId: 'squat',
        strengthMaxRecordId: null,
        value: 105,
        unit: 'Kilogram',
        carriedFromMaxId: 'snap-1',
      },
    ]);
  });

  it('keeps a max recorded after the latest program set its own', async () => {
    const { fixture, host } = await render({
      api: {
        listStrengthMaxes: vi.fn(() =>
          of({ ...recorded, items: [{ ...recorded.items[0], effectiveDate: '2026-09-25' }] }),
        ),
      },
      programApi: { getPreviousMaxes: vi.fn(() => of(previousMaxes)) },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    const fieldset = query<HTMLElement>(host, 'fieldset.maxes');
    // The recorded max is filled in, so its row folds too.
    expect(fold(host, 'Back squat · 100 kg').open).toBe(false);
    await toggleFold(fixture, host, 'Back squat · 100 kg');
    expect(query<HTMLInputElement>(fieldset, 'input').value).toBe('100');
    expect(textOf(fieldset)).toContain('Your recorded training max');
  });

  it('carries the latest program’s max with no suggestion line and no Use, even from an old read (N10b)', async () => {
    const { fixture, host, api } = await render({
      api: {
        listStrengthMaxes: vi.fn(() =>
          of({ ...recorded, items: [{ ...recorded.items[0], effectiveDate: '2026-09-01' }] }),
        ),
      },
      programApi: { getPreviousMaxes: vi.fn(() => of(previousMaxesBeforeN10b)) },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    const fieldset = query<HTMLElement>(host, 'fieldset.maxes');
    expect(fold(host, 'Back squat · 105 kg').open).toBe(false);
    await toggleFold(fixture, host, 'Back squat · 105 kg');
    expect(query<HTMLInputElement>(fieldset, 'input').value).toBe('105');
    expect(textOf(fieldset)).toContain('Where Phase 1 left it, set Sun 20 Sep');
    expect(fieldset.querySelector('.suggested')).toBeNull();
    expect(Array.from(fieldset.querySelectorAll('button')).map(textOf)).toEqual([]);
    expect(textOf(fieldset)).not.toMatch(/logged sets|suggest|Use \d/);

    press(host, 'Assign program');
    await settle(fixture);
    const request = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(request.workingMaxes).toEqual([
      {
        exerciseId: 'squat',
        strengthMaxRecordId: null,
        value: 105,
        unit: 'Kilogram',
        carriedFromMaxId: 'snap-1',
      },
    ]);
    expect(JSON.stringify(request)).not.toContain('loggedSetId');
  });

  it('never carries the latest program’s max across kilograms and pounds', async () => {
    const { fixture, host } = await render({
      programApi: { getPreviousMaxes: vi.fn(() => of(previousMaxes)) },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    await toggleFold(fixture, host, 'Load settings');
    tick(host, 'lb');
    await settle(fixture);

    const fieldset = query<HTMLElement>(host, 'fieldset.maxes');
    // In pounds the row is empty, so it is open and says there is nothing to start from.
    expect(query<HTMLInputElement>(fieldset, 'input').value).toBe('');
    expect(textOf(fieldset)).toContain('Nothing recorded yet');
    expect(textOf(fieldset)).not.toContain('Where Phase 1 left it');
  });

  it('names the program the coach assigns, or keeps its own name when left empty (P2)', async () => {
    const { fixture, host, api } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    const name = query<HTMLInputElement>(host, 'input[type="text"]');
    expect(name.getAttribute('placeholder')).toBe('Full Body Reset');
    expect(textOf(host)).toContain(
      'Leave it empty to keep “Full Body Reset”. You can rename it later.',
    );

    press(host, 'Assign program');
    await settle(fixture);
    const calls = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][1]).not.toHaveProperty('name');

    fill(host, 'Program name (optional)', '  Peaking block  ');
    await settle(fixture);
    press(host, 'Assign program');
    await settle(fixture);

    expect(calls[1][1]).toMatchObject({ name: 'Peaking block' });
    // Another name is another request, so it gets its own key.
    expect(calls[1][1].idempotencyKey).not.toBe(calls[0][1].idempotencyKey);
  });

  it('works a max out from the weight of week 1’s first set, and says how it was worked out (P2)', async () => {
    const { fixture, host, api, programApi } = await render({ version: chartVersion });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    await toggleFold(fixture, host, 'Back squat · 100 kg');

    // The coach can type a max, or choose to work it out from week 1: it names the set it reads.
    tick(host, 'From week 1’s weight');
    await settle(fixture);
    expect(textOf(host.querySelector('fieldset.maxes'))).toContain(
      'The weight of its first working set: 5 reps at RPE 7. The max is worked out from the RTS chart.',
    );
    expect(query<HTMLInputElement>(host, 'fieldset.maxes input[type="number"]').value).toBe('');

    fill(host, 'Back squat in week 1', '110');
    field(host, 'Back squat in week 1').dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(programApi.estimateMaxFromRpeChart).toHaveBeenCalledWith({
      load: 110,
      repetitions: 5,
      rpe: 7,
      unit: 'Kilogram',
    });
    expect(textOf(host.querySelector('.estimate'))).toBe(worked.explanation);

    press(host, 'Assign program');
    await settle(fixture);

    const calls = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls;
    // Only week 1's weight is sent for the lift: no typed number, and no recorded max behind it.
    expect(calls[0][1].workingMaxes).toEqual([
      {
        exerciseId: 'squat',
        strengthMaxRecordId: null,
        value: null,
        unit: 'Kilogram',
        weekOneWeight: 110,
      },
    ]);
  });

  it('asks for that weight when week 1’s weight is chosen, and forgets what was worked out when it changes', async () => {
    const { fixture, host, api } = await render({ version: chartVersion });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    await toggleFold(fixture, host, 'Back squat · 100 kg');
    tick(host, 'From week 1’s weight');
    await settle(fixture);
    // A row worked out from week 1 reads so on its fold until a weight is typed.
    expect(fold(host, 'Back squat').open).toBe(true);

    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).not.toHaveBeenCalled();
    expect(textOf(host)).toContain('Enter the weight for Back squat in week 1.');

    fill(host, 'Back squat in week 1', '110');
    field(host, 'Back squat in week 1').dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(host.querySelector('.estimate')).not.toBeNull();
    fill(host, 'Back squat in week 1', '115');
    await settle(fixture);
    expect(host.querySelector('.estimate')).toBeNull();

    // Going back to typing a number sends the recorded max again.
    tick(host, 'Type it');
    await settle(fixture);
    expect(query<HTMLInputElement>(host, 'fieldset.maxes input[type="number"]').value).toBe('100');
  });

  it('offers no week 1 choice for a lift whose week 1 has nothing the chart covers (P2)', async () => {
    const { fixture, host } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    await toggleFold(fixture, host, 'Back squat · 100 kg');

    expect(host.querySelector('fieldset.maxes input')).not.toBeNull();
    expect(host.querySelector('fieldset.maxes app-segmented-control')).toBeNull();
  });

  it('never carries a max across kilograms and pounds', async () => {
    const { fixture, host } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    await toggleFold(fixture, host, 'Load settings');
    tick(host, 'lb');
    await settle(fixture);

    expect(query<HTMLInputElement>(host, 'fieldset.maxes input').value).toBe('');
    expect(textOf(host.querySelector('.unit'))).toBe('lb');
    expect(textOf(fold(host, 'Load settings').querySelector('.hint'))).toBe(
      'lb · rounded to the nearest 2.5',
    );
  });

  it('says where the program would run, and warns when that is past the end of the plan', async () => {
    const { fixture, host } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    expect(textOf(host.querySelector('.run'))).toBe('Runs Thu 1 Oct – Wed 11 Nov');
    expect(host.querySelector('.warn-text')).toBeNull();

    await chooseDay(fixture, host, 'Start date', '2026-10-20');

    expect(textOf(host.querySelector('.run'))).toBe('Runs Tue 20 Oct – Mon 30 Nov');
    expect(textOf(host.querySelector('.warn-text'))).toBe(
      'That is past the end of Maya’s plan on Mon 23 Nov 2026. Start earlier, or choose a plan that covers it.',
    );
  });

  it('refuses an empty form field by field, moves focus to the first, and sends nothing', async () => {
    const { fixture, host, api } = await render();

    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).not.toHaveBeenCalled();
    expect(textOf(host)).toContain('Choose a program.');
    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
    const program = query<HTMLButtonElement>(selectField(host, 'Program'), 'button.trigger');
    expect(program.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(program);
  });

  it('opens Load settings when its rounding is refused, with focus on the box (critique B2b)', async () => {
    const { fixture, host, api } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    await toggleFold(fixture, host, 'Load settings');
    fill(host, 'Round loads to', '0');
    await toggleFold(fixture, host, 'Load settings', false);

    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).not.toHaveBeenCalled();
    expect(fold(host, 'Load settings').open).toBe(true);
    expect(textOf(host)).toContain('Enter a number above 0, such as 2.5.');
    expect(document.activeElement).toBe(field(host, 'Round loads to'));
  });

  it('asks for a max before it assigns a program that needs one', async () => {
    const { fixture, host, api } = await render({
      api: { listStrengthMaxes: vi.fn(() => of({ total: 0, items: [] })) },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).not.toHaveBeenCalled();
    expect(textOf(host)).toContain('Enter the training max for Back squat.');
  });

  it('puts the maxes before Load settings, and opens a folded max that is refused (critique B7a)', async () => {
    const { fixture, host, api } = await render();
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    const rows = () =>
      Array.from(host.querySelectorAll('app-disclosure > details > summary .label')).map(textOf);
    expect(rows()).toEqual(['Back squat · 100 kg', 'Load settings']);

    await toggleFold(fixture, host, 'Back squat · 100 kg');
    fill(host, 'Back squat', '');
    await settle(fixture);
    await toggleFold(fixture, host, 'Back squat', false);
    press(host, 'Assign program');
    await settle(fixture);

    expect(api['assignClientMesocycle']).not.toHaveBeenCalled();
    expect(fold(host, 'Back squat').open).toBe(true);
    expect(textOf(host)).toContain('Enter the training max for Back squat.');
    expect(document.activeElement).toBe(field(host, 'Back squat'));
  });

  it('assigns with the plan, program, date, settings and maxes, under one key per exact payload', async () => {
    const failure = new HttpErrorResponse({ status: 503 });
    const { fixture, host, api, csrf, closed } = await render({
      api: {
        assignClientMesocycle: vi
          .fn()
          .mockReturnValueOnce(throwError(() => failure))
          .mockReturnValue(of(assigned)),
      },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');

    press(host, 'Assign program');
    await settle(fixture);
    // The server could not be reached: nothing is lost, and the sheet says so.
    expect(closed).not.toHaveBeenCalled();
    expect(textOf(formSummary(host))).toBe('The program could not be assigned.');

    press(host, 'Assign program');
    await settle(fixture);

    const calls = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls;
    expect(csrf.refresh).toHaveBeenCalled();
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toBe('client-1');
    expect(calls[1][1]).toEqual({
      enrollmentId: 'enrollment-1',
      templateVersionId: 'fbr-2',
      startDate: '2026-10-01',
      kind: 'Primary',
      loadUnit: 'Kilogram',
      loadIncrement: 2.5,
      loadRoundingMode: 'Nearest',
      workingMaxes: [
        { exerciseId: 'squat', strengthMaxRecordId: 'max-1', value: 100, unit: 'Kilogram' },
      ],
      revealAllWeeks: false,
      idempotencyKey: expect.any(String),
    });
    // The retry of the same payload is the same request, so it cannot assign twice.
    expect(calls[1][1].idempotencyKey).toBe(calls[0][1].idempotencyKey);
    expect(closed).toHaveBeenCalledWith(assigned);
  });

  it('is a new request when anything about it changed', async () => {
    const failure = new HttpErrorResponse({ status: 503 });
    const { fixture, host, api } = await render({
      api: {
        assignClientMesocycle: vi
          .fn()
          .mockReturnValueOnce(throwError(() => failure))
          .mockReturnValueOnce(throwError(() => failure))
          .mockReturnValue(of(assigned)),
      },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    press(host, 'Assign program');
    await settle(fixture);

    await toggleFold(fixture, host, 'Back squat · 100 kg');
    fill(host, 'Back squat', '110');
    await settle(fixture);
    press(host, 'Assign program');
    await settle(fixture);

    const calls = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[1][1].idempotencyKey).not.toBe(calls[0][1].idempotencyKey);
    expect(calls[1][1].workingMaxes[0]).toMatchObject({ value: 110, strengthMaxRecordId: null });
  });

  it('opens from its first day unless the coach chooses Now, which is a new request (critique B18)', async () => {
    const failure = new HttpErrorResponse({ status: 503 });
    const { fixture, host, api } = await render({
      api: {
        assignClientMesocycle: vi
          .fn()
          .mockReturnValueOnce(throwError(() => failure))
          .mockReturnValue(of(assigned)),
      },
    });
    await chooseOption(fixture, host, 'Program', 'Full Body Reset · 6 weeks');
    const sees = host.querySelector('.sees')!;
    expect(textOf(sees.querySelector('legend'))).toBe('The client sees it');
    expect([...sees.querySelectorAll('label')].map(textOf)).toEqual(['From its first day', 'Now']);
    expect(sees.querySelector<HTMLInputElement>('input[value="firstDay"]')!.checked).toBe(true);
    expect(textOf(sees.querySelector('p'))).toBe('Each shared week opens on its first day.');

    press(host, 'Assign program');
    await settle(fixture);

    sees.querySelector<HTMLInputElement>('input[value="now"]')!.click();
    await settle(fixture);
    expect(textOf(sees.querySelector('p'))).toBe(
      'Maya reads the shared weeks now. Each workout opens on its day.',
    );
    press(host, 'Assign program');
    await settle(fixture);

    const calls = (api['assignClientMesocycle'] as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][1].revealAllWeeks).toBe(false);
    expect(calls[1][1].revealAllWeeks).toBe(true);
    expect(calls[1][1].idempotencyKey).not.toBe(calls[0][1].idempotencyKey);
  });

  it('says Now waits for the payment under a plan not paid yet (critique B18)', async () => {
    const { fixture, host } = await render({
      enrollments: [plan({ effectiveStatus: 'PendingPayment', balanceAmount: 200 })],
    });
    host.querySelector<HTMLInputElement>('.sees input[value="now"]')!.click();
    await settle(fixture);

    expect(textOf(host.querySelector('.sees p'))).toBe(
      'Maya reads the shared weeks once the plan is paid. Each workout opens on its day.',
    );
  });

  it('says an overlap in coach words and stays open', async () => {
    const overlap = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'mesocycle_overlap',
        message:
          'Maya already has Meso 1 from Mon 21 Sep 2026 to Sun 18 Oct 2026. Choose dates outside it.',
      },
    });
    const { fixture, host, closed } = await render({
      api: { assignClientMesocycle: vi.fn(() => throwError(() => overlap)) },
    });
    await chooseOption(fixture, host, 'Program', 'Hypertrophy · 8 weeks');

    press(host, 'Assign program');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe(
      'Maya already has Meso 1 from Mon 21 Sep 2026 to Sun 18 Oct 2026. Choose dates outside it.',
    );
    expect(document.activeElement).toBe(formSummary(host));
    expect(closed).not.toHaveBeenCalled();
  });

  it('has nothing to assign when the plan does not include training', async () => {
    const { host } = await render({ enrollments: [plan({ features: ['Messaging'] })] });

    expect(textOf(host)).toContain('Maya has no plan that includes training');
    expect(host.querySelector('button[type="submit"]')).toBeNull();
  });

  describe('a trainee of the house (N9c5a)', () => {
    const free = plan({
      id: 'enrollment-free',
      productName: 'Free',
      offerLabel: 'Free',
      startDate: '2026-09-14',
      endDateExclusive: '2027-09-14',
      lastActiveDate: '2027-09-13',
      houseTier: 'Free',
    });
    const max = plan({
      id: 'enrollment-max',
      productName: 'Max coaching',
      offerLabel: '18 weeks',
      startDate: '2026-10-01',
      endDateExclusive: '2027-02-04',
      lastActiveDate: '2027-02-03',
      houseTier: 'Max',
    });

    it('assigns under Max, never Free, so Max is the plan chosen', async () => {
      const { fixture, host, api } = await render({ enrollments: [free, max] });

      // One plan left to choose: it is told, not asked.
      expect(host.querySelectorAll('app-select')).toHaveLength(1);
      expect(textOf(host.querySelector('.plan-line span:last-child'))).toBe(
        'Max coaching · 18 weeks · 1 Oct – 3 Feb 2027',
      );
      await chooseOption(fixture, host, 'Program', 'Hypertrophy · 8 weeks');
      press(host, 'Assign program');
      await settle(fixture);
      expect(api.assignClientMesocycle).toHaveBeenCalledWith(
        'client-1',
        expect.objectContaining({ enrollmentId: 'enrollment-max' }),
      );
    });

    it('says Free alone covers the trainee’s own workouts and no program, with nothing to assign', async () => {
      const { host } = await render({ enrollments: [free] });

      expect(textOf(host.querySelector('.notice'))).toBe(
        'Maya is on Free alone, which covers their own workouts and no program. Assign one once a plan with training is booked on Service & access.',
      );
      expect(textOf(host)).not.toContain('has no plan that includes training');
      expect(host.querySelector('button[type="submit"]')).toBeNull();
    });
  });

  it('points to the program builder when no program is published yet', async () => {
    const { host } = await render({
      api: { listProgramTemplates: vi.fn(() => of({ total: 0, items: [] })) },
    });

    expect(textOf(host.querySelector('.notice'))).toContain('You have no published programs yet.');
    expect(host.querySelector('.notice a')?.getAttribute('href')).toBe('/training/programs');
  });

  it('offers the next page of programs when there are more', async () => {
    const more = vi.fn(() =>
      of({
        total: 3,
        items: [
          {
            id: 'template-9',
            name: 'Zone 2 Base',
            isArchived: false,
            versions: [{ id: 'z2-1', versionNumber: 1, isPublished: true, weekCount: 3 }],
          },
        ],
      }),
    );
    const first = vi
      .fn()
      .mockReturnValueOnce(of({ total: 4, items: templates.items }))
      .mockImplementation(more);
    const { fixture, host } = await render({ api: { listProgramTemplates: first } });

    press(host, 'Show more programs');
    await settle(fixture);

    expect(first).toHaveBeenLastCalledWith(3);
    expect(await selectOptionsOf(fixture, host, 'Program')).toContain('Zone 2 Base · 3 weeks');
  });

  it('can be closed without assigning', async () => {
    const { fixture, host, closed } = await render();

    press(host, 'Not now');
    await settle(fixture);

    expect(closed).toHaveBeenCalledWith(null);
  });
});
