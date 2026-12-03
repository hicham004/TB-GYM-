import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ConfirmationLinkRequest, EmailActionResponse } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';

/**
 * How long the button rests after a link was asked for: the server sends one every two minutes at most, the form's own
 * first link included (CLI-025), so a tap sooner would send nothing.
 */
export const CONFIRMATION_LINK_REST_MS = 120_000;

/** The time left of a rest, as the button shows it: "1:42" (CX07b). */
export function restClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * `POST /api/auth/confirmation-link` (trainee fix plan T1a): anonymous, and the same 202 answer whoever is
 * named, so it says nothing about an account. Kept out of `ApiClient`, which is in every page's first download.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmationLinkApi {
  private readonly http = inject(HttpClient);

  request(request: ConfirmationLinkRequest): Observable<EmailActionResponse> {
    return this.http.post<EmailActionResponse>('/api/auth/confirmation-link', request);
  }
}

/** What the answer line says once a link was asked for. */
export interface ConfirmationLinkAnswer {
  readonly kind: 'sent' | 'email-off' | 'failed';
  readonly text: string;
}

/**
 * Asks for a new confirmation link (trainee fix plan T1b) and keeps its one answer: the same sentence for every
 * address, since the server tells nobody whether an account waits. After an answer the button rests two minutes, the
 * server's spacing, and counts them down (CX07b); a page that has just sent the first link rests it from the start.
 * Created inside a component, whose end clears the rest.
 */
export class ConfirmationLinkSender {
  private readonly api = inject(ConfirmationLinkApi);
  private readonly csrf = inject(CsrfService);
  private readonly destroyRef = inject(DestroyRef);
  private tick: ReturnType<typeof setInterval> | null = null;
  private restEndsAt = 0;

  readonly sending = signal(false);
  readonly resting = signal(false);
  /** Whole seconds left of the rest, for the button's clock; 0 while it does not rest. */
  readonly secondsLeft = signal(0);
  /**
   * The time left while the button rests, shown after its label: " in 1:42" (CX07b); null once it may be pressed.
   * A page hides it from screen readers, which hear that the button is unavailable instead of a number each second.
   */
  readonly clock = computed(() => {
    if (!this.resting()) return null;
    const time = restClock(this.secondsLeft());
    return $localize`:The time left before a resend button may be pressed, after its label, in minutes and seconds:in ${time}:time:`;
  });
  readonly answer = signal<ConfirmationLinkAnswer | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => this.stopResting());
  }

  /** The component that holds it is gone: an answer that comes back afterwards changes nothing. */
  get destroyed(): boolean {
    return this.destroyRef.destroyed;
  }

  /** Sends one request; true when the server answered (the line then says so), false when it failed. */
  async send(request: ConfirmationLinkRequest): Promise<boolean> {
    if (this.sending() || this.resting()) return false;
    this.sending.set(true);
    try {
      await this.csrf.refresh();
      const response = await firstValueFrom(this.api.request(request));
      if (this.destroyed) return true;
      this.answer.set(
        response.emailAvailable
          ? {
              kind: 'sent',
              text: $localize`If that account is still waiting to be confirmed, a new link is on its way. It works for one day.`,
            }
          : {
              kind: 'email-off',
              text: $localize`Email is off on this server, so no confirmation link can be sent.`,
            },
      );
      this.startResting();
      return true;
    } catch (error) {
      if (this.destroyed) return false;
      this.answer.set({
        kind: 'failed',
        text: apiErrorMessage(error, $localize`The link couldn’t be sent. Try again.`),
      });
      return false;
    } finally {
      this.sending.set(false);
    }
  }

  /**
   * The page has just sent the first link (the trainee's and the coach's "Check your email"): the server sends no
   * other for two minutes, so the button rests from now, as after an answer.
   */
  restFromNow(): void {
    if (!this.destroyed) this.startResting();
  }

  private startResting(): void {
    this.stopResting();
    this.restEndsAt = Date.now() + CONFIRMATION_LINK_REST_MS;
    this.resting.set(true);
    this.count();
    // Read from the clock each second, so a phone that slept through the rest wakes to the right time.
    this.tick = setInterval(() => this.count(), 1_000);
  }

  private count(): void {
    const left = Math.max(0, Math.ceil((this.restEndsAt - Date.now()) / 1_000));
    this.secondsLeft.set(left);
    if (left > 0) return;
    this.stopResting();
    this.resting.set(false);
  }

  private stopResting(): void {
    if (this.tick !== null) clearInterval(this.tick);
    this.tick = null;
  }
}
