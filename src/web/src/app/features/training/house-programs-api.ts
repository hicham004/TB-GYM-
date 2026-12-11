import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  HouseProgramPageView,
  HouseProgramStartedView,
  HouseProgramStoppedView,
  HouseProgramsView,
  MaxFromSetView,
  OneRepMaxEstimateView,
  PreviewOwnMaxFromSetRequest,
  RecordOwnMaxFromSetRequest,
  RecordOwnMaxRequest,
  StartHouseProgramRequest,
  StopHouseProgramRequest,
  StrengthMaxView,
} from '../../core/api/generated';
import {
  toHouseProgramStarted,
  toHousePrograms,
  type HouseProgramStarted,
  type HousePrograms,
} from './house-programs.models';

/**
 * TB Gym's programs for a self-directed trainee of the house (notes plan N9c4, TRN-034): the list with
 * whether each can start, one program's page (CX20b7), the days a start today would take (CX20a6), Start under a Pro pass, Stop (CX20b4), and the trainee
 * typing their own training max for a program in the start sheet (CX20b1) or working it out from a recent set (CX20b2).
 * Kept out of `ApiClient`, which is in every page's first download. The server answers 404 to anyone who is not a
 * current self-directed trainee of the house.
 */
@Injectable({ providedIn: 'root' })
export class HouseProgramsApi {
  private readonly http = inject(HttpClient);

  /** The programs offered, the pass and the program running, as the house's day sees them. */
  programs(): Observable<HousePrograms> {
    return this.http
      .get<HouseProgramsView>('/api/training/me/house-programs')
      .pipe(map(toHousePrograms));
  }

  /**
   * One program's page (CX20a5's read, TRN-043): the shelf's item for it, week 1 in full, the later weeks' word and Day
   * A's try. The page maps it with the house's locale (CX20b7). 404 for a listing not offered now and for anyone who is
   * not a current self-directed trainee of the house.
   */
  page(listingId: string): Observable<HouseProgramPageView> {
    return this.http.get<HouseProgramPageView>(
      `/api/training/me/house-programs/${encodeURIComponent(listingId)}`,
    );
  }

  /** Starts one as the trainee's own program from the house's day; the same key answers the same start. */
  start(listingId: string, request: StartHouseProgramRequest): Observable<HouseProgramStarted> {
    return this.http
      .post<HouseProgramStartedView>(
        `/api/training/me/house-programs/${encodeURIComponent(listingId)}/start`,
        request,
      )
      .pipe(map(toHouseProgramStarted));
  }

  /**
   * Stops a program the trainee started from the list (TRN-041): its sessions close today and what was logged stays.
   * `version` is the running program's as read; a program already stopped answers the same.
   */
  stop(programId: string, version: number): Observable<HouseProgramStoppedView> {
    const request: StopHouseProgramRequest = { version };
    return this.http.post<HouseProgramStoppedView>(
      `/api/training/me/house-programs/started/${encodeURIComponent(programId)}/stop`,
      request,
    );
  }

  /**
   * Adds a training max the trainee typed, dated the house's day: append-only, under the key the sheet keeps for that
   * lift and number (CX20a4's STR-022), so the same key answers the record it wrote once.
   */
  recordMax(request: RecordOwnMaxRequest): Observable<StrengthMaxView> {
    return this.http.post<StrengthMaxView>('/api/strength/me/maxes', request);
  }

  /**
   * What a set implies (D18, STR-023): the coaches' estimate by Epley v1 and the training max at 90% of it, in the
   * unit sent. Records nothing.
   */
  previewFromSet(request: PreviewOwnMaxFromSetRequest): Observable<OneRepMaxEstimateView> {
    return this.http.post<OneRepMaxEstimateView>(
      '/api/strength/me/maxes/from-set/preview',
      request,
    );
  }

  /**
   * Records a set's estimate and the training max at 90% of it, dated the house's day, under the key kept for that lift
   * and set (STR-022): the same key answers the pair it wrote once.
   */
  recordFromSet(request: RecordOwnMaxFromSetRequest): Observable<MaxFromSetView> {
    return this.http.post<MaxFromSetView>('/api/strength/me/maxes/from-set', request);
  }
}
