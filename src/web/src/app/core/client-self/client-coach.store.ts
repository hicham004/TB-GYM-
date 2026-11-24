import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../api/api-client';
import type { OwnCoachView } from '../api/generated';
import { TenantAsyncScope } from '../tenancy/tenant-async-scope';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';

/**
 * What the client's coach read said: a coach (`named`), none for now or not theirs to know (`none`:
 * a 404, which Today and Me read as waiting for a coach, or a 403), or a failure (`failed`), which is
 * not kept, so the next asker reads again.
 */
export type ClientCoachStatus = 'idle' | 'loading' | 'named' | 'none' | 'failed';

/** How long the app must have been away before coming back into view reads the coach again. */
export const COACH_REREAD_AFTER_MS = 60_000;

/**
 * The signed-in client's own coach in the open coaching space (`GET /api/client-profile/me/coach`),
 * read once and shared by every client page that names the coach and by the dock's coach place (UI
 * plan R7.1c, audit A13b: one coach read a page). Whoever asks gets the kept answer, or the read in
 * flight, and the read rejects as the request did, so a page keeps its own reading of a 404. A failure
 * other than a 404 or a 403 is not kept. It is read again only after a change of coaching space or
 * session (it is then forgotten in the same turn), when the app comes back into view after a minute
 * away, or when a page's Try again asks (`refresh()`). Pages ask whatever the plan says about
 * Messaging; the dock asks only once Messaging is open to the client and the profile is not a trainee
 * who trains on their own. Nothing is kept on the device. Imported only from lazy files.
 */
@Injectable({ providedIn: 'root' })
export class ClientCoachStore {
  private readonly api = inject(ApiClient);
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly document = inject(DOCUMENT);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly coachState = signal<OwnCoachView | null>(null);
  private readonly statusState = signal<ClientCoachStatus>('idle');
  /** The space and session the answer below belongs to. */
  private key: string | null = null;
  private kept: { coach: OwnCoachView } | { error: unknown } | null = null;
  private pending: Promise<OwnCoachView> | null = null;
  private request = 0;
  private readAt = 0;

  /** The coach the last kept answer named, or null. */
  readonly coach = this.coachState.asReadonly();
  readonly status = this.statusState.asReadonly();

  constructor() {
    this.scope.onReset(() => this.clear());
    const view = this.document.defaultView;
    const shown = () => {
      if (this.document.visibilityState !== 'visible' || this.kept === null) return;
      if (Date.now() - this.readAt < COACH_REREAD_AFTER_MS) return;
      void this.refresh().catch(() => undefined);
    };
    this.document.addEventListener('visibilitychange', shown);
    view?.addEventListener('pageshow', shown);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', shown);
      view?.removeEventListener('pageshow', shown);
    });
  }

  /** The coach: the kept answer, or the read in flight. Rejects as the read did. */
  read(): Promise<OwnCoachView> {
    return untracked(() => {
      this.follow();
      if (this.key === null) return Promise.reject(new Error('No coaching space is open.'));
      const kept = this.kept;
      if (kept !== null) {
        return 'coach' in kept ? Promise.resolve(kept.coach) : Promise.reject(kept.error);
      }
      return this.pending ?? this.fetch();
    });
  }

  /** Reads it again: a page's Try again, or the app back in view after a minute away. */
  refresh(): Promise<OwnCoachView> {
    return untracked(() => {
      this.follow();
      if (this.key === null) return Promise.reject(new Error('No coaching space is open.'));
      return this.pending ?? this.fetch();
    });
  }

  private fetch(): Promise<OwnCoachView> {
    const request = ++this.request;
    if (this.kept === null) this.statusState.set('loading');
    const pending = (async () => {
      try {
        const coach = await firstValueFrom(this.api.getOwnCoach());
        if (this.request === request) {
          this.kept = { coach };
          this.readAt = Date.now();
          this.coachState.set(coach);
          this.statusState.set('named');
        }
        return coach;
      } catch (error) {
        if (this.request === request) {
          const answered =
            error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
          if (answered) {
            this.kept = { error };
            this.readAt = Date.now();
            this.coachState.set(null);
            this.statusState.set('none');
          } else if (this.kept === null) {
            this.statusState.set('failed');
          }
        }
        throw error;
      } finally {
        if (this.request === request) this.pending = null;
      }
    })();
    this.pending = pending;
    // A page that never waits for it must not leave an unhandled rejection behind.
    pending.catch(() => undefined);
    return pending;
  }

  /** Forgets an answer kept for another space or session, whichever reset ran first. */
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
    this.key = null;
    this.kept = null;
    this.pending = null;
    this.coachState.set(null);
    this.statusState.set('idle');
  }
}
