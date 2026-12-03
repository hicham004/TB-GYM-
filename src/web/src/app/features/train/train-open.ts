import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { TraineeSignUpStatusView } from '../../core/api/generated';

/**
 * Whether TB Gym's own sign-up is anything but closed (trainee fix plan T4, D7): sign-in's last note
 * links to `/train` only then. Sign-in is rendered at build time, so it asks once the app is live in the
 * browser, never while building. One request per page load at most, and any failure reads as closed, so
 * nothing is offered. A read of its own: `TrainApi` would bring the page's models into sign-in, and
 * `ApiClient` is in every page's first download. The homepage asks nothing since CX06b (Q5): its doors
 * to `/train` are drawn whatever sign-up's state.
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
