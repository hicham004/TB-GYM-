import { HttpErrorResponse } from '@angular/common/http';
import { type Provider, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ProgressDashboardView as ProgressDashboardContract } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { press, query, settle, toggleFold } from '../../../testing/dom';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { fakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { ProgressDashboardView } from './progress-dashboard';
import { UiSheet } from '../../ui/sheet';
import { mapProgressDashboard, previewAssetIds } from './progress-dashboard.models';
import { By } from '@angular/platform-browser';
import { EntrySheets } from './entry-sheets';

const WEEKLY_CHANGE = {
  methodKey: 'BodyweightChangeWeeklyMean',
  methodVersion: '1.0',
  fromDate: '2026-08-05',
  firstWeekStart: '2026-08-03',
  firstWeekMeanKilograms: '83',
  firstWeekObservedDayCount: '2',
  latestWeekStart: '2026-08-17',
  latestWeekMeanKilograms: '82',
  latestWeekObservedDayCount: '2',
  deltaKilograms: '-1',
  displayDelta: '-1',
};

function contract(overrides: Record<string, unknown> = {}): ProgressDashboardContract {
  return {
    clientProfileId: 'client-1',
    timeZoneId: 'Asia/Beirut',
    weekStartsOn: 'Monday',
    from: '2026-06-01',
    toExclusive: '2026-08-23',
    windowDayCount: '83',
    displayUnit: 'Kilogram',
    measurementDisplayUnit: 'Centimetre',
    bodyweight: {
      latest: { id: 'obs-1', measurementDate: '2026-08-22' },
      latestDisplayValue: '81.5',
      weeklyChange: WEEKLY_CHANGE,
      weeks: [{ weekStart: '2026-08-17', displayMean: '82', observedDayCount: '2' }],
      trend: { availability: 'Available', latestDisplayEstimate: '81.9' },
      observedDayCount: '2',
    },
    measurements: {
      measurements: [
        {
          measurementType: 'Waist',
          displayUnit: 'Centimetre',
          latestDate: '2026-08-22',
          latestDisplayValue: '90',
          change: null,
          observationCount: '1',
        },
      ],
      observedDayCount: '1',
    },
    photos: {
      poses: [
        {
          pose: 'Front',
          photos: [
            {
              id: 'photo-1',
              photoDate: '2026-08-22',
              pose: 'Front',
              mediaAssetId: 'asset-1',
              thumbnailUrl: '/api/media/asset-1/content/thumbnail',
            },
            {
              id: 'photo-2',
              photoDate: '2026-08-21',
              pose: 'Front',
              mediaAssetId: 'asset-2',
              thumbnailUrl: null,
            },
          ],
        },
      ],
      photoCount: '2',
      missingThumbnailCount: '1',
      previewPhotoCount: '2',
    },
    nutrition: {
      feature: 'Nutrition',
      availability: 'Available',
      reason: 'Granted',
      context: {
        recentFrom: '2026-08-16',
        recentToExclusive: '2026-08-23',
        recentDayCount: '7',
        recentLoggedDayCount: '6',
        recentCompletedDayCount: '4',
        windowLoggedDayCount: '20',
        windowCompletedDayCount: '12',
        lastLoggedDate: '2026-08-22',
      },
    },
    training: {
      feature: 'Training',
      availability: 'Unavailable',
      reason: 'Expired',
      context: null,
    },
    ...overrides,
  } as unknown as ProgressDashboardContract;
}

/** The weight read's trend, which the server always sends with it. */
const TREND = {
  isEstimate: true,
  availability: 'Available',
  methodKey: 'BodyweightTrendEwma',
  methodVersion: '1',
  timeConstantDays: 10,
  warmupDays: 7,
  minimumSampleCount: 5,
  sampleCount: 2,
  windowStart: '2026-06-01',
  windowEndExclusive: '2026-08-23',
  latestEstimateKilograms: 81.9,
  latestDisplayEstimate: 81.9,
};

const emptySections = {
  bodyweight: {
    latest: null,
    latestDisplayValue: null,
    weeklyChange: null,
    weeks: [],
    trend: { availability: 'NotEnoughData', latestDisplayEstimate: null },
    observedDayCount: '0',
  },
  measurements: { measurements: [], observedDayCount: '0' },
  photos: { poses: [], photoCount: '0', missingThumbnailCount: '0', previewPhotoCount: '0' },
  nutrition: {
    feature: 'Nutrition',
    availability: 'Unavailable',
    reason: 'Expired',
    context: null,
  },
  training: { feature: 'Training', availability: 'Unavailable', reason: 'Expired', context: null },
};

async function render(
  result: Observable<ProgressDashboardContract>,
  api: Partial<ApiClient> = {},
): Promise<HTMLElement> {
  return (await renderWith(result, api)).host;
}

async function renderWith(
  result: Observable<ProgressDashboardContract>,
  api: Partial<ApiClient> = {},
  options: { providers?: Provider[]; clientId?: string; readOnly?: boolean } = {},
) {
  const selectedTenantId = signal('tenant-1');
  const createMediaAccessBatch = vi.fn((assetIds: string[]) =>
    of({ items: assetIds.map((assetId) => ({ assetId })) }),
  );
  await TestBed.configureTestingModule({
    imports: [ProgressDashboardView],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: {
          getMyProgressDashboard: vi.fn(() => result),
          getMyProgress: vi.fn(() =>
            of({
              clientProfileId: 'client-1',
              timeZoneId: 'Asia/Beirut',
              weekStartsOn: 'Monday',
              displayUnit: 'Kilogram',
              from: '2026-06-01',
              toExclusive: '2026-08-23',
              days: [
                {
                  date: '2026-08-22',
                  observation: { id: 'obs-1' },
                  displayValue: 81.5,
                  trendEstimate: 81.9,
                },
              ],
              weeks: [
                {
                  weekStart: '2026-08-17',
                  weekEndExclusive: '2026-08-24',
                  displayMean: 82,
                  observedDayCount: 2,
                },
              ],
              trend: TREND,
            } as never),
          ),
          getMyTrainingPersonalRecords: vi.fn(() =>
            of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
          ),
          createMediaAccessBatch,
          // Who reads the client's own dashboard (T3): a coach's client unless a test says otherwise.
          getSelfProfile: vi.fn(() => of(finishedProfile())),
          ...api,
        },
      },
      { provide: TenantStore, useValue: { selectedTenantId } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: UiSheet, useValue: { open: vi.fn(() => ({ close: vi.fn() })) } },
      ...(options.providers ?? []),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ProgressDashboardView);
  if (options.clientId) fixture.componentRef.setInput('clientId', options.clientId);
  if (options.readOnly) fixture.componentRef.setInput('readOnly', true);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    createMediaAccessBatch,
    selectedTenantId,
  };
}

function twoPreviewDashboard(): ProgressDashboardContract {
  return contract({
    photos: {
      poses: [
        {
          pose: 'Front',
          photos: [
            {
              id: 'photo-1',
              photoDate: '2026-08-22',
              pose: 'Front',
              mediaAssetId: 'asset-1',
              thumbnailUrl: '/api/media/asset-1/content/thumbnail',
            },
            {
              id: 'photo-2',
              photoDate: '2026-08-21',
              pose: 'Front',
              mediaAssetId: 'asset-2',
              thumbnailUrl: '/api/media/asset-2/content/thumbnail',
            },
          ],
        },
      ],
      photoCount: '2',
      missingThumbnailCount: '0',
      previewPhotoCount: '2',
    },
  });
}

describe('progress dashboard mapping', () => {
  it('normalises every count and preserves explicit denominators', () => {
    const mapped = mapProgressDashboard(contract());

    expect(mapped.windowDayCount).toBe(83);
    expect(mapped.bodyweight.latestDisplayValue).toBe(81.5);
    expect(mapped.bodyweight.weeklyChange).toEqual({
      methodKey: 'BodyweightChangeWeeklyMean',
      methodVersion: '1.0',
      fromDate: '2026-08-05',
      firstWeekStart: '2026-08-03',
      latestWeekStart: '2026-08-17',
      displayDelta: -1,
    });
    expect(mapped.bodyweight.weeks[0]).toEqual({
      weekStart: '2026-08-17',
      displayMean: 82,
      observedDayCount: 2,
    });
    expect(mapped.measurements[0]).toMatchObject({
      measurementType: 'Waist',
      latestDisplayValue: 90,
      change: null,
      observationCount: 1,
    });

    // Both the numerator and its denominator survive, so the view can never render a bare count.
    expect(mapped.nutrition.available).toBe(true);
    expect(mapped.nutrition.context).toMatchObject({
      recentDayCount: 7,
      recentLoggedDayCount: 6,
      windowLoggedDayCount: 20,
    });

    // An unentitled section keeps its reason and carries no content to render.
    expect(mapped.training.available).toBe(false);
    expect(mapped.training.reason).toBe('Expired');
    expect(mapped.training.context).toBeNull();
    expect(mapped.isEmpty).toBe(false);
  });

  it('maps a missing thumbnail to null rather than to the original', () => {
    const mapped = mapProgressDashboard(contract());
    const photos = mapped.photos.poses[0].photos;

    expect(photos[0].thumbnailUrl).toBe('/api/media/asset-1/content/thumbnail');
    expect(photos[1].thumbnailUrl).toBeNull();
    expect(mapped.photos.missingThumbnailCount).toBe(1);
  });

  it('reports emptiness only from sections the caller may actually read', () => {
    expect(mapProgressDashboard(contract(emptySections)).isEmpty).toBe(true);

    // A readable nutrition section with activity is not empty, even though nothing else was
    // recorded, so an unavailable section is never mistaken for an absent one.
    const withNutrition = mapProgressDashboard(
      contract({
        ...emptySections,
        nutrition: {
          feature: 'Nutrition',
          availability: 'Available',
          reason: 'Granted',
          context: {
            recentFrom: '2026-08-16',
            recentToExclusive: '2026-08-23',
            recentDayCount: '7',
            recentLoggedDayCount: '3',
            recentCompletedDayCount: '1',
            windowLoggedDayCount: '3',
            windowCompletedDayCount: '1',
            lastLoggedDate: '2026-08-20',
          },
        },
      }),
    );
    expect(withNutrition.isEmpty).toBe(false);
  });
});

describe('ProgressDashboardView states', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders counts with their denominators and names why a section is unavailable', async () => {
    const host = await render(of(contract()));
    const text = host.textContent ?? '';

    expect(text).toContain('6 of 7');
    // The person counts their weigh-ins (CX45b2); a coach reads "1 of 1 days recorded" (below).
    expect(text.replace(/\s+/g, ' ')).toContain('Last weighed 22 Aug · 1 weigh-in in this period');
    expect(text).not.toContain('days recorded');
    // The unentitled training section is stated, not silently dropped.
    expect(text).toContain('This subscription has ended.');
    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(1);
    expect(host.querySelector('.photo-tile > span')?.textContent).toContain('Preview unavailable');
    expect(text).toContain('One does not explain another');
  });

  it('says when its read has answered, for what a page draws below the charts (audit UIQ-5)', async () => {
    const result = new Subject<ProgressDashboardContract>();
    const { fixture } = await renderWith(result);
    const answered = vi.fn();
    fixture.componentInstance.answered.subscribe(answered);
    expect(answered).not.toHaveBeenCalled();

    result.next(contract());
    result.complete();
    await settle(fixture);

    expect(answered).toHaveBeenCalledTimes(1);
  });

  it('ends the chart’s span on its last day, not on the window’s exclusive end (WEA-8)', async () => {
    const host = await render(of(contract()));
    expect(host.querySelector('.date-span')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '1 Jun 2026 – 22 Aug 2026',
    );
  });

  it('reads a client’s own weight in the unit they saved in Me, and offers it for a new weigh-in', async () => {
    const getMyProgressDashboard = vi.fn(() => of(contract({ displayUnit: 'Pound' })));
    const getMyProgress = vi.fn(() =>
      of({ days: [], weeks: [], trend: TREND, displayUnit: 'Pound' } as never),
    );
    await renderWith(
      of(contract({ displayUnit: 'Pound' })),
      {
        getMyProgressDashboard: getMyProgressDashboard as never,
        getMyProgress: getMyProgress as never,
      },
      { providers: [{ provide: AuthStore, useValue: { weightUnit: signal('Pound') } }] },
    );

    expect(getMyProgressDashboard).toHaveBeenCalledWith(null, null, 'Pound');
    expect(getMyProgress).toHaveBeenCalledWith('Pound', null, null);
  });

  it('keeps a coach reading a client’s progress in kilograms, whatever the coach saved', async () => {
    const getClientProgressDashboard = vi.fn(() => of(contract()));
    const getClientProgress = vi.fn(() =>
      of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
    );
    await renderWith(
      of(contract()),
      {
        getClientProgressDashboard: getClientProgressDashboard as never,
        getClientProgress: getClientProgress as never,
      },
      {
        clientId: 'client-9',
        providers: [{ provide: AuthStore, useValue: { weightUnit: signal('Pound') } }],
      },
    );

    expect(getClientProgressDashboard).toHaveBeenCalledWith('client-9', null, null);
    expect(getClientProgress).toHaveBeenCalledWith('client-9', 'Kilogram', null, null);
  });

  it('renders an empty state when nothing readable was recorded', async () => {
    const host = await render(of(contract(emptySections)), {
      getMyProgress: vi.fn(() =>
        of({
          clientProfileId: 'client-1',
          timeZoneId: 'Asia/Beirut',
          weekStartsOn: 'Monday',
          displayUnit: 'Kilogram',
          from: '2026-06-01',
          toExclusive: '2026-08-23',
          days: [],
          weeks: [],
          trend: TREND,
        } as never),
      ) as never,
    });

    expect(host.textContent).toContain('Your weight chart will appear after your first entry.');
    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(0);
  });

  it('keeps the range switch and Log weight in one row, out of the title', async () => {
    const host = await render(of(contract()));

    const toolbar = host.querySelector('.toolbar')!;
    expect(toolbar.querySelector('.range')).not.toBeNull();
    expect(toolbar.querySelector('.log-button')?.textContent?.trim()).toBe('+ Log weight');
    expect(host.querySelector('.page-head button')).toBeNull();
  });

  it('still offers Log weight when the dashboard could not be loaded', async () => {
    const host = await render(throwError(() => new Error('offline')));

    expect(host.querySelector('.toolbar .log-button')).not.toBeNull();
    expect(host.querySelector('.toolbar .range')).toBeNull();
  });

  it('surfaces a load failure instead of rendering a blank dashboard', async () => {
    const host = await render(throwError(() => new Error('offline')));

    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Your weight chart');
  });

  it('says a lost connection in the app’s words and reads the dashboard again on Try again', async () => {
    const read = vi
      .fn()
      // Angular's fetch backend: status 0 with the browser's TypeError (audit UIQ-2).
      .mockReturnValueOnce(
        throwError(
          () => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }),
        ),
      )
      .mockReturnValue(of(twoPreviewDashboard()));
    const { fixture, host } = await renderWith(of(twoPreviewDashboard()), {
      getMyProgressDashboard: read as never,
    });

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
    expect(host.textContent).not.toContain('Failed to fetch');

    press(host, 'Try again');
    await settle(fixture);

    expect(read).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('.toolbar .range')).not.toBeNull();
  });

  it('loads older weight windows for All and leaves empty days out of the entry list', async () => {
    const getMyProgress = vi.fn((_: string, from?: string) =>
      of({
        clientProfileId: 'client-1',
        timeZoneId: 'Asia/Beirut',
        weekStartsOn: 'Monday',
        displayUnit: 'Kilogram',
        from: from ?? '2026-06-01',
        toExclusive: '2026-08-23',
        days:
          from === '2025-07-01'
            ? [
                {
                  date: '2025-07-01',
                  observation: { id: 'old' },
                  displayValue: 84,
                  trendEstimate: null,
                },
              ]
            : [
                {
                  date: '2026-08-22',
                  observation: { id: 'obs-1' },
                  displayValue: 81.5,
                  trendEstimate: null,
                },
                { date: '2026-08-21', observation: null, displayValue: null, trendEstimate: null },
              ],
        weeks: [],
        trend: TREND,
      } as never),
    );
    const { host, fixture } = await renderWith(of(contract()), {
      getMyProgress: getMyProgress as never,
      getMyBodyweightSpan: vi.fn(() =>
        of({ firstDate: '2025-07-01', lastDate: '2026-08-22' }),
      ) as never,
    });

    const all = [...host.querySelectorAll<HTMLButtonElement>('.range button')].find(
      (button) => button.textContent?.trim() === 'All',
    )!;
    all.click();
    await settle(fixture);
    expect(
      [...host.querySelectorAll<HTMLButtonElement>('.range button')]
        .find((button) => button.textContent?.trim() === 'All')
        ?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(getMyProgress.mock.calls.length).toBeGreaterThan(2);
    expect(host.textContent).toContain('Showing all recorded weight entries');
    await toggleFold(fixture, host, 'All entries');
    expect(host.querySelectorAll('.all-entries li')).toHaveLength(2);
  });
});

describe('ProgressDashboardView, by who reads it (T3)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const unavailable = (nutrition: string, training = 'Expired') =>
    contract({
      nutrition: {
        feature: 'Nutrition',
        availability: 'Unavailable',
        reason: nutrition,
        context: null,
      },
      training: {
        feature: 'Training',
        availability: 'Unavailable',
        reason: training,
        context: null,
      },
    });
  const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
  const nutritionText = (host: HTMLElement) =>
    host.querySelector('.nutrition-panel .empty')?.textContent?.trim();
  const nutritionHeading = (host: HTMLElement) =>
    host.querySelector('.nutrition-panel #nutrition-heading')?.textContent?.trim();
  const trainingText = (host: HTMLElement) =>
    host.querySelector('[aria-labelledby="training-heading"] .empty')?.textContent?.trim();

  it('titles a trainee’s last panel Meal plans and says they come with Max, whatever closed them, and keeps Training’s words', async () => {
    for (const reason of ['NoEntitlement', 'Expired', 'PaymentRequired']) {
      const { host } = await renderWith(of(unavailable(reason)), {
        getSelfProfile: trainee() as never,
      });
      expect(nutritionHeading(host)).toBe('Meal plans');
      expect(nutritionText(host)).toBe('Meal plans come with Max, coached by TB Gym.');
      // The eyebrow stays, and the panel is still named by its own heading.
      expect(host.querySelector('.nutrition-panel .eyebrow')?.textContent?.trim()).toBe(
        'DAILY RHYTHM',
      );
      expect(host.querySelectorAll('.nutrition-panel h2')).toHaveLength(1);
      TestBed.resetTestingModule();
    }

    const { host } = await renderWith(of(unavailable('NoEntitlement', 'NoEntitlement')), {
      getSelfProfile: trainee() as never,
    });
    // Training's and the records' slots keep the shared sentence.
    expect(trainingText(host)).toBe('This is not part of the current plan.');
    expect(
      host.querySelector('[aria-labelledby="records-heading"] .empty')?.textContent?.trim(),
    ).toBe('This is not part of the current plan.');
  });

  it('keeps the plain panel and sentence for a trainee when the whole platform is blocked', async () => {
    const { host } = await renderWith(of(unavailable('PlatformBlocked')), {
      getSelfProfile: trainee() as never,
    });

    expect(nutritionHeading(host)).toBe('Nutrition logging');
    expect(nutritionText(host)).toBe('This section is not available.');
  });

  it('keeps today’s words for a coach’s client, a Max trainee, and while who reads is not known', async () => {
    const readers = [
      vi.fn(() => of(finishedProfile())),
      vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true }))),
      vi.fn(() => throwError(() => new Error('offline'))),
    ];
    for (const getSelfProfile of readers) {
      const { host } = await renderWith(of(unavailable('NoEntitlement')), {
        getSelfProfile: getSelfProfile as never,
      });
      expect(nutritionHeading(host)).toBe('Nutrition logging');
      expect(nutritionText(host)).toBe('This is not part of the current plan.');
      TestBed.resetTestingModule();
    }
  });

  it('keeps Nutrition logging and its days for a trainee whose plan holds meals', async () => {
    const { host } = await renderWith(of(contract()), {
      getSelfProfile: trainee() as never,
    });

    expect(nutritionHeading(host)).toBe('Nutrition logging');
    expect(nutritionText(host)).toBeUndefined();
    expect(host.querySelector('.nutrition-panel')?.textContent).toContain(
      '6 of 7 days logged recently',
    );
    expect(host.textContent).not.toContain('Meal plans come with Max');
  });

  it('asks who reads once on arrival, never again on a range tap', async () => {
    const getSelfProfile = trainee();
    const { fixture, host } = await renderWith(of(unavailable('NoEntitlement')), {
      getSelfProfile: getSelfProfile as never,
    });
    const weeks = [...host.querySelectorAll<HTMLButtonElement>('.range button')].find(
      (button) => button.textContent?.trim() === '4 w',
    )!;
    weeks.click();
    await settle(fixture);

    expect(getSelfProfile).toHaveBeenCalledTimes(1);
    expect(nutritionHeading(host)).toBe('Meal plans');
    expect(nutritionText(host)).toBe('Meal plans come with Max, coached by TB Gym.');
  });

  it('never asks on a coach’s read, whose panel keeps Nutrition logging', async () => {
    const getSelfProfile = trainee();
    const { host } = await renderWith(
      of(unavailable('NoEntitlement')),
      {
        getClientProgressDashboard: vi.fn(() => of(unavailable('NoEntitlement'))) as never,
        getClientProgress: vi.fn(() => of({ days: [], weeks: [], trend: TREND } as never)) as never,
        getClientTrainingPersonalRecords: vi.fn(() =>
          of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
        ) as never,
        getSelfProfile: getSelfProfile as never,
      },
      { clientId: 'client-9' },
    );

    expect(getSelfProfile).not.toHaveBeenCalled();
    expect(nutritionHeading(host)).toBe('Nutrition logging');
    expect(nutritionText(host)).toBe('This is not part of the current plan.');
  });
});

/**
 * A thumbnail path is not a public URL. The content route needs a short-lived, path-scoped grant
 * cookie, and the dashboard used to bind the paths straight to `img.src` without ever asking for
 * one — so on a fresh session every tile was a refused request.
 */
describe('ProgressDashboardView media grants', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('requests one bounded batch of grants for exactly the assets it will display', async () => {
    const { host, createMediaAccessBatch } = await renderWith(of(contract()));

    // One request, not one per tile, and only the photo that actually has a rendition.
    expect(createMediaAccessBatch).toHaveBeenCalledOnce();
    expect(createMediaAccessBatch).toHaveBeenCalledWith(['asset-1']);
    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(1);
  });

  it('binds every preview only when every exact asset grant is returned', async () => {
    const dashboard = twoPreviewDashboard();
    const { host, fixture } = await renderWith(of(dashboard));

    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(2);
    const slider = host.querySelector<HTMLInputElement>('app-photo-compare input[type="range"]')!;
    expect(slider).not.toBeNull();
    slider.value = '25';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    expect(host.querySelector<HTMLElement>('app-photo-compare .after')?.style.clipPath).toBe(
      'inset(0 0 0 25%)',
    );
  });

  it('puts the older photo on the before side of the slider and the newer on the after', async () => {
    // The server sends a pose's previews oldest first (21 then 22 August).
    const dashboard = contract({
      photos: {
        poses: [
          {
            pose: 'Front',
            photos: [
              {
                id: 'photo-2',
                photoDate: '2026-08-21',
                pose: 'Front',
                mediaAssetId: 'asset-2',
                thumbnailUrl: '/api/media/asset-2/content/thumbnail',
              },
              {
                id: 'photo-1',
                photoDate: '2026-08-22',
                pose: 'Front',
                mediaAssetId: 'asset-1',
                thumbnailUrl: '/api/media/asset-1/content/thumbnail',
              },
            ],
          },
        ],
        photoCount: '2',
        missingThumbnailCount: '0',
        previewPhotoCount: '2',
      },
    });
    const { host } = await renderWith(of(dashboard));

    const images = Array.from(host.querySelectorAll<HTMLImageElement>('app-photo-compare img'));
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      '/api/media/asset-2/content/thumbnail',
      '/api/media/asset-1/content/thumbnail',
    ]);
    const dates = host.querySelectorAll('app-photo-compare .control span');
    expect(Array.from(dates).map((date) => date.textContent)).toEqual([
      '21 Aug 2026',
      '22 Aug 2026',
    ]);
  });

  it('binds only the asset ids present in a partial batch response', async () => {
    const dashboard = twoPreviewDashboard();
    const host = await render(of(dashboard), {
      createMediaAccessBatch: vi.fn(() => of({ items: [{ assetId: 'asset-2' }] })) as never,
    });

    const images = [...host.querySelectorAll<HTMLImageElement>('.photo-tile img')];
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute('src')).toContain('asset-2');
    expect(host.querySelectorAll('.photo-tile > span')).toHaveLength(1);
  });

  it('binds no preview after an empty successful batch response', async () => {
    const host = await render(of(twoPreviewDashboard()), {
      createMediaAccessBatch: vi.fn(() => of({ items: [] })) as never,
    });

    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(0);
    expect(host.querySelectorAll('.photo-tile > span')).toHaveLength(2);
  });

  it('does not ask for grants when there is nothing to preview', async () => {
    const { createMediaAccessBatch } = await renderWith(of(contract(emptySections)));

    expect(createMediaAccessBatch).not.toHaveBeenCalled();
  });

  /**
   * Without a grant the browser would request bytes it cannot have and draw a broken tile. The
   * figures are still worth showing, so the dashboard renders and the previews say so instead.
   */
  it('leaves previews unbound rather than requesting bytes it has no grant for', async () => {
    const { host } = await renderWith(of(contract()), {
      createMediaAccessBatch: vi.fn(() => throwError(() => new Error('denied'))) as never,
    });

    expect(host.querySelectorAll('.photo-tile img')).toHaveLength(0);
    expect(host.textContent).toContain('Preview unavailable');
    // The rest of the dashboard is unaffected: a missing preview is not a failed dashboard.
    expect(host.textContent).toContain('6 of 7');
  });

  it('ignores a grant response that resolves after the workspace has reloaded', async () => {
    const oldGrant = new Subject<{ items: { assetId: string }[] }>();
    const current = contract({
      photos: {
        poses: [
          {
            pose: 'Side',
            photos: [
              {
                id: 'photo-current',
                photoDate: '2026-08-22',
                pose: 'Side',
                mediaAssetId: 'asset-current',
                thumbnailUrl: '/api/media/asset-current/content/thumbnail',
              },
            ],
          },
        ],
        photoCount: '1',
        missingThumbnailCount: '0',
        previewPhotoCount: '1',
      },
    });
    const getDashboard = vi
      .fn()
      .mockReturnValueOnce(of(contract()))
      .mockReturnValueOnce(of(current));
    const createMediaAccessBatch = vi
      .fn()
      .mockReturnValueOnce(oldGrant)
      .mockReturnValueOnce(of({ items: [{ assetId: 'asset-current' }] }));
    const rendered = await renderWith(of(current), {
      getMyProgressDashboard: getDashboard as never,
      createMediaAccessBatch: createMediaAccessBatch as never,
    });

    rendered.selectedTenantId.set('tenant-2');
    await settle(rendered.fixture);
    oldGrant.next({ items: [{ assetId: 'asset-1' }] });
    oldGrant.complete();
    await settle(rendered.fixture);

    const images = [...rendered.host.querySelectorAll<HTMLImageElement>('.photo-tile img')];
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute('src')).toContain('asset-current');
    expect(rendered.host.textContent).toContain('Side');
  });

  it('says how many photos the bounded preview left out', async () => {
    const host = await render(
      of(
        contract({
          photos: {
            poses: [
              {
                pose: 'Front',
                photos: [
                  {
                    id: 'photo-1',
                    photoDate: '2026-08-22',
                    pose: 'Front',
                    mediaAssetId: 'asset-1',
                    thumbnailUrl: '/api/media/asset-1/content/thumbnail',
                  },
                ],
              },
            ],
            // 23 in the window, 1 previewed: the difference is stated rather than a truncated
            // strip being presented as the whole period.
            photoCount: '23',
            missingThumbnailCount: '0',
            previewPhotoCount: '1',
          },
        }),
      ),
    );

    expect(host.textContent).toContain('Showing 1 of 23 photos');
  });

  it('names only the assets that carry a rendition', () => {
    expect(previewAssetIds(mapProgressDashboard(contract()))).toEqual(['asset-1']);
    expect(previewAssetIds(mapProgressDashboard(contract(emptySections)))).toEqual([]);
  });
});

describe('ProgressDashboardView logging', () => {
  const answerRead = () => of(contract());

  afterEach(() => TestBed.resetTestingModule());

  it('opens the one Log weight sheet every entries screen uses, in the unit saved in Me', async () => {
    const open = vi.fn(() => ({ close: vi.fn(), closed: new Subject<unknown>() }));
    const { fixture, host } = await renderWith(
      answerRead(),
      {},
      {
        providers: [
          { provide: AuthStore, useValue: { weightUnit: signal('Pound') } },
          { provide: UiSheet, useValue: { open } },
        ],
      },
    );

    host.querySelector<HTMLButtonElement>('.log-button')!.click();
    await settle(fixture);

    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0] as unknown as [unknown, { title: string }])[1].title).toBe(
      'Log weight',
    );
  });

  it('sends the measurements and photos panels to their own tab of the entries page', async () => {
    const { fixture, host } = await renderWith(answerRead());

    const link = (words: string) =>
      Array.from(host.querySelectorAll('a')).find((item) => item.textContent?.trim() === words);
    expect(link('Manage')?.getAttribute('href')).toBe('/progress?tab=measurements');
    expect(link('View all')?.getAttribute('href')).toBe('/progress?tab=photos');
    await toggleFold(fixture, host, 'All entries');
    expect(link('Open the full entry history and corrections')?.getAttribute('href')).toBe(
      '/progress',
    );
  });

  it('offers a coach no way to log here: they record through the client’s entries', async () => {
    const { host } = await renderWith(answerRead(), {}, { clientId: 'client-9' });

    expect(host.querySelector('.log-button')).toBeNull();
  });

  it('offers the client a before and after once a pose has photos on two days (R6.1b)', async () => {
    const open = vi.fn(() => ({ close: vi.fn(), closed: new Subject<unknown>() }));
    const { fixture, host } = await renderWith(
      of(contract()),
      {},
      { providers: [{ provide: UiSheet, useValue: { open } }] },
    );

    const share = host.querySelector<HTMLButtonElement>('[data-before-after]');
    expect(share?.textContent?.trim()).toBe('Share a before and after');
    share!.click();
    await settle(fixture);
    expect((open.mock.calls[0] as unknown as [unknown, { title: string }])[1].title).toBe(
      'Before and after',
    );
  });

  it('offers no before and after with one photo of a pose, nor to a coach', async () => {
    const single = await render(
      of(
        contract({
          photos: {
            poses: [
              {
                pose: 'Front',
                photos: [
                  {
                    id: 'photo-1',
                    photoDate: '2026-08-22',
                    pose: 'Front',
                    mediaAssetId: 'asset-1',
                    thumbnailUrl: null,
                  },
                ],
              },
            ],
            photoCount: '1',
            missingThumbnailCount: '1',
            previewPhotoCount: '1',
          },
        }),
      ),
    );
    expect(single.querySelector('[data-before-after]')).toBeNull();
    TestBed.resetTestingModule();

    // Only the client makes one (M9); a coach reading the same photos is offered nothing.
    const { host } = await renderWith(
      of(contract()),
      {
        getClientProgressDashboard: vi.fn(() => of(contract())) as never,
        getClientProgress: vi.fn(() =>
          of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
        ) as never,
        getClientTrainingPersonalRecords: vi.fn(() =>
          of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
        ) as never,
      },
      { clientId: 'client-9' },
    );
    expect(host.querySelectorAll('.photo-tile')).toHaveLength(2);
    expect(host.querySelector('[data-before-after]')).toBeNull();
  });
});

describe('where a coach’s client started (critique B6)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const START = {
    starts: [
      {
        clientProfileId: 'client-0',
        kind: 'Started',
        measurementDate: '2025-10-15',
        valueKilograms: '97.4',
        displayValue: '97.4',
      },
      {
        clientProfileId: 'client-9',
        kind: 'CameBack',
        measurementDate: '2026-03-03',
        valueKilograms: '99',
        displayValue: '99',
      },
    ],
    sinceStart: {
      methodKey: 'BodyweightSinceStartWeeklyMean',
      methodVersion: '1.0',
      startWeekStart: '2025-10-13',
      startWeekMeanKilograms: '97.4',
      startWeekObservedDayCount: '1',
      latestWeekStart: '2026-08-17',
      latestWeekMeanKilograms: '92.1',
      latestWeekObservedDayCount: '2',
      deltaKilograms: '-5.3',
      displayDelta: '-5.3',
      percent: '-5.4',
    },
    current: {
      id: 'start-9',
      clientProfileId: 'client-9',
      measurementDate: '2026-03-03',
      valueKilograms: '99',
      enteredValue: '99',
      enteredUnit: 'Kilogram',
      origin: 'Intake',
      version: '4',
      corrections: [],
    },
  };

  function coachDashboard() {
    const base = contract();
    return {
      ...base,
      bodyweight: { ...(base.bodyweight as object), start: START },
    } as unknown as ProgressDashboardContract;
  }

  const coachApi = () => ({
    getClientProgressDashboard: vi.fn(() => of(coachDashboard())) as never,
    getClientProgress: vi.fn(() =>
      of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
    ) as never,
    getClientTrainingPersonalRecords: vi.fn(() =>
      of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
    ) as never,
  });

  const lines = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('[data-start] li')).map((item) =>
      (item.textContent ?? '').trim(),
    );

  it('names the first start, each comeback and the change since, and offers to correct the start', async () => {
    const open = vi.fn(() => ({ close: vi.fn(), closed: new Subject<unknown>() }));
    const { fixture, host } = await renderWith(of(coachDashboard()), coachApi(), {
      clientId: 'client-9',
      providers: [{ provide: UiSheet, useValue: { open } }],
    });

    expect(lines(host)).toEqual([
      'Started at 97.4 kg · Wed 15 Oct 2025',
      'Came back at 99.0 kg · Tue 3 Mar 2026',
    ]);
    expect(query(host, '.since-start').textContent?.trim()).toBe('Since start −5.3 kg (−5.4%)');

    // The sheets write for this client: the coach's correction goes to their start.
    const sheets = fixture.debugElement.query(By.directive(EntrySheets)).componentInstance;
    expect((sheets as EntrySheets).clientId()).toBe('client-9');
    press(host, 'Correct start');
    await settle(fixture);
    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0] as unknown as [unknown, { title: string }])[1].title).toBe(
      'Correct the starting weight',
    );
  });

  it('says the same change beside the weight when the chart begins at the start (critique B16)', async () => {
    const days = [
      { date: '2026-08-05', displayValue: 83, trendEstimate: null, observation: { id: 'a' } },
      { date: '2026-08-22', displayValue: 81.5, trendEstimate: null, observation: { id: 'b' } },
    ];
    const dashboard = contract();
    const withStart = {
      ...dashboard,
      bodyweight: {
        ...(dashboard.bodyweight as object),
        start: START,
        weeklyChange: { ...WEEKLY_CHANGE, deltaKilograms: '-5.3', displayDelta: '-5.3' },
      },
    } as unknown as ProgressDashboardContract;
    const api = {
      ...coachApi(),
      getClientProgressDashboard: vi.fn(() => of(withStart)) as never,
      getClientProgress: vi.fn(() =>
        of({ days, weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
      ) as never,
    };
    const { host } = await renderWith(of(withStart), api, { clientId: 'client-9' });

    expect(query(host, '.delta').textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '↓ 5.3 kg since 5 Aug',
    );
    expect(query(host, '.since-start').textContent?.trim()).toBe('Since start −5.3 kg (−5.4%)');
  });

  it('shows a former client’s start but offers no correction (ADR 0027)', async () => {
    const { host } = await renderWith(of(coachDashboard()), coachApi(), {
      clientId: 'client-9',
      readOnly: true,
    });

    expect(lines(host)).toHaveLength(2);
    expect(
      Array.from(host.querySelectorAll('button')).some((item) =>
        item.textContent?.includes('Correct start'),
      ),
    ).toBe(false);
  });

  it('shows the client nothing of it on their own page', async () => {
    const host = await render(of(coachDashboard()));

    expect(host.querySelector('[data-start]')).toBeNull();
  });
});

/**
 * Progress draws itself (motion plan W13): once the first read is on screen the weight counts up to
 * the page's own string and the charts draw in; a range tap afterwards fades the charts in and
 * draws nothing twice.
 */
describe('ProgressDashboardView draws itself (W13)', () => {
  const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));
  const names = () =>
    (animate.mock.contexts as Element[]).map((element) => element.tagName.toLowerCase());

  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
  });

  afterEach(() => {
    animate.mockClear();
    delete (Element.prototype as { animate?: unknown }).animate;
    TestBed.resetTestingModule();
  });

  it('counts the weight up once the read has drawn, and only fades a range tap in', async () => {
    const motion = fakeMotion({ allowed: true });
    const { host, fixture } = await renderWith(
      of(contract()),
      {},
      {
        providers: [provideFakeMotion(motion)],
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(fixture);

    expect(motion.allowed).toHaveBeenCalledWith('W13');
    expect(motion.countUp).toHaveBeenCalledTimes(1);
    const [figure, to, format, options] = (
      motion.countUp.mock.calls as unknown as [
        Element,
        number,
        (value: number) => string,
        Record<string, unknown>,
      ][]
    )[0];
    expect(figure).toBe(query(host, '.weight-figure [data-figure]'));
    expect(figure.textContent).toBe('81.5');
    expect(to).toBe(81.5);
    // Values on the way keep the figure's decimals and the page's locale.
    expect(format(40.333)).toBe('40.3');
    expect(options).toEqual({ moment: 'W13', duration: 1100 });
    // The chart's dots and area draw in with the line; nothing fades yet.
    expect(names()).toContain('i');
    expect(names()).not.toContain('app-trend-chart');

    animate.mockClear();
    press(host, '4 w');
    await settle(fixture);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(fixture);

    expect(motion.countUp).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['app-trend-chart']);
    const [keyframes, timing] = (
      animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][]
    )[0];
    expect(keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(timing.duration).toBe(200);
  });

  it('draws nothing where motion is not allowed, the weight standing as rendered', async () => {
    const motion = fakeMotion();
    const { host, fixture } = await renderWith(
      of(contract()),
      {},
      {
        providers: [provideFakeMotion(motion)],
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(fixture);

    expect(motion.countUp).not.toHaveBeenCalled();
    expect(animate).not.toHaveBeenCalled();
    expect(query(host, '.weight-figure [data-figure]').textContent).toBe('81.5');
  });
});

/**
 * Notes plan N9b5: a Free trainee's Progress reaches back the house's window (PRG-015), which the page says in one
 * sentence; with nothing planned, the training part counts the workouts of one's own they finished (TRN-033).
 */
describe('Free’s reach and workouts of one’s own (notes plan N9b5)', () => {
  const REACH = {
    methodKey: 'FreeProgressReach',
    methodVersion: '1.0',
    windowDays: '90',
    earliestShown: '2026-05-25',
  };
  const ownTraining = (overrides: Record<string, unknown> = {}) => ({
    feature: 'Training',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentFrom: '2026-08-16',
      recentToExclusive: '2026-08-23',
      recentDayCount: '7',
      recentScheduledSessionCount: '0',
      recentCompletedWorkoutCount: '0',
      windowScheduledSessionCount: '0',
      windowCompletedWorkoutCount: '0',
      windowInProgressWorkoutCount: '0',
      lastCompletedDate: null,
      ownWorkoutsCounted: true,
      recentOwnCompletedWorkoutCount: '2',
      windowOwnCompletedWorkoutCount: '9',
      lastOwnCompletedDate: '2026-08-22',
      ...overrides,
    },
  });
  const textOf = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('maps the reach and the counts of one’s own, and none of either when the server sends none', () => {
    const mapped = mapProgressDashboard(contract({ reach: REACH, training: ownTraining() }));
    expect(mapped.reach).toEqual({ windowDays: 90, earliestShown: '2026-05-25' });
    expect(mapped.training.context).toMatchObject({
      ownWorkoutsCounted: true,
      recentOwnCompletedWorkoutCount: 2,
      windowOwnCompletedWorkoutCount: 9,
      lastOwnCompletedDate: '2026-08-22',
    });
    // An older server, or a coach's client: no reach and nothing of one's own counted.
    const plain = mapProgressDashboard(contract());
    expect(plain.reach).toBeNull();
    expect(
      mapProgressDashboard(contract({ training: ownTraining({ ownWorkoutsCounted: undefined }) }))
        .training.context,
    ).toMatchObject({ ownWorkoutsCounted: false });
  });

  it('says how far back Progress reaches on Free, under every range it offers, and links to Membership', async () => {
    const { fixture, host } = await renderWith(of(contract({ reach: REACH })), {
      getMyBodyweightSpan: vi.fn(() =>
        of({ firstDate: '2026-06-01', lastDate: '2026-08-22', reach: REACH }),
      ) as never,
    });

    expect(textOf(host.querySelector('[data-reach]'))).toBe(
      'On Free, Progress shows your last 90 days. Everything you log is kept, and all of it shows here again on a paid plan. See Membership.',
    );
    // The sentence's end is the way to a paid plan (T6, V9).
    const link = host.querySelector<HTMLAnchorElement>('[data-reach] a[data-my-plan]')!;
    expect(textOf(link)).toBe('Membership');
    expect(link.getAttribute('href')).toBe('/plan');
    press(host, 'All');
    await settle(fixture);
    expect(host.querySelector('[data-reach]')).not.toBeNull();
    // Under All the sentence stands where "Showing all recorded weight entries" would be untrue.
    expect(host.textContent).not.toContain('Showing all recorded weight entries');
  });

  it('says one day as today alone', async () => {
    const host = await render(of(contract({ reach: { ...REACH, windowDays: '1' } })));
    expect(textOf(host.querySelector('[data-reach]'))).toContain(
      'On Free, Progress shows today alone.',
    );
  });

  it('offers only the ranges its reach covers, and no switch with fewer than two (T6, V9)', async () => {
    const shown = async (windowDays: string) => {
      const { host } = await renderWith(of(contract({ reach: { ...REACH, windowDays } })));
      const group = host.querySelector('.toolbar .range');
      const ranges = group ? [...group.querySelectorAll('button')].map(textOf) : [];
      // Log weight keeps its place in the toolbar with or without the switch.
      const logWeight = host.querySelector('.toolbar .log-button') !== null;
      TestBed.resetTestingModule();
      return { ranges, logWeight };
    };

    expect(await shown('1')).toEqual({ ranges: [], logWeight: true });
    // The review's 30 days: 4 w fits, 12 w and All would show the same 30 days under their names.
    expect(await shown('30')).toEqual({ ranges: [], logWeight: true });
    expect(await shown('84')).toEqual({ ranges: ['4 w', '12 w'], logWeight: true });
    expect(await shown('90')).toEqual({ ranges: ['4 w', '12 w', 'All'], logWeight: true });
  });

  it('keeps every range on a coach’s read, whatever reach the answer names', async () => {
    const api = {
      getClientProgressDashboard: vi.fn(() =>
        of(contract({ reach: { ...REACH, windowDays: '30' } })),
      ) as never,
      getClientProgress: vi.fn(() =>
        of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
      ) as never,
      getClientTrainingPersonalRecords: vi.fn(() =>
        of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
      ) as never,
    };
    const { host } = await renderWith(of(contract()), api, { clientId: 'client-9' });

    expect([...host.querySelectorAll('.toolbar .range button')].map(textOf)).toEqual([
      '4 w',
      '12 w',
      'All',
    ]);
  });

  it('falls back to 12 w, asking nothing more, when the reach no longer covers the range pressed', async () => {
    const dashboard = vi
      .fn()
      .mockReturnValueOnce(of(contract({ reach: REACH })))
      .mockReturnValue(of(contract({ reach: { ...REACH, windowDays: '30' } })));
    const span = vi.fn(() => of({ firstDate: '2026-06-01', lastDate: '2026-08-22', reach: REACH }));
    const { fixture, host } = await renderWith(of(contract()), {
      getMyProgressDashboard: dashboard as never,
      getMyBodyweightSpan: span as never,
    });

    press(host, 'All');
    await settle(fixture);

    expect(dashboard).toHaveBeenCalledTimes(2);
    // The read under All already showed the whole 30 days; 12 w names them without another read.
    expect(span).not.toHaveBeenCalled();
    expect((fixture.componentInstance as unknown as { range(): string }).range()).toBe('12w');
    expect(host.querySelector('.toolbar .range')).toBeNull();
    expect(host.querySelector('[data-year-note]')).toBeNull();
  });

  it('falls back from 4 w once no switch is left, reading the whole reach again, as 4 w held 28 days', async () => {
    const dashboard = vi
      .fn()
      .mockReturnValueOnce(of(contract()))
      .mockReturnValue(of(contract({ reach: { ...REACH, windowDays: '30' } })));
    const { fixture, host } = await renderWith(of(contract()), {
      getMyProgressDashboard: dashboard as never,
    });

    // 4 w pressed on a paid plan; the next read finds Free's 30 days, which offer 4 w alone.
    press(host, '4 w');
    await settle(fixture);

    expect(dashboard).toHaveBeenCalledTimes(3);
    const [from, to] = dashboard.mock.calls[2] as [string, string];
    expect(Date.parse(to) - Date.parse(from)).toBe(84 * 86_400_000);
    expect((fixture.componentInstance as unknown as { range(): string }).range()).toBe('12w');
    expect(host.querySelector('.toolbar .range')).toBeNull();
    expect(textOf(host.querySelector('[data-reach]'))).toContain('your last 30 days');
  });

  it('keeps the All note when nothing limits Progress', async () => {
    const { fixture, host } = await renderWith(of(contract()), {
      getMyBodyweightSpan: vi.fn(() =>
        of({ firstDate: '2026-06-01', lastDate: '2026-08-22' }),
      ) as never,
    });
    expect(host.querySelector('[data-reach]')).toBeNull();
    press(host, 'All');
    await settle(fixture);
    expect(host.textContent).toContain('Showing all recorded weight entries');
  });

  it('never shows the sentence on a coach’s read', async () => {
    const api = {
      getClientProgressDashboard: vi.fn(() => of(contract({ reach: REACH }))) as never,
      getClientProgress: vi.fn(() =>
        of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
      ) as never,
      getClientTrainingPersonalRecords: vi.fn(() =>
        of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
      ) as never,
    };
    const { host } = await renderWith(of(contract({ reach: REACH })), api, {
      clientId: 'client-9',
    });
    expect(host.querySelector('[data-reach]')).toBeNull();
  });

  it('counts the workouts a trainee with no program finished, never against a plan', async () => {
    const host = await render(of(contract({ training: ownTraining() })));
    const own = host.querySelector('[data-own-workouts]');

    expect(textOf(own)).toBe(
      '2 workouts finished in the last 7 days 9 workouts finished in this period',
    );
    expect(host.querySelector('app-bar-chart')).toBeNull();
  });

  it('says one workout in the singular', async () => {
    const host = await render(
      of(
        contract({
          training: ownTraining({
            recentOwnCompletedWorkoutCount: '1',
            windowOwnCompletedWorkoutCount: '1',
          }),
        }),
      ),
    );
    expect(textOf(host.querySelector('[data-own-workouts]'))).toBe(
      '1 workout finished in the last 7 days 1 workout finished in this period',
    );
  });

  it('says plainly where finished workouts will be counted while there are none', async () => {
    const host = await render(
      of(
        contract({
          training: ownTraining({
            recentOwnCompletedWorkoutCount: '0',
            windowOwnCompletedWorkoutCount: '0',
          }),
        }),
      ),
    );
    expect(textOf(host.querySelector('[data-own-workouts]'))).toBe(
      'Workouts you finish are counted here.',
    );
  });

  it('keeps done of planned when sessions are planned, and adds the workouts of one’s own beside it', async () => {
    const host = await render(
      of(
        contract({
          training: ownTraining({
            recentScheduledSessionCount: '3',
            windowScheduledSessionCount: '12',
            windowCompletedWorkoutCount: '10',
          }),
        }),
      ),
    );
    expect(host.querySelector('app-bar-chart')).not.toBeNull();
    expect(textOf(host.querySelector('[data-own-workouts]'))).toBe(
      'Also 9 workouts of your own in this period',
    );
  });

  const coachApi = (dashboard: ProgressDashboardContract) => ({
    getClientProgressDashboard: vi.fn(() => of(dashboard)) as never,
    getClientProgress: vi.fn(() =>
      of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
    ) as never,
    getClientTrainingPersonalRecords: vi.fn(() =>
      of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
    ) as never,
  });

  it('tells the house’s coach a trainee finished no workouts, in their words', async () => {
    const dashboard = contract({
      training: ownTraining({
        recentOwnCompletedWorkoutCount: '0',
        windowOwnCompletedWorkoutCount: '0',
      }),
    });
    const { host } = await renderWith(of(dashboard), coachApi(dashboard), { clientId: 'client-9' });
    const own = host.querySelector('[data-own-workouts]');
    expect(textOf(own)).toMatch(/has finished no workouts in this period.$/);
    expect(own?.getAttribute('dir')).toBe('auto');
  });

  it('tells the house’s coach a coached client’s own workouts beside the planned ones', async () => {
    const dashboard = contract({
      training: ownTraining({
        recentScheduledSessionCount: '3',
        windowScheduledSessionCount: '12',
      }),
    });
    const { host } = await renderWith(of(dashboard), coachApi(dashboard), { clientId: 'client-9' });
    expect(textOf(host.querySelector('[data-own-workouts]'))).toBe(
      'Also 9 workouts of their own in this period',
    );
  });

  it('says the other sections keep their year under All when the window is longer', async () => {
    const reach = { ...REACH, windowDays: '730' };
    const { fixture, host } = await renderWith(of(contract({ reach })), {
      getMyBodyweightSpan: vi.fn(() =>
        of({ firstDate: '2026-06-01', lastDate: '2026-08-22', reach }),
      ) as never,
    });
    expect(host.querySelector('[data-year-note]')).toBeNull();
    press(host, 'All');
    await settle(fixture);
    expect(textOf(host.querySelector('[data-reach]'))).toContain('your last 730 days');
    expect(textOf(host.querySelector('[data-year-note]'))).toBe(
      'The other sections show the latest 12 months.',
    );
  });

  it('never says a first entry is still to come while older weigh-ins are kept past the reach', async () => {
    const host = await render(of(contract({ ...emptySections, reach: REACH })), {
      getMyProgress: vi.fn(() =>
        of({
          from: '2026-05-25',
          toExclusive: '2026-08-23',
          days: [],
          weeks: [],
          trend: TREND,
          displayUnit: 'Kilogram',
        } as never),
      ) as never,
    });
    expect(textOf(host.querySelector('[data-reach-empty]'))).toBe(
      'No weigh-ins in your last 90 days.',
    );
    expect(host.textContent).not.toContain('after your first entry');
  });

  it('keeps a coach’s client with nothing planned on done of planned, as before', async () => {
    const host = await render(
      of(
        contract({
          training: ownTraining({
            ownWorkoutsCounted: false,
            recentOwnCompletedWorkoutCount: '0',
            windowOwnCompletedWorkoutCount: '0',
          }),
        }),
      ),
    );
    expect(host.querySelector('app-bar-chart')).not.toBeNull();
    expect(host.querySelector('[data-own-workouts]')).toBeNull();
  });
});

describe('ProgressDashboardView, records by strength (T12b)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const training = {
    feature: 'Training',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentFrom: '2026-08-16',
      recentToExclusive: '2026-08-23',
      recentDayCount: '7',
      recentScheduledSessionCount: '1',
      recentCompletedWorkoutCount: '1',
      windowScheduledSessionCount: '1',
      windowCompletedWorkoutCount: '1',
      windowInProgressWorkoutCount: '0',
      lastCompletedDate: '2026-08-15',
    },
  };
  /** The owner example after 100 kg × 10: 110 × 15 is the PR, 120 × 5 the heaviest weight; push-ups most reps. */
  const items = (estimatedMax: string | null) => [
    {
      exerciseId: 'squat',
      exerciseName: 'Back squat',
      kind: 'StrongestSet',
      date: '2026-08-15',
      repetitions: 15,
      load: '110.000',
      unit: 'Kilogram',
      estimatedMax,
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
    },
    {
      exerciseId: 'squat',
      exerciseName: 'Back squat',
      kind: 'HeaviestWeight',
      date: '2026-08-16',
      repetitions: 5,
      load: '120.000',
      unit: 'Kilogram',
      estimatedMax: null,
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
    },
    {
      exerciseId: 'push-up',
      exerciseName: 'Push-up',
      kind: 'MostReps',
      date: '2026-08-17',
      repetitions: 15,
      load: null,
      unit: null,
      estimatedMax: null,
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
    },
  ];
  const records = (estimatedMax: string | null) =>
    of({ isAllowed: true, accessReason: 'Granted', items: items(estimatedMax) } as never);
  /** What a sighted reader takes in, without the words written for a screen reader alone. */
  const seen = (element: Element | null) => {
    if (!element) return '';
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('.tb-visually-hidden').forEach((node) => node.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  };

  it('lists each exercise once, by kind, and the estimate under a PR when the server sends it', async () => {
    const host = await render(of(contract({ training })), {
      getMyTrainingPersonalRecords: vi.fn(() => records('165.000')) as never,
    });

    const exercises = [...host.querySelectorAll('.record-list > li')];
    expect(exercises.map((exercise) => seen(exercise.querySelector('.record-lift')))).toEqual([
      'Back squat',
      'Push-up',
    ]);
    expect([...exercises[0].querySelectorAll('.record-lines > li')].map(seen)).toEqual([
      'PR · 110 kg × 15 · Sat 15 Aug about 165 kg estimated max',
      'Heaviest weight · 120 kg × 5 · Sun 16 Aug',
    ]);
    // No weight was lifted: a count, never "0 kg".
    expect(seen(exercises[1].querySelector('.record-lines > li'))).toBe(
      'Most reps · 15 · Mon 17 Aug',
    );
    expect(exercises[0].querySelector('.record-line')?.textContent).toContain('Personal record');
  });

  it('shows the marks and no number to a trainee the server sends none (Free)', async () => {
    const host = await render(of(contract({ training })), {
      getMyTrainingPersonalRecords: vi.fn(() => records(null)) as never,
    });

    expect(seen(host.querySelector('.record-lines > li'))).toBe('PR · 110 kg × 15 · Sat 15 Aug');
    expect(host.querySelector('.record-estimate')).toBeNull();
  });

  it('opens what a record is from the ⓘ beside Personal records, by keyboard, and closes it', async () => {
    const { fixture, host } = await renderWith(of(contract({ training })), {
      getMyTrainingPersonalRecords: vi.fn(() => records(null)) as never,
    });

    const heading = query<HTMLElement>(host, '#records-heading');
    expect(seen(heading)).toBe('Personal records');
    const toggle = query<HTMLButtonElement>(host, 'button.records-about-toggle');
    // Beside the heading, never inside it, so the heading keeps its name.
    expect(heading.contains(toggle)).toBe(false);
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.getAttribute('aria-label')).toBe('What a personal record is');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('#records-about')).toBeNull();

    toggle.click();
    await settle(fixture);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe('records-about');
    expect(seen(host.querySelector('#records-about'))).toBe(
      'PR is your strongest set so far on an exercise. Sets are compared by an estimate of the most ' +
        'you could lift once: weight × (1 + reps ÷ 30). So 110 kg × 15 beats 120 kg × 5. Heaviest ' +
        'weight is the most weight you have lifted for at least one rep. Your first workout with an ' +
        'exercise sets your starting line.',
    );

    toggle.click();
    await settle(fixture);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('#records-about')).toBeNull();
  });

  it('shows a coach the same marks and number, under Strength records, with no ⓘ', async () => {
    const { host } = await renderWith(
      of(contract({ training })),
      {
        getClientProgressDashboard: vi.fn(() => of(contract({ training }))) as never,
        getClientProgress: vi.fn(() => of({ days: [], weeks: [], trend: TREND } as never)) as never,
        getClientTrainingPersonalRecords: vi.fn(() => records('165.000')) as never,
      },
      { clientId: 'client-9' },
    );

    expect(seen(query(host, '#records-heading'))).toBe('Strength records');
    expect(host.querySelector('button.records-about-toggle')).toBeNull();
    expect(seen(host.querySelector('.record-lines > li'))).toBe(
      'PR · 110 kg × 15 · Sat 15 Aug about 165 kg estimated max',
    );
  });
});

/**
 * Trainee fix plan CX45b2: a body weight to one decimal wherever Progress shows it, the person's weigh-ins counted
 * plainly (a coach keeps how many days of the period were recorded), and All entries' days as the app writes a day.
 */
describe('ProgressDashboardView, weights, weigh-ins and days (CX45b2)', () => {
  const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));

  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
  });

  afterEach(() => {
    animate.mockClear();
    delete (Element.prototype as { animate?: unknown }).animate;
    TestBed.resetTestingModule();
  });

  /** 172 lb read in kg is 78.018 (`BodyweightUnitConverter`); the others are typed in kg. */
  function progressOf(days: { date: string; value: number }[]) {
    return of({
      clientProfileId: 'client-1',
      timeZoneId: 'Asia/Beirut',
      weekStartsOn: 'Monday',
      displayUnit: 'Kilogram',
      from: '2026-06-01',
      toExclusive: '2026-08-23',
      days: days.map((day, index) => ({
        date: day.date,
        observation: { id: `obs-${index}` },
        displayValue: day.value,
        trendEstimate: day.value,
      })),
      weeks: [],
      trend: TREND,
    } as never);
  }
  const context = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('.context'))
      .map((line) => (line.textContent ?? '').replace(/\s+/g, ' ').trim())
      .find((line) => line.startsWith('Last weighed'));

  it('shows the person their weight to one decimal, counts their weigh-ins and writes All entries’ days', async () => {
    const { fixture, host } = await renderWith(of(contract()), {
      getMyProgress: vi.fn(() =>
        progressOf([
          { date: '2025-07-01', value: 84 },
          { date: '2026-08-20', value: 77.96 },
          { date: '2026-08-22', value: 78.018 },
        ]),
      ) as never,
    });

    expect(query(host, '.weight-figure [data-figure]').textContent).toBe('78.0');
    expect(context(host)).toBe('Last weighed 22 Aug · 3 weigh-ins in this period');
    expect(host.textContent).not.toContain('days recorded');

    await toggleFold(fixture, host, 'All entries');
    const rows = Array.from(host.querySelectorAll('.all-entries li')).map((row) => [
      row.querySelector('time')?.textContent?.trim(),
      row.querySelector('time')?.getAttribute('datetime'),
      row.querySelector('strong')?.textContent?.replace(/\s+/g, ' ').trim(),
    ]);
    expect(rows).toEqual([
      ['Sat 22 Aug', '2026-08-22', '78.0 kg'],
      ['Thu 20 Aug', '2026-08-20', '78.0 kg'],
      ['Tue 1 Jul 2025', '2025-07-01', '84.0 kg'],
    ]);
  });

  it('counts up to the weight’s own one-decimal words', async () => {
    const motion = fakeMotion({ allowed: true });
    const { host, fixture } = await renderWith(
      of(contract()),
      { getMyProgress: vi.fn(() => progressOf([{ date: '2026-08-22', value: 78.018 }])) as never },
      { providers: [provideFakeMotion(motion)] },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle(fixture);

    expect(context(host)).toBe('Last weighed 22 Aug · 1 weigh-in in this period');
    const [figure, to, format] = (
      motion.countUp.mock.calls as unknown as [Element, number, (value: number) => string][]
    )[0];
    // The count ends on the figure's own words, "78.0", and every value on the way has one decimal.
    expect(figure.textContent).toBe('78.0');
    expect(format(to)).toBe('78.0');
    expect(format(40.333)).toBe('40.3');
    expect(format(81.95)).toBe('82.0');
  });

  it('keeps a coach’s days recorded, with the client’s weight to one decimal', async () => {
    const { host } = await renderWith(
      of(contract()),
      {
        getClientProgressDashboard: vi.fn(() => of(contract())) as never,
        getClientProgress: vi.fn(() =>
          progressOf([{ date: '2026-08-22', value: 78.018 }]),
        ) as never,
        getClientTrainingPersonalRecords: vi.fn(() =>
          of({ isAllowed: false, accessReason: 'Expired', items: [] } as never),
        ) as never,
      },
      { clientId: 'client-9' },
    );

    expect(query(host, '.weight-figure [data-figure]').textContent).toBe('78.0');
    expect(context(host)).toBe('Last weighed 22 Aug · 1 of 1 days recorded');
    expect(host.textContent).not.toContain('in this period ·');
    expect(host.textContent).not.toContain('weigh-in in this period');
  });
});
