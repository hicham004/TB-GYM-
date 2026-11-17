import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ConfirmEmailCheckRequest,
  ConfirmEmailCheckResponse,
  ConfirmEmailRequest,
} from '../../core/api/generated';

/**
 * The confirmation link's two calls (trainee fix plan T2a, T2b): reading a link without spending it, then
 * confirming it with the password chosen on the page and the documents ticked. Kept out of `ApiClient`, which is
 * in every page's first download.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmEmailApi {
  private readonly http = inject(HttpClient);

  /** Whether the link asks for a password, and the documents to accept; 400 for a spent or wrong link. */
  check(request: ConfirmEmailCheckRequest): Observable<ConfirmEmailCheckResponse> {
    return this.http.post<ConfirmEmailCheckResponse>('/api/auth/confirm-email/check', request);
  }

  /** 204, with a session when a password was chosen here and the account is not blocked. */
  confirm(request: ConfirmEmailRequest): Observable<void> {
    return this.http.post<void>('/api/auth/confirm-email', request);
  }
}
