import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TrainSignUpOpen } from './train-open';

const SIGN_UP = '/api/auth/register/trainee';

describe('TrainSignUpOpen', () => {
  let open: TrainSignUpOpen;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    open = TestBed.inject(TrainSignUpOpen);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it.each([
    ['Open', true],
    ['Full', true],
    ['Closed', false],
  ])('reads sign-up %s as %s', async (status, expected) => {
    const answer = open.read();

    http.expectOne({ method: 'GET', url: SIGN_UP }).flush({ status });

    expect(await answer).toBe(expected);
  });

  it('asks once however often it is read, and gives every reader the one answer', async () => {
    const first = open.read();
    const second = open.read();

    http.expectOne(SIGN_UP).flush({ status: 'Open', workspaceName: 'Juniper Yard' });

    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(await open.read()).toBe(true);
    http.expectNone(SIGN_UP);
  });

  it('reads a failure, or an answer with no status, as closed, so nothing is offered', async () => {
    const failed = open.read();
    http.expectOne(SIGN_UP).flush({ title: 'Down' }, { status: 503, statusText: 'Down' });
    expect(await failed).toBe(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const again = TestBed.inject(TrainSignUpOpen);
    http = TestBed.inject(HttpTestingController);
    const empty = again.read();
    http.expectOne(SIGN_UP).flush(null);
    expect(await empty).toBe(false);
  });
});
