import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEPT_SETS, KEPT_SIGNED_IN, KeptOnThisPhone } from './kept-on-this-phone';

const RANA = 'user-rana';
const OMAR = 'user-omar';

function storedKeys(store: Storage): string[] {
  return Array.from({ length: store.length }, (_, index) => store.key(index) ?? '').sort();
}

describe('KeptOnThisPhone (trainee fix plan CX08b, the phone rule)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('keeps a thing under the account, in session storage while this browser holds no mark', () => {
    const kept = TestBed.inject(KeptOnThisPhone);

    kept.keep(RANA, 'first-run.not-now', 'closed');

    expect(sessionStorage.getItem('tb.me:user-rana:first-run.not-now')).toBe('closed');
    expect(localStorage.length).toBe(0);
    expect(kept.read(RANA, 'first-run.not-now')).toBe('closed');
    expect(kept.read(OMAR, 'first-run.not-now')).toBeNull();
    expect(kept.read(null, 'first-run.not-now')).toBeNull();
  });

  it('keeps it in local storage while the browser holds the mark, which holds nothing about the person', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.signedIn(RANA, true);

    kept.keep(RANA, 'first-run.not-now', 'closed');

    expect(localStorage.getItem(KEPT_SIGNED_IN)).toBe('1');
    expect(localStorage.getItem('tb.me:user-rana:first-run.not-now')).toBe('closed');
    expect(sessionStorage.length).toBe(0);
    expect(kept.marked()).toBe(true);
  });

  // The trainee fix plan's CX17b1: Food's "One applies" drops this phone's answer to its check, and nothing else.
  it('forgets one name for the account from both storages, and nothing else', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.signedIn(RANA, true);
    localStorage.setItem('tb.me:user-rana:food-check', 'none');
    sessionStorage.setItem('tb.me:user-rana:food-check', 'none');
    localStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');
    localStorage.setItem('tb.me:user-omar:food-check', 'none');
    localStorage.setItem('tb.theme', 'dark');

    kept.forget(RANA, 'food-check');

    expect(kept.read(RANA, 'food-check')).toBeNull();
    expect(storedKeys(localStorage)).toEqual([
      KEPT_SETS,
      KEPT_SIGNED_IN,
      'tb.me:user-omar:food-check',
      'tb.me:user-rana:first-run.not-now',
      'tb.theme',
    ]);
    expect(storedKeys(sessionStorage)).toEqual([]);
    // No account: nothing goes.
    kept.forget(null, 'first-run.not-now');
    expect(kept.read(RANA, 'first-run.not-now')).toBe('closed');
  });

  it('keeps nothing for no account', () => {
    TestBed.inject(KeptOnThisPhone).keep(undefined, 'first-run.not-now', 'closed');

    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('moves the account’s things where they now belong when a sign-in sets or removes the mark', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.keep(RANA, 'first-run.not-now', 'closed');

    kept.signedIn(RANA, true);
    expect(storedKeys(localStorage)).toEqual([
      KEPT_SETS,
      KEPT_SIGNED_IN,
      'tb.me:user-rana:first-run.not-now',
    ]);
    expect(sessionStorage.length).toBe(0);

    kept.signedIn(RANA, false);
    expect(localStorage.length).toBe(0);
    expect(storedKeys(sessionStorage)).toEqual(['tb.me:user-rana:first-run.not-now']);
    expect(kept.read(RANA, 'first-run.not-now')).toBe('closed');
  });

  it('drops another account’s things when someone else signs in, whichever storage holds them', () => {
    localStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
    sessionStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
    sessionStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');
    localStorage.setItem('tb-gym.active-tenant', 'house');
    const kept = TestBed.inject(KeptOnThisPhone);

    kept.signedIn(RANA, false);

    expect(storedKeys(localStorage)).toEqual(['tb-gym.active-tenant']);
    expect(storedKeys(sessionStorage)).toEqual(['tb.me:user-rana:first-run.not-now']);
  });

  it('forgets another account’s things when the session found is someone else’s, and keeps the mark', () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    localStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
    localStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');

    TestBed.inject(KeptOnThisPhone).forgetOthers(RANA);

    expect(storedKeys(localStorage)).toEqual([KEPT_SIGNED_IN, 'tb.me:user-rana:first-run.not-now']);
  });

  it('removes the mark after any other sign-in', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.signedIn(RANA, true);

    kept.signedIn(OMAR, false);

    expect(kept.marked()).toBe(false);
    expect(localStorage.getItem(KEPT_SIGNED_IN)).toBeNull();
  });

  it('wipes everything kept about a person and the mark, and leaves the display settings', () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    localStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');
    sessionStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
    localStorage.setItem('tb-gym.active-tenant', 'house');
    localStorage.setItem('tb-gym.coach-dock', 'folded');
    localStorage.setItem('tb.install-banner.dismissed-at', '1764800000000');

    TestBed.inject(KeptOnThisPhone).wipe();

    expect(storedKeys(localStorage)).toEqual([
      'tb-gym.active-tenant',
      'tb-gym.coach-dock',
      'tb.install-banner.dismissed-at',
    ]);
    expect(sessionStorage.length).toBe(0);
  });

  it('unmarks the phone: the mark goes, and what is kept moves to session storage, so it no longer outlives the browser', () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    localStorage.setItem('tb.me:user-rana:first-run.not-now', 'closed');
    localStorage.setItem('tb-gym.active-tenant', 'house');
    const kept = TestBed.inject(KeptOnThisPhone);

    kept.unmark();

    expect(kept.marked()).toBe(false);
    expect(storedKeys(localStorage)).toEqual(['tb-gym.active-tenant']);
    expect(sessionStorage.getItem('tb.me:user-rana:first-run.not-now')).toBe('closed');
    expect(kept.read(RANA, 'first-run.not-now')).toBe('closed');
  });

  // The trainee fix plan's CX34b1 (L392): sets waiting for a signal outlive the browser at any kept sign-in, a coach's
  // client's too, and nothing else of theirs does unless the browser holds the trainee's mark.
  it('keeps sets waiting in local storage at any kept sign-in, and everything else in session storage', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.signedIn(RANA, false, true);

    expect(kept.keep(RANA, 'sets-waiting', '{"v":1,"writes":[]}')).toBe(true);
    expect(kept.keep(RANA, 'first-run.not-now', 'closed')).toBe(true);

    expect(storedKeys(localStorage)).toEqual([KEPT_SETS, 'tb.me:user-rana:sets-waiting']);
    expect(storedKeys(sessionStorage)).toEqual(['tb.me:user-rana:first-run.not-now']);
    expect(kept.marked()).toBe(false);
    expect(kept.keepsLocally('sets-waiting')).toBe(true);
    expect(kept.keepsLocally('first-run.not-now')).toBe(false);
    expect(kept.read(RANA, 'sets-waiting')).toBe('{"v":1,"writes":[]}');
  });

  it('moves sets waiting to session storage when a sign-in is not kept, and the wipe and the unmark take the sets mark', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    kept.signedIn(RANA, false, true);
    kept.keep(RANA, 'sets-waiting', 'w');

    kept.signedIn(RANA, false, false);
    expect(localStorage.length).toBe(0);
    expect(storedKeys(sessionStorage)).toEqual(['tb.me:user-rana:sets-waiting']);

    kept.signedIn(RANA, false, true);
    expect(storedKeys(localStorage)).toEqual([KEPT_SETS, 'tb.me:user-rana:sets-waiting']);
    kept.unmark();
    expect(localStorage.getItem(KEPT_SETS)).toBeNull();
    expect(storedKeys(sessionStorage)).toEqual(['tb.me:user-rana:sets-waiting']);

    kept.signedIn(RANA, true);
    kept.wipe();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('says when nothing could be kept: no account, or storage refused', () => {
    const kept = TestBed.inject(KeptOnThisPhone);
    expect(kept.keep(null, 'sets-waiting', 'w')).toBe(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota', 'QuotaExceededError');
    });
    expect(kept.keep(RANA, 'sets-waiting', 'w')).toBe(false);
  });

  it('removes the first run’s old keys once, at start, and nothing else', () => {
    localStorage.setItem('tb.first-run.not-now:user-rana', 'closed');
    localStorage.setItem('tb.first-run.not-now:user-omar', 'closed');
    localStorage.setItem('tb-gym.active-tenant', 'house');

    const kept = TestBed.inject(KeptOnThisPhone);

    expect(storedKeys(localStorage)).toEqual(['tb-gym.active-tenant']);
    expect(kept.read(RANA, 'first-run.not-now')).toBeNull();
  });

  it('keeps nothing where storage is refused, and never throws', () => {
    for (const method of ['getItem', 'setItem', 'removeItem', 'key'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
    }
    const kept = TestBed.inject(KeptOnThisPhone);

    expect(() => {
      kept.keep(RANA, 'first-run.not-now', 'closed');
      kept.signedIn(RANA, true);
      kept.forgetOthers(RANA);
      kept.unmark();
      kept.wipe();
    }).not.toThrow();
    expect(kept.read(RANA, 'first-run.not-now')).toBeNull();
    expect(kept.marked()).toBe(false);
  });

  it('keeps nothing where the storage objects themselves cannot be read', () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(globalThis, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const kept = TestBed.inject(KeptOnThisPhone);

    expect(() => {
      kept.keep(RANA, 'first-run.not-now', 'closed');
      kept.signedIn(RANA, true);
      kept.unmark();
      kept.wipe();
    }).not.toThrow();
    expect(kept.read(RANA, 'first-run.not-now')).toBeNull();
    expect(kept.marked()).toBe(false);
  });

  it('touches no storage in the build-time render', () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const kept = TestBed.inject(KeptOnThisPhone);

    kept.keep(RANA, 'first-run.not-now', 'closed');
    kept.signedIn(RANA, true);

    expect(kept.marked()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
