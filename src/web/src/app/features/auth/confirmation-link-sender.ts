import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { ConfirmationLinkRequest, EmailActionResponse } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';

/** How long the button rests after a link was asked for: the server sends one every two minutes at most. */
export const CONFIRMATION_LINK_REST_MS = 60_000;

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
 * address, since the server tells nobody whether an account waits. After an answer the button rests a minute.
 * Created inside a component, whose end clears the rest.
 */
export class ConfirmationLinkSender {
  private readonly api = inject(ConfirmationLinkApi);
  private readonly csrf = inject(CsrfService);
  private readonly destroyRef = inject(DestroyRef);
  private rest: ReturnType<typeof setTimeout> | null = null;

  readonly sending = signal(false);
  readonly resting = signal(false);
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

  private startResting(): void {
    this.stopResting();
    this.resting.set(true);
    this.rest = setTimeout(() => {
      this.rest = null;
      this.resting.set(false);
    }, CONFIRMATION_LINK_REST_MS);
  }

  private stopResting(): void {
    if (this.rest !== null) clearTimeout(this.rest);
    this.rest = null;
  }
}
