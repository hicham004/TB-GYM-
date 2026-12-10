import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Motion, type Stop } from '../../core/motion/motion';
import { RestClock, type RestEvent, type RestFace } from './rest-clock';
import {
  DRIFT_MS,
  PULSE_FROM_MS,
  pulseCard,
  ringOffset,
  slideIn,
  slideOut,
  sweepRing,
  type Sweep,
} from './rest-moment';

/** The rest card's height and its gap to the window's foot while it shows; the player keeps it clear. */
export const REST_CARD_ROOM = '--tb-rest-card-room';

/**
 * The workout player's rest card (plan §4 `RestTimer`, M2). The rest itself is the clock's
 * (rest-clock.ts, UI plan R7.3), which outlives the player: the card draws from it, picks a running
 * rest up when the player opens, and hands +15 s, Skip and Dismiss to it. It says "Rest is over" to a
 * screen reader only when the rest ran out while it was on screen; elsewhere the dock says it. While
 * the card is up, focus never scrolls a control underneath it (WCAG 2.4.11).
 *
 * Its motion (docs/MOTION-PLAN-2026-11.md, W5, rest-moment.ts): the card slides in and out, the
 * ring drains in one sweep that the clock corrects, and the card pulses through the last three
 * seconds; a leaving card keeps what it showed until its slide has ended, and takes no tap. With
 * reduced motion or the switch on the card is in place and the ring steps.
 */
@Component({
  selector: 'app-rest-timer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="tb-visually-hidden" aria-live="polite" aria-atomic="true">{{ announcement() }}</p>
    @if (remaining() > 0) {
      <div
        #running
        class="rest"
        [class.leaving]="leaving()"
        role="timer"
        aria-label="Rest timer"
        i18n-aria-label
      >
        <svg viewBox="0 0 60 60" width="60" height="60" aria-hidden="true">
          <circle class="track" cx="30" cy="30" r="25" />
          <circle
            #fill
            class="fill"
            cx="30"
            cy="30"
            r="25"
            transform="rotate(-90 30 30)"
            [attr.stroke-dashoffset]="ring()"
          />
        </svg>
        <div class="time">
          <small i18n>Rest</small><strong>{{ clock() }}</strong>
        </div>
        <div class="actions">
          <button type="button" (click)="add()" i18n>+15 s</button>
          <button type="button" (click)="skip()" i18n>Skip</button>
        </div>
      </div>
    } @else if (over()) {
      <div #overCard class="rest over" [class.leaving]="leaving()">
        <div class="time">
          <strong i18n>Rest is over</strong><small i18n>Next set when you’re ready.</small>
        </div>
        <button type="button" (click)="dismiss()" i18n>Dismiss</button>
      </div>
    }
  `,
  styles: `
    .rest {
      align-items: center;
      background: var(--tb-brand-strong);
      border-radius: 1.25rem;
      box-shadow: 0 1rem 2rem #0007;
      box-sizing: border-box;
      color: #fff;
      display: flex;
      /* Once enlarged text no longer fits the buttons beside the clock (from about 112% on a 360 px
         phone) they take a line of their own, never one over the clock; the room at the foot follows. */
      flex-wrap: wrap;
      gap: 0.8rem;
      inset-block-end: calc(var(--tb-client-tabs-block-size, env(safe-area-inset-bottom)) + 1rem);
      inset-inline: 1rem;
      margin-inline: auto;
      max-inline-size: 36rem;
      padding: 0.8rem;
      position: fixed;
      z-index: 21;
    }
    .leaving {
      pointer-events: none;
    }
    .time {
      display: grid;
      min-inline-size: 0;
    }
    strong {
      font-size: 1.6rem;
      font-variant-numeric: tabular-nums;
    }
    .over strong {
      font-size: 1.15rem;
    }
    small {
      color: #c9d6cd;
    }
    .track,
    .fill {
      fill: none;
      stroke-width: 6;
    }
    .track {
      stroke: #ffffff33;
    }
    .fill {
      stroke: var(--tb-accent);
      stroke-dasharray: 157;
      stroke-linecap: round;
    }
    button {
      background: #ffffff1c;
      border: 0;
      border-radius: 0.75rem;
      color: inherit;
      cursor: pointer;
      font: inherit;
      font-weight: 650;
      min-block-size: 2.75rem;
      padding: 0.6rem 0.9rem;
      touch-action: manipulation;
      white-space: nowrap;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.8rem;
      justify-content: flex-end;
      margin-inline-start: auto;
    }
    .over button {
      margin-inline-start: auto;
    }
    button:focus-visible {
      outline: 3px solid var(--tb-accent);
      outline-offset: 3px;
    }
    .over {
      background: var(--tb-accent);
      color: var(--tb-on-accent);
    }
    .over small {
      color: inherit;
    }
    .over button {
      background: #11201b1f;
    }
    .over button:focus-visible {
      outline-color: var(--tb-on-accent);
    }
    /* The running card slides in from rest-moment.ts; at zero the over card takes its place. */
    @media (prefers-reduced-motion: no-preference) {
      :host-context(html:not([data-tb-motion='off'])) .over {
        animation: rest-in 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes rest-in {
        from {
          opacity: 0;
          transform: translateY(1rem);
        }
      }
    }
    @media (forced-colors: active) {
      .rest {
        border: 1px solid CanvasText;
      }
    }
  `,
})
export class RestTimer {
  private readonly document = inject(DOCUMENT);
  private readonly root = this.document.documentElement;
  private readonly motion = inject(Motion);
  private readonly injector = inject(Injector);
  private readonly rests = inject(RestClock);
  private readonly running = viewChild<ElementRef<HTMLElement>>('running');
  private readonly fill = viewChild<ElementRef<SVGElement>>('fill');
  private readonly overCard = viewChild<ElementRef<HTMLElement>>('overCard');
  private sweep: Sweep | null = null;
  private pulse: Stop | null = null;
  private pulsed = false;
  /** Ends the slide out in flight; `flip` is what runs once the slide has ended. */
  private leaveEarly: Stop | null = null;
  private flip: (() => void) | null = null;
  /** The card's height plus its gap to the window's foot, in px, once measured; 0 before or without one. */
  private readonly room = signal(0);
  /** What a card on its way out keeps showing: the clock has already moved on. */
  private readonly kept = signal<RestFace | null>(null);
  private readonly face = computed<RestFace>(
    () =>
      this.kept() ?? {
        remaining: this.rests.remaining(),
        total: this.rests.total(),
        over: this.rests.over(),
      },
  );

  protected readonly over = computed(() => this.face().over);
  /** Said only when the rest ran out with this card on screen: once, never by the dock too. */
  protected readonly announcement = signal('');
  /** While a card slides out: it takes no tap, and keeps what it showed until the slide has ended. */
  protected readonly leaving = signal(false);
  protected readonly remaining = computed(() => this.face().remaining);
  protected readonly ring = computed(() => ringOffset(this.remaining(), this.face().total));
  protected readonly clock = computed(() => {
    const seconds = this.remaining();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  constructor() {
    const shown = computed(() => this.remaining() > 0 || this.over());
    effect(() => {
      // Room for the card at the foot of the page, so focus never lands underneath it; a card that
      // enlarged text has made taller asks for more, and the player's foot reads the same figure.
      const room = shown() ? this.room() : 0;
      this.root.style.scrollPaddingBlockEnd = !shown()
        ? ''
        : room > 0
          ? `max(8rem, ${room + 16}px)`
          : '8rem';
      if (room > 0) this.root.style.setProperty(REST_CARD_ROOM, `${room}px`);
      else this.root.style.removeProperty(REST_CARD_ROOM);
    });
    effect((onCleanup) => {
      const card = (this.running() ?? this.overCard())?.nativeElement;
      if (!card || typeof ResizeObserver === 'undefined') {
        this.room.set(0);
        return;
      }
      const view = this.document.defaultView;
      const observer = new ResizeObserver(() =>
        // The card's own height and its bottom inset, never its box: the slide and the pulse move it.
        this.room.set(
          card.offsetHeight + (parseFloat(view?.getComputedStyle(card).bottom ?? '') || 0),
        ),
      );
      observer.observe(card);
      onCleanup(() => observer.disconnect());
    });
    const detach = this.rests.attach();
    const unlisten = this.rests.listen((event) => this.hear(event));
    // A rest still running as the player opens: its card comes up, the ring where the clock says.
    if (this.rests.remaining() > 0) this.comeUp(false);
    inject(DestroyRef).onDestroy(() => {
      unlisten();
      detach();
      this.endMoves();
      this.leaveEarly?.();
      this.root.style.scrollPaddingBlockEnd = '';
      this.root.style.removeProperty(REST_CARD_ROOM);
    });
  }

  protected add(): void {
    this.rests.add();
    // The last seconds are further off again: the pulse may start afresh when they come.
    this.pulse?.();
    this.pulse = null;
    this.pulsed = false;
    this.resweep(Date.now());
  }

  protected skip(): void {
    this.rests.stop();
  }

  protected dismiss(): void {
    this.rests.dismiss();
  }

  private hear(event: RestEvent): void {
    switch (event.kind) {
      case 'start': {
        this.endMoves();
        // A running card on screen, even on its way out, takes the new rest over without sliding in.
        const showing = (this.kept() ?? event.was).remaining > 0;
        this.leaveEarly?.();
        this.leaveEarly = null;
        this.flip = null;
        this.leaving.set(false);
        this.kept.set(null);
        this.announcement.set('');
        this.comeUp(showing);
        return;
      }
      case 'tick':
        this.ticked(event.now);
        return;
      case 'end':
        this.endMoves();
        this.announcement.set($localize`Rest is over.`);
        return;
      case 'stop':
        this.leave(event.was, () => {
          this.endMoves();
          this.announcement.set('');
        });
        return;
      case 'clear':
        this.leave(event.was, () => this.announcement.set(''));
        return;
    }
  }

  /** The running card is drawn: it slides in unless one was already showing, and its ring sweeps. */
  private comeUp(showing: boolean): void {
    afterNextRender(
      () => {
        if (this.rests.endsAt() === null) return;
        if (!showing) slideIn(this.running()?.nativeElement, this.motion);
        this.resweep(Date.now());
      },
      { injector: this.injector },
    );
  }

  private ticked(now: number): void {
    const until = this.rests.endsAt();
    if (until === null || this.leaving()) return;
    // The document's timeline stopped meanwhile (a locked phone): the clock corrects the sweep.
    if (this.sweep && Math.abs(this.sweep.drift(now)) > DRIFT_MS) this.resweep(now);
    if (until - now <= PULSE_FROM_MS && !this.pulsed) {
      this.pulsed = true;
      this.pulse = pulseCard(this.running()?.nativeElement, this.motion);
    }
  }

  /** One sweep of the ring from where the clock says it is to empty, replacing the one running. */
  private resweep(now: number): void {
    this.sweep?.cancel();
    this.sweep = null;
    const until = this.rests.endsAt();
    if (until === null) return;
    this.sweep = sweepRing(
      this.fill()?.nativeElement,
      this.motion,
      until - now,
      this.rests.total() * 1000,
      now,
    );
  }

  /**
   * Slides the card on screen out, showing `was` until it has gone, then runs `flip`; at once without
   * motion. A second leave while one runs only replaces the flip.
   */
  private leave(was: RestFace, flip: () => void): void {
    if (this.leaveEarly) {
      this.flip = flip;
      return;
    }
    const card = this.running()?.nativeElement ?? this.overCard()?.nativeElement;
    this.kept.set(was);
    this.flip = flip;
    this.leaving.set(true);
    const done = () => {
      const pending = this.flip;
      this.flip = null;
      this.leaveEarly = null;
      this.leaving.set(false);
      this.kept.set(null);
      pending?.();
    };
    const early = slideOut(card, this.motion, done);
    // Without motion the slide has already ended and the flip has run.
    if (this.flip !== null) this.leaveEarly = early;
  }

  /** Ends the ring's sweep and the pulse; the template's binding shows the ring again. */
  private endMoves(): void {
    this.sweep?.cancel();
    this.sweep = null;
    this.pulse?.();
    this.pulse = null;
    this.pulsed = false;
  }
}
