import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile, TraineeAnswers } from '../../core/api/api.models';
import type { HouseProgramView, StrengthMaxView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { field, fill, formSummary, press, settle } from '../../../testing/dom';
import {
  BENCH_ID,
  HOUSE_TODAY,
  houseProgram,
  powerbuilding,
  programMax,
  secondBlock,
  SQUAT_ID,
  typedMaxView,
} from '../../../testing/house-program-fixtures';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { AnswersApi } from '../answers/answers-api';
import { HouseProgramStartSheet } from './house-program-start-sheet';
import { HouseProgramsApi } from './house-programs-api';
import { toHouseProgram, type StartDays } from './house-programs.models';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OVER_45 =
  'You’re over 45 and new to hard training. A check with a doctor or a qualified exercise professional is wise before this program.';
const PARAGRAPH =
  'Your training max is the heaviest weight you could lift once with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 kg, a set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start. After that it holds for the whole block.';
const WRONG = 'Enter a max above 0 and at most 500 kg (1,100 lb), with two decimals at most.';

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** The days question, which the kit draws outside the start sheet. */
const daysSheet = () => document.querySelector<HTMLElement>('[role="dialog"]');

const ANSWERS: TraineeAnswers = {
  experience: 'UnderAYear',
  place: null,
  days: ['Thursday', 'Saturday'],
  daysPerWeek: 2,
  daysPerWeekNotSure: false,
  goal: 'BuildMuscle',
};

/** A trainee of TB Gym's own space off Max, 30 and training a year. */
function trainee(overrides: Partial<ClientSelfProfile> = {}): ClientSelfProfile {
  return finishedProfile({
    selfDirected: true,
    coachedByTheHouse: false,
    birthDate: `${Number(HOUSE_TODAY.slice(0, 4)) - 30}${HOUSE_TODAY.slice(4)}`,
    answers: ANSWERS,
    version: 9,
    ...overrides,
  });
}

/** Strength Base 1 under Pro: Back squat typed 140 kg, startable until Fri 27 Nov. */
const base = (overrides: Partial<HouseProgramView> = {}) =>
  houseProgram({
    canStart: true,
    refusal: null,
    lastStartDay: '2026-11-27',
    maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-12' })],
    ...overrides,
  });

/** Powerbuilding 6 with Back squat typed and Bench press missing: Start shows for it (E25). */
const twoLifts = (squat: Partial<Parameters<typeof programMax>[0]> = {}) =>
  powerbuilding({
    refusal: 'house_program_needs_maxes',
    lastStartDay: '2027-01-08',
    maxes: [
      programMax({ value: 140, from: 'Typed', on: '2026-11-12', ...squat }),
      programMax({ exerciseId: BENCH_ID, exerciseName: 'Bench press' }),
    ],
  });

interface Options {
  readonly program?: HouseProgramView;
  /** The days line's read; the program's own unless told. */
  readonly days?: StartDays | null;
  /** The own profile as the space's read answers it; null when it fails. */
  readonly profile?: ClientSelfProfile | null;
  readonly recordMax?: (request: unknown) => Observable<StrengthMaxView>;
  readonly change?: ReturnType<typeof vi.fn>;
  readonly today?: string;
}

async function render(options: Options = {}) {
  const calls: string[] = [];
  const program = toHouseProgram(options.program ?? base());
  const answer = options.recordMax ?? (() => of(typedMaxView()));
  const api = {
    recordMax: vi.fn((request: unknown) => {
      calls.push('max');
      return answer(request);
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const profile = options.profile === undefined ? trainee() : options.profile;
  const self = { read: vi.fn(() => Promise.resolve(profile)), accept: vi.fn() };
  const toast = { show: vi.fn() };
  const change =
    options.change ??
    vi.fn((request: { days: TraineeAnswers['days'] | null; version: number }) =>
      Promise.resolve(
        trainee({
          answers: {
            ...ANSWERS,
            days: request.days ?? [],
            daysPerWeek: request.days?.length ?? null,
          },
          version: request.version + 1,
        }),
      ),
    );
  await TestBed.configureTestingModule({
    imports: [HouseProgramStartSheet],
    providers: [
      { provide: HouseProgramsApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: ClientSelfStore, useValue: self },
      { provide: UiToast, useValue: toast },
      { provide: AnswersApi, useValue: { change } },
      { provide: ApiClient, useValue: { getSelfProfile: vi.fn(() => of(profile)) } },
      { provide: AuthStore, useValue: { user: signal({ id: 'account-1' }) } },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-house') } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(HouseProgramStartSheet);
  const events = {
    closed: [] as (true | null)[],
    daysChanged: 0,
    savedSome: 0,
    stale: 0,
    dirty: [] as boolean[],
  };
  const sheet = fixture.componentInstance;
  sheet.closed.subscribe((go) => events.closed.push(go));
  sheet.daysChanged.subscribe(() => events.daysChanged++);
  sheet.savedSome.subscribe(() => events.savedSome++);
  sheet.stale.subscribe(() => events.stale++);
  sheet.dirtyChange.subscribe((dirty) => events.dirty.push(dirty));
  fixture.componentRef.setInput('program', program);
  fixture.componentRef.setInput('today', options.today ?? HOUSE_TODAY);
  fixture.componentRef.setInput('days', options.days === undefined ? program : options.days);
  fixture.componentRef.setInput('weekStartsOn', 'Monday');
  await settle(fixture);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    api,
    csrf,
    self,
    toast,
    change,
    calls,
    events,
    settle: async () => {
      await settle(fixture);
      await settle(fixture);
    },
  };
}

const days = (overrides: Partial<StartDays>): StartDays => ({
  firstWeekDays: ['2026-11-16', '2026-11-18'],
  followsOwnDays: false,
  daysNeeded: 2,
  ...overrides,
});
const keyOf = (call: unknown[]) => (call[0] as { idempotencyKey: string }).idempotencyKey;

describe('HouseProgramStartSheet (the trainee fix plan’s CX20b1)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  describe('the days', () => {
    it('says “Your days” where a start today follows the trainee’s own, each weekday once, with Change', async () => {
      const { host } = await render({
        days: days({
          firstWeekDays: ['2026-11-19', '2026-11-21', '2026-11-26'],
          followsOwnDays: true,
        }),
      });

      expect(textOf(host.querySelector('[data-days-line]'))).toBe('Your days: Thu and Sat');
      expect(host.querySelector('[data-days-sentence]')).toBeNull();
      expect(textOf(host.querySelector('[data-change-days]'))).toBe('Change your days');
    });

    it('says the program’s own days with how many it needs, never under two', async () => {
      for (const [needed, count] of [
        [3, 3],
        [7, 7],
        [1, 2],
      ] as const) {
        TestBed.resetTestingModule();
        const { host } = await render({ days: days({ daysNeeded: needed }) });
        expect(textOf(host.querySelector('[data-days-line]'))).toBe(
          'Its days if you start today: Mon and Wed',
        );
        expect(textOf(host.querySelector('[data-days-sentence]'))).toBe(
          `Choose which days you train, at least ${count}, and it follows them.`,
        );
        expect(host.querySelector('[data-change-days]')).not.toBeNull();
      }
    });

    it('stands the line alone for a program needing eight days a week: no sentence and no Change', async () => {
      const { host } = await render({ days: days({ daysNeeded: 8 }) });

      expect(textOf(host.querySelector('[data-days-line]'))).toBe(
        'Its days if you start today: Mon and Wed',
      );
      expect(host.querySelector('[data-days-sentence], [data-change-days]')).toBeNull();
    });

    it('leaves the line out with no days, for a program with no session, and after a failed read', async () => {
      const none = await render({ days: days({ firstWeekDays: [], daysNeeded: 0 }) });
      expect(none.host.querySelector('[data-start-days]')).toBeNull();
      // Nothing waits for it: the last day and Start today stand.
      expect(none.host.querySelector('[data-last-start-line]')).not.toBeNull();
      TestBed.resetTestingModule();

      const failed = await render({ days: null });
      expect(failed.host.querySelector('[data-start-days]')).toBeNull();
    });

    it('shows no Change with no profile read', async () => {
      const { host, self } = await render({ profile: null });

      expect(self.read).toHaveBeenCalled();
      expect(textOf(host.querySelector('[data-days-line]'))).toBe(
        'Its days if you start today: Sat and Tue',
      );
      expect(host.querySelector('[data-change-days]')).toBeNull();
    });

    it('opens the days question over the sheet with the own profile; chosen days turn the line to “Your days”, the box kept', async () => {
      // A count of days alone, no weekdays: only weekdays place a program, so the sentence and Change stand.
      const count = trainee({ answers: { ...ANSWERS, days: [], daysPerWeek: 3 } });
      const { fixture, host, change, self, toast, events, settle } = await render({
        program: twoLifts(),
        profile: count,
      });
      expect(textOf(host.querySelector('[data-days-sentence]'))).toBe(
        'Choose which days you train, at least 2, and it follows them.',
      );
      fill(host, 'Bench press', '100');
      await settle();

      host.querySelector<HTMLButtonElement>('[data-change-days]')!.click();
      await settle();
      const question = daysSheet()!;
      expect(textOf(question.querySelector('h2'))).toBe('Which days suit you?');
      expect(question.querySelectorAll('button.letter[aria-pressed="true"]')).toHaveLength(0);
      question.querySelector<HTMLButtonElement>('button.letter[data-day="Monday"]')!.click();
      question.querySelector<HTMLButtonElement>('button.letter[data-day="Thursday"]')!.click();
      await settle();
      press(question, 'Save');
      await settle();

      expect(change).toHaveBeenCalledWith(
        expect.objectContaining({ days: ['Monday', 'Thursday'], version: 9 }),
      );
      expect(self.accept).toHaveBeenCalledWith(
        expect.objectContaining({
          answers: expect.objectContaining({ days: ['Monday', 'Thursday'] }),
        }),
      );
      expect(toast.show).toHaveBeenCalledWith('Your answer was saved.', { tone: 'success' });
      expect(events.daysChanged).toBe(1);
      expect(daysSheet()).toBeNull();

      // The page's read again: the line follows it, and the typed box keeps its number.
      fixture.componentRef.setInput(
        'days',
        days({ firstWeekDays: ['2026-11-16', '2026-11-19'], followsOwnDays: true }),
      );
      await settle();
      expect(textOf(host.querySelector('[data-days-line]'))).toBe('Your days: Mon and Thu');
      expect(field(host, 'Bench press').value).toBe('100');
      expect(events.closed).toEqual([]);
    });

    it('keeps a refused save in the days question, and closing it leaves the start sheet as it was', async () => {
      const change = vi.fn(() =>
        Promise.reject(
          new HttpErrorResponse({
            status: 400,
            error: { title: 'Choose two days or more.', status: 400 },
          }),
        ),
      );
      const { host, events, settle } = await render({ program: twoLifts(), change });
      fill(host, 'Bench press', '100');
      await settle();

      host.querySelector<HTMLButtonElement>('[data-change-days]')!.click();
      await settle();
      const question = daysSheet()!;
      question.querySelector<HTMLButtonElement>('button.letter[data-day="Monday"]')!.click();
      await settle();
      press(question, 'Save');
      await settle();
      expect(daysSheet()).toBe(question);
      expect(textOf(formSummary(question))).not.toBe('');
      expect(events.daysChanged).toBe(0);

      press(question, 'Not now');
      await settle();
      expect(daysSheet()).toBeNull();
      expect(field(host, 'Bench press').value).toBe('100');
      expect(events.closed).toEqual([]);
    });
  });

  describe('the last day to start', () => {
    it('says until when every week fits inside the plan, on the last day itself, and for one week', async () => {
      const cases: [HouseProgramView, string, string][] = [
        [
          base(),
          HOUSE_TODAY,
          'Start today, or any day until Fri 27 Nov: all 2 weeks then fit inside your Pro.',
        ],
        [
          base({ lastStartDay: HOUSE_TODAY }),
          HOUSE_TODAY,
          'Start today: it is the last day all 2 weeks fit inside your Pro.',
        ],
        [
          secondBlock({ canStart: true, refusal: null, lastStartDay: '2026-11-20' }),
          HOUSE_TODAY,
          'Start today, or any day until Fri 20 Nov: its week then fits inside your Pro.',
        ],
      ];
      for (const [program, today, line] of cases) {
        TestBed.resetTestingModule();
        const { host } = await render({ program, today });
        expect(textOf(host.querySelector('[data-last-start-line]'))).toBe(line);
      }
    });
  });

  describe('the lifts', () => {
    it('says “Your best lifts” and T16b’s paragraph in the program’s unit, with a box a lift', async () => {
      const { host } = await render({ program: twoLifts() });

      expect(textOf(host.querySelector('[data-lifts] h3'))).toBe('Your best lifts');
      expect(textOf(host.querySelector('[data-training-max-words]'))).toBe(PARAGRAPH);
      const squat = field(host, 'Back squat');
      expect(squat.value).toBe('140');
      expect(squat.getAttribute('inputmode')).toBe('decimal');
      expect(squat.max).toBe('500');
      expect(squat.classList).toContain('tb-control--touch');
      expect(field(host, 'Bench press').value).toBe('');
      expect([...host.querySelectorAll('.unit')].map(textOf)).toEqual(['kg', 'kg']);
      expect(textOf(host)).toContain('Typed Thu 12 Nov.');
      expect(textOf(host)).toContain('Not typed yet.');

      TestBed.resetTestingModule();
      const pounds = await render({
        program: base({
          loadUnit: 'Pound',
          maxes: [programMax({ unit: 'Pound', value: 300, from: 'LastProgram' })],
        }),
      });
      expect(textOf(pounds.host.querySelector('[data-training-max-words]'))).toContain(
        'with 100 lb, a set at 80% is 80 lb.',
      );
      expect(textOf(pounds.host)).toContain('From your last program.');
      expect(pounds.host.querySelector('.unit')?.textContent?.trim()).toBe('lb');
    });

    it('has no lifts and no over-45 line for a program with typed weights', async () => {
      const { host } = await render({
        program: base({ maxes: [] }),
        profile: trainee({
          birthDate: `${Number(HOUSE_TODAY.slice(0, 4)) - 50}${HOUSE_TODAY.slice(4)}`,
          trainingBackground: 'New to it',
        }),
      });

      expect(host.querySelector('[data-lifts], [data-over-45]')).toBeNull();
      expect(host.querySelector('[data-days-line]')).not.toBeNull();
      expect(host.querySelector('[data-last-start-line]')).not.toBeNull();
    });

    it('stops Start today on an empty box or a wrong one: its sentence, the summary and focus', async () => {
      const { host, api, events, settle } = await render({ program: twoLifts() });

      // Nothing tried yet: an empty box is not wrong.
      expect(textOf(host.querySelector(`[data-max="${BENCH_ID}"]`))).not.toContain(WRONG);
      press(host, 'Start today');
      await settle();
      const bench = field(host, 'Bench press');
      expect(textOf(host.querySelector(`[data-max="${BENCH_ID}"]`))).toContain(WRONG);
      expect(bench.getAttribute('aria-invalid')).toBe('true');
      expect(textOf(formSummary(host))).toBe('Check the max marked above.');
      expect(document.activeElement).toBe(bench);
      expect(api.recordMax).not.toHaveBeenCalled();
      expect(events.closed).toEqual([]);

      fill(host, 'Bench press', '501');
      await settle();
      press(host, 'Start today');
      await settle();
      expect(textOf(host.querySelector(`[data-max="${BENCH_ID}"]`))).toContain(WRONG);
      expect(api.recordMax).not.toHaveBeenCalled();
      expect(events.closed).toEqual([]);
    });

    it('leaves a max on record with three decimals alone: it stops nothing and is not sent', async () => {
      const { host, api, events, settle } = await render({
        program: twoLifts({ value: '102.375', from: 'Typed' }),
      });

      fill(host, 'Bench press', '100');
      await settle();
      press(host, 'Start today');
      await settle();

      expect(
        api.recordMax.mock.calls.map((call) => (call[0] as { exerciseId: string }).exerciseId),
      ).toEqual([BENCH_ID]);
      expect(events.closed).toEqual([true]);
    });

    it('sends only the lifts that changed, after a token, each under a key, then closes to start', async () => {
      const { host, api, calls, events, settle } = await render({ program: twoLifts() });

      fill(host, 'Back squat', '142.5');
      fill(host, 'Bench press', '100');
      await settle();
      expect(events.dirty.at(-1)).toBe(true);
      press(host, 'Start today');
      await settle();

      expect(calls).toEqual(['csrf', 'max', 'max']);
      expect(api.recordMax.mock.calls.map((call) => call[0])).toEqual([
        {
          exerciseId: SQUAT_ID,
          value: 142.5,
          unit: 'Kilogram',
          idempotencyKey: expect.stringMatching(UUID),
        },
        {
          exerciseId: BENCH_ID,
          value: 100,
          unit: 'Kilogram',
          idempotencyKey: expect.stringMatching(UUID),
        },
      ]);
      const [squatKey, benchKey] = api.recordMax.mock.calls.map(keyOf);
      expect(squatKey).not.toBe(benchKey);
      expect(events.savedSome).toBe(2);
      expect(events.closed).toEqual([true]);
    });

    it('closes to start at once when nothing changed', async () => {
      const { host, api, csrf, events, settle } = await render();

      press(host, 'Start today');
      await settle();

      expect(api.recordMax).not.toHaveBeenCalled();
      expect(csrf.refresh).not.toHaveBeenCalled();
      expect(events.closed).toEqual([true]);
    });

    it('sends the same key for a lift and number on a second tap after a lost answer, a new one for a new number', async () => {
      const recordMax = vi
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
        .mockReturnValue(of(typedMaxView({ exerciseId: BENCH_ID, value: 105 })));
      const { host, api, events, settle } = await render({ program: twoLifts(), recordMax });

      fill(host, 'Bench press', '100');
      await settle();
      press(host, 'Start today');
      await settle();
      expect(textOf(formSummary(host))).toBe(
        'The app couldn’t connect. Check your connection and try again.',
      );
      press(host, 'Start today');
      await settle();
      fill(host, 'Bench press', '105');
      await settle();
      press(host, 'Start today');
      await settle();

      const [first, retry, other] = api.recordMax.mock.calls.map(keyOf);
      expect(retry).toBe(first);
      expect(other).not.toBe(first);
      expect(events.closed).toEqual([true]);
    });

    it('puts a refusal under its box and starts nothing; a lift saved before it is not sent again', async () => {
      const sentence = 'Enter a max above 0 and at most 500 kg, with two decimals at most.';
      const recordMax = vi
        .fn()
        .mockReturnValueOnce(of(typedMaxView({ value: 142.5 })))
        .mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 400, error: { errors: { value: [sentence] } } }),
          ),
        )
        .mockReturnValue(of(typedMaxView({ exerciseId: BENCH_ID, value: 100 })));
      const { host, api, events, settle } = await render({ program: twoLifts(), recordMax });

      fill(host, 'Back squat', '142.5');
      fill(host, 'Bench press', '100');
      await settle();
      press(host, 'Start today');
      await settle();

      expect(textOf(host.querySelector(`[data-max="${BENCH_ID}"]`))).toContain(sentence);
      expect(textOf(formSummary(host))).toBe('Check the max marked above.');
      expect(document.activeElement).toBe(formSummary(host));
      expect(events.closed).toEqual([]);
      expect(events.savedSome).toBe(1);

      fill(host, 'Bench press', '100');
      await settle();
      press(host, 'Start today');
      await settle();
      expect(
        api.recordMax.mock.calls.map((call) => (call[0] as { exerciseId: string }).exerciseId),
      ).toEqual([SQUAT_ID, BENCH_ID, BENCH_ID]);
      expect(events.closed).toEqual([true]);
    });

    it('says typing needs Pro in the summary and tells the page its read is out of date', async () => {
      const { host, events, settle } = await render({
        program: twoLifts(),
        recordMax: () =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: { code: 'house_program_needs_pass', message: 'Words.' },
              }),
          ),
      });

      fill(host, 'Bench press', '100');
      await settle();
      press(host, 'Start today');
      await settle();

      expect(textOf(formSummary(host))).toBe('Typing your max is for a program, which needs Pro.');
      expect(events.stale).toBe(1);
      expect(events.closed).toEqual([]);
    });
  });

  describe('the over-45 line (CX15)', () => {
    const at = (years: number, background: string, overrides: Partial<ClientSelfProfile> = {}) =>
      trainee({
        birthDate: `${Number(HOUSE_TODAY.slice(0, 4)) - years}${HOUSE_TODAY.slice(4)}`,
        trainingBackground: background,
        answers: { ...ANSWERS, experience: null },
        ...overrides,
      });

    it('stands above the buttons for a trainee over 45 and new to hard training, on a program worked out from maxes', async () => {
      const { host } = await render({ profile: at(50, 'New to it') });

      expect(textOf(host.querySelector('[data-over-45]'))).toBe(OVER_45);
    });

    it('is not said to a younger trainee, one who has trained, one Max coaches, or with no profile', async () => {
      for (const profile of [
        at(44, 'New to it'),
        at(50, 'New to it', { answers: { ...ANSWERS, experience: 'OneToThreeYears' } }),
        at(50, 'New to it', { coachedByTheHouse: true }),
        null,
      ]) {
        TestBed.resetTestingModule();
        const { host } = await render({ profile });
        expect(host.querySelector('[data-over-45]')).toBeNull();
      }
    });
  });

  it('closes with Not now and says nothing', async () => {
    const { host, events, api, settle } = await render({ program: twoLifts() });

    press(host, 'Not now');
    await settle();
    expect(events.closed).toEqual([null]);
    expect(api.recordMax).not.toHaveBeenCalled();
  });
});
