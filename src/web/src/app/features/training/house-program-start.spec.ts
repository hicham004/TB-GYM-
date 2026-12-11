import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { CsrfService } from '../../core/security/csrf.service';
import { fakeHealthCheck } from '../../../testing/health-check';
import {
  BASE_1_LISTING,
  HOUSE_TODAY,
  houseProgram,
  startedView,
  underPass,
} from '../../../testing/house-program-fixtures';
import { HouseProgramStart } from './house-program-start';
import { HouseProgramsApi } from './house-programs-api';
import {
  toHouseProgram,
  toHouseProgramStarted,
  toHousePrograms,
  type HouseProgramStarted,
  type RefusalContext,
} from './house-programs.models';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const program = toHouseProgram(
  houseProgram({ canStart: true, refusal: null, lastStartDay: '2026-11-27' }),
);
const context = (): RefusalContext => {
  const read = toHousePrograms(underPass());
  return {
    today: HOUSE_TODAY,
    locale: 'en-GB',
    pass: read.pass,
    running: read.running,
    finished: read.finished,
    programs: read.programs,
  };
};
const conflict = (code: string) => () =>
  throwError(() => new HttpErrorResponse({ status: 409, error: { code, message: 'Words.' } }));

function setUp(
  start: (listingId: string, request: unknown) => Observable<HouseProgramStarted>,
  answer = true,
) {
  const health = fakeHealthCheck();
  const calls: string[] = [];
  const api = {
    start: vi.fn((listingId: string, request: unknown) => {
      calls.push('start');
      return start(listingId, request);
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const days = { changed: vi.fn(() => calls.push('day')) };
  health.fake.ask.mockImplementation(() => {
    calls.push('health');
    return Promise.resolve(answer);
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: HouseProgramsApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: ClientDayStore, useValue: days },
      health.provider,
    ],
  });
  return { service: TestBed.inject(HouseProgramStart), api, csrf, days, calls, health };
}

const keyOf = (call: unknown[]) => (call[1] as { idempotencyKey: string }).idempotencyKey;

describe('HouseProgramStart (the trainee fix plan’s CX20b1)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('asks the health self-check, refreshes the token, then starts the version read under a key', async () => {
    const { service, api, days, calls } = setUp(() => of(toHouseProgramStarted(startedView())));

    const outcome = await service.start(program, context);

    expect(calls).toEqual(['health', 'csrf', 'start', 'day']);
    expect(api.start).toHaveBeenCalledWith(BASE_1_LISTING, {
      templateVersionId: program.templateVersionId,
      idempotencyKey: expect.stringMatching(UUID),
    });
    expect(days.changed).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({
      kind: 'started',
      started: expect.objectContaining({ name: 'Strength Base 1' }),
    });
  });

  it('sends nothing when the self-check is closed', async () => {
    const { service, api, csrf, days } = setUp(
      () => of(toHouseProgramStarted(startedView())),
      false,
    );

    expect(await service.start(program, context)).toEqual({ kind: 'closed' });
    expect(csrf.refresh).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
    expect(days.changed).not.toHaveBeenCalled();
  });

  it('keeps one key for a payload across a retry, and makes a new one once a start went through', async () => {
    const start = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockReturnValue(of(toHouseProgramStarted(startedView())));
    const { service, api } = setUp(start);

    expect((await service.start(program, context)).kind).toBe('refused');
    expect((await service.start(program, context)).kind).toBe('started');
    await service.start(program, context);

    const [first, retry, next] = api.start.mock.calls.map(keyOf);
    expect(retry).toBe(first);
    expect(next).not.toBe(first);
  });

  it('makes a new key after the server says the key was spent', async () => {
    const start = vi
      .fn()
      .mockReturnValueOnce(conflict('idempotency_conflict')())
      .mockReturnValue(of(toHouseProgramStarted(startedView())));
    const { service, api } = setUp(start);

    expect(await service.start(program, context)).toEqual({
      kind: 'refused',
      refusal: { message: 'Couldn’t start it. Press Start again.', stale: false, newKey: true },
    });
    await service.start(program, context);
    const [first, second] = api.start.mock.calls.map(keyOf);
    expect(second).not.toBe(first);
  });

  it('answers each refusal as startRefusal words it, the day’s limit reading the shelf again', async () => {
    const cases: [string, { message: string; stale: boolean }][] = [
      [
        'house_program_unit',
        {
          message:
            'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
          stale: false,
        },
      ],
      [
        'house_program_daily_limit',
        { message: 'Your programs changed since you read them. Here they are again.', stale: true },
      ],
      [
        'house_program_changed',
        {
          message: 'TB Gym changed this program since you read it. Read it again, then start it.',
          stale: true,
        },
      ],
    ];
    for (const [code, refusal] of cases) {
      TestBed.resetTestingModule();
      const { service, days } = setUp(conflict(code));
      expect(await service.start(program, context), code).toEqual({
        kind: 'refused',
        refusal: { ...refusal, newKey: false },
      });
      expect(days.changed, code).not.toHaveBeenCalled();
    }
  });
});
