import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, tap, type Observable } from 'rxjs';
import type { HouseSessionView, StarterView } from '../../core/api/generated';
import { toStarter, type Starter } from './starter.models';
import { IntentIdempotencyKey } from './training-assignment-state';

const STARTER = '/api/training/me/starter';

/**
 * TB Gym's starter for a self-directed trainee of the house (TRN-038, trainee fix plan CX11b1, on CX11a1 to
 * CX11a3's routes): its read, following it from a house day, stopping it, and a session of TB Gym's program read
 * before it starts. Kept out of `ApiClient`, which is in every page's first download, so it loads with the shelf
 * and the session's page. The server answers 404 to anyone who is not a current self-directed trainee of the
 * house. A write is sent only once the component that sends it has read a fresh antiforgery token. Today sends a
 * week's pause, its carrying on and a session's move (CX14b), loading this file only when one is sent.
 */
@Injectable({ providedIn: 'root' })
export class StarterApi {
  private readonly http = inject(HttpClient);
  /** One key a tap: a retry of the same follow sends it again, so one follow is made; a success spends it. */
  private readonly followIntent = new IntentIdempotencyKey();

  /** The live follow, its sessions and what became of each, as the house's day sees them. */
  starter(): Observable<Starter> {
    return this.http.get<StarterView>(STARTER).pipe(map(toStarter));
  }

  /** Follows the start-here program's version read, from a house day; answers the starter's read. */
  follow(listingId: string, templateVersionId: string, startsOn: string): Observable<Starter> {
    const idempotencyKey = this.followIntent.forPayload({ listingId, templateVersionId, startsOn });
    return this.http
      .post<StarterView>(STARTER, { listingId, templateVersionId, startsOn, idempotencyKey })
      .pipe(
        tap({
          next: () => this.followIntent.complete(),
          error: (error: unknown) => {
            // The key was spent on another follow: the next tap makes a new one.
            const code =
              error instanceof HttpErrorResponse
                ? (error.error as { code?: unknown } | null)?.code
                : null;
            if (code === 'idempotency_conflict') this.followIntent.complete();
          },
        }),
        map(toStarter),
      );
  }

  /** Stops the live follow; its workouts stay in history. Answers the starter's read, with no follow. */
  stop(followId: string, version: number): Observable<Starter> {
    return this.http
      .post<StarterView>(`${STARTER}/${encodeURIComponent(followId)}/stop`, { version })
      .pipe(map(toStarter));
  }

  /**
   * Pauses the house week starting `weekOf` (CX11a3's route, Today's "Pause this week", CX14b item 6): the week places
   * nothing, kept as a date with no reason. Sent with the follow's version read; answers the starter's read.
   */
  pauseWeek(followId: string, weekOf: string, version: number): Observable<Starter> {
    return this.http
      .put<StarterView>(this.pauseUrl(followId, weekOf), { version })
      .pipe(map(toStarter));
  }

  /** Takes the pause of the house week starting `weekOf` back (Today's "Carry on this week"). */
  carryOnWeek(followId: string, weekOf: string, version: number): Observable<Starter> {
    return this.http
      .delete<StarterView>(this.pauseUrl(followId, weekOf), { body: { version } })
      .pipe(map(toStarter));
  }

  /** Moves a session still here to `movedTo` (Today's "Move it to {Monday}", CX14a's `moveTo`), kept as a date alone. */
  moveSession(
    followId: string,
    sessionId: string,
    movedTo: string,
    version: number,
  ): Observable<Starter> {
    return this.http
      .put<StarterView>(
        `${STARTER}/${encodeURIComponent(followId)}/moves/${encodeURIComponent(sessionId)}`,
        { movedTo, version },
      )
      .pipe(map(toStarter));
  }

  /** A session of TB Gym's program before it starts: its moves, their guide and what a start would answer now. */
  session(sessionId: string): Observable<HouseSessionView> {
    return this.http.get<HouseSessionView>(
      `/api/training/me/house-sessions/${encodeURIComponent(sessionId)}`,
    );
  }

  private pauseUrl(followId: string, weekOf: string): string {
    return `${STARTER}/${encodeURIComponent(followId)}/pauses/${encodeURIComponent(weekOf)}`;
  }
}
