import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { HouseCoachCardView } from '../api/generated';
import { TenantAsyncScope } from '../tenancy/tenant-async-scope';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import { type HouseCoach, toHouseCoach } from './house-coach';

/**
 * What the coach card read said: a card (`named`); none (`none`: the house names no coach yet, a 204, or the
 * card is not this account's to read, a 404 or a 403); or a failure (`failed`), which is not kept, so the next
 * asker reads again.
 */
export type HouseCoachStatus = 'idle' | 'loading' | 'named' | 'none' | 'failed';

const COACH_CARD = '/api/house/coach';

/**
 * TB Gym's coach card for the house's current client (`GET /api/house/coach`, trainee fix plan CX19c), read
 * once per coaching space and session and shared by the shelf and Membership. Whoever asks gets the kept
 * answer or the read in flight; a failure other than a 404 or a 403 is not kept. It is forgotten on a change
 * of space or session, in the same turn. Nothing is kept on the device. Called through `HttpClient`, not
 * `ApiClient`, and imported only from lazy files, so the first download does not carry it.
 */
@Injectable({ providedIn: 'root' })
export class HouseCoachStore {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly cardState = signal<HouseCoach | null>(null);
  private readonly statusState = signal<HouseCoachStatus>('idle');
  /** The space and session the answer below belongs to. */
  private key: string | null = null;
  private kept: { card: HouseCoach | null } | null = null;
  private pending: Promise<HouseCoach | null> | null = null;
  private request = 0;

  /** The coach the last kept answer named, or null. */
  readonly card = this.cardState.asReadonly();
  readonly status = this.statusState.asReadonly();

  constructor() {
    this.scope.onReset(() => this.clear());
  }

  /**
   * The card: the kept answer, or the read in flight. Resolves to null when there is none to show; rejects
   * only as a read that failed otherwise did.
   */
  read(): Promise<HouseCoach | null> {
    return untracked(() => {
      this.follow();
      if (this.key === null) return Promise.resolve(null);
      if (this.kept !== null) return Promise.resolve(this.kept.card);
      return this.pending ?? this.fetch();
    });
  }

  private fetch(): Promise<HouseCoach | null> {
    const request = ++this.request;
    this.statusState.set('loading');
    const pending = (async () => {
      try {
        const response = await firstValueFrom(
          this.http.get<HouseCoachCardView | null>(COACH_CARD, { observe: 'response' }),
        );
        const card = response.status === 204 ? null : toHouseCoach(response.body);
        this.keep(request, card);
        return card;
      } catch (error) {
        const answered =
          error instanceof HttpErrorResponse && (error.status === 404 || error.status === 403);
        if (answered) {
          this.keep(request, null);
          return null;
        }
        if (this.request === request) this.statusState.set('failed');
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

  private keep(request: number, card: HouseCoach | null): void {
    if (this.request !== request) return;
    this.kept = { card };
    this.cardState.set(card);
    this.statusState.set(card ? 'named' : 'none');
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
    this.cardState.set(null);
    this.statusState.set('idle');
  }
}
