import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ClientWorkoutDetailResult,
  CorrectWorkoutSetRequest,
  OwnWorkoutView,
} from '../../core/api/generated';

const WORKOUTS = '/api/training/me/workouts';

/**
 * A workout of one's own (TRN-033, notes plan N9b3 on N9b2's routes): started empty or from a finished
 * workout, its exercises from the house's pool, its empty sets added and its last set taken away while
 * it runs. Every change answers the whole workout, which carries the version the next change sends. Sets
 * are logged and the workout finished through the player's existing routes. The server decides who may
 * do each of these; kept out of `ApiClient`, which is in every page's first download. Any workout of the
 * client's opens on its own page (T9a's read); one of one's own is discarded while it runs, removed once
 * finished, and a logged set of it corrected (T9a, T9b, the trainee fix plan's T9c).
 */
@Injectable({ providedIn: 'root' })
export class OwnWorkoutApi {
  private readonly http = inject(HttpClient);

  start(fromWorkoutId: string | null = null): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(WORKOUTS, fromWorkoutId ? { fromWorkoutId } : {});
  }

  addExercise(workoutId: string, exerciseId: string, version: number): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(`${WORKOUTS}/${workoutId}/exercises`, {
      exerciseId,
      version,
    });
  }

  removeExercise(
    workoutId: string,
    exercisePerformanceId: string,
    version: number,
  ): Observable<OwnWorkoutView> {
    return this.http.delete<OwnWorkoutView>(
      `${WORKOUTS}/${workoutId}/exercises/${exercisePerformanceId}`,
      { body: { version } },
    );
  }

  addSet(
    workoutId: string,
    exercisePerformanceId: string,
    version: number,
  ): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(
      `${WORKOUTS}/${workoutId}/exercises/${exercisePerformanceId}/sets`,
      { version },
    );
  }

  removeSet(
    workoutId: string,
    setPerformanceId: string,
    version: number,
  ): Observable<OwnWorkoutView> {
    return this.http.delete<OwnWorkoutView>(`${WORKOUTS}/${workoutId}/sets/${setPerformanceId}`, {
      body: { version },
    });
  }

  /** Any workout of the client's, running or finished, a program's or their own, with what they may do. */
  get(workoutId: string, notesSkip = 0): Observable<ClientWorkoutDetailResult> {
    return this.http.get<ClientWorkoutDetailResult>(`${WORKOUTS}/${workoutId}`, {
      params: notesSkip > 0 ? { notesSkip } : {},
    });
  }

  /** A running workout of one's own taken out: its rows stay, with who and when (204). */
  discard(workoutId: string, version: number): Observable<void> {
    return this.http.post<void>(`${WORKOUTS}/${workoutId}/discard`, { version });
  }

  /** A finished workout of one's own taken out of history and records (204). */
  remove(workoutId: string, version: number): Observable<void> {
    return this.http.post<void>(`${WORKOUTS}/${workoutId}/remove`, { version });
  }

  /**
   * A logged set of a finished workout of one's own given new numbers: all four values are replaced, so what
   * is not sent is cleared, and the page comes back read again, records and all.
   */
  correctSet(
    workoutId: string,
    setPerformanceId: string,
    request: CorrectWorkoutSetRequest,
  ): Observable<ClientWorkoutDetailResult> {
    return this.http.put<ClientWorkoutDetailResult>(
      `${WORKOUTS}/${workoutId}/sets/${setPerformanceId}/correction`,
      request,
    );
  }
}
