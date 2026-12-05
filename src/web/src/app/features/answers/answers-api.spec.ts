import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CsrfService } from '../../core/security/csrf.service';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { AnswersApi } from './answers-api';

const ME = '/api/client-profile/me';

const PROGRAM = {
  listingId: 'listing-1',
  name: 'Full Body Starter',
  startsHere: true,
  readsMaxes: false,
  sessionsAWeek: 2,
};

const ANSWERS = {
  experience: 'UnderAYear',
  place: null,
  days: ['Thursday', 'Saturday'],
  goal: 'LoseFat',
} as const;

/** A promise the test settles itself, to hold a write until its antiforgery read lands. */
function held(): { promise: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release: () => release() };
}

/** Lets the awaited refresh and the request it unblocks run. */
async function ticks(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('AnswersApi', () => {
  let api: AnswersApi;
  let http: HttpTestingController;
  let refresh: ReturnType<typeof vi.fn>;
  const log: string[] = [];

  beforeEach(() => {
    log.length = 0;
    refresh = vi.fn(() => {
      log.push('csrf');
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CsrfService, useValue: { refresh } },
      ],
    });
    api = TestBed.inject(AnswersApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  /** The one request to `url`, logged when it is sent, so its place after the refresh is pinned. */
  function expectRequest(url: string, method: string) {
    const request = http.expectOne(url);
    log.push(`${method} ${url}`);
    expect(request.request.method).toBe(method);
    return request;
  }

  it('reads the first run with a GET and no antiforgery read, its numbers as numbers', async () => {
    const read = api.firstRun();
    const request = expectRequest(`${ME}/first-run`, 'GET');
    request.flush({
      due: true,
      mayRun: true,
      ended: false,
      following: null,
      askPlace: true,
      today: '2026-10-10',
      weekStartsOn: 'Saturday',
      startsOn: null,
      freeStarter: { ...PROGRAM, sessionsAWeek: '2' },
      matches: [],
      rule: 'StarterMatch',
      ruleVersion: '1.0',
      version: '6',
      answers: { ...ANSWERS, daysPerWeek: 2, daysPerWeekNotSure: false },
    });

    const firstRun = await read;
    expect(firstRun.askPlace).toBe(true);
    expect(firstRun.version).toBe(6);
    expect(firstRun.freeStarter?.sessionsAWeek).toBe(2);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('changes the answers with a PUT of the body as given, after the antiforgery read', async () => {
    const body = {
      ...ANSWERS,
      days: ['Thursday', 'Saturday'],
      daysPerWeek: null,
      daysPerWeekNotSure: null,
      version: 9,
    } as const;
    const gate = held();
    refresh.mockImplementationOnce(() => {
      log.push('csrf');
      return gate.promise;
    });
    const saved = api.change({ ...body, days: [...body.days] });
    await ticks();
    // Nothing leaves before the fresh token has.
    http.expectNone(`${ME}/answers`);
    gate.release();
    await ticks();

    const request = expectRequest(`${ME}/answers`, 'PUT');
    expect(request.request.body).toEqual(body);
    request.flush(finishedProfile({ version: '10' as unknown as number, selfDirected: true }));
    const profile = await saved;
    expect(profile.version).toBe(10);
    expect(log).toEqual(['csrf', `PUT ${ME}/answers`]);
  });

  it('asks for a home program with an empty POST, after the antiforgery read', async () => {
    const asked = api.askForHomeProgram();
    await ticks();
    const request = expectRequest(`${ME}/home-program`, 'POST');
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    await asked;
    expect(log).toEqual(['csrf', `POST ${ME}/home-program`]);
  });

  it('reads the reveal with a POST, never a GET, after the antiforgery read', async () => {
    const preview = api.preview({ ...ANSWERS, days: [...ANSWERS.days] });
    await ticks();
    const request = expectRequest(`${ME}/first-run/preview`, 'POST');
    expect(request.request.body).toEqual(ANSWERS);
    request.flush({
      pick: { ...PROGRAM, name: 'Strength Base 1', sessionsAWeek: '3' },
      levelFit: 'Matched',
      placeFit: 'NotAsked',
      daysFit: 'Fewer',
      freeStarter: PROGRAM,
      rule: 'StarterMatch',
      ruleVersion: '1.0',
      week: null,
    });
    const read = await preview;
    expect(read.pick?.name).toBe('Strength Base 1');
    expect(read.pick?.sessionsAWeek).toBe(3);
    expect(log).toEqual(['csrf', `POST ${ME}/first-run/preview`]);
  });

  it('ends the first run with a POST of the body as given, after the antiforgery read', async () => {
    const body = {
      answers: { ...ANSWERS, days: [...ANSWERS.days] },
      starterListingId: 'listing-1',
      startsOn: '2026-10-15',
      version: 6,
      idempotencyKey: 'key-1',
    };
    const ended = api.end(body);
    await ticks();
    const request = expectRequest(`${ME}/first-run`, 'POST');
    expect(request.request.body).toEqual(body);
    request.flush(finishedProfile({ selfDirected: true }));
    await ended;
    expect(log).toEqual(['csrf', `POST ${ME}/first-run`]);
  });

  it('sends no write when the antiforgery read fails', async () => {
    refresh.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    await expect(api.askForHomeProgram()).rejects.toThrow('offline');
    http.expectNone(`${ME}/home-program`);
  });
});
