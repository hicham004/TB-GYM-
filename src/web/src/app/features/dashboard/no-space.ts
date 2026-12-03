import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { ButtonLink } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { TrainApi } from '../train/train-api';
import { houseMembership, type TrainSignUp } from '../train/train.models';
import { TraineeWaiting } from './trainee-waiting';

/**
 * Today for an account with no coaching space (trainee fix plan T1b). It reads TB Gym's sign-up first: a
 * person whose confirmed sign-up waits for a place gets the waiting screen; anyone else, or a read that
 * fails, gets N9's "You are not part of a coaching space right now" as before. Loaded only for such an
 * account (the dashboard defers it), so Today's own download carries none of it.
 *
 * While TB Gym's sign-up is open or full, that screen also offers Train with TB Gym (trainee fix plan
 * CX03b2); while it is closed, or its read failed, it names no way in but a coach's invitation.
 */
@Component({
  selector: 'app-no-space',
  imports: [ButtonLink, EmptyState, RouterLink, TraineeWaiting],
  templateUrl: './no-space.html',
  styles: `
    .no-space-links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
      justify-content: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoSpace {
  private readonly api = inject(TrainApi);
  private readonly tenants = inject(TenantStore);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private reading = false;

  protected readonly auth = inject(AuthStore);
  protected readonly state = signal<'reading' | 'waiting' | 'none'>('reading');
  protected readonly signUp = signal<TrainSignUp | null>(null);
  protected readonly readAt = signal(0);
  protected readonly platformAdmin = computed(
    () => this.auth.user()?.roles?.includes('PlatformAdmin') === true,
  );
  /** TB Gym takes sign-ups (Full still lets a person sign up and wait); a failed read reads as closed. */
  protected readonly trainOpen = computed(() => {
    const signUp = this.signUp();
    return signUp !== null && signUp.status !== 'Closed';
  });
  // Two whole sentences, not one with a part added, so each translates as one.
  protected readonly description = computed(() =>
    this.trainOpen()
      ? $localize`Your TB Gym account still works, but it is not linked to any coaching space. This happens after you leave, or when your coaching ends. To join a coaching space again, ask its coach for a new invitation. No coach? Train with TB Gym, free.`
      : $localize`Your TB Gym account still works, but it is not linked to any coaching space. This happens after you leave, or when your coaching ends. To join a coaching space again, ask its coach for a new invitation.`,
  );

  constructor() {
    // Back on the tab after a while: TB Gym may have let the person in, or sign-up changed.
    const visible = () => {
      if (this.document.visibilityState === 'visible') void this.refresh();
    };
    this.document.addEventListener('visibilitychange', visible);
    this.destroyRef.onDestroy(() => this.document.removeEventListener('visibilitychange', visible));
    void this.read();
  }

  /** The place was given: the memberships are read again and Today opens in TB Gym's space. */
  protected async openTheHouse(): Promise<void> {
    const account = this.auth.user()?.id;
    if (!this.sameSession(account)) return;
    try {
      await this.tenants.load();
    } catch {
      // The next read, or a reload, finds the membership.
      return;
    }
    if (!this.sameSession(account)) return;
    const house = houseMembership(this.tenants.memberships());
    if (house) this.tenants.select(house.tenantId);
  }

  /** Reads where the sign-up stands; a later read that fails keeps what is on screen. */
  protected async read(): Promise<void> {
    const account = this.auth.user()?.id;
    if (this.reading || !this.sameSession(account)) return;
    this.reading = true;
    try {
      const signUp = await firstValueFrom(this.api.status());
      if (!this.sameSession(account)) return;
      this.signUp.set(signUp);
      this.readAt.set(Date.now());
      if (signUp.caller === 'Joined') {
        await this.openTheHouse();
        if (!this.destroyRef.destroyed) this.state.set('none');
        return;
      }
      this.state.set(signUp.caller === 'Waiting' ? 'waiting' : 'none');
    } catch {
      if (!this.destroyRef.destroyed && this.state() === 'reading') this.state.set('none');
    } finally {
      this.reading = false;
    }
  }

  /** The memberships first, since a place can be given while sign-up has closed again; then the sign-up. */
  private async refresh(): Promise<void> {
    const account = this.auth.user()?.id;
    if (this.reading || !this.sameSession(account)) return;
    try {
      await this.tenants.load();
    } catch {
      // The sign-up read below still says where things stand.
    }
    if (!this.sameSession(account) || this.tenants.memberships().length > 0) return;
    await this.read();
  }

  /**
   * Still on screen for the account it was drawn for: a read that comes back after signing out (the cookie
   * is still sent until the server's answer drops it) or after another account signed in changes nothing.
   */
  private sameSession(account: string | undefined): boolean {
    return (
      !this.destroyRef.destroyed &&
      account !== undefined &&
      this.auth.user()?.id === account &&
      !this.auth.ended()
    );
  }
}
