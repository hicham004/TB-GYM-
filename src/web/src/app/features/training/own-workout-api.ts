import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ChangeWorkoutRoutineRequest,
  ClientWorkoutDetailResult,
  CorrectWorkoutSetRequest,
  OwnWorkoutSetRequest,
  OwnWorkoutView,
  WorkoutRoutinesView,
  WorkoutRoutineView,
} from '../../core/api/generated';

const WORKOUTS = '/api/training/me/workouts';
const ROUTINES = '/api/training/me/routines';

/**
 * A workout of one's own (TRN-033, notes plan N9b3 on N9b2's routes): started empty or from a finished
 * workout, its exercises from the house's pool, its empty sets added and its last set taken away while
 * it runs. Every change answers the whole workout, which carries the version the next change sends. Sets
 * are logged and the workout finished through the player's existing routes. The server decides who may
 * do each of these; kept out of `ApiClient`, which is in every page's first download. Any workout of the
 * client's opens on its own page (T9a's read); one of one's own is discarded while it runs, removed once
 * finished, and a logged set of it corrected (T9a, T9b, the trainee fix plan's T9c). A finished one is saved
 * as a routine, which starts a workout of its name again (T10a, T10b); every routine route answers 404 while
 * the house keeps routines switched off.
 */
@Injectable({ providedIn: 'root' })
export class OwnWorkoutApi {
  private readonly http = inject(HttpClient);

  start(fromWorkoutId: string | null = null): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(WORKOUTS, fromWorkoutId ? { fromWorkoutId } : {});
  }

  /** A workout of one's own from a saved routine: its exercises still in the library, each with its sets, empty. */
  startFromRoutine(routineId: string): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(WORKOUTS, { fromRoutineId: routineId });
  }

  /**
   * A coach's workout (TRN-038, CX11b1): a workout of one's own from a session of TB Gym's program, named after
   * it, its moves still in the library with as many empty sets as the session writes.
   */
  startFromHouseSession(sessionId: string): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(WORKOUTS, { fromHouseSessionId: sessionId });
  }

  /** Every routine of the trainee, in the order saved, with how many they may keep and whether one more fits. */
  routines(): Observable<WorkoutRoutinesView> {
    return this.http.get<WorkoutRoutinesView>(ROUTINES);
  }

  /** A finished workout of one's own saved as a routine under a name: its exercises, each with the sets done. */
  saveRoutine(name: string, fromWorkoutId: string): Observable<WorkoutRoutineView> {
    return this.http.post<WorkoutRoutineView>(ROUTINES, { name, fromWorkoutId });
  }

  /** A routine renamed, or given another finished workout's exercises ("Update {name} to match"). */
  changeRoutine(
    routineId: string,
    request: ChangeWorkoutRoutineRequest,
  ): Observable<WorkoutRoutineView> {
    return this.http.put<WorkoutRoutineView>(`${ROUTINES}/${routineId}`, request);
  }

  /** A routine deleted outright (a template, not a completed fact); the workouts done from it stay (204). */
  removeRoutine(routineId: string, version: number): Observable<void> {
    return this.http.delete<void>(`${ROUTINES}/${routineId}`, { body: { version } });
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

  /**
   * An empty set at the end of an exercise. Under a key (TRN-058, CX34b3) the phone's queue sends it again with no
   * signal; a replay answers the workout as it reads now, naming the set the first command made.
   */
  addSet(
    workoutId: string,
    exercisePerformanceId: string,
    version: number,
    idempotencyKey?: string,
  ): Observable<OwnWorkoutView> {
    return this.http.post<OwnWorkoutView>(
      `${WORKOUTS}/${workoutId}/exercises/${exercisePerformanceId}/sets`,
      setRequest(version, idempotencyKey),
    );
  }

  /** The exercise's last set taken away; under a key as Add set is (CX34b3). */
  removeSet(
    workoutId: string,
    setPerformanceId: string,
    version: number,
    idempotencyKey?: string,
  ): Observable<OwnWorkoutView> {
    return this.http.delete<OwnWorkoutView>(`${WORKOUTS}/${workoutId}/sets/${setPerformanceId}`, {
      body: setRequest(version, idempotencyKey),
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

/** Add set's and Remove set's body: the version, and the key only when the queue sends one (CX34b3). */
function setRequest(version: number, idempotencyKey?: string): OwnWorkoutSetRequest {
  return idempotencyKey ? { version, idempotencyKey } : { version };
}
