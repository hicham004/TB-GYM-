import { computed, inject, Injectable, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../api/api-client';
import type { ClientSelfProfile } from '../api/api.models';
import { TenantAsyncScope } from '../tenancy/tenant-async-scope';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';

/**
 * Who reads a client's screen in the open space (trainee fix plan T3):
 * - `client`: a coach's client;
 * - `trainee`: a trainee of TB Gym's own space whom Max does not coach today (Free, Pro+);
 * - `max`: a trainee of TB Gym's own space whom Max coaches today, who keeps a client's words;
 * - `unknown`: not read yet, or the read failed. Words for it are true for anyone, never a coach's.
 */
export type ClientVoice = 'client' | 'trainee' | 'max' | 'unknown';

export type ClientSelfStatus = 'idle' | 'loading' | 'loaded' | 'failed';

/** The voice a profile gives. `coachedByTheHouse` alone never makes a coach's client a trainee. */
export function voiceOf(
  profile: Pick<ClientSelfProfile, 'selfDirected' | 'coachedByTheHouse'> | null,
): ClientVoice {
  if (profile === null) return 'unknown';
  if (profile.selfDirected !== true) return 'client';
  return profile.coachedByTheHouse === true ? 'max' : 'trainee';
}

/**
 * The signed-in client's own profile in the open space (`GET /api/client-profile/me`), the one place
 * that knows who reads a client's screen (T3). A screen arriving asks again with `refresh()`, so a Max
 * plan that starts or ends while the app stays open is seen at once; screens asking together share one
 * read, and `read()` gives the answer kept for words where a kept one is harmless. A read that fails is
 * remembered as failed until a screen asks again, so no screen guesses who reads it. A person who is
 * also a coach's client gets the voice of the space that is open: the answer is kept with its space and
 * session, and forgotten when either changes.
 *
 * Imported only from lazy client screens, so it stays out of the first download; staff never read it.
 */
@Injectable({ providedIn: 'root' })
export class ClientSelfStore {
  private readonly api = inject(ApiClient);
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly profileState = signal<ClientSelfProfile | null>(null);
  private readonly statusState = signal<ClientSelfStatus>('idle');
  /** The space and session the state above belongs to. */
  private key: string | null = null;
  private pending: Promise<ClientSelfProfile | null> | null = null;
  private request = 0;

  readonly profile = this.profileState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly voice = computed<ClientVoice>(() =>
    this.statusState() === 'loaded' ? voiceOf(this.profileState()) : 'unknown',
  );

  constructor() {
    this.scope.onReset(() => this.clear());
  }

  /**
   * The profile, read once for this space; null when it could not be read (the status says `failed`)
   * or when the space changed meanwhile. Callers wrap it in their own `owner.wait`.
   */
  read(): Promise<ClientSelfProfile | null> {
    // Untracked: a screen that asks from inside an effect must not come to depend on the store.
    return untracked(() => {
      this.follow();
      if (this.key === null) return Promise.resolve(null);
      if (this.statusState() === 'loaded') return Promise.resolve(this.profileState());
      return this.pending ?? this.fetch();
    });
  }

  /**
   * Reads it again: Try again after a failure, or an answer that may have changed since. `again` sends a new read
   * even while one is still out, for a screen that gave up waiting on it (the player's limit, CX05a): that read's
   * late answer is dropped.
   */
  refresh(again = false): Promise<ClientSelfProfile | null> {
    return untracked(() => {
      this.follow();
      if (this.key === null) return Promise.resolve(null);
      return (again ? null : this.pending) ?? this.fetch();
    });
  }

  /** A write's answer (the intake, onboarding) is the profile as it now stands. */
  accept(profile: ClientSelfProfile): void {
    untracked(() => {
      this.follow();
      if (this.key === null) return;
      // A read still on its way began before this write: its answer is older and is dropped.
      ++this.request;
      this.pending = null;
      this.profileState.set(profile);
      this.statusState.set('loaded');
    });
  }

  private fetch(): Promise<ClientSelfProfile | null> {
    const request = ++this.request;
    let settled = false;
    this.statusState.set('loading');
    const pending = this.scope.run(
      'self',
      async (owner) => {
        try {
          const profile = await owner.wait(firstValueFrom(this.api.getSelfProfile()));
          if (this.request !== request) return this.profileState();
          this.profileState.set(profile);
          this.statusState.set('loaded');
          return profile;
        } catch (error) {
          if (!owner.current) throw error;
          if (this.request !== request) return this.profileState();
          this.profileState.set(null);
          this.statusState.set('failed');
          return null;
        } finally {
          // A fake or a closed session can fail before the first await: nothing is left pending.
          settled = true;
          if (this.request === request) this.pending = null;
        }
      },
      null,
    );
    if (!settled && this.request === request) this.pending = pending;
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
    this.pending = null;
    this.profileState.set(null);
    this.statusState.set('idle');
  }
}
