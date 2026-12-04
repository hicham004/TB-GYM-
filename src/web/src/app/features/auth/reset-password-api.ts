import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { ResetPasswordCheckRequest } from '../../core/api/generated';

/**
 * Reading a reset link without spending it (trainee fix plan CX08a, CX08b), so the page answers a spent link before a
 * new password is typed. Kept out of `ApiClient`, which is in every page's first download.
 */
@Injectable({ providedIn: 'root' })
export class ResetPasswordApi {
  private readonly http = inject(HttpClient);

  /** 204 while the link would reset its account's password now; 400 `invalid_or_expired_token` otherwise. */
  check(request: ResetPasswordCheckRequest): Observable<void> {
    return this.http.post<void>('/api/auth/reset-password/check', request);
  }
}
