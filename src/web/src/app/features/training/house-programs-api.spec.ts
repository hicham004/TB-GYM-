import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BASE_1_LISTING,
  HOUSE_TODAY,
  houseProgramPageView,
  SQUAT_ID,
  startedView,
  typedMaxView,
  underPass,
} from '../../../testing/house-program-fixtures';
import { HouseProgramsApi } from './house-programs-api';

describe('HouseProgramsApi', () => {
  let api: HouseProgramsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(HouseProgramsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('reads the trainee’s programs and maps them to the page’s model', async () => {
    const read = firstValueFrom(api.programs());
    const request = http.expectOne('/api/training/me/house-programs');
    expect(request.request.method).toBe('GET');
    request.flush(underPass());

    const programs = await read;
    expect(programs.today).toBe(HOUSE_TODAY);
    expect(programs.pass?.lastDay).toBe('2026-12-11');
    expect(programs.programs.map((program) => program.name)).toEqual([
      'Strength Base 1',
      'Strength Base 2',
      'Powerbuilding 6',
    ]);
    expect(programs.programs[1].weeks).toBe(1);
    // CX20a6's days for the start sheet (CX20b1).
    expect(programs.programs[0]).toMatchObject({
      firstWeekDays: [HOUSE_TODAY, '2026-11-17'],
      followsOwnDays: false,
      daysNeeded: 2,
    });
  });

  it('reads one program’s page by its listing (CX20b7), leaving its mapping to the page', async () => {
    const read = firstValueFrom(api.page(BASE_1_LISTING));
    const request = http.expectOne(`/api/training/me/house-programs/${BASE_1_LISTING}`);
    expect(request.request.method).toBe('GET');
    request.flush(houseProgramPageView());

    const page = await read;
    expect(page.program?.name).toBe('Strength Base 1');
    expect(page.weekOne.map((session) => session.name)).toEqual(['Day A', 'Day B']);
  });

  it('starts one with the version read and the press’s key', async () => {
    const started = firstValueFrom(
      api.start(BASE_1_LISTING, { templateVersionId: 'version-1', idempotencyKey: 'key-1' }),
    );
    const request = http.expectOne(`/api/training/me/house-programs/${BASE_1_LISTING}/start`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      templateVersionId: 'version-1',
      idempotencyKey: 'key-1',
    });
    request.flush(startedView());

    expect(await started).toMatchObject({
      name: 'Strength Base 1',
      endDateExclusive: '2026-11-28',
    });
  });

  it('stops a program started from the list with the version read (CX20b4)', async () => {
    const programId = '00000000-0000-4000-8000-00000000bb01';
    const stopped = firstValueFrom(api.stop(programId, 7));
    const request = http.expectOne(`/api/training/me/house-programs/started/${programId}/stop`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ version: 7 });
    request.flush({ programId, name: 'Strength Base 1', stoppedOn: HOUSE_TODAY });

    expect(await stopped).toEqual({ programId, name: 'Strength Base 1', stoppedOn: HOUSE_TODAY });
  });

  it('adds a max the trainee typed, in the program’s unit, under its key (CX20a4)', async () => {
    const saved = firstValueFrom(
      api.recordMax({
        exerciseId: SQUAT_ID,
        value: 140,
        unit: 'Kilogram',
        idempotencyKey: 'key-2',
      }),
    );
    const request = http.expectOne('/api/strength/me/maxes');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      exerciseId: SQUAT_ID,
      value: 140,
      unit: 'Kilogram',
      idempotencyKey: 'key-2',
    });
    request.flush(typedMaxView());

    expect((await saved).methodKey).toBe('TraineeTyped');
  });

  it('asks what a set works out to, recording nothing, and records the pair from it under its key (CX20b2)', async () => {
    const preview = firstValueFrom(
      api.previewFromSet({ load: 100, repetitions: 5, unit: 'Kilogram' }),
    );
    const asked = http.expectOne('/api/strength/me/maxes/from-set/preview');
    expect(asked.request.method).toBe('POST');
    expect(asked.request.body).toEqual({ load: 100, repetitions: 5, unit: 'Kilogram' });
    asked.flush({
      estimate: 116.667,
      unit: 'Kilogram',
      methodKey: 'Epley',
      methodVersion: '1.0',
      qualification: 'Population-level estimate only.',
      explanation: 'Epley v1: 100 kg × (1 + 5 / 30) = 116.667 kg.',
      trainingMax: {
        value: 105,
        percent: 90,
        methodKey: 'TrainingMaxShare',
        methodVersion: '1.0',
        explanation: 'TrainingMaxShare v1: 90% of 116.667 kg = 105 kg.',
      },
    });
    expect((await preview).trainingMax?.value).toBe(105);

    const pair = firstValueFrom(
      api.recordFromSet({
        exerciseId: SQUAT_ID,
        load: 100,
        repetitions: 5,
        unit: 'Kilogram',
        idempotencyKey: 'key-3',
      }),
    );
    const recorded = http.expectOne('/api/strength/me/maxes/from-set');
    expect(recorded.request.method).toBe('POST');
    expect(recorded.request.body).toEqual({
      exerciseId: SQUAT_ID,
      load: 100,
      repetitions: 5,
      unit: 'Kilogram',
      idempotencyKey: 'key-3',
    });
    recorded.flush({
      estimate: typedMaxView({ kind: 'EstimatedOneRepMax', value: 116.667 }),
      trainingMax: typedMaxView({ value: 105 }),
    });
    expect((await pair).trainingMax?.value).toBe(105);
  });
});
