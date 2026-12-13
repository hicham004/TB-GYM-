import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { BodyweightUnit, ClientSelfProfile, TraineeAnswers } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { formSummary, press, settle } from '../../../testing/dom';
import { keepFasting } from '../../../testing/fasting';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { AnswersApi } from './answers-api';
import { NO_ANSWERS, type FirstRun, type FirstRunPreview } from './answers.models';
import { YourAnswers } from './your-answers';

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

const toast = () => textOf(document.querySelector('.tb-toast-host, app-toast-host'));

const ANSWERS: TraineeAnswers = {
  experience: 'UnderAYear',
  place: null,
  days: ['Thursday', 'Saturday'],
  daysPerWeek: 2,
  daysPerWeekNotSure: false,
  goal: 'LoseFat',
};

/** A trainee of TB Gym's own space off Max, with answers kept. */
function trainee(answers: TraineeAnswers | null = ANSWERS, version = 9): ClientSelfProfile {
  return finishedProfile({
    selfDirected: true,
    coachedByTheHouse: false,
    healthStepOpen: false,
    answers,
    version,
  });
}

function firstRun(overrides: Partial<FirstRun> = {}): FirstRun {
  return {
    due: false,
    mayRun: true,
    ended: true,
    following: null,
    askPlace: false,
    today: '2026-10-10',
    weekStartsOn: 'Monday',
    startsOn: null,
    freeStarter: null,
    matches: [],
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    version: 9,
    answers: ANSWERS,
    ...overrides,
  };
}

function preview(pick: { listingId: string; name: string } | null): FirstRunPreview {
  return {
    pick: pick && { ...pick, startsHere: false, readsMaxes: true, sessionsAWeek: 3 },
    levelFit: 'Matched',
    placeFit: 'NotAsked',
    daysFit: 'Same',
    freeStarter: null,
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    week: null,
  };
}

interface ChangeRequest {
  experience: TraineeAnswers['experience'];
  place: TraineeAnswers['place'];
  days: TraineeAnswers['days'] | null;
  daysPerWeek: number | null;
  daysPerWeekNotSure: boolean | null;
  goal: TraineeAnswers['goal'];
  version: number;
}

/** What the server keeps after a change: the answers as sent, the days' count beside them. */
function fromRequest(request: ChangeRequest): TraineeAnswers {
  const days = request.days ?? [];
  return {
    experience: request.experience,
    place: request.place,
    days,
    daysPerWeek: days.length > 0 ? days.length : request.daysPerWeek,
    daysPerWeekNotSure: days.length === 0 && request.daysPerWeekNotSure === true,
    goal: request.goal,
  };
}

const conflict = () =>
  new HttpErrorResponse({
    status: 409,
    error: {
      code: 'concurrency_conflict',
      message: 'The client profile was changed by another request.',
    },
  });

interface Options {
  firstRun?: FirstRun | null;
  unit?: BodyweightUnit | null;
  change?: ReturnType<typeof vi.fn>;
  getSelfProfile?: ReturnType<typeof vi.fn>;
  preview?: ReturnType<typeof vi.fn>;
  weekStartsOn?: string;
  /** TB Gym's coach card (CX19c): none named unless told. */
  coach?: HouseCoach | null;
}

async function render(profile: ClientSelfProfile = trainee(), options: Options = {}) {
  const user = signal({
    id: 'user-1',
    weightUnitChosen: (options.unit ?? null) !== null,
    preferredWeightUnit: options.unit ?? 'Kilogram',
  });
  const updateWeightUnit = vi.fn((unit: BodyweightUnit) => {
    user.set({ ...user(), weightUnitChosen: true, preferredWeightUnit: unit });
    return Promise.resolve();
  });
  const change =
    options.change ??
    vi.fn((request: ChangeRequest) =>
      Promise.resolve(trainee(fromRequest(request), request.version + 1)),
    );
  const coachCard = signal<HouseCoach | null>(null);
  const coaches = {
    card: coachCard.asReadonly(),
    read: vi.fn(() => {
      coachCard.set(options.coach ?? null);
      return Promise.resolve(options.coach ?? null);
    }),
  };
  await TestBed.configureTestingModule({
    imports: [YourAnswers],
    providers: [
      provideRouter([]),
      { provide: HouseCoachStore, useValue: coaches },
      {
        provide: AnswersApi,
        useValue: {
          change,
          preview: options.preview ?? vi.fn(() => Promise.resolve(preview(null))),
          firstRun: vi.fn(),
        },
      },
      {
        provide: ApiClient,
        useValue: { getSelfProfile: options.getSelfProfile ?? vi.fn(() => of(profile)) },
      },
      { provide: AuthStore, useValue: { user, updateWeightUnit } },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(YourAnswers);
  const changes: ClientSelfProfile[] = [];
  fixture.componentInstance.profileChange.subscribe((next) => {
    changes.push(next);
    fixture.componentRef.setInput('profile', next);
  });
  fixture.componentRef.setInput('profile', profile);
  fixture.componentRef.setInput(
    'firstRun',
    options.firstRun === undefined ? firstRun() : options.firstRun,
  );
  fixture.componentRef.setInput('weekStartsOn', options.weekStartsOn ?? 'Monday');
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, change, changes, updateWeightUnit, coaches };
}

const rowText = (host: HTMLElement, key: string) =>
  textOf(host.querySelector(`[data-answer="${key}"] .text`));

/** Opens the row's sheet with its Change, as a person's press does. */
async function openSheet(fixture: { detectChanges(): void }, host: HTMLElement, key: string) {
  (host.querySelector(`[data-change="${key}"]`) as HTMLButtonElement).click();
  await settle(fixture as never);
  return dialog()!;
}

const letter = (sheet: HTMLElement, day: string) =>
  sheet.querySelector<HTMLButtonElement>(`button.letter[data-day="${day}"]`)!;

describe('YourAnswers', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('lists each answer with its words, what it is used for and a Change named for it', async () => {
    const { host } = await render();

    expect(
      Array.from(host.querySelectorAll('[data-answer]')).map((row) =>
        row.getAttribute('data-answer'),
      ),
    ).toEqual(['experience', 'days', 'goal', 'unit']);
    expect(rowText(host, 'experience')).toBe(
      'You’ve trained: Under a year. Used to pick your program',
    );
    expect(rowText(host, 'days')).toBe('Your days: Thu, Sat. Used for your week and reminders');
    expect(rowText(host, 'goal')).toBe('You want: To lose fat. Used to explain your program');
    expect(rowText(host, 'unit')).toBe(
      'Your gym’s plates: Not chosen yet. Asked at your first weighted set',
    );
    expect(Array.from(host.querySelectorAll('[data-change]')).map(textOf)).toEqual([
      'Change how long you’ve trained',
      'Change your days',
      'Change what you want',
      'Change your gym’s plates',
    ]);
    // The page's one filled action is a sheet's Save: every Change is outlined.
    expect(host.querySelectorAll('[data-change].tb-button--filled')).toHaveLength(0);
  });

  it('says on Pro that the goal explains the plate too, and keeps the program alone on Free (CX17c item 10)', async () => {
    const pro = await render({ ...trainee(), houseTier: 'ProPlus' });
    expect(rowText(pro.host, 'goal')).toBe(
      'You want: To lose fat. Used to explain your program and your plate',
    );
    TestBed.resetTestingModule();

    const free = await render({ ...trainee(), houseTier: 'Free' });
    expect(rowText(free.host, 'goal')).toBe('You want: To lose fat. Used to explain your program');
  });

  it('says an answer not given is not answered yet, and the plates kept with Me’s line', async () => {
    const { host } = await render(trainee(NO_ANSWERS), { unit: 'Pound' });

    expect(rowText(host, 'experience')).toContain('Not answered yet');
    expect(rowText(host, 'days')).toContain('Not answered yet');
    expect(rowText(host, 'goal')).toContain('Not answered yet');
    expect(rowText(host, 'unit')).toBe(
      'Your gym’s plates: lb. Body weight and lifting weights start in this unit. You can switch inside a workout.',
    );
  });

  it('shows where they train only while the first run asks it or one is kept', async () => {
    const asked = await render(trainee(), { firstRun: firstRun({ askPlace: true }) });
    expect(rowText(asked.host, 'place')).toBe(
      'Where you train: Not answered yet. Used to pick your program’s moves',
    );
    TestBed.resetTestingModule();

    const kept = await render(trainee({ ...ANSWERS, place: 'HomeWithDumbbells' }), {
      firstRun: null,
    });
    expect(rowText(kept.host, 'place')).toContain('At home, with dumbbells');
    TestBed.resetTestingModule();

    const neither = await render(trainee(), { firstRun: firstRun({ askPlace: false }) });
    expect(neither.host.querySelector('[data-answer="place"]')).toBeNull();
  });

  it('changes an answer in its sheet: the answers as they stand, with the version read', async () => {
    const { fixture, host, change, changes } = await render();

    const sheet = await openSheet(fixture, host, 'goal');
    expect(textOf(sheet.querySelector('h2'))).toBe('What do you want most?');
    const choices = Array.from(sheet.querySelectorAll<HTMLButtonElement>('button.choice'));
    expect(
      choices.find((choice) => choice.getAttribute('aria-pressed') === 'true')?.textContent?.trim(),
    ).toBe('Lose fat');
    choices[1].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(change).toHaveBeenCalledWith({
      experience: 'UnderAYear',
      place: null,
      days: ['Thursday', 'Saturday'],
      daysPerWeek: null,
      daysPerWeekNotSure: null,
      goal: 'BuildMuscle',
      version: 9,
    });
    expect(changes).toHaveLength(1);
    expect(dialog()).toBeNull();
    expect(toast()).toContain('Your answer was saved.');
    expect(rowText(host, 'goal')).toContain('To build muscle');
  });

  it('closes a sheet with nothing changed, sending nothing, and Not now never asks', async () => {
    const { fixture, host, change } = await render();

    let sheet = await openSheet(fixture, host, 'experience');
    press(sheet, 'Save');
    await settle(fixture);
    expect(dialog()).toBeNull();

    // A tap, then Not now: the sheet held only a tap, so it closes without asking.
    sheet = await openSheet(fixture, host, 'experience');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[2].click();
    await settle(fixture);
    press(sheet, 'Not now');
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('saves the days with two or more, and says so in the sheet with one', async () => {
    const { fixture, host, change } = await render();

    const sheet = await openSheet(fixture, host, 'days');
    expect(textOf(sheet.querySelector('h2'))).toBe('Which days suit you?');
    // Saturday off: one day left.
    letter(sheet, 'Saturday').click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);
    expect(change).not.toHaveBeenCalled();
    expect(textOf(formSummary(sheet))).toBe('Choose two days or more.');
    expect(document.activeElement).toBe(formSummary(sheet));
    expect(dialog()).toBe(sheet);

    letter(sheet, 'Monday').click();
    await settle(fixture);
    // A new pick takes the refusal of the old one away.
    expect(textOf(formSummary(sheet))).toBe('');
    press(sheet, 'Save');
    await settle(fixture);
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        days: ['Monday', 'Thursday'],
        daysPerWeek: null,
        daysPerWeekNotSure: null,
      }),
    );
    expect(rowText(host, 'days')).toContain('Mon, Thu');
  });

  it('opens the days on the bar for a count kept alone, and two days picked replace it', async () => {
    const count = { ...ANSWERS, days: [], daysPerWeek: 3 };
    const { fixture, host, change } = await render(trainee(count));
    expect(rowText(host, 'days')).toContain('3 days a week');

    let sheet = await openSheet(fixture, host, 'days');
    expect(sheet.querySelectorAll('button.letter[aria-pressed="true"]')).toHaveLength(0);
    // Saved as it stands: nothing picked keeps the count, and the sheet simply closes.
    press(sheet, 'Save');
    await settle(fixture);
    expect(change).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();

    sheet = await openSheet(fixture, host, 'days');
    letter(sheet, 'Tuesday').click();
    letter(sheet, 'Friday').click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        days: ['Tuesday', 'Friday'],
        daysPerWeek: null,
        daysPerWeekNotSure: null,
      }),
    );
  });

  it('replaces the Not sure yet mark with two days picked', async () => {
    const mark = { ...ANSWERS, days: [], daysPerWeek: null, daysPerWeekNotSure: true };
    const { fixture, host, change } = await render(trainee(mark));
    expect(rowText(host, 'days')).toContain('Not sure yet');

    const sheet = await openSheet(fixture, host, 'days');
    letter(sheet, 'Wednesday').click();
    letter(sheet, 'Sunday').click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        days: ['Wednesday', 'Sunday'],
        daysPerWeek: null,
        daysPerWeekNotSure: null,
      }),
    );
  });

  it('reads the profile again on a conflict and saves once more on its version, over what it keeps', async () => {
    const fresh = trainee({ ...ANSWERS, experience: 'MoreThanThreeYears' }, 12);
    const change = vi
      .fn()
      .mockImplementationOnce(() => Promise.reject(conflict()))
      .mockImplementation((request: { version: number }) =>
        Promise.resolve(trainee({ ...fresh.answers!, goal: 'FeelFitter' }, request.version + 1)),
      );
    const getSelfProfile = vi.fn(() => of(fresh));
    const { fixture, host, changes } = await render(trainee(), { change, getSelfProfile });

    const sheet = await openSheet(fixture, host, 'goal');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[3].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(change).toHaveBeenCalledTimes(2);
    expect(change.mock.calls[0][0]).toMatchObject({ goal: 'FeelFitter', version: 9 });
    // The second goes on the new version, keeping the answer changed elsewhere.
    expect(change.mock.calls[1][0]).toMatchObject({
      experience: 'MoreThanThreeYears',
      goal: 'FeelFitter',
      version: 12,
    });
    expect(getSelfProfile).toHaveBeenCalledTimes(1);
    expect(changes.map((profile) => profile.version)).toEqual([12, 13]);
    expect(dialog()).toBeNull();
  });

  it('saves only once more after a conflict, and says so in the sheet when that fails too', async () => {
    const change = vi.fn(() => Promise.reject(conflict()));
    const { fixture, host } = await render(trainee(), {
      change,
      getSelfProfile: vi.fn(() => of(trainee(ANSWERS, 10))),
    });

    const sheet = await openSheet(fixture, host, 'goal');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[2].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(change).toHaveBeenCalledTimes(2);
    expect(textOf(formSummary(sheet))).toBe('Your answer wasn’t saved. Try again.');
    expect(dialog()).toBe(sheet);
  });

  it('keeps a refusal in the sheet, in the server’s words', async () => {
    const change = vi.fn(() =>
      Promise.reject(
        new HttpErrorResponse({
          status: 400,
          error: { errors: { place: ['Where you train isn’t asked now.'] } },
        }),
      ),
    );
    const { fixture, host } = await render(trainee(), {
      change,
      firstRun: firstRun({ askPlace: true }),
    });

    const sheet = await openSheet(fixture, host, 'place');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[1].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(textOf(formSummary(sheet))).toBe('Where you train isn’t asked now.');
    expect(document.activeElement).toBe(formSummary(sheet));
    expect(dialog()).toBe(sheet);
  });

  it('holds the gym’s two plates in their sheet and saves the one picked through the account', async () => {
    const { fixture, host, updateWeightUnit, change } = await render();

    const sheet = await openSheet(fixture, host, 'unit');
    expect(textOf(sheet.querySelector('h2'))).toBe('Your gym’s plates: kg or lb');
    const plates = Array.from(sheet.querySelectorAll<HTMLButtonElement>('button.plate'));
    expect(plates.map((plate) => plate.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(textOf(sheet.querySelector('.note'))).toBe(
      'Body weight and lifting weights start in this unit. You can switch inside a workout.',
    );

    plates[1].click();
    await settle(fixture);
    expect(plates[1].getAttribute('aria-pressed')).toBe('true');
    press(sheet, 'Save');
    await settle(fixture);

    expect(updateWeightUnit).toHaveBeenCalledWith('Pound');
    expect(change).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(rowText(host, 'unit')).toContain('lb');
  });

  it('marks the unit kept and sends nothing when it is saved unchanged', async () => {
    const { fixture, host, updateWeightUnit } = await render(trainee(), { unit: 'Kilogram' });

    const sheet = await openSheet(fixture, host, 'unit');
    const plates = Array.from(sheet.querySelectorAll<HTMLButtonElement>('button.plate'));
    expect(plates.map((plate) => plate.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    press(sheet, 'Save');
    await settle(fixture);
    expect(updateWeightUnit).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it('names another program for after the starter, once a change would pick it', async () => {
    const following = { followId: 'follow-1', listingId: 'starter', name: 'Full Body Starter' };
    const read = vi
      .fn()
      .mockResolvedValueOnce(preview({ listingId: 'base-1', name: 'Strength Base 1' }))
      .mockResolvedValueOnce(preview({ listingId: 'starter', name: 'Full Body Starter' }));
    const { fixture, host } = await render(trainee(), {
      firstRun: firstRun({ following }),
      preview: read,
    });
    const line = () => textOf(host.querySelector('[data-program-keeps-running]'));
    expect(line()).toBe('');

    let sheet = await openSheet(fixture, host, 'experience');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[3].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(read).toHaveBeenCalledWith({
      experience: 'MoreThanThreeYears',
      place: null,
      days: ['Thursday', 'Saturday'],
      goal: 'LoseFat',
    });
    expect(line()).toBe('Your program keeps running. Strength Base 1 is on Programs for after it.');
    expect(host.querySelector('[data-program-keeps-running]')!.getAttribute('role')).toBe('status');

    // The same program again: the line goes.
    sheet = await openSheet(fixture, host, 'experience');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[0].click();
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);
    expect(line()).toBe('');
  });

  it('reads no reveal while no starter is followed, or while the answers are not whole', async () => {
    const read = vi.fn(() =>
      Promise.resolve(preview({ listingId: 'base-1', name: 'Strength Base 1' })),
    );
    const none = await render(trainee(), { preview: read });
    let sheet = await openSheet(none.fixture, none.host, 'goal');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[1].click();
    await settle(none.fixture);
    press(sheet, 'Save');
    await settle(none.fixture);
    expect(read).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());

    const following = { followId: 'follow-1', listingId: 'starter', name: 'Full Body Starter' };
    const countOnly = await render(trainee({ ...ANSWERS, days: [], daysPerWeek: 3 }), {
      firstRun: firstRun({ following }),
      preview: read,
    });
    sheet = await openSheet(countOnly.fixture, countOnly.host, 'goal');
    sheet.querySelectorAll<HTMLButtonElement>('button.choice')[1].click();
    await settle(countOnly.fixture);
    press(sheet, 'Save');
    await settle(countOnly.fixture);
    expect(read).not.toHaveBeenCalled();
  });

  describe('the first run again (CX13c item 9)', () => {
    it('offers “Answer the questions” while the first run may run, to its first question', async () => {
      const { host, fixture, coaches } = await render();

      const again = host.querySelector('[data-answer-again]')!;
      expect(textOf(again.querySelector('[data-again-line]'))).toBe(
        'Three questions, then TB Gym’s program for you. Free.',
      );
      const link = again.querySelector<HTMLAnchorElement>('[data-answer-the-questions]')!;
      expect(textOf(link)).toBe('Answer the questions');
      expect(link.classList).toContain('tb-button--outlined');
      expect(link.getAttribute('href')).toBe('/start?step=experience');
      expect(coaches.read).toHaveBeenCalled();

      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      link.click();
      await settle(fixture);
      expect(String(navigate.mock.calls[0][0])).toBe('/start?step=experience');
      expect(navigate.mock.calls[0][1]).toEqual(
        expect.objectContaining({ state: { firstRunAgain: true } }),
      );
    });

    it('says four questions while where they train is asked, and names the coach once the card is filled', async () => {
      const { host } = await render(trainee(), {
        firstRun: firstRun({ askPlace: true }),
        coach: { firstName: 'Rami', lineOne: 'Twelve years coaching.', lineTwo: null },
      });

      expect(textOf(host.querySelector('[data-again-line]'))).toBe(
        'Four questions, then Rami’s program for you. Free.',
      );
    });

    it('offers nothing while the first run may not run, or is not read', async () => {
      const closed = await render(trainee(), { firstRun: firstRun({ mayRun: false }) });
      expect(closed.host.querySelector('[data-answer-again]')).toBeNull();
      expect(closed.coaches.read).not.toHaveBeenCalled();
      TestBed.resetTestingModule();

      const unread = await render(trainee(), { firstRun: null });
      expect(unread.host.querySelector('[data-answer-again]')).toBeNull();
    });
  });
});

describe('YourAnswers while “I’m fasting” is on (the trainee fix plan’s CX38a, L95)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    sessionStorage.clear();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('keeps the person’s own goal with its Change, and the sheet’s choices keep their words', async () => {
    keepFasting('user-1', { since: '2027-02-20' });
    const { fixture, host } = await render();

    expect(rowText(host, 'goal')).toBe('You want: To lose fat. Used to explain your program');
    expect(textOf(host.querySelector('[data-change="goal"]'))).toBe('Change what you want');
    const sheet = await openSheet(fixture, host, 'goal');
    expect(Array.from(sheet.querySelectorAll('button.choice'), textOf)).toEqual([
      'Lose fat',
      'Build muscle',
      'Get stronger',
      'Feel fitter',
    ]);
  });
});
