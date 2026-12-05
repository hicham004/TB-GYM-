import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TB_GYM_COACH_SEES } from '../../core/client-self/trainee-words';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  bodyDataDialog,
  bodyDataDocument,
  bodyDataDue,
  bodyDataView,
  BODY_DATA_NOT_DUE,
  removeOverlays,
  TEST_BODY_DATA_STATEMENT,
} from '../../../testing/body-data-fixtures';
import { press, settle } from '../../../testing/dom';
import { BodyDataConsentApi, toBodyDataConsent } from './body-data-consent-api';
import { BodyDataYes, type BodyDataAnswer } from './body-data-yes';

const HOUSE = 'house-1';

const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

interface Calls {
  read?: ReturnType<typeof vi.fn>;
  accept?: ReturnType<typeof vi.fn>;
}

async function render(calls: Calls = {}, asks = false) {
  const api = {
    read: calls.read ?? vi.fn(() => Promise.resolve(BODY_DATA_NOT_DUE)),
    accept: calls.accept ?? vi.fn(() => Promise.resolve()),
  };
  await TestBed.configureTestingModule({
    imports: [BodyDataYes],
    providers: [
      { provide: BodyDataConsentApi, useValue: api },
      { provide: TenantStore, useValue: { selectedTenantId: signal(HOUSE) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BodyDataYes);
  fixture.componentRef.setInput('asks', asks);
  await settle(fixture);
  return { fixture, yes: fixture.componentInstance, api };
}

/** Starts a question and lets its dialog draw; `answer` settles once the person answered. */
async function asking(
  fixture: Awaited<ReturnType<typeof render>>['fixture'],
  start: () => Promise<BodyDataAnswer>,
) {
  let answer: BodyDataAnswer | null = null;
  const done = start().then((value) => (answer = value));
  await settle(fixture);
  return { done, answer: () => answer };
}

describe('BodyDataYes', () => {
  afterEach(() => {
    removeOverlays();
    TestBed.resetTestingModule();
  });

  it('asks with the version’s own sentence, its page in a new tab and who at TB Gym sees body data', async () => {
    const { fixture, yes } = await render();
    await asking(fixture, () => yes.ask(bodyDataDocument({ version: '2026.1' })));

    const dialog = bodyDataDialog()!;
    expect(text(dialog.querySelector('h2'))).toBe('Body data consent');
    const statement = dialog.querySelector('.statement')!;
    expect(text(statement)).toBe(TEST_BODY_DATA_STATEMENT);
    expect(statement.getAttribute('dir')).toBe('auto');
    const link = dialog.querySelector<HTMLAnchorElement>('a.read')!;
    expect(text(link)).toBe('Read the Body data consent (version 2026.1), opens in a new tab');
    expect(link.getAttribute('href')).toBe('/legal/body-data-v1');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    // D6's sentence is the app's one constant, whatever it reads then: never a copy.
    expect(text(dialog.querySelector('.sees'))).toBe(TB_GYM_COACH_SEES);
    const buttons = Array.from(dialog.querySelectorAll('.actions button')).map(text);
    expect(buttons).toEqual(['Not now', 'Yes, keep them']);
  });

  it('records the yes in TB Gym’s space and tells its caller yes', async () => {
    const { fixture, yes, api } = await render();
    const document = bodyDataDocument({ inTheHouse: true });
    const question = await asking(fixture, () => yes.ask(document));

    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await question.done;

    expect(api.accept).toHaveBeenCalledExactlyOnceWith(document, HOUSE);
    expect(question.answer()).toBe('yes');
    expect(bodyDataDialog()).toBeNull();
  });

  it('records nothing on Not now, nor on the close button, and tells its caller so', async () => {
    const { fixture, yes, api } = await render();
    const first = await asking(fixture, () => yes.ask(bodyDataDocument()));
    press(bodyDataDialog()!, 'Not now');
    await settle(fixture);
    await first.done;
    expect(first.answer()).toBe('notNow');

    const second = await asking(fixture, () => yes.ask(bodyDataDocument()));
    bodyDataDialog()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    await settle(fixture);
    await second.done;
    expect(second.answer()).toBe('notNow');
    expect(api.accept).not.toHaveBeenCalled();
  });

  it('says failed when the yes could not be recorded', async () => {
    const accept = vi.fn(() => Promise.reject(new HttpErrorResponse({ status: 500 })));
    const { fixture, yes } = await render({ accept });
    const question = await asking(fixture, () => yes.ask(bodyDataDocument()));

    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await question.done;
    expect(question.answer()).toBe('failed');
    expect(bodyDataDialog()).toBeNull();
  });

  it('reads again and asks again when the version was replaced while it was open', async () => {
    const replaced = bodyDataDocument({ id: 'body-data-v2', version: '2', link: '/legal/v2' });
    const read = vi.fn(() => Promise.resolve(bodyDataDue(replaced)));
    const accept = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }))
      .mockResolvedValueOnce(undefined);
    const { fixture, yes } = await render({ read, accept });
    const question = await asking(fixture, () => yes.ask(bodyDataDocument()));

    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    expect(read).toHaveBeenCalledOnce();
    expect(text(bodyDataDialog()!.querySelector('a.read'))).toContain('(version 2)');
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await question.done;

    expect(accept).toHaveBeenLastCalledWith(replaced, HOUSE);
    expect(question.answer()).toBe('yes');
  });

  it('opened on a refusal with no version, reads first, then asks', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const { fixture, yes } = await render({ read });
    const question = await asking(fixture, () => yes.ask());

    expect(read).toHaveBeenCalledOnce();
    expect(text(bodyDataDialog()!.querySelector('.statement'))).toBe(TEST_BODY_DATA_STATEMENT);
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await question.done;
    expect(question.answer()).toBe('yes');
  });

  it('asks nothing when the read fails, and says yes when nothing is asked any more', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
      .mockResolvedValueOnce(BODY_DATA_NOT_DUE);
    const { yes } = await render({ read });

    await expect(yes.ask()).resolves.toBe('unread');
    expect(bodyDataDialog()).toBeNull();
    await expect(yes.ask()).resolves.toBe('yes');
    expect(bodyDataDialog()).toBeNull();
  });

  it('reads once as it opens where it asks, asks before saving while due, and never again after a yes', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const { fixture, yes, api } = await render({ read }, true);
    expect(read).toHaveBeenCalledOnce();

    const question = await asking(fixture, () => yes.beforeSave());
    expect(bodyDataDialog()).not.toBeNull();
    press(bodyDataDialog()!, 'Yes, keep them');
    await settle(fixture);
    await question.done;
    expect(question.answer()).toBe('yes');

    await expect(yes.beforeSave()).resolves.toBe('yes');
    expect(bodyDataDialog()).toBeNull();
    expect(api.accept).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledOnce();
  });

  it('asks again at the next save after Not now', async () => {
    const read = vi.fn(() => Promise.resolve(bodyDataDue()));
    const { fixture, yes } = await render({ read }, true);

    const first = await asking(fixture, () => yes.beforeSave());
    press(bodyDataDialog()!, 'Not now');
    await settle(fixture);
    await first.done;
    expect(first.answer()).toBe('notNow');

    await asking(fixture, () => yes.beforeSave());
    expect(bodyDataDialog()).not.toBeNull();
  });

  it('reads nothing where it does not ask, and a failed opening read lets Save send', async () => {
    const { yes, api } = await render();
    expect(api.read).not.toHaveBeenCalled();
    await expect(yes.beforeSave()).resolves.toBe('yes');

    TestBed.resetTestingModule();
    const read = vi.fn(() => Promise.reject(new HttpErrorResponse({ status: 0 })));
    const failing = await render({ read }, true);
    await expect(failing.yes.beforeSave()).resolves.toBe('yes');
    expect(bodyDataDialog()).toBeNull();
  });
});

describe('BodyDataConsentApi', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setUp() {
    const refresh = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CsrfService, useValue: { refresh } },
      ],
    });
    return {
      api: TestBed.inject(BodyDataConsentApi),
      http: TestBed.inject(HttpTestingController),
      refresh,
    };
  }

  it('reads whether the yes is due, the version’s page built from its id', async () => {
    const { api, http } = setUp();
    const read = api.read();
    const request = http.expectOne('/api/progress/me/body-data-consent');
    expect(request.request.method).toBe('GET');
    request.flush(bodyDataView(bodyDataDocument({ id: 'v 1' })));
    await expect(read).resolves.toEqual({
      due: true,
      document: bodyDataDocument({ id: 'v 1', link: '/legal/v%201' }),
    });
    http.verify();
  });

  it('is never due without a version to show', () => {
    expect(toBodyDataConsent({ due: true, document: null })).toEqual(BODY_DATA_NOT_DUE);
    expect(toBodyDataConsent({ due: false })).toEqual(BODY_DATA_NOT_DUE);
  });

  it('accepts after a fresh antiforgery token, naming TB Gym’s space only for a version asked in each space', async () => {
    const { api, http, refresh } = setUp();
    const once = api.accept(bodyDataDocument(), HOUSE);
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledOnce();
    const first = http.expectOne('/api/legal/consents');
    expect(first.request.method).toBe('POST');
    expect(first.request.body).toEqual({ documentVersionId: 'body-data-v1', tenantId: null });
    first.flush({});
    await once;

    const inTheHouse = api.accept(bodyDataDocument({ inTheHouse: true }), HOUSE);
    await Promise.resolve();
    const second = http.expectOne('/api/legal/consents');
    expect(second.request.body).toEqual({ documentVersionId: 'body-data-v1', tenantId: HOUSE });
    second.flush({});
    await inTheHouse;
    http.verify();
  });
});
