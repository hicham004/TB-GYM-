import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { ClientDayStore, type PlateRest } from '../../core/client-day/client-day.store';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';

/** How long "Rest is over" stays on screen. */
export const OVER_NOTE_MS = 6_000;
/** An end first noticed this late (a phone left locked) is shown, not buzzed or played. */
const LATE_END_MS = 3_000;
const BUZZ = [200, 100, 200];
const TICK_MS = 250;

/** The workout and exercise a rest belongs to (UI plan R7.3): the plate opens the player on them. */
export interface RestOwner {
  /** The player's address of the workout: a program's session, or a workout of one's own, by its id. */
  readonly sessionId: string;
  /** The workout's stored name: one of one's own nobody named is "Workout". */
  readonly name: string;
  /** The exercise the player shows (its performance id). */
  readonly exercise: string | null;
  /** A workout of one's own (the trainee fix plan's CX12), whose plate names it as Today's card does. */
  readonly own: boolean;
}

/** What a rest card shows: the seconds left of the total, or "Rest is over". */
export interface RestFace {
  readonly remaining: number;
  readonly total: number;
  readonly over: boolean;
}

/**
 * What the clock tells a card as it happens, so the card moves with it: a rest started (with what was
 * shown before), a tick, the end, a stop, and "Rest is over" taken away (each with what was shown).
 */
export type RestEvent =
  | { readonly kind: 'start'; readonly was: RestFace }
  | { readonly kind: 'tick'; readonly now: number }
  | { readonly kind: 'end' }
  | { readonly kind: 'stop'; readonly was: RestFace }
  | { readonly kind: 'clear'; readonly was: RestFace };

/**
 * The rest between sets (UI plan R7.3, §5 M0 "The rest on the plate"; plan §4 `RestTimer`, M2), which
 * outlives the workout player: leaving the player no longer ends a rest. It counts from the clock, not
 * from ticks, so a locked phone or a throttled tab still ends on time, and ticks again when the app is
 * shown again. At zero it buzzes where the phone can and plays two short beeps where the ✓ tap that
 * started it allowed sound (an iPhone keeps them silent on the silent switch), and "Rest is over"
 * stays for six seconds. Words are the card's in the player and the dock's elsewhere: whichever is on
 * screen when the rest ends says it, once. +15 s and Skip are the card's.
 *
 * Only Skip, Finish, Discard, a space switch, a sign-out and an ended session end a rest early, all
 * silently; the last three are the clock's own (its `TenantAsyncScope`). While a rest runs and no card
 * is on screen it keeps the screen on with a wake lock of its own; the player keeps its own lock for
 * the workout in progress. It tells the day's store the end time, the workout and the exercise, so
 * the dock counts down without importing it. Provided in root, it loads with the player's file: only
 * the player and its card import it, so the first download does not grow.
 */
@Injectable({ providedIn: 'root' })
export class RestClock {
  private readonly document = inject(DOCUMENT);
  private readonly days = inject(ClientDayStore);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly tone = new EndTone();
  private readonly untilState = signal<number | null>(null);
  private readonly totalState = signal(0);
  private readonly nowState = signal(Date.now());
  private readonly overState = signal(false);
  private readonly listeners = new Set<(event: RestEvent) => void>();
  /** What the day's store was told: kept through "Rest is over", so the dock can tell an end from a stop. */
  private told: PlateRest | null = null;
  private ticks: ReturnType<typeof setInterval> | null = null;
  private overNote: ReturnType<typeof setTimeout> | null = null;
  /** Rest cards on screen: the player's. While none is, a running rest keeps the screen on itself. */
  private cards = 0;
  private screen: WakeLockSentinel | null = null;
  private screenPending = false;

  /** When the rest ends, in the device's milliseconds; null when none runs. */
  readonly endsAt = this.untilState.asReadonly();
  readonly total = this.totalState.asReadonly();
  /** "Rest is over" is showing: for six seconds after a rest ran out. */
  readonly over = this.overState.asReadonly();
  /** Whole seconds left, rounded up; 0 when no rest runs. */
  readonly remaining = computed(() => {
    const until = this.untilState();
    return until === null ? 0 : Math.max(0, Math.ceil((until - this.nowState()) / 1000));
  });

  constructor() {
    // Another coaching space, a sign-out or an ended session: the rest ends with no buzz, tone or word.
    this.scope.onReset(() => this.stop());
    inject(DestroyRef).onDestroy(() => {
      this.clearTimers();
      this.releaseScreen();
      this.tone.close();
      this.listeners.clear();
    });
  }

  /** Call inside the tap that may start a rest: browsers play a later tone only once a tap allowed it. */
  prepareSound(): void {
    this.tone.prepare();
  }

  /** Starts a rest of `seconds` for `owner`, replacing any rest or "Rest is over". */
  start(seconds: number, owner: RestOwner): void {
    if (!(seconds > 0)) return;
    const was = this.face();
    this.clearTimers();
    this.overState.set(false);
    const now = Date.now();
    this.nowState.set(now);
    this.totalState.set(seconds);
    this.untilState.set(now + seconds * 1000);
    this.ticks = setInterval(() => this.tick(), TICK_MS);
    this.document.addEventListener('visibilitychange', this.onVisibility);
    this.tell({ endsAt: now + seconds * 1000, total: seconds, ...owner });
    this.holdScreen();
    this.emit({ kind: 'start', was });
  }

  /** +15 s on the rest in progress. */
  add(): void {
    const until = this.untilState();
    if (until === null) return;
    this.untilState.set(until + 15_000);
    this.totalState.update((total) => total + 15);
    if (this.told) this.tell({ ...this.told, endsAt: until + 15_000, total: this.totalState() });
  }

  /**
   * The player shows another exercise: a rest of that workout now belongs to it, so the plate opens
   * the player where it was left.
   */
  showing(sessionId: string, exercise: string | null): void {
    untracked(() => {
      const told = this.told;
      if (told === null || told.sessionId !== sessionId || told.exercise === exercise) return;
      this.tell({ ...told, exercise });
    });
  }

  /** Ends a rest, or takes "Rest is over" away, without a word: Skip, Finish, Discard, another space. */
  stop(): void {
    const was = this.face();
    const shown = this.untilState() !== null || this.overState();
    this.clearTimers();
    this.tone.rest();
    this.untilState.set(null);
    this.overState.set(false);
    this.tell(null);
    this.releaseScreen();
    if (shown) this.emit({ kind: 'stop', was });
  }

  /** Takes "Rest is over" away: Dismiss, or six seconds after the end. */
  dismiss(): void {
    if (this.overNote) clearTimeout(this.overNote);
    this.overNote = null;
    if (!this.overState()) return;
    const was = this.face();
    this.overState.set(false);
    this.tell(null);
    this.emit({ kind: 'clear', was });
  }

  /** A rest card is on screen until the returned function is called. */
  attach(): () => void {
    this.cards += 1;
    this.releaseScreen();
    let attached = true;
    return () => {
      if (!attached) return;
      attached = false;
      this.cards -= 1;
      this.holdScreen();
    };
  }

  /** Hears what happens to the rest until the returned function is called. */
  listen(listener: (event: RestEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private face(): RestFace {
    return { remaining: this.remaining(), total: this.totalState(), over: this.overState() };
  }

  private tick(): void {
    const now = Date.now();
    this.nowState.set(now);
    const until = this.untilState();
    if (until === null) return;
    if (now >= until) {
      this.finish(now - until);
      return;
    }
    this.emit({ kind: 'tick', now });
  }

  private readonly onVisibility = (): void => {
    if (this.document.visibilityState !== 'visible') return;
    this.tick();
    // A phone that hid the page let the screen's lock go.
    this.holdScreen();
  };

  private finish(lateBy: number): void {
    this.clearTimers();
    this.untilState.set(null);
    this.overState.set(true);
    this.releaseScreen();
    if (lateBy < LATE_END_MS) {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(BUZZ);
      this.tone.play();
    } else {
      this.tone.rest();
    }
    // The store keeps the rest through "Rest is over": the dock tells a rest that ran out from a stop.
    this.overNote = setTimeout(() => this.dismiss(), OVER_NOTE_MS);
    this.emit({ kind: 'end' });
  }

  private tell(rest: PlateRest | null): void {
    this.told = rest;
    this.days.resting(rest);
  }

  private emit(event: RestEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  private clearTimers(): void {
    if (this.ticks) clearInterval(this.ticks);
    this.ticks = null;
    if (this.overNote) clearTimeout(this.overNote);
    this.overNote = null;
    this.document.removeEventListener('visibilitychange', this.onVisibility);
  }

  /** Keeps the screen on while a rest runs and no card is on screen; one ask at a time. */
  private holdScreen(): void {
    if (this.cards > 0 || this.untilState() === null || this.screenPending) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    if (this.screen && !this.screen.released) return;
    this.screenPending = true;
    navigator.wakeLock.request('screen').then(
      (lock) => {
        this.screenPending = false;
        // The rest ended, or the player opened, while the ask was out.
        if (this.cards > 0 || this.untilState() === null) {
          void lock.release();
          return;
        }
        this.screen = lock;
      },
      () => {
        // The rest goes on when the browser or the device refuses Wake Lock.
        this.screenPending = false;
      },
    );
  }

  private releaseScreen(): void {
    void this.screen?.release().catch(() => undefined);
    this.screen = null;
  }
}

type AudioContextClass = typeof AudioContext;

/**
 * Two short beeps through Web Audio, best effort: no tone where the browser has no Web Audio or has
 * not been allowed to play. The context only runs between the tap that prepares it and the tone.
 */
class EndTone {
  private context: AudioContext | null = null;

  prepare(): void {
    const Context =
      globalThis.AudioContext ??
      (globalThis as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
    if (!Context) return;
    try {
      this.context ??= new Context();
      if (this.context.state !== 'running') void this.context.resume().catch(() => undefined);
    } catch {
      this.context = null;
    }
  }

  play(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    try {
      const start = context.currentTime;
      for (const offset of [0, 0.22]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, start + offset);
        gain.gain.exponentialRampToValueAtTime(0.3, start + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.16);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start + offset);
        oscillator.stop(start + offset + 0.18);
      }
    } catch {
      // A tone is a courtesy; the screen and the screen reader already said it.
    }
    setTimeout(() => this.rest(), 600);
  }

  /** Lets the audio hardware sleep until the next tap prepares it again. */
  rest(): void {
    if (this.context?.state === 'running') void this.context.suspend().catch(() => undefined);
  }

  close(): void {
    void this.context?.close().catch(() => undefined);
    this.context = null;
  }
}
