import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type { TraineeOfferKind, TraineeOffersView } from '../../core/api/generated';
import { toTodayOffer, type TodayOffer } from './today-offer.models';

const OFFERS = '/api/training/me/offers';

/**
 * TB Gym's offers from a trainee's log (TRN-047 and TRN-049, the trainee fix plan's CX21a, on screen since CX21b1): the
 * one offer that stands, and "Not interested". Kept out of `ApiClient`, which is in every page's first download, so it
 * loads with Today's plan line. The server answers 404 to anyone who is not the house's current self-directed trainee,
 * and to the write on Max. The write is sent only once the card that sends it has read a fresh antiforgery token.
 */
@Injectable({ providedIn: 'root' })
export class TodayOffersApi {
  private readonly http = inject(HttpClient);

  /** The one offer that stands on the house's day, or null. */
  offers(): Observable<TodayOffer | null> {
    return this.http.get<TraineeOffersView>(OFFERS).pipe(map(toTodayOffer));
  }

  /** "Not interested", an end-state write: the same answer again that day keeps nothing more (L256). */
  notInterested(kind: TraineeOfferKind, subjectId: string): Observable<void> {
    return this.http.put<void>(
      `${OFFERS}/${encodeURIComponent(kind)}/${encodeURIComponent(subjectId)}/not-interested`,
      null,
    );
  }
}
