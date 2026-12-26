import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  HouseMealPlanPageView,
  HouseMealPlanShelfView,
  HouseMealPlanStartedView,
  StartHouseMealPlanRequest,
} from '../../core/api/generated';

/**
 * The house's meal plans as one of its trainees reads and starts them (MP4e on NUT-021), kept out of `ApiClient`, which
 * is in every page's first download, so they load with the shelf and a plan's page. The server decides who may: these
 * routes answer 404 outside TB Gym's own space and to anyone who is not its self-directed trainee, 403 with no tier.
 * Start takes a fresh antiforgery token first (`CsrfService.refresh()`) and no key: the plan that runs answers a retry.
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
}
