import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  HouseMealPlanPageView,
  HouseMealPlanShelfView,
  HouseMealPlanStartedView,
  HouseMealPlanStoppedView,
  StartHouseMealPlanRequest,
  StopHouseMealPlanRequest,
} from '../../core/api/generated';

/**
 * The house's meal plans as one of its trainees reads, starts and stops them (MP4e and MP4f on NUT-021), kept out of
 * `ApiClient`, which is in every page's first download, so they load with Food, the shelf and a plan's page. The server
 * decides who may: these routes answer 404 outside TB Gym's own space and to anyone who is not its self-directed
 * trainee, 403 with no tier. Start and Stop take a fresh antiforgery token first (`CsrfService.refresh()`) and no key:
 * the plan that runs answers a retried Start, and a stop already made answers a retried Stop.
 */
@Injectable({ providedIn: 'root' })
export class FoodPlansApi {
  private readonly http = inject(HttpClient);

  /** The shelf: the offered plans in the staff's order, how far each is from the reader's target, and their own plans. */
  shelf(): Promise<HouseMealPlanShelfView> {
    return firstValueFrom(this.http.get<HouseMealPlanShelfView>('/api/nutrition/me/meal-plans'));
  }

  /** One plan's page: its line on the shelf, its notes, the allergens its recipes declare and its first week. */
  plan(listingId: string): Promise<HouseMealPlanPageView> {
    return firstValueFrom(
      this.http.get<HouseMealPlanPageView>(
        `/api/nutrition/me/meal-plans/${encodeURIComponent(listingId)}`,
      ),
    );
  }

  /** Starts the plan as the trainee's own copy; `acknowledge` is their yes to an allergen the server asked about. */
  start(listingId: string, acknowledge: boolean): Promise<HouseMealPlanStartedView> {
    const request: StartHouseMealPlanRequest = { acknowledgeAllergenWarnings: acknowledge };
    return firstValueFrom(
      this.http.post<HouseMealPlanStartedView>(
        `/api/nutrition/me/meal-plans/${encodeURIComponent(listingId)}/start`,
        request,
      ),
    );
  }

  /** Stops the plan of theirs that runs, a plan they picked, at the row version read (MP4d's Stop). */
  stop(version: number): Promise<HouseMealPlanStoppedView> {
    const request: StopHouseMealPlanRequest = { version };
    return firstValueFrom(
      this.http.post<HouseMealPlanStoppedView>(
        '/api/nutrition/me/meal-plans/running/stop',
        request,
      ),
    );
  }
}
