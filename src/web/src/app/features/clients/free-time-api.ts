import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type { ClientEnrollmentView, GiveFreeTimeRequest } from '../../core/api/generated';

/**
 * Free time after a coaching plan (SUB-023, ADR 0051; the review fix plan's F11). Kept out of `ApiClient`, like
 * `HousePlanAsksApi`, so it loads with Service & access alone. The server answers 404 for another coach's client
 * or another workspace's plan (ADR 0026) and refuses a released client (ADR 0027).
 */
@Injectable({ providedIn: 'root' })
export class FreeTimeApi {
  private readonly http = inject(HttpClient);

  /**
   * Makes the free time that follows the plan: a new free plan, from the day after the plan's last day. The key is
   * bound to the plan and the length, so a retry of the same length is answered with the first.
   */
  give(enrollmentId: string, request: GiveFreeTimeRequest): Observable<ClientEnrollmentView> {
    return this.http.post<ClientEnrollmentView>(
      `/api/commercial/enrollments/${enrollmentId}/free-time`,
      request,
    );
  }
}
