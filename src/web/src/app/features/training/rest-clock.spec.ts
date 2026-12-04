import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { RestClock, type RestEvent, type RestOwner } from './rest-clock';

/** Web Audio as far as the clock uses it: it counts the beeps it was asked to play. */
class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  state: AudioContextState = 'suspended';
  readonly currentTime = 0;
  readonly destination = {};
  beeps = 0;

  constructor() {
    FakeAudioContext.last = this;
  }

  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }

  createOscillator() {
    this.beeps += 1;
    return {
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: vi.fn(),
      stop: vi.fn(),
    };
  }

  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: (node: unknown) => node,
    };
  }
}

/** A screen lock as the browser hands it out: released when asked, or by the phone. */
function fakeWakeLock() {
  const locks: { released: boolean; release: ReturnType<typeof vi.fn> }[] = [];
  const request = vi.fn(() => {
    const lock = {
      released: false,
      release: vi.fn(() => {
        lock.released = true;
        return Promise.resolve();
      }),
    };
    locks.push(lock);
    return Promise.resolve(lock);
  });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  return { request, locks, held: () => locks.filter((lock) => !lock.released).length };
}

const LOWER_A: RestOwner = {
  sessionId: 'session-1',
  name: 'Lower A',
  exercise: 'exercise-performance-1',
  own: false,
};

/**
 * The rest's clock (UI plan R7.3): the timer's cases moved here from the card, and what is new, a rest
 * that outlives the player, stops with no buzz, tone or word, and the end time the dock counts from.
 */
describe('RestClock', () => {
  let clock: RestClock;
  let days: ClientDayStore;
  let tenant: WritableSignal<string | null>;
  let vibrate: ReturnType<typeof vi.fn>;
  let events: RestEvent['kind'][];

  beforeEach(() => {
    vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    vi.stubGlobal('AudioContext', FakeAudioContext);
    FakeAudioContext.last = null;
    tenant = signal<string | null>('tenant-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: {} },
        { provide: TenantStore, useValue: { selectedTenantId: tenant } },
      ],
    });
    clock = TestBed.inject(RestClock);
    days = TestBed.inject(ClientDayStore);
    TestBed.tick();
    events = [];
    clock.listen((event) => events.push(event.kind));
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (navigator as { vibrate?: unknown }).vibrate;
    delete (navigator as { wakeLock?: unknown }).wakeLock;
    TestBed.resetTestingModule();
  });

  const pass = (milliseconds: number) => vi.advanceTimersByTime(milliseconds);

  it('counts down, then ends with a buzz and two beeps, and "Rest is over" for six seconds', () => {
    clock.prepareSound();
    clock.start(60, LOWER_A);
    expect(clock.remaining()).toBe(60);

    pass(30_000);
    expect(clock.remaining()).toBe(30);
    expect(clock.over()).toBe(false);

    pass(30_000);
    expect(clock.remaining()).toBe(0);
    expect(clock.over()).toBe(true);
    expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);
    // Two short beeps, since the tap that logged the set allowed sound.
    expect(FakeAudioContext.last?.beeps).toBe(2);
    expect(events).toContain('end');

    pass(6_000);
    expect(clock.over()).toBe(false);
    expect(events.at(-1)).toBe('clear');
  });

  it('ends a skipped rest without a buzz, a tone or "Rest is over"', () => {
    clock.prepareSound();
    clock.start(60, LOWER_A);

    clock.stop();
    pass(61_000);

    expect(clock.remaining()).toBe(0);
    expect(clock.over()).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
    expect(FakeAudioContext.last?.beeps).toBe(0);
    expect(events).toEqual(['start', 'stop']);
  });

  it('adds fifteen seconds to the rest in progress, to the total too', () => {
    clock.start(60, LOWER_A);
    clock.add();

    pass(60_000);
    expect(clock.remaining()).toBe(15);
    expect(clock.total()).toBe(75);

    pass(15_000);
    expect(clock.over()).toBe(true);
  });

  it('takes "Rest is over" away after six seconds, or at once on Dismiss', () => {
    clock.start(10, LOWER_A);
    pass(10_000);
    expect(clock.over()).toBe(true);
    pass(6_000);
    expect(clock.over()).toBe(false);

    clock.start(10, LOWER_A);
    pass(10_000);
    clock.dismiss();
    expect(clock.over()).toBe(false);
  });

  /** A phone left locked through the rest wakes to the message, not to a stale buzz. */
  it('shows a rest that ended long ago without buzzing', () => {
    clock.prepareSound();
    clock.start(60, LOWER_A);

    vi.setSystemTime(Date.now() + 5 * 60_000);
    pass(250);

    expect(clock.over()).toBe(true);
    expect(vibrate).not.toHaveBeenCalled();
    expect(FakeAudioContext.last?.beeps).toBe(0);
  });

  it('plays no tone where no tap prepared one, and still buzzes', () => {
    clock.start(5, LOWER_A);
    pass(5_000);

    expect(FakeAudioContext.last).toBeNull();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('ticks again when the app is shown again, ending a rest that ran out while it was hidden', () => {
    vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('visible');
    clock.start(30, LOWER_A);
    vi.setSystemTime(Date.now() + 31_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clock.over()).toBe(true);
    vi.restoreAllMocks();
  });

  it('outlives the player: a rest started with its card on screen goes on after the card has gone', () => {
    clock.prepareSound();
    const detach = clock.attach();
    clock.start(45, LOWER_A);
    pass(5_000);
    detach();

    pass(20_000);
    expect(clock.remaining()).toBe(20);
    pass(20_000);
    expect(clock.over()).toBe(true);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(FakeAudioContext.last?.beeps).toBe(2);
  });

  it('tells the day’s store the end time, the total, the workout, the exercise and whether it is one’s own, through "Rest is over"', () => {
    const now = Date.now();
    clock.start(60, LOWER_A);
    expect(days.rest()).toEqual({
      endsAt: now + 60_000,
      total: 60,
      sessionId: 'session-1',
      name: 'Lower A',
      exercise: 'exercise-performance-1',
      own: false,
    });

    // The player moved on to the next lift: the plate opens it there.
    clock.showing('session-1', 'exercise-performance-2');
    expect(days.rest()?.exercise).toBe('exercise-performance-2');
    // Another workout on screen takes nothing over.
    clock.showing('session-9', 'exercise-performance-7');
    expect(days.rest()?.sessionId).toBe('session-1');

    clock.add();
    expect(days.rest()).toMatchObject({ endsAt: now + 75_000, total: 75 });

    // Kept through the end, so the dock can tell a rest that ran out from one stopped.
    pass(75_000);
    expect(clock.over()).toBe(true);
    expect(days.rest()?.endsAt).toBe(now + 75_000);
    pass(6_000);
    expect(days.rest()).toBeNull();

    clock.start(30, LOWER_A);
    clock.stop();
    expect(days.rest()).toBeNull();

    // A workout of one's own rests too (the trainee fix plan's CX12), owned by its id and said to be one's own.
    clock.start(90, { sessionId: 'own-1', name: 'Workout', exercise: 'own-exercise-1', own: true });
    expect(days.rest()).toEqual({
      endsAt: Date.now() + 90_000,
      total: 90,
      sessionId: 'own-1',
      name: 'Workout',
      exercise: 'own-exercise-1',
      own: true,
    });
    clock.showing('own-1', 'own-exercise-2');
    expect(days.rest()).toMatchObject({ exercise: 'own-exercise-2', own: true });
    clock.stop();
  });

  describe('stops silently on its own', () => {
    for (const [what, leave] of [
      [
        'a switch to another coaching space',
        () => {
          tenant.set('tenant-2');
          TestBed.tick();
        },
      ],
      [
        'a sign-out',
        () => {
          tenant.set(null);
          TestBed.inject(TenantContext).invalidate();
        },
      ],
      ['an ended session', () => TestBed.inject(TenantContext).invalidate()],
    ] as const) {
      it(`on ${what}: no buzz, tone or "Rest is over", and the plate forgets the rest`, () => {
        clock.prepareSound();
        clock.start(30, LOWER_A);
        pass(10_000);

        leave();
        expect(clock.remaining()).toBe(0);
        expect(days.rest()).toBeNull();
        pass(30_000);

        expect(clock.over()).toBe(false);
        expect(vibrate).not.toHaveBeenCalled();
        expect(FakeAudioContext.last?.beeps).toBe(0);
        expect(events[0]).toBe('start');
        expect(events.at(-1)).toBe('stop');
        expect(events).not.toContain('end');
      });
    }
  });

  it('keeps the screen on while a rest runs off the player, and lets it sleep at the end', async () => {
    const wake = fakeWakeLock();
    const detach = clock.attach();
    clock.start(20, LOWER_A);
    await Promise.resolve();
    expect(wake.request).not.toHaveBeenCalled();

    // The player closes: no lock of the player's any more, so the rest asks for its own.
    detach();
    await Promise.resolve();
    expect(wake.request).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(wake.held()).toBe(1);

    // The player opens again: its own lock keeps the screen on, and the rest gives its lock back.
    const again = clock.attach();
    expect(wake.held()).toBe(0);
    again();
    await Promise.resolve();
    await Promise.resolve();
    expect(wake.held()).toBe(1);

    pass(20_000);
    expect(clock.over()).toBe(true);
    expect(wake.held()).toBe(0);
  });

  it('asks for no lock with a card on screen, nor once the rest was skipped', async () => {
    const wake = fakeWakeLock();
    clock.attach();
    clock.start(20, LOWER_A);
    clock.stop();
    await Promise.resolve();
    expect(wake.request).not.toHaveBeenCalled();
  });
});
