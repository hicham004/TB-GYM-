import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ClientPersonalRecordsResult,
  MyExerciseHistoryResult,
} from '../../core/api/generated';

/**
 * A trainee's own lift over time (the trainee fix plan's CX37b, on CX37a's reads, STR-028 and TRN-019): one lift's sets
 * and records, and every lift's records at once. Kept out of `ApiClient`, which is in every page's first download, so
 * they load with the lazy pages that read them. The server decides who reads: TB Gym's own space alone, a 404 elsewhere.
 */
@Injectable({ providedIn: 'root' })
export class LiftHistoryApi {
  private readonly http = inject(HttpClient);

  /** A page of the lift's sets, newest first, with its standing records; `isAllowed: false` while Training is closed. */
  history(exerciseId: string, skip: number, take: number): Observable<MyExerciseHistoryResult> {
    return this.http.get<MyExerciseHistoryResult>(
      `/api/training/me/exercises/${encodeURIComponent(exerciseId)}/history`,
      { params: { skip, take } },
    );
  }

  /** The person's records list with every lift (`?all=true`, L377), in the list's order, `moreExercises` 0. */
  allRecords(): Observable<ClientPersonalRecordsResult> {
    return this.http.get<ClientPersonalRecordsResult>('/api/training/me/personal-records', {
      params: { all: true },
    });
  }
}
