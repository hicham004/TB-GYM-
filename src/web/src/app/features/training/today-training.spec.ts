import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  ClientSelfProfile,
  TenantMembership,
  TraineeAnswers,
} from '../../core/api/api.models';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientTrainingUpcomingView,
  ClientWorkoutView,
  MediaAccessView,
  WorkoutFinishSummaryView,
} from '../../core/api/generated';
import { InstallPrompt, type InstallOffer } from '../../core/pwa/install-prompt';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { button, field, fold, query, press, settle, toggleFold } from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { fakeHealthCheck } from '../../../testing/health-check';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { fakeMotion, type FakeMotion, provideFakeMotion } from '../../../testing/motion-fake';
import { endLine, houseProgramEndView } from '../../../testing/program-end-fixtures';
import { personalRecord, programSummary } from '../../../testing/share-card-fixtures';
import { fakeShareCardMaker } from '../../../testing/share-card-maker-fake';
import { ShareCardMaker } from '../share-cards/share-card-maker';
import { DemoClips } from './demo-clips';
import { TodayTraining } from './today-training';

/** A coach's own space, where the player keeps a coach's words (trainee fix plan CX03b2). */
const COACHS_SPACE: TenantMembership = {
  tenantId: 'tenant-1',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};

interface TodayTrainingMediaHarness {
  showMedia(assetId: string, event: Event, exerciseName?: string): Promise<void>;
}

/** Today with Lower A started: Back squat, its demos the ids given. */
function dayWithDemos(mediaAssetIds: string[]): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    workouts: [
      {
        sessionId: 'session-1',
        mesocycleId: 'mesocycle-1',
        workoutExecutionId: 'execution-1',
        name: 'Lower A',
        coachNotes: null,
        status: 'InProgress',
        notes: [],
        executionVersion: 3,
        exercises: [
          {
            prescriptionId: 'prescription-1',
            performanceId: 'exercise-performance-1',
            prescribedExerciseId: 'exercise-1',
            prescribedExerciseName: 'Back squat',
            actualExerciseId: 'exercise-1',
            actualExerciseName: 'Back squat',
            wasSubstituted: false,
            modificationPolicy: 'Locked',
            alternatives: [],
            coachNotes: null,
            mediaAssetIds,
            previousPerformance: null,
            sets: [],
          },
        ],
      },
    ],
  };
}

/** The upcoming read beside it: a program assigned, nothing else unfinished. */
function upcomingView(): ClientTrainingUpcomingView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    timeZoneId: 'Asia/Beirut',
    hasAssignedProgram: true,
    hasVisibleSessions: true,
    searchThrough: '2026-12-11',
    nextSession: null,
    unfinishedWorkouts: [],
    nextSkip: null,
    todayCoverage: null,
  };
}

/** An uploaded clip's grant: the same-origin address its cookie opens (MED-004). */
function clipGrant(assetId: string): MediaAccessView {
  return {
    assetId,
    kind: 'Video',
    source: 'Upload',
    contentType: 'video/webm',
    url: `/api/media/${assetId}/content`,
    expiresAtUtc: '2026-11-13T08:00:00Z',
    downloadAllowed: false,
  };
}

/** The player on that workout; motion as the fake says, or, with none, jsdom's reduced motion. */
async function renderWorkout(mediaAssetIds: string[], motion?: FakeMotion) {
  const grant = vi.fn((assetId: string) => of(clipGrant(assetId)));
  await TestBed.configureTestingModule({
    imports: [TodayTraining],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: {
          createMediaAccess: grant,
          getMyTrainingToday: () => of(dayWithDemos(mediaAssetIds)),
          getMyUpcomingTraining: () => of(upcomingView()),
          // A coach's client: the player asks who reads it on arrival (T3b).
          getSelfProfile: () => of(finishedProfile()),
        },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-1'),
          selectedMembership: signal(COACHS_SPACE),
        },
      },
      ...(motion ? [provideFakeMotion(motion)] : []),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TodayTraining);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, grant };
}

describe('TodayTraining media dialog', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('moves focus into the rendered dialog, closes on Escape, and restores focus', async () => {
    let releaseCsrf!: () => void;
    const csrfReady = new Promise<void>((resolve) => {
      releaseCsrf = resolve;
    });
    const access: MediaAccessView = {
      assetId: 'asset-1',
      kind: 'Image',
      source: 'Upload',
      contentType: 'image/png',
      url: '/api/media/asset-1/content',
      expiresAtUtc: '2026-08-21T18:00:00Z',
      downloadAllowed: false,
    };

    await TestBed.configureTestingModule({
      imports: [TodayTraining],
      providers: [
        provideRouter([]),
        {
          provide: ApiClient,
          useValue: {
            createMediaAccess: vi.fn(() => of(access)),
            getMyTrainingToday: () =>
              of({ isAllowed: false, workouts: [], accessReason: 'NoEntitlement' }),
            getMyUpcomingTraining: () =>
              of({ isAllowed: false, unfinishedWorkouts: [], accessReason: 'NoEntitlement' }),
            getSelfProfile: () => of(finishedProfile()),
          },
        },
        {
          provide: CsrfService,
          useValue: { refresh: vi.fn(() => csrfReady) },
        },
        {
          provide: TenantStore,
          useValue: {
            selectedTenantId: signal('tenant-1'),
            selectedMembership: signal(COACHS_SPACE),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TodayTraining);
    fixture.detectChanges();
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();

    let eventTarget: EventTarget | null = trigger;
    const open = (fixture.componentInstance as unknown as TodayTrainingMediaHarness).showMedia(
      access.assetId,
      {
        get currentTarget() {
          return eventTarget;
        },
      } as unknown as Event,
    );
    eventTarget = null;
    releaseCsrf();
    await open;
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const close = host.querySelector<HTMLButtonElement>('button[aria-label="Close media"]');
    expect(close).not.toBeNull();
    expect(document.activeElement).toBe(close);

    close!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('plays a YouTube demo in the same dialog after a press, and stops it when the dialog closes (R8.1)', async () => {
    const access: MediaAccessView = {
      assetId: 'asset-yt',
      kind: 'Video',
      source: 'ExternalEmbed',
      contentType: null,
      url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      expiresAtUtc: '2026-08-21T18:00:00Z',
      downloadAllowed: false,
      externalProvider: 'YouTube',
      watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    };
    await TestBed.configureTestingModule({
      imports: [TodayTraining],
      providers: [
        provideRouter([]),
        {
          provide: ApiClient,
          useValue: {
            createMediaAccess: vi.fn(() => of(access)),
            getMyTrainingToday: () =>
              of({ isAllowed: false, workouts: [], accessReason: 'NoEntitlement' }),
            getMyUpcomingTraining: () =>
              of({ isAllowed: false, unfinishedWorkouts: [], accessReason: 'NoEntitlement' }),
            getSelfProfile: () => of(finishedProfile()),
          },
        },
        { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
        {
          provide: TenantStore,
          useValue: {
            selectedTenantId: signal('tenant-1'),
            selectedMembership: signal(COACHS_SPACE),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TodayTraining);
    fixture.detectChanges();
    const trigger = document.createElement('button');
    document.body.append(trigger);
    await (fixture.componentInstance as unknown as TodayTrainingMediaHarness).showMedia(
      access.assetId,
      { currentTarget: trigger } as unknown as Event,
      'Back squat',
    );
    fixture.detectChanges();
    await fixture.whenStable();

    // C18's refusal is long gone; our own tile waits for a press, and nothing of YouTube's is here.
    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('[role="dialog"]')!;
    const tile = dialog.querySelector<HTMLButtonElement>('button[data-player-press]')!;
    expect(tile.getAttribute('aria-label')).toBe('Play Back squat, plays from YouTube');
    expect(dialog.querySelector('video, iframe, img')).toBeNull();
    const link = dialog.querySelector<HTMLAnchorElement>('[data-watch-external]')!;
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(host.textContent).not.toContain('not enabled for this beta');

    tile.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const frame = dialog.querySelector<HTMLIFrameElement>('iframe[data-player-frame]')!;
    expect(frame.getAttribute('src')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
    );
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.title).toBe('Back squat on YouTube');

    // The overlay's close: the frame leaves the page with it, so the sound stops.
    host.querySelector<HTMLButtonElement>('button[aria-label="Close media"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(frame.isConnected).toBe(false);
    expect(host.querySelector('iframe')).toBeNull();
    trigger.remove();
  });

  it('plays an uploaded video like a GIF while the clips play: muted, looping, inline, its controls kept (notes plan N9b4)', async () => {
    const { fixture, host, grant } = await renderWorkout(['clip-1'], fakeMotion({ allowed: true }));

    press(host, 'Watch demo 1');
    await settle(fixture);

    expect(grant).toHaveBeenCalledExactlyOnceWith('clip-1');
    const video = query<HTMLVideoElement>(host, '.media-overlay[role="dialog"] video');
    expect(video.getAttribute('src')).toBe('/api/media/clip-1/content');
    // The property, which mutes it; the attribute alone, written after the element is made, does not.
    expect(video.muted).toBe(true);
    expect(video.hasAttribute('muted')).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.autoplay).toBe(true);
    // The bigger view keeps the browser's controls: the sound, a pause and the whole screen.
    expect(video.controls).toBe(true);
    expect(video.getAttribute('controlsList')).toBe('nodownload');

    // The clips paused (the clip's own pause, or a list's): the bigger view waits for its controls.
    TestBed.inject(DemoClips).pause();
    await settle(fixture);
    expect(video.autoplay).toBe(false);
    expect(video.muted).toBe(true);
    expect(video.controls).toBe(true);
  });

  it('waits for its play control under reduced motion, still muted and looping', async () => {
    const { fixture, host } = await renderWorkout(['clip-1']);

    press(host, 'Watch demo 1');
    await settle(fixture);

    const video = query<HTMLVideoElement>(host, '.media-overlay[role="dialog"] video');
    expect(video.autoplay).toBe(false);
    expect(video.hasAttribute('autoplay')).toBe(false);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.controls).toBe(true);
  });
});

/** TB Gym's own space, whose trainees' programs carry a share of their max (CX20b3). */
const HOUSE: TenantMembership = {
  tenantId: 'tenant-1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

/** A set of Bench press: 5 reps at 97.5 kg, 70% of a 140 kg max, unless a test says otherwise. */
function benchSet(overrides: Partial<ClientSetView> = {}): ClientSetView {
  return {
    prescriptionId: 'prescription-bench-1',
    performanceId: 'performance-bench-1',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 5,
    prescribedRepetitionsMaximum: 5,
    prescribedLoad: 97.5,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'PercentageWorkingMax',
    loadStep: null,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 120,
    tempo: null,
    coachNotes: null,
    actualRepetitions: null,
    actualLoad: null,
    actualLoadUnit: null,
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
    maxShare: { percent: 70, max: 140, unit: 'Kilogram' },
    ...overrides,
  };
}

/** Bench press with a demo, how to do it and a swap the program allows: its first set logged, its second not. */
function bench(overrides: Partial<ClientExerciseView> = {}): ClientExerciseView {
  return {
    prescriptionId: 'prescription-bench',
    performanceId: 'exercise-performance-bench',
    prescribedExerciseId: 'exercise-bench',
    prescribedExerciseName: 'Bench press',
    actualExerciseId: 'exercise-bench',
    actualExerciseName: 'Bench press',
    wasSubstituted: false,
    modificationPolicy: 'CoachApprovedSwap',
    alternatives: [{ exerciseId: 'exercise-dumbbell', name: 'Dumbbell press' }],
    coachNotes: null,
    mediaAssetIds: ['clip-bench'],
    instructions: 'Lower the bar to your chest, then press.',
    previousPerformance: null,
    sets: [
      benchSet({
        actualRepetitions: 5,
        actualLoad: 97.5,
        actualLoadUnit: 'Kilogram',
        isCompleted: true,
      }),
      benchSet({
        prescriptionId: 'prescription-bench-2',
        performanceId: 'performance-bench-2',
        position: 2,
      }),
    ],
    ...overrides,
  };
}

/** Day B of Strength Base 1, started on Monday. */
function dayB(overrides: Partial<ClientWorkoutView> = {}): ClientWorkoutView {
  return {
    sessionId: 'session-b',
    mesocycleId: 'mesocycle-1',
    workoutExecutionId: 'execution-b',
    name: 'Day B',
    coachNotes: null,
    status: 'InProgress',
    exercises: [bench()],
    notes: [],
    executionVersion: 4,
    ...overrides,
  };
}

/**
 * The player on Day B (CX20b3): in Today's read, or, `finishOnly`, on Upcoming's first page alone, as CX20a2 lists a
 * workout left open when its plan stopped. A trainee of TB Gym's own space unless `membership` says otherwise; the
 * self-check owes its stop line to Day B and "I'm fasting" is on, so both lines would show.
 */
async function renderDayB(
  options: {
    finishOnly?: boolean;
    workout?: ClientWorkoutView;
    membership?: TenantMembership;
    /** What Finish answers (CX22c): the workout completed with this summary. */
    finishSummary?: Partial<WorkoutFinishSummaryView>;
    /** The reader's own profile beyond who they are (CX29b1): their answers, Max. */
    profile?: Partial<ClientSelfProfile>;
    /** What the browser can offer to install (CX29b2); the real service, which offers nothing in jsdom, without it. */
    installOffer?: InstallOffer;
  } = {},
) {
  const workout = options.workout ?? dayB();
  const membership = options.membership ?? HOUSE;
  const health = fakeHealthCheck();
  health.fake.owe(workout.workoutExecutionId);
  await TestBed.configureTestingModule({
    imports: [TodayTraining],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: {
          createMediaAccess: vi.fn((assetId: string) => of(clipGrant(assetId))),
          getMyTrainingToday: () =>
            of({
              ...dayWithDemos([]),
              localDate: '2026-12-11',
              workouts: options.finishOnly ? [] : [workout],
            }),
          getMyUpcomingTraining: () =>
            of({
              ...upcomingView(),
              localDate: '2026-12-11',
              unfinishedWorkouts: options.finishOnly
                ? [
                    {
                      date: '2026-12-07',
                      timeZoneId: 'Asia/Beirut',
                      workout,
                      hasMoreNotes: false,
                      finishOnly: true,
                      programName: 'Strength Base 1',
                    },
                  ]
                : [],
            }),
          getSelfProfile: () =>
            of(finishedProfile({ selfDirected: membership.isHouse === true, ...options.profile })),
          completeMyWorkout: vi.fn(() =>
            of({
              id: workout.workoutExecutionId,
              status: 'Completed',
              version: 5,
              startedAtUtc: '2026-12-11T07:00:00Z',
              completedAtUtc: '2026-12-11T07:40:00Z',
              finishSummary: {
                durationSeconds: 2400,
                completedSetCount: 1,
                totalSetCount: 2,
                volume: [],
                personalRecords: [],
                startingLines: [],
                ...options.finishSummary,
              },
            }),
          ),
        },
      },
      { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-1'),
          selectedMembership: signal(membership),
        },
      },
      health.provider,
      fakeFasting().provider,
      ...(options.installOffer === undefined
        ? []
        : [
            {
              provide: InstallPrompt,
              useValue: {
                offer: signal<InstallOffer>(options.installOffer),
                bannerOffer: signal<InstallOffer>(options.installOffer),
                install: vi.fn(() => Promise.resolve('dismissed')),
                dismissBanner: vi.fn(),
              },
            },
          ]),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TodayTraining);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

const BANNER =
  'This program’s plan isn’t running now. You can’t log more here. Finish the workout to keep what you logged.';
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const targets = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.set-card .prescription'), (line) => textOf(line));

describe('TodayTraining, a workout left open when its plan stopped (the trainee fix plan’s CX20b3)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('marked finish-only by the read: the banner first, every box, tick, swap and the unit switch off, no note box, Finish on, the demo open', async () => {
    const { fixture, host } = await renderDayB({ finishOnly: true });

    const banner = query<HTMLElement>(host, '[data-finish-only]');
    expect(textOf(banner)).toBe(BANNER);
    expect(banner.getAttribute('role')).toBe('note');
    expect(banner.hasAttribute('aria-live')).toBe(false);
    // First in the quiet lines' place, before the exercise; the self-check's and the fasting lines do not show (L197).
    expect(banner.parentElement!.classList).toContain('player-body');
    expect(banner.parentElement!.firstElementChild).toBe(banner);
    expect(host.querySelector('[data-stop-line]')).toBeNull();
    expect(host.querySelector('[data-fasting-line]')).toBeNull();

    // Switched off, not hidden: the boxes and steppers of the set not logged, its tick, Edit set on the logged one.
    const open = host.querySelectorAll<HTMLElement>('.set-card')[1];
    const controls = open.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      '.set-inputs input, .set-inputs button',
    );
    expect(controls).toHaveLength(6);
    expect([...controls].every((control) => control.disabled)).toBe(true);
    expect(button(open, 'Log set').disabled).toBe(true);
    expect(button(host, 'Edit set').disabled).toBe(true);
    const units = host.querySelectorAll<HTMLInputElement>('.unit-choice input');
    expect(units).toHaveLength(2);
    expect([...units].every((unit) => unit.disabled)).toBe(true);
    expect(button(host, 'Swap exercise').disabled).toBe(true);
    // More options keeps its fold, its boxes off.
    await toggleFold(fixture, open, 'More options');
    const more = open.querySelectorAll<HTMLInputElement>('.set-note input');
    expect(more).toHaveLength(3);
    expect([...more].every((box) => box.disabled)).toBe(true);
    // No note box.
    expect(host.querySelector('textarea[name="workout-note"]')).toBeNull();
    expect(host.textContent).not.toContain('Workout note');

    // What stays: the logged set, the demo, How to do it, Plates on the target, Finish.
    expect(textOf(host.querySelector('.logged-set'))).toBe('97.5 kg × 5');
    expect(button(host, 'Watch demo 1').disabled).toBe(false);
    expect(host.querySelector('app-disclosure.exercise-how')).not.toBeNull();
    expect(button(open, '97.5 kg').disabled).toBe(false);
    expect(button(host, 'Finish workout').disabled).toBe(false);
  });

  it('not marked, the same workout runs as before: no banner, the boxes on, the note box, both quiet lines', async () => {
    const { host } = await renderDayB();

    expect(host.querySelector('[data-finish-only]')).toBeNull();
    expect(host.querySelector('[data-stop-line]')).not.toBeNull();
    expect(host.querySelector('[data-fasting-line]')).not.toBeNull();
    expect(field(host, 'Reps').disabled).toBe(false);
    expect(button(host.querySelectorAll<HTMLElement>('.set-card')[1], 'Log set').disabled).toBe(
      false,
    );
    expect(button(host, 'Edit set').disabled).toBe(false);
    expect(button(host, 'Swap exercise').disabled).toBe(false);
    expect(host.querySelector('.unit-choice input:disabled')).toBeNull();
    expect(fold(host, 'Workout note')).toBeTruthy();
  });

  it('leaves a coach’s client’s player as it was', async () => {
    const coachsSpace: TenantMembership = {
      tenantId: 'tenant-1',
      tenantName: 'Atlas Performance',
      tenantSlug: 'atlas-performance',
      role: 'Client',
    };
    const { host } = await renderDayB({
      membership: coachsSpace,
      workout: dayB({ exercises: [bench({ sets: [benchSet({ maxShare: null })] })] }),
    });

    expect(host.querySelector('[data-finish-only]')).toBeNull();
    expect(field(host, 'Reps').disabled).toBe(false);
    expect(fold(host, 'Note for your coach')).toBeTruthy();
    expect(targets(host)).toEqual([
      'Target: 5 reps · 97.5 kg · RPE 8 · about 2 reps left · rest 2:00',
    ]);
  });

  it('says the share of the max after the target’s weight, as sent, in kg and in lb', async () => {
    const shares = dayB({
      exercises: [
        bench({
          sets: [
            benchSet(),
            benchSet({
              prescriptionId: 'prescription-bench-2',
              performanceId: 'performance-bench-2',
              position: 2,
              prescribedLoad: 102.5,
              maxShare: { percent: '72.500', max: '140.000', unit: 'Kilogram' },
            }),
            benchSet({
              prescriptionId: 'prescription-bench-3',
              performanceId: 'performance-bench-3',
              position: 3,
              prescribedLoad: 215,
              prescribedLoadUnit: 'Pound',
              maxShare: { percent: 70, max: 305, unit: 'Pound' },
            }),
            benchSet({
              prescriptionId: 'prescription-bench-4',
              performanceId: 'performance-bench-4',
              position: 4,
              maxShare: null,
            }),
          ],
        }),
      ],
    });
    const { host } = await renderDayB({ workout: shares });

    expect(targets(host)).toEqual([
      'Target: 5 reps · 97.5 kg · 70% of your 140 kg max · RPE 8 · about 2 reps left · rest 2:00',
      'Target: 5 reps · 102.5 kg · 72.5% of your 140 kg max · RPE 8 · about 2 reps left · rest 2:00',
      'Target: 5 reps · 215 lb · 70% of your 305 lb max · RPE 8 · about 2 reps left · rest 2:00',
      'Target: 5 reps · 97.5 kg · RPE 8 · about 2 reps left · rest 2:00',
    ]);
    // Text after the Plates button, never inside it (L199), with "140 kg max" held on one line.
    const first = host.querySelector<HTMLElement>('.set-card .prescription')!;
    expect(textOf(first.querySelector('button.target-weight'))).toBe('97.5 kg');
    const phrase = first.querySelector<HTMLElement>('[data-max-share]')!;
    expect(phrase.closest('button')).toBeNull();
    expect(phrase.textContent).toBe('70% of your 140\u00A0kg\u00A0max');
    // The weight holds the dot before the share, so the dot never stands alone on a line; a target with no share is
    // not held.
    const load = first.querySelector<HTMLElement>('.target-load')!;
    expect(textOf(load)).toBe('97.5 kg \u00B7');
    expect(load.contains(phrase)).toBe(false);
    const lines = host.querySelectorAll<HTMLElement>('.set-card .prescription');
    expect(lines[3].querySelector('.target-load')).toBeNull();
  });

  it('says no share for a lift swapped in, whose weight is not the program’s', async () => {
    const swapped = dayB({
      exercises: [
        bench({
          actualExerciseId: 'exercise-dumbbell',
          actualExerciseName: 'Dumbbell press',
          wasSubstituted: true,
          sets: [benchSet()],
        }),
      ],
    });
    const { host } = await renderDayB({ workout: swapped });

    expect(host.querySelector('[data-max-share]')).toBeNull();
    expect(targets(host)).toEqual(['Target: 5 reps · RPE 8 · about 2 reps left · rest 2:00']);
  });
});

describe('TodayTraining, the finish that completes a program (the trainee fix plan’s CX22c)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Strength Base 1's end as Day B's finish carries it, on the player's day (Fri 11 Dec 2026). */
  const end = () =>
    houseProgramEndView({
      today: '2026-12-11',
      firstWorkoutOn: '2026-11-16',
      lastWorkoutOn: '2026-12-11',
      lines: [
        endLine({
          exerciseId: 'exercise-bench',
          exerciseName: 'Bench press',
          first: { on: '2026-11-16', repetitions: 5, load: 90 },
          last: { on: '2026-12-11', repetitions: 5, load: 97.5 },
        }),
      ],
    });

  async function finishIt(fixture: Awaited<ReturnType<typeof renderDayB>>['fixture']) {
    const host = fixture.nativeElement as HTMLElement;
    press(host, 'Finish workout');
    await settle(fixture);
    press(document.querySelector<HTMLElement>('[role="dialog"]')!, 'Confirm finish');
    await settle(fixture);
    await settle(fixture);
    return query<HTMLElement>(host, '.finish-summary');
  }

  it('says "PROGRAM COMPLETE", the marked lift’s line and the ways on under the one line, and still offers the program’s card', async () => {
    const { fixture, host } = await renderDayB({
      finishSummary: {
        finishedProgram: programSummary({ name: 'Strength Base 1' }),
        personalRecords: [personalRecord()],
        programEnd: end(),
      },
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, '.eyebrow'))).toBe('PROGRAM COMPLETE');
    expect(query(summary, '.eyebrow').hasAttribute('data-finish-program')).toBe(true);
    expect(textOf(summary)).not.toContain('SESSION COMPLETE');
    // The heading, the records and the way back stay as built, and the heading still takes focus.
    const heading = query<HTMLElement>(summary, 'h2');
    expect(textOf(heading)).toBe('Workout done.');
    expect(document.activeElement).toBe(heading);
    const part = query<HTMLElement>(summary, 'app-program-end');
    expect(part.previousElementSibling?.matches('.finish-line')).toBe(true);
    expect(part.querySelector('[data-program-end="program"]')).not.toBeNull();
    expect(textOf(query(part, '[data-end-line]')).replace(/\u00a0/g, ' ')).toBe(
      'Bench press: 90 kg × 5 on day 1, 97.5 kg × 5 today',
    );
    const again = query<HTMLAnchorElement>(part, 'a[data-end-again]');
    expect(textOf(again)).toBe('Run it again, heavier');
    expect(again.getAttribute('aria-label')).toBe('Run Strength Base 1 again, heavier');
    expect(again.getAttribute('href')).toBe('/training/house-programs/listing-strength-base-1');
    const next = query<HTMLAnchorElement>(part, 'a[data-end-next-program]');
    expect(textOf(next)).toBe('Next: Strength Base 2');
    expect(next.getAttribute('href')).toBe('/training/house-programs/listing-strength-base-2');
    expect(part.querySelector('[data-end-coach]')).toBeNull();
    expect(textOf(query(summary, 'h3'))).toBe('New records');
    // The program's card leads the teaser, as built (M9).
    expect(textOf(query(summary, 'app-share-teaser .kicker'))).toBe('Program complete');
    expect(query(summary, '.finish-home').getAttribute('href')).toBe('/');
  });

  it('keeps "SESSION COMPLETE" and draws no end on a finish that completes nothing', async () => {
    const { fixture, host } = await renderDayB({ finishSummary: { programEnd: null } });
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, '.eyebrow'))).toBe('SESSION COMPLETE');
    expect(summary.querySelector('[data-finish-program]')).toBeNull();
    expect(summary.querySelector('app-program-end')).toBeNull();
  });

  it('changes nothing in a coach’s space, whatever the summary holds', async () => {
    const { fixture, host } = await renderDayB({
      membership: { ...HOUSE, tenantId: 'atlas', isHouse: false },
      finishSummary: { finishedProgram: programSummary(), programEnd: end() },
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, '.eyebrow'))).toBe('SESSION COMPLETE');
    expect(summary.querySelector('[data-finish-program]')).toBeNull();
    expect(summary.querySelector('app-program-end')).toBeNull();
    // The program's card is offered as before.
    expect(textOf(query(summary, 'app-share-teaser .kicker'))).toBe('Program complete');
  });
});

describe('TodayTraining, the calendar ask at a first finish (the trainee fix plan’s CX29b1)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Monday and Thursday chosen on the first run. */
  const chosen: TraineeAnswers = {
    experience: 'UnderAYear',
    place: 'Gym',
    days: ['Monday', 'Thursday'],
    daysPerWeek: 2,
    daysPerWeekNotSure: false,
    goal: 'GetStronger',
  };

  async function finishIt(fixture: Awaited<ReturnType<typeof renderDayB>>['fixture']) {
    const host = fixture.nativeElement as HTMLElement;
    press(host, 'Finish workout');
    await settle(fixture);
    press(document.querySelector<HTMLElement>('[role="dialog"]')!, 'Confirm finish');
    await settle(fixture);
    await settle(fixture);
    return query<HTMLElement>(host, '.finish-summary');
  }

  const ask = (summary: HTMLElement) => summary.querySelector<HTMLElement>('app-finish-calendar');

  it('asks a trainee’s first finish in TB Gym’s own space, from when the workout started, and “Not now” goes on to Back to Today', async () => {
    // Day B finished on Friday 11 December 2026 at 09:40 in Beirut, after 40 minutes: it began at 09:00.
    const { fixture, host } = await renderDayB({
      profile: { answers: chosen },
      finishSummary: { firstWorkout: true },
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    const part = ask(summary)!;
    expect(textOf(query(part, 'h3'))).toBe('Want a reminder before Monday’s session?');
    expect(field(part, 'Session time').value).toBe('09:00');
    expect(query(part, 'a[data-calendar-add]').getAttribute('href')).toBe(
      '/api/client-profile/me/training-calendar?at=09:00&tenantId=tenant-1',
    );
    // The heading keeps focus; the ask sits before the way back and asks no days a week.
    expect(document.activeElement).toBe(query(summary, 'h2'));
    expect(
      part.compareDocumentPosition(query(summary, '.finish-home')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(summary.querySelector('[data-days-question]')).toBeNull();

    press(part, 'Not now');
    await settle(fixture);

    expect(ask(summary)).toBeNull();
    expect(document.activeElement).toBe(query(summary, '.finish-home'));
  });

  it('asks under "Next:" when the next session falls on a chosen day, never when it falls on another', async () => {
    for (const [date, asked] of [
      ['2026-12-14', true],
      ['2026-12-15', false],
    ] as const) {
      const { fixture, host } = await renderDayB({
        profile: { answers: chosen },
        finishSummary: {
          firstWorkout: true,
          next: { date, name: 'Strength Base 1 · Day A', letter: null },
        },
      });
      document.body.append(host);

      const summary = await finishIt(fixture);

      const next = query<HTMLElement>(summary, '[data-finish-next]');
      if (asked) {
        expect(next.nextElementSibling?.tagName.toLowerCase()).toBe('app-finish-calendar');
      } else {
        expect(ask(summary)).toBeNull();
      }
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('never asks at a second finish, a trainee Max coaches, or in a coach’s space', async () => {
    for (const options of [
      { profile: { answers: chosen }, finishSummary: { firstWorkout: false } },
      { profile: { answers: chosen }, finishSummary: {} },
      {
        profile: { answers: chosen, coachedByTheHouse: true },
        finishSummary: { firstWorkout: true },
      },
      {
        membership: { ...HOUSE, tenantId: 'atlas', isHouse: false },
        profile: { answers: chosen },
        finishSummary: { firstWorkout: true },
      },
    ]) {
      const { fixture, host } = await renderDayB(options);
      document.body.append(host);

      const summary = await finishIt(fixture);

      expect(ask(summary)).toBeNull();
      expect(summary.querySelector('[data-calendar-ask]')).toBeNull();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });
});

describe('TodayTraining, the install moment at a first finish (the trainee fix plan’s CX29b2)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Monday and Thursday chosen on the first run: the calendar ask shows first. */
  const chosen: TraineeAnswers = {
    experience: 'UnderAYear',
    place: 'Gym',
    days: ['Monday', 'Thursday'],
    daysPerWeek: 2,
    daysPerWeekNotSure: false,
    goal: 'GetStronger',
  };
  /** A logger who kept a count: no calendar ask. */
  const counted: TraineeAnswers = { ...chosen, days: [], daysPerWeek: 3 };

  async function finishIt(fixture: Awaited<ReturnType<typeof renderDayB>>['fixture']) {
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    press(host, 'Finish workout');
    await settle(fixture);
    press(document.querySelector<HTMLElement>('[role="dialog"]')!, 'Confirm finish');
    await settle(fixture);
    await settle(fixture);
    return query<HTMLElement>(host, '.finish-summary');
  }

  const card = (summary: HTMLElement) =>
    summary.querySelector<HTMLElement>('app-install-card section[data-install="finish"]');

  it('waits for the calendar ask; after its “Not now” the card shows and its heading takes focus; its own “Not now” goes on to Back to Today', async () => {
    const { fixture } = await renderDayB({
      profile: { answers: chosen },
      finishSummary: { firstWorkout: true },
      installOffer: 'ios',
    });

    const summary = await finishIt(fixture);

    expect(summary.querySelector('app-finish-calendar')).not.toBeNull();
    expect(card(summary)).toBeNull();

    press(query(summary, 'app-finish-calendar'), 'Not now');
    await settle(fixture);

    const shown = card(summary)!;
    expect(shown).not.toBeNull();
    expect(textOf(query(shown, 'h3'))).toBe('Keep TB Gym on your home screen');
    expect(shown.querySelectorAll('li')).toHaveLength(4);
    expect(document.activeElement).toBe(query(shown, 'h3'));
    // After the finish's other parts, before the way back.
    expect(
      shown.compareDocumentPosition(query(summary, '.finish-home')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    press(shown, 'Not now');
    await settle(fixture);

    expect(card(summary)).toBeNull();
    expect(document.activeElement).toBe(query(summary, '.finish-home'));
  });

  it('comes under the calendar ask’s line once “Add to my calendar” is pressed, the line keeping focus', async () => {
    const { fixture } = await renderDayB({
      profile: { answers: chosen },
      finishSummary: { firstWorkout: true },
      installOffer: 'prompt',
    });

    const summary = await finishIt(fixture);
    const link = query<HTMLAnchorElement>(summary, 'a[data-calendar-add]');
    link.addEventListener('click', (event) => event.preventDefault(), { once: true });
    link.click();
    await settle(fixture);
    await settle(fixture);

    const line = query<HTMLElement>(summary, '[data-calendar-added]');
    const shown = card(summary)!;
    expect(textOf(shown.querySelector('.body p'))).toBe('It opens straight to your week.');
    expect(line.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(line);
  });

  it('shows at once where no calendar ask shows, for a trainee and for one Max coaches', async () => {
    for (const profile of [
      { answers: counted },
      { answers: chosen, coachedByTheHouse: true },
    ] as const) {
      const { fixture } = await renderDayB({
        profile,
        finishSummary: { firstWorkout: true },
        installOffer: 'prompt',
      });

      const summary = await finishIt(fixture);

      expect(summary.querySelector('app-finish-calendar')).toBeNull();
      expect(card(summary)).not.toBeNull();
      expect([...card(summary)!.querySelectorAll('button')].map((b) => textOf(b))).toEqual([
        'Install app',
        'Not now',
      ]);
      // "Workout done." keeps focus: the card is not an arrival.
      expect(document.activeElement).toBe(query(summary, 'h2'));
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('never shows at a later finish, at a finish that does not say, or in a coach’s space', async () => {
    for (const options of [
      { profile: { answers: counted }, finishSummary: { firstWorkout: false } },
      { profile: { answers: counted }, finishSummary: {} },
      {
        membership: { ...HOUSE, tenantId: 'atlas', isHouse: false },
        profile: { answers: counted },
        finishSummary: { firstWorkout: true },
      },
    ]) {
      const { fixture } = await renderDayB({ ...options, installOffer: 'prompt' });

      const summary = await finishIt(fixture);

      expect(summary.querySelector('app-install-card')).toBeNull();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('after the calendar ask’s “Not now” goes on to Back to Today where the browser offers nothing', async () => {
    const { fixture } = await renderDayB({
      profile: { answers: chosen },
      finishSummary: { firstWorkout: true },
      installOffer: null,
    });

    const summary = await finishIt(fixture);
    press(query(summary, 'app-finish-calendar'), 'Not now');
    await settle(fixture);

    expect(summary.querySelector('app-install-card section')).toBeNull();
    expect(document.activeElement).toBe(query(summary, '.finish-home'));
  });
});

describe('TodayTraining, one way of writing a set in a coach’s client’s player (the trainee fix plan’s CX36b1, L366)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('writes reps alone “8 reps” and a weight alone “60 kg”, logged and last time; a weighted set, the boxes and Plates as before', async () => {
    const lifted = bench({
      previousPerformance: {
        date: '2026-12-04',
        bestLoad: null,
        unit: null,
        repetitions: 8,
        rpe: null,
        sets: [
          { position: 1, repetitions: 8, load: null, loadUnit: null, rpe: null },
          { position: 2, repetitions: null, load: 60, loadUnit: 'Kilogram', rpe: null },
        ],
      },
      sets: [
        benchSet({ actualRepetitions: 8, isCompleted: true }),
        benchSet({
          prescriptionId: 'prescription-bench-2',
          performanceId: 'performance-bench-2',
          position: 2,
          actualLoad: 60,
          actualLoadUnit: 'Kilogram',
          isCompleted: true,
        }),
        benchSet({
          prescriptionId: 'prescription-bench-3',
          performanceId: 'performance-bench-3',
          position: 3,
          actualRepetitions: 5,
          actualLoad: 60,
          actualLoadUnit: 'Kilogram',
          isCompleted: true,
        }),
        benchSet({
          prescriptionId: 'prescription-bench-4',
          performanceId: 'performance-bench-4',
          position: 4,
        }),
      ],
    });
    const { host } = await renderDayB({
      workout: dayB({ exercises: [lifted] }),
      membership: COACHS_SPACE,
    });

    expect(Array.from(host.querySelectorAll('.logged-set'), (line) => textOf(line))).toEqual([
      '8 reps',
      '60 kg',
      '60 kg × 5',
    ]);
    expect(textOf(query(host, '.previous-performance strong'))).toBe('8 reps');
    const cards = host.querySelectorAll<HTMLElement>('.set-card');
    expect(textOf(query(cards[0], '.set-previous'))).toBe('Last time 8 reps');
    expect(textOf(query(cards[1], '.set-previous'))).toBe('Last time 60 kg');
    // The set still to log keeps a coach's boxes and the head, Plates and the target weight's tap.
    expect(field(cards[3], 'Actual load')).toBeTruthy();
    expect(field(cards[3], 'Actual repetitions')).toBeTruthy();
    expect(
      Array.from(query(host, '.set-head').querySelectorAll('span'), (span) => textOf(span)),
    ).toEqual(['Set', 'Last time', 'Load', 'Reps', '']);
    expect(button(host, 'Plates').disabled).toBe(false);
    expect(button(cards[3], '97.5 kg').disabled).toBe(false);
    expect(host.textContent).not.toContain('Seconds');
    expect(host.textContent).not.toContain('Added weight');
  });
});
