import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ChangeOwnExerciseRequest,
  ExerciseClassification,
  ExerciseLogging,
  OwnExercisesView,
  OwnExerciseView,
} from '../../core/api/generated';

const OWN = '/api/exercise-library/me/own';

/**
 * A trainee's exercises of their own (the trainee fix plan's T11b, on T11a's routes, D4, LIB-008): private to
 * them, a name, a type and how it is logged (CX36b2), picked only in their own workouts and routines. Every route
 * answers 404 while the house keeps them switched off, which the screens read as nothing to show. Kept out of
 * `ApiClient`, which is in every page's first download; the server decides who may and how many.
 */
@Injectable({ providedIn: 'root' })
export class OwnExerciseApi {
  private readonly http = inject(HttpClient);

  /** Those kept, in natural order of name, with the house's number, how many are kept and whether one more fits. */
  list(): Observable<OwnExercisesView> {
    return this.http.get<OwnExercisesView>(OWN);
  }

  add(
    name: string,
    type: ExerciseClassification,
    logging: ExerciseLogging,
  ): Observable<OwnExerciseView> {
    return this.http.post<OwnExerciseView>(OWN, { name, type, logging });
  }

  /**
   * Renamed, or given another type or way of logging until a set is logged on it; what already stands writes
   * nothing.
   */
  change(exerciseId: string, request: ChangeOwnExerciseRequest): Observable<OwnExerciseView> {
    return this.http.put<OwnExerciseView>(`${OWN}/${exerciseId}`, request);
  }

  /** Taken out of the list and the count: archived when a workout or a routine names it, else deleted (204). */
  remove(exerciseId: string, version: number): Observable<void> {
    return this.http.delete<void>(`${OWN}/${exerciseId}`, { body: { version } });
  }
}
