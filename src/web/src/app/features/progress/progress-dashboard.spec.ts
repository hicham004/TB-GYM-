import { HttpErrorResponse } from '@angular/common/http';
import { type Provider, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ProgressDashboardView as ProgressDashboardContract } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { fold, press, query, settle, toggleFold } from '../../../testing/dom';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { fakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { ProgressDashboardView } from './progress-dashboard';
import { UiSheet } from '../../ui/sheet';
import { mapProgressDashboard, previewAssetIds } from './progress-dashboard.models';
import { By } from '@angular/platform-browser';
import { EntrySheets } from './entry-sheets';
import { LiftHistoryApi } from './lift-history-api';
import { TrendChart } from '../../ui/trend-chart';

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
  options: { providers?: Provider[]; clientId?: string; readOnly?: boolean; house?: boolean } = {},
) {
  const selectedTenantId = signal('tenant-1');
  // TB Gym's own space (the open membership's `isHouse`) reads its lifts first (CX42c); a coach's space unless said.
  const selectedMembership = signal({ tenantId: 'tenant-1', isHouse: options.house === true });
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
      { provide: TenantStore, useValue: { selectedTenantId, selectedMembership } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: UiSheet, useValue: { open: vi.fn(() => ({ close: vi.fn() })) } },
      // Every lift at once (CX37b): read only on "Show all"; a test that presses it gives its own.
      { provide: LiftHistoryApi, useValue: { history: vi.fn(), allRecords: vi.fn() } },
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
      // Open Food is a Free or Pro trainee's alone (CX17b1 item 13).
      expect(host.querySelector('[data-open-food]')).toBeNull();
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

/**
 * Trainee fix plan CX42c: the person's own Progress in TB Gym's own space puts its lifts first ("Your starting line"
 * while one workout lies behind them), then the period's row, "Your workouts" only with a count, "Your weight line"
 * holding Log weight and All weigh-ins, one card of measurements and photos and the meal plans' line, with no capital
 * labels and no footnote (L100, L101). A coach's client's own Progress and every coach's read keep today's page.
 */
describe('ProgressDashboardView in TB Gym’s own space (CX42c)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const REACH = {
    methodKey: 'FreeProgressReach',
    methodVersion: '1.0',
    windowDays: '90',
    earliestShown: '2026-05-25',
  };
  const closed = (feature: string, reason = 'NoEntitlement') => ({
    feature,
    availability: 'Unavailable',
    reason,
    context: null,
  });
  /** Training open: by default a trainee with no program and 9 workouts of their own in the period. */
  const training = (overrides: Record<string, unknown> = {}) => ({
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
  const record = (overrides: Record<string, unknown>) => ({
    exerciseId: 'squat',
    exerciseName: 'Back squat',
    kind: 'StrongestSet',
    date: '2026-08-15',
    repetitions: 8,
    load: '60.000',
    unit: 'Kilogram',
    estimatedMax: '76.000',
    ruleKey: 'StrengthRecords',
    ruleVersion: 2,
    ...overrides,
  });
  /** A first workout: 8 × 60 kg then 6 × 62.5 kg, 5 × 135 lb on the same lift, and push-ups with no weight. */
  const firstWorkout = [
    record({}),
    record({
      kind: 'HeaviestWeight',
      repetitions: 6,
      load: '62.500',
      estimatedMax: null,
    }),
    record({ repetitions: 5, load: '135.000', unit: 'Pound', estimatedMax: null }),
    record({
      exerciseId: 'push-up',
      exerciseName: 'Push-up',
      kind: 'MostReps',
      repetitions: 12,
      load: null,
      unit: null,
      estimatedMax: null,
    }),
  ];
  const lifts = (items: unknown[], startingLineOnly = false, moreExercises = 0) =>
    vi.fn(() =>
      of({
        isAllowed: true,
        accessReason: 'Granted',
        items,
        startingLineOnly,
        moreExercises,
      } as never),
    );
  const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
  const maxTrainee = () =>
    vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })));
  const noWeighIns = () =>
    vi.fn(() =>
      of({
        from: '2026-06-01',
        toExclusive: '2026-08-23',
        displayUnit: 'Kilogram',
        days: [],
        weeks: [],
        trend: TREND,
      } as never),
    );
  const textOf = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** What a sighted reader takes in, without the words written for a screen reader alone. */
  const seen = (element: Element | null) => {
    if (!element) return '';
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('.tb-visually-hidden').forEach((node) => node.remove());
    return textOf(copy);
  };
  const headings = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('h1, h2, h3')).map((heading) => seen(heading));
  /** The page's sections in the order a reader meets them. */
  const parts = (host: HTMLElement) =>
    Array.from(host.querySelector('.house-sections')?.children ?? []).map((part) =>
      part.matches('[data-lifts]')
        ? 'lifts'
        : part.matches('[data-period]')
          ? 'period'
          : part.matches('[data-workouts]')
            ? 'workouts'
            : part.matches('[data-weight-line]')
              ? 'weight line'
              : part.matches('[data-body]')
                ? 'measurements and photos'
                : part.matches('[data-meal-plans]')
                  ? 'meal plans line'
                  : part.matches('.nutrition-panel')
                    ? 'nutrition card'
                    : part.tagName.toLowerCase(),
    );
  const link = (host: HTMLElement, words: string) =>
    Array.from(host.querySelectorAll('a')).find((item) => textOf(item) === words) ?? null;
  const house = (
    dashboard: ProgressDashboardContract,
    api: Partial<ApiClient> = {},
    options: { providers?: Provider[] } = {},
  ) =>
    renderWith(
      of(dashboard),
      { getSelfProfile: trainee() as never, ...api },
      { ...options, house: true },
    );

  describe('the order, for Free, Pro and Max', () => {
    it('reads Free’s lifts, its period, its workouts, its weight line, its body and the meal plans’ line, with no capital label', async () => {
      const { host } = await house(
        contract({ reach: REACH, training: training(), nutrition: closed('Nutrition') }),
        { getMyTrainingPersonalRecords: lifts([]) as never },
      );

      expect(parts(host)).toEqual([
        'lifts',
        'period',
        'workouts',
        'weight line',
        'measurements and photos',
        'meal plans line',
      ]);
      expect(headings(host)).toEqual([
        'Progress',
        'Your lifts',
        'Your workouts',
        'Your weight line',
        'Measure\u00adments and photos',
        'Measure\u00adments',
        'Photos',
      ]);
      expect(host.querySelector('.page-head p')?.textContent?.trim()).toBe(
        'Small entries add up. See what has changed.',
      );
      expect(host.querySelectorAll('.eyebrow')).toHaveLength(0);
      expect(host.querySelector('.footnote')).toBeNull();
      expect(host.querySelector('.toolbar')).toBeNull();
      expect(host.textContent).not.toContain('One does not explain another');
      // The line leads to Food, where every trainee of TB Gym's own space logs food (CX17b1 item 13).
      expect(textOf(query(host, '[data-meal-plans]'))).toBe(
        'Meal plans come with Max, coached by TB Gym. Open Food',
      );
      const food = query<HTMLAnchorElement>(host, '[data-meal-plans] a[data-open-food]');
      expect(textOf(food)).toBe('Open Food');
      expect(food.getAttribute('href')).toBe('/food');
      expect(host.querySelector('.nutrition-panel')).toBeNull();
    });

    it('reads Pro’s period row as the switch alone, and its meal plans’ line', async () => {
      const { host } = await house(
        contract({ training: training(), nutrition: closed('Nutrition') }),
        { getMyTrainingPersonalRecords: lifts([]) as never },
      );

      const period = query(host, '[data-period]');
      expect(Array.from(period.querySelectorAll('.range button')).map(textOf)).toEqual([
        '4 w',
        '12 w',
        'All',
      ]);
      expect(period.querySelector('[data-reach]')).toBeNull();
      expect(parts(host).at(-1)).toBe('meal plans line');
      expect(link(host, 'Open Food')?.getAttribute('href')).toBe('/food');
    });

    it('keeps Max’s nutrition card last, under its heading, with no eyebrow', async () => {
      const { host } = await house(
        contract({
          training: training({
            ownWorkoutsCounted: false,
            windowScheduledSessionCount: '12',
            windowCompletedWorkoutCount: '10',
            windowOwnCompletedWorkoutCount: '0',
          }),
        }),
        {
          getSelfProfile: maxTrainee() as never,
          getMyTrainingPersonalRecords: lifts([]) as never,
        },
      );

      expect(parts(host)).toEqual([
        'lifts',
        'period',
        'workouts',
        'weight line',
        'measurements and photos',
        'nutrition card',
      ]);
      const card = query(host, '.nutrition-panel');
      expect(textOf(card.querySelector('h2'))).toBe('Nutrition logging');
      expect(card.querySelector('.eyebrow')).toBeNull();
      expect(textOf(card)).toContain('6 of 7 days logged recently');
      expect(host.querySelector('[data-meal-plans]')).toBeNull();
      // Max's Food is in the dock; this page has no Open Food for it.
      expect(host.querySelector('[data-open-food]')).toBeNull();
    });

    it('keeps the headings a ladder and the ⓘ its name and state', async () => {
      const { fixture, host } = await house(
        contract({ training: training(), nutrition: closed('Nutrition') }),
        { getMyTrainingPersonalRecords: lifts(firstWorkout) as never },
      );

      expect(host.querySelectorAll('h1')).toHaveLength(1);
      expect(
        Array.from(host.querySelectorAll('[data-body] h3')).map((heading) => seen(heading)),
      ).toEqual(['Measure\u00adments', 'Photos']);
      const toggle = query<HTMLButtonElement>(host, '[data-lifts] button.records-about-toggle');
      expect(toggle.getAttribute('aria-label')).toBe('What a personal record is');
      expect(query(host, '#records-heading').contains(toggle)).toBe(false);
      toggle.click();
      await settle(fixture);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(textOf(query(host, '[data-lifts] #records-about'))).toContain(
        'Your first workout with an exercise sets your starting line.',
      );
    });
  });

  describe('Your lifts', () => {
    const openTraining = () => contract({ training: training(), nutrition: closed('Nutrition') });

    it('says where the lifts will show before the first workout, with the way to Training, and no empty card words', async () => {
      const { host } = await house(openTraining(), {
        getMyTrainingPersonalRecords: lifts([]) as never,
      });

      const section = query(host, '[data-lifts]');
      expect(textOf(section.querySelector('h2'))).toBe('Your lifts');
      expect(section.querySelector('.record-list')).toBeNull();
      expect(textOf(section.querySelector('.lead-line'))).toBe(
        'After your first workout, each move’s starting line shows here.',
      );
      expect(link(host, 'Open Training')?.getAttribute('href')).toBe('/training/program');
      expect(host.textContent).not.toContain('Your best completed lifts will appear here.');
    });

    it('reads one workout’s first sets as its starting line: no mark, no estimate, no heaviest weight', async () => {
      const { host } = await house(openTraining(), {
        getMyTrainingPersonalRecords: lifts(firstWorkout, true) as never,
      });

      const section = query(host, '[data-lifts]');
      expect(seen(section.querySelector('h2'))).toBe('Your starting line');
      expect(section.querySelector('button.records-about-toggle')).not.toBeNull();
      expect(
        Array.from(section.querySelectorAll('[data-starting-lines] > li')).map((line) =>
          seen(line),
        ),
      ).toEqual([
        'Back squat best 60 kg × 8 · Sat 15 Aug',
        'Back squat best 135 lb × 5 · Sat 15 Aug',
        'Push-up best 12 reps · Sat 15 Aug',
      ]);
      expect(section.querySelector('.record-mark')).toBeNull();
      expect(section.querySelector('.record-estimate')).toBeNull();
      expect(section.textContent).not.toContain('62.5');
      expect(section.querySelector('time')?.getAttribute('datetime')).toBe('2026-08-15');
      expect(textOf(section.querySelector('[data-next-time]'))).toBe(
        'Next time, these are the numbers to beat.',
      );
    });

    it('lists the records once a second workout lies behind them', async () => {
      const { host } = await house(openTraining(), {
        getMyTrainingPersonalRecords: lifts(firstWorkout, false) as never,
      });

      const section = query(host, '[data-lifts]');
      expect(seen(section.querySelector('h2'))).toBe('Your lifts');
      expect(section.querySelector('[data-starting-lines]')).toBeNull();
      expect(
        Array.from(section.querySelectorAll('.record-lines > li')).map((line) => seen(line)),
      ).toEqual([
        'PR · 60 kg × 8 · Sat 15 Aug about 76 kg estimated max',
        'Heaviest weight · 62.5 kg × 6 · Sat 15 Aug',
        'PR · 135 lb × 5 · Sat 15 Aug',
        'Most reps · 12 · Sat 15 Aug',
      ]);
      expect(section.querySelector('[data-next-time]')).toBeNull();
    });

    it('says a refused or failed read plainly, and Try again reads the page again', async () => {
      for (const read of [
        vi.fn(() => of({ isAllowed: false, accessReason: 'Expired', items: [] } as never)),
        vi.fn(() => throwError(() => new Error('offline'))),
      ]) {
        const dashboard = vi.fn(() => of(openTraining()));
        const { fixture, host } = await house(openTraining(), {
          getMyProgressDashboard: dashboard as never,
          getMyTrainingPersonalRecords: read as never,
        });

        const failed = query(host, '[data-lifts] [data-lifts-failed]');
        expect(textOf(failed.querySelector('p'))).toBe('Your lifts couldn’t be loaded.');
        expect(host.querySelector('[data-lifts] .record-list')).toBeNull();
        press(failed, 'Try again');
        await settle(fixture);
        expect(dashboard).toHaveBeenCalledTimes(2);
        expect(read).toHaveBeenCalledTimes(2);
        TestBed.resetTestingModule();
      }
    });

    it('says why with Training closed, and draws no workouts', async () => {
      const { host } = await house(contract({ nutrition: closed('Nutrition') }), {
        getMyTrainingPersonalRecords: lifts([]) as never,
      });

      expect(textOf(query(host, '[data-lifts] .empty'))).toBe('This subscription has ended.');
      expect(host.querySelector('[data-lifts-failed]')).toBeNull();
      expect(host.querySelector('[data-workouts]')).toBeNull();
    });
  });

  describe('a lift’s page and every lift (CX37b, L382)', () => {
    const openTraining = () => contract({ training: training(), nutrition: closed('Nutrition') });
    /** Twelve lifts, each a PR, the newest first: what the list keeps. */
    const twelve = Array.from({ length: 12 }, (_, index) =>
      record({ exerciseId: `lift-${index + 1}`, exerciseName: `Lift ${index + 1}` }),
    );
    const thirteenth = record({ exerciseId: 'lift-13', exerciseName: 'Lift 13' });
    const names = (host: HTMLElement) =>
      Array.from(host.querySelectorAll<HTMLElement>('[data-lifts] .record-lift'));

    it('makes each lift’s name the way to its page', async () => {
      const { host } = await house(openTraining(), {
        getMyTrainingPersonalRecords: lifts(firstWorkout) as never,
      });

      const links = names(host);
      expect(links.map((link) => [link.tagName, textOf(link), link.getAttribute('href')])).toEqual([
        ['A', 'Back squat', '/progress/lifts/squat'],
        ['A', 'Push-up', '/progress/lifts/push-up'],
      ]);
      expect(host.querySelector('[data-all-lifts]')).toBeNull();
    });

    it('makes each name of the starting line the way to its page too', async () => {
      const { host } = await house(openTraining(), {
        getMyTrainingPersonalRecords: lifts(firstWorkout, true) as never,
      });

      expect(
        Array.from(host.querySelectorAll('[data-starting-lines] a.record-lift')).map((link) =>
          link.getAttribute('href'),
        ),
      ).toEqual(['/progress/lifts/squat', '/progress/lifts/squat', '/progress/lifts/push-up']);
    });

    it('says “Show all 13 lifts” under the twelve, reads every lift once, draws them, and moves focus to the first added', async () => {
      const allRecords = vi.fn(() =>
        of({
          isAllowed: true,
          accessReason: 'Granted',
          items: [...twelve, thirteenth],
          startingLineOnly: false,
          moreExercises: 0,
        } as never),
      );
      const { fixture, host } = await house(
        openTraining(),
        { getMyTrainingPersonalRecords: lifts(twelve, false, 1) as never },
        { providers: [{ provide: LiftHistoryApi, useValue: { allRecords } }] },
      );

      expect(names(host)).toHaveLength(12);
      press(query(host, '[data-lifts]'), 'Show all 13 lifts');
      await settle(fixture);

      expect(allRecords).toHaveBeenCalledOnce();
      expect(names(host)).toHaveLength(13);
      expect(textOf(names(host)[12])).toBe('Lift 13');
      expect(document.activeElement).toBe(names(host)[12]);
      expect(host.querySelector('[data-all-lifts]')).toBeNull();
    });

    it('keeps every lift once asked, through a range tap', async () => {
      const allRecords = vi.fn(() =>
        of({
          isAllowed: true,
          accessReason: 'Granted',
          items: [...twelve, thirteenth],
          startingLineOnly: false,
          moreExercises: 0,
        } as never),
      );
      const list = lifts(twelve, false, 1);
      const { fixture, host } = await house(
        openTraining(),
        { getMyTrainingPersonalRecords: list as never },
        { providers: [{ provide: LiftHistoryApi, useValue: { allRecords } }] },
      );
      press(query(host, '[data-lifts]'), 'Show all 13 lifts');
      await settle(fixture);
      press(query(host, '[data-period]'), '4 w');
      await settle(fixture);

      expect(list).toHaveBeenCalledOnce();
      expect(allRecords).toHaveBeenCalledTimes(2);
      expect(names(host)).toHaveLength(13);
    });

    it('says so under the button when every lift can’t be read, and keeps it', async () => {
      const allRecords = vi.fn(() => throwError(() => new Error('offline')));
      const { fixture, host } = await house(
        openTraining(),
        { getMyTrainingPersonalRecords: lifts(twelve, false, 3) as never },
        { providers: [{ provide: LiftHistoryApi, useValue: { allRecords } }] },
      );
      press(query(host, '[data-lifts]'), 'Show all 15 lifts');
      await settle(fixture);

      expect(textOf(query(host, '.all-lifts-failed'))).toBe(
        'The rest of your lifts couldn’t be loaded. Try again.',
      );
      expect(host.querySelector('[data-all-lifts]')).not.toBeNull();
      expect(names(host)).toHaveLength(12);
    });

    it('keeps the names as text, with no button, on a coach’s client’s own Progress and a coach’s read', async () => {
      const own = await renderWith(of(contract({ training: training() })), {
        getMyTrainingPersonalRecords: lifts(twelve, false, 1) as never,
      });
      expect(own.host.querySelector('.house-sections')).toBeNull();
      expect(own.host.querySelector('a.record-lift')).toBeNull();
      expect(own.host.querySelectorAll('span.record-lift')).toHaveLength(12);
      expect(own.host.querySelector('[data-all-lifts]')).toBeNull();
      TestBed.resetTestingModule();

      const dashboard = contract({ training: training() });
      const coach = await renderWith(
        of(dashboard),
        {
          getClientProgressDashboard: vi.fn(() => of(dashboard)) as never,
          getClientProgress: vi.fn(() =>
            of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
          ) as never,
          getClientTrainingPersonalRecords: lifts(twelve, false, 1) as never,
        },
        { clientId: 'client-9', house: true },
      );
      expect(coach.host.querySelector('a.record-lift')).toBeNull();
      expect(coach.host.querySelectorAll('span.record-lift')).toHaveLength(12);
      expect(coach.host.querySelector('[data-all-lifts]')).toBeNull();
    });
  });

  describe('Your workouts', () => {
    const records = { getMyTrainingPersonalRecords: lifts([]) as never };

    it('is not drawn before a workout is finished in the period', async () => {
      const { host } = await house(
        contract({
          training: training({
            recentOwnCompletedWorkoutCount: '0',
            windowOwnCompletedWorkoutCount: '0',
          }),
        }),
        records,
      );

      expect(host.querySelector('[data-workouts]')).toBeNull();
      expect(host.textContent).not.toContain('Workouts you finish are counted here.');
    });

    it('counts the workouts of one’s own under its heading', async () => {
      const { host } = await house(contract({ training: training() }), records);

      const section = query(host, '[data-workouts]');
      expect(textOf(section.querySelector('h2'))).toBe('Your workouts');
      expect(textOf(section.querySelector('[data-own-workouts]'))).toBe(
        '2 workouts finished in the last 7 days 9 workouts finished in this period',
      );
    });

    it('draws a program’s bars, with the workouts of one’s own beside them', async () => {
      const { host } = await house(
        contract({
          training: training({
            recentScheduledSessionCount: '3',
            windowScheduledSessionCount: '12',
            windowCompletedWorkoutCount: '10',
          }),
        }),
        records,
      );

      const section = query(host, '[data-workouts]');
      expect(section.querySelector('app-bar-chart')).not.toBeNull();
      expect(textOf(section.querySelector('[data-own-workouts]'))).toBe(
        'Also 9 workouts of your own in this period',
      );
    });

    it('draws a program’s sessions before any is done', async () => {
      const { host } = await house(
        contract({
          training: training({
            ownWorkoutsCounted: false,
            windowScheduledSessionCount: '4',
            windowOwnCompletedWorkoutCount: '0',
          }),
        }),
        records,
      );

      expect(query(host, '[data-workouts]').querySelector('app-bar-chart')).not.toBeNull();
    });
  });

  describe('the period’s row', () => {
    const records = { getMyTrainingPersonalRecords: lifts([]) as never };
    const before = (first: Element, second: Element) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    it('heads the sections it sets after Your lifts, with the switch and Free’s reach note', async () => {
      const { host } = await house(contract({ reach: REACH, training: training() }), records);

      const period = query(host, '[data-period]');
      expect(before(query(host, '[data-lifts]'), period)).toBe(true);
      expect(before(period, query(host, '[data-weight-line]'))).toBe(true);
      expect(period.querySelectorAll('.range button')).toHaveLength(3);
      expect(textOf(period.querySelector('[data-reach]'))).toBe(
        'On Free, Progress shows your last 90 days. Everything you log is kept, and all of it shows here again on a paid plan. See Membership.',
      );
      expect(
        period
          .querySelector<HTMLAnchorElement>('[data-reach] a[data-my-plan]')
          ?.getAttribute('href'),
      ).toBe('/plan');
    });

    it('takes the All note with it', async () => {
      const { fixture, host } = await house(contract({ training: training() }), {
        ...records,
        getMyBodyweightSpan: vi.fn(() =>
          of({ firstDate: '2026-06-01', lastDate: '2026-08-22' }),
        ) as never,
      });

      press(query(host, '[data-period]'), 'All');
      await settle(fixture);

      expect(textOf(query(host, '[data-period] [data-all-note]'))).toBe(
        'Showing all recorded weight entries. The other sections show the latest 12 months.',
      );
    });

    it('shows Free’s note alone where its short reach offers no switch', async () => {
      const { host } = await house(
        contract({ reach: { ...REACH, windowDays: '30' }, training: training() }),
        records,
      );

      const period = query(host, '[data-period]');
      expect(period.querySelector('.range')).toBeNull();
      expect(textOf(period.querySelector('[data-reach]'))).toContain('your last 30 days');
    });

    it('draws no row, and no section, while the page cannot be read', async () => {
      const { host } = await renderWith(
        throwError(() => new Error('offline')),
        { getSelfProfile: trainee() as never },
        { house: true },
      );

      expect(host.querySelector('[role="alert"]')).not.toBeNull();
      expect(host.querySelector('[data-period]')).toBeNull();
      expect(host.querySelector('[data-weight-line]')).toBeNull();
      expect(host.querySelector('.toolbar')).toBeNull();
    });
  });

  describe('Your weight line', () => {
    const records = { getMyTrainingPersonalRecords: lifts([]) as never };

    it('holds + Log weight at its foot, which opens the one Log weight sheet', async () => {
      const open = vi.fn(() => ({ close: vi.fn(), closed: new Subject<unknown>() }));
      const { fixture, host } = await house(contract({ training: training() }), records, {
        providers: [{ provide: UiSheet, useValue: { open } }],
      });

      const button = query<HTMLButtonElement>(host, '[data-weight-line] .card-foot .log-button');
      expect(textOf(button)).toBe('+ Log weight');
      expect(host.querySelectorAll('.log-button')).toHaveLength(1);
      button.click();
      await settle(fixture);
      expect((open.mock.calls[0] as unknown as [unknown, { title: string }])[1].title).toBe(
        'Log weight',
      );
    });

    it('says weighing in is optional while the period holds no weigh-in, and offers no All weigh-ins', async () => {
      const { host } = await house(contract({ ...emptySections, training: training() }), {
        ...records,
        getMyProgress: noWeighIns() as never,
      });

      const card = query(host, '[data-weight-line]');
      expect(textOf(card.querySelector('[data-weigh-in-optional]'))).toBe(
        'Weighing in is optional. Once a week, at the same time of day, is enough to draw your line.',
      );
      expect(card.textContent).not.toContain('Your weight chart will appear');
      expect(card.querySelector('app-disclosure')).toBeNull();
      expect(card.querySelector('.card-foot .log-button')).not.toBeNull();
    });

    it('keeps Free’s line for its reach', async () => {
      const { host } = await house(
        contract({ ...emptySections, reach: REACH, training: training() }),
        { ...records, getMyProgress: noWeighIns() as never },
      );

      expect(textOf(query(host, '[data-weight-line] [data-reach-empty]'))).toBe(
        'No weigh-ins in your last 90 days.',
      );
      expect(host.querySelector('[data-weigh-in-optional]')).toBeNull();
    });

    it('opens All weigh-ins at its foot while the period holds one, with the way to Your entries', async () => {
      const { fixture, host } = await house(contract({ training: training() }), records);

      expect(() => fold(host, 'All entries')).toThrow();
      const details = await toggleFold(fixture, host, 'All weigh-ins');
      expect(query(host, '[data-weight-line]').contains(details)).toBe(true);
      expect(
        Array.from(details.querySelectorAll('li')).map((row) => [
          textOf(row.querySelector('time')),
          textOf(row.querySelector('strong')),
        ]),
      ).toEqual([['Sat 22 Aug', '81.5 kg']]);
      expect(link(host, 'Open Your entries')?.getAttribute('href')).toBe('/progress');
      expect(host.textContent).not.toContain('Open the full entry history and corrections');
    });
  });

  describe('Measurements and photos', () => {
    const records = { getMyTrainingPersonalRecords: lifts([]) as never };
    const waist = contract().measurements;

    it('says they are optional, with a way to each, while the period holds neither', async () => {
      const { host } = await house(contract({ ...emptySections, training: training() }), records);

      const card = query(host, '[data-body]');
      expect(card.querySelectorAll('h3')).toHaveLength(0);
      expect(textOf(card.querySelector('.lead-line'))).toBe(
        'Optional. Add them only if you want to.',
      );
      expect(link(host, 'Add measurements')?.getAttribute('href')).toBe(
        '/progress?tab=measurements',
      );
      expect(link(host, 'Add photos')?.getAttribute('href')).toBe('/progress?tab=photos');
      expect(host.textContent).not.toContain('Measurements you log will show their changes here.');
      expect(host.textContent).not.toContain('Log photos over time to compare them here.');
    });

    it('draws the half that holds something, and only the other’s link', async () => {
      const { host } = await house(
        contract({ ...emptySections, measurements: waist, training: training() }),
        records,
      );

      const measurements = query(host, '[data-half="measurements"]');
      expect(seen(measurements.querySelector('h3'))).toBe('Measure\u00adments');
      expect(link(host, 'Manage')?.getAttribute('href')).toBe('/progress?tab=measurements');
      expect(measurements.querySelectorAll('.measurement-list li')).toHaveLength(1);
      const photos = query(host, '[data-half="photos"]');
      expect(photos.querySelector('h3')).toBeNull();
      expect(textOf(photos)).toBe('Add photos');
      expect(link(host, 'Add measurements')).toBeNull();
    });

    it('draws both halves as built, each with its own link', async () => {
      const { host } = await house(contract({ training: training() }), records);

      expect(
        Array.from(host.querySelectorAll('[data-body] h3')).map((heading) => seen(heading)),
      ).toEqual(['Measure\u00adments', 'Photos']);
      expect(link(host, 'View all')?.getAttribute('href')).toBe('/progress?tab=photos');
      expect(host.querySelectorAll('[data-body] .photo-tile')).toHaveLength(2);
      expect(link(host, 'Add measurements')).toBeNull();
      expect(link(host, 'Add photos')).toBeNull();
    });
  });

  describe('a coach’s client and a coach keep today’s page', () => {
    const eyebrows = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.eyebrow')).map((eyebrow) => textOf(eyebrow));

    it('keeps a coach’s client’s own Progress: its eyebrows, order, toolbar, All entries and footnote', async () => {
      const { host } = await renderWith(of(contract({ training: training() })));

      expect(host.querySelector('.house-sections')).toBeNull();
      expect(eyebrows(host)).toEqual([
        'THE LONG VIEW',
        'BODYWEIGHT',
        'THE DETAILS',
        'VISUAL HISTORY',
        'STRONGER',
        'SHOWING UP',
        'DAILY RHYTHM',
      ]);
      expect(headings(host)).toEqual([
        'Progress',
        'Your weight trend',
        'Measure\u00adments',
        'Photos',
        'Personal records',
        'Training',
        'Nutrition logging',
      ]);
      expect(query(host, '.toolbar .log-button')).not.toBeNull();
      expect(fold(host, 'All entries')).not.toBeNull();
      expect(textOf(host.querySelector('.footnote'))).toBe(
        'These figures show recorded activity side by side. One does not explain another.',
      );
    });

    it('keeps the house staff’s read of a trainee as it was', async () => {
      const dashboard = contract({ training: training() });
      const { host } = await renderWith(
        of(dashboard),
        {
          getClientProgressDashboard: vi.fn(() => of(dashboard)) as never,
          getClientProgress: vi.fn(() =>
            of({ days: [], weeks: [], trend: TREND, displayUnit: 'Kilogram' } as never),
          ) as never,
          getClientTrainingPersonalRecords: lifts(firstWorkout, true) as never,
        },
        { clientId: 'client-9', house: true },
      );

      expect(host.querySelector('.house-sections')).toBeNull();
      expect(headings(host)).toEqual([
        'Weight trend',
        'Measure\u00adments',
        'Photos',
        'Strength records',
        'Training',
        'Nutrition logging',
      ]);
      expect(query(host, '.toolbar .range')).not.toBeNull();
      // A coach reads the marks, whatever lies behind them.
      expect(host.querySelector('.record-mark')).not.toBeNull();
      expect(host.querySelector('[data-starting-lines]')).toBeNull();
      expect(host.querySelector('.footnote')).not.toBeNull();
    });
  });
});

/**
 * Trainee fix plan CX42d: the weight line drawn and one change figure for every reader (L102), measurements to one
 * decimal, and "Hide my weight line" on the person's own Progress in TB Gym's own space (PRG-016, L98).
 */
describe('ProgressDashboardView, the weight line (CX42d)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const textOf = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
  const noRecords = () =>
    vi.fn(() =>
      of({ isAllowed: true, accessReason: 'Granted', items: [], startingLineOnly: false } as never),
    );
  /** The weight read with the view's own warm-up, which the chart is given (PRG-007). */
  const weighIns = (warmupDays: number) =>
    vi.fn(() =>
      of({
        clientProfileId: 'client-1',
        timeZoneId: 'Asia/Beirut',
        weekStartsOn: 'Monday',
        displayUnit: 'Kilogram',
        from: '2026-06-01',
        toExclusive: '2026-08-23',
        days: [
          {
            date: '2026-08-18',
            observation: { id: 'obs-0' },
            displayValue: 82.4,
            trendEstimate: 82.4,
          },
          {
            date: '2026-08-20',
            observation: { id: 'obs-1' },
            displayValue: 82.1,
            trendEstimate: 82.2,
          },
          {
            date: '2026-08-22',
            observation: { id: 'obs-2' },
            displayValue: 81.5,
            trendEstimate: 81.9,
          },
        ],
        weeks: [],
        trend: { ...TREND, warmupDays },
      } as never),
    );
  const chartOf = (fixture: ComponentFixture<unknown>) =>
    fixture.debugElement.query(By.directive(TrendChart))?.componentInstance as TrendChart;

  /** The signed-in account, whose `hidesWeightLine` a save answers with, as `AuthStore` applies the reply. */
  function account(hidden: boolean, refuse = false) {
    const user = signal({ id: 'user-nour', hidesWeightLine: hidden });
    const updateWeightLine = vi.fn(async (next: boolean) => {
      if (refuse) throw new Error('offline');
      user.set({ ...user(), hidesWeightLine: next });
    });
    return {
      user,
      updateWeightLine,
      provider: {
        provide: AuthStore,
        useValue: { weightUnit: signal('Kilogram'), user, updateWeightLine },
      },
    };
  }

  const house = (
    signedIn: ReturnType<typeof account>,
    dashboard: ProgressDashboardContract = contract(),
    api: Partial<ApiClient> = {},
  ) =>
    renderWith(
      of(dashboard),
      {
        getSelfProfile: trainee() as never,
        getMyTrainingPersonalRecords: noRecords() as never,
        getMyProgress: weighIns(90) as never,
        ...api,
      },
      { house: true, providers: [signedIn.provider] },
    );

  describe('the chart, for every reader (L102)', () => {
    it('passes the view’s warm-up to the chart and says the card shows a change, for the person', async () => {
      const { fixture } = await renderWith(of(contract()), {
        getMyProgress: weighIns(90) as never,
      });

      const chart = chartOf(fixture);
      expect(chart.warmupDays()).toBe(90);
      expect(chart.changeShownBeside()).toBe(true);
      expect(fixture.nativeElement.querySelector('app-trend-chart .change')).toBeNull();
      // The card's one change: the weekly means'.
      expect(textOf(fixture.nativeElement.querySelector('.weight-figure .delta'))).toBe(
        '↓ 1.0 kg since 5 Aug',
      );
    });

    it('passes the warm-up and the change to the chart for a coach’s read too', async () => {
      const { fixture } = await renderWith(
        of(contract()),
        {
          getClientProgressDashboard: vi.fn(() => of(contract())) as never,
          getClientProgress: weighIns(7) as never,
          getClientTrainingPersonalRecords: noRecords() as never,
        },
        { clientId: 'client-9' },
      );

      const chart = chartOf(fixture);
      expect(chart.warmupDays()).toBe(7);
      expect(chart.changeShownBeside()).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-hide-weight-line]')).toBeNull();
    });

    it('keeps the chart’s change while the card shows none: within one week, and in All', async () => {
      const bodyweight = { ...contract().bodyweight, weeklyChange: null };
      const { fixture } = await renderWith(of(contract({ bodyweight })), {
        getMyProgress: weighIns(90) as never,
      });
      expect(chartOf(fixture).changeShownBeside()).toBe(false);
      expect(textOf(fixture.nativeElement.querySelector('app-trend-chart .change'))).toBe(
        '−0.9 kg',
      );

      TestBed.resetTestingModule();
      const all = await renderWith(of(contract()), {
        getMyProgress: weighIns(90) as never,
        getMyBodyweightSpan: vi.fn(() => of({ firstDate: null, lastDate: null })) as never,
      });
      press(all.host, 'All');
      await settle(all.fixture);
      expect(textOf(all.host.querySelector('.weight-figure .delta'))).toBe(
        'Recorded from 18 Aug 2026',
      );
      expect(chartOf(all.fixture).changeShownBeside()).toBe(false);
      expect(all.host.querySelector('app-trend-chart .change')).not.toBeNull();
    });
  });

  describe('measurements to one decimal, for every reader', () => {
    const girths = {
      measurements: [
        {
          measurementType: 'Waist',
          displayUnit: 'Centimetre',
          latestDate: '2026-08-22',
          // 31.5 in read in centimetres.
          latestDisplayValue: '80.01',
          change: {
            fromDate: '2026-08-02',
            fromValue: '80.26',
            toDate: '2026-08-22',
            toValue: '80.01',
            delta: '-0.25',
          },
          observationCount: '2',
        },
        {
          measurementType: 'BodyFatPercentage',
          displayUnit: 'Percent',
          latestDate: '2026-08-22',
          latestDisplayValue: '18.25',
          change: {
            fromDate: '2026-08-02',
            fromValue: '18',
            toDate: '2026-08-22',
            toValue: '18.25',
            delta: '0.25',
          },
          observationCount: '2',
        },
      ],
      observedDayCount: '2',
    };
    const lines = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.measurement-list li')).map((line) => [
        textOf(line.querySelector('.measurement-value')),
        textOf(line.querySelector('.measurement-delta')),
      ]);

    it('writes each figure with its day, and its change in its unit from the values as shown', async () => {
      const { host } = await renderWith(of(contract({ measurements: girths })));

      // 80.3 to 80.0 is 0.3 down, never the 0.25 between the stored values (review fix plan F2: the day measured
      // beside the figure, the unit on the change).
      expect(lines(host)).toEqual([
        ['80.0 cm · 22 Aug', '−0.3 cm since 2 Aug'],
        ['18.3 % · 22 Aug', '+0.3 % since 2 Aug'],
      ]);
    });

    it('writes them so in a coach’s read', async () => {
      const dashboard = contract({ measurements: girths });
      const { host } = await renderWith(
        of(dashboard),
        {
          getClientProgressDashboard: vi.fn(() => of(dashboard)) as never,
          getClientProgress: weighIns(90) as never,
          getClientTrainingPersonalRecords: noRecords() as never,
        },
        { clientId: 'client-9' },
      );

      expect(lines(host)[0]).toEqual(['80.0 cm · 22 Aug', '−0.3 cm since 2 Aug']);
    });
  });

  describe('Hide my weight line, in TB Gym’s own space', () => {
    const card = (host: HTMLElement) => query(host, '[data-weight-line]');

    it('offers Hide beside + Log weight while the card shows a weight', async () => {
      const { host } = await house(account(false));

      const foot = query(card(host), '.card-foot');
      expect(Array.from(foot.querySelectorAll('button')).map((button) => textOf(button))).toEqual([
        '+ Log weight',
        'Hide my weight line',
      ]);
      expect(card(host).querySelector('[data-figure]')).not.toBeNull();
      expect(card(host).querySelector('app-trend-chart')).not.toBeNull();
    });

    it('hides the figure, its change, the chart and All weigh-ins once saved, keeps + Log weight and the switch, and focuses the heading', async () => {
      const signedIn = account(false);
      const { fixture, host } = await house(signedIn);

      press(host, 'Hide my weight line');
      await settle(fixture);

      expect(signedIn.updateWeightLine).toHaveBeenCalledWith(true);
      expect(textOf(card(host).querySelector('[data-weight-hidden]'))).toBe(
        'Your weight line is hidden.',
      );
      for (const part of [
        '[data-figure]',
        '.delta',
        '.context',
        'app-trend-chart',
        '.date-span',
        'app-disclosure',
      ]) {
        expect(card(host).querySelector(part), part).toBeNull();
      }
      expect(card(host).textContent).not.toContain('81.5');
      expect(Array.from(card(host).querySelectorAll('button')).map((b) => textOf(b))).toEqual([
        '+ Log weight',
        'Show my weight line',
      ]);
      expect(host.querySelector('[data-period] .range')).not.toBeNull();
      expect(document.activeElement?.id).toBe('weight-heading');
      expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
    });

    it('draws nothing of the weight from the first frame for an account that hid it, and Show brings it back at once', async () => {
      const signedIn = account(true);
      const getMyProgress = weighIns(90);
      const { fixture, host } = await house(signedIn, contract(), {
        getMyProgress: getMyProgress as never,
      });

      expect(card(host).querySelector('[data-figure]')).toBeNull();
      expect(card(host).querySelector('app-trend-chart')).toBeNull();
      expect(host.textContent).not.toContain('81.5');
      expect(textOf(card(host).querySelector('[data-weight-hidden]'))).toBe(
        'Your weight line is hidden.',
      );
      const reads = getMyProgress.mock.calls.length;

      press(host, 'Show my weight line');
      await settle(fixture);

      expect(signedIn.updateWeightLine).toHaveBeenCalledWith(false);
      expect(textOf(card(host).querySelector('[data-figure]'))).toBe('81.5');
      expect(card(host).querySelector('app-trend-chart')).not.toBeNull();
      expect(card(host).querySelector('[data-weight-hidden]')).toBeNull();
      // Nothing is read again: the weigh-ins were there all along.
      expect(getMyProgress.mock.calls.length).toBe(reads);
      expect(document.activeElement?.id).toBe('weight-heading');
    });

    it('says a failed save under the button and leaves the card as it was', async () => {
      const signedIn = account(false, true);
      const { fixture, host } = await house(signedIn);

      const hide = press(host, 'Hide my weight line');
      hide.focus();
      await settle(fixture);

      expect(signedIn.updateWeightLine).toHaveBeenCalledWith(true);
      const failed = query(card(host), '[data-weight-line-failed]');
      expect(textOf(failed)).toBe('That didn’t save. Try again.');
      expect(failed.getAttribute('role')).toBe('alert');
      expect(card(host).querySelector('[data-figure]')).not.toBeNull();
      expect(card(host).querySelector('[data-weight-hidden]')).toBeNull();
      expect(document.activeElement).toBe(hide);
    });

    it('keeps the hidden card’s Show with no weigh-in in the period, and offers no Hide while nothing is shown', async () => {
      const empty = contract({ ...emptySections });
      const none = vi.fn(() =>
        of({ displayUnit: 'Kilogram', days: [], weeks: [], trend: TREND } as never),
      );
      const shown = await house(account(false), empty, { getMyProgress: none as never });
      expect(shown.host.querySelector('[data-hide-weight-line]')).toBeNull();
      expect(shown.host.querySelector('[data-weigh-in-optional]')).not.toBeNull();

      TestBed.resetTestingModule();
      const hidden = await house(account(true), empty, { getMyProgress: none as never });
      expect(hidden.host.querySelector('[data-show-weight-line]')).not.toBeNull();
      expect(hidden.host.querySelector('[data-weigh-in-optional]')).toBeNull();
    });

    it('shows no switch on a coach’s client’s own Progress, whatever the account says', async () => {
      const { host } = await renderWith(
        of(contract()),
        { getMyProgress: weighIns(90) as never },
        { providers: [account(true).provider] },
      );

      expect(host.querySelector('[data-hide-weight-line], [data-show-weight-line]')).toBeNull();
      expect(host.querySelector('[data-weight-hidden]')).toBeNull();
      expect(host.querySelector('[data-figure]')).not.toBeNull();
    });

    it('shows no switch on a coach’s read, whatever the coach’s own account says', async () => {
      const { host } = await renderWith(
        of(contract()),
        {
          getClientProgressDashboard: vi.fn(() => of(contract())) as never,
          getClientProgress: weighIns(90) as never,
          getClientTrainingPersonalRecords: noRecords() as never,
        },
        { clientId: 'client-9', house: true, providers: [account(true).provider] },
      );

      expect(host.querySelector('[data-hide-weight-line], [data-show-weight-line]')).toBeNull();
      expect(host.querySelector('[data-figure]')).not.toBeNull();
    });
  });
});
