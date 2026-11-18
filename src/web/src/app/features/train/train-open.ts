import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { TraineeSignUpStatusView } from '../../core/api/generated';

/**
 * Whether TB Gym's own sign-up is anything but closed (trainee fix plan T4, D7): the homepage's foot and
 * sign-in link to `/train` only then. Both are rendered at build time, so they ask once the app is live
 * in the browser, never while building. One request per page load at most, and any failure reads as
 * closed, so nothing is offered. A read of its own: `TrainApi` would bring the page's models into both
 * pages, and `ApiClient` is in every page's first download.
 */
@Injectable({ providedIn: 'root' })
export class TrainSignUpOpen {
  private readonly http = inject(HttpClient);
  private answer: Promise<boolean> | null = null;

  read(): Promise<boolean> {
    this.answer ??= firstValueFrom(
      this.http.get<Pick<TraineeSignUpStatusView, 'status'> | null>('/api/auth/register/trainee'),
    ).then(
      (view) => (view?.status ?? 'Closed') !== 'Closed',
      () => false,
    );
    return this.answer;
  }
}
