import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { TenantAsyncScope } from '../tenancy/tenant-async-scope';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import {
  coachDayOf,
  FAILED_POLL_MS,
  IDLE_AFTER_MS,
  IDLE_POLL_MS,
  POLL_MS,
  type CoachDay,
} from './coach-day.models';

/** `failed`: the day could not be read and nothing is kept; the plate is then bare (§5 C0, "The coach's plate"). */
export type CoachDayStatus = 'idle' | 'loading' | 'known' | 'failed';

/** Shown again more than a minute after the last read, the store reads again. */
export const COACH_DAY_REREAD_AFTER_MS = 60_000;
/**
 * A navigation that ends more than this long after the last read reads again, so a review or a reply made on another
 * page shows on the plate within half a minute.
 */
export const COACH_DAY_NAVIGATION_MS = 30_000;

/**
 * The coach's day in one place (UI plan R9.2a, §5 C0 "The coach's day in one place"), per coaching space and session:
 * what Coach Today counts, the clients who need the coach, the queue's first row and the check-ins waiting for review.
 * On Today the page hands over what it drew, in the frame it is drawn, and the store reads nothing. On any other page,
 * once something asks (`visit`, the plate from R9.2b), the store reads `GET /api/coach-today` itself and maps it with
 * Today's own functions whenever no known day is kept, then again by Today's quiet rules (shown again more than a
 * minute after the last read, and Today's live beat while shown) and when a navigation ends more than 30 seconds after
 * the last read. Forgotten in the turn the space or the session changes, a late reply dropped, nothing kept on the
 * device. Imported only from lazy files.
 */
@Injectable({ providedIn: 'root' })
export class CoachDayStore {
  private readonly api = inject(ApiClient);
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly document = inject(DOCUMENT);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly dayState = signal<CoachDay | null>(null);
  private readonly statusState = signal<CoachDayStatus>('idle');
  private key: string | null = null;
  private request = 0;
  /** The request of a read of the store's own still out, or 0. */
  private outstanding = 0;
  private readAt = 0;
  private onToday = false;
  /** Something has asked for the day: until then the store makes no request of its own. */
  private asked = false;
  /** The last quiet read failed while a day was kept, so the next comes on the failed beat. */
  private quietFailed = false;
  /** The last input; fifteen quiet minutes slow the beat to one a minute, as on Today (W6). */
  private lastActivity = Date.now();
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly day = this.dayState.asReadonly();
  readonly status = this.statusState.asReadonly();

  constructor() {
    this.scope.onReset(() => this.clear());
    const document = this.document;
    const view = document.defaultView;
    const shown = () => {
      if (!this.visible()) {
        this.stopTimer();
        return;
      }
      this.lastActivity = Date.now();
      if (Date.now() - this.readAt > COACH_DAY_REREAD_AFTER_MS) this.quietRead();
      else if (this.timer === null) this.schedule();
    };
    const restored = (event: Event) => {
      if ((event as PageTransitionEvent).persisted) shown();
    };
    const input = () => {
      this.lastActivity = Date.now();
    };
    document.addEventListener('visibilitychange', shown);
    view?.addEventListener('pageshow', restored);
    document.addEventListener('pointerdown', input, { passive: true });
    document.addEventListener('keydown', input, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', shown);
      view?.removeEventListener('pageshow', restored);
      document.removeEventListener('pointerdown', input);
      document.removeEventListener('keydown', input);
      this.stopTimer();
    });
  }

  /**
   * Something that shows the day (the coach's plate, from R9.2b) tells the store which page is open, once a navigation
   * has ended. On Today the store never reads; elsewhere it reads when no known day is kept, or when the last read is
   * more than 30 seconds old, and never over a read of its own still out.
   */
  visit(todayIsThePage: boolean): void {
    untracked(() => {
      this.follow();
      this.onToday = todayIsThePage;
      this.asked = true;
      if (todayIsThePage) {
        this.stopTimer();
        return;
      }
      if (this.key === null || this.reading()) return;
      if (this.statusState() !== 'known' || Date.now() - this.readAt > COACH_DAY_NAVIGATION_MS) {
        void this.read();
      } else if (this.timer === null) {
        this.schedule();
      }
    });
  }

  /**
   * Today hands over what it drew, in the frame it is drawn: from then on the plate and the page cannot differ. A read
   * of the store's own still out is dropped.
   */
  fromToday(day: CoachDay): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      ++this.request;
      this.quietFailed = false;
      this.keep(day);
    });
  }

  /** Today could not read the day: nothing is known, and the plate is bare. */
  todayCouldNotRead(): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      ++this.request;
      this.stopTimer();
      this.dayState.set(null);
      this.statusState.set('failed');
    });
  }

  private keep(day: CoachDay): void {
    this.readAt = Date.now();
    this.dayState.set(day);
    this.statusState.set('known');
    this.schedule();
  }

  private reading(): boolean {
    return this.outstanding !== 0 && this.outstanding === this.request;
  }

  private quietRead(): void {
    if (!this.asked || this.onToday || this.key === null || !this.visible()) return;
    if (this.statusState() !== 'known' || this.reading()) return;
    void this.read();
  }

  private async read(): Promise<void> {
    const request = ++this.request;
    this.outstanding = request;
    this.stopTimer();
    if (this.statusState() !== 'known') this.statusState.set('loading');
    try {
      const view = await firstValueFrom(this.api.getCoachToday());
      if (this.request !== request) return;
      this.outstanding = 0;
      this.quietFailed = false;
      this.keep(coachDayOf(view));
    } catch {
      if (this.request !== request) return;
      this.outstanding = 0;
      if (this.dayState() === null) {
        // Remembered until someone asks again: no beat retries a day never known.
        this.statusState.set('failed');
        return;
      }
      // A failed quiet read keeps what is shown, as Today keeps its view.
      this.quietFailed = true;
      this.schedule();
    }
  }

  /** The next quiet read after Today's beat (W6): only off Today, once asked, with a day kept and the tab in view. */
  private schedule(): void {
    this.stopTimer();
    if (!this.asked || this.onToday || this.key === null || !this.visible()) return;
    if (this.statusState() !== 'known') return;
    const view = this.document.defaultView;
    if (!view) return;
    this.timer = view.setTimeout(() => {
      this.timer = null;
      this.quietRead();
    }, this.beat());
  }

  private beat(): number {
    if (this.quietFailed) return FAILED_POLL_MS;
    return Date.now() - this.lastActivity >= IDLE_AFTER_MS ? IDLE_POLL_MS : POLL_MS;
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      this.document.defaultView?.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private visible(): boolean {
    return this.document.visibilityState !== 'hidden';
  }

  /** Forgets a day kept for another space or session, whichever reset ran first. */
  private follow(): void {
    const tenant = this.tenants.selectedTenantId();
    const key = tenant === null ? null : `${tenant}|${this.context.epoch()}`;
    if (key !== this.key) {
      this.clear();
      this.key = key;
    }
  }

  private clear(): void {
    ++this.request;
    this.outstanding = 0;
    this.key = null;
    this.onToday = false;
    this.asked = false;
    this.quietFailed = false;
    this.readAt = 0;
    this.stopTimer();
    this.dayState.set(null);
    this.statusState.set('idle');
  }
}
