import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import type { TraineeFirstWeeksView } from '../../core/api/generated';

/**
 * The house's first weeks, one read (trainee fix plan CX23b, CLI-030), the house's Owner's alone. Kept out of
 * `ApiClient`, so it loads only with its page.
 */
@Injectable({ providedIn: 'root' })
export class FirstWeeksApi {
  private readonly http = inject(HttpClient);

  getFirstWeeks(): Observable<TraineeFirstWeeksView> {
    return this.http.get<TraineeFirstWeeksView>('/api/coach-month/first-weeks');
  }
}
