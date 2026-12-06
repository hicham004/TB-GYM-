import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import type {
  ChooseOwnTargetRequest,
  FoodLogDayView,
  OwnNumbersView,
  WorkOutOwnTargetRequest,
} from '../app/core/api/generated';
import { AuthStore } from '../app/core/auth/auth.store';
import { ClientSelfStore, type ClientVoice } from '../app/core/client-self/client-self.store';
import { CsrfService } from '../app/core/security/csrf.service';
import { TenantStore } from '../app/core/tenancy/tenant.store';
import type { MassUnit } from '../app/core/units/body-units';
import { FoodApi } from '../app/features/food/food-api';
import { FoodNumbers } from '../app/features/food/food-numbers';
import { toFoodDay } from '../app/features/food/food-page.models';
import {
  BodyDataConsentApi,
  type BodyDataConsent,
} from '../app/features/progress/body-data-consent-api';
import { UiToast } from '../app/ui/toast';
import { BODY_DATA_NOT_DUE } from './body-data-fixtures';
import { settle } from './dom';
import { fakeFasting } from './fasting';
import { ownNumbers, proTargetDay } from './trainee-food-fixtures';

export const NUMBERS_ACCOUNT = 'account-sami';

/** A refusal as the server sends it: problem details with a code and its words, or a 400's errors. */
export const refusedWith = (status: number, error: unknown) =>
  Promise.reject(new HttpErrorResponse({ status, error }));

export interface NumbersAnswers {
  readonly day?: FoodLogDayView;
  /** Each target read in turn; the last one repeats. */
  readonly reads?: readonly (() => Promise<OwnNumbersView>)[];
  readonly workOut?: (request: WorkOutOwnTargetRequest) => Promise<OwnNumbersView>;
  readonly chooseOwn?: (request: ChooseOwnTargetRequest) => Promise<OwnNumbersView>;
  readonly weeklyCheck?: () => Promise<OwnNumbersView>;
  readonly consent?: () => Promise<BodyDataConsent>;
  readonly accept?: () => Promise<void>;
  /** "I'm fasting" on since this day, or off. */
  readonly fasting?: string | null;
  readonly unit?: MassUnit;
  readonly voice?: ClientVoice;
}

/**
 * Food's "Your numbers." drawn alone (the trainee fix plan's CX17b2), on CX39a's and CX39b's calls faked: every call is
 * written to `calls` in order, so a spec can pin the antiforgery refresh before each write.
 */
export async function renderNumbers(answers: NumbersAnswers = {}) {
  const calls: string[] = [];
  const reads = answers.reads ?? [() => Promise.resolve(ownNumbers())];
  let read = 0;
  const api = {
    target: vi.fn(() => {
      calls.push('target');
      const next = reads[Math.min(read, reads.length - 1)];
      read++;
      return next();
    }),
    workOut: vi.fn((request: WorkOutOwnTargetRequest) => {
      calls.push('workOut');
      return (answers.workOut ?? (() => Promise.resolve(ownNumbers())))(request);
    }),
    chooseOwn: vi.fn((request: ChooseOwnTargetRequest) => {
      calls.push('chooseOwn');
      return (answers.chooseOwn ?? (() => Promise.resolve(ownNumbers())))(request);
    }),
    weeklyCheck: vi.fn(() => {
      calls.push('weeklyCheck');
      return (answers.weeklyCheck ?? (() => Promise.resolve(ownNumbers())))();
    }),
  };
  const consent = {
    read: vi.fn(() => {
      calls.push('consent');
      return (answers.consent ?? (() => Promise.resolve(BODY_DATA_NOT_DUE)))();
    }),
    accept: vi.fn(() => {
      calls.push('yes');
      return (answers.accept ?? (() => Promise.resolve()))();
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const toast = { show: vi.fn() };
  const fasting = fakeFasting(answers.fasting ?? null);
  await TestBed.configureTestingModule({
    imports: [FoodNumbers],
    providers: [
      provideRouter([]),
      { provide: FoodApi, useValue: api },
      { provide: BodyDataConsentApi, useValue: consent },
      { provide: CsrfService, useValue: csrf },
      { provide: UiToast, useValue: toast },
      fasting.provider,
      {
        provide: AuthStore,
        useValue: {
          user: signal({ id: NUMBERS_ACCOUNT }),
          weightUnit: signal<MassUnit>(answers.unit ?? 'Kilogram'),
        },
      },
      {
        provide: ClientSelfStore,
        useValue: {
          voice: signal<ClientVoice>(answers.voice ?? 'trainee'),
          read: vi.fn(() => Promise.resolve(null)),
        },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FoodNumbers);
  const setDay = (view: FoodLogDayView) =>
    fixture.componentRef.setInput('day', toFoodDay(view, 'en-US'));
  setDay(answers.day ?? proTargetDay());
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** The open sheet, drawn in the overlay. */
  const sheet = () => document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');
  return {
    fixture,
    host,
    api,
    consent,
    csrf,
    toast,
    calls,
    changed,
    setDay,
    words,
    sheet,
    text: () => words(host),
  };
}
