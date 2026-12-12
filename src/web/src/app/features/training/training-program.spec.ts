import { signal, type Provider } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type {
  ClientProgramSessionView,
  ClientTrainingUpcomingView,
  OwnWorkoutView,
} from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { button, field, fill, menuChoices, press, query, settle } from '../../../testing/dom';
import { fakeHealthCheck } from '../../../testing/health-check';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { AuthStore } from '../../core/auth/auth.store';
import { ownWorkout } from '../../../testing/own-workout-day-fixtures';
import {
  routineExerciseView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { programSummary } from '../../../testing/share-card-fixtures';
import { fakeShareCardMaker } from '../../../testing/share-card-maker-fake';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import {
  historyItem,
  historyPage,
  nextProgramView,
  PROGRAM_TODAY,
  programSession,
  programView,
} from '../../../testing/training-program-fixtures';
import { ShareCardMaker } from '../share-cards/share-card-maker';
import { UiToast } from '../../ui/toast';
import { OwnWorkoutApi } from './own-workout-api';
import { houseProgramEndView } from '../../../testing/program-end-fixtures';
import type { ProgramEndView } from '../../core/api/generated';
import { ProgramEndApi } from './program-end-api';
import { mapProgramEnd } from './program-end.models';
import { TrainingProgram } from './training-program';

/** Upcoming training as the server reads it: a trainee's open program counts while its plan grants. */
function upcomingView(
  overrides: Partial<ClientTrainingUpcomingView> = {},
): ClientTrainingUpcomingView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: PROGRAM_TODAY,
    timeZoneId: 'Asia/Beirut',
    hasAssignedProgram: true,
    hasVisibleSessions: true,
    searchThrough: '2026-12-29',
    nextSession: null,
    unfinishedWorkouts: [],
    nextSkip: null,
    todayCoverage: null,
    ...overrides,
  };
}

async function render(
  api: Partial<Record<keyof ApiClient, unknown>> = {},
  access = fakeClientAccess(),
  url = '/',
  /** Overrides any `OwnWorkoutApi` method: a workout of one's own (notes plan N9b3). */
  own: Record<string, unknown> = {},
  /**
   * The health self-check (CX15): faked to go on unless told; 'real' runs the gate itself, with its sheet, in TB Gym's
   * own space when `house` says so (a coach's space otherwise).
   */
  gate: { healthCheck?: ReturnType<typeof fakeHealthCheck> | 'real'; house?: boolean } = {},
  /** Any other provider: a finished program's end read (CX22c). */
  providers: Provider[] = [],
) {
  const selectedTenantId = signal<string | null>('tenant-1');
  const health = gate.healthCheck ?? fakeHealthCheck();
  const client = {
    getMyTrainingProgram: vi.fn(() => of(programView())),
    getMyWorkoutHistory: vi.fn(() => of(historyPage())),
    // Training asks who reads it whenever it is open (notes plan N9c4): a coach's client unless told.
    getSelfProfile: vi.fn(() => of(finishedProfile())),
    // A trainee's running program of TB Gym's is still under its plan unless told (TRN-034).
    getMyUpcomingTraining: vi.fn(() => of(upcomingView())),
    ...api,
  };
  const ownApi = {
    // A new workout of one's own, as the server starts it (TRN-033).
    start: vi.fn((fromWorkoutId?: string | null) =>
      of(ownWorkout({ workoutExecutionId: fromWorkoutId ? 'own-copy' : 'own-new', version: 1 })),
    ),
    // The house keeps routines switched off unless told (T10b): every routine route answers 404.
    routines: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
    ...own,
  };
  await TestBed.configureTestingModule({
    imports: [TrainingProgram],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: client },
      { provide: OwnWorkoutApi, useValue: ownApi },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId,
          selectedMembership: signal({ tenantId: 'tenant-1', isHouse: gate.house ?? false }),
        },
      },
      { provide: ClientAccessStore, useValue: access },
      { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
      { provide: CsrfService, useValue: { refresh: vi.fn().mockResolvedValue(undefined) } },
      { provide: AuthStore, useValue: { user: signal({ id: 'account-1' }) } },
      ...(health === 'real' ? [] : [health.provider]),
      ...providers,
    ],
  }).compileComponents();
  // A notice's link arrives in the address (`?week=2`), read when the page is created.
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(TrainingProgram);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const textOf = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** What a screen reader hears: decoration marked aria-hidden is left out. */
  const spoken = (element: Element | null | undefined) => {
    const copy = element?.cloneNode(true) as Element | undefined;
    copy?.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
    return textOf(copy);
  };
  return {
    host,
    client,
    ownApi,
    selectedTenantId,
    settle: () => settle(fixture),
    textOf,
    spoken,
    read: () => textOf(host),
  };
}

// jsdom has no scrolling; the link tests stub it and put back what was there.
const originalScrollIntoView = Element.prototype.scrollIntoView;

/** The newest open dialog, which the kit renders outside the component. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

describe('TrainingProgram', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('does not focus a week number reused by a different program', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await render({}, fakeClientAccess(), '/?week=2&program=another-program');
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('does not focus an unshared week after a notification was delivered', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await render({}, fakeClientAccess(), '/?week=4');
    expect(scrolled).not.toHaveBeenCalled();
  });

  describe('a next program shown early (critique B18)', () => {
    const beside = programView({ nextProgram: nextProgramView() });

    it('lists it under the weeks, week by week, with nothing to start', async () => {
      const {
        host,
        settle: redraw,
        textOf,
      } = await render({
        getMyTrainingProgram: vi.fn(() => of(beside)),
      });

      const section = host.querySelector('section[aria-labelledby="next-program-heading"]')!;
      expect(textOf(section.querySelector('h2'))).toBe('Next program');
      expect(textOf(section.querySelector('.block-dates'))).toBe(
        'Summer Strength · Starts Mon 12 Oct',
      );
      const rows = [...section.querySelectorAll<HTMLButtonElement>('button.week-row')];
      expect(rows.map(textOf)).toEqual(['Week 1, 2 sessions', 'Week 2, 1 session']);
      expect(rows[0].getAttribute('aria-controls')).toBe('next-week-1');

      rows[0].click();
      await redraw();
      const sessions = [...section.querySelectorAll('.session')];
      expect(sessions.map((session) => session.tagName)).toEqual(['DIV', 'DIV']);
      expect(textOf(sessions[0])).toContain('Squat day');
      expect(section.querySelector('.do-now, a')).toBeNull();
      // The running program's own week 2 stays closed: the two programs' weeks are apart.
      expect(host.querySelector('#week-2')).toBeNull();
    });

    it('follows a notice to the week of the next program', async () => {
      Element.prototype.scrollIntoView = vi.fn();
      const { host, settle: redraw } = await render(
        { getMyTrainingProgram: vi.fn(() => of(beside)) },
        fakeClientAccess(),
        '/?week=2&program=block-2',
      );
      await redraw();

      expect(host.querySelector('#next-week-2')).not.toBeNull();
      expect(host.querySelector('#week-2')).toBeNull();
    });

    it('reads as the program itself while training is closed, without the closed card', async () => {
      const closed = programView({
        isAllowed: false,
        accessReason: 'NotStarted',
        nextProgramStartDate: '2026-10-12',
        program: nextProgramView(),
      });
      const { host, textOf } = await render({ getMyTrainingProgram: vi.fn(() => of(closed)) });

      expect(host.querySelector('.state-card')).toBeNull();
      const hero = host.querySelector('.hero')!;
      expect(textOf(hero.querySelector('.hero-eyebrow'))).toBe('Starts Mon 12 Oct');
      expect([...hero.querySelectorAll('.hero-chips li')].map(textOf)).toEqual([
        '3 sessions',
        'Ends Sun 25 Oct',
      ]);
      expect(textOf(hero.querySelector('.hero-today'))).toBe('Next: Mon 12 Oct · Squat day');
      expect(hero.querySelector('a.hero-action')).toBeNull();
      const week = host.querySelector('section[aria-labelledby="focus-heading"]')!;
      expect(week.querySelector('.block-meta')).toBeNull();
      expect(host.querySelector('#history-heading')).toBeNull();
    });

    it('still says why when training is closed and nothing is shown', async () => {
      const closed = programView({ isAllowed: false, accessReason: 'NotStarted', program: null });
      const { host, textOf } = await render({ getMyTrainingProgram: vi.fn(() => of(closed)) });

      expect(textOf(host.querySelector('.state-card h2'))).toBe('Training is not available');
    });
  });

  it('leads with the program, its week, what is done and missed, and today’s workout', async () => {
    const { host, read, textOf } = await render();

    expect(document.activeElement?.tagName).toBe('H1');
    const hero = host.querySelector('.hero')!;
    expect(textOf(hero.querySelector('.hero-eyebrow'))).toBe('Week 3 of 4');
    expect(textOf(hero.querySelector('h2'))).toBe('Strength Foundations');
    expect([...hero.querySelectorAll('.hero-chips li')].map(textOf)).toEqual([
      '4 of 6 sessions done',
      '1 missed',
      'Ends Sun 11 Oct',
    ]);
    expect(hero.querySelectorAll('.hero-weeks li')).toHaveLength(4);
    expect(textOf(hero.querySelector('.hero-today'))).toBe('Today: Lower A');
    const start = hero.querySelector('a.hero-action')!;
    expect(textOf(start)).toBe('Start workout');
    expect(start.getAttribute('href')).toBe('/training/today?sessionId=s6');
    // The engine's words stay in the engine (§6).
    expect(read()).not.toMatch(/mesocycle|snapshot|WorkoutThenScheduledDate/i);
  });

  it('lists this week with each session’s state and links only what the player can open', async () => {
    const { host, textOf, spoken } = await render();

    const week = host.querySelector('section[aria-labelledby="focus-heading"]')!;
    expect(textOf(week.querySelector('h2'))).toBe('This week');
    expect(textOf(week.querySelector('.block-meta'))).toBe('1 of 2 done');
    const sessions = [...week.querySelectorAll('.session')];
    expect(sessions.map(spoken)).toEqual([
      'Mon 28 Sep, Upper A, 4 exercises · 12 sets, Done',
      'Wed 30 Sep, Lower A, 4 exercises · 12 sets, Today',
    ]);
    expect(sessions.map((session) => session.tagName)).toEqual(['DIV', 'A']);
    expect(sessions[1].getAttribute('href')).toBe('/training/today?sessionId=s6');
  });

  it('labels the program’s week with its number and days, apart from Today’s calendar week', async () => {
    const { host, textOf } = await render();

    const week = host.querySelector('section[aria-labelledby="focus-heading"]')!;
    expect(textOf(week.querySelector('.block-dates'))).toBe('Week 3 · Mon 28 Sep – Sun 4 Oct');
  });

  it('starts a missed session late after asking, and opens the player on it', async () => {
    const startMyWorkout = vi.fn(() => of({ id: 'w-s4' }));
    const { host, settle, textOf } = await render({ startMyWorkout });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    // Week 2 holds the missed Upper B of Thu 24 Sep.
    host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
    await settle();
    const missed = host.querySelector('#week-2 .session.is-Missed')!;
    const doNow = missed.querySelector<HTMLButtonElement>('button.do-now')!;
    expect(textOf(doNow)).toBe('Do it now: Upper B, Thu 24 Sep');
    expect(host.querySelectorAll('button.do-now')).toHaveLength(1);

    doNow.click();
    await settle();
    expect(textOf(dialog())).toContain('Do Upper B now?');
    expect(textOf(dialog())).toContain(
      'It was planned for Thu 24 Sep. Done now, it counts as done late, and your coach sees that.',
    );
    press(dialog()!, 'Start workout');
    await settle();
    await settle();

    expect(startMyWorkout).toHaveBeenCalledWith('s4');
    expect(navigate).toHaveBeenCalledWith(['/training/today'], {
      queryParams: { sessionId: 's4' },
    });
  });

  it('starts nothing when the client answers Not now', async () => {
    const startMyWorkout = vi.fn(() => of({ id: 'w-s4' }));
    const { host, settle } = await render({ startMyWorkout });

    host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
    await settle();
    host.querySelector<HTMLButtonElement>('button.do-now')!.click();
    await settle();
    press(dialog()!, 'Not now');
    await settle();
    await settle();

    expect(startMyWorkout).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('says under the session why it can no longer be done', async () => {
    const refused = new HttpErrorResponse({
      status: 409,
      error: { code: 'program_ended', message: 'This program has ended.' },
    });
    const { host, settle, textOf } = await render({
      startMyWorkout: vi.fn(() => throwError(() => refused)),
    });

    host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
    await settle();
    host.querySelector<HTMLButtonElement>('button.do-now')!.click();
    await settle();
    press(dialog()!, 'Start workout');
    await settle();
    await settle();

    const problem = host.querySelector('#week-2 .do-now-problem');
    expect(problem?.getAttribute('role')).toBe('alert');
    expect(textOf(problem)).toBe('This program has ended, so its sessions can no longer be done.');
  });

  it('shows a session done late with the day it was done (TRN-020 v2)', async () => {
    const view = programView();
    view.program!.weeks[1] = {
      ...view.program!.weeks[1],
      sessions: [
        view.program!.weeks[1].sessions[0],
        {
          ...view.program!.weeks[1].sessions[1],
          state: 'Completed',
          workoutExecutionId: 'w-s4',
          startedOn: '2026-09-26',
          isLate: true,
        },
      ],
    };
    const { host, settle, spoken } = await render({
      getMyTrainingProgram: vi.fn(() => of(view)),
    });

    host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
    await settle();
    const late = host.querySelectorAll('#week-2 .session')[1];
    expect(spoken(late)).toBe(
      'Thu 24 Sep, Upper B, 4 exercises · 12 sets, Done Sat 26 Sep, Done late',
    );
    expect(host.querySelector('button.do-now')).toBeNull();
  });

  it('keeps other weeks closed until asked, and says when a hidden week opens', async () => {
    const { host, settle, textOf, spoken } = await render();

    const rows = [...host.querySelectorAll('.weeks .week-row')];
    expect(rows.map(spoken)).toEqual([
      'Week 1, 2 of 2 done',
      'Week 2, 1 of 2 done · 1 missed',
      'Week 4, Opens Mon 5 Oct',
    ]);
    expect(rows.map((row) => row.tagName)).toEqual(['BUTTON', 'BUTTON', 'DIV']);
    expect(host.querySelector('#week-2')).toBeNull();

    const second = rows[1] as HTMLButtonElement;
    second.click();
    await settle();
    expect(second.getAttribute('aria-expanded')).toBe('true');
    expect(second.getAttribute('aria-controls')).toBe('week-2');
    const body = host.querySelector('#week-2')!;
    expect([...body.querySelectorAll('.session-tag')].map(textOf)).toEqual(['Done', 'Missed']);

    second.click();
    await settle();
    expect(host.querySelector('#week-2')).toBeNull();
  });

  it('opens the week a notice names and brings it into view', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { host } = await render({}, fakeClientAccess(), '/?week=2');

    const rows = [...host.querySelectorAll<HTMLElement>('.weeks .week-row')];
    expect(rows[1].getAttribute('aria-expanded')).toBe('true');
    expect(rows[0].getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('#week-2')).not.toBeNull();
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect((scrolled.mock.contexts[0] as HTMLElement).id).toBe('week-row-2');
  });

  it('shows the finished workout a coach’s note is on, beyond the first few', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const page = Array.from({ length: 5 }, (_, index) =>
      historyItem({ workoutExecutionId: `w${index}`, name: `Workout ${index}` }),
    );
    const { host } = await render(
      { getMyWorkoutHistory: vi.fn(() => of(historyPage(page))) },
      fakeClientAccess(),
      '/?workout=w4',
    );

    const items = [...host.querySelectorAll('.history-item')];
    expect(items).toHaveLength(5);
    expect(
      items.filter((item) => item.classList.contains('is-linked')).map((item) => item.id),
    ).toEqual(['workout-w4']);
    expect((scrolled.mock.contexts[0] as HTMLElement).id).toBe('workout-w4');
  });

  it('shows finished workouts with their records, a few at a time', async () => {
    const page = Array.from({ length: 5 }, (_, index) =>
      historyItem({ workoutExecutionId: `w${index}`, name: `Workout ${index}` }),
    );
    const getMyWorkoutHistory = vi.fn((skip: number) =>
      skip === 0
        ? of(historyPage(page, 10))
        : of(historyPage([historyItem({ workoutExecutionId: 'w-older', name: 'Older' })])),
    );
    const { host, settle, textOf, spoken } = await render({ getMyWorkoutHistory });

    const items = () => [...host.querySelectorAll('.history-item')];
    expect(items()).toHaveLength(4);
    expect(spoken(items()[0].querySelector('.history-meta'))).toBe(
      '12 of 12 sets, 4,250 kg lifted, 52 min',
    );
    expect(spoken(items()[0].querySelector('.records li'))).toBe(
      'Personal record: Bench press 62.5 kg × 6',
    );
    expect(textOf(items()[0].querySelector('.pr-badge'))).toBe('PR');

    const more = () => host.querySelector<HTMLButtonElement>('.history-more');
    more()!.click();
    await settle();
    expect(items()).toHaveLength(5);
    expect(getMyWorkoutHistory).toHaveBeenCalledTimes(1);

    more()!.click();
    await settle();
    expect(getMyWorkoutHistory).toHaveBeenLastCalledWith(10);
    expect(textOf(items()[5].querySelector('strong'))).toBe('Older');
    expect(more()).toBeNull();
  });

  it('lists a workout’s records one line a kind a lift, the best set of each (T12b)', async () => {
    const mark = (
      setPerformanceId: string,
      exerciseName: string,
      kind: 'StrongestSet' | 'HeaviestWeight' | 'MostReps',
      load: number | null,
      repetitions: number,
    ) => ({
      setPerformanceId,
      exerciseName,
      kind,
      load,
      repetitions,
      unit: load === null ? null : ('Kilogram' as const),
      estimatedMax: null,
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
    });
    const { host, textOf, spoken } = await render({
      getMyWorkoutHistory: vi.fn(() =>
        of(
          historyPage([
            historyItem({
              // The owner example after 100 kg × 10: two PRs on the lift, then the heaviest weight.
              personalRecords: [
                mark('s1', 'Back squat', 'StrongestSet', 100, 11),
                mark('s2', 'Back squat', 'StrongestSet', 110, 15),
                mark('s3', 'Back squat', 'HeaviestWeight', 120, 5),
                mark('s4', 'Push-up', 'MostReps', null, 15),
              ],
            }),
          ]),
        ),
      ),
    });

    const lines = [...host.querySelectorAll('.history-item .records li')];
    /** What a sighted reader takes in: the words for a screen reader alone are left out. */
    // Each line's three cells, as they are seen: the mark, the lift, the set.
    const seen = (line: Element) =>
      ['.pr-badge', '.record-lift', 'b'].map((cell) => textOf(line.querySelector(cell))).join(' ');
    expect(lines.map(seen)).toEqual([
      'PR Back squat 110 kg × 15',
      'Heaviest weight Back squat 120 kg × 5',
      // No weight was lifted: a count, never "0 kg".
      'Most reps Push-up 15',
    ]);
    expect(lines.map((line) => line.getAttribute('data-record-kind'))).toEqual([
      'StrongestSet',
      'HeaviestWeight',
      'MostReps',
    ]);
    expect(spoken(lines[0])).toBe('Personal record: Back squat 110 kg × 15');
    expect(spoken(lines[1])).toBe('Heaviest weight: Back squat 120 kg × 5');
  });

  it('shows the notes on a finished workout, the coach’s named as theirs', async () => {
    const note = (id: string, authorRole: 'Coach' | 'Client', text: string) => ({
      id,
      exercisePerformanceId: null,
      authorUserId: `${authorRole}-user`,
      authorRole,
      text,
      createdAtUtc: '2026-09-28T18:00:00Z',
    });
    const { host, textOf } = await render({
      getMyWorkoutHistory: vi.fn(() =>
        of(
          historyPage([
            historyItem({
              notes: [
                note('n1', 'Client', 'Shoulder felt tight.'),
                note('n2', 'Coach', 'Great depth. Warm the shoulder up longer next time.'),
              ],
            }),
          ]),
        ),
      ),
    });

    const notes = [...host.querySelectorAll('.history-notes li')];
    expect(notes.map((item) => textOf(item.querySelector('.note-from')))).toEqual([
      'You',
      'Your coach',
    ]);
    expect(textOf(notes[1].querySelector('.note-text'))).toBe(
      'Great depth. Warm the shoulder up longer next time.',
    );
    expect(notes[1].classList.contains('coach')).toBe(true);
  });

  it('dates a workout the day it was done, with its planned day beside it when they differ (T8)', async () => {
    const { host, textOf } = await render({
      getMyWorkoutHistory: vi.fn(() =>
        of(
          historyPage([
            historyItem({
              workoutExecutionId: 'early',
              date: '2026-11-18',
              startedOn: '2026-11-15',
            }),
            historyItem({ workoutExecutionId: 'onDay', date: '2026-11-13' }),
          ]),
        ),
      ),
    });

    expect(
      [...host.querySelectorAll('.history-item .history-date')].map((item) => textOf(item)),
    ).toEqual(['Sun 15 Nov · planned for Wed 18 Nov', 'Fri 13 Nov']);
  });

  it('opens each finished workout’s page from its name and day, 44 px high with a chevron (T9c)', async () => {
    const { host, textOf } = await render({
      getMyWorkoutHistory: vi.fn(() =>
        of(historyPage([historyItem({ workoutExecutionId: 'w-s5', name: 'Upper A' })])),
      ),
    });

    const link = host.querySelector<HTMLAnchorElement>('.history-item a.history-top')!;
    expect(link.getAttribute('href')).toBe('/training/workouts/w-s5');
    expect(textOf(link.querySelector('strong'))).toBe('Upper A');
    expect(link.querySelector('.history-date')).not.toBeNull();
    expect(link.querySelector('app-icon.history-chevron')).not.toBeNull();
    // Only the top line is the link: the records and the start stay outside it.
    expect(link.querySelector('.records, button')).toBeNull();
  });

  it('names the program only on a workout from another one, and invites the first workout', async () => {
    const { host, spoken } = await render({
      getMyWorkoutHistory: vi.fn(() =>
        of(historyPage([historyItem({ programName: 'Base Block', durationSeconds: 0 })])),
      ),
    });
    expect(spoken(host.querySelector('.history-meta'))).toBe(
      '12 of 12 sets, 4,250 kg lifted, Base Block',
    );

    TestBed.resetTestingModule();
    const empty = await render({ getMyWorkoutHistory: vi.fn(() => of(historyPage([]))) });
    expect(
      empty.textOf(empty.host.querySelector('section[aria-labelledby="history-heading"]')),
    ).toBe(
      'Finished workouts Workouts you finish will appear here, with any personal records you set.',
    );
  });

  it('explains closed training and sends nothing else', async () => {
    const { host, read } = await render({
      getMyTrainingProgram: vi.fn(() =>
        of(programView({ isAllowed: false, accessReason: 'Expired', program: null })),
      ),
    });
    expect(read()).toContain('Training is not available');
    expect(read()).toContain('Your coaching plan has ended. Contact your coach.');
    expect(host.querySelector('.hero')).toBeNull();
    expect(host.querySelector('section[aria-labelledby="history-heading"]')).toBeNull();
    expect(host.querySelector('a[href="/messages"]')).not.toBeNull();
  });

  it('keeps a client’s finished workouts when the coach keeps their finished programs back', async () => {
    // The server sends no program (TRN-031), so the page says nothing about what it left out.
    const { host, read } = await render({
      getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
      // A coach's client: with no program, the page asks who reads it (notes plan N9b3).
      getSelfProfile: vi.fn(() => of(finishedProfile())),
    });

    expect(read()).toContain('Nothing assigned yet');
    expect(read()).not.toContain('Program finished');
    expect(host.querySelector('.hero')).toBeNull();
    const history = host.querySelector('section[aria-labelledby="history-heading"]');
    expect(history).not.toBeNull();
    expect(history!.querySelectorAll('.history-item').length).toBeGreaterThan(0);
    // A coach's client starts no workout of their own, from here or from a finished one.
    expect(host.querySelector('[data-start-own]')).toBeNull();
    expect(host.querySelector('[data-start-from]')).toBeNull();
  });

  it('invites a client with nothing assigned to message their coach, when they can', async () => {
    const view = await render({
      getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
      getSelfProfile: vi.fn(() => of(finishedProfile())),
    });
    expect(view.read()).toContain('Nothing assigned yet');
    expect(view.host.querySelector('app-empty-state a[href="/messages"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const noChat = await render(
      {
        getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
        getSelfProfile: vi.fn(() => of(finishedProfile())),
      },
      fakeClientAccess({ Messaging: 'NoEntitlement' }),
    );
    expect(noChat.read()).toContain('Nothing assigned yet');
    expect(noChat.host.querySelector('a[href="/messages"]')).toBeNull();
  });

  it('describes a finished program and the start of the next one', async () => {
    const finished = programView();
    finished.program!.phase = 'Finished';
    finished.program!.currentWeekNumber = null;
    finished.program!.weeks[2].sessions[1].state = 'Completed';
    const { host, textOf } = await render({ getMyTrainingProgram: vi.fn(() => of(finished)) });
    expect(textOf(host.querySelector('.hero-eyebrow'))).toBe('Program finished');
    expect(textOf(host.querySelector('.hero-chips li:last-child'))).toBe('Ended Sun 11 Oct');
    expect(host.querySelector('a.hero-action')).toBeNull();
    expect(textOf(host.querySelector('#weeks-heading'))).toBe('All weeks');

    TestBed.resetTestingModule();
    const upcoming = programView();
    upcoming.program!.phase = 'Upcoming';
    upcoming.program!.currentWeekNumber = null;
    upcoming.program!.startDate = '2026-10-05';
    upcoming.program!.weeks = [
      { weekNumber: 1, startDate: '2026-10-05', isVisible: false, isShared: false, sessions: [] },
    ];
    const next = await render({ getMyTrainingProgram: vi.fn(() => of(upcoming)) });
    expect(next.textOf(next.host.querySelector('.hero-eyebrow'))).toBe('Starts Mon 5 Oct');
    expect(next.read()).toContain('Your coach hasn’t shared this week yet');
  });

  it('shares a finished program as a card, reading its facts only when asked', async () => {
    const finished = programView();
    finished.program!.phase = 'Finished';
    finished.program!.currentWeekNumber = null;
    finished.program!.weeks[2].sessions[1].state = 'Completed';
    const getMyProgramSummary = vi.fn(() =>
      of({ isAllowed: true, accessReason: 'Granted', program: programSummary() }),
    );
    const { host, settle } = await render({
      getMyTrainingProgram: vi.fn(() => of(finished)),
      getMyProgramSummary,
    });
    expect(getMyProgramSummary).not.toHaveBeenCalled();

    button(host, 'Share your program').click();
    await settle();
    await settle();
    expect(getMyProgramSummary).toHaveBeenCalledWith('block-1');
    const pane = document.querySelector<HTMLElement>('.tb-modal-pane--sheet')!;
    expect(pane.querySelector('h2')?.textContent?.trim()).toBe('Share your program');
    // Training follows the person's own light or dark, and so does its sheet.
    expect(pane.dataset['mode']).toBeUndefined();
    expect(pane.querySelector('.preview img')?.getAttribute('alt')).toContain(
      'Strength Foundations, 8 weeks. 30 workouts, 7 records.',
    );
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('offers no card for a program still running, or finished with nothing done', async () => {
    const running = await render();
    expect(() => button(running.host, 'Share your program')).toThrow();

    TestBed.resetTestingModule();
    const untouched = programView();
    untouched.program!.phase = 'Finished';
    untouched.program!.currentWeekNumber = null;
    untouched.program!.completedCount = 0;
    const idle = await render({ getMyTrainingProgram: vi.fn(() => of(untouched)) });
    expect(() => button(idle.host, 'Share your program')).toThrow();
  });

  it('says why a finished program’s card cannot be made, and lets the client try again', async () => {
    const finished = programView();
    finished.program!.phase = 'Finished';
    finished.program!.currentWeekNumber = null;
    let answer: 'closed' | 'broken' = 'closed';
    const getMyProgramSummary = vi.fn(() =>
      answer === 'closed'
        ? of({ isAllowed: false, accessReason: 'Expired', program: null })
        : throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    const { host, settle, textOf } = await render({
      getMyTrainingProgram: vi.fn(() => of(finished)),
      getMyProgramSummary,
    });

    button(host, 'Share your program').click();
    await settle();
    expect(textOf(host.querySelector('.hero-problem[role="alert"]'))).toBe(
      'Your coaching plan has ended. Contact your coach.',
    );
    answer = 'broken';
    button(host, 'Share your program').click();
    await settle();
    expect(textOf(host.querySelector('.hero-problem'))).toBe(
      'Your program’s card couldn’t be made. Try again.',
    );
    expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
  });

  it('retries a failed program read, and starts over in another workspace', async () => {
    let fail = true;
    const getMyTrainingProgram = vi.fn(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(programView()),
    );
    const { host, read, settle, selectedTenantId, client } = await render({ getMyTrainingProgram });
    expect(read()).toContain('We couldn’t load your program');

    fail = false;
    host.querySelector<HTMLButtonElement>('.state-card button')!.click();
    await settle();
    expect(host.querySelector('.hero h2')?.textContent?.trim()).toBe('Strength Foundations');

    selectedTenantId.set('tenant-2');
    await settle();
    expect(getMyTrainingProgram).toHaveBeenCalledTimes(3);
    expect(client.getMyWorkoutHistory).toHaveBeenCalledTimes(2);
  });

  describe('a trainee of TB Gym’s own space trains on their own (notes plan N9b3, TRN-033)', () => {
    const noProgram = () => vi.fn(() => of(programView({ program: null })));
    const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    /** A finished workout of one's own: no program holds it, and the server names it "Workout", read "Your workout". */
    const ownItem = (overrides: Parameters<typeof historyItem>[0] = {}) =>
      historyItem({
        workoutExecutionId: 'own-0',
        name: 'Workout',
        programName: '',
        isOwnWorkout: true,
        date: '2026-09-29',
        ...overrides,
      });
    /** The trainee's history: their own workout of Tue 29 Sep, then a program's of Mon 28 Sep. */
    const traineeHistory = () => vi.fn(() => of(historyPage([ownItem(), historyItem()])));
    const navigation = () => vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const refusal = (code: string, message: string) =>
      new HttpErrorResponse({ status: 409, error: { code, message } });

    it('offers a trainee with no program a workout of their own, and opens the player on it', async () => {
      const getSelfProfile = trainee();
      const { host, ownApi, settle, textOf, read } = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([]))),
        getSelfProfile,
      });
      const navigate = navigation();
      const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);

      // Before the first finished workout too, the lead is the row alone (CX42b): no stock empty state.
      expect(host.querySelector('app-empty-state')).toBeNull();
      expect(read()).not.toContain('Train on your own');
      const start = query(host, '[data-own-row]').querySelector<HTMLButtonElement>(
        'button[data-start-own]',
      )!;
      expect(textOf(start)).toBe('Start a workout');
      expect(start.disabled).toBe(false);
      expect(read()).not.toContain('Nothing assigned yet');
      expect(read()).not.toContain('Your coach will put your program here.');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      expect(getSelfProfile).toHaveBeenCalledTimes(1);
      refresh.mockClear();

      press(host, 'Start a workout');
      await settle();

      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(ownApi.start).toHaveBeenCalledWith(null);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
        ownApi.start.mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-new' },
      });
      expect(host.querySelector('.own-problem')).toBeNull();
      expect(getSelfProfile).toHaveBeenCalledTimes(1);
    });

    it('offers TB Gym’s exercise library beside Start a workout, outlined, so Start stays the one filled action (notes plan N9b4)', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([]))),
        getSelfProfile: trainee(),
      });

      const row = query(host, '[data-own-row]');
      const browse = row.querySelector<HTMLAnchorElement>('a[data-browse-pool]')!;
      expect(textOf(browse)).toBe('Browse exercises');
      expect(browse.getAttribute('href')).toBe('/training/pool');
      expect(browse.classList).toContain('tb-button--outlined');
      expect(browse.classList).toContain('tb-button--touch');
      // Side by side, or one under the other, spaced by Training's own styles.
      expect(row.classList).toContain('own-actions');
      expect(Array.from(row.children).map((action) => textOf(action))).toEqual([
        'Start a workout',
        'Browse exercises',
      ]);
      expect(getComputedStyle(row).display).toBe('flex');
      expect(getComputedStyle(row).flexWrap).toBe('wrap');
      expect(row.querySelector('button[data-start-own]')?.classList).toContain('tb-button--filled');
    });

    it('offers the pool to nobody else: not Max beside their coach’s program, not a coach’s client, not when the profile is unread', async () => {
      // A trainee whom Max does not coach keeps it beside a running program (TRN-045, CX20b6); Max does not (L215).
      const running = await render({
        getSelfProfile: vi.fn(() =>
          of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
        ),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
      });
      expect(running.host.querySelector('.hero')).not.toBeNull();
      expect(running.host.querySelector('[data-browse-pool]')).toBeNull();
      TestBed.resetTestingModule();

      const coached = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: false }))),
      });
      expect(coached.read()).toContain('Nothing assigned yet');
      expect(coached.host.querySelector('[data-browse-pool]')).toBeNull();
      TestBed.resetTestingModule();

      const unknown = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
      });
      expect(unknown.read()).toContain('We couldn’t load your training.');
      expect(unknown.host.querySelector('[data-browse-pool]')).toBeNull();
    });

    it('offers to start from each finished workout, their own and a program’s alike', async () => {
      const { host, ownApi, settle, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: traineeHistory(),
      });
      const navigate = navigation();

      const items = [...host.querySelectorAll('.history-item')];
      const starts = items.map((item) =>
        item.querySelector<HTMLButtonElement>('button[data-start-from]')!,
      );
      // Each one names its workout for a screen reader; a sighted person reads it beside it.
      expect(starts.map(textOf)).toEqual([
        'Start from this workout: Your workout, Tue 29 Sep',
        'Start from this workout: Upper A, Mon 28 Sep',
      ]);
      expect(starts.map((start) => textOf(start.querySelector('.tb-visually-hidden')))).toEqual([
        ': Your workout, Tue 29 Sep',
        ': Upper A, Mon 28 Sep',
      ]);
      expect(starts[0].querySelector('.tb-visually-hidden bdi')?.textContent).toBe('Your workout');
      expect(starts[0].classList).toContain('tb-button--outlined');

      starts[1].click();
      await settle();

      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(ownApi.start).toHaveBeenCalledWith('w-s5');
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-copy' },
      });
    });

    it('starts one at a time: the others wait while one is starting', async () => {
      const answer = new Subject<OwnWorkoutView>();
      const { host, ownApi, settle } = await render(
        {
          getMyTrainingProgram: noProgram(),
          getSelfProfile: trainee(),
          getMyWorkoutHistory: traineeHistory(),
        },
        fakeClientAccess(),
        '/',
        { start: vi.fn(() => answer) },
      );
      const navigate = navigation();
      const starts = () => [...host.querySelectorAll<HTMLButtonElement>('button[data-start-from]')];
      const startNew = () => host.querySelector<HTMLButtonElement>('button[data-start-own]')!;

      starts()[0].click();
      await settle();

      expect(starts()[0].getAttribute('aria-disabled')).toBe('true');
      expect(starts()[0].classList).toContain('tb-button--loading');
      expect(starts()[1].disabled).toBe(true);
      expect(startNew().disabled).toBe(true);
      expect(ownApi.start).toHaveBeenCalledWith('own-0');

      answer.next(ownWorkout({ workoutExecutionId: 'own-copy' }));
      answer.complete();
      await settle();

      expect(ownApi.start).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-copy' },
      });
      expect(starts()[0].getAttribute('aria-disabled')).toBeNull();
      expect(starts()[1].disabled).toBe(false);
      expect(startNew().disabled).toBe(false);
    });

    it('starts one workout when two starts are pressed before the page redraws', async () => {
      const { host, ownApi, settle } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: traineeHistory(),
      });
      const navigate = navigation();

      host.querySelector<HTMLButtonElement>('button[data-start-from]')!.click();
      host.querySelector<HTMLButtonElement>('button[data-start-own]')!.click();
      await settle();

      // The second press neither starts another nor stops the first.
      expect(ownApi.start).toHaveBeenCalledExactlyOnceWith('own-0');
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-copy' },
      });
      expect(host.querySelector('.own-problem')).toBeNull();
    });

    it('says under the workout why it could not start from it, with Carry on when one is already going', async () => {
      let refused = refusal(
        'own_workout_in_progress',
        'You have a workout you have not finished. Carry on with it, or finish it first.',
      );
      const { host, settle, textOf } = await render(
        {
          getMyTrainingProgram: noProgram(),
          getSelfProfile: trainee(),
          getMyWorkoutHistory: traineeHistory(),
        },
        fakeClientAccess(),
        '/',
        { start: vi.fn(() => throwError(() => refused)) },
      );
      const navigate = navigation();
      const items = [...host.querySelectorAll('.history-item')];

      items[1].querySelector<HTMLButtonElement>('button[data-start-from]')!.click();
      await settle();

      const problem = items[1].querySelector('.own-problem');
      expect(problem?.querySelector('[role="alert"]')).not.toBeNull();
      expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
        'You have a workout you haven’t finished. Carry on with it, or finish it first.',
      );
      const carryOn = problem?.querySelector('a');
      expect(textOf(carryOn)).toBe('Carry on');
      expect(carryOn?.getAttribute('href')).toBe('/training/today');
      // A thumb's size on the client's phone (T5b, X8).
      expect(carryOn?.classList).toContain('tb-button--touch');
      expect(host.querySelectorAll('.own-problem')).toHaveLength(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(
        items[1].querySelector('button[data-start-from]')?.getAttribute('aria-disabled'),
      ).toBeNull();

      // Another reason, in the web's own words (the server's still says "pool") and with nothing to carry
      // on, under its workout.
      refused = refusal(
        'own_workout_nothing_to_copy',
        'None of that workout’s exercises is in the exercise pool now.',
      );
      items[0].querySelector<HTMLButtonElement>('button[data-start-from]')!.click();
      await settle();

      expect(items[1].querySelector('.own-problem')).toBeNull();
      expect(textOf(items[0].querySelector('.own-problem [role="alert"]'))).toBe(
        'That workout has no exercises in TB Gym’s exercise library to start from.',
      );
      expect(items[0].querySelector('.own-problem a')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('says under Start a workout why it could not start', async () => {
      const { host, settle, textOf } = await render(
        { getMyTrainingProgram: noProgram(), getSelfProfile: trainee() },
        fakeClientAccess(),
        '/',
        {
          start: vi.fn(() =>
            throwError(() =>
              refusal(
                'own_workout_daily_limit',
                'You have started 10 workouts today, the most one day holds. Start the next one tomorrow.',
              ),
            ),
          ),
        },
      );
      const navigate = navigation();

      press(host, 'Start a workout');
      await settle();

      // After a finished workout the row stands alone (T10b), and the reason sits under it.
      const problem = host.querySelector('[data-own-row] + .own-problem');
      expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
        'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
      );
      expect(problem?.querySelector('a')).toBeNull();
      expect(host.querySelectorAll('.own-problem')).toHaveLength(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('says under Start a workout that TB Gym’s exercise library is empty, in the web’s own words (T4)', async () => {
      const { host, settle, textOf } = await render(
        { getMyTrainingProgram: noProgram(), getSelfProfile: trainee() },
        fakeClientAccess(),
        '/',
        {
          start: vi.fn(() =>
            throwError(() =>
              refusal(
                'exercise_library_empty',
                "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back soon.",
              ),
            ),
          ),
        },
      );
      const navigate = navigation();

      press(host, 'Start a workout');
      await settle();

      const problem = host.querySelector('[data-own-row] + .own-problem');
      expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
        'TB Gym hasn’t added any exercises yet, so there is nothing to log. Check back soon.',
      );
      expect(problem?.querySelector('a')).toBeNull();
      expect(host.querySelectorAll('.own-problem')).toHaveLength(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('names a workout of one’s own as such, never an empty program, with or without a program running', async () => {
      const running = await render({
        getMyWorkoutHistory: vi.fn(() => of(historyPage([ownItem()]))),
      });
      const meta = running.host.querySelector('.history-meta')!;
      expect(running.spoken(meta)).toBe('12 of 12 sets, 4,250 kg lifted, 52 min, Your own workout');
      expect(meta.querySelector('bdi')).toBeNull();
      // One separator before each part after the first: none left dangling at the end.
      expect(meta.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
      expect(meta.querySelectorAll('.tb-visually-hidden')).toHaveLength(3);
      expect(running.textOf(running.host.querySelector('.history-top strong'))).toBe(
        'Your workout',
      );
      TestBed.resetTestingModule();

      const alone = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([ownItem({ durationSeconds: 0 })]))),
      });
      const own = alone.host.querySelector('.history-meta')!;
      expect(alone.spoken(own)).toBe('12 of 12 sets, 4,250 kg lifted, Your own workout');
      expect(own.querySelector('bdi')).toBeNull();
      expect(own.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
    });

    it('names a coach’s workout’s program as a program’s workout does, and its session’s name as it is (CX11b2)', async () => {
      const { host, textOf, spoken } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: vi.fn(() =>
          of(
            historyPage([
              ownItem({
                workoutExecutionId: 'own-coach-1',
                name: 'Day A',
                programName: 'Full Body Starter',
              }),
            ]),
          ),
        ),
      });

      const meta = host.querySelector('.history-meta')!;
      expect(spoken(meta)).toBe('12 of 12 sets, 4,250 kg lifted, 52 min, Full Body Starter');
      expect(meta.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
      expect(textOf(host.querySelector('.history-top strong'))).toBe('Day A');
      // Its actions stay a workout of one's own's: started again from history.
      expect(host.querySelector('[data-start-from]')).not.toBeNull();
    });

    it('reads "Your workout" for one of their own nobody named, and every other name as it is (trainee fix plan CX03b2)', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: vi.fn(() =>
          of(
            historyPage([
              ownItem(),
              ownItem({ workoutExecutionId: 'own-1', name: 'Push day' }),
              historyItem({ name: 'Day A' }),
              historyItem({ workoutExecutionId: 'w-s6', name: 'Workout' }),
            ]),
          ),
        ),
      });

      expect([...host.querySelectorAll('.history-top strong')].map(textOf)).toEqual([
        'Your workout',
        'Push day',
        'Day A',
        // A program's session keeps its name, even "Workout".
        'Workout',
      ]);
    });

    it('leaves no separator for a program’s workout whose program has no name', async () => {
      const { host, spoken } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([historyItem({ programName: '' })]))),
      });

      const meta = host.querySelector('.history-meta')!;
      expect(spoken(meta)).toBe('12 of 12 sets, 4,250 kg lifted, 52 min');
      expect(meta.querySelector('bdi')).toBeNull();
      expect(meta.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
    });

    it('offers workouts of their own beside a running program too, which still leads (TRN-045, CX20b6)', async () => {
      const getSelfProfile = trainee();
      const { host } = await render({ getSelfProfile });

      expect(host.querySelector('.hero')).not.toBeNull();
      expect(host.querySelectorAll('.history-item')).toHaveLength(2);
      expect(host.querySelector('button[data-start-own]')?.classList).toContain(
        'tb-button--outlined',
      );
      expect(host.querySelectorAll('.history-item button[data-start-from]')).toHaveLength(2);
      // Asked once all the same; TB Gym's programs are the dock's Programs place, not a link here (CX16b).
      expect(getSelfProfile).toHaveBeenCalledTimes(1);
      expect(host.querySelector('a[data-house-programs]')).toBeNull();
      expect(host.querySelector('a[href="/training/house-programs"]')).toBeNull();
    });

    it('says it couldn’t load the training when the profile cannot be read, starts nothing, and Try again reads it (T3)', async () => {
      let fails = true;
      const getSelfProfile = vi.fn(() =>
        fails
          ? throwError(() => new HttpErrorResponse({ status: 503 }))
          : of(finishedProfile({ selfDirected: true })),
      );
      const { host, read, textOf, settle, client } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile,
      });

      const failed = host.querySelector('[data-profile-failed]')!;
      expect(failed.getAttribute('role')).toBe('alert');
      expect(textOf(failed.querySelector('p'))).toBe('We couldn’t load your training.');
      expect(read()).not.toContain('No workouts yet');
      expect(host.querySelector('[data-start-own]')).toBeNull();
      expect(host.querySelector('[data-start-from]')).toBeNull();
      expect(read()).not.toContain('Nothing assigned yet');
      expect(read()).not.toContain('Your coach will put your program here.');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
      // The finished workouts stand.
      expect(host.querySelectorAll('.history-item')).toHaveLength(2);

      fails = false;
      press(failed as HTMLElement, 'Try again');
      await settle();
      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      expect(client.getMyTrainingProgram).toHaveBeenCalledTimes(2);
      expect(host.querySelector('[data-profile-failed]')).toBeNull();
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
    });

    it('asks again in another workspace, where a coach’s client finds nothing to start', async () => {
      let selfDirected = true;
      const getSelfProfile = vi.fn(() => of(finishedProfile({ selfDirected })));
      const { host, read, settle, selectedTenantId } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile,
      });
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
      expect(host.querySelectorAll('[data-start-from]')).toHaveLength(2);

      selfDirected = false;
      selectedTenantId.set('tenant-2');
      await settle();

      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      expect(read()).toContain('Nothing assigned yet');
      expect(host.querySelector('[data-start-own]')).toBeNull();
      expect(host.querySelector('[data-start-from]')).toBeNull();
    });
  });

  describe('a trainee’s program of TB Gym’s (notes plan N9c4)', () => {
    const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    const navigation = () => vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const closedWords =
      'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.';
    /** This week with a later session the trainee may start before its day, and one the server keeps to its day. */
    const early = (overrides: Partial<ClientProgramSessionView> = {}) => {
      const view = programView();
      const week = view.program!.weeks[2];
      view.program!.weeks[2] = {
        ...week,
        sessions: [
          ...week.sessions,
          {
            ...programSession('s7', 'Upper B', '2026-10-02', 'Upcoming'),
            canStartEarly: true,
            ...overrides,
          },
          programSession('s8', 'Lower B', '2026-10-03', 'Upcoming'),
        ],
      };
      return view;
    };
    /** Any way to TB Gym's programs on Training: since CX16b they are the dock's Programs place alone. */
    const housePrograms = (host: HTMLElement) =>
      host.querySelectorAll<HTMLAnchorElement>(
        'a[data-house-programs], a[href^="/training/house-programs"]',
      );

    it('has no link to TB Gym’s programs at a running program’s foot, for anyone (CX16b, L216)', async () => {
      const getSelfProfile = trainee();
      const { host, read, textOf } = await render({ getSelfProfile });
      expect(host.querySelector('.hero')).not.toBeNull();
      expect(housePrograms(host)).toHaveLength(0);
      // A trainee's foot holds workouts of their own beside it (CX20b6), and nothing more.
      expect(
        Array.from(host.querySelector('.house-next')!.children).map((action) => textOf(action)),
      ).toEqual(['Start a workout of your own', 'Browse exercises']);
      expect(read()).not.toContain('TB Gym’s programs');
      expect(read()).not.toContain('See what’s next');
      expect(getSelfProfile).toHaveBeenCalledTimes(1);
      TestBed.resetTestingModule();

      const coached = await render();
      expect(coached.host.querySelector('.hero')).not.toBeNull();
      expect(housePrograms(coached.host)).toHaveLength(0);
      expect(coached.host.querySelector('.house-next')).toBeNull();
      TestBed.resetTestingModule();

      const unknown = await render({
        getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
      });
      expect(housePrograms(unknown.host)).toHaveLength(0);
    });

    it('has no link to TB Gym’s programs beside a trainee’s own workouts, before or after the first (CX16b)', async () => {
      const first = await render({
        getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([]))),
        getSelfProfile: trainee(),
      });
      expect(first.host.querySelector('[data-own-row]')).not.toBeNull();
      expect(housePrograms(first.host)).toHaveLength(0);
      expect(first.host.querySelector('.house-next')).toBeNull();
      TestBed.resetTestingModule();

      const later = await render({
        getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
        getSelfProfile: trainee(),
      });
      expect(later.host.querySelector('[data-own-row]')).not.toBeNull();
      expect(housePrograms(later.host)).toHaveLength(0);
    });

    it('starts a later session of this week at once and opens the player on it', async () => {
      const startMyWorkout = vi.fn(() => of({ id: 'w-s7' }));
      const { host, settle, textOf, spoken } = await render({
        getMyTrainingProgram: vi.fn(() => of(early())),
        getSelfProfile: trainee(),
        startMyWorkout,
      });
      const navigate = navigation();
      const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
      refresh.mockClear();

      const week = host.querySelector('section[aria-labelledby="focus-heading"]')!;
      const sessions = [...week.querySelectorAll('.session')];
      const startNow = sessions[2].querySelector<HTMLButtonElement>('button[data-start-early]')!;
      expect(textOf(startNow)).toBe('Start now, Upper B');
      expect(textOf(startNow.querySelector('.tb-visually-hidden'))).toBe(', Upper B');
      expect(startNow.classList).toContain('tb-button--outlined');
      // Only the session the server allows: the other later one offers nothing.
      expect(host.querySelectorAll('button[data-start-early]')).toHaveLength(1);
      expect(sessions[3].querySelector('button')).toBeNull();
      expect(spoken(sessions[3])).toBe('Sat 3 Oct, Lower B, 4 exercises · 12 sets');

      press(host, 'Start now, Upper B');
      await settle();
      await settle();

      // Nothing is asked first: it counts on its own day, never late.
      expect(dialog()).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(startMyWorkout).toHaveBeenCalledExactlyOnceWith('s7');
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
        startMyWorkout.mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
        queryParams: { sessionId: 's7' },
      });
    });

    it('starts one session at a time, the other buttons waiting', async () => {
      const answer = new Subject<{ id: string }>();
      const view = programView();
      view.program!.weeks[2] = {
        ...view.program!.weeks[2],
        sessions: [
          { ...programSession('s7', 'Upper B', '2026-10-02', 'Upcoming'), canStartEarly: true },
          { ...programSession('s8', 'Lower B', '2026-10-03', 'Upcoming'), canStartEarly: true },
        ],
      };
      const startMyWorkout = vi.fn(() => answer);
      const { host, settle } = await render({
        getMyTrainingProgram: vi.fn(() => of(view)),
        getSelfProfile: trainee(),
        startMyWorkout,
      });
      navigation();

      press(host, 'Start now, Upper B');
      await settle();

      expect(button(host, 'Start now, Lower B').disabled).toBe(true);
      expect(button(host, 'Start now, Upper B').classList).toContain('tb-button--loading');
      button(host, 'Start now, Upper B').click();
      await settle();
      expect(startMyWorkout).toHaveBeenCalledExactlyOnceWith('s7');
      answer.next({ id: 'w-s7' });
      answer.complete();
      await settle();
    });

    it('says under the session why it could not start early', async () => {
      const refused = new HttpErrorResponse({
        status: 409,
        error: { code: 'program_plan_closed', message: 'Server wording' },
      });
      const { host, settle, textOf } = await render({
        getMyTrainingProgram: vi.fn(() => of(early())),
        getSelfProfile: trainee(),
        startMyWorkout: vi.fn(() => throwError(() => refused)),
      });
      const navigate = navigation();

      press(host, 'Start now, Upper B');
      await settle();
      await settle();

      const session = host.querySelectorAll('section[aria-labelledby="focus-heading"] .session')[2];
      const problem = session.querySelector('.do-now-problem');
      expect(problem?.getAttribute('role')).toBe('alert');
      expect(textOf(problem)).toBe(closedWords);
      expect(host.querySelectorAll('.do-now-problem')).toHaveLength(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(button(host, 'Start now, Upper B').disabled).toBe(false);
    });

    it('keeps focus on the Start now pressed while its start is on its way, and after a refusal', async () => {
      const answer = new Subject<{ id: string }>();
      const { host, settle, textOf } = await render({
        getMyTrainingProgram: vi.fn(() => of(early())),
        getSelfProfile: trainee(),
        startMyWorkout: vi.fn(() => answer),
      });
      const navigate = navigation();
      const startNow = () => button(host, 'Start now, Upper B');

      startNow().focus();
      startNow().click();
      await settle();

      // Busy, not disabled: a disabled button would drop focus to the page.
      expect(startNow().disabled).toBe(false);
      expect(startNow().getAttribute('aria-disabled')).toBe('true');
      expect(startNow().classList).toContain('tb-button--loading');
      expect(document.activeElement).toBe(startNow());

      answer.error(
        new HttpErrorResponse({
          status: 409,
          error: { code: 'program_plan_closed', message: 'Server wording' },
        }),
      );
      await settle();
      await settle();

      expect(document.activeElement).toBe(startNow());
      expect(startNow().getAttribute('aria-disabled')).toBeNull();
      const session = host.querySelectorAll('section[aria-labelledby="focus-heading"] .session')[2];
      expect(session.contains(startNow())).toBe(true);
      expect(textOf(session.querySelector('[role="alert"]'))).toBe(closedWords);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('asks a trainee before doing a missed session now without a coach in the words, the pressed button kept focusable', async () => {
      const answer = new Subject<{ id: string }>();
      const startMyWorkout = vi.fn(() => answer);
      const { host, settle, textOf } = await render({
        getSelfProfile: trainee(),
        startMyWorkout,
      });
      const navigate = navigation();

      host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
      await settle();
      const doNow = () => host.querySelector<HTMLButtonElement>('#week-2 button.do-now')!;
      doNow().click();
      await settle();

      expect(textOf(dialog())).toContain(
        'It was planned for Thu 24 Sep. Done now, it counts as done late.',
      );
      expect(textOf(dialog())).not.toContain('coach');
      press(dialog()!, 'Start workout');
      await settle();
      await settle();

      expect(startMyWorkout).toHaveBeenCalledExactlyOnceWith('s4');
      expect(doNow().disabled).toBe(false);
      expect(doNow().getAttribute('aria-disabled')).toBe('true');
      answer.next({ id: 'w-s4' });
      answer.complete();
      await settle();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
        queryParams: { sessionId: 's4' },
      });
    });

    it('draws no program on a guess when the profile cannot say who reads, so Do it now names nobody (T3)', async () => {
      const { host, textOf } = await render({
        getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
      });

      expect(textOf(host.querySelector('[data-profile-failed] p'))).toBe(
        'We couldn’t load your training.',
      );
      expect(host.querySelector('.hero')).toBeNull();
      expect(host.querySelector('button.do-now')).toBeNull();
    });

    it('says a program whose plan stopped has its sessions closed, and offers nothing new to start', async () => {
      const view = early();
      // The program's read says its plan does not grant (CX20a2); no guess from Upcoming (CX20b5).
      view.program!.planClosed = true;
      // Week 1 holds a workout left open, which may still be finished.
      view.program!.weeks[0] = {
        ...view.program!.weeks[0],
        sessions: [
          view.program!.weeks[0].sessions[0],
          {
            ...programSession('s2', 'Upper A', '2026-09-17', 'InProgress'),
            startedOn: '2026-09-17',
          },
        ],
      };
      // Upcoming still counts the program (an older server's guess would read it open): the read decides.
      const getMyUpcomingTraining = vi.fn(() => of(upcomingView({ hasAssignedProgram: true })));
      const { host, settle, textOf } = await render({
        getMyTrainingProgram: vi.fn(() => of(view)),
        getSelfProfile: trainee(),
        getMyUpcomingTraining,
      });

      // Asked once, for a workout left open, which it does not list here.
      expect(getMyUpcomingTraining).toHaveBeenCalledTimes(1);
      const hero = host.querySelector('.hero')!;
      expect(textOf(hero.querySelector('[data-plan-closed]'))).toBe(closedWords);
      expect(hero.querySelector('[data-plan-closed]')?.classList).toContain('hero-problem');
      expect(hero.querySelector('a, button')).toBeNull();
      expect(hero.querySelector('.hero-today')).toBeNull();
      // Today's session is no link to the player, and the later one offers no early start.
      const week = host.querySelector('section[aria-labelledby="focus-heading"]')!;
      expect([...week.querySelectorAll('.session')].map((session) => session.tagName)).toEqual([
        'DIV',
        'DIV',
        'DIV',
        'DIV',
      ]);
      expect(host.querySelector('button[data-start-early]')).toBeNull();
      // The missed one offers no Do it now, and the one left open is no link either: the hero's "Finish it" is the
      // one way in, once Upcoming lists it finish-only (CX20b5).
      host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
      host.querySelector<HTMLButtonElement>('#week-row-1 .week-row')!.click();
      await settle();
      expect(host.querySelector('button.do-now')).toBeNull();
      expect(host.querySelector('a.session')).toBeNull();
      const open = host.querySelector('#week-1 .session.is-InProgress')!;
      expect(open.tagName).toBe('DIV');
      expect(textOf(open.querySelector('.session-tag'))).toBe('In progress');
      expect(host.querySelector('a[href^="/training/today?sessionId="]')).toBeNull();
      // TB Gym's programs are the dock's Programs place (CX16b), not a link here.
      expect(housePrograms(host)).toHaveLength(0);
    });

    describe('the health self-check before a session starts (CX15)', () => {
      afterEach(() => {
        document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
        sessionStorage.clear();
        localStorage.clear();
      });

      it('asks after Do it now’s question and before the start; closed, nothing is sent', async () => {
        const health = fakeHealthCheck(false);
        const startMyWorkout = vi.fn(() => of({ id: 'w-s4' }));
        const { host, settle } = await render(
          { getSelfProfile: trainee(), startMyWorkout },
          undefined,
          undefined,
          undefined,
          { healthCheck: health },
        );
        const navigate = navigation();

        host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
        await settle();
        host.querySelector<HTMLButtonElement>('#week-2 button.do-now')!.click();
        await settle();
        expect(health.fake.ask).not.toHaveBeenCalled();
        press(dialog()!, 'Start workout');
        await settle();
        await settle();

        expect(health.fake.ask).toHaveBeenCalledTimes(1);
        expect(startMyWorkout).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        // Do it now works again.
        host.querySelector<HTMLButtonElement>('#week-2 button.do-now')!.click();
        await settle();
        expect(dialog()).not.toBeNull();
      });

      it('asks before Start now’s start; closed, nothing is sent and the button works again', async () => {
        const health = fakeHealthCheck(false);
        const startMyWorkout = vi.fn(() => of({ id: 'w-s7' }));
        const { host, settle } = await render(
          {
            getMyTrainingProgram: vi.fn(() => of(early())),
            getSelfProfile: trainee(),
            startMyWorkout,
          },
          undefined,
          undefined,
          undefined,
          { healthCheck: health },
        );
        const startNow = () => host.querySelector<HTMLButtonElement>('button[data-start-early]')!;

        startNow().click();
        await settle();
        expect(health.fake.ask).toHaveBeenCalledTimes(1);
        expect(startMyWorkout).not.toHaveBeenCalled();
        startNow().click();
        await settle();
        expect(health.fake.ask).toHaveBeenCalledTimes(2);
      });

      it('opens the questions for a trainee in TB Gym’s own space; three No start the session', async () => {
        const startMyWorkout = vi.fn(() => of({ id: 'w-s7' }));
        const { host, settle, textOf } = await render(
          {
            getMyTrainingProgram: vi.fn(() => of(early())),
            getSelfProfile: trainee(),
            startMyWorkout,
          },
          undefined,
          undefined,
          undefined,
          { healthCheck: 'real', house: true },
        );
        const navigate = navigation();

        host.querySelector<HTMLButtonElement>('button[data-start-early]')!.click();
        await settle();
        await settle();
        expect(textOf(dialog()!.querySelector('.tb-modal__title'))).toBe('Before you start');
        expect(startMyWorkout).not.toHaveBeenCalled();
        dialog()!
          .querySelectorAll('fieldset')
          .forEach((group) => group.querySelector<HTMLInputElement>('input[value="no"]')!.click());
        await settle();
        press(dialog()!, 'Continue');
        await settle();
        await settle();

        expect(startMyWorkout).toHaveBeenCalledExactlyOnceWith('s7');
        expect(navigate).toHaveBeenCalledWith(['/training/today'], {
          queryParams: { sessionId: 's7' },
        });
      });

      it('never asks a coach’s client or a Max trainee', async () => {
        const startMyWorkout = vi.fn(() => of({ id: 'w-s4' }));
        const client = await render({ startMyWorkout }, undefined, undefined, undefined, {
          healthCheck: 'real',
        });
        client.host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
        await client.settle();
        client.host.querySelector<HTMLButtonElement>('#week-2 button.do-now')!.click();
        await client.settle();
        press(dialog()!, 'Start workout');
        await client.settle();
        await client.settle();
        expect(dialog()).toBeNull();
        expect(startMyWorkout).toHaveBeenCalledTimes(1);
        TestBed.resetTestingModule();

        const maxStart = vi.fn(() => of({ id: 'w-s7' }));
        const max = await render(
          {
            getMyTrainingProgram: vi.fn(() => of(early())),
            getSelfProfile: vi.fn(() =>
              of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
            ),
            startMyWorkout: maxStart,
          },
          undefined,
          undefined,
          undefined,
          { healthCheck: 'real', house: true },
        );
        max.host.querySelector<HTMLButtonElement>('button[data-start-early]')!.click();
        await max.settle();
        await max.settle();
        expect(dialog()).toBeNull();
        expect(maxStart).toHaveBeenCalledExactlyOnceWith('s7');
      });
    });

    describe('workouts of their own whenever no program runs (TRN-033)', () => {
      const finishedView = () => {
        const view = programView();
        view.program!.phase = 'Finished';
        view.program!.currentWeekNumber = null;
        return view;
      };
      const foot = (host: HTMLElement) => host.querySelector<HTMLElement>('.house-next');

      it('offers Start a workout, Browse exercises and each finished workout beside a finished program', async () => {
        const { host, ownApi, settle, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(finishedView())),
          getSelfProfile: trainee(),
        });
        const navigate = navigation();

        expect(textOf(host.querySelector('.hero-eyebrow'))).toBe('Program finished');
        const actions = foot(host)!;
        expect(Array.from(actions.children).map((action) => textOf(action))).toEqual([
          'Start a workout',
          'Browse exercises',
        ]);
        const start = actions.querySelector<HTMLButtonElement>('button[data-start-own]')!;
        expect(start.classList).toContain('tb-button--filled');
        expect(actions.querySelector('a[data-browse-pool]')?.getAttribute('href')).toBe(
          '/training/pool',
        );
        expect(actions.querySelector('a[data-browse-pool]')?.classList).toContain(
          'tb-button--outlined',
        );
        expect(host.querySelectorAll('button[data-start-own]')).toHaveLength(1);
        expect(host.querySelectorAll('.history-item button[data-start-from]')).toHaveLength(2);

        press(host, 'Start a workout');
        await settle();

        expect(ownApi.start).toHaveBeenCalledExactlyOnceWith(null);
        expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
          queryParams: { sessionId: 'own-new' },
        });
      });

      it('offers them beside a program whose plan stopped, and says under them why one could not start', async () => {
        const closed = early();
        closed.program!.planClosed = true;
        const { host, settle, textOf } = await render(
          {
            getMyTrainingProgram: vi.fn(() => of(closed)),
            getSelfProfile: trainee(),
          },
          fakeClientAccess(),
          '/',
          {
            start: vi.fn(() =>
              throwError(
                () =>
                  new HttpErrorResponse({
                    status: 409,
                    error: {
                      code: 'own_workout_in_progress',
                      message:
                        'You have a workout you have not finished. Carry on with it, or finish it first.',
                    },
                  }),
              ),
            ),
          },
        );
        const navigate = navigation();

        expect(host.querySelector('[data-plan-closed]')).not.toBeNull();
        expect(foot(host)?.querySelector('button[data-start-own]')).not.toBeNull();
        expect(foot(host)?.querySelector('a[data-browse-pool]')).not.toBeNull();
        expect(host.querySelectorAll('.history-item button[data-start-from]')).toHaveLength(2);

        press(host, 'Start a workout');
        await settle();

        const problem = host.querySelector('.house-next + .own-problem');
        expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
          'You have a workout you haven’t finished. Carry on with it, or finish it first.',
        );
        expect(problem?.querySelector('a')?.getAttribute('href')).toBe('/training/today');
        expect(host.querySelectorAll('.own-problem')).toHaveLength(1);
        expect(navigate).not.toHaveBeenCalled();
      });

      it('offers none to a coach’s client whose program finished', async () => {
        const coached = await render({
          getMyTrainingProgram: vi.fn(() => of(finishedView())),
        });
        expect(coached.host.querySelector('.hero')).not.toBeNull();
        expect(coached.host.querySelector('[data-start-own], [data-browse-pool]')).toBeNull();
        expect(coached.host.querySelector('[data-start-from]')).toBeNull();
        expect(foot(coached.host)).toBeNull();
      });
    });

    describe('workouts of one’s own beside a running program (TRN-045, CX20b6)', () => {
      const foot = (host: HTMLElement) => host.querySelector<HTMLElement>('.house-next');
      const max = () =>
        vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })));
      /** Every filled or accent button on the page: the page's one filled action (UI plan §2 rule 5). */
      const filled = (host: HTMLElement) =>
        Array.from(host.querySelectorAll('.tb-button--filled, .tb-button--accent'));
      const refused = (code: string, message: string) => ({
        start: vi.fn(() =>
          throwError(() => new HttpErrorResponse({ status: 409, error: { code, message } })),
        ),
      });

      it('offers a trainee the outlined start, the library and each finished workout, the hero’s action the one filled', async () => {
        const { host, ownApi, settle, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(early())),
          getSelfProfile: trainee(),
        });
        const navigate = navigation();

        expect(textOf(host.querySelector('.hero-eyebrow'))).toBe('Week 3 of 4');
        const actions = foot(host)!;
        expect(actions.hasAttribute('data-own-beside')).toBe(true);
        expect(Array.from(actions.children).map((action) => textOf(action))).toEqual([
          'Start a workout of your own',
          'Browse exercises',
        ]);
        expect(actions.querySelector('button[data-start-own]')?.classList).toContain(
          'tb-button--outlined',
        );
        expect(actions.querySelector('a[data-browse-pool]')?.classList).toContain(
          'tb-button--outlined',
        );
        expect(actions.querySelector('a[data-browse-pool]')?.getAttribute('href')).toBe(
          '/training/pool',
        );
        // Under the week and the program's other blocks, before the logbook.
        expect(
          host.querySelector('#focus-heading')!.compareDocumentPosition(actions) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        const rows = host.querySelectorAll<HTMLButtonElement>(
          '.history-item button[data-start-from]',
        );
        expect(rows).toHaveLength(2);
        rows.forEach((row) => expect(row.classList).toContain('tb-button--outlined'));
        // The hero's Start workout stays the page's one filled action.
        expect(filled(host)).toHaveLength(1);
        expect(filled(host)[0].classList).toContain('hero-action');
        expect(textOf(filled(host)[0])).toBe('Start workout');
        // Nothing of TB Gym's programs at the foot (L216).
        expect(host.querySelector('a[href^="/training/house-programs"]')).toBeNull();

        press(host, 'Start a workout of your own');
        await settle();

        expect(ownApi.start).toHaveBeenCalledExactlyOnceWith(null);
        expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
          queryParams: { sessionId: 'own-new' },
        });
      });

      it('starts one from a finished workout of the logbook beside it', async () => {
        const { host, ownApi, settle } = await render({
          getMyTrainingProgram: vi.fn(() => of(early())),
          getSelfProfile: trainee(),
        });
        const navigate = navigation();

        host
          .querySelectorAll<HTMLButtonElement>('.history-item button[data-start-from]')[1]
          .click();
        await settle();

        expect(ownApi.start).toHaveBeenCalledExactlyOnceWith('w-s3');
        expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
          queryParams: { sessionId: 'own-copy' },
        });
      });

      it('lists the trainee’s routines beside it, each started in one tap', async () => {
        const startFromRoutine = vi.fn(() =>
          of(ownWorkout({ workoutExecutionId: 'own-routine', version: 1 })),
        );
        const { host, ownApi, settle, textOf } = await render(
          { getMyTrainingProgram: vi.fn(() => of(early())), getSelfProfile: trainee() },
          fakeClientAccess(),
          '/',
          {
            routines: vi.fn(() => of(routinesView([routineView()]))),
            startFromRoutine,
          },
        );
        const navigate = navigation();

        const list = query(host, '[data-routines]');
        expect(textOf(list.querySelector('h2'))).toBe('Your routines');
        const start = list.querySelector<HTMLButtonElement>('button[data-start-routine]')!;
        expect(start.classList).toContain('tb-button--outlined');
        expect(filled(host)).toHaveLength(1);

        start.click();
        await settle();

        expect(ownApi.start).not.toHaveBeenCalled();
        expect(startFromRoutine).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledExactlyOnceWith(['/training/today'], {
          queryParams: { sessionId: 'own-routine' },
        });
      });

      it('says under the start why it was refused: one already open, with Carry on', async () => {
        const { host, settle, textOf } = await render(
          { getMyTrainingProgram: vi.fn(() => of(early())), getSelfProfile: trainee() },
          fakeClientAccess(),
          '/',
          refused(
            'own_workout_in_progress',
            'You have a workout you have not finished. Carry on with it, or finish it first.',
          ),
        );
        const navigate = navigation();

        press(host, 'Start a workout of your own');
        await settle();

        const problem = host.querySelector('.house-next + .own-problem');
        expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
          'You have a workout you haven’t finished. Carry on with it, or finish it first.',
        );
        expect(problem?.querySelector('a')?.getAttribute('href')).toBe('/training/today');
        expect(textOf(problem?.querySelector('a'))).toBe('Carry on');
        expect(navigate).not.toHaveBeenCalled();
        // The hero's action is untouched by the refusal.
        expect(textOf(host.querySelector('.hero a.hero-action'))).toBe('Start workout');
      });

      it('says the day’s limit in the page’s words, with no Carry on', async () => {
        const { host, settle, textOf } = await render(
          { getMyTrainingProgram: vi.fn(() => of(early())), getSelfProfile: trainee() },
          fakeClientAccess(),
          '/',
          refused(
            'own_workout_daily_limit',
            'You have started 10 workouts today, the most one day holds. Start the next one tomorrow.',
          ),
        );

        press(host, 'Start a workout of your own');
        await settle();

        const problem = host.querySelector('.house-next + .own-problem');
        expect(textOf(problem?.querySelector('[role="alert"]'))).toBe(
          'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
        );
        expect(problem?.querySelector('a')).toBeNull();
      });

      it('offers Max none beside their coach’s program (L215), nor a coach’s client beside theirs', async () => {
        const onMax = await render(
          {
            getMyTrainingProgram: vi.fn(() => of(early())),
            getSelfProfile: max(),
            getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
          },
          fakeClientAccess(),
          '/',
          { routines: vi.fn(() => of(routinesView([routineView()]))) },
        );
        expect(onMax.host.querySelector('.hero')).not.toBeNull();
        expect(foot(onMax.host)).toBeNull();
        expect(onMax.host.querySelector('[data-start-own], [data-browse-pool]')).toBeNull();
        expect(onMax.host.querySelector('[data-start-from], [data-routines]')).toBeNull();
        TestBed.resetTestingModule();

        const coached = await render({ getMyTrainingProgram: vi.fn(() => of(early())) });
        expect(coached.host.querySelector('.hero')).not.toBeNull();
        expect(foot(coached.host)).toBeNull();
        expect(coached.host.querySelector('[data-start-own], [data-start-from]')).toBeNull();
      });

      it('keeps the foot as built with no program running: Start a workout, filled', async () => {
        const finished = programView();
        finished.program!.phase = 'Finished';
        finished.program!.currentWeekNumber = null;
        const { host, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(finished)),
          getSelfProfile: trainee(),
        });

        const actions = foot(host)!;
        expect(actions.hasAttribute('data-own-beside')).toBe(false);
        expect(textOf(actions.querySelector('button[data-start-own]'))).toBe('Start a workout');
        expect(actions.querySelector('button[data-start-own]')?.classList).toContain(
          'tb-button--filled',
        );
      });
    });

    it('reads a closed plan from the program’s read alone, and asks Upcoming only under it (CX20b5)', async () => {
      // A coach's client, and a trainee whose program's plan grants, ask nothing more and see their program as it was.
      const coached = await render({ getMyTrainingProgram: vi.fn(() => of(early())) });
      expect(coached.client.getMyUpcomingTraining).not.toHaveBeenCalled();
      expect(coached.host.querySelector('[data-plan-closed]')).toBeNull();
      TestBed.resetTestingModule();

      const running = await render({
        getMyTrainingProgram: vi.fn(() => of(early())),
        getSelfProfile: trainee(),
        // An older server's guess would have read this as closed: the program's read decides now.
        getMyUpcomingTraining: vi.fn(() => of(upcomingView({ hasAssignedProgram: false }))),
      });
      expect(running.client.getMyUpcomingTraining).not.toHaveBeenCalled();
      expect(running.host.querySelector('[data-plan-closed]')).toBeNull();
      expect(running.host.querySelector('a.hero-action')?.getAttribute('href')).toBe(
        '/training/today?sessionId=s6',
      );
      expect(running.host.querySelector('button[data-start-early]')).not.toBeNull();
      TestBed.resetTestingModule();

      const finished = programView();
      finished.program!.phase = 'Finished';
      finished.program!.currentWeekNumber = null;
      const done = await render({
        getMyTrainingProgram: vi.fn(() => of(finished)),
        getSelfProfile: trainee(),
      });
      expect(done.client.getMyUpcomingTraining).not.toHaveBeenCalled();
      TestBed.resetTestingModule();

      // Under a closed plan Upcoming is asked; when it cannot be read the hero says its sentence alone.
      const closed = early();
      closed.program!.planClosed = true;
      const unread = await render({
        getMyTrainingProgram: vi.fn(() => of(closed)),
        getSelfProfile: trainee(),
        getMyUpcomingTraining: vi.fn(() =>
          throwError(() => new HttpErrorResponse({ status: 503 })),
        ),
      });
      expect(unread.client.getMyUpcomingTraining).toHaveBeenCalledTimes(1);
      expect(unread.host.querySelector('[data-plan-closed]')).not.toBeNull();
      expect(unread.host.querySelector('.hero a, .hero button')).toBeNull();
      expect(unread.host.querySelector('button[data-start-early]')).toBeNull();
    });

    describe('a workout left open, and a plan running again (CX20b5)', () => {
      /** The program's read under a stopped plan (CX20a2's `planClosed`). */
      const closedProgram = () => {
        const view = early();
        view.program!.planClosed = true;
        return view;
      };
      /** Upcoming's first page under it: the workout left open first, marked finish-only (CX20a2). */
      const withLeftOpen = () =>
        upcomingView({
          hasAssignedProgram: false,
          unfinishedWorkouts: [
            {
              date: '2026-09-29',
              timeZoneId: 'Asia/Beirut',
              workout: {
                sessionId: 's5',
                mesocycleId: 'block-1',
                workoutExecutionId: 'run-5',
                name: 'Upper A',
                coachNotes: null,
                status: 'InProgress',
                startedAtUtc: '2026-09-29T07:00:00Z',
                exercises: [],
                notes: [],
                executionVersion: 3,
              },
              hasMoreNotes: false,
              finishOnly: true,
              programName: 'Strength Foundations',
            },
          ],
        });
      const onPro = () =>
        vi.fn(() => of(finishedProfile({ selfDirected: true, houseTier: 'ProPlus' })));
      const heroLines = (host: HTMLElement, textOf: (element: Element | null) => string) =>
        [...host.querySelectorAll('.hero > p, .hero > a')].map((node) => textOf(node));
      const weekLinks = (host: HTMLElement) =>
        host.querySelectorAll('section[aria-labelledby="focus-heading"] a');

      it('says one workout is still open, with Finish it, the accent action, to the player at that session', async () => {
        const { host, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(closedProgram())),
          getSelfProfile: trainee(),
          getMyUpcomingTraining: vi.fn(() => of(withLeftOpen())),
        });

        expect(heroLines(host, textOf).slice(-3)).toEqual([
          closedWords,
          'One workout is still open.',
          'Finish it',
        ]);
        const finish = host.querySelector<HTMLAnchorElement>('.hero a[data-finish-it]')!;
        expect(finish.getAttribute('href')).toBe('/training/today?sessionId=s5');
        expect(finish.getAttribute('aria-label')).toBe('Finish it: Upper A');
        expect(finish.classList).toContain('tb-button--accent');
        expect(finish.classList).toContain('hero-action');
        expect(host.querySelector('[data-plan-running], [data-choose-program]')).toBeNull();
        // The week stays closed: no row opens the player.
        expect(weekLinks(host)).toHaveLength(0);
        expect(host.querySelectorAll('a[href^="/training/today?sessionId="]')).toHaveLength(1);
      });

      it('says the plan runs with Choose a program as the accent action when no workout is open', async () => {
        const { host, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(closedProgram())),
          getSelfProfile: onPro(),
        });

        expect(heroLines(host, textOf).slice(-3)).toEqual([
          closedWords,
          'Your plan is running.',
          'Choose a program',
        ]);
        const choose = host.querySelector<HTMLAnchorElement>('.hero a[data-choose-program]')!;
        expect(choose.getAttribute('href')).toBe('/training/house-programs');
        expect(choose.classList).toContain('tb-button--accent');
        expect(host.querySelector('[data-left-open], [data-finish-it]')).toBeNull();
        expect(weekLinks(host)).toHaveLength(0);
      });

      it('with both, Finish it stays the accent action and Choose a program a quiet link', async () => {
        const { host, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(closedProgram())),
          getSelfProfile: onPro(),
          getMyUpcomingTraining: vi.fn(() => of(withLeftOpen())),
        });

        expect(heroLines(host, textOf).slice(-5)).toEqual([
          closedWords,
          'One workout is still open.',
          'Finish it',
          'Your plan is running.',
          'Choose a program',
        ]);
        const choose = host.querySelector<HTMLAnchorElement>('.hero a[data-choose-program]')!;
        expect(choose.classList).toContain('hero-quiet');
        expect(choose.className).not.toContain('tb-button');
        expect(choose.getAttribute('href')).toBe('/training/house-programs');
        expect(host.querySelectorAll('.hero .tb-button--accent')).toHaveLength(1);
        expect(host.querySelector('.hero .tb-button--accent')?.hasAttribute('data-finish-it')).toBe(
          true,
        );
        expect(weekLinks(host)).toHaveLength(0);
      });

      it('on Max, the same hero for a marked workout, never the Programs line', async () => {
        const { host, textOf } = await render({
          getMyTrainingProgram: vi.fn(() => of(closedProgram())),
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'Max' })),
          ),
          getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
          getMyUpcomingTraining: vi.fn(() => of(withLeftOpen())),
        });

        expect(heroLines(host, textOf).slice(-3)).toEqual([
          closedWords,
          'One workout is still open.',
          'Finish it',
        ]);
        expect(host.querySelector('[data-plan-running], [data-choose-program]')).toBeNull();
      });

      it('leaves a coach’s client’s Training as it was: no question, no lines', async () => {
        const { host, client } = await render({
          getMyTrainingProgram: vi.fn(() => of(early())),
          getMyUpcomingTraining: vi.fn(() => of(withLeftOpen())),
        });
        expect(client.getMyUpcomingTraining).not.toHaveBeenCalled();
        expect(
          host.querySelector('[data-plan-closed], [data-left-open], [data-plan-running]'),
        ).toBeNull();
      });
    });

    it('dates a workout started early or late by the day it was started', async () => {
      const started = (startedOn: string) => {
        const view = programView();
        view.program!.weeks[2] = {
          ...view.program!.weeks[2],
          sessions: [
            view.program!.weeks[2].sessions[0],
            { ...programSession('s7', 'Upper B', '2026-10-02', 'InProgress'), startedOn },
          ],
        };
        return view;
      };

      const yesterday = await render({
        getMyTrainingProgram: vi.fn(() => of(started('2026-09-29'))),
        getSelfProfile: trainee(),
      });
      expect(yesterday.textOf(yesterday.host.querySelector('.hero-today'))).toBe(
        'Started Tue 29 Sep: Upper B',
      );
      expect(yesterday.host.querySelector('a.hero-action')?.getAttribute('href')).toBe(
        '/training/today?sessionId=s7',
      );
      TestBed.resetTestingModule();

      const today = await render({
        getMyTrainingProgram: vi.fn(() => of(started(PROGRAM_TODAY))),
        getSelfProfile: trainee(),
      });
      expect(today.textOf(today.host.querySelector('.hero-today'))).toBe('In progress: Upper B');
    });
  });

  describe('saved routines and the page that leads (the trainee fix plan’s T10b, D9)', () => {
    const noProgram = () => vi.fn(() => of(programView({ program: null })));
    const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    const legs = () =>
      routineView({
        routineId: 'routine-2',
        name: 'Legs',
        version: 3,
        lastStartedOn: null,
        exercises: [
          routineExerciseView(),
          routineExerciseView({ exerciseId: 'lunge', position: 2 }),
          routineExerciseView({ exerciseId: 'gone', position: 3, inUse: false }),
        ],
      });
    const routinesOn = (list = routinesView([routineView(), legs()])) => ({
      routines: vi.fn(() => of(list)),
    });
    const traineePage = (own: Record<string, unknown> = routinesOn()) =>
      render(
        { getMyTrainingProgram: noProgram(), getSelfProfile: trainee() },
        fakeClientAccess(),
        '/',
        own,
      );
    const cards = (host: HTMLElement) => Array.from(host.querySelectorAll('.routine'));
    const routineMore = (host: HTMLElement, name: string) =>
      query<HTMLButtonElement>(host, `.routine button[aria-label="More for ${name}"]`);
    const navigation = () => vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    it('reads Your workouts over a trainee’s page with no program, and Your program over everyone else’s', async () => {
      // Until the page knows who reads it, the kicker holds its line with nothing in it.
      const waiting = await render({
        getMyTrainingProgram: vi.fn(() => new Subject()),
        getSelfProfile: trainee(),
      });
      const blank = query(waiting.host, '.kicker');
      expect(waiting.textOf(blank)).toBe('');
      expect(blank.getAttribute('aria-hidden')).toBe('true');
      TestBed.resetTestingModule();

      const own = await traineePage();
      expect(own.textOf(own.host.querySelector('.kicker'))).toBe('Your workouts');
      TestBed.resetTestingModule();

      const running = await render({ getSelfProfile: trainee() });
      expect(running.textOf(running.host.querySelector('.kicker'))).toBe('Your program');
      TestBed.resetTestingModule();

      const coached = await render({ getMyTrainingProgram: noProgram() });
      expect(coached.textOf(coached.host.querySelector('.kicker'))).toBe('Your program');
    });

    it('holds a skeleton until history has answered, then shows the row alone, with no picture and no heading', async () => {
      const history = new Subject<ReturnType<typeof historyPage>>();
      const { host, settle, textOf } = await render(
        {
          getMyTrainingProgram: noProgram(),
          getSelfProfile: trainee(),
          getMyWorkoutHistory: vi.fn(() => history),
        },
        fakeClientAccess(),
        '/',
        routinesOn(),
      );

      expect(host.querySelector('[data-own-waiting]')).not.toBeNull();
      expect(host.querySelector('app-empty-state')).toBeNull();
      expect(host.querySelector('[data-own-row]')).toBeNull();
      expect(host.querySelector('[data-routines]')).toBeNull();

      history.next(historyPage());
      history.complete();
      await settle();

      expect(host.querySelector('[data-own-waiting]')).toBeNull();
      expect(host.querySelector('app-empty-state')).toBeNull();
      const row = query(host, '[data-own-row]');
      expect(Array.from(row.children).map((action) => textOf(action))).toEqual([
        'Start a workout',
        'Browse exercises',
      ]);
      expect(row.querySelector('h2, svg')).toBeNull();
      expect(row.querySelector('[data-start-own]')?.classList).toContain('tb-button--filled');
      expect(row.querySelector('[data-browse-pool]')?.classList).toContain('tb-button--outlined');
      // The row, then Your routines, then the logbook (CX42b).
      const headings = Array.from(host.querySelectorAll('h2')).map((heading) => textOf(heading));
      expect(headings).toEqual(['Your routines', 'Your logbook']);
    });

    it('leads with the row before the first finished workout too, routines or none (CX42b)', async () => {
      const { host, textOf } = await render(
        {
          getMyTrainingProgram: noProgram(),
          getSelfProfile: trainee(),
          getMyWorkoutHistory: vi.fn(() => of(historyPage([]))),
        },
        fakeClientAccess(),
        '/',
        routinesOn(routinesView([])),
      );

      expect(host.querySelector('app-empty-state')).toBeNull();
      expect(Array.from(query(host, '[data-own-row]').children).map((a) => textOf(a))).toEqual([
        'Start a workout',
        'Browse exercises',
      ]);
      // Nothing to save from yet, so no list says how.
      expect(host.querySelector('[data-routines]')).toBeNull();
    });

    it('lists each routine with what it starts with, the day last done, Start and its menu', async () => {
      const { host, textOf, spoken } = await traineePage();

      const [push, legsCard] = cards(host);
      expect(textOf(push.querySelector('.routine-name'))).toBe('Push day');
      expect(push.querySelector('.routine-name')?.getAttribute('dir')).toBe('auto');
      expect(spoken(push.querySelector('.routine-meta'))).toBe('1 exercise, last done Sun 15 Nov');
      // An exercise taken out of the library is left out of what a start takes.
      expect(textOf(legsCard.querySelector('.routine-meta'))).toBe('2 exercises');
      const start = query<HTMLButtonElement>(push, '[data-start-routine]');
      expect(textOf(start)).toBe('Start: Push day');
      expect(start.classList).toContain('tb-button--outlined');
      expect(start.classList).toContain('tb-button--touch');
      expect(routineMore(host, 'Push day').getAttribute('aria-label')).toBe('More for Push day');
    });

    it('says how to save one once a workout is finished and none is saved', async () => {
      const { host, textOf } = await traineePage(routinesOn(routinesView([])));

      expect(textOf(query(host, '[data-routines] .empty-line'))).toBe(
        'None yet. Save a workout of your own as a routine as you finish it, or from its page, to start it again in one tap.',
      );
    });

    it('starts a workout from a routine and opens the player on it', async () => {
      const startFromRoutine = vi.fn(() =>
        of(ownWorkout({ workoutExecutionId: 'own-routine', version: 1, name: 'Push day' })),
      );
      const { host, ownApi, settle } = await traineePage({ ...routinesOn(), startFromRoutine });
      const navigate = navigation();

      query<HTMLButtonElement>(cards(host)[0], '[data-start-routine]').click();
      await settle();

      expect(startFromRoutine).toHaveBeenCalledWith('routine-1');
      expect(ownApi.start).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-routine' },
      });
    });

    it('says under the routine why it could not start, and reads the list again for one removed elsewhere', async () => {
      const routines = vi.fn(() => of(routinesView([routineView(), legs()])));
      const startFromRoutine = vi
        .fn()
        .mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 409, error: { code: 'routine_empty' } }),
          ),
        )
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      const { host, settle, textOf } = await traineePage({ routines, startFromRoutine });
      const navigate = navigation();

      query<HTMLButtonElement>(cards(host)[0], '[data-start-routine]').click();
      await settle();
      expect(textOf(cards(host)[0].querySelector('[role="alert"]'))).toBe(
        'None of this routine’s exercises is in the exercise library now, so there is nothing to start.',
      );
      expect(cards(host)[1].querySelector('[role="alert"]')).toBeNull();
      expect(routines).toHaveBeenCalledTimes(1);

      routines.mockReturnValue(of(routinesView([routineView()])));
      query<HTMLButtonElement>(cards(host)[1], '[data-start-routine]').click();
      await settle();
      expect(routines).toHaveBeenCalledTimes(2);
      expect(cards(host)).toHaveLength(1);
      // Its card went with the read again; the reason stays, over the list.
      expect(textOf(query(host, '[data-routines] > [role="alert"]'))).toBe(
        'This routine isn’t saved anymore. It was removed on another phone or tab.',
      );
      expect(navigate).not.toHaveBeenCalled();
    });

    it('after a rename refused as changed elsewhere, sends the routine’s new version when Rename is tried again', async () => {
      const routines = vi
        .fn()
        .mockReturnValueOnce(of(routinesView([routineView(), legs()])))
        .mockReturnValue(of(routinesView([routineView({ name: 'Push A', version: 2 }), legs()])));
      const changeRoutine = vi
        .fn()
        .mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 409, error: { code: 'concurrency_conflict' } }),
          ),
        )
        .mockReturnValueOnce(of(routineView({ name: 'Push B', version: 3 })));
      const { host, settle, textOf } = await traineePage({ routines, changeRoutine });
      const more = routineMore(host, 'Push day');
      more.click();
      await settle();
      menuChoices(more)[0].click();
      await settle();
      const sheet = dialog()!;

      fill(sheet, 'Name', 'Push B');
      await settle();
      press(sheet, 'Rename');
      await settle();
      expect(textOf(sheet.querySelector('app-form-summary'))).toBe(
        'This routine changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(routines).toHaveBeenCalledTimes(2);
      // What was typed stays in the box while the routine under it is read again.
      expect(field(sheet, 'Name').value).toBe('Push B');

      press(sheet, 'Rename');
      await settle();
      expect(changeRoutine).toHaveBeenNthCalledWith(2, 'routine-1', { version: 2, name: 'Push B' });
      expect(dialog()).toBeNull();
      expect(textOf(cards(host)[0].querySelector('.routine-name'))).toBe('Push B');
    });

    it('renames a routine in a sheet, in its place, with a toast', async () => {
      const changeRoutine = vi.fn(() => of(routineView({ name: 'Push', version: 2 })));
      const { host, settle, textOf } = await traineePage({ ...routinesOn(), changeRoutine });
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      const more = routineMore(host, 'Push day');

      more.click();
      await settle();
      const choices = menuChoices(more);
      expect(choices.map((item) => textOf(item.querySelector('.item-title')))).toEqual([
        'Rename',
        'Remove',
      ]);
      expect(choices[1].classList).toContain('danger');
      choices[0].click();
      await settle();

      const sheet = dialog()!;
      expect(textOf(query(sheet, 'h2'))).toBe('Rename routine');
      expect(field(sheet, 'Name').value).toBe('Push day');
      fill(sheet, 'Name', '  Push  ');
      await settle();
      press(sheet, 'Rename');
      await settle();

      expect(changeRoutine).toHaveBeenCalledWith('routine-1', { version: 1, name: 'Push' });
      expect(dialog()).toBeNull();
      expect(cards(host).map((card) => textOf(card.querySelector('.routine-name')))).toEqual([
        'Push',
        'Legs',
      ]);
      expect(toast).toHaveBeenCalledWith('Routine renamed.', { tone: 'success' });
    });

    it('keeps the sheet open with the reason when the name is taken, and asks for one when it is emptied', async () => {
      const changeRoutine = vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'routine_name_taken', message: 'taken' },
            }),
        ),
      );
      const { host, settle, textOf } = await traineePage({ ...routinesOn(), changeRoutine });
      const more = routineMore(host, 'Push day');
      more.click();
      await settle();
      menuChoices(more)[0].click();
      await settle();
      const sheet = dialog()!;

      fill(sheet, 'Name', '   ');
      await settle();
      press(sheet, 'Rename');
      await settle();
      expect(changeRoutine).not.toHaveBeenCalled();
      expect(textOf(sheet.querySelector('app-field'))).toContain('Give the routine a name.');

      fill(sheet, 'Name', 'legs');
      await settle();
      press(sheet, 'Rename');
      await settle();
      expect(changeRoutine).toHaveBeenCalledTimes(1);
      expect(dialog()).toBe(sheet);
      expect(textOf(sheet.querySelector('app-form-summary'))).toBe(
        'You already have a routine with this name. Choose another name.',
      );
    });

    it('asks Remove {name}? in the danger colour, keeps it on Keep it, and removes it outright', async () => {
      const removeRoutine = vi.fn(() => of(undefined));
      const { host, settle, textOf } = await traineePage({ ...routinesOn(), removeRoutine });
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      const choose = async () => {
        const more = routineMore(host, 'Legs');
        more.click();
        await settle();
        menuChoices(more)[1].click();
        await settle();
      };

      await choose();
      const question = dialog()!;
      expect(textOf(query(question, 'h2'))).toBe('Remove Legs?');
      expect(textOf(query(question, '.message'))).toBe(
        'Workouts you did from it stay in your history.',
      );
      expect(button(question, 'Remove routine').classList).toContain('danger');
      press(question, 'Keep it');
      await settle();
      expect(removeRoutine).not.toHaveBeenCalled();

      await choose();
      press(dialog()!, 'Remove routine');
      await settle();
      expect(removeRoutine).toHaveBeenCalledWith('routine-2', 3);
      expect(cards(host).map((card) => textOf(card.querySelector('.routine-name')))).toEqual([
        'Push day',
      ]);
      expect(toast).toHaveBeenCalledWith('Routine removed.', { tone: 'success' });
    });

    it('shows nothing of routines while the house keeps them switched off, and keeps Start from this workout', async () => {
      const { host, ownApi } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
      });

      expect(ownApi.routines).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-routines]')).toBeNull();
      expect(host.querySelector('[data-start-routine]')).toBeNull();
      expect(host.querySelector('[data-own-row]')).not.toBeNull();
      expect(host.querySelectorAll('[data-start-from]').length).toBeGreaterThan(0);
    });

    it('never asks a coach’s client for routines', async () => {
      const routines = vi.fn(() => of(routinesView()));
      const { host } = await render(
        { getMyTrainingProgram: noProgram() },
        fakeClientAccess(),
        '/',
        { routines },
      );

      expect(routines).not.toHaveBeenCalled();
      expect(host.querySelector('[data-routines]')).toBeNull();
    });

    it('gives Max their routines under the empty state that says their coach will put a program here', async () => {
      const { host, textOf } = await render(
        {
          getMyTrainingProgram: noProgram(),
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
          ),
          getOwnCoach: vi.fn(() => of({ name: 'Lea Haddad' })),
        },
        fakeClientAccess(),
        '/',
        routinesOn(),
      );

      expect(textOf(host.querySelector('.kicker'))).toBe('Your program');
      expect(textOf(host.querySelector('app-empty-state h2'))).toBe('No program yet');
      expect(cards(host)).toHaveLength(2);
    });

    it('opens on the routines when Today’s All routines brings the trainee here', async () => {
      const scrolled = vi.fn();
      Element.prototype.scrollIntoView = scrolled;
      const { host } = await render(
        { getMyTrainingProgram: noProgram(), getSelfProfile: trainee() },
        fakeClientAccess(),
        '/#routines',
        routinesOn(),
      );

      expect(host.querySelector('#routines')).not.toBeNull();
      expect(scrolled).toHaveBeenCalledTimes(1);
    });
  });

  describe('words true for who reads the page (trainee fix plan T3b)', () => {
    const noProgram = () => vi.fn(() => of(programView({ program: null })));
    const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    const max = () =>
      vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })));
    const failing = () => vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 })));
    const closed = (accessReason: string) =>
      vi.fn(() => of(programView({ isAllowed: false, accessReason, program: null })));
    const coachNote = () => ({
      id: 'n1',
      exercisePerformanceId: null,
      authorUserId: 'coach-user',
      authorRole: 'Coach' as const,
      text: 'Great depth.',
      createdAtUtc: '2026-09-28T18:00:00Z',
    });
    const notedHistory = () =>
      vi.fn(() => of(historyPage([historyItem({ notes: [coachNote()] })])));

    it('treats a trainee Max coaches as a trainee, with no program yet and their coach to put one here', async () => {
      const getOwnCoach = vi.fn(() => of({ name: 'Nadim Khoury' }));
      const { host, textOf, read } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: max(),
        getOwnCoach,
      });

      const empty = host.querySelector('app-empty-state')!;
      expect(textOf(empty.querySelector('h2'))).toBe('No program yet');
      expect(textOf(empty.querySelector('p'))).toBe(
        'Your coach will put your program here. Until then, start a workout of your own.',
      );
      expect(
        Array.from(empty.querySelector('.own-actions')!.children).map((action) => textOf(action)),
      ).toEqual(['Start a workout', 'Browse exercises']);
      expect(host.querySelectorAll('[data-start-from]').length).toBeGreaterThan(0);
      expect(read()).not.toContain('Train on your own');
      expect(read()).not.toContain('Nothing assigned yet');
      expect(getOwnCoach).toHaveBeenCalledTimes(1);
    });

    it('tells a trainee Max coaches who waits for a coach that TB Gym will give them one', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
      });

      expect(textOf(host.querySelector('app-empty-state h2'))).toBe('No program yet');
      expect(textOf(host.querySelector('app-empty-state p'))).toBe(
        'TB Gym will give you a new coach, who will put your program here. Until then, start a workout of your own.',
      );
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
    });

    it('keeps a trainee’s own words, and never asks a trainee or a coach’s client about a coach', async () => {
      const getOwnCoach = vi.fn(() => of({ name: 'Lea Haddad' }));
      const own = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: vi.fn(() => of(historyPage([]))),
        getSelfProfile: trainee(),
        getOwnCoach,
      });
      expect(own.host.querySelector('app-empty-state')).toBeNull();
      expect(own.host.querySelector('[data-own-row]')).not.toBeNull();
      expect(own.read()).not.toContain('No program yet');
      TestBed.resetTestingModule();

      const coached = await render({ getMyTrainingProgram: noProgram(), getOwnCoach });
      expect(coached.read()).toContain('Nothing assigned yet');
      expect(getOwnCoach).not.toHaveBeenCalled();
    });

    it('offers a trainee Max coaches no link to TB Gym’s programs beside a running program: their coach puts it here (CX16b)', async () => {
      const { host } = await render({
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
      });

      expect(host.querySelector('.hero')).not.toBeNull();
      expect(host.querySelector('a[data-house-programs]')).toBeNull();
      expect(host.querySelector('a[href^="/training/house-programs"]')).toBeNull();
      expect(host.querySelector('.house-next')).toBeNull();
      expect(host.querySelector('[data-start-own]')).toBeNull();
    });

    it('tells a trainee Max coaches their coach sees a missed session done late', async () => {
      const { host, settle, textOf } = await render({
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
      });

      host.querySelector<HTMLButtonElement>('#week-row-2 .week-row')!.click();
      await settle();
      host.querySelector<HTMLButtonElement>('#week-2 button.do-now')!.click();
      await settle();

      expect(textOf(dialog())).toContain(
        'It was planned for Thu 24 Sep. Done now, it counts as done late, and your coach sees that.',
      );
      press(dialog()!, 'Not now');
      await settle();
    });

    it('reads who reads a closed page, and tells a trainee why in TB Gym’s words with no coach to write to', async () => {
      const getSelfProfile = trainee();
      const { host, read } = await render({
        getMyTrainingProgram: closed('Expired'),
        getSelfProfile,
      });

      expect(getSelfProfile).toHaveBeenCalledTimes(1);
      expect(read()).toContain('Training is not available');
      expect(read()).toContain('Training is closed for now. Check back soon.');
      expect(read()).not.toContain('coach');
      // Messaging is open in this plan, and still nothing offers to write to a coach.
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('says a trainee Max coaches why in TB Gym’s words, and offers their coach while they have one', async () => {
      const { host, read } = await render({
        getMyTrainingProgram: closed('RelationshipBlocked'),
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
      });

      expect(read()).toContain('TB Gym has paused your access.');
      expect(host.querySelector('a[href="/messages"]')?.textContent?.trim()).toBe(
        'Message your coach',
      );
      TestBed.resetTestingModule();

      const waiting = await render({
        getMyTrainingProgram: closed('RelationshipBlocked'),
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
      });
      expect(waiting.host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('keeps the closed card ahead of the failed read, in words true for anyone', async () => {
      const { host, read } = await render({
        getMyTrainingProgram: closed('Expired'),
        getSelfProfile: failing(),
      });

      expect(host.querySelector('[data-profile-failed]')).toBeNull();
      expect(read()).toContain('Training is not available');
      expect(read()).toContain('Your plan has ended.');
      expect(read()).not.toContain('coach');
      expect(read()).not.toContain('TB Gym');
      expect(host.querySelector('a[href="/messages"]')).toBeNull();
    });

    it('keeps a coach’s client’s closed page as it was', async () => {
      const { host, read } = await render({ getMyTrainingProgram: closed('PaymentRequired') });

      expect(read()).toContain('Contact your coach to activate your coaching plan.');
      expect(host.querySelector('a[href="/messages"]')).not.toBeNull();
    });

    it('names TB Gym on a coach’s note in a trainee’s finished workouts, and a coach while unknown', async () => {
      const own = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: notedHistory(),
      });
      expect(own.textOf(own.host.querySelector('.history-notes .note-from'))).toBe('TB Gym');
      TestBed.resetTestingModule();

      const unknown = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: failing(),
        getMyWorkoutHistory: notedHistory(),
      });
      expect(unknown.textOf(unknown.host.querySelector('.history-notes .note-from'))).toBe('Coach');
      TestBed.resetTestingModule();

      const onMax = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
        getMyWorkoutHistory: notedHistory(),
      });
      expect(onMax.textOf(onMax.host.querySelector('.history-notes .note-from'))).toBe(
        'Your coach',
      );
    });
  });

  describe('Training as the logbook (the trainee fix plan’s CX42b)', () => {
    const noProgram = () => vi.fn(() => of(programView({ program: null })));
    const trainee = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    const max = () =>
      vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })));
    /** A line a workout started (CX04's `WorkoutStartingLineView`). */
    const line = (
      exerciseId: string,
      setCount: number,
      unit: 'Kilogram' | 'Pound' | null = 'Kilogram',
    ) => ({
      exerciseId,
      exerciseName: exerciseId,
      unit,
      setCount,
      repetitions: 8,
      load: unit === null ? null : 60,
    });
    const historyWith = (...items: ReturnType<typeof historyItem>[]) =>
      vi.fn(() => of(historyPage(items)));
    const logbook = (host: HTMLElement) =>
      query(host, 'section[aria-labelledby="history-heading"]');

    it('leads a trainee’s day one with the row and keeps the logbook’s first line', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: historyWith(),
        getSelfProfile: trainee(),
      });

      expect(host.querySelector('app-empty-state')).toBeNull();
      expect(Array.from(query(host, '[data-own-row]').children).map((a) => textOf(a))).toEqual([
        'Start a workout',
        'Browse exercises',
      ]);
      expect(textOf(logbook(host))).toBe(
        'Your logbook Each workout you finish is kept here, with its sets and any records. Your first one sets your starting line.',
      );
    });

    it('says a row’s starting line after its records, counting each exercise once whatever its units', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getSelfProfile: trainee(),
        getMyWorkoutHistory: historyWith(
          historyItem({
            workoutExecutionId: 'w-3',
            startingLines: [line('Plank', 1, null)],
          }),
          historyItem({
            workoutExecutionId: 'w-2',
            personalRecords: [],
            startingLines: [],
          }),
          historyItem({
            workoutExecutionId: 'w-1',
            personalRecords: [],
            startingLines: [
              line('Back squat', 2, 'Kilogram'),
              line('Back squat', 1, 'Pound'),
              line('Bench press', 2),
              line('Push-up', 1, null),
            ],
          }),
        ),
      });

      expect(textOf(query(host, 'h2#history-heading'))).toBe('Your logbook');
      const [withRecords, none, first] = Array.from(host.querySelectorAll('.history-item'));
      // After the row's records, never in their place, and with no mark of its own.
      const said = query(withRecords, '[data-starting-line]');
      expect(textOf(said)).toBe('Your starting line: 1 move, 1 set.');
      expect(said.previousElementSibling?.matches('ul.records')).toBe(true);
      expect(said.querySelector('.pr-badge, app-icon, svg')).toBeNull();
      expect(none.querySelector('[data-starting-line]')).toBeNull();
      // Back squat in kg and in lb is one move with three sets.
      expect(textOf(query(first, '[data-starting-line]'))).toBe(
        'Your starting line: 3 moves, 6 sets.',
      );
      expect(
        query(first, '[data-starting-line]').previousElementSibling?.matches('.history-meta'),
      ).toBe(true);
    });

    it('gives Max the logbook and keeps their empty state', async () => {
      const { host, textOf } = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: historyWith(historyItem({ startingLines: [line('Deadlift', 3)] })),
        getSelfProfile: max(),
        getOwnCoach: vi.fn(() => of({ name: 'Nadim Khoury' })),
      });

      expect(textOf(host.querySelector('app-empty-state h2'))).toBe('No program yet');
      expect(textOf(query(host, 'h2#history-heading'))).toBe('Your logbook');
      expect(textOf(query(host, '[data-starting-line]'))).toBe(
        'Your starting line: 1 move, 3 sets.',
      );
    });

    it('gives a trainee’s program workout the line as their own workouts get it', async () => {
      const { host, textOf } = await render({
        getSelfProfile: trainee(),
        getMyWorkoutHistory: historyWith(historyItem({ startingLines: [line('Row', 2)] })),
      });

      expect(host.querySelector('.hero')).not.toBeNull();
      expect(textOf(query(host, 'h2#history-heading'))).toBe('Your logbook');
      expect(textOf(query(host, '[data-starting-line]'))).toBe(
        'Your starting line: 1 move, 2 sets.',
      );
    });

    it('leaves a coach’s client’s Training as it was: Finished workouts, no line', async () => {
      const { host, textOf } = await render({
        getMyWorkoutHistory: historyWith(historyItem({ startingLines: [line('Row', 2)] })),
      });
      expect(textOf(query(host, 'h2#history-heading'))).toBe('Finished workouts');
      expect(host.querySelector('[data-starting-line]')).toBeNull();
      TestBed.resetTestingModule();

      const empty = await render({
        getMyTrainingProgram: noProgram(),
        getMyWorkoutHistory: historyWith(),
      });
      expect(empty.read()).toContain('Nothing assigned yet');
      expect(empty.textOf(logbook(empty.host))).toBe(
        'Finished workouts Workouts you finish will appear here, with any personal records you set.',
      );
    });

    it('keeps words true for anyone while the reader is unknown', async () => {
      const { host, textOf } = await render({
        getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
        getMyWorkoutHistory: historyWith(historyItem({ startingLines: [line('Row', 2)] })),
      });

      expect(host.querySelector('[data-profile-failed]')).not.toBeNull();
      expect(textOf(query(host, 'h2#history-heading'))).toBe('Finished workouts');
      expect(host.querySelector('[data-starting-line]')).toBeNull();
    });
  });

  /** The trainee fix plan's CX22c: a trainee's finished program says its end, read once the hero is drawn. */
  describe('a finished program’s end, for a trainee (CX22c)', () => {
    /** Strength Foundations, finished: every session done unless the test says otherwise. */
    const finishedView = (missed = false) => {
      const view = programView();
      const program = view.program!;
      program.phase = 'Finished';
      program.currentWeekNumber = null;
      program.completedCount = missed ? 5 : 6;
      program.missedCount = missed ? 1 : 0;
      program.weeks = program.weeks.map((week) => ({
        ...week,
        sessions: week.sessions.map((session, index) => ({
          ...session,
          state: missed && index === 1 && week.weekNumber === 2 ? 'Missed' : 'Completed',
        })),
      }));
      return view;
    };
    const theEnd = (overrides: Partial<ProgramEndView> = {}) =>
      mapProgramEnd(
        houseProgramEndView({
          id: 'block-1',
          name: 'Strength Foundations',
          again: { listingId: 'listing-foundations', name: 'Strength Foundations' },
          next: { listingId: 'listing-foundations-2', name: 'Strength Foundations 2' },
          ...overrides,
        }),
      );
    const endApi = (answer: () => ReturnType<ProgramEndApi['programEnd']>) => {
      const programEnd = vi.fn(answer);
      return { programEnd, provider: { provide: ProgramEndApi, useValue: { programEnd } } };
    };
    const traineeProfile = () => vi.fn(() => of(finishedProfile({ selfDirected: true })));
    const view = (
      program: ReturnType<typeof finishedView>,
      api: ReturnType<typeof endApi>,
      getSelfProfile = traineeProfile(),
    ) =>
      render(
        { getMyTrainingProgram: vi.fn(() => of(program)), getSelfProfile },
        undefined,
        undefined,
        undefined,
        { house: true },
        [api.provider],
      );

    it('says "Program complete", every line under its heading, then Share, "Run it again, heavier" and the next block', async () => {
      const api = endApi(() => of(theEnd()));
      const { host, textOf, spoken } = await view(finishedView(), api);

      expect(api.programEnd).toHaveBeenCalledExactlyOnceWith('block-1');
      expect(textOf(host.querySelector('.hero-eyebrow'))).toBe('Program complete');
      const numbers = host.querySelector('.hero [data-program-numbers]')!;
      expect(textOf(numbers.querySelector('h3'))).toBe('Your first numbers against your last');
      // Every line, in the read's order, with no fold: a best only where the server sends one, a lighter last as it is.
      expect(
        Array.from(numbers.querySelectorAll('li[data-end-row]')).map((row) =>
          textOf(row).replace(/\u00a0/g, ' '),
        ),
      ).toEqual([
        'Back Squat: 70 kg × 5 on day 1, 72.5 kg × 5 on Sat 26 Sep · best 80 kg × 5',
        'Bench Press: 50 kg × 5 on day 1, 47.5 kg × 5 on Sat 26 Sep · best 55 kg × 5',
        'Barbell Row: 50 kg × 8 on Sat 5 Sep, 55 kg × 8 on Thu 24 Sep',
      ]);
      expect(numbers.querySelector('li bdi')!.getAttribute('dir')).toBe('auto');
      // Said, never marked (ADR 0043).
      expect(textOf(numbers)).not.toMatch(/↑|↓|↗|↘|\+|−|%/);

      const hero = host.querySelector<HTMLElement>('section.hero')!;
      const share = Array.from(hero.querySelectorAll('button')).find((button) =>
        textOf(button).includes('Share your program'),
      )!;
      expect(share.classList).toContain('tb-button--accent');
      const again = hero.querySelector<HTMLAnchorElement>('a[data-run-again]')!;
      expect(textOf(again)).toBe('Run it again, heavier');
      expect(again.getAttribute('aria-label')).toBe('Run Strength Foundations again, heavier');
      expect(again.getAttribute('href')).toBe('/training/house-programs/listing-foundations');
      expect(again.classList).toContain('tb-button--outlined');
      const next = hero.querySelector<HTMLAnchorElement>('a[data-next-program]')!;
      expect(spoken(next)).toBe('Next: Strength Foundations 2');
      expect(next.getAttribute('href')).toBe('/training/house-programs/listing-foundations-2');
      // Share stays the hero's one filled action; the ways on follow it.
      const order = Array.from(hero.querySelectorAll('[data-program-numbers], button, a'));
      expect(order.indexOf(numbers)).toBeLessThan(order.indexOf(share));
      expect(order.indexOf(share)).toBeLessThan(order.indexOf(again));
      expect(order.indexOf(again)).toBeLessThan(order.indexOf(next));
    });

    it('keeps "Program finished" with sessions missed, and still says the lines', async () => {
      const api = endApi(() => of(theEnd()));
      const { host, textOf } = await view(finishedView(true), api);

      expect(textOf(host.querySelector('.hero-eyebrow'))).toBe('Program finished');
      expect(host.querySelectorAll('[data-end-row]')).toHaveLength(3);
      expect(host.querySelector('[data-run-again]')).not.toBeNull();
    });

    it('draws no heading with no line, and offers each way only when the read gives it', async () => {
      const api = endApi(() => of(theEnd({ lines: [], next: null })));
      const { host } = await view(finishedView(), api);

      expect(host.querySelector('[data-program-numbers]')).toBeNull();
      expect(host.querySelector('[data-run-again]')).not.toBeNull();
      expect(host.querySelector('[data-next-program]')).toBeNull();
      TestBed.resetTestingModule();

      const nextOnly = endApi(() => of(theEnd({ again: null })));
      const second = await view(finishedView(), nextOnly);
      expect(second.host.querySelector('[data-run-again]')).toBeNull();
      expect(second.host.querySelector('[data-next-program]')).not.toBeNull();
    });

    it('stands as built while the read is out and when it fails: no skeleton, no error', async () => {
      const pending = new Subject<ReturnType<typeof theEnd>>();
      const api = endApi(() => pending);
      const { host, settle } = await view(finishedView(), api);

      expect(api.programEnd).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-program-numbers]')).toBeNull();
      expect(host.querySelector('[data-run-again]')).toBeNull();
      expect(host.querySelector('.hero app-skeleton, .hero [role="alert"]')).toBeNull();
      pending.error(new HttpErrorResponse({ status: 0 }));
      await settle();
      expect(host.querySelector('[data-program-numbers]')).toBeNull();
      expect(host.querySelector('[data-run-again]')).toBeNull();
      expect(host.querySelector('.hero [role="alert"]')).toBeNull();
      // Share is there as built.
      expect(host.querySelector('section.hero button.hero-action')).not.toBeNull();
      TestBed.resetTestingModule();

      // Training closed since (the read's isAllowed false), and a 404, say nothing either.
      const closed = endApi(() => of(null));
      const second = await view(finishedView(), closed);
      expect(second.host.querySelector('[data-program-numbers]')).toBeNull();
      TestBed.resetTestingModule();
      const missing = endApi(() => throwError(() => new HttpErrorResponse({ status: 404 })));
      const third = await view(finishedView(), missing);
      expect(third.host.querySelector('[data-run-again]')).toBeNull();
    });

    it('reads nothing for Max, a coach’s client or a program still running, whose hero is as built', async () => {
      const max = endApi(() => of(theEnd()));
      const maxView = await view(
        finishedView(),
        max,
        vi.fn(() => of(finishedProfile({ selfDirected: true, coachedByTheHouse: true }))),
      );
      expect(max.programEnd).not.toHaveBeenCalled();
      expect(maxView.textOf(maxView.host.querySelector('.hero-eyebrow'))).toBe('Program finished');
      expect(maxView.host.querySelector('[data-run-again]')).toBeNull();
      TestBed.resetTestingModule();

      const coached = endApi(() => of(theEnd()));
      const coachedView = await view(
        finishedView(),
        coached,
        vi.fn(() => of(finishedProfile())),
      );
      expect(coached.programEnd).not.toHaveBeenCalled();
      expect(coachedView.textOf(coachedView.host.querySelector('.hero-eyebrow'))).toBe(
        'Program finished',
      );
      TestBed.resetTestingModule();

      const running = endApi(() => of(theEnd()));
      await view(programView(), running);
      expect(running.programEnd).not.toHaveBeenCalled();
    });
  });
});
