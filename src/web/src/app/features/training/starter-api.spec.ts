import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  followedStarter,
  HOUSE_TODAY,
  houseSessionView,
  STARTER_FOLLOW_ID,
  STARTER_LISTING,
  starterProgram,
  starterSessionId,
  starterView,
} from '../../../testing/house-program-fixtures';
import { StarterApi } from './starter-api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = starterProgram().templateVersionId;

describe('StarterApi', () => {
  let api: StarterApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(StarterApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  /** Follows once and answers with `answer`, returning the body sent. */
  async function follow(
    answer: { status: number; body: object | null } = { status: 200, body: followedStarter(0) },
  ): Promise<{
    listingId: string;
    templateVersionId: string;
    startsOn: string;
    idempotencyKey: string;
  }> {
    const sent = firstValueFrom(api.follow(STARTER_LISTING, VERSION, HOUSE_TODAY)).catch(
      () => null,
    );
    const request = http.expectOne('/api/training/me/starter');
    expect(request.request.method).toBe('POST');
    const body = request.request.body as {
      listingId: string;
      templateVersionId: string;
      startsOn: string;
      idempotencyKey: string;
    };
    request.flush(answer.body, {
      status: answer.status,
      statusText: answer.status === 200 ? 'OK' : 'Refused',
    });
    await sent;
    return body;
  }

  it('reads the starter and maps it, counts and all', async () => {
    const read = firstValueFrom(api.starter());
    const request = http.expectOne('/api/training/me/starter');
    expect(request.request.method).toBe('GET');
    request.flush({ ...followedStarter(2), doneCount: '2', sessionCount: '9' });

    const starter = await read;
    expect(starter.follow?.followId).toBe(STARTER_FOLLOW_ID);
    expect(starter.follow?.version).toBe(4);
    expect(starter.doneCount).toBe(2);
    expect(starter.sessionCount).toBe(9);
    expect(starter.nextSessionId).toBe(starterSessionId(1, 'Day C'));
  });

  it('follows with the listing, the version read, the house’s day and a key', async () => {
    const body = await follow();

    expect(body.listingId).toBe(STARTER_LISTING);
    expect(body.templateVersionId).toBe(VERSION);
    expect(body.startsOn).toBe(HOUSE_TODAY);
    expect(body.idempotencyKey).toMatch(UUID);
  });

  it('keeps the key across a retry of the same follow, and makes a new one after it went through', async () => {
    const failed = await follow({ status: 500, body: null });
    const retried = await follow();
    const next = await follow();

    expect(retried.idempotencyKey).toBe(failed.idempotencyKey);
    expect(next.idempotencyKey).not.toBe(retried.idempotencyKey);
  });

  it('makes a new key once the server says the key was spent on another follow', async () => {
    const spent = await follow({
      status: 409,
      body: { code: 'idempotency_conflict', message: 'The server’s own words.' },
    });
    const again = await follow();

    expect(again.idempotencyKey).not.toBe(spent.idempotencyKey);
  });

  it('stops the follow with its version, and answers the read with no follow', async () => {
    const stopped = firstValueFrom(api.stop(STARTER_FOLLOW_ID, 4));
    const request = http.expectOne(`/api/training/me/starter/${STARTER_FOLLOW_ID}/stop`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ version: 4 });
    request.flush(starterView());

    expect((await stopped).follow).toBeNull();
  });

  it('pauses a house week and carries it on at the week’s own address, each with the version read (CX14b)', async () => {
    const paused = firstValueFrom(api.pauseWeek(STARTER_FOLLOW_ID, '2026-11-23', 5));
    const pause = http.expectOne(`/api/training/me/starter/${STARTER_FOLLOW_ID}/pauses/2026-11-23`);
    expect(pause.request.method).toBe('PUT');
    expect(pause.request.body).toEqual({ version: 5 });
    pause.flush(followedStarter(0));
    expect((await paused).follow?.followId).toBe(STARTER_FOLLOW_ID);

    const carried = firstValueFrom(api.carryOnWeek(STARTER_FOLLOW_ID, '2026-11-23', 6));
    const carry = http.expectOne(`/api/training/me/starter/${STARTER_FOLLOW_ID}/pauses/2026-11-23`);
    expect(carry.request.method).toBe('DELETE');
    expect(carry.request.body).toEqual({ version: 6 });
    carry.flush(followedStarter(0));
    expect((await carried).follow?.followId).toBe(STARTER_FOLLOW_ID);
  });

  it('moves a session to its new day with the version read (CX14b)', async () => {
    const id = starterSessionId(1, 'Day B');
    const moved = firstValueFrom(api.moveSession(STARTER_FOLLOW_ID, id, '2026-11-30', 7));
    const request = http.expectOne(`/api/training/me/starter/${STARTER_FOLLOW_ID}/moves/${id}`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ movedTo: '2026-11-30', version: 7 });
    request.flush(followedStarter(0));

    expect((await moved).follow?.followId).toBe(STARTER_FOLLOW_ID);
  });

  it('reads a session before it starts at its own address', async () => {
    const id = starterSessionId(1, 'Day A');
    const read = firstValueFrom(api.session(id));
    const request = http.expectOne(`/api/training/me/house-sessions/${id}`);
    expect(request.request.method).toBe('GET');
    request.flush(houseSessionView());

    expect((await read).name).toBe('Day A');
  });
});
