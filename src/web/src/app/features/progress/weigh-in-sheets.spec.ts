import { HttpErrorResponse } from '@angular/common/http';
import { signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  bodyDataDialog,
  bodyDataDocument,
  bodyDataDue,
  BODY_DATA_NOT_DUE,
  removeOverlays,
} from '../../../testing/body-data-fixtures';
import { fill, formSummary, press, settle } from '../../../testing/dom';
import {
  dateCorrection,
  mayaWeighIns,
  observation,
  progressView,
  TODAY,
  weightHistory,
} from '../../../testing/progress-fixtures';
import { BodyDataConsentApi } from './body-data-consent-api';
import { ProgressEntriesApi } from './progress-entries-api';
import { weighInRows, type Audience } from './progress-entries.models';
import { CorrectWeight, LogWeight, MoveWeighIn, WeighInChanges } from './weigh-in-sheets';

const client: Audience = { coach: false, firstName: null, locale: 'en', voice: 'client' };
const coach: Audience = { coach: true, firstName: 'Maya', locale: 'en', voice: 'unknown' };

type Api = Partial<Record<keyof ProgressEntriesApi, ReturnType<typeof vi.fn>>>;

/** The body-data yes's two calls (CX43b), and whether the sheet opens in TB Gym's own space. */
interface Consent {
  house?: boolean;
  read?: ReturnType<typeof vi.fn>;
  accept?: ReturnType<typeof vi.fn>;
}

async function render<T>(
  component: Type<T>,
  inputs: Record<string, unknown>,
  api: Api = {},
  tenant = signal('tenant-1'),
  consent: Consent = {},
) {
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      { provide: ProgressEntriesApi, useValue: api },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenant,
          selectedMembership: signal({ isHouse: consent.house === true }),
        },
      },
      {
        provide: BodyDataConsentApi,
        useValue: {
          read: consent.read ?? vi.fn(() => Promise.resolve(BODY_DATA_NOT_DUE)),
          accept: consent.accept ?? vi.fn(() => Promise.resolve()),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries({ audience: client, today: TODAY, ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, tenant };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Chooses a radio (a unit, a reason) by the words beside it. */
function choose(host: ParentNode, words: string) {
  const label = Array.from(host.querySelectorAll('label')).find(
    (candidate) => textOf(candidate) === words,
  );
  const radio = label?.querySelector<HTMLInputElement>('input[type="radio"]');
  if (!radio) throw new Error(`No choice reads "${words}".`);
  radio.click();
}

const refusal = (status: number, code: string, title = 'Refused') =>
  new HttpErrorResponse({ status, error: { code, title } });

const row = (date = '2026-10-09') =>
  weighInRows(progressView(mayaWeighIns()), client).find((item) => item.date === date)!;

describe('Log weight', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('saves a weight for today and leaves the day to the server', async () => {
    const saved = observation({ measurementDate: TODAY });
    const recordWeight = vi.fn(() => of(saved));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight });
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    fill(host, 'Weight', '80.2');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(recordWeight).toHaveBeenCalledWith(null, {
      value: 80.2,
      unit: 'Kilogram',
      measurementDate: null,
    });
    expect(closed).toHaveBeenCalledWith(saved);
  });

  it('begins in the unit the client saved and sends the unit chosen', async () => {
    const recordWeight = vi.fn(() => of(observation()));
    const { fixture, host } = await render(LogWeight, { startUnit: 'Pound' }, { recordWeight });

    expect(
      host.querySelector<HTMLInputElement>('input[type="radio"][value="Pound"]')!.checked,
    ).toBe(true);
    fill(host, 'Weight', '176');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);
    expect(recordWeight).toHaveBeenLastCalledWith(
      null,
      expect.objectContaining({ value: 176, unit: 'Pound' }),
    );
  });

  it('records for a client when a coach is the one logging', async () => {
    const recordWeight = vi.fn(() => of(observation()));
    const { fixture, host } = await render(
      LogWeight,
      { audience: coach, clientId: 'client-9' },
      { recordWeight },
    );

    expect(textOf(host.querySelector('p.muted'))).toBe('Recorded as a coach’s entry for Maya.');
    fill(host, 'Weight', '81');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);
    expect(recordWeight).toHaveBeenCalledWith('client-9', expect.objectContaining({ value: 81 }));
  });

  it('tells the box the most the server takes, in the unit chosen, as the words do (T5b, X9)', async () => {
    const { fixture, host } = await render(LogWeight, {});
    const box = host.querySelector<HTMLInputElement>('input[name="value"]')!;
    expect(box.max).toBe('500');
    expect(box.min).toBe('0');

    choose(host, 'lb');
    await settle(fixture);
    expect(box.max).toBe('1102.3');
    fill(host, 'Weight', '1200');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);
    expect(textOf(host)).toContain('Weight has to be between 44.1 and 1,102.3 lb.');
  });

  it('draws the box a thumb’s size for the client, and the standard size for a coach (T5b, X8)', async () => {
    const { host } = await render(LogWeight, {});
    expect(host.querySelector('input[name="value"]')!.classList).toContain('tb-control--touch');

    TestBed.resetTestingModule();
    const { host: coachHost } = await render(LogWeight, { audience: coach, clientId: 'client-9' });
    const coachBox = coachHost.querySelector('input[name="value"]')!;
    expect(coachBox.classList).toContain('tb-control');
    expect(coachBox.classList).not.toContain('tb-control--touch');
  });

  it('says in words what is wrong before anything is sent, and sends nothing', async () => {
    const recordWeight = vi.fn(() => of(observation()));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight });

    press(host, 'Save weight');
    await settle(fixture);
    expect(textOf(host)).toContain('Enter a weight.');
    expect(textOf(host)).toContain('Check the fields marked above.');
    expect(document.activeElement?.getAttribute('name')).toBe('value');

    fill(host, 'Weight', '12');
    await settle(fixture);
    expect(textOf(host)).toContain('Weight has to be between 20 and 500 kg.');
    press(host, 'Save weight');
    await settle(fixture);
    expect(recordWeight).not.toHaveBeenCalled();
  });

  it('says a day already has a weight, and offers to correct it rather than adding a second', async () => {
    const recordWeight = vi.fn(() => of(observation()));
    const logged = observation({ measurementDate: TODAY, enteredValue: 80.2 });
    const { fixture, host } = await render(
      LogWeight,
      { existing: new Map([[TODAY, logged]]) },
      { recordWeight },
    );
    const correct = vi.fn();
    fixture.componentInstance.correct.subscribe(correct);

    expect(textOf(host.querySelector('[data-already]'))).toContain(
      '80.2 kg is already logged for Sat 10 Oct.',
    );
    fill(host, 'Weight', '80.4');
    await settle(fixture);
    press(host, 'Correct that weight');
    await settle(fixture);

    expect(correct).toHaveBeenCalledWith(logged);
    expect(recordWeight).not.toHaveBeenCalled();
  });

  it('keeps what was typed and says why when the server refuses', async () => {
    const recordWeight = vi.fn(() => throwError(() => refusal(409, 'BodyweightDateAlreadyExists')));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight });
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    // The summary is there before anything is refused, so the refusal lands in a region already heard.
    expect(formSummary(host).getAttribute('role')).toBe('alert');
    expect(textOf(formSummary(host))).toBe('');

    fill(host, 'Weight', '80.2');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe(
      'A weight is already logged for Sat 10 Oct. Correct that one instead.',
    );
    expect(document.activeElement).toBe(formSummary(host));
    expect(field(host).value).toBe('80.2');
    expect(closed).not.toHaveBeenCalled();
  });

  it('says what is marked, not the server’s last word, when the next try is refused before sending', async () => {
    const recordWeight = vi.fn(() => throwError(() => refusal(409, 'BodyweightDateAlreadyExists')));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight });

    fill(host, 'Weight', '80.2');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);
    expect(textOf(formSummary(host))).toContain('A weight is already logged');

    fill(host, 'Weight', '');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
    expect(document.activeElement?.getAttribute('name')).toBe('value');
    expect(recordWeight).toHaveBeenCalledTimes(1);
  });

  it('asks the page to read its list again when the server says it changed', async () => {
    const recordWeight = vi.fn(() => throwError(() => refusal(409, 'BodyweightVersionConflict')));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight });
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);

    fill(host, 'Weight', '80.2');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(stale).toHaveBeenCalled();
    expect(textOf(formSummary(host))).toContain('changed while it was open');
  });

  it('tells the page it holds typed work, and stops when it is emptied', async () => {
    const { fixture, host } = await render(LogWeight, {}, {});
    const dirty = vi.fn();
    fixture.componentInstance.dirtyChange.subscribe(dirty);

    fill(host, 'Weight', '80');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(true);
    fill(host, 'Weight', '');
    await settle(fixture);
    expect(dirty).toHaveBeenLastCalledWith(false);
  });

  it('drops the answer when the workspace changes while it is being saved', async () => {
    const answer = new Subject<ReturnType<typeof observation>>();
    const recordWeight = vi.fn(() => answer);
    const { fixture, host, tenant } = await render(LogWeight, {}, { recordWeight });
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    fill(host, 'Weight', '80.2');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);
    tenant.set('tenant-2');
    answer.next(observation());
    answer.complete();
    await settle(fixture);

    expect(closed).not.toHaveBeenCalled();
  });

  it('closes without a weight when the person says not now', async () => {
    const { fixture, host } = await render(LogWeight, {}, {});
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    press(host, 'Not now');
    await settle(fixture);
    expect(closed).toHaveBeenCalledWith(null);
  });
});

function field(host: HTMLElement) {
  return host.querySelector<HTMLInputElement>('input[name="value"]')!;
}

describe('Correct weight', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('gives "Something else" the size of the boxes above it, a thumb’s for the client (T5b)', async () => {
    const { fixture, host } = await render(CorrectWeight, { row: row() }, {});
    expect(field(host).classList).toContain('tb-control--touch');
    expect(field(host).max).toBe('500');
    choose(host, 'Something else');
    await settle(fixture);
    expect(host.querySelector('textarea')!.classList).toContain('tb-control--touch');
  });

  it('starts from the number that was typed and asks what was wrong', async () => {
    const { host } = await render(CorrectWeight, { row: row() }, {});

    expect(textOf(host.querySelector('.about'))).toBe('80.2 kg Fri 9 Oct · Added by your coach');
    expect(field(host).value).toBe('80.2');
    expect(textOf(host)).toContain('Typed the wrong number');
    expect(textOf(host)).toContain('Misread the scale');
    expect(textOf(host)).toContain('Something else');
  });

  it('sends the new number with the reason and the version it was shown', async () => {
    const correctWeight = vi.fn(() => of(weightHistory()));
    const { fixture, host } = await render(CorrectWeight, { row: row() }, { correctWeight });
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    fill(host, 'Correct weight', '79.4');
    choose(host, 'Typed the wrong number');
    await settle(fixture);
    press(host, 'Save correction');
    await settle(fixture);

    expect(correctWeight).toHaveBeenCalledWith(null, 'weight-2026-10-09', {
      value: 79.4,
      unit: 'Kilogram',
      reason: 'Typed the wrong number',
      version: 3,
    });
    expect(closed).toHaveBeenCalledWith(weightHistory());
  });

  it('asks for words when "Something else" is chosen and sends what was typed', async () => {
    const correctWeight = vi.fn(() => of(weightHistory()));
    const { fixture, host } = await render(CorrectWeight, { row: row() }, { correctWeight });

    fill(host, 'Correct weight', '79.4');
    choose(host, 'Something else');
    await settle(fixture);
    press(host, 'Save correction');
    await settle(fixture);
    expect(textOf(host)).toContain('Write what was wrong.');
    expect(correctWeight).not.toHaveBeenCalled();

    fill(host, 'What was wrong?', '  Scale was on carpet.  ');
    await settle(fixture);
    press(host, 'Save correction');
    await settle(fixture);
    expect(correctWeight).toHaveBeenCalledWith(
      null,
      'weight-2026-10-09',
      expect.objectContaining({ reason: 'Scale was on carpet.' }),
    );
  });

  it('refuses the number that is already saved, and no choice of reason', async () => {
    const correctWeight = vi.fn(() => of(weightHistory()));
    const { fixture, host } = await render(CorrectWeight, { row: row() }, { correctWeight });

    press(host, 'Save correction');
    await settle(fixture);
    expect(textOf(host)).toContain('That is the number already saved. Change it, or close this.');
    expect(textOf(host)).toContain('Choose what was wrong.');
    expect(correctWeight).not.toHaveBeenCalled();
  });

  it('starts in pounds when the weight was typed in pounds, and corrects in them', async () => {
    const correctWeight = vi.fn(() => of(weightHistory()));
    const { fixture, host } = await render(
      CorrectWeight,
      { row: row('2026-10-08') },
      { correctWeight },
    );

    expect(field(host).value).toBe('175.9');
    expect(
      host.querySelector<HTMLInputElement>('input[type="radio"][value="Pound"]')!.checked,
    ).toBe(true);
    fill(host, 'Correct weight', '176.4');
    choose(host, 'Misread the scale');
    await settle(fixture);
    press(host, 'Save correction');
    await settle(fixture);
    expect(correctWeight).toHaveBeenCalledWith(
      null,
      'weight-2026-10-08',
      expect.objectContaining({ value: 176.4, unit: 'Pound', reason: 'Misread the scale' }),
    );
  });

  it('keeps the form and says so when the entry changed while it was open', async () => {
    const correctWeight = vi.fn(() => throwError(() => refusal(409, 'BodyweightVersionConflict')));
    const { fixture, host } = await render(CorrectWeight, { row: row() }, { correctWeight });
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);

    fill(host, 'Correct weight', '79.4');
    choose(host, 'Typed the wrong number');
    await settle(fixture);
    press(host, 'Save correction');
    await settle(fixture);

    expect(stale).toHaveBeenCalled();
    expect(textOf(formSummary(host))).toContain('changed while it was open');
    expect(field(host).value).toBe('79.4');
  });
});

describe('Move to the right day', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('moves the weight to the chosen day with a reason, and trims what was typed', async () => {
    const moveWeight = vi.fn(() => of(dateCorrection()));
    const { fixture, host } = await render(
      MoveWeighIn,
      { row: row(), taken: new Set(['2026-10-09']) },
      { moveWeight },
    );
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);

    await chooseDay(fixture, host, 'Day it was really weighed', '2026-10-06');
    choose(host, 'Something else');
    await settle(fixture);
    fill(host, 'What was wrong?', '  Weighed on the road.  ');
    await settle(fixture);
    press(host, 'Move to that day');
    await settle(fixture);

    expect(moveWeight).toHaveBeenCalledWith(null, 'weight-2026-10-09', {
      measurementDate: '2026-10-06',
      reason: 'Weighed on the road.',
      version: 3,
    });
    expect(closed).toHaveBeenCalledWith(dateCorrection());
  });

  it('refuses the day it is on, and a reason that was not given, without asking the server', async () => {
    const moveWeight = vi.fn(() => of(dateCorrection()));
    const { fixture, host } = await render(MoveWeighIn, { row: row() }, { moveWeight });

    press(host, 'Move to that day');
    await settle(fixture);
    expect(textOf(host)).toContain('That is the day it is on now.');
    expect(textOf(host)).toContain('Choose what was wrong.');
    expect(moveWeight).not.toHaveBeenCalled();
  });

  it('says a day with a weight already cannot take another, before sending', async () => {
    const moveWeight = vi.fn(() => of(dateCorrection()));
    const { fixture, host } = await render(
      MoveWeighIn,
      { row: row(), taken: new Set(['2026-10-07', '2026-10-09']) },
      { moveWeight },
    );

    await chooseDay(fixture, host, 'Day it was really weighed', '2026-10-07');
    choose(host, 'Logged on the wrong day');
    await settle(fixture);
    press(host, 'Move to that day');
    await settle(fixture);
    expect(textOf(host)).toContain('A weight is already logged for that day.');
    expect(moveWeight).not.toHaveBeenCalled();
  });

  it('keeps the form open with the server’s answer when the day was taken meanwhile', async () => {
    const moveWeight = vi.fn(() => throwError(() => refusal(409, 'BodyweightDateAlreadyExists')));
    const { fixture, host } = await render(MoveWeighIn, { row: row() }, { moveWeight });

    await chooseDay(fixture, host, 'Day it was really weighed', '2026-10-06');
    choose(host, 'Logged on the wrong day');
    await settle(fixture);
    press(host, 'Move to that day');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe(
      'A weight is already logged for Tue 6 Oct. Correct that one instead.',
    );
    expect(document.activeElement).toBe(formSummary(host));
    expect(textOf(host)).toContain('Move to that day');
  });
});

describe('Changes to a weight', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('lists what the number was before each correction, why, and when', async () => {
    const weightHistoryRead = vi.fn(() => of(weightHistory()));
    const { host } = await render(
      WeighInChanges,
      { row: row() },
      { weightHistory: weightHistoryRead },
    );

    expect(weightHistoryRead).toHaveBeenCalledWith(null, 'weight-2026-10-09');
    const item = host.querySelector('.changes li')!;
    expect(textOf(item.querySelector('strong'))).toBe('82.2 kg');
    expect(textOf(item)).toContain('Typed the wrong number');
    expect(textOf(item.querySelector('small'))).toMatch(/^Replaced /);
  });

  it('says so when the number was never corrected', async () => {
    const { host } = await render(
      WeighInChanges,
      { row: row() },
      { weightHistory: vi.fn(() => of(weightHistory({ previousValues: [] }))) },
    );

    expect(textOf(host)).toContain('has not been corrected');
    expect(host.querySelector('.changes')).toBeNull();
  });

  it('names the weight as it was typed, not as the row rounds it (CX45b2)', async () => {
    const typed = weighInRows(
      progressView([
        observation({ measurementDate: '2026-10-09', valueKilograms: 80.25, enteredValue: 80.25 }),
      ]),
      client,
    )[0];
    expect(typed.value).toBe('80.3 kg');
    const { host } = await render(
      WeighInChanges,
      { row: typed },
      { weightHistory: vi.fn(() => of(weightHistory({ previousValues: [] }))) },
    );

    expect(textOf(host.querySelector('.about strong'))).toBe('80.25 kg');
    expect(textOf(host)).toContain('This is the number that was first entered.');
  });

  it('carries a moved weigh-in’s trail: the move and the correction made before it (CLIENT-14)', async () => {
    const { host } = await render(
      WeighInChanges,
      { row: row() },
      {
        weightHistory: vi.fn(() =>
          of(
            weightHistory({
              moves: [
                {
                  fromObservationId: 'weight-2026-10-08',
                  fromDate: '2026-10-08',
                  toDate: '2026-10-09',
                  reason: 'Logged on the wrong day',
                  movedByUserId: 'user-maya',
                  movedAtUtc: '2026-10-09T09:00:00Z',
                },
              ],
            }),
          ),
        ),
      },
    );

    const items = [...host.querySelectorAll('.changes li')];
    expect(items.map((item) => item.getAttribute('data-change'))).toEqual(['move', 'correction']);
    expect(textOf(items[0].querySelector('strong'))).toBe('Moved from Thu 8 Oct');
    expect(textOf(items[0])).toContain('Logged on the wrong day');
    expect(textOf(items[0].querySelector('small'))).toMatch(/^Moved Fri 9 Oct, /);
    expect(textOf(items[1].querySelector('strong'))).toBe('82.2 kg');
    expect(textOf(host)).not.toContain('has not been corrected');
  });

  it('says where an entry went when it was replaced', async () => {
    const { host } = await render(
      WeighInChanges,
      { row: row() },
      {
        weightHistory: vi.fn(() =>
          of(
            weightHistory({
              previousValues: [],
              void: {
                id: 'void-1',
                reason: 'Logged on the wrong day',
                voidedByUserId: 'user-maya',
                voidedAtUtc: '2026-10-10T08:00:00Z',
                replacementObservationId: 'weight-replacement',
              },
            }),
          ),
        ),
      },
    );

    expect(textOf(host)).toContain(
      'This entry was replaced on Sat 10 Oct: Logged on the wrong day',
    );
  });

  it('offers to try again when the changes could not be read', async () => {
    const weightHistoryRead = vi
      .fn()
      .mockReturnValueOnce(throwError(() => refusal(500, 'x')))
      .mockReturnValue(of(weightHistory()));
    const { fixture, host } = await render(
      WeighInChanges,
      { row: row() },
      { weightHistory: weightHistoryRead },
    );

    expect(textOf(host)).toContain('The changes could not be loaded.');
    press(host, 'Try again');
    await settle(fixture);
    expect(host.querySelector('.changes li')).not.toBeNull();
  });
});

/** Opens the calendar of the date field named `label` and chooses a day, turning pages as a person would. */
async function chooseDay(
  fixture: Parameters<typeof settle>[0],
  scope: ParentNode,
  label: string,
  iso: string,
) {
  const dateField = Array.from(scope.querySelectorAll('app-date-field')).find(
    (candidate) => textOf(candidate.querySelector('label')) === label,
  )!;
  dateField.querySelector<HTMLButtonElement>('button.trigger')!.click();
  await settle(fixture);
  for (let turn = 0; turn < 36; turn++) {
    const target = dateField.querySelector<HTMLButtonElement>(`button.day[data-date="${iso}"]`);
    if (target) {
      target.click();
      await settle(fixture);
      return;
    }
    const first = dateField.querySelector<HTMLElement>('button.day')!.dataset['date']!;
    dateField
      .querySelector<HTMLButtonElement>(
        `button[aria-label="${iso < first ? 'Previous month' : 'Next month'}"]`,
      )!
      .click();
    await settle(fixture);
  }
  throw new Error(`The calendar never showed ${iso}.`);
}

describe('Log weight, the body-data yes in TB Gym’s own space (CX43b)', () => {
  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
  });

  const saveButton = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('button')).find(
      (candidate) => textOf(candidate) === 'Save weight',
    )!;

  async function typed(consent: Consent, recordWeight = vi.fn(() => of(observation()))) {
    const rendered = await render(LogWeight, {}, { recordWeight }, signal('house-1'), {
      house: true,
      ...consent,
    });
    const closed = vi.fn();
    rendered.fixture.componentInstance.closed.subscribe(closed);
    fill(rendered.host, 'Weight', '80.2');
    await settle(rendered.fixture);
    press(rendered.host, 'Save weight');
    await settle(rendered.fixture);
    return { ...rendered, recordWeight, closed };
  }

  it('reads once as it opens, asks on Save and sends nothing before the yes, then the yes, then the weight', async () => {
    const order: string[] = [];
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const accept = vi.fn(() => {
      order.push('yes');
      return Promise.resolve();
    });
    const recordWeight = vi.fn(() => {
      order.push('weight');
      return of(observation());
    });
    const { fixture, closed } = await typed({ read, accept }, recordWeight);

    expect(read).toHaveBeenCalledOnce();
    expect(bodyDataDialog()).not.toBeNull();
    expect(recordWeight).not.toHaveBeenCalled();
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);

    expect(order).toEqual(['yes', 'weight']);
    expect(accept).toHaveBeenCalledWith(bodyDataDocument(), 'house-1');
    expect(closed).toHaveBeenCalledOnce();
  });

  it('sends nothing on Not now, keeps what was typed, says why and gives Save the focus', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const { fixture, host, recordWeight, closed } = await typed({ read });

    press(bodyDataDialog()!, 'Not now');
    await settle(fixture);

    expect(recordWeight).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLInputElement>('input[name="value"]')!.value).toBe('80.2');
    expect(textOf(formSummary(host))).toBe('Nothing is kept until you say yes.');
    expect(document.activeElement).toBe(saveButton(host));

    // Asked again at the next Save.
    press(host, 'Save weight');
    await settle(fixture);
    expect(bodyDataDialog()).not.toBeNull();
    expect(read).toHaveBeenCalledOnce();
  });

  it('sends nothing when the yes could not be recorded, and says so', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const accept = vi.fn(() => Promise.reject(refusal(500, 'oops')));
    const { fixture, host, recordWeight } = await typed({ read, accept });

    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);

    expect(recordWeight).not.toHaveBeenCalled();
    expect(textOf(formSummary(host))).toBe(
      'Your answer couldn’t be saved, so nothing was kept. Try again.',
    );
    expect(document.activeElement).toBe(formSummary(host));
  });

  it('asks nothing when its read failed: Save sends', async () => {
    const read = vi.fn(() => Promise.reject(refusal(0, 'offline')));
    const { recordWeight, closed } = await typed({ read });

    expect(bodyDataDialog()).toBeNull();
    expect(recordWeight).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('reads again and asks again when the version was replaced while the sheet was open', async () => {
    const replaced = bodyDataDocument({ id: 'body-data-v2', version: '2' });
    const read = vi
      .fn()
      .mockResolvedValueOnce(bodyDataDue())
      .mockResolvedValueOnce(bodyDataDue(replaced));
    const accept = vi
      .fn()
      .mockRejectedValueOnce(refusal(404, 'gone'))
      .mockResolvedValueOnce(undefined);
    const { fixture, recordWeight, closed } = await typed({ read, accept });

    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    expect(recordWeight).not.toHaveBeenCalled();
    expect(textOf(bodyDataDialog()!.querySelector('a.read'))).toContain('(version 2)');
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);

    expect(accept).toHaveBeenLastCalledWith(replaced, 'house-1');
    expect(recordWeight).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('on the server’s 409 (a version published while it was open) reads, asks and sends once more after a yes', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(BODY_DATA_NOT_DUE)
      .mockResolvedValueOnce(bodyDataDue());
    const recordWeight = vi
      .fn()
      .mockReturnValueOnce(
        throwError(() =>
          refusal(
            409,
            'body_data_consent_required',
            'TB Gym keeps weigh-ins, measurements and photos only after you say yes. Add one on Progress to be asked.',
          ),
        ),
      )
      .mockReturnValueOnce(of(observation()));
    const { fixture, host, closed } = await typed({ read }, recordWeight);

    expect(recordWeight).toHaveBeenCalledOnce();
    expect(bodyDataDialog()).not.toBeNull();
    expect(textOf(formSummary(host))).toBe('');
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);

    expect(read).toHaveBeenCalledTimes(2);
    expect(recordWeight).toHaveBeenCalledTimes(2);
    expect(closed).toHaveBeenCalledOnce();
  });

  it('shows the server’s sentence when, after its 409, the version cannot be read', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(BODY_DATA_NOT_DUE)
      .mockRejectedValueOnce(refusal(0, 'offline'));
    const recordWeight = vi.fn(() =>
      throwError(() =>
        refusal(409, 'body_data_consent_required', 'Say yes first, in the server’s words.'),
      ),
    );
    const { host } = await typed({ read }, recordWeight);

    expect(bodyDataDialog()).toBeNull();
    expect(textOf(formSummary(host))).toBe('Say yes first, in the server’s words.');
  });

  it('asks nothing while the yes is not due, as built', async () => {
    const { recordWeight, closed } = await typed({});
    expect(bodyDataDialog()).toBeNull();
    expect(recordWeight).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('a coach’s sheet never reads or asks, and reads the server’s sentence in its summary', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const staff =
      'This trainee hasn’t said yes yet to TB Gym keeping their weigh-ins, measurements and photos. They are asked at their first one.';
    const recordWeight = vi.fn(() =>
      throwError(() => refusal(409, 'body_data_consent_required', staff)),
    );
    const { fixture, host } = await render(
      LogWeight,
      { audience: coach, clientId: 'client-9' },
      { recordWeight },
      signal('house-1'),
      { house: true, read },
    );
    fill(host, 'Weight', '81');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(read).not.toHaveBeenCalled();
    expect(bodyDataDialog()).toBeNull();
    expect(textOf(formSummary(host))).toBe(staff);
  });

  it('a client outside TB Gym’s space never reads', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const recordWeight = vi.fn(() => of(observation()));
    const { fixture, host } = await render(LogWeight, {}, { recordWeight }, signal('tenant-1'), {
      house: false,
      read,
    });
    fill(host, 'Weight', '80');
    await settle(fixture);
    press(host, 'Save weight');
    await settle(fixture);

    expect(read).not.toHaveBeenCalled();
    expect(bodyDataDialog()).toBeNull();
    expect(recordWeight).toHaveBeenCalledOnce();
  });
});
